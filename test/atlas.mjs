import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { openLibrary } from '../library.js'
import { openMemory } from '../memory.js'
import { brief, curate, main as edit } from '../examples/atlas/curate.mjs'
import {buildView} from '../view.js'
import {pageAtlas} from '../examples/atlas/live.mjs'
import { main, collect } from '../examples/atlas/export.mjs'

export function testAtlas(check,root){
  const homeDir=join(root,'atlas')
  const db=openMemory({homeDir})
  const out=join(root,'graph')
  const run=(...args)=>main(['--db',db.dbPath,'--out',out,...args])
  try{
    const ground=db.recordGround({content:'Same evidence'})
    const answer=db.recordEvent({kind:'answer',result:'PRIVATE REPLY'})
    const add=(question,domain,follows)=>{
      const q=db.recordEvent({kind:'question',question,sourceKind:'he_asked',domains:[domain],follows})
      db.recordLine({questionId:q.id,answerEventId:answer.id,result:'Result',grounds:[ground]})
      return q
    }
    const q1=add('</script><script>throw 1</script>','Acoustics')
    const q2=add('Tuning','Acoustics',q1.id)
    add('PRIVATE QUESTION','Other')
    db.recordEvent({kind:'question',question:'Unanswered',sourceKind:'reconstructed',domains:['Acoustics']})
    const before=db.stats().rows
    assert.throws(()=>run('--domain','Absent'))
    check('empty selection creates no snapshot',!existsSync(out))
    const html=readFileSync(run('--domain','Acoustics'),'utf8')
    const data=JSON.parse(readFileSync(join(out,'graph-data.json')))
    check('one ground across two questions, no outsiders',data.questions.length===3 && data.grounds.length===1 && !html.includes('PRIVATE'))
    check('explicit direction',data.relations.some(r=>r.from===q2.id && r.to===q1.id && r.kind==='follows'))
    check('candidate preserved',data.questions.some(q=>q.source==='reconstructed' && !q.lines.length))
    check('inline export escapes markup',!html.includes('<script>throw 1') && !html.includes('src="viewer.js"'))
    const notes=data.questions.map((_,i)=>readFileSync(join(out,'notes','Q00'+(i+1)+'.md'),'utf8'))
    check('notes link shared evidence',notes.filter(s=>s.includes('共用根据') && s.includes('[[Q')).length===2)
    assert.throws(()=>run('--domain','Acoustics'),{code:'EEXIST'})
    assert.throws(()=>run('--max','0'))
    check('reruns preserve files and library',readFileSync(join(out,'index.html'),'utf8')===html && JSON.stringify(before)===JSON.stringify(db.stats().rows))
    const input=JSON.parse(edit([out]))
    assert.equal(input.snapshot,brief(data).snapshot)
    assert.ok(!JSON.stringify(input).includes('PRIVATE'))
    const a=input.questions.find(q=>q.question==='Unanswered').id
    const b=input.questions.find(q=>q.question==='Tuning').id
    const c=input.questions.find(q=>q.id!==a&&q.id!==b).id
    const edge={from:a,to:b,note:'Shared test </script><script>throw 2</script>'}
    const plan={snapshot:input.snapshot,topics:{[a]:'Compare'},titles:{[a]:'Question'},links:[edge]}
    for(const change of [{snapshot:'stale'},{topics:{Q999:'invalid'}},{extra:true},
      {links:[{...edge,to:a}]},{links:[{...edge,to:'Q999'}]},{links:[{...edge,note:' '}]},
      {links:[edge,{...edge,from:b,to:a}]},{links:[{...edge,from:c}]}])
      assert.throws(()=>curate(data,{...plan,...change}))
    const folder=join(root,'curated'),file=join(root,'plan.json')
    writeFileSync(file,JSON.stringify(plan))
    const path=JSON.parse(edit([out,'--apply',file,'--out',folder])).path
    assert.ok(!readFileSync(path,'utf8').includes('<script>throw 2'))
    const {editorial,...rest}=JSON.parse(readFileSync(join(folder,'graph-data.json')))
    assert.deepEqual(rest,data)
    assert.equal(editorial.links[0].kind,'agent_hint')
    assert.match(readFileSync(join(folder,'notes',b+'.md'),'utf8'),/Agent 编注/)
    assert.equal(readFileSync(join(out,'index.html'),'utf8'),html)
    assert.throws(()=>edit([folder]))
    const paged=params=>db.graph({...params,limit:1})
    check('pages and cap',collect(paged,{},5).questions.length===4 && collect(paged,{},2).more)
    // Commit a new explanation after the question page but before the line query.
    const pinned=openLibrary(db.dbPath,{snapshot:true})
    const latest=openLibrary(db.dbPath)
    try{
      let inserted
      const batch=collect(params=>{
        const page=pinned.graph({...params,limit:1})
        inserted??=db.recordLine({questionId:q1.id,answerEventId:answer.id,
          result:'Later explanation',grounds:[ground]}).id
        return page
      },{domain:'Acoustics'})
      check('one read snapshot across Atlas questions and explanations',
        batch.questions.length===3 && !batch.questions.flatMap(q=>q.lines).some(l=>l.id===inserted))
      check('default reader sees the next committed explanation',
        latest.graph({kind:'line',id:inserted}).nodes[0]?.id===inserted)
    }finally{pinned.close();latest.close()}
    // The answer is explicitly attached to q1, but another question uses it as evidence.
    const direct=db.recordEvent({kind:'answer',answerTo:q1.id,result:'PRIVATE ANSWER'})
    db.recordLine({questionId:q2.id,answerEventId:direct.id,result:'Alternative',grounds:[ground]})
    const follow=db.recordEvent({kind:'question',question:'Tuning followup',sourceKind:'he_asked',
      follows:direct.id,domains:['Acoustics']})
    const plain=db.recordEvent({kind:'question',question:'Tuning earlier',sourceKind:'he_asked'})
    const reply=db.recordEvent({kind:'answer',answerTo:plain.id,result:'PRIVATE WITHOUT LINE'})
    const next=db.recordEvent({kind:'question',question:'Tuning next',sourceKind:'he_asked',follows:reply.id})
    const shared=db.recordEvent({kind:'question',question:'Tuning fallback',sourceKind:'he_asked',follows:answer.id})
    const rows=db.viewRows()
    function embedded(query){
      const view=buildView(rows,{axis:'topic',depth:'index',compact:true,query})
      const {html}=pageAtlas(rows,view,'en',0)
      return JSON.parse(html.match(/<script id="data" type="application\/json">([\s\S]+?)<\/script>/)[1])
    }
    const targets=(data,id)=>data.relations.filter(e=>e.from===id&&e.kind==='via_answer').map(e=>e.to)
    for(const [label,read] of [['desktop',embedded],['offline',query=>collect(paged,query?{query}:{})]]){
      const whole=read(undefined)
      check(label+' prefers explicit answer target over another line',targets(whole,follow.id).join()===q1.id)
      check(label+' includes direct answer without a line',targets(whole,next.id).join()===plain.id)
      const fallback=read('Tuning fallback')
      check(label+' deduplicates same-answer candidates and respects scope',
        targets(whole,shared.id).length===3&&new Set(targets(whole,shared.id)).size===3
        &&targets(fallback,shared.id).length===0)
      const scoped=read('Tuning')
      check(label+' never retargets an out-of-scope answer',scoped.questions.some(q=>q.id===follow.id)
        &&scoped.questions.some(q=>q.id===q2.id)&&!scoped.questions.some(q=>q.id===q1.id)
        &&targets(scoped,follow.id).length===0&&!JSON.stringify(scoped).includes('PRIVATE'))
    }
    const demo=main(['--demo','--out',join(root,'demo'),'--lang','en'])
    check('demo without personal data',readFileSync(demo,'utf8').includes('"sample":true'))
  } finally{db.close()}
}
