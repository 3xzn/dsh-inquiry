/**
 * 预设半边的接线自检：不需要 DSH，用最小的 ctx 与 @deepseek-ai/dsh-llm 桩跑 preset.js。
 *
 * 覆盖：apply 注册（协议 section / inquiry_record / pre-step 监听）、inquiry_record 写入与校验、
 * 首轮注入的位置与两块 sections、同消息去重、话题切换补案例、子代理不注入。
 *
 * 运行：$env:ELECTRON_RUN_AS_NODE='1'; & $env:DSH_EXE test\wirecheck.mjs
 */

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { openMemory } from '../memory.js'
import { createHarness } from './harness.mjs'

import { checkEfficiency } from './efficiency.mjs'
import { checkEnglish } from './english.mjs'
const here = dirname(fileURLToPath(import.meta.url))
const packageRoot = join(here, '..')

const { check, done } = createHarness('wirecheck')

const root = mkdtempSync(join(tmpdir(), 'dsh-inquiry-wire-'))
const shimDir = join(root, 'node_modules', '@deepseek-ai', 'dsh-llm')
mkdirSync(shimDir, { recursive: true })
writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'dsh-inquiry-wire', private: true, type: 'module' }))
writeFileSync(join(shimDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-llm', type: 'module', main: 'index.js' }))
writeFileSync(join(shimDir, 'index.js'), `
let seq = 0
export function createUserMessage(input) {
  return { ...input, role: 'user', id: 'msg-' + (++seq) }
}
export function boundContextSummary(text) {
  return text.length <= 120 ? text : text.slice(0, 119) + '…'
}
`)
for (const file of JSON.parse(readFileSync(join(packageRoot,'package.json'),'utf8')).files) {
  if (file.endsWith('.js')) cpSync(join(packageRoot,file), join(root,file))
}
cpSync(join(packageRoot,'examples','atlas'), join(root,'examples','atlas'), {recursive:true})
for (const guide of ['PRACTICE.md','PRACTICE.en.md','AGENT.md','AGENT.en.md','COMPANIONS.md','COMPANIONS.en.md']) {
  cpSync(join(packageRoot,'docs',guide), join(root,'docs',guide))
}
const home = join(root, 'data')
const disposers = []
const sections = []
const tools = []
const listeners = []
const hostDisposers = []
const dreamDisposers = []
const logger = { info: () => {}, warn: (message) => console.log(`  log  ${message}`) }
const presetStates = new WeakMap()
const presetsRegistry = {
  presetForSession: (session) => (presetStates.has(session) ? presetStates.get(session) : (session?.header?.agentPreset ?? null)),
  composedPreset: (agentCtx) => agentCtx?.agentPreset,
}

const ctx = {
  get: (name) => (name === 'agentPresets' ? presetsRegistry : undefined),
  effect: (callback) => {
    const dispose = callback()
    if (typeof dispose === 'function') disposers.push(dispose)
    return dispose
  },
  tools: {
    register: (definition) => {
      tools.push(definition)
      return () => {
        const index = tools.indexOf(definition)
        if (index >= 0) tools.splice(index, 1)
      }
    },
  },
  systemPrompt: {
    section: (section) => {
      sections.push(section)
      return () => {
        const index = sections.indexOf(section)
        if (index >= 0) sections.splice(index, 1)
      }
    },
  },
  on: (event, handler) => listeners.push({ event, handler }),
  logger,
}

function makeAgent({ id = 'sess-1', origin = 'user', cwd = 'demo-workspace' } = {}) {
  return { id, session: { header: { id, cwd, origin, agentPreset: 'inquiry' } } }
}

function userMessage(text) {
  return { role: 'user', id: `u-${text.length}-${text.slice(0, 4)}`, content: [{ type: 'text', text }], source: { kind: 'user' } }
}

try {
  const preset = await import(pathToFileURL(join(root, 'preset.js')).href)
  check('preset module has apply', typeof preset.apply === 'function')

  await preset.apply(ctx, { locale: 'zh', homeDir: home, reflectEveryTurns: 1 })

  // —— 注册面 ——
  const protocolSection = sections.find((section) => section.name === 'dsh-inquiry:protocol')
  const contractSection = sections.find((section) => section.name === 'dsh-inquiry:language-contract')
  check('two prompt sections registered', sections.length === 2, sections.map((section) => section.name).join(','))
  check('protocol section registered', protocolSection !== undefined)
  check('contract section registered', contractSection !== undefined && typeof contractSection.text === 'function')
  check('no closed taxonomy',protocolSection.text.includes('理解对象开放') && protocolSection.text.includes('只是两个例子'))
  check('learner attempts and offered explanations differ',protocolSection.text.includes('提示前') && protocolSection.text.includes('实际反应'))
  check('one hint leaves the next move to the learner',protocolSection.text.includes('只给一个可观察的线索就停'))
  check('a request to skip recording applies to reflection too',protocolSection.text.includes('不调用写入工具，也不要在后续反思中补记'))
  check('protocol names the project', protocolSection.text.includes('【问学 · 学习协议】'))
  check('protocol takes up courses, levels, progress and exams', protocolSection.text.includes('课程、等级、进度、考试') && protocolSection.text.includes('由他定'))
  check('protocol drops the old blanket prohibitions', !protocolSection.text.includes('不排封闭课程') && !protocolSection.text.includes('不评理解等级'))
  check('protocol points at the delete path', protocolSection.text.includes('inquiry_forget'))
  check('protocol carries artifact dir', protocolSection.text.includes(join(home, 'artifacts')))
  check('protocol mentions the language contract', protocolSection.text.includes('语言契约') && protocolSection.text.includes('【本轮契约】'))
  check('protocol requires a search before external claims', protocolSection.text.includes('先检索') && protocolSection.text.includes('web_search'))
  check('contract section is empty without a language portrait', contractSection.text() === '')
  check('seven preset tools registered', tools.length === 7, tools.map((tool) => tool.name).join(','))
  const recorder = tools.find((tool) => tool.name === 'inquiry_record')
  const grounder = tools.find((tool) => tool.name === 'inquiry_ground')
  const liner = tools.find((tool) => tool.name === 'inquiry_line')
  const forgetter = tools.find((tool) => tool.name === 'inquiry_forget')
  const setter = tools.find((tool) => tool.name === 'inquiry_set')
  const noter = tools.find((tool) => tool.name === 'inquiry_note')
  check('recorder registered', recorder !== undefined)
  check('ground tool registered', grounder !== undefined)
  check('line tool registered', liner !== undefined)
  check('forgetter registered', forgetter !== undefined)
  check('pre-step listener registered', listeners.some((entry) => entry.event === 'agent/pre-step'))
  check('session/event listener registered', listeners.some((entry) => entry.event === 'session/event'))

  const agent = makeAgent()
  const exec = { agent }

  // schema 形态：必须是 JSON Schema 对象
  check('record schema is object', recorder.parameters.type === 'object' && recorder.parameters.required.includes('kind'))
  check('record schema lists four kinds', recorder.parameters.properties.kind.enum.join(',') === 'event,portrait,method,material')
  check('record schema has free objectType', recorder.parameters.properties.objectType && !('enum' in recorder.parameters.properties.objectType))
  check('record schema has intent', recorder.parameters.properties.intent !== undefined)
  check('record schema has sourceEvent', recorder.parameters.properties.sourceEvent !== undefined)
  check('record schema has quote span', recorder.parameters.properties.quoteStart !== undefined && recorder.parameters.properties.quoteEnd !== undefined)
  check('record schema has messageId', recorder.parameters.properties.messageId !== undefined)

  // —— 写入 ——
  const portrait = await recorder.execute({ kind: 'portrait', portraitKind: 'boundary', content: '课程、等级、进度、考试都可以是他选的形式；路线只是其中一条。' }, exec)
  check('record portrait', portrait.ok === true && portrait.id.startsWith('por-'), JSON.stringify(portrait))
  check('record portrait render', recorder.output.render({}, portrait)[0].text.includes('已记入画像'))
  const languagePortrait = await recorder.execute({
    kind: 'portrait',
    portraitKind: 'language',
    content: '标题与术语给英文即可，正文全中文；不要用英文句子复述。',
  }, exec)
  check('record language portrait', languagePortrait.ok === true && languagePortrait.id.startsWith('por-'))
  check('contract section reads the language portrait', contractSection.text().includes('标题与术语给英文即可'))
  check('contract section formats the heading', contractSection.text().includes('【语言契约】'))
  const method = await recorder.execute({
    kind: 'method',
    content: '一致连续',
    form: '先给 δ 依赖 x 的反例，再让他自己说定义',
    effect: '定义的疑问答了，构造的疑问开了',
    conditions: '他当天有整块时间',
    domains: ['数学分析'],
  }, exec)
  check('record method', method.ok === true && method.id.startsWith('mth-'))
  const question = await recorder.execute({
    kind: 'event',
    eventKind: 'question',
    sourceKind: 'he_asked',
    object: '一致连续',
    domains: ['数学分析'],
    question: '为什么 δ 不能依赖 x？',
    quote: '为什么这里 δ 不能跟着 x 变',
  }, exec)
  check('record event', question.ok === true && question.id.startsWith('evt-'))
  check('record event line names kind', question.line.startsWith('question'))
  check('record question auto-creates utterance', typeof question.sourceEvent === 'string' && question.sourceEvent.startsWith('evt-'))

  const ground = await grounder.execute({ content: '把 δ 写成 δ(x) 后，同一个 ε 在不同点给出不同邻域半径', kind: 'premise' }, exec)
  check('record ground', ground.ok === true && ground.id.startsWith('gnd-'), JSON.stringify(ground))
  const line = await liner.execute({
    action: 'add',
    questionId: question.id,
    answerEventId: question.sourceEvent,
    connection: 'δ 依赖 x ⇒ 两个邻域半径可以差任意大',
    result: '能举出 δ(x)=1/x 的反例',
    grounds: [{ id: ground.id, role: 'premise' }],
  }, exec)
  check('record line', line.ok === true && line.id.startsWith('und-'), JSON.stringify(line))
  check('line render names the status', liner.output.render({}, line)[0].text.includes('proposed'))
  const revised = await liner.execute({
    action: 'revise',
    lineId: line.id,
    connection: '新连接：δ 依赖 x 时，同一个 ε 的邻域半径随点变',
  }, exec)
  check('revise line', revised.ok === true && revised.id !== line.id, JSON.stringify(revised))

  let threw = false
  try {
    await recorder.execute({ kind: 'event', object: '缺 eventKind' }, exec)
  } catch {
    threw = true
  }
  check('record event without eventKind throws', threw)
  threw = false
  try {
    await recorder.execute({ kind: 'portrait', content: '缺 portraitKind' }, exec)
  } catch {
    threw = true
  }
  check('record portrait without portraitKind throws', threw)

  // 0.7.3：疑问的来源必填；追问边；问题集；笔记导出。
  threw = false
  try {
    await recorder.execute({ kind: 'event', eventKind: 'question', object: '一致连续', question: '没标来源的疑问？' }, exec)
  } catch {
    threw = true
  }
  check('question without sourceKind throws', threw)
  const follow = await recorder.execute({
    kind: 'event',
    eventKind: 'question',
    sourceKind: 'he_asked',
    follows: question.id,
    object: '一致连续',
    question: '那 ε 是谁给的？',
    quote: '那 ε 是谁给的',
  }, exec)
  check('record keeps a follows edge', follow.ok === true && follow.id.startsWith('evt-'), JSON.stringify(follow))
  const set = await setter.execute({
    action: 'create',
    name: '一致连续 · 追问',
    questionIds: [question.id, follow.id],
  }, exec)
  check('inquiry_set creates a set', set.ok === true && set.text.includes('2 条'), JSON.stringify(set))
  check('inquiry_set reads the questions back', (await setter.execute({ action: 'read', setId: set.id }, exec)).text.includes('δ 不能依赖 x'))
  const note = await noter.execute({ title: '笔记测试', axis: 'qa', depth: 'index' }, exec)
  check('inquiry_note writes a markdown file', note.ok === true && existsSync(note.path) && note.path.endsWith('.md'), JSON.stringify(note))
  const noteText = existsSync(note.path) ? readFileSync(note.path, 'utf8') : ''
  check('note carries generation time and source ids', noteText.includes('生成：') && noteText.includes('## 来源 id') && noteText.includes('δ 不能依赖 x'))

  const snap=await noter.execute({title:'范围',depth:'genesis',domain:'数学分析',object:'一致连续',k:3},exec)
  const source=readFileSync(snap.path,'utf8')
  check('note records reproducible options',source.includes('"k":3') && source.includes('"object":"一致连续"') && source.includes('"domain":"数学分析"'))
  check('note records all source types',source.includes(question.id) && source.includes(ground.id) && source.includes(revised.id))
  // —— 删除路径 ——
  check('forget schema lists all kinds', forgetter.parameters.properties.kind.enum.join(',') === 'event,portrait,method,material,line,ground,all')
  const doomed = await recorder.execute({ kind: 'portrait', portraitKind: 'state', content: '这条马上要删。' }, exec)
  const forgotten = await forgetter.execute({ kind: 'portrait', id: doomed.id }, exec)
  check('forget deletes the row', forgotten.ok === true && forgotten.deleted === 1, JSON.stringify(forgotten))
  check('forget render names the id', forgetter.output.render({}, forgotten)[0].text.includes(doomed.id))
  const twice = await forgetter.execute({ kind: 'portrait', id: doomed.id }, exec)
  check('second forget is a no-op', twice.deleted === 0)
  threw = false
  try {
    await forgetter.execute({ kind: 'all', confirm: 'delete-all' }, exec)
  } catch {
    threw = true
  }
  check('forget all refuses without exact confirmation', threw)

  // —— pre-step 注入 ——
  const handler = listeners.find((entry) => entry.event === 'agent/pre-step').handler
  const enter = async (messages) => ({ kind: 'enter', messages })

  const first = userMessage('我想学数学分析的一致连续')
  const out1 = await handler({ agent, messages: [first], signal: { aborted: false } }, () => enter([first]))
  check('first turn injects portrait and contract', out1.messages.length === 3 && out1.messages[2] === first)
  const injected = out1.messages[0]
  check('injected sits before the user message', out1.messages[0] !== first && out1.messages[2].id === first.id)
  check('injected source kind', injected.source.kind === 'plugin:dsh-inquiry' && injected.source.form === 'snapshot')
  check('injected has two sections', injected.source.sections.length === 2 && injected.source.sections[0].name === '学习者画像')
  check('injected carries portrait', injected.content[0].text.includes('课程、等级、进度、考试'))
  check('injected carries method case', injected.content[0].text.includes('先给 δ 依赖 x 的反例'))

  const out2 = await handler({ agent, messages: [first], signal: { aborted: false } }, () => enter([first]))
  check('same message is not injected twice', out2.messages.length === 1)

  const chat = userMessage('那 δ 怎么挑？')
  const out3 = await handler({ agent, messages: [first, { role: 'assistant', content: [] }, chat], signal: { aborted: false } }, () => enter([first, { role: 'assistant', content: [] }, chat]))
  check('same topic turn still carries the contract', out3.messages.length === 4)

  // —— 语言检查：session/event 写事实，下一轮 pre-step 注入一次 ——
  const eventHandler = listeners.find((entry) => entry.event === 'session/event').handler
  const session = { id: 'sess-1', header: { id: 'sess-1', agentPreset: 'inquiry' } }
  const assistantReply = { id: 'msg-a1', role: 'assistant', content: [{ type: 'text', text: '# 中文标题\n\n正文。' }] }
  eventHandler(session, { type: 'assistant/message', data: { turn: 1, step: 1, message: assistantReply } })
  const afterCheck = userMessage('这句之后还有一条新消息')
  const outCheck = await handler({
    agent,
    messages: [first, assistantReply, afterCheck],
    signal: { aborted: false },
  }, () => enter([first, assistantReply, afterCheck]))
  check('language check is injected once', outCheck.messages.length === 4, `got ${outCheck.messages.length}`)
  const injectedCheck = outCheck.messages[2]
  check('contract digest names the fact', injectedCheck?.content[0]?.text.includes('【本轮契约】') === true && injectedCheck?.content[0]?.text.includes('上一轮未过'), injectedCheck?.content[0]?.text)
  check('language check keeps the heading', injectedCheck?.content[0]?.text.includes('中文标题') === true)
  check('contract digest is a notice', injectedCheck?.source.form === 'notice' && injectedCheck?.source.summary.includes('契约'))
  const afterCheckAgain = userMessage('同一事实不重复打扰')
  const outNoRepeat = await handler({
    agent,
    messages: [first, assistantReply, afterCheck, afterCheckAgain],
    signal: { aborted: false },
  }, () => enter([first, assistantReply, afterCheck, afterCheckAgain]))
  check('a passing turn still gets the digest', outNoRepeat.messages.length === 5, `got ${outNoRepeat.messages.length}`)
  check('a passing turn does not repeat the old failure', outNoRepeat.messages[3].content[0].text.includes('上一轮未过') === false, outNoRepeat.messages[3].content[0].text)

  const toolReply = { id: 'msg-tool', role: 'assistant', content: [{ type: 'text', text: '# 中间步骤' }, { type: 'tool-call', id: 'call-1', name: 'inquiry_read', arguments: '{}' }] }
  eventHandler(session, { type: 'assistant/message', data: { turn: 1, step: 2, message: toolReply } })
  const afterTool = userMessage('工具后的新消息')
  const outTool = await handler({
    agent,
    messages: [first, assistantReply, toolReply, afterTool],
    signal: { aborted: false },
  }, () => enter([first, assistantReply, toolReply, afterTool]))
  check('tool-call message is not checked', outTool.messages.length === 5 && outTool.messages[3].content[0].text.includes('上一轮未过') === false, `got ${outTool.messages.length}`)

  // —— 插件任务轮不是他的回复：不检查、不注入 ——
  const foreign = makeAgent({ id: 'sess-foreign' })
  const foreignTask = {
    role: 'user',
    id: 'task-meow-1',
    content: [{ type: 'text', text: '[meow-memory-reflect] 记忆反思任务' }],
    source: { kind: 'plugin:meow-memory' },
  }
  const outForeign = await handler({ agent: foreign, messages: [foreignTask], signal: { aborted: false } }, () => enter([foreignTask]))
  check('plugin task turn receives no injection', outForeign.messages.length === 1)
  const foreignSession = { id: 'sess-foreign', header: { id: 'sess-foreign', agentPreset: 'inquiry' } }
  const foreignReply = { id: 'msg-f1', role: 'assistant', content: [{ type: 'text', text: '## 记忆反思完成\n\n写入了 3 条。' }] }
  eventHandler(foreignSession, { type: 'assistant/message', data: { turn: 1, step: 2, message: foreignReply } })
  const realAfter = userMessage('回到数学分析：一致连续')
  const outReal = await handler({ agent: foreign, messages: [realAfter], signal: { aborted: false } }, () => enter([realAfter]))
  check('plugin task reply is not checked', outReal.messages.some((message) => typeof message?.source?.summary === 'string' && message.source.summary.includes('契约') && !message.content[0].text.includes('上一轮未过')), JSON.stringify(outReal.messages.map((message) => message?.source?.summary)))

  const foreignRealReply = { id: 'msg-f2', role: 'assistant', content: [{ type: 'text', text: '# 中文标题\n\n正文。' }] }
  eventHandler(foreignSession, { type: 'assistant/message', data: { turn: 1, step: 3, message: foreignRealReply } })
  const afterForeignReal = userMessage('再问一句')
  const outAfterForeignReal = await handler({ agent: foreign, messages: [afterForeignReal], signal: { aborted: false } }, () => enter([afterForeignReal]))
  check('a real reply after a plugin turn is still checked', outAfterForeignReal.messages.some((message) => message?.source?.summary?.includes('契约') && message.content[0].text.includes('上一轮未过')), JSON.stringify(outAfterForeignReal.messages.map((message) => message?.source?.summary)))

  // —— meow 任务轮是 user 消息，但不是他的轮：不得覆盖真实回复的 message id ——
  const meowAgent = makeAgent({ id: 'sess-meow' })
  const meowFirst = userMessage('讲一下虚拟内存')
  await handler({ agent: meowAgent, messages: [meowFirst], signal: { aborted: false } }, () => enter([meowFirst]))
  const meowSession = { id: 'sess-meow', header: { id: 'sess-meow', agentPreset: 'inquiry' } }
  const meowRealReply = { id: 'msg-real', role: 'assistant', content: [{ type: 'text', text: '# 中文标题\n\n正文。' }] }
  eventHandler(meowSession, { type: 'assistant/message', data: { turn: 1, step: 2, message: meowRealReply } })
  const meowTask = {
    role: 'user',
    id: 'task-meow-2',
    content: [{ type: 'text', text: '[meow-memory-reflect] 记忆反思任务' }],
    source: { kind: 'plugin:meow-memory' },
  }
  await handler({ agent: meowAgent, messages: [meowTask], signal: { aborted: false } }, () => enter([meowTask]))
  const meowTaskReply = { id: 'msg-meow', role: 'assistant', content: [{ type: 'text', text: '# 记忆反思完成\n\n写入了 2 条。' }] }
  eventHandler(meowSession, { type: 'assistant/message', data: { turn: 2, step: 2, message: meowTaskReply } })
  const nextReal = userMessage('继续讲')
  const outMeow = await handler({ agent: meowAgent, messages: [nextReal], signal: { aborted: false } }, () => enter([nextReal]))
  check('a meow task turn does not swallow the real reply check', outMeow.messages.some((message) => message?.source?.summary?.includes('契约')), JSON.stringify(outMeow.messages.map((message) => message?.source?.summary)))
  const meowProbe = openMemory({ homeDir: home })
  const meowState = meowProbe.sessionState('sess-meow')
  meowProbe.close()
  check('the meow task reply does not become the session message id', meowState?.lastAssistantMessageId === 'msg-real', JSON.stringify(meowState))

  // —— 0.6.2 动作栏：提交时把本轮 answer 绑到消息，反思轮继承上一条回答 ——
  const bindAgent = makeAgent({ id: 'sess-bind' })
  const bindUser = userMessage('为什么一致连续里 δ 不依赖 x？')
  await handler({ agent: bindAgent, messages: [bindUser], signal: { aborted: false } }, () => enter([bindUser]))
  const bindQuestion = await recorder.execute({
    kind: 'event',
    eventKind: 'question',
    sourceKind: 'he_asked',
    object: '一致连续',
    question: '为什么 δ 不依赖 x？',
    quote: '为什么一致连续里 δ 不依赖 x？',
  }, { agent: bindAgent })
  const bindAnswer = await recorder.execute({
    kind: 'event',
    eventKind: 'answer',
    result: '因为 x₀ 被收进了 ∀。',
  }, { agent: bindAgent })
  const bindLine = await liner.execute({
    action: 'add',
    questionId: bindQuestion.id,
    answerEventId: bindAnswer.id,
    connection: 'δ 只依赖 ε，不依赖 x₀',
    result: '一致连续',
  }, { agent: bindAgent })
  check('answer has no message id during the teaching turn', bindAnswer.messageId === '', bindAnswer.messageId)
  const bindSession = { id: 'sess-bind', header: { id: 'sess-bind', agentPreset: 'inquiry' } }
  const bindReply = { id: 'msg-bind', role: 'assistant', content: [{ type: 'text', text: '一致连续把 x₀ 收进 ∀。' }] }
  eventHandler(bindSession, { type: 'assistant/message', data: { turn: 1, step: 2, message: bindReply } })
  const probe = openMemory({ homeDir: home })
  const boundLines = probe.linesForMessage('sess-bind', 'msg-bind')
  probe.close()
  check('commit binds the turn answer to the message', boundLines.length === 1 && boundLines[0].id === bindLine.id, JSON.stringify(boundLines))
  const bindStatus = listeners.find((entry) => entry.event === 'agent/status').handler
  bindStatus({ agent: bindAgent, status: 'idle' })
  const bindTask = {
    role: 'user',
    id: 'task-bind',
    content: [{ type: 'text', text: '[dsh-inquiry-reflect] 学习反思任务' }],
    source: { kind: 'plugin:dsh-inquiry' },
  }
  await handler({ agent: bindAgent, messages: [bindTask], signal: { aborted: false } }, () => enter([bindTask]))
  const inherited = await recorder.execute({ kind: 'event', eventKind: 'answer', result: '反思补记。' }, { agent: bindAgent })
  check('reflection answer inherits the previous message id', inherited.messageId === 'msg-bind', inherited.messageId)

  const oldGuess=await recorder.execute({kind:'event',eventKind:'question',sourceKind:'reconstructed',question:'他想问锚定吗？'},exec)
  const revisedQ=await recorder.execute({kind:'event',eventKind:'question',sourceKind:'he_asked',question:'为什么在此处停下？',supersedes:oldGuess.id},exec)
  const shared=openMemory({homeDir:home})
  check('question correction reaches memory',shared.read('event',revisedQ.id).supersedes===oldGuess.id)
  shared.setLineStatusForMessage('sess-bind','msg-bind',bindLine.id,'rejected')
  shared.close()
  const retry=userMessage('没有跟上')
  const afterFeedback=await handler({agent:bindAgent,messages:[retry]},()=>enter([retry]))
  check('next turn sees last disputed step',afterFeedback.messages.some(m=>m.content[0].text.includes('本人标记不理解')))
  eventHandler(bindSession,{type:'assistant/message',data:{turn:2,step:1,message:{...bindReply,id:'msg-again'}}})
  await handler({agent:bindAgent,messages:[bindTask]},()=>enter([bindTask]))
  const unbound=await recorder.execute({kind:'event',eventKind:'answer',result:'两轮都可能'}, {agent:bindAgent})
  check('reflection across two replies does not silently choose latest',unbound.messageId==='')
  const attributed=await recorder.execute({kind:'event',eventKind:'answer',messageId:'msg-bind',result:'第一轮的解释'}, {agent:bindAgent})
  check('reflection can target the earlier reply',attributed.messageId==='msg-bind')

  // —— 检索检查：外部事实的锚点 + 这一轮没有检索调用 → 记一条 norm ——
  const searchAgent = makeAgent({ id: 'sess-search' })
  const searchUser = userMessage('Android 15 的定位权限现在怎么写？')
  await handler({ agent: searchAgent, messages: [searchUser], signal: { aborted: false } }, () => enter([searchUser]))
  const searchSession = { id: 'sess-search', header: { id: 'sess-search', agentPreset: 'inquiry' } }
  await recorder.execute({
    kind: 'event',
    eventKind: 'question',
    sourceKind: 'he_asked',
    object: 'Android 定位权限',
    question: 'Android 15 的定位权限现在怎么写？',
    quote: 'Android 15 的定位权限现在怎么写？',
  }, { agent: searchAgent })
  const searchReply = { id: 'msg-s1', role: 'assistant', content: [{ type: 'text', text: '用 Android 15 的 API 34；参考 https://developer.android.com 。' }] }
  eventHandler(searchSession, { type: 'assistant/message', data: { turn: 1, step: 2, message: searchReply } })
  const searchProbe = openMemory({ homeDir: home })
  const searchFailures = searchProbe.latestContractFailures('sess-search', 'msg-s1')
  searchProbe.close()
  check('external claim without a search call is recorded', searchFailures.some((failure) => failure.rule === 'search_first'), JSON.stringify(searchFailures))

  const searchAgent2 = makeAgent({ id: 'sess-search2' })
  const searchUser2 = userMessage('Android 15 的定位权限现在怎么写？')
  await handler({ agent: searchAgent2, messages: [searchUser2], signal: { aborted: false } }, () => enter([searchUser2]))
  const searchSession2 = { id: 'sess-search2', header: { id: 'sess-search2', agentPreset: 'inquiry' } }
  eventHandler(searchSession2, { type: 'tool/call', data: { turn: 1, step: 1, name: 'web_search' } })
  const searchReply2 = { id: 'msg-s2', role: 'assistant', content: [{ type: 'text', text: '用 Android 15 的 API 34；参考 https://developer.android.com 。' }] }
  eventHandler(searchSession2, { type: 'assistant/message', data: { turn: 1, step: 2, message: searchReply2 } })
  const searchProbe2 = openMemory({ homeDir: home })
  const searchPass = searchProbe2.latestContractFailures('sess-search2', 'msg-s2')
  const titleHint = searchProbe2.titleHint('sess-search')
  searchProbe2.close()
  check('a search call in the turn clears the search check', !searchPass.some((failure) => failure.rule === 'search_first'), JSON.stringify(searchPass))
  check('title hint comes from the first question object', titleHint === 'Android 定位权限', titleHint)

  const shift = userMessage('换一个：操作系统里的虚拟内存')
  const shiftMethod = await recorder.execute({
    kind: 'method',
    content: '虚拟内存·页表',
    form: '先给一次缺页的完整路径，再让他填每一步',
    effect: '能把路径背全',
    conditions: '先走过一次实例',
    domains: ['操作系统'],
  }, exec)
  const out4 = await handler({ agent, messages: [shift], signal: { aborted: false } }, () => enter([shift]))
  check('topic shift injects a case block', out4.messages.length === 3)
  check('topic shift uses notice form', out4.messages[0].source.form === 'notice' && typeof out4.messages[0].source.summary === 'string')
  check('topic shift names the topic', out4.messages[0].source.summary.includes('操作系统'), out4.messages[0].source.summary)
  check('topic shift carries the case', out4.messages[0].content[0].text.includes('缺页') && out4.messages[0].content[0].text.includes('过去的尝试'))
  check('topic shift case exists', shiftMethod.ok === true)

  const sub = makeAgent({ id: 'sub-1', origin: 'subagent' })
  const subMsg = userMessage('帮我查一下')
  const out5 = await handler({ agent: sub, messages: [subMsg], signal: { aborted: false } }, () => enter([subMsg]))
  check('subagent is not injected', out5.messages.length === 1)

  const aborted = await handler({ agent, messages: [userMessage('新消息')], signal: { aborted: true } }, () => enter([userMessage('新消息')]))
  check('aborted signal is not injected', aborted.messages.length === 1)

  const noUser = await handler({ agent, messages: [{ role: 'assistant', content: [] }], signal: { aborted: false } }, () => enter([{ role: 'assistant', content: [] }]))
  check('no user message means no injection', noUser.messages.length === 1)

  // 第二个会话自己拿首轮
  const other = makeAgent({ id: 'sess-2' })
  const otherMsg = userMessage('数学分析里一致连续再讲讲')
  const out6 = await handler({ agent: other, messages: [otherMsg], signal: { aborted: false } }, () => enter([otherMsg]))
  check('another session gets its own first injection', out6.messages.length === 3)

  // —— 轮末反思 ——
  const statusHandler = listeners.find((entry) => entry.event === 'agent/status')?.handler
  check('turn-end listener registered', typeof statusHandler === 'function')
  const followups = []
  const reflectAgent = makeAgent({ id: 'sess-reflect' })
  reflectAgent.followup = (message) => followups.push(message)
  const reflectTurn = userMessage('一致连续的定义里 δ 为什么不依赖 x？')
  await handler({ agent: reflectAgent, messages: [reflectTurn], signal: { aborted: false } }, () => enter([reflectTurn]))
  statusHandler({ agent: reflectAgent, status: 'idle' })
  await new Promise((resolve) => setTimeout(resolve, 700))
  check('idle after a real turn starts one reflection', followups.length === 1, `got ${followups.length}`)
  check('reflection carries the marker', followups[0]?.content[0].text.includes('[dsh-inquiry-reflect]') === true)
  check('reflection is plugin-sourced and notice-formed', followups[0]?.source.kind === 'plugin:dsh-inquiry' && followups[0]?.source.form === 'notice')
  const reflectInput = followups[0]
  const outReflect = await handler({ agent: reflectAgent, messages: [reflectInput], signal: { aborted: false } }, () => enter([reflectInput]))
  check('reflection turn receives no injection', outReflect.messages.length === 1)
  statusHandler({ agent: reflectAgent, status: 'idle' })
  const secondTurn = userMessage('再讲讲一致连续里的 ε 怎么取')
  await handler({ agent: reflectAgent, messages: [secondTurn], signal: { aborted: false } }, () => enter([secondTurn]))
  statusHandler({ agent: reflectAgent, status: 'idle' })
  await new Promise((resolve) => setTimeout(resolve, 700))
  check('reflection respects the cooldown', followups.length === 1, `got ${followups.length}`)

  // 琐碎消息不反思
  const trivialAgent = makeAgent({ id: 'sess-trivial' })
  trivialAgent.followup = (message) => followups.push(message)
  const trivialMsg = userMessage('好')
  await handler({ agent: trivialAgent, messages: [trivialMsg], signal: { aborted: false } }, () => enter([trivialMsg]))
  statusHandler({ agent: trivialAgent, status: 'idle' })
  await new Promise((resolve) => setTimeout(resolve, 700))
  check('trivial turn starts no reflection', followups.length === 1, `got ${followups.length}`)

  // 子代理不反思
  const subAgent = makeAgent({ id: 'sess-sub2', origin: 'subagent' })
  subAgent.followup = (message) => followups.push(message)
  const subTurn = userMessage('这是一条足够长的子代理输入，不该触发反思轮')
  await handler({ agent: subAgent, messages: [subTurn], signal: { aborted: false } }, () => enter([subTurn]))
  statusHandler({ agent: subAgent, status: 'idle' })
  await new Promise((resolve) => setTimeout(resolve, 700))
  check('subagent starts no reflection', followups.length === 1, `got ${followups.length}`)

  // —— 闲置整理：单独装一个 ctx，把闲置时限压到 80ms、关掉反思 ——
  const dreamFollowups = []
  const dreamListeners = []
  const dreamCtx = {
    effect: (callback) => {
      const dispose = callback()
      if (typeof dispose === 'function') dreamDisposers.push(dispose)
      return dispose
    },
    tools: { register: () => () => {} },
    systemPrompt: { section: () => () => {} },
    on: (event, listener) => dreamListeners.push({ event, listener }),
    logger,
  }
  await preset.apply(dreamCtx, { locale: 'zh', homeDir: join(root, 'dream'), reflect: false, dream: true, dreamIdleMs: 80, avoidPeakHours: false })
  const dreamPre = dreamListeners.find((entry) => entry.event === 'agent/pre-step').listener
  const dreamStatus = dreamListeners.find((entry) => entry.event === 'agent/status').listener
  const dreamAgent = makeAgent({ id: 'sess-dream' })
  dreamAgent.followup = (message) => dreamFollowups.push(message)
  const dreamTurn = userMessage('符号学的四步程序怎么接到发生学上？')
  await dreamPre({ agent: dreamAgent, messages: [dreamTurn], signal: { aborted: false } }, () => enter([dreamTurn]))
  dreamStatus({ agent: dreamAgent, status: 'idle' })
  await new Promise((resolve) => setTimeout(resolve, 700))
  check('idle consolidation starts a dream turn', dreamFollowups.length === 1, `got ${dreamFollowups.length}`)
  check('dream carries the marker', dreamFollowups[0]?.content[0].text.includes('[dsh-inquiry-dream]') === true)
  check('dream is plugin-sourced', dreamFollowups[0]?.source.kind === 'plugin:dsh-inquiry')
  dreamStatus({ agent: dreamAgent, status: 'idle' })
  await new Promise((resolve) => setTimeout(resolve, 700))
  check('dream does not re-arm without new activity', dreamFollowups.length === 1, `got ${dreamFollowups.length}`)
  const dreamTurn2 = userMessage('再补一条：这样的形式下次还能用吗？')
  await dreamPre({ agent: dreamAgent, messages: [dreamTurn2], signal: { aborted: false } }, () => enter([dreamTurn2]))
  dreamStatus({ agent: dreamAgent, status: 'idle' })
  await new Promise((resolve) => setTimeout(resolve, 700))
  check('new activity re-arms a dream', dreamFollowups.length === 2, `got ${dreamFollowups.length}`)

  // 短消息不跳过反思：「教我符号学分析」只有 7 个字
  const shortAgent = makeAgent({ id: 'sess-short' })
  shortAgent.followup = (message) => followups.push(message)
  const shortTurn = userMessage('教我符号学分析')
  await handler({ agent: shortAgent, messages: [shortTurn], signal: { aborted: false } }, () => enter([shortTurn]))
  statusHandler({ agent: shortAgent, status: 'idle' })
  await new Promise((resolve) => setTimeout(resolve, 700))
  check('a short real question still reflects', followups.length === 2, `got ${followups.length}`)

  // —— 反思频率：默认每 2 轮一次 ——
  {
    const n2Followups = []
    const n2Listeners = []
    const n2Ctx = {
      effect: (callback) => {
        const dispose = callback()
        if (typeof dispose === 'function') dreamDisposers.push(dispose)
        return dispose
      },
      tools: { register: () => () => {} },
      systemPrompt: { section: () => () => {} },
      on: (event, listener) => n2Listeners.push({ event, listener }),
      logger,
    }
    await preset.apply(n2Ctx, { locale: 'zh',
      homeDir: join(root, 'reflect-n2'),
      reflectEveryTurns: 2,
      reflectCooldownMs: 1,
      dream: false,
    })
    const n2Pre = n2Listeners.find((entry) => entry.event === 'agent/pre-step').listener
    const n2Status = n2Listeners.find((entry) => entry.event === 'agent/status').listener
    const n2Agent = makeAgent({ id: 'sess-n2' })
    n2Agent.followup = (message) => n2Followups.push(message)
    const n2Turn1 = userMessage('第一轮：一致连续的定义是什么？')
    await n2Pre({ agent: n2Agent, messages: [n2Turn1], signal: { aborted: false } }, () => enter([n2Turn1]))
    n2Status({ agent: n2Agent, status: 'idle' })
    await new Promise((resolve) => setTimeout(resolve, 700))
    check('every-2 turns: first turn does not reflect', n2Followups.length === 0, `got ${n2Followups.length}`)
    const n2Turn2 = userMessage('第二轮：为什么 δ 不能依赖 x？')
    await n2Pre({ agent: n2Agent, messages: [n2Turn2], signal: { aborted: false } }, () => enter([n2Turn2]))
    n2Status({ agent: n2Agent, status: 'idle' })
    await new Promise((resolve) => setTimeout(resolve, 700))
    check('every-2 turns: second turn reflects once', n2Followups.length === 1, `got ${n2Followups.length}`)
    check('every-2 reflection keeps the marker', n2Followups[0]?.content[0]?.text.includes('[dsh-inquiry-reflect]') === true)
  }

  // Both automatic jobs must stay off even when their thresholds are met.
  {
    const listeners = [], queued = []
    const quiet = { ...dreamCtx, on: (event, listener) => listeners.push({event, listener}) }
    await preset.apply(quiet, { locale:'zh', homeDir:join(root,'quiet'), reflect:false, dream:false,
      reflectEveryTurns:1, reflectCooldownMs:1, dreamIdleMs:80, avoidPeakHours:false })
    const agent = makeAgent({id:'quiet'})
    agent.followup = message => queued.push(message)
    const messages = [userMessage('为什么配方可以用展开验证？')]
    const pre = listeners.find(row => row.event === 'agent/pre-step').listener
    const decision = await pre({agent, messages}, () => enter(messages))
    check('disabled automation keeps normal injection', decision.messages.length === 3)
    listeners.find(row => row.event === 'agent/status').listener({agent,status:'idle'})
    await new Promise(resolve => setTimeout(resolve,750))
    check('disabled reflection and dream never queue', queued.length === 0)
  }

  // —— 手动命令：/inquiry-reflect 与 /inquiry-dream ——
  {
    const manualFollowups = []
    const manualListeners = []
    const manualCommands = []
    const manualCtx = {
      effect: (callback) => {
        const dispose = callback()
        if (typeof dispose === 'function') dreamDisposers.push(dispose)
        return dispose
      },
      tools: { register: () => () => {} },
      systemPrompt: { section: () => () => {} },
      on: (event, listener) => manualListeners.push({ event, listener }),
      get: (name) => (name === 'commands'
        ? { register: (definition) => { manualCommands.push(definition); return () => {} } }
        : undefined),
      logger,
    }
    await preset.apply(manualCtx, { locale: 'zh',
      homeDir: join(root, 'manual-command'),
      reflectEveryTurns: 1,
      reflectCooldownMs: 1,
      dream: false,
    })
    check('two manual commands registered', manualCommands.length === 2, manualCommands.map((command) => command.name).join(','))
    check('reflect command is namespaced', manualCommands.some((command) => command.name === 'inquiry-reflect'))
    check('dream command is namespaced', manualCommands.some((command) => command.name === 'inquiry-dream'))
    const manualPre = manualListeners.find((entry) => entry.event === 'agent/pre-step').listener
    const manualStatus = manualListeners.find((entry) => entry.event === 'agent/status').listener
    const manualAgent = makeAgent({ id: 'sess-manual' })
    manualAgent.status = 'idle'
    manualAgent.followup = (message) => manualFollowups.push(message)
    const reflectCommand = manualCommands.find((command) => command.name === 'inquiry-reflect')
    const reflectResult = reflectCommand.handler({
      agent: manualAgent,
      rawInput: '重点看 δ 的取法',
      signal: { aborted: false },
    })
    check('manual reflect returns success', reflectResult.kind === 'success', JSON.stringify(reflectResult))
    const busyResult = reflectCommand.handler({ agent: manualAgent, rawInput: '', signal: { aborted: false } })
    check('manual reflect refuses while busy', busyResult.kind === 'error', JSON.stringify(busyResult))
    await new Promise((resolve) => setTimeout(resolve, 20))
    check('manual reflect enqueues one turn', manualFollowups.length === 1, `got ${manualFollowups.length}`)
    check('manual reflect keeps the marker and focus', manualFollowups[0]?.content[0]?.text.includes('[dsh-inquiry-reflect]') && manualFollowups[0]?.content[0]?.text.includes('重点看 δ'))
    const manualTask = manualFollowups[0]
    await manualPre({ agent: manualAgent, messages: [manualTask], signal: { aborted: false } }, () => enter([manualTask]))
    manualStatus({ agent: manualAgent, status: 'idle' })
    const dreamCommand = manualCommands.find((command) => command.name === 'inquiry-dream')
    const dreamResult = dreamCommand.handler({ agent: manualAgent, rawInput: '把画像收一收', signal: { aborted: false } })
    check('manual dream returns success', dreamResult.kind === 'success', JSON.stringify(dreamResult))
    await new Promise((resolve) => setTimeout(resolve, 20))
    check('manual dream enqueues one turn', manualFollowups.length === 2, `got ${manualFollowups.length}`)
    check('manual dream keeps the marker', manualFollowups[1]?.content[0]?.text.includes('[dsh-inquiry-dream]') === true)
  }

  // 用户轮开始时要取消待发的整理计时器
  const cancelFollowups = []
  const cancelListeners = []
  const cancelCtx = {
    effect: (callback) => {
      const dispose = callback()
      if (typeof dispose === 'function') dreamDisposers.push(dispose)
      return dispose
    },
    tools: { register: () => () => {} },
    systemPrompt: { section: () => () => {} },
    on: (event, listener) => cancelListeners.push({ event, listener }),
    logger,
  }
  await preset.apply(cancelCtx, { locale: 'zh', homeDir: join(root, 'dream-cancel'), reflect: false, dream: true, dreamIdleMs: 120, avoidPeakHours: false })
  const cancelPre = cancelListeners.find((entry) => entry.event === 'agent/pre-step').listener
  const cancelStatus = cancelListeners.find((entry) => entry.event === 'agent/status').listener
  const cancelAgent = makeAgent({ id: 'sess-dream-cancel' })
  cancelAgent.followup = (message) => cancelFollowups.push(message)
  const cancelFirst = userMessage('这条先让会话进入闲置')
  await cancelPre({ agent: cancelAgent, messages: [cancelFirst], signal: { aborted: false } }, () => enter([cancelFirst]))
  cancelStatus({ agent: cancelAgent, status: 'idle' })
  await new Promise((resolve) => setTimeout(resolve, 60))
  const cancelSecond = userMessage('这条在计时器到点前打断')
  await cancelPre({ agent: cancelAgent, messages: [cancelSecond], signal: { aborted: false } }, () => enter([cancelSecond]))
  await new Promise((resolve) => setTimeout(resolve, 700))
  check('a user turn cancels the pending dream timer', cancelFollowups.length === 0, `got ${cancelFollowups.length}`)

  // host 半边也能装配（只测注册面与懒打开）
  const hostTools = []
  const hostRoutes = []
  const webServerStub = {
    register: (route) => {
      hostRoutes.push(route)
      return () => {
        const index = hostRoutes.indexOf(route)
        if (index >= 0) hostRoutes.splice(index, 1)
      }
    },
  }
  let hostInject = null
  const hostCtx = {
    inject: (deps, callback) => { hostInject = { deps, callback } },
    get: () => undefined,
    effect: (callback) => {
      const dispose = callback()
      if (typeof dispose === 'function') hostDisposers.push(dispose)
      return dispose
    },
    tools: {
      register: (definition) => {
        hostTools.push(definition)
        return () => {}
      },
    },
    on: () => {},
    logger,
  }
  await import(pathToFileURL(join(root, 'host.js')).href).then((host) => host.apply(hostCtx, { locale: 'zh', homeDir: home }))
  check('host waits for webServer instead of probing once', hostInject !== null && hostInject.deps.join(',') === 'webServer')
  check('host registers nine read-only tools', hostTools.length === 9 && hostTools.every((tool) => tool.name.startsWith('inquiry_')), hostTools.map((tool) => tool.name).join(','))
  hostInject.callback({ webServer: webServerStub, effect: hostCtx.effect, logger })
  const readRoute = hostRoutes.find((route) => route.path === '/api/dsh-inquiry')
  const writeRoutes = hostRoutes.filter((route) => route.kind === 'exact')
  check('host registers the read action route once webServer appears',
    hostRoutes.length === 3 && readRoute !== undefined && readRoute.kind === 'prefix' && typeof readRoute.resource === 'function',
    JSON.stringify(hostRoutes.map((route) => `${route.kind} ${route.path}`)))
  check('host registers POST write routes as node handlers',
    writeRoutes.length === 2
      && writeRoutes.every((route) => typeof route.handler === 'function' && route.resource === undefined)
      && writeRoutes.map((route) => route.path).sort().join(',') === '/api/dsh-inquiry/line,/api/dsh-inquiry/message',
    JSON.stringify(writeRoutes.map((route) => route.path)))
  const portraitTool = hostTools.find((tool) => tool.name === 'inquiry_portrait')
  const view = await portraitTool.execute({}, { agent })
  check('host portrait tool reads the shared library', view.text.includes('课程、等级、进度、考试'))
  const viewTool = hostTools.find((tool) => tool.name === 'inquiry_view')
  const mapText = (await viewTool.execute({ depth: 'map' }, { agent })).text
  check('host view tool renders the domain map', mapText.includes('问学 ·') && mapText.includes('## 领域'), mapText.slice(0, 120))
  const readTool = hostTools.find((tool) => tool.name === 'inquiry_read')
  check('host read schema includes line and ground', readTool.parameters.properties.kind.enum.join(',') === 'event,portrait,method,material,line,ground')
  const readBack = await readTool.execute({ kind: 'method', id: method.id }, { agent })
  check('host read tool reads a preset-written record', readBack.text.includes('先给 δ 依赖 x 的反例'))
  const oldLine = await readTool.execute({ kind: 'line', id: line.id }, { agent })
  check('host read line shows superseded', oldLine.text.includes('superseded'), oldLine.text)
  const newLine = await readTool.execute({ kind: 'line', id: revised.id }, { agent })
  check('host read new line', newLine.text.includes('新连接'), newLine.text)
  const groundRead = await readTool.execute({ kind: 'ground', id: ground.id }, { agent })
  check('host read ground', groundRead.text.includes('同一个 ε') && groundRead.text.includes('被这些线用过'), groundRead.text)

  // —— 预设切换：standard 下建会话、首条前才切到 inquiry，header 仍保留创建值 ——
  const switchedAgent = makeAgent({ id: 'sess-switched' })
  switchedAgent.session.id = 'sess-switched'
  switchedAgent.session.header.agentPreset = 'standard'
  presetStates.set(switchedAgent.session, 'inquiry')
  const switchedFirst = userMessage('切换预设后的第一问是什么？')
  const switchedOut = await handler({ agent: switchedAgent, messages: [switchedFirst], signal: { aborted: false } }, () => enter([switchedFirst]))
  check('switched session gets inquiry injection', switchedOut.messages.length === 3, `got ${switchedOut.messages.length}`)
  const switchedProbe = openMemory({ homeDir: home })
  check('switched session row is saved', switchedProbe.sessionState('sess-switched') !== null)
  switchedProbe.close()
  const switchedReply = { id: 'msg-switched', role: 'assistant', content: [{ type: 'text', text: '# 切换后的回复\n\n正文。' }] }
  eventHandler(switchedAgent.session, { type: 'assistant/message', data: { turn: 1, step: 1, message: switchedReply } })
  const switchedProbe2 = openMemory({ homeDir: home })
  check('switched session binds its reply', switchedProbe2.sessionState('sess-switched')?.lastAssistantMessageId === 'msg-switched', JSON.stringify(switchedProbe2.sessionState('sess-switched')))
  switchedProbe2.close()

  const standardAgent = makeAgent({ id: 'sess-standard' })
  standardAgent.session.id = 'sess-standard'
  standardAgent.session.header.agentPreset = 'standard'
  const standardFirst = userMessage('标准模式的一问')
  const standardOut = await handler({ agent: standardAgent, messages: [standardFirst], signal: { aborted: false } }, () => enter([standardFirst]))
  check('standard session stays out of inquiry', standardOut.messages.length === 1)
  const standardProbe = openMemory({ homeDir: home })
  check('standard session is not saved', standardProbe.sessionState('sess-standard') === null)
  standardProbe.close()

  await checkEfficiency({preset,root,check,makeAgent,userMessage})
  const {watchNative}=await import(pathToFileURL(join(root,'go-intro.js')).href)
  const stopGo=watchNative(home,'sess-phone')
  const goAgent=makeAgent({id:'sess-phone'})
  async function askPhone(){
    const msg=userMessage('帮我辨认和声')
    return JSON.stringify((await handler({agent:goAgent,messages:[msg],signal:{aborted:false}},()=>enter([msg]))).messages)
  }
  check('native onboarding only on active Go chat',!JSON.stringify(out1).includes('dsh-Go 原生端在线')&&(await askPhone()).includes('dsh-Go 原生端在线'))
  check('native onboarding is not repeated',!(await askPhone()).includes('dsh-Go 原生端在线'))
  stopGo()
  await checkEnglish({root,check,makeAgent,userMessage})
  for (const dispose of dreamDisposers) dispose()
  for (const dispose of hostDisposers) dispose()
  for (const dispose of disposers) dispose()
  check('dispose unregisters preset tools', tools.length === 0)
  check('dispose lifts the protocol section', sections.length === 0)
} finally {
  for (const dispose of [...dreamDisposers, ...hostDisposers, ...disposers]) {
    try {
      dispose()
    } catch {
      /* ignore */
    }
  }
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 })
  } catch {
    console.log('  note 临时目录未删除（库连接仍被占用）')
  }
}

done()
