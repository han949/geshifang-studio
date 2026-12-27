const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/
const ZERO_WIDTH_RE = /[\u200B\uFEFF]/g

// 除标准的 - / + / * 外，也兼容从 Word、网页和 PDF 复制出的常见项目符号。
// \s 包含不间断空格、全角空格等，因此 "-\u00a0内容" 也能正常识别。
export const TASK_LIST_RE = /^\\?[-+*•●◦▪‣⁃–—－]\s+\[([ xX])\]\s+(.+)$/u
export const UNORDERED_LIST_RE = /^\\?[-+*•●◦▪‣⁃–—－]\s+(.+)$/u
export const ORDERED_LIST_RE = /^\\?\d+[.．、)）]\s+(.+)$/u

/**
 * 提取 Markdown 中需要在输出 HTML 里保留的列表结构。
 * 围栏代码块中的伪列表会被忽略，避免结构校验误判。
 */
export function inspectMarkdownStructure(text) {
  const structure = { unorderedItems: 0, orderedItems: 0, taskItems: 0 }
  if (!text || typeof text !== 'string') return structure

  let fenceMarker = ''
  for (const rawLine of text.replace(/\r\n?/g, '\n').split('\n')) {
    const trimmed = rawLine.trim()
    const fence = trimmed.match(/^(`{3,}|~{3,})/)
    if (fence) {
      if (!fenceMarker) fenceMarker = fence[1][0]
      else if (fence[1][0] === fenceMarker) fenceMarker = ''
      continue
    }
    if (fenceMarker || !trimmed) continue

    if (TASK_LIST_RE.test(trimmed)) {
      structure.taskItems += 1
      structure.unorderedItems += 1
    } else if (UNORDERED_LIST_RE.test(trimmed)) {
      structure.unorderedItems += 1
    } else if (ORDERED_LIST_RE.test(trimmed)) {
      structure.orderedItems += 1
    }
  }
  return structure
}

/**
 * AI 输出必须保留输入中的显式列表项；否则交由本地解析器兜底。
 */
export function validateRenderedStructure(markdown, html) {
  const expected = inspectMarkdownStructure(markdown)
  const expectedItems = expected.unorderedItems + expected.orderedItems
  if (!expectedItems) return { valid: true, expected, actualItems: 0 }

  const output = typeof html === 'string' ? html : ''
  const actualItems = (output.match(/<li\b/gi) || []).length
  const hasUnorderedList = expected.unorderedItems === 0 || /<ul\b/i.test(output)
  const hasOrderedList = expected.orderedItems === 0 || /<ol\b/i.test(output)
  const valid = actualItems >= expectedItems && hasUnorderedList && hasOrderedList

  return { valid, expected, actualItems }
}

export function preprocessText(text, preserveLines = false) {
  if (!text || typeof text !== 'string') return ''

  // 统一换行符后逐行处理：围栏代码块内的内容必须原样保留
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const out = []
  let fenceMarker = ''
  let blankRun = 0

  for (const rawLine of lines) {
    const trimmedEnd = rawLine.replace(/[ \t]+$/, '')
    // 围栏识别与 localFormatter 保持一致：支持 ``` 与 ~~~、语言信息串、最多 3 个前导空格
    const fenceMatch = trimmedEnd.match(FENCE_RE)
    if (fenceMatch) {
      const marker = fenceMatch[1]
      if (!fenceMarker) {
        if (!(marker[0] === '`' && fenceMatch[2].includes('`'))) {
          fenceMarker = marker
          blankRun = 0
          out.push(trimmedEnd)
          continue
        }
      } else if (
        marker[0] === fenceMarker[0] &&
        marker.length >= fenceMarker.length &&
        !fenceMatch[2].trim()
      ) {
        fenceMarker = ''
        blankRun = 0
        out.push(trimmedEnd)
        continue
      }
    }
    if (fenceMarker) {
      out.push(rawLine)
      continue
    }

    const cleaned = trimmedEnd.replace(ZERO_WIDTH_RE, '')
    // 部分 HTML → Markdown 转换器会在段落间生成单独的反斜杠作为硬换行占位，
    // 它不属于正文，也不应被渲染成一个段落。
    if (cleaned.trim() === '\\') {
      if (preserveLines) out.push('')
      continue
    }
    if (!cleaned.trim()) {
      blankRun += 1
      if (blankRun > 1 && !preserveLines) continue
      out.push('')
      continue
    }
    blankRun = 0
    out.push(cleaned)
  }

  return preserveLines ? out.join('\n') : out.join('\n').replace(/^\n+|\n+$/g, '')
}
