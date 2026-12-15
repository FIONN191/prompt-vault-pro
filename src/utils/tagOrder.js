export const TAG_ORDER_KEY = 'prompt_vault_quick_tag_order_v1'
export function normalizeTagOrder(value) {
  const names = list => [...new Set(Array.isArray(list) ? list.filter(t => typeof t === 'string' && t) : [])]
  return {
    mode: value?.mode === 'custom' ? 'custom' : 'frequency',
    order: names(value?.order),
    pinned: names(value?.pinned),
  }
}
export function rankTags(prompts, settings, categories = []) {
  const counts = new Map()
  for (const prompt of prompts) {
    const count = Number.isSafeInteger(prompt.useCount) && prompt.useCount >= 0 ? prompt.useCount : prompt.lastUsedAt ? 1 : 0
    for (const tag of new Set(prompt.tags || [])) counts.set(tag, (counts.get(tag) || 0) + count)
  }
  // Keep empty categories selectable without writing synthetic tags to the library.
  for (const { zh } of categories) if (!counts.has(zh)) counts.set(zh, 0)
  const frequency = [...counts.keys()].sort((a,b) => counts.get(b)-counts.get(a) || a.localeCompare(b,'zh-CN'))
  if (settings.mode !== 'custom') return frequency
  const saved = settings.order.filter(t => counts.has(t))
  return [...saved, ...frequency.filter(t => !saved.includes(t))]
}
export function moveTag(tags, source, target) {
  if (source === target || !tags.includes(source) || !tags.includes(target)) return tags
  const next = tags.filter(t => t !== source)
  next.splice(tags.indexOf(target), 0, source)
  return next
}
