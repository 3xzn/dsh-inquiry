import { flush, mountSlot, walk, textOf, has, clickButton, pendingCall } from './client-runtime.mjs'

export const inputByLabel = (tree, label) => walk(tree).find((node) => node.type === 'input' && node.props['aria-label'] === label)
export const optionButtons = (tree) => walk(tree).filter((node) => node.type === 'button' && node.props.role === 'option')
const chipRemovers = (tree) => walk(tree).filter((node) => node.type === 'button'
  && typeof node.props['aria-label'] === 'string' && node.props['aria-label'].startsWith('移除标签 '))

export function focusField(rt, label) {
  const input = inputByLabel(rt.tree, label)
  if (!input) throw new Error('input not found: ' + label)
  input.props.onFocus({ target: input, currentTarget: input })
}

export function fillField(rt, label, value) {
  const input = inputByLabel(rt.tree, label)
  if (!input) throw new Error('input not found: ' + label)
  input.props.onChange({ target: { value }, currentTarget: input, preventDefault() {} })
}

export function clickOption(rt, text) {
  const option = optionButtons(rt.tree).find((node) => textOf(node).includes(text))
  if (!option) throw new Error('option not found: ' + text + ' in ' + optionButtons(rt.tree).map(textOf).join('|'))
  option.props.onClick({ target: option, currentTarget: option, preventDefault() {} })
}

export function chooseScope(rt, text) {
  focusField(rt, '会话范围')
  clickOption(rt, text)
}

const NOW = 1790000000000
const COUNTS = { sessions: 1, lines: 1, questions: 1, questionEvents: 1, chains: 0, unanswered: 0, grounds: 0, openQuestions: 0, openItems: 0, confirmed: 0, rejected: 0 }
function pickerEntry(extra = {}) {
  return {
    id: 'l1', at: NOW, date: '2026-12-21', time: '21:00', sessionTopic: '音乐理论',
    object: '线段树', question: '4n 是怎么来的？', result: '安全上界', status: 'proposed',
    questionId: 'q1', sourceKind: 'he_asked', pending: false, pendingReasons: [], ...extra,
  }
}
function pickerView(entry) {
  return {
    axis: 'topic', depth: 'index', generatedAt: NOW,
    scope: { domain: '', sessionId: '', setId: '', object: '', filter: '' },
    counts: COUNTS,
    groups: [{ key: 'g1', title: '音乐理论', entries: [entry] }],
    entries: [entry], truncated: false, sets: [], sessions: [],
  }
}

export async function checkPickers(check) {
  const rt = mountSlot('dsh-inquiry-viewer', {})
  const sessionOptions = [
    { id: 'sess-1', topic: '数学分析', lastAt: NOW },
    { id: 'sess-2', topic: '音乐理论', lastAt: NOW },
    { id: 'sess-3', topic: '符号学', lastAt: NOW },
  ]
  const domainOptions = ['数学', '哲学', '声学', '音乐', '音乐学']
  rt.resolve(rt.fetchCalls[0], 200, { ok: true, sessionOptions, domains: domainOptions, view: pickerView(pickerEntry()) }); await flush()

  focusField(rt, '会话范围')
  check('picker: focusing scope opens all sessions and the all-sessions option',
    optionButtons(rt.tree).length === 4 && optionButtons(rt.tree).some((node) => textOf(node).includes('全部会话')))
  fillField(rt, '会话范围', '不存在')
  check('picker: scope search with no match explains the empty state',
    optionButtons(rt.tree).length === 0 && has(rt.tree, '没有匹配会话'))
  fillField(rt, '会话范围', '音乐')
  check('picker: scope search narrows sessions to matching topics',
    optionButtons(rt.tree).length === 1 && textOf(optionButtons(rt.tree)[0]).includes('音乐理论'))
  inputByLabel(rt.tree, '会话范围').props.onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault() {} })
  let call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('picker: Enter selects the active scope match',
    call && call.url.includes('sessionId=sess-2') && call.url.includes('scope=session'))
  check('picker: closed scope input shows the selected label',
    inputByLabel(rt.tree, '会话范围').props.value.includes('音乐理论') && optionButtons(rt.tree).length === 0)
  rt.resolve(call, 200, { ok: true, sessionOptions, domains: domainOptions, view: pickerView(pickerEntry()) }); await flush()

  focusField(rt, '领域标签')
  check('picker: focusing tags opens every tag and shows the search placeholder',
    optionButtons(rt.tree).length === 5 && inputByLabel(rt.tree, '领域标签').props.placeholder === '搜索标签…')
  fillField(rt, '领域标签', '不存在')
  check('picker: tag search with no match explains the empty state',
    optionButtons(rt.tree).length === 0 && has(rt.tree, '没有匹配标签'))
  fillField(rt, '领域标签', '音')
  check('picker: tag search filters the option list',
    optionButtons(rt.tree).map(textOf).join('|').includes('音乐学')
      && optionButtons(rt.tree).map(textOf).join('|').includes('音乐')
      && !optionButtons(rt.tree).map(textOf).join('|').includes('哲学'))
  clickOption(rt, '音乐学')
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('picker: adding the first tag sends it and keeps the picker open',
    call && call.url.includes('domain=' + encodeURIComponent('音乐学'))
      && inputByLabel(rt.tree, '领域标签') !== undefined
      && chipRemovers(rt.tree).length === 1
      && chipRemovers(rt.tree)[0].props['aria-label'] === '移除标签 音乐学'
      && inputByLabel(rt.tree, '领域标签').props.value === '')
  rt.resolve(call, 200, { ok: true, sessionOptions, domains: domainOptions, view: pickerView(pickerEntry()) }); await flush()

  const alreadySelected = optionButtons(rt.tree).find((node) => textOf(node).includes('音乐学'))
  check('picker: a selected tag is marked and cannot be chosen again',
    alreadySelected.props['aria-selected'] === 'true' && alreadySelected.props.disabled === true)
  alreadySelected.props.onClick({})
  check('picker: clicking a selected tag does not add a duplicate or send a request',
    chipRemovers(rt.tree).length === 1 && !pendingCall(rt, 'GET', '/api/dsh-inquiry/view'))

  fillField(rt, '领域标签', '声')
  clickOption(rt, '声学')
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  const domainParams = call ? call.url.split('&').filter((part) => part.startsWith('domain=')) : []
  check('picker: adding a second tag sends both tags as repeated domain parameters',
    domainParams.length === 2 && domainParams.includes('domain=' + encodeURIComponent('音乐学')) && domainParams.includes('domain=' + encodeURIComponent('声学')))
  check('picker: both selected tags stay as distinct removable chips',
    chipRemovers(rt.tree).map((node) => node.props['aria-label']).sort().join('|') === ['移除标签 声学', '移除标签 音乐学'].sort().join('|'))
  rt.resolve(call, 200, { ok: true, sessionOptions, domains: domainOptions, view: pickerView(pickerEntry()) }); await flush()

  clickButton(rt, '移除标签 音乐学')
  call = pendingCall(rt, 'GET', '/api/dsh-inquiry/view')
  check('picker: removing one chip drops only its tag',
    call && call.url.includes('domain=' + encodeURIComponent('声学')) && !call.url.includes('domain=' + encodeURIComponent('音乐学'))
      && chipRemovers(rt.tree).length === 1)
  rt.resolve(call, 200, { ok: true, sessionOptions, domains: domainOptions, view: pickerView(pickerEntry()) }); await flush()
  inputByLabel(rt.tree, '领域标签').props.onKeyDown({ key: 'Escape', nativeEvent: {}, preventDefault() {} })
  check('picker: Escape closes the tag list without changing the selected tag', optionButtons(rt.tree).length === 0 && chipRemovers(rt.tree).length === 1)
}
