import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {mkdirSync,existsSync,readFileSync} from 'node:fs'
import {openMemory} from '../memory.js'
import {V2_CAPS,caps,TONES,checkView,viewHasType,hasNodeId} from './go-schema.mjs'
export function limits({check,root,makeHost,invoke,subscribe}){
// 4. 缺库不建文件、坏库不抛异常
// ---------------------------------------------------------------------------
{
  const fresh = join(root, 'fresh')
  const freshHost = makeHost({ withGo: true, homeDir: fresh })
  const freshPanel = freshHost.registered.panels.get('inquiry')
  const freshView = freshPanel.view({}, caps('zh-CN', V2_CAPS))
  let emitted = null
  const cleanup = freshPanel.data({}, (value) => { emitted = value }, { protocol: 1, locale: 'zh-CN' })
  check('missing library: view is a friendly empty callout', freshView.type === 'stack' && freshView.children?.[0]?.type === 'callout' && freshView.children[0].text.includes('还没有学习记录'))
  check('missing library: data is zeroed with empty list', emitted && emitted.items.length === 0 && emitted.counts.pending === 0 && emitted.detail === null)
  check('missing library: open/continue return toast instead of throwing', invoke(freshPanel, 'continue', {}, undefined, 'zh-CN') === undefined && typeof freshPanel.actions.open({}, { value: { id: 'x', kind: 'line' }, locale: 'zh-CN' })?.toast === 'string')
  let stripValue = 'unset'
  const cleanStrip = freshHost.registered.strips.get('inquiry-strip')({}, (value) => { stripValue = value }, { protocol: 1, locale: 'zh-CN' })
  check('missing library: strip emits null (hidden)', stripValue === null)
  check('missing library: no learn.db created by view/data/strip', !existsSync(join(fresh, 'learn.db')))
  cleanup?.()
  cleanStrip?.()
  freshHost.dispose()
}
{
  const broken = join(root, 'broken')
  mkdirSync(join(broken, 'learn.db'), { recursive: true })
  const brokenHost = makeHost({ withGo: true, homeDir: broken })
  const brokenPanel = brokenHost.registered.panels.get('inquiry')
  const brokenView = brokenPanel.view({}, caps('en-US'))
  let emitted = null
  const cleanup = brokenPanel.data({}, (value) => { emitted = value }, { protocol: 1, locale: 'en-US' })
  check('broken library: view is a contained warning', brokenView.type === 'stack' && brokenView.children?.[0]?.type === 'callout' && brokenView.children[0].tone === 'warn')
  check('broken library: data has zero counts and error footer', emitted && emitted.items.length === 0 && emitted.counts.lines === 0 && emitted.footer.includes('temporarily unavailable'))
  check('broken library: actions return a toast instead of throwing', typeof invoke(brokenPanel, 'open', {}, { id: 'missing', kind: 'line' }, 'en-US')?.toast === 'string')
  let stripValue = 'unset'
  const cleanStrip = brokenHost.registered.strips.get('inquiry-strip')({}, (value) => { stripValue = value }, { protocol: 1, locale: 'en-US' })
  check('broken library: strip emits null', stripValue === null)
  cleanup?.()
  cleanStrip?.()
  brokenHost.dispose()
}

// ---------------------------------------------------------------------------
// 5. 长文本：数据仍 <= 32 KiB，列表与详情字段有界
// ---------------------------------------------------------------------------
{
  const bigHome = join(root, 'big')
  mkdirSync(bigHome)
  const big = openMemory({ homeDir: bigHome })
  big.saveSession('big', { topic: '压力测试' })
  const bq = big.recordEvent({
    sessionId: 'big', kind: 'question', sourceKind: 'he_asked', object: '长'.repeat(500),
    question: '疑'.repeat(4000), quote: '原'.repeat(4000), domains: ['测试'], intent: '测'.repeat(500),
  })
  const ba = big.recordEvent({ sessionId: 'big', kind: 'answer', messageId: 'mbig', result: '答'.repeat(4000) })
  const bg = big.recordGround({ kind: '根据', content: '据'.repeat(4000), source: '源'.repeat(1000) })
  const bl = big.recordLine({ questionId: bq.id, answerEventId: ba.id, connection: '连'.repeat(4000), result: '果'.repeat(4000), open: '开'.repeat(4000), grounds: [{ id: bg.id }] })
  for (let i = 0; i < 15; i += 1) big.recordEvent({ sessionId: 'big', kind: 'question', sourceKind: 'he_asked', question: `额外问题 ${i} ${'长'.repeat(400)}`, domains: ['测试'] })
  big.close()
  const bigHost = makeHost({ withGo: true, homeDir: bigHome })
  const bigPanel = bigHost.registered.panels.get('inquiry')
  const feed = subscribe(bigPanel, { sessionId: 'big' }, 'zh-CN')
  invoke(bigPanel, 'mode', { sessionId: 'big' }, { value: 'recent' }, 'zh-CN')
  check('long text: list data still <= 32 KiB', Buffer.byteLength(JSON.stringify(feed.data), 'utf8') <= 32768, String(Buffer.byteLength(JSON.stringify(feed.data), 'utf8')))
  check('long text: list capped at 10 rows with clipped titles', feed.data.items.length <= 10 && feed.data.items.every((item) => Array.from(item.title).length <= 73))
  let v = bigPanel.view({ sessionId: 'big' }, caps('zh-CN', V2_CAPS))
  let r = checkView(v, { budget: 'panel', data: feed.data })
  check('long text: list view valid and bounded', r.issues.length === 0 && r.bytes <= 32768, r.issues.join(' | '))
  invoke(bigPanel, 'open', { sessionId: 'big' }, { id: bl.id, kind: 'line' }, 'zh-CN')
  check('long text: detail data still <= 32 KiB', Buffer.byteLength(JSON.stringify(feed.data), 'utf8') <= 32768, String(Buffer.byteLength(JSON.stringify(feed.data), 'utf8')))
  const d = feed.data.detail
  check('long text: detail fields are clipped', d && Array.from(d.question).length <= 600 && Array.from(d.result).length <= 600 && Array.from(d.connection).length <= 500 && Array.from(d.open).length <= 400 && Array.from(d.grounds).length <= 1400)
  v = bigPanel.view({ sessionId: 'big' }, caps('zh-CN', V2_CAPS))
  r = checkView(v, { budget: 'panel', data: feed.data })
  check('long text: detail view valid with bound data', r.issues.length === 0 && r.bytes <= 32768, r.issues.join(' | '))
  const ins = invoke(bigPanel, 'continue', { sessionId: 'big' }, undefined, 'zh-CN')?.[0]?.text ?? ''
  check('long text: continue insert capped at <= 2000 code points', Array.from(ins).length >= 1 && Array.from(ins).length <= 2000)
  const copy = invoke(bigPanel, 'copy', { sessionId: 'big' }, undefined, 'zh-CN')?.[0]?.text ?? ''
  check('long text: copy capped at <= 8000 code points', Array.from(copy).length >= 1 && Array.from(copy).length <= 8000)
  bigHost.dispose()
}

// ---------------------------------------------------------------------------
// 7. client.js：移动端样式条目 + 语法
// ---------------------------------------------------------------------------
{
  const clientPath = fileURLToPath(new URL('../client.js', import.meta.url))
  const source = readFileSync(clientPath, 'utf8')
  check('client.js: parses as a classic script', (() => { try { new Function(source); return true } catch { return false } })())
  check('client.js: bumps the injected style ids so hot reload picks up new CSS', source.includes("'dsh-inquiry-page-css-123'") && source.includes("'dsh-inquiry-actions-css-3'"))
  check('client.js: mobile touch CSS adds 44px controls and 16px inputs', source.includes('min-height: 44px') && source.includes('font-size: 16px') && source.includes('touch-action: manipulation'))
  check('client.js: coarse-pointer sizing for the assistant action pills', source.includes('@media (pointer: coarse)') && source.includes('.dsh-inquiry-pill { min-height: 40px'))
  check('client.js: keeps the existing narrow-container layout', source.includes('@container (max-width: 820px)') && source.includes('.dsh-inquiry-viewer-layout { flex-direction: column; overflow-y: auto; }'))
}

}
