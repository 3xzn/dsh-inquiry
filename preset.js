/**
 * dsh-learning-memory / preset.js — 学习模式的预设半边（只在这个预设的作用域内生效）
 *
 * 三件事：
 *   1. 常驻学习协议 prompt section
 *   2. learn_record：写事件 / 画像 / 形式案例 / 资料
 *   3. agent/pre-step 注入：首轮画像 + 形式案例；话题切换补一次案例（PD-0140=B）
 *
 * 只读工具（learn_portrait / learn_methods / learn_open / learn_trace / learn_read）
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

export const name = 'dsh-learning-memory-preset'
export const inject = ['tools', 'systemPrompt']

const SOURCE_KIND = 'plugin:dsh-learning-memory'
const KIND_LABEL = { event: '事件', portrait: '画像', method: '形式案例', material: '资料' }

function protocolText(artifactDir) {
  return `【学习模式 · 学习协议】

你陪一个具体的人学，不是在做抽象问答。他不是在听你讲，是在自己把它学到手；你的活是给出适合这个人和这件事的形式与材料。

学习者画像与相关形式案例会在第一轮自动给出；之后要自己查：learn_portrait（画像）、learn_methods（形式案例）、learn_open（还没答的疑问）、learn_trace（某一对象或领域的事件）。
案例不是规则：先判断当前情境与条件是否相同，相同可参考，不同就换。
画像是学习关系里的判断，不是他的属性；他说不对，新增一条纠正并指向旧条，旧条不改。

可以提出路线，但要标明它只是其中一条、可撤回、不封闭。不排封闭课程。
不评理解等级，不写「理解到几成」「真正理解」。
不拿模式化题目当理解标准；题只在它是与所学直接相关的实际问题时才算数。
不把他固定成画像。用他的词，不用我造的词。

要交代清楚：疑问是什么、根据是什么、根据与结果怎么连接。只给结论不算学到。
学完用 learn_record 记一条事件：对象、形式、疑问、根据、结果、还开着什么、他的反应与原话。答了哪条疑问，记一条 answer 事件并用 answerTo 指向它。不写「今天学了 XXX」的流水账。
对这个人或这种形式有了新认识，记一条画像或一条形式案例；形式案例必须带内容、形式、结果与条件。
要长期留着的写成文件放 ${artifactDir}，再记一条资料指过去。`
}

function textOf(message) {
  const content = Array.isArray(message?.content) ? message.content : []
  return content
    .filter((block) => block?.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join(' ')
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
      summary: boundContextSummary(`话题切到「${block.topic}」：补一次形式案例（不是规则）`),
    },
  })
}

/** @param {ReturnType<typeof openMemory>} mem */
function buildRecorder(mem) {
  return {
    name: 'learn_record',
    description:
      '写一条学习记录。kind：event 一次学习事件／portrait 一条画像／method 一条形式案例／material 一份资料。一次只记一件事。事件记疑问与回答，不记「今天学了 XXX」的流水账；答了哪条疑问就记 answer 事件并用 answerTo 指向它。画像不评分、不分级；纠正旧条时用 supersedes 指向旧条，旧条不改。形式案例必须绑定内容与结果，否则只是刻板印象。',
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
          description: '仅 event：question 疑问 / answer 回答（配 answerTo）/ observation 观察 / totalization 总括 / source 出处。',
        },
        object: { type: 'string', description: '仅 event：知识点或 idea，写最短可辨认的名字。' },
        objectType: { type: 'string', enum: ['knowledge', 'idea'], description: '仅 event：对象是知识点还是 idea。' },
        portraitKind: {
          type: 'string',
          enum: [...PORTRAIT_KINDS],
          description: '仅 portrait：self 他的自我描述（逐字）/ observation 我在具体情境里的观察 / boundary 不要做什么 / goal 当前目标 / state 当前状态 / language 他用或他拒的词。',
        },
        content: { type: 'string', description: 'portrait 的画像内容 / method 的内容（学的是什么）。' },
        form: { type: 'string', description: 'event 与 method：这次用的形式。' },
        situation: { type: 'string', description: '仅 event：当时的状态与目标，一句。' },
        question: { type: 'string', description: '仅 event：疑问，尽量用他的原话。' },
        grounds: { type: 'string', description: '仅 event：根据。' },
        connection: { type: 'string', description: '仅 event：根据与结果怎么连接。' },
        result: { type: 'string', description: '仅 event：答成了什么。' },
        open: { type: 'string', description: '仅 event：还开着什么。' },
        response: { type: 'string', description: '仅 event：他做了什么（追问、复述、拒绝、要求换形式、自己讲一遍）。method 也用它记他的反应。' },
        quote: { type: 'string', description: '仅 event：他的原话，逐字。' },
        answerTo: { type: 'string', description: '仅 event：回答的是哪条疑问（事件 id）。' },
        methodRef: { type: 'string', description: '仅 event：这次用的形式案例 id。' },
        portraitRefs: { type: 'array', items: { type: 'string' }, description: '仅 event：这次用到或改动的画像 id。' },
        links: { type: 'array', items: { type: 'string' }, description: '仅 event：相关事件 id。' },
        domains: { type: 'array', items: { type: 'string' }, description: '学科或领域，如「数学分析」「操作系统」。' },
        topic: { type: 'string', description: '仅 portrait：这条画像属于哪个主题（如「数学分析」「图像化」）。' },
        evidence: { type: 'array', items: { type: 'string' }, description: 'portrait 与 method：证据（事件 id 或一句情境）。' },
        supersedes: { type: 'string', description: 'portrait 与 method：这条纠正或取代哪一条的 id。旧条不改。' },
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
        row = mem.recordEvent({
          ...context,
          kind: eventKind,
          object: args.object,
          objectType: args.objectType,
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
          answerTo: args.answerTo,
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
      return { ok: true, kind, id: row.id, line: summaryOf(kind, row) }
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
    ctx.logger?.warn?.(`dsh-learning-memory: 产物目录创建失败：${error instanceof Error ? error.message : String(error)}`)
  }

  ctx.effect(() => () => mem.close())
  // 注册挂在插件自己的上下文上：预设卸载时 section 与工具一起注销。
  ctx.effect(() => ctx.systemPrompt.section({
    name: 'dsh-learning-memory:protocol',
    order: 140,
    text: protocolText(artifactDir),
  }))
  ctx.effect(() => ctx.tools.register(buildRecorder(mem)))

  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    try {
      if (!decision || decision.kind !== 'enter') return decision
      const agent = payload?.agent
      if (!agent || isSubagent(agent) || payload?.signal?.aborted) return decision
      const messages = Array.isArray(decision.messages) ? decision.messages : []
      const userMessages = messages.filter((message) => message?.source?.kind === 'user')
      if (userMessages.length === 0) return decision
      const last = userMessages[userMessages.length - 1]
      const text = textOf(last)
      if (text.trim() === '') return decision

      const sid = sessionOf(agent)
      if (sid === '') return decision
      const block = mem.buildInjection({ text, sid, cwd: workspaceOf(agent) })
      if (!block) return decision

      const injected = injectionMessage(block)
      const index = messages.indexOf(last)
      const rewritten = [...messages]
      rewritten.splice(index < 0 ? messages.length : index, 0, injected)
      ctx.logger?.info?.(`dsh-learning-memory: injected ${block.kind} (${block.text.length} chars, ${block.ids.length} ids) session=${sid}`)
      return { ...decision, messages: rewritten }
    } catch (error) {
      ctx.logger?.warn?.(`dsh-learning-memory: pre-step 注入失败（fail-open）：${error instanceof Error ? error.message : String(error)}`)
      return decision
    }
  })

  ctx.logger?.info?.(`dsh-learning-memory: 学习模式已装配，库 ${mem.dbPath}`)
}
