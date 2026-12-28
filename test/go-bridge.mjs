// Run against the upstream dsh-go-bridge package. The loader and caller
// are fixtures. Registration, feeds, HTTP parsing and dispatch are upstream.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {isAbsolute,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {openMemory} from '../memory.js'
import {apply} from '../go.js'
import {trialLesson} from '../trial-lesson.js'
import {V2_CAPS} from './go-schema.mjs'

const dir=process.env.DSH_GO_NATIVE
assert.ok(dir&&isAbsolute(dir),'Set DSH_GO_NATIVE to dsh-go-bridge/lib/native')
const load=file=>import(pathToFileURL(join(dir,file)))
const {NativeCore}=await load('core.js')
const {effectiveLimits}=await load('limits.js')
const {createNativeRoutes}=await load('routes.js')

for(const version of [6,7])test('上游 Go 桥接 v'+version+' 面板、整条评价、理解、撤回和越界拒绝',async t=>{
  const homeDir=mkdtempSync(join(tmpdir(),'inquiry-native-'))
  const m=openMemory({homeDir})
  const sessionId='s',messageId='reply',scope={sessionId,messageId}
  const entry={options:{name:fileURLToPath(new URL('../go.js',import.meta.url))},fiber:{uid:1}}
  const clean=[]
  const ctx={logger:console,fiber:{entry},get:key=>key==='loader'?{entries:()=>[entry]}:undefined,
    effect(fn){const dispose=fn();if(dispose)clean.push(dispose);return dispose},
    inject(names,fn){if(names.includes('dshGo'))fn(this)}}
  const bridge=new NativeCore(ctx,effectiveLimits(),'2.3.0',{storageRoot:join(homeDir,'bridge')})
  ctx.dshGo=bridge.service
  const routes=createNativeRoutes(bridge)
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost')
    if(!await routes.handle(req,res,url.pathname,url)){res.writeHead(404);res.end()}
  })
  let manager,reader=m
  t.after(async()=>{
    server.close()
    server.closeAllConnections()
    routes.dispose()
    for(const dispose of clean.reverse())dispose()
    bridge.dispose()
    if(reader!==m)reader.close()
    m.close()
    await manager?.close()
    rmSync(homeDir,{recursive:true,force:true,maxRetries:4})
  })
  m.saveSession(sessionId,{topic:'配方'})
  const q=m.recordEvent({sessionId,kind:'question',question:'如何配方？',quote:'如何配方？',sourceKind:'he_asked'})
  const a=m.recordEvent({sessionId,kind:'answer',answerTo:q.id,result:'展开'})
  const g=m.recordGround({content:'目标形式'})
  const line=m.recordLine({questionId:q.id,answerEventId:a.id,connection:'配方',result:'展开',grounds:[g]})
  m.bindAnswerEventsToMessage(sessionId,messageId,0,[{id:'prompt',text:'如何配方？'}])
  if(version===7){
    const root=process.env.INQUIRY_CORE_DIR
    const core=await import(pathToFileURL(join(root,'core/index.js')))
    const {prepareTrial}=await import(pathToFileURL(join(root,'core/compat/trial.js')))
    const identity={owner:'me',space:'test'}
    const trial=await prepareTrial({source:m.dbPath,directory:homeDir,...identity})
    trial.upgrade()
    manager=await trialLesson({...identity,core,trial,writer:'go',authorized:()=>true,
      verify:(sid,proof)=>sid===sessionId&&proof.scope?.sessionId===sessionId})
    await manager.attach(sessionId)
    reader=openMemory({...manager.config,readOnly:true})
  }
  apply(ctx,manager?.config??{homeDir})
  assert.ok(bridge.registration('dsh-inquiry','strips','inquiry-strip'))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port+'/dsh-go/v1/'
  const query=new URLSearchParams({...scope,locale:'zh-CN',app:'2.3.0',components:V2_CAPS.join(','),surfaces:'panels,composer.strip,message.actions'})
  async function request(path,body){
    const res=await fetch(base+path,body?{method:'POST',body:JSON.stringify(body),headers:{'content-type':'application/json'}}:{})
    const data=await res.json()
    assert.equal(res.status,200,JSON.stringify(data))
    return data
  }
  assert.match(JSON.stringify(await request('contributions?'+query)),/dsh-inquiry/)
  async function button(choice,lineId=''){
    const page=await request('views/dsh-inquiry/inquiry?'+query)
    assert.equal(page.issues?.length??0,0,JSON.stringify(page.issues))
    const args=page.view.children.flatMap(x=>x.items??[]).map(x=>x.action?.args)
    const value=args.find(v=>v?.choice===choice&&v.lineId===lineId)
    assert.ok(value,JSON.stringify(page.view))
    return value
  }
  const invoke=(value,s=scope)=>request('invoke',{v:1,pkg:'dsh-inquiry',surface:'panel',id:'inquiry',
    action:'feedback',scope:s,value,locale:'zh-CN',userGesture:true})
  const saved=()=>reader.boundFeedback(sessionId,messageId)
  const first=await button('accepted')
  const wrong=await invoke(first,{...scope,messageId:'not-this-reply'})
  assert.match(JSON.stringify(wrong),/未保存/)
  await invoke(first,{...scope,sessionId:'other'})
  assert.equal(saved().verdict,'')
  assert.match(JSON.stringify(await invoke(first)),/已更新/)
  assert.equal(saved().verdict,'accepted')
  assert.match(JSON.stringify(await invoke(first)),/未保存/)
  assert.equal(saved().verdict,'accepted')
  await invoke(await button('rejected',line.id))
  assert.equal(saved().lines[0].status,'rejected')
  await invoke(await button('accepted'))
  assert.equal(saved().verdict,'')
  assert.equal(saved().lines[0].status,'rejected')
  if(manager){
    await manager.detach(sessionId)
    const denied=await request('views/dsh-inquiry/inquiry?'+query)
    assert.doesNotMatch(JSON.stringify(denied.view),/gesture|展开|如何配方/)
  }
})
