import { referenceText } from '../references.js'
import { canonicalLink } from '../doi.js'
import { ORDERED_LIST_RE, TASK_LIST_RE, UNORDERED_LIST_RE } from './textProcessor.js'

// 围栏代码块：``` 或 ~~~，符号至少 3 个，允许最多 3 个前导空格与语言信息串（如 c++、objective-c）。
// 开/闭围栏分开判断：闭围栏要求符号类型一致且长度不短于开围栏。
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/
const CODE_INDENT_RE = /^(?:\t|    )/
// 标题层级遵循标准 Markdown（CommonMark）：# → H1，## → H2，### → H3，#### 及以上 → H4。
// 中文序号与括号序号同样可作标题标记；【标题】形式对应 H3。
const ATX_RE = /^(#{1,6})\s+(.+)$/
const H1_CN_RE = /^(?:[一二三四五六七八九十]+[、.．]|第[一二三四五六七八九十\d]+[章节篇部分])\s*(.+)$/
const H2_CN_RE = /^[（(][一二三四五六七八九十]+[)）]\s*(.+)$/
// 【标题】/［标题］ 形式的 H3；方括号内容为标题，其后若有正文一并保留，避免丢字
const BRACKET_H_RE = /^[【［]([^】］]+)[】］]\s*(.*)$/
const HR_RE = /^-{3,}$/
const BQ_RE = /^>\s?(.+)$/
const BOLD_RE = /\*\*(.+?)\*\*/g
const BOLD_UND_RE = /__(.+?)__/g
// 斜体：*文字* / _文字_。下划线斜体加词边界约束，避免误伤 snake_case 之类的标识符。
const ITALIC_RE = /\*([^*\n]+)\*/g
const ITALIC_UND_RE = /(^|[^\w])_([^_\n]+)_(?=[^\w]|$)/g
const STRIKE_RE = /~~(.+?)~~/g
// 行内代码：反引号数量需成对匹配，支持 ``含反引号`` 的多反引号写法
const INLINE_CODE_RE = /(`+)([^`]+)\1/g
// 独立成行的块级公式：$$ ... $$
const FORMULA_RE = /^\$\$(.+?)\$\$$/

const P_STYLE =
  'font-size:15px; color:#2D2D2D; line-height:1.8; text-align:justify; overflow-wrap:break-word; margin:0 0 1em 0;'
const BQ_STYLE =
  'background:#F7F8FA; border-left:4px solid #2B6CB0; padding:12px 16px; margin:16px 0; border-radius:0 6px 6px 0; color:#666; font-size:15px; line-height:1.8; overflow-wrap:break-word;'
// margin 只由 renderList 按层级追加，避免样式串里出现两次 margin 声明
const UL_STYLE = 'padding-left:1.5em; font-size:15px; line-height:1.8; overflow-wrap:break-word;'
const OL_STYLE = 'padding-left:1.5em; font-size:15px; line-height:1.8; overflow-wrap:break-word;'
const LI_STYLE = 'margin-bottom:6px;'
const TABLE_STYLE =
  'width:100%; border-collapse:separate; border-spacing:0; border:1px solid #E5E6EB; border-radius:6px; overflow:hidden; margin:16px 0; font-size:14px; line-height:1.6;'
// 表头分隔线颜色按文字色（深/浅）在 renderTable 里动态拼接
const TH_STYLE = 'font-weight:600; padding:10px 14px; text-align:left;'
const TD_STYLE =
  'padding:10px 14px; border-right:1px solid #E5E6EB; border-bottom:1px solid #E5E6EB; color:#2D2D2D; overflow-wrap:break-word;'
// 次要文字（图片说明、脚注、未勾选标记）统一用 #767676：白底对比度 4.54:1，满足 WCAG AA
const MUTED_COLOR = '#767676'
// 长代码行折行而不是撑破容器：pre-wrap 保留换行与缩进，同时允许在任意位置断行
const CODE_BLOCK_STYLE =
  "background:#1E1E2E; color:#CDD6F4; border-radius:6px; padding:14px 16px; margin:16px 0; font-size:13px; line-height:1.7; white-space:pre-wrap; overflow-wrap:anywhere; word-break:break-word; font-family:'JetBrains Mono','Fira Code','Consolas',monospace;"

const STRONG_STYLE = 'font-weight:700; color:#1A3C6D;'
const EM_STYLE = 'font-style:italic;'

function renderBold(text) {
  return text
    .replace(BOLD_RE, `<strong style="${STRONG_STYLE}">$1</strong>`)
    .replace(BOLD_UND_RE, `<strong style="${STRONG_STYLE}">$1</strong>`)
}

function renderItalic(text) {
  return text
    .replace(ITALIC_RE, `<em style="${EM_STYLE}">$1</em>`)
    .replace(ITALIC_UND_RE, (m, pre, inner) => `${pre}<em style="${EM_STYLE}">${inner}</em>`)
}

function renderStrike(text) {
  return text.replace(STRIKE_RE, `<s style="text-decoration:line-through; color:${MUTED_COLOR};">$1</s>`)
}

// 解析 #RGB / #RRGGBB，失败返回 null
function parseHexColor(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim())
  if (!m) return null
  let h = m[1]
  if (h.length === 3)
    h = h
      .split('')
      .map((c) => c + c)
      .join('')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

function relativeLuminance([r, g, b]) {
  const f = (v) => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

function contrastRatio(a, b) {
  const hi = Math.max(a, b),
    lo = Math.min(a, b)
  return (hi + 0.05) / (lo + 0.05)
}

// 表头文字色：比较「白字」「近黑字」与背景的对比度，取更高者。
// 用户可自定义浅色表头背景，固定白字会让文字对比度低至 1.06:1 而不可读。
function pickReadableText(bgHex) {
  const rgb = parseHexColor(bgHex)
  if (!rgb) return '#FFFFFF'
  const L = relativeLuminance(rgb)
  const white = contrastRatio(L, relativeLuminance([255, 255, 255]))
  const dark = contrastRatio(L, relativeLuminance([26, 26, 26]))
  return dark >= white ? '#1A1A1A' : '#FFFFFF'
}

function escapeHtml(text) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }
  return text.replace(/[&<>"']/g, (m) => map[m])
}

const IMG_STYLE = 'max-width:100%; height:auto; display:block; margin:16px auto; border-radius:4px;'
// 行内代码红字压深到 #C53030：在浅灰底上对比度由 3.65:1 提升到 4.79:1，达到 WCAG AA
const CODE_STYLE =
  "background:#F0F1F3; color:#C53030; padding:1px 5px; border-radius:3px; font-size:0.9em; font-family:'JetBrains Mono','Fira Code','Consolas',monospace;"
// 公式保存成纯文本占位，预览和复制共用本地生成的 PNG。
function renderFormula(tex, inline = false) {
  const tag = inline ? 'span' : 'p'
  const style = inline ? '' : 'text-align:center;margin:16px 0;'
  return `<${tag} data-math="${escapeHtml(tex)}" style="${style}">${escapeHtml(tex)}</${tag}>`
}

// 常见带括号的论文地址与图名。尖括号允许 URL 中带空格。
const MARKDOWN_LINK = /(!?)\[([^\]\n]*)\]\((<[^>\n]+>|(?:[^()\n]|\([^()\n]*\))+)\)/g
const MATH = /(?<![\\$])\$(?![\s$])([^$\n]*?[^\s$\\])\$(?!\d|\$)/g

function createInlineRenderer(footnotes, { images = [], links = true, track = false, references = {} } = {}) {
  const byUrl = new Map()
  function renderLink(label, href) {
    const identity = canonicalLink(href)
    const record = Object.hasOwn(references, identity) ? references[identity] : null
    if (!/^https?:/i.test(href)) href = identity
    const text = renderBold(escapeHtml(label || href))
    if (!record && !/^(https?:\/\/[^\s]+|#[\w\u4e00-\u9fff-]+)$/i.test(href))
      return `${text}（${escapeHtml(href)}）`
    if (!record && (!links || /^(?:#|https?:\/\/mp\.weixin\.qq\.com\/)/i.test(href)))
      return `<a href="${escapeHtml(href)}" style="color:#2B6CB0;text-decoration:underline;">${text}</a>`
    if (!byUrl.has(identity)) {
      footnotes.push({ text: label, href, record, identity })
      byUrl.set(identity, footnotes.length)
    }
    return `${text}<sup style="color:#2B6CB0;font-weight:600;">[${byUrl.get(identity)}]</sup>`
  }
  function renderImage(alt, target) {
    const key = target.match(/^pasted:(\d+)$/)
    const src = key ? images[Number(key[1])] : target
    if (
      !src ||
      !/^(?:https?:\/\/|data:image\/(?:png|jpe?g|gif|webp|avif);base64,|assets\/mangrove\.jpg$)/i.test(src)
    )
      return `<span data-missing-image="${escapeHtml(target)}">[待补图片 · ${escapeHtml(alt || target)}]</span>`
    const caption =
      alt && alt !== '图片'
        ? `<span data-caption style="display:block;text-align:center;font-size:13px;color:${MUTED_COLOR};line-height:1.6;margin:0 0 16px 0;">${escapeHtml(alt)}</span>`
        : ''
    const attr =
      track && (key || target === 'assets/mangrove.jpg')
        ? 'data-photo="' + (key ? key[1] : 'demo') + '"'
        : 'src="' + escapeHtml(src) + '"'
    return `<img ${attr} referrerpolicy="no-referrer" alt="${escapeHtml(alt)}" style="${IMG_STYLE}"/>${caption}`
  }
  return function renderInline(text) {
    const parts = []
    const token = (html) => '\0' + (parts.push(html) - 1) + '\0'
    const raw = text
      .replace(INLINE_CODE_RE, (_, ticks, code) =>
        token(`<code style="${CODE_STYLE}">${escapeHtml(code)}</code>`),
      )
      .replace(MARKDOWN_LINK, (_, img, label, target) => {
        const url = target
          .trim()
          .replace(/\s+"[^"]*"$/, '')
          .replace(/^<|>$/g, '')
        return token(img ? renderImage(label, url) : renderLink(label, url))
      })
      .replace(MATH, (_, tex) => token(renderFormula(tex, true)))
    return renderStrike(renderItalic(renderBold(escapeHtml(raw)))).replace(/\0(\d+)\0/g, (_, i) => parts[i])
  }
}

function isTableRow(line) {
  const t = line.trim()
  return t.startsWith('|') && t.endsWith('|') && t.length > 2
}

function isTableSep(line) {
  const cells = parseTableRow(line)
  return cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c))
}

function parseTableRow(line) {
  // 只去掉首尾管道符，保留中间的空单元格，否则空格会导致整列错位。
  // 单元格内的转义管道符 \| 视为普通字符，避免被拆成额外一列。
  const t = line.trim()
  const inner = t.slice(1, t.length - 1)
  const cells = []
  let cur = ''
  for (let k = 0; k < inner.length; k++) {
    const ch = inner[k]
    if (ch === '\\' && inner[k + 1] === '|') {
      cur += '|'
      k++
      continue
    }
    if (ch === '|') {
      cells.push(cur.trim())
      cur = ''
      continue
    }
    cur += ch
  }
  cells.push(cur.trim())
  return cells
}

// 解析分隔行的对齐语法：:---: 居中、---: 右对齐、其余默认左对齐
function parseAligns(sepLine) {
  return parseTableRow(sepLine).map((c) => {
    const left = c.startsWith(':')
    const right = c.endsWith(':')
    if (left && right) return 'center'
    if (right) return 'right'
    return ''
  })
}

// 仅当「表头行」的下一行是有效分隔行时才认定为表格；否则返回 null，
// 让调用方把该行按普通正文处理，避免形如 | 文本 | 的内容被静默丢弃。
function tryReadTable(lines, start) {
  if (!isTableRow(lines[start])) return null
  const sepLine = start + 1 < lines.length ? lines[start + 1] : ''
  if (!isTableRow(sepLine) || !isTableSep(sepLine)) return null
  const rows = [lines[start], sepLine]
  let j = start + 2
  while (j < lines.length && isTableRow(lines[j])) {
    rows.push(lines[j])
    j++
  }
  return { rows, end: j }
}

function renderTable(rows, sepIndex, headerBg, renderInline) {
  const headerCells = parseTableRow(rows[0])
  const bodyRows = rows.slice(sepIndex + 1)
  const aligns = parseAligns(rows[sepIndex])

  // 列数较多时给表格设置最小宽度：窄屏（如手机预览 375px）下外层容器可左右滑动，
  // 而不是把每列压到无法阅读。列数少时保持 width:100% 的自适应布局。
  const colCount = Math.max(headerCells.length, ...bodyRows.map((r) => parseTableRow(r).length))
  const minWidth = colCount >= 3 ? `min-width:${colCount * 90}px;` : ''

  // 背景色直接写在 th 上：粘贴到公众号编辑器时 thead 的样式容易丢失。
  // 文字色与分隔线颜色按背景亮度自适应，浅色表头不再出现白字不可读的问题。
  const headerTextColor = pickReadableText(headerBg)
  const headerSepColor = headerTextColor === '#FFFFFF' ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.12)'
  let html = `<div data-gs-table-scroll="" style="max-width:100%; overflow-x:auto; -webkit-overflow-scrolling:touch;"><table style="${TABLE_STYLE}${minWidth}"><thead><tr>`
  headerCells.forEach((cell, i) => {
    let style = TH_STYLE
    if (i < headerCells.length - 1) style += ` border-right:1px solid ${headerSepColor};`
    style = `background:${headerBg}; color:${headerTextColor}; ${style}`
    if (aligns[i]) style = style.replace('text-align:left;', `text-align:${aligns[i]};`)
    html += `<th style="${style}">${renderInline(cell)}</th>`
  })
  html += '</tr></thead><tbody>'
  bodyRows.forEach((row, ri) => {
    const cells = parseTableRow(row)
    const bg = ri % 2 === 0 ? '#FFFFFF' : '#F7F8FA'
    const isLastRow = ri === bodyRows.length - 1
    html += `<tr style="background:${bg};">`
    cells.forEach((cell, ci) => {
      // 只保留右、下边框，避免相邻单元格边框叠加成双线；末列/末行贴外框，去掉对应边
      let style = TD_STYLE
      if (ci === cells.length - 1) style = style.replace(' border-right:1px solid #E5E6EB;', '')
      if (isLastRow) style = style.replace(' border-bottom:1px solid #E5E6EB;', '')
      if (aligns[ci]) style += ` text-align:${aligns[ci]};`
      html += `<td style="${style}">${renderInline(cell)}</td>`
    })
    html += '</tr>'
  })
  html += '</tbody></table></div>'
  return html
}

function getIndent(line) {
  // 兼容网页、Word、PDF 复制出的 NBSP、全角空格和各种 Unicode 横向空格。
  const m = line.match(/^([\t \u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]*)/u)
  if (!m) return 0
  const raw = m[1]
  return Array.from(raw).reduce((width, char) => width + (char === '\t' ? 2 : 1), 0)
}

function classifyLine(line) {
  const trimmed = line.trim()
  if (!trimmed) return { type: 'empty' }

  let m
  if (HR_RE.test(trimmed)) return { type: 'hr' }
  if ((m = trimmed.match(FORMULA_RE))) return { type: 'formula', text: m[1].trim() }
  if ((m = trimmed.match(ATX_RE))) return { type: `h${Math.min(m[1].length, 4)}`, text: m[2].trim() }
  if ((m = trimmed.match(H1_CN_RE))) return { type: 'h1', text: m[1].trim() }
  if ((m = trimmed.match(H2_CN_RE))) return { type: 'h2', text: m[1].trim() }
  if ((m = trimmed.match(BRACKET_H_RE))) return { type: 'h3', text: (m[2] ? `${m[1]} ${m[2]}` : m[1]).trim() }
  if ((m = trimmed.match(TASK_LIST_RE)))
    return { type: 'task', checked: m[1].toLowerCase() === 'x', text: m[2].trim() }
  if ((m = trimmed.match(ORDERED_LIST_RE))) return { type: 'ol', text: m[1].trim() }
  if ((m = trimmed.match(UNORDERED_LIST_RE))) return { type: 'ul', text: m[1].trim() }
  if ((m = trimmed.match(BQ_RE))) return { type: 'bq', text: m[1].trim() }
  if (/^!\[.*\]\(.+\)$/.test(trimmed)) return { type: 'img', text: trimmed }

  return { type: 'p', text: trimmed }
}

function isListType(t) {
  return t === 'ol' || t === 'ul' || t === 'task'
}

export function formatLocally(
  rawText,
  headerBgColor = '#1A3C6D',
  h1Color = '#1A3C6D',
  h1Size = '22px',
  h2Color = '#2B6CB0',
  h2Size = '18px',
  h3Color = '#1A3C6D',
  h3Size = '16px',
  h4Color = '#666',
  h4Size = '15px',
  options = {},
) {
  if (!rawText || typeof rawText !== 'string') return ''
  const footnoteLinks = []
  const renderInline = createInlineRenderer(footnoteLinks, options)
  if (!parseHexColor(headerBgColor)) headerBgColor = '#1A3C6D'
  ;[h1Color, h2Color, h3Color, h4Color] = [h1Color, h2Color, h3Color, h4Color].map((c) =>
    parseHexColor(c) ? c : '#1A3C6D',
  )
  ;[h1Size, h2Size, h3Size, h4Size] = [h1Size, h2Size, h3Size, h4Size].map((s) =>
    /^\d{1,2}px$/.test(s) ? s : '16px',
  )

  const H1 = `font-size:${h1Size}; font-weight:700; color:${h1Color}; border-left:4px solid ${h1Color}; padding:4px 0 4px 12px; margin:24px 0 12px 0; line-height:1.6;`
  const H2 = `font-size:${h2Size}; font-weight:600; color:${h2Color}; border-left:3px solid ${h2Color}; padding-left:10px; margin:20px 0 10px 0; line-height:1.6;`
  const H3 = `font-size:${h3Size}; font-weight:600; color:${h3Color}; margin:16px 0 8px 0; line-height:1.6;`
  const H4 = `font-size:${h4Size}; font-weight:600; color:${h4Color}; margin:14px 0 6px 0; line-height:1.6;`

  const lines = rawText.replace(/\u0000/g, '').split('\n')
  const parts = []
  let lineIndex = 0,
    codeStart = 0,
    indentStart = 0
  const lineAttr = (index) =>
    options.track ? ' data-line="' + (index + 1 + (options.offset || 0)) + '"' : ''
  function emit(markup, index = lineIndex) {
    parts.push(options.track ? markup.replace(/^<([a-z0-9]+)/i, (tag) => tag + lineAttr(index)) : markup)
  }
  let inCodeBlock = false
  let codeBuffer = []
  let language = ''
  let fenceMarker = ''
  let inIndentCode = false
  let indentCodeBuffer = []
  let listRoots = []
  let listStack = []
  let bqBuffer = []

  function renderList(list, level = 0) {
    const style = list.tag === 'ol' ? OL_STYLE : UL_STYLE
    const margin = level === 0 ? 'margin:12px 0;' : 'margin:4px 0 0 0;'
    // 保留有序列表的起始序号：3. 开头时输出 start="3"，否则默认从 1 开始
    const startAttr = list.tag === 'ol' && list.start && list.start !== 1 ? ` start="${list.start}"` : ''
    let html = `<${list.tag}${startAttr} style="${style}${margin}">`

    for (const item of list.items) {
      const inner = renderInline(item.text)
      if (item.type === 'task') {
        // 公众号会剥离 <input> 表单元素，用文字符号代替复选框
        const mark = item.checked
          ? '<span style="color:#07C160;font-weight:700;">☑</span>'
          : `<span style="color:${MUTED_COLOR};">☐</span>`
        html += `<li${lineAttr(item.line)} style="${LI_STYLE}list-style:none;margin-left:-1.2em;">${mark} ${inner}`
      } else {
        html += `<li${lineAttr(item.line)} style="${LI_STYLE}">${inner}`
      }
      for (const child of item.children) html += renderList(child, level + 1)
      html += '</li>'
    }
    html += `</${list.tag}>`
    return html
  }

  function flushListStack() {
    if (!listRoots.length) return
    for (const list of listRoots) emit(renderList(list), list.items[0].line)
    listRoots = []
    listStack = []
  }

  // 公众号编辑器粘贴时会吞掉 <pre> 内的 \n，改用 <br> 换行、&nbsp; 保留缩进
  // 行首缩进先转 tab（每个 tab 转 4 个 &nbsp;）再转空格，兼容 tab 缩进的代码
  function codeLinesToHtml(codeLines) {
    return codeLines
      .map((l) =>
        escapeHtml(l).replace(/^[\t ]+/, (s) =>
          s.replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;').replace(/ /g, '&nbsp;'),
        ),
      )
      .join('<br>')
  }

  function flushCodeBlock() {
    if (!codeBuffer.length) return
    emit(
      `<pre style="${CODE_BLOCK_STYLE}"><code data-language="${language}">${codeLinesToHtml(codeBuffer)}</code></pre>`,
      codeStart,
    )
    codeBuffer = []
    fenceMarker = ''
  }

  function flushIndentCode() {
    if (!indentCodeBuffer.length) return
    const codeLines = indentCodeBuffer.map((l) => l.replace(/^(?:\t|    )/, ''))
    emit(`<pre style="${CODE_BLOCK_STYLE}"><code>${codeLinesToHtml(codeLines)}</code></pre>`, indentStart)
    indentCodeBuffer = []
  }

  for (let i = 0; i < lines.length; i++) {
    lineIndex = i
    const line = lines[i]
    const fence = line.match(FENCE_RE)

    if (fence) {
      const marker = fence[1]
      const info = fence[2]
      if (!inCodeBlock) {
        // 反引号围栏的信息串中不允许再出现反引号，否则不是合法的开围栏（如行内 ```code```）
        if (!(marker[0] === '`' && info.includes('`'))) {
          flushListStack()
          flushIndentCode()
          inIndentCode = false
          codeStart = i
          inCodeBlock = true
          fenceMarker = marker
          language = (info.trim().match(/^[a-z0-9_+#-]+/i)?.[0] || '').toLowerCase()
          continue
        }
      } else if (marker[0] === fenceMarker[0] && marker.length >= fenceMarker.length && !info.trim()) {
        // 闭围栏：符号类型一致、长度不短于开围栏、且其后无内容
        flushCodeBlock()
        inCodeBlock = false
        continue
      }
    }

    if (inCodeBlock) {
      codeBuffer.push(line)
      continue
    }

    if (line.trim() === '$$') {
      let end = i + 1
      while (end < lines.length && lines[end].trim() !== '$$' && !FENCE_RE.test(lines[end])) end++
      if (lines[end]?.trim() !== '$$') end = -1
      if (end > i + 1) {
        flushListStack()
        flushIndentCode()
        emit(
          renderFormula(
            lines
              .slice(i + 1, end)
              .join('\n')
              .trim(),
          ),
        )
        i = end
        continue
      }
    }

    // 表格：仅当「表头行 + 紧随其后的有效分隔行」同时成立才识别，
    // 否则交给后续逻辑按普通正文处理，避免形如 | 文本 | 的内容被吞掉。
    if (isTableRow(line)) {
      const table = tryReadTable(lines, i)
      if (table) {
        flushListStack()
        emit(renderTable(table.rows, 1, headerBgColor, renderInline))
        i = table.end - 1
        continue
      }
    }

    // 4 空格缩进的列表项应优先按列表处理，不能误判为缩进代码块
    if (CODE_INDENT_RE.test(line) && !isListType(classifyLine(line).type)) {
      if (!inIndentCode) {
        flushListStack()
        indentStart = i
        inIndentCode = true
        indentCodeBuffer = []
      }
      indentCodeBuffer.push(line)
      const nextLine3 = i + 1 < lines.length ? lines[i + 1] : ''
      if (nextLine3.trim() && !CODE_INDENT_RE.test(nextLine3)) {
        flushIndentCode()
        inIndentCode = false
      }
      continue
    }
    if (inIndentCode) {
      if (!line.trim()) {
        indentCodeBuffer.push(line)
        continue
      }
      flushIndentCode()
      inIndentCode = false
    }

    const c = classifyLine(line)
    const nextLine = i + 1 < lines.length ? lines[i + 1] : ''
    const nextC = classifyLine(nextLine)

    if (c.type === 'empty') {
      flushListStack()
      continue
    }

    if (c.type === 'hr') {
      flushListStack()
      emit('<hr style="border:none;border-top:1px solid #E5E6EB;margin:20px 0;" />')
      continue
    }

    if (isListType(c.type)) {
      const indent = getIndent(line)
      const listTag = c.type === 'ol' ? 'ol' : 'ul'
      // 记录有序列表起始序号：仅取新建列表时的首个编号
      const olStart = listTag === 'ol' ? parseInt((line.match(/^\s*\\?(\d+)/) || [])[1], 10) || 1 : 1

      // 缩进值作为层级锚点：无论每级用了 2、3、4 个普通/Unicode 空格，
      // 只要缩进增加就是子列表，回退到已有缩进就是对应的父层级。
      while (listStack.length && indent < listStack[listStack.length - 1].indent) listStack.pop()

      let context = listStack[listStack.length - 1]
      if (!context) {
        const list = { tag: listTag, items: [], start: olStart }
        listRoots.push(list)
        context = { indent, list }
        listStack.push(context)
      } else if (indent > context.indent && listStack.length < 32) {
        const parentItem = context.list.items[context.list.items.length - 1]
        if (parentItem) {
          const list = { tag: listTag, items: [], start: olStart }
          parentItem.children.push(list)
          context = { indent, list }
          listStack.push(context)
        }
      } else if (context.list.tag !== listTag) {
        const list = { tag: listTag, items: [], start: olStart }
        if (listStack.length === 1) {
          listRoots.push(list)
        } else {
          const parent = listStack[listStack.length - 2].list
          parent.items[parent.items.length - 1]?.children.push(list)
        }
        context = { indent, list }
        listStack[listStack.length - 1] = context
      }

      context.list.items.push({
        line: i,
        text: c.text,
        type: c.type === 'task' ? 'task' : listTag,
        checked: c.checked,
        children: [],
      })

      // If next line is non-list non-empty, flush
      if (!isListType(nextC.type) && nextC.type !== 'empty') {
        flushListStack()
      }
      continue
    }

    flushListStack()

    if (c.type === 'h1') {
      emit(`<h1 style="${H1}">${renderInline(c.text)}</h1>`)
    } else if (c.type === 'h2') {
      emit(`<h2 style="${H2}">${renderInline(c.text)}</h2>`)
    } else if (c.type === 'h3') {
      emit(`<h3 style="${H3}">${renderInline(c.text)}</h3>`)
    } else if (c.type === 'h4') {
      emit(`<h4 style="${H4}">${renderInline(c.text)}</h4>`)
    } else if (c.type === 'bq') {
      // 连续的引用行合并为同一个引用块，避免左侧色条断开
      bqBuffer.push(renderInline(c.text))
      if (nextC.type !== 'bq') {
        emit(`<blockquote style="${BQ_STYLE}">${bqBuffer.join('<br>')}</blockquote>`, i - bqBuffer.length + 1)
        bqBuffer = []
      }
    } else if (c.type === 'formula') {
      emit(renderFormula(c.text))
    } else if (c.type === 'img') {
      emit(renderInline(c.text))
    } else if (c.type === 'p') {
      emit(`<p style="${P_STYLE}">${renderInline(c.text)}</p>`)
    }
  }

  flushListStack()
  flushCodeBlock()
  flushIndentCode()

  // 外链脚注：文末输出参考链接列表，读者可在成文中看到完整地址
  if (footnoteLinks.length) {
    let refs = '<hr style="border:none;border-top:1px solid #E5E6EB;margin:24px 0 12px 0;" />'
    refs +=
      '<p data-reference-heading style="font-size:14px; color:#2D2D2D; font-weight:600; margin:0 0 8px 0;">参考链接</p>'
    if (footnoteLinks.some((link) => link.record))
      refs = refs.replace(
        '参考链接',
        footnoteLinks.every((link) => link.record) ? '参考文献' : '参考文献与链接',
      )
    footnoteLinks.forEach((link, i) => {
      if (link.record) {
        refs += `<p data-reference data-paper="${escapeHtml(link.identity)}" style="font-size:13px;line-height:1.75;margin:0 0 10px;overflow-wrap:anywhere">[${i + 1}] ${escapeHtml(referenceText(link.record))}</p>`
        return
      }
      const label = link.text && link.text !== link.href ? `${escapeHtml(link.text)}：` : ''
      refs += `<p data-reference style="font-size:12px; color:${MUTED_COLOR}; line-height:1.8; overflow-wrap:break-word; word-break:break-all; margin:0 0 4px 0;">[${i + 1}] ${label}${escapeHtml(link.href)}</p>`
    })
    emit(refs)
  }

  return parts.join('\n')
}
