import { topicsFor, hasDomain } from './topics.js'
import { tr } from './language.js'

const clip=(s,n=100)=>Array.from(String(s||'').replace(/\s+/g,' ')).slice(0,n).join('')
const unique=xs=>[...new Set(xs)]
const count=(xs,fn)=>xs.filter(fn).length
function group(rows,key) {
  const out=new Map()
  for(const row of rows){
    const id=key(row)
    if(!out.has(id))out.set(id,[])
    out.get(id).push(row)
  }
  return out
}

// Keep learner reaction, support, and unanswered work independent. Sharing an
// ID establishes a recorded dependency, never the truth of the premise.
export function review(rows, options={}) {
  const {mode='map',domain,object,sessionId,setId,groundId,offset=0,k=6}=options
  if(!['map','questions','grounds'].includes(mode)||!Number.isSafeInteger(k)||k<1||k>30||
    !Number.isSafeInteger(offset)||offset<0)throw Error(tr('复盘模式或分页无效','Invalid review mode or page'))
  for(const v of [domain,object,sessionId,setId,groundId])
    if(v!==undefined && (typeof v!=='string'||!v.trim()))throw Error(tr('筛选条件不能为空','Empty review filter'))
  const members=setId?new Set(rows.setItems.filter(x=>x.setId===setId).map(x=>x.questionId)):null
  const replaced=new Set(rows.questions.map(q=>q.supersedes).filter(Boolean))
  const answers=new Set(rows.answers.filter(a=>!sessionId||a.sessionId===sessionId).map(a=>a.questionId))
  const grounds=group(rows.grounds,g=>g.lineId)
  const lines=group(rows.lines.filter(l=>l.status!=='superseded' && (!sessionId||l.sessionId===sessionId)),l=>l.questionId)
  const questions=[],uses=new Map()
  for(const q of rows.questions){
    if(replaced.has(q.id)||(members&&!members.has(q.id))||(object&&q.object!==object))continue
    const ls=lines.get(q.id)||[]
    if(sessionId && q.sessionId!==sessionId && !ls.length)continue
    const tags=topicsFor(q)
    if(domain && !hasDomain(tags.domains,domain))continue
    const gs=ls.flatMap(l=>grounds.get(l.id)||[])
    if(groundId && !gs.some(g=>g.id===groundId))continue
    const reasons=[]
    if(q.sourceKind==='reconstructed')reasons.push('candidate')
    if(!ls.length)reasons.push(answers.has(q.id)?'answerOnly':'unanswered')
    if(ls.some(l=>l.status==='rejected'))reasons.push('unclear')
    if(ls.some(l=>l.status==='open'||l.openText))reasons.push('open')
    if(gs.some(g=>g.status!=='active'))reasons.push('checkGround')
    if(ls.some(l=>!grounds.has(l.id)))reasons.push('noRecordedGround')
    if(ls.length>1)reasons.push('compare')
    const item={id:q.id,question:clip(q.question||q.object),source:q.sourceKind,
      object:q.object,topic:tags.primaryDomain,at:q.at,reasons,lines:ls,
      intent:clip(q.intent),follow:q.follows}
    questions.push(item)
    for(const l of ls)for(const g of grounds.get(l.id)||[]){
      if(groundId && g.id!==groundId)continue
      if(!uses.has(g.id))uses.set(g.id,{g,refs:[]})
      uses.get(g.id).refs.push({item,l})
    }
  }

  const priority=q=>q.reasons.includes('checkGround')?0:q.reasons.includes('unclear')?1:
    q.reasons.includes('open')?2:q.reasons.includes('unanswered')?3:q.reasons.length?4:5
  questions.sort((a,b)=>priority(a)-priority(b)||b.at-a.at)
  let list,format,prompt
  if(mode==='map'){
    // Exact object names group within their primary domain. Keep multiple
    // questions about the same object distinct, even for identical wording.
    list=[...group(questions,q=>JSON.stringify([q.topic,q.object])).values()]
    format=qs=>({
      topic:qs[0].topic,object:qs[0].object,questions:qs.length,
      candidates:count(qs,q=>q.reasons.includes('candidate')),
      unanswered:count(qs,q=>q.reasons.includes('unanswered')),
      toCheck:count(qs,q=>q.reasons.includes('checkGround')),
      open:count(qs,q=>q.reasons.includes('open')||q.reasons.includes('unclear')),
      examples:qs.slice(0,2).map(q=>[q.id,q.question]),
    })
    prompt=tr('按对象列出问题域，区分本人提问与候选。用 questions 核对意向和未决，再请本人挑一条。','Map objects, keeping candidates separate. Check intents and gaps with questions. Invite one choice.')
  }else if(mode==='questions'){
    list=questions
    format=q=>({
      id:q.id,question:q.question,source:q.source,topic:q.topic,object:q.object,intent:q.intent||undefined,
      follows:q.follow||undefined,reasons:q.reasons,lineCount:q.lines.length,
      lines:q.lines.slice(0,3).map(l=>({id:l.id,status:l.status,open:clip(l.openText)||undefined,
        result:clip(l.result),grounds:(grounds.get(l.id)||[]).slice(0,4).map(g=>g.id)})),
    })
    prompt=tr('先问现在想解决哪个差别。多解可对照条件。未确认不等于不懂，缺记录不等于缺理由。','Ask which distinction matters now. Compare conditions. Missing feedback or evidence is inconclusive.')
  }else{
    list=[...uses.values()].map(({g,refs})=>({g,refs,n:unique(refs.map(x=>x.item.id)).length}))
    list.sort((a,b)=>Number(a.g.status==='active')-Number(b.g.status==='active')||b.n-a.n||b.refs.length-a.refs.length)
    format=({g,refs,n})=>({
      id:g.id,ground:clip(g.content,160),status:g.status,source:clip(g.source)||undefined,
      questions:n,uses:refs.length,
      examples:refs.slice(0,3).map(({item,l})=>({questionId:item.id,lineId:l.id,step:clip(l.connection),result:clip(l.result)})),
    })
    prompt=tr('先查失效或共用的根据。它在哪一步被用到？撤掉它，哪一步还成立？用 groundId 和 questions 查受影响的疑问，不批量推翻结论。','Check stale or shared grounds. Which step uses it? What survives without it? Use questions with groundId to trace affected questions. Do not invalidate conclusions automatically.')
  }
  const items=list.slice(offset,offset+k).map(format)
  return {mode,questions:questions.length,total:list.length,items,nextOffset:offset+k<list.length?offset+k:null,prompt}
}
