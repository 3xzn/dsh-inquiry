import {resolve} from 'node:path'
import {defaultHomeDir,SCHEMA} from './memory.js'
import {mountLesson} from './lesson.js'
import * as core from './runtime-core/index.js'
import {openLive} from './runtime-core/compat/live.js'
import {resolvePreset} from './preset-id.js'

// Only the package entry points inject this configuration. Serialized
// settings cannot supply an engine, agent, grant or verification callback.
const homes=new Map()
async function start(homeDir){
  const library=openLive({path:resolve(homeDir,'learn.db'),schema:SCHEMA})
  const revoked=new Set(),agents=new Map(),channels=new Map(),sources=new Set(),goProofs=new WeakSet()
  let active=true
  function verify(sid,p){
    if(!active||revoked.has(sid)||p?.signal?.aborted)return false
    if(p.agent)return agents.get(sid)?.agent===p.agent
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
  const presetOf=agent=>{
    const session=agent.session
    const sid=session?.header?.id
    const grant=agents.get(sid)
    if(grant?.agent!==agent||grant.session!==session||(session.id&&session.id!==sid))return null
    return resolvePreset(grant.ctx,session)
  }
  const lesson=await mountLesson({core,library,owner:library.owner,space:library.space,
    authorized:()=>active,verify,readPersisted,writer:'dsh-inquiry',presetOf})
  function channel(sid){
    if(revoked.has(sid))throw Error('DENIED')
    if(!channels.has(sid))channels.set(sid,lesson.attach(sid).catch(e=>{channels.delete(sid);throw e}))
    return channels.get(sid)
  }
  function bind(ctx,role){
    sources.add(ctx)
    const disposed=new WeakSet()
    let mounted=true
    const config={...lesson.config}
    // A retained tool from an unloaded preset must not inherit a later mount's grant.
    if(role==='host')config.coreTrial={...config.coreTrial,tool:tool=>tool}
    if(role==='preset')config.coreTrial={...config.coreTrial,tool(definition){
      const checked=lesson.config.coreTrial.tool(definition)
      return {...checked,async execute(args,exec){
        const agent=exec?.agent
        if(!mounted||agents.get(agent?.session?.header?.id)?.disposed!==disposed)throw Error('DENIED')
        return checked.execute(args,exec)
      }}
    }}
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
      const session=agent.session, id=session?.header?.id
      const allowed=()=>mounted&&!disposed.has(agent)&&role==='preset'&&id&&
        agent.session===session&&session.header?.id===id&&(!session.id||session.id===id)&&
        resolvePreset(ctx,agent.session)==='inquiry'&&
        [undefined,'user'].includes(session.header.origin)&&!signal?.aborted&&!revoked.has(id)
      if(!allowed())throw Error('DENIED')
      await channel(id)
      if(!allowed())throw Error('DENIED')
      agents.set(id,{agent,session,ctx,disposed})
    }
    config.leaveSession=agent=>{
      if(!agent)return
      disposed.add(agent)
      const id=agent.session?.header?.id
      if(agents.get(id)?.agent===agent)agents.delete(id)
    }
    return {config,unbind(){
      mounted=false
      sources.delete(ctx)
      for(const [id,a] of agents)if(a.disposed===disposed)agents.delete(id)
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
