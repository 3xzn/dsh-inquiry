#!/usr/bin/env node
/**
 * 测试数与文档的对账。
 *
 * 套件自己打印 `<名字>: <N> checks, all passed`（见 test/harness.mjs）。
 * 这里把常跑套件跑一遍、汇总，再对两语 README 的四处数字：徽章与正文。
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
const SUITES = ['client-entry', 'contract', 'selfcheck', 'wirecheck', 'actions', 'views', 'migration-v4', 'continuity', 'library']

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
console.log(/SKIP/.test(drift.out)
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
let failed = false
for (const file of ['README.md', 'README.zh-CN.md']) {
  const source = readFileSync(join(root, file), 'utf8')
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
    console.error(`  ${label}: 没找到数字（期望的写法见 docs/CONTRIBUTING？不，见本脚本）`)
    failed = true
  } else if (Number(found[1]) !== total) {
    console.error(`  ${label}: 写的是 ${found[1]}，实际是 ${total}`)
    failed = true
  }
}

if (failed) {
  console.error(`\ncounts: 数字对不上。把两语 README 的徽章与正文都改成 ${total} 再提交。`)
  process.exit(1)
}
console.log(`\ncounts: ${total} 项，两语 README 的四处数字一致`)
