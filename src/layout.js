import { $, all, el } from './ui.js'
export const modes = { pair: '双图并排', grid: '四图组合', slide: '横向滑动', compare: '前后对比' }

// 配图标题留在 Markdown 中，便于移动和撤销。作者补充的来源也随稿件导出。
export const photoPattern = /!\[([^\]\n]*)\]\((<[^>\n]+>|(?:[^()\n]|\([^()\n]*\))+?)\s*(?:"([^"\n]*)")?\)/g
export const figNumber = /^\s*(?:图|Fig\.?|Figure)\s*(\d+)(?!\d)/i
export function photoMarkup(caption, src, source = '') {
  const label = caption.replace(/[\n\]]/g, ' ').trim() || '图片'
  const credit = source.replace(/[\n"]/g, ' ').trim()
  return '![' + label + '](' + src + (credit ? ' "' + credit + '"' : '') + ')'
}
export function scanPhotos(text) {
  let fenced = '',
    offset = 0
  const results = []
  let masthead = false
  for (const [i, line] of text.split('\n').entries()) {
    const match = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (match) {
      if (!fenced) fenced = match[1]
      else if (fenced[0] === match[1][0] && match[1].length >= fenced.length && !match[2].trim()) fenced = ''
    } else if (!fenced && !/^(\t|    )/.test(line)) {
      if (/^:::masthead(?:-line)?(?:\s|$)/.test(line)) masthead = true
      else if (line.trim() === ':::') masthead = false
      const masked = line.replace(/(`+)([^`]+)\1/g, (s) => ' '.repeat(s.length))
      for (const part of masked.matchAll(photoPattern)) {
        const [raw, caption, target, source = ''] = part
        const from = offset + part.index
        const marker = masked.slice(part.index + raw.length).match(/^<!--fig:[0-9a-f-]{8,36}-->/)?.[0] || ''
        results.push({
          raw: raw + marker,
          marker,
          id: marker.slice(8, -3),
          masthead,
          caption,
          src: target.trim().replace(/^<|>$/g, ''),
          source,
          from,
          to: from + raw.length + marker.length,
          line: i + 1,
        })
      }
    }
    offset += line.length + 1
  }
  return results
}
export function rewritePhotos(text, images, fn) {
  let result = text
  for (let i = images.length - 1; i >= 0; i--) {
    const item = images[i]
    const next = fn(item, i)
    result =
      result.slice(0, item.from) +
      next +
      (item.marker && !next.endsWith(item.marker) ? item.marker : '') +
      result.slice(item.to)
  }
  return result
}
export function stripFigureIds(text, photos) {
  for (let i = photos.length - 1; i >= 0; i--) {
    const { to, marker } = photos[i]
    if (marker) text = text.slice(0, to - marker.length) + text.slice(to)
  }
  return text
}
export function numbered(photos) {
  let n = 0
  return photos.map(({ caption, masthead }) => {
    if (masthead) return caption
    const text = caption === '图片' ? '' : caption.replace(figNumber, '').replace(/^[\s:：、.—-]+/, '')
    return '图 ' + ++n + (text ? '  ' + text : '')
  })
}
export function citeFigure(text, photos, index, pos) {
  const target = photos[index]
  if (!target || target.masthead) throw new Error('请引用正文配图')
  if (photos.some((p) => p.from < pos && pos < p.to)) throw new Error('请先将光标定位到正文文字处')
  if (target.id && photos.filter((p) => p.id === target.id).length > 1)
    throw new Error('有重复图标记，请先移除副本的标记')
  const id = target.id || crypto.randomUUID().slice(0, 12)
  const anchor = '<!--fig:' + id + '-->'
  const label = numbered(photos)[index].match(figNumber)[1]
  const link = '[图 ' + label + '](#fig-' + id + ')'
  const offset = target.marker || pos < target.to ? pos : pos + anchor.length
  const marked = target.marker ? text : text.slice(0, target.to) + anchor + text.slice(target.to)
  return { text: marked.slice(0, offset) + link + marked.slice(offset), pos: offset + link.length }
}
function preparePair(parent, mode, accent) {
  parent.dataset.layout = mode
  const slide = mode === 'slide'
  const pair = mode === 'compare'
  parent.style.cssText =
    'display:flex;align-items:flex-start;gap:10px;max-width:100%;margin:16px 0;' +
    (slide ? 'overflow-x:auto;scroll-snap-type:x mandatory;' : 'flex-wrap:wrap;')
  const items = Array.from(parent.children)
  for (const item of items) {
    item.style.cssText =
      'margin:0;min-width:0;flex:0 0 ' + (slide ? '87%;scroll-snap-align:start;' : 'calc(50% - 5px);')
    const img = item.querySelector('img')
    if (img) img.style.cssText += ';width:100%;margin:0 auto 6px;'
    const caption = item.querySelector('[data-caption]')
    if (caption) caption.style.marginBottom = '6px'
  }
  if (pair && items.length === 2 && items.every((i) => i.querySelector('img'))) {
    const head = el('section')
    head.dataset.slider = ''
    head.style.cssText = 'position:relative;flex:0 0 100%;overflow:hidden;border-radius:6px'
    for (const item of items) {
      const img = item.querySelector('img')
      img.style.cssText = 'display:block;width:100%;max-width:100%;margin:0;'
      head.append(img)
      item.dataset.legend = ''
    }
    head.lastElementChild.style.cssText +=
      'position:absolute;inset:0;height:100%;object-fit:contain;clip-path:inset(0 0 0 50%);'
    const range = el('input')
    range.type = 'range'
    range.value = 50
    range.setAttribute('aria-label', '左右滑动对比两期影像')
    range.style.accentColor = accent
    head.append(range)
    parent.prepend(head)
  }
}
export function decoratePhotos(root, doc, photos) {
  const byLine = new Map()
  const figures = new Map()
  const numbers = numbered(photos)
  for (const [i, photo] of photos.entries()) {
    if (!byLine.has(photo.line)) byLine.set(photo.line, [])
    byLine.get(photo.line).push({ ...photo, index: i })
  }
  for (const img of all('img:not([data-formula]),[data-missing-image]', root)) {
    const line = Number(img.closest('[data-line]')?.dataset.line)
    const photo = byLine.get(line)?.shift()
    if (!photo) continue
    img.dataset.index = photo.index
    const standalone = img.parentNode === root
    let caption = img.nextElementSibling?.hasAttribute('data-caption') ? img.nextElementSibling : null
    const frame = el(standalone ? 'section' : 'span')
    if (!photo.masthead) frame.dataset.figure = ''
    if (!photo.masthead && doc.style.autoFigure) {
      if (!caption) {
        caption = el('span')
        caption.dataset.caption = ''
        caption.style.cssText =
          'display:block;text-align:center;font-size:12px;color:#767676;margin:4px 0 16px'
      }
      caption.textContent = numbers[photo.index]
    }
    if (photo.id) {
      const id = 'fig-' + photo.id
      if (!figures.has(id)) {
        frame.id = id
        figures.set(id, caption?.textContent.match(figNumber)?.[1])
      } else figures.set(id, null)
    }
    frame.dataset.line = line
    if (standalone) frame.style.cssText = 'display:block;margin:0 0 16px;'
    img.before(frame)
    frame.append(img)
    if (caption) frame.append(caption)
    if (photo.source) {
      const credit = el('span', '', '来源 · ' + photo.source)
      credit.style.cssText =
        'display:block;color:#818999;font-size:12px;line-height:1.6;text-align:center;margin:4px 0 10px'
      if (caption) caption.style.marginBottom = '0'
      frame.append(credit)
    }
  }
  for (const a of all('a[href^="#fig-"]', root)) {
    const n = figures.get(a.getAttribute('href').slice(1))
    if (n) a.textContent = '图 ' + n
    else {
      a.dataset.unresolved = ''
      a.textContent = '〔图号待核对〕'
      a.style.color = '#bd4933'
    }
  }
  wrapBlocks(root, modes, (group, mode) => preparePair(group, mode, doc.style.accent), true)
}
export function wrapBlocks(root, valid, render, onlyPhotos = false) {
  for (const start of all('p', root)) {
    if (start.parentElement !== root) continue
    const match = start.textContent.trim().match(/^:::([a-z-]+)(?:\s+(.+))?$/)
    if (!match || !Object.hasOwn(valid, match[1])) continue
    let next = start.nextElementSibling
    const items = []
    while (next && !/^:::/.test(next.textContent.trim())) {
      items.push(next)
      next = next.nextElementSibling
    }
    if (
      !next ||
      next.textContent.trim() !== ':::' ||
      !items.length ||
      (onlyPhotos && items.some((item) => !item.hasAttribute('data-figure')))
    )
      continue
    const group = el('section')
    group.dataset.line = start.dataset.line
    group.append(...items)
    start.replaceWith(group)
    next.remove()
    render(group, match[1], match[2] || '')
  }
}
export function flattenComparison(section) {
  for (const group of all('[data-layout="compare"]', section)) {
    const slider = group.querySelector('[data-slider]')
    if (!slider) continue
    const images = all('img', slider)
    all('[data-legend]', group).forEach((label, i) => {
      if (images[i]) {
        images[i].style.cssText = 'display:block;width:100%;height:auto;margin-bottom:6px;border-radius:6px'
        label.prepend(images[i])
      }
    })
    slider.remove()
  }
}
export function updateSlider(e) {
  if (!e.target.matches('[data-slider] input')) return
  const slider = e.target.parentNode
  slider.style.setProperty('--pos', e.target.value + '%')
  slider.querySelectorAll('img')[1].style.clipPath = 'inset(0 0 0 ' + e.target.value + '%)'
}
export function reviewFigures(root) {
  const issues = [],
    shown = new Set(),
    repeated = new Set(),
    references = new Set(),
    absent = []
  const captions = all('[data-figure]', root)
  captions.forEach((node, i) => {
    const text = node.querySelector('[data-caption]')?.textContent || ''
    const num = Number(text.match(figNumber)?.[1])
    if (
      !text.trim() ||
      (num &&
        !text
          .replace(figNumber, '')
          .replace(/^[\s.、：:—-]+/, '')
          .trim())
    )
      absent.push(i + 1)
    if (!num) return
    if (shown.has(num)) repeated.add(num)
    shown.add(num)
  })
  for (const block of all('p,li,blockquote,td,h2,h3', root)) {
    if (block.closest('[data-reference], [data-figure]')) continue
    const clone = block.cloneNode(true)
    for (const item of all('code,[data-figure]', clone)) item.remove()
    for (const m of clone.textContent.matchAll(/(?:图|Fig\.?|Figure)\s*(\d+)/gi)) references.add(Number(m[1]))
  }
  const missing = [...references].filter((n) => !shown.has(n))
  const holes = []
  for (let i = 1; i < Math.min(1000, Math.max(0, ...shown)); i++) if (!shown.has(i)) holes.push(i)
  const nums = (s) => Array.from(s).slice(0, 12).join('、')
  if (root.querySelector('[data-unresolved]'))
    issues.push('有图号引用失效。请检查原图是否删除、标记重复或未启用图注自动编号。')
  if (repeated.size) issues.push('图号重复 · 图 ' + nums(repeated))
  if (missing.length) issues.push('正文提到图 ' + nums(missing) + '，未找到对应图注。')
  if (holes.length) issues.push('图号可能跳号 · 缺少图 ' + nums(holes))
  if (absent.length) issues.push('第 ' + nums(absent) + ' 张插图缺少说明文字。')
  const low = all('img:not([data-formula])', root).filter(
    (i) => i.naturalWidth && i.naturalWidth < Math.max(320, i.clientWidth),
  ).length
  if (low) issues.push(low + ' 张图宽度偏小，请检查地图标注和图例清晰度。')
  if (all('[data-slider]', root).length) issues.push('滑块只用于本地预览，复制和导出正文时改用双图并排。')
  if (all('p', root).some((p) => /^:::/.test(p.textContent.trim())))
    issues.push('有未配对或格式不完整的组件标记。')
  return issues
}
