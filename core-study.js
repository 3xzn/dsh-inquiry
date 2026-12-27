// The caller grants complete texts individually. A partial view is never a Core snapshot.
const publicKinds=new Set(['question','difficulty','reason','use','account','attempt','application',
  'resolution','sameQuestion','continues','reopens','reframes','synthesis','intervention','case'])
const edges=new Set(['from','to','responds','basis','connection','result','about','occasion','uses',
  'by','settles','condition','content','intervention','response','outcome','limit'])

export function usable(row) {
  return row && !row.historical && !row.review.length && !row.changed.length && !row.unknown.length
}

export function studyView(view,aliases) {
  const rows=new Map(view.statements.map(s=>[s.id,s]))
  const permitted=new Map(Object.entries(aliases).map(([name,id])=>[id,name]))
  const selected=view.items.filter(e=>e.op==='say' && permitted.has(e.id) &&
    publicKinds.has(e.args.kind) && usable(rows.get(e.id)))
  const visible=new Set(selected.map(e=>e.id))
  return {version:2,partial:true,items:selected.map(({id,role,args})=>({
    key:permitted.get(id),kind:args.kind,speaker:role,text:args.text,
    links:args.links.filter(l=>visible.has(l.id) && edges.has(l.as))
      .map(l=>({as:l.as,id:permitted.get(l.id)}))
  }))}
}

// Trusted caller binds both the authorized aliases and their lifetime. Never export the port.
export function shareStudy({snapshot,port,aliases,authorized}){
  const grants=structuredClone(aliases)
  function guard(){if(authorized()!==true)throw Error('DENIED')}
  return async function read(){
    guard()
    const view=await snapshot(port)
    guard()
    return studyView(view,grants)
  }
}
