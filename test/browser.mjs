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
    const h=React.createElement
    const MarkdownText=React.memo(({text,labels})=>h('div',{'data-test-markdown':labels&&labels.code&&labels.code.copyLabel?'ready':'labels-missing'},text))
    window.__ModuleLoader__={load({factory}){
      const shared=name=>name==='react'?React:name==='@deepseek-ai/dsh-client-ui-primitives/client'?{MarkdownText}:{}
      factory(shared).apply({slots:{
        inject(k,f){return f()}, register(def,fn){slots[def.name]={...def,fn};return ()=>{}}
      }})
      const entry=slots['sidebar.panellist']
      const main=slots.main
      if (main.key!==entry.id || slots['conversation.composer.dock'].id!=='dsh-inquiry') throw Error('invalid slot wiring')
      const root=createRoot(document.querySelector('#main'))
      const chat=()=>root.render(h('div',null,
        h(slots['conversation.chat.assistant-actions'].fn,{sessionId:'session',messageId:'reply'}),
        h('div',{className:'dock'},h(slots['conversation.composer.dock'].fn))))
      createRoot(document.querySelector('nav')).render(h('div',null,
        h('button',{onClick:()=>root.render(h(main.fn))},h(entry.fn,{size:18}),entry.label()),
        h('button',{onClick:chat},'返回会话')))
      chat()
    }}` }, bundle:true, write:false, platform:'browser',
}).outputFiles[0].contents
const homeDir=mkdtempSync(join(tmpdir(),'inquiry-browser-'))
const m=openMemory({homeDir})
const read=createActionRoute(m,async()=>[
  {type:'user/message',data:{id:'prompt',source:{kind:'user'},content:[{type:'text',text:'这里一停顿我反而紧张，为什么？'}]}},
  {type:'assistant/message',data:{message:{id:'reply',content:[{type:'text',text:'## 听觉提示\n\n- **低音**：试着听听这一拍的低音。\n- 留意下一拍\n\n```js\nconst beat = 1\n```\n\n$$x^2$$'}]}}}
])
const writes=createActionWrites(m)
const server=createServer(async (req,res)=>{
  const url=new URL(req.url,'http://'+req.headers.host)
  const write=writes.find(w=>w.path===url.pathname)
  if(write) return write.handler(req,res)
  if(url.pathname.startsWith('/api/')){
    const result=await read.resource(new Request(url,{headers:req.headers}))
    res.writeHead(result.status, Object.fromEntries(result.headers))
    return res.end(await result.text())
  }
  if(url.pathname==='/react.js') return res.end(react)
  if(url.pathname==='/client.js') return res.end(readFileSync(new URL('../client.js',import.meta.url)))
  if(url.pathname==='/test/fold-fixture.html') return res.end(readFileSync(new URL('./fold-fixture.html',import.meta.url)))
  if(url.pathname!=='/') return res.writeHead(204).end()
  res.end(`<!doctype html><html lang="${url.searchParams.get('lang')==='en'?'en':'zh'}"><meta charset="utf-8"><style>
  body{margin:0;font:16px "Microsoft YaHei UI","Microsoft YaHei",sans-serif;display:flex;height:100vh;color-scheme:light dark;color:CanvasText;background:Canvas}
  *{box-sizing:border-box}nav{width:226px;background:rgba(128,128,128,.06);padding:20px 12px}
  nav button{background:none;border:none;padding:12px;font:inherit;display:flex;align-items:center;gap:8px}
  #main{min-width:0;flex:1;height:100%;overflow:hidden}
  .dock{transform:translateZ(0);contain:paint;position:fixed;height:128px;bottom:0;overflow:hidden}
  @media(max-width:600px){body{flex-direction:column}nav{width:100%;padding:0}nav div{display:flex}#main{min-height:0}}
  </style><nav></nav><div id="main"></div><script src="/react.js"></script><script src="/client.js"></script>`)
})
let browser
let errors=[]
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
  await click('学习视图')
  await seen(q.question)
  await page.getByLabel('搜索学习记录').fill('停顿 总谱')
  await page.locator('.dsh-inquiry-entry').filter({hasText:'换掉低音'}).waitFor({state:'detached'})
  await page.locator('.dsh-inquiry-entry summary').filter({hasText:q.question}).click()
  await click('查看双方原文')
  await seen('这里一停顿我反而紧张，为什么？')
  await seen('试着听听这一拍的低音。')
  const markdownOriginal=page.locator('.dsh-inquiry-original.is-markdown').filter({hasText:'试着听听这一拍的低音。'}).first()
  await markdownOriginal.locator('[data-test-markdown]').waitFor()
  assert.equal(await markdownOriginal.locator('[data-test-markdown]').getAttribute('data-test-markdown'),'ready')
  const userOriginal=page.locator('.dsh-inquiry-original').filter({hasText:'这里一停顿我反而紧张，为什么？'}).first()
  assert.equal(await userOriginal.locator('[data-test-markdown]').count(),0)
  assert.equal(await userOriginal.locator('.dsh-inquiry-original-text').count(),1)
  console.log('PASS original messages use Markdown only for the AI reply')
  await capture('original')
  await page.getByLabel('搜索学习记录').fill('')
  await seen('换掉低音')
  await page.getByLabel('领域标签').fill('音乐')
  await page.getByRole('listbox',{name:'可选标签'}).getByRole('option',{name:'音乐',exact:true}).click()
  await seen(q.question)
  await page.getByLabel('会话范围').fill('音乐')
  await page.getByRole('listbox',{name:'可选会话'}).getByRole('option',{name:/音乐/}).click()
  await seen('主题 · 索引 · 音乐')
  assert.equal(await page.locator('.dock .dsh-inquiry-viewer, .dsh-inquiry-view-overlay').count(),0)
  await click('论证')
  await seen(g.content)
  await click('发生')
  await seen(q.quote)
  await seen(a.situation)
  async function capture(name){
    if(process.env.INQUIRY_SHOTS) await page.screenshot({path:join(process.env.INQUIRY_SHOTS,name+'.png')})
    assert.equal(await page.locator('.dsh-inquiry-viewer').evaluate(el=>el.scrollWidth<=el.clientWidth+2 && el.clientHeight>innerHeight*.8 && el.clientWidth>innerWidth*.7),true)
  }
  await capture('desktop')
  await page.locator('article').filter({hasText:q.question}).getByRole('button',{name:'查看双方原文'}).click()
  await seen('这里一停顿我反而紧张，为什么？')
  await click('追问')
  await seen('换掉低音')
  await click('地图')
  const byGroup=page.getByRole('group',{name:'分组',exact:true})
  await seen('地图按主标签汇总')
  for(const name of ['时间','问答','追问'])assert(await byGroup.getByRole('button',{name}).isDisabled())
  assert.equal(await byGroup.getByRole('button',{name:'主题'}).getAttribute('aria-pressed'),'true')
  await click('发生')
  await seen('追问 · 发生')
  assert(await byGroup.getByRole('button',{name:'追问'}).isEnabled())
  await click('疑问')
  await page.locator('.dsh-inquiry-extract').filter({hasText:q.question}).waitFor()
  assert.equal(await page.getByText(g.content).count(),0)
  await click('根据')
  await seen(g.content)
  await seen(q.question)
  await click('疑问')
  await seen('只看根据')
  await seen(g.content)
  assert.equal(await page.getByText(q.question).count(),0)
  assert.equal(await page.getByText('换掉低音',{exact:false}).count(),0)
  await click('发生')
  await seen(q.quote)
  await page.setViewportSize({width:390,height:800})
  await page.emulateMedia({colorScheme:'dark'})
  await capture('mobile')
  await click('待继续')
  await page.locator('.dsh-inquiry-entry').filter({hasText:q.question}).waitFor({state:'detached'})
  await seen('换掉低音')
  await click('返回会话')
  await page.locator('.dsh-inquiry-viewer').waitFor({state:'detached'})
  await seen('理解与否')
  await click('学习视图')
  await seen('换掉低音')
  assert.equal(await page.getByLabel('会话范围').inputValue(),'全部会话')
  for(let i=0;i<25;i++)event({kind:'question',question:'第 '+i+' 个额外问题',sourceKind:'he_asked'})
  event({kind:'question',domains:['代数复杂性','计算复杂性'],question:'多项式电路',object:'代数电路',sourceKind:'he_asked'})
  await click('刷新')
  await page.locator('[data-group="数学"] > summary').waitFor()
  await page.locator('[data-group="音乐"] > summary').click()
  await seen('第 24 个额外问题')
  await page.locator('.dsh-inquiry-viewer-counts').scrollIntoViewIfNeeded()
  assert(await page.locator('.dsh-inquiry-viewer-layout').evaluate(el=>el.scrollTop>0))
  await page.setViewportSize({width:1350,height:740})
  await page.locator('.dsh-inquiry-viewer-counts').scrollIntoViewIfNeeded()
  assert(await page.locator('.dsh-inquiry-viewer-main').evaluate(el=>el.scrollTop>0))
  await page.locator('[data-group="音乐"] > summary').click()
  await capture('index')
  await click('地图')
  await seen('主题地图')
  assert.equal(await page.locator('.dsh-inquiry-map-group').count(),2)
  assert.equal(await page.getByRole('button',{name:'代数电路',exact:true}).count(),1)
  await click('索引')
  await page.locator('[data-group="数学"] > summary').waitFor()
  await page.getByLabel('领域标签').fill('计算复杂度')
  await page.getByRole('listbox',{name:'可选标签'}).getByRole('option',{name:'计算复杂度',exact:true}).click()
  await seen('多项式电路')
  await page.getByLabel('领域标签').fill('数学')
  await page.getByRole('listbox',{name:'可选标签'}).getByRole('option',{name:'数学',exact:true}).click()
  await seen('多项式电路')
  assert.equal(await page.locator('button[aria-label^="移除标签 "]').count(),2)
  await page.getByLabel('领域标签').fill('计算复杂度')
  const selectedOption=page.getByRole('listbox',{name:'可选标签'}).getByRole('option',{name:'计算复杂度',exact:true})
  assert.equal(await selectedOption.getAttribute('aria-selected'),'true')
  assert.equal(await selectedOption.isDisabled(),true)
  await page.getByLabel('领域标签').press('Enter')
  assert.equal(await page.locator('button[aria-label^="移除标签 "]').count(),2)
  await page.locator('.dsh-inquiry-entry summary').click()
  await seen('主 · 数学⁺')
  for(let i=0;i<110;i++)event({kind:'question',question:'补充 '+i,sourceKind:'he_asked'})
  await page.getByRole('button',{name:'移除标签 数学',exact:true}).click()
  await page.getByRole('button',{name:'移除标签 数学',exact:true}).waitFor({state:'detached'})
  await page.locator('.dsh-inquiry-loading').waitFor({state:'detached'})
  await page.getByRole('button',{name:'移除标签 计算复杂度',exact:true}).click()
  await page.getByRole('button',{name:'移除标签 计算复杂度',exact:true}).waitFor({state:'detached'})
  await page.locator('.dsh-inquiry-loading').waitFor({state:'detached'})
  await click('下一页')
  await seen('第 2 页')
  await page.getByLabel('搜索学习记录').fill('停顿 总谱')
  await seen(q.question)
  assert.equal(await page.getByText('第 2 页',{exact:false}).count(),0)
  // README example. This uses the real client in a fresh fixture, never a personal library.
  const beat=(domains,question,reason,link,result)=>{
    const ask=event({kind:'question',domains,question,sourceKind:'he_asked'})
    const reply=event({kind:'answer',answerTo:ask.id,result})
    const premise=m.recordGround({content:reason})
    m.recordLine({questionId:ask.id,answerEventId:reply.id,grounds:[premise],connection:link,result})
  }
  beat(['音乐','声学','物理学'],'调琴时，怎样听出两根弦越来越接近？',
    '把两个音的频率从 440 和 442 Hz 调到 440 和 441 Hz。','频率差从 2 Hz 降到 1 Hz。','声音的强弱起伏从每秒两次变成每秒一次。')
  beat(['物理学','声学','音乐'],'两个稳定的音叠在一起，为什么会忽响忽轻？',
    '两个音的频率不同，波峰有时相遇，有时与波谷相遇。','振动交替加强和减弱。','听到的强弱起伏叫作「拍」。')
  await page.setViewportSize({width:1240,height:680})
  await page.emulateMedia({colorScheme:'light'})
  await page.getByLabel('搜索学习记录').fill('')
  await page.getByLabel('领域标签').fill('声学')
  await page.getByRole('listbox',{name:'可选标签'}).getByRole('option',{name:'声学',exact:true}).click()
  for (const field of ['疑问','根据','结果']) await click(field)
  await seen('听到的强弱起伏叫作')
  await seen('从每秒两次')
  assert.equal(await page.locator('.dsh-inquiry-extract').count(),2)
  assert.equal(await page.locator('[data-field^="c"]').count(),0)
  if (process.env.INQUIRY_SHOTS) await page.locator('.dsh-inquiry-viewer').screenshot({path:join(process.env.INQUIRY_SHOTS,'learning-view.png')})
  beat(['Music','Acoustics','Physics'],'When tuning two strings, how can I hear them getting closer?',
    'Tune the strings from 440 and 442 Hz to 440 and 441 Hz.','The frequency difference drops from 2 Hz to 1 Hz.','The sound pulses once a second instead of twice.')
  beat(['Physics','Acoustics','Music'],'Why do two steady tones sound louder and softer together?',
    'The waves drift in and out of phase.','The waves alternately reinforce and cancel each other.','We hear periodic changes in loudness called beats.')
  await page.goto(root+'/?lang=en')
  await click('Understanding')
  await page.locator('.dsh-inquiry-pill-detail').click()
  await seen(g.content)
  await click('I understand')
  await page.locator('button[aria-pressed=true]').filter({hasText:'I understand'}).waitFor()
  await click('I understand')
  await page.locator('.dsh-inquiry-status').filter({hasText:'Unconfirmed'}).waitFor()
  await page.keyboard.press('Escape')
  await click('Learning view')
  await page.getByLabel('Topic tags').fill('acous')
  await page.getByRole('option',{name:'Acoustics',exact:true}).click()
  for (const field of ['Question','Grounds','Result']) await click(field)
  await seen('called beats')
  await seen('once a second')
  const viewer=page.locator('.dsh-inquiry-viewer')
  assert.equal(await page.locator('.dsh-inquiry-extract').count(),2)
  assert.equal(await page.locator('[data-field^="c"]').count(),0)
  assert.doesNotMatch(await viewer.innerText(),/\p{Script=Han}/u)
  if (process.env.INQUIRY_SHOTS) await viewer.screenshot({path:join(process.env.INQUIRY_SHOTS,'learning-view.en.png')})
  await click('Origins')
  await seen('reinforce and cancel')
  await page.getByLabel('Search learning records').fill('WAVES phase')
  await page.locator('.dsh-inquiry-entry').filter({hasText:'tuning two strings'}).waitFor({state:'detached'})
  await seen('called beats')
  await page.setViewportSize({width:390,height:800})
  await page.emulateMedia({colorScheme:'dark'})
  await capture('mobile-en')
  await page.evaluate(()=>{document.documentElement.lang='zh-CN'})
  await seen('查看双方原文')
  assert.equal(await page.getByLabel('搜索学习记录').inputValue(),'WAVES phase')
  await page.evaluate(()=>{document.documentElement.lang='en-GB'})
  await seen('Show original exchange')
  await seen('called beats')
  console.log('PASS English feedback, filters, search, originals and live language switching')
  assert.deepEqual(errors,[])
  console.log('PASS sidebar, main page, searchable scope and multi-tag filters, responsive scrolling, pending, refresh and return')
} catch (error) {
  console.error('page errors:', errors)
  throw error
} finally {
  await browser?.close()
  server.close()
  m.close()
  rmSync(homeDir,{recursive:true,force:true})
}
