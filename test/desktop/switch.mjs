// Test-only probe. Load alongside probe.mjs in a disposable desktop profile.
import assert from 'node:assert/strict'
import {appendFileSync} from 'node:fs'
import {isAbsolute,join,resolve} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'

export const name='inquiry-switch-check'
export function apply(ctx){
  const dir=process.env.INQUIRY_DESKTOP_FIXTURE
  assert.ok(dir&&isAbsolute(dir)&&resolve(dir)===resolve(process.env.DSH_HOME))
  const note=data=>appendFileSync(join(dir,'switch.jsonl'),JSON.stringify(data)+'\n')
  ctx.inject(['agentPresets','agents','tools','webServer'],scope=>{
    void (async()=>{
      for(let i=0;i<200&&(!scope.webServer.port||!scope.tools.get('inquiry_trace'));i++)await delay(100)
      const {agentEvents}=await import('@deepseek-ai/dsh-agent')
      let agent
      const presets=scope.agentPresets
      const handle=await scope.agents.create({meta:{cwd:dir,agentPreset:'standard'},setup:async (context,a)=>{
        agent=a
        await presets.mount(context,'standard')
      }})
      try{
        assert.equal(presets.presetForSession(agent.session),'standard')
        await presets.select(agent,'inquiry')
        assert.equal(agent.session.header.agentPreset,'standard')
        assert.equal(presets.presetForSession(agent.session),'inquiry')
        const tools=agent.ctx.tools.getAll(agent).filter(t=>t.name.startsWith('inquiry_'))
        assert.equal(tools.length,16)
        const dispatch=agentEvents(agent.ctx,agent)
        const tasks=[]
        // Capture follow-ups locally. No request is sent to a model.
        agent.followup=message=>tasks.push(message)
        for(const [index,text] of ['怎样用展开验证配方？','为什么交叉项恰好是两倍？'].entries()){
          const message={role:'user',source:{kind:'user'},id:'switch-'+index,content:[{type:'text',text}]}
          const decision=await dispatch.waterfall('agent/pre-step',{
            messages:[message],signal:new AbortController().signal,step:1,turn:index+1,
            modelSelection:{provider:'fixture',model:'fixture'}
          },async()=>({kind:'enter',messages:[message]}))
          assert.ok(decision.messages.some(m=>m.source?.kind==='plugin:dsh-inquiry'),'missing inquiry context')
          dispatch.emit('agent/status',{status:'idle'})
          await delay(750)
          assert.equal(tasks.length,index)
        }
        assert.match(tasks[0].content[0].text,/dsh-inquiry-reflect/)
        const record=tools.find(t=>t.name==='inquiry_record')
        const write=()=>record.execute({kind:'event',eventKind:'utterance',quote:'如何核对配方？'},{agent})
        assert.ok((await write()).id)
        await presets.select(agent,'standard')
        assert.equal(presets.presetForSession(agent.session),'standard')
        await assert.rejects(write(),/DENIED/)
        note({switch:true,tools:tools.length,injection:true,reflection:tasks.length,write:true,staleWriteDenied:true})
      }finally{await handle.dispose()}
    })().catch(error=>note({error:String(error.stack).slice(0,600)}))
  })
}
