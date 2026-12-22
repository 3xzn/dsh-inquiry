import { AsyncLocalStorage } from 'node:async_hooks'

// Keep a tool invocation, its timers and its SQLite formatting in the same
// language. Never store a user's UI language on the shared library handle.
const scope = new AsyncLocalStorage()
export function normalizeLocale(value) {
  const id = String(value ?? '').trim().split(/[-_;,]/)[0].toLowerCase()
  return id === 'zh' || id === 'en' ? id : undefined
}
export function hostLanguage(ctx, config) {
  const explicit = normalizeLocale(config.locale ?? process.env.DSH_INQUIRY_LOCALE)
  if (explicit) return explicit
  try {
    const settings = ctx.get?.('settings')?.describe?.({ redactSecrets: true })
    const selected = settings?.find(entry => entry.ns === 'locale')?.value?.preference
    if (selected) return normalizeLocale(selected) ?? 'en'
  } catch { /* Older hosts have no settings service. */ }
  return normalizeLocale(Intl.DateTimeFormat().resolvedOptions().locale) ?? 'en'
}
export function withLanguage(locale, fn, ...args) {
  return scope.run(normalizeLocale(locale) ?? scope.getStore() ?? 'zh', fn, ...args)
}
export function bindLanguage(locale, fn) {
  return function (...args) { return withLanguage(locale, () => fn.apply(this, args)) }
}
export function localizedTool(locale, tool) {
  const output = tool.output?.render
    ? { ...tool.output, render: bindLanguage(locale, tool.output.render) }
    : tool.output
  return { ...tool, output, execute: bindLanguage(locale, tool.execute) }
}
export function isEnglish() { return scope.getStore() === 'en' }
export function tr(zh, en) { return isEnglish() ? en : zh }
// Use a callback so braces and replacement tokens in quotes remain literal.
export function fmt(zh, en, ...values) {
  let i = 0
  return tr(zh, en).replaceAll('{}', () => String(values[i++]))
}
