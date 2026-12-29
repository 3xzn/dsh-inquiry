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
    env: { ...process.env, ELECTRON_RUN_AS_NODE:'1' }, encoding:'utf8', timeout:30000,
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
  try {
    ctx.provide('sessionProjections')
    ctx.set('sessionProjections',{ register:async()=>({}) })
    mount((await import(entry('dsh-system-prompt'))).default)
    mount((await import(entry('dsh-tools'))).default)
    mount(await import(entry('dsh-tool-registry-native')))
    await waitFor(()=>ctx.tools && ctx.systemPrompt, 'DSH services')
    const routes=[]
    const sessionEvents=[]
    ctx.provide('webServer')
    ctx.set('webServer',{register(route){routes.push(route);return ()=>{}}})
    ctx.provide('sessionQuery')
    ctx.set('sessionQuery',{readSession:async()=>({events:sessionEvents})})
    const locale = process.env.INQUIRY_TEST_LOCALE === 'en' ? 'en' : 'zh'
    mount(await import('../host.js'),{locale,homeDir})
    const panels=new Map()
    ctx.provide('dshGo')
    ctx.set('dshGo',{panel:(id,def)=>panels.set(id,def),strip(){}})
    mount(await import('../go.js'),{homeDir})
    await waitFor(()=>panels.has('inquiry'),'native Inquiry panel')
    let controller
    const options=process.env.INQUIRY_CORE_DIR ? {coreFeedback:{
      notice:(...args)=>controller?.link.notice(...args)
    }} : {}
    mount(await import('../preset.js'),{locale,homeDir, reflect:false, dream:false,...options})
    await waitFor(()=>ctx.tools.getAll().filter(t=>t.name.startsWith('inquiry_')).length===16,'inquiry')
    const {createUserMessage,createAssistantMessage}=await import(entry('dsh-llm'))
    const makeSession=id=>({id,header:{id,origin:'user',agentPreset:'inquiry'}})
    const lesson=makeSession('installed-test')
    const enter=(session,text)=>{
      const message=createUserMessage({source:{kind:'user'},content:[{type:'text',text}]})
      return ctx.serial('agent/pre-step',{agent:{session},messages:[message]},async()=>({kind:'enter',messages:[message]}))
    }
    const first=await enter(lesson,'为什么这里需要停顿？')
    assert.equal(first.messages.length,3)
    let coursePosition=0
    const tools = ctx.tools
    const course=tools.register({name:'example_course',description:'模拟课程，仅供本地集成测试',
      parameters:{type:'object',properties:{},additionalProperties:false},
      output:{schema:{type:'object',required:['position'],additionalProperties:false,properties:{position:{type:'integer'}}},
        render:(_,v)=>[{type:'text',text:String(v.position)}]},
      execute:async()=>({position:++coursePosition})})
    assert.equal((await tools.get('example_course').execute({})).position,1)
    const run = (name,args) => tools.get(name).execute(args,{agent:{session:{header:{id:'installed-test'}}}})
    const manual = await run('inquiry_help',{topic:'graph'})
    assert.match(manual.text,/neighborOf/)
    assert.match(manual.text,locale==='en'?/clickable network/:/可点开的网络/)
    const words = await run('inquiry_record',{kind:'event',eventKind:'utterance',quote:'总觉得中间有点悬。'})
    const history = await run('inquiry_trace',{eventKind:'utterance',query:'悬'})
    assert(history.text.includes(words.id) && history.text.includes('中间有点悬'))
    const batch = await run('inquiry_batch',{ops:[
      {tool:'record',args:{kind:'event',eventKind:'question',sourceKind:'he_asked',question:'为什么这里需要停顿？',quote:'为什么这里需要停顿？',object:'节奏',objectType:'听感'}},
      {tool:'record',args:{kind:'event',eventKind:'answer',result:'留出换气的空间'}},
      {tool:'ground',args:{content:'长句之后的换气需要时间'}},
      {tool:'line',args:{action:'add',questionId:'$1',answerEventId:'$2',grounds:[{id:'$3'}],connection:'适当留白才来得及换气',result:'此处需要短暂停顿'}},
    ]})
    const [q,,,line]=batch.ids.map(id=>({id}))
    const reply=createAssistantMessage({content:[{type:'text',text:'停顿给换气留出了时间。'}]})
    await ctx.parallel('session/event',lesson,{type:'assistant/message',data:{turn:1,message:reply}})
    sessionEvents.push({type:'user/message',data:first.messages.at(-1)},{type:'assistant/message',data:{message:reply}})
    await waitFor(()=>routes.some(r=>r.resource),'read route')
    const resource=routes.find(r=>r.resource).resource
    const original=await (await resource(new Request('http://localhost/api/dsh-inquiry/v1/source?id='+line.id),{principal:{kind:'owner'}})).json()
    assert.equal(original.user?.match,'id')
    assert.equal(original.assistant?.id,reply.id)
    const reader=openMemory({homeDir})
    try {
      assert.equal(reader.linesForMessage(lesson.id,reply.id)[0].id,line.id)
      const source=reader.read('event',q.id).source_event
      assert(reader.read('event',source).message_id)
      assert.equal(reader.read('event',source).message_id,first.messages.at(-1).id)
      reader.setLineStatusForMessage(lesson.id,reply.id,line.id,'rejected')
    } finally {reader.close()}
    if (process.env.INQUIRY_CORE_DIR) {
      const {demo}=await import('./core-fixture.mjs')
      const verify=(sid,{agent})=>sid===lesson.id && agent?.session===lesson
      controller=await demo(homeDir,join(homeDir,'learn.db'),lesson.id,reply.id,line.id,verify,async()=>sessionEvents)
      const {channel,api}=controller
      try {
        await channel.vote({name:'line',axis:'understand',value:'clear',key:'undo',prev:null})
        const inject=(message,session=lesson)=>ctx.serial('agent/pre-step',{agent:{session},messages:[message]},
          async()=>({kind:'enter',messages:[message]}))
        const reflection=createUserMessage({source:{kind:'plugin:dsh-inquiry'},content:[{type:'text',text:'反思'}]})
        assert.equal((await inject(reflection)).messages.length,1)
        lesson.header.agentPreset='standard'
        await enter(lesson,'其他预设')
        lesson.header.agentPreset='inquiry'
        lesson.header.origin='subagent'
        await enter(lesson,'子任务')
        lesson.header.origin='user'
        await enter(makeSession(lesson.id),'会话号相同，身份不同')
        assert.equal(channel.pending()[0].state,'pending')
        const actual=createUserMessage({source:{kind:'user'},content:[{type:'text',text:'继续解释'}]})
        const batch=await inject(actual)
        const feedback=batch.messages.at(-2)
        assert.match(feedback.content[0].text,/推导步骤.*撤回理解反馈/)
        assert.match(feedback.source.kind,/^plugin:/)
        assert.equal(batch.messages.at(-1).id,actual.id)
        assert.equal((await inject(actual)).messages.length,1)
        assert.equal(channel.pending()[0].state,'uncertain')
        const refresh=()=>controller.link.view(lesson.id,reply.id,{lines:[{id:line.id}]},{agent:{session:lesson}})
        sessionEvents.push({type:'user/message',data:{...feedback,source:{kind:'user'}}},{type:'user/message',data:actual})
        assert.equal((await refresh()).delivery,'uncertain')
        sessionEvents.at(-2).data=feedback
        assert.equal((await refresh()).delivery,null)
        assert.equal(channel.pending()[0].state,'attached')
        console.log('PASS isolated Core feedback, reflection guard, identity and replay')
      } finally {await api.close();controller=null}
    }
    const next=await enter(makeSession('returning'),'继续上次的节奏问题')
    assert.match(next.messages[0].content[0].text,locale==='en' ? /Marked unclear/ : /本人标记不理解/)
    assert.match(next.messages[0].content[0].text,/为什么这里需要停顿/)
    const view=await run('inquiry_view',{depth:'genesis',object:'节奏'})
    assert.match(view.text,/适当留白/)
    assert.match(view.text,/听感/)
    if (locale==='en') assert.match(view.text,/Learner|Inquiry/)
    assert.equal(JSON.parse((await run('inquiry_graph',{id:line.id})).text).nodes[0].id,line.id)
    const note=await run('inquiry_note',{depth:'argument',object:'节奏',k:2})
    assert.match(readFileSync(note.path,'utf8'),/长句之后/)
    const check=openMemory({homeDir})
    try {
      assert.equal(check.viewRows().lines.length,1)
    } finally { check.close() }
    const assessment=JSON.parse((await run('inquiry_review',{mode:'grounds'})).text)
    assert.equal(assessment.items[0].examples[0].lineId,line.id)
    const panel=panels.get('inquiry')
    let payload
    const stop=panel.data({sessionId:lesson.id},v=>{payload=v},{locale})
    assert(payload.items.some(item=>item.action.args.id===line.id))
    stop()
    assert.equal(coursePosition,1)
    course()
    console.log('PASS two-session handoff, feedback and isolated course fixture')
    console.log('PASS installed DSH libraries '+version+', 16 tools, two-way library and export')
  } finally {
    for (const plugin of plugins.reverse()) await plugin.dispose()
    hook.deregister()
    rmSync(homeDir,{recursive:true,force:true})
  }
}
