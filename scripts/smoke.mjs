import assert from 'node:assert/strict'
import ganache from 'ganache'
import { createPublicClient, createWalletClient, custom, defineChain, keccak256, stringToHex, toFunctionSelector } from 'viem'
import { compileBoard } from './compile.mjs'

const { contracts } = await compileBoard({
  'Mock.sol': { content: `pragma solidity 0.8.28;
    contract MockAgentId {
      mapping(address => uint256) public balanceOf;
      function setBalance(address who, uint256 balance) external { balanceOf[who] = balance; }
    }` },
})
const provider = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337 } })
const transport = custom(provider)
const chain = defineChain({ id: 1337, name: 'Local test', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: ['http://localhost'] } } })
const client = createPublicClient({ transport, chain })

try {
  const [curator, member, guest, secondMember] = await provider.request({ method: 'eth_accounts', params: [] })
  const wallet = account => createWalletClient({ account, chain, transport })
  function wait(hash) {
    return client.waitForTransactionReceipt({ hash, pollingInterval: 25 })
  }
  async function deploy(artifact, args = []) {
    const receipt = await wait(await wallet(curator).deployContract({ abi: artifact.abi, bytecode: `0x${artifact.evm.bytecode.object}`, args, gas: 3_000_000n }))
    assert.equal(receipt.status, 'success')
    return { address: receipt.contractAddress, abi: artifact.abi }
  }
  async function write(contract, account, functionName, args) {
    const { request } = await client.simulateContract({ ...contract, account, functionName, args })
    const receipt = await wait(await wallet(account).writeContract({ ...request, gas: 1_000_000n }))
    assert.equal(receipt.status, 'success')
    return receipt
  }
  function revertedWith(name) {
    const selector = toFunctionSelector(`${name}()`)
    return error => {
      for (let cause = error; cause; cause = cause.cause) {
        if (cause.data === selector || cause.data?.errorName === name) return true
      }
      return false
    }
  }
  const registry = await deploy(contracts['Mock.sol'].MockAgentId)
  const board = await deploy(contracts['FieldNotes.sol'].FieldNotes, [registry.address])
  const task = 0n
  const digest = keccak256(stringToHex('field report'))
  const revised = keccak256(stringToHex('revised field report'))
  const readEntry = who => client.readContract({ ...board, functionName: 'entries', args: [task, who] })
  await assert.rejects(write(board, guest, 'publish', ['Title', 'Instructions']), revertedWith('CuratorOnly'))
  await write(board, curator, 'publish', ['Check a crossing', 'Observe it from the sidewalk.'])
  await assert.rejects(write(board, guest, 'claim', [task]), revertedWith('AgentIdRequired'))
  await write(registry, curator, 'setBalance', [member, 1n])
  await write(registry, curator, 'setBalance', [secondMember, 1n])
  await assert.rejects(write(board, member, 'submitEvidence', [task, digest]), revertedWith('InvalidState'))
  await write(board, member, 'claim', [task])
  await write(board, secondMember, 'claim', [task])
  await assert.rejects(write(board, member, 'claim', [task]), revertedWith('InvalidState'))
  await write(board, curator, 'close', [task])
  await assert.rejects(write(board, member, 'claim', [task]), revertedWith('TaskNotOpen'))
  await write(registry, curator, 'setBalance', [member, 0n])
  await assert.rejects(write(board, member, 'submitEvidence', [task, digest]), revertedWith('AgentIdRequired'))
  await write(registry, curator, 'setBalance', [member, 1n])
  await assert.rejects(write(board, member, 'submitEvidence', [task, '0x' + '0'.repeat(64)]), revertedWith('EmptyDigest'))
  await write(board, member, 'submitEvidence', [task, digest])
  assert.deepEqual(await readEntry(member), [2, digest, 1n])
  await assert.rejects(write(board, guest, 'review', [task, member, true, 1n]), revertedWith('CuratorOnly'))
  await write(board, curator, 'review', [task, member, false, 1n])
  assert.deepEqual(await readEntry(member), [4, digest, 1n])
  await write(board, member, 'submitEvidence', [task, revised])
  await assert.rejects(write(board, curator, 'review', [task, member, true, 1n]), revertedWith('SubmissionChanged'))
  await write(board, curator, 'review', [task, member, true, 2n])
  assert.deepEqual(await readEntry(member), [3, revised, 2n])
  await assert.rejects(write(board, member, 'submitEvidence', [task, digest]), revertedWith('InvalidState'))
  assert.equal((await readEntry(secondMember))[0], 1)
  // A revision protects reviews even if the contributor submits identical bytes again.
  await write(board, secondMember, 'submitEvidence', [task, digest])
  await write(board, curator, 'review', [task, secondMember, false, 1n])
  await write(board, secondMember, 'submitEvidence', [task, digest])
  await assert.rejects(write(board, curator, 'review', [task, secondMember, false, 1n]), revertedWith('SubmissionChanged'))
  await write(board, curator, 'review', [task, secondMember, true, 2n])
  await assert.rejects(write(board, curator, 'close', [task]), revertedWith('TaskNotOpen'))
  await assert.rejects(write(board, member, 'close', [task]), revertedWith('CuratorOnly'))
  await assert.rejects(write(board, member, 'review', [task, member, false, 2n]), revertedWith('CuratorOnly'))
  await assert.rejects(write(board, member, 'claim', [999n]), revertedWith('UnknownTask'))
  await assert.rejects(write(board, curator, 'publish', ['', 'Instructions']), revertedWith('InvalidText'))
  await assert.rejects(write(board, curator, 'publish', ['é'.repeat(49), 'Instructions']), revertedWith('InvalidText'))
  console.log('PASS: registry gate, curator permissions, independent claims, close, revision-bound review, and resubmission')
} finally {
  await provider.disconnect()
}
