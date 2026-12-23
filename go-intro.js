// The engine OS does not identify a remote client. An active native subscription
// identifies the session without reading chat content or recording any device ID.
import {writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {defaultHomeDir} from './memory.js'

const active=new Map()
const shown=new Set()
function key(dir,sid){return JSON.stringify([dir,sid])}

export function watchNative(homeDir,sid){
  if(!sid)return ()=>{}
  const id=key(resolve(homeDir),sid)
  active.set(id,(active.get(id)||0)+1)
  let closed=false
  return ()=>{
    if(closed)return
    closed=true
    const count=active.get(id)-1
    if(count)active.set(id,count)
    else active.delete(id)
  }
}

export function offerGoGuide(homeDir,sid,locale){
  const dir=resolve(homeDir||defaultHomeDir())
  if(!active.has(key(dir,sid))||shown.has(dir))return ''
  // Only claim the reminder on an actual Inquiry user turn. One per library.
  try{
    writeFileSync(join(dir,'.dsh-go-intro-v1'),'1\n',{flag:'wx',mode:0o600})
  }catch(error){
    if(error.code==='EEXIST')shown.add(dir)
    return ''
  }
  shown.add(dir)
  return locale==='en'
    ? '\nThis chat has an active dsh-Go native client. Address the request first, then ask once: “Inquiry has a short dsh-Go guide. Would you like a walkthrough of marking explanations and resuming questions?” If they agree, read inquiry_help topic go. If they already asked for help, explain directly.'
    : '\n本会话有 dsh-Go 原生端在线。先正常回答，再只问一次：“问学有一份 dsh-Go 使用说明，需要我讲讲怎么逐条确认理解、接着上次的问题学吗？”对方愿意再查 inquiry_help 的 go 章讲解。若已经在问用法，直接讲。'
}
