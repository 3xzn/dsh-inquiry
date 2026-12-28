// Native dsh-Go panel. No bridge, no subscription and no database access.
import {watchNative} from './go-intro.js'
import {PAGE,withFeedback,vote} from './go-feedback.js'
import { existsSync,readFileSync } from 'node:fs'
import { join,resolve } from 'node:path'
import { openMemory, defaultHomeDir } from './memory.js'
import { MAX_QUERY, MAX_SCOPES, STRIP_INTERVAL_MS, t, clip, truncate, hasSessionScope, scopeKey, emptyData, fitData, buildPanelData, findEntry, continuationPromptLine, summaryLines, emptyView, errorView, panelView, stripPayload } from './go-view.js'
export { continuationPrompt } from './go-view.js'
export const name='dsh-inquiry-go'
export const dshGoManifest=JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8')).dshGo

export function apply(ctx, config = {}) {
  const homeDir = typeof config?.homeDir === 'string' && config.homeDir.trim() !== '' ? config.homeDir.trim() : ''
  const resolvedHome = resolve(homeDir || defaultHomeDir())
  const dbFile = join(resolvedHome, 'learn.db')
  let mem = null
  const states = new Map()
  const feeds = new Map()
  const timers = new Set()
  const watchers = new Set()
  function track(scope){
    const stop=watchNative(resolvedHome,scope?.sessionId)
    watchers.add(stop)
    return ()=>{stop();watchers.delete(stop)}
  }

  function closeLibrary() {
    try {
      mem?.close()
    } catch {
      /* ignore */
    }
    mem = null
  }

  /** 只打开已经存在的学习库；从不在这里建库。 */
  function library() {
    if (!existsSync(dbFile)) { closeLibrary(); return null }
    if (mem === null) mem = openMemory({ homeDir: resolvedHome, readOnly:true, coreTrial:config.coreTrial })
    return mem
  }

  function stateFor(scope) {
    const key = scopeKey(scope)
    let state = states.get(key)
    if (state) {
      states.delete(key)
      states.set(key, state)
      return state
    }
    if (states.size >= MAX_SCOPES) states.delete(states.keys().next().value)
    state = { mode: 'pending', scopeMode: 'session', query: '', selected: null }
    states.set(key, state)
    return state
  }

  function dataFor(scope, locale) {
    // A message review uses static controls. Never send the session list alongside it.
    if(scope?.messageId && hasSessionScope(scope))return {}
    try {
      const current = library()
      if (current === null) return emptyData(locale, hasSessionScope(scope), 'none')
      return fitData(buildPanelData(current, scope, stateFor(scope), locale))
    } catch {
      return emptyData(locale, hasSessionScope(scope), 'error')
    }
  }

  function publish(scope) {
    const set = feeds.get(scopeKey(scope))
    if (!set) return
    for (const feed of [...set]) {
      try {
        feed.emit(dataFor(scope, feed.locale))
      } catch {
        /* bridge contains emit errors; never let one subscriber break the rest */
      }
    }
  }

  function dataFeed(scope, emit, caps) {
    const locale = typeof caps?.locale === 'string' ? caps.locale : ''
    const key = scopeKey(scope)
    const unwatch=track(scope)
    const feed = { emit, locale }
    let set = feeds.get(key)
    if (!set) {
      set = new Set()
      feeds.set(key, set)
    }
    set.add(feed)
    const push = () => {
      try {
        feed.emit(dataFor(scope, feed.locale))
      } catch {
        /* full */
      }
    }
    push()
    return () => {
      unwatch()
      set.delete(feed)
      if (set.size === 0) feeds.delete(key)
    }
  }

  function stripFeed(scope, emit, caps) {
    const locale = typeof caps?.locale === 'string' ? caps.locale : ''
    const unwatch=track(scope)
    let stopped = false
    let revision, previous
    const push = () => {
      if (stopped) return
      let payload = null
      try {
        const reader = library()
        const version = reader?.revision()
        if (reader && previous===reader && revision===version) return
        payload = stripPayload(scope, locale, reader)
        previous=reader
        revision=version
      } catch {
        payload = null
      }
      try {
        emit(payload)
      } catch {
        /* ignore */
      }
    }
    push()
    const timer = setInterval(push, STRIP_INTERVAL_MS)
    timers.add(timer)
    timer.unref?.()
    return () => {
      unwatch()
      stopped = true
      timers.delete(timer)
      clearInterval(timer)
    }
  }

  function safeView(scope, caps) {
    const locale = caps?.locale ?? ''
    try {
      const current = library()
      const state=stateFor(scope || {})
      const view=current?panelView(scope || {},caps || {},state,current):emptyView(locale)
      if(!state.selected&&(!scope?.messageId||!hasSessionScope(scope)||!current)){
        view.children.push({type:'actions',items:[{label:t(locale,'请 Agent 讲解问学','Ask for a walkthrough'),action:'guide'}]})
      }
      const result=withFeedback(view,current,scope || {},state,locale,config.coreFeedback,!!config.coreTrial)
      return result?.then?result.catch(()=>errorView(locale)):result
    } catch (err) {
      if(config.coreFeedback && scope?.sessionId && ['REFRESH','STALE'].includes(err.message)){
        config.coreFeedback.refresh(scope.sessionId,{scope}).then(()=>publish(scope),()=>{})
      }
      return errorView(locale)
    }
  }

  const handler = (fn) => (scope, event) => {
    try {
      return fn(scope || {}, event || {})
    } catch {
      return { toast: t(event?.locale, '问学读取失败，请重试', 'Inquiry could not read. Try again.') }
    }
  }

  const actions = {
    guide: handler((_scope,event)=>[
      {type:'insert',text:t(event.locale,'我在用 dsh-Go。请查 inquiry_help 的 go 章，简要讲解问学的原生确认、撤回和续学操作。','I use dsh-Go. Read inquiry_help topic go and show me how to give feedback, undo it and resume learning.')},
      {type:'toast',text:t(event.locale,'已放进输入框，确认后再发送','Inserted. Review, then send.')},
    ]),
    page: handler((scope,event)=>{
      const start=event.value?.start
      if(!scope.messageId||!Number.isSafeInteger(start)||start<0||start%PAGE!==0)return
      stateFor(scope).start=start
      return {refresh:true}
    }),
    feedback: handler((scope,event)=>{
      try{
        const pending=vote(library(),resolvedHome,scope,stateFor(scope),event,config.coreFeedback)
        if(pending)return pending.then(()=>{
          publish(scope)
          return {refresh:true,toast:t(event.locale,'已更新','Updated')}
        },()=>({refresh:true,toast:t(event.locale,'未保存，请核对最新状态后重试','Not saved. Check the latest state and retry.')}))
      }catch{
        publish(scope)
        return {refresh:true,toast:t(event.locale,'未保存，请核对最新状态后重试','Not saved. Check the latest state and retry.')}
      }
      publish(scope)
      return {refresh:true,toast:t(event.locale,'已更新','Updated')}
    }),
    mode: handler((scope, event) => {
      const value = event?.value && typeof event.value === 'object' ? event.value.value : event?.value
      if (value !== 'pending' && value !== 'recent') return undefined
      const state = stateFor(scope)
      state.mode = value
      state.selected = null
      publish(scope)
      return { refresh: true }
    }),
    scope: handler((scope, event) => {
      if (!hasSessionScope(scope)) return undefined
      const value = event?.value && typeof event.value === 'object' ? event.value.value : event?.value
      if (value !== 'session' && value !== 'all') return undefined
      const state = stateFor(scope)
      state.scopeMode = value
      state.selected = null
      publish(scope)
      return { refresh: true }
    }),
    search: handler((scope, event) => {
      const value = event?.value && typeof event.value === 'object' ? event.value : {}
      const values = value.values && typeof value.values === 'object' ? value.values : {}
      const raw = values['data.q']
      const state = stateFor(scope)
      state.query = truncate(typeof raw === 'string' ? raw.trim() : '', MAX_QUERY)
      state.selected = null
      publish(scope)
      return { refresh: true }
    }),
    clear: handler((scope) => {
      const state = stateFor(scope)
      state.query = ''
      state.selected = null
      publish(scope)
      return { refresh: true }
    }),
    open: handler((scope, event) => {
      const value = event?.value && typeof event.value === 'object' ? event.value : {}
      const id = typeof value.id === 'string' ? value.id.trim() : ''
      const kind = value.kind === 'question' ? 'question' : 'line'
      const missing = { toast: t(event?.locale, '记录不存在', 'Record not found') }
      if (id === '' || id.length > 200) return missing
      const current = library()
      if (current === null) return missing
      const rows = current.viewRows()
      if (!findEntry(rows, { id, kind }, stateFor(scope).scopeMode==='session'?scope.sessionId:'')) return missing
      const state = stateFor(scope)
      state.selected = { id, kind }
      publish(scope)
      return { refresh: true }
    }),
    back: handler((scope) => {
      stateFor(scope).selected = null
      publish(scope)
      return { refresh: true }
    }),
    continue: handler((scope, event) => {
      const locale = event?.locale
      const state = stateFor(scope)
      if (!state.selected) return undefined
      const current = library()
      if (current === null) return { toast: t(locale, '记录不存在', 'Record not found') }
      const entry = findEntry(current.viewRows(), state.selected, state.scopeMode==='session'?scope.sessionId:'')
      if (!entry) return { toast: t(locale, '记录不存在', 'Record not found') }
      return [
        { type: 'insert', text: continuationPromptLine(entry, locale) },
        { type: 'toast', text: t(locale, '已放进输入框，确认后再发送', 'Inserted. Review, then send.') },
      ]
    }),
    copy: handler((scope, event) => {
      const locale = event?.locale
      const state = stateFor(scope)
      if (!state.selected) return undefined
      const current = library()
      if (current === null) return { toast: t(locale, '记录不存在', 'Record not found') }
      const entry = findEntry(current.viewRows(), state.selected, state.scopeMode==='session'?scope.sessionId:'')
      if (!entry) return { toast: t(locale, '记录不存在', 'Record not found') }
      return [
        { type: 'copy', text: clip(summaryLines(entry, locale), 7800) },
        { type: 'toast', text: t(locale, '已复制', 'Copied') },
      ]
    }),
  }

  ctx.effect?.(() => () => {
    closeLibrary()
    states.clear()
    feeds.clear()
    for (const timer of timers) clearInterval(timer)
    timers.clear()
    for(const stop of watchers)stop()
    watchers.clear()
  })

  if (typeof ctx.inject !== 'function') return
  ctx.inject(['dshGo'], (scopeCtx) => {
    const go = scopeCtx?.dshGo
    if (!go) return
    if (typeof go.panel!=='function' || typeof go.strip!=='function') return
    go.panel('inquiry', {
      view: safeView,
      data: dataFeed,
      actions,
    })
    go.strip('inquiry-strip', (scope, emit, caps) => stripFeed(scope, emit, caps))
  })
}
