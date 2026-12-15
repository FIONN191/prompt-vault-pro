import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react'
import useTagOrder from '../hooks/useTagOrder.js'
import { rankTags, moveTag } from '../utils/tagOrder.js'

export default function QuickTagFilter({ prompts, categories, query, activeTag, onSelect }) {
  const { settings, save, error } = useTagOrder()
  const [over, setOver] = useState(null)
  const dragged = useRef(null)
  const order = useMemo(() => rankTags(prompts, settings, categories), [prompts, settings, categories])
  const pins = useMemo(() => new Set(settings.pinned), [settings.pinned])
  const tags = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const visiblePins = settings.pinned.filter(name => order.includes(name))
    const remaining = order.filter(name => !pins.has(name))
    const score = name => name.toLowerCase() === needle ? 2 : Number(name.toLowerCase().includes(needle))
    if (needle) remaining.sort((a, b) => score(b) - score(a))
    return [...visiblePins, ...remaining]
  }, [order, query, pins, settings.pinned])
  const tagList = useRef(null)
  const [expanded, setExpanded] = useState(false)
  const [limit, setLimit] = useState(null)
  useEffect(() => window.desktopPrompt?.onFocus(() => setExpanded(false)), [])
  useLayoutEffect(() => {
    const list = tagList.current
    const measure = () => {
      let rows = 0, top = -1
      for (const button of list.children) {
        if (button.offsetTop !== top) {
          top = button.offsetTop
          rows++
        }
        if (rows === 3) {
          setLimit(button.dataset.tag)
          return
        }
      }
      setLimit(null)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [tags])
  useLayoutEffect(() => { tagList.current.parentElement.scrollTop = 0 }, [query])
  const cutoff = limit === null ? -1 : tags.indexOf(limit)
  const togglePin = tag => {
    const pinned = pins.has(tag) ? settings.pinned.filter(name => name !== tag) : [tag, ...settings.pinned]
    save({ pinned })
    tagList.current.parentElement.scrollTop = 0
  }
  const reorder = (source, target) => {
    if (pins.has(source) !== pins.has(target)) return
    if (pins.has(source)) save({ pinned: moveTag(settings.pinned, source, target) })
    else save({ order: moveTag(order, source, target) })
  }
  const toggleLabel = expanded ? '收起标签' : '展开全部标签'
  return <div className="qv-tag-area">
    {cutoff >= 0 && <button className="qv-tag-toggle" aria-expanded={expanded}
      aria-label={toggleLabel} title={toggleLabel} onClick={() => setExpanded(value => !value)}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg>
    </button>}
    {error && <small role="alert">{error}</small>}
    <div className={`qv-tags ${expanded ? 'is-expanded' : ''}`} aria-label="标签筛选">
      <div className="qv-tag-rows" ref={tagList}>
      <button className={`qv-tag ${!activeTag ? 'is-active' : ''}`} onClick={() => onSelect(null)} aria-pressed={!activeTag}>全部</button>
      {tags.map((tag, index) => <button inert={!expanded && cutoff >= 0 && index >= cutoff} key={tag} data-tag={tag}
        className={`qv-tag ${activeTag === tag ? 'is-active' : ''} ${over === tag ? 'is-drop-target' : ''}`}
        draggable={settings.mode === 'custom'} aria-pressed={activeTag === tag}
        title={`${tag} · 右键${pins.has(tag) ? '取消置顶' : '置顶'}${settings.mode === 'custom' ? ' · 拖拽排序' : ''}`}
        onContextMenu={e => { e.preventDefault(); e.stopPropagation(); togglePin(tag) }}
        onClick={() => { if (!dragged.current) onSelect(activeTag === tag ? null : tag) }}
        onDragStart={e => { dragged.current = tag; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', tag) }}
        onDragOver={e => { if (dragged.current && pins.has(dragged.current) === pins.has(tag) && settings.mode === 'custom') { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(tag) } }}
        onDrop={e => { e.preventDefault(); if (dragged.current) reorder(dragged.current, tag); dragged.current = null; setOver(null) }}
        onDragEnd={() => { dragged.current = null; setOver(null) }}
        onKeyDown={e => {
          if (settings.mode !== 'custom' || !e.altKey || !['ArrowLeft','ArrowRight'].includes(e.key)) return
          e.preventDefault()
          const target = tags[tags.indexOf(tag) + (e.key === 'ArrowLeft' ? -1 : 1)]
          if (target) reorder(tag, target)
        }}>
          {pins.has(tag) && <svg className="qv-pin" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6 2h12v2l-2 1v6l4 4v1h-7l-1 7-1-7H4v-1l4-4V5L6 4z" />
          </svg>}{tag}</button>)}
      </div>
    </div>
  </div>
}
