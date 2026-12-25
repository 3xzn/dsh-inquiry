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
  const os=m.recordPortrait({kind:'boundary',topic:'操作系统',content:'先画页表'})
  const lang=m.recordPortrait({kind:'language',topic:'术语',content:'保留英文术语'})
  const global=m.recordPortrait({kind:'goal',content:'从实例入手'})
  const start=m.buildInjection({sid:'shift',text:'我想学数学分析的一致连续'})
  check('unknown topic excludes scoped boundaries',!start.text.includes(os.content) && !start.ids.includes(os.id))
  check('unknown topic retains shared goals and language',start.ids.includes(global.id) && start.ids.includes(lang.id))
  check('manual browse still includes scoped rows',m.portraitView().ids.includes(os.id))
  const math=m.recordPortrait({kind:'goal',topic:'数学分析',content:'理解极限'})
  const known=m.buildInjection({sid:'known',text:'我想学数学分析的一致连续'})
  check('filtered IDs agree with displayed rows',known.ids.includes(math.id) && !known.ids.includes(os.id))
  const shift=m.buildInjection({sid:'known',text:'换一个：操作系统里的虚拟内存'})
  check('topic shift without cases supplies its boundary',shift?.kind==='topic-shift' && shift.text.includes(os.content))
  check('shift excludes shared and previous rows',shift?.ids.length===1 && shift.ids[0]===os.id)
  check('same topic stays quiet',m.buildInjection({sid:'known',text:'操作系统里的页表呢'})===null)
  const music=m.recordPortrait({kind:'boundary',topic:'音乐',content:'先听再分析'})
  const back=m.buildInjection({sid:'known',text:'接着上次的音乐问题'})
  check('resume and topic shift coexist',back?.kind==='resume' && back.ids.includes(line.id) && back.ids.includes(music.id))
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
  const loose = event({kind:'question',sourceKind:'he_asked',question:'有回应但还没分析？'})
  const reply = event({kind:'answer',answerTo:loose.id,result:'先一起听'})
  for (const axis of ['qa','followup','time','topic']) {
    const listing = buildView(m.viewRows(),{axis,depth:'genesis'})
    const pending = buildView(m.viewRows(),{axis,filter:'pending'})
    check(axis+' preserves an explicit answer without inferring a line',listing.entries.some(e =>
      e.questionId===loose.id && e.status==='answerOnly' && e.answerId===reply.id && e.result===reply.result))
    check(axis+' shows genuinely unanswered items',pending.entries.some(e=>e.questionId===follow.id && e.status==='unanswered')
      && !pending.entries.some(e=>e.questionId===loose.id))
  }
  const map=buildView(m.viewRows(),{depth:'map'})
  check('map counts questions without lines separately',map.groups.some(g=>g.unanswered===1 && g.answerOnly===1))
  check('summary and map agree about unanswered questions',m.viewSummary('first').counts.unanswered===1)
  check('connection is never displayed as a result',buildView(m.viewRows()).entries.find(e=>e.id===alternative.id).result==='')
  const raw=event({kind:'utterance',quote:'慢一拍的感觉，说不清。'})
  event({kind:'observation',result:'敲桌跟拍'})
  check('single-character retrieval can be scoped to the original voice',
    m.trace({eventKind:'utterance',query:'拍'}).ids.join()===raw.id)
  check('a situation can retrieve the original answer',m.trace({eventKind:'answer',query:'独听'}).ids.includes(a.id))
  const strong=event({kind:'totalization',result:'敲桌跟拍的时机'})
  event({kind:'totalization',result:'敲桌'})
  check('a closer match outranks a recent fragment',m.trace({eventKind:'totalization',query:'敲桌跟拍',k:1}).ids[0]===strong.id)
  m.forgetAll('DELETE-ALL')
  check('wipe includes history',m.stats().rows.every(r=>r.count===0))
  m.close()
  const crowded=openMemory({homeDir:join(homeDir,'crowded')})
  try {
    const lang=crowded.recordPortrait({kind:'language',content:'保留术语原文'})
    const boundaries=Array.from({length:6},(_,i)=>crowded.recordPortrait({
      kind:'boundary',content:'长约束'+i+'甲'.repeat(790)+'结束'+i,
    }))
    for(const maxChars of [500,2400]) {
      const p=crowded.portraitView({maxChars})
      check('hard portrait budget '+maxChars,p.text.length<=maxChars)
      check('language survives crowded boundaries '+maxChars,p.ids.includes(lang.id) && p.text.includes(lang.content))
      check('only complete visible rows contribute IDs '+maxChars,boundaries.every((b,i)=>
        p.ids.includes(b.id)===p.text.includes(b.content) && p.text.includes('长约束'+i)===p.text.includes(b.content)))
    }
    check('spare budget fits two long rows',crowded.portraitView().ids.length===3)
  } finally { crowded.close() }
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
