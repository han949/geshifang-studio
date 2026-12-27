import { cleanReferences, selectedReferences } from './references.js'
import { flattenComparison, scanPhotos, rewritePhotos, photoMarkup } from './layout.js'
import TurndownService from 'turndown'
import { gfm } from 'turndown-plugin-gfm'
import DOMPurify from 'dompurify'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { newDocument, safeName, articleTitle, withoutLineNumbers } from './model.js'
import { $, all, toast, el } from './ui.js'
import { imageResolver, isMarkdown, prepareMarkdown } from './markdownImport.js'
import { htmlToPlainText } from './utils/htmlText.js'

const converter = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
  bulletListMarker: '-',
  hr: '---',
  emDelimiter: '*',
})
converter.use(gfm)
export function pasteHTML(html) {
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: ['style', 'script', 'form', 'iframe', 'svg', 'object', 'video', 'audio'],
    ALLOWED_ATTR: ['src', 'alt', 'href', 'colspan', 'rowspan', 'align', 'class'],
  })
  return converter.turndown(fragment)
}
export function download(name, content, type = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = el('a')
  a.download = name
  a.href = url
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export function resolveLocalName(src) {
  if (/^(?:https?:|pasted:|data:)/i.test(src)) return ''
  const filename = basename(src.replace(/^<|>$/g, ''))
  try {
    return decodeURIComponent(filename)
  } catch {
    return filename
  }
}
function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('无法读取图片'))
    reader.readAsDataURL(blob)
  })
}
const basename = (s) => s.split(/[\\/]/).pop()
const filetype = (s) =>
  (s.toLowerCase().match(/\.(png|jpe?g|gif|webp|avif)$/)?.[1] || '').replace(/^jpg$/, 'jpeg')
export const isImage = (f) => !!filetype(f.name)
export async function readImage(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('单张图片超过 20 MB，请先压缩')
  const type = filetype(file.name)
  if (!type) throw new Error('仅支持 PNG、JPEG、GIF、WebP、AVIF 图片')
  return dataUrl(new Blob([file], { type: 'image/' + type }))
}
// 只读取文中用到的文件。重复引用共用一份数据，补图时保留旧图片的编号。
export async function attachPictures(text, files, { manuscript, start = 0 } = {}) {
  const find = imageResolver(files.filter(isImage), manuscript)
  const photos = scanPhotos(text)
  const ids = new Map()
  const images = []
  const replacements = new Map()
  for (const photo of photos) {
    const { src } = photo
    const inline = manuscript && /^data:image\/(png|jpe?g|gif|webp|avif);base64,/i.test(src)
    const image = inline ? src : find(src)
    if (!image || (!manuscript && src === 'assets/mangrove.jpg')) continue
    if (!ids.has(image)) {
      ids.set(image, start + images.length)
      images.push(inline ? src : await readImage(image))
    }
    replacements.set(photo, ids.get(image))
  }
  const changed = rewritePhotos(text, photos, (photo) =>
    replacements.has(photo)
      ? photoMarkup(photo.caption, 'pasted:' + replacements.get(photo), photo.source)
      : photo.raw,
  )
  return { text: changed, images, matched: replacements.size }
}
const MAX_ARCHIVE = 256 * 1024 * 1024
export async function loadFiles(files, style, approveStrip = () => false) {
  const manuscripts = files.filter((f) => isMarkdown(f) || /\.(txt|html?|zip)$/i.test(f.name))
  if (manuscripts.length !== 1) throw new Error('每次请导入一篇文章，可以同时选择相关图片')
  const file = manuscripts[0]
  if (file.size > MAX_ARCHIVE) throw new Error('稿件超过 256 MB，请拆分后导入')
  let text
  const attachments = files.filter(isImage)
  let references = {}
  let author = '',
    summary = '',
    name = file.name.replace(/(?:\.(?:md|markdown|mdown|mkd)\.txt|\.[^.]+)$/i, '')
  if (/\.zip$/i.test(file.name)) {
    let total = 0
    const pack = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter(entry) {
        if (!/^(article\.md|style\.json|images\/[\w-]+\.(png|jpeg|gif|webp|avif))$/.test(entry.name))
          return false
        total += entry.originalSize
        if (total > MAX_ARCHIVE) throw new Error('图文包过大')
        return true
      },
    })
    if (!pack['article.md']) throw new Error('请选择格式坊导出的图文包')
    text = strFromU8(pack['article.md'])
    if (pack['style.json']) {
      const info = JSON.parse(strFromU8(pack['style.json']))
      style = info.style
      references = cleanReferences(info.references)
      author = String(info.author || '')
      summary = String(info.summary || '')
      name = String(info.name || '')
    }
    for (const [path, buf] of Object.entries(pack)) {
      if (filetype(path)) attachments.push(new File([buf], basename(path)))
    }
  } else {
    text = await file.text()
    if (/\.html?$/i.test(file.name)) text = pasteHTML(text)
    else {
      const original = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
      const cleaned = withoutLineNumbers(original)
      const prepared = prepareMarkdown(cleaned !== original && approveStrip() ? cleaned : original)
      text = prepared.text
      author = prepared.author
      summary = prepared.summary
    }
  }
  if (!/\.zip$/i.test(file.name) && text.includes('<!--fig:')) style = { ...style, autoFigure: true }
  const metadata = text.match(/\n\n<!--gs-references:([^\n]+)-->\s*$/)
  if (metadata) {
    try {
      references = cleanReferences(JSON.parse(decodeURIComponent(metadata[1])))
      text = text.slice(0, metadata.index)
    } catch {
      /* 损坏的注释保留在原文中 */
    }
  }
  const article = await attachPictures(text.replace(/\r\n?/g, '\n'), attachments, { manuscript: file })
  return newDocument(article.text, { style, images: article.images, name, author, summary, references })
}
let demoURL
async function exampleImage() {
  if ($('bundled-photo')) return 'data:image/jpeg;base64,' + $('bundled-photo').textContent
  if (!demoURL) {
    const r = await fetch('./assets/mangrove.jpg')
    if (!r.ok) throw new Error('示例图读取失败')
    demoURL = await dataUrl(new Blob([await r.arrayBuffer()], { type: 'image/jpeg' }))
  }
  return demoURL
}
// 公众号粘贴对原生列表的处理不稳定，把标记和缩进固化到内容中。
function flattenLists(root) {
  for (const list of all('ol,ul', root).reverse()) {
    const section = el('section')
    section.style.cssText = list.style.cssText
    section.style.paddingLeft = list.closest('li') ? '1.4em' : '0'
    let n = Number(list.getAttribute('start')) || 1
    for (const li of [...list.children]) {
      const line = el('section')
      const task = li.firstElementChild?.textContent.trim().match(/^[☑☐]$/)
      const bullet = task ? li.firstElementChild : el('span', '', list.localName === 'ol' ? n++ + '.' : '•')
      const width =
        list.localName === 'ol' ? Math.max(1.6, bullet.textContent.length * 0.68) + 'em' : '1.35em'
      line.style.cssText = `margin:0 0 6px;padding-left:${width};text-indent:-${width};overflow-wrap:anywhere;`
      bullet.style.cssText += `;display:inline-block;text-indent:0;width:${width};font-weight:600;`
      line.append(bullet, ...li.childNodes)
      section.append(line)
    }
    section.style.textIndent = '0'
    list.replaceWith(section)
  }
}
export function portableRoot(plain = false) {
  const root = $('article').cloneNode(true)
  if (!root.childElementCount) throw new Error('还没有可复制的正文')
  const section = el('section')
  section.style.cssText = root.style.cssText
  if (root.style.backgroundColor !== 'rgb(255, 255, 255)') section.style.padding = '16px'
  section.append(...root.childNodes)
  for (const link of all('a[href^="#fig-"]', section))
    link.replaceWith(document.createTextNode(link.textContent))
  flattenComparison(section)
  flattenLists(section)
  if (plain)
    for (const img of all('img[data-formula]', section)) {
      const delimiter = img.parentElement.localName === 'p' ? '$$' : '$'
      img.replaceWith(document.createTextNode(delimiter + img.alt + delimiter))
    }
  for (const node of all('*', section)) {
    for (const attr of node.getAttributeNames())
      if (attr.startsWith('data-') || attr === 'class') node.removeAttribute(attr)
  }
  return section
}
async function portableArticle() {
  const root = portableRoot()
  for (const img of all('img', root)) {
    if (img.getAttribute('src') === 'assets/mangrove.jpg') img.src = await exampleImage()
  }
  return root
}
export async function copyClipboard(text, html) {
  if (!text && !html) throw new Error('暂无可复制的内容')
  try {
    if (html) {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      })
      await navigator.clipboard.write([item])
    } else await navigator.clipboard.writeText(text)
    return
  } catch {
    /* 不支持异步剪贴板或权限受限时使用复制事件 */
  }
  let wrote = false
  function handle(e) {
    if (!e.clipboardData) return
    e.preventDefault()
    if (html) e.clipboardData.setData('text/html', html)
    e.clipboardData.setData('text/plain', text)
    wrote = true
  }
  document.addEventListener('copy', handle, { once: true })
  try {
    if (!document.execCommand('copy') || !wrote) throw new Error('复制受限，请允许剪贴板权限或导出 HTML')
  } finally {
    document.removeEventListener('copy', handle)
  }
}
export async function copyArticle(plain = false) {
  const root = await portableArticle()
  const html = root.outerHTML
  const fallback = portableRoot(true)
  for (const image of all('img', fallback)) image.remove()
  await copyClipboard(htmlToPlainText(fallback.outerHTML), plain ? undefined : html)
}
export async function portableMd(doc, mapImage = (url) => url) {
  const photos = scanPhotos(doc.text)
  const demo = photos.some((p) => p.src === 'assets/mangrove.jpg') ? await exampleImage() : ''
  const manuscript = rewritePhotos(doc.text, photos, ({ caption, source, src, raw }) => {
    const n = src.match(/^pasted:(\d+)$/)
    const url = n ? doc.images[Number(n[1])] : src === 'assets/mangrove.jpg' ? demo : src
    return url ? photoMarkup(caption, mapImage(url), source) : raw
  })
  const used = selectedReferences(doc)
  return Object.keys(used).length
    ? manuscript +
        '\n\n<!--gs-references:' +
        encodeURIComponent(JSON.stringify(used)).replaceAll('-', '%2D') +
        '-->'
    : manuscript
}
function standalone(root, doc) {
  const title = el('title', '', articleTitle(doc))
  return (
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">' +
    title.outerHTML +
    '<body style="max-width:680px;padding:16px;margin:0 auto">' +
    root.outerHTML +
    '</body></html>'
  )
}
export async function exportFile(doc, kind) {
  const name = safeName(articleTitle(doc))
  if (kind === 'md') return download(name + '.md', await portableMd(doc))
  if (kind === 'print') return window.print()
  if (kind === 'png') {
    toast('正在生成长图…')
    const paper = $('paper')
    const images = all('img', paper)
    if (images.some((img) => /^https?:/i.test(img.getAttribute('src'))))
      throw new Error('长图需要本地图片，请先替换网络图片以免漏图')
    await Promise.all(images.map((i) => i.decode()))
    const scale = Math.min(2, 30000 / paper.scrollHeight)
    if (scale < 0.65) throw new Error('文章过长，请使用打印或 PDF 导出')
    const { default: html2canvas } = await import('html2canvas')
    const canvas = await html2canvas(paper, { scale, logging: false, backgroundColor: '#fff' })
    const blob = await new Promise((resolve) => canvas.toBlob(resolve))
    if (!blob) throw new Error('浏览器未能生成长图，请使用打印或 PDF')
    download(name + '.png', blob)
    return toast('已生成长图')
  }
  const root = await portableArticle()
  if (kind === 'html') return download(name + '.html', standalone(root, doc), 'text/html')
  const pack = {}
  const lookup = new Map()
  function saveImage(url) {
    const match = url.match(/^data:image\/(png|jpe?g|gif|webp|avif);base64,/i)
    if (!match) return url
    if (lookup.has(url)) return lookup.get(url)
    const path =
      'images/figure-' +
      String(lookup.size + 1).padStart(2, '0') +
      '.' +
      match[1].toLowerCase().replace(/^jpg$/, 'jpeg')
    pack[path] = Uint8Array.from(atob(url.slice(match[0].length)), (ch) => ch.charCodeAt(0))
    lookup.set(url, path)
    return path
  }
  const md = await portableMd(doc, saveImage)
  // 在独立文档中改写相对路径，避免浏览器向编辑器站点请求压缩包里的图片。
  document.implementation.createHTMLDocument('').adoptNode(root)
  for (const img of all('img', root)) img.setAttribute('src', saveImage(img.getAttribute('src')))
  pack['article.md'] = strToU8(md)
  pack['article.html'] = strToU8(standalone(root, doc))
  pack['style.json'] = strToU8(
    JSON.stringify(
      {
        style: doc.style,
        author: doc.author,
        summary: doc.summary,
        name: doc.name,
        references: selectedReferences(doc),
      },
      null,
      2,
    ),
  )
  if (Object.values(pack).reduce((total, a) => total + a.length, 0) > MAX_ARCHIVE)
    throw new Error('图文包展开后超过 256 MB，请先压缩插图或分篇备份')
  const zipped = zipSync(pack, { level: 1 })
  if (zipped.length > MAX_ARCHIVE) throw new Error('图文包超过 256 MB，请先压缩插图或分篇备份')
  download(name + '.zip', zipped, 'application/zip')
}
