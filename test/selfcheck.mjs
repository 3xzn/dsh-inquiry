/**
 * 脱离 DSH 的记忆层自检（v3）。
 * 运行：$env:ELECTRON_RUN_AS_NODE='1'; & 'E:\DSH NEXT\DSH NEXT.exe' test\selfcheck.mjs
 *
 * 覆盖：迁移、四表增删改查、画像视图、形式案例、未答疑问、trace、首轮注入、
 * 同消息去重、话题切换、stats。
 */

import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  EVENT_KINDS,
  PORTRAIT_KINDS,
  RECORD_KINDS,
  defaultArtifactDir,
  openMemory,
} from '../memory.js'

let failures = 0
function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok   ${name}`)
  } else {
    failures++
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const root = mkdtempSync(join(tmpdir(), 'dsh-inquiry-'))
console.log(`root: ${root}`)
console.log(`kinds: ${RECORD_KINDS.join(', ')} / ${EVENT_KINDS.join(', ')} / ${PORTRAIT_KINDS.join(', ')}`)

/** 只读探针：另一个连接读 sqlite_master，不动 WAL。 */
function tableNames(home) {
  const probe = new DatabaseSync(join(home, 'learn.db'))
  try {
    return new Set(probe.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name))
  } finally {
    probe.close()
  }
}

// —— 迁移：v1 的 entries / sessions ——
{
  const home = join(root, 'legacy-nonempty')
  mkdirSync(home, { recursive: true })
  const db = new DatabaseSync(join(home, 'learn.db'))
  db.exec('CREATE TABLE entries (id TEXT PRIMARY KEY, content TEXT)')
  db.exec("INSERT INTO entries VALUES ('old', 'v1 内容')")
  db.exec('CREATE TABLE sessions (session_id TEXT PRIMARY KEY, domain TEXT)')
  db.exec("INSERT INTO sessions VALUES ('s0', '数学分析')")
  db.close()
  const mem = openMemory({ homeDir: home })
  const tables = mem.stats().rows.map((r) => r.table)
  const all = tableNames(home)
  check('migration: five tables present', tables.length === 5 && tables.every((t) => all.has(t)), tables.join(','))
  check('migration: old entries kept as entries_v1', all.has('entries_v1'))
  check('migration: old sessions kept as sessions_v1', all.has('sessions_v1'))
  check('migration: version is 3', mem.stats().version === 3)
  mem.close()
}
{
  const home = join(root, 'legacy-empty')
  mkdirSync(home, { recursive: true })
  const db = new DatabaseSync(join(home, 'learn.db'))
  db.exec('CREATE TABLE entries (id TEXT PRIMARY KEY, content TEXT)')
  db.close()
  const mem = openMemory({ homeDir: home })
  const all = tableNames(home)
  check('migration: empty legacy table dropped', !all.has('entries') && !all.has('entries_v1'))
  mem.close()
}

const home = join(root, 'main')
const mem = openMemory({ homeDir: home })
console.log(`db: ${mem.dbPath}`)

try {
  check('artifact dir default', defaultArtifactDir(home) === join(home, 'artifacts'))

  // 空库的视图
  check('empty portrait view', mem.portraitView().text.includes('画像还是空的'))
  check('empty method cases', mem.methodCases({ text: '一致连续' }).ids.length === 0)
  check('empty open questions', mem.openQuestions().text.includes('没有未答的疑问'))

  // 画像
  const self = mem.recordPortrait({
    kind: 'self',
    topic: '图像化',
    content: '讲结构、状态、进度时要图：一格一物、涂色表状态。多列表格我看不懂。',
    source: 'self',
    evidence: ['2026-11-24 原话：你先现在把它图像化了之后我相对来说更清楚怎么使用了'],
  })
  check('portrait self', self.id.startsWith('por-') && self.source === 'self')
  const boundary = mem.recordPortrait({
    kind: 'boundary',
    content: '不要排封闭课程：路线要标明是其中一条、可撤回。',
  })
  check('portrait boundary', boundary.kind === 'boundary' && boundary.source === 'agent')
  const language = mem.recordPortrait({ kind: 'language', content: '他说「发生学」「总体化」；不用「理解程度」。' })
  const languageTopic = mem.recordPortrait({
    kind: 'language',
    topic: '语言',
    content: '标题与术语给英文即可，正文全中文；不要用英文句子复述。',
  })
  check('language portrait records its topic', languageTopic.topic === '语言')
  const semBoundary = mem.recordPortrait({
    kind: 'boundary',
    topic: '符号学',
    content: '符号学里不要把否定性当成占位的根据。',
  })
  check('topic-boundary portrait records its topic', semBoundary.topic === '符号学')
  const oldState = mem.recordPortrait({ kind: 'state', content: '这周在赶项目，没有整块时间。' })
  const newState = mem.recordPortrait({ kind: 'state', content: '本周有空，可以连着讲两小时。', supersedes: oldState.id })
  check('portrait supersede recorded', newState.supersedes === oldState.id)
  const view = mem.portraitView({ topic: '数学分析' })
  check('portrait view has boundary', view.text.includes('封闭课程'))
  check('portrait view drops superseded state', view.text.includes('连着讲两小时') && !view.text.includes('没有整块时间'))
  check('portrait view marks relation', view.text.includes('不是他的属性'))
  check('superseded row still readable', mem.read('portrait', oldState.id)?.content.includes('没有整块时间') === true)
  const imageView = mem.portraitView({ topic: '图像化' })
  check('portrait view labels topic', imageView.text.includes('（图像化）'))
  check('portrait view filters other topics', !view.text.includes('多列表格'))
  const philosophyView = mem.portraitView({ topic: '哲学' })
  check('language portrait is global across topics', philosophyView.text.includes('标题与术语'))
  check('language portrait keeps its topic label', philosophyView.text.includes('（语言）'))
  check('language portrait also appears under math', view.text.includes('标题与术语'))
  check('a topic boundary is still filtered from another topic', !view.text.includes('符号学里不要'))
  let badPortraitSupersede = false
  try {
    mem.recordPortrait({ kind: 'state', content: 'x', supersedes: 'por-nope' })
  } catch {
    badPortraitSupersede = true
  }
  check('portrait rejects missing supersedes', badPortraitSupersede)

  // 事件：疑问 → 回答
  const question = mem.recordEvent({
    kind: 'question',
    object: '一致连续',
    objectType: 'knowledge',
    domains: ['数学分析'],
    form: '先给反例再问定义',
    situation: '有整块时间',
    question: '为什么 δ 不能依赖 x？',
    quote: '为什么这里 δ 不能跟着 x 变',
    response: '他能复述定义，构造 δ 时卡住',
  })
  check('event question', question.id.startsWith('evt-') && question.kind === 'question')
  check('open questions lists it', mem.openQuestions().ids.includes(question.id))
  const answer = mem.recordEvent({
    kind: 'answer',
    object: '一致连续',
    domains: ['数学分析'],
    grounds: '把 δ 写成 δ(x) 后，同一个 ε 在不同点给出不同邻域半径',
    connection: 'δ 依赖 x ⇒ 取 x 与 y 靠近时两个邻域半径可以差任意大',
    result: '他能自己举出 δ(x)=1/x 的反例',
    answerTo: question.id,
    links: [question.id],
  })
  check('event answer', answer.answer_to === question.id && answer.links.includes(question.id))
  check('answered question leaves the open list', !mem.openQuestions().ids.includes(question.id))
  let answerWithoutTo = false
  try {
    mem.recordEvent({ kind: 'answer', object: 'x', result: 'y' })
  } catch {
    answerWithoutTo = true
  }
  check('answer event requires answerTo', answerWithoutTo)
  let answerWithMissingTo = false
  try {
    mem.recordEvent({ kind: 'answer', object: 'x', result: 'y', answerTo: 'evt-nope' })
  } catch {
    answerWithMissingTo = true
  }
  check('answer event rejects missing answerTo', answerWithMissingTo)
  let answerToAnswer = false
  try {
    mem.recordEvent({ kind: 'answer', object: 'x', result: 'y', answerTo: answer.id })
  } catch {
    answerToAnswer = true
  }
  check('answerTo must point at a question', answerToAnswer)
  let nonAnswerWithTo = false
  try {
    mem.recordEvent({ kind: 'observation', object: 'x', result: 'y', answerTo: question.id })
  } catch {
    nonAnswerWithTo = true
  }
  check('non-answer rejects answerTo', nonAnswerWithTo)

  // 形式案例
  const method = mem.recordMethod({
    content: '一致连续',
    form: '先给 δ 依赖 x 的反例，再让他自己说定义',
    effect: '定义的疑问答了，构造的疑问开了',
    conditions: '他当天有整块时间',
    domains: ['数学分析'],
    response: '能复述定义，构造卡住',
    evidence: [answer.id],
  })
  check('method recorded', method.id.startsWith('mth-') && method.domains.includes('数学分析'))
  const cases = mem.methodCases({ text: '我想学数学分析的一致连续' })
  check('method cases match by content', cases.ids.includes(method.id))
  check('method cases say they are past attempts', cases.text.includes('过去的尝试'))
  const noCase = mem.methodCases({ text: '虚拟定位' })
  check('method cases miss returns none', noCase.ids.length === 0 && noCase.text.includes('没有与当前话题匹配'))
  const replaced = mem.recordMethod({
    content: '一致连续',
    form: '先画图：ε 带与 δ 带',
    effect: '更快认出定义',
    conditions: '他疲惫时',
    domains: ['数学分析'],
    supersedes: method.id,
  })
  check('method supersede', mem.methodCases({ text: '一致连续' }).ids.includes(replaced.id))
  check('superseded method hidden', !mem.methodCases({ text: '一致连续' }).ids.includes(method.id))
  check('methods view keeps full fields', mem.methodsView({ domain: '数学分析' }).text.includes('先画图'))
  let badMethodSupersede = false
  try {
    mem.recordMethod({ content: 'x', form: 'y', supersedes: 'mth-nope' })
  } catch {
    badMethodSupersede = true
  }
  check('method rejects missing supersedes', badMethodSupersede)

  // 资料
  const material = mem.recordMaterial({
    title: '华东师大《数学分析》',
    location: 'F:\\math\\books\\数学分析.pdf',
    usage: '课后 A 组题',
    reliability: '教材',
    caveats: '习题答案不在此书',
    domains: ['数学分析'],
  })
  check('material recorded', material.id.startsWith('mat-') && material.title.includes('数学分析'))

  // 第二个领域（话题切换用）
  const osEvent = mem.recordEvent({
    kind: 'question',
    object: '虚拟内存',
    domains: ['操作系统'],
    question: '页表项里的 present 位和权限位怎么配合？',
  })
  const osMethod = mem.recordMethod({
    content: '虚拟内存·页表',
    form: '先给一次缺页的完整路径，再让他填每一步',
    effect: '能把路径背全',
    conditions: '有整块时间',
    domains: ['操作系统'],
  })

  // trace
  check('trace by object', mem.trace({ object: '一致连续' }).ids.includes(question.id))
  check('trace by domain', mem.trace({ domain: '操作系统' }).ids.includes(osEvent.id))
  check('trace by link', mem.trace({ link: question.id }).ids.includes(answer.id))
  check('trace by query', mem.trace({ query: 'δ 为什么' }).ids.length > 0)
  check('trace no hit', mem.trace({ query: 'zzzz-none' }).ids.length === 0)

  // 首轮注入
  const first = mem.buildInjection({ text: '我想学数学分析的一致连续', sid: 's1', cwd: 'F:\\demo' })
  check('first injection built', first?.kind === 'first')
  check('first injection has two sections', first?.sections.length === 2 && first.sections[0].name === '学习者画像')
  check('first injection carries portrait', first?.text.includes('封闭课程') === true)
  check('first injection carries method case', first?.text.includes('先画图') === true)
  check('first injection detects topic', first?.topic === '数学分析', String(first?.topic))
  check('first injection ids cover both', first.ids.includes(boundary.id) && first.ids.includes(replaced.id))
  check('same message is not injected twice', mem.buildInjection({ text: '我想学数学分析的一致连续', sid: 's1' }) === null)
  check('same session new turn without topic shift is silent', mem.buildInjection({ text: '那 δ 怎么挑？', sid: 's1' }) === null)
  check('session remembers topic', mem.sessionState('s1')?.topic === '数学分析')
  const shift = mem.buildInjection({ text: '换一个：操作系统里的虚拟内存', sid: 's1' })
  check('topic shift injects cases', shift?.kind === 'topic-shift' && shift.ids.includes(osMethod.id))
  check('topic shift section names topic', shift?.sections[0].name.includes('操作系统') === true)
  check('topic shift updates session topic', mem.sessionState('s1')?.topic === '操作系统')
  check('unknown topic does not shift', mem.buildInjection({ text: '随便聊聊别的', sid: 's1' }) === null)
  const second = mem.buildInjection({ text: '数学分析里一致连续再讲讲', sid: 's2' })
  check('another session gets its own first injection', second?.kind === 'first')
  check('no session id means no dedupe state', mem.sessionState('') === null)

  // 检索视图与标题
  check('describe event', mem.describe('event', mem.read('event', answer.id)).includes('根据'))
  check('describe portrait', mem.describe('portrait', mem.read('portrait', self.id)).includes('来源'))
  check('describe method', mem.describe('method', mem.read('method', replaced.id)).includes('条件'))
  check('describe material', mem.describe('material', mem.read('material', material.id)).includes('位置'))
  check('describe missing', mem.describe('event', mem.read('event', 'nope')) === '没有这条记录。')

  // 删除路径：一条记录一条路，清空要逐字确认
  const doomed = mem.recordPortrait({ kind: 'state', content: '临时状态，马上删掉。' })
  const wipedOne = mem.forget('portrait', doomed.id)
  check('forget deletes one row', wipedOne.deleted === 1 && mem.read('portrait', doomed.id) === null)
  check('forget on a missing id is a no-op', mem.forget('portrait', 'por-nope').deleted === 0)
  let rejected = false
  try {
    mem.forget('sessions', 'x')
  } catch {
    rejected = true
  }
  check('forget rejects an unknown kind', rejected)
  rejected = false
  try {
    mem.forgetAll('delete-all')
  } catch {
    rejected = true
  }
  check('forgetAll needs the exact word', rejected)

  const stats = mem.stats()
  const counts = Object.fromEntries(stats.rows.map((r) => [r.table, r.count]))
  check('stats events', counts.events === 3, JSON.stringify(counts))
  check('stats portrait', counts.portrait === 7, JSON.stringify(counts))
  check('stats methods', counts.methods === 3, JSON.stringify(counts))
  check('stats materials', counts.materials === 1, JSON.stringify(counts))
  check('stats sessions', counts.sessions === 2, JSON.stringify(counts))
  console.log('stats:', JSON.stringify(stats.rows))

  // 删除与未决项的独立库：避免改动上面的计数
  {
    const forgetHome = join(root, 'forget')
    const fm = openMemory({ homeDir: forgetHome })
    const old = fm.recordPortrait({ kind: 'state', content: '旧状态，应该被取代' })
    const fixed = fm.recordPortrait({ kind: 'state', content: '新状态，当前有效', supersedes: old.id })
    let refused = false
    try {
      fm.forget('portrait', fixed.id)
    } catch {
      refused = true
    }
    check('forget refuses to delete a correction', refused)
    check('old statement stays hidden', !fm.portraitView().text.includes('旧状态'))
    fm.forget('portrait', old.id)
    check('forget clears the supersedes pointer', fm.read('portrait', fixed.id).supersedes === '')
    check('correction stays active', fm.portraitView().text.includes('新状态'))

    const q = fm.recordEvent({ kind: 'question', object: '临时', question: '这条会被回答吗？' })
    const a = fm.recordEvent({ kind: 'answer', object: '临时', result: '答了', answerTo: q.id })
    fm.forget('event', a.id)
    check('deleting an answer reopens the question', fm.openQuestions().ids.includes(q.id))
    const note = fm.recordEvent({ kind: 'observation', object: '临时', result: '观察', open: '这条还没答' })
    check('open text appears in open questions', fm.openQuestions().ids.includes(note.id))
    fm.close()
  }

  // 重新打开同一个库：数据还在，版本不重复迁移
  mem.close()
  const reopened = openMemory({ homeDir: home })
  check('reopen keeps events', reopened.stats().rows.find((r) => r.table === 'events').count === 3)
  check('reopen keeps version', reopened.stats().version === 3)
  reopened.close()

  // 清空：另开一个库，免得毁掉上面的断言
  {
    const wipeHome = join(root, 'wipe')
    const wipe = openMemory({ homeDir: wipeHome })
    wipe.recordPortrait({ kind: 'goal', content: '要被清掉的一条' })
    wipe.recordEvent({ kind: 'question', object: '临时', question: '临时疑问？' })
    const result = wipe.forgetAll('DELETE-ALL')
    check('forgetAll reports deleted rows', result.deleted >= 2, String(result.deleted))
    check('forgetAll leaves an empty library', wipe.stats().rows.every((row) => row.count === 0))
    wipe.close()
  }
} finally {
  try {
    mem.close()
  } catch {
    /* already closed */
  }
  rmSync(root, { recursive: true, force: true })
}

if (failures > 0) {
  console.log(`\nFAILED: ${failures}`)
  process.exitCode = 1
} else {
  console.log('\nALL CHECKS PASSED')
}
