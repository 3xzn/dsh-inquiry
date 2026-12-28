import { tr, fmt, withLanguage, hostLanguage, localizedTool } from './language.js'
/**
 * dsh-inquiry / host.js — 全局只读工具（宿主行）
 *
 * 注册在宿主层，所有模式可见，不注入：inquiry_help / inquiry_portrait / inquiry_methods / inquiry_open /
 * inquiry_view / inquiry_review / inquiry_graph / inquiry_trace / inquiry_read。写入工具在预设半边（preset.js）。
 *
 * 库是懒打开的：宿主行在每次启动时都会挂载，不该因为学习库暂时不可用而让整个启动多一处失败点；
 * 真正要读的时候才建连接、才做迁移。
 */

import { helpTopics, inquiryHelp } from './help.js'
import { review } from './review.js'
import { graphParameters } from './library.js'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { openMemory, defaultHomeDir, EVENT_KINDS } from './memory.js'
import { createActionRoute, createActionWrites } from './actions.js'
import { buildView, renderView, VIEW_AXES, VIEW_DEPTHS } from './view.js'

export const name = 'dsh-inquiry-host'
export const inject = ['tools']

const output = {
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['text'],
    properties: { text: { type: 'string' } },
  },
  render: (_args, value) => [{ type: 'text', text: value.text }],
}

/** @param {import('@deepseek-ai/cordis').Context} ctx */
export async function apply(ctx, config = {}) {
  const locale = hostLanguage(ctx, config)
  return withLanguage(locale, registerHost, ctx, config, locale)
}

function registerHost(ctx, config, locale) {
  let mem = null
  const open = () => {
    if (mem === null) mem = openMemory({ homeDir: config.homeDir, coreTrial:config.coreTrial })
    return mem
  }
  /** 工具注册挂在插件自己的上下文上：插件卸载时工具一起注销。 */
  const register = (definition) => ctx.effect(() => ctx.tools.register(localizedTool(locale, config.coreTrial?config.coreTrial.tool(definition):definition)))

  // 动作栏的同源 HTTP 路由：宿主行是全局装配的，路由只注册一次；客户端只读工具不受影响。
  // webServer 可能晚于本插件就绪（桌面版把它挂在 webStartup 之后），所以用 ctx.inject 等它出现；
  // 只在 apply 时 ctx.get 一次会拿不到服务，路由就永远不注册、动作栏也就永远拿不到数据。
  // 路由里用惰性 open()，不在启动时碰库。
  const loadSession = async sid => {
    const query=ctx.get?.('sessionQuery')
    if (query?.readSession) return (await query.readSession(sid)).events
    return ctx.get?.('sessions')?.get(sid)?.snapshotEvents?.() ?? []
  }
  const registerRoute = (scope) => {
    scope.effect(() => {
      try {
        // 读走 resource（宿主只放行 GET/HEAD），写走 handler（node 风格，支持 POST）。
        // 0.6.2/0.6.3 把写也放在 resource 上，桌面宿主对 POST 直接 405，三个按钮全报「没有保存」。
        const disposers = [scope.webServer.register(createActionRoute(() => open(), loadSession, config.coreFeedback))]
        for (const route of createActionWrites(() => open(), config.coreFeedback)) disposers.push(scope.webServer.register(route))
        scope.logger?.info?.(tr('dsh-inquiry: 动作栏路由已注册 /api/dsh-inquiry（读 GET + 写 POST）', "dsh-inquiry: registered /api/dsh-inquiry (GET and POST)"))
        return () => {
          for (const dispose of disposers) {
            try {
              dispose()
            } catch {
              /* ignore */
            }
          }
        }
      } catch (error) {
        scope.logger?.warn?.(fmt("dsh-inquiry: 动作栏路由注册失败：{}", "dsh-inquiry: could not register routes. {}", error instanceof Error ? error.message : String(error)))
        return undefined
      }
    })
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], registerRoute)
  } else {
    // 脱机测试或旧宿主：服务已经在场时直接注册。
    let server
    try {
      server = typeof ctx.get === 'function' ? ctx.get('webServer') : undefined
    } catch {
      server = undefined
    }
    if (server && typeof server.register === 'function') {
      registerRoute({ webServer: server, effect: ctx.effect.bind(ctx), logger: ctx.logger })
    }
  }
  ctx.effect(() => () => {
    try {
      mem?.close()
    } catch {
      /* ignore */
    }
    mem = null
  })

  register({
    name: 'inquiry_help',
    description: tr(
      '介绍问学插件、独特用途或与普通聊天的区别时先读 overview（默认）。本地库关联疑问、原话、解释与根据。生成 Atlas 图谱先查 atlas，由当前 Agent 整理主题和跨会话关系。也查用法与排障。只读手册。',
      'Use overview (default) to introduce Inquiry and explain how linking questions, sources and grounds differs from chat history. Read atlas before generating a graph. Curate topics and cross-session links yourself. Usage and fixes. Manual only.'
    ),
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        topic: { type: 'string', enum: helpTopics, description: tr('手册章节，默认 overview。', 'Section ID. Defaults to overview.') },
        locale: { type: 'string', enum: ['zh','en'], description: tr('本次手册语言，默认跟随宿主。', 'Manual language for this call. Defaults to the host language.') },
      },
    },
    output,
    execute: async args => {
      const text=inquiryHelp(args)
      if(args?.topic!=='atlas')return {text}
      const scripts=fileURLToPath(new URL('./examples/atlas/',import.meta.url))
      const db=resolve(config.homeDir||defaultHomeDir(),'learn.db')
      return {text:text+'\n\n'+JSON.stringify({scripts,db})}
    },
  })

  register({
    name: 'inquiry_portrait',
    description:
      tr('只读画像：边界、目标、近况、语言、自述与观察。结合情境判断。', "Read contextual boundaries, goals, circumstances, language, self-descriptions and observations."),
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        topic: { type: 'string', description: tr('按主题过滤观察，例如「数学分析」「哲学」。可省略。', "Filter observations by topic, e.g. mathematical analysis or philosophy.") },
        maxChars: { type: 'integer', minimum: 500, maximum: 8000, description: tr('文本上限，默认 2400 字。', "Character limit. Default 2400.") },
      },
    },
    output,
    execute: async (args) => ({ text: open().portraitView({ topic: args.topic, maxChars: args.maxChars }).text }),
  })

  register({
    name: 'inquiry_methods',
    description:
      tr('查试过的教法、内容、条件、反应与效果。条件不同就换。', "Read teaching cases and outcomes. Adapt to changed conditions."),
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        text: { type: 'string', description: tr('按内容关键词检索，例如「一致连续」。可省略。', "Search content by keyword, e.g. uniform continuity.") },
        domain: { type: 'string', description: tr('按领域过滤，例如「数学分析」「哲学」。可省略。', "Filter by domain, e.g. mathematical analysis or philosophy.") },
        k: { type: 'integer', minimum: 1, maximum: 20, description: tr('返回条数，默认 10。', "Maximum records. Default 10.") },
      },
    },
    output,
    execute: async (args) => ({ text: open().methodsView({ text: args.text, domain: args.domain, k: args.k }).text }),
  })

  register({
    name:'inquiry_graph',
    description:tr('只读学习图 JSON v1。分页取节点与相邻边，按 id 补查页外端点。', "Read graph JSON v1. Page nodes with incident edges. Fetch off-page endpoints by ID."),
    parameters:{type:'object',additionalProperties:false,properties:graphParameters()},
    output,
    execute:async args=>({text:JSON.stringify(open().graph(args))}),
  })

  register({
    name: 'inquiry_view',
    description: tr('只读学习视图。按时间、问答、显式追问（含未答）或主题分组。读法为地图、索引、论证（疑问、根据、连接、结果）或发生（全字段）。','Read by time, exchange, explicit follow-up including unanswered questions, or topic. Map, index, argument (question, grounds, reasoning, result) or genesis (full).'),
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        object: { type: 'string', description: tr('只取这个对象，完整名称匹配。', "Exact object name.") },
        query: { type: 'string', description: tr('搜索原话、对象、解释、根据等，多个关键词用空格分隔。', "Search quotes, objects, explanations and grounds using space-separated keywords.") },
        filter: { type: 'string', enum: ['pending'], description: tr('待继续：未答、不理解、未决或根据待复核。', "Include only unanswered, unclear or open items and grounds awaiting review.") },
        axis: { type: 'string', enum: VIEW_AXES, description: tr('分组，默认 qa。', "Grouping. Default qa.") },
        depth: { type: 'string', enum: VIEW_DEPTHS, description: tr('深度，默认 index。', "View depth. Default index.") },
        domain: { type: 'string', description: tr('只按领域标签过滤。可省略。', "Optional domain tag.") },
        sessionId: { type: 'string', description: tr('只按会话过滤。可省略。', "Optional session ID.") },
        set: { type: 'string', description: tr('只取这个问题的集合（inquiry_set 的 id）。可省略。', "Optional question set ID from inquiry_set.") },
        k: { type: 'integer', minimum: 1, maximum: 200, description: tr('最多列多少条线，默认 60。', "Maximum lines. Default 60.") },
      },
    },
    output,
    execute: async (args) => ({
      text: renderView(buildView(open().viewRows(), {
        object: args.object, filter: args.filter, query: args.query,
        axis: args.axis,
        depth: args.depth,
        domain: args.domain,
        sessionId: args.sessionId,
        setId: args.set,
        k: args.k,
      })),
    }),
  })

  register({
    name: 'inquiry_review',
    description:tr('只读复盘。map 按学科和对象整理问题域，questions 看缺口，grounds 查失效或共用根据。groundId 追查影响。返回摘要，分项举例。','Review question clusters (map), gaps (questions) or stale/shared grounds. Trace impact by groundId. Read-only excerpts and examples.'),
    parameters:{type:'object',additionalProperties:false,properties:{
      mode:{type:'string',enum:['map','questions','grounds']},
      domain:{type:'string'},object:{type:'string'},sessionId:{type:'string'},setId:{type:'string'},groundId:{type:'string'},
      k:{type:'integer',minimum:1,maximum:30},offset:{type:'integer',minimum:0},
    }},
    output,
    execute:async args=>({text:JSON.stringify(review(open().viewRows(),args))}),
  })

  register({
    name: 'inquiry_open',
    description: tr('只读学习记忆：分列本人标记不理解、仍有疑问、根据待复核、未答、旧回答或新线未确认和旧未决文本。推测须先核对。', "List unclear explanations, open issues, grounds to review, unanswered questions, unconfirmed answers or lines and legacy open items separately. Verify inferred questions first."),
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        domain: { type: 'string', description: tr('按领域过滤。可省略。', "Optional domain filter.") },
        k: { type: 'integer', minimum: 1, maximum: 30, description: tr('每组最多列几条，默认 10。', "Limit per group. Default 10.") },
      },
    },
    output,
    execute: async (args) => ({ text: open().openQuestions({ domain: args.domain, k: args.k }).text }),
  })

  register({
    name: 'inquiry_trace',
    description: tr('只读学习记忆：按对象、领域、链接或关键词取事件与理解线。', "Find events and lines of understanding by object, domain, link or keyword."),
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        eventKind: { type: 'string', enum: EVENT_KINDS, description: tr('限事件类型。省略也查理解线。', "Omit to include lines alongside events.") },
        object: { type: 'string', description: tr('对象名部分匹配。', "Partial object name.") },
        domain: { type: 'string', description: tr('领域过滤。可省略。', "Optional domain filter.") },
        link: { type: 'string', description: tr('与这条 id 相关的事件或线（answer_to / method_ref / links / source_event / question_id / answer_event_id / from_line / to_line / ground_id）。可省略。', "Related record ID via answer_to, method_ref, links, source_event, question_id, answer_event_id, from_line, to_line or ground_id.") },
        query: { type: 'string', description: tr('关键词或句子。可省略。', "Optional keyword or sentence.") },
        k: { type: 'integer', minimum: 1, maximum: 30, description: tr('返回条数，默认 10。', "Maximum records. Default 10.") },
      },
    },
    output,
    execute: async (args) => ({
      text: open().trace({ eventKind: args.eventKind, object: args.object, domain: args.domain, link: args.link, query: args.query, k: args.k }).text,
    }),
  })

  register({
    name: 'inquiry_read',
    description: tr('只读学习记忆：按 id 读一条完整记录。kind 选 event / portrait / method / material / line / ground。', "Read a full record by ID. Choose event, portrait, method, material, line or ground."),
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'id'],
      properties: {
        kind: { type: 'string', enum: ['event', 'portrait', 'method', 'material', 'line', 'ground'], description: tr('记录类型。', "Record kind.") },
        id: { type: 'string', description: tr('记录 id。', "Record ID.") },
      },
    },
    output,
    execute: async (args) => ({ text: open().describe(args.kind, open().read(args.kind, args.id)) }),
  })

  ctx.logger?.info?.(tr('dsh-inquiry-host: 只读学习记忆工具已注册（库懒打开）', "dsh-inquiry-host: read tools registered. Library opens on demand."))
}
