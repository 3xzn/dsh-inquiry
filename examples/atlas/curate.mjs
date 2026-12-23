// The current DSH agent supplies the interpretation. No model client or library access.
import {readFileSync, realpathSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
import {createHash} from 'node:crypto'
import {save} from './export.mjs'

const alias=i=>'Q'+String(i+1).padStart(3,'0')
const pair=(a,b)=>JSON.stringify([a,b].sort())
const stamp=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0,16)
const clip=s=>s?.length>100?s.slice(0,99)+'…':s||undefined
const read=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))

export function brief(data){
  const ids=new Map(data.questions.map((q,i)=>[q.id,alias(i)]))
  return {
    snapshot:stamp(data), partial:!!data.more,
    questions:data.questions.map((q,i)=>({
      id:alias(i),session:q.session,topic:q.group||q.tags[0],title:q.title,
      question:clip(q.text),intent:clip(q.intent),open:clip(q.open),
      lines:q.lines.map(l=>[l.status,clip(l.result||l.reason),clip(l.open)].filter(Boolean)),
    })),
    recorded:data.relations.map(e=>[ids.get(e.from),ids.get(e.to),e.kind]),
  }
}

function fields(obj,allowed){
  if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).some(k=>!allowed.includes(k)))
    throw Error('Unexpected fields. Allowed: '+allowed.join(', '))
}
function text(value,max){
  if(typeof value!=='string'||!value.trim()||value.length>max||/[\u0000-\u001f]/.test(value))
    throw Error('Expected non-empty single line, max '+max)
  return value.trim()
}

export function curate(data,plan){
  fields(plan,['snapshot','topics','titles','links'])
  if(plan.snapshot!==stamp(data))throw Error('Wrong snapshot. Regenerate the brief.')
  const byAlias=new Map(data.questions.map((q,i)=>[alias(i),q.id]))
  const lookup=k=>{
    if(!byAlias.has(k))throw Error('Unknown question: '+k)
    return byAlias.get(k)
  }
  const edits=new Map()
  for(const [field,key] of [['topics','topic'],['titles','title']]){
    const values=plan[field]===undefined?{}:plan[field]
    fields(values,[...byAlias.keys()])
    for(const [k,name] of Object.entries(values)){
      const id=lookup(k)
      edits.set(id,{...edits.get(id),[key]:text(name,60)})
    }
  }
  const taken=new Set(data.relations.map(e=>pair(e.from,e.to)))
  if(!Array.isArray(plan.links))throw Error('Expected links array')
  const links=plan.links.map(e=>{
    fields(e,['from','to','note'])
    const from=lookup(e.from),to=lookup(e.to),key=pair(from,to)
    if(from===to||taken.has(key))throw Error('Self or duplicate link: '+e.from+' / '+e.to)
    taken.add(key)
    return {from,to,kind:'agent_hint',note:text(e.note,400)}
  })
  if(!edits.size&&!links.length)throw Error('No edits. Keep the original snapshot.')
  return {...data,editorial:{nodes:Object.fromEntries(edits),links}}
}

export function main(args){
  const {values:v,positionals}=parseArgs({args,allowPositionals:true,options:{
    apply:{type:'string'},out:{type:'string'},lang:{type:'string',default:'zh'},
  }})
  if(positionals.length!==1||!!v.apply!==!!v.out||!['zh','en'].includes(v.lang))
    throw Error('node curate.mjs SNAPSHOT_DIR [--apply plan.json --out NEW_FOLDER] [--lang zh|en]')
  const data=read(join(positionals[0],'graph-data.json'))
  if(data.version!==1||data.editorial)throw Error('Use an original, unedited Atlas v1 snapshot.')
  if(!v.apply)return JSON.stringify(brief(data))
  const curated=curate(data,read(v.apply))
  const path=save(curated,v.out,v.lang)
  return JSON.stringify({path,edited:Object.keys(curated.editorial.nodes).length,links:curated.editorial.links.length})
}
if(process.argv[1]&&process.argv[1]!=='-'&&import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href){
  try{console.log(main(process.argv.slice(2)))}
  catch(e){console.error(e.message);process.exitCode=1}
}
