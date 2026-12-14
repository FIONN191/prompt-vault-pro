// Global floating action button (pinned to the right edge, like a browser-extension
// dock). Click / ⌘K to pop out a panel that does two things:
//   1. quick-capture a brand-new prompt into the vault without leaving the current view
//   2. search existing prompts and copy one with a single click
import { useEffect, useMemo, useRef, useState } from 'react'
import { usePreferences } from '../PreferencesContext.jsx'
import './QuickPromptFab.css'
import usePanelShortcut from '../hooks/usePanelShortcut.js'
import QuickTagFilter from './QuickTagFilter.jsx'
import QuickPanelData from './QuickPanelData.jsx'
import PromptEditorModal from './PromptEditorModal.jsx'
import { quickCaptureForm } from '../utils/quickCapture.js'

const mainTextOf = (p) => p.englishPrompt || p.chinesePrompt || p.shortPrompt || p.strongPrompt || ''

/* small 4-point sparkle, echoes the reference button's badge */
function Sparkle({ className }) {
  return (
    <svg viewBox="0 0 12 12" className={className} aria-hidden="true">
      <path
        d="M6 0c.45 2.7 1.5 3.75 4.2 4.2-2.7.45-3.75 1.5-4.2 4.2-.45-2.7-1.5-3.75-4.2-4.2C4.5 3.75 5.55 2.7 6 0Z"
        fill="currentColor"
      />
    </svg>
  )
}

/* prompt / chat-bubble glyph */
function PromptGlyph({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path
        d="M4 6.2A2.6 2.6 0 0 1 6.6 3.6h10.8A2.6 2.6 0 0 1 20 6.2v6.6a2.6 2.6 0 0 1-2.6 2.6H10l-4.2 3.4v-3.4h-.2A2.6 2.6 0 0 1 4 12.8V6.2Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M8 8.6h8M8 11.2h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export default function QuickPromptFab({ prompts, onQuickAdd, onEditPrompt, onCopy, onOpenPrompt, onCreateCategory, onManageData, insertion, onOpenSettings, desktop = false }) {
  const shortcut = usePanelShortcut()
  const { categories, preferences, savePreferences } = usePreferences()
  const [editing, setEditing] = useState(null)
  const [captureOpen, setCaptureOpen] = useState(false)
  const [activeTag, setActiveTag] = useState(null)
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [grid, setGrid] = useState(false)
  const [dataOpen, setDataOpen] = useState(false)
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [categoryBusy, setCategoryBusy] = useState(false)
  const pendingCategory = useRef(null)
  const [locked, setLocked] = useState(false)
  const searchRef = useRef(null)
  const categoryNames = useMemo(() => new Map(categories.map(c => [c.id, c.zh])), [categories])
  useEffect(() => {
    if (activeTag && !categories.some(c => c.zh === activeTag) && !prompts.some(p => p.tags.includes(activeTag))) {
      setActiveTag(null)
    }
  }, [categories, prompts, activeTag])
  const changeTheme = () => {
    const theme = preferences.theme === 'light' ? 'minimal' : 'light'
    if (desktop) window.desktopPrompt.requestTheme(theme)
    else savePreferences({ ...preferences, theme })
  }
  const [open, setOpen] = useState(desktop)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [category, setCategory] = useState(categories[0].id)
  useEffect(() => {
    if (pendingCategory.current && categories.some(c => c.id === pendingCategory.current)) { setCategory(pendingCategory.current); pendingCategory.current = null; return }
    if (!categories.some(c => c.id === category)) setCategory(categories[0].id)
  }, [categories, category])
  const [q, setQ] = useState('')
  const textRef = useRef(null)
  const savingRef = useRef(false)
  const close = () => desktop ? window.desktopPrompt.close() : setOpen(false)
  useEffect(() => {
    if (desktop) return window.desktopPrompt.onFocus(() => { if (!editing) searchRef.current?.focus() })
  }, [desktop, editing])

  // global shortcut: ⌘/Ctrl+K toggles the panel, Esc closes it
  useEffect(() => {
    const onKey = (e) => {
      if (!window.desktopPrompt && (e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault()
        if (!desktop && window.desktopPrompt) window.desktopPrompt.toggle()
        else if (!desktop) setOpen((o) => !o)
      } else if (e.key === 'Escape') {
        if (desktop) window.desktopPrompt.close()
        else setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [desktop])

  // focus the capture box when the panel opens
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => (captureOpen ? textRef : searchRef).current?.focus(), 60)
    return () => clearTimeout(t)
  }, [open, captureOpen])

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const time = (iso) => (iso ? new Date(iso).getTime() : 0)
    let list = prompts
    if (needle) {
      list = prompts.filter((p) =>
        [
          p.title,
          p.description,
          p.chinesePrompt,
          p.englishPrompt,
          p.shortPrompt,
          p.strongPrompt,
          p.negativePrompt,
          p.usageNotes,
          p.tags.join(' '),
          p.platform,
          p.category,
          categoryNames.get(p.category),
        ]
          .join('\n')
          .toLowerCase()
          .includes(needle),
      )
    }
    // favorites first, then most-recently used / updated
    const recency = (p) => Math.max(time(p.lastUsedAt), time(p.updatedAt))
    list = list.filter(p => (!favoritesOnly || p.isFavorite) && (!activeTag || p.tags.includes(activeTag) || categoryNames.get(p.category) === activeTag))
    return [...list]
      .sort((a, b) => {
        if (!!b.isFavorite !== !!a.isFavorite) return (b.isFavorite ? 1 : 0) - (a.isFavorite ? 1 : 0)
        return recency(b) - recency(a)
      })

  }, [prompts, q, categoryNames, favoritesOnly, activeTag])

  const exactCategory = categories.find(c => c.zh.toLowerCase() === (activeTag || q.trim()).toLowerCase())
  const emptyCategory = exactCategory && !favoritesOnly && !results.length &&
    (!q.trim() || exactCategory.zh.toLowerCase().includes(q.trim().toLowerCase())) &&
    !prompts.some(p => p.category === exactCategory.id)
  const startCapture = () => {
    if (exactCategory && !captureOpen) setCategory(exactCategory.id)
    setDataOpen(false)
    setCaptureOpen(true)
    textRef.current?.focus()
  }

  const createCategory = async () => {
    if (categoryBusy) return
    setCategoryError(''); setCategoryBusy(true)
    try {
      const created = await onCreateCategory(categoryName)
      pendingCategory.current = created.id
      setCategory(created.id); setCategoryName(''); setCategoryOpen(false)
    } catch (e) { setCategoryError(e.message) }
    finally { setCategoryBusy(false) }
  }
  const submit = async () => {
    if (savingRef.current) return
    const body = text.trim()
    if (!body) {
      textRef.current?.focus()
      return
    }
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    try {
      const ok = await onQuickAdd(quickCaptureForm(body, category, title))
      if (ok !== false) {
        setTitle('')
        setText('')
        textRef.current?.focus()
      }
    } catch {
      setSaveError('保存失败，输入已保留。请检查可用存储空间后重试。')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const copyRow = (p) => onCopy(p, mainTextOf(p), '提示词')

  return (
    <>
      {/* floating button — hidden while the panel is open (panel covers this edge) */}
      {!open && (
        <button
          onClick={() => window.desktopPrompt ? window.desktopPrompt.toggle() : setOpen(true)}
          aria-label="快速提示词面板"
          title="快速提示词 (⌘K)"
          className="fab-dock fixed right-3 top-1/2 z-50 grid h-14 w-14 place-items-center rounded-full border border-neon/50 bg-panel/90 text-neon backdrop-blur-md shadow-[0_0_20px_rgba(0,229,255,0.25)] transition-[box-shadow,border-color] hover:border-neon hover:shadow-[0_0_30px_rgba(0,229,255,0.55)] cursor-pointer"
        >
          <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center text-magenta drop-shadow-[0_0_6px_rgba(255,46,196,0.7)]">
            <Sparkle className="h-3 w-3" />
          </span>
          <PromptGlyph className="h-6 w-6" />
        </button>
      )}

      {open && (
        <>
          {/* click-away catcher (below the panel, above the app) */}
          <div className="fixed inset-0 z-40" onClick={close} />

          <aside className={`quick-vault-panel fixed z-50 flex flex-col ${desktop ? 'quick-vault-desktop inset-0' : 'quick-vault-web right-3 top-3 bottom-3'} ${captureOpen || dataOpen ? 'qv-tools-open' : ''}`} aria-label="快速提示词">
            <header className={`quick-vault-header ${desktop && !locked ? 'quick-prompt-drag-handle' : ''}`} title={desktop && !locked ? '按住标题栏拖动面板' : undefined}>
              <span className="quick-vault-grip" aria-hidden="true">⠿</span>
              <div className="quick-vault-brand"><strong>Prompt Vault<span>PRO</span></strong><small>快速提示词</small></div>
              <button className="qv-icon qv-theme" onClick={changeTheme} aria-label={preferences.theme === 'light' ? '切换到深色模式' : '切换到浅色模式'} title="切换明暗主题">{preferences.theme === 'light' ? '☾' : '☀'}</button>
              <button className="qv-primary qv-add" onClick={() => captureOpen ? setCaptureOpen(false) : startCapture()} aria-expanded={captureOpen}>{captureOpen ? '收起' : '+ 新增'}</button>
              {desktop && <button className={`qv-icon ${locked ? 'is-active' : ''}`} onClick={() => setLocked(v => !v)} aria-label={locked ? '解锁面板位置' : '固定面板位置'} aria-pressed={locked} title={locked ? '解锁后可拖动' : '固定面板位置'}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="3"/><path d={locked ? 'M8 10V7a4 4 0 0 1 8 0v3' : 'M8 10V7a4 4 0 0 1 8 0'}/></svg>
              </button>}
              <button onClick={close} className="qv-icon qv-close" aria-label="关闭" title="收起面板 (Esc)">×</button>
            </header>

            {captureOpen && <section className="qv-capture" aria-label="快速录入">
              <div className="qv-section-heading"><span>快速录入</span><small>⌘ / Ctrl + Enter 保存</small></div>
              {saveError && <p role="alert" className="text-xs text-magenta">{saveError}</p>}
              <input value={title} onChange={e => setTitle(e.target.value)} placeholder="标题（可留空，自动生成）" className="qv-input" />
              <textarea ref={textRef} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); submit() } }} rows={3} placeholder="在这里快速输入提示词…（⌘↵ 直接存入）" className="qv-input qv-textarea" />
              <div className="qv-capture-actions"><select aria-label="快速录入分类" value={category} onChange={e => setCategory(e.target.value)} className="qv-input">{categories.map(c => <option key={c.id} value={c.id}>{c.zh}</option>)}</select><button onClick={submit} disabled={saving} className="qv-primary">{saving ? '正在保存…' : '存入素材库'}</button></div>
              {onCreateCategory && <button className="qv-new-category" onClick={() => setCategoryOpen(v => !v)} aria-expanded={categoryOpen}>＋ 新建分类</button>}
              {categoryOpen && <form className="qv-category-form" onSubmit={e => { e.preventDefault(); createCategory() }}><input autoFocus className="qv-input" aria-label="新分类名称" placeholder="分类名称" maxLength={40} value={categoryName} onChange={e => setCategoryName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault() }} /><button className="qv-primary" disabled={categoryBusy || !categoryName.trim()}>{categoryBusy ? '创建中…' : '创建'}</button></form>}
              {categoryError && <p role="alert">{categoryError}</p>}
            </section>}

            {dataOpen && onManageData && <QuickPanelData onManageData={onManageData} />}
            <div className="qv-search-area">
              <div className="qv-search-row">
                <div className="qv-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input ref={searchRef} value={q} onChange={e => setQ(e.target.value)} placeholder="搜索提示词、分类或标签…" aria-label="搜索提示词或标签" />{q && <button onClick={() => { setQ(''); searchRef.current?.focus() }} aria-label="清空搜索">×</button>}</div>
                <button className={`qv-icon qv-favorites ${favoritesOnly ? 'is-active' : ''}`}
                  aria-label="只看收藏" aria-pressed={favoritesOnly}
                  title={favoritesOnly ? '取消收藏筛选' : `只看收藏（${prompts.filter(p => p.isFavorite).length}）`}
                  onClick={() => setFavoritesOnly(value => !value)}>
                  <svg viewBox="0 0 24 24" fill={favoritesOnly ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                    <path d="m12 2 3.1 6.4 7 .98-5.07 4.95 1.2 7L12 18l-6.23 3.33 1.2-7L1.9 9.38l7-.98Z" />
                  </svg>
                </button>
                <button className={`qv-icon qv-layout ${grid ? 'is-active' : ''}`} onClick={() => setGrid(v => !v)} aria-label={grid ? '切换列表视图' : '切换网格视图'} aria-pressed={grid} title={grid ? '列表视图' : '网格视图'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">{grid ? <path d="M4 6h16M4 12h16M4 18h16"/> : <><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></>}</svg></button>
              </div>
              <QuickTagFilter prompts={prompts} categories={categories} query={q} activeTag={activeTag} onSelect={setActiveTag} />
            </div>

            <div className="qv-list-heading"><span>{favoritesOnly ? '我的收藏' : activeTag || '全部提示词'}<b>{results.length}</b></span><small>{insertion?.enabled ? insertion.permitted ? '点击插入目标输入框' : '权限未就绪 · 点击仅复制' : '点击卡片即可复制'}</small></div>
            <div className={`qv-results ${grid ? 'is-grid' : ''}`}>
              {emptyCategory ? <div className="qv-empty">
                <strong>「{exactCategory.zh}」分类暂无提示词</strong>
                <button className="qv-primary" onClick={() => { setCategory(exactCategory.id); startCapture() }}>在此分类新增提示词</button>
              </div> : results.length === 0 ? <div className="qv-empty"><span>⌕</span><strong>{prompts.length ? '没有匹配的提示词' : '收藏你的第一条灵感'}</strong><p>{prompts.length ? '换个关键词，或调整标签和收藏筛选。' : '点击顶部「新增」，把常用提示词放在手边。'}</p>{prompts.length > 0 && <button className="qv-tag" onClick={() => { setQ(''); setActiveTag(null); setFavoritesOnly(false) }}>清空筛选</button>}</div> : results.map(p => <article className="qv-card" key={p.id} onContextMenu={onEditPrompt ? e => { e.preventDefault(); e.stopPropagation(); setEditing(p) } : undefined}>
                <button className="qv-card-copy" onClick={() => copyRow(p)} title={insertion?.enabled ? '插入到目标输入框（不发送）· 右键编辑' : '点击复制主提示词 · 右键编辑'} aria-label={`${insertion?.enabled ? '插入' : '复制'} ${p.title}`}><span className="qv-card-title">{p.isFavorite && <span className="qv-star">☆</span>}{p.title}</span><span className="qv-card-meta">{(p.tags.length ? p.tags.slice(0, 2) : [categories.find(c => c.id === p.category)?.zh || p.category]).map(tag => <span className="qv-badge" key={tag}>{tag}</span>)}</span>{grid && <span className="qv-card-description">{p.description || mainTextOf(p)}</span>}</button>
                {onOpenPrompt && <button className="qv-detail" onClick={() => { onOpenPrompt(p); close() }} title="查看详情" aria-label={`查看详情 ${p.title}`}>↗</button>}
              </article>)}
            </div>

            <footer className="qv-footer">
              <div className="qv-footer-meta">{onOpenSettings && <button onClick={onOpenSettings} title="打开账号与设置">设置</button>}<span>{desktop ? (shortcut?.error ? '快捷键不可用 · 设置中修改' : shortcut?.label || '快捷键读取中') : '⌘/Ctrl + K'}<span className="qv-dot">·</span>Esc 收起</span><span>{onManageData ? <button onClick={() => { setDataOpen(v => !v); setCaptureOpen(false) }} aria-expanded={dataOpen}>⚙ 提示词数据</button> : '本地保存'}</span></div><span className="qv-resize-hint" title="拖动窗口边缘调整大小" aria-hidden="true">◢</span></footer>
          </aside>
          {editing && <PromptEditorModal key={editing.id} initial={editing} isNew={false}
            onClose={() => setEditing(null)}
            onSave={async form => {
              const ok = await onEditPrompt(editing.id, form)
              if (ok !== false) setEditing(null)
              return ok
            }} />}

        </>
      )}
    </>
  )
}
