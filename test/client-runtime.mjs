import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
const root = dirname(dirname(fileURLToPath(import.meta.url)))
// ---------------------------------------------------------------------------
// Component semantics. A small stateful hooks runtime (useState / useRef /
// useEffect) drives the registered slot components; a fetch stub records every
// GET/POST and lets a test answer requests in any order. Hook state persists
// through re-renders like it does under React — no positional state presets.
// ---------------------------------------------------------------------------

const flush = async (rounds = 12) => { for (let i = 0; i < rounds; i++) await Promise.resolve() }

function createRuntime() {
  const fetchCalls = []
  const listeners = new Map()
  const eventsSeen = []
  let nextId = 0
  const pending = new Map()
  const noop = () => {}
  const documentStub = {
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute: noop, appendChild: noop, remove: noop, focus: noop, querySelectorAll: () => [] }),
    head: { appendChild: noop },
    documentElement: { appendChild: noop },
    body: { style: {} },
    activeElement: null,
  }
  class FakeEvent { constructor(type) { this.type = type } }
  const windowStub = {
    document: documentStub, setTimeout, clearTimeout, Event: FakeEvent,
    innerWidth: 1280, innerHeight: 900,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, [])
      listeners.get(type).push(fn)
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) || []
      const at = list.indexOf(fn)
      if (at >= 0) list.splice(at, 1)
    },
    dispatchEvent(event) {
      eventsSeen.push(event.type)
      for (const fn of [...(listeners.get(event.type) || [])]) fn(event)
      return true
    },
  }
  function fetchStub(url, options = {}) {
    const call = { id: ++nextId, url: String(url), method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null, done: false }
    call.promise = new Promise((resolve, reject) => { pending.set(call.id, { resolve, reject }) })
    fetchCalls.push(call)
    return call.promise
  }
  function resolve(call, status, body) {
    const waiting = pending.get(call.id)
    if (!waiting) throw new Error('no pending fetch ' + call.id)
    pending.delete(call.id)
    call.done = true
    waiting.resolve({ status, ok: status >= 200 && status < 300, json: async () => body })
  }
  function reject(call, error = new Error('network down')) {
    const waiting = pending.get(call.id)
    if (!waiting) throw new Error('no pending fetch ' + call.id)
    pending.delete(call.id)
    call.done = true
    waiting.reject(error)
  }

  let hookSlots = []
  let cursor = 0
  let rootComponent = null
  let rootProps = null
  let tree = null
  let rendering = false
  let needsRender = false
  let candidates = []
  let dead = false

  const React = {
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat(Infinity) }
    },
    useState(initial) {
      const index = cursor++
      if (!(index in hookSlots)) {
        hookSlots[index] = { kind: 'state', value: typeof initial === 'function' ? initial() : initial }
      }
      const slot = hookSlots[index]
      if (!slot.set) {
        slot.set = (next) => {
          const value = typeof next === 'function' ? next(slot.value) : next
          if (Object.is(value, slot.value)) return
          slot.value = value
          requestRender()
        }
      }
      return [slot.value, slot.set]
    },
    useRef(initial) {
      const index = cursor++
      if (!(index in hookSlots)) hookSlots[index] = { kind: 'ref', current: initial }
      return hookSlots[index]
    },
    useEffect(create, deps) {
      const index = cursor++
      let slot = hookSlots[index]
      if (!slot) slot = hookSlots[index] = { kind: 'effect', deps: undefined, cleanup: null, create }
      slot.create = create
      const changed = deps === undefined || !slot.deps || deps.length !== slot.deps.length || deps.some((value, i) => !Object.is(value, slot.deps[i]))
      if (changed) candidates.push({ slot, deps, create })
    },
  }

  function requestRender() {
    if (dead) return
    if (rendering) { needsRender = true; return }
    renderRoot()
  }

  function renderRoot() {
    if (rendering) { needsRender = true; return }
    rendering = true
    try {
      let guard = 0
      while (true) {
        if (++guard > 80) throw new Error('render loop did not settle')
        needsRender = false
        cursor = 0
        candidates = []
        tree = rootComponent(rootProps)
        if (needsRender) continue // render-phase setState: discard this render
        const toRun = candidates
        candidates = []
        for (const candidate of toRun) {
          const slot = candidate.slot
          if (typeof slot.cleanup === 'function') {
            try { slot.cleanup() } catch (error) { /* ignore: a broken cleanup must not hide the test */ }
            slot.cleanup = null
          }
          slot.deps = candidate.deps
          const cleanup = candidate.create()
          if (typeof cleanup === 'function') slot.cleanup = cleanup
        }
        if (needsRender) continue // an effect set state: render again
        break
      }
    } finally { rendering = false }
  }

  return {
    React, fetchStub, resolve, reject, window: windowStub, document: documentStub,
    fetchCalls, eventsSeen,
    mount(component, props) { rootComponent = component; rootProps = props; renderRoot(); return tree },
    update(props) { rootProps = props; renderRoot(); return tree },
    unmount() {
      dead = true
      for (const slot of hookSlots) {
        if (slot.kind === 'effect' && typeof slot.cleanup === 'function') { try { slot.cleanup() } catch (error) { /* ignore */ } }
      }
      hookSlots = []
    },
    emit(type, event) { windowStub.dispatchEvent(Object.assign({ type }, event)) },
    get tree() { return tree },
  }
}

function mountSlot(slotId, props) {
  const runtime = createRuntime()
  let captured = null
  runtime.window.__ModuleLoader__ = { load(definition) { captured = definition } }
  vm.runInNewContext(readFileSync(join(root, 'client.js'), 'utf8'), {
    console, setTimeout, clearTimeout,
    document: runtime.document, window: runtime.window, fetch: runtime.fetchStub, Event: runtime.window.Event,
  })
  if (captured === null) throw new Error('client factory was not registered')
  const definition = captured.factory((name) => (name === 'react' ? runtime.React : {}))
  const registry = []
  const components = []
  definition.apply({
    slots: {
      inject: (name, callback) => { callback(); return () => {} },
      register: (slotDefinition, component) => { registry.push(slotDefinition); components.push(component); return () => {} },
    },
  })
  const at = registry.findIndex((slotDefinition) => slotDefinition.name === 'main' ? slotDefinition.key === slotId :
    slotDefinition.name !== 'sidebar.panellist' && slotDefinition.id === slotId)
  if (at < 0) throw new Error('slot not registered: ' + slotId)
  runtime.mount(components[at], props)
  return runtime
}

function isElement(node) {
  return node !== null && typeof node === 'object' && !Array.isArray(node) && typeof node.type !== 'undefined'
}
function walk(node, out = []) {
  if (Array.isArray(node)) { for (const child of node) walk(child, out); return out }
  if (!isElement(node)) return out
  out.push(node)
  walk(node.children, out)
  return out
}
function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isElement(node)) return textOf(node.children)
  return ''
}
function has(tree, text) { return textOf(tree).includes(text) }
function buttonByText(tree, label, exact = true) {
  const found = walk(tree).find((node) => {
    if (node.type !== 'button') return false
    if (node.props['aria-label'] === label) return true
    const text = textOf(node).trim()
    return exact ? text === label : text.includes(label)
  })
  if (!found) throw new Error('button not found: ' + label + ' in ' + textOf(tree).slice(0, 300))
  return found
}
function clickButton(rt, label, exact = true) {
  const button = buttonByText(rt.tree, label, exact)
  if (typeof button.props.onClick !== 'function') throw new Error('button has no onClick: ' + label)
  button.props.onClick({ target: button, currentTarget: button, preventDefault() {}, stopPropagation() {} })
}
function pendingCall(rt, method, part) {
  const calls = rt.fetchCalls.filter((call) => call.method === method && call.url.includes(part) && !call.done)
  return calls[calls.length - 1]
}


export { flush, mountSlot, isElement, walk, textOf, has, buttonByText, clickButton, pendingCall }
