import { asRecord } from './src/references.js'

// 只允许本机同源页面发起明确的文献检索。无需密钥，不暴露文件、笔记、附件、集合或 Zotero 键。
export async function searchDesktop(q, request = fetch) {
  if (typeof q !== 'string' || !q.trim() || q.length > 180) throw new Error('请输入 1 至 180 个字符')
  const route = new URL('http://127.0.0.1:23119/api/users/0/items/top')
  route.search = new URLSearchParams({
    q: q.trim(),
    qmode: 'titleCreatorYear',
    itemType: '-attachment || note || annotation',
    limit: '35',
    include: 'data',
    format: 'json',
  })
  const response = await request(route, {
    headers: { 'Zotero-API-Version': '3' },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error('无法访问 Zotero 本地 API')
  const items = await response.json()
  if (!Array.isArray(items)) throw new Error('Zotero 返回格式不正确')
  return items
    .filter(
      (row) => !['attachment', 'note', 'annotation'].includes(row?.data?.itemType) && !row.data?.deleted,
    )
    .map(asRecord)
    .filter((row) => row.title)
}
export async function handleZotero(req, res, json) {
  if (
    req.method !== 'GET' ||
    req.headers['x-geshifang'] !== 'bibliography' ||
    (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') ||
    (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
  )
    return json(res, 403, {})
  const q = new URL(req.url, 'http://localhost').searchParams.get('q')?.trim()
  if (!q || q.length > 180) return json(res, 400, {})
  try {
    return json(res, 200, { items: await searchDesktop(q) })
  } catch {
    return json(res, 503, { message: '请打开 Zotero，在设置的高级选项中允许本机 API，然后重试。' })
  }
}
