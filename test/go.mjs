import {makeHost,manifest,V2_CAPS,caps,TONES,checkView,viewHasType,hasNodeId} from './go-schema.mjs'
import {feedbackTests} from './go-feedback.mjs'
import {limits} from './go-limits.mjs'


import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openMemory } from '../memory.js'
import { dshGoManifest, continuationPrompt } from '../go.js'
import { createHarness } from './harness.mjs'

const { check, done } = createHarness('go')
const root = mkdtempSync(join(tmpdir(), 'dsh-inquiry-go-'))
const clients = []

function subscribe(def, scope, locale) {
  let data
  let clean = false
  const cleanup = def.data(scope, (value) => { data = value }, { protocol: 1, locale })
  const entry = {
    get data() { return data },
    cleanup() {
      if (clean) return
      clean = true
      try { cleanup?.() } catch { /* ignore */ }
    },
  }
  clients.push(entry)
  return entry
}

function invoke(def, action, scope, value, locale = 'zh-CN') {
  const fn = def.actions?.[action]
  if (typeof fn !== 'function') throw new Error(`missing action ${action}`)
  return fn(scope, { surface: 'panel', id: 'inquiry', action, value, locale })
}

manifest(check,dshGoManifest)

{
  const fresh = join(root, 'no-bridge')
  const host = makeHost({ withGo: false, homeDir: fresh })
  check('no bridge: no panel/ strip registered', host.registered.panels.size === 0 && host.registered.strips.size === 0)
  check('no bridge: no library file created', !existsSync(join(fresh, 'learn.db')))
  host.dispose()
}

const home = join(root, 'home')
mkdirSync(home)
const fixture = openMemory({ homeDir: home })
fixture.saveSession('s1', { topic: '音乐' })
fixture.saveSession('s2', { topic: '数学' })
const q1 = fixture.recordEvent({
  sessionId: 's1', kind: 'question', sourceKind: 'he_asked', object: '休止',
  question: '为什么这里的停顿听起来很紧张？', quote: '这里一停顿我反而紧张',
  objectType: '听觉体验', intent: '学会自己听出差异', domains: ['音乐'],
})
const a1 = fixture.recordEvent({ sessionId: 's1', kind: 'answer', messageId: 'm1', result: '延迟解决', situation: '先听原段，再提示低音', response: '注意到停顿前的低音' })
const g1 = fixture.recordGround({ kind: '推导', content: '属七和弦还没有解决', source: '总谱第 8 小节' })
const l1 = fixture.recordLine({
  questionId: q1.id, answerEventId: a1.id,
  connection: '停顿延长了对下一拍的期待', result: '张力保留到了下一拍。',
  grounds: [{ id: g1.id }],
})
const qRej = fixture.recordEvent({
  sessionId: 's1', kind: 'question', sourceKind: 'he_asked', object: '低音',
  question: '低音换了还会紧张吗？', domains: ['音乐'],
})
const aRej = fixture.recordEvent({ sessionId: 's1', kind: 'answer', messageId: 'm1b', result: '还不确定' })
const lRej = fixture.recordLine({
  questionId: qRej.id, answerEventId: aRej.id,
  connection: '低音与期待', result: '换掉低音后还没试听', open: '还没分清是低音还是节奏',
  grounds: [],
})
fixture.setLineStatusForMessage('s1', 'm1b', lRej.id, 'rejected')
const q2 = fixture.recordEvent({ sessionId: 's1', kind: 'question', sourceKind: 'he_asked', object: '和声', question: '换掉低音还会这样吗？', domains: ['音乐'] })
const q3 = fixture.recordEvent({
  sessionId: 's2', kind: 'question', sourceKind: 'he_asked', object: '线段树',
  question: '线段树的数组为什么要开 4n？', domains: ['数学'],
})
const a3 = fixture.recordEvent({ sessionId: 's2', kind: 'answer', messageId: 'm3', result: '4n 是安全上界' })
const l3 = fixture.recordLine({
  questionId: q3.id, answerEventId: a3.id,
  connection: '编号区间', result: '4n 足够', grounds: [],
})
fixture.setLineStatusForMessage('s2', 'm3', l3.id, 'confirmed')
const q4 = fixture.recordEvent({ sessionId: 's2', kind: 'question', sourceKind: 'he_asked', object: '线段树', question: '紧界是多少？', domains: ['数学'] })
const baseline = {
  rows: fixture.stats().rows,
  lines: Object.fromEntries([l1, lRej, l3].map((line) => [line.id, fixture.read('line', line.id).status])),
}
fixture.close()

const host = makeHost({ withGo: true, homeDir: home })
const panel = host.registered.panels.get('inquiry')
const strip = host.registered.strips.get('inquiry-strip')
check('bridge: panel "inquiry" registered', typeof panel?.view === 'function' && typeof panel?.data === 'function' && panel?.actions && typeof panel.actions === 'object')
check('bridge: strip "inquiry-strip" registered', typeof strip === 'function')
check('bridge: no undeclared handlers registered', host.registered.handlers.size === 0)

const scopeS1 = { sessionId: 's1' }
const scopeAll = {}

const feedS1 = subscribe(panel, scopeS1, 'zh-CN')
let view = panel.view(scopeS1, caps('zh-CN', V2_CAPS))
let report = checkView(view, { budget: 'panel', data: feedS1.data })
check('v2 view: root is v2 stack with title', view.v === 2 && view.type === 'stack' && typeof view.title === 'string')
check('v2 view: search form + textField present', viewHasType(view, 'form') && viewHasType(view, 'textField'))
check('v2 view: independent validator finds no issues', report.issues.length === 0, report.issues.join(' | '))
check('v2 view: within panel byte/node/depth budgets', report.bytes <= 32768 && report.nodes <= 120 && report.depth <= 8, JSON.stringify(report))
check('v2 view: no v1 page without v2 marker', view.v === 2)
check('session panel rejects unrelated records',!!invoke(panel,'open',scopeS1,{id:l3.id,kind:'line'},'zh-CN')?.toast)
const dataS1 = feedS1.data
check('data: default pending in chat scope counts', dataS1.mode === 'pending' && dataS1.scope === 'session' && dataS1.counts.pending === 2 && dataS1.counts.unanswered === 1 && dataS1.counts.lines === 2, JSON.stringify(dataS1.counts))
check('data: pending list shows this chat only', dataS1.items.length === 2 && dataS1.items.every((item) => ['line', 'question'].includes(item.action.args.kind)))
check('data: emitted data <= 32 KiB', Buffer.byteLength(JSON.stringify(dataS1), 'utf8') <= 32768)
check('data: list rows have title, subtitle, tone and open action', dataS1.items.every((item) => typeof item.title === 'string' && item.title.length > 0 && typeof item.subtitle === 'string' && TONES.includes(item.tone) && item.action.id === 'open' && typeof item.action.args.id === 'string'))
check('data: no selected detail initially', dataS1.detail === null)

view = panel.view(scopeS1, caps('zh-CN'))
report = checkView(view, { budget: 'panel', data: dataS1 })
check('v1 fallback: root has no v2 marker and no form/textField', view.v === undefined && !viewHasType(view, 'form') && !viewHasType(view, 'textField'))
check('v1 fallback: validator finds no issues', report.issues.length === 0, report.issues.join(' | '))
check('v1 fallback: explains that in-panel search is unavailable', JSON.stringify(view).includes('不支持面板内搜索'))
check('v1 fallback: still has list, options and metrics', ['list', 'options', 'metric', 'stack'].every((type) => viewHasType(view, type)))
view = panel.view(scopeS1, caps('en-US'))
check('v1 fallback: English labels', JSON.stringify(view).includes('Search in the web view') && JSON.stringify(view).includes('To revisit'))

let effects
effects = invoke(panel, 'mode', scopeS1, { value: 'recent' }, 'zh-CN')
check('mode: returns refresh effect', effects && effects.refresh === true)
check('mode: switch to recent emits all this-chat entries', feedS1.data.mode === 'recent' && feedS1.data.items.length === 3 && feedS1.data.counts.pending === 2)
check('mode: view after switch shows checked mode via binding', panel.view(scopeS1, caps('zh-CN', V2_CAPS)).children.some((n) => n.type === 'options' && n.id === 'mode' && n.selected?.$ === 'data.mode'))
const l1Item = feedS1.data.items.find((item) => item.action.args.id === l1.id)
check('recent: the proposed line is listed', l1Item !== undefined && l1Item.action.args.kind === 'line' && l1Item.subtitle.includes('已解释'))
invoke(panel, 'mode', scopeS1, { value: 'pending' }, 'zh-CN')
check('mode: invalid value is ignored', invoke(panel, 'mode', scopeS1, { value: 'bogus' }) === undefined && feedS1.data.mode === 'pending')
invoke(panel, 'mode', scopeS1, { value: 'recent' }, 'zh-CN')

effects = invoke(panel, 'scope', scopeS1, { value: 'all' }, 'zh-CN')
check('scope: returns refresh effect', effects && effects.refresh === true)
let allData = feedS1.data
check('scope: all sessions counts', allData.mode === 'recent' && allData.scope === 'all' && allData.counts.pending === 3 && allData.counts.unanswered === 2 && allData.counts.lines === 3, JSON.stringify(allData.counts))
check('scope: all recent entries include maths', allData.items.some((item) => item.title.includes('线段树')))
report = checkView(panel.view(scopeS1, caps('zh-CN', V2_CAPS)), { budget: 'panel', data: allData })
check('scope: bindings still resolve after scope switch', report.issues.length === 0, report.issues.join(' | '))
invoke(panel, 'mode', scopeS1, { value: 'pending' }, 'zh-CN')
invoke(panel, 'scope', scopeS1, { value: 'session' }, 'zh-CN')
check('scope: back to this chat pending', feedS1.data.counts.pending === 2 && feedS1.data.items.length === 2)

invoke(panel, 'mode', scopeS1, { value: 'recent' }, 'zh-CN')
effects = invoke(panel, 'search', scopeS1, { values: { 'data.q': '  停顿  ' } }, 'zh-CN')
check('search: returns refresh effect and trims query', effects && effects.refresh === true && feedS1.data.q === '停顿')
check('search: matches the music line', feedS1.data.items.some((item) => item.action.args.id === l1.id) && feedS1.data.items.length === 1, JSON.stringify(feedS1.data.items))
view = panel.view(scopeS1, caps('zh-CN', V2_CAPS))
report = checkView(view, { budget: 'panel', data: feedS1.data })
check('search: view shows clear-search action and stays valid', JSON.stringify(view).includes('清除搜索') && report.issues.length === 0, report.issues.join(' | '))
invoke(panel, 'search', scopeS1, { values: { 'data.q': '完全没有出现的词' } }, 'zh-CN')
check('search: empty result has honest footer', feedS1.data.items.length === 0 && feedS1.data.footer.includes('没有匹配'))
report = checkView(panel.view(scopeS1, caps('zh-CN', V2_CAPS)), { budget: 'panel', data: feedS1.data })
check('search: empty result bindings resolve', report.issues.length === 0, report.issues.join(' | '))
invoke(panel, 'clear', scopeS1, undefined, 'zh-CN')
check('search: clear restores the list for the current mode', feedS1.data.q === '' && feedS1.data.mode === 'recent' && feedS1.data.items.length === 3)

const lineItem = feedS1.data.items.find((item) => item.action.args.id === l1.id)
check('open: target line is present in recent list', lineItem !== undefined && lineItem.action.args.kind === 'line')
effects = invoke(panel, 'open', scopeS1, { id: l1.id, kind: 'line' }, 'zh-CN')
check('open: returns refresh effect', effects && effects.refresh === true)
const detailData = feedS1.data.detail
check('open: detail carries question, result, connection, open, quote, grounds',
  detailData && detailData.question.includes('停顿') && detailData.result.includes('张力保留') &&
  detailData.connection.includes('下一拍') && detailData.open.includes('没有未决项') &&
  detailData.quote.includes('这里一停顿我反而紧张') && detailData.grounds.includes('属七和弦'))
view = panel.view(scopeS1, caps('zh-CN', V2_CAPS))
report = checkView(view, { budget: 'panel', data: feedS1.data })
check('open: detail view has keyValue and continue/copy/back actions', viewHasType(view, 'keyValue') && JSON.stringify(view).includes('继续教学') && JSON.stringify(view).includes('复制要点') && JSON.stringify(view).includes('返回列表'))
check('open: detail view valid with all bindings resolved', report.issues.length === 0, report.issues.join(' | '))
check('open: v1 detail view is valid too', checkView(panel.view(scopeS1, caps('zh-CN')), { budget: 'panel', data: feedS1.data }).issues.length === 0)

effects = invoke(panel, 'continue', scopeS1, undefined, 'zh-CN')
check('continue: returns insert + toast effects', Array.isArray(effects) && effects.length === 2 && effects[0].type === 'insert' && effects[1].type === 'toast')
const insertZh = effects?.[0]?.text ?? ''
check('continue: insert 1..2000 characters', insertZh.length >= 1 && Array.from(insertZh).length <= 2000)
check('continue: prompt includes the question, result and record id', insertZh.includes('为什么这里的停顿听起来很紧张') && insertZh.includes('张力保留到了下一拍') && insertZh.includes(l1.id))
check('continue: prompt asks for one hint without auto-sending', insertZh.includes('一个可观察的线索') && insertZh.includes('等我回应') && insertZh.includes('不要直接给完整答案'))
check('continue: toast <= 40 characters', Array.from(effects?.[1]?.text ?? '').length <= 40)
check('continue: no send/model/db effect types', effects.every((effect) => ['insert', 'toast'].includes(effect.type)))

effects = invoke(panel, 'copy', scopeS1, undefined, 'zh-CN')
check('copy: returns copy + toast', Array.isArray(effects) && effects[0].type === 'copy' && effects[1].type === 'toast' && effects[0].text.includes('张力保留到了下一拍') && effects[0].text.includes('属七和弦') && Array.from(effects[0].text).length <= 8000)

effects = invoke(panel, 'back', scopeS1, undefined, 'zh-CN')
check('back: clears detail and returns list view', effects.refresh === true && feedS1.data.detail === null && !JSON.stringify(panel.view(scopeS1, caps('zh-CN', V2_CAPS))).includes('返回列表'))
check('back: bindings resolve on list after back', checkView(panel.view(scopeS1, caps('zh-CN', V2_CAPS)), { budget: 'panel', data: feedS1.data }).issues.length === 0)
check('back: continue without a selection is a no-op', invoke(panel, 'continue', scopeS1, undefined, 'zh-CN') === undefined)

const feedEn = subscribe(panel, scopeS1, 'en-US')
const viewEn = panel.view(scopeS1, caps('en-US', V2_CAPS))
const reportEn = checkView(viewEn, { budget: 'panel', data: feedEn.data })
check('en: list labels and data follow requested locale', JSON.stringify(viewEn).includes('To revisit') && JSON.stringify(viewEn).includes('Search records') && feedEn.data.detail === null && feedEn.data.items.length === 3 && reportEn.issues.length === 0, reportEn.issues.join(' | '))
invoke(panel, 'open', scopeS1, { id: l1.id, kind: 'line' }, 'en-US')
check('en: detail data follows locale', feedEn.data.detail?.result.includes('张力保留') && feedEn.data.detail?.statusLine.includes('Explained'))
const enInsert = invoke(panel, 'continue', scopeS1, undefined, 'en-US')?.[0]?.text ?? ''
check('en: continue prompt is English', enInsert.includes('[Inquiry · Continue learning]') && enInsert.includes('one observable hint') && enInsert.includes('张力保留到了下一拍'))
check('en: zh feed remains Chinese after publish', feedS1.data.detail?.result.includes('张力保留') && feedS1.data.footer.includes('共') || feedS1.data.footer.includes('条'))
invoke(panel, 'back', scopeS1, undefined, 'en-US')

invoke(panel, 'mode', scopeS1, { value: 'pending' }, 'zh-CN')
const q2Item = feedS1.data.items.find((item) => item.action.args.id === q2.id)
check('question: unanswered question appears as question entry', q2Item !== undefined && q2Item.action.args.kind === 'question')
effects = invoke(panel, 'open', scopeS1, q2Item.action.args, 'zh-CN')
check('question: opens question detail', effects.refresh === true && feedS1.data.detail?.question.includes('换掉低音还会这样吗') && feedS1.data.detail?.kind === 'question')
const q2Insert = invoke(panel, 'continue', scopeS1, undefined, 'zh-CN')?.[0]?.text ?? ''
check('question: continue prompt handles missing result', q2Insert.includes('还没有记录结果') && q2Insert.includes(q2.id))
check('question: missing record is reported as toast, not thrown', invoke(panel, 'open', scopeS1, { id: 'no-such-record', kind: 'line' }, 'zh-CN')?.toast === '记录不存在')
check('question: pure continuationPrompt handles empty entry', typeof continuationPrompt({}, 'en') === 'string' && continuationPrompt({}, 'zh').includes('还没有记录结果'))
invoke(panel, 'back', scopeS1, undefined, 'zh-CN')

const feedFeatures = subscribe(panel, scopeAll, 'zh-CN')
const feedFeaturesEn = subscribe(panel, scopeAll, 'en-US')
const featuresView = panel.view(scopeAll, caps('zh-CN', V2_CAPS))
const reportFeatures = checkView(featuresView, { budget: 'panel', data: feedFeatures.data })
check('features: default scope is all chats', feedFeatures.data.scope === 'all' && feedFeatures.data.hasSession === false && feedFeatures.data.counts.pending === 3 && feedFeatures.data.items.length === 3)
check('features: no scope options without sessionId', !hasNodeId(featuresView, 'options', 'scope') && hasNodeId(featuresView, 'options', 'mode'))
check('features: view valid', reportFeatures.issues.length === 0, reportFeatures.issues.join(' | '))
check('features: scope action is ignored without sessionId', invoke(panel, 'scope', scopeAll, { value: 'session' }) === undefined)

const feedS2 = subscribe(panel, { sessionId: 's2' }, 'zh-CN')
check('scope isolation: s2 has its own pending state', feedS2.data.mode === 'pending' && feedS2.data.scope === 'session' && feedS2.data.counts.pending === 1 && feedS2.data.counts.lines === 1 && feedS2.data.counts.unanswered === 1 && feedS2.data.items.length === 1)
invoke(panel, 'mode', { sessionId: 's2' }, { value: 'recent' }, 'zh-CN')
check('scope isolation: changing s2 mode does not change s1 or features', feedS2.data.mode === 'recent' && feedS2.data.items.length === 2 && feedS1.data.mode === 'pending' && feedFeatures.data.mode === 'pending')

check('strip: zh pending count text', strip(scopeS1, (value) => { feedS1.stripZh = value }, { protocol: 1, locale: 'zh-CN' }) && feedS1.stripZh?.text === '问学 · 待继续 2' && feedS1.stripZh.icon === 'school')
strip(scopeS1, (value) => { feedS1.stripEn = value }, { protocol: 1, locale: 'en-US' })
check('strip: en pending count text', feedS1.stripEn?.text === 'Inquiry · 2 to revisit')
strip(scopeAll, (value) => { feedS1.stripAll = value }, { protocol: 1, locale: 'en-US' })
check('strip: all-scope count for features', feedS1.stripAll?.text === 'Inquiry · 3 to revisit')
strip({ sessionId: 's2' }, (value) => { feedS1.stripS2 = value }, { protocol: 1, locale: 'zh-CN' })
check('strip: s2 covers all-recent state independently', feedS1.stripS2?.text === '问学 · 待继续 1')
const cleanupStrip = strip(scopeS1, () => {}, { protocol: 1, locale: 'zh-CN' })
check('strip: data function returns cleanup', typeof cleanupStrip === 'function')
cleanupStrip?.()

for (const client of clients) client.cleanup()
host.dispose()
{
  const probe = openMemory({ homeDir: home })
  const afterRows = probe.stats().rows
  const afterLines = Object.fromEntries([l1, lRej, l3].map((line) => [line.id, probe.read('line', line.id).status]))
  check('read-only: table row counts unchanged', JSON.stringify(afterRows) === JSON.stringify(baseline.rows))
  check('read-only: line statuses unchanged', JSON.stringify(afterLines) === JSON.stringify(baseline.lines))
  probe.close()
}

limits({check,root,makeHost,invoke,subscribe})
feedbackTests({home,l1,lRej,invoke,subscribe,check})
try { rmSync(root, { recursive: true, force: true }) } catch { /* ignore */ }
done()
