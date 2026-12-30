/**
 * dsh-inquiry / client.js — 客户端半边：把问学的任务轮（轮末反思、闲置整理）折成一条状态行。
 *
 * 为什么是 DOM 层：会话流只按 ChatNodeKind 暴露插槽，插件任务轮不是一种 kind；替换 context 那一种
 * 会把所有插件的通知行一起盖掉。所以照 meow-memory 的做法，按任务轮的节点类型与结尾一行认轮、按
 * data-chat-turn 归组、用一个属性选择器隐藏，点开才看正文。宿主的标记（2026-12-05 读 dsh-client-ui-chat
 * 源码并在 0.2.2-rc.5 上核对）：
 *
 *   流容器   div[data-chat-flow]（ChatView 的 column，父级是 [data-conversation-scroll]；
 *            0.5.6 找的 [data-slot="conversation.chat.flow"] 在真机上不存在，所以折叠从未运行）
 *   每一行   div[data-chat-turn="N"][data-chat-flow-key][data-chat-flow-kind]
 *   任务轮   起点是 [data-chat-flow-kind="turn-trigger"]。agent.followup 的消息会被宿主建成
 *            turn-trigger，不是 context；context 才有 [data-context-summary]。
 *   认轮依据 同一轮里没有 user/steering 行，且有一个 assistant-step 行以「问学反思：」或
 *            「问学整理：」开头（0.5.7 起；旧版「已补记 / 整理：」仍兼容，只有问学用；
 *            「无需记忆 / 无需整理」必须带前缀，否则会误折 meow-memory 的无操作反思）。
 *
 * 失败时闭上嘴：认不出轮就什么都不做，绝不误折别的消息。模型侧的文本不受影响。
 *
 * 自检：test/fold-fixture.html 用宿主同样的标记在浏览器里跑 createFold。
 */

(function () {
  'use strict'

  // DSH reflects its active locale on <html lang>, including live preference changes.
  function language() {
    var lang = typeof document !== 'undefined' && document.documentElement && document.documentElement.lang
    if (!lang && typeof navigator !== 'undefined') lang = navigator.language
    return !lang || /^zh\b/i.test(lang) ? 'zh' : 'en'
  }
  function tr(zh, en) { return language() === 'en' ? en : zh }
  function countText(n, zh, en) {
    return n + tr(zh, ' ' + en + (n === 1 ? '' : 's'))
  }
  function subscribeLanguage(update) {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined' || !document.documentElement) return function () {}
    var observer = new MutationObserver(update)
    observer.observe(document.documentElement, {attributes:true, attributeFilter:['lang']})
    return function () { observer.disconnect() }
  }
  function useLanguage() {
    return ReactRef.useSyncExternalStore ? ReactRef.useSyncExternalStore(subscribeLanguage, language) : language()
  }

  var FOLD_ATTR = 'data-dsh-inquiry-folded'
  var BAR_ATTR = 'data-dsh-inquiry-bar'
  // 客户端 bundle 的 React 只在 factory 里 require 得到；动作栏组件定义在工厂外，
  // 直接写 React.createElement 会 ReferenceError（0.6.2 真机上动作栏整个崩掉的原因）。
  var ReactRef = null
  // 问学自己的宿主在共享基座里提供 MarkdownText；旧宿主没有它时退回纯文本。
  var MarkdownRef = null
  var ORIGINAL_MARKDOWN_LABELS = {
    zh: {
      code: {
        copyLabel: '复制',
        copiedLabel: '已复制',
        toolbarLabels: { codeLabel: '代码', wrapLabel: '自动换行', unwrapLabel: '取消自动换行' },
      },
      footnotes: '脚注',
    },
    en: {
      code: {
        copyLabel: 'Copy',
        copiedLabel: 'Copied',
        toolbarLabels: { codeLabel: 'Code', wrapLabel: 'Wrap lines', unwrapLabel: 'Unwrap lines' },
      },
      footnotes: 'Footnotes',
    },
  }
  function originalMarkdownLabels() {
    return ORIGINAL_MARKDOWN_LABELS[language()] || ORIGINAL_MARKDOWN_LABELS.zh
  }
  var STYLE_ID = 'dsh-inquiry-fold-css'
  var TASK_REPLY_RE = /(?:^|\n)\s*(?:问学(反思|整理)[：:]|Inquiry (reflection|review):)/
  // 0.5.6 及以前的问学回复没有前缀；`已补记`/`整理：` 只有问学用，保留兼容。
  // `无需记忆`/`无需整理` 不在此列：meow-memory 的无操作反思也回「无需记忆」。
  var LEGACY_REPLY_RE = /(?:^|\n)\s*(已补记|整理[：:])/
  function LABEL_REFLECT() { return tr('问学 · 学习反思（轮末）', "Inquiry · End-of-turn reflection") }
  function LABEL_DREAM() { return tr('问学 · 学习记忆整理（闲置）', "Inquiry · Idle memory review") }

  var CSS = [
    '[' + FOLD_ATTR + '="true"] { display: none !important; }',
    '[' + BAR_ATTR + '] { margin: 6px 0; }',
    '[' + BAR_ATTR + '] > button {',
    '  display: flex; align-items: center; gap: 8px; width: 100%;',
    '  padding: 5px 12px; font: inherit; font-size: 12px; line-height: 1.6;',
    '  text-align: left; cursor: pointer;',
    '  color: var(--dsw-alias-label-secondary, rgba(127,127,127,.9));',
    '  background: rgba(127,127,127,.06);',
    '  border: 1px solid rgba(127,127,127,.14); border-radius: 999px;',
    '}',
    '[' + BAR_ATTR + '] > button:hover { background: rgba(127,127,127,.1); }',
    '[' + BAR_ATTR + '] > button:focus-visible { outline: 2px solid var(--dsw-alias-border-active, #2f6fed); outline-offset: 2px; }',
    '[' + BAR_ATTR + '] > button::before { content: "›"; font-size: 14px; line-height: 1; opacity: .7; }',
    '[' + BAR_ATTR + '] > button[aria-expanded="true"]::before { content: "⌄"; }',
  ].join('\n')

  var styleRefs = 0
  function installStyle(doc) {
    var style = doc.getElementById(STYLE_ID)
    if (style === null) {
      style = doc.createElement('style')
      style.id = STYLE_ID
      style.textContent = CSS
      ;(doc.head || doc.documentElement).appendChild(style)
    }
    styleRefs++
    return function () {
      styleRefs = Math.max(0, styleRefs - 1)
      if (styleRefs > 0) return
      try { style.remove() } catch (error) { /* ignore */ }
    }
  }

  function rowsOf(flow) {
    var out = []
    // 不能只扫 flow.children：宿主把一次任务轮的助手回复放进 turn-process 分组，
    // 分组正文是嵌套的 div[data-chat-flow]（ChatGroupSeat.tsx:203），行在更深处。
    // 扫全部后代；分组根也带 data-chat-turn，会一起被折。
    var all = flow.querySelectorAll('[data-chat-turn]')
    for (var i = 0; i < all.length; i++) out.push(all[i])
    return out
  }

  /**
   * turn → { label }；只认问学自己的任务轮。
   * 任务轮 = 同一轮里没有 user/steering 行 + 有 turn-trigger 行 + 助手最后一行是固定输出。
   * 这样既不会把真实用户轮折掉，也不会把别的插件的 turn-trigger 折掉。
   */
  function taskTurns(flow) {
    var byTurn = {}
    var rows = rowsOf(flow)
    for (var i = 0; i < rows.length; i++) {
      var turn = rows[i].getAttribute('data-chat-turn')
      if (turn === null) continue
      if (!byTurn[turn]) byTurn[turn] = []
      byTurn[turn].push(rows[i])
    }
    var out = {}
    for (var key in byTurn) {
      if (!Object.prototype.hasOwnProperty.call(byTurn, key)) continue
      var own = byTurn[key]
      var hasHuman = false
      var hasTrigger = false
      var reply = ''
      for (var j = 0; j < own.length; j++) {
        var kind = own[j].getAttribute('data-chat-flow-kind')
        if (kind === 'user' || kind === 'steering') hasHuman = true
        if (kind === 'turn-trigger') hasTrigger = true
        if (kind === 'assistant-step') {
          var text = String(own[j].textContent || '')
          var hit = text.match(TASK_REPLY_RE)
          if (hit !== null) {
            reply = hit[1] || (hit[2] === 'review' ? '整理' : '反思')
          } else if (reply === '') {
            var legacy = text.match(LEGACY_REPLY_RE)
            if (legacy !== null) reply = legacy[1] === '已补记' ? '反思' : '整理'
          }
        }
      }
      if (hasHuman || !hasTrigger || reply === '') continue
      out[key] = { label: reply === '整理' ? LABEL_DREAM() : LABEL_REFLECT() }
    }
    return out
  }

  function barsOf(flow) {
    var out = []
    var all = flow.querySelectorAll('[' + BAR_ATTR + ']')
    for (var i = 0; i < all.length; i++) out.push(all[i])
    return out
  }

  function ensureBar(doc, flow, turn, firstRow, onToggle) {
    var bars = barsOf(flow)
    for (var i = 0; i < bars.length; i++) {
      if (bars[i].getAttribute(BAR_ATTR) === turn) return bars[i]
    }
    var wrap = doc.createElement('div')
    wrap.setAttribute(BAR_ATTR, turn)
    var button = doc.createElement('button')
    button.type = 'button'
    button.addEventListener('click', function () { onToggle(turn) })
    wrap.appendChild(button)
    if (firstRow.parentElement === null) return wrap
    firstRow.parentElement.insertBefore(wrap, firstRow)
    return wrap
  }

  /**
   * @param {Document} doc
   * @returns {() => void} 卸载：去掉状态行与被隐藏属性，不动消息本身
   */
  function createFold(doc) {
    var root = doc || (typeof document !== 'undefined' ? document : null)
    if (root === null) return function () {}
    var view = root.defaultView || {}
    var expanded = {}
    var disposed = false
    var lastTaskSig = null
    var frame = 0
    var cancelFrame = null
    var observer = null

    function flowOf() {
      var scoped = root.querySelector('[data-conversation-scroll] [data-chat-flow]')
      if (scoped !== null) return scoped
      var flow = root.querySelector('[data-chat-flow]')
      if (flow !== null) return flow
      // Older builds/tests only had the slot marker; keep it as a last resort.
      return root.querySelector('[data-slot="conversation.chat.flow"]')
    }

    function toggle(turn) {
      if (expanded[turn]) delete expanded[turn]
      else expanded[turn] = true
      apply()
    }

    function apply() {
      if (disposed) return
      var flow = flowOf()
      if (flow === null) return
      var turns = taskTurns(flow)
      // 任务轮结束往往意味着反思刚写完理解线：通知动作栏重新取一次。
      // 只在任务轮集合变化时发，不跟着每次 DOM 变动发。
      var sig = Object.keys(turns).sort().join(',')
      if (sig !== lastTaskSig) {
        lastTaskSig = sig
        if (sig !== '') {
          try {
            var EventCtor = view.Event || Event
            view.dispatchEvent(new EventCtor('dsh-inquiry:refresh'))
          } catch (error) { /* ignore */ }
        }
      }
      var bars = barsOf(flow)
      for (var i = 0; i < bars.length; i++) {
        var turnAttr = bars[i].getAttribute(BAR_ATTR)
        if (!Object.prototype.hasOwnProperty.call(turns, turnAttr)) bars[i].remove()
      }
      var rows = rowsOf(flow)
      for (var idx = 0; idx < rows.length; idx++) {
        if (!Object.prototype.hasOwnProperty.call(turns, rows[idx].getAttribute('data-chat-turn'))) rows[idx].removeAttribute(FOLD_ATTR)
      }
      for (var turn in turns) {
        if (!Object.prototype.hasOwnProperty.call(turns, turn)) continue
        var own = []
        for (var j = 0; j < rows.length; j++) {
          if (rows[j].getAttribute('data-chat-turn') === turn) own.push(rows[j])
        }
        if (own.length === 0) continue
        var bar = ensureBar(root, flow, turn, own[0], toggle)
        var button = bar.querySelector('button')
        var open = expanded[turn] === true
        for (var k = 0; k < own.length; k++) {
          if (open) own[k].removeAttribute(FOLD_ATTR)
          else own[k].setAttribute(FOLD_ATTR, 'true')
        }
        if (button !== null) {
          var text = turns[turn].label
          var label = open ? text + tr(' · 收起', " · Collapse") : text
          if (button.textContent !== label) button.textContent = label
          button.setAttribute('aria-expanded', open ? 'true' : 'false')
          button.title = open ? tr('收起这一轮', "Collapse this turn") : tr('展开这一轮的全文', "Show this turn in full")
        }
      }
    }

    function schedule() {
      if (disposed || frame !== 0) return
      function tick() {
        frame = 0
        cancelFrame = null
        try { apply() } catch (error) { console.warn(tr('[dsh-inquiry] 折叠失败（不改动消息）：', "[dsh-inquiry] Could not fold messages. No changes made."), error) }
      }
      // 页面不可见时 rAF 会被节流到几乎不跑，改用定时器
      var useRaf = root.hidden !== true && typeof view.requestAnimationFrame === 'function'
      if (useRaf) {
        var rafId = view.requestAnimationFrame(tick)
        frame = rafId
        cancelFrame = function () {
          try { view.cancelAnimationFrame(rafId) } catch (error) { /* ignore */ }
        }
      } else {
        var timerId = setTimeout(tick, 16)
        frame = timerId
        cancelFrame = function () { clearTimeout(timerId) }
      }
    }

    var disposeStyle = installStyle(root)
    var Observer = view.MutationObserver || (typeof MutationObserver !== 'undefined' ? MutationObserver : null)
    if (Observer !== null) {
      observer = new Observer(schedule)
      observer.observe(root.body || root.documentElement, { childList: true, subtree: true })
    }
    try { apply() } catch (error) { console.warn(tr('[dsh-inquiry] 首次折叠失败（不改动消息）：', "[dsh-inquiry] Initial fold failed. No changes made."), error) }

    return function () {
      disposed = true
      if (observer !== null) observer.disconnect()
      if (frame !== 0 && typeof cancelFrame === 'function') {
        try { cancelFrame() } catch (error) { /* ignore */ }
      }
      frame = 0
      cancelFrame = null
      var bars = root.querySelectorAll('[' + BAR_ATTR + ']')
      for (var i = 0; i < bars.length; i++) bars[i].remove()
      var folded = root.querySelectorAll('[' + FOLD_ATTR + ']')
      for (var j = 0; j < folded.length; j++) folded[j].removeAttribute(FOLD_ATTR)
      disposeStyle()
    }
  }


  function STATUS_TEXT() { return { proposed: tr('待确认', "Unconfirmed"), confirmed: tr('已理解', "Understood"), rejected: tr('不理解', "Not understood"), open: tr('未决', "Open"), unanswered: tr('未答', "Unanswered"), answerOnly: tr('已答，未建线', "Answer only"), superseded: tr('已取代', "Superseded") } }
  function SOURCE_TEXT() { return { he_asked: tr('本人提问', "Asked by you"), reconstructed: tr('从陈述重构', "Reconstructed"), unknown: tr('未标', "Unknown") } }
  function SOURCE_TITLE() { return {
    he_asked: tr('这个疑问是他自己提出的', "You asked this question directly"),
    reconstructed: tr('记录者从陈述里提炼的疑问，不是他亲口发问', "Inferred from a statement and awaiting your review"),
    unknown: tr('旧数据没有记录这个疑问的来源', "This older record has no source information"),
  } }
  function GROUND_STATUS_TEXT() { return { active: tr('有效', "Active"), refuted: tr('已被反驳', "Refuted"), superseded: tr('已被取代', "Superseded") } }
  function LINK_KIND_TEXT() { return { depends_on: tr('依赖', "Depends on"), contrasts_with: tr('对照', "Contrasts with"), refines: tr('细化', "Refines"), subsumes: tr('收编', "Subsumes"), other: tr('其它', "Other") } }
  function PENDING_REASON_TEXT() { return { unanswered: tr('未答', "Unanswered"), rejected: tr('不理解', "Not understood"), 'status-open': tr('未决', "Open"), 'open-text': tr('还有未决文本', "Open issues"), ground: tr('根据已失效', "Grounds need review") } }

  function statusClass(value) {
    var known = { proposed: 1, confirmed: 1, rejected: 1, open: 1, unanswered: 1, superseded: 1 }
    return Object.prototype.hasOwnProperty.call(known, value) ? value : 'other'
  }

  /** 一条根据：正文、来源、失效警告（refuted / superseded 都被当作失效）。动作栏与学习视图共用。 */
  function groundElement(React, ground, key) {
    var g = ground && typeof ground === 'object' ? ground : {}
    var status = g.status === undefined || g.status === null ? 'active' : String(g.status)
    var kind = g.kind === undefined || g.kind === null ? '' : String(g.kind)
    var content = g.content === undefined || g.content === null ? '' : String(g.content)
    var source = g.source === undefined || g.source === null ? '' : String(g.source)
    var contentKids = []
    if (kind !== '' && kind !== 'other') contentKids.push(React.createElement('span', { key: 'kind', className: 'dsh-inquiry-ground-kind' }, kind))
    contentKids.push(React.createElement('span', { key: 'text', className: 'dsh-inquiry-ground-content-text' }, content !== '' ? content : tr('（没有正文）', "(No text)")))
    var children = [
      React.createElement('div', { key: 'content', className: 'dsh-inquiry-ground-content' }, contentKids),
      React.createElement('div', { key: 'meta', className: 'dsh-inquiry-ground-meta' }, tr('来源：', "Source: ") + (source !== '' ? source : tr('未标', "Unknown"))),
    ]
    if (status !== '' && status !== 'active') {
      children.push(React.createElement('div', { key: 'warn', className: 'dsh-inquiry-ground-warning', role: 'note' },
        tr('⚠ 这条根据已失效（', "⚠ This ground is ") + (GROUND_STATUS_TEXT()[status] || status) + tr('），不再能支撑结论。', " and can no longer support the conclusion.")))
    }
    return React.createElement('li', { key: key, className: 'dsh-inquiry-ground', 'data-status': status }, children)
  }

  var ACTIONS_CSS = [
    '.dsh-inquiry-actions { display: inline-flex; align-items: center; flex-wrap: nowrap; gap: 4px; position: relative; }',
    '.dsh-inquiry-pill {',
    '  appearance: none; display: inline-flex; align-items: center; gap: 4px;',
    '  padding: 2px 9px; font: inherit; font-size: 12px; line-height: 1.7; white-space: nowrap;',
    '  color: var(--dsw-alias-label-secondary, rgba(127,127,127,.95));',
    '  background: transparent; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.22));',
    '  border-radius: 999px; cursor: pointer;',
    '}',
    '.dsh-inquiry-pill:hover:not(:disabled) { color: var(--dsw-alias-label-primary, inherit); background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); }',
    '.dsh-inquiry-pill.is-on { color: var(--dsw-alias-brand-primary, #11685c); border-color: currentColor; background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); font-weight: 600; }',
    '.dsh-inquiry-pill-detail { border-style: dashed; }',
    '.dsh-inquiry-pill:disabled { opacity: .45; cursor: default; }',
    '.dsh-inquiry-pill:focus-visible { outline: 2px solid var(--dsw-alias-border-active, #2f6fed); outline-offset: 2px; }',
    '.dsh-inquiry-failure { margin-left: 6px; font-size: 11px; color: var(--dsw-alias-label-danger, #b42318); }',
    '.dsh-inquiry-readfail { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 8px; font-size: 12px; color: var(--dsw-alias-label-danger, #b42318); }',
    '.dsh-inquiry-panel {',
    '  position: fixed; z-index: 130; box-sizing: border-box; width: 460px; max-width: calc(100vw - 16px); max-height: 68vh; overflow: auto;',
    '  padding: 12px 14px; border-radius: 12px;',
    '  color: var(--dsw-alias-label-primary, CanvasText);',
    '  background: var(--dsw-alias-bg-layer-1, Canvas);',
    '  border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.24));',
    '  box-shadow: 0 18px 48px rgba(0,0,0,.26);',
    '  font-size: 12.5px; line-height: 1.6;',
    '}',
    '.dsh-inquiry-actions.is-compact { flex: 0 0 38px; width: 38px; height: 28px; align-self:center; }',
    '.dsh-inquiry-actions.is-compact > button.dsh-inquiry-compact { display:inline-flex; align-items:center; justify-content:center; box-sizing:border-box; padding:0 !important; min-width:0 !important; min-height:0 !important; width:38px; height:28px; font:500 12px/1 sans-serif; touch-action:manipulation; }',
    '.dsh-inquiry-panel.is-compact { inset:auto; margin:0; overscroll-behavior:contain; text-align:left; white-space:normal; }',
    '.dsh-inquiry-panel.is-compact .dsh-inquiry-line-row { margin:0 0 8px; }',
    '.dsh-inquiry-panel.is-compact .dsh-inquiry-close { margin-inline-start:auto; }',
    '.dsh-inquiry-panel-title { font-size: 12.5px; font-weight: 650; color: var(--dsw-alias-label-primary, inherit); margin: 0 0 8px; }',
    '.dsh-inquiry-line { padding: 9px 0; border-top: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.15)); }',
    '.dsh-inquiry-line:first-child { border-top: 0; padding-top: 0; }',
    '.dsh-inquiry-q { font-size: 13px; font-weight: 550; line-height: 1.55; overflow-wrap: anywhere; }',
    '.dsh-inquiry-note { margin-top: 3px; font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary, inherit); overflow-wrap: anywhere; white-space: pre-wrap; }',
    '.dsh-inquiry-line-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }',
    '.dsh-inquiry-status { margin-left: auto; font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary, inherit)); }',
    '.dsh-inquiry-detail { margin-top: 8px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.15)); border-radius: 8px; background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.06)); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }',
    '.dsh-inquiry-detail-row + .dsh-inquiry-detail-row { margin-top: 4px; }',
    '.dsh-inquiry-detail-label { font-weight: 600; color: var(--dsw-alias-label-secondary, inherit); margin-right: 3px; }',
    '.dsh-inquiry-ground-list { list-style: none; margin: 4px 0 0; padding: 0; }',
    '.dsh-inquiry-ground { padding: 4px 0 4px 9px; border-left: 2px solid var(--dsw-alias-border-l2, rgba(127,127,127,.22)); font-size: 12px; line-height: 1.55; }',
    '.dsh-inquiry-ground + .dsh-inquiry-ground { margin-top: 3px; }',
    '.dsh-inquiry-ground-kind { display: inline-block; margin-right: 6px; padding: 0 5px; font-size: 10.5px; line-height: 1.7; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.22)); border-radius: 4px; color: var(--dsw-alias-label-secondary, inherit); }',
    '.dsh-inquiry-ground-meta { margin-top: 2px; font-size: 11px; color: var(--dsw-alias-label-secondary, inherit); overflow-wrap: anywhere; }',
    '.dsh-inquiry-ground-warning { margin-top: 3px; padding: 3px 7px; border-left: 3px solid #d97706; border-radius: 4px; background: rgba(217,119,6,.12); font-size: 11.5px; line-height: 1.55; }',
    // dsh-Go: full Web mode applies a 44px rule to buttons under [data-slot="main"], but web islands
    // and older hosts do not load that stylesheet. Keep taps usable on narrow layouts here too.
    '@media (pointer: coarse) {',
    '  .dsh-inquiry-pill { min-height: 40px; padding: 6px 12px; touch-action: manipulation; }',
    '  .dsh-inquiry-panel { max-width: calc(100vw - 12px); max-height: 76vh; padding: 12px; }',
    '}',
    '@media (max-width: 600px) {',
    '  .dsh-inquiry-panel .dsh-inquiry-pill { min-height: 42px; touch-action: manipulation; }',
    '  .dsh-inquiry-line-row { gap: 8px; }',
    '}',
  ].join('\n')

  var actionStyleRefs = 0
  function installActionsStyle(doc) {
    var id = 'dsh-inquiry-actions-css-3'
    var style = doc.getElementById(id)
    if (style === null) {
      style = doc.createElement('style')
      style.id = id
      style.textContent = ACTIONS_CSS
      ;(doc.head || doc.documentElement).appendChild(style)
    }
    actionStyleRefs++
    return function () {
      actionStyleRefs = Math.max(0, actionStyleRefs - 1)
      if (actionStyleRefs > 0) return
      try { style.remove() } catch (error) { /* ignore */ }
    }
  }

  function InquiryActions(props) {
    var locale = useLanguage()
    var React = ReactRef
    if (React === null) return null
    var sessionId = props && props.sessionId !== undefined && props.sessionId !== null ? String(props.sessionId) : ''
    var messageId = props && props.messageId !== undefined && props.messageId !== null ? String(props.messageId) : ''
    var rawKey = sessionId + '\u0001' + messageId

    var viewState = React.useState(null)
    var view = viewState[0]
    var setView = viewState[1]
    var knownState = React.useState('unknown')
    var known = knownState[0]
    var setKnown = knownState[1]
    var openState = React.useState(false)
    var open = openState[0]
    var setOpen = openState[1]
    var busyState = React.useState('')
    var busy = busyState[0]
    var setBusy = busyState[1]
    var failureState = React.useState('')
    var failure = failureState[0]
    var setFailure = failureState[1]
    var readFailureState = React.useState('')
    var readFailure = readFailureState[0]
    var setReadFailure = readFailureState[1]
    var tickState = React.useState(0)
    var tick = tickState[0]
    var setTick = tickState[1]
    var expandedState = React.useState({})
    var expanded = expandedState[0]
    var setExpanded = expandedState[1]
    var loadedKeyState = React.useState('')
    var loadedKey = loadedKeyState[0]
    var setLoadedKey = loadedKeyState[1]
    var posState = React.useState(null)
    var pos = posState[0]
    var setPos = posState[1]
    var prevKeyState = React.useState(rawKey)
    var prevKey = prevKeyState[0]
    var setPrevKey = prevKeyState[1]

    var media = React.useState(function () {
      return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(max-width: 760px), (pointer: coarse)') : null
    })[0]
    var compactState = React.useState(!!(media && media.matches))
    var compact = compactState[0]
    React.useEffect(function () {
      if (!media) return
      function update() { compactState[1](media.matches) }
      if (media.addEventListener) {
        media.addEventListener('change', update)
        return function () { media.removeEventListener('change', update) }
      }
    }, [])
    var wrapRef = React.useRef(null)
    var panelRef = React.useRef(null)
    var reqRef = React.useRef(0)
    var keyRef = React.useRef(rawKey)
    keyRef.current = rawKey
    var knownRef = React.useRef('unknown')
    knownRef.current = known

    // 会话或消息切换：同一组件实例里的旧状态不能跟到新消息上。
    if (prevKey !== rawKey) {
      setPrevKey(rawKey)
      setView(null)
      setKnown('unknown')
      setOpen(false)
      setBusy('')
      setFailure('')
      setReadFailure('')
      setExpanded({})
      setLoadedKey('')
      setPos(null)
    }

    React.useEffect(function () {
      function onRefresh(event) { if (event.detail && event.detail.messageId && event.detail.messageId !== messageId) return; setTick(function (value) { return value + 1 }) }
      window.addEventListener('dsh-inquiry:refresh', onRefresh)
      return function () { window.removeEventListener('dsh-inquiry:refresh', onRefresh) }
    }, [messageId])

    React.useEffect(function () {
      if (sessionId === '' || messageId === '') {
        setView(null)
        setLoadedKey('')
        setKnown('unknown')
        setReadFailure('')
        return undefined
      }
      var key = sessionId + '\u0001' + messageId
      var token = ++reqRef.current
      var alive = true
      setReadFailure('')
      var url = '/api/dsh-inquiry/action?sessionId=' + encodeURIComponent(sessionId) + '&messageId=' + encodeURIComponent(messageId)
      fetch(url, { headers:{'Accept-Language':language()}, credentials: 'same-origin' })
        .then(function (response) {
          return response.json()
            .catch(function () { return {} })
            .then(function (data) { return { status: response.status, ok: response.ok, data: data } })
        })
        .then(function (result) {
          if (!alive || token !== reqRef.current || keyRef.current !== key) return
          if (result.ok && result.data && result.data.ok) {
            setView({
              lines: Array.isArray(result.data.lines) ? result.data.lines : [],
              feedback: result.data.feedback || null,
              tokens: result.data.tokens, delivery: result.data.delivery,
            })
            setLoadedKey(key)
            setKnown('inquiry')
            setReadFailure('')
          } else if (result.status === 404) {
            // 宿主明确说「这个会话不是问学会话」：不渲染。
            setView(null)
            setLoadedKey('')
            setKnown('other')
            setOpen(false)
            setReadFailure('')
          } else {
            // 暂时不可用：保留闸门判断，不把上一次的线当成这次的。
            setView(null)
            setLoadedKey('')
            setReadFailure(tr('读取失败', "Could not load data") + (result.status ? '（HTTP ' + result.status + '）' : ''))
            if (knownRef.current !== 'inquiry') setKnown('unknown')
          }
        })
        .catch(function () {
          if (!alive || token !== reqRef.current || keyRef.current !== key) return
          setView(null)
          setLoadedKey('')
          setReadFailure(tr('读取失败：网络不可用', "Could not load data. Check your connection."))
          if (knownRef.current !== 'inquiry') setKnown('unknown')
        })
      return function () { alive = false }
    }, [sessionId, messageId, tick, locale])

    React.useEffect(function () {
      if (!open) {
        setPos(null)
        return undefined
      }
      function place() {
        var el = wrapRef.current
        if (!el || typeof el.getBoundingClientRect !== 'function') return
        var rect = el.getBoundingClientRect()
        var vw = window.innerWidth
        var vh = window.innerHeight
        if (compact) {
          setPos({ left:'8px', bottom:'max(8px, env(safe-area-inset-bottom))', width:'calc(100vw - 16px)', maxHeight:Math.min(580, vh - 24) + 'px' })
          return
        }
        var width = Math.min(460, vw - 16)
        var left = Math.max(8, Math.min(vw - width - 8, rect.left))
        var above = rect.top > 320
        var top = above ? rect.top - 8 : rect.bottom + 8
        var maxHeight = Math.max(160, Math.min(560, above ? rect.top - 16 : vh - rect.bottom - 16))
        setPos({
          left: left + 'px',
          top: top + 'px',
          width: width + 'px',
          maxHeight: maxHeight + 'px',
          transform: above ? 'translateY(-100%)' : 'none',
        })
      }
      place()
      // Use the top layer to escape the host toolbar's transform and clipping.
      var popup = panelRef.current
      if (compact && popup && typeof popup.showPopover === 'function') {
        try { popup.setAttribute('popover','manual'); popup.showPopover() }
        catch (_) { popup.removeAttribute('popover') }
      }
      function onKey(event) {
        if (event.key === 'Escape') setOpen(false)
      }
      function onDown(event) {
        var panel = panelRef.current
        var wrap = wrapRef.current
        if (panel && panel.contains && panel.contains(event.target)) return
        if (wrap && wrap.contains && wrap.contains(event.target)) return
        setOpen(false)
      }
      window.addEventListener('resize', place)
      window.addEventListener('scroll', place, true)
      window.addEventListener('keydown', onKey)
      window.addEventListener('pointerdown', onDown)
      return function () {
        if (popup && popup.removeAttribute) popup.removeAttribute('popover')
        window.removeEventListener('resize', place)
        window.removeEventListener('scroll', place, true)
        window.removeEventListener('keydown', onKey)
        window.removeEventListener('pointerdown', onDown)
      }
    }, [open, compact])

    function post(path, payload) {
      if (busy !== '') return
      var keyAtStart = rawKey
      if (view && view.tokens) payload.gesture = view.tokens[payload.lineId || '']
      setBusy(path)
      setFailure('')
      fetch('/api/dsh-inquiry/' + path, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Accept-Language': language(), 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then(function (response) {
          return response.json()
            .catch(function () { return {} })
            .then(function (data) { return { status: response.status, ok: response.ok, data: data } })
        })
        .then(function (result) {
          if (keyRef.current !== keyAtStart) return
          if (result.ok && result.data && result.data.ok) {
            setFailure('')
            setReadFailure('')
            setKnown('inquiry')
            if (result.data.reload) {
              setView(null)
              setBusy('')
              setTick(function (value) { return value + 1 })
              return
            }
            var baseLines = view && Array.isArray(view.lines) ? view.lines : []
            var nextLines = Array.isArray(result.data.lines) ? result.data.lines : baseLines
            var nextFeedback = result.data.feedback !== undefined ? result.data.feedback : (view ? view.feedback : null)
            setView({ lines: nextLines, feedback: nextFeedback || null, tokens: result.data.tokens, delivery: result.data.delivery })
            setLoadedKey(keyAtStart)
            setBusy('')
            // 成功写状态后：动作栏自己重读（下一轮 tick），也通知学习视图一起刷新。
            var announced = false
            try {
              var EventCtor = (typeof window !== 'undefined' && window.Event) || (typeof Event !== 'undefined' ? Event : null)
              if (EventCtor !== null && typeof window.dispatchEvent === 'function') {
                window.dispatchEvent(typeof window.CustomEvent === 'function' ? new window.CustomEvent('dsh-inquiry:refresh', { detail: { messageId: messageId } }) : new EventCtor('dsh-inquiry:refresh'))
                announced = true
              }
            } catch (error) { announced = false }
            if (!announced) setTick(function (value) { return value + 1 })
          } else {
            if (typeof console !== 'undefined' && console.warn) {
              console.warn(tr('[dsh-inquiry] 写入没有保存：', "[dsh-inquiry] Changes were not saved."), result.status, result.data && result.data.error)
            }
            if (view && view.tokens) setTick(function (value) { return value + 1 })
            setFailure(view && view.tokens ? tr('请核对最新状态', 'Check the latest state') : tr('没有保存', "Not saved"))
            setBusy('')
          }
        })
        .catch(function (error) {
          if (typeof console !== 'undefined' && console.warn) console.warn(tr('[dsh-inquiry] 写入失败：', "[dsh-inquiry] Write failed."), error)
          if (keyRef.current === keyAtStart) {
            if (view && view.tokens) setTick(function (value) { return value + 1 })
            setFailure(view && view.tokens ? tr('请核对最新状态', 'Check the latest state') : tr('没有保存', "Not saved"))
            setBusy('')
          }
        })
    }

    function setLine(lineId, status) {
      post('line', { sessionId: sessionId, messageId: messageId, lineId: lineId, status: status })
    }

    function setVerdict(verdict) {
      var next = feedback === verdict ? '' : verdict
      post('message', { sessionId: sessionId, messageId: messageId, verdict: next })
    }

    function statusLabel(status) {
      if (status === 'confirmed') return tr('已理解', "Understood")
      if (status === 'rejected') return tr('不理解', "Not understood")
      if (status === 'superseded') return tr('已取代', "Superseded")
      if (status === 'open') return tr('未决', "Open")
      return tr('待确认', "Unconfirmed")
    }

    function toggleLine(lineId) {
      setExpanded(function (previous) {
        var next = {}
        for (var k in previous) {
          if (Object.prototype.hasOwnProperty.call(previous, k)) next[k] = previous[k]
        }
        if (next[lineId]) delete next[lineId]
        else next[lineId] = true
        return next
      })
    }

    if (messageId === '') return null
    // 只有确认过「这是问学会话」才渲染；标准模式没有这个会话行，宿主返回 404，这里保持空。
    if (known !== 'inquiry') return null

    var loaded = view !== null && loadedKey === rawKey
    var rawLines = loaded && view && Array.isArray(view.lines) ? view.lines : []
    // 只认 he_asked（他确实在发问）的线；reconstructed（从陈述里提炼）与老数据 unknown 不进动作栏。
    var lines = []
    for (var li = 0; li < rawLines.length; li++) {
      if (rawLines[li] && typeof rawLines[li] === 'object' && rawLines[li].sourceKind === 'he_asked') lines.push(rawLines[li])
    }
    var feedback = view && view.feedback && view.feedback.verdict ? String(view.feedback.verdict) : ''
    var total = 0
    var understood = 0
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].status === 'superseded') continue
      total++
      if (lines[i].status === 'confirmed') understood++
    }
    var label = total > 0 && understood === total ? tr('已理解', "Understood") : understood > 0 ? tr('理解 ', "Understood ") + understood + '/' + total : tr('理解与否', "Understanding")

    function toggleOpen() {
      if (open) {
        setOpen(false)
        return
      }
      setOpen(true)
      setTick(function (value) { return value + 1 })
    }

    var lineNodes = lines.map(function (line, index) {
      var lineId = line.id !== undefined && line.id !== null ? String(line.id) : ('line-' + index)
      var isExpanded = expanded[lineId] === true
      var statusValue = line.status !== undefined && line.status !== null ? String(line.status) : 'proposed'
      var disabled = busy !== '' || statusValue === 'superseded'
      var grounds = Array.isArray(line.grounds) ? line.grounds : []
      var openText = line.open !== undefined && line.open !== null ? String(line.open)
        : (line.openText !== undefined && line.openText !== null ? String(line.openText) : '')
      var questionText = line.question !== undefined && line.question !== null ? String(line.question) : ''
      var connectionText = line.connection !== undefined && line.connection !== null ? String(line.connection) : ''
      var resultText = line.result !== undefined && line.result !== null ? String(line.result) : ''
      var preview = connectionText.length > 140 ? connectionText.slice(0, 140) + '…' : connectionText
      var detailChildren = []
      if (isExpanded) {
        detailChildren.push(React.createElement('div', { key: 'result', className: 'dsh-inquiry-detail-row' }, [
          React.createElement('span', { key: 'l', className: 'dsh-inquiry-detail-label' }, tr('结果：', "Result: ")),
          React.createElement('span', { key: 't' }, resultText !== '' ? resultText : tr('（还没写结果）', "(No result recorded)")),
        ]))
        detailChildren.push(React.createElement('div', { key: 'open', className: 'dsh-inquiry-detail-row' }, [
          React.createElement('span', { key: 'l', className: 'dsh-inquiry-detail-label' }, tr('未决：', "Open: ")),
          React.createElement('span', { key: 't' }, openText !== '' ? openText : tr('（没有写到未决）', "(No open issues recorded)")),
        ]))
        if (grounds.length === 0) {
          detailChildren.push(React.createElement('div', { key: 'grounds', className: 'dsh-inquiry-detail-row' }, [
            React.createElement('span', { key: 'l', className: 'dsh-inquiry-detail-label' }, tr('根据：', "Grounds: ")),
            React.createElement('span', { key: 't' }, tr('（还没有挂根据）', "(No grounds linked)")),
          ]))
        } else {
          detailChildren.push(React.createElement('div', { key: 'gt', className: 'dsh-inquiry-detail-label' }, tr('根据 · ', "Ground · ") + grounds.length))
          detailChildren.push(React.createElement('ul', { key: 'gl', className: 'dsh-inquiry-ground-list' }, grounds.map(function (ground, gi) {
            return groundElement(React, ground, (ground && ground.id) || ('g' + gi))
          })))
        }
      }
      var details = isExpanded
        ? React.createElement('div', { key: 'detail', className: 'dsh-inquiry-detail' }, detailChildren)
        : null
      var row = [
        React.createElement('button', {
          key: 'ok', type: 'button',
          className: 'dsh-inquiry-pill' + (statusValue === 'confirmed' ? ' is-on' : ''),
          'aria-pressed': statusValue === 'confirmed' ? 'true' : 'false',
          disabled: disabled,
          title: statusValue === 'confirmed' ? tr('再点一次撤回本次表态', "Click again to withdraw your feedback") : tr('确认这一条理解线', "Mark this explanation as understood"),
          onClick: function () { setLine(line.id, statusValue === 'confirmed' ? 'proposed' : 'confirmed') },
        }, tr('理解', "I understand")),
        React.createElement('button', {
          key: 'no', type: 'button',
          className: 'dsh-inquiry-pill' + (statusValue === 'rejected' ? ' is-on' : ''),
          'aria-pressed': statusValue === 'rejected' ? 'true' : 'false',
          disabled: disabled,
          title: statusValue === 'rejected' ? tr('再点一次撤回本次表态', "Click again to withdraw your feedback") : tr('标记这一条为不理解', "Mark this explanation as unclear"),
          onClick: function () { setLine(line.id, statusValue === 'rejected' ? 'proposed' : 'rejected') },
        }, tr('不理解', "Not understood")),
        React.createElement('span', { key: 'status', className: 'dsh-inquiry-status' }, statusLabel(statusValue)),
        React.createElement('button', {
          key: 'toggle', type: 'button',
          className: 'dsh-inquiry-pill dsh-inquiry-pill-detail',
          'aria-expanded': isExpanded ? 'true' : 'false',
          title: isExpanded ? tr('收起这一条线的细节', "Hide details for this explanation") : tr('展开这一条线的结果、未决与根据', "Show the result, open issues and grounds"),
          onClick: function () { toggleLine(lineId) },
        }, isExpanded ? tr('收起细节', "Hide details") : tr('结果 · 未决 · 根据', "Result · Open issues · Grounds")),
      ]
      return React.createElement('div', { key: lineId, className: 'dsh-inquiry-line', 'data-line-id': lineId }, [
        React.createElement('div', { key: 'q', className: 'dsh-inquiry-q' }, questionText !== '' ? questionText : tr('（这条线还没写疑问）', "(No question recorded)")),
        preview !== '' ? React.createElement('div', { key: 'note', className: 'dsh-inquiry-note', title: connectionText.length > 140 ? connectionText : undefined }, preview) : null,
        React.createElement('div', { key: 'row', className: 'dsh-inquiry-line-row' }, row),
        details,
      ])
    })

    var children = []
    if (compact) {
      children.push(React.createElement('button', {
        key:'compact', type:'button', className:'dsh-inquiry-pill dsh-inquiry-compact' + (feedback || understood ? ' is-on' : ''),
        'aria-label': tr('问学反馈', 'Inquiry feedback') + (total ? ' ' + understood + '/' + total : ''),
        'aria-expanded': open ? 'true' : 'false', 'aria-haspopup':'dialog', onClick:toggleOpen,
      }, readFailure ? '!' : total ? understood + '/' + total : tr('问学', 'Rate')))
    } else if (total > 0) {
      children.push(React.createElement('button', {
        key: 'understood',
        type: 'button',
        className: 'dsh-inquiry-pill' + (understood === total && total > 0 ? ' is-on' : ''),
        'aria-expanded': open ? 'true' : 'false',
        title: tr('逐条确认这条回答里的理解线', "Review each explanation in this reply"),
        onClick: toggleOpen,
      }, label))
    }
    var ratings = compact ? [] : children
    ratings.push(React.createElement('button', {
      key: 'accepted',
      type: 'button',
      className: 'dsh-inquiry-pill' + (feedback === 'accepted' ? ' is-on' : ''),
      'aria-pressed': feedback === 'accepted' ? 'true' : 'false',
      title: tr('问学：这条回答值得记；再点一次回到中性（不改变理解线）', "Endorse this reply. Click again to undo. This leaves your understanding feedback unchanged."),
      disabled: busy !== '',
      onClick: function () { setVerdict('accepted') },
    }, tr('认可', "Endorse")))
    ratings.push(React.createElement('button', {
      key: 'rejected',
      type: 'button',
      className: 'dsh-inquiry-pill' + (feedback === 'rejected' ? ' is-on' : ''),
      'aria-pressed': feedback === 'rejected' ? 'true' : 'false',
      title: tr('问学：这条回答不认可；再点一次回到中性（不改变理解线）', "Disagree with this reply. Click again to undo. This leaves your understanding feedback unchanged."),
      disabled: busy !== '',
      onClick: function () { setVerdict('rejected') },
    }, tr('不认可', "Disagree")))

    if (view && view.delivery) {
      ratings.push(React.createElement('span', { key: 'delivery', className: 'dsh-inquiry-note' },
        view.delivery === 'pending' ? tr('已保存，待下次发言', 'Saved for your next turn') : tr('送达待核对', 'Delivery unverified')))
    }
    if (failure !== '') {
      ratings.push(React.createElement('span', {
        key: 'failure',
        className: 'dsh-inquiry-failure',
        title: tr('宿主没有确认这次操作；这条消息的状态没有改变', "DSH did not confirm the change. The message is unchanged."),
      }, failure))
    }

    if (!compact && !open && readFailure !== '') {
      children.push(React.createElement('span', { key: 'readfail', className: 'dsh-inquiry-failure', role: 'alert' }, readFailure))
      children.push(React.createElement('button', {
        key: 'readretry', type: 'button', className: 'dsh-inquiry-pill',
        onClick: function () { setTick(function (value) { return value + 1 }) },
      }, tr('重新读取', "Reload")))
    }

    if (open) {
      var panelChildren = [React.createElement('div', { key: 'title', className: 'dsh-inquiry-panel-title' },
        tr('这条回答里的理解线', "Explanations in this reply") + (total > 0 ? ' · ' + total : ''))]
      if (compact) {
        ratings.push(React.createElement('button',{key:'close',type:'button',className:'dsh-inquiry-pill dsh-inquiry-close',onClick:function(){setOpen(false)}},tr('关闭','Close')))
        panelChildren.unshift(React.createElement('div',{key:'ratings',className:'dsh-inquiry-line-row'},ratings))
      }
      if (readFailure !== '') {
        panelChildren.push(React.createElement('div', { key: 'readfail', className: 'dsh-inquiry-readfail', role: 'alert' }, [
          React.createElement('span', { key: 'm' }, readFailure + tr('。没有显示上一次的结果。', ". Previous results are hidden.")),
          React.createElement('button', {
            key: 'retry', type: 'button', className: 'dsh-inquiry-pill',
            onClick: function () { setTick(function (value) { return value + 1 }) },
          }, tr('重新读取', "Reload")),
        ]))
      } else if (lineNodes.length === 0) {
        panelChildren.push(React.createElement('div', { key: 'empty', className: 'dsh-inquiry-note' }, tr('这条回答没有可确认的理解线。', "No explanations are available for feedback on this reply.")))
      } else {
        panelChildren.push(React.createElement('div', { key: 'lines', className: 'dsh-inquiry-lines' }, lineNodes))
      }
      children.push(React.createElement('div', {
        key: 'panel',
        ref: panelRef,
        className: 'dsh-inquiry-panel' + (compact ? ' is-compact' : ''),
        role: 'dialog',
        'aria-label': tr('这条回答里的理解线', "Explanations in this reply"),
        style: pos || undefined,
      }, panelChildren))
    }

    return React.createElement('div', {
      className: 'dsh-inquiry-actions' + (compact ? ' is-compact' : ''),
      ref: wrapRef,
      'data-dsh-inquiry-actions': messageId,
    }, children)
  }

  var VIEW_CSS = [
    '.dsh-inquiry-page { display:flex; flex:1 1 auto; width:100%; height:100%; min-height:0; min-width:0; container-type:inline-size; overflow:hidden; }',
    '.dsh-inquiry-viewer {',
    '  --inq-line: var(--dsw-alias-border-l1, rgba(127,127,127,.16));',
    '  --inq-border: var(--dsw-alias-border-l2, rgba(127,127,127,.24));',
    '  --inq-muted: var(--dsw-alias-label-secondary, #6b7280);',
    '  --inq-faint: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary, #8a94a6));',
    '  --inq-soft: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08));',
    '  --inq-accent: var(--dsw-alias-brand-primary, #11685c);',
    '  --inq-danger: var(--dsw-alias-label-danger, var(--dsw-alias-state-error-primary, #b42318));',
    '  display: flex; flex-direction: column; box-sizing: border-box;',
    '  width:100%; height:100%; min-width:0; min-height:0; overflow:hidden; border:0; border-radius:0; box-shadow:none;',
    '  color: var(--dsw-alias-label-primary, CanvasText);',
    '  background: var(--dsw-alias-bg-layer-1, Canvas);',
    '  font-size: 13px; line-height: 1.6; text-align: left;',
    '}',
    '.dsh-inquiry-viewer * { box-sizing: border-box; }',
    '.dsh-inquiry-viewer-head { display: flex; align-items: flex-start; gap: 16px; padding: 18px 22px 14px; border-bottom: 1px solid var(--inq-line); flex: 0 0 auto; }',
    '.dsh-inquiry-viewer-titles { min-width: 0; flex: 1 1 auto; }',
    '.dsh-inquiry-viewer-eyebrow { font-size: 11px; letter-spacing: .14em; color: var(--inq-muted); }',
    '.dsh-inquiry-viewer-title { margin: 2px 0 3px; font-size: 20px; font-weight: 650; line-height: 1.3; letter-spacing: .01em; }',
    '.dsh-inquiry-viewer-summary { font-size: 12px; color: var(--inq-muted); overflow-wrap: anywhere; }',
    '.dsh-inquiry-viewer-refresh { appearance: none; flex: 0 0 auto; display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; font: inherit; font-size: 12px; color: var(--inq-muted); background: transparent; border: 1px solid var(--inq-border); border-radius: 8px; cursor: pointer; }',
    '.dsh-inquiry-viewer-refresh:hover { color: inherit; background: var(--inq-soft); }',
    '.dsh-inquiry-viewer-layout { display: flex; flex: 1 1 auto; min-height: 0; }',
    '@container (min-width: 860px) { .dsh-inquiry-viewer:lang(en) .dsh-inquiry-viewer-side { flex-basis: 308px; } }',
    '.dsh-inquiry-viewer-side { flex: 0 0 264px; min-width: 0; overflow-y: auto; padding: 16px 18px 22px; border-right: 1px solid var(--inq-line); display: flex; flex-direction: column; gap: 18px; }',
    '.dsh-inquiry-side-section { display: flex; flex-direction: column; gap: 9px; }',
    '.dsh-inquiry-side-filter { padding: 12px; border: 1px solid var(--inq-border); border-radius: 12px; background: var(--inq-soft); }',
    '.dsh-inquiry-side-heading { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; font-size: 12.5px; font-weight: 650; letter-spacing: .04em; }',
    '.dsh-inquiry-side-hint { font-size: 11px; font-weight: 400; color: var(--inq-muted); letter-spacing: 0; }',
    '.dsh-inquiry-side-field { display: flex; flex-direction: column; gap: 4px; }',
    '.dsh-inquiry-side-label { font-size: 11px; color: var(--inq-muted); }',
    '.dsh-inquiry-side-field > .dsh-inquiry-picker { flex: 1 1 auto; min-width: 0; }',
    '.dsh-inquiry-picker { display: flex; flex-direction: column; gap: 5px; min-width: 0; }',
    '.dsh-inquiry-picker-control { position: relative; display: flex; align-items: center; min-width: 0; }',
    '.dsh-inquiry-picker-input { width: 100%; min-width: 0; padding: 6px 26px 6px 8px; border-radius: 7px; font: inherit; font-size: 12px; border: 1px solid var(--inq-border); background: var(--dsw-alias-bg-layer-1, Canvas); color: inherit; text-overflow: ellipsis; }',
    '.dsh-inquiry-picker-input:focus-visible { outline: 2px solid var(--inq-accent); outline-offset: 1px; }',
    '.dsh-inquiry-picker-caret { position: absolute; right: 8px; pointer-events: none; color: var(--inq-muted); font-size: 10px; }',
    '.dsh-inquiry-picker-chips { display: flex; flex-wrap: wrap; gap: 4px; }',
    '.dsh-inquiry-tag-chip { display: inline-flex; align-items: center; gap: 3px; max-width: 100%; padding: 2px 5px 2px 8px; font-size: 11.5px; line-height: 1.6; color: var(--inq-accent); background: var(--inq-soft); border: 1px solid var(--inq-accent); border-radius: 999px; }',
    '.dsh-inquiry-tag-chip-text { min-width: 0; overflow-wrap: anywhere; }',
    '.dsh-inquiry-tag-chip-remove { appearance: none; border: 0; background: transparent; color: inherit; cursor: pointer; padding: 0 2px; font: inherit; font-size: 14px; line-height: 1; opacity: .75; }',
    '.dsh-inquiry-tag-chip-remove:hover { opacity: 1; }',
    '.dsh-inquiry-tag-chip-remove:focus-visible { outline: 2px solid var(--dsw-alias-border-active, var(--inq-accent)); outline-offset: 1px; border-radius: 4px; }',
    '.dsh-inquiry-picker-menu { border: 1px solid var(--inq-border); border-radius: 8px; background: var(--dsw-alias-bg-layer-1, Canvas); box-shadow: 0 4px 12px rgba(0,0,0,.08); }',
    '.dsh-inquiry-picker-list { list-style: none; margin: 0; padding: 3px; max-height: 190px; overflow-y: auto; overscroll-behavior: contain; }',
    '.dsh-inquiry-picker-option { appearance: none; display: flex; align-items: flex-start; gap: 4px; width: 100%; padding: 5px 7px; border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit; font-size: 12px; line-height: 1.55; text-align: left; cursor: pointer; }',
    '.dsh-inquiry-picker-option:hover:not(:disabled), .dsh-inquiry-picker-option.is-active { background: var(--inq-soft); }',
    '.dsh-inquiry-picker-option.is-selected { color: var(--inq-accent); font-weight: 600; cursor: default; }',
    '.dsh-inquiry-picker-option:focus-visible { outline: 2px solid var(--dsw-alias-border-active, var(--inq-accent)); outline-offset: -2px; }',
    '.dsh-inquiry-picker-check { flex: 0 0 12px; width: 12px; color: var(--inq-accent); }',
    '.dsh-inquiry-picker-option-text { min-width: 0; overflow-wrap: anywhere; }',
    '.dsh-inquiry-picker-empty { padding: 7px 8px; font-size: 11.5px; line-height: 1.55; color: var(--inq-muted); }',
    '.dsh-inquiry-tab-row { display: flex; flex-wrap: wrap; gap: 4px; }',
    '.dsh-inquiry-viewer-tab { appearance: none; padding: 3px 9px; font: inherit; font-size: 12px; line-height: 1.65; color: var(--inq-muted); background: transparent; border: 1px solid transparent; border-radius: 7px; cursor: pointer; }',
    '.dsh-inquiry-viewer-tab:hover { color: var(--dsw-alias-label-primary, inherit); background: var(--inq-soft); }',
    '.dsh-inquiry-viewer-tab.is-on { color: var(--inq-accent); background: var(--inq-soft); border-color: var(--inq-accent); font-weight: 600; }',
    '.dsh-inquiry-viewer-tab:focus-visible, .dsh-inquiry-viewer-refresh:focus-visible, .dsh-inquiry-viewer .dsh-inquiry-object:focus-visible, .dsh-inquiry-filter-btn:focus-visible, .dsh-inquiry-filter-clear:focus-visible, .dsh-inquiry-filter-chip:focus-visible { outline: 2px solid var(--dsw-alias-border-active, var(--inq-accent)); outline-offset: 2px; }',
    '.dsh-inquiry-filter-bar { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 22px; border-bottom: 1px solid var(--inq-line); flex: 0 0 auto; align-items: center; }',
    '.dsh-inquiry-filter-bar-label { font-size: 11px; color: var(--inq-muted); margin-right: 2px; }',
    '.dsh-inquiry-filter-chip { appearance: none; display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; font: inherit; font-size: 11.5px; line-height: 1.6; color: var(--inq-accent); background: var(--inq-soft); border: 1px solid var(--inq-accent); border-radius: 999px; cursor: pointer; }',
    '.dsh-inquiry-filter-btn { appearance: none; display: inline-flex; align-items: center; gap: 6px; align-self: flex-start; padding: 4px 12px; font: inherit; font-size: 12px; line-height: 1.6; color: var(--inq-muted); background: transparent; border: 1px dashed var(--inq-border); border-radius: 999px; cursor: pointer; }',
    '.dsh-inquiry-filter-btn:hover { background: var(--inq-soft); color: var(--dsw-alias-label-primary, inherit); }',
    '.dsh-inquiry-filter-btn.is-on { color: var(--inq-accent); border-color: var(--inq-accent); border-style: solid; background: var(--inq-soft); font-weight: 600; }',
    '.dsh-inquiry-filter-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; opacity: .75; }',
    '.dsh-inquiry-focus { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 5px 8px; border: 1px solid var(--inq-accent); border-radius: 8px; background: var(--dsw-alias-bg-layer-1, Canvas); }',
    '.dsh-inquiry-focus-text { font-size: 12px; overflow-wrap: anywhere; flex: 1 1 auto; }',
    '.dsh-inquiry-focus-clear { appearance: none; border: 0; background: transparent; color: inherit; font: inherit; font-size: 15px; line-height: 1; cursor: pointer; padding: 0 2px; opacity: .7; }',
    '.dsh-inquiry-side-note { font-size: 11px; line-height: 1.55; color: var(--inq-muted); }',
    '.dsh-inquiry-filter-clear { appearance: none; align-self: flex-start; border: 0; background: transparent; padding: 0; font: inherit; font-size: 11.5px; color: var(--inq-muted); text-decoration: underline; cursor: pointer; }',
    '.dsh-inquiry-viewer-main { flex: 1 1 auto; min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 14px 22px 20px; }',
    '.dsh-inquiry-viewer-main-head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }',
    '.dsh-inquiry-viewer-main-title { font-size: 12.5px; font-weight: 600; color: var(--inq-muted); }',
    '.dsh-inquiry-viewer-loading-inline { font-size: 11px; color: var(--inq-muted); }',
    '.dsh-inquiry-viewer-group { margin: 0 0 18px; }',
    '.dsh-inquiry-viewer-group-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin: 0 0 7px; }',
    '.dsh-inquiry-viewer-group-title { font-size: 13px; font-weight: 650; line-height: 1.45; overflow-wrap: anywhere; }',
    '.dsh-inquiry-viewer-group-sub { display: inline-flex; padding: 1px 7px; font-size: 11px; border-radius: 999px; border: 1px solid var(--inq-border); color: var(--inq-muted); }',
    '.dsh-inquiry-viewer-group-sub.is-warning { border-color: #d97706; color: inherit; background: rgba(217,119,6,.12); }',
    '.dsh-inquiry-viewer-meta { font-size: 11.5px; color: var(--inq-muted); overflow-wrap: anywhere; }',
    '.dsh-inquiry-viewer-empty { padding: 22px 4px; font-size: 12.5px; color: var(--inq-muted); }',
    '.dsh-inquiry-viewer-error { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }',
    '.dsh-inquiry-viewer-truncated { display: flex; gap: 6px; margin: 0 0 10px; padding: 7px 10px; font-size: 12px; border: 1px solid #d97706; border-radius: 8px; background: rgba(217,119,6,.12); }',
    '.dsh-inquiry-viewer-counts { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--inq-line); font-size: 11px; line-height: 1.7; color: var(--inq-muted); }',
    '.dsh-inquiry-viewer-entry { position: relative; margin: 0 0 14px; padding: 15px 18px; border: 1px solid var(--inq-line); border-radius: 10px; overflow-wrap: anywhere; }',
    '.dsh-inquiry-entry.is-followup { border-left: 3px solid var(--inq-accent); }',
    '.dsh-inquiry-entry.is-unanswered { border-style: dashed; }',
    '.dsh-inquiry-badges { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-bottom: 4px; }',
    '.dsh-inquiry-badge { display: inline-flex; align-items: center; padding: 0 6px; font-size: 10.5px; line-height: 1.75; border: 1px solid var(--inq-border); border-radius: 999px; color: var(--inq-muted); white-space: nowrap; }',
    '.dsh-inquiry-badge.is-confirmed { color: var(--inq-accent); border-color: var(--inq-accent); }',
    '.dsh-inquiry-badge.is-rejected { color: var(--inq-danger); border-color: currentColor; }',
    '.dsh-inquiry-badge.is-superseded { text-decoration: line-through; }',
    '.dsh-inquiry-badge.is-unanswered { border-style: dashed; }',
    '.dsh-inquiry-badge.is-open { border-color: #d97706; }',
    '.dsh-inquiry-badge-pending { border-color: #d97706; color: inherit; background: rgba(217,119,6,.12); }',
    '.dsh-inquiry-source.is-caution { border-color: #d97706; color: inherit; background: rgba(217,119,6,.12); }',
    '.dsh-inquiry-badge-review { border-color: #d97706; color: inherit; background: rgba(217,119,6,.12); }',
    '.dsh-inquiry-entry-q { font-size: 16px; font-weight: 600; line-height: 1.55; color: var(--dsw-alias-label-primary, inherit); }',
    '.dsh-inquiry-entry-result { margin-top: 9px; font-size: 14px; line-height: 1.6; }',
    '.dsh-inquiry-object { appearance: none; display: inline-flex; align-items: center; max-width: 100%; margin-top: 5px; padding: 0 7px; font: inherit; font-size: 11.5px; line-height: 1.75; text-align: left; color: var(--inq-accent); background: var(--inq-soft); border: 1px dashed var(--inq-accent); border-radius: 999px; cursor: pointer; overflow-wrap: anywhere; }',
    '.dsh-inquiry-object:hover { border-style: solid; }',
    '.dsh-inquiry-object.is-on { border-style: solid; font-weight: 600; }',
    '.dsh-inquiry-entry-block { margin-top: 6px; font-size: 12.5px; line-height: 1.6; }',
    '.dsh-inquiry-block-label { font-weight: 600; color: var(--inq-muted); margin-right: 4px; }',
    '.dsh-inquiry-entry-muted { color: var(--inq-muted); }',
    '.dsh-inquiry-entry-grounds { margin-top: 7px; padding: 7px 9px; border-radius: 8px; background: var(--inq-soft); }',
    '.dsh-inquiry-ground-kind { display: inline-block; margin-right: 6px; padding: 0 5px; font-size: 10.5px; line-height: 1.7; border: 1px solid var(--inq-border); border-radius: 4px; color: var(--inq-muted); }',
    '.dsh-inquiry-ground-meta { margin-top: 2px; font-size: 11px; color: var(--inq-muted); overflow-wrap: anywhere; }',
    '.dsh-inquiry-ground-warning { margin-top: 3px; padding: 3px 7px; border-left: 3px solid #d97706; border-radius: 4px; background: rgba(217,119,6,.12); font-size: 11.5px; line-height: 1.55; }',
    '.dsh-inquiry-entry-quote { margin: 7px 0 0; padding: 7px 10px; border-left: 3px solid var(--inq-border); border-radius: 0 6px 6px 0; background: var(--inq-soft); font-size: 12.5px; line-height: 1.65; white-space: pre-wrap; }',
    '.dsh-inquiry-entry-links { margin-top: 7px; }',
    '.dsh-inquiry-link-list { list-style: none; margin: 3px 0 0; padding: 0; }',
    '.dsh-inquiry-link { padding: 3px 0; font-size: 12px; line-height: 1.55; }',
    '.dsh-inquiry-link-kind { display: inline-block; margin-right: 5px; padding: 0 5px; font-size: 10.5px; line-height: 1.7; border: 1px solid var(--inq-border); border-radius: 4px; color: var(--inq-muted); }',
    '.dsh-inquiry-entry-alternatives { margin-top: 8px; padding: 7px 9px; border: 1px dashed var(--inq-border); border-radius: 8px; }',
    '.dsh-inquiry-alternative-list { list-style: none; margin: 4px 0 0; padding: 0; }',
    '.dsh-inquiry-alternative { padding: 4px 0 4px 8px; border-left: 2px solid var(--inq-line); font-size: 12px; line-height: 1.55; }',
    '.dsh-inquiry-alternative + .dsh-inquiry-alternative { margin-top: 3px; }',
    '.dsh-inquiry-alternative-q { font-weight: 550; }',
    '.dsh-inquiry-entry-ids { margin-top: 6px; font-size: 10.5px; color: var(--inq-faint); word-break: break-all; }',
    '.dsh-inquiry-objects { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 5px; }',
    '.dsh-inquiry-object-chip { margin-top: 0; }',
    '.dsh-inquiry-session { padding: 5px 0; border-top: 1px solid var(--inq-line); font-size: 12px; }',
    '@media (prefers-color-scheme: dark) {',
    '  .dsh-inquiry-viewer { --inq-muted: var(--dsw-alias-label-secondary, #b9c1ce); --inq-faint: var(--dsw-alias-label-tertiary, #adb6c6); --inq-accent: var(--dsw-alias-brand-primary, #77dfc8); }',
    '}',
    '.dsh-inquiry-search,.dsh-inquiry-tags { display:flex; align-items:center; gap:6px; margin:5px 0 10px; flex-wrap:wrap; }',
    '.dsh-inquiry-search input { flex:1; min-width:150px; background:var(--inq-soft); border:1px solid var(--inq-border); border-radius:9px; padding:9px 12px; font:inherit; color:inherit; }',
    '.dsh-inquiry-original { margin:6px 0; padding:10px; background:var(--inq-soft); white-space:pre-wrap; overflow-wrap:anywhere; user-select:text; border-radius:8px; }',
    '.dsh-inquiry-original.is-markdown { white-space:normal; }',
    '.dsh-inquiry-original-markdown { min-width:0; white-space:normal; }',
    '.dsh-inquiry-row { display:flex; align-items:center; gap:10px; cursor:pointer; padding:9px 0; font-size:14px; }',
    '.dsh-inquiry-row::before { content:"›"; color:var(--inq-muted); font-size:18px; line-height:1; }',
    'details[open] > .dsh-inquiry-row::before { transform:rotate(90deg); }',
    '.dsh-inquiry-row-title { flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }',
    '.dsh-inquiry-topic { border-bottom:1px solid var(--inq-line); overflow-wrap:anywhere; }',
    '.dsh-inquiry-topic > summary strong { max-width:55%; font-size:15px; }',
    '.dsh-inquiry-topic > summary .dsh-inquiry-row-title,.dsh-inquiry-row small { color:var(--inq-muted); font-size:12px; }',
    '.dsh-inquiry-viewer details.dsh-inquiry-entry { margin:0; border:0; border-top:1px solid var(--inq-line); border-radius:0; padding:0 8px; }',
    '.dsh-inquiry-topic > details.dsh-inquiry-entry { margin-left:14px; }',
    '.dsh-inquiry-viewer details.dsh-inquiry-entry[open] { padding-bottom:10px; }',
    'details.dsh-inquiry-entry[open] > summary .dsh-inquiry-row-title { white-space:normal; font-weight:600; }',
    '.dsh-inquiry-row:hover { background:var(--inq-soft); }',
    '.dsh-inquiry-viewer-tab:disabled, .dsh-inquiry-viewer-tab:disabled:hover { color:var(--inq-muted); opacity:.43; background:none; border-color:transparent; cursor:not-allowed; }',
    '.dsh-inquiry-mode-note { color:var(--inq-muted); font-size:12px; }',
    '.dsh-inquiry-extract { border-top:1px solid var(--inq-line); padding:8px 0; overflow-wrap:anywhere; }',
    '.dsh-inquiry-extract-field { display:grid; grid-template-columns:3em minmax(0,1fr); gap:8px; padding:4px 0; font-size:14px; white-space:pre-wrap; }',
    '.dsh-inquiry-viewer:lang(en) .dsh-inquiry-extract-field { grid-template-columns: 5.5em minmax(0,1fr); }',
    '.dsh-inquiry-viewer:lang(en) .dsh-inquiry-viewer-tab { padding-inline: 6px; }',
    '.dsh-inquiry-extract-field small { display:block; color:var(--inq-muted); }',
    '.dsh-inquiry-extract-field .dsh-inquiry-block-label { font-size:12px; color:var(--inq-accent); padding-top:2px; }',
    '.dsh-inquiry-viewer-side { background:color-mix(in srgb,var(--inq-accent) 3%,transparent); }',
    '.dsh-inquiry-viewer-tab.is-on { background:color-mix(in srgb,var(--inq-accent) 9%,transparent); }',
    '.dsh-inquiry-viewer .dsh-inquiry-side-field .dsh-inquiry-tab-row { flex:1; }',
    '.dsh-inquiry-viewer-group-title { font-size:15px; }',
    '.dsh-inquiry-extract-field[data-field="q"] { font-weight:600; }',
    '.dsh-inquiry-extract-field .dsh-inquiry-block-label { font-weight:500; }',
    '.dsh-inquiry-viewer-eyebrow { color:var(--inq-accent); font-weight:600; }',
    '.dsh-inquiry-search input:focus-visible { outline:2px solid var(--inq-accent); outline-offset:1px; }',
    '@container (max-width: 820px) {',
    '  .dsh-inquiry-side-field { flex-direction: row; align-items: baseline; gap: 10px; min-width:0; }',
    '  .dsh-inquiry-side-label { flex-shrink: 0; }',
    '  .dsh-inquiry-side-heading, .dsh-inquiry-side-note { display:none; }',
    '  .dsh-inquiry-side-filter { background:none; border:0; padding:0; flex-direction: row; flex-wrap:wrap; }',
    '  .dsh-inquiry-viewer-entry { padding:12px; }',
    '  .dsh-inquiry-viewer-layout { flex-direction: column; overflow-y: auto; }',
    '  .dsh-inquiry-viewer-side { flex: 0 0 auto; overflow: visible; border-right: 0; border-bottom: 1px solid var(--inq-line); padding: 12px 16px 14px; gap: 12px; }',
    '  .dsh-inquiry-viewer-main { flex: 1 0 auto; overflow: visible; padding: 12px 16px 20px; }',
    '  .dsh-inquiry-viewer-head { padding: 12px 16px 10px; }',
    '  .dsh-inquiry-viewer-title { font-size: 18px; }',
    '  .dsh-inquiry-filter-bar { padding: 8px 16px; }',
    // dsh-Go on a phone: comfortable touch targets without the desktop layout. Scoped to the
    // narrow container so the desktop viewer keeps its density. Inputs use 16px to avoid iOS zoom.
    '  .dsh-inquiry-viewer-tab, .dsh-inquiry-filter-btn, .dsh-inquiry-object, .dsh-inquiry-viewer-refresh { min-height: 40px; padding-top: 8px; padding-bottom: 8px; }',
    '  .dsh-inquiry-filter-chip { min-height: 36px; padding-top: 6px; padding-bottom: 6px; }',
    '  .dsh-inquiry-tag-chip { min-height: 36px; padding-top: 4px; padding-bottom: 4px; }',
    '  .dsh-inquiry-tag-chip-remove { min-width: 36px; min-height: 36px; display: inline-flex; align-items: center; justify-content: center; padding: 0; }',
    '  .dsh-inquiry-picker-input, .dsh-inquiry-search input { min-height: 44px; font-size: 16px; }',
    '  .dsh-inquiry-picker-option { min-height: 44px; padding: 10px 8px; align-items: center; }',
    '  .dsh-inquiry-picker-list { max-height: 260px; }',
    '  .dsh-inquiry-viewer-tab, .dsh-inquiry-filter-btn, .dsh-inquiry-filter-chip, .dsh-inquiry-object, .dsh-inquiry-picker-option, .dsh-inquiry-viewer-refresh, .dsh-inquiry-tag-chip-remove { touch-action: manipulation; }',
    '  .dsh-inquiry-side-field > .dsh-inquiry-picker { flex: 1 1 180px; }',
    '}',
  ].join('\n')

  var viewStyleRefs = 0
  function installViewStyle(doc) {
    var id = 'dsh-inquiry-page-css-123'
    var style = doc.getElementById(id)
    if (style === null) {
      style = doc.createElement('style')
      style.id = id
      style.textContent = VIEW_CSS
      ;(doc.head || doc.documentElement).appendChild(style)
    }
    viewStyleRefs++
    return function () {
      viewStyleRefs = Math.max(0, viewStyleRefs - 1)
      if (viewStyleRefs > 0) return
      try { style.remove() } catch (error) { /* ignore */ }
    }
  }

  function AXES() { return [['time', tr('时间', "Time")], ['qa', tr('问答', "Q&A")], ['followup', tr('追问', "Follow-ups")], ['topic', tr('主题', "Topic")]] }
  function PARTS() { return [['question',tr('疑问', "Question")], ['ground',tr('根据', "Grounds")], ['connection',tr('连接', "Reasoning")], ['result',tr('结果', "Result")]] }
  function DEPTHS() { return [['map', tr('地图', "Map")], ['index', tr('索引', "Index")], ['argument', tr('论证', "Argument")], ['genesis', tr('发生', "Origins")]] }
  function AXIS_LABELS() { return { time: tr('时间', "Time"), qa: tr('问答', "Q&A"), followup: tr('追问', "Follow-ups"), topic: tr('主题', "Topic") } }
  function DEPTH_LABELS() { return { map: tr('地图', "Map"), index: tr('索引', "Index"), argument: tr('论证', "Argument"), genesis: tr('发生', "Origins") } }

  function safeText(value) {
    return value === undefined || value === null ? '' : String(value)
  }

  function searchTerms(value) {
    return safeText(value).trim().toLowerCase().split(/\s+/u).filter(Boolean)
  }

  function viewQueryKey(query) {
    return [query.sessionId, query.axis, query.depth, query.scope, query.setId, query.pending ? '1' : '0', query.object,query.query,(query.domains || []).join('\u0002'),query.parts,query.offset].join('\u0001')
  }

  var PAGE_SIZE = 120
  function viewQueryUrl(query) {
    var url = '/api/dsh-inquiry/view?sessions=1' + (query.sessionId ? '&sessionId=' + encodeURIComponent(query.sessionId) : '')
      + '&scope=' + encodeURIComponent(query.scope)
      + '&axis=' + encodeURIComponent(query.axis)
      + '&depth=' + encodeURIComponent(query.depth)
      + '&k=' + PAGE_SIZE + '&compact=1&offset=' + query.offset
    if (query.parts) url += '&parts=' + encodeURIComponent(query.parts)
    if (query.query) url += '&query=' + encodeURIComponent(query.query)
    var domains = Array.isArray(query.domains) ? query.domains : []
    for (var i = 0; i < domains.length; i++) url += '&domain=' + encodeURIComponent(domains[i])
    if (query.setId !== '') url += '&set=' + encodeURIComponent(query.setId)
    if (query.pending) url += '&filter=pending'
    if (query.object !== '') url += '&object=' + encodeURIComponent(query.object)
    return url
  }

  function viewEntryCount(view) {
    if (view && Array.isArray(view.entries)) return view.entries.length
    var total = 0
    if (view && Array.isArray(view.groups)) {
      for (var i = 0; i < view.groups.length; i++) {
        var group = view.groups[i]
        if (group && Array.isArray(group.entries)) total += group.entries.length
      }
    }
    return total
  }

  function formatSessionTime(value) {
    var n = Number(value)
    if (!n || !isFinite(n)) return ''
    try {
      var date = new Date(n)
      return typeof date.toLocaleString === 'function' ? String(date.toLocaleString(language())) : ''
    } catch (error) { return '' }
  }

  // 主页面由 DSH 卸载和切换，完全独立于聊天输入框的滚动与定位容器。
  var PANEL_ID = 'dsh-inquiry-viewer'
  function LearningIcon(props) {
    var size = props && props.size || 18
    return ReactRef.createElement('svg', {
      width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
    }, ReactRef.createElement('path', { d:'M3.5 8v13M4.5 3l2.6 2.6M10 4h10.5v17H17M9 11a3 3 0 1 1 4.5 2.6Q12 14.4 12 16' }),
      ReactRef.createElement('circle', {cx:12,cy:19,r:1.15,fill:'currentColor',stroke:'none'}))
  }

  function OriginalMessages(props) {
    var h = ReactRef.createElement
    var state = ReactRef.useState(null)
    var data = state[0]
    var show = ReactRef.useState(false)
    function toggle() {
      show[1](!show[0])
      if (data && !data.error) return
      state[1]({loading:true})
      fetch('/api/dsh-inquiry/v1/source?id=' + encodeURIComponent(props.id), { headers:{'Accept-Language':language()}, credentials: 'same-origin', cache:'no-store' })
        .then(function (r) { if (!r.ok) throw Error(); return r.json() })
        .then(function (record) { state[1](record) })
        .catch(function () { state[1]({error:true}) })
    }
    function message(label, value, fallback, markdown) {
      var match = value && ({id:tr('按消息编号', "Matched by message ID"), quote:tr('按唯一引文', "Matched by unique quote"), paired:tr('按引文与回复编号', "Matched by quote and reply ID"), candidate:tr('同轮候选，未经确认', "Possible match in the same turn, unverified")})[value.match]
      var renderMarkdown = !!(value && markdown && MarkdownRef)
      var body = renderMarkdown
        ? h('div', {className:'dsh-inquiry-original-markdown'},
            h(MarkdownRef, {text:safeText(value.text), streaming:false, labels:originalMarkdownLabels()}))
        : h('div', {className:'dsh-inquiry-original-text'}, value ? value.text : fallback || tr('未找到可核对的原文', "No original text available to verify"))
      return h('div', {className:'dsh-inquiry-original' + (renderMarkdown ? ' is-markdown' : '')},
        h('strong', null, label + ' · ' + (match || (fallback ? tr('仅存摘录', "Excerpt only") : tr('未定位', "Not located")))),
        body,
        value && h('small', null, value.sessionId + ' / ' + value.id))
    }
    return h('div', null,
      h('button', {type:'button',className:'dsh-inquiry-object',onClick:toggle,'aria-expanded':show[0]},
        show[0] ? tr('收起原文', "Hide originals") : tr('查看双方原文', "Show original exchange")),
      show[0] && data && (data.loading ? tr(' 正在读取…', " Loading…") : data.error ? tr(' 读取失败，请重试。', " Could not load. Try again.") :
        h('div', null, message(tr('用户', "You"),data.user,data.quote,false),message('AI',data.assistant,data.summary && tr('记录摘要 · ', "Saved summary · ") + data.summary,true))))
  }

  // The embedded graph has no same-origin privileges. It can select a record
  // on this page. Only the parent UI can request an original exchange.
  function AtlasPage(props) {
    var h=ReactRef.createElement, frame=ReactRef.useRef(null)
    var selection=ReactRef.useState([]), ids=selection[0]
    var current=ReactRef.useState('')
    ReactRef.useEffect(function () {
      function focus(event) {
        if (!frame.current || event.source !== frame.current.contentWindow || event.origin !== 'null') return
        var msg=event.data
        if (!msg || msg.type !== 'inquiry-atlas-focus' || !Array.isArray(msg.ids)) return
        if (msg.ids.length > props.atlas.ids.length || !msg.ids.every(function(id){return props.atlas.ids.indexOf(id)>=0})) return
        selection[1](msg.ids)
        current[1](msg.ids[0] || '')
      }
      window.addEventListener('message',focus)
      return function(){ window.removeEventListener('message',focus) }
    },[props.atlas])
    return h('div',{style:{display:'flex',flexDirection:'column',flex:1,minHeight:0}},
      h('iframe',{ref:frame,title:'Atlas',sandbox:'allow-scripts',srcDoc:props.atlas.html,
        style:{border:0,width:'100%',flex:1,minHeight:0}}),
      current[0] && h('section',{style:{maxHeight:'38%',overflow:'auto',padding:'8px 18px',borderTop:'1px solid var(--inq-line)'}},
        ids.length>1 && h('select',{'aria-label':tr('选择理解线','Choose a line'),value:current[0],
          onChange:function(e){current[1](e.target.value)}},ids.map(function(id){return h('option',{key:id,value:id},id)})),
        h(OriginalMessages,{key:current[0],id:current[0]})))
  }

  function InquiryViewer() {
    var locale = useLanguage()
    var React = ReactRef
    var questionDrafts = React.useRef(new Map())
    var draftOpen = React.useState('')
    var sessionState = React.useState('')
    var sessionId = sessionState[0]
    var setSessionId = sessionState[1]
    var sessionsState = React.useState([])
    var sessions = sessionsState[0]
    var setSessions = sessionsState[1]
    var legacyState = React.useState(false)
    var legacyHost = legacyState[0]
    var setLegacyHost = legacyState[1]
    var scope = sessionId ? 'session' : 'all'
    var axisState = React.useState('topic')
    var search = React.useState('')
    var term = React.useState('')
    var domainsState = React.useState([])
    var domains = domainsState[0]
    var tags = React.useState([])
    var scopeQueryState = React.useState('')
    var scopeQuery = scopeQueryState[0]
    var setScopeQuery = scopeQueryState[1]
    var scopeOpenState = React.useState(false)
    var scopeOpen = scopeOpenState[0]
    var setScopeOpen = scopeOpenState[1]
    var scopeActiveState = React.useState(0)
    var scopeActive = scopeActiveState[0]
    var setScopeActive = scopeActiveState[1]
    var tagQueryState = React.useState('')
    var tagQuery = tagQueryState[0]
    var setTagQuery = tagQueryState[1]
    var tagOpenState = React.useState(false)
    var tagOpen = tagOpenState[0]
    var setTagOpen = tagOpenState[1]
    var tagActiveState = React.useState(0)
    var tagActive = tagActiveState[0]
    var setTagActive = tagActiveState[1]
    var page = React.useState(0)
    React.useEffect(function () {
      if (term[0] === search[0].trim()) return
      var timer = setTimeout(function () { term[1](search[0].trim()) }, 220)
      return function () { clearTimeout(timer) }
    }, [search[0],term[0]])
    var setAxis = axisState[1]
    var depthState = React.useState('index')
    var partState = React.useState([])
    var parts = partState[0]
    var depth = parts.length ? 'extract' : depthState[0]
    var axis = depth === 'map' ? 'topic' : axisState[0]
    var partLabel = PARTS().filter(function(pair){return parts.indexOf(pair[0]) >= 0})
      .map(function(pair){return pair[1]}).join(tr('、', ', '))
    var setDepth = depthState[1]
    var setFilterState = React.useState('')
    var questionSet = setFilterState[0]
    var setQuestionSet = setFilterState[1]
    var pendingState = React.useState(false)
    var pending = pendingState[0]
    var setPending = pendingState[1]
    var focusObjectState = React.useState('')
    var focusObject = focusObjectState[0]
    var setFocusObject = focusObjectState[1]
    var viewState = React.useState(null)
    var view = viewState[0]
    var setView = viewState[1]
    var viewKeyState = React.useState('')
    var viewKey = viewKeyState[0]
    var setViewKey = viewKeyState[1]
    var failureState = React.useState('')
    var failure = failureState[0]
    var setFailure = failureState[1]
    var loadingState = React.useState(false)
    var loading = loadingState[0]
    var setLoading = loadingState[1]
    var atlasMode = React.useState(false)
    var refreshState = React.useState(0)
    var refresh = refreshState[0]
    var setRefresh = refreshState[1]
    var requestRef = React.useRef(0)

    // 桌面端可以只热更新前端，旧宿主仍通过地图提供会话。仅在这种组合下额外读取一次。
    React.useEffect(function () {
      if (!legacyHost) return
      var active = true
      fetch('/api/dsh-inquiry/view?scope=all&depth=map', { headers:{'Accept-Language':language()}, credentials: 'same-origin' })
        .then(function (r) { return r.json() })
        .then(function (data) {
          if (active && data.ok && data.view && Array.isArray(data.view.sessions)) {
            setSessions(data.view.sessions.filter(function (s) { return s.id }).sort(function (a,b) { return b.lastAt - a.lastAt }))
          }
        })
        .catch(function () { /* 主视图可用，手动刷新时重试旧版会话列表。 */ })
      return function () { active = false }
    }, [legacyHost, refresh])

    var currentQuery = {
      sessionId: sessionId,
      axis: axis,
      depth: parts.length ? 'argument' : depth,
      parts: parts.join(','),
      scope: scope,
      setId: questionSet,
      pending: pending,
      object: focusObject, query: term[0], domains: domains,
    }
    var baseKey = viewQueryKey(currentQuery)
    var offset = page[0].key === baseKey ? page[0].offset : 0
    currentQuery.offset = offset
    React.useEffect(function () { page[1]({key:baseKey,offset:0}) }, [baseKey])
    var currentQueryKey = viewQueryKey(currentQuery) + (atlasMode[0] ? '|atlas'+refresh+'|'+locale : '|list')
    var queryKeyRef = React.useRef(currentQueryKey)
    queryKeyRef.current = currentQueryKey

    React.useEffect(function () {
      function onRefresh() { setRefresh(function (value) { return value + 1 }) }
      window.addEventListener('dsh-inquiry:refresh', onRefresh)
      return function () { window.removeEventListener('dsh-inquiry:refresh', onRefresh) }
    }, [])

    React.useEffect(function () {
      var key = currentQueryKey
      var token = ++requestRef.current
      var alive = true
      setLoading(true)
      setFailure('')
      fetch(viewQueryUrl(currentQuery) + (atlasMode[0] ? '&atlas=1' : ''), { headers:{'Accept-Language':language()}, credentials: 'same-origin' })
        .then(function (response) {
          return response.json().catch(function () { return {} }).then(function (data) {
            return { status: response.status, ok: response.ok, data: data }
          })
        })
        .then(function (result) {
          if (!alive || token !== requestRef.current || queryKeyRef.current !== key) return
          if (result.ok && result.data && result.data.ok && result.data.view) {
            setLegacyHost(!Array.isArray(result.data.sessionOptions))
            if (Array.isArray(result.data.sessionOptions)) setSessions(result.data.sessionOptions)
            tags[1](Array.isArray(result.data.domains) ? result.data.domains : null)
            setView(result.data.view)
            setViewKey(key)
            setFailure('')
          } else {
            setView(null)
            setViewKey('')
            setFailure(tr('读取学习视图失败', "Could not load the learning view") + (result.status ? '（HTTP ' + result.status + '）' : '') + tr('。请重试。', ". Try again."))
          }
          setLoading(false)
        })
        .catch(function () {
          if (!alive || token !== requestRef.current || queryKeyRef.current !== key) return
          setView(null)
          setViewKey('')
          setFailure(tr('读取学习视图失败：网络不可用。请重试。', "Could not load the learning view. Check your connection and retry."))
          setLoading(false)
        })
      return function () { alive = false }
    }, [currentQueryKey, refresh, locale])

    var loaded = view !== null && viewKey === currentQueryKey
    var currentView = loaded ? view : null
    var counts = currentView && currentView.counts ? currentView.counts : null
    var groups = currentView && Array.isArray(currentView.groups) ? currentView.groups : []
    var sets = currentView && Array.isArray(currentView.sets) ? currentView.sets : []

    function focusObjectByName(name) {
      var next = safeText(name).trim()
      if (next === '') return
      setFocusObject(function (value) { return value === next ? '' : next })
    }

    function clearTemporaryFilters() {
      setPending(false)
      setFocusObject('')
    }

    function addDomain(name) {
      var next = safeText(name).trim()
      if (next === '') return
      domainsState[1](function (previous) {
        return previous.indexOf(next) >= 0 ? previous : previous.concat([next])
      })
    }

    function removeDomain(name) {
      domainsState[1](function (previous) {
        return previous.filter(function (item) { return item !== name })
      })
    }

    function toggleDomain(name) {
      var next = safeText(name).trim()
      if (next === '') return
      domainsState[1](function (previous) {
        return previous.indexOf(next) >= 0
          ? previous.filter(function (item) { return item !== next })
          : previous.concat([next])
      })
    }

    function sideField(key, label, content) {
      return React.createElement('div', { key: key, className: 'dsh-inquiry-side-field' }, [
        React.createElement('div', { key: 'label', className: 'dsh-inquiry-side-label' }, label),
        content,
      ])
    }

    function renderAlternative(alt, index) {
      if (alt === undefined || alt === null) return null
      if (typeof alt !== 'object') {
        return React.createElement('li', { key: 'alt-' + index, className: 'dsh-inquiry-alternative' }, String(alt))
      }
      var altQuestion = safeText(alt.question) || safeText(alt.object) || safeText(alt.title) || safeText(alt.id) || safeText(alt.lineId) || tr('（未命名的线）', "(Untitled explanation)")
      var altKids = [React.createElement('div', { key: 'q', className: 'dsh-inquiry-alternative-q' }, altQuestion)]
      var metaBits = []
      if (safeText(alt.result) !== '') metaBits.push(tr('结果：', "Result: ") + safeText(alt.result))
      if (safeText(alt.status) !== '') metaBits.push(STATUS_TEXT()[safeText(alt.status)] || safeText(alt.status))
      if (safeText(alt.object) !== '') metaBits.push(tr('对象：', "Object: ") + safeText(alt.object))
      if (depth !== 'index' && safeText(alt.connection) !== '') metaBits.push(tr('连接：', "Reasoning: ") + safeText(alt.connection))
      if (metaBits.length > 0) altKids.push(React.createElement('div', { key: 'm', className: 'dsh-inquiry-viewer-meta' }, metaBits.join(' · ')))
      if (depth !== 'index' && Array.isArray(alt.grounds) && alt.grounds.length) {
        altKids.push(React.createElement('ul', {key:'grounds', className:'dsh-inquiry-ground-list'},
          alt.grounds.map(function(g,i){ return groundElement(React, g, i) })))
      }
      if (depth !== 'index' && alt.open) altKids.push(React.createElement('div', {key:'open'}, tr('未决：', "Open: ")+alt.open))
      altKids.push(React.createElement(OriginalMessages, { key:alt.lineId || alt.id, id:alt.lineId || alt.id }))
      return React.createElement('li', { key: 'alt-' + index, className: 'dsh-inquiry-alternative' }, altKids)
    }

    function renderExtract(e, index) {
      var h = React.createElement
      var lines = [e].concat(e.alternatives || [])
      var fields = []
      var seenGrounds = new Set()
      function field(key, label, text, extra) {
        if (!text) return
        fields.push(h('div', {key:key,className:'dsh-inquiry-extract-field','data-field':key},
          h('span', {className:'dsh-inquiry-block-label'}, label),
          h('div', null, text, extra && h('small',null,extra))))
      }
      if (parts.indexOf('question') >= 0) {
        field('q', tr('疑问', "Question"), e.question, e.sourceKind === 'reconstructed' ? tr('由陈述提炼，待核对', "Inferred from a statement, awaiting review") : '')
      }
      lines.forEach(function(line,i) {
        if (parts.indexOf('ground') >= 0) (line.grounds || []).forEach(function(g,j) {
          if (g.id && seenGrounds.has(g.id)) return
          if (g.id) seenGrounds.add(g.id)
          var status = g.status === 'refuted' ? tr('已反驳', "Refuted") : g.status === 'superseded' ? tr('已取代', "Superseded") : ''
          field('g'+i+'-'+j,tr('根据', "Grounds"),g.content,[status,g.source].filter(Boolean).join(' · '))
        })
        if (parts.indexOf('connection') >= 0) field('c'+i,tr('连接', "Reasoning"),line.connection)
        if (parts.indexOf('result') >= 0) field('r'+i,tr('结果', "Result"),line.result)
      })
      if (!fields.length) return null
      return h('article', {key:e.id || index,className:'dsh-inquiry-entry dsh-inquiry-extract',
        'data-entry-id':e.id,style:e.level ? {marginLeft:Math.min(e.level,6)*14+'px'} : undefined},fields)
    }

    function renderEntry(entry, index) {
      if (!entry || typeof entry !== 'object') return null
      if (parts.length) return renderExtract(entry,index)
      var e = entry
      var level = Number(e.level) || 0
      var statusValue = e.status !== undefined && e.status !== null ? String(e.status) : 'proposed'
      var sourceKind = e.sourceKind !== undefined && e.sourceKind !== null ? String(e.sourceKind) : ''
      var objectName = safeText(e.object)
      var kids = []
      var badges = []
      var timeText = (safeText(e.date) !== '' ? safeText(e.date) + ' ' : '') + safeText(e.time)
      if (timeText.trim() !== '') badges.push(React.createElement('span', { key: 'time', className: 'dsh-inquiry-badge dsh-inquiry-badge-time' }, timeText.trim()))
      if (level > 0) badges.push(React.createElement('span', { key: 'level', className: 'dsh-inquiry-badge dsh-inquiry-badge-level' }, tr('追问 · 第 ', "Follow-up · Level ") + (level + 1) + tr(' 层', "")))
      badges.push(React.createElement('span', { key: 'status', className: 'dsh-inquiry-badge dsh-inquiry-status-badge is-' + statusClass(statusValue) }, STATUS_TEXT()[statusValue] || statusValue || tr('未确认', "Unconfirmed")))
      if (e.pending === true) {
        var pendingReasons = Array.isArray(e.pendingReasons) ? e.pendingReasons : []
        var pendingText = pendingReasons.map(function (reason) { return PENDING_REASON_TEXT()[reason] || safeText(reason) }).filter(Boolean).join(tr('、', ', '))
        badges.push(React.createElement('span', {
          key: 'pending', className: 'dsh-inquiry-badge dsh-inquiry-badge-pending',
          title: pendingText !== '' ? tr('待继续：', "To revisit: ") + pendingText : tr('待继续', "To revisit"),
        }, tr('待继续', "To revisit")))
      }
      if (sourceKind !== '' && sourceKind !== 'he_asked') {
        badges.push(React.createElement('span', {
          key: 'source',
          className: 'dsh-inquiry-badge dsh-inquiry-source' + (sourceKind === 'he_asked' ? '' : ' is-caution'),
          title: SOURCE_TITLE()[sourceKind] || sourceKind, 'data-source-kind': sourceKind,
        }, tr('来源：', "Source: ") + (SOURCE_TEXT()[sourceKind] || sourceKind)))
      }
      if (e.needsReview === true) {
        badges.push(React.createElement('span', { key: 'review', className: 'dsh-inquiry-badge dsh-inquiry-badge-review', title: tr('这条疑问可能是从陈述里提炼的', "This question may have been inferred from a statement") }, tr('待复核', "Review needed")))
      }
      kids.push(React.createElement('div', { key: 'badges', className: 'dsh-inquiry-badges' }, badges))
      var title = safeText(e.question) || objectName || tr('未命名记录', "Untitled record")
      if (depth !== 'index') kids.push(React.createElement('div', { key:'q', className:'dsh-inquiry-entry-q' }, title))
      if (Array.isArray(e.domains) && e.domains.length) kids.push(React.createElement('div', {key:'tags',className:'dsh-inquiry-tags'}, e.domains.map(function (name) {
        var inferred = (e.inferredDomains || []).indexOf(name) >= 0
        if (inferred && /^(计算|代数)复杂性$/.test(name) && e.domains.indexOf(name.slice(0,-1)+'度')>=0) return null
        if (inferred && /^(计算|代数)复杂度$/.test(name) && e.domains.indexOf(name.slice(0,-1)+'性')>=0 &&
          e.inferredDomains.indexOf(name.slice(0,-1)+'性')<0) return null
        var label = (name === e.primaryDomain ? tr('主标签', "Primary tag") : tr('相关标签', "Related tags")) + (inferred ? tr(' · 自动补充', " · Inferred") : tr(' · 原始记录', " · Recorded"))
        return React.createElement('button', {key:name,type:'button',className:'dsh-inquiry-object',
          title:label, onClick:function () { toggleDomain(name) }},
          (name === e.primaryDomain ? tr('主 · ', "Primary · ") : '') + name + (inferred ? '⁺' : ''))
      })))
      if (objectName !== '') {
        kids.push(React.createElement('button', {
          key: 'object', type: 'button',
          className: 'dsh-inquiry-object' + (focusObject === objectName ? ' is-on' : ''),
          'aria-pressed': focusObject === objectName ? 'true' : 'false',
          title: focusObject === objectName ? tr('再点一次撤销对象筛选', "Click again to clear this object filter") : tr('只看对象「', "Show only “") + objectName + tr('」的线', "”"),
          onClick: function () { focusObjectByName(objectName) },
        }, tr('对象：', "Object: ") + objectName))
      } else {
        kids.push(React.createElement('div', { key: 'object', className: 'dsh-inquiry-viewer-meta' }, tr('对象：未标', "Object unspecified")))
      }

      if (sourceKind === 'reconstructed') {
        var h = React.createElement
        var draftId = e.questionId || e.id
        var expanded = draftOpen[0] === draftId
        kids.push(h('div',{key:'ask-'+draftId,className:'dsh-inquiry-entry-block'},
          h('button',{type:'button',className:'dsh-inquiry-pill','aria-expanded':expanded,
            onClick:function(){draftOpen[1](expanded?'':draftId)}},tr('换成我的问法','Put it in my words')),
          expanded && h('div',null,
          h('p',null,tr('哪一个词不贴切？可以只写半句。草稿不写入学习库，离开前请复制到对话。','Which word feels wrong? A fragment is fine. Copy the draft into chat before changing views.')),
          h('textarea',{rows:4,style:{width:'100%',font:'inherit',color:'inherit',background:'transparent',resize:'vertical'},
            'aria-label':tr('我的疑问草稿','My question draft'),
            onChange:function(event){questionDrafts.current.set(draftId,event.target.value)},
            defaultValue:questionDrafts.current.has(draftId)?questionDrafts.current.get(draftId):tr('关于候选疑问 ','About the suggested question ')+draftId+tr('，我想问的是：',', what I want to ask is ')}),
          h('button',{type:'button',className:'dsh-inquiry-pill',onClick:function(ev){
            var button=ev.currentTarget
            var input=button.previousElementSibling
            input.focus();input.select()
            var feedback=button.nextElementSibling
            feedback.textContent=tr('已选中，可手动复制。','Selected for manual copying.')
            if(navigator.clipboard && navigator.clipboard.writeText)
              navigator.clipboard.writeText(input.value).then(function(){feedback.textContent=tr('已复制，请粘贴到对话。','Copied. Paste into chat.')},function(){})
          }},tr('复制草稿','Copy draft')),h('small',{role:'status'}))))
      }
      var resultText = safeText(e.result)
      if (statusValue !== 'unanswered') kids.push(React.createElement('div', { key: 'result', className: 'dsh-inquiry-entry-result' },
        tr('结果：', "Result: ") + (resultText !== '' ? resultText : (statusValue === 'unanswered' ? tr('（还没回答）', "(Unanswered)") : tr('（还没写结果）', "(No result recorded)")))))

      if (statusValue === 'unanswered') {
        kids.push(React.createElement('div', { key: 'unanswered', className: 'dsh-inquiry-entry-block dsh-inquiry-viewer-meta' },
          tr('未答：还没有记录对应的解答。', "No answer has been recorded yet.")))
      }

      if (depth !== 'index') {
        var connection = safeText(e.connection)
        if (connection !== '') {
          kids.push(React.createElement('div', { key: 'connection', className: 'dsh-inquiry-entry-block dsh-inquiry-entry-connection' }, [
            React.createElement('span', { key: 'l', className: 'dsh-inquiry-block-label' }, tr('连接：', "Reasoning: ")),
            React.createElement('span', { key: 't' }, connection),
          ]))
        }
        var grounds = Array.isArray(e.grounds) ? e.grounds : []
        if (grounds.length > 0) {
          kids.push(React.createElement('div', { key: 'grounds', className: 'dsh-inquiry-entry-grounds' }, [
            React.createElement('div', { key: 'label', className: 'dsh-inquiry-block-label' }, tr('根据 · ', "Ground · ") + grounds.length),
            React.createElement('ul', { key: 'list', className: 'dsh-inquiry-ground-list' }, grounds.map(function (ground, gi) {
              return groundElement(React, ground, (ground && ground.id) || ('g' + gi))
            })),
          ]))
        } else if (statusValue !== 'unanswered') {
          kids.push(React.createElement('div', { key: 'grounds-empty', className: 'dsh-inquiry-entry-block dsh-inquiry-entry-muted' }, tr('根据：还没有挂根据', "No grounds linked")))
        }
        var openText = safeText(e.open !== undefined && e.open !== null ? e.open : e.openText)
        if (openText !== '') {
          kids.push(React.createElement('div', { key: 'open', className: 'dsh-inquiry-entry-block dsh-inquiry-entry-open' }, [
            React.createElement('span', { key: 'l', className: 'dsh-inquiry-block-label' }, tr('未决：', "Open: ")),
            React.createElement('span', { key: 't' }, openText),
          ]))
        }
      }
      var sourceId = e.kind === 'question' ? e.lineId || e.answerId || e.id : e.id
      kids.push(React.createElement(OriginalMessages, { key:sourceId, id:sourceId }))

      var alternatives = Array.isArray(e.alternatives) ? e.alternatives : []
      if (alternatives.length > 0) {
        kids.push(React.createElement('div', { key: 'alternatives', className: 'dsh-inquiry-entry-alternatives' }, [
          React.createElement('div', { key: 'label', className: 'dsh-inquiry-block-label' }, tr('其它线 · ', "Other explanations · ") + alternatives.length),
          React.createElement('ul', { key: 'list', className: 'dsh-inquiry-alternative-list' }, alternatives.map(renderAlternative)),
        ]))
      }

      if (depth === 'genesis') {
        var quote = safeText(e.quote)
        if (quote !== '') {
          kids.push(React.createElement('blockquote', { key: 'quote', className: 'dsh-inquiry-entry-quote' }, [
            React.createElement('span', { key: 'l', className: 'dsh-inquiry-block-label' }, tr('原话：', "Original: ")),
            React.createElement('span', { key: 't' }, quote),
          ]))
        }
        if (e.situation) kids.push(React.createElement('div', { key: 'situation', className: 'dsh-inquiry-entry-block' }, tr('尝试与提示：', "Attempts and hints: ") + safeText(e.situation)))
        if (e.response) kids.push(React.createElement('div', { key: 'response', className: 'dsh-inquiry-entry-block' }, tr('反应记录：', "Response: ") + safeText(e.response)))
        var intent = safeText(e.intent)
        if (intent !== '') {
          kids.push(React.createElement('div', { key: 'intent', className: 'dsh-inquiry-entry-block dsh-inquiry-entry-intent' }, [
            React.createElement('span', { key: 'l', className: 'dsh-inquiry-block-label' }, tr('意向：', "Intent: ")),
            React.createElement('span', { key: 't' }, intent),
          ]))
        }
        var objectType = safeText(e.objectType)
        if (objectType !== '') {
          kids.push(React.createElement('div', { key: 'objectType', className: 'dsh-inquiry-entry-block dsh-inquiry-entry-type' }, [
            React.createElement('span', { key: 'l', className: 'dsh-inquiry-block-label' }, tr('对象类型：', "Object type: ")),
            React.createElement('span', { key: 't' }, objectType),
          ]))
        }
        var links = Array.isArray(e.links) ? e.links : []
        if (links.length > 0) {
          kids.push(React.createElement('div', { key: 'links', className: 'dsh-inquiry-entry-links' }, [
            React.createElement('div', { key: 'label', className: 'dsh-inquiry-block-label' }, tr('关系', "Relation")),
            React.createElement('ul', { key: 'list', className: 'dsh-inquiry-link-list' }, links.map(function (link, linkIndex) {
              var lk = link && typeof link === 'object' ? link : {}
              return React.createElement('li', { key: 'link-' + linkIndex, className: 'dsh-inquiry-link' }, [
                React.createElement('span', { key: 'kind', className: 'dsh-inquiry-link-kind' }, LINK_KIND_TEXT()[safeText(lk.kind)] || safeText(lk.kind) || tr('关系', "Relation")),
                React.createElement('span', { key: 'to' }, ' → ' + (safeText(lk.toQuestion) || safeText(lk.toLine) || tr('（未找到目标线）', "(Target explanation missing)"))),
                safeText(lk.note) !== '' ? React.createElement('span', { key: 'note', className: 'dsh-inquiry-viewer-meta' }, '（' + safeText(lk.note) + '）') : null,
              ])
            })),
          ]))
        }
        var idBits = []
        var lineId = e.kind === 'question' ? e.lineId : e.id
        if (safeText(lineId) !== '') idBits.push(tr('线 ', "Line ") + safeText(lineId))
        if (safeText(e.questionId) !== '') idBits.push(tr('疑问 ', "Question ") + safeText(e.questionId))
        if (safeText(e.answerId) !== '') idBits.push(tr('回答 ', "Answer ") + safeText(e.answerId))
        idBits.push(tr('消息 ', "Message ") + (safeText(e.messageId) || tr('未绑定', "Unlinked")))
        kids.push(React.createElement('details', { key: 'ids', className: 'dsh-inquiry-entry-ids' }, [
          React.createElement('summary', { key:'summary', style:{ cursor:'pointer' } }, tr('查看来源编号', "Show source IDs")),
          idBits.join(' · '),
        ]))
      }

      var entryClass = 'dsh-inquiry-viewer-entry dsh-inquiry-entry' + (level > 0 ? ' is-followup' : '') + (statusValue === 'unanswered' ? ' is-unanswered' : '')
      if (depth === 'index') kids.unshift(React.createElement('summary', { key:'summary', className:'dsh-inquiry-row' },
        React.createElement('span', {className:'dsh-inquiry-row-title'}, title),
        React.createElement('small', null, (alternatives.length ? (alternatives.length + 1) + tr(' 条线 · ', " lines · ") : '') +
          (e.pending || statusValue === 'unanswered' ? tr('待继续 · ', "To revisit · ") : '') + safeText(e.date))))
      return React.createElement(depth === 'index' ? 'details' : 'article', {
        key: safeText(e.id) || ('entry-' + index),
        className: entryClass,
        'data-entry-id': safeText(e.id),
        'data-depth': depth,
        style: level > 0 ? { marginLeft: Math.min(level, 6) * 16 + 'px' } : undefined,
      }, kids)
    }

    function renderGroup(group, groupIndex) {
      if (!group || typeof group !== 'object') return null
      var key = group.key !== undefined && group.key !== null ? String(group.key) : ('g-' + groupIndex)
      if (depth === 'map') {
        var objects = Array.isArray(group.objects) ? group.objects : []
        var mapKids = [
          React.createElement('div', { key: 'head', className: 'dsh-inquiry-viewer-group-head' }, [
            React.createElement('div', { key: 'title', className: 'dsh-inquiry-viewer-group-title' }, safeText(group.label) || safeText(group.title) || key),
            React.createElement('span', { key: 'meta', className: 'dsh-inquiry-viewer-meta' },
              countText(Number(group.count) || 0, ' 条线', 'line') + tr(' · 未答 ', " · Unanswered ") + (group.unanswered || 0) + tr(' · 仅回答 ', " · Answer only ") + (group.answerOnly || 0) + ' · ' + countText((Number(group.sessions) || 0), ' 个会话', 'session')),
          ]),
        ]
        if (objects.length > 0) {
          var chips = objects.map(function (name, objectIndex) {
            var label = safeText(name)
            return React.createElement('button', {
              key: 'obj-' + objectIndex, type: 'button',
              className: 'dsh-inquiry-object dsh-inquiry-object-chip' + (focusObject === label ? ' is-on' : ''),
              title: tr('只看对象「', "Show only “") + label + tr('」的线', "”"),
              onClick: function () { focusObjectByName(label); setDepth('index') },
            }, label)
          })
          mapKids.push(React.createElement('div',{key:'objects',className:'dsh-inquiry-objects'},chips.slice(0,8)))
          if (chips.length > 8) mapKids.push(React.createElement('details',{key:'more'},
            React.createElement('summary',{className:'dsh-inquiry-row'},tr('其余 ', "More (") + (chips.length - 8) + tr(' 个对象', " objects)")),
            React.createElement('div',{className:'dsh-inquiry-objects'},chips.slice(8))))
        }
        return React.createElement('section', { key: 'group-' + key, className: 'dsh-inquiry-viewer-group dsh-inquiry-map-group', 'data-group': key }, mapKids)
      }
      var entries = Array.isArray(group.entries) ? group.entries : []
      if (axis === 'topic' && depth === 'index') {
        var preview = Array.from(new Set(entries.map(function(e){ return e.object }).filter(Boolean))).slice(0,4)
        return React.createElement('details', {key:'topic-'+key, className:'dsh-inquiry-topic',
          open:groups.length === 1 || !!term[0] || domains.length > 0 || pending, 'data-group':key},
          React.createElement('summary', {className:'dsh-inquiry-row'},
            React.createElement('strong', null, group.title || key),
            React.createElement('span', {className:'dsh-inquiry-row-title'}, preview.join(' · ')),
            React.createElement('small', null, countText(entries.length, ' 条', 'record'))),
          entries.map(renderEntry))
      }
      var subtitle = safeText(group.subtitle)
      var ambiguous = axis === 'followup' && /歧义|未接上/.test(subtitle)
      return React.createElement('section', { key: 'group-' + key, className: 'dsh-inquiry-viewer-group', 'data-group': key }, [
        React.createElement('div', { key: 'head', className: 'dsh-inquiry-viewer-group-head' }, [
          React.createElement('div', { key: 'title', className: 'dsh-inquiry-viewer-group-title' }, axis === 'followup' && (parts.length || (entries[0] && entries[0].question === group.title)) ? tr('追问记录', "Follow-ups") : safeText(group.title) || safeText(group.label) || key),
          subtitle !== '' ? React.createElement('span', {
            key: 'subtitle',
            className: 'dsh-inquiry-viewer-group-sub' + (ambiguous ? ' is-warning' : ''),
          }, subtitle) : null,
        ]),
        entries.map(function (entry, entryIndex) { return renderEntry(entry, entryIndex) }),
      ])
    }

    function renderSessions(current) {
      var sessions = current && Array.isArray(current.sessions) ? current.sessions : []
      if (sessions.length === 0) return null
      return React.createElement('section', { key: 'sessions', className: 'dsh-inquiry-viewer-group' }, [
        React.createElement('div', { key: 'title', className: 'dsh-inquiry-viewer-group-title' }, tr('会话', "Sessions")),
      ].concat(sessions.map(function (session, index) {
        var when = formatSessionTime(session.lastAt)
        return React.createElement('div', { key: 'session-' + index, className: 'dsh-inquiry-session' },
          (safeText(session.topic) || tr('未标主题', "Untagged")) + ' · ' + countText(Number(session.lines) || 0, ' 条线', 'line') + tr(' · 未答 ', " · Unanswered ") + (session.unanswered || 0) + tr(' · 仅回答 ', " · Answer only ") + (session.answerOnly || 0) + (when !== '' ? tr(' · 最后 ', " · Last active ") + when : ''))
      })))
    }

    var selected = sessions.find(function (s) { return s.id === sessionId })
    var scopeTitle = sessionId ? (selected && selected.topic || tr('指定会话', "Selected session")) : tr('全部会话', "All sessions")
    var headerNode = React.createElement('header', { key: 'head', className: 'dsh-inquiry-viewer-head' }, [
      React.createElement('div', { key: 'titles', className: 'dsh-inquiry-viewer-titles' }, [
        React.createElement('div', { key: 'eyebrow', className: 'dsh-inquiry-viewer-eyebrow' }, tr('问学', "Inquiry")),
        React.createElement('h2', { key: 'title', id: 'dsh-inquiry-viewer-title', className: 'dsh-inquiry-viewer-title' }, atlasMode[0] ? 'Atlas' : tr('学习视图', "Learning view")),
        React.createElement('div', { key: 'summary', className: 'dsh-inquiry-viewer-summary' },
          [AXIS_LABELS()[axis] || axis, partLabel ? tr('只看', "Show only · ") + partLabel : DEPTH_LABELS()[depth] || depth, scopeTitle]
            .concat(atlasMode[0] ? [tr('第 ', 'Page ')+(offset/PAGE_SIZE+1)+tr(' 页','')].concat(domains,term[0] ? [term[0]] : []) : [])
            .concat(questionSet !== '' ? [tr('问题集', "Question set")] : [])
            .concat(pending ? [tr('待继续', "To revisit")] : [])
            .concat(focusObject !== '' ? [tr('对象：', "Object: ") + focusObject] : [])
            .join(' · ')),
      ]),
      depth !== 'map' && React.createElement('button', {
        key:'atlas',type:'button',className:'dsh-inquiry-viewer-refresh','aria-pressed':atlasMode[0],
        title:tr('按当前页的疑问和理解线查看关系','Explore questions and lines on this page'),
        onClick:function(){ atlasMode[1](!atlasMode[0]) },
      }, atlasMode[0] ? tr('返回列表','Back to list') : 'Atlas'),
      React.createElement('button', {
        key: 'refresh', type: 'button', className: 'dsh-inquiry-viewer-refresh',
        onClick: function () { setRefresh(function (value) { return value + 1 }) },
        disabled: loading,
      }, tr('刷新', "Refresh")),
    ])

    var filterBar = null
    if (pending || focusObject !== '') {
      var chips = []
      if (pending) {
        chips.push(React.createElement('button', {
          key: 'pending', type: 'button', className: 'dsh-inquiry-filter-chip',
          'aria-label': tr('清除待继续筛选', "Clear the revisit filter"), title: tr('撤销「待继续」筛选', "Clear the revisit filter"),
          onClick: function () { setPending(false) },
        }, tr('待继续 ×', "To revisit ×")))
      }
      if (focusObject !== '') {
        chips.push(React.createElement('button', {
          key: 'object', type: 'button', className: 'dsh-inquiry-filter-chip',
          'aria-label': tr('清除对象筛选', "Clear the object filter"), title: tr('撤销对象筛选', "Clear the object filter"),
          onClick: function () { setFocusObject('') },
        }, tr('对象：', "Object: ") + focusObject + ' ×'))
      }
      chips.push(React.createElement('button', {
        key: 'all', type: 'button', className: 'dsh-inquiry-filter-clear',
        onClick: clearTemporaryFilters,
      }, tr('清除临时筛选', "Clear temporary filters")))
      filterBar = React.createElement('div', {
        key: 'filterbar', className: 'dsh-inquiry-filter-bar', role: 'status', 'aria-label': tr('当前临时筛选', "Active temporary filters"),
      }, [React.createElement('span', { key: 'label', className: 'dsh-inquiry-filter-bar-label' }, tr('临时筛选', "Temporary filters"))].concat(chips))
    }

    var axisRow = React.createElement('div', { key: 'axis', className: 'dsh-inquiry-tab-row', role: 'group', 'aria-label': tr('分组', "Group by") }, AXES().map(function (pair) {
      var locked = depth === 'map' && pair[0] !== 'topic'
      return React.createElement('button', {
        disabled: locked, title: locked ? tr('地图按主题汇总，切换分组不会改变结果', "The map groups by topic. Other groupings give the same result.") : undefined,
        key: pair[0], type: 'button',
        className: 'dsh-inquiry-viewer-tab' + (axis === pair[0] ? ' is-on' : ''),
        'aria-pressed': axis === pair[0] ? 'true' : 'false',
        onClick: function () { setAxis(pair[0]) },
      }, pair[1])
    }))
    var depthRow = React.createElement('div', { key: 'depth', className: 'dsh-inquiry-tab-row', role: 'group', 'aria-label': tr('读法', "View") }, DEPTHS().map(function (pair) {
      return React.createElement('button', {
        key: pair[0], type: 'button',
        className: 'dsh-inquiry-viewer-tab' + (depth === pair[0] ? ' is-on' : ''),
        'aria-pressed': depth === pair[0] ? 'true' : 'false',
        onClick: function () { partState[1]([]); setDepth(pair[0]) },
      }, pair[1])
    }))
    var partRow = React.createElement('div', {key:'parts',className:'dsh-inquiry-tab-row',role:'group','aria-label':tr('只看', "Show only")}, PARTS().map(function(pair) {
      var active = parts.indexOf(pair[0]) >= 0
      return React.createElement('button', {
        key:pair[0], type:'button', className:'dsh-inquiry-viewer-tab' + (active ? ' is-on' : ''),
        'aria-pressed':active ? 'true' : 'false',
        onClick:function(){partState[1](active ? parts.filter(function(k){return k !== pair[0]}) : parts.concat(pair[0]))}
      },pair[1])
    }))
    var scopeOptions = [{ id: '', label: tr('全部会话', "All sessions"), search: tr('全部会话', "All sessions") }].concat(sessions.map(function (session) {
      var label = [session.topic || tr('未标主题', "Untagged"), formatSessionTime(session.lastAt), session.id.slice(-6)].filter(Boolean).join(' · ')
      return { id: session.id, label: label, search: (label + ' ' + session.id).toLowerCase() }
    }))
    var scopeTerms = searchTerms(scopeQuery)
    var scopeMatches = scopeOptions.filter(function (item) {
      return scopeTerms.every(function (queryTerm) { return item.search.indexOf(queryTerm) >= 0 })
    })
    var scopeDisplay = scopeOptions.filter(function (item) { return item.id === sessionId })[0] || scopeOptions[0]
    var scopeListId = 'dsh-inquiry-scope-options'
    function openScopePicker() {
      var current = 0
      for (var i = 0; i < scopeOptions.length; i++) {
        if (scopeOptions[i].id === sessionId) current = i
      }
      setScopeQuery('')
      setScopeActive(current)
      setScopeOpen(true)
    }
    function closeScopePicker() {
      setScopeOpen(false)
      setScopeQuery('')
      setScopeActive(0)
    }
    function chooseScope(id) {
      setSessionId(id)
      setQuestionSet('')
      clearTemporaryFilters()
      setScopeOpen(false)
      setScopeQuery('')
      setScopeActive(0)
    }
    function onScopeKeyDown(event) {
      var key = event.key
      if (!key) return
      if (key === 'Escape') {
        if (event.preventDefault) event.preventDefault()
        closeScopePicker()
        return
      }
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        if (event.preventDefault) event.preventDefault()
        if (!scopeOpen) {
          openScopePicker()
          return
        }
        if (!scopeMatches.length) return
        setScopeActive(function (index) {
          if (key === 'ArrowDown') return (index + 1) % scopeMatches.length
          return (index - 1 + scopeMatches.length) % scopeMatches.length
        })
        return
      }
      if (key === 'Enter' && !event.isComposing && !(event.nativeEvent && event.nativeEvent.isComposing)) {
        if (event.preventDefault) event.preventDefault()
        if (!scopeOpen) {
          openScopePicker()
          return
        }
        var picked = scopeMatches[scopeActive] || scopeMatches[0]
        if (picked) chooseScope(picked.id)
      }
    }
    function onScopeBlur(event) {
      var currentTarget = event && event.currentTarget
      var related = event && event.relatedTarget
      if (currentTarget && related && typeof currentTarget.contains === 'function' && currentTarget.contains(related)) return
      closeScopePicker()
    }
    var scopeRow = React.createElement('div', {
      key: 'scope', className: 'dsh-inquiry-picker' + (scopeOpen ? ' is-open' : ''), 'data-picker': 'scope', onBlur: onScopeBlur,
    }, [
      React.createElement('div', { key: 'control', className: 'dsh-inquiry-picker-control' }, [
        React.createElement('input', {
          key: 'input', type: 'search', role: 'combobox', className: 'dsh-inquiry-picker-input',
          'aria-label': tr('会话范围', "Session scope"), 'aria-expanded': scopeOpen ? 'true' : 'false',
          'aria-controls': scopeOpen ? scopeListId : undefined, 'aria-autocomplete': 'list',
          'aria-activedescendant': scopeOpen && scopeMatches[scopeActive] ? scopeListId + '-option-' + scopeActive : undefined,
          autoComplete: 'off', placeholder: tr('搜索会话…', "Find a session…"), value: scopeOpen ? scopeQuery : scopeDisplay.label,
          onFocus: function () { if (!scopeOpen) openScopePicker() },
          onClick: function () { if (!scopeOpen) openScopePicker() },
          onChange: function (event) { if (!scopeOpen) setScopeOpen(true); setScopeQuery(event.target.value); setScopeActive(0) },
          onKeyDown: onScopeKeyDown,
        }),
        React.createElement('span', { key: 'caret', className: 'dsh-inquiry-picker-caret', 'aria-hidden': 'true' }, scopeOpen ? '▴' : '▾'),
      ]),
      scopeOpen ? React.createElement('div', { key: 'menu', className: 'dsh-inquiry-picker-menu' }, scopeMatches.length
        ? React.createElement('ul', { key: 'list', id: scopeListId, role: 'listbox', 'aria-label': tr('可选会话', "Available sessions"), className: 'dsh-inquiry-picker-list' },
          scopeMatches.map(function (item, index) {
            var isSelected = item.id === sessionId
            return React.createElement('li', { key: item.id || 'all', role: 'presentation' }, React.createElement('button', {
              id: scopeListId + '-option-' + index, type: 'button', role: 'option', tabIndex: -1,
              className: 'dsh-inquiry-picker-option' + (isSelected ? ' is-selected' : '') + (index === scopeActive ? ' is-active' : ''),
              'aria-selected': isSelected ? 'true' : 'false',
              onMouseDown: function (event) { if (event.preventDefault) event.preventDefault() },
              onMouseEnter: function () { setScopeActive(index) },
              onClick: function () { chooseScope(item.id) },
            }, [
              React.createElement('span', { key: 'mark', className: 'dsh-inquiry-picker-check', 'aria-hidden': 'true' }, isSelected ? '✓' : ''),
              React.createElement('span', { key: 'text', className: 'dsh-inquiry-picker-option-text' }, item.label),
            ]))
          }))
        : React.createElement('div', { key: 'empty', className: 'dsh-inquiry-picker-empty', role: 'status' }, tr('没有匹配会话', "No matching sessions"))) : null,
    ])
    var availableTags = []
    var seenTags = {}
    var rawTags = Array.isArray(tags[0]) ? tags[0] : []
    for (var ti = 0; ti < rawTags.length; ti++) {
      var tagName = safeText(rawTags[ti]).trim()
      if (tagName === '' || seenTags[tagName]) continue
      seenTags[tagName] = true
      availableTags.push(tagName)
    }
    var tagTerms = searchTerms(tagQuery)
    var tagMatches = availableTags.filter(function (name) {
      var haystack = name.toLowerCase()
      return tagTerms.every(function (queryTerm) { return haystack.indexOf(queryTerm) >= 0 })
    })
    var tagListId = 'dsh-inquiry-tag-options'
    function openTagPicker() {
      setTagQuery('')
      setTagActive(0)
      setTagOpen(true)
    }
    function closeTagPicker() {
      setTagOpen(false)
      setTagQuery('')
      setTagActive(0)
    }
    function onTagKeyDown(event) {
      var key = event.key
      if (!key) return
      if (key === 'Escape') {
        if (event.preventDefault) event.preventDefault()
        closeTagPicker()
        return
      }
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        if (event.preventDefault) event.preventDefault()
        if (!tagOpen) {
          openTagPicker()
          return
        }
        if (!tagMatches.length) return
        setTagActive(function (index) {
          if (key === 'ArrowDown') return (index + 1) % tagMatches.length
          return (index - 1 + tagMatches.length) % tagMatches.length
        })
        return
      }
      if (key === 'Enter' && !event.isComposing && !(event.nativeEvent && event.nativeEvent.isComposing)) {
        if (event.preventDefault) event.preventDefault()
        if (!tagOpen) {
          openTagPicker()
          return
        }
        var picked = tagMatches[tagActive]
        if (picked) addDomain(picked)
        setTagQuery('')
        setTagActive(0)
        setTagOpen(true)
      }
    }
    function onTagBlur(event) {
      var currentTarget = event && event.currentTarget
      var related = event && event.relatedTarget
      if (currentTarget && related && typeof currentTarget.contains === 'function' && currentTarget.contains(related)) return
      closeTagPicker()
    }
    var tagChips = domains.length ? React.createElement('div', { key: 'chips', className: 'dsh-inquiry-picker-chips' }, domains.map(function (name) {
      return React.createElement('span', { key: 'chip-' + name, className: 'dsh-inquiry-tag-chip' }, [
        React.createElement('span', { key: 'text', className: 'dsh-inquiry-tag-chip-text' }, name),
        React.createElement('button', {
          key: 'remove', type: 'button', className: 'dsh-inquiry-tag-chip-remove',
          'aria-label': tr('移除标签 ', "Remove tag ") + name, title: tr('移除标签「', "Remove tag “") + name + tr('」', '”'),
          onMouseDown: function (event) { if (event.preventDefault) event.preventDefault() },
          onClick: function () { removeDomain(name) },
        }, '×'),
      ])
    })) : null
    var tagRow = React.createElement('div', {
      key: 'tags', className: 'dsh-inquiry-picker dsh-inquiry-tag-picker' + (tagOpen ? ' is-open' : ''), 'data-picker': 'tags', onBlur: onTagBlur,
    }, [
      tagChips,
      React.createElement('div', { key: 'control', className: 'dsh-inquiry-picker-control' }, [
        React.createElement('input', {
          key: 'input', type: 'search', role: 'combobox', className: 'dsh-inquiry-picker-input',
          'aria-label': tr('领域标签', "Topic tags"), 'aria-expanded': tagOpen ? 'true' : 'false',
          'aria-controls': tagOpen ? tagListId : undefined, 'aria-autocomplete': 'list',
          'aria-activedescendant': tagOpen && tagMatches[tagActive] ? tagListId + '-option-' + tagActive : undefined,
          autoComplete: 'off', placeholder: domains.length ? tr('继续搜索或添加标签…', "Add another tag…") : tr('搜索标签…', "Find a tag…"), value: tagQuery,
          onFocus: function () { if (!tagOpen) openTagPicker() },
          onClick: function () { if (!tagOpen) openTagPicker() },
          onChange: function (event) { if (!tagOpen) setTagOpen(true); setTagQuery(event.target.value); setTagActive(0) },
          onKeyDown: onTagKeyDown,
        }),
        React.createElement('span', { key: 'caret', className: 'dsh-inquiry-picker-caret', 'aria-hidden': 'true' }, tagOpen ? '▴' : '▾'),
      ]),
      tagOpen ? React.createElement('div', { key: 'menu', className: 'dsh-inquiry-picker-menu' },
        tagMatches.length ? React.createElement('ul', { key: 'list', id: tagListId, role: 'listbox', 'aria-label': tr('可选标签', "Available tags"), className: 'dsh-inquiry-picker-list' },
          tagMatches.map(function (name, index) {
            var isSelected = domains.indexOf(name) >= 0
            return React.createElement('li', { key: 'tag-' + name, role: 'presentation' }, React.createElement('button', {
              id: tagListId + '-option-' + index, type: 'button', role: 'option', tabIndex: -1,
              className: 'dsh-inquiry-picker-option' + (isSelected ? ' is-selected' : '') + (index === tagActive ? ' is-active' : ''),
              'aria-selected': isSelected ? 'true' : 'false', 'aria-disabled': isSelected ? 'true' : undefined,
              disabled: isSelected,
              onMouseDown: function (event) { if (event.preventDefault) event.preventDefault() },
              onMouseEnter: function () { setTagActive(index) },
              onClick: function () {
                if (isSelected) return
                addDomain(name)
                setTagQuery('')
                setTagActive(0)
                setTagOpen(true)
              },
            }, [
              React.createElement('span', { key: 'mark', className: 'dsh-inquiry-picker-check', 'aria-hidden': 'true' }, isSelected ? '✓' : ''),
              React.createElement('span', { key: 'text', className: 'dsh-inquiry-picker-option-text' }, name),
            ]))
          }))
        : React.createElement('div', { key: 'empty', className: 'dsh-inquiry-picker-empty', role: 'status' },
          availableTags.length ? tr('没有匹配标签', "No matching tags") : tr('还没有可筛选的标签', "No tags available yet"))) : null,
    ])
    var setField = null
    if (sets.length > 0) {
      var setButtons = [React.createElement('button', {
        key: 'none', type: 'button',
        className: 'dsh-inquiry-viewer-tab' + (questionSet === '' ? ' is-on' : ''),
        'aria-pressed': questionSet === '' ? 'true' : 'false',
        onClick: function () { setQuestionSet('') },
      }, tr('全部', "All"))].concat(sets.map(function (set) {
        var sid = safeText(set.id)
        return React.createElement('button', {
          key: 'set-' + sid, type: 'button',
          className: 'dsh-inquiry-viewer-tab' + (questionSet === sid ? ' is-on' : ''),
          'aria-pressed': questionSet === sid ? 'true' : 'false',
          title: sid,
          onClick: function () {
            if (questionSet === sid) {
              setQuestionSet('')
            } else {
              setQuestionSet(sid)
              setSessionId('')
            }
          },
        }, (safeText(set.name) || tr('未命名', "Untitled")) + ' · ' + (Number(set.count) || 0))
      }))
      setField = sideField('sets', tr('问题集', "Question set"), React.createElement('div', { key: 'set-row', className: 'dsh-inquiry-tab-row', role: 'group', 'aria-label': tr('问题集', "Question set") }, setButtons))
    }

    var perspectiveSection = React.createElement('section', {
      key: 'perspective', className: 'dsh-inquiry-side-section', 'aria-label': tr('视角', "Explore"),
    }, [
      React.createElement('div', { key: 'heading', className: 'dsh-inquiry-side-heading' }, [
        React.createElement('span', { key: 't' }, tr('视角', "Explore")),
        React.createElement('span', { key: 'h', className: 'dsh-inquiry-side-hint' }, tr('选一种读法，或自由组合内容', "Choose a view or combine fields")),
      ]),
      sideField('depth', tr('读法', "View"), depthRow),
      sideField('axis', tr('分组', "Group by"), axisRow),
      depth === 'map' ? React.createElement('div',{key:'map-hint',className:'dsh-inquiry-mode-note'},
        tr('地图按主标签汇总，其他分组效果相同。', "The map always groups by primary tag.")) : null,
      sideField('parts', tr('只看 · 可多选', "Show only · Select any"), partRow),
      parts.length ? React.createElement('div',{key:'parts-hint',className:'dsh-inquiry-mode-note'},
        tr('选择读法或取消全部选项即可恢复。', "Pick a view or clear all fields to reset.")) : null,
      sideField('scope', tr('范围', "Scope"), scopeRow),
      sideField('domain', tr('标签 · ⁺ 表示自动补充', "Tags · ⁺ means inferred"), tagRow),
      React.createElement('div', { key: 'tags-hint', className: 'dsh-inquiry-mode-note' }, tr('可连续添加标签；多个标签须同时命中。', "Add tags to require all of them.")),
      setField,
    ])

    var filterChildren = [
      React.createElement('div', { key: 'heading', className: 'dsh-inquiry-side-heading' }, [
        React.createElement('span', { key: 't' }, tr('临时筛选', "Temporary filters")),
        React.createElement('span', { key: 'h', className: 'dsh-inquiry-side-hint' }, tr('只收窄这次结果', "Narrow these results")),
      ]),
      React.createElement('button', {
        key: 'pending', type: 'button',
        className: 'dsh-inquiry-filter-btn' + (pending ? ' is-on' : ''),
        'aria-pressed': pending ? 'true' : 'false',
        title: tr('未答、本人不理解、未决或根据待复核', "Unanswered, unclear, open or awaiting review of grounds"),
        onClick: function () { setPending(!pending) },
      }, [
        React.createElement('span', { key: 'dot', className: 'dsh-inquiry-filter-dot' }),
        React.createElement('span', { key: 't' }, tr('待继续', "To revisit")),
      ]),
      React.createElement('div', { key: 'hint', className: 'dsh-inquiry-side-note' }, tr('未答、不理解、未决或根据待复核。', "Unanswered, unclear, open or awaiting review of grounds.")),
    ]
    if (focusObject !== '') {
      filterChildren.push(React.createElement('div', { key: 'focus', className: 'dsh-inquiry-focus' }, [
        React.createElement('span', { key: 't', className: 'dsh-inquiry-focus-text' }, tr('对象：', "Object: ") + focusObject),
        React.createElement('button', {
          key: 'x', type: 'button', className: 'dsh-inquiry-focus-clear',
          'aria-label': tr('清除对象筛选', "Clear the object filter"), title: tr('撤销对象筛选', "Clear the object filter"),
          onClick: function () { setFocusObject('') },
        }, '×'),
      ]))
    } else {
      filterChildren.push(React.createElement('div', { key: 'hint2', className: 'dsh-inquiry-side-note' }, tr('点对象名聚焦，点标签跨会话查找。', "Select an object to focus on it or a tag to search across sessions.")))
    }
    if (pending || focusObject !== '') {
      filterChildren.push(React.createElement('button', {
        key: 'clear', type: 'button', className: 'dsh-inquiry-filter-clear',
        onClick: clearTemporaryFilters,
      }, tr('清除临时筛选', "Clear temporary filters")))
    }
    var filterSection = React.createElement('section', {
      key: 'filter', className: 'dsh-inquiry-side-section dsh-inquiry-side-filter', 'aria-label': tr('临时筛选', "Temporary filters"),
    }, filterChildren)

    var asideNode = React.createElement('aside', { key: 'aside', className: 'dsh-inquiry-viewer-side' }, [perspectiveSection, filterSection])

    var body = []
    if (currentView === null) {
      if (failure !== '') {
        body.push(React.createElement('div', {
          key: 'error', className: 'dsh-inquiry-viewer-empty dsh-inquiry-viewer-error', role: 'alert',
        }, [
          React.createElement('span', { key: 'm' }, failure),
          React.createElement('button', {
            key: 'retry', type: 'button', className: 'dsh-inquiry-viewer-tab',
            onClick: function () { setRefresh(function (value) { return value + 1 }) },
          }, tr('重试', "Retry")),
        ]))
      } else {
        body.push(React.createElement('div', { key: 'loading', className: 'dsh-inquiry-viewer-empty dsh-inquiry-loading' }, tr('载入中…', "Loading…")))
      }
    } else {
      if (tags[0] === null) body.push(React.createElement('div', {key:'restart',role:'alert'},
        tr('问学后台仍是旧版，请重启 DSH 后使用检索、标签和原文。', "Restart DSH to update the Inquiry backend and enable search, tags and original messages.")))
      if (offset || currentView.truncated) {
        function navigate(next) { page[1]({key:baseKey,offset:next}) }
        body.push(React.createElement('div', { key:'pages',className:'dsh-inquiry-tags' },
          React.createElement('button',{type:'button',className:'dsh-inquiry-viewer-tab',disabled:!offset,onClick:function(){navigate(Math.max(0,offset-PAGE_SIZE))}},tr('上一页', "Previous")),
          tr('第 ', "Page ") + (offset/PAGE_SIZE+1) + tr(' 页 · 本页 ', " · Showing ") + countText(viewEntryCount(currentView), ' 条', 'record'),
          React.createElement('button',{type:'button',className:'dsh-inquiry-viewer-tab',disabled:!currentView.truncated || !tags[0],onClick:function(){navigate(offset+PAGE_SIZE)}},tr('下一页', "Next"))))
      }
      if (groups.length === 0) {
        body.push(React.createElement('div', { key: 'empty', className: 'dsh-inquiry-viewer-empty' }, parts.length ? tr('当前范围没有所选内容。试试其他标签或读法。', "No matching fields. Try other tags or a different view.") : term[0] || domains.length ? tr('没有匹配记录，试试减少关键词或清除标签。', "No matches. Try fewer keywords or remove a tag.") : pending ? tr('当前范围内没有待继续的问题。', "Nothing to revisit in this selection.") : (focusObject || questionSet || sessionId) ? tr('此范围内还没有记录，试试切换到全部会话。', "No records here yet. Try All sessions.") : tr('还没有学习记录。在求索模式提出问题，记录后回到这里刷新即可。', "No records yet. Ask a question in Inquiry mode, then refresh once it has been recorded.")))
      }
      for (var gi = 0; gi < groups.length; gi++) body.push(renderGroup(groups[gi], gi))
      if (depth === 'map') {
        var sessionNodes = renderSessions(currentView)
        if (sessionNodes !== null) body.push(sessionNodes)
      }
    }

    var mainHead = React.createElement('div', { key: 'main-head', className: 'dsh-inquiry-viewer-main-head' }, [
      React.createElement('span', { key: 't', className: 'dsh-inquiry-viewer-main-title' }, partLabel || (depth === 'map' ? tr('主题地图', "Topic map") : tr('理解线', "Lines of understanding"))),
      groups.length > 0 ? React.createElement('span', { key: 'count', className: 'dsh-inquiry-viewer-meta' }, countText(groups.length, ' 组', 'group')) : null,
      loading ? React.createElement('span', { key: 'refreshing', className: 'dsh-inquiry-viewer-loading-inline' }, tr('刷新中…', "Refreshing…")) : null,
    ])
    var searchBar = React.createElement('div',{key:'search',className:'dsh-inquiry-search'},
      React.createElement('input',{type:'search','aria-label':tr('搜索学习记录', "Search learning records"),maxLength:300,
        placeholder:tr('搜索记录、原话、结果或根据，空格分词', "Search records, quotes, results or grounds"),value:search[0],
        onChange:function(e){search[1](e.target.value)},
        onKeyDown:function(e){if(e.key==='Enter' && !e.nativeEvent.isComposing) term[1](e.target.value.trim())}}))
    var mainChildren = [searchBar,mainHead].concat(body)
    if (counts) {
      var footText = tr('线 ', "Lines ") + (Number(counts.lines) || 0)
        + tr(' · 疑问 ', " · Questions ") + (Number(counts.questionEvents) || 0)
        + tr(' · 未答 ', " · Unanswered ") + (Number(counts.unanswered) || 0)
        + (axis === 'followup' ? tr(' · 链 ', " · Chains ") + (Number(counts.chains) || 0) : '')
        + tr(' · 根据 ', " · Grounds ") + (Number(counts.grounds) || 0)
        + tr(' · 已理解 ', " · Understood ") + (Number(counts.confirmed) || 0)
        + tr(' · 不理解 ', " · Unclear ") + (Number(counts.rejected) || 0)
        + tr(' · 未决项 ', " · Open ") + (Number(counts.openItems) || 0)
      mainChildren.push(React.createElement('footer', { key: 'counts', className: 'dsh-inquiry-viewer-counts' }, footText))
    }
    var mainNode = React.createElement('main', {
      key: 'main', className: 'dsh-inquiry-viewer-main', 'aria-label': tr('理解线', "Lines of understanding"),
      'aria-busy': loading ? 'true' : 'false',
    }, mainChildren)

    var layout = React.createElement('div', { key: 'layout', className: 'dsh-inquiry-viewer-layout' }, [asideNode, mainNode])

    if (atlasMode[0] && currentView) {
      layout = currentView.atlas
        ? React.createElement(AtlasPage,{key:currentQueryKey,atlas:currentView.atlas})
        : React.createElement('div',{className:'dsh-inquiry-viewer-empty',role:'status'},
          currentView.atlas === null ? tr('本页没有可绘制的疑问。请返回列表调整筛选。','No questions on this page. Return to the list to adjust filters.')
            : tr('请重启 DSH 以加载 Atlas。','Restart DSH to load Atlas.'))
    }
    return React.createElement('div', { className: 'dsh-inquiry-page' },
      React.createElement('section', {
        className: 'dsh-inquiry-viewer', lang: locale, 'aria-labelledby': 'dsh-inquiry-viewer-title',
      }, [headerNode, filterBar, layout]))
  }

  if (typeof window !== 'undefined' && window.__ModuleLoader__ && typeof window.__ModuleLoader__.load === 'function') {
    window.__ModuleLoader__.load({
      id: 'dsh-inquiry',
      factory: function (require) {
        var React = require('react')
        ReactRef = React
        try {
          var primitives = require('@deepseek-ai/dsh-client-ui-primitives/client')
          // MarkdownText 是 React.memo 包装后的组件，typeof 为 object，不能按函数判断。
          MarkdownRef = primitives && primitives.MarkdownText ? primitives.MarkdownText : null
        } catch (error) {
          MarkdownRef = null
        }

        function InquiryFoldDock() {
          var locale = useLanguage()
          React.useEffect(function () {
            var dispose = null
            try {
              dispose = createFold(document)
            } catch (error) {
              console.warn(tr('[dsh-inquiry] 折叠未启用：', "[dsh-inquiry] Folding disabled: "), error)
            }
            return function () {
              if (dispose !== null) {
                try { dispose() } catch (error) { /* ignore */ }
              }
            }
          }, [locale])
          return React.createElement('span', { 'data-dsh-inquiry-dock': '', style: { display: 'none' } })
        }

        return {
          inject: ['slots'],
          apply: function (ctx) {
            var slots = ctx && ctx.slots
            if (!slots || typeof slots.inject !== 'function') {
              console.warn(tr('[dsh-inquiry] slots 未就绪，折叠未启用', "[dsh-inquiry] Slots unavailable. Folding disabled."))
              return function () {}
            }
            var dispose = slots.inject('conversation.composer.dock', function () {
              return slots.register(
                { name: 'conversation.composer.dock', id: 'dsh-inquiry', order: 92 },
                InquiryFoldDock,
              )
            })
            var disposeViewer = slots.inject('main', function () {
              return slots.register({ name: 'main', key: PANEL_ID }, InquiryViewer)
            })
            var disposeLauncher = slots.inject('sidebar.panellist', function () {
              return slots.register({
                name: 'sidebar.panellist', id: PANEL_ID, order: 8, label: function () { return tr('学习视图', "Learning view") },
              }, LearningIcon)
            })
            var disposeStyle = typeof document === 'undefined' ? function () {} : installActionsStyle(document)
            var disposeViewStyle = typeof document === 'undefined' ? function () {} : installViewStyle(document)
            var disposeActions = slots.inject('conversation.chat.assistant-actions', function () {
              return slots.register(
                { name: 'conversation.chat.assistant-actions', id: 'dsh-inquiry-actions', order: 30 },
                InquiryActions,
              )
            })
            return function () {
              try { disposeActions() } catch (error) { /* ignore */ }
              try { disposeLauncher() } catch (error) { /* ignore */ }
              try { disposeViewer() } catch (error) { /* ignore */ }
              try { dispose() } catch (error) { /* ignore */ }
              try { disposeStyle() } catch (error) { /* ignore */ }
              try { disposeViewStyle() } catch (error) { /* ignore */ }
            }
          },
        }
      },
    })
  }
})()
