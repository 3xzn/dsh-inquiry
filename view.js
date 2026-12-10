/**
 * dsh-inquiry / view.js — 使用层的视图模型（0.7.0 第一刀）。
 *
 * 决定来源（2026-12-09 台账）：
 *   PD-0153=C  视图模型 + 可替换的参考查看器；核心不定界面，只定数据形状。
 *   PD-0154=A  单轴四档：地图 → 索引 → 论证 → 发生。
 *   PD-0157=C  时间 / 问答 / 追问 / 主题 四条主轴都要，选哪条由调用者给。
 *   PD-0155=D  标签只当索引；问题集是「选中的一组」，不是新的层级（本文件先只做索引）。
 *   PD-0159=A  笔记化的正本是 artifacts 里的 Markdown，可重建、带来源与生成时间。
 *
 * 本文件是纯函数：吃 memory.viewRows() 的原始行，吐 view-model 与它的参考渲染。
 * 换查看器只换 renderView，不动 buildView；别的插件可以只拿 view-model 自己画。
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
  const k = Number.isFinite(Number(options.k)) ? Math.max(1, Math.min(200, Math.floor(Number(options.k)))) : 60
  const now = Number(options.now) || Date.now()

  const sessions = new Map()
  for (const row of rows.sessions ?? []) sessions.set(String(row.id), row)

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

  const lineById = new Map(all.map((line) => [line.id, line]))

  const counts = {
    sessions: new Set(all.map((line) => line.sessionId)).size,
    lines: all.length,
    questions: new Set(all.map((line) => line.questionId || line.id)).size,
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
      scope: { domain, sessionId },
      counts,
      groups,
      entries: [],
      truncated: false,
      sessions: [...sessions.values()].map((row) => ({
        id: String(row.id),
        topic: text(row.topic),
        workspace: text(row.workspace),
        lastAt: Number(row.updatedAt) || 0,
        lines: all.filter((line) => line.sessionId === String(row.id)).length,
      })).filter((row) => row.lines > 0),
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
  } else if (axis === 'followup') {
    for (const line of [...all].sort((a, b) => a.at - b.at)) {
      const key = line.object || line.questionId || line.id
      push(key, line.object || '未标对象', line, { subtitle: line.sessionTopic })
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
    scope: { domain, sessionId },
    counts,
    groups,
    entries: groups.flatMap((group) => group.entries),
    truncated,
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
  lines.push(`范围：${scope.length > 0 ? scope.join('｜') : '全部会话与领域'}`)
  lines.push(
    `计数：会话 ${view.counts.sessions} · 线 ${view.counts.lines} · 根据 ${view.counts.grounds}`
    + ` · 待确认 ${view.counts.lines - view.counts.confirmed - view.counts.rejected}`
    + ` · 已理解 ${view.counts.confirmed} · 不理解 ${view.counts.rejected}`
    + ` · 未决项 ${view.counts.openItems}`,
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
