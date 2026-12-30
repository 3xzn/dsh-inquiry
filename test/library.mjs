import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { testReview } from './review.mjs'
import { testAtlas } from './atlas.mjs'
import { createHarness } from './harness.mjs'
import { openMemory } from '../memory.js'
import { openLibrary } from 'dsh-inquiry/library'
import { createActionRoute } from '../actions.js'
import { buildView } from '../view.js'
import { topics } from '../topics.js'
import { originalFor } from '../originals.js'

const {check,done}=createHarness('library')
const homeDir=mkdtempSync(join(tmpdir(),'inquiry-library-'))
const m=openMemory({homeDir})
let reader
try {
  m.saveSession('s',{topic:'理论'})
  const event=data=>m.recordEvent({sessionId:'s',...data})
  const quote='我在想代数电路的大小'
  const q=event({kind:'question',quote,question:'电路规模',sourceKind:'reconstructed',
    object:'电路',domains:['计算复杂性','代数复杂性']})
  const a=event({kind:'answer',answerTo:q.id,result:'摘要'})
  const ground=m.recordGround({content:'逐个计算运算门',source:'算例'})
  const line=()=>m.recordLine({questionId:q.id,answerEventId:a.id,result:'门数',connection:'列出乘法',grounds:[ground]})
  const l=line()
  line()
  const id=m.read('event',q.id).source_event
  m.bindAnswerEventsToMessage('s','response',0,[{id:'prompt',text:quote+'。'}])
  const question=m.read('event',q.id)
  check('original tags retained',question.recordedDomains.join()==='计算复杂性,代数复杂性')
  check('math first and both fields searchable',question.primaryDomain==='数学' && ['计算复杂度','代数复杂度','计算机科学','数学'].every(t=>question.inferredDomains.includes(t)))
  check('explicit broad subject wins',topics(['计算机科学','代数复杂度']).primaryDomain==='计算机科学')
  check('philosophy inferred from context',topics(['符号学'],'本体论').primaryDomain==='哲学')
  check('semiotics remains independent elsewhere',!topics(['符号学'],'海报分析').domains.includes('哲学'))
  check('open vocabulary retained',topics(['其他维度','其他维度']).domains.join()==='其他维度')
  check('unique prompt and reply bound',m.read('event',id).message_id==='prompt' && m.read('event',a.id).message_id==='response')
  const user=(id,text)=>({type:'user/message',data:{source:{kind:'user'},id,content:[{type:'text',text}]}})
  const assistant=id=>({type:'assistant/message',data:{message:{id,content:[{type:'reasoning',text:'private'},{type:'text',text:'原答'}]}}})
  const events=[user('prompt',quote+'。'),{type:'user/message',data:{source:{kind:'runtime-context'}}},assistant('response')]
  const route=createActionRoute(m,async sid=>sid==='s'?events:[])
  const get=(path,peer={principal:{kind:'owner'}},method='GET')=>route.resource(new Request('http://localhost/api/dsh-inquiry/'+path,{method}),peer)
  const src=await (await get('v1/source?id='+l.id)).json()
  check('resolve both by id',src.user.match==='id' && src.assistant.match==='id' && src.user.text===quote+'。')
  check('visible text only',src.assistant.text==='原答' && !JSON.stringify(src).includes('private'))
  const direct=await (await get('v1/source?id='+a.id)).json()
  check('unlined answer resolves its explicit question',direct.questionId===q.id && direct.user.id==='prompt')
  check('missing session preserves excerpt',!(await originalFor(m,l.id,()=>{throw Error()})).assistant && (await originalFor(m,l.id)).quote===quote)
  check('unknown record', (await get('v1/source?id=nope')).status===404)
  check('non-owners denied', (await get('v1/graph',{})).status===403 && (await get('v1/source?id='+l.id,{})).status===403)
  check('read only', (await get('v1/graph',undefined,'POST')).status===405)
  check('reject arbitrary filters', (await get('v1/graph?sql=select')).status===400 && (await get('v1/graph?limit=101')).status===400)
  const abort=new AbortController()
  const cancelled=createActionRoute(m,async()=>{abort.abort();return events})
  const interrupted=await cancelled.resource(new Request('http://localhost/api/dsh-inquiry/v1/source?id='+l.id),
    {principal:{kind:'owner'},signal:abort.signal})
  check('owner revoked while reading original returns no content',interrupted.status===403 &&
    !(await interrupted.text()).includes(quote))
  const signal=new AbortController()
  const stopRequest=createActionRoute(m,async()=>{signal.abort();return events})
  const gone=await stopRequest.resource(new Request('http://localhost/api/dsh-inquiry/v1/source?id='+l.id,
    {signal:signal.signal}),{principal:{kind:'owner'}})
  check('cancelled request cannot receive an original',gone.status===403)
  const collision=await originalFor(m,l.id,async()=>[user('prompt','另一条发言'),...events])
  check('duplicate user message ids are ambiguous',!collision.user && collision.assistant?.id==='response')
  const atlasPath='view?atlas=1&axis=topic&depth=index&compact=1'
  check('Atlas requires active owner', (await get(atlasPath,{})).status===403 &&
    (await get(atlasPath,{principal:{kind:'owner'},signal:AbortSignal.abort()})).status===403)
  const loadAtlas=async extra=>(await (await get(atlasPath+extra)).json()).view.atlas
  const atlas=await loadAtlas('')
  check('Atlas keeps compact alternatives',atlas.ids.includes(l.id) && atlas.ids.length===3)
  const single=await loadAtlas('&query='+l.id)
  check('Atlas keeps only visible lines', single.ids.length===2 && single.ids.includes(q.id) && single.ids.includes(l.id))
  check('empty Atlas never falls back to all records',await loadAtlas('&query=no-question-here')===null)
  check('no embedded original message or session path',!atlas.html.includes(quote+'。') && !atlas.html.includes('"sessionId":"s"'))
  reader=openLibrary(join(homeDir,'learn.db'))
  const one=reader.graph({id:l.id,detail:'full'})
  check('adjacent edges may leave page',one.nodes[0].data.question_id===q.id && ['uses','explains','draws_from'].every(kind=>one.edges.some(e=>e.from===l.id && e.kind===kind)))
  check('related nodes by id',reader.graph({neighborOf:q.id,kind:'line'}).nodes.length===2)
  check('primary filter differs from tag filter',reader.graph({primaryDomain:'计算机科学'}).nodes.length===0 && reader.graph({domain:'计算机科学',kind:'line'}).nodes.length===2)
  const opts={query:'代数复杂度 电路',kind:'question'}
  const graph=reader.graph(opts)
  check('same API via host, HTTP and external reader',graph.nodes[0].id===q.id && JSON.stringify(graph)===JSON.stringify(m.graph(opts)) && JSON.stringify(graph)===JSON.stringify(await (await get('v1/graph?'+new URLSearchParams(opts))).json()))
  check('summary omits data and workspace',!('data' in graph.nodes[0]) && !('workspace' in graph.nodes[0]))
  check('exact time bounds',reader.graph({id:q.id,from:q.at,to:q.at+1}).nodes.length===1 && reader.graph({id:q.id,to:q.at}).nodes.length===0)
  const page=reader.graph({kind:'line',limit:1})
  const last=reader.graph({kind:'line',limit:1,offset:page.nextOffset})
  check('stable pagination',page.nextOffset===1 && last.nextOffset===null && page.nodes[0].id!==last.nodes[0].id)
  const old=event({kind:'question',question:'记录',quote,sourceKind:'he_asked'})
  const oa=event({kind:'answer',answerTo:old.id,result:'旧结果'})
  const lookup=list=>originalFor(m,oa.id,async()=>list)
  check('unique historic prompt, reply candidate', (await lookup(events)).user.match==='quote' && (await lookup(events)).assistant.match==='candidate')
  check('multiple replies ambiguous',!(await lookup([...events,assistant('another')])).assistant)
  check('turn boundary respected',!(await lookup([events[0],{type:'turn/end'},events[2]])).assistant)
  check('duplicate quote ambiguous',!(await lookup([...events,user('second',quote)])).user)
  m.bindAnswerEventsToMessage('s','r',0,[{id:'a',text:quote},{id:'b',text:quote}])
  check('no binding from duplicate quote',!m.read('event',m.read('event',old.id).source_event).message_id)
  const view=async params=>(await (await get('view?sessions=1&axis=topic&compact=1&'+new URLSearchParams(params))).json())
  const byDomain=await view({domain:'计算复杂度'})
  check('one primary group, retains alternatives',byDomain.view.groups[0].key==='数学' && byDomain.view.entries.length===1 && byDomain.view.entries[0].alternatives.length===1)
  check('all tags in options',byDomain.domains.includes('数学') && byDomain.domains.includes('计算复杂度'))
  const map=await view({depth:'map',axis:'time',domain:'代数复杂性'})
  check('map counts an alias-rich question under one primary group',map.view.groups.length===1 && map.view.groups[0].key==='数学' && map.view.groups[0].count===2 && map.view.groups[0].objects.length===1)
  const filtered=(await view({domain:'计算复杂度',parts:'question,ground'})).view
  check('combined selection keeps alternatives',filtered.entries.length===1 && filtered.entries[0].alternatives.length===1 && filtered.entries[0].grounds[0].id===ground.id)
  const bothTags=await (await get('view?axis=topic&compact=1&domain='+encodeURIComponent('计算复杂度')+'&domain='+encodeURIComponent('数学'))).json()
  check('HTTP view intersects repeated domain tags',
    bothTags.view.scope.domains.join('|')==='计算复杂度|数学' && bothTags.view.counts.lines===2 && bothTags.view.entries.length===1,
    JSON.stringify(bothTags.view.scope))
  const missingTag=await (await get('view?domain='+encodeURIComponent('计算复杂度')+'&domain='+encodeURIComponent('不存在'))).json()
  check('HTTP view excludes records missing a selected tag',missingTag.view.counts.lines===0)
  const grounds=(await view({parts:'ground',k:1})).view
  check('empty rows excluded before paging',grounds.entries.length===1 && !grounds.truncated && grounds.counts.questionEvents===1)
  check('question-only includes answer-only records', (await view({parts:'question'})).view.entries.length===2)
  check('connection excludes records with no line', (await view({parts:'connection'})).view.entries.length===1)
  check('result includes answer-only records', (await view({parts:'result'})).view.entries.length===2)
  const rows=m.viewRows()
  for(let i=0;i<210;i++) rows.questions.push({id:'x'+i,at:q.at+1+i,question:'其他'})
  const hit=buildView(rows,{axis:'topic',compact:true,query:'我在想 算例 摘要',k:1})
  check('cross-field search before pagination',hit.entries[0].questionId===q.id && !hit.truncated)
  const all=buildView(rows,{axis:'time',k:2})
  const more=buildView(rows,{axis:'time',k:2,offset:2})
  check('view pages disjoint',all.truncated && !more.entries.some(e=>all.entries.some(x=>x.id===e.id)))
  const chain={questions:[{id:'a',at:1},{id:'b',at:2},{id:'c',at:3,follows:'a'}],sessions:[],lines:[],grounds:[],links:[]}
  check('stable follow-up order across pages',[0,1,2].map(offset=>buildView(chain,{axis:'followup',k:1,offset}).entries[0].id).join()==='a,c,b')
  const absent=join(homeDir,'absent.db')
  try {openLibrary(absent).close()} catch {}
  check('no implicit creation',!existsSync(absent))
  testReview(check,homeDir)
  testAtlas(check,homeDir)
  done()
} finally {
  reader?.close()
  m.close()
  rmSync(homeDir,{recursive:true,force:true})
}
