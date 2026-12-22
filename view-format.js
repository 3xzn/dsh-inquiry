export const AXIS_LABELS = { time: '时间', qa: '问答', followup: '追问', topic: '主题' }
export const DEPTH_LABELS = { map: '地图', index: '索引', argument: '论证', genesis: '发生' }

const STATUS_LABELS = {
  proposed: '待确认',
  confirmed: '已理解',
  rejected: '不理解',
  superseded: '已取代',
  open: '未决',
  unanswered: '未答',
  answerOnly: '已答，未建线',
}

// 疑问的来源：他的发问 / 从陈述里提炼的推测 / 老数据（历史来源未标）。
// 后两种在所有档位里都要带标识，不能和「他真的问过」混在一起。
const SOURCE_KIND_LABELS = {
  he_asked: '他的发问',
  reconstructed: '推测（从陈述里提炼）',
  unknown: '历史来源（老数据未标）',
}

// 根据被修订后的状态：active 仍有效，refuted 被反驳，superseded 被新根据取代。
const GROUND_STATUS_LABELS = {
  active: '有效',
  refuted: '已被反驳',
  superseded: '已被取代',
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
  return value === 'confirmed' || value === 'rejected' ? `${label}（反馈确认，自述）` : label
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
    ? `问学 · ${DEPTH_LABELS[view.depth]}`
    : `问学 · ${AXIS_LABELS[view.axis]} · ${DEPTH_LABELS[view.depth]}`)
  const scope = []
  if (view.scope.domain !== '') scope.push(`领域：${view.scope.domain}`)
  if (view.scope.sessionId !== '') scope.push(`会话：${view.scope.sessionId}`)
  if (view.scope.setId !== undefined && view.scope.setId !== '') scope.push(`问题集：${view.scope.setId}`)
  if (view.scope.query) scope.push('检索：'+view.scope.query)
  if (view.scope.object !== undefined && view.scope.object !== '') scope.push(`对象：${view.scope.object}`)
  if (view.scope.filter === 'pending') scope.push('只看待处理（pending）')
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
  lines.push('口径：已理解 / 不理解 来自他的反馈确认，是自述，不是外部评测。')

  if (view.depth === 'map') {
    lines.push('', '## 领域')
    if (view.groups.length === 0) lines.push('- （还没有理解线）')
    for (const group of view.groups) {
      lines.push(`- ${group.label}：${group.count} 条线 · 未答 ${group.unanswered} · 仅回答 ${group.answerOnly} · ${group.sessions} 个会话 · ${group.objects.length > 0 ? group.objects.join('、') : '未标对象'}`)
    }
    if (view.sessions.length > 0) {
      lines.push('', '## 会话')
      for (const session of view.sessions) {
        lines.push(`- ${session.topic || '未标主题'}（${session.id.slice(0, 14)}）：${session.lines} 条线 · 未答 ${session.unanswered} · 仅回答 ${session.answerOnly} · 最后 ${stamp(session.lastAt)}`)
      }
    }
    return lines.join('\n')
  }

  if (view.axis === 'followup') {
    lines.push('', '## 追问链')
    if (view.groups.length === 0) lines.push('- （这个范围里还没有疑问）')
    const pushItem = (item, indent, tag) => {
      lines.push(`${indent}- ${tag}记录：${item.question}`)
      const pad = `${indent}  `
      lines.push(`${pad}果：${item.result || '（还没写结果）'}`)
      if (view.depth !== 'index') {
        if (item.connection !== '') lines.push(`${pad}连：${item.connection}`)
        for (const ground of item.grounds ?? []) {
          lines.push(`${pad}据：[${ground.kind}｜${groundStatusText(ground.status)}] ${ground.content}${ground.source ? `（${ground.source}）` : ''}`)
        }
        if (item.open !== '') lines.push(`${pad}未决：${item.open}`)
      }
      if (view.depth === 'genesis') {
        if (item.quote !== '') lines.push(`${pad}原话：${item.quote}`)
        if (item.intent) lines.push(`${pad}意向：${item.intent}`)
        if (item.objectType) lines.push(`${pad}对象类型：${item.objectType}`)
        if (item.situation) lines.push(`${pad}尝试与提示：${item.situation}`)
        if (item.response) lines.push(`${pad}反应记录：${item.response}`)
        lines.push(`${pad}追问边：${item.follows || '（未标）'}｜id：${item.id}｜line ${item.lineId || '（无）'}`)
      }
      if (item.needsReview) lines.push(`${pad}! 待复核：这条疑问可能是从陈述里提炼的`)
      lines.push(`${pad}来源：${sourceKindText(item.sourceKind)}`)
      lines.push(`${pad}态：${statusText(item.status)}`)
    }
    for (const group of view.groups) {
      lines.push('', `### ${group.title}${group.subtitle ? ` · ${group.subtitle}` : ''}`)
      for (const item of group.entries) {
        const indent = '  '.repeat(item.level ?? 0)
        pushItem(item, indent, '')
        for (const alt of item.alternatives ?? []) {
          pushItem(alt, `${indent}  `, `附线（line ${alt.lineId || '（无）'}）`)
        }
        if (item.followsAmbiguous) {
          const candidates = item.followsCandidates ?? []
          lines.push(`${indent}  歧义：追问边 ${item.follows} 对应的回答挂着 ${candidates.length} 条疑问（${candidates.join('、') || '无'}）；不猜父问`)
        }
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
      lines.push(`  记录：${item.question}`)
      lines.push(`  来源：${sourceKindText(item.sourceKind)}`)
      if (view.depth !== 'genesis' || item.result !== '') lines.push(`  果：${item.result || '（还没写结果）'}`)
      if (view.depth !== 'index') {
        if (item.connection !== '') lines.push(`  连：${item.connection}`)
        if (item.grounds.length > 0) {
          lines.push('  据：')
          for (const ground of item.grounds) {
            lines.push(`  - [${ground.kind}｜${groundStatusText(ground.status)}] ${ground.content}${ground.source ? `（${ground.source}）` : ''}`)
          }
        }
        if (item.open !== '') lines.push(`  未决：${item.open}`)
      }
      if (view.depth === 'genesis') {
        if (item.quote !== '') lines.push(`  原话：${item.quote}`)
        if (item.situation) lines.push(`  尝试与提示：${item.situation}`)
        if (item.response) lines.push(`  反应记录：${item.response}`)
        if (item.intent !== '') lines.push(`  意向：${item.intent}`)
        if (item.objectType !== '') lines.push(`  类型：${item.objectType}`)
        if (item.domains.length > 0) lines.push(`  领域：${item.domains.join('、')}`)
        for (const link of item.links) {
          lines.push(`  关系：${link.kind} → ${link.toQuestion || link.toLine}${link.note ? `（${link.note}）` : ''}`)
        }
        if (item.kind === 'question') {
          lines.push(`  id：question ${item.id}｜line ${item.lineId || '（无）'}｜answer ${item.answerId || '（无）'}`)
        } else {
          lines.push(`  id：line ${item.id}｜answer ${item.answerId}｜message ${item.messageId || '（未绑定）'}`)
        }
      }
      lines.push(`  态：${statusText(item.status)}`)
    }
  }
  if (view.groups.length === 0) lines.push('', '- （这个范围里还没有理解线）')
  if (view.truncated) lines.push('', `（已截断：只显示前 ${view.entries.length} 条）`)
  return lines.join('\n')
}
