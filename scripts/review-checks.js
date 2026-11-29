// Runs only inside the generated offline QA page, never the public build.
async function runDemoChecks(frame, report) {
  const win = frame.contentWindow, doc = frame.contentDocument
  const waitFor = async (predicate, label) => {
    for (let i = 0; i < 80; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 25)) }
    throw new Error(`Timed out: ${label}`)
  }
  const assert = (value, label) => { if (!value) throw new Error(label); report(`PASS ${label}`) }
  const click = async (label, root = doc) => {
    const button = [...root.querySelectorAll('button')].find(b => b.textContent === label)
    if (!button || button.disabled) throw new Error(`Unavailable button: ${label}`)
    button.click(); await new Promise(resolve => setTimeout(resolve, 10))
  }
  const card = () => doc.querySelector('[data-task="1"]')
  const select = async (input, content, name) => {
    const file = new win.File([content], name, { type: 'text/plain' }), transfer = new win.DataTransfer()
    transfer.items.add(file); input.files = transfer.files; input.dispatchEvent(new win.Event('change', { bubbles: true }))
    await new Promise(resolve => setTimeout(resolve, 30))
  }
  await waitFor(() => card(), 'board ready')
  assert(!doc.querySelector('#wallet').offsetWidth, 'demo works without wallet access')
  for (const width of [360, 768, 1440]) {
    frame.style.width = width + 'px'; await new Promise(resolve => setTimeout(resolve, 50))
    assert(win.innerWidth === width, `${width}px: viewport width confirmed`)
    assert(doc.documentElement.scrollWidth === win.innerWidth, `${width}px: no horizontal scroll`)
    const fields = [...doc.querySelectorAll('button,input,textarea')].filter(el => el.getClientRects().length)
    assert(fields.every(el => el.getBoundingClientRect().height >= 44), `${width}px: controls meet 44px target`)
  }
  await click('Claim sample task ↗', card())
  assert(card().textContent.includes('Claimed'), 'claim updates contribution state')
  let input = card().querySelector('input[type=file]')
  await select(input, '', 'empty.txt')
  assert(doc.querySelector('#status').textContent.includes('empty'), 'empty file gets a useful error')
  const large = new win.File([new Uint8Array(20 * 1024 * 1024 + 1)], 'large.txt'), transfer = new win.DataTransfer()
  transfer.items.add(large); input.files = transfer.files; input.dispatchEvent(new win.Event('change', { bubbles: true }))
  await new Promise(resolve => setTimeout(resolve, 30))
  assert(doc.querySelector('#status').textContent.includes('too large'), 'oversize file gets a useful error')
  await click('Use sample report', card())
  await waitFor(() => ![...card().querySelectorAll('button')].find(b => b.textContent === 'Review evidence submission →').disabled, 'hash ready')
  assert(card().textContent.includes('sample-report.txt'), 'selected filename is visible')
  await click('Review evidence submission →', card())
  assert(card().textContent.includes('No wallet, gas, upload, or on-chain record'), 'submission has a distinct review step')
  await click('Record hash · demo', card())
  assert(card().textContent.includes('Awaiting review'), 'submission waits for curator review')
  assert([...card().querySelectorAll('button')].find(b => b.textContent === 'Accept matching file · demo').disabled, 'acceptance requires original evidence')
  await click('Request changes · demo', card())
  assert(card().textContent.includes('Changes requested'), 'curator can request changes')
  await click('Use revised sample report', card())
  await click('Review evidence submission →', card())
  await click('Record hash · demo', card())
  assert(card().textContent.includes('version 2'), 'resubmission records the next revision')
  input = card().querySelector('input[type=file]')
  await select(input, 'wrong file', 'wrong.txt')
  assert(card().textContent.includes('File does not match'), 'wrong original cannot be accepted')
  assert([...card().querySelectorAll('button')].find(b => b.textContent === 'Accept matching file · demo').disabled, 'mismatch keeps acceptance disabled')
  await select(input, 'FieldNotes DEMO ONLY\nTask 1\nRevision: added the observation date and access details.\n', 'revised-report.txt')
  assert(card().textContent.includes('File matches the recorded hash'), 'correct original verifies locally')
  await click('Use submitted file · demo', card())
  await click('Accept matching file · demo', card())
  assert(card().textContent.includes('Accepted'), 'revised evidence can be accepted')
  await click('Close to new claims · demo', card())
  assert(card().textContent.includes('Closed to new claims'), 'closing preserves existing contribution')
  const title = doc.querySelector('#publish [name=title]'), instructions = doc.querySelector('#publish [name=instructions]')
  title.value = '<img src=x onerror=alert(1)>'; instructions.value = '<script>bad()</script>'
  doc.querySelector('#publish').requestSubmit(); await new Promise(resolve => setTimeout(resolve, 30))
  assert(doc.querySelector('[data-task="4"]').textContent.includes(title.value || '<img'), 'published text is visible')
  assert(!doc.querySelector('[data-task="4"] img, [data-task="4"] script'), 'task text is rendered safely')
  await click('Reset demo')
  assert(doc.querySelectorAll('[data-task]').length === 3 && card().textContent.includes('Open'), 'reset restores all sample tasks')
  const focusTarget = card().querySelector('button'); focusTarget.focus()
  assert(doc.activeElement === focusTarget && win.getComputedStyle(focusTarget).outlineStyle !== 'none', 'keyboard focus remains visible')
  report('DONE: demo workflow, evidence verification, curator controls and responsive checks passed.')
}

async function runLiveChecks(frame, report) {
  const win = frame.contentWindow, doc = frame.contentDocument, qa = win.__fieldnotesQA
  const waitFor = async (predicate, label) => { for (let i=0;i<240;i++){if(predicate())return;await new Promise(r=>setTimeout(r,25))}throw new Error(`Timed out: ${label}`) }
  const assert = (condition, label) => { if(!condition)throw new Error(label);report(`PASS ${label}`) }
  const click = label => { const b=[...doc.querySelectorAll('button')].find(b=>b.textContent===label);if(!b||b.disabled)throw new Error('Unavailable: '+label);b.click() }
  await waitFor(()=>doc.querySelector('#board').textContent.includes('No field tasks yet.'),'empty live board')
  assert(!doc.querySelector('#wallet').hidden,'live board offers wallet connection')
  assert(doc.querySelector('#board').textContent.includes('No field tasks yet.'),'empty state explains what happens next')
  qa.reject=true;click('Connect wallet')
  await waitFor(()=>doc.querySelector('#status').textContent.includes('cancelled'),'wallet rejection')
  assert(doc.querySelector('#status').textContent.includes('Nothing was sent'),'wallet rejection is recoverable')
  qa.reject=false;click('Connect wallet')
  await waitFor(()=>!doc.querySelector('#curator').hidden,'curator verified')
  assert(doc.querySelector('#connection-title').textContent.includes('Agent ID verified'),'Agent ID holder is verified')
  assert(!doc.querySelector('#curator').hidden,'curator tools appear for the curator')
  assert(!doc.querySelector('#status').textContent.includes('cancelled'),'successful retry clears stale wallet error')
  for(const width of [360,768,1440]){frame.style.width=width+'px';await new Promise(r=>setTimeout(r,30));assert(doc.documentElement.scrollWidth===width,`${width}px: live wallet status fits without horizontal scroll`)}
  qa.count=101;qa.emit('accountsChanged',[qa.curator])
  await waitFor(()=>doc.querySelector('[data-task="101"]'),'large board')
  click('Older tasks')
  await waitFor(()=>doc.querySelector('[data-task="89"]'),'older tasks')
  assert(!!doc.querySelector('[data-task="89"]'),'pagination reaches tasks outside newest page')
  doc.querySelector('#jump input').value='1';doc.querySelector('#jump').requestSubmit()
  await waitFor(()=>doc.querySelector('[data-task="1"]'),'oldest task')
  assert(!!doc.querySelector('[data-task="1"]'),'direct lookup reaches oldest task after 101 publications')
  // Transaction simulation reaches the mock wallet, which rejects every write.
  click('Review claim in wallet ↗')
  await waitFor(()=>doc.querySelector('#status').textContent.includes('cancelled'),'transaction rejected')
  assert(doc.querySelector('[data-task="1"]').textContent.includes('Open'),'rejected write never reports success')
  qa.registryError=true;qa.emit('accountsChanged',[qa.curator])
  assert(doc.querySelector('#curator').hidden,'account events clear stale curator tools synchronously')
  await waitFor(()=>doc.querySelector('#connection-title').textContent.includes('could not complete'),'registry failure')
  assert(!doc.querySelector('#connection-title').textContent.includes('has no Agent ID'),'registry error is not shown as zero balance')
  qa.registryError=false;qa.balance=0;qa.accounts=[qa.guest];qa.emit('accountsChanged',qa.accounts)
  await waitFor(()=>doc.querySelector('#connection-title').textContent.includes('has no Agent ID'),'guest identity')
  assert(doc.querySelector('#curator').hidden,'guest cannot see curator tools')
  assert([...doc.querySelectorAll('#board [data-write]')].every(b=>b.disabled),'guest contributor writes stay disabled')
  qa.balance=1;qa.chain='0x1';qa.emit('chainChanged',qa.chain)
  await waitFor(()=>doc.querySelector('#connection-detail').textContent.includes('another network'),'wrong network')
  assert(doc.querySelector('#connection-detail').textContent.includes('BNB Smart Chain (56)'),'network changes have actionable feedback')
  qa.accounts=[];qa.emit('disconnect',{})
  await waitFor(()=>doc.querySelector('#wallet').textContent==='Connect wallet','disconnect')
  assert(doc.querySelector('#curator').hidden,'disconnect clears role state')
  const provider=win.ethereum;Object.defineProperty(win,'ethereum',{value:undefined,configurable:true});click('Connect wallet');await waitFor(()=>doc.querySelector('#status').textContent.includes('No browser wallet'),'absent wallet');assert(doc.querySelector('#status').textContent.includes('CLI preview helper'),'missing provider offers the CLI route');Object.defineProperty(win,'ethereum',{value:provider,configurable:true});
  qa.rpcError=true;click('Refresh board')
  await waitFor(()=>doc.querySelector('#board').textContent.includes('couldn’t load'),'RPC error')
  assert(doc.querySelector('#board').textContent.includes('Try loading again'),'RPC error provides a retry action')
  qa.rpcError=false;click('Try loading again')
  await waitFor(()=>doc.querySelector('[data-task="1"]'),'RPC recovery')
  assert(!!doc.querySelector('[data-task="1"]'),'board recovers after RPC failure')
  report('DONE: local mock wallet and live UI checks passed. No real signing or network traffic.')
}
