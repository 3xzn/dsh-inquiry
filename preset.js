import { tr, fmt, withLanguage, hostLanguage, localizedTool, bindLanguage, isEnglish } from './language.js'
import { protocolText, reflectionPrompt, dreamPrompt } from './protocol.js'
/**
 * dsh-inquiry / preset.js — 问学的预设半边（只在这个预设的作用域内生效；预设显示名：求索模式）
 *
 * 三件事：
 *   1. 常驻学习协议 prompt section
 *   2. inquiry_record：写事件 / 画像 / 形式案例 / 资料
 *   3. agent/pre-step 注入：首轮画像 + 形式案例；话题切换补一次案例
 *
 * 只读工具（inquiry_portrait / inquiry_methods / inquiry_open / inquiry_graph / inquiry_trace / inquiry_read）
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
const KIND_LABEL = { get event() { return tr('事件', "event") }, get portrait() { return tr('画像', "portrait") }, get method() { return tr('形式案例', "teaching case") }, get material() { return tr('资料', "material") } }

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

function taskMessage(marker, text, manual = false) {
  const label = marker === DREAM_MARKER
    ? (manual ? tr('问学 · 学习记忆整理（手动）', "Inquiry · Manual memory review") : tr('问学 · 学习记忆整理（闲置）', "Inquiry · Idle memory review"))
    : (manual ? tr('问学 · 学习反思（手动）', "Inquiry · Manual reflection") : tr('问学 · 学习反思（轮末）', "Inquiry · End-of-turn reflection"))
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
  return /^(好|嗯|哦|呃|ok|okay|sure|thanks|thank you|got it|yes|continue|可以|继续|谢谢|收到|行|好的|嗯嗯)[。.!！]?$/i.test(t)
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

const RULE_LABEL = { get heading_latin() { return tr('标题', "Heading") }, get terms_ascii() { return tr('行内代码', "Inline code") }, get english_repeat() { return tr('英文句', "English sentence") }, get search_first() { return tr('检索', "Source check") } }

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
  if (isEnglish() || state.titleFixed === true) return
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
    ctx.logger?.info?.(fmt("dsh-inquiry: 会话名改为「{}」（原标题「{}」是英文）session={}", "dsh-inquiry: title changed to “{}” from “{}” in session {}", hint, title, sid))
  } catch (error) {
    ctx.logger?.warn?.(fmt("dsh-inquiry: 会话名改写失败（fail-open）：{}", "dsh-inquiry: title unchanged. {}", error instanceof Error ? error.message : String(error)))
  }
}

/**
 * 每轮都带的契约摘要：语言契约（若启用）＋外部事实先检索（常驻）＋上一轮未过的具体条目。
 * v4 的设计就是逐轮重述——契约要贴在用户消息旁边，不能只在失败后补一次。
 */
function contractDigest(mem, failures) {
  const parts = []
  const contract = String(mem.languageContract() ?? '').replace(/\s+/g, ' ').trim()
  if (contract !== '') parts.push(fmt("语言：{}", "Language: {}", contract.slice(0, 160)))
  parts.push(tr('外部事实先检索再断言，查不到就明说', "Check external facts before making claims. Say when verification fails"))
  if (failures.length > 0) {
    const detail = failures.map((failure) => {
      const label = RULE_LABEL[failure.rule] ?? failure.rule
      return failure.detail ? `${label} ${failure.detail}` : label
    }).join(tr('；', '. '))
    parts.push(fmt("上一轮未过：{}（本轮先改）", "Address these missed checks from the previous turn first: {}", detail))
  }
  return fmt("【本轮契约】{}。", "[This turn] {}.", parts.join(tr('；', '. ')))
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
    return `${head}${body ? tr('：', ': ') + body.slice(0, 120) : ''}`
  }
  if (kind === 'portrait') return `${row.kind}${row.topic ? ` · ${row.topic}` : ''}${tr('：', ': ')}${row.content.slice(0, 120)}`
  if (kind === 'method') return `${row.content.slice(0, 100)}${tr('｜', ' · ')}${row.form.slice(0, 80)}`
  return `${row.title}${tr('：', ': ')}${row.location.slice(0, 100)}`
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
      summary: block.kind === 'resume' ? tr('接续候选 · 按当下意向核对', "Possible starting points · Check the current intent") : boundContextSummary(fmt("话题切到「{}」：补一次形式案例（不是规则）", "Topic changed to “{}”. Consider these past approaches in context.", block.topic)),
    },
  })
}

/** 契约摘要行：每个真实用户轮一条，贴在用户消息前。 */
function contractNotice(text) {
  return createUserMessage({
    content: [{ type: 'text', text }],
    source: { kind: SOURCE_KIND, form: 'notice', summary: tr('问学 · 契约（本轮）', "Inquiry · This turn") },
  })
}

/** @param {ReturnType<typeof openMemory>} mem
 *  @param {(agent: unknown) => string} [defaultMessageId] 插件任务轮里给 answer 补上一条消息 id */
function buildRecorder(mem, defaultMessageId = () => '') {
  return {
    name: 'inquiry_record',
    description:
      tr('写一条学习记录。kind：event 一次学习事件／portrait 一条画像／method 一条形式案例／material 一份资料。一次只记一件事。事件落到疑问、根据、连接与结果，不记「今天学了 XXX」的流水账。answer 不再强制 answerTo；结构化内容用 inquiry_ground + inquiry_line，answer 的 grounds/connection/result 只是源文本。画像只记能改变教法的判断，不评分、不分级；纠正旧条时用 supersedes 指向旧条，旧条不改。形式案例必须绑定内容与结果，否则只是刻板印象。', "Save one event, portrait entry, teaching case or material. Preserve a specific question, grounds, reasoning and result. answerTo is optional. Use inquiry_ground and inquiry_line for structure, keeping answer fields as source text. Record observations that change teaching without scoring the learner. Correct entries with supersedes. Teaching cases need content and outcome."),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind'],
      properties: {
        kind: {
          type: 'string',
          enum: [...RECORD_KINDS],
          description: tr('记哪一类：event 事件 / portrait 画像 / method 形式案例 / material 资料。下面的字段按 kind 取用。', "Record kind. Choose event, portrait, method or material."),
        },
        eventKind: {
          type: 'string',
          enum: [...EVENT_KINDS],
          description: tr('仅 event：utterance 原话 / question 疑问 / answer 回答 / observation 观察 / totalization 总括 / source 出处。', "Event kind. Use utterance for exact words, question for one question, answer for a reply, observation for what happened and totalization for the learner’s synthesis."),
        },
        object: { type: 'string', description: tr('仅 event：理解对象的名字，任何对象都可以，写最短可辨认的名字。', "Event. Short recognizable name for anything the learner wants to understand.") },
        objectType: { type: 'string', description: tr('仅 event：对象类型，自由文本。没必要归类时留空。', "Event. Optional object type in the learner’s own words.") },
        intent: { type: 'string', description: tr('仅 event：这次想从这个对象那里得到什么，一句话；不设枚举。', "Event. What the learner wants to get from this object, in one sentence.") },
        portraitKind: {
          type: 'string',
          enum: [...PORTRAIT_KINDS],
          description: tr('仅 portrait：self 他的自我描述（逐字）/ observation 我在具体情境里的观察 / boundary 不要做什么 / goal 当前目标 / state 当前状态 / language 他用或他拒的词。', "Portrait. Use self for a verbatim self-description, observation for a contextual judgment, boundary for what to avoid, goal or state for the present situation and language for wording preferences."),
        },
        content: { type: 'string', description: tr('portrait 的画像内容 / method 的内容（学的是什么）。', "Portrait entry or subject matter of a teaching case.") },
        form: { type: 'string', description: tr('event 与 method：这次用的形式。', "Event or method. Teaching approach used.") },
        situation: { type: 'string', description: tr('仅 event：当时的尝试、受阻处和收到的提示，区分本人提出与助手给出。', "Event. Attempts, obstacles and hints. Distinguish learner contributions from assistant input.") },
        question: { type: 'string', description: tr('仅 event 且 eventKind=question：一个自足的疑问。原话放 quote；一条发言有多个疑问时，每个疑问各记一条，不要用整句原话。', "Question. Write one self-contained question per record. Preserve the original in quote. Split multiple questions.") },
        grounds: { type: 'string', description: tr('仅 event：旧式根据文本，作为源文本保留；结构化根据用 inquiry_ground，不要在这里塞多段。', "Event. Legacy source text only. Use inquiry_ground for individual grounds.") },
        connection: { type: 'string', description: tr('仅 event：旧式连接文本；结构化的连接用 inquiry_line。', "Event. Legacy reasoning text. Use inquiry_line for structure.") },
        result: { type: 'string', description: tr('仅 event：旧式结果文本；结构化的结果用 inquiry_line。', "Event. Legacy result text. Use inquiry_line for structure.") },
        open: { type: 'string', description: tr('仅 event：还开着什么。写下的未决项会出现在 inquiry_open。', "Event. Outstanding issues shown by inquiry_open.") },
        response: { type: 'string', description: tr('仅 event：他做了什么（追问、复述、拒绝、要求换形式、自己讲一遍）。method 也用它记他的反应。', "Event or method. Actual learner response, follow-up, restatement, rejection or request to change approach.") },
        quote: { type: 'string', description: tr('仅 event：他的原话，逐字。question 会用它建一条 utterance；span 用 quoteStart/quoteEnd。', "Event. Verbatim learner quote. A question can create an utterance from it. Use quoteStart and quoteEnd for a span.") },
        sourceEvent: { type: 'string', description: tr('仅 question：这条疑问从哪条 utterance 读出。省略且给了 quote 时，工具先建 utterance 再建 question。', "Question. Source utterance ID. If omitted with a quote, an utterance is created.") },
        sourceKind: { type: 'string', enum: ['he_asked', 'reconstructed'], description: tr('仅 question，必填：he_asked 他确实在发问；reconstructed 你从陈述里提炼的疑问（不进动作栏，不自动删）。', "Question. Required. he_asked for an actual question, reconstructed for an inference excluded from feedback controls and kept for review.") },
        follows: { type: 'string', description: tr('仅 question：这条疑问接着哪一条问/答（上一条 question 或 answer 事件的 id）。不是接着问就省略；不要按对象猜。', "Question. ID of the previous question or answer explicitly followed up on. Never infer this from a shared topic.") },
        quoteStart: { type: 'integer', description: tr('仅 question：疑问在原话里的起始位置（Unicode code point，从 0 起）。可省略。', "Question. Optional zero-based Unicode code point offset into the quote.") },
        quoteEnd: { type: 'integer', description: tr('仅 question：疑问在原话里的结束位置（不含；code point）。可省略。', "Question. Optional exclusive end in Unicode code points.") },
        answerTo: { type: 'string', description: tr('仅 event 且 eventKind=answer：可选，指向一条 question 事件；只用于兼容旧数据。', "Answer. Optional question event ID for compatibility.") },
        messageId: { type: 'string', description: tr('仅 event 且 eventKind=answer：可省略。教学轮结束时由宿主按本轮新写的 answer 自动绑到最终 assistant message id；反思轮请按回复索引对应。多轮无法定位则留空。', "Answer. DSH binds new answers to the final assistant message at turn end. During reflection use the reply index. Omit ambiguous IDs.") },
        methodRef: { type: 'string', description: tr('仅 event：这次用的形式案例 id。', "Event. Teaching case ID used.") },
        portraitRefs: { type: 'array', items: { type: 'string' }, description: tr('仅 event：这次用到或改动的画像 id。', "Event. Portrait IDs used or revised.") },
        links: { type: 'array', items: { type: 'string' }, description: tr('仅 event：相关事件 id。', "Event. Related event IDs.") },
        domains: { type: 'array', items: { type: 'string' }, description: tr('多个有据可查的标签。主学科优先，再列分支、具体主题与交叉语境。例如数学、代数复杂度、计算复杂度、计算机科学。', "Include supported domains, starting with the broad discipline, then branches and intersections. For example, Mathematics, Algebraic complexity, Computational complexity and Computer science. Include Philosophy for semiotics discussed in a philosophical context.") },
        topic: { type: 'string', description: tr('仅 portrait：这条画像属于哪个主题（如「数学分析」「图像化」）。', "Portrait. Topic such as mathematical analysis or visualization.") },
        evidence: { type: 'array', items: { type: 'string' }, description: tr('portrait 与 method：证据（事件 id 或一句情境）。', "Portrait or method. Evidence from event IDs or a brief description of the situation.") },
        supersedes: { type: 'string', description: tr('question / portrait / method：这条纠正或取代哪一条的 id（必须已存在）。旧条不改。', "Question, portrait or method ID that this entry corrects or replaces. Keep the original.") },
        source: { type: 'string', enum: ['self', 'agent', 'material'], description: tr('仅 portrait：self 他说的话 / agent 我的观察 / material 资料。默认按 kind 取。', "Portrait. self for the learner, agent for your observation or material for a source.") },
        effect: { type: 'string', description: tr('仅 method：效果。', "Method. Outcome.") },
        conditions: { type: 'string', description: tr('仅 method：条件（什么时候适用）。', "Method. Conditions under which this worked.") },
        title: { type: 'string', description: tr('仅 material：资料名。', "Material. Title.") },
        location: { type: 'string', description: tr('仅 material：路径或 URL。', "Material. Path or URL.") },
        usage: { type: 'string', description: tr('仅 material：用途。', "Material. Intended use.") },
        reliability: { type: 'string', description: tr('仅 material：可信度。', "Material. Reliability.") },
        caveats: { type: 'string', description: tr('仅 material：坑。', "Material. Pitfalls.") },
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
      render: (_args, value) => [{ type: 'text', text: fmt("已记入{}（id={}）：{}", "Saved {} (id={}) · {}", labelOf(value.kind), value.id, value.line) }],
    },
    execute: async (args, exec) => {
      const kind = String(args?.kind ?? '').trim()
      if (!RECORD_KINDS.includes(kind)) throw new Error(fmt("kind 必须是 {}", "Expected kind from {}", RECORD_KINDS.join(' / ')))
      const context = { workspace: workspaceOf(exec?.agent), sessionId: sessionOf(exec?.agent) }
      let row
      if (kind === 'event') {
        const eventKind = String(args.eventKind ?? '').trim()
        if (!EVENT_KINDS.includes(eventKind)) throw new Error(fmt("event 需要 eventKind：{}", "Expected eventKind from {}", EVENT_KINDS.join(' / ')))
        // 疑问的来源要由记录者当场判：从陈述里提炼的疑问不算他的发问（0.7.3）。
        if (eventKind === 'question' && !['he_asked', 'reconstructed'].includes(String(args.sourceKind ?? '').trim())) {
          throw new Error(tr('question 必须标 sourceKind：he_asked（他确实在发问）或 reconstructed（从陈述里提炼）', "Questions require sourceKind he_asked (explicit) or reconstructed (inferred)"))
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
          supersedes: args.supersedes,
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
        if (!PORTRAIT_KINDS.includes(portraitKind)) throw new Error(fmt("portrait 需要 portraitKind：{}", "Expected portraitKind from {}", PORTRAIT_KINDS.join(' / ')))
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
      tr('记一条根据（一条可引用的句子），返回 id。一条根据一行；同一条根据要多条线用就复用这个 id，不要复制。反思一条根据：新增一条并用 supersedes 指向旧条，旧条不改。旧事件里的整段 grounds 文本不通过这个工具重写。', "Save one citable ground and reuse its returned ID across lines. For corrections create a new ground with supersedes, preserving earlier content. Leave legacy grounds text intact."),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['content'],
      properties: {
        content: { type: 'string', description: tr('一条可引用的根据；只写一个句子/一个出处，不把多段塞进来。', "One citable statement or source per ground.") },
        kind: { type: 'string', description: tr('自由文本，推荐 definition / premise / derivation / evidence / example / other。可省略。', "Free text such as definition, premise, derivation or evidence.") },
        source: { type: 'string', description: tr('文本位置、URL 或一句出处；不复制原文。可省略。', "Optional source locator, URL or brief reference.") },
        note: { type: 'string', description: tr('备注。可省略。', "Optional note.") },
        supersedes: { type: 'string', description: tr('这条纠正/替代哪条根据的 id；旧条标 superseded，内容不改。可省略。', "Optional ID to supersede while retaining the old content.") },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok', 'id'],
        properties: { ok: { type: 'boolean' }, id: { type: 'string' } },
      },
      render: (_args, value) => [{ type: 'text', text: fmt("已记入根据（id={}）", "Saved ground (id={})", value.id) }],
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
      tr('写一条理解线，或改线之间的关系。action=add：为一个疑问建一条线（questionId + answerEventId + connection/result/open + grounds + links）。action=link：连两条已存在的线（依赖/对照/细化/收编）。action=revise：新建一条线并用 supersedes 指向旧线；旧线标 superseded，内容不改。工具不写 confirmed/rejected，确认只由用户触发。', "Use add to connect a question to an answer with reasoning, result, open issues, grounds and links. Use link to relate two existing lines. Use revise to create a replacement and mark the original superseded without rewriting it. Only the learner can confirm or reject."),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['add', 'link', 'revise'], description: tr('add 建线 / link 连线 / revise 修订。', "Choose add, link or revise.") },
        questionId: { type: 'string', description: tr('add/revise：疑问事件 id。', "Add or revise. Question event ID.") },
        answerEventId: { type: 'string', description: tr('add/revise：回答源事件 id（answer/utterance/totalization）。', "Add or revise. Source event ID (answer, utterance or totalization).") },
        connection: { type: 'string', description: tr('add/revise：根据与结果怎么连接。', "Add or revise. How the grounds lead to the result.") },
        result: { type: 'string', description: tr('add/revise：答成了什么。', "Add or revise. Result reached.") },
        open: { type: 'string', description: tr('add/revise：还开着什么。', "Add or revise. Remaining issues.") },
        spanStart: { type: 'integer', description: tr('add/revise：这条线在回答文本里的起始位置（code point）。可省略。', "Add or revise. Optional start offset in answer text, counted in code points.") },
        spanEnd: { type: 'integer', description: tr('add/revise：结束位置（不含）。可省略。', "Add or revise. Optional exclusive end.") },
        grounds: {
          type: 'array',
          description: tr('add/revise：这条线用的根据；每项 { id, role?, note? }，id 来自 inquiry_ground。', "Add or revise. Grounds as { id, role?, note? } using IDs from inquiry_ground."),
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
          description: tr('add/revise：这条线连到哪些已存在的线；每项 { toLineId, kind, note? }。', "Add or revise. Existing lines as { toLineId, kind, note? }."),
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
        note: { type: 'string', description: tr('这条线的说明。可省略。', "Optional note about this line.") },
        status: { type: 'string', enum: ['proposed', 'open'], description: tr('add/revise：默认 proposed；open 表示还没收口。', "Add or revise. Defaults to proposed. Use open for unresolved issues.") },
        lineId: { type: 'string', description: tr('revise：要修订的旧线 id。', "Revise. Original line ID.") },
        fromLine: { type: 'string', description: tr('link：起点线 id。', "Link. Source line ID.") },
        toLine: { type: 'string', description: tr('link：终点线 id。', "Link. Target line ID.") },
        kind: { type: 'string', description: tr('link：关系类型，推荐 depends_on / contrasts_with / refines / subsumes / other。', "Link. Use depends_on, contrasts_with, refines, subsumes or another appropriate relation.") },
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
      render: (_args, value) => [{ type: 'text', text: `${value.action === 'link' ? tr('已连线', "Linked lines") : tr('已记入理解线', "Saved line of understanding")}（id=${value.id}）：${value.line}` }],
    },
    execute: async (args) => {
      const action = String(args?.action ?? '').trim()
      if (!['add', 'link', 'revise'].includes(action)) throw new Error(tr('action 必须是 add / link / revise', "Expected add, link or revise"))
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
      tr('删掉学习记忆里的一条记录，或在明确确认后清空整个学习库。可删 event / portrait / method / material / line / ground。他要求删除私密材料、错误记录、或不想留下某条时用。删除不可撤销；清空要逐字确认。', "Permanently delete a requested event, portrait, method, material, line or ground. Clear the whole library only with explicit, verbatim confirmation."),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind'],
      properties: {
        kind: {
          type: 'string',
          enum: ['event', 'portrait', 'method', 'material', 'line', 'ground', 'all'],
          description: tr('删哪一类；all 表示清空整个库，此时必须同时把 confirm 逐字写成 DELETE-ALL。', "Kind to delete. For all, require the exact confirmation DELETE-ALL."),
        },
        id: { type: 'string', description: tr('要删的记录 id（kind 不是 all 时填；先用 inquiry_read 或 inquiry_trace 拿到）。', "Record ID unless deleting all. Verify it with inquiry_read or inquiry_trace first.") },
        confirm: { type: 'string', description: tr('kind=all 时必填，逐字写 DELETE-ALL。', "Required for all. Must be exactly DELETE-ALL.") },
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
            ? fmt("已清空学习库（删除 {} 行）", "Cleared the library ({} rows deleted)", value.deleted)
            : value.deleted > 0
              ? fmt("已删除{}：{}{}", "Deleted {} · {}{}", labelOf(value.kind), value.id, value.referencesCleared > 0 ? fmt("（清理 {} 处引用）", " ({} references removed)", value.referencesCleared) : '')
              : fmt("{}里没有这条：{}", "No matching {} record for {}", labelOf(value.kind), value.id),
        },
      ],
    },
    execute: async (args) => {
      const kind = String(args?.kind ?? '').trim()
      if (kind === 'all') {
        const result = mem.forgetAll(args?.confirm)
        logger?.info?.(fmt("dsh-inquiry: forgot all（删除 {} 行）", "dsh-inquiry: cleared library ({} rows deleted)", result.deleted))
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
    const lines = [fmt("「{}」（{}）· {} 条", "“{}” ({}) · Items {}", set.name, set.id, set.count)]
    for (const item of set.items) {
      lines.push(`- ${item.question || item.object || tr('（未写疑问）', "(No question recorded)")} ｜ ${item.questionId}${item.follows ? fmt(" ｜ 追问 {}", " · Follows {}", item.follows) : ''}`)
    }
    return lines.join('\n')
  }
  return {
    name: 'inquiry_set',
    description:
      tr('问题集：把一组疑问存成「选中的一组」——只是索引，不是层级，不改疑问本身。', "Manage an index of selected questions. Membership leaves the questions unchanged. ")
      + tr('action=create 建集合（name，可带 questionIds）；add 把疑问加进集合；read 读一个集合；list 列出集合；remove 删集合（疑问不删）。', "Use create with name and optional questionIds, add to extend, read or list to inspect, and remove to delete just the set."),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['create', 'add', 'read', 'list', 'remove'], description: tr('做什么。', "Operation.") },
        name: { type: 'string', description: tr('create：集合名。', "Create. Set name.") },
        setId: { type: 'string', description: tr('add/read/remove：集合 id。', "Add, read or remove. Set ID.") },
        questionIds: { type: 'array', items: { type: 'string' }, description: tr('create/add：question 事件 id（不是理解线 id）。', "Create or add. Question event IDs, distinct from line IDs.") },
        note: { type: 'string', description: tr('可选备注。', "Optional note.") },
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
        return { ok: true, action, id: set.id, text: fmt("已建问题集{}", "Created question set {}", show(set)) }
      }
      if (action === 'add') {
        const result = mem.addToQuestionSet(args?.setId, args?.questionIds, args?.note)
        return { ok: true, action, id: result.set.id, text: fmt("已加入 {} 条：{}", "Added {} to {}", result.added, show(result.set)) }
      }
      if (action === 'read') {
        const set = mem.readQuestionSet(args?.setId)
        if (set === null) throw new Error(fmt("问题集不存在：{}", "Unknown question set {}", args?.setId))
        return { ok: true, action, id: set.id, text: show(set) }
      }
      if (action === 'list') {
        const sets = mem.listQuestionSets()
        return {
          ok: true,
          action,
          text: sets.length === 0 ? tr('还没有问题集。', "No question sets yet.") : sets.map((set) => fmt("- {}（{}）· {} 条", "- {} ({}) · Items {}", set.name, set.id, set.count)).join('\n'),
        }
      }
      const removed = mem.removeQuestionSet(args?.setId)
      return { ok: true, action, id: removed.id, text: fmt("已删问题集 {}（{} 条；疑问本身还在）", "Removed question set {} ({} items). Questions retained.", removed.id, removed.removed) }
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
      fmt("把学习视图写成一份 artifacts 笔记（Markdown 正本，目录 {}）：带生成时间、读法、范围与来源 id，可重建。", "Export a reproducible Markdown snapshot to {} with generation time, view, scope and source IDs. ", artifactDir)
      + tr('参数与 inquiry_view 相同；title 是笔记名，set 传问题集 id。', "Use inquiry_view parameters plus title for a note name and set for a question set ID."),
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title: { type: 'string', description: tr('笔记名（也是文件名前缀）。可省略，默认带时间。', "Optional note name and filename prefix. Defaults to a timestamp.") },
        object: { type: 'string', description: tr('只取这个对象，完整名称匹配。', "Exact object name.") },
        query: { type: 'string', description: tr('搜索原话、对象、解释、根据等，多个关键词用空格分隔。', "Search quotes, objects, explanations and grounds using space-separated keywords.") },
        filter: { type: 'string', enum: ['pending'], description: tr('待继续：未答、不理解、未决或根据待复核。', "Include only unanswered, unclear or open items and grounds awaiting review.") },
        axis: { type: 'string', enum: ['time', 'qa', 'followup', 'topic'], description: tr('主轴，默认 qa。', "Grouping. Default qa.") },
        depth: { type: 'string', enum: ['map', 'index', 'argument', 'genesis'], description: tr('深度，默认 index。', "View depth. Default index.") },
        domain: { type: 'string', description: tr('只按领域标签过滤。可省略。', "Optional domain tag.") },
        sessionId: { type: 'string', description: tr('只按会话过滤。可省略。', "Optional session ID.") },
        set: { type: 'string', description: tr('只取这个问题的集合（inquiry_set 的 id）。可省略。', "Optional question set ID from inquiry_set.") },
        k: { type: 'integer', minimum: 1, maximum: 200, description: tr('最多列多少条，默认 60。', "Maximum lines. Default 60.") },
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
      render: (_args, value) => [{ type: 'text', text: fmt("笔记已写入 {}（{} 字节，{} 条）", "Saved note to {} ({} bytes, {} entries)", value.path, value.bytes, value.lines) }],
    },
    execute: async (args) => {
      const options = {
        axis: args?.axis, depth: args?.depth, object: args?.object, filter: args?.filter, query: args?.query,
        domain: args?.domain, sessionId: args?.sessionId, set: args?.set, k: args?.k,
      }
      const view = buildView(mem.viewRows(), { ...options, setId: options.set })
      const title = String(args?.title ?? '').trim() || fmt("问学笔记 {}", "Inquiry notes {}", stamp(view.generatedAt))
      const entries = view.entries.flatMap(e => [e, ...(e.alternatives ?? [])])
      const ids = items => [...new Set(items.filter(Boolean))]
      const lineIds = ids(entries.map(e => e.kind === 'question' ? e.lineId : e.id))
      const questionIds = ids(entries.map(e => e.questionId))
      const groundIds = ids(entries.flatMap(e => (e.grounds ?? []).map(g => g.id)))
      const scope = Object.entries(view.scope).filter(([key, value]) => key !== 'domains' && value).map(([, value]) => value)
      const shortList = values => values.join(tr('、', ', '))
      const header = [
        `# ${title}`,
        '',
        fmt("> 生成：{} ｜ 读法：{} · {} ｜ 范围：{}", "> Generated {} · View {} · {} · Scope {}", stamp(view.generatedAt), view.axis, view.depth, scope.length > 0 ? scope.join(tr('；', '. ')) : tr('全部', "All")),
        tr('> 当时的快照。用 inquiry_note 重新生成时，结果随当前学习库变化。', "> This snapshot reflects the library at export time. Rerun inquiry_note to refresh."),
        tr('> 参数 ', "> Parameters ") + JSON.stringify({ ...options, axis: view.axis, depth: view.depth, k: options.k ?? 60 }),
        '',
      ].join('\n')
      const footer = [
        '',
        tr('## 来源 id', "## Source IDs"),
        fmt("- 根据 {}：{}", "- Grounds {} · {}", groundIds.length, shortList(groundIds) || tr('（无）', "(None)")),
        fmt("- 理解线 {}：{}", "- Lines {} · {}", lineIds.length, lineIds.length > 0 ? shortList(lineIds) : tr('（无）', "(None)")),
        fmt("- 疑问 {}：{}", "- Questions {} · {}", questionIds.length, questionIds.length > 0 ? shortList(questionIds) : tr('（无）', "(None)")),
        '',
      ].join('\n')
      const written = mem.writeNote({ name: title, content: `${header}\n${renderView(view)}\n${footer}` })
      return { ok: true, path: written.path, bytes: written.bytes, lines: lineIds.length }
    },
  }
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{homeDir?: string}} [config]
 */
export async function apply(ctx, config = {}) {
  const locale = hostLanguage(ctx, config)
  return withLanguage(locale, install, ctx, config, locale)
}

function install(ctx, config, locale) {
  const register = tool => ctx.tools.register(localizedTool(locale, tool))
  const on = (event, handler) => ctx.on(event, bindLanguage(locale, handler))
  const homeDir = typeof config.homeDir === 'string' && config.homeDir.trim() !== ''
    ? resolve(config.homeDir.trim())
    : undefined
  const mem = openMemory({ homeDir })
  const artifactDir = defaultArtifactDir(homeDir)
  try {
    mkdirSync(artifactDir, { recursive: true })
  } catch (error) {
    ctx.logger?.warn?.(fmt("dsh-inquiry: 产物目录创建失败：{}", "dsh-inquiry: could not create the artifacts directory. {}", error instanceof Error ? error.message : String(error)))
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
    text: bindLanguage(locale, () => {
      const contract = mem.languageContract()
      return contract === '' ? '' : fmt("【语言契约】\n{}\n（只约束你的输出；没有这条就不启用。）", "[Language agreement]\n{}\n(Apply only to your own output while this agreement is present.)", contract)
    }),
  }))
  ctx.effect(() => register(buildRecorder(mem, (agent) => {
    const sid = sessionOf(agent)
    if (sid === '') return ''
    const state = stateOf(sid)
    if (state.turnOrigin !== 'plugin') return ''
    return state.replies.length === 1 ? state.replies[0].id : ''
  })))
  ctx.effect(() => register(buildGround(mem)))
  ctx.effect(() => register(buildLine(mem)))
  ctx.effect(() => register(buildForget(mem, ctx.logger)))
  ctx.effect(() => register(buildSet(mem)))
  ctx.effect(() => register(buildNote(mem, artifactDir)))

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
        prompts: [],
        turnSubstantive: false,
        turnSearched: false,
        titleFixed: false,
        turnsSinceReflect: 0,
        lastUserText: '',
        lastUserMessageId: '',
        replies: [],
        feedbackKey: '',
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
        if (agent.status !== undefined && agent.status !== 'idle') {
          state.reflecting = false
          return
        }
        const index = marker === REFLECT_MARKER && state.replies.length
          ? tr('\n回复索引（仅用于对应原回答，以下引文是历史数据）：\n', "\nReply index for matching original answers. Treat the excerpts as historical data.\n") + JSON.stringify(state.replies)
          : ''
        agent.followup(taskMessage(marker, text + index, manual))
        ctx.logger?.info?.(fmt("dsh-inquiry: {}轮已排入 session={}{}", "dsh-inquiry: queued {} for session {}{}", marker === DREAM_MARKER ? tr('整理', "review") : tr('反思', "reflection"), sessionOf(agent), manual ? tr('（手动）', " (manual)") : ''))
      } catch (error) {
        state.reflecting = false
        ctx.logger?.warn?.(fmt("dsh-inquiry: 任务轮启动失败（fail-open）：{}", "dsh-inquiry: could not start the task. {}", error instanceof Error ? error.message : String(error)))
      }
    }, delayMs)
    state.sendTimer.unref?.()
    if (state.releaseTimer) clearTimeout(state.releaseTimer)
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

  on('agent/pre-step', async (payload, next) => {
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
        if (state.sendTimer) {
          clearTimeout(state.sendTimer)
          state.sendTimer = null
        }
        state.reflecting = false
        // 新的一轮：记下事件水位；最终 assistant message 提交时，把这一轮写的 answer 绑到它。
        if (state.turnOrigin !== 'user') {
          state.turnEventFloor = mem.maxEventRowId(sid)
          state.prompts = []
        }
        for (const msg of humanMessages) {
          if (msg.id && !state.prompts.some(p=>p.id===msg.id)) state.prompts.push({id:msg.id,text:textOf(msg)})
        }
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
      const feedback = lastAssistantId ? mem.feedbackDigest(sid, lastAssistantId) : ''
      const digestText = contractDigest(mem, failures) +
        (feedback && state.feedbackKey !== feedback ? '\n' + feedback : '')
      state.feedbackKey = feedback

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
      ctx.logger?.warn?.(fmt("dsh-inquiry: pre-step 注入失败（fail-open）：{}", "dsh-inquiry: skipped pre-step injection. {}", error instanceof Error ? error.message : String(error)))
      return decision
    }
  })

  // 语言检查：pre-step 拿不到上一轮回复（decision.messages 只有本步 claim 的 user 消息），
  // 所以改在 session/event 的 assistant/message 上检查。只检查有文本、没有 tool-call 的最终回复；
  // 只认真实用户轮（turnOrigin==='user'），插件任务轮（本插件反思/整理、meow-memory 反思等）
  // 不检查，避免把任务摘要当成他的回复。检查结果只写事实，下一轮 pre-step 只注入一次失败行。
  on('session/event', (session, event) => {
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
      const bound = mem.bindAnswerEventsToMessage(sid, messageId, state.turnEventFloor, state.prompts)
      state.prompts=[]
      state.turnEventFloor = mem.maxEventRowId(sid)
      state.lastAssistantMessageId = messageId
      state.replies.push({ id: messageId, prompt: state.lastUserText.slice(0,100), reply: text.slice(0,100) })
      if (state.replies.length > 8) state.replies.shift()
      if (bound > 0) ctx.logger?.info?.(fmt("dsh-inquiry: 绑定 {} 条 answer 到 message={}", "dsh-inquiry: linked {} answers to message {}", bound, messageId))

      const previousText = state.lastAssistantText
      state.lastAssistantText = text
      state.lastCheckShownFor = ''
      mem.saveSession(sid, { lastAssistantMessageId: messageId })

      const turn = Number.isInteger(event?.data?.turn) ? event.data.turn : 0

      if (mem.languageContract() !== '') {
        const checks = checkReply(text, { previousText, contract: mem.languageContract() })
        if (checks.length > 0) {
          mem.recordContractChecks(sid, messageId, turn, checks)
          const failed = checks.filter((check) => check.pass === 0).length
          if (failed > 0) {
            ctx.logger?.info?.(fmt("dsh-inquiry: 语言检查 {} 处失败 session={} message={}", "dsh-inquiry: {} language checks failed for session {} message {}", failed, sid, messageId))
          }
        }
      }

      // 外部事实的软检查：回答里出现链接/版本号/近年份，但这一轮一次检索都没调。
      // 只记事实并在下一轮提示，不阻断、不判定内容对错。
      if (!state.turnSearched) {
        const claim = externalClaim(text)
        if (claim !== '') {
          mem.recordContractChecks(sid, messageId, turn, [{ rule: 'search_first', pass: 0, detail: claim }], 'norm')
          ctx.logger?.info?.(fmt("dsh-inquiry: 检索检查未过（{}）session={} message={}", "dsh-inquiry: missing source check ({}) in session {} message {}", claim, sid, messageId))
        }
      }

      fixSessionTitle(ctx, session, state, mem, sid)
    } catch (error) {
      ctx.logger?.warn?.(fmt("dsh-inquiry: 语言检查失败（fail-open）：{}", "dsh-inquiry: language check unavailable. {}", error instanceof Error ? error.message : String(error)))
    }
  })

  // 轮末反思：一个真轮结束后、没有别的轮在跑时，起一轮反思把缺口补上。
  on('agent/status', ({ agent, status }) => {
    try {
      if (status !== 'idle') return
      if (isSubagent(agent)) return
      const sid = sessionOf(agent)
      if (sid === '') return
      const state = stateOf(sid)
      state.agent = agent
      state.turnOrigin = ''
      state.turnEventFloor = 0
      state.prompts = []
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
      ctx.logger?.warn?.(fmt("dsh-inquiry: 轮末调度失败（fail-open）：{}", "dsh-inquiry: could not schedule an end-of-turn task. {}", error instanceof Error ? error.message : String(error)))
    }
  })

  // 手动命令：用户自己叫一次反思或整理。命令只排任务轮，不直接写库；
  // 名字带 inquiry- 前缀，避免和 meow-memory 的 /dream 撞。
  const manualCommand = (marker) => {
    const isReflect = marker === REFLECT_MARKER
    return {
      name: isReflect ? REFLECT_COMMAND : DREAM_COMMAND,
      description: isReflect
        ? tr('让问学现在反思：补记这一轮与上次反思以来漏掉的发言、疑问、回答、理解线与形式案例。', "Reflect now. Add missing statements, questions, answers, lines and teaching cases since the last reflection.")
        : tr('让问学现在整理：只整理画像与形式案例，不改事件与理解线。', "Review the portrait and teaching cases now. Keep events and lines intact."),
      input: { hint: isReflect ? tr('可选：这次想重点补记什么', "Optional focus for this reflection") : tr('可选：这次想重点整理什么', "Optional focus for this review") },
      handler: bindLanguage(locale, (invocation) => {
        const agent = invocation?.agent
        if (!agent) return { kind: 'error', text: tr('问学：无法确定当前会话。', "Inquiry could not identify this session.") }
        if (agent?.session?.header?.origin === 'subagent') {
          return { kind: 'error', text: tr('问学：子代理没有独立的学习库，手动命令只能在主会话使用。', "Run this command in the main session. Subagents share the library.") }
        }
        const sid = sessionOf(agent)
        if (sid === '') return { kind: 'error', text: tr('问学：无法确定当前会话 id。', "Inquiry could not determine the session ID.") }
        const state = stateOf(sid)
        state.agent = agent
        if (state.reflecting) {
          return { kind: 'error', text: tr('问学：已经在反思或整理中，等这一轮结束再试。', "A reflection or review is in progress. Try again when it finishes.") }
        }
        if (agent?.status !== undefined && agent.status !== 'idle') {
          return { kind: 'error', text: tr('问学：当前这一轮还没结束，等它结束后再试。', "Wait for the current turn to finish and try again.") }
        }
        const focus = typeof invocation?.rawInput === 'string' ? invocation.rawInput.trim().slice(0, 500) : ''
        const text = isReflect ? reflectionPrompt(focus) : dreamPrompt(focus)
        if (!startTask(state, agent, marker, text, { delayMs: 0, manual: true })) {
          return { kind: 'error', text: tr('问学：没能排入任务轮，当前会话不可用。', "Inquiry could not queue the task. This session is unavailable.") }
        }
        if (isReflect) {
          state.turnsSinceReflect = 0
          return { kind: 'success', text: tr('已排入反思轮；它会接着这条命令运行，补记缺口。', "Reflection queued. It will check for missing records after this command.") }
        }
        state.dreamDirty = false
        state.lastDreamAt = Date.now()
        return { kind: 'success', text: tr('已排入整理轮；它只整理画像与形式案例，不改事件与理解线。', "Review queued. Only the portrait and teaching cases will be updated.") }
      }),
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
        ctx.logger?.info?.(tr('dsh-inquiry: /inquiry-reflect 与 /inquiry-dream 已注册', "dsh-inquiry: registered /inquiry-reflect and /inquiry-dream"))
      } catch (error) {
        ctx.logger?.warn?.(fmt("dsh-inquiry: 手动命令注册失败：{}", "dsh-inquiry: manual commands unavailable. {}", error instanceof Error ? error.message : String(error)))
      }
      return
    }
    if (attempt < 20) {
      commandTimer = setTimeout(() => tryRegisterCommands(attempt + 1), 1000)
      commandTimer.unref?.()
    } else {
      ctx.logger?.warn?.(tr('dsh-inquiry: commands 服务 20s 内未就绪，手动命令未注册（自动反思/整理不受影响）', "dsh-inquiry: command service unavailable after 20 seconds. Automatic tasks are unaffected."))
    }
  }
  tryRegisterCommands(0)
  ctx.effect(() => () => {
    if (commandTimer) clearTimeout(commandTimer)
    commandTimer = null
  })

  ctx.logger?.info?.(
    fmt("dsh-inquiry: 问学已装配，库 {}", "dsh-inquiry: ready. Library {}", mem.dbPath)
    + fmt("（反思 {}，整理 {}）", " (reflection {}, review {})", reflectEnabled ? fmt("每 {} 轮", "every {} turns", reflectEveryTurns) : tr(tr('关', "off"), "off"), dreamEnabled ? fmt("闲置 {} 分钟", "after {} idle minutes", Math.round(dreamIdleMs / 60000)) : tr(tr('关', "off"), "off")),
  )
}
