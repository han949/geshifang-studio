import { decorateComponents } from './components.js'
import { decoratePhotos, stripFigureIds, scanPhotos, reviewFigures } from './layout.js'
import { formatLocally } from './utils/localFormatter.js'
import { preprocessText } from './utils/textProcessor.js'
import { htmlToPlainText } from './utils/htmlText.js'
import { drawFormula } from './math.js'
import { splitTitle, wordCount, fonts, themes } from './model.js'
import { $, all, el } from './ui.js'

const apply = (node, styles) => Object.assign(node.style, styles)
const allowedStyle =
  /^(?:(?:margin|padding|border|font|text|background-color|letter-spacing|line-height|word|white-space|color|vertical-align|list-style|overflow-wrap|opacity)(?:-[a-z]+)*)$/
function customStyle(root, css) {
  if (!css || !globalThis.CSSStyleSheet) return
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  for (const rule of sheet.cssRules) {
    if (!rule.selectorText || !rule.style || /[\\@{}]|:has\(/i.test(rule.selectorText)) continue
    const selected =
      rule.selectorText === '#gs-preview' || rule.selectorText === 'article'
        ? [root]
        : all(rule.selectorText.replaceAll('#gs-preview ', ''), root)
    for (const key of rule.style) {
      const value = rule.style.getPropertyValue(key)
      if (!allowedStyle.test(key) || /(?:url|var|attr|image-set)\s*\(|[\\@{}]/i.test(value)) continue
      for (const node of selected) node.style.setProperty(key, value)
    }
  }
}
function applyTheme(root, style) {
  const { accent, leading, gap, size, font, indent } = style
  const night = style.theme === 'night'
  const bg = night ? '#182132' : '#ffffff'
  const fg = night ? '#e3e9f4' : '#333b47'
  const soft = night ? '#273448' : accent + '0e'
  const muted = night ? '#bbc8de' : '#737d88'
  const h2 = style.h2Color || accent
  const spacing = gap + 'px'
  const textStyle = { fontSize: size + 'px', lineHeight: String(leading), color: fg }
  root.removeAttribute('style')
  apply(root, {
    ...textStyle,
    fontFamily: fonts[font],
    letterSpacing: '.4px',
    wordBreak: 'normal',
    overflowWrap: 'anywhere',
    backgroundColor: bg,
  })
  for (const p of all('p', root)) {
    if (p.hasAttribute('data-reference')) {
      p.style.color = muted
      continue
    }
    if (p.hasAttribute('data-reference-heading')) {
      p.style.color = fg
      continue
    }
    if (p.hasAttribute('data-math')) continue
    apply(p, {
      ...textStyle,
      margin: '0 0 ' + spacing,
      textIndent: indent && !p.querySelector('img') ? '2em' : '0',
      overflowWrap: 'anywhere',
    })
  }
  for (const node of all('blockquote, ul, ol', root)) {
    apply(node, { ...textStyle, marginBottom: node.closest('li') ? '0' : spacing })
    if (node.tagName === 'BLOCKQUOTE') {
      apply(node, {
        color: night ? '#c8d0df' : '#4b5a70',
        fontSize: Math.max(13, size - 1) + 'px',
        backgroundColor: soft,
        borderLeft: '3px solid ' + accent,
        padding: '13px 17px',
        borderRadius: '0 6px 6px 0',
      })
    }
  }
  let ordinal = 0
  const headings = all('h1,h2,h3,h4', root)
  for (const h of headings) {
    const type = h.localName
    h.style.cssText = `font-size:${style[type + 'Size']}px;line-height:1.55;font-weight:700;margin:${type === 'h2' ? 26 : 20}px 0 12px;color:${style[type + 'Color'] || (type === 'h2' ? accent : fg)};`
    if (type === 'h1') h.style.borderBottom = '2px solid ' + accent
    if (type === 'h2') {
      if (style.layout !== 'classic') {
        const design = {
          science: { borderBottom: '2px solid ' + h2, paddingBottom: '7px' },
          earth: { textAlign: 'center', letterSpacing: '1.5px', marginTop: '32px' },
          steps: { padding: '8px 10px', borderRadius: '6px', backgroundColor: soft },
          notes: { borderTop: '1px solid ' + h2 + '55', paddingTop: '17px' },
          tools: { borderLeft: '5px solid ' + h2, paddingLeft: '12px', lineHeight: '1.25' },
        }
        apply(h, design[style.layout])
      }
      if (style.number) {
        const n = el('span', '', String(++ordinal).padStart(2, '0'))
        n.style.cssText = `color:${h2};font-size:1.12em;font-family:Georgia,serif;margin-right:10px;`
        if (style.layout === 'steps') {
          n.textContent = '步骤 ' + ordinal
          apply(n, {
            fontFamily: 'inherit',
            fontSize: '0.74em',
            backgroundColor: h2,
            color: night ? '#182132' : '#fff',
            padding: '4px 8px',
            borderRadius: '4px',
            verticalAlign: 'middle',
          })
        }
        h.prepend(n)
      } else if (style.layout !== 'classic') continue
      else if (style.theme === 'ink') {
        apply(h, { borderBottom: '1px solid ' + h2, paddingBottom: '6px' })
      } else if (style.theme === 'iris' || style.theme === 'rose') {
        apply(h, { textAlign: 'center', letterSpacing: '1px' })
      } else if (style.theme === 'sun') {
        apply(h, { background: soft, padding: '6px 12px', borderRadius: '5px' })
      } else {
        apply(h, { borderLeft: '4px solid ' + h2, paddingLeft: '10px', lineHeight: '1.2' })
      }
    }
  }
  for (const node of all('strong,a,sup', root)) node.style.color = node.closest('th') ? 'inherit' : accent
  for (const node of all('td', root)) node.style.color = '#2c3545'
  for (const img of all('img', root)) {
    img.style.borderRadius = '6px'
    img.style.margin = '18px auto 8px'
  }
  for (const caption of all('[data-caption]', root))
    apply(caption, { color: muted, fontSize: '12px', marginBottom: '21px' })
  for (const node of all('code:not(pre code)', root)) {
    apply(node, { color: accent, backgroundColor: night ? '#343e53' : soft })
  }
  if (style.toc && headings.length) {
    const toc = el('section')
    toc.style.cssText = `background-color:${soft};padding:14px 18px;margin-bottom:22px;border-radius:6px;font-size:14px;line-height:1.95;`
    toc.append(el('strong', '', '目录'))
    headings.forEach((h, i) => {
      const a = el('a', '', h.textContent)
      h.id = 'section-' + (i + 1)
      a.href = '#' + h.id
      a.style.cssText = `display:block;color:${accent};text-decoration:none;margin-left:${Math.max(0, +h.tagName[1] - 2)}em;`
      toc.append(a)
    })
    root.prepend(toc)
  }
  if (root.firstElementChild) root.firstElementChild.style.marginTop = '0'
  if (style.layout === 'earth') {
    for (const img of all('img', root)) apply(img, { width: '100%', borderRadius: '0' })
    for (const caption of all('[data-caption]', root))
      apply(caption, {
        textAlign: 'left',
        borderLeft: '2px solid ' + accent,
        paddingLeft: '8px',
        fontSize: '13px',
      })
  }
  if (style.layout === 'notes')
    for (const q of all('blockquote', root))
      apply(q, { backgroundColor: 'transparent', borderLeft: '1px solid ' + accent, fontStyle: 'italic' })
  if (style.layout === 'steps')
    for (const block of all('pre', root))
      apply(block, { borderTop: '4px solid ' + accent, borderRadius: '6px' })
  if (style.layout === 'tools')
    for (const list of all('ul', root))
      if (!list.closest('li'))
        apply(list, { backgroundColor: soft, padding: '15px 16px 15px 30px', borderRadius: '9px' })
}

const blockKeys = new WeakMap()
function updateBlocks(root, nextRoot, doc) {
  // 离屏构造只包含轻量图片索引的结构。复用未改动的节点，避免下载或解码已有图片。
  const previous = new Map()
  for (const item of [...root.children]) {
    const key = blockKeys.get(item)
    if (!previous.has(key)) previous.set(key, [])
    previous.get(key).push(item)
  }
  const desired = []
  const inserts = []
  root.style.cssText = nextRoot.style.cssText
  for (const candidate of [...nextRoot.children]) {
    const key = candidate.outerHTML.replace(/ data-line="\d+"/g, '')
    const queue = previous.get(key)
    const old = queue?.shift()
    if (old) {
      const indices = all('[data-line]', candidate)
      if (candidate.dataset.line) old.dataset.line = candidate.dataset.line
      all('[data-line]', old).forEach((child, i) => {
        if (indices[i]) child.dataset.line = indices[i].dataset.line
      })
      desired.push(old)
    } else {
      blockKeys.set(candidate, key)
      desired.push(candidate)
      inserts.push(candidate)
    }
  }
  for (const queue of previous.values()) for (const item of queue) item.remove()
  let cursor = root.firstElementChild
  for (const item of desired) {
    if (item !== cursor) root.insertBefore(item, cursor)
    cursor = item.nextElementSibling
  }
  const tasks = []
  for (const item of inserts) {
    const find = (selector) => (item.matches(selector) ? [item, ...all(selector, item)] : all(selector, item))
    for (const img of find('img')) {
      img.onerror = () => (img.dataset.broken = '')
      img.onload = () => delete img.dataset.broken
      if (img.dataset.photo != null) {
        img.src =
          img.dataset.photo === 'demo'
            ? $('bundled-photo')
              ? 'data:image/jpeg;base64,' + $('bundled-photo').textContent
              : 'assets/mangrove.jpg'
            : doc.images[Number(img.dataset.photo)]
      }
    }
    const code = find('pre code[data-language]')
    if (code.length) tasks.push(import('./highlight.js').then((m) => code.forEach(m.highlight)))
    for (const node of find('[data-math]')) tasks.push(drawFormula(node))
  }
  return tasks
}
let pending = Promise.resolve()
let last = {}
let previousDoc
const inflight = new Set()
export function render(doc) {
  const { style: s, text } = doc
  const photos = scanPhotos(text)
  const articleText = stripFigureIds(text, photos)
  const { title, body } = splitTitle(articleText)
  const source = s.includeTitle ? articleText : body
  const offset = articleText.slice(0, articleText.length - source.length).split('\n').length - 1
  const markup = formatLocally(
    preprocessText(source, true),
    s.headerBg || s.accent,
    ...[1, 2, 3, 4].flatMap((i) => [s['h' + i + 'Color'] || s.accent, s['h' + i + 'Size'] + 'px']),
    { images: doc.images, links: s.links, track: true, offset, references: doc.references },
  )
  const root = $('article')
  if (previousDoc !== doc) {
    root.replaceChildren()
    previousDoc = doc
  }
  const template = el('template')
  template.innerHTML = markup
  const staged = template.content.ownerDocument.createElement('article')
  staged.append(template.content)
  const plain = htmlToPlainText(markup.split('<p data-reference-heading')[0]).replace(
    /^:::[a-z-]*[ \t]*/gm,
    '',
  )
  const count = wordCount(plain)
  const minutes = Math.max(1, Math.ceil(count / 350))
  applyTheme(staged, s)
  decoratePhotos(staged, doc, photos)
  decorateComponents(staged, s)
  customStyle(staged, s.css)
  let lead = ''
  for (const p of all('p:not([data-math],[data-reference],[data-reference-heading])', staged)) {
    if (
      p.closest(
        '[data-component="masthead"],[data-component="paper"],[data-component="author"],[data-component="signature"],[data-component="previous"],[data-component="follow"]',
      )
    )
      continue
    const paragraph = p.cloneNode(true)
    for (const n of all('sup,[data-figure]', paragraph)) n.remove()
    const candidate = paragraph.textContent.trim()
    if (candidate && !candidate.startsWith(':::')) {
      lead = candidate
      break
    }
  }
  const summary =
    lead.length <= 100
      ? lead
      : lead.slice(0, 99).match(/^.*[。！？.!?]/u)?.[0] || Array.from(lead).slice(0, 99).join('') + '…'
  for (const task of updateBlocks(root, staged, doc)) {
    inflight.add(task)
    task.then(
      () => inflight.delete(task),
      () => inflight.delete(task),
    )
  }
  pending = Promise.all([...inflight])

  const head = title || doc.name
  $('article-head').hidden = !head || (s.includeTitle && !!title)
  $('headline').textContent = head
  $('author').textContent = doc.author
  $('meta').textContent = `约 ${count} 字  ·  约 ${minutes} 分钟阅读`
  $('count').textContent = '约 ' + count + ' 字'
  $('count').title = $('meta').title =
    '估算正文阅读量，英文按词统计，不计文末自动生成的参考条目。最终字数以公众号后台为准。'
  $('readtime').textContent = `约 ${minutes} 分钟阅读`
  $('empty').hidden = !!markup
  document.title = (head ? head + ' · ' : '') + '格式坊'
  last = { title: head, summary, count, minutes }
  return last
}
export const ready = async () => {
  let promise
  do {
    promise = pending
    await promise
  } while (pending !== promise)
  return last
}
export function review(doc) {
  const root = $('article')
  const issues = reviewFigures(root)
  const missing = all('[data-missing-image]', root).length
  const bad = all('img', root).filter((i) => i.complete && !i.naturalWidth).length
  const imgs = all('img:not([data-formula])', root)
  const formulas = all('[data-formula-error]', root).length
  const wide = all('table', root).filter((t) => t.rows[0]?.cells.length >= 4).length
  const refs = all('[data-reference]', root).length
  if (!last.title) issues.push('请填写文章标题。')
  if (!root.childElementCount) issues.push('还没有正文。')
  if (missing || bad) issues.push(`有 ${missing + bad} 张图未找到或加载失败。请重新插入。`)
  if (formulas) issues.push(`有 ${formulas} 处公式未能渲染，已保留原文。`)
  if (wide) issues.push(`有 ${wide} 张宽表，建议在手机预览中检查列宽。`)
  if (imgs.length && !bad) issues.push('粘贴后在公众号后台逐张检查图片。缺图时可从图文包补传。')
  if (/\b(?:TODO|FIXME)\b|〔[^〕]+〕|待补[充图]|未完待续|吿|亻禺|亻尔|傻[逼比]/i.test(doc.text))
    issues.push('文中可能含有占位文字或错别字，请再读一遍。')
  if (all('a[href^="http"]', root).some((a) => a.hostname !== 'mp.weixin.qq.com'))
    issues.push('有未转脚注的外链，请确认粘贴后能否访问。')
  return { issues, refs, imgs, missing, bad, formulas }
}
