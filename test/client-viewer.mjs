import { flush, mountSlot, isElement, walk, textOf, has, buttonByText, clickButton, pendingCall } from './client-runtime.mjs'
export async function checkViewer(check) {
// ---------------------------------------------------------------------------
// Learning view semantics
// ---------------------------------------------------------------------------

const NOW = 1790000000000
const COUNTS = { sessions: 1, lines: 1, questions: 1, questionEvents: 1, chains: 0, unanswered: 0, grounds: 2, openQuestions: 0, openItems: 1, confirmed: 0, rejected: 0 }
function baseEntry(extra = {}) {
  return {
    id: 'l1', at: NOW, date: '2026-12-21', time: '21:00', sessionTopic: '数学分析',
    object: '线段树', question: '4n 是怎么来的？', result: '安全上界', status: 'proposed',
    questionId: 'q1', sourceKind: 'reconstructed', pending: true, pendingReasons: ['open-text'], ...extra,
  }
}
const ARG_FIELDS = {
  connection: '连接只在论证档出现',
  grounds: [
    { id: 'g1', kind: 'premise', content: '根据只在论证档出现', source: '来源只在论证档出现', status: 'active' },
    { id: 'g2', kind: 'derivation', content: '失效根据只在论证档出现', source: '旧来源只在论证档出现', status: 'superseded' },
  ],
  open: '未决只在论证档出现',
  domains: ['数学'],
}
const GEN_FIELDS = {
  quote: '原话只在发生档出现', intent: '意向只在发生档出现', objectType: 'objectType只在发生档出现',
  messageId: 'msg-1', answerId: 'a1',
  links: [{ kind: 'refines', note: '关系只在发生档出现', toQuestion: '另一条问', toLine: 'l2' }],
}
const FULL_ENTRY = baseEntry({ ...ARG_FIELDS, ...GEN_FIELDS })
function viewerView(depth, entry, extra = {}) {
  return {
    axis: 'qa', depth, generatedAt: NOW,
    scope: { domain: '', sessionId: 'sess-1', setId: '', object: '', filter: '' },
    counts: COUNTS,
    groups: [{ key: 'g1', title: '21:00 · 数学分析', subtitle: '线段树', entries: [entry] }],
    entries: [entry], truncated: false, sets: [], sessions: [], ...extra,
  }
}

{
  const rt = mountSlot('dsh-inquiry-viewer', { sessionId: 'sess-1' })
  check('viewer: hidden before the gate answers', rt.tree === null)
  const gate = rt.fetchCalls[0]
  check('viewer: gate GET starts at qa/index/session', gate.method === 'GET' && gate.url.includes('/api/dsh-inquiry/view?sessionId=sess-1') && gate.url.includes('axis=qa') && gate.url.includes('depth=index') && gate.url.includes('scope=session') && gate.url.includes('k=120'))
  const indexView = viewerView('index', FULL_ENTRY, { sets: [{ id: 'set-1', name: '线段树', count: 2 }] })
  rt.resolve(gate, 200, { ok: true, inquiry: true, view: indexView }); await flush()
  check('viewer: gate shows the entry button with its line count', has(rt.tree, '学习视图 · 1'))
  clickButton(rt, '学习视图 · 1')
  let call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: opening the panel refetches the current view', !!call)
  rt.resolve(call, 200, { ok: true, view: indexView }); await flush()
  check('viewer: open panel offers four axes and four depths', ['时间', '问答', '追问', '主题', '地图', '索引', '论证', '发生'].every((label) => has(rt.tree, label)))
  check('viewer: temporary filters are visibly separate from perspective', has(rt.tree, '视角') && has(rt.tree, '临时筛选') && has(rt.tree, '待继续'))
  check('viewer: shows sets and count footer', has(rt.tree, '问题集') && has(rt.tree, '线段树 · 2') && has(rt.tree, '未答 0'))
  check('viewer: index shows question/result/object/status/source', has(rt.tree, '4n 是怎么来的？') && has(rt.tree, '结果：安全上界') && has(rt.tree, '对象：线段树') && has(rt.tree, '待确认') && has(rt.tree, '来源：从陈述重构'))
  check('viewer: index does not render argument or genesis fields', !has(rt.tree, '连接只在论证档出现') && !has(rt.tree, '根据只在论证档出现') && !has(rt.tree, '原话只在发生档出现'))

  clickButton(rt, '论证')
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: switching depth requests depth=argument', call && call.url.includes('depth=argument'))
  check('viewer: old depth data is hidden while the new model loads', !has(rt.tree, '4n 是怎么来的') && has(rt.tree, '载入中'))
  rt.resolve(call, 200, { ok: true, view: viewerView('argument', FULL_ENTRY) }); await flush()
  check('viewer: argument shows connection, result, open and grounds', has(rt.tree, '连接只在论证档出现') && has(rt.tree, '根据只在论证档出现') && has(rt.tree, '结果：安全上界') && has(rt.tree, '未决只在论证档出现'))
  check('viewer: grounds carry source and an invalidation warning', has(rt.tree, '来源只在论证档出现') && has(rt.tree, '旧来源只在论证档出现') && has(rt.tree, '已失效') && has(rt.tree, '已被取代') && has(rt.tree, '失效根据只在论证档出现'))
  check('viewer: argument does not show genesis-only fields', !has(rt.tree, '原话只在发生档出现') && !has(rt.tree, '关系只在发生档出现'))

  clickButton(rt, '发生')
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: switching depth requests depth=genesis', call && call.url.includes('depth=genesis'))
  rt.resolve(call, 200, { ok: true, view: viewerView('genesis', FULL_ENTRY) }); await flush()
  check('viewer: genesis shows quote, intent, objectType, links and domains', ['原话只在发生档出现', '意向只在发生档出现', 'objectType只在发生档出现', '关系只在发生档出现', '另一条问', '数学'].every((text) => has(rt.tree, text)))
  check('viewer: genesis keeps the argument fields', has(rt.tree, '连接只在论证档出现') && has(rt.tree, '根据只在论证档出现'))

  rt.emit('dsh-inquiry:refresh', {})
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: dsh-inquiry:refresh refetches the open view', !!call)
  rt.resolve(call, 200, { ok: true, view: viewerView('genesis', FULL_ENTRY, { counts: { ...COUNTS, lines: 2 } }) }); await flush()
  rt.emit('dsh-inquiry:refresh', {})
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/view'), 500, { ok: false, error: 'boom' }); await flush()
  check('viewer: a failed read shows an error, a retry, and no old data', has(rt.tree, '读取学习视图失败') && has(rt.tree, '重试') && !has(rt.tree, '原话只在发生档出现'))
  clickButton(rt, '重试')
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: 重试 refetches', !!call)
  rt.resolve(call, 200, { ok: true, view: viewerView('genesis', FULL_ENTRY) }); await flush()
  check('viewer: the retry restores the content', has(rt.tree, '原话只在发生档出现') && !has(rt.tree, '读取学习视图失败'))

  rt.emit('keydown', { key: 'Escape' })
  check('viewer: Escape closes the dialog', !walk(rt.tree).some((node) => node.props.role === 'dialog') && has(rt.tree, '学习视图'))

  rt.emit('dsh-inquiry:refresh', {})
  const oldSessionCall = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  rt.update({ sessionId: 'sess-2' })
  check('viewer: a session switch drops the old view before data arrives', rt.tree === null)
  const newGate = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: the new session is requested with a fresh qa/index/session view', newGate && newGate.url.includes('sessionId=sess-2') && newGate.url.includes('axis=qa') && newGate.url.includes('depth=index') && newGate.url.includes('scope=session') && !newGate.url.includes('filter=pending') && !newGate.url.includes('object='))
  rt.resolve(newGate, 200, { ok: true, view: viewerView('index', baseEntry({ question: '新会话的问题' }), { scope: { domain: '', sessionId: 'sess-2', setId: '', object: '', filter: '' } }) }); await flush()
  check('viewer: the new session shows its own view', has(rt.tree, '学习视图 · 1') && !has(rt.tree, '4n 是怎么来的'))
  rt.resolve(oldSessionCall, 200, { ok: true, view: viewerView('index', baseEntry({ question: '旧会话的问题' })) }); await flush()
  check('viewer: a late answer from the old session is ignored', !has(rt.tree, '旧会话的问题') && has(rt.tree, '学习视图 · 1'))
}

{
  const rt = mountSlot('dsh-inquiry-viewer', { sessionId: 'plain-session' })
  rt.resolve(rt.fetchCalls[0], 404, { ok: false, error: '不是问学会话' }); await flush()
  check('viewer: hides outside inquiry sessions', rt.tree === null)
}

{
  const rt = mountSlot('dsh-inquiry-viewer', { sessionId: 'flaky-session' })
  rt.resolve(rt.fetchCalls[0], 500, { ok: false, error: 'boom' }); await flush()
  check('viewer: a failed gate leaves a visible retry entry', rt.tree !== null && has(rt.tree, '读取失败') && has(rt.tree, '重试'))
  clickButton(rt, '学习视图 · 读取失败，点此重试')
  const retry = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: opening the failed gate retries the read', !!retry && has(rt.tree, '载入中'))
  rt.resolve(retry, 200, { ok: true, view: viewerView('index', baseEntry()) }); await flush()
  check('viewer: the gate retry recovers into the normal dialog', has(rt.tree, '4n 是怎么来的') && has(rt.tree, '临时筛选'))
}

{
  const rt = mountSlot('dsh-inquiry-viewer', { sessionId: 'sess-1' })
  const indexView = viewerView('index', baseEntry())
  rt.resolve(rt.fetchCalls[0], 200, { ok: true, view: indexView }); await flush()
  clickButton(rt, '学习视图 · 1')
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/view'), 200, { ok: true, view: indexView }); await flush()

  clickButton(rt, '待继续')
  let call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: 待继续 passes filter=pending without changing the perspective', call && call.url.includes('filter=pending') && call.url.includes('axis=qa') && call.url.includes('depth=index'))
  check('viewer: a filter change hides the previous result while loading', has(rt.tree, '载入中') && !has(rt.tree, '4n 是怎么来的'))
  rt.resolve(call, 200, { ok: true, view: viewerView('index', baseEntry({ id: 'p1', question: '待继续的问题', pendingReasons: ['rejected'] })) }); await flush()
  check('viewer: the pending filter renders and has a removable chip', has(rt.tree, '待继续的问题') && has(rt.tree, '待继续 ×') && !!walk(rt.tree).find((node) => node.props['aria-label'] === '清除待继续筛选'))
  clickButton(rt, '清除待继续筛选')
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: clearing 待继续 drops filter from the URL', call && !call.url.includes('filter=pending'))
  rt.resolve(call, 200, { ok: true, view: indexView }); await flush()
  check('viewer: the pending filter is undone', !has(rt.tree, '待继续的问题') && has(rt.tree, '4n 是怎么来的'))

  const objectButton = walk(rt.tree).find((node) => node.type === 'button' && textOf(node).trim() === '对象：线段树')
  check('viewer: object names are clickable', !!objectButton)
  objectButton.props.onClick({})
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: clicking an object passes object=... in the URL', call && call.url.includes('object=' + encodeURIComponent('线段树')))
  rt.resolve(call, 200, { ok: true, view: viewerView('index', baseEntry({ question: '只聚焦线段树的问题' })) }); await flush()
  check('viewer: object focus renders and can be revoked', has(rt.tree, '只聚焦线段树的问题') && has(rt.tree, '对象：线段树 ×') && !!walk(rt.tree).find((node) => node.props['aria-label'] === '清除对象筛选'))
  clickButton(rt, '清除对象筛选')
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: revoking the object focus drops object from the URL', call && !call.url.includes('object='))
  rt.resolve(call, 200, { ok: true, view: indexView }); await flush()

  clickButton(rt, '追问')
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: switching axis requests axis=followup', call && call.url.includes('axis=followup'))
  const fEntries = [
    { id: 'q1', kind: 'question', level: 0, question: '根问题', object: '对象甲', result: '根结果', status: 'confirmed', sourceKind: 'he_asked', time: '21:01', date: '2026-12-21' },
    { id: 'q2', kind: 'question', level: 1, question: '追问的问题', object: '对象甲', result: '', status: 'unanswered', sourceKind: 'reconstructed', needsReview: true, time: '21:02', date: '2026-12-21' },
    { id: 'q3', kind: 'question', level: 1, question: '未知来源的问题', object: '对象甲', result: '未知来源的结果', status: 'open', sourceKind: 'unknown', time: '21:03', date: '2026-12-21', alternatives: [
      { id: 'alt-1', kind: 'question', level: 1, question: '同一疑问的另一条线', result: '另一条结果', status: 'open', object: '对象甲' },
    ] },
    { id: 'q4', kind: 'question', level: 0, question: '孤问', object: '', result: '', status: 'unanswered', sourceKind: 'unknown', time: '21:04', date: '2026-12-21' },
    { id: 'q5', kind: 'question', level: 0, question: '没标追问的问题', object: '', result: '', status: 'open', sourceKind: 'he_asked', time: '21:05', date: '2026-12-21' },
  ]
  const followupView = {
    axis: 'followup', depth: 'index', generatedAt: NOW, sets: [], counts: { ...COUNTS, lines: 3, questionEvents: 5, unanswered: 2, chains: 3, grounds: 0, confirmed: 1 },
    groups: [
      { key: 'q1', title: '根问题', subtitle: '3 问｜追问边歧义：候选 2 问', ambiguous: true, entries: fEntries.slice(0, 3) },
      { key: 'q4', title: '孤问', subtitle: '追问边未接上', entries: [fEntries[3]] },
      { key: 'q5', title: '没标追问的问题', subtitle: '未标追问', entries: [fEntries[4]] },
    ],
    entries: fEntries, truncated: true,
  }
  rt.resolve(call, 200, { ok: true, view: followupView }); await flush()
  check('viewer: follow-up group subtitles (including ambiguity) are shown', has(rt.tree, '3 问｜追问边歧义：候选 2 问') && has(rt.tree, '追问边未接上') && has(rt.tree, '未标追问'))
  check('viewer: reconstructed and unknown source kinds are labelled', has(rt.tree, '来源：从陈述重构') && has(rt.tree, '来源：未标') && walk(rt.tree).some(el=>el.props['data-source-kind']==='reconstructed') && walk(rt.tree).some(el=>el.props['data-source-kind']==='unknown') && has(rt.tree, '待复核'))
  check('viewer: unanswered questions are shown as 未答', has(rt.tree, '未答：') && has(rt.tree, '追问 · 第 2 层'))
  check('viewer: alternatives list the other lines for a question', has(rt.tree, '其它线 · 1') && has(rt.tree, '同一疑问的另一条线') && has(rt.tree, '另一条结果'))
  check('viewer: index depth still hides argument fields for follow-ups', !has(rt.tree, '连接只在论证档出现'))
  check('viewer: truncation is announced with the shown count', has(rt.tree, '已截断') && has(rt.tree, '只显示了前 5 条'))

  clickButton(rt, '地图')
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('viewer: the map depth requests depth=map', call && call.url.includes('depth=map'))
  const mapView = {
    axis: 'followup', depth: 'map', generatedAt: NOW, sets: [], counts: COUNTS, entries: [], truncated: false,
    groups: [{ key: '数学', title: '数学', label: '数学', count: 3, unanswered: 2, answerOnly: 1, sessions: 1, objects: ['线段树', '图'] }],
    sessions: [{ id: 'sess-1', topic: '数学分析', lines: 3, lastAt: NOW }],
  }
  rt.resolve(call, 200, { ok: true, view: mapView }); await flush()
  check('viewer: the map shows domain aggregation and sessions', has(rt.tree, '3 条线 · 未答 2 · 仅回答 1 · 1 个会话') && has(rt.tree, '线段树') && has(rt.tree, '数学分析'))
  clickButton(rt, '索引')
  check('viewer: leaving map for index shows loading instead of crashing on the old shape', has(rt.tree, '载入中'))
  rt.resolve(pendingCall(rt, 'GET', '/api/dsh-inquiry/view'), 200, { ok: true, view: followupView }); await flush()
  check('viewer: returning from map to index renders the follow-up model again', has(rt.tree, '根问题') && has(rt.tree, '已截断'))
}

}
