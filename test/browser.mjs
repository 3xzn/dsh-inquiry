// Optional browser check. Set INQUIRY_BROWSER_DEPS to a folder containing
// node_modules/{react,react-dom,playwright-core,esbuild}, BROWSER_EXE to Edge/Chrome.
import { createRequire } from 'node:module'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { openMemory } from '../memory.js'
import { createActionRoute, createActionWrites } from '../actions.js'
const deps = resolve(process.env.INQUIRY_BROWSER_DEPS || '.')
const require = createRequire(join(deps, 'package.json'))
const {chromium} = require('playwright-core')
const react = require('esbuild').buildSync({
  stdin:{ resolveDir:deps, contents:`
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    const slots={}
    window.__ModuleLoader__={load({factory}){
      factory(()=>React).apply({slots:{
        inject(k,f){return f()}, register({id},fn){slots[id]=fn;return ()=>{}}
      }})
      const props={sessionId:'session',messageId:'reply'}
      for (const id of ['dsh-inquiry-actions','dsh-inquiry-viewer']) {
        createRoot(document.querySelector('#'+id)).render(React.createElement(slots[id],props))
      }
    }}` }, bundle:true, write:false, platform:'browser',
}).outputFiles[0].contents
const homeDir=mkdtempSync(join(tmpdir(),'inquiry-browser-'))
const m=openMemory({homeDir})
const read=createActionRoute(m)
const writes=createActionWrites(m)
const server=createServer(async (req,res)=>{
  const url=new URL(req.url,'http://'+req.headers.host)
  const write=writes.find(w=>w.path===url.pathname)
  if(write) return write.handler(req,res)
  if(url.pathname.startsWith('/api/')){
    const result=await read.resource(new Request(url))
    res.writeHead(result.status, Object.fromEntries(result.headers))
    return res.end(await result.text())
  }
  if(url.pathname==='/react.js') return res.end(react)
  if(url.pathname==='/client.js') return res.end(readFileSync(new URL('../client.js',import.meta.url)))
  if(url.pathname==='/test/fold-fixture.html') return res.end(readFileSync(new URL('./fold-fixture.html',import.meta.url)))
  if(url.pathname!=='/') return res.writeHead(204).end()
  res.end('<!doctype html><meta charset="utf-8"><style>body{margin:12vh 10vw;font:16px sans-serif;color-scheme:light dark}*{box-sizing:border-box}</style><div id="dsh-inquiry-actions"></div><div id="dsh-inquiry-viewer"></div><script src="/react.js"></script><script src="/client.js"></script>')
})
let browser
try {
  m.saveSession('session',{topic:'音乐'})
  const event=data=>m.recordEvent({sessionId:'session',domains:['音乐'],...data})
  const q=event({kind:'question',object:'休止',question:'为什么这里的停顿听起来很紧张？',sourceKind:'he_asked',
    quote:'这里一停顿我反而紧张',objectType:'听觉体验',intent:'学会自己听出差异'})
  const a=event({kind:'answer',messageId:'reply',situation:'先听原段，再提示低音',response:'注意到停顿前的低音',result:'延迟解决'})
  const g=m.recordGround({content:'属七和弦还没有解决',source:'总谱第 8 小节'})
  const l=m.recordLine({questionId:q.id,answerEventId:a.id,grounds:[g],connection:'停顿延长了对下一拍的期待',result:'张力保留到了下一拍。'})
  event({kind:'question',sourceKind:'he_asked',follows:a.id,object:'和声',question:'换掉低音还会这样吗？'})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const root='http://127.0.0.1:'+server.address().port
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true})
  const page=await browser.newPage({viewport:{width:1200,height:800}})
  page.setDefaultTimeout(4500)
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  await page.goto(root+'/test/fold-fixture.html')
  await page.waitForFunction(()=>['PASS','FAIL','THREW'].includes(document.title))
  assert.equal(await page.title(),'PASS',await page.locator('#results').innerText())
  console.log('PASS fold fixture')
  await page.goto(root)
  const click=name=>page.getByRole('button',{name,exact:true}).first().click()
  const seen=text=>page.getByText(text,{exact:false}).first().waitFor()
  await click('理解与否')
  await page.locator('.dsh-inquiry-pill-detail').click()
  await seen(g.content)
  await click('不理解')
  await page.locator('button[aria-pressed=true]').filter({hasText:'不理解'}).waitFor()
  assert(m.openQuestions().ids.includes(l.id))
  await click('不理解')
  await page.locator('.dsh-inquiry-status').filter({hasText:'待确认'}).waitFor()
  assert.equal(m.read('line',l.id).status,'proposed')
  await page.keyboard.press('Escape')
  console.log('PASS feedback and undo')
  await page.locator('.dsh-inquiry-view-btn').click()
  await seen(q.question)
  await click('论证')
  await seen(g.content)
  await click('发生')
  await seen(q.quote)
  await seen(a.situation)
  async function capture(name){
    if(process.env.INQUIRY_SHOTS) await page.screenshot({path:join(process.env.INQUIRY_SHOTS,name+'.png')})
    assert.equal(await page.locator('.dsh-inquiry-viewer').evaluate(el=>el.scrollWidth<=el.clientWidth+2),true)
  }
  await capture('desktop')
  await click('追问')
  await seen('换掉低音')
  await page.setViewportSize({width:390,height:800})
  await page.emulateMedia({colorScheme:'dark'})
  await capture('mobile')
  await click('待继续')
  await page.locator('.dsh-inquiry-entry').filter({hasText:q.question}).waitFor({state:'detached'})
  await seen('换掉低音')
  await page.keyboard.press('Escape')
  await page.locator('.dsh-inquiry-viewer').waitFor({state:'detached'})
  await page.locator('.dsh-inquiry-view-btn').click()
  await seen('换掉低音')
  assert.deepEqual(errors,[])
  console.log('PASS depths, followup, responsive panel, pending, Escape and reopen')
} finally {
  await browser?.close()
  server.close()
  m.close()
  rmSync(homeDir,{recursive:true,force:true})
}
