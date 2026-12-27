import { $, all, on, action, el, icon, toast, modal, closeModal, protect } from './ui.js'
import { scanPhotos, photoMarkup, rewritePhotos, modes, numbered, citeFigure } from './layout.js'
import { archiveImage, mediaList, updateMedia } from './store.js'
import { readImage } from './files.js'

function localURL(doc, photo) {
  const key = photo.src.match(/^pasted:(\d+)$/)
  if (key) return doc.images[Number(key[1])]
  if (photo.src === 'assets/mangrove.jpg' && $('bundled-photo'))
    return 'data:image/jpeg;base64,' + $('bundled-photo').textContent
  return /^(https?:\/\/|assets\/mangrove\.jpg$|data:image\/(?:webp|gif|png|jpe?g|avif);base64,)/i.test(
    photo.src,
  )
    ? photo.src
    : ''
}
function field(label, value) {
  const node = el('input')
  node.placeholder = label
  node.setAttribute('aria-label', label)
  node.value = value || ''
  return node
}
function thumbnail(url) {
  const image = new Image()
  image.className = 'mini-photo'
  image.alt = '待补图'
  image.loading = 'lazy'
  image.referrerPolicy = 'no-referrer'
  if (url) image.src = url
  return image
}
function localSlot(doc, value) {
  let n = doc.images.indexOf(value)
  if (n < 0) n = doc.images.push(value) - 1
  return 'pasted:' + n
}
export { numbered }
export function groupRange(source, photos, mode) {
  const n = photos.length
  if (!modes[mode] || (mode === 'grid' ? n !== 4 : mode === 'slide' ? n < 2 : n !== 2))
    throw new Error(mode === 'grid' ? '请选 4 张图' : mode === 'slide' ? '请至少选 2 张图' : '请选 2 张图')
  for (let i = 1; i < n; i++)
    if (source.slice(photos[i - 1].to, photos[i].from).trim()) throw new Error('请选相邻图片，保留中间的正文')
  const first = photos[0],
    last = photos[n - 1]
  const before = source.slice(0, first.from),
    after = source.slice(last.to)
  if (before.split('\n').pop().trim() || after.split('\n')[0].trim()) throw new Error('请先让配图独占一行')
  const context = before.match(/:::(?:grid|pair|compare|slide)\s*\n([^]*?)$/)
  if (context && !context[1].includes(':::')) throw new Error('请先拆分原有图组')
  return before + ':::' + mode + '\n' + photos.map((p) => p.raw).join('\n') + '\n:::' + after
}
export function splitGroups(text) {
  return text.replace(
    /^:::(pair|grid|compare|slide)[ \t]*\n((?:(?!^:::)[^\n]*\n)+)^:::[ \t]*$/gm,
    (_, mode, inside) => inside.trimEnd(),
  )
}
async function reducePhoto(value, limit) {
  if (!/^data:image\/(png|jpe?g|webp);base64,/i.test(value))
    throw new Error('请使用 JPG、PNG 或 WebP 本地静态图')
  const img = new Image()
  img.src = value
  await img.decode()
  const ratio = Math.min(1, limit / Math.max(img.naturalHeight, img.naturalWidth))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.9)
}
export function writingTools({ editor, get, pauseSync, exitFocus, setPane, save, enableNumbers }) {
  const drawer = $('tocDrawer'),
    article = $('article')
  const current = () => all('[data-line]', article)
  const closeOutline = () => {
    drawer.hidden = true
    $('jumpList').setAttribute('aria-expanded', 'false')
  }
  function jump(line, node, select = false) {
    exitFocus()
    setPane('editor')
    pauseSync()
    editor.jump(line, select)
    const block = node || current().find((n) => +n.dataset.line === line)
    if (block) {
      const canvas = $('canvas')
      canvas.scrollTop += block.getBoundingClientRect().top - canvas.getBoundingClientRect().top - 30
      block.animate([{ backgroundColor: '#f5c43d55' }, { backgroundColor: 'transparent' }], {
        duration: 1250,
      })
    }
  }
  function refresh() {
    if (drawer.hidden) return
    const headings = all('h1[data-line],h2[data-line],h3[data-line],h4[data-line]', article)
    const header = el('div', 'panel-label', '文章大纲')
    const close = action('X', '', closeOutline, 'icon')
    close.title = '收起大纲'
    header.append(close)
    drawer.replaceChildren(header)
    function entry(node, line, level) {
      const b = action(
        null,
        node.textContent,
        () => {
          closeOutline()
          jump(line, node)
        },
        'toc-entry',
      )
      b.style.paddingLeft = 10 + (level - 1) * 14 + 'px'
      b.prepend(el('small', '', line))
      drawer.append(b)
    }
    if (!$('article-head').hidden) entry($('headline'), 1, 1)
    headings.forEach((node) => entry(node, Number(node.dataset.line), Number(node.localName[1])))
    if (drawer.childElementCount === 1) drawer.append(el('p', 'muted', '输入 # 标题后，会在这里列出。'))
  }
  on('jumpList', () => {
    drawer.hidden = !drawer.hidden
    $('jumpList').setAttribute('aria-expanded', !drawer.hidden)
    drawer.style.top = $('cm').offsetTop + 1 + 'px'
    refresh()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeOutline()
  })
  document.addEventListener('pointerdown', (e) => {
    if (!drawer.hidden && !drawer.contains(e.target) && !$('jumpList').contains(e.target)) closeOutline()
  })
  on('headline', () => jump(1, $('headline')))
  article.addEventListener('click', (e) => {
    if (e.target.closest('a,input,img,[data-slider]') || !getSelection().isCollapsed) return
    const target = e.target.closest('[data-line]')
    if (target) jump(Number(target.dataset.line), target)
  })
  const locate = () => {
    if (!get()) return
    const line = editor.view.state.doc.lineAt(editor.view.state.selection.main.head).number
    const nodes = current().filter((el) => +el.dataset.line <= line)
    const node = nodes.at(-1) || $('headline')
    pauseSync()
    if (document.body.hasAttribute('data-focus')) exitFocus()
    setPane('viewer')
    node.scrollIntoView({ block: 'center', inline: 'nearest' })
    node.animate([{ backgroundColor: '#f6c54166' }, { backgroundColor: 'transparent' }], { duration: 1200 })
  }
  on('locate', locate)
  editor.view.contentDOM.addEventListener('dblclick', () => {
    if (innerWidth > 930) locate()
  })
  function photos(active = -1) {
    const doc = get(),
      original = doc.text,
      items = scanPhotos(original)
    const area = modal(
      '图片管理',
      `<div class="actions compact"><button id="pickPictures" class="outline">插入图片</button>
      <button id="bank" class="outline">素材库</button><button id="renumber" class="outline">自动编号</button></div>
      <p class="muted">勾选相邻图片组成图组。压缩保留原图。「引用」会在原稿光标处插入随图片更新的图号，并应用本次图注修改。</p>
      <div id="photos"></div><div class="actions batch"><select aria-label="图组布局" id="layout"></select>
      <button id="group" class="outline">组合</button><button id="ungroup" class="outline">拆分图组</button>
      <button id="photoApply" class="primary">应用更改</button></div>`,
    )
    const rows = []
    for (const [id, label] of Object.entries(modes)) $('layout').add(new Option(label, id))
    if (!items.length) $('photos').append(el('p', 'muted', '还没有配图。可以插入本地图片或从素材库复用。'))
    for (const [i, item] of items.entries()) {
      const row = el('div', 'photo-entry')
      const url = localURL(doc, item)
      const thumbnailView = thumbnail(url)
      const selection = el('input')
      selection.type = 'checkbox'
      selection.setAttribute('aria-label', '选中第 ' + (i + 1) + ' 张图')
      const caption = field('图注', item.caption === '图片' ? '' : item.caption)
      const credit = field('来源与版权说明', item.source)
      const info = el('div', 'photo-fields')
      const detail = el('small', 'muted', '第 ' + (i + 1) + ' 张')
      const updateDimensions = () => {
        const width = thumbnailView.naturalWidth
        detail.textContent = `${width} × ${thumbnailView.naturalHeight}${width < 640 ? ' · 建议检查清晰度' : ''}${url?.startsWith('data:') ? ' · ' + Math.round((url.length * 0.75) / 1024) + ' KB' : ''}`
      }
      thumbnailView.onload = updateDimensions
      thumbnailView.onerror = () => (detail.textContent = '请补入原图')
      const locateImage = action('TextCursorInput', '定位', () => {
        closeModal()
        jump(item.line)
      })
      const small = action(null, '压缩', async () => {
        const next = await reducePhoto(localURL(doc, item), 1280)
        if (next.length >= localURL(doc, item).length) {
          toast('图片已经较小，保留原图')
          return
        }
        await archiveImage(localURL(doc, item), { caption: caption.value, source: credit.value })
        item.src = localSlot(doc, next)
        thumbnailView.src = next
        thumbnailView.onload = () =>
          (detail.textContent = '压缩副本 · ' + Math.round((next.length * 0.75) / 1024) + ' KB')
        toast('已生成压缩副本，点应用更改写入原稿')
      })
      small.disabled = !/^data:image\/(?:jpe?g|png|webp);/i.test(url)
      const tools = el('div', 'photo-info')
      tools.append(detail, locateImage, small)
      if (!item.masthead) tools.append(action(null, '引用', () => apply('', i), 'citeFigure'))
      info.append(caption, credit, tools)
      row.append(selection, thumbnailView, info)
      $('photos').append(row)
      rows.push({ row, selection, caption, credit, item })
    }
    if (active >= 0 && rows[active]) {
      rows[active].row.scrollIntoView({ block: 'center' })
      rows[active].caption.focus()
    }
    on('renumber', () => {
      const values = numbered(rows.map((r) => ({ caption: r.caption.value, masthead: r.item.masthead })))
      rows.forEach((r, i) => (r.caption.value = values[i]))
      toast('已按顺序填写图号，请核对正文引用后应用')
    })
    on('pickPictures', () => {
      closeModal()
      $('photo').click()
    })
    on('bank', library)
    async function apply(mode, citeIndex = -1) {
      if (doc !== get() || original !== doc.text) throw new Error('原稿已变化，请重新打开图片管理')
      const changed = rewritePhotos(original, items, ({ src }, i) =>
        photoMarkup(rows[i].caption.value, src, rows[i].credit.value),
      )
      const selected = scanPhotos(changed).filter((p, i) => rows[i]?.selection.checked)
      let next =
        mode === 'split' ? splitGroups(changed) : mode ? groupRange(changed, selected, mode) : changed
      let pos
      if (citeIndex >= 0) {
        const caret = editor.view.state.selection.main.head
        if (items.some((p) => p.from < caret && caret < p.to)) throw new Error('请先将光标定位到正文文字处')
        const list = scanPhotos(changed)
        const delta = items.reduce(
          (n, p, i) => n + (p.to <= caret ? list[i].raw.length - p.raw.length : 0),
          0,
        )
        const cited = citeFigure(changed, list, citeIndex, caret + delta)
        next = cited.text
        pos = cited.pos
      }
      for (const r of rows) {
        const value = localURL(doc, r.item)
        if (value?.startsWith('data:image/'))
          await archiveImage(value, { caption: r.caption.value, source: r.credit.value })
      }
      closeModal()
      if (citeIndex >= 0) {
        enableNumbers()
        exitFocus()
        setPane('editor')
      }
      if (next !== original) editor.replace(next, pos)
      if (pos != null) editor.focus()
      toast(citeIndex >= 0 ? '已插入图号并开启自动编号' : '图注和排版已更新')
    }
    on('photoApply', () => apply())
    on('group', () => apply($('layout').value))
    on('ungroup', () => apply('split'))
    return area
  }
  async function library() {
    if (!(await save())) return
    const records = await mediaList()
    const area = modal(
      '本地素材库',
      '<p class="muted">同一浏览器中的本地配图可以跨文章使用。隐藏素材会保留原稿和历史版本中的引用。</p>',
    )
    const upload = el('input')
    upload.type = 'file'
    upload.multiple = true
    upload.hidden = true
    upload.accept = 'image/png,image/jpeg,image/webp,image/gif'
    upload.onchange = protect(async () => {
      for (const file of upload.files)
        await archiveImage(await readImage(file), { caption: file.name.replace(/\.[^.]+$/, '') })
      await library()
    })
    area.append(
      upload,
      action('FileUp', '添加素材', () => upload.click(), 'outline'),
    )
    const grid = el('div', 'bank-grid')
    area.append(grid)
    for (const record of records) {
      const card = el('div', 'asset')
      const insert = action(null, record.caption || '插入配图', () => {
        const doc = get()
        const src = localSlot(doc, record.value)
        closeModal()
        setPane('editor')
        editor.insert('\n' + photoMarkup(record.caption || '图片', src, record.source) + '\n')
      })
      insert.prepend(thumbnail(record.value))
      card.append(
        insert,
        action(null, '隐藏', async () => {
          await updateMedia(record.id, { hidden: true })
          card.remove()
        }),
      )
      grid.append(card)
    }
  }
  on('gallery', () => photos())
  return { refresh, photos, jump, library }
}
