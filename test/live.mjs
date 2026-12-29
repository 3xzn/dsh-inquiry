import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,existsSync,readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {acquire} from '../runtime.js'
import {openMemory} from '../memory.js'
import {openLibrary} from '../library.js'
import {migrateLive,recoverLive} from '../runtime-core/compat/live.js'

function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'live-'))
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:5}))
  return root
}
function seed(m){
  m.saveSession('s',{topic:'平方'})
  m.recordEvent({sessionId:'s',kind:'question',question:'怎样展开？',quote:'怎样展开？',sourceKind:'he_asked'})
  m.recordEvent({sessionId:'s',kind:'answer',result:'分配律'})
  m.bindAnswerEventsToMessage('s','a',0,[{id:'p',text:'怎样展开？'}])
}
const peer={principal:{kind:'owner'}}
test('live v7 rejects spoofing, journals atomic writes and rebinds pending feedback',async t=>{
  const homeDir=fixture(t)
  const start=()=>acquire({},{homeDir,coreTrial:{},coreFeedback:null},'preset')
  let handle=await start(),m=openMemory(handle.config)
  t.after(async()=>{m.close();await handle.release()})
  const agent={session:{header:{id:'s',agentPreset:'inquiry'}}}
  await handle.config.enterSession(agent)
  const link=handle.config.coreFeedback
  assert.equal(link.permits('s',{agent}),true)
  assert.equal(link.permits('s',{agent:structuredClone(agent)}),false)
  const old=structuredClone(agent)
  await handle.config.enterSession(old)
  handle.config.leaveSession(old)
  assert.equal(link.permits('s',{agent:old}),false)
  await assert.rejects(handle.config.enterSession(old),/DENIED/)
  await handle.config.enterSession(agent)
  await assert.rejects(handle.config.enterSession({session:{header:{...agent.session.header,origin:'subagent'}}}),/DENIED/)
  seed(m)
  const db=new DatabaseSync(m.dbPath)
  try{
    assert.equal(db.prepare('PRAGMA user_version').get().user_version,7)
    assert.throws(()=>db.exec('DELETE FROM events'),/ic_authorized/)
    const count=()=>db.prepare('SELECT count(*) n FROM ic_revision').get().n
    const n=count()
    assert.ok(n>2)
    assert.throws(()=>m.addTogether(()=>{m.recordPortrait({kind:'goal',content:'测试'});throw Error('abort')}),/abort/)
    assert.equal(count(),n)
  }finally{db.close()}
  const reply=m.boundFeedback('s','a')
  await assert.rejects(link.view('s','a',reply,{peer:{principal:{kind:'remote'}}}),/DENIED/)
  const page=await link.view('s','a',reply,{peer})
  await link.click('s','a','','accepted',page.tokens[''],reply,{peer})
  m.close()
  await handle.release()
  assert.equal(link.permits('s',{agent}),false)
  handle=await start()
  m=openMemory(handle.config)
  await handle.config.enterSession(agent)
  const next=handle.config.coreFeedback
  assert.match(await next.notice('s','turn',{agent}),/认可/)
  assert.equal(await next.notice('s','turn',{agent}),null)
  const path=m.dbPath
  m.close()
  await handle.release()
  handle=await start()
  m=openMemory(handle.config)
  assert.equal((await handle.config.coreFeedback.view('s','a',m.boundFeedback('s','a'),{peer})).delivery,'uncertain')
  m.close()
  await handle.release()
  execFileSync(process.execPath,[fileURLToPath(new URL('../migrate.mjs',import.meta.url)),'reset',path,'DELETE-ALL'])
  const reader=openLibrary(path)
  try{assert.equal(reader.graph().nodes.length,0)}finally{reader.close()}
})

test('v6 stays intact, rejected copy is retryable, recovery is gated by backup and post-cutover writes',async t=>{
  const homeDir=fixture(t)
  const m=openMemory({homeDir})
  seed(m)
  const source=m.dbPath
  m.close()
  const original=readFileSync(source)
  await assert.rejects(acquire({},{homeDir},'host'),/MIGRATION_REQUIRED/)
  const failed=join(homeDir,'failed')
  await assert.rejects(migrateLive({source,directory:failed,review:()=>false}),/REVIEW/)
  assert.ok(!existsSync(join(failed,'learn.db')))
  const directory=join(homeDir,'candidate')
  const result=await migrateLive({source:join(failed,'backup-v6.db'),directory})
  await assert.rejects(migrateLive({source,directory}),/EXISTS/)
  const recover=(name,hash=result.hash)=>recoverLive({...result,hash,directory:join(homeDir,name)})
  await assert.rejects(recover('wrong','0'.repeat(64)),/REVIEW/)
  const rollback=await recover('clean')
  assert.equal(rollback.mode,'restored-copy')
  const graph=path=>{
    const reader=openLibrary(path)
    try{return reader.graph()}finally{reader.close()}
  }
  assert.deepEqual(graph(result.path),graph(source))
  assert.deepEqual(graph(rollback.restored),graph(source))
  const handle=await acquire({},{homeDir:directory},'host')
  const live=openMemory(handle.config)
  try{live.recordPortrait({kind:'goal',content:'复习'})}finally{live.close();await handle.release()}
  assert.equal((await recover('dirty')).mode,'review-only')
  assert.ok(!existsSync(join(homeDir,'dirty','learn.db')))
  assert.deepEqual(readFileSync(source),original)
})

test('a standard-created session switched to inquiry is admitted by the current preset projection',async t=>{
  const homeDir=fixture(t)
  const session={id:'switched',header:{id:'switched',origin:'user',agentPreset:'standard'}}
  const registry={presetForSession:s=>s===session?'inquiry':null,composedPreset:()=> 'inquiry'}
  const ctx={get:name=>name==='agentPresets'?registry:undefined}
  const handle=await acquire(ctx,{homeDir},'preset')
  try{
    const agent={session,ctx:{}}
    await handle.config.enterSession(agent)
    assert.equal(handle.config.coreFeedback.permits('switched',{agent}),true)
    const plain={session:{header:{id:'plain',origin:'user',agentPreset:'standard'}}}
    await assert.rejects(handle.config.enterSession(plain),/DENIED/)
  }finally{await handle.release()}
})

test('current preset gates writes after switching back, projection failure, restore and unload',async t=>{
  const homeDir=fixture(t)
  const host=await acquire({},{homeDir},'host')
  let current='inquiry'
  const ctx={agentPresets:{presetForSession(){
    if(current==='error')throw Error('projection unavailable')
    return current
  }}}
  const handle=await acquire(ctx,{homeDir},'preset')

  const {enterSession,coreTrial,coreFeedback}=handle.config
  const session={id:'s',header:{id:'s',agentPreset:'inquiry',origin:'user'}}
  const agent={session}
  const mem=openMemory(handle.config)
  try{
    const write=coreTrial.tool({execute:()=>mem.saveSession('s',{topic:'saved'})})
    const denied=async()=>{
      assert.equal(coreFeedback.permits('s',{agent}),false)
      await assert.rejects(write.execute({},{agent}),/DENIED/)
      assert.equal(mem.sessionState('s'),null)
    }
    await enterSession(agent)
    for(current of ['standard',null,'error']){
      await denied()
      await assert.rejects(enterSession(agent),/DENIED/)
    }
    current='inquiry'
    await assert.rejects(enterSession({session:{...session,id:'other'}}),/DENIED/)
    agent.session=structuredClone(session)
    await denied()
    const restored={session:structuredClone(session)}
    await enterSession(restored)
    assert.equal(coreFeedback.permits('s',{agent:restored}),true)
    await denied()
    await handle.release()
    const replacement=await acquire(ctx,{homeDir},'preset')
    try{
      await replacement.config.enterSession(restored)
      assert.equal(replacement.config.coreFeedback.permits('s',{agent:restored}),true)
      await assert.rejects(write.execute({},{agent:restored}),/DENIED/)
      assert.equal(mem.sessionState('s'),null)
    }finally{await replacement.release()}
  }finally{mem.close();await handle.release();await host.release()}
})

test('a switch while the channel opens cancels admission',async t=>{
  const homeDir=fixture(t)
  let preset='inquiry'
  const ctx={get:()=>({presetForSession:()=>preset})}
  const handle=await acquire(ctx,{homeDir},'preset')
  try{
    const agent={session:{header:{id:'pending',agentPreset:'inquiry'}}}
    const pending=handle.config.enterSession(agent)
    preset='standard'
    await assert.rejects(pending,/DENIED/)
    preset='inquiry'
    assert.equal(handle.config.coreFeedback.permits('pending',{agent}),false)
  }finally{await handle.release()}
})
