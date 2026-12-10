/**
 * 动作栏宿主半边自检：message → 理解线、线级确认、消息级认可、同源路由。
 * 不需要 DSH：用临时库 + 标准 Request/Response。
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openMemory } from '../memory.js'
import { createActionRoute, ACTION_PATH } from '../actions.js'

let failures = 0
function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok   ${name}`)
  } else {
    failures++
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const dir = mkdtempSync(join(tmpdir(), 'dsh-inquiry-actions-'))
const mem = openMemory({ homeDir: dir })
const owner = { principal: { kind: 'owner' } }
const guest = { principal: { kind: 'remote' } }
const route = createActionRoute(mem)

function req(path, options = {}) {
  return new Request(`http://127.0.0.1:5133${path}`, options)
}

async function body(response) {
  return response.json()
}

try {
  check('route is a prefix route', route.kind === 'prefix' && route.path === ACTION_PATH)

  mem.saveSession('s1', { workspace: 'demo', topic: '数学分析' })
  mem.saveSession('s2', { workspace: 'demo', topic: '操作系统' })

  const question = mem.recordEvent({
    sessionId: 's1',
    kind: 'question',
    object: '一致连续',
    question: '为什么 δ 不依赖 x？',
    quote: '为什么 δ 不依赖 x？',
  })
  const floor = mem.maxEventRowId('s1')
  const answer = mem.recordEvent({
    sessionId: 's1',
    kind: 'answer',
    result: '因为一致连续把 x₀ 收进了 ∀。',
  })
  const bound = mem.bindAnswerEventsToMessage('s1', 'msg-1', floor)
  check('one answer is bound to the message', bound === 1, `bound=${bound}`)
  const line = mem.recordLine({
    questionId: question.id,
    answerEventId: answer.id,
    connection: 'δ 只依赖 ε，不依赖 x₀',
    result: '一致连续',
  })

  const view = mem.actionView('s1', 'msg-1')
  check('message view returns its line', view.lines.length === 1 && view.lines[0].id === line.id, JSON.stringify(view))
  check('line carries the question', view.lines[0].question.includes('δ 不依赖 x'), view.lines[0].question)
  check('no feedback means neutral', view.feedback === null)
  check('other message has no lines', mem.actionView('s1', 'msg-2').lines.length === 0)

  const confirmed = mem.setLineStatusForMessage('s1', 'msg-1', line.id, 'confirmed')
  check('line confirmation writes confirmed', confirmed.line.status === 'confirmed')
  let threw = false
  try {
    mem.setLineStatusForMessage('s1', 'msg-2', line.id, 'rejected')
  } catch {
    threw = true
  }
  check('a line cannot be confirmed through another message', threw)
  threw = false
  try {
    mem.setLineStatusForMessage('s1', 'msg-1', line.id, 'superseded')
  } catch {
    threw = true
  }
  check('only confirmed/rejected are accepted', threw)

  const accepted = mem.setMessageFeedback('s1', 'msg-1', 'accepted')
  check('message feedback writes accepted', accepted?.verdict === 'accepted')
  const rejected = mem.setMessageFeedback('s1', 'msg-1', 'rejected')
  check('message feedback can change verdict', rejected?.verdict === 'rejected')
  const neutral = mem.setMessageFeedback('s1', 'msg-1', '')
  check('empty verdict returns to neutral', neutral === null && mem.messageFeedbackFor('s1', 'msg-1') === null)
  mem.setMessageFeedback('s1', 'msg-1', 'accepted')
  threw = false
  try {
    mem.setMessageFeedback('s2', 'msg-1', 'rejected')
  } catch {
    threw = true
  }
  check('feedback cannot cross sessions', threw)

  let response = await route.resource(req(`${ACTION_PATH}/action?sessionId=s1&messageId=msg-1`), owner)
  let data = await body(response)
  check('GET action returns the line and feedback', response.status === 200 && data.ok === true && data.lines.length === 1 && data.feedback.verdict === 'accepted', JSON.stringify(data))

  const lazyRoute = createActionRoute(() => mem)
  response = await lazyRoute.resource(req(`${ACTION_PATH}/action?sessionId=s1&messageId=msg-1`), owner)
  check('lazy memory source is opened per request', response.status === 200)

  response = await route.resource(req(`${ACTION_PATH}/action?sessionId=s1&messageId=msg-1`), guest)
  check('non-owner is refused', response.status === 403)

  response = await route.resource(req(`${ACTION_PATH}/action?sessionId=nope&messageId=msg-1`), owner)
  check('unknown session is not an inquiry session', response.status === 404)

  response = await route.resource(req(`${ACTION_PATH}/action?sessionId=s1`), owner)
  check('missing message id is a bad request', response.status === 400)

  response = await route.resource(req(`${ACTION_PATH}/line`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', messageId: 'msg-1', lineId: line.id, status: 'rejected' }),
  }), owner)
  data = await body(response)
  check('POST line updates the line', response.status === 200 && data.ok === true && data.line.status === 'rejected', JSON.stringify(data))

  response = await route.resource(req(`${ACTION_PATH}/message`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', messageId: 'msg-1', verdict: '' }),
  }), owner)
  data = await body(response)
  check('POST message clears to neutral', response.status === 200 && data.ok === true && data.feedback === null)

  response = await route.resource(req(`${ACTION_PATH}/message`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', messageId: 'msg-1', verdict: 'maybe' }),
  }), owner)
  check('invalid verdict is a bad request', response.status === 400)

  response = await route.resource(req(`${ACTION_PATH}/message`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{oops',
  }), owner)
  check('bad json is a bad request', response.status === 400)

  response = await route.resource(req(`${ACTION_PATH}/action?sessionId=s1&messageId=msg-1`, { method: 'POST' }), owner)
  check('wrong method is refused', response.status === 405)

  response = await route.resource(req('/api/dsh-inquiry/unknown'), owner)
  check('unknown action is a 404', response.status === 404)
} finally {
  mem.close()
  rmSync(dir, { recursive: true, force: true })
}

console.log(failures === 0 ? '\nALL ACTION CHECKS PASSED' : `\n${failures} ACTION CHECK(S) FAILED`)
process.exit(failures === 0 ? 0 : 1)
