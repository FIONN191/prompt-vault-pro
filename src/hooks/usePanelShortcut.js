import { useEffect, useState } from 'react'

export default function usePanelShortcut() {
  const bridge = window.desktopPrompt
  const [shortcut, setShortcut] = useState(null)
  useEffect(() => {
    if (!bridge?.shortcut) return
    let alive = true
    const update = value => { if (alive) setShortcut(value) }
    const unsubscribe = bridge.onShortcut(update)
    bridge.shortcut('status').then(result => { if (result.ok) update(result.data) }).catch(() => {})
    return () => { alive = false; unsubscribe() }
  }, [bridge])
  return shortcut
}
