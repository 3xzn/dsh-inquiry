#!/usr/bin/env node
/**
 * 问学预设的 child 列表是 standard.patch.yml 的手抄本。
 * DSH 升级后 standard 可能多一行、少一行、改名；这份自检把它查出来，免得问学少一个工具而没人知道。
 *
 * 口径：
 *   - 读已装 DSH 的 `node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml`，
 *     与本地 `cordis.patch.yml` 里 `preset-inquiry` 那一行的 `config.plugins` 比 id。
 *   - `WHITELIST` 是故意没抄的行（本模式不做插件装卸，回标准模式），缺了不算错。
 *   - standard 里有、问学里没有、又不在白名单 → 失败，并写清缺哪几行。
 *   - 问学里有、standard 里没有 → 只打印，不算错（自己多一行 inquiry-memory 是正常的）。
 *   - 未指定目录且找不到 DSH→ 打印 SKIP 并退出 0。
 *
 * 读 app.asar 不解包：asar 头是 [uint32 4][uint32 headerSize][uint32 jsonLen][json][offset/size 数据]，
 * 这里按头里的 offset/size 只读目标文件。这样不需要 Electron，也能在纯 Node 下跑。
 *
 * 环境变量：DSH_INSTALL_DIR — DSH 安装目录，或直接指向 app.asar。显式指定的目录无效会失败；
 * 本仓不写死任何本机安装路径。
 * 运行：DSH_INSTALL_DIR=<安装目录> node test/standard-drift.mjs
 */

import { openSync, readSync, closeSync, readFileSync, statSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHarness } from './harness.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const packageRoot = join(here, '..')

/** 问学故意没抄的 standard 行：本模式不做插件装卸，回标准模式。 */
const WHITELIST = ['tool-plugin-manager', 'tool-plugin-market']

const STANDARD_INNER = 'node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml'

const { check, done } = createHarness('standard-drift')

/** 取 `plugins:` 下面第一层 `- id:`，按缩进判层级（group 的 config 里那层不算）。 */
function pluginsOf(source) {
  const lines = String(source ?? '').split(/\r?\n/)
  const start = lines.findIndex((line) => /^\s*plugins:\s*$/.test(line))
  if (start < 0) throw new Error('没有找到 plugins: 行')
  const indent = lines[start].match(/^(\s*)/)[1].length
  const ids = []
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]
    if (line.trim() === '') continue
    const lead = line.match(/^(\s*)/)[1].length
    if (lead <= indent) break
    const match = line.match(/^\s*-\s*id:\s*['"]?([^\s'"]+)['"]?\s*$/)
    if (match && lead === indent + 2) ids.push(match[1])
  }
  return ids
}

/** 从 app.asar 里读一个文件，不解包整个归档。 */
function readAsarTree(asarPath) {
  const fd = openSync(asarPath, 'r')
  try {
    // 头：[uint32 4][uint32 headerSize][uint32 4][uint32 jsonSize][json...]，数据区从 8 + headerSize 开始
    const head = Buffer.alloc(20)
    readSync(fd, head, 0, 20, 0)
    const headerSize = head.readUInt32LE(4)
    const jsonSize = head.readUInt32LE(12)
    if (jsonSize <= 0 || jsonSize > 64 * 1024 * 1024) throw new Error(`asar 头不像 asar：jsonSize=${jsonSize}`)
    const jsonBuf = Buffer.alloc(jsonSize)
    readSync(fd, jsonBuf, 0, jsonSize, 16)
    return { tree: JSON.parse(jsonBuf.toString('utf8')), headerSize }
  } finally {
    closeSync(fd)
  }
}

function readAsarFile(asarPath, innerPath) {
  const fd = openSync(asarPath, 'r')
  try {
    const { tree, headerSize } = readAsarTree(asarPath)
    let node = tree
    for (const segment of innerPath.split('/').filter(Boolean)) {
      node = node?.files?.[segment]
      if (!node) throw new Error(`asar 里没有 ${innerPath}`)
    }
    if (node.files) throw new Error(`${innerPath} 是目录`)
    const base = 8 + headerSize
    const buf = Buffer.alloc(node.size)
    readSync(fd, buf, 0, node.size, base + Number(node.offset))
    return buf.toString('utf8')
  } finally {
    closeSync(fd)
  }
}

/**
 * 预设里写下的包名在整个安装里存不存在。
 *
 * 0.7.3 真机翻车的原因：DSH 2.0.25 把 `@deepseek-ai/dsh-tool-office` 改名成
 * `@deepseek-ai/dsh-tool-document`，预设还写着旧名，`mountPreset` 抛
 * `ModuleNotFoundError`，整个求索模式起不来。只比 id 抓不到这种错，必须比包名。
 */
function packageNamesOf(source) {
  const names = []
  for (const match of String(source ?? '').matchAll(/^\s*name:\s*['"]?(@deepseek-ai\/[^'"\s]+)['"]?\s*$/gm)) {
    const full = match[1]
    const parts = full.split('/')
    const pkg = parts.slice(0, 2).join('/')
    if (!names.includes(pkg)) names.push(pkg)
  }
  return names
}

/** 预设行里的插件包必须在安装的 node_modules 里；本地包（dsh-inquiry）与 cordis:group 跳过。 */
function missingPackages(source, tree) {
  const missing = []
  for (const name of packageNamesOf(source)) {
    const [scope, pkg] = name.split('/')
    if (!tree?.files?.node_modules?.files?.[scope]?.files?.[pkg]) missing.push(name)
  }
  return missing
}

function candidates() {
  const out = []
  const dir = String(process.env.DSH_INSTALL_DIR ?? '').trim()
  if (dir !== '') {
    out.push(dir)
    out.push(join(dir, 'resources', 'app.asar'))
  }else{
    out.push(packageRoot,process.cwd())
  }
  return [...new Set(out)]
}

/** @returns {{source: string, where: string} | null} */
function readStandard() {
  for (const candidate of candidates()) {
    for(const modules of [join(candidate,'node_modules'),candidate,join(candidate,'..','..')]){
      for(const bundle of ['dsh-sdk-preset','dsh-web-app']){
        const where=join(modules,'@deepseek-ai',bundle,'presets','standard.patch.yml')
        if(existsSync(where))return {source:readFileSync(where,'utf8'),where,modules}
      }
    }
    try {
      if (!statSync(candidate).isFile()) continue
    } catch {
      continue
    }
    if (!candidate.toLowerCase().endsWith('.asar')) continue
    try {
      return { source: readAsarFile(candidate, STANDARD_INNER), where: `${candidate}!${STANDARD_INNER}` }
    } catch {
      /* 这个候选里没有，换下一个 */
    }
  }
  return null
}

const standard = readStandard()
const legacy=standard && /workflow-ptc/.test(standard.source)&&pluginsOf(standard.source).includes('delegation')
const localSource = readFileSync(join(packageRoot, legacy&&existsSync(join(packageRoot,'compat/dsh03.yml'))?'compat/dsh03.yml':'cordis.patch.yml'), 'utf8')
const local = pluginsOf(localSource)
check('local preset list parses', local.length > 0, `got ${local.length}`)
check('preset name is bilingual', /^\s*name:\s*求索模式 · Inquiry\s*$/m.test(localSource))
check('local list carries inquiry-memory', local.includes('inquiry-memory'))
check('local list writes down the whitelist', WHITELIST.every((id) => !local.includes(id)), local.filter((id) => WHITELIST.includes(id)).join(','))

if (standard === null) {
  if(process.env.DSH_INSTALL_DIR) throw new Error('DSH_INSTALL_DIR was specified but standard.patch.yml could not be read')
  console.log('  SKIP  没有找到已装的 DSH（设 DSH_INSTALL_DIR 指向安装目录或 app.asar）；跳过漂移比对')
} else {
  const ids = pluginsOf(standard.source)
  console.log(`  info  standard: ${ids.length} 行（${standard.where}）`)
  check('standard list parses', ids.length > 0, `got ${ids.length}`)

  const missing = ids.filter((id) => !local.includes(id) && !WHITELIST.includes(id))
  const extra = local.filter((id) => !ids.includes(id))
  check('no standard row missing from inquiry', missing.length === 0, `缺 ${missing.join(', ')}`)
  if (extra.length > 0) console.log(`  info  问学多出的行（正常）：${extra.join(', ')}`)
  console.log(`  info  白名单（故意没抄）：${WHITELIST.join(', ')}`)

  // 只比 id 抓不到改名：0.7.3 的 tool-office → tool-document 就是这样漏过去的。
  const absent = standard.modules ? packageNamesOf(localSource).filter(name=>{
    if(existsSync(join(standard.modules,name,'package.json')))return false
    try{createRequire(standard.where).resolve(name);return false}catch{return true}
  }) : missingPackages(localSource,readAsarTree(standard.where.split('!')[0]).tree)
  check('every preset package is installed', absent.length === 0, `缺包 ${absent.join(', ')}`)
}

done()
