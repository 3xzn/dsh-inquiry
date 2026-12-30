import { hasDomain } from './topics.js'
import { tr, fmt } from './language.js'
import { createRecall, provenance } from './recall.js'
/**
 * dsh-inquiry / memory.js — v5
 *
 * 内容表：events（学习过程的事件）、portrait（画像）、methods（形式案例）、materials（资料）、
 * sessions（会话状态），加上 understandings（理解线）、grounds（根据）、
 * understanding_grounds（线-根据）、line_links（线-线）。
 * 0.6.0 另外预建 contract_checks（0.6.1 语言检查）与 message_feedback（0.6.2 认可维），
 * 这两张表本版不接线。
 *
 * 只依赖 Node 内置模块，不 import 任何 DSH 包，可脱离宿主单独自检。
 *
 * v4 的原则：
 * - 事件是学习过程的痕迹：内容、形式、疑问、根据、结果、他的反应。
 * - 理解的单元是线：疑问 → 根据 → 连接 → 结果；answer 是源，不是理解本身。
 * - 根据可复用、可反思；一条根据一行，旧条不重写。
 * - 对象类型与意向是自由文本，不按对象类型做 schema 特化。
 * - 画像不是档案，是学习关系的具体规定：带情境、带证据、可纠正、不评分。
 * - 形式案例不是规则，是「内容＋形式＋条件＋结果」的案例。
 * - 库里不存路径、等级、进度、计划；这些由他或别的插件管。
 */

import { topicsFor } from './topics.js'
import { readGraph } from './library.js'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

export const RECORD_KINDS = ['event', 'portrait', 'method', 'material']
export const EVENT_KINDS = ['utterance', 'question', 'answer', 'observation', 'totalization', 'source']
export const PORTRAIT_KINDS = ['self', 'observation', 'boundary', 'goal', 'state', 'language']

const SCHEMA_VERSION = 6
const MAX_TEXT = 4000
const GROUND_STATUS = ['active', 'refuted', 'superseded']
const LINE_STATUS = ['proposed', 'open', 'confirmed', 'rejected', 'superseded']
const LINE_SOURCES = ['agent', 'user', 'legacy']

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

export const SCHEMA = `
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
  links         TEXT NOT NULL DEFAULT '',
  intent        TEXT NOT NULL DEFAULT '',
  source_event  TEXT NOT NULL DEFAULT '',
  quote_start   INTEGER NOT NULL DEFAULT -1,
  quote_end     INTEGER NOT NULL DEFAULT -1,
  needs_split   INTEGER NOT NULL DEFAULT 0,
  needs_review  INTEGER NOT NULL DEFAULT 0,
  supersedes    TEXT NOT NULL DEFAULT '',
  message_id    TEXT NOT NULL DEFAULT '',
  follows       TEXT NOT NULL DEFAULT '',
  source_kind   TEXT NOT NULL DEFAULT ''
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
  source      TEXT NOT NULL DEFAULT 'agent',
  status      TEXT NOT NULL DEFAULT 'active'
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
  session_id               TEXT PRIMARY KEY,
  workspace                TEXT NOT NULL DEFAULT '',
  topic                    TEXT NOT NULL DEFAULT '',
  first_injected_at        INTEGER,
  last_message_key         TEXT NOT NULL DEFAULT '',
  updated_at               INTEGER NOT NULL,
  last_assistant_message_id TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS understandings (
  id             TEXT PRIMARY KEY,
  at             INTEGER NOT NULL,
  question_id    TEXT NOT NULL,
  answer_event_id TEXT NOT NULL DEFAULT '',
  span_start     INTEGER NOT NULL DEFAULT -1,
  span_end       INTEGER NOT NULL DEFAULT -1,
  connection     TEXT NOT NULL DEFAULT '',
  result         TEXT NOT NULL DEFAULT '',
  open           TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed','open','confirmed','rejected','superseded')),
  supersedes     TEXT NOT NULL DEFAULT '',
  source         TEXT NOT NULL DEFAULT 'agent',
  legacy         INTEGER NOT NULL DEFAULT 0,
  note           TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_under_question ON understandings(question_id);
CREATE INDEX IF NOT EXISTS idx_under_answer   ON understandings(answer_event_id);
CREATE INDEX IF NOT EXISTS idx_under_status   ON understandings(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_under_legacy
  ON understandings(answer_event_id, question_id) WHERE legacy = 1;

CREATE TABLE IF NOT EXISTS grounds (
  id           TEXT PRIMARY KEY,
  at           INTEGER NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'other',
  content      TEXT NOT NULL,
  source       TEXT NOT NULL DEFAULT '',
  note         TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','refuted','superseded')),
  supersedes   TEXT NOT NULL DEFAULT '',
  legacy       INTEGER NOT NULL DEFAULT 0,
  addressable  INTEGER NOT NULL DEFAULT 1,
  source_event TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_grounds_kind   ON grounds(kind);
CREATE INDEX IF NOT EXISTS idx_grounds_status ON grounds(status);

CREATE TABLE IF NOT EXISTS understanding_grounds (
  line_id   TEXT NOT NULL,
  ground_id TEXT NOT NULL,
  role      TEXT NOT NULL DEFAULT '',
  note      TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (line_id, ground_id)
);
CREATE INDEX IF NOT EXISTS idx_ug_ground ON understanding_grounds(ground_id);

CREATE TABLE IF NOT EXISTS line_links (
  id        TEXT PRIMARY KEY,
  at        INTEGER NOT NULL,
  from_line TEXT NOT NULL,
  to_line   TEXT NOT NULL,
  kind      TEXT NOT NULL,
  note      TEXT NOT NULL DEFAULT '',
  source    TEXT NOT NULL DEFAULT 'agent',
  UNIQUE (from_line, to_line, kind)
);
CREATE INDEX IF NOT EXISTS idx_ll_from ON line_links(from_line);
CREATE INDEX IF NOT EXISTS idx_ll_to   ON line_links(to_line);

-- 自述与撤回单独留痕。撤回恢复原有 open/proposed，旧版状态不伪造时间。
CREATE TABLE IF NOT EXISTS line_feedback (
  seq INTEGER PRIMARY KEY,
  line_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  previous TEXT NOT NULL,
  status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lf_line ON line_feedback(line_id, seq);

-- 0.6.1：语言契约的检查事实。0.6.0 建表但不写。
CREATE TABLE IF NOT EXISTS contract_checks (
  id            TEXT PRIMARY KEY,
  at            INTEGER NOT NULL,
  session_id    TEXT NOT NULL DEFAULT '',
  message_id    TEXT NOT NULL DEFAULT '',
  turn          INTEGER NOT NULL DEFAULT 0,
  contract_kind TEXT NOT NULL DEFAULT 'language',
  rule          TEXT NOT NULL,
  pass          INTEGER NOT NULL,
  detail        TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_contract_session ON contract_checks(session_id, at);

-- 0.6.2：消息级「认可 / 不认可」。没有行＝中性。
CREATE TABLE IF NOT EXISTS message_feedback (
  message_id TEXT PRIMARY KEY,
  at         INTEGER NOT NULL,
  session_id TEXT NOT NULL DEFAULT '',
  verdict    TEXT NOT NULL CHECK (verdict IN ('accepted','rejected')),
  note       TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_mf_at ON message_feedback(at);

-- 0.7.3：问题集是「选中的一组疑问」，只是索引，不是新的层级（PD-0155=D）。
CREATE TABLE IF NOT EXISTS question_sets (
  id          TEXT PRIMARY KEY,
  at          INTEGER NOT NULL,
  name        TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  session_id  TEXT NOT NULL DEFAULT '',
  updated_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS question_set_items (
  set_id      TEXT NOT NULL,
  question_id TEXT NOT NULL,
  ord         INTEGER NOT NULL DEFAULT 0,
  note        TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (set_id, question_id)
);
CREATE INDEX IF NOT EXISTS idx_qsi_question ON question_set_items(question_id);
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
  if ('domains' in out) Object.assign(out,topicsFor(out))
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

function questionMarkCount(text) {
  const s = String(text ?? '')
  return (s.match(/\?/g)?.length ?? 0) + (s.match(/？/g)?.length ?? 0)
}

function ensureColumn(db, table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all()
  if (!columns.some((row) => row.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  }
}

/**
 * 迁移前备份：VACUUM INTO 生成自洽快照，并独立打开校验。
 * 备份失败就抛错，调用方不会进入事务、不会改 live 库。
 */
function backupBeforeMigration(db, dbPath, from) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  let backupPath = join(dirname(dbPath), `learn.v${from}-backup-${stamp}.db`)
  let suffix = 1
  while (existsSync(backupPath)) {
    backupPath = join(dirname(dbPath), `learn.v${from}-backup-${stamp}-${suffix}.db`)
    suffix++
  }
  const quoted = backupPath.replace(/'/g, "''")
  try {
    db.exec(`VACUUM INTO '${quoted}'`)
  } catch (error) {
    throw new Error(fmt("v{}→v{} 备份失败，未执行迁移：{}", "Backup failed for v{} → v{}. Migration cancelled. {}", from, SCHEMA_VERSION, error instanceof Error ? error.message : String(error)))
  }
  let probe
  try {
    probe = new DatabaseSync(backupPath, { readOnly: true })
    const row = probe.prepare('PRAGMA integrity_check').get()
    if (!row || row.integrity_check !== 'ok') {
      throw new Error(tr('备份文件 integrity_check 不是 ok', "Backup failed integrity_check"))
    }
  } catch (error) {
    throw new Error(fmt("v{}→v{} 备份校验失败，未执行迁移：{}", "Backup verification failed for v{} → v{}. Migration cancelled. {}", from, SCHEMA_VERSION, error instanceof Error ? error.message : String(error)))
  } finally {
    try {
      probe?.close()
    } catch {
      /* ignore */
    }
  }
  return backupPath
}

/**
 * v3/v4/v5 → v6 迁移。返回本次迁移的事实（已是最新则返回 null）。
 * 关键点：v3 的 sessions 不能改名；只有 userVersion < 3 才走 v1 的 rename。
 */
function migrate(db, dbPath, userVersion) {
  const from = Number(userVersion)
  if (from >= SCHEMA_VERSION) return null
  const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name))
  const hasEvents = tables.has('events')
  const backupPath = from > 0 && hasEvents ? backupBeforeMigration(db, dbPath, from) : ''
  const result = {
    from,
    to: SCHEMA_VERSION,
    backupPath,
    legacyLines: 0,
    legacyQuestions: 0,
    skippedAnswers: 0,
    needsSplit: 0,
    needsReview: 0,
    legacyGrounds: 0,
  }

  db.exec('BEGIN IMMEDIATE')
  try {
    // v1 的 entries/sessions 清理只在 userVersion < 3 时做。v3→v4 只 ALTER。
    if (from < 3) {
      for (const table of ['entries', 'sessions']) {
        const exists = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)
        if (!exists) continue
        const count = Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n ?? 0)
        if (count > 0) db.exec(`ALTER TABLE ${table} RENAME TO ${table}_v1`)
        else db.exec(`DROP TABLE ${table}`)
      }
    }

    db.exec(SCHEMA)

    ensureColumn(db, 'events', 'intent', "TEXT NOT NULL DEFAULT ''")
    ensureColumn(db, 'events', 'source_event', "TEXT NOT NULL DEFAULT ''")
    ensureColumn(db, 'events', 'quote_start', 'INTEGER NOT NULL DEFAULT -1')
    ensureColumn(db, 'events', 'quote_end', 'INTEGER NOT NULL DEFAULT -1')
    ensureColumn(db, 'events', 'needs_split', 'INTEGER NOT NULL DEFAULT 0')
    ensureColumn(db, 'events', 'needs_review', 'INTEGER NOT NULL DEFAULT 0')
    ensureColumn(db, 'events', 'supersedes', "TEXT NOT NULL DEFAULT ''")
    ensureColumn(db, 'events', 'message_id', "TEXT NOT NULL DEFAULT ''")
    ensureColumn(db, 'events', 'follows', "TEXT NOT NULL DEFAULT ''")
    ensureColumn(db, 'events', 'source_kind', "TEXT NOT NULL DEFAULT ''")
    ensureColumn(db, 'portrait', 'status', "TEXT NOT NULL DEFAULT 'active'")
    ensureColumn(db, 'sessions', 'last_assistant_message_id', "TEXT NOT NULL DEFAULT ''")

    // v5 已有来源和理解线，升级时不能重跑历史导入。
    if (from === 5) {
      db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
      db.exec('COMMIT')
      return result
    }
    // 老疑问的来历没记过：标成 unknown（保留、不删、也不进动作栏），新记录由记录者标 he_asked。
    db.exec("UPDATE events SET source_kind = 'unknown' WHERE kind = 'question' AND source_kind = ''")

    const markExpr = "(length(question)-length(replace(question,'?','')) + length(question)-length(replace(question,'？','')))"
    db.exec(`UPDATE events SET needs_split = CASE
      WHEN kind = 'question' AND ${markExpr} >= 2 THEN 1 ELSE 0 END`)
    db.exec(`UPDATE events SET needs_review = CASE
      WHEN kind = 'question' AND question <> '' AND question = quote AND ${markExpr} >= 2 THEN 1 ELSE 0 END`)
    db.exec(`UPDATE events SET needs_review = 1
      WHERE kind = 'answer' AND (
        answer_to = '' OR NOT EXISTS (
          SELECT 1 FROM events q WHERE q.id = events.answer_to AND q.kind = 'question'
        )
      )`)

    result.needsSplit = Number(db.prepare('SELECT COUNT(*) AS n FROM events WHERE needs_split = 1').get()?.n ?? 0)
    result.needsReview = Number(db.prepare('SELECT COUNT(*) AS n FROM events WHERE needs_review = 1').get()?.n ?? 0)

    const answers = db.prepare(`
      SELECT a.* FROM events a
      WHERE a.kind = 'answer' AND a.answer_to <> ''
        AND EXISTS (SELECT 1 FROM events q WHERE q.id = a.answer_to AND q.kind = 'question')
      ORDER BY a.at
    `).all()
    const insertLegacy = db.prepare(`
      INSERT INTO understandings
        (id, at, question_id, answer_event_id, span_start, span_end, connection, result, open,
         status, supersedes, source, legacy, note)
      VALUES (?, ?, ?, ?, -1, -1, ?, ?, '', 'proposed', '', 'legacy', 1, ?)
    `)
    const findLegacy = db.prepare(`
      SELECT id FROM understandings
      WHERE answer_event_id = ? AND question_id = ?
    `)
    const markReview = db.prepare('UPDATE events SET needs_review = 1 WHERE id = ?')
    for (const answer of answers) {
      if (String(answer.connection ?? '') === '' && String(answer.result ?? '') === '') {
        markReview.run(answer.id)
        result.skippedAnswers++
        continue
      }
      if (findLegacy.get(answer.id, answer.answer_to)) continue
      insertLegacy.run(
        `und-${randomUUID()}`,
        answer.at,
        answer.answer_to,
        answer.id,
        String(answer.connection ?? ''),
        String(answer.result ?? ''),
        tr('旧回答；旧根据仍在该 answer 事件的 grounds 文本里，未拆', "Legacy answer. Original grounds remain in the answer event’s grounds text."),
      )
      result.legacyLines++
    }
    result.legacyQuestions = Number(
      db.prepare('SELECT COUNT(DISTINCT question_id) AS n FROM understandings WHERE legacy = 1').get()?.n ?? 0,
    )
    result.needsReview = Number(db.prepare('SELECT COUNT(*) AS n FROM events WHERE needs_review = 1').get()?.n ?? 0)

    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
    db.exec('COMMIT')
    return result
  } catch (error) {
    try {
      db.exec('ROLLBACK')
    } catch {
      /* ignore */
    }
    throw error
  }
}

/**
 * @param {{homeDir?: string}} [options]
 */
export function openMemory(options = {}) {
  const trial=options.coreTrial
  if(trial && (!options.homeDir || options.feedbackOnly ||
      resolve(options.homeDir,'learn.db')!==trial.path || !existsSync(trial.path)))throw Error('DENIED')
  const homeDir = resolve(options.homeDir || defaultHomeDir())
  const dbPath = join(homeDir, 'learn.db')
  const readOnly = options.readOnly === true
  const feedbackOnly = options.feedbackOnly === true
  if (feedbackOnly && !existsSync(dbPath)) throw Error('No Inquiry library')
  if (!readOnly && !feedbackOnly) mkdirSync(dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath, {readOnly})
  if(trial?.configure&&!readOnly){
    try{trial.configure(db)}catch(error){db.close();throw error}
  }
  const validate=()=>{
    if(trial && (trial.validate(db)!==true || db.prepare('PRAGMA user_version').get().user_version!==7))throw Error('DENIED')
  }
  const checked=api=>trial?Object.fromEntries(Object.entries(api).map(([name,value])=>[
    name,typeof value!=='function'||name==='close'?value:(...args)=>{
      validate()
      if(name==='forgetAll' && trial?.clearAll)return trial.clearAll(...args)
      if(['forget','forgetAll','setMessageFeedback','setLineStatusForMessage'].includes(name) &&
        !(trial.live&&name==='forget'))throw Error('REVIEW')
      return value(...args)
    }
  ])):api
  try{validate()}catch(error){close();throw error}
  const allStmt = (table) => db.prepare(`SELECT * FROM ${table} ORDER BY at DESC`)
  const byIdStmt = (table) => db.prepare('SELECT * FROM '+table+' WHERE id = ?')
  if (readOnly || feedbackOnly) {
    try {
      if (!trial && db.prepare('PRAGMA user_version').get().user_version !== SCHEMA_VERSION) throw Error('Unsupported Inquiry schema')
      db.exec('PRAGMA busy_timeout=500')
      if (feedbackOnly && !readOnly) return {applyFeedback,close}
      db.exec('PRAGMA query_only=ON')
      return checked({viewRows,boundFeedback,replyForLine,close,...(trial?{lessonSlice}:{}),revision:()=>db.prepare('PRAGMA data_version').get().data_version})
    } catch(error) { close(); throw error }
  }
  const version = db.prepare('PRAGMA user_version').get().user_version
  if (!trial && version > SCHEMA_VERSION) {
    db.close()
    throw new Error(fmt("学习库版本 v{} 高于当前支持的 v{}，请先升级问学。", "Library schema v{} is newer than supported v{}. Upgrade Inquiry first.", version, SCHEMA_VERSION))
  }
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA busy_timeout = 5000')

  let migration
  try {
    if (!trial) {
      migration = migrate(db, dbPath, version)
      if (!migration) db.exec(SCHEMA)
    }
  } catch (error) {
    db.close()
    throw error
  }
  // follows 索引不能写进 SCHEMA：老库的 events 表先建、后补列，索引会在补列之前执行。
  if(!trial)db.exec('CREATE INDEX IF NOT EXISTS idx_events_follows ON events(follows)')


  const insertEvent = db.prepare(`
    INSERT INTO events (id, at, workspace, session_id, kind, object, object_type, domains, form, situation,
      question, grounds, connection, result, open, response, quote, answer_to, method_ref, portrait_refs, links,
      intent, source_event, quote_start, quote_end, needs_split, needs_review, supersedes, message_id,
      follows, source_kind)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const insertPortrait = db.prepare(`
    INSERT INTO portrait (id, at, kind, topic, content, evidence, supersedes, source, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const insertMethod = db.prepare(`
    INSERT INTO methods (id, at, content, form, response, effect, conditions, domains, evidence, supersedes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const insertMaterial = db.prepare(`
    INSERT INTO materials (id, at, title, location, usage, reliability, caveats, domains)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const insertContractCheck = db.prepare(`
    INSERT INTO contract_checks (id, at, session_id, message_id, turn, contract_kind, rule, pass, detail)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const sessionGet = db.prepare('SELECT * FROM sessions WHERE session_id = ?')
  const sessionUpsert = db.prepare(`
    INSERT INTO sessions (session_id, workspace, topic, first_injected_at, last_message_key, updated_at, last_assistant_message_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_id) DO UPDATE SET
      workspace = excluded.workspace,
      topic = excluded.topic,
      first_injected_at = COALESCE(sessions.first_injected_at, excluded.first_injected_at),
      last_message_key = excluded.last_message_key,
      updated_at = excluded.updated_at,
      last_assistant_message_id = excluded.last_assistant_message_id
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
    return all(table).filter((r) => {
      if (dead.has(r.id)) return false
      if (table === 'portrait' && r.status === 'archived') return false
      return true
    })
  }

  // A batch holds one write lock. Its synchronous single-record writers
  // share the transaction so a failed final link rolls back even auto-quotes.
  let adding = false
  function addTogether(work) {
    return transaction(() => {
      adding = true
      try {
        const result = work()
        if (result?.then) throw new TypeError('Expected synchronous writes')
        return result
      } finally { adding = false }
    })
  }

  function addTogetherIfNeeded(work) {
    return adding ? work() : transaction(work)
  }

  function recordEvent(input) {
    const kind = String(input?.kind ?? '').trim()
    if (!EVENT_KINDS.includes(kind)) throw new Error(fmt("event kind 必须是 {}", "Expected an event kind from {}", EVENT_KINDS.join(' / ')))
    const fields = {
      object: String(input?.object ?? '').trim().slice(0, 120),
      objectType: String(input?.objectType ?? input?.object_type ?? '').trim().slice(0, 80),
      intent: String(input?.intent ?? '').trim().slice(0, 400),
      question: String(input?.question ?? '').trim().slice(0, MAX_TEXT),
      grounds: String(input?.grounds ?? '').trim().slice(0, MAX_TEXT),
      connection: String(input?.connection ?? '').trim().slice(0, MAX_TEXT),
      result: String(input?.result ?? '').trim().slice(0, MAX_TEXT),
      open: String(input?.open ?? '').trim().slice(0, MAX_TEXT),
      quote: String(input?.quote ?? '').trim().slice(0, MAX_TEXT),
      response: String(input?.response ?? '').trim().slice(0, MAX_TEXT),
    }
    const answerTo = String(input?.answerTo ?? input?.answer_to ?? '').trim()
    const methodRef = String(input?.methodRef ?? input?.method_ref ?? '').trim()
    let sourceEvent = String(input?.sourceEvent ?? input?.source_event ?? '').trim()
    const supersedes = String(input?.supersedes ?? '').trim()
    const messageId = String(input?.messageId ?? input?.message_id ?? '').trim()
    const follows = String(input?.follows ?? '').trim()
    const sourceKind = String(input?.sourceKind ?? input?.source_kind ?? '').trim()
    const workspace = String(input?.workspace ?? '')
    const sessionId = String(input?.sessionId ?? input?.session_id ?? '')
    const domains = JSON.stringify(normalizeDomains(input?.domains))
    const portraitRefs = JSON.stringify(Array.isArray(input?.portraitRefs) ? input.portraitRefs : normalizeDomains(input?.portraitRefs))
    const links = JSON.stringify(Array.isArray(input?.links) ? input.links : normalizeDomains(input?.links))
    let quoteStart = Number(input?.quoteStart ?? input?.quote_start ?? -1)
    let quoteEnd = Number(input?.quoteEnd ?? input?.quote_end ?? -1)
    if (!Number.isInteger(quoteStart) || !Number.isInteger(quoteEnd)) throw new Error(tr('quoteStart/quoteEnd 必须是整数', "quoteStart and quoteEnd must be integers"))
    const hasSpan = quoteStart >= 0 || quoteEnd >= 0

    if (kind === 'utterance') {
      if (fields.quote === '') throw new Error(tr('utterance 事件必须有 quote（原话）', "An utterance needs an exact quote"))
      if (answerTo !== '' || methodRef !== '' || supersedes !== '' || messageId !== '' || hasSpan) {
        throw new Error(tr('utterance 只承载原话，不带走 answerTo/methodRef/supersedes/messageId/span', "An utterance cannot carry answerTo, methodRef, supersedes, messageId or a span"))
      }
    } else if (kind === 'answer') {
      if (answerTo !== '') {
        const target = byId('events', answerTo)
        if (!target) throw new Error(fmt("answerTo 指向的事件不存在：{}", "No event for answerTo {}", answerTo))
        if (target.kind !== 'question') throw new Error(tr('answerTo 必须指向 question 事件', "answerTo must reference a question"))
      }
      if (sourceEvent !== '' || supersedes !== '' || hasSpan) {
        throw new Error(tr('sourceEvent/supersedes/span 只能用在 question 事件上', "Only questions may have sourceEvent, supersedes or a span"))
      }
    } else {
      if (answerTo !== '') throw new Error(tr('只有 answer 事件可以带 answerTo', "Only answers may have answerTo"))
      if (messageId !== '') throw new Error(tr('只有 answer 事件可以带 messageId', "Only answers may have messageId"))
      if (kind !== 'question' && (sourceEvent !== '' || supersedes !== '' || hasSpan)) {
        throw new Error(tr('sourceEvent/supersedes/span 只能用在 question 事件上', "Only questions may have sourceEvent, supersedes or a span"))
      }
    }

    if (methodRef !== '' && !byId('methods', methodRef)) {
      throw new Error(fmt("methodRef 指向的形式案例不存在：{}", "No method for methodRef {}", methodRef))
    }
    if (sourceKind !== '' && !['he_asked', 'reconstructed'].includes(sourceKind)) {
      throw new Error(tr('sourceKind 只能是 he_asked / reconstructed', "sourceKind must be he_asked or reconstructed"))
    }
    if (sourceKind !== '' && kind !== 'question') throw new Error(tr('只有 question 事件可以带 sourceKind', "Only questions may have sourceKind"))
    if (follows !== '') {
      if (kind !== 'question') throw new Error(tr('只有 question 事件可以带 follows', "Only questions may have follows"))
      const target = byId('events', follows)
      if (!target) throw new Error(fmt("follows 指向的事件不存在：{}", "No event for follows {}", follows))
      if (!['question', 'answer'].includes(target.kind)) {
        throw new Error(tr('follows 必须指向一条 question 或 answer 事件', "follows must reference a question or answer"))
      }
    }
    if (supersedes !== '') {
      const target = byId('events', supersedes)
      if (!target || target.kind !== 'question') throw new Error(tr('question.supersedes 必须指向一条 question 事件', "question.supersedes must reference a question"))
    }

    const originalQuote = fields.quote
    let ownsTransaction = false
    let fullQuote = originalQuote
    if (kind === 'question' && sourceEvent !== '') {
      const source = byId('events', sourceEvent)
      if (!source || source.kind !== 'utterance') throw new Error(tr('question.sourceEvent 必须指向一条 utterance 事件', "question.sourceEvent must reference an utterance"))
      fullQuote = source.quote
    }
    if (hasSpan) {
      if (fullQuote === '') throw new Error(tr('给了 span 但找不到原话', "Missing quote for span"))
      if (!(quoteStart >= 0 && quoteEnd > quoteStart)) throw new Error(tr('span 必须满足 0 <= start < end', "Expected 0 <= start < end"))
      const chars = Array.from(fullQuote)
      if (quoteEnd > chars.length) throw new Error(fmt("span 超出原话长度：{} > {}", "Span exceeds quote length ({} > {})", quoteEnd, chars.length))
      fields.quote = chars.slice(quoteStart, quoteEnd).join('')
    } else {
      quoteStart = -1
      quoteEnd = -1
    }

    // question 没有显式 sourceEvent 但有原话：先建一条 utterance 承载完整原话。
    if (kind === 'question' && sourceEvent === '' && originalQuote !== '') {
      if (!adding) {
        db.exec('BEGIN IMMEDIATE')
        ownsTransaction = true
      }
      const utteranceId = `evt-${randomUUID()}`
      insertEvent.run(
        utteranceId, now(), workspace, sessionId, 'utterance', fields.object, fields.objectType, domains,
        '', '', '', '', '', '', '', '', originalQuote, '', '', '[]', '[]',
        '', '', -1, -1, 0, 0, '', '', '', '',
      )
      sourceEvent = utteranceId
    }

    const marks = questionMarkCount(fields.question)
    const needsSplit = kind === 'question' && marks >= 2 ? 1 : 0
    const needsReview = kind === 'question' && fields.question !== '' && fields.question === fields.quote && marks >= 2 ? 1 : 0
    const empty = [fields.object, fields.question, fields.grounds, fields.connection, fields.result, fields.open, fields.quote, fields.response]
      .every((value) => value === '')
    if (empty && kind !== 'utterance') throw new Error(tr('事件至少要有一个非空字段', "An event needs at least one nonempty field"))

    const id = `evt-${randomUUID()}`
    try {
      insertEvent.run(
        id, now(), workspace, sessionId, kind,
        fields.object, fields.objectType, domains,
        String(input?.form ?? '').slice(0, 400), String(input?.situation ?? '').slice(0, 400),
        fields.question, fields.grounds, fields.connection, fields.result, fields.open, fields.response, fields.quote,
        answerTo, methodRef, portraitRefs, links,
        fields.intent, kind === 'question' ? sourceEvent : '', quoteStart, quoteEnd,
        needsSplit, needsReview, kind === 'question' ? supersedes : '', kind === 'answer' ? messageId : '',
        kind === 'question' ? follows : '', kind === 'question' ? sourceKind : '',
      )
      if (ownsTransaction) db.exec('COMMIT')
    } catch (error) {
      if (ownsTransaction) {
        try {
          db.exec('ROLLBACK')
        } catch {
          /* ignore */
        }
      }
      throw error
    }
    return byId('events', id)
  }

  function recordPortrait(input) {
    const kind = String(input?.kind ?? '').trim()
    if (!PORTRAIT_KINDS.includes(kind)) throw new Error(fmt("portrait kind 必须是 {}", "Expected a portrait kind from {}", PORTRAIT_KINDS.join(' / ')))
    const content = String(input?.content ?? '').trim()
    if (content === '') throw new Error(tr('content 不能为空', "Content required"))
    const supersedes = String(input?.supersedes ?? '').trim()
    if (supersedes !== '' && !byId('portrait', supersedes)) {
      throw new Error(fmt("supersedes 指向的画像不存在：{}", "No portrait to supersede at {}", supersedes))
    }
    const id = `por-${randomUUID()}`
    insertPortrait.run(
      id, now(), kind,
      String(input?.topic ?? '').trim().slice(0, 80),
      content.slice(0, MAX_TEXT),
      JSON.stringify(Array.isArray(input?.evidence) ? input.evidence : normalizeDomains(input?.evidence)),
      supersedes,
      String(input?.source ?? (kind === 'self' ? 'self' : 'agent')),
      'active',
    )
    return byId('portrait', id)
  }

  function recordMethod(input) {
    const content = String(input?.content ?? '').trim()
    const form = String(input?.form ?? '').trim()
    if (content === '' || form === '') throw new Error(tr('method 需要 content（内容）与 form（形式）', "A method needs content and form"))
    const supersedes = String(input?.supersedes ?? '').trim()
    if (supersedes !== '' && !byId('methods', supersedes)) {
      throw new Error(fmt("supersedes 指向的形式案例不存在：{}", "No method to supersede at {}", supersedes))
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
    if (title === '' || location === '') throw new Error(tr('material 需要 title 与 location', "A material needs a title and location"))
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

  function recordGround(input) {
    const content = String(input?.content ?? '').trim()
    if (content === '') throw new Error(tr('ground 需要 content（一条可引用的根据）', "Provide the content of one citable ground"))
    const kind = String(input?.kind ?? 'other').trim().slice(0, 60) || 'other'
    const source = String(input?.source ?? '').trim().slice(0, 600)
    const note = String(input?.note ?? '').trim().slice(0, MAX_TEXT)
    const status = String(input?.status ?? 'active').trim()
    if (!GROUND_STATUS.includes(status)) throw new Error(fmt("ground status 必须是 {}", "Expected a ground status from {}", GROUND_STATUS.join(' / ')))
    const supersedes = String(input?.supersedes ?? '').trim()
    if (supersedes !== '') {
      const old = byId('grounds', supersedes)
      if (!old) throw new Error(fmt("supersedes 指向的根据不存在：{}", "No ground to supersede at {}", supersedes))
    }
    const sourceEvent = String(input?.sourceEvent ?? input?.source_event ?? '').trim()
    if (sourceEvent !== '' && !byId('events', sourceEvent)) {
      throw new Error(fmt("sourceEvent 指向的事件不存在：{}", "No event for sourceEvent {}", sourceEvent))
    }
    const id = `gnd-${randomUUID()}`
    addTogetherIfNeeded(() => {
      db.prepare(`
        INSERT INTO grounds (id, at, kind, content, source, note, status, supersedes, legacy, addressable, source_event)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)
      `).run(id, now(), kind, content.slice(0, MAX_TEXT), source, note, status, supersedes, sourceEvent)
      if (supersedes !== '') {
        db.prepare("UPDATE grounds SET status = 'superseded' WHERE id = ?").run(supersedes)
      }
    })
    return byId('grounds', id)
  }

  function lineGrounds(lineId) {
    return db.prepare(`
      SELECT g.*, ug.role AS use_role, ug.note AS use_note
      FROM understanding_grounds ug
      JOIN grounds g ON g.id = ug.ground_id
      WHERE ug.line_id = ?
      ORDER BY g.at
    `).all(lineId)
  }

  function lineLinks(lineId) {
    return db.prepare(`
      SELECT * FROM line_links
      WHERE from_line = ? OR to_line = ?
      ORDER BY at
    `).all(lineId, lineId)
  }

  function insertLinkCore(input) {
    const fromLine = String(input?.fromLine ?? input?.from_line ?? '').trim()
    const toLine = String(input?.toLine ?? input?.to_line ?? '').trim()
    const kind = String(input?.kind ?? '').trim().slice(0, 60)
    const note = String(input?.note ?? '').trim().slice(0, MAX_TEXT)
    const source = String(input?.source ?? 'agent').trim() || 'agent'
    if (fromLine === '' || toLine === '') throw new Error(tr('fromLine 与 toLine 都不能为空', "Both fromLine and toLine are required"))
    if (fromLine === toLine) throw new Error(tr('线不能链接到自己', "A line cannot link to itself"))
    if (kind === '') throw new Error(tr('link 需要 kind', "Link kind required"))
    if (!byId('understandings', fromLine)) throw new Error(fmt("fromLine 不存在：{}", "Unknown fromLine {}", fromLine))
    if (!byId('understandings', toLine)) throw new Error(fmt("toLine 不存在：{}", "Unknown toLine {}", toLine))
    const duplicate = db.prepare('SELECT id FROM line_links WHERE from_line = ? AND to_line = ? AND kind = ?')
      .get(fromLine, toLine, kind)
    if (duplicate) throw new Error(tr('这条链接已经存在', "This link already exists"))
    if (kind === 'contrasts_with') {
      const reverse = db.prepare('SELECT id FROM line_links WHERE from_line = ? AND to_line = ? AND kind = ?')
        .get(toLine, fromLine, kind)
      if (reverse) throw new Error(tr('contrasts_with 是双向关系，反向链接已经存在', "contrasts_with is symmetric. The reverse link already exists"))
    }
    const id = `lnk-${randomUUID()}`
    db.prepare(`
      INSERT INTO line_links (id, at, from_line, to_line, kind, note, source)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, now(), fromLine, toLine, kind, note, source)
    return db.prepare('SELECT * FROM line_links WHERE id = ?').get(id)
  }

  function insertGroundLinks(lineId, grounds) {
    if (grounds === undefined || grounds === null) return
    if (!Array.isArray(grounds)) throw new Error(tr('grounds 必须是数组', "grounds must be an array"))
    const seen = new Set()
    const stmt = db.prepare(`
      INSERT INTO understanding_grounds (line_id, ground_id, role, note)
      VALUES (?, ?, ?, ?)
    `)
    for (const item of grounds) {
      const groundId = String(item?.id ?? item?.groundId ?? '').trim()
      if (groundId === '') throw new Error(tr('grounds 里每项都要有 id', "Each ground needs an ID"))
      if (seen.has(groundId)) throw new Error(fmt("同一根据不能重复挂到一条线上：{}", "Duplicate ground on this line ({})", groundId))
      seen.add(groundId)
      const ground = byId('grounds', groundId)
      if (!ground) throw new Error(fmt("根据不存在：{}", "Unknown ground {}", groundId))
      if (ground.status !== 'active') throw new Error(fmt("根据不是 active，不能挂到线上：{}", "Only active grounds may be attached. Check {}", groundId))
      stmt.run(
        lineId,
        groundId,
        String(item?.role ?? '').trim().slice(0, 40),
        String(item?.note ?? '').trim().slice(0, MAX_TEXT),
      )
    }
  }

  function insertLineLinks(lineId, links) {
    if (links === undefined || links === null) return
    if (!Array.isArray(links)) throw new Error(tr('links 必须是数组', "links must be an array"))
    for (const item of links) {
      insertLinkCore({
        fromLine: lineId,
        toLine: item?.toLineId ?? item?.toLine ?? item?.to_line,
        kind: item?.kind,
        note: item?.note,
        source: item?.source,
      })
    }
  }

  function normalizeLineInput(input, old = null) {
    const questionId = String(input?.questionId ?? input?.question_id ?? old?.question_id ?? '').trim()
    const answerEventId = String(input?.answerEventId ?? input?.answer_event_id ?? old?.answer_event_id ?? '').trim()
    const status = String(input?.status ?? 'proposed').trim()
    if (!['proposed', 'open'].includes(status)) throw new Error(tr('新线/修订线只能写成 proposed 或 open', "New and revised lines must be proposed or open"))
    if (questionId === '') throw new Error(tr('line 需要 questionId', "A line needs questionId"))
    if (answerEventId === '') throw new Error(tr('line 需要 answerEventId', "A line needs answerEventId"))
    const question = byId('events', questionId)
    if (!question || question.kind !== 'question') throw new Error(tr('questionId 必须指向 question 事件', "questionId must reference a question"))
    const answer = byId('events', answerEventId)
    if (!answer || !['answer', 'utterance', 'totalization'].includes(answer.kind)) {
      throw new Error(tr('answerEventId 必须指向 answer/utterance/totalization 事件', "answerEventId must reference an answer, utterance or totalization"))
    }
    const connection = String(input?.connection ?? old?.connection ?? '').trim().slice(0, MAX_TEXT)
    const result = String(input?.result ?? old?.result ?? '').trim().slice(0, MAX_TEXT)
    const open = String(input?.open ?? old?.open ?? '').trim().slice(0, MAX_TEXT)
    if (status === 'proposed' && connection === '' && result === '') {
      throw new Error(tr('proposed 线至少要有一个非空的 connection 或 result', "A proposed line needs a connection or result"))
    }
    let spanStart = Number(input?.spanStart ?? input?.span_start ?? old?.span_start ?? -1)
    let spanEnd = Number(input?.spanEnd ?? input?.span_end ?? old?.span_end ?? -1)
    if (!Number.isInteger(spanStart) || !Number.isInteger(spanEnd)) throw new Error(tr('spanStart/spanEnd 必须是整数', "spanStart and spanEnd must be integers"))
    if ((spanStart >= 0 || spanEnd >= 0) && !(spanStart >= 0 && spanEnd > spanStart)) {
      throw new Error(tr('span 必须满足 0 <= start < end', "Expected 0 <= start < end"))
    }
    if (spanStart < 0) spanEnd = -1
    const note = String(input?.note ?? old?.note ?? '').trim().slice(0, MAX_TEXT)
    const supersedes = String(input?.supersedes ?? '').trim()
    return { questionId, answerEventId, status, connection, result, open, spanStart, spanEnd, note, supersedes }
  }

  function insertLineRow(line) {
    const id = `und-${randomUUID()}`
    db.prepare(`
      INSERT INTO understandings
        (id, at, question_id, answer_event_id, span_start, span_end, connection, result, open,
         status, supersedes, source, legacy, note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'agent', 0, ?)
    `).run(
      id, now(), line.questionId, line.answerEventId, line.spanStart, line.spanEnd,
      line.connection, line.result, line.open, line.status, line.supersedes, line.note,
    )
    return byId('understandings', id)
  }

  function recordLine(input) {
    const line = normalizeLineInput(input)
    line.supersedes = ''
    return addTogetherIfNeeded(() => {
      const row = insertLineRow(line)
      insertGroundLinks(row.id, input?.grounds)
      insertLineLinks(row.id, input?.links)
      return row
    })
  }

  function linkLines(input) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const row = insertLinkCore(input)
      db.exec('COMMIT')
      return row
    } catch (error) {
      try {
        db.exec('ROLLBACK')
      } catch {
        /* ignore */
      }
      throw error
    }
  }

  function reviseLine(input) {
    const old = byId('understandings', String(input?.lineId ?? input?.id ?? '').trim())
    if (!old) throw new Error(tr('要修订的线不存在', "Line to revise not found"))
    if (old.status === 'superseded') throw new Error(tr('这条线已经被取代，不能再修订', "Cannot revise a superseded line"))
    const line = normalizeLineInput({ ...input, supersedes: old.id }, old)
    const grounds = input?.grounds === undefined
      ? lineGrounds(old.id).map((g) => ({ id: g.id, role: g.use_role, note: g.use_note }))
      : input.grounds
    db.exec('BEGIN IMMEDIATE')
    try {
      const row = insertLineRow(line)
      insertGroundLinks(row.id, grounds)
      if (input?.links !== undefined) {
        insertLineLinks(row.id, input.links)
      } else {
        // 旧链接保留作历史；新线拿到端点改指后的副本（入边与出边都复制）。
        for (const link of lineLinks(old.id)) {
          if (link.from_line === old.id && link.to_line === old.id) continue
          const fromLine = link.from_line === old.id ? row.id : link.from_line
          const toLine = link.to_line === old.id ? row.id : link.to_line
          try {
            insertLinkCore({ fromLine, toLine, kind: link.kind, note: link.note, source: link.source })
          } catch (error) {
            if (!String(error?.message ?? '').includes(tr('已经存在', "already exists"))) throw error
          }
        }
      }
      db.prepare("UPDATE understandings SET status = 'superseded' WHERE id = ?").run(old.id)
      db.exec('COMMIT')
      return row
    } catch (error) {
      try {
        db.exec('ROLLBACK')
      } catch {
        /* ignore */
      }
      throw error
    }
  }

  const TABLE_OF = {
    event: 'events',
    portrait: 'portrait',
    method: 'methods',
    material: 'materials',
    line: 'understandings',
    ground: 'grounds',
  }

  function read(kind, id) {
    const table = TABLE_OF[kind]
    if (!table) throw new Error(tr('kind 只能是 event / portrait / method / material / line / ground', "Expected event, portrait, method, material, line or ground"))
    return byId(table, id)
  }

  /**
   * 删一条记录。学习记忆比项目记忆私人，所以删除要有一条能报出 id 的路。
   * 删疑问不会连带删回答；回答的 answer_to 指向空 id，读的时候看得出来。
   * 线/根据有替代关系时拒绝删除，免得把「谁取代了谁」删成悬空。
   */
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function forget(kind, id) {
    return transaction(() => removeRecord(kind, id))
  }

  function removeRecord(kind, id) {
    const table = TABLE_OF[kind]
    if (!table) throw new Error(tr('kind 只能是 event / portrait / method / material / line / ground / all', "Expected event, portrait, method, material, line, ground or all"))
    const key = String(id ?? '').trim()
    if (key === '') throw new Error(tr('id 不能为空', "ID required"))
    const row = byId(table, key)
    if (!row) return { kind, id: key, deleted: 0, referencesCleared: 0 }
    if(trial?.live && (kind==='line'||kind==='event')){
      const mapped=db.prepare(`SELECT 1 FROM ic_legacy WHERE
        (kind='line' AND original=?) OR (kind='message' AND original=?) LIMIT 1`)
      if(mapped.get(kind==='line'?key:'',row.message_id||''))throw Error('REVIEW')
    }

    if (kind === 'line') {
      if (row.supersedes) {
        throw new Error(tr('这是一条修订线；删掉它会让被它取代的旧线悬空。先处理旧线，或保留这条。', "Deleting this revision would orphan the previous line. Resolve the previous line first or keep this one."))
      }
      const successor = db.prepare('SELECT id FROM understandings WHERE supersedes = ?').get(key)
      if (successor) {
        throw new Error(fmt("这条线已被 {} 取代；先删除新线，或保留这条。", "Superseded by {}. Delete the new line first or keep this one.", successor.id))
      }
      let referencesCleared = 0
      db.prepare('DELETE FROM line_feedback WHERE line_id = ?').run(key)
      referencesCleared += Number(db.prepare('DELETE FROM understanding_grounds WHERE line_id = ?').run(key).changes ?? 0)
      referencesCleared += Number(db.prepare('DELETE FROM line_links WHERE from_line = ? OR to_line = ?').run(key, key).changes ?? 0)
      db.prepare('DELETE FROM understandings WHERE id = ?').run(key)
      return { kind, id: key, deleted: 1, referencesCleared }
    }

    if (kind === 'ground') {
      if (row.supersedes) {
        throw new Error(tr('这是一条纠正根据；删掉它会让被它取代的旧根据悬空。先处理旧根据，或保留这条。', "Deleting this correction would orphan the previous ground. Resolve that ground first or keep this one."))
      }
      const successor = db.prepare('SELECT id FROM grounds WHERE supersedes = ?').get(key)
      if (successor) {
        throw new Error(fmt("这条根据已被 {} 取代；先删除新根据，或保留这条。", "Superseded by {}. Delete the new ground first or keep this one.", successor.id))
      }
      const referencesCleared = Number(db.prepare('DELETE FROM understanding_grounds WHERE ground_id = ?').run(key).changes ?? 0)
      db.prepare('DELETE FROM grounds WHERE id = ?').run(key)
      return { kind, id: key, deleted: 1, referencesCleared }
    }

    // 删掉一条“纠正”会让它取代的旧判断重新生效；拒绝，并让他先处理旧条。
    if ((kind === 'portrait' || kind === 'method') && row.supersedes) {
      throw new Error(tr('这是一条纠正记录；删掉它会让被它取代的旧条重新生效。先删除旧条，或新增一条纠正。', "Removing this correction would reactivate the previous record. Remove the older one first or add a correction."))
    }

    if (kind === 'event') {
      const lineRef = db.prepare('SELECT id FROM understandings WHERE question_id = ? OR answer_event_id = ?').get(key, key)
      if (lineRef) {
        throw new Error(fmt("这条事件还挂着理解线 {}；先删线，再删事件。", "Remove line {} before deleting this event.", lineRef.id))
      }
      const sourceRef = db.prepare('SELECT id FROM events WHERE source_event = ?').get(key)
      if (sourceRef) {
        throw new Error(fmt("还有疑问 {} 指向这条发言；先删疑问，再删发言。", "Remove question {} before deleting this utterance.", sourceRef.id))
      }
      const groundRef = db.prepare('SELECT id FROM grounds WHERE source_event = ?').get(key)
      if (groundRef) {
        throw new Error(fmt("还有根据 {} 指向这条事件；先删根据，再删事件。", "Remove ground {} before deleting this event.", groundRef.id))
      }
    }

    let referencesCleared = 0
    if (kind === 'event') {
      referencesCleared += db.prepare('DELETE FROM question_set_items WHERE question_id = ?').run(key).changes
      referencesCleared += db.prepare("UPDATE events SET follows = '' WHERE follows = ?").run(key).changes
      referencesCleared += db.prepare("UPDATE events SET supersedes = '' WHERE supersedes = ?").run(key).changes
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
      throw new Error(tr('清空学习库要逐字确认：confirm 传 DELETE-ALL', "To clear the library, pass the exact confirmation DELETE-ALL in confirm"))
    }
    const tables = [
      'line_feedback', 'events', 'portrait', 'methods', 'materials', 'sessions',
      'understandings', 'grounds', 'understanding_grounds', 'line_links',
      'contract_checks', 'message_feedback', 'question_sets', 'question_set_items',
    ]
    return transaction(() => clearTables(tables))
  }

  function clearTables(tables) {
    const counts = {}
    let deleted = 0
    for (const table of tables) {
      const changes = Number(db.prepare(`DELETE FROM ${table}`).run().changes ?? 0)
      counts[table] = changes
      deleted += changes
    }
    return { kind: 'all', deleted, tables: counts }
  }

  function eventLine(e) {
    const head = `[${iso(e.at)}] ${e.kind}${e.object ? ` · ${e.object}` : ''}`
    const body = e.kind === 'question'
      ? provenance(e.source_kind) + e.question
      : (e.result || e.grounds || e.question || e.quote || e.response || e.situation || e.open)
    return `- ${head}（id=${e.id}）：${truncate(body, 220)}`
  }

  function portraitView({ topic = '', maxChars = 2400, scope = 'browse' } = {}) {
    const allRows = activeRows('portrait')
    if (allRows.length === 0) {
      return {
        text: tr('【学习者画像】\n画像还是空的。这是第一次进入问学：先了解他的学习方式、当前目标与状态，再开始；之后用 inquiry_record 记画像。', "[Learner portrait]\nNo portrait yet. Learn about this person’s approach, current goals and circumstances. Save relevant details with inquiry_record."),
        ids: [],
      }
    }
    // 手动浏览可看所有主题。自动注入时，未识别主题只取全局项，切题只补局部项。
    const visible = allRows.filter(r => {
      if (!r.topic || r.kind === 'language') return scope !== 'shift'
      if (!topic) return scope === 'browse'
      return r.topic.includes(topic) || topic.includes(r.topic)
        || (r.kind === 'observation' && r.content.includes(topic))
    })
    const weekAgo = now() - 7 * 86400000
    const groups = [
      ['boundary', tr('边界（不要做什么）', "Boundaries")],
      ['goal', tr('目标', "Goals")],
      ['state', tr('最近状态', "Recent circumstances"), 3],
      ['language', tr('语言（他用或他拒的词）', "Language and terminology")],
      ['self', tr('自我描述', "Self-description"), 6],
      ['observation', tr('最近观察', "Recent observations"), 8],
    ].map(([kind, title, limit]) => {
      const rows = visible.filter(r => r.kind === kind && (kind !== 'state' || r.at >= weekAgo))
        .slice(0, limit).map(r => {
          const date = ['state', 'self', 'observation'].includes(kind) ? `[${iso(r.at)}] ` : ''
          const tag = r.topic ? `（${r.topic}）` : ''
          const origin=r.source==='self'?tr('本人自述','self-report'):r.source==='material'?tr('材料','material'):tr('助手记录','agent record')
          return { id: r.id, line: `- ${date}${tag}[${origin}] ${r.content}` }
        })
      return { title, rows }
    }).filter(g => g.rows.length)
    if (!groups.length) {
      return { text: tr('【学习者画像】\n没有匹配的画像。', '[Learner portrait]\nNo matching entries.'), ids: [] }
    }
    const wrap = body => fmt("【学习者画像】\n这些是学习关系里的判断，不是他的属性；说不对就改。\n\n{}\n\n（来源分 self 与 observation；纠正＝新增一条并指向旧条，旧条不改。）", "[Learner portrait]\nThese judgments depend on context. Correct them when challenged.\n\n{}\n\nKeep self and observation distinct. Add corrections pointing to the old record and keep the original intact.", body)
    // 先给各类均分可用空间，再共享余量。按完整条目计费，标题、日期和换行都计入。
    const capacity = maxChars - wrap('').length
    let remaining = capacity
    const share = Math.floor(remaining / groups.length)
    for (const pass of ['share', 'spare']) {
      for (const group of groups) {
        let available = pass === 'share' ? share : remaining
        for (const row of group.rows) {
          if (row.selected) continue
          const cost = row.line.length + (group.started ? 1 : group.title.length + 1 + (remaining === capacity ? 0 : 2))
          if (cost > available) continue
          row.selected = true
          group.started = true
          remaining -= cost
          available -= cost
        }
      }
    }
    const ids = []
    const sections = []
    for (const group of groups) {
      const picked = group.rows.filter(r => r.selected)
      if (!picked.length) continue
      ids.push(...picked.map(r => r.id))
      sections.push([group.title, ...picked.map(r => r.line)].join('\n'))
    }
    const text = ids.length ? wrap(sections.join('\n\n'))
      : tr('画像条目超过本次预算。', 'No complete portrait entry fits the budget.')
    return { text, ids }
  }

  function methodLine(m, brief = true) {
    if (brief) {
      return `- ${m.content}｜${m.form}${m.conditions ? fmt("｜条件：{}", " · Conditions: {}", m.conditions) : ''}${m.effect ? fmt("｜结果：{}", " · Outcome: {}", m.effect) : ''}`
    }
    return fmt("- [id={}] 内容：{}\n  形式：{}\n  条件：{}\n  反应：{}\n  结果：{}", "- [id={}] Content: {}\n  Approach: {}\n  Conditions: {}\n  Response: {}\n  Outcome: {}", m.id, m.content, m.form, m.conditions || tr(tr(tr('未记', "Unrecorded"), "Unrecorded"), "Unrecorded"), m.response || tr(tr(tr('未记', "Unrecorded"), "Unrecorded"), "Unrecorded"), m.effect || tr(tr(tr('未记', "Unrecorded"), "Unrecorded"), "Unrecorded"))
  }

  function methodCases({ text = '', domains = [], k = 5 } = {}) {
    const rows = activeRows('methods').filter(m => m.conditions && m.effect)
    if (rows.length === 0) {
      return { text: tr('【形式案例 · 按条件取用】\n还没有形式案例；缺条件或效果的尝试只供手动查询。按内容与人现定形式。', "[Teaching cases · Check the conditions]\nNo complete cases yet. Retrieve attempts missing conditions or outcomes manually. Adapt to the learner and content."), ids: [] }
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
        text: tr('【形式案例 · 按条件取用】\n没有与当前话题匹配的案例；要看全部用 inquiry_methods，按内容与人现定形式。', "[Teaching cases · Check the conditions]\nNo matching cases. Use inquiry_methods to see all cases. Adapt to the learner and content."),
        ids: [],
      }
    }
    const lines = picked.map((x) => methodLine(x.m))
    const block = [
      tr('【形式案例 · 按条件取用】', "[Teaching cases · Check the conditions]"),
      tr('这些是过去的尝试，带条件与结果。先判断当前情境与条件是否相同；相同可参考，不同就换；用完记下这次的结果。', "Compare past conditions and outcomes with the current situation. Adapt or change the approach as needed and record what happens."),
      lines.join('\n'),
      tr('（没有匹配的案例就按内容与人现定形式。）', "(When nothing fits, choose a form suited to this learner and material.)"),
    ].join('\n')
    return { text: block, ids: picked.map((x) => x.m.id) }
  }

  function methodsView({ domain = '', text = '', k = 10 } = {}) {
    const rows = activeRows('methods')
    let picked = rows
    if (domain !== '') picked = picked.filter((m) => hasDomain(m.domains, domain))
    if (text !== '') {
      const tokens = tokenize(text)
      picked = picked
        .map((m) => ({ m, s: scoreText(m, tokens, ['content', 'form', 'conditions', 'response', 'effect']) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.m)
    }
    picked = picked.slice(0, k)
    if (picked.length === 0) return { text: tr('没有形式案例记录。', "No teaching cases yet."), ids: [] }
    return { text: picked.map((m) => methodLine(m, false)).join('\n'), ids: picked.map((m) => m.id) }
  }

  const { openQuestions, resume } = createRecall(db, { toRow, truncate, iso, tokenize, scoreText })

  function trace({ eventKind = '', object = '', domain = '', link = '', query = '', k = 10 } = {}) {
    const allEvents = all('events')
    const allLines = all('understandings')
    const allLinks = all('line_links')
    const eventById = new Map(allEvents.map(event => [event.id, event]))
    const questionOf = (line) => eventById.get(line.question_id)
    const inDomain = (event) => domain === '' || (Array.isArray(event?.domains) && hasDomain(event.domains, domain))
    const lineMatchesObject = (line) => {
      if (object === '') return true
      const question = questionOf(line)
      return String(question?.object ?? '').includes(object)
    }

    let eventRows = allEvents.filter((event) => {
      if (eventKind && event.kind !== eventKind) return false
      if (object !== '' && !String(event.object).includes(object)) return false
      return inDomain(event)
    })
    let lineRows = eventKind ? [] : allLines.filter((line) => inDomain(questionOf(line)) && lineMatchesObject(line))

    if (link !== '') {
      const lineIds = new Set(allLines.map((line) => line.id))
      const groundUses = db.prepare('SELECT line_id FROM understanding_grounds WHERE ground_id = ?').all(link)
      const touchedLines = new Set()
      if (lineIds.has(link)) touchedLines.add(link)
      for (const row of groundUses) touchedLines.add(row.line_id)
      for (const row of allLinks) {
        if (row.from_line === link) touchedLines.add(row.to_line)
        if (row.to_line === link) touchedLines.add(row.from_line)
      }
      for (const line of allLines) {
        if (line.question_id === link || line.answer_event_id === link || line.supersedes === link) touchedLines.add(line.id)
      }
      lineRows = lineRows.filter((line) => touchedLines.has(line.id))
      const related = new Set()
      for (const line of allLines) if (touchedLines.has(line.id)) {
        related.add(line.question_id)
        related.add(line.answer_event_id)
      }
      eventRows = eventRows.filter((event) =>
        event.id === link || event.answer_to === link || event.method_ref === link ||
        event.links.includes(link) || event.portrait_refs.includes(link) ||
        event.source_event === link || event.message_id === link || event.follows === link ||
        related.has(event.id))
    }

    const matches = new Map()
    const scores = new Map()
    if (query !== '') {
      const tokens = tokenize(query)
      const literal = query.trim().toLowerCase()
      if (literal && !tokens.latin.length && !tokens.grams.length) tokens.latin.push(literal)
      if (!eventKind) for (const g of db.prepare(`
        SELECT ug.line_id, g.content, g.source, g.status FROM understanding_grounds ug
        JOIN grounds g ON g.id=ug.ground_id
      `).all()) {
        const score = scoreText(g, tokens, ['content', 'source'])
        if (score > (matches.get(g.line_id)?.score ?? 0)) matches.set(g.line_id, { ...g, score })
      }
      for (const event of eventRows) {
        scores.set(event.id, scoreText(event, tokens, ['object', 'object_type', 'question', 'grounds',
          'connection', 'result', 'open', 'quote', 'response', 'intent', 'situation', 'form']))
      }
      for (const line of lineRows) {
        scores.set(line.id, scoreText(line, tokens, ['connection', 'result', 'open', 'note']) + (matches.get(line.id)?.score ?? 0))
      }
      eventRows = eventRows.filter(event => scores.get(event.id) > 0)
      lineRows = lineRows.filter(line => scores.get(line.id) > 0)
    }

    const lineSummary = (line) => {
      const question = questionOf(line)
      const head = question ? provenance(question.source_kind) + truncate(question.question || question.quote, 180) : line.question_id
      const match = matches.get(line.id)
      const extra = match ? fmt("｜据（{}）{}", " · Ground ({}) {}", match.status, truncate(match.content,120)) : ''
      return fmt("- [{}] 线 {}{}｜{}｜{}{}（id={}）", "- [{}] Line {}{} · {} · {}{} (id={})", iso(line.at), line.status, line.legacy ? ' legacy' : '', head, truncate(line.connection || line.result || line.open, 180), extra, line.id)
    }
    const rows = [
      ...eventRows.map((event) => ({ at: event.at, text: eventLine(event), id: event.id })),
      ...lineRows.map((line) => ({ at: line.at, text: lineSummary(line), id: line.id })),
    ].sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) || b.at - a.at).slice(0, k)
    if (rows.length === 0) return { text: tr('没有命中的事件或线。', "No matching events or lines."), ids: [] }
    return { text: rows.map((row) => row.text).join('\n'), ids: rows.map((row) => row.id) }
  }

  function describeLine(row) {
    const question = byId('events', row.question_id)
    const answer = row.answer_event_id ? byId('events', row.answer_event_id) : null
    const grounds = lineGrounds(row.id)
    const links = lineLinks(row.id)
    const feedback = db.prepare('SELECT at, previous, status FROM line_feedback WHERE line_id = ? ORDER BY seq').all(row.id)
    const lines = [
      fmt("理解线 {}", "Line of understanding {}", row.id),
      fmt("时间：{}｜状态：{}{}", "Time: {} · Status: {}{}", iso(row.at), row.status, row.legacy ? '｜legacy' : ''),
      question ? fmt("疑问：{}（id={}）", "Question: {} (id={})", question.question || question.quote, question.id) : fmt("疑问：{}（找不到）", "Question: {} (missing)", row.question_id),
      answer ? fmt("回答事件：{}（{}）", "Answer event: {} ({})", answer.id, answer.kind) : tr('回答事件：未记', "No answer event recorded"),
      row.connection ? fmt("连接：{}", "Reasoning: {}", row.connection) : '',
      row.result ? fmt("结果：{}", "Result: {}", row.result) : '',
      row.open ? fmt("仍开着：{}", "Still open: {}", row.open) : '',
      grounds.length
        ? fmt("根据：\n{}", "Grounds:\n{}", grounds.map((g) => `- ${g.content}（id=${g.id}，${g.status}）`).join('\n'))
        : tr('根据：未挂（旧根据可能在回答事件的 grounds 文本里）', "No linked grounds. Older grounds may remain in the answer event’s grounds text."),
      links.length
        ? fmt("线关系：\n{}", "Relations:\n{}", links.map((link) => `- ${link.from_line === row.id ? '→' : '←'} ${link.from_line === row.id ? link.to_line : link.from_line}（${link.kind}）`).join('\n'))
        : '',
      ...feedback.map(f => fmt("本人反馈 [{}] {} → {}", "Learner feedback [{}] {} → {}", iso(f.at), f.previous, f.status)),
      row.supersedes ? fmt("取代：{}", "Supersedes: {}", row.supersedes) : '',
      row.note ? fmt("备注：{}", "Note: {}", row.note) : '',
    ]
    return lines.filter(Boolean).join('\n')
  }

  function describeGround(row) {
    const uses = db.prepare(`
      SELECT u.id, u.question_id, u.status
      FROM understanding_grounds ug JOIN understandings u ON u.id = ug.line_id
      WHERE ug.ground_id = ? ORDER BY u.at
    `).all(row.id)
    return [
      fmt("根据 {}", "Ground {}", row.id),
      fmt("时间：{}｜类型：{}｜状态：{}{}", "Time: {} · Kind: {} · Status: {}{}", iso(row.at), row.kind, row.status, row.legacy ? '｜legacy' : ''),
      row.content,
      row.source ? fmt("出处：{}", "Source: {}", row.source) : '',
      row.note ? fmt("备注：{}", "Note: {}", row.note) : '',
      row.supersedes ? fmt("取代：{}", "Supersedes: {}", row.supersedes) : '',
      uses.length ? fmt("被这些线用过：{}", "Used by lines: {}", uses.map((u) => `${u.id}（${u.status}）`).join(tr('、', ', '))) : tr('还没有线用它。', "No lines reference this ground yet."),
    ].filter(Boolean).join('\n')
  }

  function describe(kind, row) {
    if (!row) return tr('没有这条记录。', "Record not found.")
    if (kind === 'line') return describeLine(row)
    if (kind === 'ground') return describeGround(row)
    if (kind === 'event') {
      const lines = [
        fmt("事件 {}", "Event {}", row.id),
        fmt("时间：{}｜类型：{}{}{}", "Time: {} · Kind: {}{}{}", iso(row.at), row.kind, row.object ? fmt("｜对象：{}", " · Object: {}", row.object) : '', row.object_type ? `（${row.object_type}）` : ''),
        row.intent ? fmt("意向：{}", "Intent: {}", row.intent) : '',
        row.domains.length ? fmt("领域：{}", "Domains: {}", row.domains.join(tr('、', ', '))) : '',
        row.form ? fmt("形式：{}", "Approach: {}", row.form) : '',
        row.situation ? fmt("情境：{}", "Situation: {}", row.situation) : '',
        row.question ? fmt("疑问：{}", "Question: {}", row.question) : '',
        row.grounds ? fmt("根据：{}", "Grounds: {}", row.grounds) : '',
        row.connection ? fmt("连接：{}", "Reasoning: {}", row.connection) : '',
        row.result ? fmt("结果：{}", "Result: {}", row.result) : '',
        row.open ? fmt("未答：{}", "Unanswered: {}", row.open) : '',
        row.response ? fmt("他的反应：{}", "Learner response: {}", row.response) : '',
        row.quote ? fmt("他的原话：{}", "Learner’s words: {}", row.quote) : '',
        row.source_event ? fmt("原话事件：{}", "Source utterance: {}", row.source_event) : '',
        row.quote_start >= 0 ? fmt("原话 span：{}-{}", "Quote span: {}–{}", row.quote_start, row.quote_end) : '',
        row.answer_to ? fmt("回答的是：{}", "Answers: {}", row.answer_to) : '',
        row.follows ? fmt("追问上一问/上一答：{}", "Follows: {}", row.follows) : '',
        row.source_kind ? fmt("来源：{}", "Source: {}", row.source_kind === 'he_asked' ? tr('他的发问', "Asked by the learner") : row.source_kind === 'reconstructed' ? tr('从陈述里提炼（不进动作栏）', "Inferred from a statement (excluded from feedback controls)") : row.source_kind) : '',
        row.message_id ? fmt("消息：{}", "Message: {}", row.message_id) : '',
        row.needs_split ? tr('标记：待拆分（多问句）', "Flag: Multiple questions to split") : '',
        row.needs_review ? tr('标记：待复核', "Flag: Needs review") : '',
        row.supersedes ? fmt("取代疑问：{}", "Supersedes question: {}", row.supersedes) : '',
        row.method_ref ? fmt("形式案例：{}", "Teaching case: {}", row.method_ref) : '',
        row.portrait_refs.length ? fmt("画像：{}", "Portrait: {}", row.portrait_refs.join(tr('、', ', '))) : '',
        row.links.length ? fmt("相关：{}", "Related: {}", row.links.join(tr('、', ', '))) : '',
      ]
      return lines.filter(Boolean).join('\n')
    }
    if (kind === 'portrait') {
      return [
        fmt("画像 {}", "Portrait {}", row.id),
        fmt("时间：{}｜类型：{}{}", "Time: {} · Kind: {}{}", iso(row.at), row.kind, row.topic ? fmt("｜主题：{}", " · Topic: {}", row.topic) : ''),
        fmt("来源：{}", "Source: {}", row.source),
        row.content,
        row.evidence.length ? fmt("证据：{}", "Evidence: {}", row.evidence.join(tr('、', ', '))) : '',
        row.supersedes ? fmt("取代：{}", "Supersedes: {}", row.supersedes) : '',
      ].filter(Boolean).join('\n')
    }
    if (kind === 'method') {
      return [
        fmt("形式案例 {}", "Teaching case {}", row.id),
        fmt("时间：{}", "Time: {}", iso(row.at)),
        fmt("内容：{}", "Content: {}", row.content),
        fmt("形式：{}", "Approach: {}", row.form),
        fmt("条件：{}", "Conditions: {}", row.conditions || tr('未记', "Unrecorded")),
        fmt("反应：{}", "Response: {}", row.response || tr('未记', "Unrecorded")),
        fmt("结果：{}", "Result: {}", row.effect || tr('未记', "Unrecorded")),
        row.domains.length ? fmt("领域：{}", "Domains: {}", row.domains.join(tr('、', ', '))) : '',
        row.evidence.length ? fmt("证据：{}", "Evidence: {}", row.evidence.join(tr('、', ', '))) : '',
        row.supersedes ? fmt("取代：{}", "Supersedes: {}", row.supersedes) : '',
      ].filter(Boolean).join('\n')
    }
    return [
      fmt("资料 {}", "Material {}", row.id),
      fmt("时间：{}", "Time: {}", iso(row.at)),
      fmt("标题：{}", "Title: {}", row.title),
      fmt("位置：{}", "Location: {}", row.location),
      fmt("用途：{}", "Use: {}", row.usage || tr('未记', "Unrecorded")),
      fmt("可信度：{}", "Reliability: {}", row.reliability || tr('未记', "Unrecorded")),
      fmt("坑：{}", "Caveats: {}", row.caveats || tr('未记', "Unrecorded")),
      row.domains.length ? fmt("领域：{}", "Domains: {}", row.domains.join(tr('、', ', '))) : '',
    ].filter(Boolean).join('\n')
  }

  function detectTopic(text) {
    const t = String(text ?? '')
    const known = new Set()
    for (const r of db.prepare('SELECT domains FROM events UNION SELECT domains FROM methods').all()) {
      for (const d of topicsFor(r).domains) known.add(d)
    }
    for (const r of db.prepare("SELECT DISTINCT topic FROM portrait WHERE topic<>''").all()) known.add(r.topic)
    let best = ''
    for (const d of known) {
      if (d && t.toLowerCase().includes(d.toLowerCase()) && d.length > best.length) best = d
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
      lastAssistantMessageId: row.last_assistant_message_id ?? '',
      updatedAt: row.updated_at,
    }
  }

  function saveSession(sessionId, patch = {}) {
    const id = String(sessionId ?? '')
    if (id === '') return null
    const cur = sessionState(id) ?? {
      workspace: '', topic: '', firstInjectedAt: null, lastMessageKey: '', lastAssistantMessageId: '',
    }
    sessionUpsert.run(
      id,
      patch.workspace === undefined ? cur.workspace : String(patch.workspace),
      patch.topic === undefined ? cur.topic : String(patch.topic),
      patch.firstInjectedAt === undefined ? cur.firstInjectedAt : patch.firstInjectedAt,
      patch.lastMessageKey === undefined ? cur.lastMessageKey : String(patch.lastMessageKey),
      now(),
      patch.lastAssistantMessageId === undefined ? cur.lastAssistantMessageId : String(patch.lastAssistantMessageId),
    )
    return sessionState(id)
  }

  /**
   * 当前启用的语言契约：active 的 language 画像按时间升序拼接，一行一条。
   * 没有契约返回空串；契约内容来自画像，不写死在代码里。
   */
  function languageContract() {
    return activeRows('portrait')
      .filter((row) => row.kind === 'language')
      .sort((a, b) => a.at - b.at)
      .map((row) => String(row.content ?? '').trim())
      .filter((content) => content !== '')
      .join('\n')
  }

  /**
   * 写一条契约检查结果。checks 是 contract.js 的返回值：
   * [{ rule, pass, detail }]。一条规则一行；只存事实，不算通过率。
   * kind 区分检查族：language（语言契约）／norm（其他约定，如先检索）。
   */
  function recordContractChecks(sessionId, messageId, turn, checks, kind = 'language') {
    const sid = String(sessionId ?? '').trim()
    const mid = String(messageId ?? '').trim()
    if (sid === '' || mid === '' || !Array.isArray(checks) || checks.length === 0) return 0
    const at = now()
    const rowTurn = Number.isInteger(turn) ? turn : 0
    const rowKind = String(kind ?? '').trim() === '' ? 'language' : String(kind).trim().slice(0, 40)
    let written = 0
    db.exec('BEGIN IMMEDIATE')
    try {
      for (const check of checks) {
        const rule = String(check?.rule ?? '').trim().slice(0, 80)
        if (rule === '') continue
        insertContractCheck.run(
          `chk-${randomUUID()}`,
          at,
          sid,
          mid,
          rowTurn,
          rowKind,
          rule,
          check?.pass ? 1 : 0,
          String(check?.detail ?? '').slice(0, 1000),
        )
        written++
      }
      db.exec('COMMIT')
    } catch (error) {
      try {
        db.exec('ROLLBACK')
      } catch {
        /* ignore */
      }
      throw error
    }
    return written
  }

  /** 某条助手消息上未通过的检查事实；只读，供下一轮注入一行。 */
  function latestContractFailures(sessionId, messageId) {
    const sid = String(sessionId ?? '').trim()
    const mid = String(messageId ?? '').trim()
    if (sid === '' || mid === '') return []
    return db.prepare(`
      SELECT rule, detail FROM contract_checks
      WHERE session_id = ? AND message_id = ? AND pass = 0
      ORDER BY at, rule
    `).all(sid, mid).map((row) => ({ rule: String(row.rule ?? ''), detail: String(row.detail ?? '') }))
  }

  /**
   * 会话名的中文提示：这个会话第一条疑问的对象（没有就用疑问原文），限 40 字。
   * 只用来在宿主给中文会话起了英文名时改回来；没有中文内容返回空串。
   */
  function titleHint(sessionId) {
    const sid = String(sessionId ?? '').trim()
    if (sid === '') return ''
    const row = db.prepare(`
      SELECT object, question FROM events
      WHERE session_id = ? AND kind = 'question'
      ORDER BY at ASC, rowid ASC
      LIMIT 1
    `).get(sid)
    if (!row) return ''
    const text = String(row.object ?? '').trim() || String(row.question ?? '').trim()
    if (text === '' || !/[\u3400-\u9fff]/.test(text)) return ''
    return text.replace(/\s+/g, ' ').slice(0, 40).trim()
  }

  /** 当前会话事件表的最大 rowid；一轮开始时取水位，提交时把这一轮写的 answer 绑到消息 id。 */  function maxEventRowId(sessionId) {
    const sid = String(sessionId ?? '').trim()
    if (sid === '') return 0
    const row = db.prepare('SELECT COALESCE(MAX(rowid), 0) AS n FROM events WHERE session_id = ?').get(sid)
    return Number(row?.n ?? 0)
  }

  /**
   * 把本轮新写的 answer 事件绑到最终 assistant message id。
   * 只绑 message_id 仍为空的 answer；legacy 线与显式绑过的行不动。
   */
  function bindAnswerEventsToMessage(sessionId, messageId, afterRowId = 0, prompts = []) {
    const sid = String(sessionId ?? '').trim()
    const mid = String(messageId ?? '').trim()
    if (sid === '' || mid === '') return 0
    const floor = Number.isFinite(Number(afterRowId)) ? Math.max(0, Math.floor(Number(afterRowId))) : 0
    // 只在同轮的原话与唯一一条真实用户消息吻合时留下定位编号。
    if (prompts.length) {
      const fresh=db.prepare("SELECT id,quote FROM events WHERE session_id=? AND rowid>? AND kind='utterance' AND message_id=''").all(sid,floor)
      const bind=db.prepare("UPDATE events SET message_id=? WHERE id=? AND message_id=''")
      for (const row of fresh) {
        const matches=prompts.filter(p=>p.id && row.quote && (p.text.trim()===row.quote || (row.quote.length>=8 && p.text.includes(row.quote))))
        if (matches.length===1) bind.run(matches[0].id,row.id)
      }
    }
    const result = db.prepare(`
      UPDATE events
      SET message_id = ?
      WHERE session_id = ? AND rowid > ? AND kind = 'answer' AND message_id = ''
    `).run(mid, sid, floor)
    return Number(result.changes ?? 0)
  }

  /** 一条助手消息对应的理解线：线的 answer 事件带着这条 message id。 */
  function linesForMessage(sessionId, messageId, includeGrounds = true) {
    const sid = String(sessionId ?? '').trim()
    const mid = String(messageId ?? '').trim()
    if (sid === '' || mid === '') return []
    return db.prepare(`
      SELECT u.id, u.at, u.status, u.connection, u.result, u.open,
             u.question_id, u.answer_event_id,
             q.question AS question, q.quote AS quote, q.object AS object, q.source_kind AS sourceKind
      FROM understandings u
      JOIN events a ON a.id = u.answer_event_id
      LEFT JOIN events q ON q.id = u.question_id
      WHERE a.session_id = ? AND a.message_id = ?
      ORDER BY u.at ASC, u.rowid ASC
    `).all(sid, mid).map((row) => ({
      id: row.id,
      at: row.at,
      status: row.status,
      connection: row.connection,
      result: row.result,
      open: row.open,
      questionId: row.question_id,
      answerEventId: row.answer_event_id,
      grounds: includeGrounds ? lineGrounds(row.id).map(({ id, content, status, source }) => ({ id, content, status, source })) : [],
      sourceKind: String(row.sourceKind ?? ''),
      question: String(row.question ?? '').trim() || String(row.object ?? '').trim() || String(row.quote ?? '').trim(),
    }))
  }

  function messageFeedbackFor(sessionId, messageId) {
    const sid = String(sessionId ?? '').trim()
    const mid = String(messageId ?? '').trim()
    if (sid === '' || mid === '') return null
    const row = db.prepare('SELECT verdict, note FROM message_feedback WHERE message_id = ? AND session_id = ?').get(mid, sid)
    return row ? { verdict: String(row.verdict ?? ''), note: String(row.note ?? '') } : null
  }

  /** 消息级认可：没有行＝中性；空 verdict 删除回中性。 */
  function setMessageFeedback(sessionId, messageId, verdictInput) {
    const sid = String(sessionId ?? '').trim()
    const mid = String(messageId ?? '').trim()
    if (sid === '' || mid === '') throw new Error(tr('sessionId/messageId 不能为空', "sessionId and messageId required"))
    const verdict = String(verdictInput ?? '').trim()
    if (!['', 'accepted', 'rejected'].includes(verdict)) throw new Error(tr('verdict 必须是 accepted、rejected 或空', "verdict must be accepted, rejected or empty"))
    if (verdict === '') {
      db.prepare('DELETE FROM message_feedback WHERE message_id = ? AND session_id = ?').run(mid, sid)
      return null
    }
    const existing = db.prepare('SELECT session_id FROM message_feedback WHERE message_id = ?').get(mid)
    if (existing && existing.session_id !== sid) throw new Error(tr('这条消息属于另一个会话', "This message belongs to another session"))
    db.prepare(`
      INSERT INTO message_feedback (message_id, at, session_id, verdict, note)
      VALUES (?, ?, ?, ?, '')
      ON CONFLICT(message_id) DO UPDATE SET
        at = excluded.at, session_id = excluded.session_id, verdict = excluded.verdict
    `).run(mid, now(), sid, verdict)
    return messageFeedbackFor(sid, mid)
  }

  /** 线级确认：只改属于这条消息、且未被取代的线。 */
  function setLineStatusForMessage(sessionId, messageId, lineId, statusInput) {
    const sid = String(sessionId ?? '').trim()
    const mid = String(messageId ?? '').trim()
    const id = String(lineId ?? '').trim()
    if (sid === '' || mid === '' || id === '') throw new Error(tr('sessionId/messageId/lineId 不能为空', "sessionId, messageId and lineId required"))
    const status = String(statusInput ?? '').trim()
    if (!['confirmed', 'rejected', 'proposed'].includes(status)) throw new Error(tr('无效的理解反馈', "Invalid understanding feedback"))
    return transaction(() => saveLineStatus(sid,mid,id,status))
  }

  function saveLineStatus(sid,mid,id,status) {
    const row = db.prepare(`
      SELECT u.id, u.status FROM understandings u
      JOIN events a ON a.id = u.answer_event_id
      WHERE u.id = ? AND a.session_id = ? AND a.message_id = ?
    `).get(id, sid, mid)
    if (!row) throw new Error(tr('这条理解线不属于这条消息', "This line does not belong to this message"))
    if (row.status === 'superseded') throw new Error(tr('这条线已被取代，不能再确认', "Cannot confirm a superseded line"))
    const initial = db.prepare('SELECT previous FROM line_feedback WHERE line_id = ? ORDER BY seq LIMIT 1').get(id)
    const restoreOpen = row.status === 'open' || initial?.previous === 'open'
    const next = status === 'proposed' && restoreOpen ? 'open' : status
    if (next !== row.status) {
      db.prepare('INSERT INTO line_feedback(line_id, at, previous, status) VALUES (?, ?, ?, ?)')
        .run(id, now(), row.status, next)
      db.prepare('UPDATE understandings SET status = ? WHERE id = ?').run(next, id)
    }
    return { line: byId('understandings', id) }
  }

  // Native feedback is only available for a stored answer in its original session.
  function replyForLine(id) {
    return db.prepare(`SELECT a.session_id AS sid, a.message_id AS mid FROM understandings u
      JOIN events a ON a.id=u.answer_event_id WHERE u.id=? AND a.kind='answer'
      AND a.message_id<>'' AND u.status<>'superseded'`).get(id)
  }

  // Read one explicitly shared example in a single SQLite snapshot. Leave all
  // private keys, history, evidence, other answers and unselected rows behind.
  function lessonSlice({sid,mid,lineId,portrait=[],methods=[],includeVerdict=false}){
    db.exec('BEGIN')
    try{
      validate()
      const reply=boundFeedback(sid,mid)
      const line=reply?.lines.find(item=>item.id===lineId)
      if(!line)throw Error('REVIEW')
      const profile=activeRows('portrait').filter(p=>portrait.includes(p.id) &&
        (p.kind!=='state'||p.at>=now()-7*86400000))
      const cases=activeRows('methods').filter(m=>methods.includes(m.id) && m.conditions && m.effect)
      const lesson={
        version:1,partial:true,question:line.question,
        explanation:{connection:line.connection,result:line.result},
        understand:line.status==='confirmed'?'yes':line.status==='rejected'?'no':null,
        endorse:includeVerdict && reply.verdict ? reply.verdict==='accepted'?'yes':'no' : null,
        portrait:profile.map(({kind,source,topic,content})=>({kind,source,topic,content})),
        methods:cases.map(({content,form,conditions,effect})=>({content,form,conditions,effect}))
      }
      db.exec('COMMIT')
      return lesson
    }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
  }

  function boundFeedback(sid,mid,includeGrounds=false) {
    if (!sid || !mid || !db.prepare("SELECT 1 FROM events WHERE kind='answer' AND session_id=? AND message_id=? LIMIT 1").get(sid,mid)) return null
    const lines=linesForMessage(sid,mid,includeGrounds).filter(l=>l.sourceKind==='he_asked' && l.status!=='superseded')
    return { lines, verdict:messageFeedbackFor(sid,mid)?.verdict||'' }
  }

  function applyFeedback(sid,mid,{lineId,previous,choice}) {
    return transaction(()=>{
      const reply=boundFeedback(sid,mid)
      if(!reply)throw Error('Missing answer')
      if(lineId){
        const line=reply.lines.find(l=>l.id===lineId)
        if(!line||line.status!==previous||!['confirmed','rejected'].includes(choice))throw Error('Stale line')
        saveLineStatus(sid,mid,lineId,choice===previous?'proposed':choice)
      }else{
        if(reply.verdict!==previous||!['accepted','rejected'].includes(choice))throw Error('Stale reply')
        setMessageFeedback(sid,mid,choice===previous?'':choice)
      }
    })
  }

  function feedbackDigest(sid, mid) {
    const verdict = messageFeedbackFor(sid,mid)?.verdict
    const parts = []
    if (verdict) parts.push(verdict === 'accepted' ? tr('认可上一条回复', "Endorsed the last reply") : tr('不认可上一条回复', "Disagreed with the last reply"))
    const lines = linesForMessage(sid, mid).filter(l => l.sourceKind === 'he_asked')
    const adopted = new Set(lines.filter(l => l.status === 'confirmed' && l.grounds.every(g => g.status === 'active')).map(l => l.questionId))
    for (const l of lines) {
      if (l.status !== 'rejected' || adopted.has(l.questionId)) continue
      parts.push(tr('本人标记不理解：', "Marked unclear: ") + truncate(l.question,100) + '｜' + truncate(l.open || l.connection || l.result,120))
      if (parts.length >= 4) break
    }
    return parts.length ? tr('【上一条回复的反馈】', "[Feedback on the last reply] ") + parts.join(tr('；', '. ')) + tr('。只在相关时接着讲，尊重当前意向。', ". Continue only if relevant. Respect the learner’s current intent.") : ''
  }

  function actionView(sessionId, messageId) {
    return { lines: linesForMessage(sessionId, messageId), feedback: messageFeedbackFor(sessionId, messageId) }
  }

  // -------------------------------------------------------------------------
  // 问题集（0.7.3）：把一组疑问存成「选中的一组」，只是索引，不是层级。
  // -------------------------------------------------------------------------

  function setCounts() {
    const rows = db.prepare('SELECT set_id AS setId, COUNT(*) AS n FROM question_set_items GROUP BY set_id').all()
    return new Map(rows.map((row) => [String(row.setId), Number(row.n)]))
  }

  function listQuestionSets() {
    const counts = setCounts()
    return db.prepare(`
      SELECT id, at, name, note, session_id AS sessionId, updated_at AS updatedAt
      FROM question_sets ORDER BY updated_at DESC, at DESC
    `).all().map((row) => ({
      id: String(row.id),
      at: Number(row.at) || 0,
      name: String(row.name ?? ''),
      note: String(row.note ?? ''),
      sessionId: String(row.sessionId ?? ''),
      updatedAt: Number(row.updatedAt) || 0,
      count: counts.get(String(row.id)) ?? 0,
    }))
  }

  function normalizeIds(value) {
    const list = Array.isArray(value) ? value : normalizeDomains(value)
    const out = []
    for (const raw of list) {
      const id = String(raw ?? '').trim()
      if (id === '' || out.includes(id)) continue
      out.push(id)
    }
    return out
  }

  /** 每条必须是已存在的 question 事件；不是疑问、或不存在，就报错，不静默跳过。 */
  function assertQuestions(ids) {
    for (const id of ids) {
      const row = byId('events', id)
      if (!row) throw new Error(fmt("疑问事件不存在：{}", "Question not found: {}", id))
      if (row.kind !== 'question') throw new Error(fmt("只能把 question 事件放进问题集：{}", "Only questions can be added to sets. Check {}", id))
    }
  }

  function readQuestionSet(setId) {
    const id = String(setId ?? '').trim()
    if (id === '') return null
    const set = db.prepare(`
      SELECT id, at, name, note, session_id AS sessionId, updated_at AS updatedAt
      FROM question_sets WHERE id = ?
    `).get(id)
    if (!set) return null
    const items = db.prepare(`
      SELECT i.question_id AS questionId, i.ord, i.note,
             q.question, q.object, q.at, q.follows, q.source_kind AS sourceKind
      FROM question_set_items i
      LEFT JOIN events q ON q.id = i.question_id
      WHERE i.set_id = ? ORDER BY i.ord, i.rowid
    `).all(id).map((row) => ({
      questionId: String(row.questionId),
      ord: Number(row.ord) || 0,
      note: String(row.note ?? ''),
      question: String(row.question ?? ''),
      object: String(row.object ?? ''),
      at: Number(row.at) || 0,
      follows: String(row.follows ?? ''),
      sourceKind: String(row.sourceKind ?? ''),
    }))
    return {
      id: String(set.id),
      at: Number(set.at) || 0,
      name: String(set.name ?? ''),
      note: String(set.note ?? ''),
      sessionId: String(set.sessionId ?? ''),
      updatedAt: Number(set.updatedAt) || 0,
      count: items.length,
      items,
    }
  }

  function createQuestionSet({ name, note = '', sessionId = '', questionIds = [] } = {}) {
    const title = String(name ?? '').trim().slice(0, 120)
    if (title === '') throw new Error(tr('问题集需要 name', "Question set name required"))
    const ids = normalizeIds(questionIds)
    assertQuestions(ids)
    const id = `qset-${randomUUID()}`
    const at = now()
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare('INSERT INTO question_sets (id, at, name, note, session_id, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, at, title, String(note ?? '').slice(0, MAX_TEXT), String(sessionId ?? ''), at)
      const insertItem = db.prepare('INSERT INTO question_set_items (set_id, question_id, ord, note) VALUES (?, ?, ?, ?)')
      ids.forEach((questionId, index) => insertItem.run(id, questionId, index, ''))
      db.exec('COMMIT')
    } catch (error) {
      try {
        db.exec('ROLLBACK')
      } catch {
        /* ignore */
      }
      throw error
    }
    return readQuestionSet(id)
  }

  function addToQuestionSet(setId, questionIds, note = '') {
    const set = readQuestionSet(setId)
    if (!set) throw new Error(fmt("问题集不存在：{}", "Question set not found: {}", setId))
    const ids = normalizeIds(questionIds)
    assertQuestions(ids)
    const next = set.items.reduce((max, item) => Math.max(max, item.ord + 1), 0)
    const insertItem = db.prepare('INSERT INTO question_set_items (set_id, question_id, ord, note) VALUES (?, ?, ?, ?)')
    let added = 0
    db.exec('BEGIN IMMEDIATE')
    try {
      ids.forEach((questionId, index) => {
        if (set.items.some((item) => item.questionId === questionId)) return
        insertItem.run(set.id, questionId, next + index, String(note ?? '').slice(0, MAX_TEXT))
        added++
      })
      db.prepare('UPDATE question_sets SET updated_at = ? WHERE id = ?').run(now(), set.id)
      db.exec('COMMIT')
    } catch (error) {
      try {
        db.exec('ROLLBACK')
      } catch {
        /* ignore */
      }
      throw error
    }
    return { added, set: readQuestionSet(set.id) }
  }

  function removeQuestionSet(setId) {
    const set = readQuestionSet(setId)
    if (!set) throw new Error(fmt("问题集不存在：{}", "Question set not found: {}", setId))
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare('DELETE FROM question_set_items WHERE set_id = ?').run(set.id)
      db.prepare('DELETE FROM question_sets WHERE id = ?').run(set.id)
      db.exec('COMMIT')
    } catch (error) {
      try {
        db.exec('ROLLBACK')
      } catch {
        /* ignore */
      }
      throw error
    }
    return { id: set.id, removed: set.count }
  }

  /**
   * 写一份 artifacts 笔记。文件名带时间戳，重名加序号；内容由调用方给（Markdown 正本），
   * 这里只管落盘。返回路径与字节数，不读回。
   */
  function writeNote({ name = 'note', content = '' } = {}) {
    const dir = defaultArtifactDir(homeDir)
    mkdirSync(dir, { recursive: true })
    const title = String(name ?? 'note').trim() || 'note'
    const safe = title
      .replace(/[\\/:*?"<>|\s]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'note'
    const date = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
    let path = join(dir, `${stamp}-${safe}.md`)
    let suffix = 1
    while (true) {
      try {
        writeFileSync(path, String(content ?? ''), { encoding: 'utf8', flag: 'wx' })
        break
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
        path = join(dir, `${stamp}-${safe}-${++suffix}.md`)
      }
    }
    return { path, bytes: Buffer.byteLength(String(content ?? ''), 'utf8') }
  }

  // 折起的面板只需要当前会话条数。不要随每次进入会话加载全库正文。
  function viewSummary(sessionId) {
    const counts = db.prepare(`
      SELECT COUNT(*) AS lines FROM understandings u JOIN events a ON a.id=u.answer_event_id
      JOIN events q ON q.id=u.question_id
      WHERE (a.session_id=? OR q.session_id=?) AND u.status<>'superseded'
        AND u.question_id NOT IN (SELECT supersedes FROM events WHERE supersedes<>'')
    `).get(sessionId, sessionId)
    counts.unanswered = db.prepare(`SELECT COUNT(*) AS n FROM events q
      WHERE q.session_id=? AND q.kind='question'
        AND NOT EXISTS (SELECT 1 FROM events a WHERE a.kind='answer' AND a.answer_to=q.id)
        AND NOT EXISTS (SELECT 1 FROM understandings u WHERE u.question_id=q.id AND u.status<>'superseded')
        AND q.id NOT IN (SELECT supersedes FROM events WHERE supersedes<>'')`).get(sessionId).n
    return { counts, groups: [], entries: [], summary: true }
  }

  /**
   * 使用层（0.7.0）的只读取数：会话、线（带疑问原文）、线的根据、线间关系。
   * 过滤、分轴与分档都在 view.js 里做，这里只把 SQL 集中一处、一次取全。
   */
  function viewRows() {
    const own=!db.isTransaction
    if(own)db.exec('BEGIN')
    try{return readViewRows()}finally{if(own)db.exec('ROLLBACK')}
  }

  function readViewRows() {
    const sessions = db.prepare(`
      SELECT session_id AS id, workspace, topic,
             first_injected_at AS firstAt, updated_at AS updatedAt
      FROM sessions ORDER BY updated_at DESC
    `).all()
    // 追问链要读疑问本身，包括还没回答、还没建线的那条；line 只是挂在疑问上的成果。
    const questions = db.prepare(`
      SELECT id, at, session_id AS sessionId, question, object, object_type AS objectType,
             quote, intent, domains, follows, supersedes, source_kind AS sourceKind, needs_review AS needsReview,
             (SELECT quote FROM events u WHERE u.id=events.source_event) AS sourceQuote
      FROM events WHERE kind = 'question' ORDER BY at ASC, rowid ASC
    `).all()
    const answers = db.prepare(`
      SELECT id, answer_to AS questionId, session_id AS sessionId, at, result, connection, quote, response, situation, grounds, open
      FROM events WHERE kind = 'answer' ORDER BY at ASC, rowid ASC
    `).all()
    const lines = db.prepare(`
      SELECT u.id, u.at, u.status, u.connection, u.result, u.open AS openText, u.supersedes,
             u.question_id AS questionId, u.answer_event_id AS answerId,
             q.question, q.quote, q.object, q.object_type AS objectType, q.intent, q.domains, q.source_kind AS sourceKind,
             a.session_id AS sessionId, a.message_id AS messageId, a.situation, a.response
      FROM understandings u
      JOIN events a ON a.id = u.answer_event_id
      LEFT JOIN events q ON q.id = u.question_id
      ORDER BY u.at DESC, u.rowid DESC
    `).all()
    const grounds = db.prepare(`
      SELECT ug.line_id AS lineId, ug.role, ug.note, g.id, g.kind, g.content, g.source, g.status
      FROM understanding_grounds ug
      JOIN grounds g ON g.id = ug.ground_id
      ORDER BY g.at
    `).all()
    const links = db.prepare(`
      SELECT from_line AS fromLine, to_line AS toLine, kind, note
      FROM line_links ORDER BY at
    `).all()
    const sets = listQuestionSets()
    const setItems = db.prepare(`
      SELECT set_id AS setId, question_id AS questionId FROM question_set_items ORDER BY set_id, ord
    `).all()
    return { sessions, questions, answers, lines, grounds, links, sets, setItems }
  }

  /**
   * 首轮注入画像与形式案例，切换话题补该主题的画像与案例，明确接续时另给候选。
   * 同一条消息重复进入（同一轮的后续步骤）只算一次。
   * @returns {{text: string, sections: {name: string, text: string}[], ids: string[], kind: 'first'|'topic-shift'|'resume', topic: string} | null}
   */
  function buildInjection({ text = '', sid = '', cwd = '', messageId = '' } = {}) {
    const state = sessionState(sid)
    // Reconcile the teaching material independently of the wording of a question.
    // Only opaque digests are retained, never a second copy of the portrait.
    const revision=messageKey(JSON.stringify([
      db.prepare('SELECT id,status FROM portrait ORDER BY id').all(),
      db.prepare('SELECT id FROM methods ORDER BY id').all()
    ]))
    const turn=messageKey(messageId?'id:'+messageId:text)
    const key=turn+'|'+revision
    const [last,prior]=state?.lastMessageKey?.split('|')??[]
    if(state && (messageId?last===turn:state.lastMessageKey===key))return null
    const changed=state && prior!==revision
    const topic = detectTopic(text)
    const first = !state || state.firstInjectedAt === null
    const recalled = resume(text, topic)
    if (first) {
      const p = portraitView({ topic, scope: 'first' })
      const m = methodCases({ text })
      saveSession(sid, { workspace: cwd, topic, firstInjectedAt: now(), lastMessageKey: key })
      return {
        text: [p.text, m.text, recalled?.text].filter(Boolean).join('\n\n'),
        sections: [
          { name: tr('学习者画像', "Learner portrait"), text: p.text },
          { name: tr('形式案例', "Teaching cases"), text: m.text },
          ...(recalled ? [{ name: tr('接续候选', "Possible starting points"), text: recalled.text }] : []),
        ],
        ids: [...p.ids, ...m.ids, ...(recalled?.ids ?? [])],
        kind: 'first',
        topic,
      }
    }
    const shift = topic !== '' && topic !== state.topic
    if (!shift && !recalled && !changed) {
      saveSession(sid, { lastMessageKey: key })
      return null
    }
    const sections = []
    const ids = []
    function add(name, block) {
      if (!block.ids.length) return
      sections.push({ name, text: block.text })
      ids.push(...block.ids)
    }
    if(changed){
      const current=topic || state.topic
      const notice=tr('画像或教学案例有更新。历史提示仅供追溯，先以本人当下意向为准。缺项不要沿用旧判断。',
        'Portrait or teaching cases changed. Check current intent. Do not carry forward superseded or missing items.')
      sections.push({name:tr('接续更新','Updated context'),text:notice})
      add(tr('学习者画像','Learner portrait'),portraitView({topic:current,scope:'first'}))
      add(tr('形式案例','Teaching cases'),methodCases({text,domains:current?[current]:[]}))
    }else if (shift) {
      add(tr('学习者画像', 'Learner portrait'), portraitView({ topic, scope: 'shift' }))
      add(fmt("形式案例 · {}", "Teaching cases · {}", topic), methodCases({ text, domains: [topic] }))
    }
    if (recalled) add(tr('接续候选', 'Possible starting points'), recalled)
    saveSession(sid, { topic: topic || state.topic, lastMessageKey: key })
    if (!sections.length) return null
    return {
      text: sections.map(s => s.text).join('\n\n'), sections, ids,
      kind: recalled ? 'resume' : changed?'updated':'topic-shift', topic:topic||state.topic,
    }
  }

  function stats() {
    const tables = [
      'line_feedback', 'events', 'portrait', 'methods', 'materials', 'sessions',
      'understandings', 'grounds', 'understanding_grounds', 'line_links',
      'contract_checks', 'message_feedback', 'question_sets', 'question_set_items',
    ]
    const rows = tables.map((table) => ({
      table,
      count: Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n ?? 0),
    }))
    return { dbPath, version: Number(db.prepare('SELECT user_version AS v FROM pragma_user_version').get()?.v ?? 0), rows }
  }

  function close() {
    try {
      db.close()
    } catch {
      /* ignore */
    }
  }

  return checked({
    dbPath,
    graph:opts=>readGraph(db,opts),
    migration,
    addTogether,
    recordEvent,
    recordPortrait,
    recordMethod,
    recordMaterial,
    recordGround,
    recordLine,
    linkLines,
    reviseLine,
    lineGrounds,
    lineLinks,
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
    languageContract,
    recordContractChecks,
    latestContractFailures,
    titleHint,
    maxEventRowId,
    // Small, session-scoped deduplication index. Counts are signals to inspect
    // a line, never proof of coverage or of the learner's understanding.
    reflectionRows(sid, floor) {
      return db.prepare(`
        SELECT kind,id,substr(coalesce(nullif(question,''),nullif(result,''),nullif(quote,''),object),1,32) AS label,
          (SELECT count(*) FROM understandings u WHERE u.question_id=e.id OR u.answer_event_id=e.id) AS n
        FROM events e WHERE session_id=? AND rowid>? ORDER BY rowid DESC LIMIT 9
      `).all(sid,floor)
    },
    bindAnswerEventsToMessage,
    linesForMessage,
    messageFeedbackFor,
    setMessageFeedback,
    setLineStatusForMessage,
    feedbackDigest,
    actionView,
    boundFeedback,
    listQuestionSets,
    readQuestionSet,
    createQuestionSet,
    addToQuestionSet,
    removeQuestionSet,
    writeNote,
    viewRows,
    viewSummary,
    buildInjection,
    stats,
    close,
  })
}

function messageKey(text) {
  const s = String(text ?? '')
  return `${s.length}:${createHash('sha256').update(s).digest('hex').slice(0, 32)}`
}
