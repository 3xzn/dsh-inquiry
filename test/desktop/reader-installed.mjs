// Optional. Test an unpacked candidate and the Second Reader plugin in a fresh DSH Beta home.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {dirname,isAbsolute,join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'

function path(name){
  const value=process.env[name]
  assert.ok(value&&isAbsolute(value)&&existsSync(value),'Set '+name+' to a trusted absolute path')
  return value
}
const exe=path('DSH_EXE'),edge=path('BROWSER_EXE')
const inquiry=path('INQUIRY_PACKED_DIR'),reader=path('SECOND_READER_PLUGIN_DIR')
const {chromium}=createRequire(join(path('INQUIRY_BROWSER_DEPS'),'package.json'))('playwright-core')
const dir=mkdtempSync(join(tmpdir(),'inquiry-reader-'))
const profile=join(dir,'profiles','inquiry203')
const save=(file,value)=>writeFileSync(file,typeof value==='string'?value:JSON.stringify(value),{flag:'wx'})
function prepare(){
  mkdirSync(profile,{recursive:true})
  save(join(dir,'.reader-test'),'disposable')
  const dependencies={}
  for(const [name,folder] of [['dsh-inquiry',inquiry],['dsh-second-reader',reader]]){
    const pkg=JSON.parse(readFileSync(join(folder,'package.json'),'utf8'))
    assert.equal(pkg.name,name)
    dependencies[name]=pkg.version
    const out=join(profile,'node_modules',name)
    mkdirSync(out,{recursive:true})
    assert.ok(!existsSync(join(folder,'.git'))||name==='dsh-second-reader','Use the unpacked Inquiry tarball')
    if(name==='dsh-inquiry'){
      assert.ok(existsSync(join(folder,'runtime-core','LICENSE')))
      cpSync(folder,out,{recursive:true})
    }else for(const file of ['host.js','feedback.js','client.js','view.html','package.json','LICENSE','cordis.patch.yml']){
      cpSync(join(folder,file),join(out,file))
    }
  }
  save(join(profile,'package.json'),{name:'dsh-profile-inquiry203',private:true,dependencies,
    dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app',...Object.keys(dependencies)]}}})
  save(join(profile,'cordis.yml'),'[]\n')
  save(join(profile,'cordis.patch.yml'),[
    '- insert:', '    - id: inquiry-reader-check', '      name: "./reader-probe.mjs"',
    '- id: ui-settings-general','  name: "@deepseek-ai/dsh-client-ui-settings-general"',
    '  config:','    welcomeNoticeVersion: 2026-09-28.1',''
  ].join('\n'))
  cpSync(new URL('reader-probe.mjs',import.meta.url),join(profile,'reader-probe.mjs'))
  const targets={claim:{label:'AI 的解读',text:'运量增加'},choice:{label:'选取这段根据',text:'班次'}}
  mkdirSync(join(dir,'second-reader'))
  save(join(dir,'second-reader','book.json'),{title:'渡口',by:'合成',start:1,blocks:{},items:[{
    id:'demo.v1',short:'渡船',question:'两班船足够吗？',claim:'运量增加。',quote:'A second ferry.',
    steps:['核对班次'],anchors:[],deps:[],targets,check:{matches:[]},related:[],terms:[]
  }]})
}
const log=join(dir,'switch.jsonl')
function notes(){
  if(!existsSync(log))return []
  const rows=readFileSync(log,'utf8').split('\n').slice(0,-1).map(s=>JSON.parse(s))
  assert.ok(!rows.some(r=>r.error),'The isolated probe failed')
  return rows
}
async function until(ready,why){
  for(let n=0;n<240;n++){
    if(ready())return
    await delay(100)
  }
  throw Error(why)
}
async function check(browser,url){
  const p=await browser.newPage({viewport:{width:1500,height:1000},locale:'zh-CN'})
  p.setDefaultTimeout(8500)
  const {sid,attached}=notes()[0]
  assert.ok(attached&&/^[\w-]+$/.test(sid))
  const open=p.getByRole('button',{name:'第二读者',exact:true}).first()
  const frame=p.frameLocator('iframe[title="第二读者"]')
  const errors=[]
  p.on('pageerror',err=>errors.push(err.name))
  await p.goto(url,{waitUntil:'domcontentloaded'})
  const row=p.locator('[data-row-key="session:'+sid+'"]')
  await row.waitFor()
  await p.getByRole('dialog').first().waitFor({timeout:2200}).catch(()=>{})
  const next=p.getByText('继续',{exact:true}).first()
  for(let n=0;n<4;n++){
    if(await next.isVisible()&&await next.isEnabled())await next.click()
    else if(await p.getByText('开始使用',{exact:true}).first().isVisible())await p.keyboard.press('Escape')
    else break
    await delay(400)
  }
  if(await p.getByRole('dialog').count())await p.keyboard.press('Escape')
  if(await row.getAttribute('aria-selected')!=='true')await row.click()
  const post=body=>p.evaluate(async body=>{
    const response=await fetch('/api/dsh-second-reader/audit',{method:'POST',credentials:'same-origin',
      headers:{'content-type':'application/json','x-second-reader':'1'},body:JSON.stringify(body)})
    return response.status
  },{op:'open',sid,...body})
  assert.equal(await post({sid:'unbound'}),403)
  assert.equal(await post({op:'focus',target:'claim',item:'demo.v1'}),403)
  await open.click()
  const choices=['[data-k="claim"] [data-axis="understand"][data-val="1"]',
    '[data-k="choice"] [data-axis="endorse"][data-val="-1"]']
  for(const target of choices){
    await frame.locator(target).first().click()
    await frame.locator(target+'[aria-pressed="true"]').first().waitFor()
  }
  save(join(dir,'rating.ready'),'')
  await until(()=>notes().some(r=>r.locked),'Expected a completed session to lock its preset')
  assert.ok(notes().some(r=>r.injected&&r.claim&&r.choice))
  assert.ok(notes().some(r=>r.back==='inquiry'))
  await p.reload({waitUntil:'domcontentloaded'})
  await open.click()
  for(const target of choices)await frame.locator(target+'[aria-pressed="true"]').first().waitFor()
  assert.deepEqual(errors,[])
  save(join(dir,'finish.ready'),'')
}
let run,browser,exit,output='',failed=false
try{
  prepare()
  const env={...process.env,ELECTRON_RUN_AS_NODE:'1',DSH_HOME:dir,INQUIRY_DESKTOP_FIXTURE:dir}
  for(const key of ['SECOND_READER_BOOK','INQUIRY_CORE_DIR','DSH_PROFILE','DSH_MODULES'])delete env[key]
  run=spawn(exe,[join(dirname(exe),'resources','app.asar','lib','desktop-cli.js'),
    '--profile','inquiry203','--no-open','--host','127.0.0.1','--port','0'],
    {windowsHide:true,cwd:profile,env,stdio:['ignore','pipe','ignore']})
  exit=once(run,'exit').catch(()=>{failed=true})
  run.stdout.on('data',chunk=>{output=(output+chunk).slice(-16384)})
  const url=()=>output.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=\S+(?=\s)/)?.[0]
  await until(()=>{
    assert.ok(!failed&&run.exitCode===null,'Desktop CLI exited early')
    return url()&&notes().length
  },'Isolated profile startup timed out')
  browser=await chromium.launch({executablePath:edge,headless:true})
  await check(browser,url())
  console.log('PASS desktop preset, Second Reader access, separate judgments, one delivery and reload')
}catch(err){
  // Never print a host login URL.
  console.error(String(err.message).replace(/token=[^\s]+/g,'token=[redacted]').slice(0,780))
  process.exitCode=1
}finally{
  try{await browser?.close()}finally{
    if(run&&run.exitCode===null)run.kill()
    await exit
    rmSync(dir,{recursive:true,force:true,maxRetries:6})
  }
}
