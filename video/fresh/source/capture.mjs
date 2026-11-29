// Capture fresh mobile-viewport screenshots of the "Check an accessible entrance" demo workflow using Brave CDP.
import { spawn } from 'node:child_process'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const FRESH_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO_ROOT = path.resolve(FRESH_ROOT, '../..')
const CAPTURES_DIR = path.join(FRESH_ROOT, 'captures')
const EVIDENCE_FILE = path.join(FRESH_ROOT, 'assets/entrance-check.txt')
const BRAVE_BIN = process.env.BROWSER_EXECUTABLE || '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'

let appUrl = process.argv[2]
if (!appUrl) {
  const out = execFileSync('npm', ['run', 'review'], { cwd: REPO_ROOT, encoding: 'utf8' })
  const file = out.match(/Offline demo: (.+)/)?.[1]
  if (!file) throw new Error('Could not locate self-contained demo URL.')
  appUrl = pathToFileURL(file.trim()).href
}

await fs.mkdir(CAPTURES_DIR, { recursive: true })
const profile = '/tmp/fieldnotes-brave-capture'
await fs.rm(profile, { recursive: true, force: true })

const proc = spawn(BRAVE_BIN, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  '--remote-debugging-port=9231',
  `--user-data-dir=${profile}`,
  'about:blank'
], { stdio: ['ignore', 'pipe', 'pipe'] })

let wsUrl
for (let i = 0; i < 40; i++) {
  await new Promise(r => setTimeout(r, 250))
  try {
    const res = await fetch('http://127.0.0.1:9231/json/list')
    const pages = await res.json()
    if (pages[0]?.webSocketDebuggerUrl) { wsUrl = pages[0].webSocketDebuggerUrl; break }
  } catch {}
}
if (!wsUrl) { proc.kill('SIGTERM'); throw new Error('Brave CDP failed to start') }

const ws = new WebSocket(wsUrl)
await new Promise(r => ws.addEventListener('open', r, { once: true }))
let id = 0
const call = (method, params = {}) => new Promise((resolve, reject) => {
  const cid = ++id
  const handler = e => {
    const msg = JSON.parse(e.data)
    if (msg.id === cid) {
      ws.removeEventListener('message', handler)
      if (msg.error) reject(new Error(msg.error.message))
      else resolve(msg.result)
    }
  }
  ws.addEventListener('message', handler)
  ws.send(JSON.stringify({ id: cid, method, params }))
})

const evalJs = async expr => {
  const r = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails))
  return r.result?.value
}

const sleep = ms => new Promise(r => setTimeout(r, ms))
const dpr = 3

try {
  await call('Page.enable')
  await call('DOM.enable')
  await call('Emulation.setDeviceMetricsOverride', { width: 360, height: 1000, deviceScaleFactor: dpr, mobile: true })
  await call('Page.navigate', { url: appUrl })
  await sleep(900)

  const mode = await evalJs('document.querySelector("#mode")?.textContent')
  if (!mode?.includes('Demo')) throw new Error('Capture is allowed only in demo mode.')

  await evalJs(`(() => {
    const title = document.querySelector('#publish [name=title]')
    const inst = document.querySelector('#publish [name=instructions]')
    title.value = 'Check an accessible entrance'
    inst.value = 'Sample task: check the public entrance for stairs and any step-free alternative. Stay in public areas. Record what you observe. Share the original report privately with the curator.'
    document.querySelector('#publish').requestSubmit()
  })()`)
  await sleep(400)

  const captureFull = async name => {
    await evalJs('document.activeElement?.blur()')
    await sleep(100)
    const h = await evalJs('document.documentElement.scrollHeight')
    await call('Emulation.setDeviceMetricsOverride', { width: 360, height: h, deviceScaleFactor: dpr, mobile: true })
    await sleep(100)
    const { data } = await call('Page.captureScreenshot', { format: 'png', fromSurface: true })
    await fs.writeFile(path.join(CAPTURES_DIR, name + '.png'), Buffer.from(data, 'base64'))
    await call('Emulation.setDeviceMetricsOverride', { width: 360, height: 1000, deviceScaleFactor: dpr, mobile: true })
  }

  const clickButton = async (selector, textPrefix) => {
    const pos = await evalJs(`(() => {
      const btn = Array.from(document.querySelectorAll('${selector}')).find(b => b.textContent.startsWith('${textPrefix}'))
      if (!btn || btn.disabled) return null
      btn.scrollIntoView({ block: 'center' })
      const r = btn.getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    })()`)
    if (!pos) throw new Error('Button unavailable: ' + textPrefix)
    await sleep(100)
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.x, y: pos.y, button: 'left', clickCount: 1 })
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.x, y: pos.y, button: 'left', clickCount: 1 })
    await sleep(250)
  }

  await captureFull('01-open')
  await clickButton('[data-task="4"] button', 'Claim sample task')
  await captureFull('02-claimed')

  const docNode = await call('DOM.getDocument', { depth: -1 })
  const inputNode = await call('DOM.querySelector', { nodeId: docNode.root.nodeId, selector: '[data-task="4"] input[type=file]' })
  await call('DOM.setFileInputFiles', { nodeId: inputNode.nodeId, files: [EVIDENCE_FILE] })
  await sleep(400)
  await captureFull('03-selected')

  await clickButton('[data-task="4"] button', 'Review evidence submission')
  await captureFull('04-review')

  await clickButton('[data-task="4"] button', 'Record hash')
  await captureFull('05-submitted')
  console.log('Fresh captures saved to', CAPTURES_DIR)
} finally {
  ws.close()
  proc.kill('SIGTERM')
}
