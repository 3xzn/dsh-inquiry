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
import vm from 'node:vm'
import { createHarness } from './harness.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const { check, done } = createHarness('client-entry')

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
check('client registers the assistant action slot', client.includes('conversation.chat.assistant-actions'),
  'missing assistant-actions slot')
check('client calls the inquiry action route', client.includes('/api/dsh-inquiry/action'))
check('action host file is shipped', Array.isArray(pkg.files) && pkg.files.includes('actions.js'),
  'files=' + JSON.stringify(pkg.files))

// 客户端工厂的 slot 接线：不渲染 React，只验 apply 注册了哪两个 slot。
let captured = null
const styleStub = () => ({ style: {}, setAttribute() {}, appendChild() {}, remove() {} })
const documentStub = {
  getElementById: () => null,
  createElement: styleStub,
  head: { appendChild() {} },
  documentElement: { appendChild() {} },
}
const sandbox = {
  console,
  setTimeout,
  clearTimeout,
  document: documentStub,
  window: {
    document: documentStub,
    setTimeout,
    clearTimeout,
    __ModuleLoader__: { load: (definition) => { captured = definition } },
  },
}
vm.runInNewContext(client, sandbox)
const factory = captured
const reactStub = {
  createElement: (type, props, children) => ({ type, props, children }),
  useState: (value) => [value, () => {}],
  useEffect: () => {},
  useRef: () => ({ current: null }),
}
const defined = factory.factory((name) => (name === 'react' ? reactStub : {}))
const registrations = []
const slotDefs = []
const slotComponents = []
const slots = {
  inject: (name, callback) => {
    registrations.push(name)
    const dispose = callback()
    return typeof dispose === 'function' ? dispose : () => {}
  },
  register: (definition, component) => {
    slotDefs.push(definition)
    slotComponents.push(component)
    return () => {}
  },
}
defined.apply({ slots })
check('client apply registers the composer dock', registrations.includes('conversation.composer.dock'))
check('client apply registers the action slot', registrations.includes('conversation.chat.assistant-actions'))
check('action slot id is stable', slotDefs.some((definition) => definition.id === 'dsh-inquiry-actions'),
  JSON.stringify(slotDefs.map((definition) => definition.id)))
check('viewer registers in the composer dock', slotDefs.some((definition) => definition.id === 'dsh-inquiry-viewer'),
  JSON.stringify(slotDefs.map((definition) => definition.id)))

// 动作栏组件定义在 factory 外面，必须拿到 factory 里 require 的 React——
// 0.6.2 真机上它引用了一个不存在的全局 React，整个槽直接崩掉（slot.crashed）。
const actionIndex = slotDefs.findIndex((definition) => definition.id === 'dsh-inquiry-actions')
check('action component is registered', actionIndex >= 0)

/**
 * 按 hook 顺序预置 useState：view, known, open, busy, failure, pos, tick。
 * 组件拿到的 React 是 factory 里那一份，所以重跑一次 client.js、把 ReactRef 指到
 * 带预置状态的 stub 上，再调组件。
 */
function renderWith(states, props = { sessionId: 'sess-1', messageId: 'msg-1' }, slotId = 'dsh-inquiry-actions') {
  let index = 0
  const react = {
    createElement: (type, properties, children) => ({ type, props: properties, children }),
    useState: (value) => {
      const preset = index < states.length ? states[index] : value
      index++
      return [preset, () => {}]
    },
    useEffect: () => {},
    useRef: () => ({ current: '' }),
  }
  let capturedFactory = null
  const windowStub = {
    document: documentStub,
    setTimeout,
    clearTimeout,
    __ModuleLoader__: { load: (definition) => { capturedFactory = definition } },
  }
  vm.runInNewContext(readFileSync(join(root, 'client.js'), 'utf8'), { ...sandbox, window: windowStub })
  if (capturedFactory === null) throw new Error('client factory was not registered')
  const definition = capturedFactory.factory((name) => (name === 'react' ? react : {}))
  const registry = []
  const components = []
  definition.apply({
    slots: {
      inject: (name, callback) => { callback(); return () => {} },
      register: (slotDefinition, component) => {
        registry.push(slotDefinition)
        components.push(component)
        return () => {}
      },
    },
  })
  const at = registry.findIndex((slotDefinition) => slotDefinition.id === slotId)
  return components[at](props)
}

const lineStates = [
  { lines: [{ id: 'l1', question: '为什么 δ 不依赖 x？', connection: 'δ 只依赖 ε', status: 'open', sourceKind: 'he_asked' }], feedback: { verdict: 'accepted' } },
  'inquiry', false, '', '', null, 0,
]
let rendered = null
let renderError = null
try {
  rendered = renderWith(lineStates)
} catch (error) {
  renderError = error
}
check('action bar renders without a global React', renderError === null && rendered !== null, String(renderError))
const flat = JSON.stringify(rendered)
check('action bar renders the message-level pair', flat.includes('认可') && flat.includes('不认可'), flat.slice(0, 120))

// 0.6.3 为了让按钮先渲染去掉了会话闸门，结果标准模式也长出「认可/不认可」。
// 现在必须：未知（还没确认）与别的模式都不渲染，只有问学会话渲染。
check('unknown session renders nothing', renderWith(['unknown', 'unknown', false, '', '', null, 0]) === null)
check('another preset renders nothing', renderWith([null, 'other', false, '', '', null, 0]) === null)
const inquiryBar = renderWith(lineStates)
check('inquiry session renders the bar', inquiryBar !== null)
const inquiryFlat = JSON.stringify(inquiryBar)
check('line label is 理解与否', inquiryFlat.includes('理解与否'), inquiryFlat.slice(0, 160))
check('inquiry bar keeps 认可/不认可', inquiryFlat.includes('认可') && inquiryFlat.includes('不认可'))

// 0.7.3：从陈述里提炼的疑问（reconstructed）与老数据（unknown）不进动作栏；
// 没有 he_asked 的线，只剩消息级认可/不认可，不出现「理解与否」。
const reconstructedBar = renderWith([
  { lines: [{ id: 'l2', question: '要不要重做视图？', status: 'open', sourceKind: 'reconstructed' }], feedback: null },
  'inquiry', false, '', '', null, 0,
])
check('reconstructed line is not offered as 理解与否', JSON.stringify(reconstructedBar).includes('理解与否') === false)
const legacyBar = renderWith([
  { lines: [{ id: 'l3', question: '旧疑问', status: 'open', sourceKind: 'unknown' }], feedback: null },
  'inquiry', false, '', '', null, 0,
])
check('legacy unknown line is not offered as 理解与否', JSON.stringify(legacyBar).includes('理解与否') === false)

// 参考查看器：同样的会话闸门；打开后按视图模型的分组画条目。
const viewerStates = [
  'inquiry', 'qa', 'index', 'session', '',
  {
    axis: 'qa', depth: 'index',
    counts: { lines: 3, grounds: 2, confirmed: 0, rejected: 0, openItems: 1 },
    groups: [{ key: 'g1', title: '23:35 · 数学分析', entries: [{ id: 'l1', question: '4n 是怎么来的？', result: '安全上界', object: '线段树', status: 'proposed' }] }],
    sets: [{ id: 'set-1', name: '线段树', count: 2 }],
  },
  true, '',
]
const viewerBar = renderWith(viewerStates, { sessionId: 'sess-1' }, 'dsh-inquiry-viewer')
check('viewer renders when the session is inquiry', viewerBar !== null)
const viewerFlat = JSON.stringify(viewerBar)
check('viewer offers the four axes', ['时间', '问答', '追问', '主题'].every((label) => viewerFlat.includes(label)), viewerFlat.slice(0, 200))
check('viewer offers the four depths', ['地图', '索引', '论证', '发生'].every((label) => viewerFlat.includes(label)))
check('viewer renders the model entries', viewerFlat.includes('4n 是怎么来的') && viewerFlat.includes('安全上界'))
check('viewer shows question sets when present', viewerFlat.includes('问题集') && viewerFlat.includes('线段树 · 2'))
check('viewer hides outside inquiry sessions', renderWith(['other', 'qa', 'index', 'session', '', null, false, ''], { sessionId: 'sess-1' }, 'dsh-inquiry-viewer') === null)

// 追问链的条目：带 level 的缩进与「未答」状态也要能画。
const chainStates = [
  'inquiry', 'followup', 'index', 'session', '',
  {
    axis: 'followup', depth: 'index',
    counts: { lines: 1, questionEvents: 2, unanswered: 1, chains: 1, grounds: 0, confirmed: 0, rejected: 0, openItems: 0 },
    groups: [{ key: 'q1', title: 'δ 为什么不能依赖 x？', subtitle: '2 问', entries: [
      { id: 'q1', kind: 'question', level: 0, question: 'δ 为什么不能依赖 x？', result: 'δ 只依赖 ε', object: '一致连续', status: 'proposed' },
      { id: 'q2', kind: 'question', level: 1, question: '那 ε 是谁给的？', result: '', object: '一致连续', status: 'unanswered' },
    ] }],
  },
  true, '',
]
const chainFlat = JSON.stringify(renderWith(chainStates, { sessionId: 'sess-1' }, 'dsh-inquiry-viewer'))
check('viewer renders a follow-up chain with levels', chainFlat.includes('δ 为什么不能依赖 x') && chainFlat.includes('那 ε 是谁给的') && chainFlat.includes('未答'))

// 真机崩溃的回归：换档后、新模型回来前，view 还是上一档的形状（地图的组没有 entries）。
// 组件必须按「载入中」画，不能拿新档去读旧模型。
const staleStates = [
  'inquiry', 'qa', 'index', 'session', '',
  { axis: 'qa', depth: 'map', counts: { lines: 2, grounds: 0, confirmed: 0, rejected: 0, openItems: 0 }, groups: [{ key: 'g', title: '数学分析', count: 2, sessions: 1, objects: ['线段树'] }] },
  true, '',
]
let staleError = null
let staleRendered = null
try {
  staleRendered = renderWith(staleStates, { sessionId: 'sess-1' }, 'dsh-inquiry-viewer')
} catch (error) {
  staleError = error
}
check('a stale map model does not crash the index depth', staleError === null && JSON.stringify(staleRendered).includes('载入中'), String(staleError))

done()
