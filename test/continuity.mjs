import { mkdtempSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {buildView} from '../view.js'
import { openMemory } from '../memory.js'
import { createHarness } from './harness.mjs'

const {check,done} = createHarness('continuity')
const homeDir = mkdtempSync(join(tmpdir(),'inquiry-return-'))
let m = openMemory({homeDir})
try {
  const event = data => m.recordEvent({ sessionId:'first', domains:['音乐'], ...data })
  const q = event({kind:'question', sourceKind:'he_asked', question:'这一处休止为何让人紧张？',
    object:'休止', objectType:'一段实际听感', intent:'重新听出差别'})
  const a = event({kind:'answer', result:'延后解决', answerTo:q.id, messageId:'reply',
    situation:'先独听，再提示低音', response:'本人注意到停顿'})
  const g = m.recordGround({content:'属七和弦',source:'总谱'})
  const line = m.recordLine({questionId:q.id,answerEventId:a.id,connection:'低音还没有落稳',grounds:[g]})
  const feedback = (status,id=line.id) => m.setLineStatusForMessage('first','reply',id,status)
  const dbPath=m.dbPath
  m.close()
  const disk=new DatabaseSync(dbPath)
  disk.exec('DROP TABLE line_feedback; PRAGMA user_version = 5')
  disk.close()
  m=openMemory({homeDir})
  check('v5 migration does not duplicate an answer with answerTo',m.migration.from===5 && m.viewRows().lines.length===1)
  const snapshot=new DatabaseSync(m.migration.backupPath,{readOnly:true})
  check('backup retains v5 and data',snapshot.prepare('PRAGMA user_version').get().user_version===5 &&
    snapshot.prepare('SELECT COUNT(*) AS n FROM understandings').get().n===1)
  snapshot.close()
  check('action can inspect grounds',m.actionView('first','reply').lines[0].grounds[0].content===g.content)
  feedback('rejected')
  const rejected=m.openQuestions()
  check('rejection stays actionable',rejected.ids.includes(line.id) && rejected.text.includes('本人标记不理解】1'))
  check('trace finds ground content',m.trace({query:g.content}).ids.includes(line.id))
  check('trace finds ground source',m.trace({query:g.source}).text.includes(g.content))
  check('feedback digest shows the exact gap', m.feedbackDigest('first','reply').includes(q.question))
  m.setMessageFeedback('first','reply','accepted')
  check('message verdict and disputed step coexist', m.feedbackDigest('first','reply').includes('认可上一条回复') && m.feedbackDigest('first','reply').includes('不理解'))
  const guessed=event({kind:'question',sourceKind:'reconstructed',question:'试探性的猜想'})
  check('unverified questions are labelled',m.openQuestions().text.includes('从陈述里提炼'))
  const noCase=m.recordMethod({content:'低音',form:'听一次'})
  check('incomplete cases are not injected',!m.methodCases({text:'低音'}).ids.includes(noCase.id))
  m.close()
  m=openMemory({homeDir})
  check('restart is idempotent',m.migration===null)
  const resumed=m.buildInjection({text:'继续上次音乐的问题',sid:'second'})
  check('return includes question and learner evidence',resumed.ids.includes(line.id) && resumed.text.includes(a.situation) && resumed.text.includes(a.response))
  check('return does not attribute a guess',!resumed.text.includes(guessed.question))
  check('unrelated turn does not resume',!m.buildInjection({text:'今天听点音乐',sid:'third'}).ids.includes(line.id))
  check('negative instruction suppresses recall',!m.buildInjection({text:'不要引用上次，重新开始',sid:'other'}).ids.includes(line.id))
  check('explicit return later in the session',m.buildInjection({text:'接着上次的音乐问题',sid:'third'}).kind==='resume')
  const alternative=m.recordLine({questionId:q.id,answerEventId:a.id,status:'open',connection:'第二个解释'})
  feedback('confirmed',alternative.id)
  check('adopted alternative suppresses repeated rejection',!m.openQuestions().ids.includes(line.id))
  check('withdraw restores open',feedback('proposed',alternative.id).line.status==='open')
  check('withdraw restores proposed',feedback('proposed').line.status==='proposed')
  check('history readable',m.describe('line',m.read('line',line.id)).includes('rejected → proposed'))
  feedback('confirmed')
  m.recordGround({content:'实际为减七和弦',supersedes:g.id})
  check('revised basis prompts review even if confirmed',m.openQuestions().text.includes('根据待复核】1'))
  const correction=event({kind:'question',question:'我想问的是节拍',sourceKind:'he_asked',supersedes:guessed.id})
  check('corrected question replaces guess without deleting it',!m.openQuestions().ids.includes(guessed.id) && m.read('event',guessed.id).question===guessed.question)
  check('viewer hides retired guesses',!buildView(m.viewRows()).entries.some(e=>e.id===guessed.id))
  const later=m.recordEvent({kind:'answer',sessionId:'later',result:'后来补的回答'})
  m.recordLine({questionId:correction.id,answerEventId:later.id,result:'换气'})
  check('cross-session answer appears in both contexts',['first','later'].every(sessionId=>buildView(m.viewRows(),{axis:'followup',sessionId}).entries.some(e=>e.id===correction.id && e.result==='换气')))
  const follow=event({kind:'question',sourceKind:'he_asked',question:'后来呢？',follows:guessed.id})
  const set=m.createQuestionSet({name:'尝试',questionIds:[guessed.id,follow.id]})
  m.forget('event',guessed.id)
  check('forget detaches follow-up and membership',!m.read('event',follow.id).follows && m.listQuestionSets().find(x=>x.id===set.id).count===1)
  m.forget('line',line.id)
  check('forget removes feedback for that line',m.stats().rows.find(r=>r.table==='line_feedback').count===2)
  m.forgetAll('DELETE-ALL')
  check('wipe includes history',m.stats().rows.every(r=>r.count===0))
  m.close()
  const future=new DatabaseSync(dbPath)
  future.exec('PRAGMA user_version = 999')
  future.close()
  let protectedVersion=false
  try { m=openMemory({homeDir}) } catch(e){ protectedVersion=e.message.includes('999') }
  check('future versions are not modified',protectedVersion)
} finally {
  m.close()
  rmSync(homeDir,{recursive:true,force:true})
}
done()
