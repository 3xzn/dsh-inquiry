import {topicsFor} from '../../topics.js'
import {organize} from './organize.mjs'
import {renderAtlas} from './render.mjs'

// Keep the exact question/line pairs on this page. A shared answer, ground
// or an alternate line outside the filter must never expand the selection.
export function pageAtlas(rows,view,lang,offset){
  const selected=new Map()
  for(const entry of view.entries){
    for(const item of [entry,...(entry.alternatives??[])]){
      if(!item.questionId)continue
      if(!selected.has(item.questionId))selected.set(item.questionId,new Set())
      selected.get(item.questionId).add(item.lineId??item.id)
    }
  }
  const questions=new Map(),items=[],lines=new Map(),grounds=new Map(),relations=[]
  for(const q of rows.questions){
    if(!selected.has(q.id))continue
    const tags=topicsFor(q)
    items.push({...q,...tags,data:{object_type:q.objectType}})
    questions.set(q.id,{id:q.id,text:q.question||q.object,tags:tags.domains,
      source:q.sourceKind,quote:q.quote,intent:q.intent,lines:[]})
  }
  if(!questions.size)return null
  for(const row of rows.lines){
    const q=questions.get(row.questionId)
    if(!q||!selected.get(q.id).has(row.id))continue
    const line={id:row.id,answer:row.answerId,status:row.status,reason:row.connection,
      result:row.result,open:row.openText,grounds:[]}
    q.lines.push(line)
    lines.set(row.id,{q,line})
  }
  for(const g of rows.grounds){
    const pair=lines.get(g.lineId)
    if(!pair)continue
    pair.line.grounds.push({id:g.id,note:g.note,role:g.role})
    grounds.set(g.id,{id:g.id,text:g.content,source:g.source,status:g.status})
  }
  const byAnswer=new Map()
  for(const {q,line} of lines.values()){
    if(!line.answer)continue
    if(!byAnswer.has(line.answer))byAnswer.set(line.answer,new Set())
    byAnswer.get(line.answer).add(q.id)
  }
  for(const q of items){
    for(const id of byAnswer.get(q.follows)??[]){
      if(id!==q.id)relations.push({from:q.id,to:id,kind:'via_answer',note:q.follows})
    }
    for(const kind of ['follows','supersedes']){
      if(questions.has(q[kind]))relations.push({from:q.id,to:q[kind],kind})
    }
  }
  function link(fromLine,toLine,kind,note){
    const from=lines.get(fromLine),to=lines.get(toLine)
    if(from&&to)relations.push({from:from.q.id,to:to.q.id,fromLine,toLine,kind,note})
  }
  for(const row of rows.lines)if(row.supersedes)link(row.id,row.supersedes,'supersedes')
  for(const edge of rows.links)link(edge.fromLine,edge.toLine,edge.kind,edge.note)
  const list=[...questions.values()]
  const hints=organize(items,list,relations)
  const html=renderAtlas({version:1,embedded:true,more:view.truncated||offset>0,
    questions:list,grounds:[...grounds.values()],relations,hints},lang)
  return {html,ids:[...questions.keys(),...lines.keys()]}
}
