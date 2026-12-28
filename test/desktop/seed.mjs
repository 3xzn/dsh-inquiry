// Copy next to the probe in a new isolated desktop profile with v1.6.2.
import {openMemory} from './node_modules/dsh-inquiry/memory.js'
import {isAbsolute,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'

const dir=process.env.INQUIRY_DESKTOP_FIXTURE
assert.ok(dir&&isAbsolute(dir)&&process.env.DSH_HOME)
assert.equal(resolve(dir),resolve(process.env.DSH_HOME))
assert.equal(resolve(fileURLToPath(new URL('.',import.meta.url))),resolve(dir,'profiles','desktop'))
const homeDir=join(dir,'storages','dsh-inquiry')
assert.ok(!existsSync(join(homeDir,'learn.db')),'Only seed a new, empty test profile')
const m=openMemory({homeDir})
try{
  const sessionId='desktop-fixture'
  m.saveSession(sessionId,{topic:'隔离验收'})
  const q=m.recordEvent({sessionId,kind:'question',question:'如何核对配方？',quote:'如何核对配方？',sourceKind:'he_asked'})
  const a=m.recordEvent({sessionId,kind:'answer',answerTo:q.id,result:'反向展开'})
  const g=m.recordGround({content:'完全平方'})
  const l=m.recordLine({questionId:q.id,answerEventId:a.id,connection:'逐项展开',result:'复核',grounds:[g]})
  m.bindAnswerEventsToMessage(sessionId,'reply',0,[{id:'prompt',text:'如何核对配方？'}])
  m.setLineStatusForMessage(sessionId,'reply',l.id,'confirmed')
  m.setMessageFeedback(sessionId,'reply','accepted')
}finally{m.close()}
