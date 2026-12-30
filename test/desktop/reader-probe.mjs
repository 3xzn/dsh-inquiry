// Test-only plug-in for reader-installed.mjs. Never register in a normal profile.
// DSH treats a user/message without a turn boundary as a reusable blank session.
import assert from 'node:assert/strict'
import {appendFileSync,existsSync} from 'node:fs'
import {isAbsolute,join,resolve} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'

export const name='inquiry-reader-check'
export function apply(ctx){
  const dir=process.env.INQUIRY_DESKTOP_FIXTURE
  assert.ok(dir&&isAbsolute(dir)&&resolve(dir)===resolve(process.env.DSH_HOME))
  assert.ok(existsSync(join(dir,'.reader-test')))
  const note=data=>appendFileSync(join(dir,'switch.jsonl'),JSON.stringify(data)+'\n')
  ctx.inject(['agentPresets','agents','tools','webServer'],scope=>{
    void (async()=>{
      for(let i=0;i<200&&(!scope.webServer.port||!scope.tools.get('inquiry_trace'));i++)await delay(100)
      const {agentEvents}=await import('@deepseek-ai/dsh-agent')
      let agent
      const presets=scope.agentPresets
      const handle=await scope.agents.create({meta:{cwd:resolve(dir),agentPreset:'standard'},setup:async (context,a)=>{
        agent=a
        await presets.mount(context,'standard')
      }})
      try{
        assert.equal(presets.presetForSession(agent.session),'standard')
        await presets.select(agent,'inquiry')
        assert.equal(agent.session.header.agentPreset,'standard')
        assert.equal(presets.presetForSession(agent.session),'inquiry')
        const {createUserMessage}=await import('@deepseek-ai/dsh-llm')
        agent.session.append('turn/start',{turn:1})
        agent.session.append('user/message',createUserMessage({content:[{type:'text',text:'合成阅读会话'}],source:{kind:'user'}}),{surfaceOp:'append'})
        agent.session.append('turn/end',{turn:1,reason:{kind:'completed'}})
        note({sid:agent.session.header.id,attached:scope.get('sessions')?.get(agent.session.header.id)===agent.session})
        const waitFor=async name=>{
          for(let i=0;i<2400;i++){
            if(existsSync(join(dir,name)))return
            await delay(125)
          }
          throw Error('timeout')
        }
        note({active:presets.presetForSession(agent.session)})
        await waitFor('rating.ready')
        const dispatch=agentEvents(agent.ctx,agent)
        const message={role:'user',source:{kind:'user'},id:'reading-1',content:[{type:'text',text:'为什么选这段？'}]}
        const decision=await dispatch.waterfall('agent/pre-step',{
          messages:[message],signal:new AbortController().signal,step:1,turn:2,
          modelSelection:{provider:'fixture',model:'fixture'}
        },async()=>({kind:'enter',messages:[message]}))
        const notice=decision.messages.find(m=>m.source?.kind==='plugin:dsh-second-reader')?.content?.[0]?.text
        note({injected:!!notice,choice:notice?.includes('选取这段根据：不认可'),claim:notice?.includes('解读：理解')})
        const duplicate=await dispatch.waterfall('agent/pre-step',{
          messages:[message],signal:new AbortController().signal,step:1,turn:2,
          modelSelection:{provider:'fixture',model:'fixture'}
        },async()=>({kind:'enter',messages:[message]}))
        assert.ok(!duplicate.messages.some(m=>m.source?.kind==='plugin:dsh-second-reader'))
        await assert.rejects(presets.select(agent,'standard'),e=>e.code==='agent-preset/locked'||/already started/.test(e.message))
        note({back:presets.presetForSession(agent.session),locked:true})
        await waitFor('finish.ready')
      }finally{await handle.dispose()}
    })().catch(error=>note({error:error.code||error.name}))
  })
}
