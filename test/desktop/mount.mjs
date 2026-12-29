// Isolated launcher probe only. Never load in a normal profile.
import {resolve,join,isAbsolute} from 'node:path'
import {writeFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
export const name='inquiry-mount-check'
export function apply(ctx){
  const dir=process.env.INQUIRY_DESKTOP_FIXTURE
  assert.ok(dir&&isAbsolute(dir)&&resolve(dir)===resolve(process.env.DSH_HOME))
  const save=data=>writeFileSync(join(dir,'mount.json'),JSON.stringify(data))
  ctx.inject(['agentPresets','agents','tools','webServer'],scope=>{
    void (async()=>{
      let preset
      for(let i=0;i<150;i++){
        preset=(await scope.agentPresets.list()).find(p=>p.id==='inquiry')
        if(preset&&scope.tools.get('inquiry_trace')&&scope.webServer.port)break
        await delay(100)
      }
      assert.ok(preset&&!preset.broken,JSON.stringify(preset))
      let tools
      const handle=await scope.agents.create({meta:{cwd:dir,agentPreset:'inquiry'},setup:async (context,agent)=>{
        await scope.agentPresets.mount(context,'inquiry')
        tools=context.tools.getAll(agent).map(t=>t.name)
      }})
      try{
        for(const name of ['inquiry_record','inquiry_batch','inquiry_trace','subagent','subagent_fork'])
          assert.ok(tools.includes(name),name+' missing from '+tools.join(','))
        assert.equal(tools.filter(n=>n.startsWith('inquiry_')).length,16)
        save({preset:preset.id,tools,port:scope.webServer.port})
      }finally{await handle.dispose()}
    })().catch(error=>save({error:String(error)}))
  })
}
