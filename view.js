/**
 * dsh-inquiry / view.js — 使用层的视图模型（纯函数）。
 *
 * 吃 memory.viewRows() 的原始行，吐 view-model；renderView 是参考渲染。换查看器只换
 * renderView，不动 buildView。决定来源：PD-0153=C / PD-0154=A / PD-0157=C /
 * PD-0155=D / PD-0159=A（见 docs/DETAIL.md）。
 * 0.7.3：追问轴读 events.follows 的边；setId 按 question_set_items 过滤；没有 follows
 * 的老数据不推断，单独标「未标追问」。
 */

export const VIEW_AXES = ['time', 'qa', 'followup', 'topic']
export const VIEW_DEPTHS = ['map', 'index', 'argument', 'genesis']

import { buildChains } from './view-chains.js'
import { text, dayKey, clock } from './view-format.js'
export { AXIS_LABELS, DEPTH_LABELS, renderView } from './view-format.js'

function domainsOf(line) {
  const raw = text(line.domains)
  if (raw === '') return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map((item) => text(item)).filter(Boolean) : []
  } catch {
    return []
  }
}

function questionOf(line) {
  return text(line.question) || text(line.object) || text(line.quote) || '（这条线没写疑问）'
}

function resultOf(line) {
  return text(line.result) || text(line.connection) || ''
}

function setList(rows) {
  return (rows.sets ?? []).map((row) => ({
    id: String(row.id),
    name: text(row.name),
    count: Number(row.count) || 0,
  }))
}

/**
 * 把原始行整理成视图模型。
 * @param {{sessions: object[], lines: object[], grounds: object[], links: object[]}} rows
 * @param {{axis?: string, depth?: string, domain?: string, sessionId?: string, setId?: string,
 *   object?: string, filter?: string, k?: number, now?: number}} options
 *   object：按对象精确匹配（===）；filter：只有 'pending' 生效，默认不筛。
 */
export function buildView(rows, options = {}) {
  const axis = VIEW_AXES.includes(options.axis) ? options.axis : 'qa'
  const depth = VIEW_DEPTHS.includes(options.depth) ? options.depth : 'index'
  const domain = text(options.domain)
  const sessionId = text(options.sessionId)
  const setId = text(options.setId)
  const object = text(options.object)
  const filter = text(options.filter) === 'pending' ? 'pending' : ''
  const k = Number.isFinite(Number(options.k)) ? Math.max(1, Math.min(200, Math.floor(Number(options.k)))) : 60
  const now = Number(options.now) || Date.now()

  const sessions = new Map()
  for (const row of rows.sessions ?? []) sessions.set(String(row.id), row)

  // 追问边可以指向上一问或上一答。指向答时：答有 answerTo 就用它；没有 answerTo
  // 才看显式挂在这个答上的线（line.answerId → line.questionId）。一个答挂着多问
  // 就是歧义：不猜父问，保留原 follows 与全部候选。
  const answerToQuestion = new Map()
  for (const row of rows.answers ?? []) {
    if (text(row.questionId) !== '') answerToQuestion.set(String(row.id), String(row.questionId))
  }
  const answerLineQuestions = new Map()
  for (const row of rows.lines ?? []) {
    const answerId = text(row.answerId)
    const questionId = text(row.questionId)
    if (row.status === 'superseded' || answerId === '' || questionId === '') continue
    if (!answerLineQuestions.has(answerId)) answerLineQuestions.set(answerId, new Set())
    answerLineQuestions.get(answerId).add(questionId)
  }
  const setQuestions = setId === ''
    ? null
    : new Set((rows.setItems ?? []).filter((item) => String(item.setId) === setId).map((item) => String(item.questionId)))

  const allQuestions = (rows.questions ?? []).map((row) => ({
    id: String(row.id),
    at: Number(row.at) || 0,
    sessionId: String(row.sessionId ?? ''),
    question: text(row.question),
    object: text(row.object),
    objectType: text(row.objectType),
    quote: text(row.quote),
    intent: text(row.intent),
    domains: domainsOf(row),
    follows: text(row.follows),
    sourceKind: text(row.sourceKind),
    needsReview: Number(row.needsReview) === 1,
  }))
  const questionById = new Map(allQuestions.map((question) => [question.id, question]))

  // 显式选定问题集可回看原问题。普通回看使用当前表述。
  const replaced = new Set(setId ? [] : (rows.questions ?? []).map(q => q.supersedes).filter(Boolean))
  let questions = allQuestions.filter(q => !replaced.has(q.id))
  if (sessionId !== '') {
    const related = new Set((rows.lines ?? []).filter(l => l.sessionId === sessionId && l.status !== 'superseded').map(l => l.questionId))
    questions = questions.filter(q => q.sessionId === sessionId || related.has(q.id))
  }
  if (domain !== '') questions = questions.filter((question) => question.domains.includes(domain))
  if (setQuestions !== null) questions = questions.filter((question) => setQuestions.has(question.id))
  if (object !== '') questions = questions.filter((question) => question.object === object)

  const groundsByLine = new Map()
  for (const row of rows.grounds ?? []) {
    const key = String(row.lineId)
    if (!groundsByLine.has(key)) groundsByLine.set(key, [])
    groundsByLine.get(key).push({
      id: String(row.id),
      kind: text(row.kind) || 'other',
      content: text(row.content),
      source: text(row.source),
      status: text(row.status) || 'active',
    })
  }

  const linksByLine = new Map()
  for (const row of rows.links ?? []) {
    const key = String(row.fromLine)
    if (!linksByLine.has(key)) linksByLine.set(key, [])
    linksByLine.get(key).push({ kind: text(row.kind), toLine: String(row.toLine), note: text(row.note) })
  }

  let all = (rows.lines ?? []).map((row) => {
    const session = sessions.get(String(row.sessionId)) ?? {}
    const questionId = text(row.questionId)
    const question = questionById.get(questionId)
    return {
      id: String(row.id),
      at: Number(row.at) || 0,
      status: text(row.status) || 'proposed',
      openText: text(row.openText),
      connection: text(row.connection),
      result: text(row.result),
      question: questionOf(row),
      quote: text(row.quote),
      object: text(row.object) || question?.object || '',
      objectType: text(row.objectType),
      intent: text(row.intent),
      situation: text(row.situation),
      response: text(row.response),
      domains: domainsOf(row),
      sessionId: String(row.sessionId),
      sessionTopic: text(session.topic),
      messageId: text(row.messageId),
      questionId,
      answerId: text(row.answerId),
      sourceKind: text(row.sourceKind) || question?.sourceKind || '',
      grounds: groundsByLine.get(String(row.id)) ?? [],
      links: linksByLine.get(String(row.id)) ?? [],
    }
  })

  // 被取代的线不再进入视图；它的历史仍在库里，用 inquiry_read 看。
  all = all.filter((line) => line.status !== 'superseded' && !replaced.has(line.questionId))
  if (sessionId !== '') all = all.filter(line => line.sessionId === sessionId || questionById.get(line.questionId)?.sessionId === sessionId)
  if (domain !== '') all = all.filter((line) => line.domains.includes(domain))
  if (setQuestions !== null) all = all.filter((line) => line.questionId !== '' && setQuestions.has(line.questionId))
  if (object !== '') all = all.filter((line) => line.object === object)

  // 待处理（pending）的五种情况：未答 / 明确不懂（rejected）/ 仍有 open 文本 /
  // status=open / 挂着失效根据（refuted 或 superseded）。旧拒绝如果同一疑问上已经
  // 有 confirmed 的替代解释，不算待处理。默认不筛。
  const linesByQuestionAll = new Map()
  for (const line of all) {
    if (!linesByQuestionAll.has(line.questionId)) linesByQuestionAll.set(line.questionId, [])
    linesByQuestionAll.get(line.questionId).push(line)
  }
  const hasConfirmedAlternative = (line) => line.questionId !== ''
    && (linesByQuestionAll.get(line.questionId) ?? []).some((other) => other.id !== line.id && other.status === 'confirmed' && other.grounds.every(g => g.status === 'active'))
  for (const line of all) {
    // 同问已有 confirmed 的替代解释时，那条旧拒绝整体退出 pending（不再算旧的未懂）。
    if (line.status === 'rejected' && hasConfirmedAlternative(line)) {
      line.pendingReasons = []
      line.pending = false
      continue
    }
    const reasons = []
    if (line.status === 'rejected') reasons.push('rejected')
    if (line.status === 'open') reasons.push('status-open')
    if (line.openText !== '') reasons.push('open-text')
    if (line.grounds.some((ground) => ground.status === 'refuted' || ground.status === 'superseded')) reasons.push('ground')
    line.pendingReasons = reasons
    line.pending = reasons.length > 0
  }
  const questionIsPending = (question) => {
    const lines = linesByQuestionAll.get(question.id) ?? []
    return lines.length === 0 || lines.some((line) => line.pending)
  }
  const viewQuestions = filter === 'pending' ? questions.filter(questionIsPending) : questions
  const viewLines = filter === 'pending' ? all.filter((line) => line.pending) : all

  const lineById = new Map(viewLines.map((line) => [line.id, line]))
  const lineByQuestion = new Map()
  for (const line of viewLines) if (line.questionId !== '') lineByQuestion.set(line.questionId, line)
  const linesByQuestion = new Map()
  for (const line of viewLines) {
    if (line.questionId === '') continue
    if (!linesByQuestion.has(line.questionId)) linesByQuestion.set(line.questionId, [])
    linesByQuestion.get(line.questionId).push(line)
  }
  const unansweredQuestions = viewQuestions.filter((question) => !lineByQuestion.has(question.id))

  const counts = {
    sessions: new Set([...viewLines, ...viewQuestions].map(item => item.sessionId)).size,
    lines: viewLines.length,
    questions: new Set(viewLines.map((line) => line.questionId || line.id)).size,
    questionEvents: viewQuestions.length,
    chains: 0,
    unanswered: unansweredQuestions.length,
    grounds: new Set(viewLines.flatMap((line) => line.grounds.map((ground) => ground.id))).size,
    openQuestions: viewLines.filter((line) => line.questionId === '' && line.status === 'proposed').length,
    openItems: viewLines.filter((line) => line.openText !== '').length,
    confirmed: viewLines.filter((line) => line.status === 'confirmed').length,
    rejected: viewLines.filter((line) => line.status === 'rejected').length,
  }
  const scope = { domain, sessionId, setId, object, filter }

  const entry = (line) => {
    const base = {
      id: line.id,
      at: line.at,
      date: dayKey(line.at),
      time: clock(line.at),
      sessionTopic: line.sessionTopic,
      sessionId: line.sessionId,
      object: line.object,
      question: line.question,
      result: resultOf(line),
      status: line.status,
      questionId: line.questionId,
      sourceKind: line.sourceKind,
      pending: line.pending === true,
      pendingReasons: line.pendingReasons ?? [],
    }
    if (depth === 'index') return base
    const more = {
      ...base,
      connection: line.connection,
      grounds: line.grounds,
      open: line.openText,
      domains: line.domains,
    }
    if (depth === 'argument') return more
    return {
      ...more,
      quote: line.quote,
      intent: line.intent,
      situation: line.situation,
      response: line.response,
      objectType: line.objectType,
      messageId: line.messageId,
      questionId: line.questionId,
      answerId: line.answerId,
      links: line.links.map((link) => {
        const target = lineById.get(link.toLine)
        return {
          kind: link.kind,
          note: link.note,
          toLine: link.toLine,
          toQuestion: target ? target.question : '',
        }
      }),
    }
  }

  // qa 轴里没建线的疑问也要出现（kind:'question' / status:'unanswered'）。
  // 仍按四档给字段：index 不带 grounds/connection，argument 与 genesis 才展开。
  const questionEntryForQa = (question) => {
    const base = {
      id: question.id,
      kind: 'question',
      at: question.at,
      date: dayKey(question.at),
      time: clock(question.at),
      sessionTopic: text(sessions.get(question.sessionId)?.topic),
      sessionId: question.sessionId,
      object: question.object,
      question: question.question || question.object || '（这条疑问没写正文）',
      result: '',
      status: 'unanswered',
      questionId: question.id,
      sourceKind: question.sourceKind,
      lineId: '',
      level: 0,
      pending: true,
      pendingReasons: ['unanswered'],
    }
    if (depth === 'index') return base
    const more = { ...base, connection: '', grounds: [], open: '', domains: question.domains }
    if (depth === 'argument') return more
    return {
      ...more,
      quote: question.quote,
      intent: question.intent,
      objectType: question.objectType,
      messageId: '',
      answerId: '',
      links: [],
      follows: question.follows,
      followsVia: '',
      followsAmbiguous: false,
      followsCandidates: [],
      needsReview: question.needsReview,
    }
  }

  let groups = []
  if (depth === 'map') {
    const byDomain = new Map()
    for (const line of viewLines) {
      const keys = line.domains.length > 0 ? line.domains : ['未标领域']
      for (const key of keys) {
        if (!byDomain.has(key)) byDomain.set(key, { label: key, lines: 0, sessions: new Set(), objects: new Set() })
        const group = byDomain.get(key)
        group.lines += 1
        group.sessions.add(line.sessionId)
        if (line.object !== '') group.objects.add(line.object)
      }
    }
    groups = [...byDomain.values()]
      .map((group) => ({
        key: group.label,
        title: group.label,
        label: group.label,
        count: group.lines,
        sessions: group.sessions.size,
        objects: [...group.objects].slice(0, 8),
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    return {
      axis,
      depth,
      generatedAt: now,
      scope,
      counts,
      groups,
      entries: [],
      truncated: false,
      sets: setList(rows),
      sessions: [...sessions.values()].map((row) => ({
        id: String(row.id),
        topic: text(row.topic),
        workspace: text(row.workspace),
        lastAt: Number(row.updatedAt) || 0,
        lines: viewLines.filter((line) => line.sessionId === String(row.id)).length,
      })).filter((row) => row.lines > 0),
    }
  }

  // 追问轴读的是疑问之间的 follows 边，不是按 object 聚合（0.7.0 的「追问」名不副实）。
  if (axis === 'followup') {
    return buildChains({ viewQuestions, answerToQuestion, answerLineQuestions, linesByQuestion, sessions, counts, scope, k, axis, depth, now, rows, setList, resultOf })
  }

  const sorted = [...viewLines].sort((a, b) => b.at - a.at)
  const byKey = new Map()
  const push = (key, title, item, extra = {}) => {
    if (!byKey.has(key)) byKey.set(key, { key, title, ...extra, entries: [] })
    byKey.get(key).entries.push(item)
  }

  if (axis === 'time') {
    for (const line of sorted) push(dayKey(line.at), dayKey(line.at), entry(line))
  } else if (axis === 'qa') {
    // 有线的一行一条，与原来一样按回复分组；未答的疑问没线可挂，单独成组。
    const items = []
    for (const line of sorted) {
      items.push({
        at: line.at,
        key: line.answerId || line.id,
        title: `${clock(line.at)} · ${line.sessionTopic || '未标主题'}`,
        subtitle: line.object,
        item: entry(line),
      })
    }
    for (const question of unansweredQuestions) {
      const topic = text(sessions.get(question.sessionId)?.topic)
      items.push({
        at: question.at,
        key: question.id,
        title: `${clock(question.at)} · ${topic || '未标主题'}`,
        subtitle: question.object,
        item: questionEntryForQa(question),
      })
    }
    items.sort((a, b) => b.at - a.at)
    for (const row of items) push(row.key, row.title, row.item, { subtitle: row.subtitle })
  } else {
    for (const line of sorted) {
      const key = line.domains[0] || '未标领域'
      push(key, key, entry(line))
    }
  }

  let used = 0
  let truncated = false
  for (const [key, group] of [...byKey.entries()]) {
    const room = k - used
    if (room <= 0) {
      truncated = true
      byKey.delete(key)
      continue
    }
    if (group.entries.length > room) {
      group.entries = group.entries.slice(0, room)
      truncated = true
    }
    used += group.entries.length
  }

  groups = [...byKey.values()]
  return {
    axis,
    depth,
    generatedAt: now,
    scope,
    counts,
    groups,
    entries: groups.flatMap((group) => group.entries),
    truncated,
    sets: setList(rows),
    sessions: [],
  }
}
