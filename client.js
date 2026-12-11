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
  // 客户端 bundle 的 React 只在 factory 里 require 得到；动作栏组件定义在工厂外，
  // 直接写 React.createElement 会 ReferenceError（0.6.2 真机上动作栏整个崩掉的原因）。
  var ReactRef = null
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

  var ACTIONS_CSS = [
    '.dsh-inquiry-actions { display: inline-flex; align-items: center; gap: 4px; position: relative; }',
    '.dsh-inquiry-pill {',
    '  appearance: none; display: inline-flex; align-items: center; gap: 4px;',
    '  padding: 2px 8px; font: inherit; font-size: 12px; line-height: 1.7; white-space: nowrap;',
    '  color: var(--dsw-alias-label-secondary, rgba(127,127,127,.95));',
    '  background: transparent; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.22));',
    '  border-radius: 999px; cursor: pointer;',
    '}',
    '.dsh-inquiry-pill:hover { color: var(--dsw-alias-label-primary, inherit); background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); }',
    '.dsh-inquiry-pill.is-on { color: var(--dsw-alias-brand-primary, #2f6fed); border-color: currentColor; }',
    '.dsh-inquiry-pill:disabled { opacity: .5; cursor: default; }',
    '.dsh-inquiry-failure { margin-left: 6px; font-size: 11px; color: var(--dsw-alias-label-danger, #b42318); }',
    '.dsh-inquiry-pill:focus-visible { outline: 2px solid var(--dsw-alias-border-active, #2f6fed); outline-offset: 2px; }',
    '.dsh-inquiry-panel {',
    '  position: fixed; z-index: 80; box-sizing: border-box; width: 320px; max-width: calc(100vw - 16px); max-height: 56vh; overflow: auto;',
    '  padding: 10px; border-radius: 10px;',
    '  color: var(--dsw-alias-label-primary, inherit);',
    '  background: var(--dsw-alias-bg-layer-1, #fff);',
    '  border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.22));',
    '  box-shadow: 0 8px 28px rgba(0,0,0,.18);',
    '}',
    '.dsh-inquiry-panel-title { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary, inherit); margin: 0 0 8px; }',
    '.dsh-inquiry-line { padding: 7px 0; border-top: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.14)); }',
    '.dsh-inquiry-line:first-of-type { border-top: 0; padding-top: 0; }',
    '.dsh-inquiry-q { font-size: 12.5px; line-height: 1.55; overflow-wrap: anywhere; }',
    '.dsh-inquiry-note { margin-top: 3px; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary, inherit); overflow-wrap: anywhere; }',
    '.dsh-inquiry-line-row { display: flex; align-items: center; gap: 6px; margin-top: 5px; }',
    '.dsh-inquiry-status { margin-left: auto; font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary, inherit)); }',
  ].join('\n')

  var actionStyleRefs = 0
  function installActionsStyle(doc) {
    var id = 'dsh-inquiry-actions-css'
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
    var React = ReactRef
    if (React === null) return null
    var sessionId = props && props.sessionId !== undefined && props.sessionId !== null ? String(props.sessionId) : ''
    var messageId = props && props.messageId !== undefined && props.messageId !== null ? String(props.messageId) : ''
    var state = React.useState(null)
    var view = state[0]
    var setView = state[1]
    // 'unknown'（还没确认）| 'inquiry'（问学会话）| 'other'（不是问学会话）
    // 0.6.3 为了让按钮先渲染把闸门整个去掉，结果标准模式也长出「认可/不认可」。
    // 闸门要按会话判：宿主路由对非问学会话返回 404，只有确认是问学会话才渲染。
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
    var posState = React.useState(null)
    var pos = posState[0]
    var setPos = posState[1]
    var tickState = React.useState(0)
    var tick = tickState[0]
    var setTick = tickState[1]
    var wrapRef = React.useRef(null)
    var panelRef = React.useRef(null)
    var lastKeyRef = React.useRef('')

    React.useEffect(function () {
      function onRefresh() { setTick(function (value) { return value + 1 }) }
      window.addEventListener('dsh-inquiry:refresh', onRefresh)
      return function () { window.removeEventListener('dsh-inquiry:refresh', onRefresh) }
    }, [])

    React.useEffect(function () {
      if (sessionId === '' || messageId === '') {
        setView(null)
        setKnown('unknown')
        return undefined
      }
      var alive = true
      var key = sessionId + '|' + messageId
      if (lastKeyRef.current !== key) {
        lastKeyRef.current = key
        setView(null)
        setKnown('unknown')
      }
      var url = '/api/dsh-inquiry/action?sessionId=' + encodeURIComponent(sessionId) + '&messageId=' + encodeURIComponent(messageId)
      fetch(url, { credentials: 'same-origin' })
        .then(function (response) {
          return response.json()
            .catch(function () { return {} })
            .then(function (data) { return { status: response.status, ok: response.ok, data: data } })
        })
        .then(function (result) {
          if (!alive) return
          if (result.ok && result.data && result.data.ok) {
            setView(result.data)
            setKnown('inquiry')
          } else if (result.status === 404) {
            // 宿主明确说「这个会话不是问学会话」：不渲染。
            setView(null)
            setKnown('other')
          } else {
            // 路由暂时不可用/服务未就绪：保持未知，等下一次刷新事件再试。
            setView(null)
            setKnown('unknown')
          }
        })
        .catch(function () {
          if (alive) {
            setView(null)
            setKnown('unknown')
          }
        })
      return function () { alive = false }
    }, [sessionId, messageId, tick])

    React.useEffect(function () {
      if (!open) {
        setPos(null)
        return undefined
      }
      function place() {
        var el = wrapRef.current
        if (!el) return
        var rect = el.getBoundingClientRect()
        var width = Math.min(320, window.innerWidth - 16)
        var left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left))
        var above = rect.top > 300
        setPos({
          left: left + 'px',
          top: (above ? rect.top - 8 : rect.bottom + 8) + 'px',
          width: width + 'px',
          transform: above ? 'translateY(-100%)' : 'none',
        })
      }
      place()
      function onKey(event) {
        if (event.key === 'Escape') setOpen(false)
      }
      function onDown(event) {
        var panel = panelRef.current
        var wrap = wrapRef.current
        if (panel && panel.contains(event.target)) return
        if (wrap && wrap.contains(event.target)) return
        setOpen(false)
      }
      window.addEventListener('resize', place)
      window.addEventListener('scroll', place, true)
      window.addEventListener('keydown', onKey)
      window.addEventListener('pointerdown', onDown)
      return function () {
        window.removeEventListener('resize', place)
        window.removeEventListener('scroll', place, true)
        window.removeEventListener('keydown', onKey)
        window.removeEventListener('pointerdown', onDown)
      }
    }, [open])

    if (messageId === '') return null
    // 只有确认过「这是问学会话」才渲染；标准模式没有这个会话行，宿主返回 404，这里保持空。
    if (known !== 'inquiry') return null

    // 线数据是异步来的：先按空数组渲染，拿到数据后「理解与否」自己出现。
    // 0.7.3：只认 he_asked（他确实在发问）的线；reconstructed（从陈述里提炼）与老数据 unknown 不进动作栏。
    var rawLines = view && Array.isArray(view.lines) ? view.lines : []
    var lines = []
    for (var li = 0; li < rawLines.length; li++) {
      if (rawLines[li] && rawLines[li].sourceKind === 'he_asked') lines.push(rawLines[li])
    }
    var feedback = view && view.feedback && view.feedback.verdict ? String(view.feedback.verdict) : ''
    var total = 0
    var understood = 0
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].status === 'superseded') continue
      total++
      if (lines[i].status === 'confirmed') understood++
    }
    var label = total > 0 && understood === total ? '已理解' : understood > 0 ? '理解 ' + understood + '/' + total : '理解与否'

    function post(path, payload) {
      if (busy !== '') return
      setBusy(path)
      fetch('/api/dsh-inquiry/' + path, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then(function (response) {
          return response.json()
            .catch(function () { return {} })
            .then(function (data) { return { status: response.status, ok: response.ok, data: data } })
        })
        .then(function (result) {
          if (result.ok && result.data && result.data.ok) {
            setFailure('')
            setKnown('inquiry')
            setView({ lines: Array.isArray(result.data.lines) ? result.data.lines : [], feedback: result.data.feedback || null })
          } else {
            if (typeof console !== 'undefined' && console.warn) {
              console.warn('[dsh-inquiry] 写入没有保存：', result.status, result.data && result.data.error)
            }
            setFailure('没有保存')
          }
        })
        .catch(function (error) {
          if (typeof console !== 'undefined' && console.warn) console.warn('[dsh-inquiry] 写入失败：', error)
          setFailure('没有保存')
        })
        .then(function () { setBusy('') })
    }

    function setLine(lineId, status) {
      post('line', { sessionId: sessionId, messageId: messageId, lineId: lineId, status: status })
    }

    function setVerdict(verdict) {
      var next = feedback === verdict ? '' : verdict
      post('message', { sessionId: sessionId, messageId: messageId, verdict: next })
    }

    function statusLabel(status) {
      if (status === 'confirmed') return '已理解'
      if (status === 'rejected') return '不理解'
      if (status === 'superseded') return '已取代'
      if (status === 'open') return '未决'
      return '未确认'
    }

    var children = []
    if (total > 0) {
      children.push(React.createElement('button', {
        key: 'understood',
        type: 'button',
        className: 'dsh-inquiry-pill' + (understood === total && total > 0 ? ' is-on' : ''),
        'aria-expanded': open ? 'true' : 'false',
        title: '逐条确认这条回答里的理解线',
        onClick: function () { setOpen(!open) },
      }, label))
    }
    children.push(React.createElement('button', {
      key: 'accepted',
      type: 'button',
      className: 'dsh-inquiry-pill' + (feedback === 'accepted' ? ' is-on' : ''),
      'aria-pressed': feedback === 'accepted' ? 'true' : 'false',
      title: '问学：这条回答值得记；再点一次回到中性',
      disabled: busy !== '',
      onClick: function () { setVerdict('accepted') },
    }, '认可'))
    children.push(React.createElement('button', {
      key: 'rejected',
      type: 'button',
      className: 'dsh-inquiry-pill' + (feedback === 'rejected' ? ' is-on' : ''),
      'aria-pressed': feedback === 'rejected' ? 'true' : 'false',
      title: '问学：这条回答不认可；再点一次回到中性',
      disabled: busy !== '',
      onClick: function () { setVerdict('rejected') },
    }, '不认可'))

    if (failure !== '') {
      children.push(React.createElement('span', {
        key: 'failure',
        className: 'dsh-inquiry-failure',
        title: '宿主没有确认这次操作；这条消息的状态没有改变',
      }, failure))
    }

    if (open && total > 0) {
      children.push(React.createElement('div', {
        key: 'panel',
        ref: panelRef,
        className: 'dsh-inquiry-panel',
        role: 'dialog',
        'aria-label': '这条回答里的理解线',
        style: pos || undefined,
      }, [
        React.createElement('div', { key: 'title', className: 'dsh-inquiry-panel-title' }, '这条回答里的理解线'),
        React.createElement('div', { key: 'lines' }, lines.map(function (line) {
          var disabled = busy !== '' || line.status === 'superseded'
          return React.createElement('div', { key: line.id, className: 'dsh-inquiry-line' }, [
            React.createElement('div', { key: 'q', className: 'dsh-inquiry-q' }, String(line.question || '（这条线还没写疑问）')),
            line.connection ? React.createElement('div', { key: 'note', className: 'dsh-inquiry-note' }, String(line.connection).slice(0, 140)) : null,
            React.createElement('div', { key: 'row', className: 'dsh-inquiry-line-row' }, [
              React.createElement('button', {
                key: 'ok',
                type: 'button',
                className: 'dsh-inquiry-pill' + (line.status === 'confirmed' ? ' is-on' : ''),
                disabled: disabled,
                onClick: function () { setLine(line.id, 'confirmed') },
              }, '理解'),
              React.createElement('button', {
                key: 'no',
                type: 'button',
                className: 'dsh-inquiry-pill' + (line.status === 'rejected' ? ' is-on' : ''),
                disabled: disabled,
                onClick: function () { setLine(line.id, 'rejected') },
              }, '不理解'),
              React.createElement('span', { key: 'status', className: 'dsh-inquiry-status' }, statusLabel(line.status)),
            ]),
          ])
        })),
      ]))
    }

    return React.createElement('div', {
      className: 'dsh-inquiry-actions',
      ref: wrapRef,
      'data-dsh-inquiry-actions': messageId,
    }, children)
  }

  var VIEW_CSS = [
    '.dsh-inquiry-view-btn {',
    '  display: inline-flex; align-items: center; gap: 6px; margin: 6px 0 0;',
    '  padding: 4px 12px; font: inherit; font-size: 12px; line-height: 1.7;',
    '  color: var(--dsw-alias-label-secondary, rgba(127,127,127,.95));',
    '  background: transparent; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.22));',
    '  border-radius: 999px; cursor: pointer;',
    '}',
    '.dsh-inquiry-view-btn:hover { color: var(--dsw-alias-label-primary, inherit); background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); }',
    '.dsh-inquiry-view-btn:focus-visible { outline: 2px solid var(--dsw-alias-border-active, #2f6fed); outline-offset: 2px; }',
    '.dsh-inquiry-viewer {',
    '  position: fixed; z-index: 80; right: 16px; bottom: 96px; box-sizing: border-box;',
    '  width: 440px; max-width: calc(100vw - 24px); max-height: 64vh; overflow: auto;',
    '  padding: 12px 14px; border-radius: 12px;',
    '  color: var(--dsw-alias-label-primary, inherit);',
    '  background: var(--dsw-alias-bg-layer-1, #fff);',
    '  border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.22));',
    '  box-shadow: 0 10px 32px rgba(0,0,0,.2);',
    '}',
    '.dsh-inquiry-viewer-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }',
    '.dsh-inquiry-viewer-title { font-size: 12.5px; font-weight: 600; }',
    '.dsh-inquiry-viewer-close { margin-left: auto; border: 0; background: transparent; cursor: pointer; font-size: 14px; line-height: 1; color: inherit; opacity: .7; }',
    '.dsh-inquiry-viewer-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 0; }',
    '.dsh-inquiry-viewer-tab {',
    '  padding: 1px 9px; font: inherit; font-size: 11.5px; line-height: 1.7; cursor: pointer;',
    '  color: var(--dsw-alias-label-secondary, inherit); background: transparent;',
    '  border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.22)); border-radius: 999px;',
    '}',
    '.dsh-inquiry-viewer-tab.is-on { color: var(--dsw-alias-brand-primary, #2f6fed); border-color: currentColor; }',
    '.dsh-inquiry-viewer-sep { width: 1px; height: 14px; background: rgba(127,127,127,.2); }',
    '.dsh-inquiry-viewer-group { margin: 10px 0 0; padding-top: 8px; border-top: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,.14)); }',
    '.dsh-inquiry-viewer-group-title { font-size: 12px; font-weight: 600; margin-bottom: 4px; }',
    '.dsh-inquiry-viewer-entry { margin: 0 0 8px; padding-left: 8px; border-left: 2px solid rgba(127,127,127,.18); }',
    '.dsh-inquiry-viewer-q { font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }',
    '.dsh-inquiry-viewer-r { margin-top: 2px; font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary, inherit); overflow-wrap: anywhere; }',
    '.dsh-inquiry-viewer-meta { margin-top: 2px; font-size: 11px; color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary, inherit)); }',
    '.dsh-inquiry-viewer-counts { margin-top: 8px; font-size: 11px; color: var(--dsw-alias-label-secondary, inherit); }',
    '.dsh-inquiry-viewer-empty { padding: 12px 0; font-size: 12px; color: var(--dsw-alias-label-secondary, inherit); }',
  ].join('\n')

  var viewStyleRefs = 0
  function installViewStyle(doc) {
    var id = 'dsh-inquiry-view-css'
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

  var AXES = [['time', '时间'], ['qa', '问答'], ['followup', '追问'], ['topic', '主题']]
  var DEPTHS = [['map', '地图'], ['index', '索引'], ['argument', '论证'], ['genesis', '发生']]
  var STATUS_TEXT = { proposed: '待确认', confirmed: '已理解', rejected: '不理解', open: '未决', unanswered: '未答' }

  function InquiryViewer(props) {
    var React = ReactRef
    if (React === null) return null
    var sessionId = props && props.sessionId !== undefined && props.sessionId !== null ? String(props.sessionId) : ''
    var statusState = React.useState('unknown')
    var status = statusState[0]
    var setStatus = statusState[1]
    var axisState = React.useState('qa')
    var axis = axisState[0]
    var setAxis = axisState[1]
    var depthState = React.useState('index')
    var depth = depthState[0]
    var setDepth = depthState[1]
    var scopeState = React.useState('session')
    var scope = scopeState[0]
    var setScope = scopeState[1]
    var setState = React.useState('')
    var setId = setState[0]
    var setSetId = setState[1]
    var viewState = React.useState(null)
    var view = viewState[0]
    var setView = viewState[1]
    var openState = React.useState(false)
    var open = openState[0]
    var setOpen = openState[1]
    var failureState = React.useState('')
    var failure = failureState[0]
    var setFailure = failureState[1]

    React.useEffect(function () {
      if (sessionId === '') {
        setStatus('other')
        setView(null)
        return undefined
      }
      var alive = true
      var url = '/api/dsh-inquiry/view?sessionId=' + encodeURIComponent(sessionId)
        + '&scope=' + encodeURIComponent(scope)
        + '&axis=' + encodeURIComponent(axis)
        + '&depth=' + encodeURIComponent(depth)
        + '&k=120'
        + (setId !== '' ? '&set=' + encodeURIComponent(setId) : '')
      fetch(url, { credentials: 'same-origin' })
        .then(function (response) {
          return response.json().catch(function () { return {} }).then(function (data) {
            return { status: response.status, ok: response.ok, data: data }
          })
        })
        .then(function (result) {
          if (!alive) return
          if (result.ok && result.data && result.data.ok && result.data.view) {
            setStatus('inquiry')
            setView(result.data.view)
            setFailure('')
          } else if (result.status === 404) {
            setStatus('other')
            setView(null)
          } else {
            setStatus('unknown')
            setView(null)
          }
        })
        .catch(function () {
          if (alive) {
            setStatus('unknown')
            setView(null)
          }
        })
      return function () { alive = false }
    }, [sessionId, axis, depth, scope, setId])

    React.useEffect(function () {
      if (!open) return undefined
      function onKey(event) {
        if (event.key === 'Escape') setOpen(false)
      }
      window.addEventListener('keydown', onKey)
      return function () { window.removeEventListener('keydown', onKey) }
    }, [open])

    if (sessionId === '' || status !== 'inquiry') return null

    var counts = view && view.counts ? view.counts : null
    var groups = view && Array.isArray(view.groups) ? view.groups : []
    var children = []
    children.push(React.createElement('button', {
      key: 'open',
      type: 'button',
      className: 'dsh-inquiry-view-btn',
      'aria-expanded': open ? 'true' : 'false',
      onClick: function () { setOpen(!open) },
      title: '打开学习视图（这个会话的理解线）',
    }, open ? '收起学习视图' : '学习视图' + (counts ? ' · ' + counts.lines : '')))

    if (open) {
      var head = React.createElement('div', { key: 'head', className: 'dsh-inquiry-viewer-head' }, [
        React.createElement('span', { key: 't', className: 'dsh-inquiry-viewer-title' }, '问学 · 学习视图'),
        React.createElement('button', {
          key: 'x', type: 'button', className: 'dsh-inquiry-viewer-close', title: '关闭', onClick: function () { setOpen(false) },
        }, '×'),
      ])
      var axisRow = React.createElement('div', { key: 'axis', className: 'dsh-inquiry-viewer-row' }, AXES.map(function (pair) {
        return React.createElement('button', {
          key: pair[0], type: 'button',
          className: 'dsh-inquiry-viewer-tab' + (axis === pair[0] ? ' is-on' : ''),
          onClick: function () { setAxis(pair[0]) },
        }, pair[1])
      }))
      var depthRow = React.createElement('div', { key: 'depth', className: 'dsh-inquiry-viewer-row' }, DEPTHS.map(function (pair) {
        return React.createElement('button', {
          key: pair[0], type: 'button',
          className: 'dsh-inquiry-viewer-tab' + (depth === pair[0] ? ' is-on' : ''),
          onClick: function () { setDepth(pair[0]) },
        }, pair[1])
      }))
      var scopeRow = React.createElement('div', { key: 'scope', className: 'dsh-inquiry-viewer-row' }, [
        React.createElement('button', {
          key: 's', type: 'button',
          className: 'dsh-inquiry-viewer-tab' + (scope === 'session' ? ' is-on' : ''),
          onClick: function () { setScope('session') },
        }, '本会话'),
        React.createElement('button', {
          key: 'a', type: 'button',
          className: 'dsh-inquiry-viewer-tab' + (scope === 'all' ? ' is-on' : ''),
          onClick: function () { setScope('all') },
        }, '全部会话'),
      ])
      var setRow = null
      var sets = view && Array.isArray(view.sets) ? view.sets : []
      if (sets.length > 0) {
        setRow = React.createElement('div', { key: 'sets', className: 'dsh-inquiry-viewer-row' }, [
          React.createElement('span', { key: 'label', className: 'dsh-inquiry-viewer-meta' }, '问题集'),
          React.createElement('button', {
            key: 'none', type: 'button',
            className: 'dsh-inquiry-viewer-tab' + (setId === '' ? ' is-on' : ''),
            onClick: function () { setSetId('') },
          }, '全部'),
        ].concat(sets.map(function (set) {
          return React.createElement('button', {
            key: set.id, type: 'button',
            className: 'dsh-inquiry-viewer-tab' + (setId === set.id ? ' is-on' : ''),
            title: set.id,
            onClick: function () {
              if (setId === set.id) {
                setSetId('')
              } else {
                setSetId(set.id)
                setScope('all')
              }
            },
          }, set.name + ' · ' + set.count)
        })))
      }
      var body = []
      // 换档后 view 仍是上一档的模型，新请求回来前不能按新档画：地图的组没有 entries，
      // 切回索引时直接读 group.entries.length 会抛 TypeError，整个面板崩掉（0.7.1 真机）。
      var stale = view === null || view.depth !== depth
      if (stale) {
        body.push(React.createElement('div', { key: 'loading', className: 'dsh-inquiry-viewer-empty' }, '载入中…'))
      } else if (groups.length === 0) {
        body.push(React.createElement('div', { key: 'empty', className: 'dsh-inquiry-viewer-empty' }, '这个范围里还没有理解线。'))
      }
      for (var i = 0; stale ? false : i < groups.length; i++) {
        var group = groups[i]
        var groupChildren = []
        if (depth === 'map') {
          groupChildren.push(React.createElement('div', { key: 'meta', className: 'dsh-inquiry-viewer-meta' },
            (group.count || 0) + ' 条 · ' + (group.sessions || 0) + ' 个会话' + (group.objects && group.objects.length > 0 ? ' · ' + group.objects.join('、') : '')))
        } else {
          var entries = Array.isArray(group.entries) ? group.entries : []
          for (var j = 0; j < entries.length; j++) {
            var entry = entries[j]
            var chain = entry.kind === 'question'
            var meta = (entry.object || '未标对象') + ' · ' + (STATUS_TEXT[entry.status] || entry.status)
            if (chain && entry.level > 0) meta = '追问 ' + entry.level + ' · ' + meta
            if (entry.needsReview) meta = meta + ' · 待复核'
            groupChildren.push(React.createElement('div', {
              key: entry.id,
              className: 'dsh-inquiry-viewer-entry',
              style: chain && entry.level > 0 ? { marginLeft: (entry.level * 12) + 'px' } : undefined,
            }, [
              React.createElement('div', { key: 'q', className: 'dsh-inquiry-viewer-q' }, '问：' + entry.question),
              React.createElement('div', { key: 'r', className: 'dsh-inquiry-viewer-r' }, '果：' + (entry.result || '（还没写结果）')),
              React.createElement('div', { key: 'm', className: 'dsh-inquiry-viewer-meta' }, meta),
            ]))
          }
        }
        body.push(React.createElement('div', { key: group.key, className: 'dsh-inquiry-viewer-group' }, [
          React.createElement('div', { key: 'title', className: 'dsh-inquiry-viewer-group-title' }, group.title),
          groupChildren,
        ]))
      }
      var foot = counts
        ? React.createElement('div', { key: 'counts', className: 'dsh-inquiry-viewer-counts' },
          '线 ' + counts.lines + ' · 疑问 ' + (counts.questionEvents || 0) + ' · 未答 ' + (counts.unanswered || 0)
          + (axis === 'followup' ? ' · 链 ' + (counts.chains || 0) : '')
          + ' · 根据 ' + counts.grounds + ' · 已理解 ' + counts.confirmed + ' · 不理解 ' + counts.rejected + ' · 未决项 ' + counts.openItems)
        : null
      children.push(React.createElement('div', {
        key: 'panel', className: 'dsh-inquiry-viewer', role: 'dialog', 'aria-label': '学习视图',
      }, [head, axisRow, depthRow, scopeRow, setRow, React.createElement('div', { key: 'body' }, body), foot]))
    }
    if (failure !== '') {
      children.push(React.createElement('span', { key: 'fail', className: 'dsh-inquiry-failure' }, failure))
    }
    return React.createElement('div', { className: 'dsh-inquiry-viewer-wrap', 'data-dsh-inquiry-viewer': sessionId }, children)
  }
  if (typeof window !== 'undefined' && window.__ModuleLoader__ && typeof window.__ModuleLoader__.load === 'function') {
    window.__ModuleLoader__.load({
      id: 'dsh-inquiry',
      factory: function (require) {
        var React = require('react')
        ReactRef = React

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
            var disposeViewer = slots.inject('conversation.composer.dock', function () {
              return slots.register(
                { name: 'conversation.composer.dock', id: 'dsh-inquiry-viewer', order: 93 },
                InquiryViewer,
              )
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
