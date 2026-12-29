// Book, edition and aliases come from the provider. Page data only selects a local part.
// Revalidate the active binding on every operation. Never identify an edition by its text.
export function readerFeedback({channel,revision,parts,verify}) {
  if(typeof revision!=='string' || !revision || typeof verify!=='function')throw Error('INVALID')
  const names=new Map(Object.entries(parts))
  const check=proof=>{
    if(verify(proof,revision)!==true)throw Error('DENIED')
  }
  async function view(proof){
    check(proof)
    const state=await channel.read()
    check(proof)
    const marks=Object.create(null),previous=Object.create(null)
    for(const [part,name] of names){
      if(!Object.hasOwn(state,name))continue
      previous[part]={}
      for(const [axis,{prev,value}] of Object.entries(state[name])){
        previous[part][axis]=prev
        if(value!==null)(marks[part]??={})[axis]=value==='yes'?1:value==='no'?-1:0
      }
    }
    return {marks,previous}
  }
  async function choose(proof,{target,axis,choice,previous,key}){
    check(proof)
    if(!names.has(target) || !['understand','endorse'].includes(axis) ||
      ![-1,0,1].includes(choice) || !(previous===null || typeof previous==='string' && previous.length))
      throw Error('INVALID')
    // A catalog refresh may yield while the reader switches editions.
    const receipt=await channel.vote({name:names.get(target),axis,
      value:['no','clear','yes'][choice+1],prev:previous,key,recheck:()=>check(proof)})
    // If the view expired during commit, do not disclose its receipt to the new view.
    check(proof)
    return receipt
  }
  return {view,choose}
}
