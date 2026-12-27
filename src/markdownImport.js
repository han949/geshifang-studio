import { splitTitle } from './model.js'

export const isMarkdown = (file) => /\.(?:md|markdown|mdown|mkd)(?:\.txt)?$/i.test(file.name)
const pathMap = new WeakMap()
export function filePath(file) {
  return (pathMap.get(file) || file.webkitRelativePath || file.name).replaceAll('\\', '/')
}
const keyOf = (path) => path.normalize('NFC').toLowerCase()
function pathParts(path) {
  const parts = []
  for (const p of path.replaceAll('\\', '/').split('/')) {
    if (!p || p === '.') continue
    if (p === '..') {
      if (!parts.length) return null
      parts.pop()
    } else parts.push(p)
  }
  return parts
}
export function localImagePath(src) {
  if (!src || /^(?:https?:|pasted:|data:|blob:|\/\/|#)/i.test(src)) return ''
  const name = src.replace(/^<|>$/g, '').split(/[?#]/)[0]
  try {
    return decodeURIComponent(name).replaceAll('\\', '/')
  } catch {
    return name.replaceAll('\\', '/')
  }
}
// Only consider files explicitly selected or dropped by the user. An ambiguous filename never wins by order.
export function imageResolver(files, manuscript) {
  const byPath = new Map(),
    byName = new Map()
  const base = manuscript ? filePath(manuscript).split('/').slice(0, -1) : []
  const add = (map, key, value) => map.set(key, map.has(key) ? null : value)
  for (const f of files) {
    add(byPath, keyOf(filePath(f)), f)
    add(byName, keyOf(f.name), f)
  }
  return (src) => {
    const local = localImagePath(src)
    if (!local) return null
    const parts = pathParts([...base, local].join('/'))
    if (parts) {
      const key = keyOf(parts.join('/'))
      if (byPath.has(key)) return byPath.get(key)
    }
    if (base.length) return null
    // When supplementing from a chosen folder the folder name may or may not occur in the original link.
    const relative = pathParts(local)
    if (relative?.length > 1) {
      const suffix = '/' + keyOf(relative.join('/'))
      const matches = files.filter((f) => keyOf(filePath(f)).endsWith(suffix))
      if (matches.length === 1) return matches[0]
      if (matches.length > 1) return null
    }
    return byName.get(keyOf(local.split('/').pop())) || null
  }
}
export function markdownChoices(files) {
  const docs = files.filter(isMarkdown)
  const main = docs.filter((f) => !/^代码块\.md$/i.test(f.name))
  return main.length === 1 &&
    docs.every(
      (f) =>
        filePath(f).split('/').slice(0, -1).join('/') === filePath(main[0]).split('/').slice(0, -1).join('/'),
    )
    ? main
    : docs
}

export async function droppedFiles(data) {
  const plain = [...data.files]
  const roots = Array.from(data.items || [], (item) => item.webkitGetAsEntry?.()).filter(Boolean)
  if (!roots.some((r) => r.isDirectory)) return plain
  const found = []
  async function visit(entry, parent) {
    const path = parent + entry.name
    if (entry.isFile) {
      if (!/\.(?:md|markdown|mkd|mdown|txt|jpe?g|png|webp|gif|avif)$/i.test(path)) return
      const file = await new Promise((ok, bad) => entry.file(ok, bad))
      pathMap.set(file, path)
      found.push(file)
    } else if (entry.isDirectory && !entry.name.startsWith('.')) {
      const reader = entry.createReader()
      for (;;) {
        const entries = await new Promise((ok, bad) => reader.readEntries(ok, bad))
        if (!entries.length) break
        for (const child of entries) await visit(child, path + '/')
      }
    }
  }
  for (const entry of roots) await visit(entry, '')
  return found
}

function trimFence(text) {
  const lines = text.trim().split('\n')
  const open = lines[0]?.match(/^(`{3,}|~{3,})\s*(?:markdown|md)\s*$/i)
  if (!open || lines.length < 3 || lines.at(-1).trim() !== open[1]) return text
  const inside = lines.slice(1, -1)
  // A whole-document wrapper can contain a separately labelled example, such as a Python block.
  let inner = ''
  for (const line of inside) {
    const fence = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (!fence) continue
    if (inner) {
      if (fence[1][0] === inner[0] && fence[1].length >= inner.length && !fence[2].trim()) inner = ''
    } else {
      if (!fence[2].trim() && fence[1][0] === open[1][0] && fence[1].length >= open[1].length) return text
      inner = fence[1]
    }
  }
  return inner ? text : inside.join('\n')
}
const fields = {
  title: 'title',
  标题: 'title',
  author: 'author',
  作者: 'author',
  summary: 'summary',
  description: 'summary',
  摘要: 'summary',
  描述: 'summary',
}
function frontMatter(text) {
  const header = text.match(/^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/)
  if (!header || header[1].length > 16384) return null
  const rows = header[1].split('\n')
  const values = {}
  for (let i = 0; i < rows.length; i++) {
    const line = rows[i]
    if (!line.trim() || /^\s*#/.test(line)) continue
    const field = line.match(/^([\w.\-\p{L}]+)[ \t]*[:：][ \t]*(.*)$/u)
    if (!field) return null
    const key = field[1].toLowerCase()
    let value = field[2].trim()
    const continuation = []
    while (i + 1 < rows.length && /^(?:\s|$)/.test(rows[i + 1])) continuation.push(rows[++i].trim())
    if (!Object.hasOwn(fields, key)) continue
    if (continuation.length && /^(?:[>|][\-+]?|)$/.test(value))
      value = continuation
        .map((v) => v.replace(/^-\s+/, ''))
        .join(' ')
        .trim()
    if (value.length >= 2 && /^(['"]).*\1$/.test(value)) value = value.slice(1, -1)
    if (value && !value.startsWith('{') && !value.startsWith('[')) values[fields[key]] = value
  }
  if (!Object.keys(values).length || !text.slice(header[0].length).trim()) return null
  return { ...values, body: text.slice(header[0].length).trimStart() }
}

export function prepareMarkdown(input) {
  const text = trimFence(input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'))
  const meta = frontMatter(text.trimStart())
  const body = meta ? trimFence(meta.body) : text
  return {
    text: meta?.title && !splitTitle(body).title ? '# ' + meta.title + '\n\n' + body : body,
    author: meta?.author || '',
    summary: meta?.summary || '',
  }
}
