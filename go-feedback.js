// Native message menu and review details share the same two independent votes.
import {openMemory} from './memory.js'
import {clip,t} from './go-view.js'

export const PAGE=4
const text=(value,muted=false)=>({type:'text',text:value,...(muted?{tone:'muted'}:{})})
const buttons=(...items)=>({type:'actions',items})
const action=(label,id,args)=>({label,action:{id,args}})
const messageScope=scope=>[scope?.sessionId,scope?.messageId].every(id=>typeof id==='string' && id.trim()!=='')
const missing=locale=>t(locale,'这条消息暂时没有绑定问学回答。可稍后重试，或从「问学 → 最近」查看。','No saved reply for this message yet. Retry later or open Inquiry → Recent.')

function target(reader,scope,state){
  if(!reader)return null
  if(messageScope(scope))return {sid:scope.sessionId,mid:scope.messageId}
  if(scope.messageId || state.selected?.kind!=='line')return null
  const reply=reader.replyForLine(state.selected.id)
  if(!reply?.sid || (state.scopeMode==='session'&&scope.sessionId&&scope.sessionId!==reply.sid))return null
  return {...reply,selected:state.selected.id}
}

function votes(locale,mid,previous,lineId='',tokens){
  const label=(choice,zh,en)=>{
    const active=previous===choice
    return action((active?'✓ ':'')+t(locale,zh,en),'feedback',{mid,lineId,previous,choice,...(tokens?{gesture:tokens[lineId]}:{})})
  }
  return lineId
    ? buttons(label('confirmed','理解','Understood'),label('rejected','不理解','Unclear'))
    : buttons(label('accepted','认可','Endorse'),label('rejected','不认可','Disagree'))
}

export function withFeedback(view,reader,scope,state,locale,link,fresh=false){
  const ref=target(reader,scope,state)
  if(!ref)return view
  const saved=reader.boundFeedback(ref.sid,ref.mid)
  if(fresh && link && saved){
    return link.view(ref.sid,ref.mid,saved,{scope}).then(reply=>renderFeedback(view,ref,state,locale,reply))
  }
  const reply=link && saved?link.cached(ref.sid,ref.mid,saved,{scope}):saved
  return renderFeedback(view,ref,state,locale,reply)
}

function renderFeedback(view,ref,state,locale,reply){
  if(!reply)return ref.selected?view:{type:'stack',children:[text(missing(locale))]}
  const {lines,verdict}=reply
  const rows=[]
  const note=text(t(locale,'再次点击已选项可撤回。评价整条回答不会改变理解状态。','Tap a checked choice again to undo. Rating a reply leaves understanding unchanged.'),true)
  const rating=[text(t(locale,'整条回答','Whole reply')),votes(locale,ref.mid,verdict,'',reply.tokens),note]
  if(reply.delivery)rating.push(text(reply.delivery==='pending'?t(locale,'已保存，待下次发言','Saved for your next turn'):
    t(locale,'送达待核对','Delivery unverified'),true))
  if(ref.selected){
    const current=lines.find(l=>l.id===ref.selected)
    if(current)rows.push(text(t(locale,'这条解释','This explanation')),votes(locale,ref.mid,current.status,current.id,reply.tokens))
    rows.push(...rating)
    view.children.splice(view.children.findIndex(n=>n.type==='actions'),0,{type:'stack',children:rows})
    return view
  }
  const count=lines.filter(l=>l.status==='confirmed').length
  const start=Math.min(state.start||0,Math.max(0,Math.floor((lines.length-1)/PAGE)*PAGE))
  const title=t(locale,'问学 · 确认','Inquiry · Review')
  rows.push(...rating)
  if(!lines.length)rows.push(text(t(locale,'还没有可以逐条确认的解释。','No eligible explanations yet.')))
  else rows.push(text(t(locale,'已理解 ','Understood ')+count+'/'+lines.length))
  for(const [i,line] of lines.slice(start,start+PAGE).entries()){
    rows.push(text((start+i+1)+'. '+clip(line.question,180)))
    rows.push(text(clip(line.result||line.connection||line.open||t(locale,'未记录结果','No recorded result'),300),true))
    rows.push(votes(locale,ref.mid,line.status,line.id,reply.tokens))
  }
  const pages=[]
  if(start>0)pages.push(action(t(locale,'上一页','Previous'),'page',{start:start-PAGE}))
  if(start+PAGE<lines.length)pages.push(action(t(locale,'下一页','Next'),'page',{start:start+PAGE}))
  if(pages.length)rows.push(buttons(...pages))
  return {type:'stack',title,children:rows}
}

export function vote(reader,homeDir,scope,state,event,link){
  if(event.signal?.aborted)throw Error('DENIED')
  const value=event.value
  const ref=target(reader,scope,state)
  if(!ref||value?.mid!==ref.mid||typeof value.lineId!=='string'||
    (value.lineId&&ref.selected&&value.lineId!==ref.selected))throw Error('Stale target')
  // Never accept session IDs or arbitrary reply IDs from action arguments.
  if(link){
    const choice=value.choice===value.previous?(value.lineId?'proposed':''):value.choice
    return link.click(ref.sid,ref.mid,value.lineId,choice,value.gesture,
      reader.boundFeedback(ref.sid,ref.mid),{scope,event,signal:event.signal}).then(()=>link.refresh(ref.sid,{scope}))
  }
  const writer=openMemory({homeDir,feedbackOnly:true})
  try{writer.applyFeedback(ref.sid,ref.mid,value)}
  finally{writer.close()}
}
