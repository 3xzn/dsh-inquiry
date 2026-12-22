import { tr, fmt } from './language.js'
import { text, clock, dayKey } from './view-format.js'

export function buildChains({ viewQuestions, answerToQuestion, answerLineQuestions, linesByQuestion, sessions, counts, scope, k, offset=0, axis, depth, now, rows, setList, resultOf }) {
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
      question: question.question || question.object || tr('（这条疑问没写正文）', "(No question text)"),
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
      domains: question.domains, primaryDomain: question.primaryDomain, inferredDomains: question.inferredDomains,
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
  const chainGroups = []
  // 排序依据整条链的活动时间，不能随着翻页而改变。显式栈也能处理很长的追问链。
  const walk = (root, out) => {
    const stack = [[root,0]]
    while (stack.length) {
      const [question,level] = stack.pop()
      if (seen.has(question.id)) continue
      seen.add(question.id)
      out.push(entryOf(question,level))
      const next = [...(children.get(question.id) ?? [])].sort((a,b)=>a.at-b.at)
      for (let i=next.length-1;i>=0;i--) stack.push([next[i],level+1])
    }
  }
  const subtitleOf = (root, entries, resolution) => {
    const parts = []
    if (entries.length > 1) parts.push(fmt("{} 问", "Questions · {}", entries.length))
    else if (root.follows === '') parts.push(tr('未标追问', "No follow-up link"))
    else if (resolution.via === 'unresolved') parts.push(tr('追问边未接上', "Missing follow-up target"))
    if (resolution.ambiguous) parts.push(fmt("追问边歧义：候选 {} 问", "Ambiguous follow-up. Possible parents · {}", resolution.candidates.length))
    return parts.join('｜')
  }
  for (const root of roots.sort((a, b) => b.at - a.at)) {
    if (seen.has(root.id)) continue
    const entries = []
    walk(root, entries)
    if (entries.length === 0) continue
    const resolution = resolutions.get(root.id)
    const group = {
      key: root.id,
      title: root.question || root.object || tr('（未写疑问）', "(No question recorded)"),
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
  // 环（上面从根走不到）：各自成组，不丢。
  for (const question of viewQuestions) {
    if (seen.has(question.id)) continue
    seen.add(question.id)
    chainGroups.push({
      key: question.id,
      title: question.question || question.object || tr('（未写疑问）', "(No question recorded)"),
      subtitle: tr('追问边未接上', "Missing follow-up target"),
      at: question.at,
      entries: [entryOf(question, 0)],
    })
  }
  chainGroups.sort((a, b) => b.at - a.at)
  let used = 0
  let truncated = false
  let skip=offset
  const kept = []
  for (const group of chainGroups) {
    if (skip>=group.entries.length) { skip-=group.entries.length; continue }
    if (skip) { group.entries=group.entries.slice(skip); skip=0 }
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
