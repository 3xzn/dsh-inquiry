/**
 * dsh-inquiry / host.js — 全局只读工具（宿主行）
 *
 * 注册在宿主层，所有模式可见，不注入：inquiry_portrait / inquiry_methods / inquiry_open /
 * inquiry_graph / inquiry_trace / inquiry_read。写入工具在预设半边（preset.js）。
 *
 * 库是懒打开的：宿主行在每次启动时都会挂载，不该因为学习库暂时不可用而让整个启动多一处失败点；
 * 真正要读的时候才建连接、才做迁移。
 */

import { graphParams } from './library.js'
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
  let mem = null
  const open = () => {
    if (mem === null) mem = openMemory({ homeDir: config.homeDir })
    return mem
  }
  /** 工具注册挂在插件自己的上下文上：插件卸载时工具一起注销。 */
  const register = (definition) => ctx.effect(() => ctx.tools.register(definition))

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
        scope.logger?.info?.('dsh-inquiry: 动作栏路由已注册 /api/dsh-inquiry（读 GET + 写 POST）')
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
        scope.logger?.warn?.(`dsh-inquiry: 动作栏路由注册失败：${error instanceof Error ? error.message : String(error)}`)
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
    name: 'inquiry_portrait',
    description:
      '只读学习记忆：他的学习者画像（边界、目标、最近状态、语言、自我描述、最近观察）。用于在其他模式里了解他的学习情况，或设计学习相关的东西；不写入、不注入。画像是学习关系里的判断，不是他的属性。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        topic: { type: 'string', description: '按主题过滤观察，例如「数学分析」「哲学」。可省略。' },
        maxChars: { type: 'integer', minimum: 500, maximum: 8000, description: '文本上限，默认 2400 字。' },
      },
    },
    output,
    execute: async (args) => ({ text: open().portraitView({ topic: args.topic, maxChars: args.maxChars }).text }),
  })

  register({
    name: 'inquiry_methods',
    description:
      '只读学习记忆：形式案例（内容、形式、条件、反应、结果）。用于查「这个内容以前用什么形式试过、效果如何」。案例不是规则，条件不同就换。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        text: { type: 'string', description: '按内容关键词检索，例如「一致连续」。可省略。' },
        domain: { type: 'string', description: '按领域过滤，例如「数学分析」「哲学」。可省略。' },
        k: { type: 'integer', minimum: 1, maximum: 20, description: '返回条数，默认 10。' },
      },
    },
    output,
    execute: async (args) => ({ text: open().methodsView({ text: args.text, domain: args.domain, k: args.k }).text }),
  })

  register({
    name:'inquiry_graph',
    description:'只读学习图 JSON v1。按 query、领域、会话、时间或类型分页读节点和相邻边。id 取单点，neighborOf 取邻居，detail=full 看库内正文。边另一端可能在别页，按 id 继续。时间为毫秒。默认 25 项。',
    parameters:{type:'object',additionalProperties:false,properties:graphParams},
    output,
    execute:async args=>({text:JSON.stringify(open().graph(args))}),
  })

  register({
    name: 'inquiry_view',
    description:
      '只读学习记忆：把理解线按一条主轴展开。axis＝time（时间踪迹）/ qa（问答对）/ followup（追问链：只沿显式 follows 边，含未答的疑问）/ topic（主题）；'
      + 'depth＝map（域地图）/ index（问题索引）/ argument（疑问＋根据＋连接＋结果）/ genesis（全字段）。'
      + 'set 传问题集 id 时只取该集合里的疑问。'
      + '这是参考渲染，数据形状由视图模型给定；别的查看器可以换掉它。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        object: { type: 'string', description: '只取这个对象，完整名称匹配。' },
        query: { type: 'string', description: '搜索原话、对象、解释、根据等，多个关键词用空格分隔。' },
        filter: { type: 'string', enum: ['pending'], description: '待继续：未答、不理解、未决或根据待复核。' },
        axis: { type: 'string', enum: VIEW_AXES, description: '主轴，默认 qa。' },
        depth: { type: 'string', enum: VIEW_DEPTHS, description: '深度，默认 index。' },
        domain: { type: 'string', description: '只按领域标签过滤。可省略。' },
        sessionId: { type: 'string', description: '只按会话过滤。可省略。' },
        set: { type: 'string', description: '只取这个问题的集合（inquiry_set 的 id）。可省略。' },
        k: { type: 'integer', minimum: 1, maximum: 200, description: '最多列多少条线，默认 60。' },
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
    description: '只读学习记忆：分列本人标记不理解、仍有疑问、根据待复核、未答、旧回答或新线未确认和旧未决文本。推测须先核对。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        domain: { type: 'string', description: '按领域过滤。可省略。' },
        k: { type: 'integer', minimum: 1, maximum: 30, description: '每组最多列几条，默认 10。' },
      },
    },
    output,
    execute: async (args) => ({ text: open().openQuestions({ domain: args.domain, k: args.k }).text }),
  })

  register({
    name: 'inquiry_trace',
    description: '只读学习记忆：按对象、领域、链接或关键词取事件与理解线。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        eventKind: { type: 'string', enum: EVENT_KINDS, description: '只取指定事件，如原话 utterance、观察 observation、本人总括 totalization。省略时也检索理解线。' },
        object: { type: 'string', description: '对象名包含的词（知识点、idea、数学能力等，自由文本）。可省略。' },
        domain: { type: 'string', description: '领域过滤。可省略。' },
        link: { type: 'string', description: '与这条 id 相关的事件或线（answer_to / method_ref / links / source_event / question_id / answer_event_id / from_line / to_line / ground_id）。可省略。' },
        query: { type: 'string', description: '关键词或句子。可省略。' },
        k: { type: 'integer', minimum: 1, maximum: 30, description: '返回条数，默认 10。' },
      },
    },
    output,
    execute: async (args) => ({
      text: open().trace({ eventKind: args.eventKind, object: args.object, domain: args.domain, link: args.link, query: args.query, k: args.k }).text,
    }),
  })

  register({
    name: 'inquiry_read',
    description: '只读学习记忆：按 id 读一条完整记录。kind 选 event / portrait / method / material / line / ground。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'id'],
      properties: {
        kind: { type: 'string', enum: ['event', 'portrait', 'method', 'material', 'line', 'ground'], description: '记录类型。' },
        id: { type: 'string', description: '记录 id。' },
      },
    },
    output,
    execute: async (args) => ({ text: open().describe(args.kind, open().read(args.kind, args.id)) }),
  })

  ctx.logger?.info?.('dsh-inquiry-host: 只读学习记忆工具已注册（库懒打开）')
}
