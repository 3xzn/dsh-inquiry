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

  var FOLD_ATTR = 'data-dsh-inquiry-folded'
  var BAR_ATTR = 'data-dsh-inquiry-bar'
  var STYLE_ID = 'dsh-inquiry-fold-css'
  var TASK_REPLY_RE = /(?:^|\n)\s*问学(反思|整理)[：:]/
  // 0.5.6 及以前的问学回复没有前缀；`已补记`/`整理：` 只有问学用，保留兼容。
  // `无需记忆`/`无需整理` 不在此列：meow-memory 的无操作反思也回「无需记忆」。
  var LEGACY_REPLY_RE = /(?:^|\n)\s*(已补记|整理[：:])/
  var LABEL_REFLECT = '问学 · 学习反思（轮末）'
  var LABEL_DREAM = '问学 · 学习记忆整理（闲置）'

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
            reply = hit[1]
          } else if (reply === '') {
            var legacy = text.match(LEGACY_REPLY_RE)
            if (legacy !== null) reply = legacy[1] === '已补记' ? '反思' : '整理'
          }
        }
      }
      if (hasHuman || !hasTrigger || reply === '') continue
      out[key] = { label: reply === '整理' ? LABEL_DREAM : LABEL_REFLECT }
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
      var bars = barsOf(flow)
      for (var i = 0; i < bars.length; i++) {
        var turnAttr = bars[i].getAttribute(BAR_ATTR)
        if (!Object.prototype.hasOwnProperty.call(turns, turnAttr)) bars[i].remove()
      }
      var rows = rowsOf(flow)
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
          var label = open ? text + ' · 收起' : text
          if (button.textContent !== label) button.textContent = label
          button.setAttribute('aria-expanded', open ? 'true' : 'false')
          button.title = open ? '收起这一轮' : '展开这一轮的全文'
        }
      }
    }

    function schedule() {
      if (disposed || frame !== 0) return
      function tick() {
        frame = 0
        cancelFrame = null
        try { apply() } catch (error) { console.warn('[dsh-inquiry] 折叠失败（不改动消息）：', error) }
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
    try { apply() } catch (error) { console.warn('[dsh-inquiry] 首次折叠失败（不改动消息）：', error) }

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

  if (typeof window !== 'undefined') window.__dshInquiry = { createFold: createFold }

  if (typeof window !== 'undefined' && window.__ModuleLoader__ && typeof window.__ModuleLoader__.load === 'function') {
    window.__ModuleLoader__.load({
      id: 'dsh-inquiry',
      factory: function (require) {
        var React = require('react')

        function InquiryFoldDock() {
          React.useEffect(function () {
            var dispose = null
            try {
              dispose = createFold(document)
            } catch (error) {
              console.warn('[dsh-inquiry] 折叠未启用：', error)
            }
            return function () {
              if (dispose !== null) {
                try { dispose() } catch (error) { /* ignore */ }
              }
            }
          }, [])
          return React.createElement('span', { 'data-dsh-inquiry-dock': '', style: { display: 'none' } })
        }

        return {
          inject: ['slots'],
          apply: function (ctx) {
            var slots = ctx && ctx.slots
            if (!slots || typeof slots.inject !== 'function') {
              console.warn('[dsh-inquiry] slots 未就绪，折叠未启用')
              return function () {}
            }
            var dispose = slots.inject('conversation.composer.dock', function () {
              return slots.register(
                { name: 'conversation.composer.dock', id: 'dsh-inquiry', order: 92 },
                InquiryFoldDock,
              )
            })
            return function () {
              try { dispose() } catch (error) { /* ignore */ }
            }
          },
        }
      },
    })
  }
})()
