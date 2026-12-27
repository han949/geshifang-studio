import { cleanStyle, legacyDocuments, newDocument, articleTitle } from './model.js'
import { sample } from './sample.js'

const DB_NAME = 'geshifang-studio:2'
const DRAFT = 'articles',
  HISTORY = 'snapshots',
  STYLE = 'styles'
let db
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
    /* IndexedDB 独立存稿 */
  }
}
async function connect() {
  db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      for (const key of [DRAFT, HISTORY, STYLE]) {
        const store = request.result.createObjectStore(key, { keyPath: 'id' })
        if (key === HISTORY) store.createIndex('doc', 'docId')
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
function transaction(table, mode, handle) {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error('浏览器存储不可用，请先导出备份'))
    const tx = db.transaction(table, mode)
    const request = handle(tx.objectStore(table))
    tx.oncomplete = () => resolve(request?.result)
    tx.onabort = () => reject(tx.error || new Error('保存被中止'))
  })
}
const recent = (list) => list.sort((a, b) => b.updated - a.updated)
const put = (table, obj) => transaction(table, 'readwrite', (s) => s.put(obj))
export const drafts = async () => recent(await transaction(DRAFT, 'readonly', (s) => s.getAll()))
export const getDraft = (id) => transaction(DRAFT, 'readonly', (s) => s.get(id))
export const saveDraft = (doc) => put(DRAFT, doc)
export const snapshots = async (id) =>
  recent(await transaction(HISTORY, 'readonly', (s) => s.index('doc').getAll(id)))
export const templates = () => transaction(STYLE, 'readonly', (s) => s.getAll())
export const removeTemplate = (id) => transaction(STYLE, 'readwrite', (s) => s.delete(id))
export const storeTemplate = (id, style) => put(STYLE, { id, style: cleanStyle(style) })
export async function removeDraft(id) {
  await transaction(DRAFT, 'readwrite', (s) => s.delete(id))
  const records = await snapshots(id)
  await transaction(HISTORY, 'readwrite', (s) => records.forEach((r) => s.delete(r.id)))
}
export async function snapshot(doc) {
  if (!doc.text.trim()) return
  const copy = structuredClone(doc)
  const list = await snapshots(doc.id)
  if (list[0]?.doc.updated === copy.updated) return
  await transaction(HISTORY, 'readwrite', (store) => {
    for (const r of list.slice(19)) store.delete(r.id)
    store.put({ id: crypto.randomUUID(), docId: copy.id, doc: copy, updated: Date.now() })
  })
}
export async function openStudio() {
  await connect()
  const current = await getDraft(localGet('current'))
  if (current) return current
  const existing = await drafts()
  if (existing.length) return existing[0]
  let legacy = []
  try {
    legacy = legacyDocuments(localStorage)
    const oldStyles = JSON.parse(localStorage.getItem('gs_templates') || '{}')
    for (const [id, style] of Object.entries(oldStyles)) await storeTemplate(id, style)
  } catch {
    /* 旧版 localStorage 不可读时仍可创建新稿 */
  }
  const first = legacy[0] || demo()
  await transaction(DRAFT, 'readwrite', (s) => {
    for (const record of [...legacy, first]) s.put(record)
  })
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
