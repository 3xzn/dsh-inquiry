/**
 * dsh-inquiry / memory.js — v3
 *
 * 四张表：events（学习过程的事件）、portrait（画像）、methods（形式案例）、materials（资料）。
 * 只依赖 Node 内置模块，不 import 任何 DSH 包，可脱离宿主单独自检。
 *
 * v3 的原则：
 * - 事件是学习过程的痕迹：内容、形式、疑问、根据、结果、他的反应。
 * - 画像不是档案，是学习关系的具体规定：带情境、带证据、可纠正、不评分。
 * - 形式案例不是规则，是「内容＋形式＋条件＋结果」的案例。
 * - 库里不存路径、等级、进度、计划；这些由他或别的插件管。
 */

import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

export const RECORD_KINDS = ['event', 'portrait', 'method', 'material']
export const EVENT_KINDS = ['question', 'answer', 'observation', 'totalization', 'source']
export const PORTRAIT_KINDS = ['self', 'observation', 'boundary', 'goal', 'state', 'language']

const SCHEMA_VERSION = 3
const MAX_TEXT = 4000

export function dshHomeDir() {
  const v = process.env.DSH_HOME
  if (typeof v === 'string' && v.trim() !== '') return resolve(v.trim())
  return join(homedir(), '.dsh')
}

export function defaultHomeDir() {
  return join(dshHomeDir(), 'storages', 'dsh-inquiry')
}

export function defaultArtifactDir(homeDir = defaultHomeDir()) {
  return join(homeDir, 'artifacts')
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS events (
  id            TEXT PRIMARY KEY,
  at            INTEGER NOT NULL,
  workspace     TEXT NOT NULL DEFAULT '',
  session_id    TEXT NOT NULL DEFAULT '',
  kind          TEXT NOT NULL,
  object        TEXT NOT NULL DEFAULT '',
  object_type   TEXT NOT NULL DEFAULT '',
  domains       TEXT NOT NULL DEFAULT '[]',
  form          TEXT NOT NULL DEFAULT '',
  situation     TEXT NOT NULL DEFAULT '',
  question      TEXT NOT NULL DEFAULT '',
  grounds       TEXT NOT NULL DEFAULT '',
  connection    TEXT NOT NULL DEFAULT '',
  result        TEXT NOT NULL DEFAULT '',
  open          TEXT NOT NULL DEFAULT '',
  response      TEXT NOT NULL DEFAULT '',
  quote         TEXT NOT NULL DEFAULT '',
  answer_to     TEXT NOT NULL DEFAULT '',
  method_ref    TEXT NOT NULL DEFAULT '',
  portrait_refs TEXT NOT NULL DEFAULT '[]',
  links         TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_events_at     ON events(at);
CREATE INDEX IF NOT EXISTS idx_events_kind   ON events(kind);
CREATE INDEX IF NOT EXISTS idx_events_object ON events(object);
CREATE INDEX IF NOT EXISTS idx_events_answer ON events(answer_to);

CREATE TABLE IF NOT EXISTS portrait (
  id          TEXT PRIMARY KEY,
  at          INTEGER NOT NULL,
  kind        TEXT NOT NULL,
  topic       TEXT NOT NULL DEFAULT '',
  content     TEXT NOT NULL,
  evidence    TEXT NOT NULL DEFAULT '[]',
  supersedes  TEXT NOT NULL DEFAULT '',
  source      TEXT NOT NULL DEFAULT 'agent'
);
CREATE INDEX IF NOT EXISTS idx_portrait_kind ON portrait(kind);

CREATE TABLE IF NOT EXISTS methods (
  id          TEXT PRIMARY KEY,
  at          INTEGER NOT NULL,
  content     TEXT NOT NULL,
  form        TEXT NOT NULL,
  response    TEXT NOT NULL DEFAULT '',
  effect      TEXT NOT NULL DEFAULT '',
  conditions  TEXT NOT NULL DEFAULT '',
  domains     TEXT NOT NULL DEFAULT '[]',
  evidence    TEXT NOT NULL DEFAULT '[]',
  supersedes  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_methods_at ON methods(at);

CREATE TABLE IF NOT EXISTS materials (
  id           TEXT PRIMARY KEY,
  at           INTEGER NOT NULL,
  title        TEXT NOT NULL,
  location     TEXT NOT NULL,
  usage        TEXT NOT NULL DEFAULT '',
  reliability  TEXT NOT NULL DEFAULT '',
  caveats      TEXT NOT NULL DEFAULT '',
  domains      TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS sessions (
  session_id          TEXT PRIMARY KEY,
  workspace           TEXT NOT NULL DEFAULT '',
  topic               TEXT NOT NULL DEFAULT '',
  first_injected_at   INTEGER,
  last_message_key    TEXT NOT NULL DEFAULT '',
  updated_at          INTEGER NOT NULL
);
`

function now() {
  return Date.now()
}

function iso(ms) {
  if (!ms) return ''
  const d = new Date(ms)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function truncate(text, max) {
  const s = String(text ?? '')
  return s.length <= max ? s : `${s.slice(0, max)}…`
}

function normalizeDomains(value) {
  let list = []
  if (Array.isArray(value)) list = value
  else if (typeof value === 'string') list = value.split(/[,，;；\n]/)
  const out = []
  for (const raw of list) {
    const v = String(raw ?? '').trim()
    if (v === '' || out.includes(v)) continue
    out.push(v.slice(0, 60))
    if (out.length >= 12) break
  }
  return out
}

function parseJson(raw, fallback) {
  try {
    const v = JSON.parse(raw ?? '')
    return v ?? fallback
  } catch {
    return fallback
  }
}

const JSON_FIELDS = new Set(['domains', 'evidence', 'links', 'portrait_refs'])

function toRow(row) {
  const out = { ...row }
  for (const key of JSON_FIELDS) {
    if (key in out) out[key] = parseJson(out[key], [])
  }
  return out
}

function tokenize(text) {
  const q = String(text ?? '').toLowerCase()
  const latin = [...new Set(q.match(/[a-z0-9][a-z0-9_+#.-]{1,}/g) ?? [])]
  const grams = []
  for (const run of q.match(/[\u3400-\u9fff]{2,}/g) ?? []) {
    for (let i = 0; i + 1 < run.length; i++) grams.push(run.slice(i, i + 2))
  }
  return { latin, grams: [...new Set(grams)] }
}

function scoreText(row, tokens, fields) {
  let score = 0
  for (const field of fields) {
    const hay = String(row[field] ?? '').toLowerCase()
    if (hay === '') continue
    for (const w of tokens.latin) if (hay.includes(w)) score += 2
    for (const g of tokens.grams) if (hay.includes(g)) score += 0.5
  }
  return score
}

/**
 * @param {{homeDir?: string}} [options]
 */
export function openMemory(options = {}) {
  const homeDir = resolve(options.homeDir || defaultHomeDir())
  const dbPath = join(homeDir, 'learn.db')
  mkdirSync(dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA busy_timeout = 5000')

  const userVersion = Number(db.prepare('SELECT user_version AS v FROM pragma_user_version').get()?.v ?? 0)
  if (userVersion < SCHEMA_VERSION) {
    for (const table of ['entries', 'sessions']) {
      const exists = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)
      if (!exists) continue
      const count = Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n ?? 0)
      if (count > 0) db.exec(`ALTER TABLE ${table} RENAME TO ${table}_v1`)
      else db.exec(`DROP TABLE ${table}`)
    }
  }
  db.exec(SCHEMA)
  if (userVersion < SCHEMA_VERSION) db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)

  const allStmt = (table) => db.prepare(`SELECT * FROM ${table} ORDER BY at DESC`)
  const byIdStmt = (table) => db.prepare(`SELECT * FROM ${table} WHERE id = ?`)

  const insertEvent = db.prepare(`
    INSERT INTO events (id, at, workspace, session_id, kind, object, object_type, domains, form, situation,
      question, grounds, connection, result, open, response, quote, answer_to, method_ref, portrait_refs, links)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const insertPortrait = db.prepare(`
    INSERT INTO portrait (id, at, kind, topic, content, evidence, supersedes, source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const insertMethod = db.prepare(`
    INSERT INTO methods (id, at, content, form, response, effect, conditions, domains, evidence, supersedes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const insertMaterial = db.prepare(`
    INSERT INTO materials (id, at, title, location, usage, reliability, caveats, domains)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const sessionGet = db.prepare('SELECT * FROM sessions WHERE session_id = ?')
  const sessionUpsert = db.prepare(`
    INSERT INTO sessions (session_id, workspace, topic, first_injected_at, last_message_key, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_id) DO UPDATE SET
      workspace = excluded.workspace,
      topic = excluded.topic,
      first_injected_at = COALESCE(sessions.first_injected_at, excluded.first_injected_at),
      last_message_key = excluded.last_message_key,
      updated_at = excluded.updated_at
  `)

  function all(table) {
    return allStmt(table).all().map(toRow)
  }

  function byId(table, id) {
    const row = byIdStmt(table).get(String(id ?? ''))
    return row ? toRow(row) : null
  }

  function supersededSet(table) {
    const rows = db.prepare(`SELECT supersedes FROM ${table} WHERE supersedes <> ''`).all()
    return new Set(rows.map((r) => r.supersedes))
  }

  function activeRows(table) {
    const dead = supersededSet(table)
    return all(table).filter((r) => !dead.has(r.id))
  }

  function recordEvent(input) {
    const kind = String(input?.kind ?? '').trim()
    if (!EVENT_KINDS.includes(kind)) throw new Error(`event kind 必须是 ${EVENT_KINDS.join(' / ')}`)
    const fields = {
      object: String(input?.object ?? '').trim().slice(0, 120),
      objectType: String(input?.objectType ?? input?.object_type ?? '').trim(),
      question: String(input?.question ?? '').trim().slice(0, MAX_TEXT),
      grounds: String(input?.grounds ?? '').trim().slice(0, MAX_TEXT),
      connection: String(input?.connection ?? '').trim().slice(0, MAX_TEXT),
      result: String(input?.result ?? '').trim().slice(0, MAX_TEXT),
      open: String(input?.open ?? '').trim().slice(0, MAX_TEXT),
      quote: String(input?.quote ?? '').trim().slice(0, MAX_TEXT),
      response: String(input?.response ?? '').trim().slice(0, MAX_TEXT),
    }
    if (fields.objectType !== '' && !['knowledge', 'idea'].includes(fields.objectType)) {
      throw new Error('object_type 只能是 knowledge 或 idea')
    }
    if (Object.values(fields).every((v) => v === '')) throw new Error('事件至少要有一个非空字段')
    const answerTo = String(input?.answerTo ?? input?.answer_to ?? '').trim()
    const methodRef = String(input?.methodRef ?? input?.method_ref ?? '').trim()
    if (kind === 'answer') {
      if (answerTo === '') throw new Error('answer 事件必须用 answerTo 指向一条 question 事件')
      const target = byId('events', answerTo)
      if (!target) throw new Error(`answerTo 指向的事件不存在：${answerTo}`)
      if (target.kind !== 'question') throw new Error('answerTo 必须指向 question 事件')
    } else if (answerTo !== '') {
      throw new Error('只有 answer 事件可以带 answerTo')
    }
    if (methodRef !== '' && !byId('methods', methodRef)) {
      throw new Error(`methodRef 指向的形式案例不存在：${methodRef}`)
    }
    const id = `evt-${randomUUID()}`
    insertEvent.run(
      id, now(),
      String(input?.workspace ?? ''), String(input?.sessionId ?? input?.session_id ?? ''),
      kind, fields.object, fields.objectType,
      JSON.stringify(normalizeDomains(input?.domains)),
      String(input?.form ?? '').slice(0, 400), String(input?.situation ?? '').slice(0, 400),
      fields.question, fields.grounds, fields.connection, fields.result, fields.open, fields.response, fields.quote,
      answerTo, methodRef,
      JSON.stringify(Array.isArray(input?.portraitRefs) ? input.portraitRefs : normalizeDomains(input?.portraitRefs)),
      JSON.stringify(Array.isArray(input?.links) ? input.links : normalizeDomains(input?.links)),
    )
    return byId('events', id)
  }

  function recordPortrait(input) {
    const kind = String(input?.kind ?? '').trim()
    if (!PORTRAIT_KINDS.includes(kind)) throw new Error(`portrait kind 必须是 ${PORTRAIT_KINDS.join(' / ')}`)
    const content = String(input?.content ?? '').trim()
    if (content === '') throw new Error('content 不能为空')
    const supersedes = String(input?.supersedes ?? '').trim()
    if (supersedes !== '' && !byId('portrait', supersedes)) {
      throw new Error(`supersedes 指向的画像不存在：${supersedes}`)
    }
    const id = `por-${randomUUID()}`
    insertPortrait.run(
      id, now(), kind,
      String(input?.topic ?? '').trim().slice(0, 80),
      content.slice(0, MAX_TEXT),
      JSON.stringify(Array.isArray(input?.evidence) ? input.evidence : normalizeDomains(input?.evidence)),
      supersedes,
      String(input?.source ?? (kind === 'self' ? 'self' : 'agent')),
    )
    return byId('portrait', id)
  }

  function recordMethod(input) {
    const content = String(input?.content ?? '').trim()
    const form = String(input?.form ?? '').trim()
    if (content === '' || form === '') throw new Error('method 需要 content（内容）与 form（形式）')
    const supersedes = String(input?.supersedes ?? '').trim()
    if (supersedes !== '' && !byId('methods', supersedes)) {
      throw new Error(`supersedes 指向的形式案例不存在：${supersedes}`)
    }
    const id = `mth-${randomUUID()}`
    insertMethod.run(
      id, now(), content.slice(0, MAX_TEXT), form.slice(0, 600),
      String(input?.response ?? '').slice(0, MAX_TEXT),
      String(input?.effect ?? '').slice(0, MAX_TEXT),
      String(input?.conditions ?? '').slice(0, 800),
      JSON.stringify(normalizeDomains(input?.domains)),
      JSON.stringify(Array.isArray(input?.evidence) ? input.evidence : normalizeDomains(input?.evidence)),
      supersedes,
    )
    return byId('methods', id)
  }

  function recordMaterial(input) {
    const title = String(input?.title ?? '').trim()
    const location = String(input?.location ?? '').trim()
    if (title === '' || location === '') throw new Error('material 需要 title 与 location')
    const id = `mat-${randomUUID()}`
    insertMaterial.run(
      id, now(), title.slice(0, 200), location.slice(0, 1000),
      String(input?.usage ?? '').slice(0, 1000),
      String(input?.reliability ?? '').slice(0, 400),
      String(input?.caveats ?? '').slice(0, 1000),
      JSON.stringify(normalizeDomains(input?.domains)),
    )
    return byId('materials', id)
  }

  const TABLE_OF = { event: 'events', portrait: 'portrait', method: 'methods', material: 'materials' }

  function read(kind, id) {
    const table = TABLE_OF[kind]
    if (!table) throw new Error('kind 只能是 event / portrait / method / material')
    return byId(table, id)
  }

  /**
   * 删一条记录。学习记忆比项目记忆私人，所以删除要有一条能报出 id 的路。
   * 删疑问不会连带删回答；回答的 answer_to 指向空 id，读的时候看得出来。
   */
  function forget(kind, id) {
    const table = TABLE_OF[kind]
    if (!table) throw new Error('kind 只能是 event / portrait / method / material / all')
    const key = String(id ?? '').trim()
    if (key === '') throw new Error('id 不能为空')
    const row = byId(table, key)
    if (!row) return { kind, id: key, deleted: 0, referencesCleared: 0 }
    // 删掉一条“纠正”会让它取代的旧判断重新生效；拒绝，并让他先处理旧条。
    if ((kind === 'portrait' || kind === 'method') && row.supersedes) {
      throw new Error('这是一条纠正记录；删掉它会让被它取代的旧条重新生效。先删除旧条，或新增一条纠正。')
    }
    let referencesCleared = 0
    if (kind === 'event') {
      referencesCleared += Number(db.prepare("UPDATE events SET answer_to = '' WHERE answer_to = ?").run(key).changes ?? 0)
    } else if (kind === 'portrait') {
      referencesCleared += Number(db.prepare("UPDATE portrait SET supersedes = '' WHERE supersedes = ?").run(key).changes ?? 0)
    } else if (kind === 'method') {
      referencesCleared += Number(db.prepare("UPDATE methods SET supersedes = '' WHERE supersedes = ?").run(key).changes ?? 0)
      referencesCleared += Number(db.prepare("UPDATE events SET method_ref = '' WHERE method_ref = ?").run(key).changes ?? 0)
    }
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(key)
    return { kind, id: key, deleted: 1, referencesCleared }
  }

  /** 清空整个学习库；要逐字确认，免得一句话把长期记忆删了。 */
  function forgetAll(confirm) {
    if (String(confirm ?? '') !== 'DELETE-ALL') {
      throw new Error('清空学习库要逐字确认：confirm 传 DELETE-ALL')
    }
    let deleted = 0
    for (const table of ['events', 'portrait', 'methods', 'materials', 'sessions']) {
      deleted += Number(db.prepare(`DELETE FROM ${table}`).run().changes ?? 0)
    }
    return { kind: 'all', deleted }
  }

  function eventLine(e) {
    const head = `[${iso(e.at)}] ${e.kind}${e.object ? ` · ${e.object}` : ''}`
    const body = e.kind === 'question'
      ? e.question
      : (e.result || e.grounds || e.question || e.quote || e.response)
    return `- ${head}（id=${e.id}）：${truncate(body, 220)}`
  }

  function portraitView({ topic = '', maxChars = 2400 } = {}) {
    const allRows = activeRows('portrait')
    if (allRows.length === 0) {
      return {
        text: '【学习者画像】\n画像还是空的。这是第一次进入问学：先了解他的学习方式、当前目标与状态，再开始；之后用 inquiry_record 记画像。',
        ids: [],
      }
    }
    // 带 topic 的画像只在该主题下适用；topic 为空的是全局条目。视图里也要把 topic 标出来，
    // 否则符号学的边界会在数学会话里被当成通用规则。language 是例外：语言偏好跨主题，
    // 不能因为当前话题是哲学/符号学就把「正文全中文」这类画像滤掉。
    const matchTopic = (r) => topic === '' || r.topic === '' || r.topic.includes(topic) || topic.includes(r.topic)
    const rowsFor = (kind) => allRows.filter((r) => {
      if (r.kind !== kind) return false
      if (kind === 'language') return true
      return matchTopic(r) || (kind === 'observation' && topic !== '' && r.content.includes(topic))
    })
    const tag = (r) => (r.topic ? `（${r.topic}）` : '')
    const sections = []
    const add = (title, lines) => {
      if (lines.length > 0) sections.push(`${title}\n${lines.join('\n')}`)
    }
    add('边界（不要做什么）', rowsFor('boundary').map((r) => `- ${tag(r)}${r.content}`))
    add('目标', rowsFor('goal').map((r) => `- ${tag(r)}${r.content}`))
    add('最近状态', rowsFor('state')
      .filter((r) => now() - r.at <= 7 * 86400000)
      .slice(0, 3)
      .map((r) => `- [${iso(r.at)}]${tag(r)} ${r.content}`))
    add('语言（他用或他拒的词）', rowsFor('language').map((r) => `- ${tag(r)}${r.content}`))
    add('自我描述', rowsFor('self').slice(0, 6).map((r) => `- [${iso(r.at)}]${tag(r)} ${r.content}`))
    add('最近观察', rowsFor('observation').slice(0, 8).map((r) => `- [${iso(r.at)}]${tag(r)} ${r.content}`))
    if (sections.length === 0) {
      return {
        text: `【学习者画像】\n没有与「${topic}」匹配的画像；按当前内容与人现定。`,
        ids: [],
      }
    }
    const body = sections.join('\n\n')
    const text = `【学习者画像】\n这些是学习关系里的判断，不是他的属性；说不对就改。\n\n${body}\n\n（来源分 self 与 observation；纠正＝新增一条并指向旧条，旧条不改。）`
    return {
      text: text.length > maxChars ? `${text.slice(0, maxChars)}…` : text,
      ids: allRows.map((r) => r.id),
    }
  }

  function methodLine(m, brief = true) {
    if (brief) {
      return `- ${m.content}｜${m.form}${m.conditions ? `｜条件：${m.conditions}` : ''}${m.effect ? `｜结果：${m.effect}` : ''}`
    }
    return `- [id=${m.id}] 内容：${m.content}\n  形式：${m.form}\n  条件：${m.conditions || '未记'}\n  反应：${m.response || '未记'}\n  结果：${m.effect || '未记'}`
  }

  function methodCases({ text = '', domains = [], k = 5 } = {}) {
    const rows = activeRows('methods')
    if (rows.length === 0) {
      return { text: '【形式案例 · 按条件取用】\n还没有形式案例；按内容与人现定形式。', ids: [] }
    }
    const tokens = tokenize(text)
    const wanted = new Set(normalizeDomains(domains))
    const scored = rows.map((m) => {
      let score = scoreText(m, tokens, ['content', 'form', 'conditions', 'response', 'effect'])
      for (const d of m.domains) if (wanted.has(d)) score += 5
      if (text && m.content && text.includes(m.content)) score += 4
      return { m, score }
    })
    let picked = scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, k)
    if (picked.length === 0) {
      return {
        text: '【形式案例 · 按条件取用】\n没有与当前话题匹配的案例；要看全部用 inquiry_methods，按内容与人现定形式。',
        ids: [],
      }
    }
    const lines = picked.map((x) => methodLine(x.m))
    const block = [
      '【形式案例 · 按条件取用】',
      '这些是过去的尝试，带条件与结果。先判断当前情境与条件是否相同；相同可参考，不同就换；用完记下这次的结果。',
      lines.join('\n'),
      '（没有匹配的案例就按内容与人现定形式。）',
    ].join('\n')
    return { text: block, ids: picked.map((x) => x.m.id) }
  }

  function methodsView({ domain = '', text = '', k = 10 } = {}) {
    const rows = activeRows('methods')
    let picked = rows
    if (domain !== '') picked = picked.filter((m) => m.domains.includes(domain))
    if (text !== '') {
      const tokens = tokenize(text)
      picked = picked
        .map((m) => ({ m, s: scoreText(m, tokens, ['content', 'form', 'conditions', 'response', 'effect']) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.m)
    }
    picked = picked.slice(0, k)
    if (picked.length === 0) return { text: '没有形式案例记录。', ids: [] }
    return { text: picked.map((m) => methodLine(m, false)).join('\n'), ids: picked.map((m) => m.id) }
  }

  function openQuestions({ domain = '', k = 10 } = {}) {
    const questions = db.prepare(`
      SELECT * FROM events e
      WHERE e.kind = 'question'
        AND NOT EXISTS (SELECT 1 FROM events a WHERE a.kind = 'answer' AND a.answer_to = e.id)
      ORDER BY e.at DESC LIMIT 200
    `).all().map(toRow)
    // `open` 是自由文本里的未决项；它没有对应的 question 事件，但同样要能被取回。
    const openNotes = db.prepare(`
      SELECT * FROM events e
      WHERE e.open <> '' AND e.kind <> 'question'
      ORDER BY e.at DESC LIMIT 200
    `).all().map(toRow)
    const rows = [...questions, ...openNotes]
      .filter((e) => domain === '' || e.domains.includes(domain))
      .sort((a, b) => b.at - a.at)
    const list = rows.slice(0, k)
    if (list.length === 0) return { text: '没有未答的疑问。', ids: [] }
    const line = (e) => e.kind === 'question'
      ? `- [${iso(e.at)}]${e.object ? ` ${e.object}：` : ' '}${truncate(e.question || e.quote || e.result, 240)}（id=${e.id}）`
      : `- [${iso(e.at)}]${e.object ? ` ${e.object}：` : ' '}${truncate(e.open, 240)}（id=${e.id}，open 字段）`
    return {
      text: list.map(line).join('\n'),
      ids: list.map((e) => e.id),
    }
  }

  function trace({ object = '', domain = '', link = '', query = '', k = 10 } = {}) {
    let rows = all('events')
    if (object !== '') rows = rows.filter((e) => String(e.object).includes(object))
    if (domain !== '') rows = rows.filter((e) => e.domains.includes(domain))
    if (link !== '') rows = rows.filter((e) => e.answer_to === link || e.method_ref === link || e.links.includes(link) || e.portrait_refs.includes(link))
    if (query !== '') {
      const tokens = tokenize(query)
      rows = rows
        .map((e) => ({ e, s: scoreText(e, tokens, ['object', 'question', 'grounds', 'connection', 'result', 'open', 'quote', 'response']) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.e)
    }
    const picked = rows.slice(0, k)
    if (picked.length === 0) return { text: '没有命中的事件。', ids: [] }
    return { text: picked.map(eventLine).join('\n'), ids: picked.map((e) => e.id) }
  }

  function describe(kind, row) {
    if (!row) return '没有这条记录。'
    if (kind === 'event') {
      const lines = [
        `事件 ${row.id}`,
        `时间：${iso(row.at)}｜类型：${row.kind}${row.object ? `｜对象：${row.object}` : ''}${row.object_type ? `（${row.object_type}）` : ''}`,
        row.domains.length ? `领域：${row.domains.join('、')}` : '',
        row.form ? `形式：${row.form}` : '',
        row.situation ? `情境：${row.situation}` : '',
        row.question ? `疑问：${row.question}` : '',
        row.grounds ? `根据：${row.grounds}` : '',
        row.connection ? `连接：${row.connection}` : '',
        row.result ? `结果：${row.result}` : '',
        row.open ? `未答：${row.open}` : '',
        row.response ? `他的反应：${row.response}` : '',
        row.quote ? `他的原话：${row.quote}` : '',
        row.answer_to ? `回答的是：${row.answer_to}` : '',
        row.method_ref ? `形式案例：${row.method_ref}` : '',
        row.portrait_refs.length ? `画像：${row.portrait_refs.join('、')}` : '',
        row.links.length ? `相关：${row.links.join('、')}` : '',
      ]
      return lines.filter(Boolean).join('\n')
    }
    if (kind === 'portrait') {
      return [
        `画像 ${row.id}`,
        `时间：${iso(row.at)}｜类型：${row.kind}${row.topic ? `｜主题：${row.topic}` : ''}`,
        `来源：${row.source}`,
        row.content,
        row.evidence.length ? `证据：${row.evidence.join('、')}` : '',
        row.supersedes ? `取代：${row.supersedes}` : '',
      ].filter(Boolean).join('\n')
    }
    if (kind === 'method') {
      return [
        `形式案例 ${row.id}`,
        `时间：${iso(row.at)}`,
        `内容：${row.content}`,
        `形式：${row.form}`,
        `条件：${row.conditions || '未记'}`,
        `反应：${row.response || '未记'}`,
        `结果：${row.effect || '未记'}`,
        row.domains.length ? `领域：${row.domains.join('、')}` : '',
        row.evidence.length ? `证据：${row.evidence.join('、')}` : '',
        row.supersedes ? `取代：${row.supersedes}` : '',
      ].filter(Boolean).join('\n')
    }
    return [
      `资料 ${row.id}`,
      `时间：${iso(row.at)}`,
      `标题：${row.title}`,
      `位置：${row.location}`,
      `用途：${row.usage || '未记'}`,
      `可信度：${row.reliability || '未记'}`,
      `坑：${row.caveats || '未记'}`,
      row.domains.length ? `领域：${row.domains.join('、')}` : '',
    ].filter(Boolean).join('\n')
  }

  function detectTopic(text) {
    const t = String(text ?? '')
    const known = new Set()
    for (const r of all('methods')) for (const d of r.domains) known.add(d)
    for (const r of all('portrait')) if (r.topic) known.add(r.topic)
    for (const r of all('events')) for (const d of r.domains) known.add(d)
    let best = ''
    for (const d of known) {
      if (d && t.includes(d) && d.length > best.length) best = d
    }
    return best
  }

  function sessionState(sessionId) {
    const row = sessionGet.get(String(sessionId ?? ''))
    if (!row) return null
    return {
      sessionId: row.session_id,
      workspace: row.workspace,
      topic: row.topic,
      firstInjectedAt: row.first_injected_at,
      lastMessageKey: row.last_message_key,
      updatedAt: row.updated_at,
    }
  }

  function saveSession(sessionId, patch = {}) {
    const id = String(sessionId ?? '')
    if (id === '') return null
    const cur = sessionState(id) ?? { workspace: '', topic: '', firstInjectedAt: null, lastMessageKey: '' }
    sessionUpsert.run(
      id,
      patch.workspace === undefined ? cur.workspace : String(patch.workspace),
      patch.topic === undefined ? cur.topic : String(patch.topic),
      patch.firstInjectedAt === undefined ? cur.firstInjectedAt : patch.firstInjectedAt,
      patch.lastMessageKey === undefined ? cur.lastMessageKey : String(patch.lastMessageKey),
      now(),
    )
    return sessionState(id)
  }

  /**
   * 首轮注入画像与形式案例；之后只在话题切换时补一次形式案例（PD-0140=B）。
   * 同一条消息重复进入（同一轮的后续步骤）只算一次。
   * @returns {{text: string, sections: {name: string, text: string}[], ids: string[], kind: 'first'|'topic-shift', topic: string} | null}
   */
  function buildInjection({ text = '', sid = '', cwd = '' } = {}) {
    const key = messageKey(text)
    const state = sessionState(sid)
    if (state && state.lastMessageKey === key) return null
    const topic = detectTopic(text)
    const first = !state || state.firstInjectedAt === null
    if (first) {
      const p = portraitView({ topic })
      const m = methodCases({ text })
      saveSession(sid, { workspace: cwd, topic, firstInjectedAt: now(), lastMessageKey: key })
      return {
        text: `${p.text}\n\n${m.text}`,
        sections: [
          { name: '学习者画像', text: p.text },
          { name: '形式案例', text: m.text },
        ],
        ids: [...p.ids, ...m.ids],
        kind: 'first',
        topic,
      }
    }
    if (topic !== '' && topic !== state.topic) {
      const m = methodCases({ text, domains: [topic] })
      saveSession(sid, { topic, lastMessageKey: key })
      if (m.ids.length > 0) {
        return {
          text: m.text,
          sections: [{ name: `形式案例 · ${topic}`, text: m.text }],
          ids: m.ids,
          kind: 'topic-shift',
          topic,
        }
      }
      return null
    }
    saveSession(sid, { lastMessageKey: key })
    return null
  }

  function stats() {
    const tables = ['events', 'portrait', 'methods', 'materials', 'sessions']
    const rows = tables.map((t) => ({ table: t, count: Number(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()?.n ?? 0) }))
    return { dbPath, version: Number(db.prepare('SELECT user_version AS v FROM pragma_user_version').get()?.v ?? 0), rows }
  }

  function close() {
    try {
      db.close()
    } catch {
      /* ignore */
    }
  }

  return {
    dbPath,
    recordEvent,
    recordPortrait,
    recordMethod,
    recordMaterial,
    read,
    forget,
    forgetAll,
    describe,
    portraitView,
    methodCases,
    methodsView,
    openQuestions,
    trace,
    detectTopic,
    sessionState,
    saveSession,
    buildInjection,
    stats,
    close,
  }
}

function messageKey(text) {
  const s = String(text ?? '')
  return `${s.length}:${createHash('sha256').update(s).digest('hex').slice(0, 32)}`
}
