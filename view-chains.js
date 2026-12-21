import { text, clock, dayKey } from './view-format.js'

export function buildChains({ viewQuestions, answerToQuestion, answerLineQuestions, linesByQuestion, sessions, counts, scope, k, axis, depth, now, rows, setList, resultOf }) {
  const byId = new Map(viewQuestions.map((question) => [question.id, question]))
  const resolveParent = (question) => {
    if (question.follows === '') return { parent: '', via: '', ambiguous: false, candidates: [] }
    if (byId.has(question.follows)) return { parent: question.follows, via: 'question', ambiguous: false, candidates: [] }
    if (answerToQuestion.has(question.follows)) {
      const parent = answerToQuestion.get(question.follows)
      return byId.has(parent)
        ? { parent, via: 'answerTo', ambiguous: false, candidates: [] }
        : { parent: '', via: 'unresolved', ambiguous: false, candidates: [] }
    }
    const candidates = [...(answerLineQuestions.get(question.follows) ?? [])]
    if (candidates.length === 1) {
      const parent = candidates[0]
      return byId.has(parent)
        ? { parent, via: 'lines', ambiguous: false, candidates: [] }
        : { parent: '', via: 'unresolved', ambiguous: false, candidates: [] }
    }
    if (candidates.length > 1) {
      return { parent: '', via: 'ambiguous', ambiguous: true, candidates: candidates.sort() }
    }
    return { parent: '', via: 'unresolved', ambiguous: false, candidates: [] }
  }
  const resolutions = new Map(viewQuestions.map((question) => [question.id, resolveParent(question)]))
  const children = new Map()
  const roots = []
  for (const question of viewQuestions) {
    const { parent } = resolutions.get(question.id)
    if (parent === '' || parent === question.id) {
      roots.push(question)
      continue
    }
    if (!children.has(parent)) children.set(parent, [])
    children.get(parent).push(question)
  }
  // 同一个疑问可以有多条线：主线优先 confirmed，再取最新；其余放进 alternatives，
  // alternatives 与 entry 同形（也带 lineId），不丢线。
  const sortedLines = new Map()
  for (const [questionId, list] of linesByQuestion) {
    sortedLines.set(questionId, [...list].sort((a, b) => {
      const rank = (line) => (line.status === 'confirmed' ? 0 : 1)
      return rank(a) - rank(b) || b.at - a.at || String(a.id).localeCompare(String(b.id))
    }))
  }
  const baseEntry = (question, level, line, resolution) => ({
      id: question.id,
      kind: 'question',
      at: question.at,
      date: dayKey(question.at),
      time: clock(question.at),
      sessionId: question.sessionId,
      sessionTopic: text(sessions.get(question.sessionId)?.topic),
      object: question.object,
      question: question.question || question.object || '（这条疑问没写正文）',
      result: line ? resultOf(line) : text(question.answer?.result),
      status: line ? line.status : question.answer ? 'answerOnly' : 'unanswered',
      lineId: line ? line.id : '',
      level,
      follows: question.follows,
      followsVia: resolution.via,
      ambiguous: resolution.ambiguous === true,
      followsAmbiguous: resolution.ambiguous === true,
      followsCandidates: [...resolution.candidates],
      followsParent: resolution.parent,
      questionId: question.id,
      sourceKind: question.sourceKind,
      needsReview: question.needsReview,
      domains: question.domains,
      connection: line ? line.connection : '',
      grounds: line ? line.grounds : [],
      open: line ? line.openText : '',
      quote: question.quote,
      intent: question.intent,
      objectType: question.objectType,
      answerId: line ? line.answerId : text(question.answer?.id),
      messageId: line ? line.messageId : '',
      pending: line ? line.pending === true : !question.answer,
      pendingReasons: line ? (line.pendingReasons ?? []) : question.answer ? [] : ['unanswered'],
      links: line?.links ?? [],
      situation: line?.situation ?? '',
      response: line?.response ?? '',
  })
  const entryOf = (question, level) => {
    const resolution = resolutions.get(question.id) ?? { parent: '', via: '', ambiguous: false, candidates: [] }
    const list = sortedLines.get(question.id) ?? []
    if (list.length === 0) return { ...baseEntry(question, level, null, resolution), alternatives: [] }
    const main = baseEntry(question, level, list[0], resolution)
    const alternatives = list.slice(1).map((line) => ({
      ...baseEntry(question, level, line, resolution),
      alternatives: [],
    }))
    return { ...main, alternatives }
  }
  const seen = new Set()
  const skipped = new Set()
  let budgetHit = false
  const skipSubtree = (question) => {
    const stack = [question]
    while (stack.length) {
      const child = stack.pop()
      if (seen.has(child.id) || skipped.has(child.id)) continue
      skipped.add(child.id)
      for (const next of children.get(child.id) ?? []) stack.push(next)
    }
  }
  const chainGroups = []
  const walk = (question, level, out) => {
    if (seen.has(question.id) || skipped.has(question.id)) return
    // 截断时把整棵子树标为 skipped：别把长链的尾巴当成新根。
    if (out.length >= k) {
      budgetHit = true
      skipSubtree(question)
      return
    }
    seen.add(question.id)
    out.push(entryOf(question, level))
    for (const child of [...(children.get(question.id) ?? [])].sort((a, b) => a.at - b.at)) {
      walk(child, level + 1, out)
    }
  }
  const subtitleOf = (root, entries, resolution) => {
    const parts = []
    if (entries.length > 1) parts.push(`${entries.length} 问`)
    else if (root.follows === '') parts.push('未标追问')
    else if (resolution.via === 'unresolved') parts.push('追问边未接上')
    if (resolution.ambiguous) parts.push(`追问边歧义：候选 ${resolution.candidates.length} 问`)
    return parts.join('｜')
  }
  for (const root of roots.sort((a, b) => b.at - a.at)) {
    if (seen.has(root.id) || skipped.has(root.id)) continue
    const entries = []
    walk(root, 0, entries)
    if (entries.length === 0) continue
    const resolution = resolutions.get(root.id)
    const group = {
      key: root.id,
      title: root.question || root.object || '（未写疑问）',
      subtitle: subtitleOf(root, entries, resolution),
      at: entries[entries.length - 1].at,
      entries,
    }
    if (resolution.ambiguous) {
      group.ambiguous = true
      group.followsCandidates = [...resolution.candidates]
    }
    chainGroups.push(group)
  }
  // 环（上面从根走不到）：各自成组，不丢。截断时跳过的子树不算环，不再当根。
  for (const question of viewQuestions) {
    if (seen.has(question.id) || skipped.has(question.id)) continue
    seen.add(question.id)
    chainGroups.push({
      key: question.id,
      title: question.question || question.object || '（未写疑问）',
      subtitle: '追问边未接上',
      at: question.at,
      entries: [entryOf(question, 0)],
    })
  }
  chainGroups.sort((a, b) => b.at - a.at)
  let used = 0
  let truncated = budgetHit
  const kept = []
  for (const group of chainGroups) {
    const room = k - used
    if (room <= 0) {
      truncated = true
      break
    }
    if (group.entries.length > room) {
      group.entries = group.entries.slice(0, room)
      truncated = true
    }
    used += group.entries.length
    kept.push(group)
  }
  counts.chains = kept.length
  return {
    axis,
    depth,
    generatedAt: now,
    scope,
    counts,
    groups: kept,
    entries: kept.flatMap((group) => group.entries),
    truncated,
    sets: setList(rows),
    sessions: [],
  }
}
