// DSH projects agent-preset/selected over the immutable creation header.
// Only hosts without this API may use the header as their source of truth.
export function resolvePreset(ctx, session) {
  try {
    const registry = typeof ctx?.get === 'function' ? ctx.get('agentPresets') : ctx?.agentPresets
    if (typeof registry?.presetForSession === 'function') {
      return registry.presetForSession(session) || null
    }
    return session?.header?.agentPreset
  } catch {
    // An inaccessible projection cannot establish a grant.
    return null
  }
}
