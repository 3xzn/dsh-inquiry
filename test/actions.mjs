/**
 * 动作栏宿主半边自检：message → 理解线、线级确认、消息级认可、同源路由。
 * 不需要 DSH：用临时库 + 标准 Request/Response（读）与假 node req/res（写）。
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { openMemory } from '../memory.js'
import { createActionRoute, createActionWrites, ACTION_PATH } from '../actions.js'
import { createHarness } from './harness.mjs'

const { check, done } = createHarness('actions')

const dir = mkdtempSync(join(tmpdir(), 'dsh-inquiry-actions-'))
const mem = openMemory({ homeDir: dir })
const owner = { principal: { kind: 'owner' } }
const guest = { principal: { kind: 'remote' } }
const route = createActionRoute(mem)
const writes = createActionWrites(mem)
const writeOf = (name) => writes.find((item) => item.path === `${ACTION_PATH}/${name}`)

function req(path, options = {}) {
  return new Request(`http://127.0.0.1:5133${path}`, options)
}

async function body(response) {
  return response.json()
}

/**
 * 调 handler 路由：node 风格 (IncomingMessage, ServerResponse)。
 * 宿主的 resource 路由只放行 GET/HEAD，写入必须走 handler——这里就按 handler 收。
 */
function callWrite(name, { method = 'POST', headers = {}, body = '' } = {}, peer=owner) {
  const target = writeOf(name)
  const stream = Readable.from(body === '' ? [] : [Buffer.from(body, 'utf8')])
  const req = Object.assign(stream, { method, url: `${ACTION_PATH}/${name}`, headers })
  let status = 0
  let text = ''
  const res = {
    writeHead(code) { status = code },
    end(chunk) { text = chunk === undefined || chunk === null ? '' : String(chunk) },
  }
  return Promise.resolve(target.handler(req, res, peer)).then(() => ({
    status,
    data: text === '' ? null : JSON.parse(text),
  }))
}

try {
  check('route is a prefix route', route.kind === 'prefix' && route.path === ACTION_PATH)
  check('missing peer cannot read', (await route.resource(req(ACTION_PATH+'/view'))).status===403)
  check('missing peer cannot write', (await callWrite('message',{},null)).status===403)
  check('remote cannot write', (await callWrite('line',{},guest)).status===403)
  const abort=new AbortController()
  const pending=callWrite('message',{body:'{}'},{...owner,signal:abort.signal})
  abort.abort()
  check('authorization ends during upload', (await pending).status===403)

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
  check('superseded cannot be set through user feedback', threw)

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

  // 参考查看器的数据入口：同一套视图模型，按会话设闸。
  response = await route.resource(req(`${ACTION_PATH}/view?sessionId=s1&axis=qa&depth=index`), owner)
  data = await body(response)
  check('GET view returns the view model', response.status === 200 && data.ok === true && data.view.counts.lines >= 1 && data.view.groups.length >= 1, JSON.stringify(data && data.view && data.view.counts))
  check('view carries the axis and depth', data.view.axis === 'qa' && data.view.depth === 'index')

  const library = await body(await route.resource(req(`${ACTION_PATH}/view?sessions=1&scope=all&object=absent`), owner))
  check('global panel keeps sessions across filters and excludes empty sessions',library.sessionOptions.length===1 &&
    library.sessionOptions[0].id==='s1' && library.sessionOptions[0].topic==='数学分析' && !('workspace' in library.sessionOptions[0]))
  check('no session list in the regular response',!('sessionOptions' in data))
  check('global panel retains owner check',(await route.resource(req(`${ACTION_PATH}/view?sessions=1`),guest)).status===403)
  const summary = await body(await route.resource(req(`${ACTION_PATH}/view?sessionId=s1&summary=1`), owner))
  check('closed viewer avoids sending full content',summary.view.summary && summary.view.counts.lines===1 && !JSON.stringify(summary).includes(question.question))
  const dualQuestion = mem.recordEvent({
    sessionId: 's2', kind: 'question', sourceKind: 'he_asked', object: '双标签对象',
    question: '两个标签都命中吗？', domains: ['双重一', '双重二'],
  })
  const dualAnswer = mem.recordEvent({ sessionId: 's2', kind: 'answer', answerTo: dualQuestion.id, result: '双标签结果' })
  mem.recordLine({ questionId: dualQuestion.id, answerEventId: dualAnswer.id, connection: '双标签连接', result: '双标签结果' })
  const encoded = (tag) => encodeURIComponent(tag)
  const bothDomains = await body(await route.resource(
    req(`${ACTION_PATH}/view?sessionId=s2&domain=${encoded('双重一')}&domain=${encoded('双重二')}`), owner))
  check('view reads repeated domain parameters and requires all selected tags',
    bothDomains.view.counts.lines === 1 && bothDomains.view.scope.domains.join('|') === '双重一|双重二',
    JSON.stringify(bothDomains.view.scope))
  const missingDomain = await body(await route.resource(
    req(`${ACTION_PATH}/view?sessionId=s2&domain=${encoded('双重一')}&domain=${encoded('缺失标签')}`), owner))
  check('one unmatched repeated tag excludes the record', missingDomain.view.counts.lines === 0)
  const repeatedDomain = await body(await route.resource(
    req(`${ACTION_PATH}/view?sessionId=s2&domain=${encoded('双重一')}&domain=${encoded('双重一')}`), owner))
  check('repeated identical tag parameters are deduplicated',
    repeatedDomain.view.scope.domains.length === 1 && repeatedDomain.view.counts.lines === 1)
  for (const option of ['object=none','filter=pending']) {
    const filtered = await body(await route.resource(req(`${ACTION_PATH}/view?sessionId=s1&${option}`), owner))
    check('host applies ' + option, filtered.view.counts.lines===0)
  }
  response = await route.resource(req(`${ACTION_PATH}/view?sessionId=nope&axis=qa`), owner)
  check('view for an unknown session is a 404', response.status === 404)

  response = await route.resource(req(`${ACTION_PATH}/view?axis=time&depth=map`), owner)
  data = await body(response)
  check('view without a session covers all sessions', response.status === 200 && data.ok === true && data.inquiry === false, JSON.stringify(data && data.view && data.view.scope))

  response = await route.resource(req(`${ACTION_PATH}/view?sessionId=s1&scope=all`), owner)
  check('scope=all lifts the session filter', response.status === 200)

  const set = mem.createQuestionSet({ name: '只看一致连续', questionIds: [question.id] })
  response = await route.resource(req(`${ACTION_PATH}/view?sessionId=s1&set=${encodeURIComponent(set.id)}&axis=qa`), owner)
  data = await body(response)
  check('view filters by question set', response.status === 200 && data.view.counts.lines === 1 && data.view.scope.setId === set.id,
    JSON.stringify(data && data.view && data.view.scope))
  response = await route.resource(req(`${ACTION_PATH}/view?sessionId=nope&set=${encodeURIComponent(set.id)}`), owner)
  check('a set still 404s outside inquiry sessions', response.status === 404)

  response = await route.resource(req('/api/dsh-inquiry/unknown'), owner)
  check('unknown action is a 404', response.status === 404)

  // 写入走 handler 路由（resource 在宿主只放行 GET/HEAD，POST 到不了处理器）
  check('two write routes are exact handler routes',
    writes.length === 2 && writes.every((item) => item.kind === 'exact' && typeof item.handler === 'function'),
    JSON.stringify(writes.map((item) => `${item.kind} ${item.path}`)))

  let written = await callWrite('line', {
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', messageId: 'msg-1', lineId: line.id, status: 'rejected' }),
  })
  check('POST line updates the line', written.status === 200 && written.data.ok === true && written.data.line.status === 'rejected', JSON.stringify(written))

  written = await callWrite('message', {
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', messageId: 'msg-1', verdict: '' }),
  })
  check('POST message clears to neutral', written.status === 200 && written.data.ok === true && written.data.feedback === null, JSON.stringify(written))

  written = await callWrite('message', {
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', messageId: 'msg-1', verdict: 'accepted' }),
  })
  check('POST message writes accepted', written.status === 200 && written.data.feedback.verdict === 'accepted')

  written = await callWrite('message', {
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', messageId: 'msg-1', verdict: 'maybe' }),
  })
  check('invalid verdict is a bad request', written.status === 400)

  written = await callWrite('message', {
    headers: { 'content-type': 'application/json' },
    body: '{oops',
  })
  check('bad json is a bad request', written.status === 400)

  written = await callWrite('line', {
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'nope', messageId: 'msg-1', lineId: line.id, status: 'confirmed' }),
  })
  check('write to an unknown session is a 404', written.status === 404)

  written = await callWrite('line', {
    headers: { 'content-type': 'application/json', origin: 'http://evil.example' },
    body: JSON.stringify({ sessionId: 's1', messageId: 'msg-1', lineId: line.id, status: 'confirmed' }),
  })
  check('cross-origin write is refused', written.status === 403)

  written = await callWrite('line', {
    headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:5133', host: '127.0.0.1:5133' },
    body: JSON.stringify({ sessionId: 's1', messageId: 'msg-1', lineId: line.id, status: 'confirmed' }),
  })
  check('same-origin write is accepted', written.status === 200 && written.data.line.status === 'confirmed', JSON.stringify(written))

  written = await callWrite('line', { method: 'GET' })
  check('GET on a write route is refused', written.status === 405)

  written = await callWrite('line', {
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1', messageId: 'msg-1', lineId: 'line-nope', status: 'confirmed' }),
  })
  check('a line from another message is a bad request', written.status === 400)
} finally {
  mem.close()
  rmSync(dir, { recursive: true, force: true })
}

done()
