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

import { topicsFor } from './topics.js'
import { buildChains } from './view-chains.js'
import { text, dayKey, clock } from './view-format.js'
export { AXIS_LABELS, DEPTH_LABELS, renderView } from './view-format.js'

function questionOf(line) {
  return text(line.question) || text(line.object) || text(line.quote) || '（这条线没写疑问）'
}

function resultOf(line) {
  return text(line.result)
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
 * @param {{axis?: string, depth?: string, domain?: string|string[], domains?: string[], sessionId?: string, setId?: string,
 *   object?: string, filter?: string, query?: string, compact?: boolean, parts?: string[], offset?: number, k?: number, now?: number}} options
 *   object：按对象精确匹配（===）；filter：只有 'pending' 生效，默认不筛。
 *   domains/domain（字符串或数组）：取交集并去重。
 */
export function buildView(rows, options = {}) {
  const axis = VIEW_AXES.includes(options.axis) ? options.axis : 'qa'
  // 摘选复用论证层的字段，按内容筛掉空行后再分组、分页。
  const parts = Array.isArray(options.parts)
    ? ['question','ground','connection','result'].filter(key => options.parts.includes(key)) : []
  const depth = parts.length ? 'argument' : VIEW_DEPTHS.includes(options.depth) ? options.depth : 'index'
  const selectedDomains = []
  for (const input of [options.domains, options.domain]) for (const value of Array.isArray(input) ? input : [input]) {
    const name = text(value).trim()
    if (name && !selectedDomains.includes(name)) selectedDomains.push(name)
  }
  const hasDomains = (item) => selectedDomains.every((name) => item.domains.includes(name))
  const sessionId = text(options.sessionId)
  const setId = text(options.setId)
  const object = text(options.object)
  const filter = text(options.filter) === 'pending' ? 'pending' : ''
  const k = Number.isFinite(Number(options.k)) ? Math.max(1, Math.min(200, Math.floor(Number(options.k)))) : 60
  const query=text(options.query).slice(0,300)
  const terms=query.toLowerCase().split(/\s+/u).filter(Boolean)
  const offset=Math.max(0, Math.floor(Number(options.offset)||0))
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

  const answerById=new Map((rows.answers??[]).map(a=>[a.id,a]))
  const answerByQuestion = new Map((rows.answers ?? []).map(a => [text(a.questionId), a]))
  const allQuestions = (rows.questions ?? []).map((row) => ({
    id: String(row.id),
    at: Number(row.at) || 0,
    sessionId: String(row.sessionId ?? ''),
    question: text(row.question),
    object: text(row.object),
    objectType: text(row.objectType),
    quote: text(row.quote),
    intent: text(row.intent),
    sourceQuote: text(row.sourceQuote),
    ...topicsFor(row),
    follows: text(row.follows),
    sourceKind: text(row.sourceKind),
    needsReview: Number(row.needsReview) === 1,
    answer: answerByQuestion.get(String(row.id)),
  }))
  const questionByRawId=new Map((rows.questions??[]).map(q=>[String(q.id),q]))
  const questionById = new Map(allQuestions.map((question) => [question.id, question]))

  // 显式选定问题集可回看原问题。普通回看使用当前表述。
  const replaced = new Set(setId ? [] : (rows.questions ?? []).map(q => q.supersedes).filter(Boolean))
  let questions = allQuestions.filter(q => !replaced.has(q.id))
  if (sessionId !== '') {
    const related = new Set((rows.lines ?? []).filter(l => l.sessionId === sessionId && l.status !== 'superseded').map(l => l.questionId))
    questions = questions.filter(q => q.sessionId === sessionId || related.has(q.id))
  }
  if (selectedDomains.length) questions = questions.filter(hasDomains)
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
      ...topicsFor(questionByRawId.get(questionId) ?? row),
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
  if (selectedDomains.length) all = all.filter(hasDomains)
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
    return (lines.length === 0 && !question.answer) || lines.some((line) => line.pending)
  }
  let viewQuestions = filter === 'pending' ? questions.filter(questionIsPending) : questions
  let viewLines = filter === 'pending' ? all.filter((line) => line.pending) : all

  // 在分组、分页、详略投影前检索，避免索引档或第 201 条以后的内容无法命中。
  if (terms.length) {
    const match=(q,l)=>{
      const answer=l?answerById.get(l.answerId):q?.answer
      const domains=l?.domains??q?.domains??[]
      const haystack=[q?.id,q?.question,q?.quote,q?.sourceQuote,q?.intent,q?.object,q?.objectType,
        ...domains, domains[0] || '未标领域',sessions.get(q?.sessionId)?.topic,l?.id,l?.question,l?.sessionTopic,
        l?.object,l?.connection,l?.result,l?.response,l?.situation,l?.openText,answer?.result,answer?.quote,
        answer?.connection,answer?.grounds,answer?.response,answer?.situation,answer?.open,
        ...(l?.grounds??[]).flatMap(g=>[g.content,g.source]),...(l?.links??[]).map(link=>link.note)]
        .filter(Boolean).join(' ').toLowerCase()
      return terms.every(term=>haystack.includes(term))
    }
    viewLines=viewLines.filter(l=>match(questionById.get(l.questionId),l))
    const ids=new Set(viewLines.map(l=>l.questionId))
    viewQuestions=viewQuestions.filter(q=>ids.has(q.id)||(!linesByQuestionAll.has(q.id)&&match(q)))
  }

  if (parts.length && !parts.includes('question')) {
    viewLines = viewLines.filter(line =>
      (parts.includes('ground') && line.grounds.length) ||
      (parts.includes('connection') && line.connection) ||
      (parts.includes('result') && line.result))
    const ids = new Set(viewLines.map(line => line.questionId))
    viewQuestions = viewQuestions.filter(q => ids.has(q.id) ||
      (!linesByQuestionAll.has(q.id) && parts.includes('result') && text(q.answer?.result)))
  }

  const lineById = new Map(viewLines.map((line) => [line.id, line]))
  const linesByQuestion = new Map()
  for (const line of viewLines) {
    if (line.questionId === '') continue
    if (!linesByQuestion.has(line.questionId)) linesByQuestion.set(line.questionId, [])
    linesByQuestion.get(line.questionId).push(line)
  }
  const unlined = viewQuestions.filter(q => !linesByQuestion.has(q.id))

  const counts = {
    sessions: new Set([...viewLines, ...viewQuestions].map(item => item.sessionId)).size,
    lines: viewLines.length,
    questions: new Set(viewLines.map((line) => line.questionId || line.id)).size,
    questionEvents: viewQuestions.length,
    chains: 0,
    unanswered: unlined.filter(q => !q.answer).length,
    answerOnly: unlined.filter(q => q.answer).length,
    grounds: new Set(viewLines.flatMap((line) => line.grounds.map((ground) => ground.id))).size,
    openQuestions: viewLines.filter((line) => line.questionId === '' && line.status === 'proposed').length,
    openItems: viewLines.filter((line) => line.openText !== '').length,
    confirmed: viewLines.filter((line) => line.status === 'confirmed').length,
    rejected: viewLines.filter((line) => line.status === 'rejected').length,
  }
  const scope = { domain: selectedDomains.join('、'), domains: selectedDomains, sessionId, setId, object, filter, query, ...(parts.length ? {parts} : {}) }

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
      primaryDomain: line.primaryDomain, domains: line.domains, inferredDomains: line.inferredDomains,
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

  // 区分有回答但没建线与确实没有回答。
  // 仍按四档给字段：index 不带 grounds/connection，argument 与 genesis 才展开。
  const questionEntry = (question) => {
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
      result: text(question.answer?.result),
      status: question.answer ? 'answerOnly' : 'unanswered',
      questionId: question.id,
      answerId: text(question.answer?.id),
      primaryDomain: question.primaryDomain, domains: question.domains, inferredDomains: question.inferredDomains,
      sourceKind: question.sourceKind,
      lineId: '',
      level: 0,
      pending: !question.answer,
      pendingReasons: question.answer ? [] : ['unanswered'],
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
      answerId: text(question.answer?.id),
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
    const bySession = new Map()
    for (const line of [...viewLines, ...unlined]) {
      const category = line.questionId !== undefined ? 'lines' : line.answer ? 'answerOnly' : 'unanswered'
      if (!bySession.has(line.sessionId)) bySession.set(line.sessionId, { lines: 0, unanswered: 0, answerOnly: 0 })
      bySession.get(line.sessionId)[category] += 1
      // 交叉标签和同义词都是查找入口，每条记录只在主标签下计数一次。
      const key = line.primaryDomain || '未标领域'
      if (!byDomain.has(key)) byDomain.set(key, { label: key, lines: 0, unanswered: 0, answerOnly: 0, sessions: new Set(), objects: new Set() })
      const group = byDomain.get(key)
      group[category] += 1
      group.sessions.add(line.sessionId)
      if (line.object !== '') group.objects.add(line.object)
    }
    groups = [...byDomain.values()]
      .map((group) => ({
        key: group.label,
        title: group.label,
        label: group.label,
        count: group.lines,
        unanswered: group.unanswered,
        answerOnly: group.answerOnly,
        sessions: group.sessions.size,
        objects: [...group.objects],
      }))
      .sort((a, b) => (b.count+b.unanswered+b.answerOnly) - (a.count+a.unanswered+a.answerOnly) || a.label.localeCompare(b.label))
    return {
      axis: 'topic',
      depth,
      generatedAt: now,
      scope,
      counts,
      groups,
      entries: [],
      truncated: false,
      sets: setList(rows),
      sessions: [...bySession].map(([id, totals]) => ({
        id, ...totals,
        topic: text(sessions.get(id)?.topic),
        workspace: text(sessions.get(id)?.workspace),
        lastAt: Number(sessions.get(id)?.updatedAt) || 0,
      })),
    }
  }

  // 追问轴读的是疑问之间的 follows 边，不是按 object 聚合（0.7.0 的「追问」名不副实）。
  if (axis === 'followup') {
    return buildChains({ viewQuestions, answerToQuestion, answerLineQuestions, linesByQuestion, sessions, counts, scope, k, offset, axis, depth, now, rows, setList, resultOf })
  }

  const sorted = [
    ...viewLines.map(line => ({ item: entry(line), domains: line.domains, key: line.answerId || line.id })),
    ...unlined.map(q => ({ item: questionEntry(q), domains: q.domains, key: q.answer?.id || q.id })),
  ].sort((a, b) => b.item.at - a.item.at)
  const byKey = new Map()
  const push = (key, title, item, extra = {}) => {
    if (!byKey.has(key)) byKey.set(key, { key, title, ...extra, entries: [] })
    byKey.get(key).entries.push(item)
  }

  // 先按记录编号折叠再分页。相同文字的不同学习经历仍各占一条。
  const foldByQuestion = parts.length > 0 || (options.compact && axis === 'topic' && depth === 'index')
  const shown = new Map()
  for (const { item, domains, key } of sorted) {
    if (foldByQuestion && item.questionId) {
      // 主题下的同一疑问只出现一次。时间与问答保留不同日期、不同回答的边界。
      const bucket = axis === 'time' ? item.date : axis === 'qa' ? key : ''
      const identity = JSON.stringify([bucket,item.questionId])
      const first = shown.get(identity)
      if (first) {
        ;(first.alternatives ??= []).push(item)
        continue
      }
      shown.set(identity,item)
    }
    if (axis === 'time') push(item.date, item.date, item)
    else if (axis === 'qa') push(key, item.time + ' · ' + (item.sessionTopic || '未标主题'), item, { subtitle: item.object })
    else {
      const domain = domains[0] || '未标领域'
      push(domain, domain, item)
    }
  }

  let skip = offset
  let used = 0
  let truncated = false
  for (const [key, group] of [...byKey.entries()]) {
    if (skip >= group.entries.length) {
      skip -= group.entries.length
      byKey.delete(key)
      continue
    }
    if (skip) { group.entries=group.entries.slice(skip); skip=0 }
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
