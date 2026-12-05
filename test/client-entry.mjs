#!/usr/bin/env node
/**
 * 发布前的接线检查：客户端半边到底会不会被宿主发出来。
 *
 * 宿主的 client-modules（E:\DSH NEXT 里 @deepseek-ai/dsh-client-modules 的
 * src/index.ts resolveMeta → src/client/manifest.ts exactPackageSpecifier）只把
 * **名字正好是包名**的 Loader 行当成客户端行；带 "/" 的子路径行（`pkg/host`、
 * `pkg/preset`）一律返回 undefined，不读 dsh.client、不发 bundle。
 *
 * 0.5.0–0.5.8 的两行是 `dsh-inquiry/host` / `dsh-inquiry/preset`，所以 client.js
 * 从来没被发到浏览器，折叠在任何地方都不会运行。这个测试钉住三件事：
 *   ① 包声明了 dsh.client.platform = web，导出的 ./client 文件在；
 *   ② cordis.patch.yml 里至少有一行的 name 正好是包名；
 *   ③ 这一行解析到的包根（exports["."] / main）是宿主半边。
 *
 * 它测的是"接线"，不是"折叠对不对"；折叠本身由 test/fold-fixture.html 用真实标记验。
 */

import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
let failures = 0

function check(name, ok, detail = '') {
  if (ok) {
    console.log('  ok   ' + name)
  } else {
    failures++
    console.log('  FAIL ' + name + (detail === '' ? '' : ' — ' + detail))
  }
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8')

// ① manifest：客户端声明与导出
check('declares dsh.client.platform = web', pkg.dsh?.client?.platform === 'web',
  'dsh.client.platform=' + JSON.stringify(pkg.dsh?.client?.platform))
const clientRel = pkg.exports?.['./client']
check('exports ./client', typeof clientRel === 'string',
  'exports["./client"]=' + JSON.stringify(clientRel))
check('./client file exists', typeof clientRel === 'string' && existsSync(join(root, clientRel)),
  String(clientRel))

// ② 有一行 name 正好等于包名（不是 pkg/host 这种子路径）
const rowNames = [...patch.matchAll(/^\s*name:\s*'([^']+)'\s*$/gm)].map(match => match[1])
check('bundle patch mounts the bare package name', rowNames.includes(pkg.name),
  'rows=' + JSON.stringify(rowNames.filter(name => name.startsWith(pkg.name))))

// ③ 包根导出的就是宿主半边（客户端行能不能成立，看的是包根）
const mainRel = pkg.main
const dotRel = pkg.exports?.['.']
check('package root resolves to a file', typeof mainRel === 'string' && existsSync(join(root, mainRel)),
  'main=' + JSON.stringify(mainRel))
check('exports["."] is the host half', dotRel === './' + String(mainRel).replace(/^\.\//, ''),
  'exports["."]=' + JSON.stringify(dotRel) + ' main=' + JSON.stringify(mainRel))
check('host half still exports ./preset separately',
  typeof pkg.exports?.['./preset'] === 'string' && existsSync(join(root, pkg.exports['./preset'])),
  String(pkg.exports?.['./preset']))

// 浏览器端的工厂 id 必须等于包名，否则 boot graph 里的行对不上
const client = readFileSync(join(root, clientRel ?? 'client.js'), 'utf8')
check('client factory id equals the package name', client.includes(`id: '${pkg.name}'`),
  'looking for id: ' + pkg.name)

try { pkg.version } catch { /* version 只用于显示 */ }

console.log('')
if (failures > 0) {
  console.log(failures + ' FAILED')
  process.exit(1)
}
console.log('ALL CHECKS PASSED')
