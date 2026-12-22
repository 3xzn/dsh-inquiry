import { hasDomain } from './topics.js'
import { tr, fmt } from './language.js'
// 回看时区分“未作表态”“自述不懂”“理由待复核”。同一问题的几条解释可并存。
export function provenance(kind) {
  if (kind === 'he_asked') return ''
  return kind === 'reconstructed' ? tr('【从陈述里提炼，待本人核对】', "[Inferred from a statement, awaiting verification] ") : tr('【来源未标】', "[Source unknown] ")
}

export function wantsRecall(text) {
  if (/(不|别|无需|不要|不用|先不)(再|用)?(接着|继续|回顾|引用|参考|接续)|重新开始|从头开始/.test(text)) return false
  if (/\b(?:start (?:over|(?:from )?scratch|fresh|anew)|fresh start|from the beginning|(?:do not|don't|don’t|never|no need to)\s+(?:resume|continue|recall|refer|use|revisit|pick up|look back))\b/i.test(text)) return false
  return /接着上|继续上|上次|上回|上节|接上|接续|之前.{0,16}(问题|没懂|没完|卡|没想通)|回到.{0,18}(问题|那步|上次)|待继续|还有哪些(疑问|问题)|\b(resume|last time|continue where|pick up where|where (?:we|i) left off|revisit|unfinished questions?|open questions?|previous session)\b/i.test(text)
}

export function createRecall(db, { toRow, truncate, iso, tokenize, scoreText }) {
  function collect(domain) {
    const questions = db.prepare("SELECT * FROM events WHERE kind='question' AND id NOT IN (SELECT supersedes FROM events WHERE supersedes<>'') ORDER BY at DESC, rowid DESC")
      .all().map(toRow).filter(q => !domain || hasDomain(q.domains, domain))
    const byId = new Map(questions.map(q => [q.id, q]))
    const answers = new Set(db.prepare("SELECT answer_to FROM events WHERE kind='answer' AND answer_to<>''")
      .all().map(a => a.answer_to))
    const lines = db.prepare(`
      SELECT u.*, a.response, a.situation, a.quote, a.session_id, a.message_id,
        EXISTS (SELECT 1 FROM understanding_grounds ug JOIN grounds g ON g.id=ug.ground_id
          WHERE ug.line_id=u.id AND g.status <> 'active') AS stale
      FROM understandings u JOIN events a ON a.id=u.answer_event_id
      WHERE u.status <> 'superseded' ORDER BY u.at DESC, u.rowid DESC
    `).all()
    const confirmed = new Set()
    const grouped = new Map()
    for (const line of lines) {
      if (!byId.has(line.question_id)) continue
      if (!grouped.has(line.question_id)) grouped.set(line.question_id, [])
      grouped.get(line.question_id).push(line)
      if (line.status === 'confirmed' && !line.stale) confirmed.add(line.question_id)
    }
    const reason = l => {
      if (l.status === 'rejected' && confirmed.has(l.question_id)) return ''
      if (l.stale) return tr('根据待复核', "Grounds need review")
      if (l.open || l.status === 'open') return tr('仍有疑问', "Open issues")
      if (l.status === 'rejected' && !confirmed.has(l.question_id)) return tr('本人标记不理解', "Marked unclear")
      if (l.status === 'proposed') return l.legacy ? tr('旧回答 · 未确认', "Older answer · Unconfirmed") : tr('新线 · 未确认', "New line · Unconfirmed")
      return ''
    }
    return { questions, grouped, answers, reason }
  }

  function openQuestions({ domain = '', k = 10 } = {}) {
    const { questions, grouped, answers, reason } = collect(domain)
    const groups = new Map([tr('本人标记不理解', "Marked unclear"),tr('仍有疑问', "Open issues"),tr('根据待复核', "Grounds need review"),tr('未答', "Unanswered"),tr('新线 · 未确认', "New line · Unconfirmed"),tr('旧回答 · 未确认', "Older answer · Unconfirmed"),tr('旧未决文本', "Legacy open items")]
      .map(title => [title, []]))
    const push = (group, row, content) => groups.get(group).push({
      id: row.id, at: row.at, text: `- [${iso(row.at)}] ${content}（id=${row.id}）`,
    })
    for (const q of questions) {
      const head = provenance(q.source_kind) + (q.object ? q.object + ' · ' : '') + truncate(q.question || q.quote, 180)
      const lines = grouped.get(q.id) ?? []
      if (!lines.length && !answers.has(q.id)) push(tr('未答', "Unanswered"), q, head)
      for (const line of lines) {
        const label = reason(line)
        if (label) push(label, line, [head, line.status, truncate(line.open || line.connection || line.result, 180)].join('｜'))
      }
    }
    for (const e of db.prepare("SELECT * FROM events WHERE kind <> 'question' AND open <> '' ORDER BY at DESC").all().map(toRow)) {
      if (!domain || hasDomain(e.domains, domain)) push(tr('旧未决文本', "Legacy open items"), e, truncate(e.open, 240))
    }
    const ids = [...groups.values()].flat().map(r => r.id)
    if (!ids.length) return { text: tr('没有未答的疑问。', "No outstanding questions."), ids }
    const text = [...groups].map(([name, rows]) => {
      const shown = rows.sort((a,b) => b.at - a.at).slice(0, Math.max(1,k))
      return [`【${name}】${rows.length}`, ...shown.map(r => r.text),
        ...(shown.length < rows.length ? [fmt("（只列前 {} 条）", "(First {} shown)", shown.length)] : [])].join('\n')
    }).join('\n\n')
    return { text, ids }
  }

  function resume(text, topic) {
    if (!wantsRecall(text)) return null
    const { questions, grouped, answers, reason } = collect(topic)
    const tokens = tokenize(text.replace(/继续|上次|接着|问题|之前|那个|上回|我们|\b(?:can|we|you|i|my|our|the|please|resume|continue|where|left|off|pick|up|last|time|from|revisit|questions?|session|previous)\b/gi,' '))
    const candidates = []
    for (const q of questions) {
      if (q.source_kind !== 'he_asked') continue
      const lines = grouped.get(q.id) ?? []
      const line = lines.find(l => reason(l) && l.status !== 'proposed') ??
        lines.find(l => l.status === 'confirmed') ?? lines[0]
      const label = line ? reason(line) || (line.status === 'confirmed' ? tr('本人曾确认', "Previously marked understood") : tr('已有回答', "Answer recorded")) :
        answers.has(q.id) ? tr('仅有回答记录', "Answer only") : tr('未答', "Unanswered")
      const score = scoreText(q,tokens,['object','question','quote','intent']) +
        (line ? scoreText(line,tokens,['open','connection','result','response','situation']) : 0)
      const pending = [tr('本人标记不理解', "Marked unclear"),tr('仍有疑问', "Open issues"),tr('根据待复核', "Grounds need review"),tr('未答', "Unanswered")].includes(label)
      candidates.push({ q, line, label, score, pending })
    }
    const selected = candidates.sort((a,b) => b.score - a.score || Number(b.pending) - Number(a.pending)
      || (b.line?.at ?? b.q.at) - (a.line?.at ?? a.q.at)).slice(0,3)
    if (!selected.length) return null
    const parts = selected.map(({q,line:l,label}) => [
      `- ${label} · ${truncate(q.object,60)} · ${truncate(q.question || q.quote,140)}（${q.id}）`,
      q.intent && tr('当时意向：', "Previous intent: ") + truncate(q.intent,80),
      l?.response && tr('当时反应记录：', "Recorded response: ") + truncate(l.response,120),
      l?.situation && tr('尝试与提示：', "Attempts and hints: ") + truncate(l.situation,120),
      l?.open && tr('未决：', "Open: ") + truncate(l.open,120),
      l && fmt("解释记录 {}：{}", "Explanation {}: {}", l.id, truncate(l.connection || l.result,120)),
    ].filter(Boolean).join('\n  '))
    return { text: tr('【接续候选】只作回忆线索。先核对所指，不推定独立掌握。\n', "[Possible starting points] Verify which one the learner means. Do not assume independent mastery.\n") + parts.join('\n'),
      ids: selected.flatMap(x => x.line ? [x.q.id,x.line.id] : [x.q.id]) }
  }
  return { openQuestions, resume }
}
