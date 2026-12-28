import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {openMemory} from '../memory.js'
import {trialLesson} from '../trial-lesson.js'
import {core,identity} from './core-fixture.mjs'

const {prepareTrial}=await import(pathToFileURL(join(process.env.INQUIRY_CORE_DIR,'core/compat/trial.js')))
async function setup(t){
  const root=mkdtempSync(join(tmpdir(),'ic-lesson-'))
  const seed=openMemory({homeDir:root})
  const source=seed.dbPath
  seed.close()
  const bytes=readFileSync(source)
  const trial=await prepareTrial({source,directory:root,...identity})
  trial.upgrade()
  const args={trial,...identity,core,writer:'a',authorized:()=>true,verify:(id,p)=>id==='s' && p.local===true}
  const manager=await trialLesson(args)
  const m=openMemory(manager.config)
  t.after(async()=>{
    try{m.close();await manager.close();assert.deepEqual(readFileSync(source),bytes)}
    finally{rmSync(root,{recursive:true,force:true,maxRetries:4})}
  })
  return {args,root,m,trial,manager}
}
test('只有画像发生变化也不能无声回退，旧端口和错库不能借演练权限写入',async t=>{
  const {root,m,trial,manager}=await setup(t)
  assert.throws(()=>openMemory({...manager.config,homeDir:root}),/DENIED/)
  assert.throws(()=>openMemory({homeDir:trial.root}))
  assert.throws(()=>m.forgetAll('delete'),/REVIEW/)
  assert.throws(()=>m.setMessageFeedback('s','reply','accepted'),/REVIEW/)
  m.recordPortrait({kind:'goal',content:'听出重音'})
  m.close()
  await manager.close()
  const report=await trial.recover()
  assert.equal(report.mode,'review-only')
  assert.equal(report.changed,0)
})
test('画像与案例在另一连接更正。同一句新发言在重开后刷新，重试不重复注入',async t=>{
  const {m,manager}=await setup(t)
  const first=m.recordPortrait({kind:'boundary',topic:'节奏',content:'先示范'})
  const msg={text:'节奏怎样练？',sid:'s',messageId:'u1'}
  assert.match(m.buildInjection(msg).text,/先示范/)
  const second=openMemory(manager.config)
  try{
    second.recordPortrait({kind:'boundary',topic:'节奏',content:'自己试',supersedes:first.id})
    second.recordMethod({content:'节奏',form:'分开拍',conditions:'独自练习',effect:'找到重音'})
    second.recordMethod({content:'节奏',form:'只有猜想'})
    assert.equal(m.buildInjection(msg),null)
    m.close()
    const again=openMemory(manager.config)
    try{
      const block=again.buildInjection({...msg,messageId:'u2'})
      assert.match(block.text,/自己试/)
      assert.match(block.text,/分开拍/)
      assert.doesNotMatch(block.text,/先示范|只有猜想/)
      assert.equal(again.buildInjection({...msg,messageId:'u3'}),null)
    }finally{again.close()}
  }finally{second.close()}
})
test('多页固定原件只取末笔，连续改判和撤回保留历史，外部撤权阻止旧控件',async t=>{
  const {m,manager}=await setup(t)
  const channel=await manager.attach('s')
  const proof={local:true},link=manager.config.coreFeedback
  m.saveSession('s',{topic:'多问'})
  for(let i=0;i<35;i++){
    const floor=m.maxEventRowId('s')
    const q=m.recordEvent({kind:'question',sessionId:'s',question:'为什么？',quote:'为什么？',sourceKind:'he_asked'})
    m.recordEvent({kind:'answer',sessionId:'s',answerTo:q.id,result:'答'+i})
    m.bindAnswerEventsToMessage('s','r'+i,floor,[{id:'u'+i,text:'为什么？'}])
  }
  const reply=()=>m.boundFeedback('s','r34')
  const page=()=>link.view('s','r34',reply(),proof)
  assert.equal(Object.keys(await channel.read()).length,35)
  const stale=await page()
  const stop=new AbortController()
  const writing=link.click('s','r34','','accepted',stale.tokens[''],reply(),{...proof,signal:stop.signal})
  stop.abort()
  await assert.rejects(writing,/DENIED/)
  assert.equal((await page()).verdict,'')
  for(const value of ['accepted','rejected','']){
    const v=await page()
    await link.view('s','r0',m.boundFeedback('s','r0'),proof)
    await link.click('s','r34','',value,v.tokens[''],reply(),proof)
    assert.equal((await page()).verdict,value)
  }
  assert.deepEqual(channel.pending().map(n=>n.state),['cancelled','cancelled','pending'])
  assert.deepEqual(channel.pending(false).map(n=>n.state),['pending'])
  const other=m.boundFeedback('s','r0')
  const otherPage=await link.view('s','r0',other,proof)
  await link.click('s','r0','','accepted',otherPage.tokens[''],other,proof)
  await page()
  assert.equal(channel.pending(false).length,2)
  assert.match(await link.notice('s','next',proof),/r0/)
  const old=await page()
  await manager.detach('s')
  await assert.rejects(link.click('s','r34','','accepted',old.tokens[''],reply(),proof))
})

test('新解释不继承旧勾选，修订后过时的待发项退出本轮',async t=>{
  const {m,manager}=await setup(t)
  const channel=await manager.attach('s')
  const proof={local:true},link=manager.config.coreFeedback
  m.saveSession('s',{topic:'节奏'})
  const q=m.recordEvent({kind:'question',sessionId:'s',question:'为什么？',quote:'为什么？',sourceKind:'he_asked'})
  const a=m.recordEvent({kind:'answer',sessionId:'s',answerTo:q.id,result:'要换气'})
  const g=m.recordGround({content:'长句'})
  const line=m.recordLine({questionId:q.id,answerEventId:a.id,connection:'句末换气',result:'停顿',grounds:[g]}).id
  m.bindAnswerEventsToMessage('s','reply',0,[{id:'prompt',text:'为什么？'}])
  const reply=()=>m.boundFeedback('s','reply')
  const page=await link.view('s','reply',reply(),proof)
  await link.click('s','reply',line,'rejected',page.tokens[line],reply(),proof)
  const old=await link.view('s','reply',reply(),proof)
  const updated=m.reviseLine({lineId:line,connection:'分句后换气',result:'稍停'})
  await assert.rejects(link.click('s','reply',line,'confirmed',old.tokens[line],reply(),proof))
  assert.equal(await link.notice('s','turn',proof),null)
  assert.equal(channel.pending()[0].state,'cancelled')
  const fresh=await link.view('s','reply',reply(),proof)
  assert.equal(fresh.lines[0].id,updated.id)
  assert.equal(fresh.lines[0].status,'proposed')
  await link.click('s','reply',updated.id,'confirmed',fresh.tokens[updated.id],reply(),proof)
  assert.match(await link.notice('s','next',proof),/分句后换气.*理解/)
})

test('跨宿主许可只限指定条目，修订或撤权后旧许可不得补读',async t=>{
  const {manager,m}=await setup(t)
  await manager.attach('s')
  const q=m.recordEvent({kind:'question',sessionId:'s',question:'如何停？',quote:'如何停？',sourceKind:'he_asked'})
  const a=m.recordEvent({kind:'answer',sessionId:'s',answerTo:q.id,result:'换气'})
  const g=m.recordGround({content:'不共享的材料'})
  const lineId=m.recordLine({questionId:q.id,answerEventId:a.id,connection:'句末换气',result:'停顿',grounds:[g]}).id
  m.bindAnswerEventsToMessage('s','reply',0,[{id:'prompt',text:'如何停？'}])
  const old=m.recordPortrait({kind:'boundary',content:'只给提示'})
  const selection={sid:'s',mid:'reply',lineId,portrait:[old.id]}
  const share=()=>manager.offer(selection,()=>true)
  const before=share()
  const current=before()
  assert.equal(current.portrait[0].content,old.content)
  assert.doesNotMatch(JSON.stringify(current),/不共享的材料/)
  assert.throws(before,/DENIED/)
  const stale=share()
  m.recordPortrait({kind:'boundary',content:'先听示范',supersedes:old.id})
  assert.deepEqual(stale().portrait,[])
  const revised=share()
  m.reviseLine({lineId,connection:'分句后换气',result:'稍停'})
  assert.throws(revised,/REVIEW/)
  const withdrawn=share()
  await manager.detach('s')
  assert.throws(withdrawn,/DENIED/)
})
