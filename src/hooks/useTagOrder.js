import { useEffect, useState } from 'react'
import { TAG_ORDER_KEY, normalizeTagOrder } from '../utils/tagOrder.js'

function readOrder() {
  try { return normalizeTagOrder(JSON.parse(localStorage.getItem(TAG_ORDER_KEY))) }
  catch { return normalizeTagOrder(null) }
}

export default function useTagOrder() {
  const [settings, setSettings] = useState(readOrder)
  const [error, setError] = useState('')
  useEffect(() => {
    const sync = () => setSettings(readOrder())
    const storage = event => { if (event.key === TAG_ORDER_KEY) sync() }
    window.addEventListener('storage', storage)
    window.addEventListener(TAG_ORDER_KEY, sync)
    return () => {
      window.removeEventListener('storage', storage)
      window.removeEventListener(TAG_ORDER_KEY, sync)
    }
  }, [])
  const save = changes => {
    try {
      localStorage.setItem(TAG_ORDER_KEY, JSON.stringify({ ...readOrder(), ...changes }))
      window.dispatchEvent(new Event(TAG_ORDER_KEY))
      setError('')
    } catch { setError('标签排序保存失败，请重试') }
  }
  return { settings, save, error }
}
