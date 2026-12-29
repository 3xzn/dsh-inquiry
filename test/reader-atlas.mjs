// Optional integration. Use a trusted Second Reader checkout and a disposable v7 library.
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,isAbsolute} from 'node:path'
import {pathToFileURL} from 'node:url'
import {acquire} from '../runtime.js'
import {openMemory} from '../memory.js'
import {openLibrary} from '../library.js'
import {main as atlas} from '../examples/atlas/export.mjs'

test('Second Reader anchors survive v7 feedback, restart and scoped Atlas export',async t=>{
  const dir=process.env.SECOND_READER_DIR
  assert.ok(dir&&isAbsolute(dir),'Set SECOND_READER_DIR to the trusted Second Reader directory')
  const tool=name=>join(dir,'tools',name)
  const {trace,locate}=await import(pathToFileURL(tool('inquiry.mjs')))
  const root=mkdtempSync(join(tmpdir(),'reading-v7-'))
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:5}))
  const book=join(root,'book'),out=join(root,'atlas'),homeDir=join(root,'library')
  const input=join(root,'demo_content_list.json'),quote='反向展开'
  const python=process.env.PYTHON||'python'
  const invoke=(file,...args)=>execFileSync(python,['-B',tool(file),...args],
    {encoding:'utf8',env:{...process.env,PYTHONUTF8:'1'}})
  writeFileSync(input,JSON.stringify([{type:'text',page_idx:0,text:'🧭用反向展开检查配方。'}]))
  invoke('r0_build.py','--book-id','demo','--content-list',input,'--out-dir',book)
  const [hit]=JSON.parse(invoke('reader.py',book,'--find',quote)).matches
  const sessionId='private-session',messageId='reply'
  const host=await acquire({},{homeDir},'host')
  const m=openMemory(host.config)
  let q,line,path
  try{
    path=m.dbPath
    m.saveSession(sessionId,{topic:'核对'})
    const question='怎样检验这一步？'
    q=m.recordEvent({kind:'question',sessionId,question,quote:question,sourceKind:'he_asked'})
    const a=m.recordEvent({kind:'answer',sessionId,answerTo:q.id,result:'PRIVATE REPLY'})
    const g=m.recordGround({content:quote,source:hit.source})
    line=m.recordLine({questionId:q.id,answerEventId:a.id,connection:'对比原式',result:'逐项一致',grounds:[g]})
    m.bindAnswerEventsToMessage(sessionId,messageId,0,[{id:'prompt',text:question}])
    const proof={peer:{principal:{kind:'owner'}}}
    const feedback=host.config.coreFeedback
    const reply=m.boundFeedback(sessionId,messageId)
    const page=await feedback.view(sessionId,messageId,reply,proof)
    await feedback.click(sessionId,messageId,line.id,'confirmed',page.tokens[line.id],reply,proof)
    m.recordEvent({kind:'question',sessionId:'elsewhere',question:'PRIVATE QUESTION',sourceKind:'he_asked'})
  }finally{m.close();await host.release()}
  const before=readFileSync(path)
  const library=openLibrary(path,{snapshot:true})
  try{
    for(const scope of [{question:q.id},{block:hit.block_id}]){
      const matches=trace(library,scope,ref=>locate(book,ref,python))
      assert.equal(matches.length,1)
      const [match]=matches
      assert.equal(match.question.id,q.id)
      assert.equal(match.line.status,'confirmed')
      assert.equal(match.location.status,'matched')
      assert.equal(match.location.text,quote)
    }
  }finally{library.close()}
  const html=atlas(['--db',path,'--sessionId',sessionId,'--out',out])
  const data=JSON.parse(readFileSync(join(out,'graph-data.json')))
  assert.equal(data.questions.length,1)
  assert.equal(data.questions[0].lines[0].status,'confirmed')
  assert.equal(data.grounds[0].source,hit.source)
  assert.equal(locate(book,data.grounds[0].source,python).text,quote)
  assert.equal(locate(book,hit.source.replace(/@.{40}/,'@'+'0'.repeat(40)),python).status,'needs-review')
  for(const file of [html,join(out,'graph-data.json'),join(out,'notes','Q001.md')]){
    const text=readFileSync(file,'utf8')
    assert.doesNotMatch(text,/private-session|PRIVATE QUESTION|PRIVATE REPLY/)
    assert.ok(text.includes(hit.source))
  }
  assert.deepEqual(readFileSync(path),before)
})
