import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {feedbackProjection,bindFeedback} from '../core-feedback.js'
import {dshFeedback} from '../dsh-feedback.js'

const load=file=>import(pathToFileURL(join(process.env.INQUIRY_CORE_DIR,'core',file)))
export const core=await load('index.js')
const {openStore}=await load('sqlite/index.js')
const {prepareTrial}=await load('compat/trial.js')
export const identity={owner:'me',space:'test'}
export const route={recipient:'lesson',purpose:'study'}
export async function write(port,op,args){
  const ret=await port({v:core.version,op,args,key:randomUUID()})
  assert.ok(ret.ok,ret.error)
  return ret.result.id
}
export function standalone(directory,mode='create'){
  const store=openStore({path:join(directory,'isolated.db'),mode,projection:feedbackProjection})
  return {store,api:core.openCore({...identity,store})}
}
export async function owner(api,writer='desktop'){
  const ticket=await api.issue({actor:'me',role:'owner',via:'local',writer,allowed:['read','say','judge','amend']})
  return {ticket,port:await api.connect(ticket)}
}
export async function demo(directory,source,sid,mid,line,verify,readPersisted){
  const trial=await prepareTrial({source,directory,...identity})
  const {mapped}=trial.upgrade()
  const store=trial.openStore({projection:feedbackProjection})
  const api=core.openCore({...identity,store})
  try{
    const provider=await api.connect(await api.issue({actor:'legacy.v6',role:'provider',via:'migration',writer:'migration',allowed:['pin']}))
    const targets={}
    let initial
    for(const m of mapped){
      if(m.session!==sid || m.id!==(m.kind==='line'?line:mid))continue
      if(m.kind==='line')initial=m.initial
      const axis=m.kind==='message'?'endorse':'understand'
      targets[m.kind]={target:await write(provider,'pin',m.reference),label:m.kind==='message'?'整条回答':'推导步骤',
        baseline:{[axis]:['accepted','confirmed'].includes(m.status)?'yes':m.status==='rejected'?'no':null}}
    }
    const {ticket}=await owner(api)
    const channel=await bindFeedback({core,api,store,ticket,targets,authorized:()=>true,...route})
    const link=dshFeedback({verify,readPersisted,resolve:id=>id===sid && ({channel,...route,
      neutral:l=>l===line && initial==='open'?'open':'proposed',
      name:(message,l)=>message===mid && (l===line?'line':l===''?'message':null)})})
    return {channel,link,trial,api}
  }catch(error){await api.close();throw error}
}
