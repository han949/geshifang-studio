/**
 * HTML → 纯文本转换（无 DOM 依赖）。
 *
 * 排版结果里的代码块用 <br> 表示换行，直接取 textContent 会把多行代码挤成一行；
 * 表格单元格也会失去列边界。这里做结构化转换：
 *   <br> → \n、块级元素结束后补换行、单元格之间用制表符分隔。
 *
 * 刻意不依赖 DOM，一是让转换逻辑可以在 Node 下直接回归测试，
 * 二是避免在剪贴板降级路径中依赖未挂载节点的 innerText 行为。
 */

const BLOCK_TAGS = new Set([
  'p',
  'div',
  'section',
  'article',
  'header',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'blockquote',
  'pre',
  'tr',
  'ul',
  'ol',
  'table',
  'hr',
])

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00A0',
}

// 从 '<' 之后开始找标签结束的 '>'，跳过属性值里的引号内容，
// 避免 alt="a > b" 这类属性被误判为标签结束。
function findTagEnd(source, start) {
  let quote = ''
  for (let i = start + 1; i < source.length; i++) {
    const ch = source[i]
    if (quote) {
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === '>') return i
  }
  return -1
}

function decodeEntities(text) {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, body) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X'
      const code = hex ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
      return Number.isInteger(code) && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    const named = NAMED_ENTITIES[body.toLowerCase()]
    return named === undefined ? match : named
  })
}

/**
 * @param {string} html 待转换的 HTML 片段
 * @returns {string} 保留换行与表格列边界的纯文本
 */
export function htmlToPlainText(html) {
  if (!html) return ''

  const source = String(html)
  let out = ''
  let i = 0
  let skipTag = ''

  while (i < source.length) {
    const lt = source.indexOf('<', i)
    const textEnd = lt === -1 ? source.length : lt
    // skipTag 生效期间（script/style 内部）不输出任何文本
    if (!skipTag) out += source.slice(i, textEnd)
    if (lt === -1) break

    const gt = findTagEnd(source, lt)
    if (gt === -1) {
      if (!skipTag) out += source.slice(lt)
      break
    }

    const raw = source.slice(lt + 1, gt)
    i = gt + 1

    const match = raw.match(/^\/?\s*([a-zA-Z][a-zA-Z0-9-]*)/)
    if (!match) continue // 注释、<!doctype> 等非元素标签
    const closing = /^\s*\//.test(raw)
    const name = match[1].toLowerCase()

    // <script> / <style> 的内容不属于正文，整体跳过
    if (skipTag) {
      if (closing && name === skipTag) skipTag = ''
      continue
    }
    if (!closing && (name === 'script' || name === 'style')) {
      skipTag = name
      continue
    }

    if (name === 'br' || name === 'hr') {
      out += '\n'
      continue
    }
    if (!closing) continue
    // 块级元素结束后补换行；单元格结束后用制表符分隔列
    if (BLOCK_TAGS.has(name)) out += '\n'
    else if (name === 'td' || name === 'th') out += '\t'
  }

  return decodeEntities(out)
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
