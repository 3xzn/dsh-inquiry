/**
 * dsh-inquiry / actions.js — 动作栏的宿主路由。
 *
 * 客户端是静态 bundle，不通过 agent 工具做确认；这里用 webServer 的 resource 路由
 * 接住同源的 GET/POST。路由只由当前用户（peer.principal.kind === 'owner'）调用，
 * 不注册成 agent 工具：确认是用户动作，agent 不能替他确认。
 *
 * 路径：
 *   GET  /api/dsh-inquiry/action?sessionId=..&messageId=..  → { ok, lines, feedback }
 *   POST /api/dsh-inquiry/line     { sessionId, messageId, lineId, status }
 *   POST /api/dsh-inquiry/message  { sessionId, messageId, verdict }
 *
 * 没有 session 行＝不是问学会话：返回 404，客户端据此不渲染。
 */

export const ACTION_PATH = '/api/dsh-inquiry'
const MAX_BODY = 16 * 1024
const MAX_ID = 200

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function fail(status, error) {
  return json({ ok: false, error }, status)
}

function ownerOnly(peer) {
  // 直接调用（测试/readResource）没有 peer；HTTP 请求一定有。
  return peer === undefined || peer?.principal?.kind === 'owner'
}

async function readJson(request) {
  const text = await request.text()
  if (text.length > MAX_BODY) throw new Error('请求过大')
  if (text.trim() === '') return {}
  const value = JSON.parse(text)
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('请求体必须是对象')
  return value
}

function idOf(value) {
  const text = String(value ?? '').trim()
  if (text === '') throw new Error('id 不能为空')
  if (text.length > MAX_ID) throw new Error('id 过长')
  return text
}

/**
 * @param {ReturnType<import('./memory.js').openMemory> | (() => ReturnType<import('./memory.js').openMemory>)} source
 * @returns {{kind: 'prefix', path: string, resource: (request: Request, peer?: unknown) => Promise<Response>}}
 */
export function createActionRoute(source) {
  // 宿主行是全局装配的，传入 open() 可以让路由在第一次请求时才碰库。
  const mem = () => (typeof source === 'function' ? source() : source)
  const handler = async (request, peer) => {
    try {
      if (!ownerOnly(peer)) return fail(403, '只能由当前用户操作')
      const url = new URL(request.url)
      const path = url.pathname

      if (path === `${ACTION_PATH}/action`) {
        if (request.method !== 'GET') return fail(405, '只支持 GET')
        const sessionId = idOf(url.searchParams.get('sessionId'))
        const messageId = idOf(url.searchParams.get('messageId'))
        if (mem().sessionState(sessionId) === null) return fail(404, '不是问学会话')
        return json({ ok: true, ...mem().actionView(sessionId, messageId) })
      }

      if (path === `${ACTION_PATH}/line`) {
        if (request.method !== 'POST') return fail(405, '只支持 POST')
        const body = await readJson(request)
        const sessionId = idOf(body.sessionId)
        const messageId = idOf(body.messageId)
        const lineId = idOf(body.lineId)
        if (mem().sessionState(sessionId) === null) return fail(404, '不是问学会话')
        const result = mem().setLineStatusForMessage(sessionId, messageId, lineId, body.status)
        return json({ ok: true, line: result.line, ...mem().actionView(sessionId, messageId) })
      }

      if (path === `${ACTION_PATH}/message`) {
        if (request.method !== 'POST') return fail(405, '只支持 POST')
        const body = await readJson(request)
        const sessionId = idOf(body.sessionId)
        const messageId = idOf(body.messageId)
        if (mem().sessionState(sessionId) === null) return fail(404, '不是问学会话')
        const feedback = mem().setMessageFeedback(sessionId, messageId, body.verdict)
        return json({ ok: true, feedback, ...mem().actionView(sessionId, messageId) })
      }

      return fail(404, '未知动作')
    } catch (error) {
      return fail(400, error instanceof Error ? error.message : String(error))
    }
  }

  return { kind: 'prefix', path: ACTION_PATH, resource: handler }
}
