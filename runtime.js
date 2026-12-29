import {resolve} from 'node:path'
import {defaultHomeDir,SCHEMA} from './memory.js'
import {mountLesson} from './lesson.js'
import * as core from './runtime-core/index.js'
import {openLive} from './runtime-core/compat/live.js'

// Only the package entry points inject this configuration. Serialized
// settings cannot supply an engine, agent, grant or verification callback.
const homes=new Map()
async function start(homeDir){
  const library=openLive({path:resolve(homeDir,'learn.db'),schema:SCHEMA})
  const revoked=new Set(),agents=new Map(),channels=new Map(),sources=new Set(),goProofs=new WeakSet()
  let active=true
  function verify(sid,p){
    if(!active||revoked.has(sid)||p?.signal?.aborted)return false
    if(p.agent)return agents.get(sid)===p.agent
    if(p.peer)return p.peer.principal?.kind==='owner'&&!p.peer.signal?.aborted
    return goProofs.has(p)&&(!p.scope.sessionId||p.scope.sessionId===sid)
  }
  async function readPersisted(sid){
    for(const ctx of sources){
      const query=ctx.get?.('sessionQuery')
      if(query?.readSession)return (await query.readSession(sid)).events
      const storage=ctx.get?.('sessionPersistence')
      if(storage?.open){
        const handle=await storage.open(sid,'read')
        try{return (await handle.read()).events}finally{await handle.close()}
      }
    }
    return []
  }
  const lesson=await mountLesson({core,library,owner:library.owner,space:library.space,
    authorized:()=>active,verify,readPersisted,writer:'dsh-inquiry'})
  function channel(sid){
    if(revoked.has(sid))throw Error('DENIED')
    if(!channels.has(sid))channels.set(sid,lesson.attach(sid).catch(e=>{channels.delete(sid);throw e}))
    return channels.get(sid)
  }
  function bind(ctx,role){
    sources.add(ctx)
    const owned=new WeakSet(),disposed=new WeakSet()
    let mounted=true
    const config={...lesson.config}
    if(role==='host')config.coreTrial={...config.coreTrial,tool:tool=>tool}
    const link=config.coreFeedback
    config.coreFeedback={...link}
    for(const key of ['view','click','refresh']){
      config.coreFeedback[key]=async (sid,...args)=>{
        const proof=args.at(-1)
        if(role==='go'&&proof?.scope)goProofs.add(proof)
        if(!mounted||!verify(sid,proof))throw Error('DENIED')
        await channel(sid)
        if(!mounted)throw Error('DENIED')
        return link[key](sid,...args)
      }
    }
    config.enterSession=async (agent,signal)=>{
      const h=agent.session?.header
      if(!mounted||disposed.has(agent)||role!=='preset'||!h?.id||h.agentPreset!=='inquiry'||
          ![undefined,'user'].includes(h.origin)||signal?.aborted)throw Error('DENIED')
      await channel(h.id)
      if(!mounted||disposed.has(agent)||signal?.aborted)throw Error('DENIED')
      agents.set(h.id,agent)
      owned.add(agent)
    }
    config.leaveSession=agent=>{
      if(!agent)return
      disposed.add(agent)
      const id=agent.session?.header?.id
      if(agents.get(id)===agent)agents.delete(id)
    }
    return {config,unbind(){
      mounted=false
      sources.delete(ctx)
      for(const [id,a] of agents)if(owned.has(a))agents.delete(id)
    }}
  }
  async function detach(sid){
    revoked.add(sid)
    agents.delete(sid)
    await channels.get(sid)
    channels.delete(sid)
    await lesson.detach(sid)
  }
  return {bind,channel,detach,async close(){active=false;await Promise.allSettled(channels.values());await lesson.close()}}
}

export async function acquire(ctx,config,role){
  const home=resolve(config.homeDir?.trim()||defaultHomeDir())
  let slot=homes.get(home)
  if(!slot)homes.set(home,slot={refs:0,ready:start(home)})
  slot.refs++
  let runtime
  try{runtime=await slot.ready}catch(e){if(!--slot.refs)homes.delete(home);throw e}
  const {config:trusted,unbind}=runtime.bind(ctx,role)
  let released=false
  return {config:{...config,...trusted},channel:runtime.channel,detach:runtime.detach,async release(){
    if(released)return
    released=true
    unbind()
    if(!--slot.refs){homes.delete(home);await runtime.close()}
  }}
}

export async function mount(ctx,config={},role,install){
  const handle=await acquire(ctx,config,role)
  try{
    ctx.effect(()=>handle.release)
    return await install(ctx,handle.config)
  }catch(e){await handle.release();throw e}
}
