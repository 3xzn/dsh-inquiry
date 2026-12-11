/**
 * 使用层视图模型自检（0.7.0 第一刀）。
 * 用临时库造真实形状的线，验证：四条主轴、四档深度、计数、过滤、截断、参考渲染。
 */

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openMemory } from '../memory.js'
import { buildView, renderView, VIEW_AXES, VIEW_DEPTHS } from '../view.js'
import { createHarness } from './harness.mjs'

const { check, done } = createHarness('views')

const dir = mkdtempSync(join(tmpdir(), 'dsh-inquiry-views-'))
const mem = openMemory({ homeDir: dir })

function rows() {
  return mem.viewRows()
}

try {
  mem.saveSession('s1', { workspace: 'demo', topic: '数学分析' })
  mem.saveSession('s2', { workspace: 'demo', topic: 'Android' })

  // 会话 1：同一对象两条线（追问），同一回复两条线（问答）
  const q1 = mem.recordEvent({
    sessionId: 's1',
    kind: 'question',
    sourceKind: 'he_asked',
    object: '线段树数组上界 4n',
    question: '线段树的数组为什么要开 4n？',
    quote: '4n 是怎么来的',
    objectType: 'knowledge',
    intent: '要能自己推出来',
    domains: ['数学分析'],
  })
  const a1 = mem.recordEvent({ sessionId: 's1', kind: 'answer', result: '4n 是安全上界' })
  mem.bindAnswerEventsToMessage('s1', 'msg-1', 0)
  const g1 = mem.recordGround({ kind: 'derivation', content: '叶子深度 h ≤ ⌈log₂n⌉', source: '回答 §1' })
  const g2 = mem.recordGround({ kind: 'premise', content: '编号 p → 2p, 2p+1', source: '回答 §1' })
  const l1 = mem.recordLine({
    questionId: q1.id,
    answerEventId: a1.id,
    connection: '深度上界 × 编号区间',
    result: '4n 不是紧界',
    grounds: [{ id: g1.id }, { id: g2.id }],
  })

  const q2 = mem.recordEvent({
    sessionId: 's1',
    kind: 'question',
    sourceKind: 'he_asked',
    follows: q1.id,
    object: '线段树数组上界 4n',
    question: '紧界是多少？',
    quote: '那紧界呢',
    domains: ['数学分析'],
  })
  const l2 = mem.recordLine({
    questionId: q2.id,
    answerEventId: a1.id,
    connection: 'n = 2^k 时最大编号 2n−1',
    result: '紧界 2m−1',
    open: 'n 不是 2 的幂时要不要再收紧',
  })
  mem.linkLines({ fromLine: l2.id, toLine: l1.id, kind: 'refines', note: '同一对象的下一个追问' })

  // 接着 q2 再问一句、还没答：追问链要把未答的疑问也接上，不能只列有线的节点。
  const q4 = mem.recordEvent({
    sessionId: 's1',
    kind: 'question',
    sourceKind: 'he_asked',
    follows: q2.id,
    object: '线段树数组上界 4n',
    question: 'n 不是 2 的幂时，紧界还能再收紧吗？',
    quote: '那 n 不是 2 的幂呢',
    domains: ['数学分析'],
  })

  // 会话 2：另一领域，未决文本
  const q3 = mem.recordEvent({
    sessionId: 's2',
    kind: 'question',
    sourceKind: 'he_asked',
    object: '协议逆向',
    question: '协议逆向从哪一层起手？',
    quote: '协议怎么逆',
    domains: ['逆向工程', '协议逆向'],
  })
  const a3 = mem.recordEvent({ sessionId: 's2', kind: 'answer', result: '从分帧开始' })
  const l3 = mem.recordLine({
    questionId: q3.id,
    answerEventId: a3.id,
    connection: 'TLS 之后只剩字节',
    result: '有客户端就 hook，没有就从分帧推',
    open: '还没动手验证',
  })

  const base = rows()
  check('viewRows returns sessions and lines', base.sessions.length === 2 && base.lines.length === 3, JSON.stringify({ s: base.sessions.length, l: base.lines.length }))
  check('viewRows returns grounds and links', base.grounds.length === 2 && base.links.length === 1)

  const qa = buildView(base, { axis: 'qa', depth: 'index' })
  check('qa groups by answer', qa.groups.length === 2, JSON.stringify(qa.groups.map((group) => group.key)))
  check('the same reply carries two questions', qa.groups.some((group) => group.entries.length === 2))
  check('counts: 3 lines, 2 sessions, 2 grounds', qa.counts.lines === 3 && qa.counts.sessions === 2 && qa.counts.grounds === 2, JSON.stringify(qa.counts))
  check('counts: one confirmed and one open item', qa.counts.confirmed === 0 && qa.counts.openItems === 2, JSON.stringify(qa.counts))
  check('index has no grounds or connection', qa.groups.every((group) => group.entries.every((item) => item.grounds === undefined && item.connection === undefined)))

  const arg = buildView(base, { axis: 'qa', depth: 'argument' })
  const l1Entry = arg.entries.find((item) => item.id === l1.id)
  check('argument carries grounds, connection and open', l1Entry.grounds.length === 2 && l1Entry.connection.includes('深度上界') && l1Entry.open === '')
  const l2Entry = arg.entries.find((item) => item.id === l2.id)
  check('argument carries the open text', l2Entry.open.includes('收紧'))

  const gen = buildView(base, { axis: 'qa', depth: 'genesis' })
  const genEntry = gen.entries.find((item) => item.id === l2.id)
  check('genesis carries quote, intent, ids and links', genEntry.quote === '那紧界呢' && genEntry.intent === '' && genEntry.links.length === 1 && genEntry.links[0].toLine === l1.id, JSON.stringify(genEntry.links))
  check('genesis link resolves the target question', genEntry.links[0].toQuestion.includes('4n'))

  const time = buildView(base, { axis: 'time', depth: 'index' })
  check('time groups by day', time.groups.length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(time.groups[0].title), JSON.stringify(time.groups.map((group) => group.title)))

  const follow = buildView(base, { axis: 'followup', depth: 'index' })
  check('followup builds chains from follows edges', follow.groups.length === 2, JSON.stringify(follow.groups.map((group) => group.title)))
  const chain = follow.groups.find((group) => group.title.includes('4n'))
  check('chain keeps three questions in order and levels', chain.entries.length === 3
    && chain.entries[0].id === q1.id && chain.entries[1].id === q2.id && chain.entries[2].id === q4.id
    && chain.entries[1].level === 1 && chain.entries[2].level === 2, JSON.stringify(chain.entries.map((entry) => [entry.id, entry.level])))
  check('chain carries the line result', chain.entries[1].result.includes('紧界'))
  check('chain carries the unanswered question', chain.entries[2].status === 'unanswered' && chain.entries[2].lineId === '')
  const lone = follow.groups.find((group) => group.title.includes('协议'))
  check('a question without follows is marked 未标追问', lone.subtitle === '未标追问', JSON.stringify(lone.subtitle))
  check('followup counts questions and chains', follow.counts.questionEvents === 4 && follow.counts.chains === 2 && follow.counts.unanswered === 1, JSON.stringify(follow.counts))
  const chainText = renderView(follow)
  check('reference view renders the chain with indentation', chainText.includes('## 追问链') && chainText.includes('问：紧界是多少') && chainText.includes('未答'))

  const topic = buildView(base, { axis: 'topic', depth: 'index' })
  check('topic groups by first domain', topic.groups.map((group) => group.title).sort().join(',') === '数学分析,逆向工程', JSON.stringify(topic.groups.map((group) => group.title)))

  const map = buildView(base, { depth: 'map' })
  const mathGroup = map.groups.find((group) => group.label === '数学分析')
  check('map lists domains with counts', map.groups.length === 3 && mathGroup.count === 2, JSON.stringify(map.groups))
  check('map lists sessions', map.sessions.length === 2 && map.sessions.every((session) => session.lines > 0))
  check('map has no entries', map.entries.length === 0)

  const filtered = buildView(base, { domain: '数学分析' })
  check('domain filter keeps only matching lines', filtered.counts.lines === 2)
  const bySession = buildView(base, { sessionId: 's2' })
  check('session filter keeps only matching lines', bySession.counts.lines === 1 && bySession.counts.sessions === 1)
  const missing = buildView(base, { domain: '不存在' })
  check('unknown domain is empty, not an error', missing.counts.lines === 0 && missing.groups.length === 0)

  const one = buildView(base, { axis: 'qa', k: 1 })
  check('k truncates and reports it', one.entries.length === 1 && one.truncated === true, JSON.stringify({ n: one.entries.length, t: one.truncated }))

  const rendered = renderView(qa)
  check('reference view renders headers and entries', rendered.includes('问学 · 问答 · 索引') && rendered.includes('线段树') && rendered.includes('计数：'))
  const mapText = renderView(map)
  check('map renders domains and sessions', mapText.includes('## 领域') && mapText.includes('## 会话'))
  const empty = renderView(buildView({ sessions: [], lines: [], grounds: [], links: [] }, { axis: 'time' }))
  check('empty library renders a placeholder', empty.includes('还没有理解线'))

  check('axes and depths match the decision', VIEW_AXES.join(',') === 'time,qa,followup,topic' && VIEW_DEPTHS.join(',') === 'map,index,argument,genesis')
} finally {
  mem.close()
  rmSync(dir, { recursive: true, force: true })
}

done()
