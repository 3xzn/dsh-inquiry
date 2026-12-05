/**
 * dsh-inquiry / client.js — 客户端半边：把求索模式的任务轮（轮末反思、闲置整理）折成一条状态行。
 *
 * 为什么是 DOM 层：会话流只按 ChatNodeKind 暴露插槽，插件任务轮不是一种 kind；替换 context 那一种
 * 会把所有插件的通知行一起盖掉。所以照 meow-memory 的做法，按渲染出来的摘要认轮、按 data-chat-turn
 * 归组、用一个属性选择器隐藏，点开才看正文。宿主的标记（2026-12-05 读 dsh-client-ui-chat 源码确认）：
 *
 *   流容器   [data-slot="conversation.chat.flow"]
 *   每一行   div[data-chat-turn="N"][data-chat-flow-key][data-chat-flow-kind]
 *   通知摘要 [data-context-summary]（我们写的是「求索模式 · 学习反思（轮末）」这类）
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
  var SUMMARY_RE = /学习反思|学习记忆整理/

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
    for (var i = 0; i < flow.children.length; i++) {
      var el = flow.children[i]
      if (el && typeof el.getAttribute === 'function' && el.getAttribute('data-chat-turn') !== null) out.push(el)
    }
    return out
  }

  /** turn → 这一轮的通知摘要文本；只认求索模式自己的摘要。 */
  function taskTurns(flow) {
    var map = {}
    var rows = rowsOf(flow)
    for (var i = 0; i < rows.length; i++) {
      var node = rows[i].querySelector('[data-context-summary]')
      if (node === null) continue
      var text = String(node.textContent || '').trim()
      if (!SUMMARY_RE.test(text)) continue
      var turn = rows[i].getAttribute('data-chat-turn')
      if (turn !== null && !map[turn]) map[turn] = text
    }
    return map
  }

  function barsOf(flow) {
    var out = []
    for (var i = 0; i < flow.children.length; i++) {
      var el = flow.children[i]
      if (el && typeof el.hasAttribute === 'function' && el.hasAttribute(BAR_ATTR)) out.push(el)
    }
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
          var label = open ? turns[turn] + ' · 收起' : turns[turn]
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
