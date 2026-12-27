export const themes = [
  ['ocean', '深海蓝', '#275dd6', '#eaf1ff'],
  ['forest', '松林绿', '#087e64', '#e5f6ee'],
  ['sun', '暖阳橙', '#bb5816', '#fff1e2'],
  ['iris', '鸢尾紫', '#7746b4', '#f2ecfc'],
  ['rose', '胭脂红', '#bc405d', '#ffebef'],
  ['ink', '水墨灰', '#404857', '#f0f1f4'],
  ['tea', '茶褐', '#83572c', '#f7f1e8'],
  ['slate', '雾蓝', '#4a6c83', '#eaf2f5'],
  ['night', '夜读', '#99bcff', '#1e2533'],
]
export const fonts = {
  sans: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
  serif: '"Songti SC", SimSun, "Noto Serif CJK SC", serif',
  kai: 'KaiTi, STKaiti, "Kaiti SC", serif',
  mono: 'Consolas, Menlo, monospace',
}
export const gaps = [0, 4, 8, 12, 14, 16, 18, 20, 24, 28, 32]
export const layouts = {
  classic: ['经典排版', 'ocean', 'sans', 1.8, 16, false],
  science: ['科研前沿', 'ocean', 'sans', 1.8, 18, true],
  earth: ['遥感视界', 'forest', 'sans', 1.9, 20, false],
  steps: ['GIS 实战', 'sun', 'sans', 1.7, 16, true],
  notes: ['学术笔记', 'ink', 'serif', 1.9, 14, false],
  tools: ['工具分享', 'iris', 'sans', 1.7, 16, false],
}
export function withLayout(style, id) {
  const [, theme, font, leading, gap, number] = layouts[id]
  const accent = id === 'science' ? '#164578' : themes.find((t) => t[0] === theme)[2]
  return cleanStyle({
    ...style,
    layout: id,
    theme,
    accent,
    font,
    leading,
    gap,
    number,
    headerBg: '',
    h1Color: '',
    h2Color: '',
    h3Color: '',
    h4Color: '',
  })
}
export const baseStyle = {
  layout: 'classic',
  autoFigure: false,
  theme: 'ocean',
  accent: themes[0][2],
  size: 16,
  font: 'sans',
  leading: 1.8,
  gap: 16,
  indent: false,
  links: true,
  number: false,
  toc: false,
  includeTitle: false,
  css: '',
  headerBg: '',
  h1Color: '',
  h2Color: '',
  h3Color: '',
  h4Color: '',
  h1Size: 23,
  h2Size: 20,
  h3Size: 18,
  h4Size: 16,
}
export const isColor = (s) => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s)
export function cleanStyle(raw) {
  const style = { ...baseStyle }
  if (!raw || typeof raw !== 'object') return style
  for (const [key, value] of Object.entries(raw)) {
    if (!Object.hasOwn(style, key)) continue
    if (typeof style[key] === 'boolean' && typeof value === 'boolean') style[key] = value
    if ((key.endsWith('Color') || key === 'accent' || key === 'headerBg') && isColor(value))
      style[key] = value
    if (key === 'size' || key.endsWith('Size')) {
      const n = parseInt(value, 10)
      if (n >= 12 && n <= (key === 'size' ? 24 : 36)) style[key] = n
    }
    if (key === 'layout' && typeof value === 'string' && Object.hasOwn(layouts, value)) style.layout = value
    if (key === 'theme' && themes.some(([id]) => id === value)) style.theme = value
    if (key === 'font' && Object.hasOwn(fonts, value)) style.font = value
    if (key === 'gap' && gaps.includes(+value)) style.gap = +value
    if (key === 'leading' && [1.5, 1.6, 1.7, 1.8, 1.9, 2, 2.2].includes(+value)) style.leading = +value
    if (key === 'css' && typeof value === 'string') style.css = value.slice(0, 12000)
  }
  return style
}

// 只识别从 1 起始的完整行号列，普通列表、编号代码和不连续的列保持原样。
export function withoutLineNumbers(text) {
  if (!/^\uFEFF?1\t {0,3}#\s+\S/.test(text)) return text
  const lines = text.replace(/^\uFEFF/, '').split('\n')
  const count = lines.length - (lines.at(-1) === '' ? 1 : 0)
  if (count < 3) return text
  for (let i = 0; i < count; i++) {
    const prefix = i + 1 + '\t'
    if (!lines[i].startsWith(prefix)) return text
    lines[i] = lines[i].slice(prefix.length)
  }
  return lines.join('\n')
}
export function splitTitle(text) {
  const m = text.match(/^(?:\uFEFF)?(?:[ \t]*\r?\n)* {0,3}#[ \t]+([^\r\n]+)(?:\r?\n|$)/)
  if (!m) return { title: '', body: text }
  return {
    title: m[1]
      .trim()
      .replace(/\s+#+$/, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\*\*|__|`/g, ''),
    body: text.slice(m[0].length).replace(/^\s*\n/, ''),
  }
}
export function articleTitle(doc) {
  return splitTitle(doc.text).title || doc.name || '未命名文章'
}
export function setTitle(doc, title) {
  const { body } = splitTitle(doc.text)
  return (title.trim() ? '# ' + title.trim().replace(/\n/g, ' ') + '\n\n' : '') + body
}
export function wordCount(text) {
  return (
    text.match(
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{Script=Latin}0-9]+(?:[-'.][\p{Script=Latin}0-9]+)*/gu,
    ) || []
  ).length
}
export function newDocument(text = '', options = {}) {
  return {
    id: crypto.randomUUID(),
    updated: Date.now(),
    text,
    images: [],
    name: '',
    author: '',
    summary: '',
    ...options,
    style: cleanStyle(options.style),
  }
}
export function safeName(value) {
  return (
    String(value || '文章')
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, '-')
      .slice(0, 70)
      .replace(/[. ]+$/, '') || '文章'
  )
}
export function legacyDocuments(storage) {
  const read = (key, fallback) => {
    try {
      return JSON.parse(storage.getItem(key)) ?? fallback
    } catch {
      return fallback
    }
  }
  const found = []
  function add(text, images, name, preview, updated) {
    if (typeof text !== 'string' || (!text && !preview)) return
    found.push(
      newDocument(text, {
        name,
        images: Array.isArray(images)
          ? images.filter((_, i) => i < 5000).map((v) => (typeof v === 'string' ? v : ''))
          : [],
        oldPreview: typeof preview === 'string' ? preview : '',
        updated: Number(updated) || Date.now(),
        style: { css: storage.getItem('gs_custom_css') || '' },
      }),
    )
  }
  add(
    storage.getItem('geshifang_draft') ?? '',
    read('geshifang_draft_images', []),
    '旧版工作区',
    storage.getItem('geshifang_draft_preview'),
  )
  for (const [name, entry] of Object.entries(read('geshifang_drafts', {}))) {
    add(typeof entry === 'string' ? entry : entry?.text, entry?.images, name, entry?.preview, entry?.time)
  }
  return found
}
