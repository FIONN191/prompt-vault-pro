import { useEffect, useState } from 'react'
import usePanelShortcut from '../hooks/usePanelShortcut.js'
import { shortcutFromEvent, formatShortcut } from '../utils/shortcut.js'

export default function PanelShortcutSettings() {
  const shortcut = usePanelShortcut()
  const bridge = window.desktopPrompt
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => () => { bridge.shortcut('end-capture').catch(() => {}) }, [bridge])
  const button = 'btn-ghost rounded-xl px-4 py-2.5 text-sm cursor-pointer disabled:opacity-40'
  async function save(value) {
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await bridge.shortcut('set', value)
      if (!result.ok) throw new Error(result.error)
      setDraft(''); setMessage(`已保存：${result.data.label}`)
    } catch (e) { setError(e.message || '快捷键设置失败，请重试') }
    finally { setBusy(false) }
  }
  return <div className="border-t border-line mt-5 pt-4 space-y-3">
    <label className="block text-sm font-medium" htmlFor="panel-shortcut">快速面板快捷键</label>
    <p className="text-xs text-dim">在任何应用中打开 / 收起面板。点击下方录制框，再按下组合键。</p>
    <div className="flex flex-wrap items-center gap-2">
      <input id="panel-shortcut" className="input-cyber px-3 py-2.5 text-sm min-w-48" readOnly disabled={busy || !shortcut}
        value={draft ? formatShortcut(draft, shortcut?.platform) : shortcut?.capturing ? '请按下组合键…' : shortcut?.label || '正在读取…'}
        onFocus={() => { setMessage(''); setError(''); bridge.shortcut('begin-capture').catch(() => setError('无法录制快捷键，请重试')) }}
        onBlur={() => bridge.shortcut('end-capture').catch(() => {})}
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setDraft(''); event.currentTarget.blur(); return }
          if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) return
          event.preventDefault(); event.stopPropagation()
          const value = shortcutFromEvent(event)
          if (value) { setDraft(value); setError('') }
          else if (!['Alt', 'Control', 'Shift', 'Meta'].includes(event.key)) setError('请按住 Option / Alt、Control 或 Command / Windows，再按一个字母、数字或功能键')
        }} />
      <button className={button} disabled={busy || !draft} onClick={() => save(draft)}>保存快捷键</button>
      <button className={button} disabled={busy || !shortcut} onClick={() => save('Alt+P')}>恢复默认</button>
    </div>
    <p className="text-xs text-dim">默认：{formatShortcut('Alt+P', shortcut?.platform)} · Esc 取消录制 · 保存后立即生效</p>
    {(error || shortcut?.error) && <p className="text-sm text-magenta" role="alert">{error || shortcut.error}</p>}
    {message && <p className="text-sm" role="status">{message}</p>}
  </div>
}
