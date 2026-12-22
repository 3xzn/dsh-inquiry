import { join } from 'node:path'
import assert from 'node:assert/strict'
import { openMemory } from '../memory.js'

export async function checkEfficiency({preset,root,check,makeAgent,userMessage}) {
  const homeDir=join(root,'efficiency')
  const hooks={},tools={},commands={},cleanup=[],queue=[]
  const ctx={
    get(key){if(key==='commands') return {register(c){commands[c.name]=c}}},
    effect(f){const d=f(); if(typeof d==='function')cleanup.push(d)},
    tools:{register(t){tools[t.name]=t}},
    on(name,fn){hooks[name]=fn},
    systemPrompt:{section(){}},
  }
  await preset.apply(ctx,{homeDir,locale:'zh',reflectEveryTurns:1,reflectCooldownMs:1,dream:false})
  const db=openMemory({homeDir})
  try {
    const session={id:'sample',header:{agentPreset:'inquiry'}}
    const agent=makeAgent({id:session.id})
    agent.followup=m=>queue.push(m)
    const run=ops=>tools.inquiry_batch.execute({ops},{agent})
    const enter=msg=>hooks['agent/pre-step']({agent,messages:[msg]},()=>({kind:'enter',messages:[msg]}))
    const respond=(id,text)=>hooks['session/event'](session,{type:'assistant/message',data:{
      message:{id,role:'assistant',content:[{type:'text',text}]},
    }})
    const idle=()=>hooks['agent/status']({agent,status:'idle'})
    const reflect=async()=>{
      idle()
      await new Promise(resolve=>setTimeout(resolve,520))
      assert.equal(queue.length,1)
      const m=queue.shift()
      await enter(m)
      return m.content[0].text
    }
    const quote='Why $1?'
    await enter(userMessage(quote))
    const ops=[
      {tool:'record',args:{kind:'event',eventKind:'question',sourceKind:'he_asked',question:quote,quote}},
      {tool:'record',args:{kind:'event',eventKind:'answer',result:'A starting price.'}},
      {tool:'ground',args:{content:'The contract starts at $1.'}},
      {tool:'line',args:{action:'add',questionId:'$1',answerEventId:'$2',grounds:[{id:'$3'}],result:'It costs $1.'}},
    ]
    const before=JSON.stringify(db.stats().rows)
    for (const bad of [
      {tool:'line',args:{...ops[3].args,grounds:[{id:'unknown'}]}},
      {tool:'line',args:{...ops[3].args,questionId:'$9'}},
      {tool:'line',args:{...ops[3].args,status:'confirmed'}},
      {tool:'record',args:{kind:'event',eventKind:'question',question:'Who?'}},
      {tool:'ground',args:{content:'example',supersedes:'x'}},
      {tool:'record',args:{kind:'portrait',content:'x'}},
      {tool:'line',args:{action:'revise'}},
      {tool:'record',args:{kind:'event',eventKind:'answer',extra:true}},
    ]) await assert.rejects(run([...ops,bad]),/整批已撤销/)
    await assert.rejects(run([{tool:'forget',args:{}}]))
    await assert.rejects(run(Array(25).fill(ops[0])))
    check('batch failures roll back including auto-created utterances',before===JSON.stringify(db.stats().rows))
    const {ids}=await run(ops)
    const [q,a,g,l]=ids
    check('batch keeps literal dollar text',db.read('event',q).quote===quote && db.read('ground',g).content.endsWith('$1.'))
    const line=db.read('line',l)
    check('batch references earlier records',line.question_id===q && line.answer_event_id===a && line.status==='proposed')
    respond('m-first','It costs one dollar')
    db.recordEvent({kind:'utterance',quote:'other-session-secret',sessionId:'elsewhere'})
    const first=await reflect()
    check('maintenance sees only local receipts and line count',first.includes(q) && first.includes('m-first') &&
      first.includes('Why $1?",1') && !first.includes('other-session-secret'))
    respond('r1','问学反思：无需记忆')
    idle()
    await new Promise(resolve=>setTimeout(resolve,15))
    await enter(userMessage('What changed?'))
    respond('m-second','The contract changed.')
    const second=await reflect()
    check('successful reflection advances event and reply windows',!second.includes(q) && !second.includes('m-first') && second.includes('m-second'))
    respond('r2','Task interrupted')
    idle()
    await new Promise(resolve=>setTimeout(resolve,15))
    await enter(userMessage('Does it apply?'))
    for (let i=0;i<10;i++) db.recordEvent({kind:'utterance',sessionId:session.id,quote:'item-'+i})
    respond('m-third','Sometimes')
    const third=await reflect()
    check('interrupted reflection retains unchecked replies',third.includes('m-second') && third.includes('m-third'))
    check('index signals truncation and keeps newest events',third.includes('有省略') && third.includes('item-9') && !third.includes('item-1'))
    respond('r3','问学反思：无需记忆')
    idle()
    assert.equal(commands['inquiry-reflect'].handler({agent,rawInput:'复核第一问'}).kind,'success')
    await new Promise(resolve=>setTimeout(resolve,40))
    const manual=queue.shift().content[0].text
    check('manual review includes checked replies and focus',manual.includes('m-first') && manual.includes('m-third') && manual.includes('复核第一问'))
  } finally {
    db.close()
    for (const close of cleanup.reverse())close()
  }
}
