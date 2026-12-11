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

export const AXIS_LABELS = { time: '时间', qa: '问答', followup: '追问', topic: '主题' }
export const DEPTH_LABELS = { map: '地图', index: '索引', argument: '论证', genesis: '发生' }

const STATUS_LABELS = {
  proposed: '待确认',
  confirmed: '已理解',
  rejected: '不理解',
  superseded: '已取代',
  open: '未决',
  unanswered: '未答',
}

function text(value) {
  return String(value ?? '').trim()
}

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

function pad(value) {
  return String(value).padStart(2, '0')
}

function dayKey(at) {
  const date = new Date(Number(at) || 0)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function clock(at) {
  const date = new Date(Number(at) || 0)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function stamp(at) {
  return `${dayKey(at)} ${clock(at)}`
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
 * @param {{axis?: string, depth?: string, domain?: string, sessionId?: string, k?: number, now?: number}} options
 */
export function buildView(rows, options = {}) {
  const axis = VIEW_AXES.includes(options.axis) ? options.axis : 'qa'
  const depth = VIEW_DEPTHS.includes(options.depth) ? options.depth : 'index'
  const domain = text(options.domain)
  const sessionId = text(options.sessionId)
  const setId = text(options.setId)
  const k = Number.isFinite(Number(options.k)) ? Math.max(1, Math.min(200, Math.floor(Number(options.k)))) : 60
  const now = Number(options.now) || Date.now()

  const sessions = new Map()
  for (const row of rows.sessions ?? []) sessions.set(String(row.id), row)

  // 追问边可以指向上一问或上一答；指到答时，先翻回它答的那一问。
  const answerToQuestion = new Map()
  for (const row of rows.answers ?? []) {
    if (text(row.questionId) !== '') answerToQuestion.set(String(row.id), String(row.questionId))
  }
  const setQuestions = setId === ''
    ? null
    : new Set((rows.setItems ?? []).filter((item) => String(item.setId) === setId).map((item) => String(item.questionId)))

  let questions = (rows.questions ?? []).map((row) => ({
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
  if (sessionId !== '') questions = questions.filter((question) => question.sessionId === sessionId)
  if (domain !== '') questions = questions.filter((question) => question.domains.includes(domain))
  if (setQuestions !== null) questions = questions.filter((question) => setQuestions.has(question.id))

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
    return {
      id: String(row.id),
      at: Number(row.at) || 0,
      status: text(row.status) || 'proposed',
      openText: text(row.openText),
      connection: text(row.connection),
      result: text(row.result),
      question: questionOf(row),
      quote: text(row.quote),
      object: text(row.object),
      objectType: text(row.objectType),
      intent: text(row.intent),
      domains: domainsOf(row),
      sessionId: String(row.sessionId),
      sessionTopic: text(session.topic),
      messageId: text(row.messageId),
      questionId: text(row.questionId),
      answerId: text(row.answerId),
      grounds: groundsByLine.get(String(row.id)) ?? [],
      links: linksByLine.get(String(row.id)) ?? [],
    }
  })

  // 被取代的线不再进入视图；它的历史仍在库里，用 inquiry_read 看。
  all = all.filter((line) => line.status !== 'superseded')
  if (sessionId !== '') all = all.filter((line) => line.sessionId === sessionId)
  if (domain !== '') all = all.filter((line) => line.domains.includes(domain))
  if (setQuestions !== null) all = all.filter((line) => line.questionId !== '' && setQuestions.has(line.questionId))

  const lineById = new Map(all.map((line) => [line.id, line]))
  const lineByQuestion = new Map()
  for (const line of all) if (line.questionId !== '') lineByQuestion.set(line.questionId, line)

  const counts = {
    sessions: new Set(all.map((line) => line.sessionId)).size,
    lines: all.length,
    questions: new Set(all.map((line) => line.questionId || line.id)).size,
    questionEvents: questions.length,
    chains: 0,
    unanswered: questions.filter((question) => !lineByQuestion.has(question.id)).length,
    grounds: new Set(all.flatMap((line) => line.grounds.map((ground) => ground.id))).size,
    openQuestions: all.filter((line) => line.questionId === '' && line.status === 'proposed').length,
    openItems: all.filter((line) => line.openText !== '').length,
    confirmed: all.filter((line) => line.status === 'confirmed').length,
    rejected: all.filter((line) => line.status === 'rejected').length,
  }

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

  let groups = []
  if (depth === 'map') {
    const byDomain = new Map()
    for (const line of all) {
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
      scope: { domain, sessionId, setId },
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
        lines: all.filter((line) => line.sessionId === String(row.id)).length,
      })).filter((row) => row.lines > 0),
    }
  }

  // 追问轴读的是疑问之间的 follows 边，不是按 object 聚合（0.7.0 的「追问」名不副实）。
  if (axis === 'followup') {
    const byId = new Map(questions.map((question) => [question.id, question]))
    const parentOf = (question) => {
      if (question.follows === '') return ''
      if (byId.has(question.follows)) return question.follows
      const viaAnswer = answerToQuestion.get(question.follows)
      return viaAnswer !== undefined && byId.has(viaAnswer) ? viaAnswer : ''
    }
    const children = new Map()
    const roots = []
    for (const question of questions) {
      const parent = parentOf(question)
      if (parent === '' || parent === question.id) {
        roots.push(question)
        continue
      }
      if (!children.has(parent)) children.set(parent, [])
      children.get(parent).push(question)
    }
    const entryOf = (question, level) => {
      const line = lineByQuestion.get(question.id) ?? null
      return {
        id: question.id,
        kind: 'question',
        at: question.at,
        date: dayKey(question.at),
        time: clock(question.at),
        sessionId: question.sessionId,
        sessionTopic: text(sessions.get(question.sessionId)?.topic),
        object: question.object,
        question: question.question || question.object || '（这条疑问没写正文）',
        result: line ? resultOf(line) : '',
        status: line ? line.status : 'unanswered',
        lineId: line ? line.id : '',
        level,
        follows: question.follows,
        sourceKind: question.sourceKind,
        needsReview: question.needsReview,
        domains: question.domains,
        connection: line ? line.connection : '',
        grounds: line ? line.grounds : [],
        open: line ? line.openText : '',
        quote: question.quote,
        intent: question.intent,
        objectType: question.objectType,
        answerId: line ? line.answerId : '',
        messageId: line ? line.messageId : '',
        links: [],
      }
    }
    const seen = new Set()
    const chainGroups = []
    const walk = (question, level, out) => {
      if (seen.has(question.id) || out.length >= k) return
      seen.add(question.id)
      out.push(entryOf(question, level))
      for (const child of (children.get(question.id) ?? []).sort((a, b) => a.at - b.at)) {
        walk(child, level + 1, out)
      }
    }
    for (const root of roots.sort((a, b) => b.at - a.at)) {
      if (seen.has(root.id)) continue
      const entries = []
      walk(root, 0, entries)
      if (entries.length === 0) continue
      chainGroups.push({
        key: root.id,
        title: root.question || root.object || '（未写疑问）',
        subtitle: entries.length > 1 ? `${entries.length} 问` : (root.follows === '' ? '未标追问' : ''),
        at: entries[entries.length - 1].at,
        entries,
      })
    }
    // 环、或指向库外的边：这些疑问上面的遍历走不到，各自成组，不丢。
    for (const question of questions) {
      if (seen.has(question.id)) continue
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
    let truncated = false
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
      scope: { domain, sessionId, setId },
      counts,
      groups: kept,
      entries: kept.flatMap((group) => group.entries),
      truncated,
      sets: setList(rows),
      sessions: [],
    }
  }

  const sorted = [...all].sort((a, b) => b.at - a.at)
  const byKey = new Map()
  const push = (key, title, line, extra = {}) => {
    if (!byKey.has(key)) byKey.set(key, { key, title, ...extra, lines: [] })
    byKey.get(key).lines.push(line)
  }

  if (axis === 'time') {
    for (const line of sorted) push(dayKey(line.at), dayKey(line.at), line)
  } else if (axis === 'qa') {
    for (const line of sorted) {
      const key = line.answerId || line.id
      const title = `${clock(line.at)} · ${line.sessionTopic || '未标主题'}`
      push(key, title, line, { subtitle: line.object })
    }
  } else {
    for (const line of sorted) {
      const key = line.domains[0] || '未标领域'
      push(key, key, line)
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
    if (group.lines.length > room) {
      group.lines = group.lines.slice(0, room)
      truncated = true
    }
    used += group.lines.length
    group.entries = group.lines.map(entry)
    delete group.lines
  }

  groups = [...byKey.values()]
  return {
    axis,
    depth,
    generatedAt: now,
    scope: { domain, sessionId, setId },
    counts,
    groups,
    entries: groups.flatMap((group) => group.entries),
    truncated,
    sets: setList(rows),
    sessions: [],
  }
}

/**
 * 参考渲染：Markdown。它不是唯一的查看器，只是第一套可替换的参考实现。
 * 换查看器时保持 buildView 的输出不变即可。
 */
export function renderView(view) {
  const lines = []
  lines.push(view.depth === 'map'
    ? `问学 · ${DEPTH_LABELS[view.depth]}`
    : `问学 · ${AXIS_LABELS[view.axis]} · ${DEPTH_LABELS[view.depth]}`)
  const scope = []
  if (view.scope.domain !== '') scope.push(`领域：${view.scope.domain}`)
  if (view.scope.sessionId !== '') scope.push(`会话：${view.scope.sessionId}`)
  if (view.scope.setId !== undefined && view.scope.setId !== '') scope.push(`问题集：${view.scope.setId}`)
  lines.push(`范围：${scope.length > 0 ? scope.join('｜') : '全部会话与领域'}`)
  lines.push(
    `计数：会话 ${view.counts.sessions} · 线 ${view.counts.lines} · 根据 ${view.counts.grounds}`
    + ` · 待确认 ${view.counts.lines - view.counts.confirmed - view.counts.rejected}`
    + ` · 已理解 ${view.counts.confirmed} · 不理解 ${view.counts.rejected}`
    + ` · 未决项 ${view.counts.openItems}`
    + ` · 疑问 ${view.counts.questionEvents ?? 0} · 未答 ${view.counts.unanswered ?? 0}`
    + (view.axis === 'followup' ? ` · 链 ${view.counts.chains ?? 0}` : ''),
  )
  lines.push(`生成：${stamp(view.generatedAt)}`)

  if (view.depth === 'map') {
    lines.push('', '## 领域')
    if (view.groups.length === 0) lines.push('- （还没有理解线）')
    for (const group of view.groups) {
      lines.push(`- ${group.label}：${group.count} 条 · ${group.sessions} 个会话 · ${group.objects.length > 0 ? group.objects.join('、') : '未标对象'}`)
    }
    if (view.sessions.length > 0) {
      lines.push('', '## 会话')
      for (const session of view.sessions) {
        lines.push(`- ${session.topic || '未标主题'}（${session.id.slice(0, 14)}）：${session.lines} 条 · 最后 ${stamp(session.lastAt)}`)
      }
    }
    return lines.join('\n')
  }

  if (view.axis === 'followup') {
    lines.push('', '## 追问链')
    if (view.groups.length === 0) lines.push('- （这个范围里还没有疑问）')
    for (const group of view.groups) {
      lines.push('', `### ${group.title}${group.subtitle ? ` · ${group.subtitle}` : ''}`)
      for (const item of group.entries) {
        const indent = '  '.repeat(item.level ?? 0)
        lines.push(`${indent}- 问：${item.question}`)
        lines.push(`${indent}  果：${item.result || '（还没写结果）'}`)
        if (view.depth !== 'index') {
          if (item.connection !== '') lines.push(`${indent}  连：${item.connection}`)
          for (const ground of item.grounds ?? []) {
            lines.push(`${indent}  据：[${ground.kind}] ${ground.content}${ground.source ? `（${ground.source}）` : ''}`)
          }
          if (item.open !== '') lines.push(`${indent}  未决：${item.open}`)
        }
        if (view.depth === 'genesis') {
          if (item.quote !== '') lines.push(`${indent}  原话：${item.quote}`)
          lines.push(`${indent}  追问边：${item.follows || '（未标）'}｜id：${item.id}｜line ${item.lineId || '（无）'}`)
        }
        if (item.needsReview) lines.push(`${indent}  ! 待复核：这条疑问可能是从陈述里提炼的`)
        lines.push(`${indent}  态：${STATUS_LABELS[item.status] ?? item.status}`)
      }
    }
    if (view.truncated) lines.push('', `（已截断：只显示前 ${view.entries.length} 条）`)
    return lines.join('\n')
  }

  for (const group of view.groups) {
    lines.push('', `## ${group.title}${group.subtitle ? ` · ${group.subtitle}` : ''}`)
    for (const item of group.entries) {
      const head = view.axis === 'time'
        ? `${item.time} · ${item.sessionTopic || '未标主题'} · ${item.object || '未标对象'}`
        : (item.object || item.question)
      lines.push(`- ${head}`)
      lines.push(`  问：${item.question}`)
      if (view.depth !== 'genesis' || item.result !== '') lines.push(`  果：${item.result || '（还没写结果）'}`)
      if (view.depth !== 'index') {
        if (item.connection !== '') lines.push(`  连：${item.connection}`)
        if (item.grounds.length > 0) {
          lines.push('  据：')
          for (const ground of item.grounds) {
            lines.push(`  - [${ground.kind}] ${ground.content}${ground.source ? `（${ground.source}）` : ''}`)
          }
        }
        if (item.open !== '') lines.push(`  未决：${item.open}`)
      }
      if (view.depth === 'genesis') {
        if (item.quote !== '') lines.push(`  原话：${item.quote}`)
        if (item.intent !== '') lines.push(`  意向：${item.intent}`)
        if (item.objectType !== '') lines.push(`  类型：${item.objectType}`)
        if (item.domains.length > 0) lines.push(`  领域：${item.domains.join('、')}`)
        for (const link of item.links) {
          lines.push(`  关系：${link.kind} → ${link.toQuestion || link.toLine}${link.note ? `（${link.note}）` : ''}`)
        }
        lines.push(`  id：line ${item.id}｜answer ${item.answerId}｜message ${item.messageId || '（未绑定）'}`)
      }
      lines.push(`  态：${STATUS_LABELS[item.status] ?? item.status}`)
    }
  }
  if (view.groups.length === 0) lines.push('', '- （这个范围里还没有理解线）')
  if (view.truncated) lines.push('', `（已截断：只显示前 ${view.entries.length} 条）`)
  return lines.join('\n')
}
