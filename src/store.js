import { cleanStyle, legacyDocuments, newDocument, articleTitle } from './model.js'
import { sample } from './sample.js'
const DB_NAME = 'geshifang-studio:2'
const DRAFT = 'articles',
  HISTORY = 'snapshots',
  STYLE = 'styles',
  MEDIA = 'media'
let db

// 禁用站点存储时仍可打开 Markdown 和复制正文，临时草稿限当前标签页。
let session
export const isTemporary = () => Boolean(session)
export function useTemporaryDrafts() {
  session = new Map()
  const initial = demo()
  session.set(initial.id, structuredClone(initial))
  return initial
}
export function localGet(key, fallback = '') {
  try {
    return localStorage.getItem(DB_NAME + ':' + key) ?? fallback
  } catch {
    return fallback
  }
}
export function localSet(key, value) {
  try {
    localStorage.setItem(DB_NAME + ':' + key, value)
  } catch {
    /* 浏览器隐私设置 */
  }
}

function transaction(tables, mode, run) {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error('浏览器存储不可用，请先导出备份'))
    const tx = db.transaction(tables, mode)
    const store = tx.objectStore(typeof tables === 'string' ? tables : tables[0])
    let req
    tx.oncomplete = () => resolve(req?.result)
    tx.onabort = () => reject(tx.error || new Error('存储操作中止'))
    try {
      req = run(store, tx)
    } catch (e) {
      tx.abort()
      reject(e)
    }
  })
}
const read = (name, id) => transaction(name, 'readonly', (store) => store.get(id))
const put = (name, item) => transaction(name, 'readwrite', (store) => store.put(item))
const recent = (list) => list.sort((a, b) => b.updated - a.updated)
async function connect() {
  db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2)
    request.onupgradeneeded = () => {
      for (const key of [DRAFT, HISTORY, STYLE, MEDIA]) {
        if (request.result.objectStoreNames.contains(key)) continue
        const store = request.result.createObjectStore(key, { keyPath: 'id' })
        if (key === HISTORY) store.createIndex('doc', 'docId')
      }
    }
    request.onblocked = () => reject(new Error('请关闭其他旧版格式坊标签页并刷新'))
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
  db.onversionchange = () => db.close()
  await migrate()
}

// 图片按内容去重。缓存只和活动草稿的数组同寿命，文字变化不会重复处理图片。
const imageMemo = new WeakMap()
async function imageRecord(value) {
  const bytes = new TextEncoder().encode(value)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return {
    id: Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join(''),
    value,
    updated: Date.now(),
  }
}
async function prepare(doc) {
  const { images = [], ...content } = doc
  if (!doc.images && doc.imageIds) return { content, records: [] }
  const memo = imageMemo.get(images) || []
  imageMemo.set(images, memo)
  const records = []
  const ids = []
  for (let i = 0; i < images.length; i++) {
    const value = images[i]
    if (!value) {
      ids.push(null)
      continue
    }
    if (!memo[i] || memo[i].value !== value) memo[i] = { value, pending: imageRecord(value) }
    const record = await memo[i].pending
    ids.push(record.id)
    if (!record.stored) records.push(record)
  }
  return { content: { ...content, imageIds: ids }, records: [...new Set(records)] }
}
async function saveContent(table, doc, save) {
  const { content, records } = await prepare(doc)
  await transaction([table, MEDIA], 'readwrite', (store, tx) => {
    const media = tx.objectStore(MEDIA)
    for (const record of records) {
      const exists = media.getKey(record.id)
      exists.onsuccess = () => {
        if (!exists.result) media.put({ id: record.id, value: record.value, updated: record.updated })
      }
    }
    save(store, content)
  })
  for (const record of records) record.stored = true
}
// 老草稿和历史记录逐条迁移。新索引和对应图片在同一事务提交，中断后可以重新打开继续。
async function migrate() {
  if (await read(STYLE, '__migration_v2__').then((row) => row?.internal)) return
  for (const table of [DRAFT, HISTORY]) {
    const ids = await transaction(table, 'readonly', (s) => s.getAllKeys())
    for (const id of ids) {
      const row = await read(table, id)
      const source = table === DRAFT ? row : row?.doc
      if (!Array.isArray(source?.images)) continue
      await saveContent(table, source, (s, changed) => {
        const check = s.get(id)
        check.onsuccess = () => {
          if (check.result?.updated === row.updated)
            s.put(table === DRAFT ? changed : { ...row, doc: changed })
        }
      })
    }
  }
  await put(STYLE, { id: '__migration_v2__', internal: true })
}
export async function hydrateDocument(record) {
  if (!record || record.images) return record
  const { imageIds = [], ...doc } = record
  const unique = [...new Set(imageIds.filter(Boolean))]
  const data = new Map()
  if (unique.length)
    await transaction(MEDIA, 'readonly', (s) => {
      for (const id of unique) {
        const req = s.get(id)
        req.onsuccess = () => data.set(id, req.result?.value || '')
      }
    })
  const images = imageIds.map((id) => data.get(id) || '')
  imageMemo.set(
    images,
    images.map((value, i) => ({ value, pending: Promise.resolve({ id: imageIds[i], value, stored: true }) })),
  )
  return { ...doc, images }
}
export const drafts = async () =>
  recent(
    session
      ? structuredClone([...session.values()])
      : await transaction(DRAFT, 'readonly', (s) => s.getAll()),
  )
export const getDraft = async (id) =>
  session ? structuredClone(session.get(id)) : hydrateDocument(await read(DRAFT, id))
export async function saveDraft(doc) {
  if (session) {
    session.set(doc.id, structuredClone(doc))
    return
  }
  await saveContent(DRAFT, doc, (store, item) => store.put(item))
}
export const snapshots = async (id) =>
  recent(await transaction(HISTORY, 'readonly', (s) => s.index('doc').getAll(id)))
export const templates = async () =>
  (await transaction(STYLE, 'readonly', (s) => s.getAll())).filter((i) => !i.internal)
export const removeTemplate = (id) => transaction(STYLE, 'readwrite', (s) => s.delete(id))
export const storeTemplate = (id, style) => put(STYLE, { id, style: cleanStyle(style) })
export async function removeDraft(id) {
  if (session) return session.delete(id)
  await transaction([DRAFT, HISTORY], 'readwrite', (draft, tx) => {
    draft.delete(id)
    const history = tx.objectStore(HISTORY)
    const query = history.index('doc').getAllKeys(id)
    query.onsuccess = () => query.result.forEach((key) => history.delete(key))
  })
}
export async function snapshot(doc) {
  if (session || !doc.text.trim()) return
  await saveContent(HISTORY, doc, (store, content) => {
    const query = store.index('doc').getAll(content.id)
    query.onsuccess = () => {
      const list = recent(query.result)
      if (list.some((r) => r.doc.updated === content.updated)) return
      for (const r of list.slice(19)) store.delete(r.id)
      store.put({ id: crypto.randomUUID(), docId: content.id, doc: content, updated: Date.now() })
    }
  })
}
export async function mediaList() {
  return recent(await transaction(MEDIA, 'readonly', (s) => s.getAll())).filter(
    (m) => !m.hidden && /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(m.value),
  )
}
export async function updateMedia(id, fields) {
  await transaction(MEDIA, 'readwrite', (s) => {
    const req = s.get(id)
    req.onsuccess = () => {
      if (req.result) s.put({ ...req.result, ...fields })
    }
  })
}
export async function archiveImage(value, fields = {}) {
  const record = await imageRecord(value)
  await transaction(MEDIA, 'readwrite', (s) => {
    const req = s.get(record.id)
    req.onsuccess = () => s.put({ ...record, ...req.result, ...fields, hidden: false, updated: Date.now() })
  })
  return record.id
}
export async function openStudio() {
  await connect()
  const current = await getDraft(localGet('current'))
  if (current) return current
  const existing = await drafts()
  if (existing.length) return hydrateDocument(existing[0])
  let legacy = []
  try {
    legacy = legacyDocuments(localStorage)
    for (const [id, style] of Object.entries(JSON.parse(localStorage.getItem('gs_templates') || '{}')))
      await storeTemplate(id, style)
  } catch {
    /* 没有可用的旧版配置 */
  }
  const first = legacy[0] || demo()
  for (const record of legacy.length ? legacy : [first]) await saveDraft(record)
  return first
}
export function demo() {
  return newDocument(sample, { author: '遥感笔记' })
}
export function listTitle(doc) {
  return articleTitle(doc) === '未命名文章'
    ? doc.text.trim().split('\n')[0]?.slice(0, 35) || '未命名文章'
    : articleTitle(doc)
}
