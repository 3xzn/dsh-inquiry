// Copy to an isolated desktop profile ONLY. The synthetic fixture must
// already be present. Never publish this as a bundle or register a route.
import assert from 'node:assert/strict'
import {appendFileSync} from 'node:fs'
import {isAbsolute,join,resolve} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'

export const name='inquiry-isolated-check'
export function apply(ctx){
  const dir=process.env.INQUIRY_DESKTOP_FIXTURE
  assert.ok(dir&&isAbsolute(dir)&&process.env.DSH_HOME)
  assert.equal(resolve(process.env.DSH_HOME),resolve(dir))
  const note=result=>appendFileSync(join(dir,'inquiry-probe.jsonl'),JSON.stringify({at:Date.now(),...result})+'\n')
  ctx.inject(['webServer','tools','agentPresets'],scope=>{
    void (async()=>{
      for(let i=0;i<200&&(!scope.webServer.port||!scope.tools.get('inquiry_trace'));i++)await delay(100)
      const roster=await scope.agentPresets.list()
      const preset=roster.find(item=>item.id==='inquiry')
      assert.ok(preset&&!preset.broken)
      assert.deepEqual(await scope.agentPresets.resolve('inquiry'),{id:'inquiry'})
      const tools=scope.tools.getAll().filter(t=>t.name.startsWith('inquiry_')).length
      const trace=await scope.tools.get('inquiry_trace').execute({eventKind:'question',query:'如何核对配方'},{})
      assert.ok(JSON.stringify(trace).includes('如何核对配方'))
      const peer={principal:{kind:'owner'},signal:new AbortController().signal}
      const url='http://127.0.0.1:'+scope.webServer.port+'/api/dsh-inquiry/action?sessionId=desktop-fixture&messageId=reply'
      const read=p=>scope.webServer.readResource(new Request(url),p)
      const remote=(await read({...peer,principal:{kind:'remote'}})).status
      const anonymous=(await fetch(url,{redirect:'manual'})).status
      assert.equal(remote,403)
      assert.equal(anonymous,401)
      const ms=[]
      for(let i=0;i<105;i++){
        const start=performance.now()
        const res=await read(peer)
        assert.equal(res.status,200)
        const page=await res.json()
        assert.equal(page.feedback.verdict,'accepted')
        assert.equal(page.lines[0].status,'confirmed')
        if(i>=5)ms.push(performance.now()-start)
      }
      ms.sort((a,b)=>a-b)
      note({preset:preset.name,tools,remote,anonymous,recalled:true,p50:ms[49],p95:ms[94],confirmed:true})
    })().catch(error=>note({error:String(error).slice(0,240)}))
  })
}
