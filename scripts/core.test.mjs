import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdtempSync, rmSync, truncateSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { configuration, describeError, evidenceDigest, MAX_FILE_SIZE, taskIds, taskNumber, textWithinBytes, TransactionFlow, waitForReceipt } from '../lib/core.js'

const signer = '0x1111111111111111111111111111111111111111'
const hash = '0x' + 'ab'.repeat(32)
function setup(wait = async () => ({ status: 'success' })) {
  const memory = new Map(), storage = { getItem: k => memory.get(k), setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) }
  const flow = new TransactionFlow({ storage, key: 'pending', wait })
  let writes = 0
  const action = { label: 'Claim task #1', signer, version: 1, currentVersion: () => 1, accounts: async () => [signer], chainId: async () => 56, simulate: async () => ({}), write: async () => { writes++; return hash } }
  return { flow, action, storage, writes: () => writes }
}
test('demo configuration is offline; malformed live address/RPC is explicit', () => {
  assert.equal(configuration().demo, true)
  assert.throws(() => configuration('broken'), /Invalid board address/)
  assert.throws(() => configuration('0x' + '0'.repeat(40)), /Invalid board address/)
  assert.throws(() => configuration(signer, 'file:///tmp/x'), /Invalid RPC/)
  assert.equal(configuration(signer).demo, false)
})
test('pagination reaches every task beyond the original 50 limit, with stable IDs', () => {
  const ids = Array.from({ length: 9 }, (_, page) => taskIds(101n, page)).flat()
  assert.equal(ids.length, 101)
  assert.equal(new Set(ids).size, 101)
  assert.equal(ids[0], 100n); assert.equal(ids.at(-1), 0n)
  assert.deepEqual(taskIds(0n), [])
  assert.equal(taskNumber('1'), 0n)
  for (const invalid of ['0', '-1', '1.1', '', '1e3']) assert.throws(() => taskNumber(invalid))
})
test('file validation and byte limits match contract and CLI', async () => {
  await assert.rejects(evidenceDigest(new File([], 'empty.txt')), /empty/)
  await assert.rejects(evidenceDigest({ size: MAX_FILE_SIZE + 1 }), /too large/)
  const bytes = Buffer.from('Observation: café\n\0binary\xff')
  const digest = await evidenceDigest(new File([bytes], 'field.txt'))
  const folder = mkdtempSync(join(tmpdir(), 'fieldnotes-hash-'))
  try {
    const file = join(folder, 'field.txt'); writeFileSync(file, bytes)
    const result = execFileSync(process.execPath, ['scripts/agent-call.mjs', 'submitEvidence', signer, signer, '1', file], { encoding: 'utf8' })
    assert.ok(result.includes(`Evidence hash: ${digest}`))
    assert.ok(result.includes('baw contract-call preview --binanceChainId 56'))
    assert.ok(!result.includes('execute'))
    writeFileSync(file, '')
    assert.throws(() => execFileSync(process.execPath, ['scripts/agent-call.mjs', 'submitEvidence', signer, signer, '1', file], { stdio: 'pipe' }), error => error.stderr.toString().includes('empty'))
    truncateSync(file, MAX_FILE_SIZE + 1)
    assert.throws(() => execFileSync(process.execPath, ['scripts/agent-call.mjs', 'submitEvidence', signer, signer, '1', file], { stdio: 'pipe' }), error => error.stderr.toString().includes('too large'))
  } finally { rmSync(folder, { recursive: true }) }
  assert.equal(textWithinBytes(' é ', 2, 'Title'), 'é')
  assert.throws(() => textWithinBytes('é'.repeat(49), 96, 'Title'), /UTF-8 bytes/)
})
test('receipt timeout retains hash across reload and prevents duplicate writes', async () => {
  const { flow, action, storage, writes } = setup(async () => { throw new Error('Receipt timeout') })
  await assert.rejects(flow.send(action), /timeout/)
  assert.equal(flow.pending.hash, hash)
  await assert.rejects(flow.send(action), /already in progress/)
  assert.equal(writes(), 1)
  const restored = new TransactionFlow({ storage, key: 'pending', wait: async () => ({ status: 'success' }) })
  assert.equal(restored.pending.hash, hash)
  assert.equal((await restored.confirm()).hash, hash)
  assert.equal(restored.pending, undefined)
  assert.equal(storage.getItem('pending'), undefined)
})
test('success is reported only after a successful receipt, revert clears pending', async () => {
  const { flow, action } = setup(async () => ({ status: 'reverted' }))
  await assert.rejects(flow.send(action), /reverted/)
  assert.equal(flow.pending, undefined)
})
test('account or chain changes during simulation prevent writing', async () => {
  for (const change of ['session', 'account', 'chain']) {
    const { flow, action, writes } = setup()
    let simulated = false
    action.simulate = async () => { simulated = true; return {} }
    if (change === 'session') action.currentVersion = () => simulated ? 2 : 1
    if (change === 'account') action.accounts = async () => [simulated ? '0x2222222222222222222222222222222222222222' : signer]
    if (change === 'chain') action.chainId = async () => simulated ? 1 : 56
    await assert.rejects(flow.send(action), /changed|Switch/)
    assert.equal(writes(), 0)
  }
})
test('wallet rejection is recoverable and never creates a pending transaction', async () => {
  const { flow, action } = setup()
  action.write = async () => { throw Object.assign(new Error('User rejected'), { code: 4001 }) }
  let error
  try { await flow.send(action) } catch (e) { error = e }
  assert.match(describeError(error), /cancelled.*Nothing was sent/)
  assert.equal(flow.pending, undefined)
  assert.equal(flow.busy, false)
})
test('duplicates while a wallet prompt is open cannot send a second write', async () => {
  const { flow, action, writes } = setup()
  let release
  action.simulate = () => new Promise(resolve => { release = resolve })
  const sent = flow.send(action)
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
  await assert.rejects(flow.send(action), /already in progress/)
  release({}); await sent
  assert.equal(writes(), 1)
})

test('cancelled/replaced transactions never report action success; repricing keeps the confirmed hash', async () => {
  for (const replacementReason of ['cancelled', 'replaced']) {
    const { flow, action } = setup(hash => waitForReceipt({ waitForTransactionReceipt: async options => { options.onReplaced({ reason: replacementReason }); return { status: 'success' } } }, hash))
    await assert.rejects(flow.send(action), /cancelled or replaced/)
    assert.equal(flow.pending, undefined)
  }
  const replacement = '0x' + 'cd'.repeat(32)
  const { flow, action } = setup(async () => ({ status: 'success', replacementReason: 'repriced', transactionHash: replacement }))
  assert.equal((await flow.send(action)).hash, replacement)
})
