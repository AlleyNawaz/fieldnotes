import { getAddress, isAddress, keccak256 } from 'viem'

export const REGISTRY = '0x60b9262456de011f7d15a54cdd8c48baaa8b022f'
export const MAX_FILE_SIZE = 20 * 1024 * 1024
export const PAGE_SIZE = 12
export const STATUS = ['Open', 'Claimed', 'Awaiting review', 'Accepted', 'Changes requested']

export function configuration(rawAddress = '', rawRpc = '') {
  const value = rawAddress.trim()
  const rpc = rawRpc.trim() || 'https://bsc-dataseed.bnbchain.org'
  if (!value) return { demo: true, rpc }
  if (!isAddress(value) || /^0x0{40}$/i.test(value)) throw new Error('Invalid board address. Set VITE_FIELDNOTES_ADDRESS to a deployed FieldNotes address, or leave it empty for the demo.')
  try {
    const url = new URL(rpc)
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error()
  } catch { throw new Error('Invalid RPC URL. Set VITE_BSC_RPC to an HTTP or HTTPS endpoint for BNB Smart Chain.') }
  return { demo: false, address: getAddress(value), rpc }
}

export function validateEvidence(size) {
  if (!size) throw new Error('This file is empty. Choose a report containing your observation.')
  if (size > MAX_FILE_SIZE) throw new Error('This file is too large. Choose a file of 20 MB or less.')
}
export async function evidenceDigest(file) {
  validateEvidence(file?.size)
  return keccak256(new Uint8Array(await file.arrayBuffer()))
}
export function taskIds(count, page = 0) {
  const end = BigInt(count) - BigInt(page) * BigInt(PAGE_SIZE)
  if (end <= 0n) return []
  return Array.from({ length: Number(end < BigInt(PAGE_SIZE) ? end : BigInt(PAGE_SIZE)) }, (_, i) => end - 1n - BigInt(i))
}
export function taskNumber(value) {
  if (!/^[1-9]\d*$/.test(String(value))) throw new Error('Enter a whole task number starting at 1.')
  return BigInt(value) - 1n
}
export function textWithinBytes(value, limit, label) {
  const text = String(value).trim()
  if (!text || new TextEncoder().encode(text).length > limit) throw new Error(`${label} must contain 1–${limit} UTF-8 bytes. Shorten the text and try again.`)
  return text
}
export function describeError(error) {
  let diagnostic = ''
  let rejected = false
  for (let cause = error; cause; cause = cause.cause) {
    diagnostic += ` ${cause.message ?? ''} ${cause.shortMessage ?? ''} ${cause.data?.errorName ?? ''}`
    if (cause.code === 4001 || cause.code === 'ACTION_REJECTED') rejected = true
  }
  if (rejected || /User rejected|User denied/i.test(diagnostic)) return 'Wallet request cancelled. Nothing was sent. You can try again when ready.'
  const friendly = [
    ['AgentIdRequired', 'This signing address has no Agent ID. Use an address that holds one, then try again.'],
    ['SubmissionChanged', 'The submission changed after you loaded it. Load it again and verify the current file before reviewing.'],
    ['InvalidState', 'This contribution changed. Refresh the board and check its current status.'],
    ['TaskNotOpen', 'This task is closed to new claims. Refresh to see the current tasks.'],
    ['CuratorOnly', 'Only the board curator can do this. Check the connected account.'],
    ['UnknownTask', 'That task does not exist. Check its number and try again.'],
  ]
  return friendly.find(([name]) => diagnostic.includes(name))?.[1] ?? error.shortMessage ?? error.message ?? 'Could not complete this action. Check your connection and try again.'
}

export async function waitForReceipt(client, hash) {
  let replacementReason
  const receipt = await client.waitForTransactionReceipt({ hash, timeout: 90_000, onReplaced: replacement => { replacementReason = replacement.reason } })
  return { ...receipt, replacementReason }
}

// A receipt timeout must never allow an accidental second write. Pending metadata
// contains public transaction information only and survives page reloads.
export class TransactionFlow {
  constructor({ storage, key, onChange = () => {}, wait }) {
    Object.assign(this, { storage, key, onChange, wait })
    try {
      const saved = JSON.parse(storage?.getItem(key) ?? 'null')
      if (/^0x[\da-f]{64}$/i.test(saved?.hash) && typeof saved.label === 'string') this.pending = saved
    } catch { /* unavailable storage or stale data: no private state is stored */ }
  }
  save(pending) {
    this.pending = pending
    try { pending ? this.storage?.setItem(this.key, JSON.stringify(pending)) : this.storage?.removeItem(this.key) } catch { /* storage may be disabled */ }
    this.onChange(this)
  }
  async send({ label, signer, version, currentVersion, accounts, chainId, simulate, write }) {
    if (this.busy || this.pending) throw new Error('A transaction is already in progress. Check its receipt before starting another action.')
    this.busy = true
    this.onChange(this)
    try {
      const assertSigner = async () => {
        const [active] = await accounts()
        if (currentVersion() !== version || active?.toLowerCase() !== signer.toLowerCase()) throw new Error('The wallet account or network changed. Check your connection and try again.')
        if (await chainId() !== 56) throw new Error('Switch your wallet to BNB Smart Chain (chain ID 56), then try again.')
      }
      await assertSigner()
      const request = await simulate()
      await assertSigner()
      const hash = await write(request)
      this.save({ hash, label, signer })
      return await this.confirm()
    } finally { this.busy = false; this.onChange(this) }
  }
  async confirm() {
    if (!this.pending) return
    const pending = this.pending
    const receipt = await this.wait(pending.hash)
    this.save(undefined)
    if (receipt.replacementReason && receipt.replacementReason !== 'repriced') throw new Error('This transaction was cancelled or replaced with a different action in your wallet. No FieldNotes success was confirmed. Refresh the board before trying again.')
    if (receipt.status !== 'success') throw new Error('The transaction reverted. No change was recorded. Refresh and review the action before trying again.')
    return { ...pending, hash: receipt.transactionHash ?? pending.hash }
  }
}
