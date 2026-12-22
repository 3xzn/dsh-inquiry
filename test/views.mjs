import { checkFilters } from './view-filters.mjs'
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
  check('qa groups by answer, and an unanswered question gets its own group',
    qa.groups.length === 3 && qa.groups.some((group) => group.entries.some((item) => item.id === q4.id && item.kind === 'question' && item.status === 'unanswered')),
    JSON.stringify(qa.groups.map((group) => group.key)))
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
  check('reference view renders the chain with indentation', chainText.includes('## 追问链') && chainText.includes('记录：紧界是多少') && chainText.includes('未答'))

  const topic = buildView(base, { axis: 'topic', depth: 'index' })
  check('topic groups by primary domain', topic.groups.map((group) => group.title).sort().join(',') === '数学,计算机科学', JSON.stringify(topic.groups.map((group) => group.title)))

  const map = buildView(base, { depth: 'map' })
  const mathGroup = map.groups.find((group) => group.label === '数学')
  check('map lists domains with counts', map.groups.length === 2 && mathGroup.count === 2 && map.groups.some(g=>g.label==='计算机科学'), JSON.stringify(map.groups))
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

  // ---------------------------------------------------------------------------
  // 使用层缺陷回归（同一批修复）：
  //   追问边经显式线映射 / 歧义；同问多线的 alternatives；长链截断不造假根；
  //   qa 未答；sourceKind/questionId 各档保留；根据修订状态；自述；object/pending。
  // ---------------------------------------------------------------------------

  // 1) 同问多线：主线优先 confirmed，再取最新；其余进 alternatives。
  mem.setLineStatusForMessage('s1', 'msg-1', l1.id, 'confirmed')
  const aLine = mem.recordEvent({ sessionId: 's1', kind: 'answer', result: '用显式线回转父问的回答' })
  const l5 = mem.recordLine({
    questionId: q1.id,
    answerEventId: aLine.id,
    connection: '第二条解释的连接（更新）',
    result: '第二条解释的结果',
  })
  const multi = buildView(rows(), { axis: 'followup', depth: 'index' })
  const q1Main = multi.entries.find((item) => item.id === q1.id)
  check('followup main line prefers confirmed over a newer line', q1Main.lineId === l1.id && q1Main.status === 'confirmed'
    && q1Main.alternatives.length === 1 && q1Main.alternatives[0].lineId === l5.id,
  JSON.stringify({ main: q1Main.lineId, l1: l1.id, alt: q1Main.alternatives.map((item) => item.lineId), l5: l5.id }))
  const alt = q1Main.alternatives[0]
  check('followup alternative has the same fields as its entry, including lineId',
    Object.keys(alt).sort().join(',') === Object.keys(q1Main).sort().join(',')
      && alt.lineId === l5.id && alt.questionId === q1.id && alt.level === q1Main.level && alt.result === '第二条解释的结果',
    JSON.stringify({ altKeys: Object.keys(alt), entryKeys: Object.keys(q1Main) }))
  check('followup reference Markdown shows every alternative line',
    renderView(multi).includes('附线') && renderView(multi).includes(l5.id) && renderView(multi).includes('第二条解释的结果'))

  // 2) follows 指向 answer 且该 answer 没有 answerTo：经显式线映射回唯一父问。
  const qVia = mem.recordEvent({
    sessionId: 's1',
    kind: 'question',
    sourceKind: 'he_asked',
    follows: aLine.id,
    object: '显式线映射对象',
    question: '只靠一条显式线就能接上的追问？',
    quote: '那接着呢',
    domains: ['数学分析'],
  })
  check('the baseline answer really has no answerTo (the line mapping path is exercised)',
    rows().answers.find((answer) => answer.id === a1.id).questionId === '')
  const mapped = buildView(rows(), { axis: 'followup', depth: 'argument' })
  const via = mapped.entries.find((item) => item.id === qVia.id)
  check('follows -> answer with no answerTo resolves through one explicit line',
    via !== undefined && via.followsVia === 'lines' && via.followsParent === q1.id && via.level === 1,
    JSON.stringify(via && { via: via.followsVia, parent: via.followsParent, level: via.level }))
  const q1Chain = mapped.groups.find((group) => group.key === q1.id)
  check('the line-mapped follow-up sits under the resolved question',
    q1Chain !== undefined && q1Chain.entries.some((item) => item.id === qVia.id && item.level === 1))

  // answerTo 优先于显式线（两者不一致时也不能改口）。
  const aBoth = mem.recordEvent({ sessionId: 's1', kind: 'answer', answerTo: q1.id, result: 'answerTo 指明 q1' })
  mem.recordLine({ questionId: q2.id, answerEventId: aBoth.id, connection: '故意挂到 q2 的线', result: '显式线指向 q2' })
  const qByAnswerTo = mem.recordEvent({
    sessionId: 's1',
    kind: 'question',
    sourceKind: 'he_asked',
    follows: aBoth.id,
    object: 'answerTo 优先对象',
    question: 'answerTo 与显式线不一致时听谁的？',
    quote: '那这条归谁',
    domains: ['数学分析'],
  })
  const mappedByAnswer = buildView(rows(), { axis: 'followup', depth: 'index' })
  const byAnswerTo = mappedByAnswer.entries.find((item) => item.id === qByAnswerTo.id)
  check('answerTo wins when an answer also has an explicit line to another question',
    byAnswerTo !== undefined && byAnswerTo.followsVia === 'answerTo' && byAnswerTo.followsParent === q1.id,
    JSON.stringify(byAnswerTo && { via: byAnswerTo.followsVia, parent: byAnswerTo.followsParent }))

  // 3) 一个 answer 挂着多条疑问：歧义，不猜；保留 follows 与候选。
  const qAmb = mem.recordEvent({
    sessionId: 's1',
    kind: 'question',
    sourceKind: 'he_asked',
    follows: a1.id,
    object: '歧义对象',
    question: '一个回答回答了两问，这条追问算谁的？',
    quote: '那这又是问谁',
    domains: ['数学分析'],
  })
  const ambView = buildView(rows(), { axis: 'followup', depth: 'genesis' })
  const ambEntry = ambView.entries.find((item) => item.id === qAmb.id)
  check('an answer linked to several questions marks the follow-up ambiguous and keeps its source',
    ambEntry !== undefined && ambEntry.level === 0 && ambEntry.follows === a1.id
      && ambEntry.followsAmbiguous === true && ambEntry.followsVia === 'ambiguous'
      && ambEntry.followsCandidates.includes(q1.id) && ambEntry.followsCandidates.includes(q2.id)
      && ambEntry.followsParent === '',
    JSON.stringify(ambEntry && { follows: ambEntry.follows, via: ambEntry.followsVia, candidates: ambEntry.followsCandidates }))
  const ambGroup = ambView.groups.find((group) => group.key === qAmb.id)
  check('an ambiguous follow-up is its own labelled group', ambGroup !== undefined && ambGroup.ambiguous === true
    && ambGroup.subtitle.includes('歧义') && ambGroup.followsCandidates.length === 2)
  const q1AmbChain = ambView.groups.find((group) => group.key === q1.id)
  check('an ambiguous follow-up is not attached to a guessed parent',
    q1AmbChain !== undefined && q1AmbChain.entries.every((item) => item.id !== qAmb.id)
      && ambView.entries.filter((item) => item.id === qAmb.id).length === 1)
  check('followup Markdown states the ambiguity and keeps the follows id',
    renderView(ambView).includes('歧义') && renderView(ambView).includes(a1.id))
  const ambOnly = buildView(rows(), { axis: 'followup', object: '歧义对象' })
  check('object filter narrows followup questions exactly and keeps ambiguity candidates',
    ambOnly.entries.length === 1 && ambOnly.entries[0].id === qAmb.id && ambOnly.counts.lines === 0
      && ambOnly.entries[0].followsCandidates.length === 2)

  // 4) 长链截断：尾巴不能变成假根。
  const chainQuestions = Array.from({ length: 6 }, (_, i) => ({
    id: `qc-${i}`,
    at: 1000 + i * 100,
    sessionId: 's-chain',
    question: `长链第 ${i} 问？`,
    object: '长链对象',
    objectType: '',
    quote: '',
    intent: '',
    domains: JSON.stringify(['长链']),
    follows: i === 0 ? '' : `qc-${i - 1}`,
    sourceKind: 'he_asked',
    needsReview: 0,
  }))
  const chainRows = {
    sessions: [{ id: 's-chain', workspace: 'demo', topic: '长链', updatedAt: 1600 }],
    questions: chainQuestions,
    lines: [],
    grounds: [],
    links: [],
  }
  const longAll = buildView(chainRows, { axis: 'followup', depth: 'index', k: 10 })
  check('a long follow-up chain is one chain without truncation',
    longAll.groups.length === 1 && longAll.entries.length === 6 && longAll.truncated === false,
    JSON.stringify({ groups: longAll.groups.length, entries: longAll.entries.length }))
  const longCut = buildView(chainRows, { axis: 'followup', depth: 'index', k: 2 })
  check('truncation keeps the chain head and makes no fake root out of the tail',
    longCut.groups.length === 1 && longCut.entries.map((item) => item.id).join(',') === 'qc-0,qc-1'
      && longCut.truncated === true && longCut.counts.chains === 1
      && longCut.groups.every((group) => !group.subtitle.includes('未接上')),
    JSON.stringify({ groups: longCut.groups.map((group) => ({ key: group.key, subtitle: group.subtitle })), ids: longCut.entries.map((item) => item.id) }))
  check('the truncated tail is absent from entries',
    longCut.entries.every((item) => ['qc-0', 'qc-1'].includes(item.id)))

  // 5) 同问多线的主线顺序（纯合成行，at 可控：confirmed 最旧也要当主线；否则取最新）。
  const orderQuestions = [
    { id: 'qo-confirmed', at: 100, sessionId: 's-order', question: '同问多线：confirmed 优先', object: '主线对象', domains: '[]', follows: '', sourceKind: 'he_asked', needsReview: 0 },
    { id: 'qo-latest', at: 200, sessionId: 's-order', question: '同问多线：无 confirmed 取最新', object: '主线对象', domains: '[]', follows: '', sourceKind: 'he_asked', needsReview: 0 },
  ]
  const mkLine = (id, questionId, at, status) => ({
    id,
    at,
    status,
    openText: '',
    connection: `连接 ${id}`,
    result: `结果 ${id}`,
    question: orderQuestions.find((question) => question.id === questionId).question,
    quote: '',
    object: '主线对象',
    objectType: '',
    intent: '',
    domains: '[]',
    sessionId: 's-order',
    messageId: '',
    questionId,
    answerId: 'ao',
    sourceKind: 'he_asked',
  })
  const orderLines = [
    mkLine('lo-confirmed', 'qo-confirmed', 10, 'confirmed'),
    mkLine('lo-new1', 'qo-confirmed', 30, 'proposed'),
    mkLine('lo-new2', 'qo-confirmed', 20, 'proposed'),
    mkLine('lo-old', 'qo-latest', 10, 'proposed'),
    mkLine('lo-latest', 'qo-latest', 20, 'proposed'),
  ]
  const orderView = buildView({
    sessions: [{ id: 's-order', topic: '主线顺序' }],
    questions: orderQuestions,
    lines: orderLines,
    grounds: [],
    links: [],
  }, { axis: 'followup', depth: 'index' })
  const confirmedMain = orderView.entries.find((item) => item.id === 'qo-confirmed')
  const latestMain = orderView.entries.find((item) => item.id === 'qo-latest')
  check('confirmed beats recency for the main line; alternatives run newest first',
    confirmedMain.lineId === 'lo-confirmed'
      && confirmedMain.alternatives.map((item) => item.lineId).join(',') === 'lo-new1,lo-new2'
      && latestMain.lineId === 'lo-latest'
      && latestMain.alternatives.map((item) => item.lineId).join(',') === 'lo-old',
    JSON.stringify({ confirmed: confirmedMain.lineId, alts: confirmedMain.alternatives.map((item) => item.lineId), latest: latestMain.lineId }))

  checkFilters({ mem, rows, check, base, q1, l1, q4, rendered })
} finally {
  mem.close()
  rmSync(dir, { recursive: true, force: true })
}

done()
