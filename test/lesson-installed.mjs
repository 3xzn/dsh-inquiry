// Optional smoke test against an installed DSH distribution. No live profile, model or real session.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { registerHooks } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { openMemory } from '../memory.js'

const exe = process.env.DSH_EXE
if (!process.env.DSH_MODULES && (!exe || !existsSync(exe))) throw new Error('Set DSH_EXE to the installed desktop executable')
if (!process.env.DSH_MODULES && !process.versions.electron) {
  const result = spawnSync(exe, [process.argv[1]], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE:'1' }, encoding:'utf8', timeout:45000,
  })
  process.stdout.write(result.stdout || '')
  process.stderr.write(result.stderr || '')
  if (result.error) throw result.error
  assert.equal(result.status,0)
  assert.match(result.stdout,/PASS installed/)
} else {
  const base = process.env.DSH_MODULES || join(dirname(exe),'resources','app.asar','node_modules','@deepseek-ai')
  const entry = name => pathToFileURL(join(base,name,'lib','index.js')).href
  const version = JSON.parse(readFileSync(join(base,'dsh-llm','package.json'),'utf8')).version
  const hook = registerHooks({resolve(specifier,context,next) {
    return specifier === '@deepseek-ai/dsh-llm' ? {shortCircuit:true,url:entry('dsh-llm')} : next(specifier,context)
  }})
  const {Context} = await import(entry('cordis'))
  const ctx = new Context()
  const homeDir = mkdtempSync(join(tmpdir(),'inquiry-installed-'))
  const plugins = []
  const mount = (plugin,config={}) => plugins.push(ctx.plugin(plugin,config))
  const waitFor = async (fn,label) => {
    for(let i=0;i<100;i++) {
      if(fn()) return
      await delay(20)
    }
    throw new Error('Failed to mount '+label)
  }
  let lesson,log
  try {
    ctx.provide('sessionProjections')
    ctx.set('sessionProjections',{ register:async()=>({}) })
    mount((await import(entry('dsh-system-prompt'))).default)
    mount((await import(entry('dsh-tools'))).default)
    mount(await import(entry('dsh-tool-registry-native')))
    await waitFor(()=>ctx.tools && ctx.systemPrompt, 'DSH services')
    const {randomUUID}=await import('node:crypto')
    const load=rel=>import(pathToFileURL(join(process.env.INQUIRY_CORE_DIR,'core',rel)))
    const {prepareTrial}=await load('compat/trial.js')
    const core=await load('index.js')
    const {trialLesson}=await import('../trial-lesson.js')
    const {JsonlSessionPersistence}=await import(entry('dsh-session-persistence-jsonl'))
    const {createUserMessage,createAssistantMessage}=await import(entry('dsh-llm'))
    const {WebServer}=await import(entry('dsh-host-webserver'))
    const {buildSessionHeader}=await import(entry('dsh-session'))
    const sid='lesson-'+randomUUID()
    const header=buildSessionHeader(sid,{id:sid,cwd:homeDir,version:4,isSeeded:false,
      agentPreset:'inquiry',createdAt:Date.now()})
    const persistence=new JsonlSessionPersistence(ctx,{root:join(homeDir,'logs'),compression:'none'})
    log=await persistence.create(header)
    let seq=0
    async function persist(messages){
      await log.append(messages.map(data=>({seq:seq++,time:Date.now(),type:'user/message',data,surfaceOp:'append'})))
      await log.flush()
    }
    async function readPersisted(id){
      const reader=await persistence.open(id,'read')
      try{return (await reader.read()).events}finally{await reader.close()}
    }
    const seed=openMemory({homeDir})
    const old=seed.recordPortrait({kind:'boundary',topic:'节奏',content:'总是先示范'})
    const method=seed.recordMethod({content:'节奏',form:'跟着拍手',conditions:'开始练习',effect:'打断了尝试',domains:['节奏']})
    seed.recordPortrait({kind:'goal',topic:'微积分',content:'不应透露的另一课'})
    const source=seed.dbPath
    seed.close()
    const before=readFileSync(source)
    const identity={owner:'learner',space:'isolated'}
    const trial=await prepareTrial({...identity,source,directory:homeDir})
    trial.upgrade()
    const agents=new Map()
    let task
    const agent={session:{id:sid,header},status:'idle',followup:m=>{task=m}}
    agents.set(sid,agent)
    const local=randomUUID(),other=randomUUID()
    const owner={kind:'owner'}
    ctx.on('webserver/authorize',request=>{
      const id=request.headers.authorization
      if(id!==local && id!==other)return {kind:'deny',status:401}
      return {kind:'allow',peer:{principal:id===local?owner:{kind:'guest'},signal:request.signal}}
    })
    mount(WebServer,{host:'127.0.0.1',port:0})
    await waitFor(()=>ctx.webServer?.port,'local server')
    const verify=(id,{peer,agent:a})=>agents.has(id) && (peer?peer.principal===owner:a===agents.get(id))
    lesson=await trialLesson({...identity,trial,core,writer:'desktop',authorized:()=>true,verify,readPersisted})
    const channel=await lesson.attach(sid)
    const config={...lesson.config,locale:'zh',reflect:true,reflectEveryTurns:1,reflectCooldownMs:1,dream:false}
    mount(await import('../host.js'),config)
    mount(await import('../preset.js'),config)
    await waitFor(()=>ctx.tools.getAll().filter(t=>t.name.startsWith('inquiry_')).length===16,'inquiry')
    const user=text=>createUserMessage({source:{kind:'user'},content:[{type:'text',text}]})
    const context=createUserMessage({source:{kind:'runtime-context'},content:[{type:'text',text:'运行时附加内容'}]})
    const enter=async(a,m)=>{
      const result=await ctx.serial('agent/pre-step',{agent:a,messages:[m]},async()=>({kind:'enter',messages:[m,context]}))
      assert.equal(result.messages.at(-1).source.kind,'runtime-context')
      return result.messages
    }
    const run=(name,args,a=agent)=>ctx.tools.get(name).execute(args,{agent:a})
    const tell=async text=>{
      const message=createAssistantMessage({content:[{type:'text',text}]})
      await ctx.parallel('session/event',agent.session,{type:'assistant/message',data:{message,turn:1}})
      return message.id
    }
    const joined=msgs=>msgs.map(m=>m.content[0].text).join('\n')
    const prompt='节奏里为什么要停顿？'
    const initial=await enter(agent,user(prompt))
    assert.match(joined(initial),/总是先示范/)
    assert.match(joined(initial),/跟着拍手/)
    assert.doesNotMatch(joined(initial),/不应透露的另一课/)
    await persist(initial)
    const recorded=await run('inquiry_batch',{ops:[
      {tool:'record',args:{kind:'event',eventKind:'question',sourceKind:'he_asked',question:prompt,quote:prompt,domains:['节奏']}},
      {tool:'record',args:{kind:'event',eventKind:'answer',result:'为了换气'}},
      {tool:'ground',args:{content:'一句结束'}},
      {tool:'line',args:{action:'add',questionId:'$1',answerEventId:'$2',grounds:[{id:'$3'}],connection:'长句要换气',result:'留白'}}]})
    const mid=await tell('为了换气，先听一遍。')
    const line=recorded.ids[3]
    const url='http://127.0.0.1:'+ctx.webServer.port+'/api/dsh-inquiry/'
    const get=(key=local)=>fetch(url+'action?sessionId='+sid+'&messageId='+mid,{headers:{authorization:key}})
    const post=(gesture,key=local)=>fetch(url+'line',{method:'POST',headers:{authorization:key,'content-type':'application/json'},
      body:JSON.stringify({sessionId:sid,messageId:mid,lineId:line,status:'rejected',gesture})})
    assert.equal((await get('bad')).status,401)
    assert.equal((await get(other)).status,403)
    const page=await (await get()).json()
    assert.ok(page.ok,page.error)
    assert.equal((await post(page.tokens[line],other)).status,403)
    const result=await (await post(page.tokens[line])).json()
    assert.ok(result.ok,result.error)
    assert.equal(result.delivery,'pending')
    assert.equal(task,undefined)
    await ctx.parallel('agent/status',{agent,status:'idle'})
    await waitFor(()=>task,'scheduled reflection')
    assert.match(task.content[0].text,new RegExp(mid))
    assert.equal((await enter(agent,task)).length,2)
    assert.equal(channel.pending()[0].state,'pending')
    await assert.rejects(run('inquiry_record',{kind:'portrait',portraitKind:'goal',content:'不能写入'},{session:agent.session}),/DENIED/)
    await assert.rejects(run('inquiry_record',{kind:'portrait',portraitKind:'self',source:'self',
      content:'我一直都喜欢先听答案'}),/UNVERIFIED_QUOTE/)
    await assert.rejects(run('inquiry_record',{kind:'event',eventKind:'answer',messageId:'not-this-reply',
      result:'多出来的一条回答'}),/UNVERIFIED_REPLY/)
    const corrected=await run('inquiry_record',{kind:'portrait',portraitKind:'boundary',topic:'节奏',
      content:'先让我独自尝试',supersedes:old.id,source:'agent',evidence:[recorded.ids[0]]})
    const revised=await run('inquiry_record',{kind:'method',content:'节奏',form:'只标休止处',conditions:'先尝试过',
      effect:'能找到换气处',domains:['节奏'],supersedes:method.id,evidence:[recorded.ids[1]]})
    assert.ok(corrected.id && revised.id)
    await tell('问学反思：已补记 2 条。')
    await ctx.parallel('agent/status',{agent,status:'idle'})
    const same=user(prompt)
    const next=await enter(agent,same)
    const actual=joined(next)
    assert.match(actual,/先让我独自尝试/)
    assert.match(actual,/只标休止处/)
    assert.doesNotMatch(actual,/跟着拍手|总是先示范|不应透露的另一课/)
    assert.match(actual,/不理解/)
    assert.match(actual,/交付标记/)
    assert.equal(next.at(-2).id,same.id)
    assert.equal((await enter(agent,same)).length,2)
    assert.equal(channel.pending()[0].state,'uncertain')
    await persist(next)
    await log.close()
    log=null
    const history=await readPersisted(sid)
    assert.equal(history.filter(e=>e.data.source.kind==='user').length,2)
    assert.equal((await (await get()).json()).delivery,null)
    assert.equal(channel.pending()[0].state,'attached')
    const back='back-'+randomUUID()
    const another={session:{id:back,header:{id:back,agentPreset:'inquiry'}}}
    agents.set(back,another)
    await lesson.attach(back)
    const resumed=joined(await enter(another,user('接着上次节奏的问题')))
    assert.match(resumed,/先让我独自尝试/)
    assert.match(resumed,/只标休止处/)
    assert.match(resumed,/本人标记不理解/)
    assert.doesNotMatch(resumed,/交付标记|总是先示范/)
    // A failed or interrupted reflection cannot mark the lesson as checked.
    const interruptedMid=await tell('这一处换气。')
    task=null
    await ctx.parallel('agent/status',{agent,status:'idle'})
    await waitFor(()=>task,'first interrupted task')
    assert.match(task.content[0].text,new RegExp(interruptedMid))
    await enter(agent,task)
    await tell('反思任务中断，未确认')
    await ctx.parallel('agent/status',{agent,status:'idle'})
    await delay(5)
    await enter(agent,user('再说一次这个停顿。'))
    const laterMid=await tell('请自己试一遍。')
    task=null
    await ctx.parallel('agent/status',{agent,status:'idle'})
    await waitFor(()=>task,'retry after interruption')
    assert.match(task.content[0].text,new RegExp(interruptedMid))
    assert.match(task.content[0].text,new RegExp(laterMid))
    assert.doesNotMatch(task.content[0].text,new RegExp(mid))
    await enter(agent,task)
    await tell('问学反思：无需记忆。')
    await ctx.parallel('agent/status',{agent,status:'idle'})
    await delay(5)
    await enter(agent,user('再接着说节奏。'))
    await tell('可以先试试。')
    task=null
    await ctx.parallel('agent/status',{agent,status:'idle'})
    await lesson.detach(sid)
    await delay(550)
    assert.equal(task,null)
    await assert.rejects(run('inquiry_portrait',{}),/DENIED/)
    await assert.rejects(run('inquiry_record',{kind:'portrait',portraitKind:'boundary',content:'未授权'}),/DENIED/)
    assert.equal((await get()).ok,false)
    assert.deepEqual(readFileSync(source),before)
    console.log('PASS installed DSH web, JSONL, teaching, automatic reflection, correction, delivery and handoff')
  } finally {
    if(log)await log.close()
    for(const scope of plugins.reverse())await scope.dispose()
    await lesson?.close()
    hook.deregister()
    rmSync(homeDir,{recursive:true,force:true,maxRetries:4})
  }
}
