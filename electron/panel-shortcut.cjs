const fs = require('node:fs')
const path = require('node:path')

const DEFAULT_SHORTCUT = 'Alt+P'
const MODIFIERS = ['Control', 'Alt', 'Shift', 'Super']
function normalizeShortcut(value) {
  if (typeof value !== 'string' || value.length > 100) throw new Error('无效的快捷键')
  const parts = value.split('+'), key = parts.pop(), modifiers = new Set(parts)
  if (!parts.length || parts.length !== modifiers.size || parts.some(p => !MODIFIERS.includes(p)) || !parts.some(p => p !== 'Shift') || !/^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4])|Space|Tab|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Up|Down|Left|Right)$/.test(key)) {
    throw new Error('请使用 Option / Alt、Control 或 Command / Windows 键，加一个字母、数字或功能键')
  }
  return [...MODIFIERS.filter(p => modifiers.has(p)), key].join('+')
}
function shortcutLabel(value, platform) {
  return value.split('+').map(p => ({ Alt: platform === 'darwin' ? 'Option' : 'Alt', Super: platform === 'darwin' ? 'Command' : 'Windows', Control: 'Ctrl', Space: '空格' }[p] || p)).join(' + ')
}
function createPanelShortcut({ globalShortcut, settingsPath, toggle, changed = () => {}, platform = process.platform }) {
  let accelerator = DEFAULT_SHORTCUT, active = '', error = '', timer = null
  try { accelerator = normalizeShortcut(JSON.parse(fs.readFileSync(settingsPath, 'utf8')).accelerator) } catch {}
  function status() { return { accelerator, label: shortcutLabel(accelerator, platform), registered: !!active, error, capturing: !!timer, platform } }
  function emit() { changed(status()); return status() }
  function register(value) {
    try { return globalShortcut.register(value, toggle) } catch { return false }
  }
  function resume() {
    if (timer) clearTimeout(timer)
    timer = null
    if (!active && register(accelerator)) { active = accelerator; error = '' }
    else if (!active) error = '快捷键被其他应用占用或系统不允许注册，请换一个组合；仍可点击悬浮球打开'
    return emit()
  }
  function beginCapture() {
    if (timer) clearTimeout(timer)
    if (active) globalShortcut.unregister(active)
    active = ''
    // Restore the shortcut even if the settings renderer disappears mid-recording.
    timer = setTimeout(resume, 30000)
    return emit()
  }
  function set(value) {
    const next = normalizeShortcut(value)
    if (timer) resume()
    if (next === active) return status()
    if (!register(next)) throw new Error('这个快捷键已被占用或系统不支持，请换一个组合；原快捷键已保留')
    try {
      fs.mkdirSync(path.dirname(settingsPath), { recursive: true })
      fs.writeFileSync(settingsPath + '.tmp', JSON.stringify({ accelerator: next }), { mode: 0o600 })
      fs.renameSync(settingsPath + '.tmp', settingsPath)
    } catch {
      globalShortcut.unregister(next)
      throw new Error('快捷键保存失败，原快捷键已保留')
    }
    if (active) globalShortcut.unregister(active)
    accelerator = next; active = next; error = ''
    return emit()
  }
  resume()
  return { status, set, beginCapture, endCapture: resume, stop() {
    if (timer) clearTimeout(timer)
    timer = null
    if (active) globalShortcut.unregister(active)
    active = ''
  } }
}
module.exports = { DEFAULT_SHORTCUT, normalizeShortcut, shortcutLabel, createPanelShortcut }
