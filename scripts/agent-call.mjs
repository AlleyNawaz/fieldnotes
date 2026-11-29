import { readFile, stat } from 'node:fs/promises'
import { encodeFunctionData, getAddress, isAddress } from 'viem'
import { evidenceDigest, validateEvidence } from '../lib/core.js'

const [action, contract, sender, taskNumber, filePath] = process.argv.slice(2)
if (!['claim', 'submitEvidence'].includes(action) || !isAddress(contract ?? '') ||
    !isAddress(sender ?? '') || !/^[1-9]\d*$/.test(taskNumber ?? '') ||
    (action === 'submitEvidence' && !filePath)) {
  console.error('Usage: node scripts/agent-call.mjs claim|submitEvidence BOARD_ADDRESS AGENT_WALLET TASK_NUMBER [EVIDENCE_FILE]')
  process.exit(1)
}
const artifact = JSON.parse(await readFile(new URL('../artifacts/FieldNotes.json', import.meta.url), 'utf8'))
const args = [BigInt(taskNumber) - 1n]
if (action === 'submitEvidence') {
  const info = await stat(filePath)
  if (!info.isFile()) throw new Error('Choose a regular evidence file.')
  validateEvidence(info.size)
  const file = await readFile(filePath)
  args.push(await evidenceDigest({ size: file.length, arrayBuffer: async () => file }))
}
const data = encodeFunctionData({ abi: artifact.abi, functionName: action, args })
console.log(`Action: ${action}, task #${taskNumber}`)
if (args[1]) console.log(`Evidence hash: ${args[1]}`)
console.log(`baw contract-call preview --binanceChainId 56 --from ${getAddress(sender)} --to ${getAddress(contract)} --value 0 --inputData ${data} --json`)
