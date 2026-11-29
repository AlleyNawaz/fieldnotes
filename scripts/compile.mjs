import fs from 'node:fs/promises'
import solc from 'solc'

export function compile(sources) {
  const input = {
    language: 'Solidity',
    sources,
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'paris',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
    },
  }
  const result = JSON.parse(solc.compile(JSON.stringify(input)))
  for (const issue of result.errors ?? []) {
    if (issue.severity === 'error') throw new Error(issue.formattedMessage)
  }
  return { input, contracts: result.contracts }
}

export async function compileBoard(extraSources = {}) {
  const source = await fs.readFile('contracts/FieldNotes.sol', 'utf8')
  return compile({ 'FieldNotes.sol': { content: source }, ...extraSources })
}

if (process.argv[1]?.endsWith('/compile.mjs')) {
  const { input, contracts } = await compileBoard()
  await fs.mkdir('artifacts', { recursive: true })
  for (const [name, value] of Object.entries({
    'standard-input': input,
    FieldNotes: contracts['FieldNotes.sol'].FieldNotes,
  })) {
    await fs.writeFile(`artifacts/${name}.json`, JSON.stringify(value, null, 2))
  }
  console.log('Compiled FieldNotes with Solidity', solc.version())
}
