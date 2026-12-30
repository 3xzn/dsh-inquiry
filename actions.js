import { tr, withLanguage } from './language.js'
/**
 * dsh-inquiry / actions.js — 动作栏的宿主路由。
 *
 * 客户端是静态 bundle，不通过 agent 工具做确认；这里用 webServer 的路由接住同源请求。
 * 确认是用户动作，不注册成 agent 工具。
 *
 * 两条路必须分开，因为宿主的两种路由能力不同（0.6.3 真机上三个按钮全报「没有保存」的原因）：
 *   · resource 路由：fetch 风格，(Request) → Response，但宿主只放行 GET/HEAD（serveResource 里
 *     先判 method，POST 直接 405，请求根本到不了 handler）。读取走这里。
 *   · handler 路由：node 风格，(IncomingMessage, ServerResponse)，任意方法。写入只能走这里。
 * 0.6.2/0.6.3 把写入也放在 resource 路由上，宿主对 POST 一律 405，客户端就把 405 显示成「没有保存」。
 *
 * 路径：
 *   GET  /api/dsh-inquiry/action?sessionId=..&messageId=..  → { ok, lines, feedback }（resource）
 *   POST /api/dsh-inquiry/line     { sessionId, messageId, lineId, status }（handler）
 *   POST /api/dsh-inquiry/message  { sessionId, messageId, verdict }（handler）
 *
 * 没有 session 行＝不是问学会话：返回 404，客户端据此不渲染。
 */

import { topicsFor } from './topics.js'
import { originalFor } from './originals.js'
import { buildView } from './view.js'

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
  return peer?.principal?.kind === 'owner' && !peer.signal?.aborted
}

async function readJson(request) {
  const text = await request.text()
  if (text.length > MAX_BODY) throw new Error(tr('请求过大', "Request too large"))
  if (text.trim() === '') return {}
  const value = JSON.parse(text)
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error(tr('请求体必须是对象', "Expected a JSON object"))
  return value
}

function idOf(value) {
  const text = String(value ?? '').trim()
  if (text === '') throw new Error(tr('id 不能为空', "ID required"))
  if (text.length > MAX_ID) throw new Error(tr('id 过长', "ID too long"))
  return text
}

/**
 * @param {ReturnType<import('./memory.js').openMemory> | (() => ReturnType<import('./memory.js').openMemory>)} source
 * @returns {{kind: 'prefix', path: string, resource: (request: Request, peer?: unknown) => Promise<Response>}}
 */
export function createActionRoute(source, loadSession, feedbackLink) {
  // 宿主行是全局装配的，传入 open() 可以让路由在第一次请求时才碰库。
  const mem = () => (typeof source === 'function' ? source() : source)
  const handler = async (request, peer) => {
    const allowed=()=>ownerOnly(peer) && !request.signal?.aborted
    try {
      if (!allowed()) return fail(403, tr('只能由当前用户操作', "Only the current user may do this"))
      const url = new URL(request.url)
      const path = url.pathname

      if (path === `${ACTION_PATH}/action`) {
        if (request.method !== 'GET') return fail(405, tr('只支持 GET', "GET required"))
        const sessionId = idOf(url.searchParams.get('sessionId'))
        const messageId = idOf(url.searchParams.get('messageId'))
        if (mem().sessionState(sessionId) === null) return fail(404, tr('不是问学会话', "Not an Inquiry session"))
        if (feedbackLink) {
          const reply=mem().boundFeedback(sessionId,messageId,true)
          if(!reply)return fail(404,'NOT_BOUND')
          const data=await feedbackLink.view(sessionId,messageId,reply,{request,peer,signal:request.signal})
          if(!allowed())return fail(403,'DENIED')
          return json({ok:true,...data})
        }
        return json({ ok: true, ...mem().actionView(sessionId, messageId) })
      }

      if (path === `${ACTION_PATH}/v1/graph`) {
        if (request.method !== 'GET') return fail(405, tr('只支持 GET', "GET required"))
        return json(mem().graph(Object.fromEntries(url.searchParams)))
      }
      if (path === `${ACTION_PATH}/v1/source`) {
        if (request.method !== 'GET') return fail(405, tr('只支持 GET', "GET required"))
        const load=loadSession && (sid=>allowed()?loadSession(sid):[])
        const record=await originalFor(mem(),idOf(url.searchParams.get('id')),load)
        if(!allowed())return fail(403,'DENIED')
        return record ? json(record) : fail(404,tr('找不到这条记录', "Record not found"))
      }

      // 参考查看器的数据入口：同一套 view.js 视图模型，客户端只负责画。
      // 不带 sessionId＝全部会话；带了就必须是问学会话，否则 404（客户端据此不显示入口）。
      if (path === `${ACTION_PATH}/view`) {
        if (request.method !== 'GET') return fail(405, tr('只支持 GET', "GET required"))
        const sessionId = String(url.searchParams.get('sessionId') ?? '').trim()
        if (sessionId !== '' && mem().sessionState(sessionId) === null) return fail(404, tr('不是问学会话', "Not an Inquiry session"))
        if (sessionId && url.searchParams.get('summary') === '1') {
          return json({ ok:true, inquiry:true, view:mem().viewSummary(sessionId) })
        }
        const kRaw = url.searchParams.get('k')
        const scope = url.searchParams.get('scope') === 'all' ? '' : sessionId
        const rows = mem().viewRows()
        const view = buildView(rows, {
          parts: (url.searchParams.get('parts') || '').split(','),
          compact: url.searchParams.get('compact') === '1',
          query: url.searchParams.get('query'),
          offset: Math.min(10000000, Number(url.searchParams.get('offset'))||0),
          axis: url.searchParams.get('axis') ?? undefined,
          depth: url.searchParams.get('depth') ?? undefined,
          domains: url.searchParams.getAll('domain'),
          setId: url.searchParams.get('set') ?? undefined,
          sessionId: scope,
          object: url.searchParams.get('object'),
          filter: url.searchParams.get('filter'),
          k: kRaw === null ? undefined : Number(kRaw),
        })
        if(url.searchParams.get('atlas')==='1'){
          const {pageAtlas}=await import('./examples/atlas/live.mjs')
          if(!allowed())return fail(403,'DENIED')
          view.atlas=pageAtlas(rows,view,tr('zh','en'),Number(url.searchParams.get('offset')))
        }
        // 主页面没有会话上下文。复用已读取的行，范围选项不随当前筛选消失。
        const result = { ok: true, inquiry: sessionId !== '', view }
        if (url.searchParams.get('sessions') === '1') {
          const tags = new Set()
          for (const q of rows.questions) {
            for (const tag of topicsFor(q).domains) tags.add(tag)
          }
          result.domains = [...tags].sort((a,b)=>a.localeCompare(b,tr('zh','en')))
          const ids = new Set(rows.questions.map(row => row.sessionId))
          for (const line of rows.lines) ids.add(line.sessionId)
          result.sessionOptions = rows.sessions.filter(row => ids.has(row.id))
            .map(row => ({ id: row.id, topic: row.topic, lastAt: row.updatedAt }))
        }
        return json(result)
      }

      return fail(404, tr('未知动作', "Unknown action"))
    } catch (error) {
      return fail(400, error instanceof Error ? error.message : String(error))
    }
  }

  return { kind: 'prefix', path: ACTION_PATH, resource: (request, peer) => withLanguage(request.headers?.get?.('Accept-Language'), handler, request, peer) }
}

// ---------------------------------------------------------------------------
// 写入半边：node handler 路由（支持 POST）
// ---------------------------------------------------------------------------

function send(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

/** 只接受同源请求：带 Origin 时必须与 Host 一致（桌面端转发后 Origin 会被改写成宿主 origin）。 */
function sameOrigin(req) {
  const origin = req.headers?.origin
  if (typeof origin !== 'string' || origin === '') return true
  if (origin === 'dsh-app://app') return true
  try {
    const parsed = new URL(origin)
    const host = req.headers?.host
    if (typeof host !== 'string' || host === '') return false
    return parsed.host === host && (parsed.protocol === 'http:' || parsed.protocol === 'https:')
  } catch {
    return false
  }
}

function readNodeBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) {
        reject(new Error(tr('请求过大', "Request too large")))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

async function readNodeJson(req) {
  const text = await readNodeBody(req)
  if (text.trim() === '') return {}
  const value = JSON.parse(text)
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error(tr('请求体必须是对象', "Expected a JSON object"))
  return value
}

/**
 * 写入路由：返回两条 exact handler 路由，由宿主行注册。
 * 与 resource 路由的路径不冲突：exact 先于 prefix 匹配。
 * @param {ReturnType<import('./memory.js').openMemory> | (() => ReturnType<import('./memory.js').openMemory>)} source
 */
export function createActionWrites(source, feedbackLink) {
  const mem = () => (typeof source === 'function' ? source() : source)

  const write = async (kind, req, res, peer) => {
    if(!ownerOnly(peer))return send(res,403,{ok:false,error:'DENIED'})
    try {
      if (req.method !== 'POST') return send(res, 405, { ok: false, error: tr('只支持 POST', "POST required") })
      if (!sameOrigin(req)) return send(res, 403, { ok: false, error: tr('只接受同源请求', "Same-origin requests only") })
      const body = await readNodeJson(req)
      if(!ownerOnly(peer))return send(res,403,{ok:false,error:'DENIED'})
      const sessionId = idOf(body.sessionId)
      const messageId = idOf(body.messageId)
      if (mem().sessionState(sessionId) === null) return send(res, 404, { ok: false, error: tr('不是问学会话', "Not an Inquiry session") })

      if (feedbackLink) {
        const line=kind==='line'?idOf(body.lineId):''
        if(kind==='line' && !line)throw Error('INVALID')
        const reply=mem().boundFeedback(sessionId,messageId,true)
        if(!reply)return send(res,404,{ok:false,error:'NOT_BOUND'})
        const proof={request:req,peer,signal:peer?.signal}
        await feedbackLink.click(sessionId,messageId,line,line?body.status:body.verdict,body.gesture,reply,proof)
        let view
        try {view=await feedbackLink.view(sessionId,messageId,reply,proof)}
        catch {return send(res,200,{ok:true,reload:true})}
        return send(res,200,{ok:true,...view})
      }

      if (kind === 'line') {
        const lineId = idOf(body.lineId)
        const result = mem().setLineStatusForMessage(sessionId, messageId, lineId, body.status)
        return send(res, 200, { ok: true, line: result.line, ...mem().actionView(sessionId, messageId) })
      }

      const feedback = mem().setMessageFeedback(sessionId, messageId, body.verdict)
      return send(res, 200, { ok: true, feedback, ...mem().actionView(sessionId, messageId) })
    } catch (error) {
      send(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
    }
  }

  return [
    { kind: 'exact', path: `${ACTION_PATH}/line`, handler: (req, res, peer) => withLanguage(req.headers?.['accept-language'], write, 'line', req, res, peer) },
    { kind: 'exact', path: `${ACTION_PATH}/message`, handler: (req, res, peer) => withLanguage(req.headers?.['accept-language'], write, 'message', req, res, peer) },
  ]
}
