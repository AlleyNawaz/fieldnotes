import { createPublicClient, createWalletClient, custom, getAddress, http, isAddress } from 'viem'
import { bsc } from 'viem/chains'
import artifact from './artifacts/FieldNotes.json'
import { configuration, describeError, evidenceDigest, PAGE_SIZE, REGISTRY, STATUS, taskIds, taskNumber, textWithinBytes, TransactionFlow, waitForReceipt } from './lib/core.js'

const $ = selector => document.querySelector(selector)
const board = $('#board')
let configError
let config
try { config = configuration(import.meta.env.VITE_FIELDNOTES_ADDRESS, import.meta.env.VITE_BSC_RPC) } catch (error) { configError = error }
const demo = config?.demo ?? false
const client = config && !demo ? createPublicClient({ chain: bsc, transport: http(config.rpc, { timeout: 12_000, retryCount: 1 }) }) : undefined
const demoTasks = [
  { title: 'Is the park water point working?', instructions: 'Sample area: the drinking-water point by the park’s east gate. From a public path, check whether water flows and the tap is usable. Record the date, condition, and any obstruction in a short report. Do not assess drinking-water safety.', open: true, icon: 'water' },
  { title: 'Find the step-free library entrance', instructions: 'Sample area: the public library’s main entrance. Note steps, a ramp, door access, and any signed alternative route. Stay in public areas. Include the date and a clear description of the route in your report.', open: true, icon: 'entrance' },
  { title: 'Are the crossing markings visible?', instructions: 'Sample area: the pedestrian crossing beside the market. Observe from the sidewalk. Note faded markings, curb ramps, and blocked sightlines. Include the date and conditions. Do not enter traffic to collect evidence.', open: true, icon: 'crossing' },
]
const demoEntries = new Map()
const demoEvidence = new Map()
let account, holdsAgentId = false, isCurator = false, verification = 'disconnected'
let busy = false, session = 0, refreshVersion = 0, page = 0, count = 0n, rows = []
let lastTransaction
let flow
try {
  if (client) flow = new TransactionFlow({ storage: window.localStorage, key: `fieldnotes:56:${config.address.toLowerCase()}`, wait: hash => waitForReceipt(client, hash), onChange: syncControls })
} catch {
  if (client) flow = new TransactionFlow({ wait: hash => waitForReceipt(client, hash), onChange: syncControls })
}

function node(tag, text, className) {
  const element = document.createElement(tag)
  if (text !== undefined && text !== '') element.textContent = text
  if (className) element.className = className
  return element
}
function notice(message, tone = 'info') {
  $('#feedback').hidden = !message && !flow?.pending && !lastTransaction
  $('#feedback').dataset.tone = tone
  $('#status').textContent = message
}
function button(parent, label, action, { secondary = false, write = false, blocked = false } = {}) {
  const element = node('button', label, secondary ? 'secondary' : '')
  element.type = 'button'
  if (write) element.dataset.write = 'true'
  element.dataset.blocked = String(blocked)
  element.disabled = blocked || busy || !!flow?.busy || (write && !!flow?.pending)
  element.addEventListener('click', () => {
    const task = element.closest('[data-task]')?.dataset.task
    void run(async () => {
      await action()
      if (task && !element.isConnected) {
        const heading = document.querySelector(`[data-task="${task}"] h3`)
        if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }) }
      }
    })
  })
  parent.append(element)
  return element
}
function syncControls() {
  const locked = busy || !!flow?.busy
  for (const element of document.querySelectorAll('button')) {
    element.disabled = element.dataset.blocked === 'true' || locked || (!!flow?.pending && element.dataset.write === 'true')
  }
  const container = $('#transaction')
  if (!container) return
  container.replaceChildren()
  const tx = flow?.pending ?? lastTransaction
  if (tx) {
    $('#feedback').hidden = false
    const link = node('a', `${flow?.pending ? 'Pending' : 'Confirmed'}: ${tx.label} · ${tx.hash}`)
    link.href = `https://bscscan.com/tx/${tx.hash}`
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    container.append(link)
    if (flow?.pending) button(container, 'Check transaction receipt', async () => {
      const result = await flow.confirm()
      if (result) { lastTransaction = result; notice('Transaction confirmed. The board is up to date.'); await refresh() }
    }, { secondary: true })
  }
}
function read(functionName, args = []) {
  return client.readContract({ address: config.address, abi: artifact.abi, functionName, args })
}
async function run(action) {
  if (busy || flow?.busy) return
  busy = true
  notice('')
  syncControls()
  try { await action() } catch (error) {
    notice(flow?.pending ? `Transaction sent; confirmation is still unknown. Use “Check transaction receipt” before trying another action. ${describeError(error)}` : describeError(error), 'error')
  } finally { busy = false; syncControls() }
}
async function transact(functionName, args, label) {
  if (!account || !window.ethereum) throw new Error('Connect a browser wallet to continue.')
  const signer = account, version = session
  const wallet = createWalletClient({ chain: bsc, transport: custom(window.ethereum), account: signer })
  if (await wallet.getChainId() !== 56) {
    await wallet.switchChain({ id: 56 })
    // chainChanged clears identity immediately. Require a fresh, visible attempt.
    throw new Error('Network switched. Wait for Agent ID verification, then review the action again.')
  }
  notice(`${label}. Checking the call before your wallet opens…`)
  const result = await flow.send({
    label, signer, version, currentVersion: () => session,
    accounts: () => window.ethereum.request({ method: 'eth_accounts' }),
    chainId: () => wallet.getChainId(),
    simulate: async () => {
      const { request } = await client.simulateContract({ address: config.address, abi: artifact.abi, functionName, args, account: signer })
      notice(`${label}. Review this action in your wallet. No change is recorded until confirmation.`)
      return request
    },
    write: async request => {
      const hash = await wallet.writeContract(request)
      notice('Transaction sent. Waiting for confirmation…')
      return hash
    },
  })
  lastTransaction = result
  notice(`${label} confirmed on BNB Smart Chain.`)
}
async function mutate(demoAction, functionName, args, label) {
  if (demo) { demoAction(); notice(`${label} complete in this local demo. No transaction was sent.`) }
  else await transact(functionName, args, label)
  await refresh()
}
function icon(type) {
  const element = node('span', '', 'task-icon')
  element.setAttribute('aria-hidden', 'true')
  // Static paths only. Task text is always assigned through textContent.
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  const paths = { water: 'M12 3C10 7 5 11 5 15a7 7 0 0 0 14 0c0-4-5-8-7-12Z M8 15c0 2 1 3 3 3', entrance: 'M4 21V4h13v17M2 21h20M8 21V8h9M13 14h1M18 15h4v6', crossing: 'M3 5h18M3 19h18M6 8v8M10 8v8M14 8v8M18 8v8' }
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[type] ?? paths.entrance)
  svg.append(path); element.append(svg); return element
}
function filePicker(parent, labelText, onDigest) {
  const label = node('label', labelText)
  const input = node('input')
  input.type = 'file'
  label.append(input)
  const info = node('p', 'Choose a nonempty file up to 20 MB. Nothing is uploaded.', 'file-info')
  info.setAttribute('role', 'status')
  parent.append(label, info)
  let selection = 0
  input.addEventListener('change', async () => {
    const current = ++selection
    onDigest(undefined)
    const file = input.files?.[0]
    if (!file) { info.textContent = 'No file selected.'; return }
    info.textContent = `${file.name} · hashing on this device…`
    try {
      const digest = await evidenceDigest(file)
      if (current !== selection) return
      info.replaceChildren(node('strong', file.name), node('span', ` · ${file.size.toLocaleString()} bytes`), node('p', digest, 'digest'))
      onDigest({ digest, name: file.name, file })
      notice('File hashed on this device. Check the file details below before continuing.')
    } catch (error) { if (current === selection) { info.textContent = describeError(error); notice(describeError(error), 'error') } }
  })
  return { input, select: async file => {
    const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  } }
}
function entryFor(id) { return demoEntries.get(String(id)) ?? [0, `0x${'0'.repeat(64)}`, 0n] }
function reviewControls(parent, id, contributor, snapshot) {
  const [state, digest, revision] = snapshot
  if (state !== 2) { parent.append(node('p', `Contribution status: ${STATUS[state]}. Only a submission awaiting review can be reviewed.`)); return }
  const section = node('div', '', 'card-work')
  section.append(node('h4', demo ? 'Try the curator review · demo' : `Review submission · version ${revision}`), node('p', 'Request changes, or select the original file to verify it before acceptance.'), node('p', `Recorded hash: ${digest}`, 'digest'))
  let matches = false
  let accept
  const picker = filePicker(section, 'Original evidence file for acceptance', selected => {
    matches = selected?.digest === digest
    accept.dataset.blocked = String(!matches)
    result.textContent = selected ? (matches ? 'File matches the recorded hash. Ready for acceptance.' : 'File does not match. Ask the contributor for the original submitted file.') : 'Acceptance needs a matching original file.'
    syncControls()
  })
  if (demo && demoEvidence.has(String(id))) button(section, 'Use submitted file · demo', () => picker.select(demoEvidence.get(String(id))), { secondary: true })
  const result = node('p', 'Acceptance needs a matching original file.')
  result.setAttribute('role', 'status'); section.append(result)
  const actions = node('div', '', 'actions')
  const decide = accepted => async () => {
    if (accepted && !matches) throw new Error('Select an original file that matches the recorded hash before accepting.')
    await mutate(() => {
      const current = entryFor(id)
      if (current[0] !== 2 || current[2] !== revision) throw new Error('The submission changed. Load it again before reviewing.')
      demoEntries.set(String(id), [accepted ? 3 : 4, digest, revision])
    }, 'review', [id, contributor, accepted, revision], accepted ? `Accept task #${id + 1n} evidence` : `Request changes for task #${id + 1n}`)
    $('#review-result').replaceChildren()
  }
  accept = button(actions, demo ? 'Accept matching file · demo' : 'Review acceptance transaction', decide(true), { write: true, blocked: true })
  button(actions, demo ? 'Request changes · demo' : 'Review request for changes', decide(false), { secondary: true, write: true })
  section.append(actions); parent.append(section)
}
function renderTask(task, id, entry = [0]) {
  const [state, digest, revision = 0n] = entry
  const card = node('article', '', 'card'); card.dataset.task = String(id + 1n)
  const main = node('div', '', 'card-main'), content = node('div')
  const meta = node('div', '', 'task-meta')
  meta.append(node('span', `${demo ? 'SAMPLE · ' : ''}TASK ${String(id + 1n).padStart(2, '0')}`, 'task-number'), node('span', state ? STATUS[state] : task.open ? 'Open' : 'Closed', `badge state-${state}${!task.open && !state ? ' closed' : ''}`))
  if (!task.open && state) meta.append(node('span', 'Closed to new claims', 'badge closed'))
  content.append(meta, node('h3', task.title), node('p', task.instructions, 'instructions'))
  main.append(icon(task.icon), content); card.append(main)
  const bottom = node('div', '', 'card-bottom')
  if (state === 0) {
    bottom.append(node('p', !task.open ? 'New claims are closed. Existing contributors can still submit.' : demo ? 'Try a sample claim. In live mode, Agent ID is required.' : 'Agent ID is checked on-chain for each claim.'))
    if (task.open) button(bottom, demo ? 'Claim sample task ↗' : account ? 'Review claim in wallet ↗' : 'Connect to claim ↗', async () => {
      if (!demo && !account) return connect()
      await mutate(() => demoEntries.set(String(id), [1, `0x${'0'.repeat(64)}`, 0n]), 'claim', [id], `Claim task #${id + 1n}`)
    }, { write: true, blocked: !demo && !!account && !holdsAgentId })
  } else if (state === 1 || state === 4) {
    bottom.append(node('p', state === 4 ? 'Changes requested. Update your report and record the revised file’s hash.' : 'Task claimed. Complete your field check, then select a report below.'))
  } else if (state === 2) bottom.append(node('p', 'Awaiting curator review. Send the original file privately using the task instructions.'))
  else bottom.append(node('p', 'Evidence accepted. Your contribution is complete.'))
  card.append(bottom)
  if (state >= 2) {
    const details = node('details', '', 'card-work')
    details.append(node('summary', `Recorded evidence · version ${revision}`), node('p', digest, 'digest'))
    card.append(details)
  }
  if (state === 1 || state === 4) {
    const work = node('div', '', 'card-work')
    work.append(node('h4', state === 4 ? 'Select your revised evidence' : 'Select your evidence'), node('p', 'The file is hashed on this device with Keccak-256. Only the hash is recorded; send the original file privately to the curator.'))
    let selected, submit, preview
    const picker = filePicker(work, 'Evidence report', next => { selected = next; preview.replaceChildren(); submit.dataset.blocked = String(!next || (!demo && !holdsAgentId)); syncControls() })
    const actions = node('div', '', 'actions')
    if (demo) button(actions, state === 4 ? 'Use revised sample report' : 'Use sample report', () => picker.select(new File([`FieldNotes DEMO ONLY\nTask ${id + 1n}\n${state === 4 ? 'Revision: added the observation date and access details.' : 'Sample observation for the local demo.'}\n`], state === 4 ? 'revised-sample-report.txt' : 'sample-report.txt', { type: 'text/plain' })), { secondary: true })
    submit = button(actions, 'Review evidence submission →', () => {
      if (!selected) throw new Error('Select an evidence file first.')
      const captured = selected
      preview.replaceChildren(node('strong', `Record evidence for task #${id + 1n}`), node('p', `File: ${captured.name}`), node('p', captured.digest, 'digest'), node('p', demo ? 'Demo preview. No wallet, gas, upload, or on-chain record.' : 'BNB Smart Chain · zero BNB value, plus network gas. Check this task and file hash in your wallet.'))
      const confirmActions = node('div', '', 'actions')
      button(confirmActions, demo ? 'Record hash · demo' : 'Confirm in wallet', async () => {
        if (selected !== captured) throw new Error('The selected file changed. Review the new hash first.')
        await mutate(() => { demoEntries.set(String(id), [2, captured.digest, revision + 1n]); demoEvidence.set(String(id), captured.file) }, 'submitEvidence', [id, captured.digest], `Submit evidence for task #${id + 1n}`)
      }, { write: true })
      button(confirmActions, 'Back', () => preview.replaceChildren(), { secondary: true })
      preview.append(confirmActions)
    }, { blocked: true, write: true })
    preview = node('div', '', 'transaction-review')
    work.append(actions, preview); card.append(work)
    if (!demo && !holdsAgentId) work.append(node('p', 'An Agent ID must be verified before this address can submit evidence.'))
  }
  if (demo && state === 2) reviewControls(card, id, 'demo-contributor', entry)
  if (isCurator && task.open) {
    const management = node('div', '', 'card-work')
    button(management, demo ? 'Close to new claims · demo' : 'Review closing transaction', async () => mutate(() => { task.open = false }, 'close', [id], `Close task #${id + 1n} to new claims`), { secondary: true, write: true })
    card.append(management)
  }
  return card
}
function clearIdentity() {
  holdsAgentId = false; isCurator = false; verification = account ? 'checking' : 'disconnected'
  $('#curator').hidden = true; $('#curator-link').hidden = true
  $('#review-result').replaceChildren()
  $('#lookup-result').replaceChildren()
}
function connection(detail) {
  if (demo) return
  $('#connection-title').textContent = configError ? 'The live board needs a configuration fix.' : !account ? 'Explore the board. Connect to contribute.' : verification === 'checking' ? 'Checking this address’s Agent ID…' : verification === 'verified' ? 'Agent ID verified for this address.' : verification === 'missing' ? 'This address has no Agent ID.' : 'Agent ID verification could not complete.'
  $('#connection-detail').textContent = detail ?? (account ? `${account} · ${isCurator ? 'Board curator. ' : ''}${verification === 'verified' ? 'Claims and evidence are checked again on-chain.' : verification === 'missing' ? 'Switch to an address that holds an Agent ID. You can still read the board.' : 'Check your RPC connection and refresh. This is not a zero-balance result.'}` : 'Live board on BNB Smart Chain · chain ID 56. Connect the address that holds your Agent ID to claim and submit evidence.')
}
async function refresh() {
  const version = ++refreshVersion, viewer = account
  clearIdentity(); connection()
  $('#board-status').textContent = 'Loading field tasks…'
  board.setAttribute('aria-busy', 'true'); board.replaceChildren(node('p', demo ? 'Loading sample tasks…' : 'Loading tasks from BNB Smart Chain…', 'empty'))
  try {
    if (configError) throw configError
    if (demo) {
      isCurator = true; count = BigInt(demoTasks.length)
      rows = demoTasks.map((task, i) => ({ task, id: BigInt(i), entry: entryFor(BigInt(i)) }))
    } else {
      if (await client.getChainId() !== 56) throw new Error('The RPC is connected to the wrong chain. Configure a BNB Smart Chain endpoint (chain ID 56).')
      const [registry, curator, total] = await Promise.all([read('agentId'), read('curator'), read('taskCount')])
      try { await read('entries', [0n, '0x0000000000000000000000000000000000000000']) } catch { throw new Error('This contract is unavailable or uses the earlier FieldNotes ABI. Check its address and RPC. The current app requires revision-bound review; see README migration notes.') }
      if (registry.toLowerCase() !== REGISTRY) throw new Error('This board uses a different Agent ID registry. Check the configured FieldNotes contract address.')
      if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('The board has too many tasks for this viewer.')
      const ids = taskIds(total, page)
      const [tasks, entries, balanceResult, walletChain] = await Promise.all([
        Promise.all(ids.map(id => read('getTask', [id]))),
        viewer ? Promise.all(ids.map(id => read('entries', [id, viewer]))) : [],
        viewer ? client.readContract({ address: REGISTRY, abi: [{ type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] }], functionName: 'balanceOf', args: [viewer] }).then(balance => ({ balance }), error => ({ error })) : {},
        viewer && window.ethereum ? window.ethereum.request({ method: 'eth_chainId' }).catch(() => undefined) : undefined,
      ])
      if (version !== refreshVersion) return
      count = total; rows = tasks.map((task, i) => ({ task, id: ids[i], entry: entries[i] }))
      holdsAgentId = balanceResult.balance > 0n
      verification = !viewer ? 'disconnected' : balanceResult.error ? 'failed' : holdsAgentId ? 'verified' : 'missing'
      isCurator = !!viewer && viewer.toLowerCase() === curator.toLowerCase()
      connection(walletChain && Number(walletChain) !== 56 ? `${viewer} · Your wallet is on another network. Switch to BNB Smart Chain (56) before signing. ${verification === 'failed' ? 'Agent ID lookup also failed; refresh to retry.' : holdsAgentId ? 'Agent ID verified on BNB Smart Chain.' : 'This address has no Agent ID on BNB Smart Chain.'}` : undefined)
    }
    if (version !== refreshVersion) return
    board.replaceChildren(...rows.map(({ task, id, entry }) => renderTask(task, id, entry)))
    if (!rows.length) {
      const empty = node('div', '', 'empty')
      empty.append(node('h3', 'No field tasks yet.'), node('p', isCurator ? 'Publish the first task in Curator tools below. Include where to observe and how to share the original report.' : 'The curator hasn’t published any tasks. Check back soon or refresh the board.'))
      board.append(empty)
    }
    $('#board-status').textContent = `Board ready. ${rows.length} tasks displayed.`
    $('#task-count').textContent = `${count} ${demo ? 'sample tasks' : count === 1n ? 'task' : 'tasks'}`
    $('#pagination').hidden = demo || count <= BigInt(PAGE_SIZE)
    $('#newer').dataset.blocked = String(page === 0)
    $('#older').dataset.blocked = String(BigInt(page + 1) * BigInt(PAGE_SIZE) >= count)
    $('#page-info').textContent = `Page ${page + 1} of ${Math.max(1, Math.ceil(Number(count) / PAGE_SIZE))}`
    $('#jump').hidden = demo || !count
    $('#curator').hidden = !isCurator; $('#curator-link').hidden = !isCurator
    syncControls()
  } catch (error) {
    if (version !== refreshVersion) return
    clearIdentity(); verification = account ? 'failed' : 'disconnected'; connection(configError?.message)
    const empty = node('div', '', 'empty')
    empty.append(node('h3', configError ? 'Check the app configuration' : 'We couldn’t load the board'), node('p', configError ? 'Update your local settings, then restart Vite. Leave the board address empty to return to the demo.' : describeError(error)))
    if (!configError) button(empty, 'Try loading again', refresh, { secondary: true })
    board.replaceChildren(empty)
    $('#pagination').hidden = true; $('#jump').hidden = true; $('#task-count').textContent = ''
    $('#board-status').textContent = 'The board could not load.'
    if (!configError) notice(describeError(error), 'error')
  } finally { if (version === refreshVersion) board.setAttribute('aria-busy', 'false') }
}
async function setAccount(next) {
  ++session; ++refreshVersion; account = next && isAddress(next) ? getAddress(next) : undefined
  clearIdentity()
  $('#wallet').textContent = account ? `${account.slice(0, 6)}…${account.slice(-4)}` : 'Connect wallet'
  $('#wallet').title = account ? 'Connected address. Switch accounts in your wallet.' : 'Connect a browser wallet'
  await refresh()
}
async function connect() {
  if (!window.ethereum) throw new Error('No browser wallet was found. Open this page in a wallet-enabled browser, or use the local Agentic Wallet CLI preview helper described below.')
  const [next] = await window.ethereum.request({ method: 'eth_requestAccounts' })
  if (!next) throw new Error('No account was selected. Open your wallet and choose a signing address.')
  await setAccount(next)
}
$('#wallet').hidden = demo || !!configError
$('#wallet').addEventListener('click', () => void run(connect))
$('#mode').textContent = configError ? 'Configuration error' : demo ? 'Demo · sample board' : 'Live · BNB Smart Chain'
$('#lookup').hidden = demo || !!configError
$('#reset-demo').hidden = !demo
$('#refresh').hidden = demo || !!configError
$('#refresh').addEventListener('click', () => void run(refresh))
$('#reset-demo').addEventListener('click', () => void run(async () => { demoEntries.clear(); demoEvidence.clear(); demoTasks.splice(3); demoTasks.forEach(task => { task.open = true }); notice('Demo reset. All sample contributions were cleared.'); await refresh() }))
$('#footer-mode').textContent = demo ? 'Local demo. No live activity claimed.' : 'Live activity has not been verified by this app.'
$('#newer').addEventListener('click', () => void run(async () => { page = Math.max(0, page - 1); await refresh() }))
$('#older').addEventListener('click', () => void run(async () => { ++page; await refresh() }))
$('#jump').addEventListener('submit', event => { event.preventDefault(); const data = new FormData(event.currentTarget); void run(async () => { const id = taskNumber(data.get('task')); if (id >= count) throw new Error('That task has not been published. Check its number.'); page = Number((count - 1n - id) / BigInt(PAGE_SIZE)); await refresh(); document.querySelector(`[data-task="${id + 1n}"]`)?.scrollIntoView({ block: 'start' }) }) })
$('#publish button').dataset.write = 'true'
$('#publish').addEventListener('submit', event => {
  event.preventDefault(); const form = event.currentTarget, data = new FormData(form)
  void run(async () => {
    const title = textWithinBytes(data.get('title'), 96, 'Title'), instructions = textWithinBytes(data.get('instructions'), 720, 'Instructions')
    await mutate(() => demoTasks.push({ title, instructions, open: true }), 'publish', [title, instructions], 'Publish task')
    form.reset()
  })
})
$('#review').addEventListener('input', () => $('#review-result').replaceChildren())
$('#review').addEventListener('submit', event => {
  event.preventDefault(); const data = new FormData(event.currentTarget)
  void run(async () => {
    const id = taskNumber(data.get('task')), contributor = data.get('contributor').trim()
    if (id >= count) throw new Error('That task has not been published. Check its number.')
    if (!demo && !isAddress(contributor)) throw new Error('Enter a valid contributor address starting with 0x.')
    const version = session
    const snapshot = demo ? entryFor(id) : await read('entries', [id, getAddress(contributor)])
    if (version !== session) return
    $('#review-result').replaceChildren(node('p', `Task #${id + 1n} · ${demo ? 'sample contributor' : getAddress(contributor)}`, 'digest'))
    reviewControls($('#review-result'), id, demo ? contributor : getAddress(contributor), snapshot)
  })
})
if (demo) {
  $('#curator-explainer').textContent = 'Demo curator tools. Publish and close sample tasks here, or try reviewing a submitted report directly on its card. All changes reset on reload.'
  $('#publish button').textContent = 'Publish sample task · demo'
  $('#review input[name=contributor]').value = 'demo-contributor'
} else if (!configError) {
  window.ethereum?.on?.('accountsChanged', ([next]) => { void setAccount(next) })
  window.ethereum?.on?.('disconnect', () => { void setAccount(undefined) })
  window.ethereum?.on?.('chainChanged', () => { void setAccount(account) })
}
void refresh()

$('#lookup-form').addEventListener('submit', event => {
  event.preventDefault()
  const data = new FormData(event.currentTarget)
  void run(async () => {
    const id = taskNumber(data.get('task')), contributor = data.get('contributor').trim()
    if (!isAddress(contributor)) throw new Error('Enter a valid contributor address starting with 0x.')
    const version = session
    $('#lookup-result').textContent = 'Loading contribution…'
    let entry
    try {
      entry = await read('entries', [id, getAddress(contributor)])
      await read('getTask', [id])
    } catch (error) { $('#lookup-result').textContent = 'Could not load this contribution. Check the task number and connection, then try again.'; throw error }
    if (version !== session) return
    $('#lookup-result').replaceChildren(node('p', `Task #${id + 1n} · ${STATUS[entry[0]]} · version ${entry[2]}`), node('p', entry[0] >= 2 ? entry[1] : 'No evidence recorded yet.', 'digest'))
  })
})
