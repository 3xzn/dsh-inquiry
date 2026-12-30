// Keep a reply link distinct from a question-to-question follows edge.
// Only fall back to visible lines if the answer has no explicit parent at all.
export function replyLinks(questions,parents,lookup){
  const visible=new Set(questions.map(q=>q.id))
  const candidates=new Map()
  for(const q of questions)for(const line of q.lines){
    if(!line.answer||line.status==='superseded')continue
    if(!candidates.has(line.answer))candidates.set(line.answer,new Set())
    candidates.get(line.answer).add(q.id)
  }
  return function(from,answer){
    if(!answer||visible.has(answer))return []
    const possible=candidates.get(answer)
    // A scoped export only sees incoming answers edges for visible questions.
    // Check an ambiguous fallback once, without expanding the exported graph.
    if(possible&&lookup&&!parents.has(answer))parents.set(answer,lookup(answer))
    const parent=parents.get(answer)
    const targets=parent?[parent]:possible??[]
    const links=[]
    for(const to of targets)if(to!==from&&visible.has(to))
      links.push({from,to,kind:'via_answer',note:answer})
    return links
  }
}
