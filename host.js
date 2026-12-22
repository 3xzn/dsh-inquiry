import { tr, fmt, withLanguage, hostLanguage, localizedTool } from './language.js'
/**
 * dsh-inquiry / host.js — 全局只读工具（宿主行）
 *
 * 注册在宿主层，所有模式可见，不注入：inquiry_help / inquiry_portrait / inquiry_methods / inquiry_open /
 * inquiry_graph / inquiry_trace / inquiry_read。写入工具在预设半边（preset.js）。
 *
 * 库是懒打开的：宿主行在每次启动时都会挂载，不该因为学习库暂时不可用而让整个启动多一处失败点；
 * 真正要读的时候才建连接、才做迁移。
 */

import { helpTopics, inquiryHelp } from './help.js'
import { graphParameters } from './library.js'
import { openMemory, EVENT_KINDS } from './memory.js'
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
    if (mem === null) mem = openMemory({ homeDir: config.homeDir })
    return mem
  }
  /** 工具注册挂在插件自己的上下文上：插件卸载时工具一起注销。 */
  const register = (definition) => ctx.effect(() => ctx.tools.register(localizedTool(locale, definition)))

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
        const disposers = [scope.webServer.register(createActionRoute(() => open(), loadSession))]
        for (const route of createActionWrites(() => open())) disposers.push(scope.webServer.register(route))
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
      '问学使用手册。回答用法、排障、外挂开发和体验可行性时按需查阅。省略 topic 看目录，extensions 看场景，graph 看图谱，develop 看接口。仅读内置文档，不查个人数据。',
      'Inquiry manual for usage, troubleshooting and companion projects. Omit topic for an index, use extensions for experiences, graph for a viewer walkthrough or develop for APIs. Reads bundled docs only.'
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
    execute: async args => ({ text: inquiryHelp(args) }),
  })

  register({
    name: 'inquiry_portrait',
    description:
      tr('只读学习记忆：他的学习者画像（边界、目标、最近状态、语言、自我描述、最近观察）。用于在其他模式里了解他的学习情况，或设计学习相关的东西；不写入、不注入。画像是学习关系里的判断，不是他的属性。', "Read the learner portrait across modes, including boundaries, goals, recent circumstances, language, self-descriptions and observations. Treat observations as contextual judgments. No writing or automatic injection."),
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
      tr('只读学习记忆：形式案例（内容、形式、条件、反应、结果）。用于查「这个内容以前用什么形式试过、效果如何」。案例不是规则，条件不同就换。', "Look up past teaching approaches, including content, format, conditions, response and outcome. Reconsider the approach if circumstances have changed."),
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
    description:tr('只读学习图 JSON v1。按 query、领域、会话、时间或类型分页读节点和相邻边。id 取单点，neighborOf 取邻居，detail=full 看库内正文。边另一端可能在别页，按 id 继续。时间为毫秒。默认 25 项。', "Read learning graph JSON v1. Page through nodes and incident edges by query, domain, session, time or kind. Use id for one node, neighborOf for neighbors and detail=full for stored text. Fetch off-page endpoints by ID. Times in milliseconds. Default 25 nodes."),
    parameters:{type:'object',additionalProperties:false,properties:graphParameters()},
    output,
    execute:async args=>({text:JSON.stringify(open().graph(args))}),
  })

  register({
    name: 'inquiry_view',
    description:
      tr('只读学习记忆：把理解线按指定方式分组。axis＝time（时间踪迹）/ qa（问答对）/ followup（追问链：只沿显式 follows 边，含未答的疑问）/ topic（主题）；', "Read lines of understanding grouped by time, qa (exchange), followup (explicit follows links only, including unanswered questions) or topic. ")
      + tr('depth＝map（域地图）/ index（问题索引）/ argument（疑问＋根据＋连接＋结果）/ genesis（全字段）。', "Depth can be map (domains), index (questions), argument (question, grounds, reasoning and result) or genesis (full context). ")
      + tr('set 传问题集 id 时只取该集合里的疑问。', "Use set to restrict results to a question set. ")
      + tr('这是参考渲染，数据形状由视图模型给定；别的查看器可以换掉它。', "Other viewers can render the same data differently."),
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
        eventKind: { type: 'string', enum: EVENT_KINDS, description: tr('只取指定事件，如原话 utterance、观察 observation、本人总括 totalization。省略时也检索理解线。', "Limit to a kind such as utterance, observation or totalization. Omit to include lines of understanding.") },
        object: { type: 'string', description: tr('对象名包含的词（知识点、idea、数学能力等，自由文本）。可省略。', "Part of an object name in the learner’s own words.") },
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
