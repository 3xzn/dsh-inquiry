/**
 * dsh-inquiry / contract.js — 语言契约的确定性检查（纯函数，不依赖 DSH / SQLite）。
 *
 * 0.6.1 的口径是「软检查 / 只报事实」（PD-0160=B）：
 * - 标题含拉丁字母即过；全中文只记事实，不阻断。
 * - 行内代码只查看起来像标识符的片段，不查 `根据` 这样的中文术语。
 * - 英文句只在明显复述上一轮时记；不做 CJK 比例，不做 3/5 训话。
 *
 * 检查结果只描述文本里有什么，不评价「理解程度」，也不给通过率。
 */

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/
const LATIN = /[A-Za-z]/
const LATIN_WORD = /[A-Za-z][A-Za-z'’-]*/g
const HEADING = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/gm
const INLINE_CODE = /`([^`\n]+)`/g

function textOf(value) {
  return typeof value === 'string' ? value : ''
}

function stripFences(text) {
  return text.replace(/```[\s\S]*?```/g, '')
}

function stripInlineCode(text) {
  return text.replace(INLINE_CODE, ' ')
}

function normalize(text) {
  return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

function clip(text, max = 100) {
  const s = String(text ?? '')
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`
}

/** 行内代码里看起来像标识符的片段：含拉丁字母，或含数字且带标点；不查纯中文术语。 */
export function looksLikeIdentifier(span) {
  const value = textOf(span)
  if (value.trim() === '' || /\s/.test(value)) return false
  const hasLatin = LATIN.test(value)
  const hasDigit = /[0-9]/.test(value)
  const hasPunct = /[_./:-]/.test(value)
  return hasLatin || (hasDigit && hasPunct)
}

/**
 * 检查一条助手回复。
 *
 * @param {string} text 助手回复正文（Markdown）
 * @param {{previousText?: string}} [options] previousText 是上一条助手回复；没有就不检查英文复述
 * @returns {{rule: string, pass: number, detail: string}[]} 只返回有检查对象的规则
 */
export function checkReply(text, options = {}) {
  const source = textOf(text)
  const previous = textOf(options?.previousText)
  const checks = []
  if (source.trim() === '') return checks

  const withoutFences = stripFences(source)

  // 1) 标题：只检查含中文或拉丁字母的标题；全中文记事实，不阻断。
  const headings = []
  for (const match of withoutFences.matchAll(HEADING)) {
    const heading = stripInlineCode(match[2]).trim()
    if (heading === '') continue
    if (!CJK.test(heading) && !LATIN.test(heading)) continue
    headings.push(heading)
  }
  if (headings.length > 0) {
    const bad = headings.filter((heading) => CJK.test(heading) && !LATIN.test(heading))
    checks.push({
      rule: 'heading_latin',
      pass: bad.length === 0 ? 1 : 0,
      detail: bad.length === 0 ? '' : bad.slice(0, 3).map((heading) => `「${clip(heading, 60)}」`).join('、'),
    })
  }

  // 2) 行内代码里的标识符：中文术语（`根据`）不查；`foo_中文` 这类才记。
  const identifiers = []
  const badIdentifiers = []
  for (const match of withoutFences.matchAll(INLINE_CODE)) {
    const span = match[1]
    if (!looksLikeIdentifier(span)) continue
    identifiers.push(span)
    if (CJK.test(span)) badIdentifiers.push(span)
  }
  if (identifiers.length > 0) {
    checks.push({
      rule: 'terms_ascii',
      pass: badIdentifiers.length === 0 ? 1 : 0,
      detail: badIdentifiers.length === 0 ? '' : badIdentifiers.slice(0, 3).map((span) => `\`${clip(span, 60)}\``).join('、'),
    })
  }

  // 3) 英文复述：只看连续 ≥8 个拉丁词、且没有中文的句子；
  //    与上一轮逐字相同才记，避免把书名、引文、术语解释当成复述。
  if (previous.trim() !== '') {
    const body = withoutFences
      .replace(HEADING, ' ')
      .replace(/^>.*$/gm, ' ')
    const longEnglish = []
    for (const raw of body.split(/[.!?。！？]+|\n+/)) {
      const sentence = raw.trim()
      if (sentence === '' || CJK.test(sentence)) continue
      const words = sentence.match(LATIN_WORD)
      if (words === null || words.length < 8) continue
      if (sentence.length < 40) continue
      longEnglish.push(sentence)
    }
    if (longEnglish.length > 0) {
      const previousNormalized = normalize(previous)
      const repeated = longEnglish.filter((sentence) => previousNormalized.includes(normalize(sentence)))
      checks.push({
        rule: 'english_repeat',
        pass: repeated.length === 0 ? 1 : 0,
        detail: repeated.length === 0 ? '' : repeated.slice(0, 2).map((sentence) => `「${clip(sentence, 80)}」`).join('、'),
      })
    }
  }

  // 单独调用仍可用作纯文本诊断。预设只回放明确要求的条目。
  if (options.contract === undefined) return checks
  const clauses = textOf(options.contract).split(/[.。；;，,\n]/)
  const enabled = new Set()
  for (const clause of clauses) {
    // Recognize explicit requests only. Later corrections override earlier preferences.
    if (/\b(?:headings?|titles?)\b/i.test(clause)) {
      if (/\b(?:chinese|optional|need not|no|not|don't|don’t|avoid)\b/i.test(clause)) enabled.delete('heading_latin')
      else if (/\b(?:english|latin)\b/i.test(clause)) enabled.add('heading_latin')
    }
    if (/\b(?:identifiers?|inline code)\b/i.test(clause)) {
      if (/\b(?:optional|need not|not required|allow chinese|no ascii|don't require|don’t require|do not require)\b/i.test(clause)) enabled.delete('terms_ascii')
      else if (/\bascii\b/i.test(clause)) enabled.add('terms_ascii')
    }
    if (/\benglish\b/i.test(clause) && /\brepeat(?:ing)?\b/i.test(clause)) {
      if (/\b(?:avoid|never|do not|don't|don’t|stop)\b/i.test(clause)) enabled.add('english_repeat')
      else if (/\b(?:may|can|allowed)\b/i.test(clause)) enabled.delete('english_repeat')
    }
    if (/标题/.test(clause)) {
      if (/中文标题|标题.*中文|不.*英|无需.*英|别.*英/.test(clause)) enabled.delete('heading_latin')
      else if (/标题.{0,12}(英文|英语|拉丁)|英文标题/.test(clause)) enabled.add('heading_latin')
    }
    if (/标识符|行内代码/.test(clause)) {
      if (/不要.*英文|可以.*中文|无需.*英文/.test(clause)) enabled.delete('terms_ascii')
      else if (/ASCII|纯英文|用英文|不用中文|不要中文/i.test(clause)) enabled.add('terms_ascii')
    }
    if (/(不要|避免|禁止|不必|不再).*(英.*(复述|重复)|(复述|重复).*英)/.test(clause)) enabled.add('english_repeat')
  }
  return checks.filter(c => enabled.has(c.rule))
}

export const CONTRACT_RULES = ['heading_latin', 'terms_ascii', 'english_repeat']
