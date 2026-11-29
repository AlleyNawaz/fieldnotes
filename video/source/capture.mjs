// Reproduce the native-browser screenshots using real app controls.
// This script never connects a wallet or calls a live contract.
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const require=createRequire(path.join(root,'package.json'))
const { chromium }=require(process.env.PLAYWRIGHT_MODULE || 'playwright')
let app=process.argv[2]
if(!app){
  const output=execFileSync('npm',['run','review'],{cwd:path.resolve(root,'..'),encoding:'utf8'})
  const file=output.match(/Offline demo: (.+)/)?.[1]
  if(!file)throw new Error('Could not locate the self-contained demo. Pass its file URL as the first argument.')
  app=pathToFileURL(file).href
}
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})})
const page=await browser.newPage({viewport:{width:360,height:1000},deviceScaleFactor:2,isMobile:true})
const errors=[];page.on('pageerror',e=>errors.push(e.message))
const folder=path.join(root,'captures');await fs.mkdir(folder,{recursive:true})
const timelinePath=path.join(root,'source/timeline.json')
const timeline=JSON.parse(await fs.readFile(timelinePath,'utf8'))
const geometry={}
async function box(selector){return page.locator(selector).evaluate(e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y+scrollY,w:r.width,h:r.height}})}
async function camera(id,area){
 const shot=timeline.shots.find(s=>s.id===id)
 shot.crop=area.map(Math.round)
}
async function screenshot(name){
 await page.evaluate(()=>document.activeElement?.blur())
 await page.screenshot({path:path.join(folder,name+'.png'),fullPage:true})
 geometry[name]={article:await box('[data-task="2"]'),main:await box('[data-task="2"] .card-main'),bottom:await box('[data-task="2"] .card-bottom')}
}
try{
 await page.goto(app)
 if(!await page.locator('#mode').innerText().then(s=>s.includes('Demo')))throw new Error('Capture is allowed only in demo mode.')
 await page.getByRole('button',{name:'Reset demo',exact:true}).click()
 await screenshot('01-open')
 let a=geometry['01-open'].article,m=geometry['01-open'].main,b=geometry['01-open'].bottom
 await camera('opening',[a.x*2,a.y*2,(a.x+a.w)*2,(m.y+m.h)*2])
 await camera('claim',[a.x*2,(m.y+m.h-85)*2,(a.x+a.w)*2,(b.y+b.h)*2])
 const card=()=>page.locator('[data-task="2"]')
 await card().getByRole('button',{name:'Claim sample task ↗',exact:true}).click()
 await card().getByText('Claimed',{exact:true}).waitFor()
 await screenshot('02-claimed')
 a=geometry['02-claimed'].article;b=geometry['02-claimed'].bottom
 await camera('claimed',[a.x*2,a.y*2,(a.x+a.w)*2,(b.y+b.h)*2])
 await card().locator('input[type=file]').setInputFiles(path.join(root,'assets/entrance-check.txt'))
 await card().getByRole('button',{name:'Review evidence submission →',exact:true}).waitFor({state:'visible'})
 await page.waitForFunction(()=>!Array.from(document.querySelectorAll('[data-task="2"] button')).find(b=>b.textContent.startsWith('Review evidence submission')).disabled)
 await screenshot('03-selected')
 const info=await box('[data-task="2"] .file-info'),actions=await box('[data-task="2"] .actions')
 await camera('selected',[(info.x-1)*2,info.y*2,(info.x+info.w+1)*2,(actions.y+actions.h)*2])
 await card().getByRole('button',{name:'Review evidence submission →',exact:true}).click()
 await card().getByRole('button',{name:'Record hash · demo',exact:true}).waitFor()
 await screenshot('04-review')
 const r=await box('[data-task="2"] .transaction-review')
 await camera('review',[r.x*2,r.y*2,(r.x+r.w)*2,(r.y+r.h)*2])
 await card().getByRole('button',{name:'Record hash · demo',exact:true}).click()
 await card().getByText('Awaiting review',{exact:true}).waitFor()
 await screenshot('05-submitted')
 a=geometry['05-submitted'].article;b=geometry['05-submitted'].bottom
 await camera('submitted',[a.x*2,a.y*2,(a.x+a.w)*2,(b.y+b.h)*2])
 if(errors.length)throw new Error(errors.join('\n'))
 await fs.writeFile(timelinePath,JSON.stringify(timeline,null,2)+'\n')
 await fs.writeFile(path.join(folder,'capture-geometry.json'),JSON.stringify({viewport:{width:360,height:1000,dpr:2},geometry,errors},null,2)+'\n')
 console.log('Captured the real demo flow. Only cropping metadata was updated; review click-marker positions before rendering if the app layout changes.')
}finally{await browser.close()}
