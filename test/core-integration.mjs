import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {DatabaseSync} from 'node:sqlite'
import {openMemory} from '../memory.js'
import {createActionRoute,createActionWrites} from '../actions.js'
import {apply} from '../go.js'
import {bindFeedback} from '../core-feedback.js'
import {shareStudy} from '../core-study.js'
import {demo,core,route,owner,standalone,write} from './core-fixture.mjs'

const directory=()=>mkdtempSync(join(tmpdir(),'lesson-'))
const remove=path=>rmSync(path,{recursive:true,force:true,maxRetries:4})
test('本机路由和 Go 面板共用隔离副本，拒绝伪造、重复及过期操作',async t=>{
  const homeDir=directory()
  const m=openMemory({homeDir})
  const sid='s',mid='reply'
  m.saveSession(sid,{topic:'试验'})
  const q=m.recordEvent({kind:'question',sessionId:sid,question:'怎么想到？',quote:'怎么想到？',sourceKind:'he_asked'})
  const a=m.recordEvent({kind:'answer',sessionId:sid,answerTo:q.id,result:'倒推'})
  const g=m.recordGround({content:'目标形式',source:'demo/b001-01'})
  const line=m.recordLine({questionId:q.id,answerEventId:a.id,connection:'从目标倒推',result:'配方',grounds:[g]}).id
  m.bindAnswerEventsToMessage(sid,mid,0,[{id:'prompt',text:'怎么想到？'}])
  m.setLineStatusForMessage(sid,mid,line,'confirmed')
  m.setMessageFeedback(sid,mid,'accepted')
  const scope={sessionId:sid,messageId:mid}
  const trusted=new WeakSet()
  const verify=(id,p)=>id===sid && (p.scope===scope || trusted.has(p.request))
  const {api,link,channel,trial}=await demo(homeDir,m.dbPath,sid,mid,line,verify)
  let panel,dispose
  t.after(async()=>{dispose?.();m.close();await api.close();remove(homeDir)})
  apply({effect:fn=>{dispose=fn()},inject:(_,fn)=>fn({dshGo:{panel:(_,p)=>{panel=p},strip(){}}})},{homeDir,coreFeedback:link})
  async function get(){
    const req=new Request('http://localhost/api/dsh-inquiry/action?sessionId=s&messageId=reply')
    trusted.add(req)
    return (await createActionRoute(m,null,link).resource(req,{principal:{kind:'owner'}})).json()
  }
  async function post(gesture,verdict,auth=true){
    const req=Readable.from([Buffer.from(JSON.stringify({...scope,gesture,verdict}))])
    Object.assign(req,{method:'POST',headers:{}})
    if(auth)trusted.add(req)
    let data
    await createActionWrites(m,link)[1].handler(req,{writeHead(){},end(body){data=JSON.parse(body)}},{principal:{kind:'owner'}})
    return data
  }
  const page=await get()
  assert.ok(page.ok,page.error)
  assert.equal(page.verdict,'accepted')
  const buttons=()=>panel.view(scope,{locale:'zh'}).children.flatMap(x=>x.items||[]).map(x=>x.action.args)
  const old=buttons().find(x=>x.choice==='rejected' && !x.lineId)
  const click=value=>panel.actions.feedback(scope,{locale:'zh',value})
  assert.equal((await post(page.tokens[''],'',false)).ok,false)
  assert.equal((await post(page.tokens[line],'')).ok,false)
  const cleared=await post(page.tokens[''],'')
  assert.ok(cleared.ok,cleared.error)
  assert.equal(cleared.verdict,'')
  assert.equal(cleared.delivery,'pending')
  assert.equal((await post(page.tokens[''],'')).ok,false)
  assert.equal((await post(cleared.tokens[''],'accepted')).ok,true)
  assert.match((await click(old)).toast,/未保存/)
  const current=buttons().find(x=>x.choice==='confirmed' && x.lineId===line)
  assert.match((await click({...current,previous:'fake'})).toast,/未保存/)
  assert.match((await click(current)).toast,/已更新/)
  assert.equal((await get()).lines[0].status,'proposed')
  assert.equal(m.boundFeedback(sid,mid).lines[0].status,'confirmed')
  const db=new DatabaseSync(trial.path,{readOnly:true})
  try{assert.equal(db.prepare('SELECT count(*) n FROM ic_log WHERE json_extract(body,\'$.op\')=\'judge\'').get().n,3)}
  finally{db.close()}
  assert.equal(channel.pending().filter(x=>x.state==='pending').length,2)
  await channel.close()
  assert.equal((await get()).ok,false)
})

import {explainInContext} from '../examples/atlas/study.mjs'
import {readerFeedback} from '../reader-feedback.js'
async function scene(t){
  const dir=directory()
  const main=standalone(dir)
  const {port,ticket}=await owner(main.api)
  const peer=standalone(dir,'existing')
  t.after(async()=>{await peer.api.close();await main.api.close();remove(dir)})
  const say=(kind,text,links={})=>write(port,'say',{kind,text,links:Object.entries(links)
    .flatMap(([as,ids])=>[ids].flat().map(id=>({as,id})))})
  const withdraw=original=>write(port,'amend',{original,change:'withdraw',replacement:null,prev:null})
  const q1=await say('question','为什么不变？'),q2=await say('question','如何想到？')
  const basis=await say('attempt','先增后减')
  const teacher=await main.api.connect(await main.api.issue({actor:'teacher',role:'agent',via:'tutor',writer:'a',allowed:['say']}))
  const explanation=await write(teacher,'say',{kind:'account',text:'增减相消',links:[
    {as:'responds',id:q1},{as:'responds',id:q2},{as:'basis',id:basis}]})
  const action=await say('intent','让我先试')
  const rule=await say('guidance','先别提示',{scope:q2,action})
  const options={core,ticket,...route,authorized:()=>true,scope:q2,guidance:[rule],targets:{
    answer:{target:explanation,label:'解读'},
    selection:{target:explanation,aspect:basis,label:'选据'},
    question:{target:q1,label:'第一问'}}}
  const channel=await bindFeedback({...main,...options})
  const second=await bindFeedback({...peer,...options})
  const vote=(name,key,axis='understand')=>channel.vote({name,key,axis,value:'yes',prev:null})
  const issue=async()=>bindFeedback({...peer,...options,ticket:(await owner(peer.api,'phone')).ticket})
  return {dir,main,peer,port,ticket,options,channel,second,issue,vote,say,withdraw,q1,q2,basis,explanation,rule,action}
}

test('授权视图保留一解两问和尝试，第二读者按版本核验，理解解读与认可选据各自独立',async t=>{
  const {readingContext}=await import(pathToFileURL(process.env.READER_MODULE))
  const {port,channel,q1,q2,basis,explanation,rule}=await scene(t)
  let allowed=true
  const read=shareStudy({snapshot:core.snapshot,port,aliases:{q1,q2,basis,explanation,rule},authorized:()=>allowed})
  const report=await read()
  assert.equal(report.items.length,4)
  const account=explainInContext(report,'explanation','先比对两问')
  assert.deepEqual(account.questions.map(q=>q.key),['q1','q2'])
  assert.equal(account.basis[0].key,'basis')
  assert.equal(account.account.speaker,'agent')
  assert.equal(account.annotation.by,'Atlas')
  assert.ok(!JSON.stringify(report).includes('先比对两问'))
  assert.deepEqual(report.items.find(x=>x.key==='explanation').links,
    [{as:'responds',id:'q1'},{as:'responds',id:'q2'},{as:'basis',id:'basis'}])
  assert.equal(JSON.stringify(report).includes('先别提示'),false)
  allowed=false
  await assert.rejects(read(),/DENIED/)
  const reader=readerFeedback({channel,revision:'edition-2.node-7',parts:{claim:'answer',choice:'selection'},
    verify:(proof,revision)=>proof===revision})
  const proof='edition-2.node-7'
  const {previous}=await reader.view(proof)
  const click={target:'choice',axis:'endorse',choice:-1,key:'choice',previous:previous.choice.endorse}
  await assert.rejects(reader.choose('edition-1.node-7',click),/DENIED/)
  await reader.choose(proof,click)
  await reader.choose(proof,{target:'claim',axis:'understand',choice:1,key:'claim',previous:previous.claim.understand})
  await assert.rejects(reader.choose(proof,{...click,key:'older'}),/STALE/)
  const {marks}=await reader.view(proof)
  assert.deepEqual(marks.claim,{understand:1})
  assert.deepEqual(marks.choice,{endorse:-1})
  const context=readingContext({title:'例题',by:'教师'},{question:'为何？',claim:'增减相消',quote:'先增后减',
    steps:[],anchors:[],deps:[],targets:{claim:{label:'解读',text:'相消'},choice:{label:'选据',text:'尝试'}}},{target:'choice'},marks)
  assert.match(context,/解读：理解/)
  assert.match(context,/选据：不认可/)
  assert.match(context,/核查截取范围/)
})

test('两连接同时认领，失联后凭持久记录核对。撤回画像及换票不继承通知',async t=>{
  const {channel,second,issue,vote,rule,withdraw,main,options}=await scene(t)
  const other=await issue()
  await vote('answer','one')
  const request={...route,turn:'u1'}
  assert.equal(await other.prepare(request),null)
  await assert.rejects(second.prepare({...request,recipient:'other'}),/DENIED/)
  const batch=await Promise.all([channel.prepare(request),second.prepare(request)])
  assert.equal(batch.filter(Boolean).length,1)
  const {token,hints}=batch.find(Boolean).release()
  assert.deepEqual(hints,['先别提示'])
  assert.equal(second.pending()[0].state,'uncertain')
  assert.equal(await second.prepare({...route,turn:'u2'}),null)
  assert.equal(second.reconcile('u1','wrong','attached'),0)
  assert.equal(second.reconcile('u1',token,'attached'),1)
  await withdraw(rule)
  await vote('question','two')
  const next=await second.prepare({...route,turn:'u3'})
  assert.deepEqual(next.release().hints,[])
  assert.equal(channel.reconcile('u3',next.token,'not-attached'),1)
  const retry=await channel.prepare({...route,turn:'u4'})
  const replacement=await owner(main.api)
  assert.throws(()=>retry.release(),{code:'RESET'})
  const replaced=await bindFeedback({...main,...options,ticket:replacement.ticket})
  assert.deepEqual(replaced.pending(),[])
  assert.equal(await replaced.prepare(request),null)
})

test('认领后更改画像、撤回方面、另一端改判，旧批次不能再发',async t=>{
  const {channel,vote,withdraw,basis,issue,action}=await scene(t)
  const {id}=await vote('selection','one','endorse')
  const request={...route,turn:'first'}
  const before=await channel.prepare(request)
  await withdraw(action)
  assert.throws(()=>before.release(),{code:'STALE'})
  assert.equal(channel.reconcile('first',before.token,'not-attached'),1)
  const revised=await channel.prepare({...route,turn:'next'})
  assert.deepEqual(revised.release().hints,[])
  const other=await issue()
  await other.vote({name:'selection',axis:'endorse',prev:id,value:'no',key:'correction'})
  assert.equal(channel.pending()[0].state,'cancelled')
  const last=await other.prepare(request)
  await withdraw(basis)
  assert.throws(()=>last.release(),{code:'STALE'})
  assert.equal(other.pending()[0].state,'cancelled')
})

test('断开全部连接再开库，待核对项不重投，能凭原标记核销，后来的点击仍待发',async t=>{
  const {dir,main,peer,options,channel,vote}=await scene(t)
  await vote('answer','first')
  const sent=(await channel.prepare({...route,turn:'u1'})).release()
  await vote('selection','second','endorse')
  await main.api.close()
  await peer.api.close()
  const reopened=standalone(dir,'existing')
  try{
    const next=await bindFeedback({...reopened,...options})
    assert.deepEqual(next.pending().map(n=>n.state).sort(),['pending','uncertain'])
    assert.equal(await next.prepare({...route,turn:'u1'}),null)
    const held=await next.prepare({...route,turn:'u2'})
    assert.deepEqual(held.release().marks,[{label:'选据',axis:'endorse',value:'yes'}])
    assert.equal(next.reconcile('u1',sent.token,'attached'),1)
    assert.equal(next.reconcile('u1',sent.token,'attached'),0)
    assert.equal(await next.prepare({...route,turn:'u3'}),null)
  }finally{await reopened.api.close()}
})

test('编辑本人教法要求后，旧授权不外推到新内容。读取中撤权也不能返回视图',async t=>{
  const {main,channel,rule,say,port,vote}=await scene(t)
  const changed=await say('guidance','可以提示了')
  await write(port,'amend',{original:rule,prev:null,change:'replace',replacement:changed})
  await vote('answer','hint')
  assert.deepEqual((await channel.prepare({...route,turn:'turn'})).release().hints,[])
  const ticket=await main.api.issue({actor:'atlas',role:'reader',via:'local',writer:'atlas',allowed:['read']})
  let allowed=true
  const read=shareStudy({port:await main.api.connect(ticket),snapshot:core.snapshot,aliases:{rule},authorized:()=>allowed})
  const underway=read()
  allowed=false
  await assert.rejects(underway,/DENIED/)
  allowed=true
  await main.api.revoke(ticket)
  await assert.rejects(read(),{code:'RESET'})
})

import {mountSlot,flush,clickButton,pendingCall,has} from './client-runtime.mjs'
test('网页动作只带本次控件的凭据，显示待发与待核对',async()=>{
  const rt=mountSlot('dsh-inquiry-actions',{sessionId:'s',messageId:'m'})
  const data={ok:true,lines:[],delivery:'pending',tokens:{'':'this-message'}}
  rt.resolve(rt.fetchCalls[0],200,data)
  await flush()
  assert.ok(has(rt.tree,'已保存，待下次发言'))
  clickButton(rt,'认可')
  const call=pendingCall(rt,'POST','/api/dsh-inquiry/message')
  assert.equal(call.body.gesture,'this-message')
  rt.resolve(call,200,{...data,feedback:{verdict:'accepted'},delivery:'uncertain'})
  await flush()
  assert.ok(has(rt.tree,'送达待核对'))
})

test('第二读者刷新期间换版拒写，提交期间撤权不向新视图返回旧回执',async t=>{
  const {channel,second}=await scene(t)
  let active='v1'
  const proof={}
  const bind=ch=>readerFeedback({channel:ch,revision:'v1',parts:{choice:'selection'},
    verify:(p,v)=>p===proof && v===active})
  const cmd={target:'choice',axis:'endorse',choice:-1,key:'select-1',previous:null}
  const before=bind({vote:async args=>{
    active='v2'
    return channel.vote(args)
  }})
  await assert.rejects(before.choose(proof,cmd),/DENIED/)
  assert.equal((await second.read()).selection.endorse.prev,null)
  active='v1'
  const after=bind({vote:async args=>{
    const receipt=await channel.vote(args)
    active=null
    return receipt
  }})
  await assert.rejects(after.choose(proof,cmd),/DENIED/)
  const head=(await second.read()).selection.endorse
  assert.equal(head.value,'no')
  active='v1'
  const retry=await bind(channel).choose(proof,cmd)
  assert.equal(retry.id,head.prev)
  assert.equal(channel.pending().length,1)
})

test('第二读者跨窗口撤回沿用操作号，同值往返不让旧页覆盖',async t=>{
  const {channel,second}=await scene(t)
  const open=channel=>readerFeedback({channel,revision:'v1',parts:{choice:'selection',claim:'answer'},
    verify:(proof,v)=>proof===v})
  const left=open(channel),right=open(second)
  const click=(client,choice,previous,key)=>client.choose('v1',{target:'choice',axis:'endorse',choice,previous,key})
  const first=await click(left,-1,null,'no1')
  await assert.rejects(click(left,0,-1,'old-format'),/INVALID/)
  const cleared=await click(right,0,first.id,'undo')
  const {marks,previous}=await left.view('v1')
  assert.equal(marks.choice.endorse,0)
  assert.equal(previous.choice.endorse,cleared.id)
  assert.equal(marks.claim,undefined)
  const again=await click(left,-1,cleared.id,'no2')
  await assert.rejects(click(right,1,first.id,'stale'),/STALE/)
  assert.equal((await right.view('v1')).previous.choice.endorse,again.id)
  assert.equal(channel.pending().filter(row=>row.state==='pending').length,1)
  const batch=await channel.prepare({...route,turn:'first-human-turn'})
  assert.deepEqual(batch.release().marks,[{label:'选据',axis:'endorse',value:'no'}])
  assert.equal(await second.prepare({...route,turn:'another-turn'}),null)
})
