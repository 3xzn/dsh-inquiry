// A read-only companion to the v1 exporter. The response can omit private links.
// Atlas annotations stay local and are never attributed to the learner.
export function explainInContext(view,key,note=''){
  if(view.version!==2 || view.partial!==true)throw Error('Unsupported study view')
  const records=new Map(view.items.map(row=>[row.key,row]))
  const account=records.get(key)
  if(account?.kind!=='account')return null
  const follow=role=>account.links.filter(l=>l.as===role).map(l=>records.get(l.id)).filter(Boolean)
  return {partial:true,account,questions:follow('responds').filter(r=>r.kind==='question'),
    basis:follow('basis'),annotation:note?{by:'Atlas',text:note}:null}
}
