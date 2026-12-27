import { canonicalLink, normalizeDOI } from './doi.js'
export const labels = {
  title: '题名',
  authors: '作者',
  journal: '期刊 / 出版物',
  year: '年份',
  doi: 'DOI',
  url: '原文网址',
  volume: '卷',
  issue: '期',
  pages: '页码 / 文章号',
}
const clean = (value) =>
  String(value ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2000)
const fullName = (author) =>
  typeof author === 'string'
    ? author
    : author?.name ||
      [author?.family || author?.lastName, author?.given || author?.firstName].filter(Boolean).join(' ')
const publicationYear = (raw) => String(raw || '').match(/\b(?:1[0-9]{3}|20[0-9]{2}|21[0-9]{2})\b/)?.[0] || ''
export function cleanRecord(record) {
  const result = Object.fromEntries(Object.keys(labels).map((key) => [key, clean(record?.[key])]))
  result.doi = normalizeDOI(result.doi) || normalizeDOI(result.url)
  if (!/^https?:\/\/[^/\s]+/i.test(result.url)) result.url = ''
  return result
}
export function asRecord(input) {
  const raw = input?.data?.attributes || input?.attributes || input?.data || input?.message || input || {}
  const author = raw.author || raw.creators || raw.authors || []
  const names = Array.isArray(author)
    ? author
        .filter((a) => !a.creatorType || a.creatorType === 'author')
        .map(fullName)
        .filter(Boolean)
        .join(', ')
    : author
  const title = raw.title || raw.titles?.[0]?.title
  const journal =
    raw['container-title'] ||
    raw.publicationTitle ||
    raw.journal ||
    raw.bookTitle ||
    raw.container?.title ||
    raw.publisher
  const date = raw.issued || raw.published || raw['published-print'] || raw['published-online']
  return cleanRecord({
    title: Array.isArray(title) ? title[0] : title,
    authors: names,
    journal: Array.isArray(journal) ? journal[0] : journal,
    year:
      date?.['date-parts']?.[0]?.[0] ||
      raw.publicationYear ||
      raw.year ||
      publicationYear(raw.date || date?.raw),
    doi: raw.DOI || raw.doi,
    url: raw.URL || raw.url,
    volume: raw.volume,
    issue: raw.issue,
    pages: raw.page || raw.pages || raw['article-number'],
  })
}
export function parseLibrary(text) {
  const data = text.replace(/^\uFEFF/, '').trim()
  if (!data) throw new Error('文件为空')
  if (/^[\[{]/.test(data)) {
    let json
    try {
      json = JSON.parse(data)
    } catch {
      throw new Error('JSON 格式不完整，请重新从 Zotero 导出')
    }
    const entries = Array.isArray(json) ? json : json.items || [json]
    if (!Array.isArray(entries)) throw new Error('未识别的文献数据')
    return entries.map(asRecord).filter((r) => r.title)
  }
  const entries = []
  let row = {},
    authors = []
  for (const line of (data + '\nER  - ').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9]{2})\s*-\s*(.*)$/)
    if (!m) continue
    const [, tag, value] = m
    if (tag === 'ER') {
      if (row.TI || row.T1)
        entries.push(
          cleanRecord({
            title: row.TI || row.T1,
            authors: authors.join(', '),
            year: publicationYear(row.PY || row.Y1 || row.DA),
            journal: row.JO || row.JF || row.T2 || row.JA,
            doi: row.DO,
            url: row.UR,
            volume: row.VL,
            issue: row.IS,
            pages: [row.SP, row.EP].filter(Boolean).join('–'),
          }),
        )
      row = {}
      authors = []
    } else if (tag === 'AU' || tag === 'A1') authors.push(value)
    else row[tag] = value
  }
  return entries
}
export async function lookupDOI(input, signal) {
  const doi = normalizeDOI(input)
  if (!doi) throw new Error('请粘贴完整 DOI，如 10.1038/nature12373')
  const path = doi.split('/').map(encodeURIComponent).join('/')
  let miss = 0
  for (const [provider, url] of [
    ['Crossref', 'https://api.crossref.org/works/'],
    ['DataCite', 'https://api.datacite.org/dois/'],
  ]) {
    if (signal?.aborted) throw new Error('已取消检索')
    try {
      const controller = new AbortController()
      const stop = () => controller.abort()
      signal?.addEventListener('abort', stop, { once: true })
      const timer = setTimeout(stop, 10000)
      try {
        const res = await fetch(url + path, {
          signal: controller.signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        })
        if (res.status === 404) miss++
        if (!res.ok) continue
        const record = asRecord(await res.json())
        if (record.title && record.doi === doi) return { record, provider }
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', stop)
      }
    } catch {
      if (signal?.aborted) throw new Error('已取消检索')
    }
  }
  throw new Error(miss === 2 ? '未收录该 DOI，请校对或手动填写' : '元数据服务暂时不可用，请重试或手动填写')
}
export function referenceTarget(record, previous = '') {
  if (record.doi) return canonicalLink(record.doi)
  if (record.url) return record.url.replaceAll(' ', '%20').replaceAll('(', '%28').replaceAll(')', '%29')
  return previous.startsWith('ref:') ? previous : 'ref:' + crypto.randomUUID()
}
export function referenceText(record) {
  const details = [record.volume, record.issue ? '(' + record.issue + ')' : ''].join('')
  const journal = [record.journal, record.year, details, record.pages].filter(Boolean).join(', ')
  const url = record.doi ? canonicalLink(record.doi) : record.url
  return [record.authors, record.title, journal, url].filter(Boolean).join('. ')
}
export function citationLabel(record) {
  const list = record.authors
    .split(/[,;，；]/)
    .map((a) => a.trim())
    .filter(Boolean)
  const name = list[0] || record.title
  return [name + (list.length > 1 ? ' 等' : ''), record.year]
    .filter(Boolean)
    .join('，')
    .replace(/[\[\]`\n*]/g, ' ')
    .trim()
}
export function citationMarkup(record, target, label) {
  return '[' + (label || citationLabel(record)).replace(/[\[\]\n]/g, ' ') + '](' + target + ')'
}
export function selectedReferences(doc) {
  const used = {}
  let fence = ''
  const prose = doc.text
    .split('\n')
    .map((line) => {
      const m = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
      if (m) {
        if (!fence) fence = m[1]
        else if (fence[0] === m[1][0] && m[1].length >= fence.length && !m[2].trim()) fence = ''
        return ''
      }
      return fence || /^(?:\t|    )/.test(line) ? '' : line.replace(/(`+)([^`]+)\1/g, '')
    })
    .join('\n')
  const links = prose.matchAll(/(?<!!)\[[^\]\n]*\]\((<[^>\n]+>|(?:[^()\n]|\([^()\n]*\))+)\)/g)
  for (const link of links) {
    const id = canonicalLink(
      link[1]
        .trim()
        .replace(/\s+"[^"]*"$/, '')
        .replace(/^<|>$/g, ''),
    )
    if (doc.references && Object.hasOwn(doc.references, id) && /^(?:https?:\/\/|ref:)/.test(id))
      used[id] = cleanRecord(doc.references[id])
  }
  return used
}
export function cleanReferences(entries) {
  const result = {}
  for (const [k, v] of Object.entries(entries || {})) {
    if (!/^(?:https?:\/\/|ref:)/.test(k)) continue
    const record = cleanRecord(v)
    if (record.title) result[canonicalLink(k)] = record
  }
  return result
}
