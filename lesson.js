import {openMemory} from './memory.js'
import {dirname} from 'node:path'
import {bindFeedback,feedbackProjection} from './core-feedback.js'
import {dshFeedback} from './dsh-feedback.js'

export async function mountLesson({core,library,owner,space,authorized,verify,readPersisted,writer,presetOf}){
  if(!writer || authorized()!==true)throw Error('DENIED')
  const coreTrial=library.teaching({reuseConnection:true})
  const store=library.openStore({projection:feedbackProjection})
  const via=coreTrial.live?'dsh':'trial'
  const sessions=new Map(),attaching=new Set()
  let closed=false,api
  const live=()=>!closed && authorized()===true
  const guard=()=>{if(!live())throw Error('DENIED')}
  const check=(sid,proof)=>{
    const a=proof.agent
    if(a && (a.session?.header?.id!==sid || (typeof presetOf==='function'?presetOf(a):a.session.header.agentPreset)!=='inquiry' ||
      ![undefined,'user'].includes(a.session.header.origin)))return false
    return live() && sessions.has(sid) && verify(sid,proof)===true
  }
  const coreFeedback=dshFeedback({verify:check,resolve:sid=>sessions.get(sid),readPersisted})
  try{
    api=core.openCore({owner,space,store})
    const providerTicket=await api.issue({actor:'legacy.v6',role:'provider',via,writer,allowed:['pin']})
    const provider=await api.connect(providerTicket)
    async function attach(sid){
      if(attaching.has(sid))throw Error('BUSY')
      attaching.add(sid)
      try{return await createSession(sid)}finally{attaching.delete(sid)}
    }
    async function createSession(sid){
      guard()
      if(typeof sid!=='string'||!sid.trim()||sessions.has(sid))throw Error('INVALID')
      const ticket=await api.issue({actor:owner,role:'owner',via,writer,binding:sid,allowed:['judge','read','head']})
      const route={recipient:sid,purpose:'inquiry'}
      const neutral=new Map()
      const catalog={key:sid,pinsOnly:true,async list(mid,existingOnly=false){
        guard()
        const rows=coreTrial.catalog(sid,mid,{pinnedOnly:existingOnly}).mapped
        const targets=Object.create(null)
        for(const row of rows){
          if(mid!==undefined && (row.kind==='line'?row.message:row.id)!==mid)continue
          let target=row.target
          if(!target && existingOnly)continue
          if(!target){
            const result=await provider({v:core.version,op:'pin',key:row.reference.revision,args:row.reference})
            if(!result.ok)throw Error(result.error)
            target=result.result.id
          }
          const line=row.kind==='line'
          const alias=JSON.stringify([line?row.message:row.id,line?row.id:''])
          if(line)neutral.set(row.id,row.initial)
          const excerpt=row.parts.flatMap(p=>[p.connection,p.result]).filter(Boolean).join(' → ').slice(0,300)
          targets[alias]={target,label:(line?'解释':'回答')+' '+row.id+(excerpt?' · '+excerpt:''),baseline:{
            [line?'understand':'endorse']:['confirmed','accepted'].includes(row.status)?'yes':row.status==='rejected'?'no':null}}
        }
        guard()
        return targets
      }}
      try{
        const channel=await bindFeedback({core,api,store,ticket,targets:{},authorized:live,catalog,...route})
        guard()
        sessions.set(sid,{...route,channel,name:(mid,line)=>JSON.stringify([mid,line]),neutral:line=>neutral.get(line)})
        return channel
      }catch(error){await api.revoke(ticket);throw error}
    }
    async function detach(sid){
      const ref=sessions.get(sid)
      if(!ref)return
      sessions.delete(sid)
      await ref.channel.close()
    }
    async function close(){
      if(closed)return
      closed=true
      coreFeedback.dispose()
      try{
        // A shutdown closes every capability. Explicit detach revokes a
        // session, while a restart rotates tickets after fresh host checks.
        if(coreTrial.live)sessions.clear()
        else for(const sid of sessions.keys())await detach(sid)
        await api.revoke(providerTicket)
      }finally{
        try{coreTrial.close?.()}finally{await api.close()}
      }
    }
    function tool(definition){
      return {...definition,async execute(args,exec){
        const agent=exec?.agent
        if(!agent || !coreFeedback.permits(agent.session?.header?.id,{agent,signal:exec.signal}))throw Error('DENIED')
        return definition.execute(args,exec)
      }}
    }
    const config={homeDir:dirname(library.path),coreTrial:{...coreTrial,tool,validate(db){guard();return coreTrial.validate(db)}},coreFeedback}
    // The trusted host chooses the object and every complete portrait/case text.
    // No model-facing function accepts an arbitrary session or database location.
    function offer(selection,consent){
      const scope=structuredClone(selection)
      const ref=sessions.get(scope.sid)
      if(!ref || typeof consent!=='function')throw Error('DENIED')
      const checkScope=()=>{
        guard()
        if(sessions.get(scope.sid)!==ref || consent()!==true)throw Error('DENIED')
        ref.channel.pending() // recheck ticket, including rotation in another process
      }
      checkScope()
      let used=false
      return ()=>{
        if(used)throw Error('DENIED')
        used=true
        checkScope()
        const reader=openMemory({...config,readOnly:true})
        try{
          const slice=reader.lessonSlice(scope)
          checkScope()
          return slice
        }finally{reader.close()}
      }
    }
    return {attach,detach,config,offer,close}
  }catch(error){try{coreTrial.close?.()}finally{store.close()}throw error}
}
