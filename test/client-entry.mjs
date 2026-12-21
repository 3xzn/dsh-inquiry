#!/usr/bin/env node
import { flush, mountSlot, isElement, walk, textOf, has, buttonByText, clickButton, pendingCall } from './client-runtime.mjs'
import { checkViewer } from './client-viewer.mjs'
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
const sidebar = slotDefs.find(d => d.name === 'sidebar.panellist')
check('sidebar offers a named learning page', sidebar && sidebar.id === 'dsh-inquiry-viewer' && sidebar.label() === '学习视图')
check('the sidebar icon honors the host size', sidebar && slotComponents[slotDefs.indexOf(sidebar)]({size:16}).props.width===16)
check('main renders the matching panel key', sidebar && slotDefs.some(d => d.name === 'main' && d.key === sidebar.id))
check('composer only keeps the invisible folding dock',slotDefs.filter(d => d.name==='conversation.composer.dock').map(d=>d.id).join()==='dsh-inquiry')

// 动作栏组件定义在 factory 外面，必须拿到 factory 里 require 的 React——
// 0.6.2 真机上它引用了一个不存在的全局 React，整个槽直接崩掉（slot.crashed）。
const actionIndex = slotDefs.findIndex((definition) => definition.id === 'dsh-inquiry-actions')
check('action component is registered', actionIndex >= 0)

// ---------------------------------------------------------------------------
// Action bar semantics
// ---------------------------------------------------------------------------

const ACCEPTED = { verdict: 'accepted' }
function actionView(lines, feedback = null) { return { ok: true, lines, feedback } }
function actionLine(status = 'open', extra = {}) {
  return {
    id: 'l1', at: 1, question: '为什么 δ 不依赖 x？', connection: 'δ 只依赖 ε',
    result: '因为 ε 是唯一约束', open: '还没验证边界', status, sourceKind: 'he_asked',
    grounds: [
      { id: 'g1', kind: 'premise', content: '叶子深度 h ≤ log n', source: '回答 §1', status: 'active' },
      { id: 'g2', kind: 'derivation', content: '旧推导已经失效', source: '回答 §2', status: 'superseded' },
    ],
    ...extra,
  }
}

{
  const rt = mountSlot('dsh-inquiry-actions', { sessionId: 'sess-1', messageId: 'msg-1' })
  check('action: nothing renders before the gate answers', rt.tree === null)
  const gate = rt.fetchCalls[0]
  check('action: gate GET carries session and message', gate.method === 'GET' && gate.url.includes('/api/dsh-inquiry/action?sessionId=sess-1&messageId=msg-1'))
  rt.resolve(gate, 200, actionView([actionLine()], ACCEPTED)); await flush()
  check('action: renders without a global React', rt.tree !== null)
  check('action: message pair stays 认可/不认可', has(rt.tree, '认可') && has(rt.tree, '不认可'))
  check('action: line summary says 理解与否', has(rt.tree, '理解与否'))
  check('action: line details are hidden by default', !has(rt.tree, '因为 ε 是唯一约束') && !has(rt.tree, '叶子深度 h ≤ log n'))

  clickButton(rt, '理解与否')
  let get = pendingCall(rt, 'GET', '/api/dsh-inquiry/action')
  check('action: opening the panel refetches', rt.fetchCalls.filter((call) => call.method === 'GET').length === 2 && !!get)
  rt.resolve(get, 200, actionView([actionLine()], ACCEPTED)); await flush()
  const dialog = walk(rt.tree).find((node) => node.props.role === 'dialog')
  check('action: panel dialog opens for lines', !!dialog && has(dialog, '为什么 δ 不依赖 x'))
  clickButton(rt, '结果 · 未决 · 根据')
  check('action: line details reveal result/open/grounds', has(rt.tree, '结果：因为 ε 是唯一约束') && has(rt.tree, '未决：还没验证边界') && has(rt.tree, '叶子深度 h ≤ log n'))
  check('action: details show ground source and invalid warning', has(rt.tree, '来源：回答 §1') && has(rt.tree, '已失效') && has(rt.tree, '已被取代'))
  clickButton(rt, '收起细节')
  check('action: details fold back', !has(rt.tree, '叶子深度 h ≤ log n'))

  clickButton(rt, '理解')
  let post = pendingCall(rt, 'POST', '/api/dsh-inquiry/line')
  check('action: 理解 posts confirmed for the line', post && post.body.status === 'confirmed' && post.body.lineId === 'l1' && post.body.sessionId === 'sess-1' && post.body.messageId === 'msg-1')
  rt.resolve(post, 200, actionView([actionLine('confirmed')], ACCEPTED)); await flush()
  check('action: confirmed shows 已理解 and a pressed 理解 button', has(rt.tree, '已理解') && buttonByText(rt.tree, '理解').props['aria-pressed'] === 'true')
  check('action: a successful write announces refresh', rt.eventsSeen.includes('dsh-inquiry:refresh'))
  get = pendingCall(rt, 'GET', '/api/dsh-inquiry/action')
  check('action: a successful write refetches its own view', !!get)
  rt.resolve(get, 200, actionView([actionLine('confirmed')], ACCEPTED)); await flush()

  clickButton(rt, '理解')
  post = pendingCall(rt, 'POST', '/api/dsh-inquiry/line')
  check('action: clicking a selected 理解 posts proposed (withdraw)', post.body.status === 'proposed')
  rt.resolve(post, 200, actionView([actionLine('proposed')], ACCEPTED)); await flush()
  check('action: withdrawal returns to 待确认', has(rt.tree, '待确认') && buttonByText(rt.tree, '理解').props['aria-pressed'] === 'false')
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/action'), 200, actionView([actionLine('proposed')], ACCEPTED)); await flush()

  clickButton(rt, '不理解')
  post = pendingCall(rt, 'POST', '/api/dsh-inquiry/line')
  check('action: 不理解 posts rejected for the line', post.body.status === 'rejected')
  rt.resolve(post, 200, actionView([actionLine('rejected')], ACCEPTED)); await flush()
  check('action: rejected is visibly pressed and labelled 不理解', buttonByText(rt.tree, '不理解').props['aria-pressed'] === 'true' && has(rt.tree, '已失效') === false)
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/action'), 200, actionView([actionLine('rejected')], ACCEPTED)); await flush()
  clickButton(rt, '不理解')
  post = pendingCall(rt, 'POST', '/api/dsh-inquiry/line')
  check('action: clicking a selected 不理解 also posts proposed', post.body.status === 'proposed')
  rt.resolve(post, 200, actionView([actionLine('proposed')], ACCEPTED)); await flush()
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/action'), 200, actionView([actionLine('proposed')], ACCEPTED)); await flush()

  clickButton(rt, '不认可')
  let messagePost = pendingCall(rt, 'POST', '/api/dsh-inquiry/message')
  check('action: 不认可 posts verdict rejected to the message route', messagePost && messagePost.body.verdict === 'rejected' && messagePost.body.sessionId === 'sess-1' && messagePost.body.messageId === 'msg-1')
  rt.resolve(messagePost, 200, actionView([actionLine('proposed')], { verdict: 'rejected' })); await flush()
  check('action: message verdict stays separate from line status', buttonByText(rt.tree, '理解').props['aria-pressed'] === 'false' && buttonByText(rt.tree, '不认可').props['aria-pressed'] === 'true')
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/action'), 200, actionView([actionLine('proposed')], { verdict: 'rejected' })); await flush()
  clickButton(rt, '不认可')
  messagePost = pendingCall(rt, 'POST', '/api/dsh-inquiry/message')
  check('action: clicking a selected 不认可 clears the verdict', messagePost.body.verdict === '')
  rt.resolve(messagePost, 200, actionView([actionLine('proposed')], null)); await flush()
  check('action: a cleared verdict returns to neutral', buttonByText(rt.tree, '不认可').props['aria-pressed'] === 'false' && buttonByText(rt.tree, '认可').props['aria-pressed'] === 'false')
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/action'), 200, actionView([actionLine('proposed')], null)); await flush()
}

{
  const rt = mountSlot('dsh-inquiry-actions', { sessionId: 'sess-1', messageId: 'msg-2' })
  rt.resolve(rt.fetchCalls[0], 200, actionView([
    actionLine('open', { id: 'l2', sourceKind: 'reconstructed', question: '重构的疑问' }),
    actionLine('open', { id: 'l3', sourceKind: 'unknown', question: '旧疑问' }),
  ], null)); await flush()
  check('action: reconstructed and unknown lines are not offered for 理解与否', !has(rt.tree, '理解与否') && has(rt.tree, '认可') && has(rt.tree, '不认可'))
}

{
  const rt = mountSlot('dsh-inquiry-actions', { sessionId: 'plain-session', messageId: 'msg-x' })
  rt.resolve(rt.fetchCalls[0], 404, { ok: false, error: '不是问学会话' }); await flush()
  check('action: another preset renders nothing', rt.tree === null)
}

{
  const rt = mountSlot('dsh-inquiry-actions', { sessionId: 'sess-1', messageId: 'msg-3' })
  rt.resolve(rt.fetchCalls[0], 500, { ok: false, error: 'boom' }); await flush()
  check('action: a failed gate stays hidden', rt.tree === null)
  rt.emit('dsh-inquiry:refresh', {})
  check('action: the refresh event retries a failed gate', rt.fetchCalls.filter((call) => call.method === 'GET').length === 2)
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/action'), 200, actionView([actionLine()], null)); await flush()
  check('action: the gate recovers after a failed read', has(rt.tree, '理解与否'))

  clickButton(rt, '理解与否')
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/action'), 200, actionView([actionLine()], null)); await flush()
  clickButton(rt, '理解')
  const failedPost = pendingCall(rt, 'POST', '/api/dsh-inquiry/line')
  rt.resolve(failedPost, 400, { ok: false, error: 'bad status' }); await flush()
  check('action: a failed write says 没有保存 and keeps the old line view', has(rt.tree, '没有保存') && has(rt.tree, '为什么 δ 不依赖 x'))
  rt.emit('dsh-inquiry:refresh', {})
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/action'), 500, { ok: false, error: 'boom' }); await flush()
  check('action: a failed reread hides stale lines and offers 重新读取', has(rt.tree, '读取失败') && has(rt.tree, '重新读取') && !has(rt.tree, '为什么 δ 不依赖 x'))
  clickButton(rt, '重新读取')
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/action'), 200, actionView([actionLine()], null)); await flush()
  check('action: 重新读取 restores the lines', has(rt.tree, '为什么 δ 不依赖 x') && !has(rt.tree, '读取失败'))
}

{
  const rt = mountSlot('dsh-inquiry-actions', { sessionId: 'old-s', messageId: 'old-m' })
  const oldCall = rt.fetchCalls[0]
  rt.update({ sessionId: 'new-s', messageId: 'new-m' })
  check('action: switching message drops old state before the new answer', rt.tree === null)
  const newCall = rt.fetchCalls[1]
  check('action: the new message is fetched with its own ids', newCall.url.includes('sessionId=new-s') && newCall.url.includes('messageId=new-m'))
  rt.resolve(newCall, 200, actionView([actionLine('proposed', { id: 'new-line' })], ACCEPTED)); await flush()
  rt.resolve(oldCall, 200, actionView([actionLine('proposed', { id: 'old-line' })], { verdict: 'rejected' })); await flush()
  check('action: a late answer from the old message is ignored', buttonByText(rt.tree, '认可').props['aria-pressed'] === 'true' && buttonByText(rt.tree, '不认可').props['aria-pressed'] === 'false')
}

await checkViewer(check)
done()
