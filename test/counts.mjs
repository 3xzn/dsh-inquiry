#!/usr/bin/env node
/**
 * 测试数与文档的对账。
 *
 * 套件自己打印 `<名字>: <N> checks, all passed`（见 test/harness.mjs）。
 * 对照两语 README 的版本与测试计数，同时检查工具索引、手动命令和本地链接。
 * 对不上就退出 1，并写出「哪一处写的是多少、实际是多少」。
 *
 * `standard-drift` 要本机装了 DSH 才能比，数目随机器而变，所以只跑、不计入总数。
 * 改完测试直接跑 `node test/counts.mjs`（也就是 npm test），按实际总数同步两份 README。
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const SUITES = ['client-entry', 'contract', 'selfcheck', 'wirecheck', 'actions', 'views', 'migration-v4', 'continuity', 'library', 'go']

function run(file) {
  try {
    return { ok: true, out: execFileSync(process.execPath, [join(root, 'test', file)], { encoding: 'utf8' }) }
  } catch (error) {
    return { ok: false, out: String(error.stdout ?? '') + String(error.stderr ?? '') }
  }
}

let total = 0
for (const name of SUITES) {
  const { ok, out } = run(`${name}.mjs`)
  const match = out.match(/^([a-z0-9-]+): (\d+) checks, all passed$/m)
  if (!ok || match === null || match[1] !== name) {
    console.log(out.trimEnd())
    console.error(`\ncounts: ${name} 没有全过；上面是它的输出。单独跑：node test/${name}.mjs`)
    process.exit(1)
  }
  console.log(`  ${name}: ${match[2]} checks`)
  total += Number(match[2])
}
console.log(`\n  ${SUITES.length} 个套件，共 ${total} 项`)

const drift = run('standard-drift.mjs')
const driftCount = drift.out.match(/^standard-drift: (\d+) checks, all passed$/m)
if (!drift.ok || !driftCount) {
  console.error(drift.out.trimEnd())
  console.error('counts: standard-drift 未通过，请检查 DSH_INSTALL_DIR 和预设插件清单。')
  process.exit(1)
}
console.log(/^\s*SKIP\s/m.test(drift.out)
  ? '  standard-drift: 跳过（本机没找到 DSH；不计入总数）'
  : `  standard-drift: ${driftCount[1]} 项（要本机装 DSH；不计入总数）`)

const places = [
  ['README.md 徽章', 'README.md', /badge\/tests-(\d+)-/],
  ['README.md 正文', 'README.md', /(\d+) checks in total/],
  ['README.zh-CN.md 徽章', 'README.zh-CN.md', /badge\/tests-(\d+)-/],
  ['README.zh-CN.md 正文', 'README.zh-CN.md', /全量 (\d+) 项/],
]

const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const version = manifest.version
// Derive documented names from the host and preset declarations, including the compact name:'…' form.
const toolSource = ['host.js', 'preset.js', 'batch.js'].map(file => readFileSync(join(root, file), 'utf8')).join('\n')
const tools = [...toolSource.matchAll(/^\s*name:\s*['"](inquiry_\w+)['"]/gm)].map(match => match[1])
const commands = [...toolSource.matchAll(/^const \w+_COMMAND\s*=\s*['"](inquiry-[\w-]+)['"]/gm)].map(match => '/' + match[1])
if (!tools.length || !commands.length) throw new Error('无法读取工具或命令名，请检查声明格式')
let failed = false
for (const file of ['README.md', 'README.zh-CN.md']) {
  const source = readFileSync(join(root, file), 'utf8')
  const indexed = new Set([...source.matchAll(/^\|\s*`(inquiry_\w+)`\s*\|/gm)].map(match => match[1]))
  for (const name of tools) {
    if (!indexed.has(name)) {
      console.error(file, '工具索引缺少', name)
      failed = true
    }
  }
  for (const name of indexed) {
    if (!tools.includes(name)) {
      console.error(file, '索引中有未注册的工具', name)
      failed = true
    }
  }
  for (const name of commands) {
    if (!source.includes('`' + name + '`')) {
      console.error(file, '缺少手动命令', name)
      failed = true
    }
  }
  if (!source.includes('badge/version-' + version + '-')) {
    console.error(file, '版本号与 package.json 不一致')
    failed = true
  }
  for (const [,path] of source.matchAll(/\]\(([^#)]+)\)/g)) {
    if (path.startsWith('https://') || path.startsWith('.github/')) continue
    if (!existsSync(join(root,path))) {
      console.error(file, '找不到本地文档或图片',path)
      failed = true
    }
  }
}
for (const [label, file, pattern] of places) {
  const found = readFileSync(join(root, file), 'utf8').match(pattern)
  if (found === null) {
    console.error(`  ${label}: 未找到预期的测试计数`)
    failed = true
  } else if (Number(found[1]) !== total) {
    console.error(`  ${label}: 写的是 ${found[1]}，实际是 ${total}`)
    failed = true
  }
}

if (failed) {
  console.error(`\ncounts: 请检查上面的文档差异。当前测试总数为 ${total}。`)
  process.exit(1)
}
console.log(`\ncounts: ${total} 项，两语 README 已核对 ${tools.length} 个工具和 ${commands.length} 条手动命令`)
