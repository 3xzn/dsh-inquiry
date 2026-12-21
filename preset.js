/**
 * dsh-inquiry / preset.js — 问学的预设半边（只在这个预设的作用域内生效；预设显示名：求索模式）
 *
 * 三件事：
 *   1. 常驻学习协议 prompt section
 *   2. inquiry_record：写事件 / 画像 / 形式案例 / 资料
 *   3. agent/pre-step 注入：首轮画像 + 形式案例；话题切换补一次案例
 *
 * 只读工具（inquiry_portrait / inquiry_methods / inquiry_open / inquiry_trace / inquiry_read）
 * 在宿主半边 host.js，所有模式可见。记忆存储与视图在 memory.js。
 */

import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { boundContextSummary, createUserMessage } from '@deepseek-ai/dsh-llm'
import {
  EVENT_KINDS,
  PORTRAIT_KINDS,
  RECORD_KINDS,
  defaultArtifactDir,
  openMemory,
} from './memory.js'
import { checkReply } from './contract.js'
import { buildView, renderView } from './view.js'

export const name = 'dsh-inquiry-preset'
export const inject = ['tools', 'systemPrompt']

const SOURCE_KIND = 'plugin:dsh-inquiry'
const KIND_LABEL = { event: '事件', portrait: '画像', method: '形式案例', material: '资料' }

/** 插件自己发起的两个任务轮：反思（每轮末）与整理（闲置）。 */
const REFLECT_MARKER = '[dsh-inquiry-reflect]'
const DREAM_MARKER = '[dsh-inquiry-dream]'
const DEFAULT_REFLECT_COOLDOWN_MS = 60_000
const DEFAULT_REFLECT_EVERY_TURNS = 2
const DEFAULT_DREAM_IDLE_MS = 3 * 60 * 60 * 1000
/** 手动命令：用户自己叫一次反思或整理。名字带前缀，避免和别的插件的 /dream 撞。 */
const REFLECT_COMMAND = 'inquiry-reflect'
const DREAM_COMMAND = 'inquiry-dream'
/** followup 静默失败时，防止 reflecting 状态永久卡死。 */
const TASK_RELEASE_MS = 120_000
/** 排到下一次会话/下一轮再跑（给 followup 留一点收尾时间）。 */
const TASK_DELAY_MS = 400

function reflectionPrompt(focus = '') {
  const note = String(focus ?? '').trim()
  return `学习反思任务（插件排的任务轮，不是他对你说的话）。

回顾上次反思以来的这几轮（它们还在上下文里），把还没记下的东西用 inquiry_record / inquiry_ground / inquiry_line 补上：
1 发言与疑问：原话放 quote。先判断这条发言里他是否在发问——只有他确实有一个答不上来的问题（不理解 ≡ 无法回答某个问题）才建 question。陈述、决定、评价、纠正不建 question，必要时记 observation 或 utterance。一条发言确有多个疑问才拆多条；只陈述时不拆。疑问的对象是他不理解的那个对象，不是他的论点。sourceKind 必填：他确实在发问写 he_asked；如果你仍从陈述里提炼了疑问，写 reconstructed（动作栏不显示它）。对象类型与意向写 objectType / intent，自由文本，不替对象预设理解维度。
2 回答：答了哪条疑问，记一条 answer 事件；answerTo 可选，只用于兼容旧数据，不再强制。
3 理解线：为每个疑问建一条 inquiry_line，写 connection / result / open；根据先用 inquiry_ground 逐条写，再把 id 挂到线。不要用一段 answer 的 grounds 代替线。
4 线关系：依赖、对照、细化、收编用 inquiry_line action=link 记；supersedes 与 subsumes 不是一回事。
5 形式案例：这一轮出现了可复用的形式（内容与条件都写得出），记一条形式案例；没有就跳过。
6 追问：这条疑问若是接着上一问或上一答问的，把 inquiry_record 的 follows 指向上一条 question 或 answer 的 id；不是接着问就不填——没有显式标就不推断，也不按对象猜。
判据只看这一轮的对象与他当时想要什么：知识点说得通即可；idea 要能讲出生成逻辑、适用范围、必要性、能否推广；考试要能解与所学直接相关的题。不要套一张评分表，也不写「理解到几成」。
先看一眼库里已有的：inquiry_trace（按对象或领域）、inquiry_open。只补缺口，没有可记的就回复「问学反思：无需记忆」，不要编。${note ? `\n他这次特别指出：${note.slice(0, 500)}` : ''}
最后只回一行：『问学反思：已补记 N 条』或『问学反思：无需记忆』，不要解释。`
}

function dreamPrompt(focus = '') {
  const note = String(focus ?? '').trim()
  return `学习记忆整理任务（插件排的整理轮，不是他对你说的话）。

整理这个库，只动画像与形式案例，绝不改写事件：
1 同一形式在事件里重复出现三次以上且结果一致的，提升为一条形式案例：内容、形式、条件、结果写清，证据填事件 id。
2 与新事件矛盾的画像：新增一条纠正并用 supersedes 指向旧条，旧条不改。
3 长期未答的疑问保持开着，不要用散文把它「解决」掉。
先看 inquiry_trace 与 inquiry_open 再动手；没有可整理的回复「问学整理：无需整理」。${note ? `\n他这次特别指出：${note.slice(0, 500)}` : ''}
最后只回一行：『问学整理：…』或『问学整理：无需整理』，不要解释。`
}

function taskMessage(marker, text, manual = false) {
  const label = marker === DREAM_MARKER
    ? (manual ? '问学 · 学习记忆整理（手动）' : '问学 · 学习记忆整理（闲置）')
    : (manual ? '问学 · 学习反思（手动）' : '问学 · 学习反思（轮末）')
  return createUserMessage({
    content: [{ type: 'text', text: `${marker} ${text}` }],
    source: {
      kind: SOURCE_KIND,
      form: 'notice',
      summary: label,
    },
  })
}

function isTaskText(text) {
  return text.includes(REFLECT_MARKER) || text.includes(DREAM_MARKER)
}

/** 一句「好」「继续」不值得再开一轮反思；但「教我符号学分析」只有 7 个字，不是琐碎。 */
function isTrivial(text) {
  const t = String(text ?? '').trim()
  return /^(好|嗯|哦|呃|ok|okay|可以|继续|谢谢|收到|行|好的|嗯嗯)[。.!！]?$/i.test(t)
}

/** 峰时窗口结束的时间；不在峰时返回 null。 */
function nextPeakEnd(date) {
  const h = date.getHours()
  if (h >= 9 && h < 12) return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0)
  if (h >= 14 && h < 18) return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 18, 0, 0, 0)
  return null
}

/** 闲置计时：到点若落在峰时，顺延到峰时结束，而不是再加一个完整的三小时。 */
function dreamDelay(idleMs, avoidPeak) {
  if (!avoidPeak) return idleMs
  const due = new Date(Date.now() + idleMs)
  const end = nextPeakEnd(due)
  if (end === null) return idleMs
  return Math.max(idleMs, end.getTime() - Date.now() + 5 * 60 * 1000)
}

/** 与 meow-memory 一致：北京时间 9–12、14–18 是峰时，整理轮避开。 */
function isPeakHour(date) {
  const h = date.getHours()
  return (h >= 9 && h < 12) || (h >= 14 && h < 18)
}

function protocolText(artifactDir) {
  return `【问学 · 学习协议】

你陪一个具体的人学，不是在做抽象问答。他不是在听你讲，是在自己把它学到手；你的活是给出适合这个人和这件事的形式与材料。

学习者画像与相关形式案例会在第一轮自动给出；之后要自己查：inquiry_portrait（画像）、inquiry_methods（形式案例）、inquiry_open（还没答的疑问）、inquiry_trace（某一对象或领域的事件）。
案例是过去的尝试：先判断当前情境与条件是否相同，相同可参考，不同就换。
画像是学习关系里的判断，不是他的属性；他说不对，新增一条纠正并指向旧条，旧条不改。

路线可以提，但要说清它只是其中一条、可以撤、不封口。他要是想上课程、按等级走、看进度、准备考试，这些都是学习可以采取的形式，接住它们；要不要用、用到哪一步，由他定。别的学习插件提供这类东西时照常配合：课程、等级、进度、考试都是他选的形式，不设成默认。

理解先按对象与意向来判：知识点能说得通，idea 要能讲出生成逻辑、适用范围、必要性与能否推广，考试看能不能解与所学直接相关的题。同一句「懂了」在这几种场合判法不同，不要压成一把统一的尺子，也不写「理解到几成」「真正理解」。
题只在它是与所学直接相关的实际问题时才算数；模式化的训练题可以当练习，不拿它当理解的判据。
画像随新情况改；用他的词，不用我造的词。

语言契约：系统提示里有【语言契约】时按它写；它只约束你的输出，不约束他的输入和节奏。没有就不启用；每个用户轮前面有一行【本轮契约】，按它写这一轮。

外部事实：凡涉及库、接口、版本、价格、新闻、论文这类会过期的东西，先检索（web_search / advance_fetch）再断言；查不到就明说查不到，不拿记忆里的旧版本当现状。回答里出现链接、版本号或近年份时，这一轮必须至少有一次检索调用——否则下一轮会被记一条「检索」未过。

要交代清楚：疑问是什么、根据是什么、根据与结果怎么连接。只给结论不算学到。
发言、疑问、理解线三件事分开：原话是源，疑问是读出来的对象，线是「根据 → 连接 → 结果」的单元。一条发言有多个疑问，拆成多条 question；一段回答回答多个疑问，就建多条线；每条线有自己的根据、连接、结果。不要用一段散文代替三条线。
疑问必须是他自己的发问，不是从陈述里提炼出来的；他不理解的对象才成为 question 的对象。陈述、决定、评价、纠正不建 question。sourceKind 写 he_asked（他确实在发问）或 reconstructed（从陈述里提炼）；只有 he_asked 会进动作栏。
一条疑问接着前面问的，记录时用 follows 指向上一条 question 或 answer；没有显式标就不推断，也不按对象猜——追问链只存显式的边。
根据用 inquiry_ground 逐条记；复用就传 id；不要把多段根据塞进一个 grounds 字段。线用 inquiry_line 建；线之间的关系用 inquiry_line action=link 记。answer 事件的 grounds/connection/result 只是源文本，结构化内容走 inquiry_ground + inquiry_line。
对象类型与意向写 objectType / intent，自由文本。不要为了分类而分类，也不要替知识点、idea、数学能力、考试各设一套理解维度；理解的要求由具体疑问决定。
学完用 inquiry_record 记一条事件：对象、形式、疑问、根据、结果、还开着什么、他的反应与原话。answer 不再强制 answerTo；answerTo 只用于兼容旧数据。open 里写下的未决项会出现在 inquiry_open。事件落到疑问、根据、连接与结果，不写成「今天学了 XXX」的流水账。
对这个人或这种形式有了新认识，记一条画像或一条形式案例；形式案例必须带内容、形式、结果与条件。
要长期留着的写成文件放 ${artifactDir}，再记一条资料指过去。一组疑问要一起看，用 inquiry_set 存成问题集（只是索引，不删疑问）；要一份可重建的 Markdown 笔记，用 inquiry_note 写进 ${artifactDir}（带生成时间与来源 id）。
他要删记录时用 inquiry_forget，可删 event / portrait / method / material / line / ground；删完把 id 报给他；清空整个学习库要他逐字确认。`
}

function textOf(message) {
  const content = Array.isArray(message?.content) ? message.content : []
  return content
    .filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join(' ')
}

/** 助手消息的正文；没有文本返回空串。 */
function assistantText(message) {
  const content = Array.isArray(message?.content) ? message.content : []
  return content
    .filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
}

/** 带 tool-call 的消息是中间步骤，不是最终回复；不拿它做语言检查。 */
function hasToolCall(message) {
  const content = Array.isArray(message?.content) ? message.content : []
  return content.some((block) => block?.type === 'tool-call')
}

const RULE_LABEL = { heading_latin: '标题', terms_ascii: '行内代码', english_repeat: '英文句', search_first: '检索' }

const CJK_RE = /[\u3400-\u9fff]/
/** 检索类工具：外部搜索/抓取。本地记忆检索（inquiry_/memory_）不算。 */
function isExternalSearchTool(name) {
  const n = String(name ?? '')
  if (n === '' || n.startsWith('inquiry_') || n.startsWith('memory_')) return false
  return /search|fetch|browse|lookup|retriev/i.test(n)
}
/** 回答里像外部事实的锚点：链接、版本号、近年份。只用来触发软检查，不做真值判断。 */
const EXTERNAL_CLAIM_RE = /(https?:\/\/|\b(?:API|Android|iOS|SDK|Python|Node|Chrome|Windows|Linux)\s?\d{1,3}(?:\.\d+)?\b|\b20(?:2[5-9]|[3-9]\d)\b)/

function externalClaim(text) {
  const hit = String(text ?? '').match(EXTERNAL_CLAIM_RE)
  return hit ? hit[0].slice(0, 60) : ''
}

/**
 * 会话名：宿主给中文会话起了纯英文标题时，用第一条疑问的对象改回中文名。
 * 只改 provider 生成的标题（用户手动改过的不动），一次会话只改一次。
 */
function fixSessionTitle(ctx, session, state, mem, sid) {
  if (state.titleFixed === true) return
  let service
  try {
    service = typeof ctx.get === 'function' ? ctx.get('sessionTitle') : undefined
  } catch {
    return
  }
  if (!service || typeof service.rename !== 'function' || typeof service.get !== 'function') return
  let snapshot
  try {
    snapshot = service.get(session)
  } catch {
    return
  }
  const title = typeof snapshot?.title === 'string' ? snapshot.title : ''
  if (title === '' || snapshot?.source?.kind !== 'provider') return
  if (CJK_RE.test(title)) return
  if (!CJK_RE.test(state.lastUserText || '')) return
  const hint = mem.titleHint(sid)
  if (hint === '') return
  try {
    service.rename(session, hint)
    state.titleFixed = true
    ctx.logger?.info?.(`dsh-inquiry: 会话名改为「${hint}」（原标题「${title}」是英文）session=${sid}`)
  } catch (error) {
    ctx.logger?.warn?.(`dsh-inquiry: 会话名改写失败（fail-open）：${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * 每轮都带的契约摘要：语言契约（若启用）＋外部事实先检索（常驻）＋上一轮未过的具体条目。
 * v4 的设计就是逐轮重述——契约要贴在用户消息旁边，不能只在失败后补一次。
 */
function contractDigest(mem, failures) {
  const parts = []
  const contract = String(mem.languageContract() ?? '').replace(/\s+/g, ' ').trim()
  if (contract !== '') parts.push(`语言：${contract.slice(0, 160)}`)
  parts.push('外部事实先检索再断言，查不到就明说')
  if (failures.length > 0) {
    const detail = failures.map((failure) => {
      const label = RULE_LABEL[failure.rule] ?? failure.rule
      return failure.detail ? `${label} ${failure.detail}` : label
    }).join('；')
    parts.push(`上一轮未过：${detail}（本轮先改）`)
  }
  return `【本轮契约】${parts.join('；')}。`
}

function isSubagent(agent) {
  return agent?.session?.header?.origin === 'subagent'
}

function workspaceOf(agent) {
  const cwd = agent?.session?.header?.cwd
  return typeof cwd === 'string' ? cwd : ''
}

function sessionOf(agent) {
  const id = agent?.session?.header?.id ?? agent?.id
  return typeof id === 'string' ? id : ''
}

function labelOf(kind) {
  return KIND_LABEL[kind] ?? kind
}

function summaryOf(kind, row) {
  if (kind === 'event') {
    const head = `${row.kind}${row.object ? ` · ${row.object}` : ''}`
    const body = row.question || row.result || row.quote || row.response || row.grounds || row.open || ''
    return `${head}${body ? `：${body.slice(0, 120)}` : ''}`
  }
  if (kind === 'portrait') return `${row.kind}${row.topic ? ` · ${row.topic}` : ''}：${row.content.slice(0, 120)}`
  if (kind === 'method') return `${row.content.slice(0, 100)}｜${row.form.slice(0, 80)}`
  return `${row.title}：${row.location.slice(0, 100)}`
}

function injectionMessage(block) {
  if (block.kind === 'first') {
    return createUserMessage({
      content: [{ type: 'text', text: block.text }],
      source: { kind: SOURCE_KIND, form: 'snapshot', sections: block.sections },
    })
  }
  return createUserMessage({
    content: [{ type: 'text', text: block.text }],
    source: {
      kind: SOURCE_KIND,
      form: 'notice',
      summary: block.kind === 'resume' ? '接续候选 · 按当下意向核对' : boundContextSummary(`话题切到「${block.topic}」：补一次形式案例（不是规则）`),
    },
  })
}

/** 契约摘要行：每个真实用户轮一条，贴在用户消息前。 */
function contractNotice(text) {
  return createUserMessage({
    content: [{ type: 'text', text }],
    source: { kind: SOURCE_KIND, form: 'notice', summary: '问学 · 契约（本轮）' },
  })
}

/** @param {ReturnType<typeof openMemory>} mem
 *  @param {(agent: unknown) => string} [defaultMessageId] 插件任务轮里给 answer 补上一条消息 id */
function buildRecorder(mem, defaultMessageId = () => '') {
  return {
    name: 'inquiry_record',
    description:
      '写一条学习记录。kind：event 一次学习事件／portrait 一条画像／method 一条形式案例／material 一份资料。一次只记一件事。事件落到疑问、根据、连接与结果，不记「今天学了 XXX」的流水账。answer 不再强制 answerTo；结构化内容用 inquiry_ground + inquiry_line，answer 的 grounds/connection/result 只是源文本。画像只记能改变教法的判断，不评分、不分级；纠正旧条时用 supersedes 指向旧条，旧条不改。形式案例必须绑定内容与结果，否则只是刻板印象。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind'],
      properties: {
        kind: {
          type: 'string',
          enum: [...RECORD_KINDS],
          description: '记哪一类：event 事件 / portrait 画像 / method 形式案例 / material 资料。下面的字段按 kind 取用。',
        },
        eventKind: {
          type: 'string',
          enum: [...EVENT_KINDS],
          description: '仅 event：utterance 原话 / question 疑问 / answer 回答 / observation 观察 / totalization 总括 / source 出处。',
        },
        object: { type: 'string', description: '仅 event：理解对象的名字（知识点、idea、数学能力、考试等，自由文本），写最短可辨认的名字。' },
        objectType: { type: 'string', description: '仅 event：对象类型，自由文本（如 knowledge / idea / 数学能力 / 考试）；不设枚举。' },
        intent: { type: 'string', description: '仅 event：这次想从这个对象那里得到什么，一句话；不设枚举。' },
        portraitKind: {
          type: 'string',
          enum: [...PORTRAIT_KINDS],
          description: '仅 portrait：self 他的自我描述（逐字）/ observation 我在具体情境里的观察 / boundary 不要做什么 / goal 当前目标 / state 当前状态 / language 他用或他拒的词。',
        },
        content: { type: 'string', description: 'portrait 的画像内容 / method 的内容（学的是什么）。' },
        form: { type: 'string', description: 'event 与 method：这次用的形式。' },
        situation: { type: 'string', description: '仅 event：当时的状态与目标，一句。' },
        question: { type: 'string', description: '仅 event 且 eventKind=question：一个自足的疑问。原话放 quote；一条发言有多个疑问时，每个疑问各记一条，不要用整句原话。' },
        grounds: { type: 'string', description: '仅 event：旧式根据文本，作为源文本保留；结构化根据用 inquiry_ground，不要在这里塞多段。' },
        connection: { type: 'string', description: '仅 event：旧式连接文本；结构化的连接用 inquiry_line。' },
        result: { type: 'string', description: '仅 event：旧式结果文本；结构化的结果用 inquiry_line。' },
        open: { type: 'string', description: '仅 event：还开着什么。写下的未决项会出现在 inquiry_open。' },
        response: { type: 'string', description: '仅 event：他做了什么（追问、复述、拒绝、要求换形式、自己讲一遍）。method 也用它记他的反应。' },
        quote: { type: 'string', description: '仅 event：他的原话，逐字。question 会用它建一条 utterance；span 用 quoteStart/quoteEnd。' },
        sourceEvent: { type: 'string', description: '仅 question：这条疑问从哪条 utterance 读出。省略且给了 quote 时，工具先建 utterance 再建 question。' },
        sourceKind: { type: 'string', enum: ['he_asked', 'reconstructed'], description: '仅 question，必填：he_asked 他确实在发问；reconstructed 你从陈述里提炼的疑问（不进动作栏，不自动删）。' },
        follows: { type: 'string', description: '仅 question：这条疑问接着哪一条问/答（上一条 question 或 answer 事件的 id）。不是接着问就省略；不要按对象猜。' },
        quoteStart: { type: 'integer', description: '仅 question：疑问在原话里的起始位置（Unicode code point，从 0 起）。可省略。' },
        quoteEnd: { type: 'integer', description: '仅 question：疑问在原话里的结束位置（不含；code point）。可省略。' },
        answerTo: { type: 'string', description: '仅 event 且 eventKind=answer：可选，指向一条 question 事件；只用于兼容旧数据。' },
        messageId: { type: 'string', description: '仅 event 且 eventKind=answer：可省略。教学轮结束时由宿主按本轮新写的 answer 自动绑到最终 assistant message id；反思/整理轮默认绑到上一条真实回答。' },
        methodRef: { type: 'string', description: '仅 event：这次用的形式案例 id。' },
        portraitRefs: { type: 'array', items: { type: 'string' }, description: '仅 event：这次用到或改动的画像 id。' },
        links: { type: 'array', items: { type: 'string' }, description: '仅 event：相关事件 id。' },
        domains: { type: 'array', items: { type: 'string' }, description: '学科或领域，如「数学分析」「操作系统」。' },
        topic: { type: 'string', description: '仅 portrait：这条画像属于哪个主题（如「数学分析」「图像化」）。' },
        evidence: { type: 'array', items: { type: 'string' }, description: 'portrait 与 method：证据（事件 id 或一句情境）。' },
        supersedes: { type: 'string', description: 'question / portrait / method：这条纠正或取代哪一条的 id（必须已存在）。旧条不改。' },
        source: { type: 'string', enum: ['self', 'agent', 'material'], description: '仅 portrait：self 他说的话 / agent 我的观察 / material 资料。默认按 kind 取。' },
        effect: { type: 'string', description: '仅 method：效果。' },
        conditions: { type: 'string', description: '仅 method：条件（什么时候适用）。' },
        title: { type: 'string', description: '仅 material：资料名。' },
        location: { type: 'string', description: '仅 material：路径或 URL。' },
        usage: { type: 'string', description: '仅 material：用途。' },
        reliability: { type: 'string', description: '仅 material：可信度。' },
        caveats: { type: 'string', description: '仅 material：坑。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok', 'kind', 'id', 'line'],
        properties: {
          ok: { type: 'boolean' },
          kind: { type: 'string' },
          id: { type: 'string' },
          line: { type: 'string' },
          sourceEvent: { type: 'string' },
          messageId: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `已记入${labelOf(value.kind)}（id=${value.id}）：${value.line}` }],
    },
    execute: async (args, exec) => {
      const kind = String(args?.kind ?? '').trim()
      if (!RECORD_KINDS.includes(kind)) throw new Error(`kind 必须是 ${RECORD_KINDS.join(' / ')}`)
      const context = { workspace: workspaceOf(exec?.agent), sessionId: sessionOf(exec?.agent) }
      let row
      if (kind === 'event') {
        const eventKind = String(args.eventKind ?? '').trim()
        if (!EVENT_KINDS.includes(eventKind)) throw new Error(`event 需要 eventKind：${EVENT_KINDS.join(' / ')}`)
        // 疑问的来源要由记录者当场判：从陈述里提炼的疑问不算他的发问（0.7.3）。
        if (eventKind === 'question' && !['he_asked', 'reconstructed'].includes(String(args.sourceKind ?? '').trim())) {
          throw new Error('question 必须标 sourceKind：he_asked（他确实在发问）或 reconstructed（从陈述里提炼）')
        }
        const explicitMessageId = String(args.messageId ?? '').trim()
        const inheritedMessageId = eventKind === 'answer' && explicitMessageId === ''
          ? String(defaultMessageId(exec?.agent) ?? '').trim()
          : ''
        row = mem.recordEvent({
          ...context,
          kind: eventKind,
          object: args.object,
          objectType: args.objectType,
          intent: args.intent,
          domains: args.domains,
          form: args.form,
          situation: args.situation,
          question: args.question,
          grounds: args.grounds,
          connection: args.connection,
          result: args.result,
          open: args.open,
          response: args.response,
          quote: args.quote,
          sourceEvent: args.sourceEvent,
          sourceKind: args.sourceKind,
          follows: args.follows,
          quoteStart: args.quoteStart,
          quoteEnd: args.quoteEnd,
          answerTo: args.answerTo,
          messageId: explicitMessageId || inheritedMessageId,
          methodRef: args.methodRef,
          portraitRefs: args.portraitRefs,
          links: args.links,
        })
      } else if (kind === 'portrait') {
        const portraitKind = String(args.portraitKind ?? '').trim()
        if (!PORTRAIT_KINDS.includes(portraitKind)) throw new Error(`portrait 需要 portraitKind：${PORTRAIT_KINDS.join(' / ')}`)
        row = mem.recordPortrait({
          kind: portraitKind,
          topic: args.topic,
          content: args.content,
          evidence: args.evidence,
          supersedes: args.supersedes,
          source: args.source,
        })
      } else if (kind === 'method') {
        row = mem.recordMethod({
          content: args.content,
          form: args.form,
          response: args.response,
          effect: args.effect,
          conditions: args.conditions,
          domains: args.domains,
          evidence: args.evidence,
          supersedes: args.supersedes,
        })
      } else {
        row = mem.recordMaterial({
          title: args.title,
          location: args.location,
          usage: args.usage,
          reliability: args.reliability,
          caveats: args.caveats,
          domains: args.domains,
        })
      }
      return {
        ok: true,
        kind,
        id: row.id,
        line: summaryOf(kind, row),
        ...(kind === 'event' ? { sourceEvent: row.source_event, messageId: row.message_id } : {}),
      }
    },
  }
}

/** @param {ReturnType<typeof openMemory>} mem */
function buildGround(mem) {
  return {
    name: 'inquiry_ground',
    description:
      '记一条根据（一条可引用的句子），返回 id。一条根据一行；同一条根据要多条线用就复用这个 id，不要复制。反思一条根据：新增一条并用 supersedes 指向旧条，旧条不改。旧事件里的整段 grounds 文本不通过这个工具重写。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['content'],
      properties: {
        content: { type: 'string', description: '一条可引用的根据；只写一个句子/一个出处，不把多段塞进来。' },
        kind: { type: 'string', description: '自由文本，推荐 definition / premise / derivation / evidence / example / other。可省略。' },
        source: { type: 'string', description: '文本位置、URL 或一句出处；不复制原文。可省略。' },
        note: { type: 'string', description: '备注。可省略。' },
        supersedes: { type: 'string', description: '这条纠正/替代哪条根据的 id；旧条标 superseded，内容不改。可省略。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok', 'id'],
        properties: { ok: { type: 'boolean' }, id: { type: 'string' } },
      },
      render: (_args, value) => [{ type: 'text', text: `已记入根据（id=${value.id}）` }],
    },
    execute: async (args) => {
      const row = mem.recordGround({
        content: args?.content,
        kind: args?.kind,
        source: args?.source,
        note: args?.note,
        supersedes: args?.supersedes,
      })
      return { ok: true, id: row.id }
    },
  }
}

/** @param {ReturnType<typeof openMemory>} mem */
function buildLine(mem) {
  return {
    name: 'inquiry_line',
    description:
      '写一条理解线，或改线之间的关系。action=add：为一个疑问建一条线（questionId + answerEventId + connection/result/open + grounds + links）。action=link：连两条已存在的线（依赖/对照/细化/收编）。action=revise：新建一条线并用 supersedes 指向旧线；旧线标 superseded，内容不改。工具不写 confirmed/rejected，确认只由用户触发。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['add', 'link', 'revise'], description: 'add 建线 / link 连线 / revise 修订。' },
        questionId: { type: 'string', description: 'add/revise：疑问事件 id。' },
        answerEventId: { type: 'string', description: 'add/revise：回答源事件 id（answer/utterance/totalization）。' },
        connection: { type: 'string', description: 'add/revise：根据与结果怎么连接。' },
        result: { type: 'string', description: 'add/revise：答成了什么。' },
        open: { type: 'string', description: 'add/revise：还开着什么。' },
        spanStart: { type: 'integer', description: 'add/revise：这条线在回答文本里的起始位置（code point）。可省略。' },
        spanEnd: { type: 'integer', description: 'add/revise：结束位置（不含）。可省略。' },
        grounds: {
          type: 'array',
          description: 'add/revise：这条线用的根据；每项 { id, role?, note? }，id 来自 inquiry_ground。',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id'],
            properties: {
              id: { type: 'string' },
              role: { type: 'string' },
              note: { type: 'string' },
            },
          },
        },
        links: {
          type: 'array',
          description: 'add/revise：这条线连到哪些已存在的线；每项 { toLineId, kind, note? }。',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['toLineId', 'kind'],
            properties: {
              toLineId: { type: 'string' },
              kind: { type: 'string' },
              note: { type: 'string' },
            },
          },
        },
        note: { type: 'string', description: '这条线的说明。可省略。' },
        status: { type: 'string', enum: ['proposed', 'open'], description: 'add/revise：默认 proposed；open 表示还没收口。' },
        lineId: { type: 'string', description: 'revise：要修订的旧线 id。' },
        fromLine: { type: 'string', description: 'link：起点线 id。' },
        toLine: { type: 'string', description: 'link：终点线 id。' },
        kind: { type: 'string', description: 'link：关系类型，推荐 depends_on / contrasts_with / refines / subsumes / other。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok', 'action', 'id', 'line'],
        properties: {
          ok: { type: 'boolean' },
          action: { type: 'string' },
          id: { type: 'string' },
          line: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `${value.action === 'link' ? '已连线' : '已记入理解线'}（id=${value.id}）：${value.line}` }],
    },
    execute: async (args) => {
      const action = String(args?.action ?? '').trim()
      if (!['add', 'link', 'revise'].includes(action)) throw new Error('action 必须是 add / link / revise')
      if (action === 'link') {
        const row = mem.linkLines({
          fromLine: args.fromLine,
          toLine: args.toLine,
          kind: args.kind,
          note: args.note,
        })
        return { ok: true, action, id: row.id, line: `${row.from_line} → ${row.to_line}（${row.kind}）` }
      }
      const row = action === 'revise'
        ? mem.reviseLine({
          lineId: args.lineId,
          questionId: args.questionId,
          answerEventId: args.answerEventId,
          connection: args.connection,
          result: args.result,
          open: args.open,
          spanStart: args.spanStart,
          spanEnd: args.spanEnd,
          grounds: args.grounds,
          links: args.links,
          note: args.note,
          status: args.status,
        })
        : mem.recordLine({
          questionId: args.questionId,
          answerEventId: args.answerEventId,
          connection: args.connection,
          result: args.result,
          open: args.open,
          spanStart: args.spanStart,
          spanEnd: args.spanEnd,
          grounds: args.grounds,
          links: args.links,
          note: args.note,
          status: args.status,
        })
      const line = mem.describe('line', row)
      return { ok: true, action, id: row.id, line: line.length > 300 ? `${line.slice(0, 299)}…` : line }
    },
  }
}

/**
 * @param {ReturnType<typeof openMemory>} mem
 * @param {{info?: (message: string) => void}} [logger]
 */
function buildForget(mem, logger) {
  return {
    name: 'inquiry_forget',
    description:
      '删掉学习记忆里的一条记录，或在明确确认后清空整个学习库。可删 event / portrait / method / material / line / ground。他要求删除私密材料、错误记录、或不想留下某条时用。删除不可撤销；清空要逐字确认。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind'],
      properties: {
        kind: {
          type: 'string',
          enum: ['event', 'portrait', 'method', 'material', 'line', 'ground', 'all'],
          description: '删哪一类；all 表示清空整个库，此时必须同时把 confirm 逐字写成 DELETE-ALL。',
        },
        id: { type: 'string', description: '要删的记录 id（kind 不是 all 时填；先用 inquiry_read 或 inquiry_trace 拿到）。' },
        confirm: { type: 'string', description: 'kind=all 时必填，逐字写 DELETE-ALL。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok', 'kind', 'deleted'],
        properties: {
          ok: { type: 'boolean' },
          kind: { type: 'string' },
          id: { type: 'string' },
          deleted: { type: 'number' },
          referencesCleared: { type: 'number' },
          tables: { type: 'object' },
        },
      },
      render: (_args, value) => [
        {
          type: 'text',
          text: value.kind === 'all'
            ? `已清空学习库（删除 ${value.deleted} 行）`
            : value.deleted > 0
              ? `已删除${labelOf(value.kind)}：${value.id}${value.referencesCleared > 0 ? `（清理 ${value.referencesCleared} 处引用）` : ''}`
              : `${labelOf(value.kind)}里没有这条：${value.id}`,
        },
      ],
    },
    execute: async (args) => {
      const kind = String(args?.kind ?? '').trim()
      if (kind === 'all') {
        const result = mem.forgetAll(args?.confirm)
        logger?.info?.(`dsh-inquiry: forgot all（删除 ${result.deleted} 行）`)
        return { ok: true, ...result }
      }
      const result = mem.forget(kind, args?.id)
      logger?.info?.(`dsh-inquiry: forgot ${kind} ${result.id}（deleted=${result.deleted}）`)
      return { ok: true, ...result }
    },
  }
}

/**
 * 问题集（0.7.3，PD-0155=D）：标签只当索引；问题集是「选中的一组」，不是新层级。
 * 集合只存 question 事件 id，不改疑问本身，也不改变它在视图里的过滤方式。
 */
function buildSet(mem) {
  const show = (set) => {
    const lines = [`「${set.name}」（${set.id}）· ${set.count} 条`]
    for (const item of set.items) {
      lines.push(`- ${item.question || item.object || '（未写疑问）'} ｜ ${item.questionId}${item.follows ? ` ｜ 追问 ${item.follows}` : ''}`)
    }
    return lines.join('\n')
  }
  return {
    name: 'inquiry_set',
    description:
      '问题集：把一组疑问存成「选中的一组」——只是索引，不是层级，不改疑问本身。'
      + 'action=create 建集合（name，可带 questionIds）；add 把疑问加进集合；read 读一个集合；list 列出集合；remove 删集合（疑问不删）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['create', 'add', 'read', 'list', 'remove'], description: '做什么。' },
        name: { type: 'string', description: 'create：集合名。' },
        setId: { type: 'string', description: 'add/read/remove：集合 id。' },
        questionIds: { type: 'array', items: { type: 'string' }, description: 'create/add：question 事件 id（不是理解线 id）。' },
        note: { type: 'string', description: '可选备注。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok', 'action', 'text'],
        properties: { ok: { type: 'boolean' }, action: { type: 'string' }, id: { type: 'string' }, text: { type: 'string' } },
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    execute: async (args) => {
      const action = String(args?.action ?? '').trim()
      if (action === 'create') {
        const set = mem.createQuestionSet({ name: args?.name, note: args?.note, questionIds: args?.questionIds })
        return { ok: true, action, id: set.id, text: `已建问题集${show(set)}` }
      }
      if (action === 'add') {
        const result = mem.addToQuestionSet(args?.setId, args?.questionIds, args?.note)
        return { ok: true, action, id: result.set.id, text: `已加入 ${result.added} 条：${show(result.set)}` }
      }
      if (action === 'read') {
        const set = mem.readQuestionSet(args?.setId)
        if (set === null) throw new Error(`问题集不存在：${args?.setId}`)
        return { ok: true, action, id: set.id, text: show(set) }
      }
      if (action === 'list') {
        const sets = mem.listQuestionSets()
        return {
          ok: true,
          action,
          text: sets.length === 0 ? '还没有问题集。' : sets.map((set) => `- ${set.name}（${set.id}）· ${set.count} 条`).join('\n'),
        }
      }
      const removed = mem.removeQuestionSet(args?.setId)
      return { ok: true, action, id: removed.id, text: `已删问题集 ${removed.id}（${removed.removed} 条；疑问本身还在）` }
    },
  }
}

/**
 * 笔记导出（0.7.3，PD-0159=A）：artifacts 里的 Markdown 是正本，可重建、带来源与生成时间。
 * 内容由 view.js 的 renderView 生成；本工具只补生成信息与来源 id，再落盘。
 */
function buildNote(mem, artifactDir) {
  const stamp = (value) => {
    const date = new Date(value)
    const pad = (n) => String(n).padStart(2, '0')
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
  }
  return {
    name: 'inquiry_note',
    description:
      `把学习视图写成一份 artifacts 笔记（Markdown 正本，目录 ${artifactDir}）：带生成时间、读法、范围与来源 id，可重建。`
      + '参数与 inquiry_view 相同；title 是笔记名，set 传问题集 id。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title: { type: 'string', description: '笔记名（也是文件名前缀）。可省略，默认带时间。' },
        axis: { type: 'string', enum: ['time', 'qa', 'followup', 'topic'], description: '主轴，默认 qa。' },
        depth: { type: 'string', enum: ['map', 'index', 'argument', 'genesis'], description: '深度，默认 index。' },
        domain: { type: 'string', description: '只按领域标签过滤。可省略。' },
        sessionId: { type: 'string', description: '只按会话过滤。可省略。' },
        set: { type: 'string', description: '只取这个问题的集合（inquiry_set 的 id）。可省略。' },
        k: { type: 'integer', minimum: 1, maximum: 200, description: '最多列多少条，默认 60。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok', 'path', 'bytes', 'lines'],
        properties: {
          ok: { type: 'boolean' },
          path: { type: 'string' },
          bytes: { type: 'number' },
          lines: { type: 'number' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `笔记已写入 ${value.path}（${value.bytes} 字节，${value.lines} 条）` }],
    },
    execute: async (args) => {
      const view = buildView(mem.viewRows(), {
        axis: args?.axis,
        depth: args?.depth,
        domain: args?.domain,
        sessionId: args?.sessionId,
        setId: args?.set,
        k: args?.k,
      })
      const title = String(args?.title ?? '').trim() || `问学笔记 ${stamp(view.generatedAt)}`
      const lineIds = []
      const questionIds = []
      for (const entry of view.entries) {
        if (entry.kind === 'question') {
          if (!questionIds.includes(entry.id)) questionIds.push(entry.id)
          if (entry.lineId !== '' && !lineIds.includes(entry.lineId)) lineIds.push(entry.lineId)
        } else {
          if (!lineIds.includes(entry.id)) lineIds.push(entry.id)
          if (entry.questionId && !questionIds.includes(entry.questionId)) questionIds.push(entry.questionId)
        }
      }
      const scope = []
      if (view.scope.sessionId !== '') scope.push(`会话 ${view.scope.sessionId}`)
      if (view.scope.domain !== '') scope.push(`领域 ${view.scope.domain}`)
      if (view.scope.setId !== '') scope.push(`问题集 ${view.scope.setId}`)
      const shortList = (ids) => (ids.length <= 20 ? ids.join('、') : `${ids.slice(0, 20).join('、')}…（共 ${ids.length} 条）`)
      const header = [
        `# ${title}`,
        '',
        `> 生成：${stamp(view.generatedAt)} ｜ 读法：${view.axis} · ${view.depth} ｜ 范围：${scope.length > 0 ? scope.join('；') : '全部'}`,
        `> 重建：用 inquiry_note 传同一组参数（axis=${view.axis} depth=${view.depth}${view.scope.setId !== '' ? ` set=${view.scope.setId}` : ''}${view.scope.sessionId !== '' ? ` sessionId=${view.scope.sessionId}` : ''}）`,
        '',
      ].join('\n')
      const footer = [
        '',
        '## 来源 id',
        `- 理解线 ${lineIds.length}：${lineIds.length > 0 ? shortList(lineIds) : '（无）'}`,
        `- 疑问 ${questionIds.length}：${questionIds.length > 0 ? shortList(questionIds) : '（无）'}`,
        '',
      ].join('\n')
      const written = mem.writeNote({ name: title, content: `${header}\n${renderView(view)}\n${footer}` })
      return { ok: true, path: written.path, bytes: written.bytes, lines: view.entries.length }
    },
  }
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{homeDir?: string}} [config]
 */
export async function apply(ctx, config = {}) {
  const homeDir = typeof config.homeDir === 'string' && config.homeDir.trim() !== ''
    ? resolve(config.homeDir.trim())
    : undefined
  const mem = openMemory({ homeDir })
  const artifactDir = defaultArtifactDir(homeDir)
  try {
    mkdirSync(artifactDir, { recursive: true })
  } catch (error) {
    ctx.logger?.warn?.(`dsh-inquiry: 产物目录创建失败：${error instanceof Error ? error.message : String(error)}`)
  }

  ctx.effect(() => () => mem.close())
  // 注册挂在插件自己的上下文上：预设卸载时 section 与工具一起注销。
  ctx.effect(() => ctx.systemPrompt.section({
    name: 'dsh-inquiry:protocol',
    order: 140,
    text: protocolText(artifactDir),
  }))
  // 语言契约做成动态 section：契约在时每步都在，撤掉画像后下一轮就不再出现。
  // 不用逐轮 notice，避免会话流里每轮多一条插件通知。
  ctx.effect(() => ctx.systemPrompt.section({
    name: 'dsh-inquiry:language-contract',
    order: 141,
    interpolate: false,
    text: () => {
      const contract = mem.languageContract()
      return contract === '' ? '' : `【语言契约】\n${contract}\n（只约束你的输出；没有这条就不启用。）`
    },
  }))
  ctx.effect(() => ctx.tools.register(buildRecorder(mem, (agent) => {
    const sid = sessionOf(agent)
    if (sid === '') return ''
    const state = stateOf(sid)
    if (state.turnOrigin !== 'plugin') return ''
    return state.lastAssistantMessageId || mem.sessionState(sid)?.lastAssistantMessageId || ''
  })))
  ctx.effect(() => ctx.tools.register(buildGround(mem)))
  ctx.effect(() => ctx.tools.register(buildLine(mem)))
  ctx.effect(() => ctx.tools.register(buildForget(mem, ctx.logger)))
  ctx.effect(() => ctx.tools.register(buildSet(mem)))
  ctx.effect(() => ctx.tools.register(buildNote(mem, artifactDir)))

  const reflectEnabled = config.reflect !== false
  const dreamEnabled = config.dream !== false
  const avoidPeakHours = config.avoidPeakHours !== false
  const reflectCooldownMs = Number(config.reflectCooldownMs) > 0 ? Number(config.reflectCooldownMs) : DEFAULT_REFLECT_COOLDOWN_MS
  const reflectEveryTurns = Number.isInteger(Number(config.reflectEveryTurns)) && Number(config.reflectEveryTurns) >= 1
    ? Number(config.reflectEveryTurns)
    : DEFAULT_REFLECT_EVERY_TURNS
  const dreamIdleMs = Number(config.dreamIdleMs) > 0 ? Number(config.dreamIdleMs) : DEFAULT_DREAM_IDLE_MS
  const states = new Map()

  const stateOf = (sid) => {
    let state = states.get(sid)
    if (!state) {
      state = {
        agent: null,
        turnSeen: false,
        turnOrigin: '',
        turnEventFloor: 0,
        turnSubstantive: false,
        turnSearched: false,
        titleFixed: false,
        turnsSinceReflect: 0,
        lastUserText: '',
        lastUserMessageId: '',
        lastAssistantText: '',
        lastAssistantMessageId: '',
        lastCheckShownFor: '',
        substantive: false,
        dreamDirty: false,
        lastDreamAt: 0,
        reflecting: false,
        reflectSince: 0,
        lastReflectAt: 0,
        dreamTimer: null,
        sendTimer: null,
        releaseTimer: null,
      }
      states.set(sid, state)
    }
    return state
  }

  /** 排一轮插件任务（反思或整理）：先置状态，再 followup 起一个新轮。返回是否排入。 */
  const startTask = (state, agent, marker, text, options = {}) => {
    if (state.reflecting || typeof agent?.followup !== 'function') return false
    if (agent?.status !== undefined && agent.status !== 'idle') return false
    const manual = options?.manual === true
    const delayMs = Number.isFinite(options?.delayMs) ? Math.max(0, Number(options.delayMs)) : TASK_DELAY_MS
    state.reflecting = true
    state.reflectSince = Date.now()
    state.sendTimer = setTimeout(() => {
      state.sendTimer = null
      try {
        agent.followup(taskMessage(marker, text, manual))
        ctx.logger?.info?.(`dsh-inquiry: ${marker === DREAM_MARKER ? '整理' : '反思'}轮已排入 session=${sessionOf(agent)}${manual ? '（手动）' : ''}`)
      } catch (error) {
        state.reflecting = false
        ctx.logger?.warn?.(`dsh-inquiry: 任务轮启动失败（fail-open）：${error instanceof Error ? error.message : String(error)}`)
      }
    }, delayMs)
    state.sendTimer.unref?.()
    state.releaseTimer = setTimeout(() => {
      state.releaseTimer = null
      if (state.reflecting && Date.now() - state.reflectSince > TASK_RELEASE_MS) state.reflecting = false
    }, TASK_RELEASE_MS)
    state.releaseTimer.unref?.()
    return true
  }

  /** 每轮结束都把闲置计时重新挂上；只有自上次整理后有新活动才起整理轮。 */
  const armDream = (state, agent) => {
    if (!dreamEnabled) return
    if (state.dreamTimer) clearTimeout(state.dreamTimer)
    state.dreamTimer = null
    if (!state.substantive || !state.dreamDirty) return
    const delay = dreamDelay(dreamIdleMs, avoidPeakHours)
    state.dreamTimer = setTimeout(() => {
      state.dreamTimer = null
      try {
        if (state.reflecting || !state.substantive || !state.dreamDirty) return
        if (avoidPeakHours && isPeakHour(new Date())) return armDream(state, agent)
        state.dreamDirty = false
        state.lastDreamAt = Date.now()
        startTask(state, agent, DREAM_MARKER, dreamPrompt())
      } catch {
        /* fail-open：整理轮失败不影响会话 */
      }
    }, delay)
    state.dreamTimer.unref?.()
  }

  ctx.effect(() => () => {
    for (const state of states.values()) {
      if (state.dreamTimer) clearTimeout(state.dreamTimer)
      if (state.sendTimer) clearTimeout(state.sendTimer)
      if (state.releaseTimer) clearTimeout(state.releaseTimer)
    }
    states.clear()
  })

  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    try {
      if (!decision || decision.kind !== 'enter') return decision
      const agent = payload?.agent
      if (!agent || isSubagent(agent) || payload?.signal?.aborted) return decision
      const messages = Array.isArray(decision.messages) ? decision.messages : []
      const userMessages = messages.filter((message) => message?.source?.kind === 'user')

      const sid = sessionOf(agent)
      if (sid === '') return decision
      const state = stateOf(sid)
      state.agent = agent

      // 这一轮是谁起的：只有真实用户轮才写语言检查。插件任务轮（本插件的反思/整理、
      // meow-memory 的反思等）的助手回复是他看得见的会话消息，但不是他对问学的回复。
      // turnOrigin 在 idle 时清空；真实用户轮出现时覆盖插件轮的判断。
      const pluginMessages = messages.filter((message) => typeof message?.source?.kind === 'string' && message.source.kind.startsWith('plugin:'))
      // 真实用户轮＝至少有一条不是插件/系统注入的 user 消息。meow-memory 的反思任务也是一条
      // user 消息（source=plugin:meow-memory），但它不是他的回复——按来源判，不按文本猜。
      // 0.6.3 之前的写法把这种任务轮当成真实用户轮：它的助手回复被检查、覆盖了
      // lastAssistantMessageId，真正那一轮的失败检查就再也没被注入过。
      const humanMessages = userMessages.filter((message) => {
        const kind = message?.source?.kind
        return typeof kind !== 'string' || kind === '' || kind === 'user'
      })
      if (humanMessages.length > 0) {
        // 新的一轮：记下事件水位；最终 assistant message 提交时，把这一轮写的 answer 绑到它。
        if (state.turnOrigin !== 'user') state.turnEventFloor = mem.maxEventRowId(sid)
        state.turnOrigin = 'user'
        // 每一轮重新算「这一轮检索过没有」，供 commit 时的软检查用。
        state.turnSearched = false
      } else if (pluginMessages.length > 0) {
        state.turnOrigin = 'plugin'
        if (pluginMessages.some((message) => isTaskText(textOf(message)))) {
          state.reflecting = true
          state.reflectSince = Date.now()
        }
      }
      if (humanMessages.length === 0) return decision

      const last = humanMessages[humanMessages.length - 1]
      const text = textOf(last)
      if (text.trim() === '') return decision

      // 插件自己排的任务轮：不注入，也不当作他的新输入。
      if (isTaskText(text)) {
        state.reflecting = true
        state.reflectSince = Date.now()
        return decision
      }

      // 同一轮后续步骤会再次进入 pre-step；按用户消息 id 去重，避免契约/检查行重复。
      const userMessageId = typeof last.id === 'string' ? last.id : ''
      if (userMessageId !== '' && state.lastUserMessageId === userMessageId) return decision
      if (userMessageId !== '') state.lastUserMessageId = userMessageId

      state.turnSeen = true
      state.lastUserText = text
      // 真实用户轮一开始就取消闲置计时：整理只能在 idle 之后起，不能插进活跃会话。
      if (state.dreamTimer) {
        clearTimeout(state.dreamTimer)
        state.dreamTimer = null
      }
      if (!isTrivial(text)) {
        state.substantive = true
        state.turnSubstantive = true
        state.dreamDirty = true
      }

      const block = mem.buildInjection({ text, sid, cwd: workspaceOf(agent) })

      // 契约摘要每轮都带：语言契约＋外部事实先检索＋上一轮未过的条目。
      // 失败条目按消息去重（同一条回复只念一次），摘要本身不重复省略。
      let failures = []
      const lastAssistantId = mem.sessionState(sid)?.lastAssistantMessageId ?? ''
      if (lastAssistantId !== '' && state.lastCheckShownFor !== lastAssistantId) {
        failures = mem.latestContractFailures(sid, lastAssistantId)
        if (failures.length > 0) state.lastCheckShownFor = lastAssistantId
      }
      const digestText = contractDigest(mem, failures)

      const injected = []
      if (block) injected.push(injectionMessage(block))
      injected.push(contractNotice(digestText))
      const index = messages.indexOf(last)
      const rewritten = [...messages]
      rewritten.splice(index < 0 ? messages.length : index, 0, ...injected)
      ctx.logger?.info?.(
        `dsh-inquiry: injected ${[block?.kind, 'contract'].filter(Boolean).join('+')}`
        + ` (${(block?.text.length ?? 0) + digestText.length} chars) session=${sid}`,
      )
      return { ...decision, messages: rewritten }
    } catch (error) {
      ctx.logger?.warn?.(`dsh-inquiry: pre-step 注入失败（fail-open）：${error instanceof Error ? error.message : String(error)}`)
      return decision
    }
  })

  // 语言检查：pre-step 拿不到上一轮回复（decision.messages 只有本步 claim 的 user 消息），
  // 所以改在 session/event 的 assistant/message 上检查。只检查有文本、没有 tool-call 的最终回复；
  // 只认真实用户轮（turnOrigin==='user'），插件任务轮（本插件反思/整理、meow-memory 反思等）
  // 不检查，避免把任务摘要当成他的回复。检查结果只写事实，下一轮 pre-step 只注入一次失败行。
  ctx.on('session/event', (session, event) => {
    try {
      // 检索调用只记「这一轮检索过」这个事实，供外部事实的软检查用；不评价检索质量。
      if (event?.type === 'tool/call') {
        const callSid = typeof session?.id === 'string' ? session.id : ''
        if (callSid !== '' && states.has(callSid) && isExternalSearchTool(event?.data?.name)) {
          stateOf(callSid).turnSearched = true
        }
        return
      }
      if (event?.type !== 'assistant/message') return
      if (session?.header?.origin === 'subagent') return
      const presetId = session?.header?.agentPreset
      if (presetId !== undefined && presetId !== 'inquiry') return
      const sid = typeof session?.id === 'string' ? session.id : ''
      if (sid === '') return
      // 本预设只处理自己的会话：要么 pre-step 已经见过它，要么 header 明确是 inquiry。
      // 这样即使监听器落在全局作用域，也不会把别的模式的回复写进学习库。
      if (!states.has(sid) && presetId !== 'inquiry') return
      const state = stateOf(sid)
      if (state.turnOrigin !== 'user' || state.reflecting) return
      const message = event?.data?.message
      const text = assistantText(message)
      if (text.trim() === '') return
      if (hasToolCall(message)) return
      const messageId = typeof message?.id === 'string' ? message.id : ''
      if (messageId === '') return

      // 把这一轮写的 answer 事件绑到这条最终回复；动作栏靠它从 messageId 找到理解线。
      const bound = mem.bindAnswerEventsToMessage(sid, messageId, state.turnEventFloor)
      state.turnEventFloor = 0
      state.lastAssistantMessageId = messageId
      if (bound > 0) ctx.logger?.info?.(`dsh-inquiry: 绑定 ${bound} 条 answer 到 message=${messageId}`)

      const previousText = state.lastAssistantText
      state.lastAssistantText = text
      state.lastCheckShownFor = ''
      mem.saveSession(sid, { lastAssistantMessageId: messageId })

      const turn = Number.isInteger(event?.data?.turn) ? event.data.turn : 0

      if (mem.languageContract() !== '') {
        const checks = checkReply(text, { previousText })
        if (checks.length > 0) {
          mem.recordContractChecks(sid, messageId, turn, checks)
          const failed = checks.filter((check) => check.pass === 0).length
          if (failed > 0) {
            ctx.logger?.info?.(`dsh-inquiry: 语言检查 ${failed} 处失败 session=${sid} message=${messageId}`)
          }
        }
      }

      // 外部事实的软检查：回答里出现链接/版本号/近年份，但这一轮一次检索都没调。
      // 只记事实并在下一轮提示，不阻断、不判定内容对错。
      if (!state.turnSearched) {
        const claim = externalClaim(text)
        if (claim !== '') {
          mem.recordContractChecks(sid, messageId, turn, [{ rule: 'search_first', pass: 0, detail: claim }], 'norm')
          ctx.logger?.info?.(`dsh-inquiry: 检索检查未过（${claim}）session=${sid} message=${messageId}`)
        }
      }

      fixSessionTitle(ctx, session, state, mem, sid)
    } catch (error) {
      ctx.logger?.warn?.(`dsh-inquiry: 语言检查失败（fail-open）：${error instanceof Error ? error.message : String(error)}`)
    }
  })

  // 轮末反思：一个真轮结束后、没有别的轮在跑时，起一轮反思把缺口补上。
  ctx.on('agent/status', ({ agent, status }) => {
    try {
      if (status !== 'idle') return
      if (isSubagent(agent)) return
      const sid = sessionOf(agent)
      if (sid === '') return
      const state = stateOf(sid)
      state.agent = agent
      state.turnOrigin = ''
      state.turnEventFloor = 0
      if (state.reflecting) {
        state.reflecting = false
        state.reflectSince = 0
        state.lastReflectAt = Date.now()
        armDream(state, agent)
        return
      }
      const sawTurn = state.turnSeen
      const turnSubstantive = state.turnSubstantive
      state.turnSeen = false
      state.turnSubstantive = false
      if (sawTurn && turnSubstantive) state.turnsSinceReflect += 1
      if (sawTurn
        && reflectEnabled
        && turnSubstantive
        && state.turnsSinceReflect >= reflectEveryTurns
        && Date.now() - state.lastReflectAt >= reflectCooldownMs) {
        if (startTask(state, agent, REFLECT_MARKER, reflectionPrompt())) {
          state.turnsSinceReflect = 0
        }
      }
      armDream(state, agent)
    } catch (error) {
      ctx.logger?.warn?.(`dsh-inquiry: 轮末调度失败（fail-open）：${error instanceof Error ? error.message : String(error)}`)
    }
  })

  // 手动命令：用户自己叫一次反思或整理。命令只排任务轮，不直接写库；
  // 名字带 inquiry- 前缀，避免和 meow-memory 的 /dream 撞。
  const manualCommand = (marker) => {
    const isReflect = marker === REFLECT_MARKER
    return {
      name: isReflect ? REFLECT_COMMAND : DREAM_COMMAND,
      description: isReflect
        ? '让问学现在反思：补记这一轮与上次反思以来漏掉的发言、疑问、回答、理解线与形式案例。'
        : '让问学现在整理：只整理画像与形式案例，不改事件与理解线。',
      input: { hint: isReflect ? '可选：这次想重点补记什么' : '可选：这次想重点整理什么' },
      handler: (invocation) => {
        const agent = invocation?.agent
        if (!agent) return { kind: 'error', text: '问学：无法确定当前会话。' }
        if (agent?.session?.header?.origin === 'subagent') {
          return { kind: 'error', text: '问学：子代理没有独立的学习库，手动命令只能在主会话使用。' }
        }
        const sid = sessionOf(agent)
        if (sid === '') return { kind: 'error', text: '问学：无法确定当前会话 id。' }
        const state = stateOf(sid)
        state.agent = agent
        if (state.reflecting) {
          return { kind: 'error', text: '问学：已经在反思或整理中，等这一轮结束再试。' }
        }
        if (agent?.status !== undefined && agent.status !== 'idle') {
          return { kind: 'error', text: '问学：当前这一轮还没结束，等它结束后再试。' }
        }
        const focus = typeof invocation?.rawInput === 'string' ? invocation.rawInput.trim().slice(0, 500) : ''
        const text = isReflect ? reflectionPrompt(focus) : dreamPrompt(focus)
        if (!startTask(state, agent, marker, text, { delayMs: 0, manual: true })) {
          return { kind: 'error', text: '问学：没能排入任务轮，当前会话不可用。' }
        }
        if (isReflect) {
          state.turnsSinceReflect = 0
          return { kind: 'success', text: '已排入反思轮；它会接着这条命令运行，补记缺口。' }
        }
        state.dreamDirty = false
        state.lastDreamAt = Date.now()
        return { kind: 'success', text: '已排入整理轮；它只整理画像与形式案例，不改事件与理解线。' }
      },
    }
  }
  const reflectCommand = manualCommand(REFLECT_MARKER)
  const dreamCommand = manualCommand(DREAM_MARKER)
  let commandTimer = null
  const tryRegisterCommands = (attempt) => {
    if (typeof ctx.get !== 'function') return
    let commands
    try {
      commands = ctx.get('commands')
    } catch {
      commands = undefined
    }
    if (commands !== undefined && typeof commands.register === 'function') {
      try {
        ctx.effect(() => commands.register(reflectCommand))
        ctx.effect(() => commands.register(dreamCommand))
        ctx.logger?.info?.('dsh-inquiry: /inquiry-reflect 与 /inquiry-dream 已注册')
      } catch (error) {
        ctx.logger?.warn?.(`dsh-inquiry: 手动命令注册失败：${error instanceof Error ? error.message : String(error)}`)
      }
      return
    }
    if (attempt < 20) {
      commandTimer = setTimeout(() => tryRegisterCommands(attempt + 1), 1000)
      commandTimer.unref?.()
    } else {
      ctx.logger?.warn?.('dsh-inquiry: commands 服务 20s 内未就绪，手动命令未注册（自动反思/整理不受影响）')
    }
  }
  tryRegisterCommands(0)
  ctx.effect(() => () => {
    if (commandTimer) clearTimeout(commandTimer)
    commandTimer = null
  })

  ctx.logger?.info?.(
    `dsh-inquiry: 问学已装配，库 ${mem.dbPath}`
    + `（反思 ${reflectEnabled ? `每 ${reflectEveryTurns} 轮` : '关'}，整理 ${dreamEnabled ? `闲置 ${Math.round(dreamIdleMs / 60000)} 分钟` : '关'}）`,
  )
}
