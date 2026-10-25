export function shortcutFromEvent(event) {
  if (event.isComposing || event.repeat) return null
  const modifiers = [event.ctrlKey && 'Control', event.altKey && 'Alt', event.shiftKey && 'Shift', event.metaKey && 'Super'].filter(Boolean)
  if (!event.ctrlKey && !event.altKey && !event.metaKey) return null
  // Option changes event.key on macOS (Option+P is π); use the physical key.
  const code = event.code
  const key = /^Key[A-Z]$/.test(code) ? code.slice(3) : /^Digit[0-9]$/.test(code) ? code.slice(5) : /^F(?:[1-9]|1\d|2[0-4])$/.test(code) ? code : ({ Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' }[code])
  return key ? [...modifiers, key].join('+') : null
}
export function formatShortcut(value, platform) {
  return value.split('+').map(p => ({ Alt: platform === 'darwin' ? 'Option' : 'Alt', Super: platform === 'darwin' ? 'Command' : 'Windows', Control: 'Ctrl', Space: '空格' }[p] || p)).join(' + ')
}
