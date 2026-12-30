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
  let lesson
  try{
    const {randomUUID}=await import('node:crypto')
    const sid='loop-'+randomUUID()
    const {acquire}=await import('../runtime.js')
    lesson=await acquire(ctx,{homeDir},'host')
    const seed=openMemory(lesson.config)
    const first=seed.recordPortrait({kind:'boundary',content:'先给结论'})
    seed.close()
    let agent
    const eventsFor=async id=>{
      const handle=await ctx.sessionPersistence.open(id,'read')
      try{return (await handle.read()).events}finally{await handle.close()}
    }
    const errors=[],requests=[]
    ctx.on('agent/error',({error})=>{errors.push(error);console.error(error)})
    ctx.provide('llm')
    ctx.set('llm',{prepareCall:async config=>({config,adapterDefaults:{},async *stream(req){
      requests.push(req)
      const i=requests.length
      if(i>7)throw Error('Unexpected repeat')
      const calls={
        1:['inquiry_batch',{ops:[
          {tool:'record',args:{kind:'event',eventKind:'question',sourceKind:'he_asked',question:'怎样找到这一步？',quote:'怎样找到这一步？'}},
          {tool:'record',args:{kind:'event',eventKind:'answer',result:'从目标倒推'}},
          {tool:'ground',args:{content:'目标形式'}},
          {tool:'line',args:{action:'add',questionId:'$1',answerEventId:'$2',grounds:[{id:'$3'}],connection:'从目标倒推',result:'配方'}}]}],
        3:['inquiry_record',{kind:'portrait',portraitKind:'boundary',content:'先让本人尝试',source:'agent',supersedes:first.id}],
        4:['inquiry_record',{kind:'method',content:'这一步',form:'只问目标形式',conditions:'要求自己尝试',effect:'尚待核实'}]
      }
      const block=calls[i]?{type:'tool-call',id:'call-'+i,name:calls[i][0],arguments:JSON.stringify(calls[i][1])}:
        {type:'text',text:i===2?'从目标倒推。':i===5?'问学反思：已补记 2 条。':'你试到哪一步？'}
      yield {type:'block-end',index:0,block}
      yield {type:'finish',reason:calls[i]?'tool-calls':'stop'}
    }})})
    for(const name of ['session-persistence-jsonl','session-data-persisted','session-projection','session-store',
      'agent','system-prompt','tools','tool-registry-native','agent-loop']){
      const mod=await import(entry('dsh-'+name))
      mount(mod.default??mod,name==='session-persistence-jsonl'?{root:join(homeDir,'logs'),compression:'none'}:{})
    }
    await waitFor(()=>ctx.agentLoop && ctx.tools,'loop')
    const cfg=lesson.config
    const options={homeDir,locale:'zh',reflect:true,reflectEveryTurns:1,reflectCooldownMs:30000,dream:false}
    mount(await import('../entry-host.js'),options)
    mount(await import('../entry-preset.js'),options)
    await waitFor(()=>ctx.tools.get('inquiry_record'),'writer')
    const agentOptions={provider:'fixture',model:'local'},meta={cwd:homeDir,agentPreset:'inquiry'}
    agent=ctx.agentLoop.create?await ctx.agentLoop.create(sid,agentOptions,meta):
      (await ctx.agents.create({sessionId:sid,agentOptions,meta})).agent
    const {createUserMessage}=await import(entry('dsh-llm'))
    const ask=async()=>{
      agent.followup(createUserMessage({source:{kind:'user'},content:[{type:'text',text:'我想先自己试，怎样找到这一步？'}]}))
      await agent.whenIdle()
      if(errors.length)throw errors[0]
    }
    await ask()
    assert.equal(requests.length,2)
    const channel=await lesson.channel(sid)
    const mem=openMemory(cfg)
    try{
      const mid=mem.sessionState(sid).lastAssistantMessageId
      const reply=mem.boundFeedback(sid,mid)
      assert.equal(reply.lines.length,1)
      const line=reply.lines[0].id
      const link=cfg.coreFeedback
      const page=await link.view(sid,mid,reply,{agent})
      await link.click(sid,mid,line,'rejected',page.tokens[line],reply,{agent})
      assert.equal(channel.pending()[0].state,'pending')
      await waitFor(()=>requests.length>=3 || errors.length,'automatic reflection')
      await agent.whenIdle()
      if(errors.length)throw errors[0]
      assert.equal(channel.pending()[0].state,'pending')
      assert.equal(requests.length,5)
      assert.equal(mem.sessionState(sid).lastAssistantMessageId,mid)
      assert.match(mem.portraitView().text,/先让本人尝试/)
      assert.doesNotMatch(mem.portraitView().text,/先给结论/)
      await ask()
      assert.equal(requests.length,6)
      assert.equal(channel.pending()[0].state,'uncertain')
      const events=agent.session.snapshotEvents()
      const results=events.filter(e=>e.type==='tool/result')
      assert.equal(results.length,3)
      assert.ok(results.every(e=>!e.data.message.isError))
      const msgs=events.filter(e=>e.type==='user/message').map(e=>e.data)
      const people=msgs.filter(m=>m.source.kind==='user')
      assert.equal(people.length,2)
      assert.notEqual(people[0].id,people[1].id)
      const text=m=>m.content[0].text
      assert.equal(text(people[0]),text(people[1]))
      const updates=msgs.slice(msgs.indexOf(people[0])+1,msgs.indexOf(people[1]))
      const reflection=updates.filter(m=>text(m).startsWith('[dsh-inquiry-reflect]'))
      assert.equal(reflection.length,1)
      assert.match(text(reflection[0]),new RegExp(mid))
      const latest=updates.slice(updates.indexOf(reflection[0])+1).map(text).join('\n')
      assert.match(latest,/先让本人尝试/)
      assert.match(latest,/只问目标形式/)
      assert.match(latest,/从目标倒推.*配方.*不理解/)
      assert.doesNotMatch(latest,/先给结论/)
      assert.equal(msgs.filter(m=>text(m).includes('交付标记')).length,1)
      for(let i=0;i<50;i++){
        if((await eventsFor(sid)).some(e=>e.type==='user/message' && e.data.id===people[1].id))break
        await delay(25)
      }
      assert.equal((await link.view(sid,mid,reply,{agent})).delivery,null)
      assert.equal(channel.pending()[0].state,'attached')
      // The same question was asked twice. Resolve the first turn using the
      // persisted reply binding and never attach full messages to the graph.
      const {createActionRoute}=await import('../actions.js')
      const route=createActionRoute(mem,eventsFor,link)
      const get=async path=>{
        const response=await route.resource(new Request('http://localhost/api/dsh-inquiry/'+path),
          {principal:{kind:'owner'}})
        assert.equal(response.status,200)
        return response.json()
      }
      const {view}=await get('view?depth=index&atlas=1&sessionId='+sid)
      assert.ok(view.atlas.ids.includes(line))
      assert.ok(!view.atlas.html.includes(text(people[0])))
      const original=await get('v1/source?id='+line)
      assert.equal(original.user?.id,people[0].id)
      assert.equal(original.user.text,text(people[0]))
      assert.equal(original.assistant?.id,mid)
      assert.equal(original.assistant.text,'从目标倒推。')
      console.log('PASS Atlas to persisted original with repeated user text')
      console.log('PASS installed DSH '+version+' real loop, 6 requests, 3 tools, correction, feedback and durable receipt')
    }finally{mem.close()}
  }finally{
    for(const scope of plugins.reverse())await scope.dispose()
    await lesson?.release()
    hook.deregister()
    rmSync(homeDir,{recursive:true,force:true,maxRetries:4})
  }
}
