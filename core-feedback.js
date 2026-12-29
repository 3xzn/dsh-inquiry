// Trusted, optional composition inside the Inquiry plugin. No host objects or direct SQL.
import {randomUUID} from 'node:crypto'
import {usable} from './core-study.js'

const axes=['understand','endorse']
const requireTrue=(condition,code='DENIED')=>{if(!condition)throw Error(code)}
const queueKey=id=>'notice.'+id
// Keep cancelled records available for inspection. Never archive a turn
// reservation here: prepare() must still reject a second offer on that turn.
function cancel(kv,key,n){
  if(n.turn)kv.set(key,{...n,state:'cancelled'})
  else{
    kv.set('cancelled.'+n.id,{...n,state:'cancelled'})
    kv.delete(key)
  }
}
const same=(a,b)=>a.target===b.target && a.aspect===b.aspect && a.axis===b.axis

// Installed with a new isolated SQLite store. No host/session fields in learning events.
export const feedbackProjection=Object.freeze({
  id:'inquiry.feedback.1',
  apply(kv,{append:e,remove,ticket,issued,rebind}){
    if(remove)kv.delete('route.'+remove)
    if(!remove && !['judge','amend'].includes(e?.op))return
    for(const [key,n] of kv.entries('notice.')){
      if(n.state==='attached' || n.state==='cancelled')continue
      if(remove && rebind && issued && n.ticket===remove){
        kv.set(key,{...n,ticket:issued,state:n.state==='reserved'?'uncertain':n.state})
        continue
      }
      if((remove && n.ticket===remove) ||
        (e?.op==='judge' && same(n,e.args)) ||
        (e?.op==='amend' && [n.target,n.aspect].includes(e.args.original))){
        cancel(kv,key,n)
      }
    }
    if(e?.op!=='judge' || !kv.get('route.'+ticket))return
    const {target,aspect,axis}=e.args
    kv.set(queueKey(e.id),{ticket,seq:e.seq,id:e.id,target,aspect,axis,state:'pending'})
  }
})

function active(view) {
  const items=new Map(view.items.map(e=>[e.id,e]))
  const rows=new Map(view.statements.map(r=>[r.id,r]))
  const heads=new Set(view.heads)
  function safe(id){
    const seen=new Set()
    const stack=[id]
    while(stack.length){
      const next=stack.pop()
      if(next===null || seen.has(next))continue
      seen.add(next)
      const e=items.get(next)
      if(!e)return false
      if(e.op==='say' && !usable(rows.get(next)))return false
      if(e.op==='judge'){
        if(!heads.has(next) || e.args.value==='clear')return false
        stack.push(e.args.target,e.args.aspect)
      }
    }
    return true
  }
  return {items,rows,heads,safe}
}

export async function bindFeedback({core,api,store,ticket,targets,authorized,recipient,purpose,
  guidance=[],scope=null,catalog=null}){
  requireTrue(core.version==='0.6' && recipient && purpose && typeof authorized==='function')
  const bindings=new Map(Object.entries(structuredClone(targets)))
  const approved=new Set(guidance)
  requireTrue(authorized()===true,'REVOKED')
  const port=await api.connect(ticket)
  let closed=false,cache
  function check(){
    requireTrue(!closed && authorized()===true,'REVOKED')
  }
  function local(through,fn){
    check()
    return store.local(ticket,through,fn)
  }
  function binding(name){
    const ref=bindings.get(name)
    requireTrue(ref && typeof ref.target==='string' && typeof ref.label==='string')
    return {...ref,aspect:ref.aspect??null}
  }
  const pairs=new Map()
  for(const name of bindings.keys()){
    const {target,aspect}=binding(name)
    const key=JSON.stringify([target,aspect])
    requireTrue(!pairs.has(key),'DUPLICATE')
    pairs.set(key,name)
  }
  const flags=JSON.stringify([recipient,purpose,[...bindings],scope,[...approved],...(catalog?[catalog.key]:[])])
  // A trusted catalog may add new local references as the lesson proceeds.
  // Refresh by identity, never by a question's wording or by the focused row.
  async function refresh(mid,existingOnly=false){
    if(!catalog)return
    const rows=await catalog.list(mid,existingOnly)
    check()
    const next=new Map(Object.entries(rows))
    const lookup=new Map()
    for(const [name,ref] of next){
      const key=JSON.stringify([ref.target,ref.aspect??null])
      requireTrue(!lookup.has(key) && typeof ref.target==='string' && typeof ref.label==='string')
      lookup.set(key,name)
    }
    // A partial catalog cannot invalidate reservations on other messages.
    if(mid!==undefined)return next
    // A lesson line may be revised in the legacy tables without a Core amendment.
    // A refresh must not deliver a vote on the obsolete line as a vote on its successor.
    local(null,kv=>{
      for(const [key,n] of kv.entries('notice.')){
        if(n.ticket===ticket && ['pending','reserved'].includes(n.state) &&
           !lookup.has(JSON.stringify([n.target,n.aspect])))cancel(kv,key,n)
      }
    })
    bindings.clear()
    pairs.clear()
    for(const [name,ref] of next)bindings.set(name,ref)
    for(const [key,name] of lookup)pairs.set(key,name)
  }
  local(null,kv=>{
    const key='route.'+ticket
    requireTrue(!kv.get(key) || kv.get(key)===flags)
    kv.set(key,flags)
  })
  async function read(message){
    check()
    const indexed=catalog?.pinsOnly && api.pinHeads
    const scoped=await refresh(indexed?message:undefined)
    if(indexed){
      const refs=[...(scoped??bindings)]
      const out=Object.create(null)
      let through
      for(let offset=0;offset===0||offset<refs.length;offset+=32){
        const page=refs.slice(offset,offset+32)
        const ids=page.map(([,ref])=>{requireTrue(ref.aspect==null);return ref.target})
        const result=await api.pinHeads(ticket,ids)
        check()
        requireTrue(through===undefined||result.through===through,'STALE')
        through=result.through
        page.forEach(([name,ref],i)=>{
          out[name]={}
          for(const axis of axes){
            const head=result.rows[i][axis]
            out[name][axis]={prev:head?.id??null,value:head?.value??ref.baseline?.[axis]??null,
              ...(scoped?{pin:ref.target}:{})}
          }
        })
      }
      local(through,()=>true)
      cache={through,out,slots:new Map(refs.map(([name,r])=>[name,r.target]))}
      return structuredClone(out)
    }
    const view=await core.snapshot(port)
    check()
    const {items,heads,safe}=active(view)
    const out=Object.create(null)
    for(const name of bindings.keys()){
      const ref=binding(name)
      if(!safe(ref.target)||!safe(ref.aspect))continue
      out[name]={}
      for(const axis of axes){
        const slot={...ref,axis}
        const head=[...heads].map(id=>items.get(id)).find(e=>same(e.args,slot))
        const fallback=ref.baseline?.[axis]??null
        out[name][axis]={prev:head?.id??null,value:head?.args.value??fallback}
      }
    }
    local(view.through,()=>true)
    cache={through:view.through,out,slots:new Map([...bindings].map(([name,r])=>[name,r.target]))}
    return structuredClone(out)
  }
  function cached(){
    requireTrue(cache,'REFRESH')
    local(cache.through,()=>true)
    return structuredClone(cache.out)
  }
  async function vote({name,axis,value,prev,key,message,pin,recheck}){
    let ref
    if(catalog?.pinsOnly && api.pinHeads && message!==undefined && pin!==undefined){
      check()
      const current=(await refresh(message)).get(name)
      requireTrue(current && current.target===pin && current.aspect==null,'STALE')
      ref={target:pin,aspect:null}
    }else{
      requireTrue(pin===undefined)
      ref=binding(name)
      if(catalog){
        check()
        await refresh()
        const next=binding(name)
        requireTrue(cache?.slots.get(name)===ref.target && next.target===ref.target && next.aspect===ref.aspect,'STALE')
      }
    }
    requireTrue(axes.includes(axis) && ['yes','no','clear'].includes(value))
    requireTrue(prev===null || typeof prev==='string')
    recheck?.()
    check()
    const reply=await port({v:core.version,op:'judge',key,
      args:{target:ref.target,aspect:ref.aspect,axis,value,prev}})
    if(!reply.ok)throw Error(reply.error)
    check()
    return {id:reply.result.id}
  }
  // A pin has no mutable dependencies. Read only pending heads when there
  // are no guidance links to traverse. Reservation checks the same sequence.
  async function deliveryView(){
    if(!catalog?.pinsOnly||!api.pinHeads||approved.size)return core.snapshot(port)
    const ids=local(null,kv=>kv.entries('notice.').map(([,n])=>n)
      .filter(n=>n.ticket===ticket&&n.state==='pending').map(n=>n.target))
    const items=new Map(),heads=new Set()
    let through
    for(let i=0;i===0||i<ids.length;i+=32){
      const page=await api.pinHeads(ticket,ids.slice(i,i+32))
      check()
      requireTrue(through===undefined||through===page.through,'STALE')
      through=page.through
      for(const row of page.rows)for(const axis of axes){
        const head=row[axis]
        if(head){heads.add(head.id);items.set(head.id,{args:{value:head.value}})}
      }
    }
    const targets=new Set(ids)
    return {through,indexed:{items,heads,safe:id=>id===null||targets.has(id)}}
  }
  // The host supplies a verified turn. Only pending items for this ticket are eligible.
  async function prepare(request){
    const {turn}=request
    requireTrue(request.recipient===recipient && request.purpose===purpose && typeof turn==='string' && turn)
    check()
    if(catalog && !pending(false).some(n=>n.state==='pending'))return null
    await refresh(undefined,true)
    const view=await deliveryView()
    const {items,heads,safe}=view.indexed??active(view)
    const hints=[]
    for(const id of approved){
      const e=items.get(id)
      if(!scope || !safe(scope) || !safe(id) || e?.role!=='owner' || e.args.kind!=='guidance')continue
      const contexts=e.args.links.filter(l=>l.as==='scope')
      if(contexts.length===1 && contexts[0].id===scope && e.args.links.every(l=>safe(l.id)) &&
        e.args.links.some(l=>l.as==='action'))hints.push(e.args.text)
    }
    const token=randomUUID()
    const records=local(view.through,kv=>{
      const notices=kv.entries('notice.').map(([,n])=>n).filter(n=>n.ticket===ticket)
      if(notices.some(n=>n.turn===turn))return []
      const batch=[]
      for(const n of notices.sort((a,b)=>a.seq-b.seq)){
        if(n.state!=='pending' || !heads.has(n.id) || !safe(n.target) || !safe(n.aspect))continue
        const name=pairs.get(JSON.stringify([n.target,n.aspect]))
        if(name===undefined)continue
        const {label}=binding(name)
        batch.push({id:n.id,label,axis:n.axis,value:items.get(n.id).args.value})
        kv.set(queueKey(n.id),{...n,turn,token,state:'reserved'})
      }
      return batch
    })
    if(!records.length)return null
    // Never silently reassign a reservation after a crash or a lost acknowledgement.
    return {token,release(){
      local(view.through,kv=>{
        for(const {id} of records){
          const n=kv.get(queueKey(id))
          requireTrue(n?.token===token && n.state==='reserved','STALE')
          kv.set(queueKey(id),{...n,state:'uncertain'})
        }
      })
      return {token,hints:[...hints],marks:records.map(({label,axis,value})=>({label,axis,value}))}
    }}
  }
  // Positive evidence comes from the host's persisted record. A pre-step return is insufficient.
  function reconcile(turn,token,evidence){
    requireTrue(evidence==='attached' || evidence==='not-attached')
    return local(null,kv=>{
      let count=0
      for(const [key,n] of kv.entries('notice.')){
        if(n.ticket!==ticket || n.turn!==turn || n.token!==token || !['reserved','uncertain'].includes(n.state))continue
        if(evidence==='attached' && n.state!=='uncertain')continue
        kv.set(key,evidence==='attached'?{...n,state:'attached'}:{...n,state:'pending',turn:null,token:null})
        count++
      }
      return count
    })
  }
  const pending=(includeCancelled=true)=>local(null,kv=>[...kv.entries('notice.'),...(includeCancelled?kv.entries('cancelled.'):[])]
    .map(([,n])=>n).filter(n=>n.ticket===ticket).sort((a,b)=>a.seq-b.seq).map(({token,turn,state})=>({token,turn,state})))
  function delivery(ids){
    return local(cache.through,kv=>{
      const states=ids.filter(Boolean).map(id=>kv.get(queueKey(id))).filter(n=>n?.ticket===ticket).map(n=>n.state)
      return states.some(s=>s==='reserved'||s==='uncertain')?'uncertain':
        states.includes('pending')?'pending':null
    })
  }
  async function close(){
    closed=true
    cache=null
    await api.revoke(ticket)
  }
  return Object.freeze({read,cached,vote,prepare,reconcile,pending,delivery,close})
}
