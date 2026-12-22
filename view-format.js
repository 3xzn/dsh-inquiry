import { tr, fmt } from './language.js'
export const AXIS_LABELS = { get time() { return tr('时间', "Time") }, get qa() { return tr('问答', "Q&A") }, get followup() { return tr('追问', "Follow-ups") }, get topic() { return tr('主题', "Topic") } }
export const DEPTH_LABELS = { get map() { return tr('地图', "Map") }, get index() { return tr('索引', "Index") }, get argument() { return tr('论证', "Argument") }, get genesis() { return tr('发生', "Origins") } }

const STATUS_LABELS = {
  get proposed() { return tr('待确认', "Unconfirmed") },
  get confirmed() { return tr('已理解', "Understood") },
  get rejected() { return tr('不理解', "Not understood") },
  get superseded() { return tr('已取代', "Superseded") },
  get open() { return tr('未决', "Open") },
  get unanswered() { return tr('未答', "Unanswered") },
  get answerOnly() { return tr('已答，未建线', "Answer only") },
}

// 疑问的来源：他的发问 / 从陈述里提炼的推测 / 老数据（历史来源未标）。
// 后两种在所有档位里都要带标识，不能和「他真的问过」混在一起。
const SOURCE_KIND_LABELS = {
  get he_asked() { return tr('他的发问', "Asked by the learner") },
  get reconstructed() { return tr('推测（从陈述里提炼）', "Inferred from a statement") },
  get unknown() { return tr('历史来源（老数据未标）', "Source unknown (older record)") },
}

// 根据被修订后的状态：active 仍有效，refuted 被反驳，superseded 被新根据取代。
const GROUND_STATUS_LABELS = {
  get active() { return tr('有效', "Active") },
  get refuted() { return tr('已被反驳', "Refuted") },
  get superseded() { return tr('已被取代', "Superseded") },
}

export function text(value) {
  return String(value ?? '').trim()
}

function sourceKindText(value) {
  const key = text(value) || 'unknown'
  return `${SOURCE_KIND_LABELS[key] ?? key}（${key}）`
}

function groundStatusText(value) {
  const key = text(value) || 'active'
  return `${GROUND_STATUS_LABELS[key] ?? key}（${key}）`
}

function statusText(value) {
  const label = STATUS_LABELS[value] ?? value
  // confirmed / rejected 只由他的反馈确认触发，是自述，不是外部评测。
  return value === 'confirmed' || value === 'rejected' ? fmt("{}（反馈确认，自述）", "{} (self-reported)", label) : label
}

function pad(value) {
  return String(value).padStart(2, '0')
}

export function dayKey(at) {
  const date = new Date(Number(at) || 0)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function clock(at) {
  const date = new Date(Number(at) || 0)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function stamp(at) {
  return `${dayKey(at)} ${clock(at)}`
}

/**
 * 参考渲染：Markdown。它不是唯一的查看器，只是第一套可替换的参考实现。
 * 换查看器时保持 buildView 的输出不变即可。
 */
export function renderView(view) {
  const lines = []
  lines.push(view.depth === 'map'
    ? fmt("问学 · {}", "Inquiry · {}", DEPTH_LABELS[view.depth])
    : fmt("问学 · {} · {}", "Inquiry · {} · {}", AXIS_LABELS[view.axis], DEPTH_LABELS[view.depth]))
  const scope = []
  if (view.scope.domain !== '') scope.push(fmt("领域：{}", "Domain: {}", view.scope.domain))
  if (view.scope.sessionId !== '') scope.push(fmt("会话：{}", "Session: {}", view.scope.sessionId))
  if (view.scope.setId !== undefined && view.scope.setId !== '') scope.push(fmt("问题集：{}", "Question set: {}", view.scope.setId))
  if (view.scope.query) scope.push(tr('检索：', "Search: ")+view.scope.query)
  if (view.scope.object !== undefined && view.scope.object !== '') scope.push(fmt("对象：{}", "Object: {}", view.scope.object))
  if (view.scope.filter === 'pending') scope.push(tr('只看待处理（pending）', "To revisit only"))
  lines.push(fmt("范围：{}", "Scope: {}", scope.length > 0 ? scope.join(tr('｜', ' / ')) : tr('全部会话与领域', "All sessions and domains")))
  lines.push(
    fmt("计数：会话 {} · 线 {} · 根据 {}", "Sessions {} · Lines {} · Grounds {}", view.counts.sessions, view.counts.lines, view.counts.grounds)
    + fmt(" · 待确认 {}", " · Unconfirmed {}", view.counts.lines - view.counts.confirmed - view.counts.rejected)
    + fmt(" · 已理解 {} · 不理解 {}", " · Understood {} · Unclear {}", view.counts.confirmed, view.counts.rejected)
    + fmt(" · 未决项 {}", " · Open issues {}", view.counts.openItems)
    + fmt(" · 疑问 {} · 未答 {}", " · Questions {} · Unanswered {}", view.counts.questionEvents ?? 0, view.counts.unanswered ?? 0)
    + (view.axis === 'followup' ? fmt(" · 链 {}", " · Chains {}", view.counts.chains ?? 0) : ''),
  )
  lines.push(fmt("生成：{}", "Generated {}", stamp(view.generatedAt)))
  lines.push(tr('口径：已理解 / 不理解 来自他的反馈确认，是自述，不是外部评测。', "Understanding reflects the learner’s feedback. It has not been independently assessed."))

  if (view.depth === 'map') {
    lines.push('', tr('## 领域', "## Domains"))
    if (view.groups.length === 0) lines.push(tr('- （还没有理解线）', "- (No lines yet)"))
    for (const group of view.groups) {
      lines.push(fmt("- {}：{} 条线 · 未答 {} · 仅回答 {} · {} 个会话 · {}", "- {} · Lines {} · Unanswered {} · Answer only {} · Sessions {} · {}", group.label, group.count, group.unanswered, group.answerOnly, group.sessions, group.objects.length > 0 ? group.objects.join(tr('、', ', ')) : tr('未标对象', "No object")))
    }
    if (view.sessions.length > 0) {
      lines.push('', tr('## 会话', "## Sessions"))
      for (const session of view.sessions) {
        lines.push(fmt("- {}（{}）：{} 条线 · 未答 {} · 仅回答 {} · 最后 {}", "- {} ({}) · Lines {} · Unanswered {} · Answer only {} · Last active {}", session.topic || tr('未标主题', "Untagged"), session.id.slice(0, 14), session.lines, session.unanswered, session.answerOnly, stamp(session.lastAt)))
      }
    }
    return lines.join('\n')
  }

  if (view.axis === 'followup') {
    lines.push('', tr('## 追问链', "## Follow-up chains"))
    if (view.groups.length === 0) lines.push(tr('- （这个范围里还没有疑问）', "- (No questions in this selection)"))
    const pushItem = (item, indent, tag) => {
      lines.push(fmt("{}- {}记录：{}", "{}- {}Record: {}", indent, tag, item.question))
      const pad = `${indent}  `
      lines.push(fmt("{}果：{}", "{}Result: {}", pad, item.result || tr('（还没写结果）', "(No result recorded)")))
      if (view.depth !== 'index') {
        if (item.connection !== '') lines.push(fmt("{}连：{}", "{}Reasoning: {}", pad, item.connection))
        for (const ground of item.grounds ?? []) {
          lines.push(fmt("{}据：[{}｜{}] {}{}", "{}Ground: [{} · {}] {}{}", pad, ground.kind, groundStatusText(ground.status), ground.content, ground.source ? `（${ground.source}）` : ''))
        }
        if (item.open !== '') lines.push(fmt("{}未决：{}", "{}Open: {}", pad, item.open))
      }
      if (view.depth === 'genesis') {
        if (item.quote !== '') lines.push(fmt("{}原话：{}", "{}Original: {}", pad, item.quote))
        if (item.intent) lines.push(fmt("{}意向：{}", "{}Intent: {}", pad, item.intent))
        if (item.objectType) lines.push(fmt("{}对象类型：{}", "{}Object type: {}", pad, item.objectType))
        if (item.situation) lines.push(fmt("{}尝试与提示：{}", "{}Attempts and hints: {}", pad, item.situation))
        if (item.response) lines.push(fmt("{}反应记录：{}", "{}Response: {}", pad, item.response))
        lines.push(fmt("{}追问边：{}｜id：{}｜line {}", "{}Follows: {} · ID: {} · Line {}", pad, item.follows || tr('（未标）', "(Unspecified)"), item.id, item.lineId || tr('（无）', "(None)")))
      }
      if (item.needsReview) lines.push(fmt("{}! 待复核：这条疑问可能是从陈述里提炼的", "{}! Verify this question. It may be inferred from a statement.", pad))
      lines.push(fmt("{}来源：{}", "{}Source: {}", pad, sourceKindText(item.sourceKind)))
      lines.push(fmt("{}态：{}", "{}Status: {}", pad, statusText(item.status)))
    }
    for (const group of view.groups) {
      lines.push('', `### ${group.title}${group.subtitle ? ` · ${group.subtitle}` : ''}`)
      for (const item of group.entries) {
        const indent = '  '.repeat(item.level ?? 0)
        pushItem(item, indent, '')
        for (const alt of item.alternatives ?? []) {
          pushItem(alt, `${indent}  `, fmt("附线（line {}）", "Alternative (line {})", alt.lineId || tr('（无）', "(None)")))
        }
        if (item.followsAmbiguous) {
          const candidates = item.followsCandidates ?? []
          lines.push(fmt("{}  歧义：追问边 {} 对应的回答挂着 {} 条疑问（{}）；不猜父问", "{}  Ambiguous link {} points to a reply with {} questions ({}). No parent assumed.", indent, item.follows, candidates.length, candidates.join(tr('、', ', ')) || tr('无', "None")))
        }
      }
    }
    if (view.truncated) lines.push('', fmt("（已截断：只显示前 {} 条）", "(Truncated to {} entries)", view.entries.length))
    return lines.join('\n')
  }

  for (const group of view.groups) {
    lines.push('', `## ${group.title}${group.subtitle ? ` · ${group.subtitle}` : ''}`)
    for (const item of group.entries) {
      const head = view.axis === 'time'
        ? `${item.time} · ${item.sessionTopic || tr('未标主题', "Untagged")} · ${item.object || tr('未标对象', "No object")}`
        : (item.object || item.question)
      lines.push(`- ${head}`)
      lines.push(fmt("  记录：{}", "  Record: {}", item.question))
      lines.push(fmt("  来源：{}", "  Source: {}", sourceKindText(item.sourceKind)))
      if (view.depth !== 'genesis' || item.result !== '') lines.push(fmt("  果：{}", "  Result: {}", item.result || tr('（还没写结果）', "(No result recorded)")))
      if (view.depth !== 'index') {
        if (item.connection !== '') lines.push(fmt("  连：{}", "  Reasoning: {}", item.connection))
        if (item.grounds.length > 0) {
          lines.push(tr('  据：', "  Grounds: "))
          for (const ground of item.grounds) {
            lines.push(`  - [${ground.kind}｜${groundStatusText(ground.status)}] ${ground.content}${ground.source ? `（${ground.source}）` : ''}`)
          }
        }
        if (item.open !== '') lines.push(fmt("  未决：{}", "  Open: {}", item.open))
      }
      if (view.depth === 'genesis') {
        if (item.quote !== '') lines.push(fmt("  原话：{}", "  Original: {}", item.quote))
        if (item.situation) lines.push(fmt("  尝试与提示：{}", "  Attempts and hints: {}", item.situation))
        if (item.response) lines.push(fmt("  反应记录：{}", "  Response: {}", item.response))
        if (item.intent !== '') lines.push(fmt("  意向：{}", "  Intent: {}", item.intent))
        if (item.objectType !== '') lines.push(fmt("  类型：{}", "  Type: {}", item.objectType))
        if (item.domains.length > 0) lines.push(fmt("  领域：{}", "  Domains: {}", item.domains.join(tr('、', ', '))))
        for (const link of item.links) {
          lines.push(fmt("  关系：{} → {}{}", "  Relation: {} → {}{}", link.kind, link.toQuestion || link.toLine, link.note ? `（${link.note}）` : ''))
        }
        if (item.kind === 'question') {
          lines.push(`  id：question ${item.id}｜line ${item.lineId || tr('（无）', "(None)")}｜answer ${item.answerId || tr('（无）', "(None)")}`)
        } else {
          lines.push(`  id：line ${item.id}｜answer ${item.answerId}｜message ${item.messageId || tr('（未绑定）', "(Unlinked)")}`)
        }
      }
      lines.push(fmt("  态：{}", "  Status: {}", statusText(item.status)))
    }
  }
  if (view.groups.length === 0) lines.push('', tr('- （这个范围里还没有理解线）', "- (No lines of understanding in this selection)"))
  if (view.truncated) lines.push('', fmt("（已截断：只显示前 {} 条）", "(Truncated to {} entries)", view.entries.length))
  return lines.join('\n')
}
