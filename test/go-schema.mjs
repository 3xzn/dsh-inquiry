import {apply} from '../go.js'
export function makeHost({ withGo = true, homeDir } = {}) {
  const registered = { panels: new Map(), strips: new Map(), handlers: new Map() }
  const disposers = []
  const base = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') disposers.push(dispose)
      return dispose
    },
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    inject(names, callback) {
      if (!withGo || !Array.isArray(names) || !names.includes('dshGo')) return
      const scopeCtx = {
        effect(fn) {
          const dispose = fn()
          if (typeof dispose === 'function') disposers.push(dispose)
          return dispose
        },
        dshGo: {
          panel(id, def) { registered.panels.set(id, def); return () => registered.panels.delete(id) },
          strip(id, def) { registered.strips.set(id, def); return () => registered.strips.delete(id) },
          on(id, fn) { registered.handlers.set(id, fn); return () => registered.handlers.delete(id) },
          refresh() {},
        },
      }
      callback(scopeCtx)
    },
  }
  apply(base, { homeDir })
  return {
    registered,
    dispose() {
      while (disposers.length > 0) {
        try { disposers.pop()() } catch { /* ignore */ }
      }
    },
  }
}

const V2_CAPS = ['stack', 'row', 'text', 'metric', 'chart', 'compare', 'steps', 'callout', 'options', 'confirm', 'list', 'keyValue', 'progress', 'table', 'actions', 'image', 'textField', 'number', 'stepper', 'toggle', 'slider', 'select', 'segmented', 'chips', 'date', 'time', 'rating', 'form', 'tabs', 'collapsible', 'accordion', 'carousel', 'timeline', 'grid', 'badge', 'tag', 'avatar', 'codeBlock', 'divider', 'spacer', 'emptyState', 'gallery']
function caps(locale, components) {
  return {
    protocol: 1,
    app: '2.3.0',
    locale,
    surfaces: ['composer.actions', 'message.actions', 'composer.strip', 'panels', 'composer.tools', 'session.actions', 'turn.note'],
    ...(components ? { components } : {}),
  }
}

// ---------------------------------------------------------------------------
// 独立视图校验（按 dsh-go docs/plugins/en/components.md、inputs.md 与协议上限）
// ---------------------------------------------------------------------------
const V1_COMPONENTS = ['stack', 'row', 'text', 'metric', 'chart', 'compare', 'steps', 'callout', 'options', 'confirm', 'list', 'keyValue', 'progress', 'table', 'actions', 'image']
const V2_EXTRA = ['textField', 'number', 'stepper', 'toggle', 'slider', 'select', 'segmented', 'chips', 'date', 'time', 'rating', 'form', 'tabs', 'collapsible', 'accordion', 'carousel', 'timeline', 'grid', 'badge', 'tag', 'avatar', 'codeBlock', 'divider', 'spacer', 'emptyState', 'gallery']
const TONES = ['good', 'warn', 'bad', 'info', 'muted']
const ACTION_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/
const BINDING = /^data((\.[^.[\]]+)|(\[[0-9]+\])){0,16}$/
const countCodePoints = (s) => Array.from(s).length

function resolveBinding(path, data) {
  if (!BINDING.test(path)) return undefined
  const parts = path.slice(4).match(/\.[^.[\]]+|\[[0-9]+\]/g) ?? []
  let value = data
  for (const part of parts) {
    if (value === null || value === undefined) return undefined
    if (part.startsWith('[')) value = value[Number(part.slice(1, -1))]
    else value = value[part.slice(1)]
  }
  return value
}

function checkView(view, { budget = 'panel', data = null } = {}) {
  const issues = []
  const limits = budget === 'toolCard'
    ? { bytes: 8192, nodes: 40, depth: 6, children: 16 }
    : { bytes: 32768, nodes: 120, depth: 8, children: 32 }
  const bytes = Buffer.byteLength(JSON.stringify(view), 'utf8')
  if (bytes > limits.bytes) issues.push(`view bytes ${bytes} > ${limits.bytes}`)
  const v2 = view && view.v !== undefined && view.v !== 1
  if (view && ViewIsBad(view.v)) issues.push('root v must be 1, 2 or omitted')
  const allowed = new Set(v2 ? [...V1_COMPONENTS, ...V2_EXTRA] : V1_COMPONENTS)
  let nodes = 0
  let maxDepth = 0

  function textLike(value, where, max = 2000) {
    if (typeof value === 'string') {
      if (countCodePoints(value) > max) issues.push(`${where}: text over ${max}`)
    } else if (value && typeof value === 'object' && typeof value.$ === 'string') {
      if (data !== null) {
        const resolved = resolveBinding(value.$, data)
        if (resolved === undefined || resolved === null) issues.push(`${where}: binding ${value.$} unresolved`)
      }
    } else if (typeof value !== 'number' && typeof value !== 'boolean') {
      issues.push(`${where}: expected text or binding`)
    }
  }
  function labelLike(value, where, max = 200) {
    if (typeof value === 'string') {
      if (countCodePoints(value) > max) issues.push(`${where}: label over ${max}`)
    } else if (value && typeof value === 'object' && typeof value.$ === 'string') {
      if (data !== null && (resolveBinding(value.$, data) === undefined)) issues.push(`${where}: binding ${value.$} unresolved`)
    } else if (typeof value !== 'number') {
      issues.push(`${where}: expected label or binding`)
    }
  }
  function checkAction(raw, where) {
    if (typeof raw === 'string') {
      if (!ACTION_ID.test(raw)) issues.push(`${where}: bad action id ${raw}`)
      return
    }
    if (raw && typeof raw === 'object' && typeof raw.id === 'string' && ACTION_ID.test(raw.id)) {
      if (raw.args !== undefined && Buffer.byteLength(JSON.stringify(raw.args), 'utf8') > 1024) issues.push(`${where}.args > 1 KiB`)
      return
    }
    issues.push(`${where}: bad action`)
  }
  function walk(node, depth, where) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) { issues.push(`${where}: node must be an object`); return }
    if (typeof node.type !== 'string') { issues.push(`${where}: missing type`); return }
    nodes += 1
    maxDepth = Math.max(maxDepth, depth)
    if (depth > limits.depth) issues.push(`${where}: depth ${depth} > ${limits.depth}`)
    if (!allowed.has(node.type)) issues.push(`${where}: unknown component ${node.type}`)
    const at = `${where}(${node.type})`
    switch (node.type) {
      case 'stack':
      case 'row':
      case 'form':
        if (node.type === 'form') {
          if (!v2) issues.push(`${at}: form needs v2`)
          if (typeof node.submit !== 'string' || !ACTION_ID.test(node.submit)) issues.push(`${at}: bad submit`)
          if (node.submitLabel !== undefined) labelLike(node.submitLabel, `${at}.submitLabel`)
        }
        if (!Array.isArray(node.children) || node.children.length === 0) { issues.push(`${at}: children required`); break }
        if (node.children.length > limits.children) issues.push(`${at}: ${node.children.length} children > ${limits.children}`)
        node.children.forEach((child, i) => walk(child, depth + 1, `${where}.children[${i}]`))
        break
      case 'text':
        textLike(node.text, `${at}.text`)
        if (node.tone !== undefined && node.tone !== 'muted' && node.tone !== 'secondary') issues.push(`${at}: unexpected tone ${node.tone}`)
        if (node.style !== undefined) {
          if (!v2) issues.push(`${at}: style needs v2`)
          else {
            if (node.style.size !== undefined && !['display', 'title', 'subtitle', 'body', 'caption', 'mono'].includes(node.style.size)) issues.push(`${at}: bad size`)
            if (node.style.weight !== undefined && !['regular', 'medium', 'semibold', 'bold'].includes(node.style.weight)) issues.push(`${at}: bad weight`)
          }
        }
        break
      case 'metric':
        labelLike(node.label, `${at}.label`)
        labelLike(node.value, `${at}.value`)
        if (node.tone !== undefined && !TONES.includes(node.tone)) issues.push(`${at}: bad tone ${node.tone}`)
        break
      case 'callout':
        textLike(node.text, `${at}.text`)
        if (node.tone !== undefined && !['info', 'note', 'good', 'success', 'tip', 'warn', 'warning', 'caution', 'bad', 'danger', 'error'].includes(node.tone)) issues.push(`${at}: bad tone`)
        break
      case 'options':
        if (typeof node.id !== 'string' || !ACTION_ID.test(node.id)) issues.push(`${at}: bad id`)
        if (!Array.isArray(node.options) || node.options.length === 0) { issues.push(`${at}: options required`); break }
        if (node.options.length > 8) issues.push(`${at}: > 8 options`)
        for (const [i, option] of node.options.entries()) {
          if (typeof option === 'string') { if (!option.trim()) issues.push(`${at}.options[${i}]: empty`) }
          else if (option && typeof option === 'object') {
            if (typeof option.label !== 'string' || !option.label.trim()) issues.push(`${at}.options[${i}]: label required`)
            if (typeof option.value !== 'string' || option.value === '') issues.push(`${at}.options[${i}]: value required for plugin options`)
          } else issues.push(`${at}.options[${i}]: bad option`)
        }
        if (node.selected !== undefined) {
          if (node.selected && typeof node.selected === 'object' && typeof node.selected.$ === 'string') {
            if (data !== null && resolveBinding(node.selected.$, data) === undefined) issues.push(`${at}.selected: binding unresolved`)
          } else if (typeof node.selected !== 'string' && !Array.isArray(node.selected) && node.selected !== null) issues.push(`${at}.selected: bad`)
        }
        break
      case 'actions':
        if (!Array.isArray(node.items) || node.items.length === 0) { issues.push(`${at}: items required`); break }
        if (node.items.length > 4) issues.push(`${at}: > 4 actions`)
        node.items.forEach((item, i) => {
          if (!item || typeof item !== 'object') { issues.push(`${at}.items[${i}]: bad item`); return }
          if (typeof item.label !== 'string' || !item.label.trim()) issues.push(`${at}.items[${i}].label: required`)
          else if (countCodePoints(item.label) > 24) issues.push(`${at}.items[${i}].label: over 24`)
          checkAction(item.action, `${at}.items[${i}].action`)
        })
        break
      case 'list':
        if (node.items && typeof node.items === 'object' && typeof node.items.$ === 'string') {
          if (data !== null) {
            const items = resolveBinding(node.items.$, data)
            if (!Array.isArray(items)) { issues.push(`${at}.items: binding ${node.items.$} is not an array`); break }
            if (items.length > 50) issues.push(`${at}: > 50 rows`)
            items.forEach((item, i) => {
              if (!item || typeof item.title !== 'string' || !item.title.trim()) issues.push(`${at}.items[${i}].title: required`)
              else if (countCodePoints(item.title) > 200) issues.push(`${at}.items[${i}].title: over 200`)
              if (item.subtitle !== undefined && countCodePoints(String(item.subtitle)) > 200) issues.push(`${at}.items[${i}].subtitle: over 200`)
              if (item.tone !== undefined && !TONES.includes(item.tone)) issues.push(`${at}.items[${i}]: bad tone ${item.tone}`)
              if (item.action !== undefined) checkAction(item.action, `${at}.items[${i}].action`)
            })
          }
        } else if (!Array.isArray(node.items)) issues.push(`${at}: items required`)
        else node.items.forEach((item, i) => { if (!item || typeof item.title !== 'string') issues.push(`${at}.items[${i}]: title required`) })
        break
      case 'keyValue':
        if (!Array.isArray(node.items) || node.items.length === 0) { issues.push(`${at}: items required`); break }
        if (node.items.length > 24) issues.push(`${at}: > 24 items`)
        node.items.forEach((pair, i) => {
          if (!Array.isArray(pair) || pair.length < 1) { issues.push(`${at}.items[${i}]: bad pair`); return }
          labelLike(pair[0], `${at}.items[${i}][0]`)
          if (pair[1] !== undefined) labelLike(pair[1], `${at}.items[${i}][1]`)
        })
        break
      case 'textField':
        if (!v2) issues.push(`${at}: textField needs v2`)
        labelLike(node.label, `${at}.label`)
        if (typeof node.bind !== 'string' || !/^data(\.[A-Za-z_][A-Za-z0-9_-]*){1,16}$/.test(node.bind)) issues.push(`${at}.bind: must be an input path under data`)
        if (node.maxLength !== undefined && (!Number.isInteger(node.maxLength) || node.maxLength < 1 || node.maxLength > 2000)) issues.push(`${at}: bad maxLength`)
        if (node.placeholder !== undefined) labelLike(node.placeholder, `${at}.placeholder`)
        break
      default:
        issues.push(`${at}: this validator does not cover ${node.type}`)
    }
  }
  if (!view || typeof view !== 'object' || Array.isArray(view)) issues.push('view must be an object')
  else {
    walk(view, 1, 'root')
    if (nodes > limits.nodes) issues.push(`view nodes ${nodes} > ${limits.nodes}`)
  }
  return { issues, bytes, nodes, depth: maxDepth }
}
function ViewIsBad(v2) { return v2 !== undefined && v2 !== 1 && v2 !== 2 }

function viewHasType(view, type) {
  let found = false
  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    if (node.type === type) found = true
    if (Array.isArray(node.children)) node.children.forEach(walk)
  }
  walk(view)
  return found
}

function hasNodeId(view, type, id) {
  let found = false
  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    if (node.type === type && node.id === id) found = true
    if (Array.isArray(node.children)) node.children.forEach(walk)
  }
  walk(view)
  return found
}

// ---------------------------------------------------------------------------

export {V2_CAPS,caps,TONES,checkView,viewHasType,hasNodeId}

export function manifest(check,dshGoManifest){
  const m = dshGoManifest
  const json = JSON.stringify(m)
  check('manifest: v is 1', m.v === 1)
  check('manifest: serialized size <= 16 KiB', Buffer.byteLength(json, 'utf8') <= 16384)
  const idRe = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/
  const ids = []
  for (const [surface, list] of Object.entries(m.contributes)) {
    check(`manifest: surface ${surface} is a v1 base surface`, ['composer.actions', 'message.actions', 'composer.strip', 'panels'].includes(surface))
    check(`manifest: ${surface} is an array`, Array.isArray(list))
    for (const item of list) ids.push(item.id)
  }
  check('manifest: ids are unique and well-formed', ids.every((id) => idRe.test(id)) && new Set(ids).size === ids.length)
  const cap = { 'message.actions': 2, 'composer.actions': 2, 'composer.strip': 1, panels: 4 }
  check('manifest: per-surface counts within limits', Object.entries(m.contributes).every(([surface, list]) => list.length <= cap[surface]))
  const textLen = (value) => Array.isArray(Array.from(value)) ? Array.from(value).length : 0
  const textOf = (value) => typeof value === 'string' ? value : Object.values(value ?? {})
  check('manifest: title and panel title <= 16 code points in zh and en', textOf(m.title).every((s) => textLen(s) <= 24) && m.contributes.panels.every((p) => textOf(p.title).every((s) => textLen(s) <= 16)))
  check('manifest: capsule labels <= 10 code points', m.contributes['composer.actions'].every((a) => textOf(a.label).every((s) => textLen(s) <= 10)))
  check('manifest: strip fallback <= 24 code points', m.contributes['composer.strip'].every((s) => textOf(s.text).every((v) => textLen(v) <= 24)))
  check('manifest: icons are valid names', [m.icon, ...m.contributes['composer.actions'].map((a) => a.icon), ...m.contributes.panels.map((p) => p.icon)].every((icon) => /^[a-z][a-z0-9-]{0,31}$/.test(icon)))
  const panelIds = new Set(m.contributes.panels.map((p) => p.id))
  check('manifest: strip and capsule point at a declared panel', m.contributes['composer.strip'].every((s) => panelIds.has(s.panel)) && m.contributes['composer.actions'].every((a) => a.effect?.type === 'open' && String(a.effect.page).startsWith('panel:') && panelIds.has(String(a.effect.page).slice(6))))
  const allowedPlacements = ['session.tab', 'features', 'chat.panel', 'plugin']
  check('manifest: placements are valid and include session.tab, chat.panel, features', m.contributes.panels.every((p) => Array.isArray(p.placement) && p.placement.every((x) => allowedPlacements.includes(x)) && ['session.tab', 'chat.panel', 'features'].every((x) => p.placement.includes(x))))
  check('manifest: has no wants or capabilities it does not use', m.wants === undefined && m.capabilities === undefined)
}
