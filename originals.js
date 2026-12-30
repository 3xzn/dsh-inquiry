// Resolve on demand against the host. Never copy full transcripts into learn.db.
function visible(message) {
  return (message?.content ?? []).filter(b=>b.type==='text' && typeof b.text==='string').map(b=>b.text).join('\n')
}
function turns(events) {
  const list=[]
  let turn
  for (const e of events) {
    if (e.type==='turn/start' || e.type==='turn/end') turn=null
    if (e.surfaceOp && e.surfaceOp!=='append') continue
    if (e.type==='user/message') {
      // DSH inserts time, skill and runtime context between the real prompt and reply.
      if (e.data?.source?.kind!=='user') continue
      turn={id:e.data.id,text:visible(e.data),replies:[]}
      list.push(turn)
    }
    if (e.type!=='assistant/message') continue
    const m=e.data?.message
    if (!m?.id || m.content?.some(b=>b.type==='tool-call') || !visible(m)) continue
    if (!turn) { turn={text:'',replies:[]};list.push(turn) }
    turn.replies.push({id:m.id,text:visible(m)})
  }
  return list
}
export async function originalFor(mem,id,load) {
  const line=mem.read('line',id)
  const event=line?null:mem.read('event',id)
  if (!line && !event) return null
  const q=line?mem.read('event',line.question_id):event.kind==='question'?event:event.kind==='answer' && event.answer_to?mem.read('event',event.answer_to):null
  const a=line?mem.read('event',line.answer_event_id):event?.kind==='answer'?event:null
  const raw=q?.source_event?mem.read('event',q.source_event):q??event
  const quote=raw?.kind==='answer'?'':raw?.quote || q?.quote || ''
  const sid=raw?.session_id || q?.session_id
  const aid=a?.session_id
  const base={version:1,id,quote,summary:a?.result||a?.connection||'',user:null,assistant:null,
    questionId:q?.id||'',answerId:a?.id||'',sessionId:sid||aid||'',answerSessionId:aid||'',messageId:a?.message_id||''}
  const cache=new Map()
  async function read(session) {
    if (!session || !load || !mem.sessionState(session)) return []
    if (!cache.has(session)) {
      try { cache.set(session,turns(await load(session))) } catch { cache.set(session,[]) }
    }
    return cache.get(session)
  }
  const userId=raw?.kind==='utterance'?raw.message_id:''
  const users=(quote||userId)?await read(sid):[]
  const byId=userId ? users.filter(u=>u.id===userId) : []
  const exactUser=byId.length===1 ? byId[0] : null
  const matching=quote?users.filter(u=>u.text.trim()===quote.trim() || (quote.trim().length>=8 && u.text.includes(quote.trim()))):[]
  const paired=matching.filter(u=>aid===sid && a?.message_id && u.replies.some(r=>r.id===a.message_id))
  const user=exactUser || (!userId && matching.length===1?matching[0]:!userId && paired.length===1?paired[0]:null)
  if (user?.text) base.user={id:user.id,text:user.text,match:exactUser?'id':matching.length===1?'quote':'paired',sessionId:sid}
  if (a?.kind==='answer' && a.message_id) {
    const replies=(await read(aid)).flatMap(t=>t.replies).filter(r=>r.id===a.message_id)
    if (replies.length===1) base.assistant={...replies[0],match:'id',sessionId:aid}
  } else if (a?.kind==='answer' && aid===sid && user?.replies.length===1) {
    base.assistant={...user.replies[0],match:'candidate',sessionId:aid}
  }
  return base
}
