/**
 * v3 → v4 迁移自检。
 * 运行：node test/migration-v4.mjs
 *
 * 覆盖：备份、sessions 不改名、加列、needs_split/needs_review、legacy 线、
 * 不迁旧根据、幂等、migration 返回值。
 */

import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openMemory } from '../memory.js'
import { createHarness } from './harness.mjs'

const { check, done } = createHarness('migration-v4')

const V3_SCHEMA = `
CREATE TABLE events (
  id TEXT PRIMARY KEY, at INTEGER NOT NULL, workspace TEXT NOT NULL DEFAULT '',
  session_id TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, object TEXT NOT NULL DEFAULT '',
  object_type TEXT NOT NULL DEFAULT '', domains TEXT NOT NULL DEFAULT '[]', form TEXT NOT NULL DEFAULT '',
  situation TEXT NOT NULL DEFAULT '', question TEXT NOT NULL DEFAULT '', grounds TEXT NOT NULL DEFAULT '',
  connection TEXT NOT NULL DEFAULT '', result TEXT NOT NULL DEFAULT '', open TEXT NOT NULL DEFAULT '',
  response TEXT NOT NULL DEFAULT '', quote TEXT NOT NULL DEFAULT '', answer_to TEXT NOT NULL DEFAULT '',
  method_ref TEXT NOT NULL DEFAULT '', portrait_refs TEXT NOT NULL DEFAULT '[]', links TEXT NOT NULL DEFAULT ''
);
CREATE TABLE portrait (
  id TEXT PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, topic TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL, evidence TEXT NOT NULL DEFAULT '[]', supersedes TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'agent'
);
CREATE TABLE methods (
  id TEXT PRIMARY KEY, at INTEGER NOT NULL, content TEXT NOT NULL, form TEXT NOT NULL,
  response TEXT NOT NULL DEFAULT '', effect TEXT NOT NULL DEFAULT '', conditions TEXT NOT NULL DEFAULT '',
  domains TEXT NOT NULL DEFAULT '[]', evidence TEXT NOT NULL DEFAULT '[]', supersedes TEXT NOT NULL DEFAULT ''
);
CREATE TABLE materials (
  id TEXT PRIMARY KEY, at INTEGER NOT NULL, title TEXT NOT NULL, location TEXT NOT NULL,
  usage TEXT NOT NULL DEFAULT '', reliability TEXT NOT NULL DEFAULT '', caveats TEXT NOT NULL DEFAULT '',
  domains TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE sessions (
  session_id TEXT PRIMARY KEY, workspace TEXT NOT NULL DEFAULT '', topic TEXT NOT NULL DEFAULT '',
  first_injected_at INTEGER, last_message_key TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL
);
`

const root = mkdtempSync(join(tmpdir(), 'dsh-inquiry-migrate-'))
const home = join(root, 'v3')
mkdirSync(home, { recursive: true })
const dbPath = join(home, 'learn.db')
const db = new DatabaseSync(dbPath)
db.exec(V3_SCHEMA)
db.prepare(`
  INSERT INTO events (id, at, kind, object, object_type, question, quote, grounds, connection, result, answer_to)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`).run('evt-q1', 1, 'question', '对象一', 'idea', '为什么？还有呢？', '为什么？还有呢？', '', '', '', '')
db.prepare(`
  INSERT INTO events (id, at, kind, object, object_type, question, quote)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`).run('evt-q2', 2, 'question', '对象二', 'knowledge', '普通问题？', '普通问题？')
db.prepare(`
  INSERT INTO events (id, at, kind, object, grounds, connection, result, answer_to)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`).run('evt-a1', 3, 'answer', '对象一', '根据一；根据二', '连接一', '结果一', 'evt-q1')
db.prepare(`
  INSERT INTO events (id, at, kind, object, grounds, result)
  VALUES (?, ?, ?, ?, ?, ?)
`).run('evt-a2', 4, 'answer', '无目标', '无目标根据', '无目标结果')
db.prepare(`
  INSERT INTO events (id, at, kind, object, grounds)
  VALUES (?, ?, ?, ?, ?)
`).run('evt-o1', 5, 'observation', '观察对象', '观察根据')
db.prepare(`
  INSERT INTO events (id, at, kind, object, question, quote)
  VALUES (?, ?, ?, ?, ?, ?)
`).run('evt-q3', 6, 'question', '未答对象', '一直没答的问题？', '一直没答的问题？')
db.prepare(`
  INSERT INTO sessions (session_id, workspace, topic, first_injected_at, last_message_key, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
`).run('s1', 'ws', '数学分析', 11, 'abc', 12)
db.prepare(`
  INSERT INTO sessions (session_id, workspace, topic, first_injected_at, last_message_key, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
`).run('s2', 'ws', '操作系统', 21, 'def', 22)
db.prepare(`
  INSERT INTO portrait (id, at, kind, topic, content, source)
  VALUES (?, ?, ?, ?, ?, ?)
`).run('por-lang', 7, 'language', '', '标题与术语给英文即可，正文全中文。', 'self')
db.exec('PRAGMA user_version = 3')
db.close()

const mem = openMemory({ homeDir: home })
try {
  const stats = mem.stats()
  const counts = Object.fromEntries(stats.rows.map((row) => [row.table, row.count]))
  console.log('  migration:', JSON.stringify(mem.migration))
  console.log('  counts:', JSON.stringify(counts))

  check('version is 6', stats.version === 6, String(stats.version))
  check('migration reports from 3', mem.migration?.from === 3, JSON.stringify(mem.migration))
  check('legacy lines = 1', mem.migration?.legacyLines === 1, JSON.stringify(mem.migration))
  check('legacy questions = 1', mem.migration?.legacyQuestions === 1, JSON.stringify(mem.migration))
  check('legacy grounds = 0', mem.migration?.legacyGrounds === 0, JSON.stringify(mem.migration))
  check('needs_split = 1', mem.migration?.needsSplit === 1, JSON.stringify(mem.migration))
  check('needs_review = 2', mem.migration?.needsReview === 2, JSON.stringify(mem.migration))
  check('sessions kept', counts.sessions === 2, JSON.stringify(counts))
  check('events kept', counts.events === 6, JSON.stringify(counts))
  check('one legacy line', counts.understandings === 1, JSON.stringify(counts))
  check('no legacy grounds rows', counts.grounds === 0, JSON.stringify(counts))
  check('old grounds kept in event text', mem.read('event', 'evt-a1')?.grounds === '根据一；根据二')
  check('old question text kept', mem.read('event', 'evt-q1')?.question === '为什么？还有呢？')
  check('q1 needs_split', mem.read('event', 'evt-q1')?.needs_split === 1)
  check('q1 needs_review', mem.read('event', 'evt-q1')?.needs_review === 1)
  check('q2 is not flagged', mem.read('event', 'evt-q2')?.needs_split === 0 && mem.read('event', 'evt-q2')?.needs_review === 0)
  check('no-target answer flagged', mem.read('event', 'evt-a2')?.needs_review === 1)
  check('s1 last_message_key kept', mem.sessionState('s1')?.lastMessageKey === 'abc')
  check('s1 first_injected_at kept', mem.sessionState('s1')?.firstInjectedAt === 11)

  const tableProbe = new DatabaseSync(dbPath, { readOnly: true })
  const tableNames = new Set(tableProbe.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table'",
  ).all().map((row) => row.name))
  tableProbe.close()
  check('sessions was not renamed', !tableNames.has('sessions_v1'), [...tableNames].join(','))
  check('new tables exist', ['understandings', 'grounds', 'understanding_grounds', 'line_links', 'contract_checks', 'message_feedback', 'question_sets', 'question_set_items']
    .every((name) => tableNames.has(name)))
  check('old questions marked unknown', mem.read('event', 'evt-q1')?.source_kind === 'unknown', String(mem.read('event', 'evt-q1')?.source_kind))
  check('old questions have no follows edge', mem.read('event', 'evt-q1')?.follows === '', String(mem.read('event', 'evt-q1')?.follows))

  const backups = readdirSync(home).filter((name) => name.startsWith('learn.v3-backup-') && name.endsWith('.db'))
  check('backup file exists', backups.length === 1, backups.join(','))
  if (backups.length > 0) {
    const probe = new DatabaseSync(join(home, backups[0]), { readOnly: true })
    const integrity = probe.prepare('PRAGMA integrity_check').get()
    const backupVersion = Number(probe.prepare('SELECT user_version AS v FROM pragma_user_version').get()?.v ?? 0)
    probe.close()
    check('backup integrity ok', integrity?.integrity_check === 'ok', JSON.stringify(integrity))
    check('backup is v3', backupVersion === 3, String(backupVersion))
    check('migration reports the backup', mem.migration?.backupPath.endsWith(backups[0]) === true, mem.migration?.backupPath)
  }

  const legacyLineId = mem.trace({ link: 'evt-a1', k: 20 }).ids.find((id) => id.startsWith('und-'))
  const line = mem.read('line', legacyLineId ?? '')
  check('legacy line is readable', line?.legacy === 1 && line?.status === 'proposed', JSON.stringify(line))
  const open = mem.openQuestions({ k: 30 })
  check('open groups show unanswered 2', open.text.includes('【未答】2'), open.text.slice(0, 200))
  check('open groups show old answer 1', open.text.includes('【旧回答 · 未确认】1'), open.text.slice(0, 400))
  const unansweredSection = open.text.split('【旧回答')[0]
  check('old answer is not in the unanswered group', !unansweredSection.includes('为什么？还有呢？'))
} finally {
  mem.close()
}

// 幂等：第二次打开不再迁移、不再建线。
const again = openMemory({ homeDir: home })
try {
  check('second open does not migrate again', again.migration === null, JSON.stringify(again.migration))
  const counts = Object.fromEntries(again.stats().rows.map((row) => [row.table, row.count]))
  check('second open keeps one legacy line', counts.understandings === 1, JSON.stringify(counts))
} finally {
  again.close()
  rmSync(root, { recursive: true, force: true })
}

done()
