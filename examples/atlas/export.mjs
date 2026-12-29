import { organize } from './organize.mjs'
import { openLibrary } from 'dsh-inquiry/library'
import { parseArgs } from 'node:util'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { realpathSync } from 'node:fs'

// Read only question roots in the requested scope. Expand through explains
// and uses, never through the other questions of a shared answer or premise.
export function collect(graph, scope, max=60) {
  const nodes=new Map(), edges=new Map()
  function pages(params, cap=Infinity) {
    const found=new Map()
    let offset=0
    do {
      let edgeOffset=0,page
      const limit=Math.min(100,cap-found.size)
      do {
        page=graph({...params,limit,offset,edgeOffset,detail:'full'})
        if (page.version!==1) throw Error('Expected graph v1')
        for(const node of page.nodes) {
          found.set(node.id,node)
          nodes.set(node.id,node)
        }
        for(const e of page.edges) edges.set(JSON.stringify([e.from,e.to,e.kind,e.ref]),e)
        edgeOffset=page.nextEdgeOffset
      } while(edgeOffset!==null)
      offset=page.nextOffset
    } while(offset!==null && found.size<cap)
    return {items:[...found.values()],more:offset!==null}
  }
  const {items,more}=pages({...scope,kind:'question'},max)
  const ids=new Set(items.map(q=>q.id))
  const lines=new Map()
  for (const q of items) {
    for(const l of pages({kind:'line',neighborOf:q.id}).items) {
      if (l.data.question_id===q.id) lines.set(l.id,l)
    }
  }
  const uses=new Map()
  for (const e of edges.values()) if(e.kind==='uses' && lines.has(e.from)){
    if(!uses.has(e.from)) uses.set(e.from,[])
    uses.get(e.from).push({id:e.to,note:e.note,role:e.ref})
  }
  const grounds=[]
  for (const id of new Set([...uses.values()].flat().map(g=>g.id))) {
    const g=pages({kind:'ground',id}).items[0]
    if (!g) throw Error('Missing ground. Retry with a stable snapshot.')
    grounds.push({id,text:g.data.content,source:g.data.source,status:g.status})
  }
  // Local aliases distinguish sessions without exporting their identifiers.
  const sessions=new Map()
  for(const q of items)if(q.sessionId&&!sessions.has(q.sessionId))sessions.set(q.sessionId,'S'+(sessions.size+1))
  const questions=items.map(q=>({
    session:sessions.get(q.sessionId),
    id:q.id,text:q.data.question||q.label,tags:q.domains,source:q.data.source_kind,
    quote:q.data.quote,intent:q.data.intent,open:q.data.open,
    lines:[...lines.values()].filter(l=>l.data.question_id===q.id).map(l=>({
      id:l.id,answer:l.data.answer_event_id,status:l.status,reason:l.data.connection,
      result:l.data.result,open:l.data.open,grounds:uses.get(l.id)||[],
    })),
  }))
  const relations=[]
  for (const {from,to,kind,note} of edges.values()) {
    if(ids.has(from) && ids.has(to) && ['follows','supersedes'].includes(kind))
      relations.push({from,to,kind,note})
    if(lines.has(from) && lines.has(to))
      relations.push({from:lines.get(from).data.question_id,to:lines.get(to).data.question_id,
        fromLine:from,toLine:to,kind,note})
    if(ids.has(from) && kind==='follows') {
      for(const l of lines.values()) if(l.data.answer_event_id===to && l.data.question_id!==from)
        relations.push({from,to:l.data.question_id,kind:'via_answer',note:to})
    }
  }
  const hints=organize(items,questions,relations)
  return {version:1,more,questions,grounds,relations,hints}
}

const file=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const template=()=>file('index.html')
export function demo() {
  return JSON.parse(template().match(/<script id="data" type="application\/json">([\s\S]+?)<\/script>/)[1])
}
const literal=value=>String(value||'').replace(/\r\n?|\n/g,' ').replace(/[\\`*_\[\]<>!#|~$&{}]/g,c=>'\\'+c)
export function save(data,out,lang='zh') {
  if(!data.questions.length) throw Error('没有匹配的疑问 / No matching questions')
  const t=(zh,en)=>lang==='en'?en:zh
  const html=template().replace(/(<script id="data" type="application\/json">)[\s\S]*?<\/script>/,
    (_,head)=>head+JSON.stringify({...data,lang}).replaceAll('<','\\u003c')+'</script>')
    .replace('<link rel="stylesheet" href="atlas.css">',()=>'<style>'+file('atlas.css')+'</style>')
    .replace(/<script src="(map|sidebar|viewer)\.js"><\/script>/g,(_,name)=>'<script>'+file(name+'.js')+'</script>')
  const dir=resolve(out)
  mkdirSync(dir,{mode:0o700}) // never merge with, or replace, an earlier snapshot
  const write=(name,s)=>writeFileSync(join(dir,name),s,{flag:'wx',mode:0o600})
  write('index.html',html)
  write('graph-data.json',JSON.stringify(data,null,2))
  mkdirSync(join(dir,'notes'),{mode:0o700})
  const names=new Map(data.questions.map((q,i)=>[q.id,'Q'+String(i+1).padStart(3,'0')]))
  const link=id=>'[['+names.get(id)+']]'
  const index=['# '+t('疑问索引','Questions'),data.more?t('仅部分结果','Partial selection'):'']
  for(const q of data.questions){
    const edit=data.editorial?.nodes[q.id]
    const annotation=[edit?.topic,edit?.title].filter(Boolean).map(literal).join(' · ')
    const credit=t('Agent 编注','Agent interpretation')
    index.push('- '+link(q.id)+' '+literal(q.text)+(annotation?' · '+credit+' · '+annotation:''))
    const body=['# '+literal(q.text),literal(q.id)+' · '+literal(q.source),q.tags.map(literal).join(' · ')]
    if(annotation)body.push(credit+' · '+annotation)
    for(const value of [q.quote,q.intent,q.open]) if(value) body.push(literal(value))
    if(!q.lines.length) body.push(t('暂无解释记录','No recorded explanation'))
    const related=new Set()
    for(const l of q.lines) {
      body.push('## '+literal(l.status)+' · '+literal(l.id),t('回答','Answer')+' '+literal(l.answer))
      for(const use of l.grounds){
        const g=data.grounds.find(g=>g.id===use.id)
        body.push('> '+[g.text,g.status,g.id,g.source,use.note].filter(Boolean).map(literal).join(' · '))
        for(const other of data.questions) if(other!==q && other.lines.some(x=>x.grounds.some(y=>y.id===g.id)))
          related.add(link(other.id)+' · '+t('共用根据 ','Shared ground ')+literal(g.id))
      }
      for(const v of [l.reason,l.result,l.open]) if(v) body.push(literal(v))
    }
    for(const e of data.relations) if([e.from,e.to].includes(q.id))
      related.add([link(e.from),'→',link(e.to),literal(e.kind),literal(e.note)].join(' '))
    for(const e of data.editorial?.links||[])if([e.from,e.to].includes(q.id))
      related.add(credit+' · '+link(q.id===e.from?e.to:e.from)+' · '+literal(e.note))
    write('notes/'+names.get(q.id)+'.md',[...body,...related].join('\n\n')+'\n')
  }
  write('notes/Index.md',index.join('\n')+'\n')
  return join(dir,'index.html')
}

export function main(args) {
  const options=Object.fromEntries(['db','out','domain','query','sessionId','setId','max','lang'].map(k=>[k,{type:'string'}]))
  const {values:{db,out,demo:sample,max='60',lang='zh',...scope}}=parseArgs({args,options:{...options,demo:{type:'boolean'}}})
  if(!out || (!!sample===!!db) || !['zh','en'].includes(lang) || !Number.isInteger(+max) || +max<1 || +max>300 ||
     Object.values(scope).some(v=>!v.trim()) || (sample && Object.keys(scope).length))
    throw Error('node export.mjs --out NEW_FOLDER (--demo | --db FILE [--domain TAG] [--query WORDS] [--setId ID] [--sessionId ID] [--max 1..300]) [--lang zh|en]')
  if(sample) return save(demo(),out,lang)
  const reader=openLibrary(db,{locale:lang,snapshot:true})
  let data
  try { data=collect(reader.graph,scope,+max) }
  finally { reader.close() }
  return save(data,out,lang)
}
if(process.argv[1] && process.argv[1]!=='-' && import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href) {
  try { console.log(main(process.argv.slice(2))) }
  catch(e){ console.error(e.message);process.exitCode=1 }
}
