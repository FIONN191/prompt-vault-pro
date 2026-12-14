// The panel and the desktop OCR handoff use the same prompt format.
export function quickCaptureForm(text, category, title = '', fromSnapliq = false) {
  const body = text.trim()
  if (!body) throw new Error('提示词不能为空')
  const chinese = /[㐀-鿿]/.test(body)
  const derived = Array.from(body.replace(/\s+/g, ' ')).slice(0, 24).join('')
  return {
    title: title.trim() || derived,
    category,
    platform: '通用',
    tags: fromSnapliq ? ['快速录入', 'Snapliq'] : ['快速录入'],
    description: '',
    chinesePrompt: chinese ? body : '',
    englishPrompt: chinese ? '' : body,
    shortPrompt: '',
    strongPrompt: '',
    negativePrompt: '',
    variables: [],
    usageNotes: '',
    isFavorite: false,
  }
}

// A retry must be safe even when the acknowledgement was lost after saving.
export function hasQuickCapture(prompts, form) {
  const body = item => (item.englishPrompt || item.chinesePrompt || item.shortPrompt || item.strongPrompt || '')
    .trim().replace(/\r\n?/g, '\n')
  const expected = body(form)
  return prompts.some(item => body(item) === expected)
}
