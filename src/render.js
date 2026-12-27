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
      if (style.number) {
        const n = el('span', '', String(++ordinal).padStart(2, '0'))
        n.style.cssText = `color:${h2};font-size:1.12em;font-family:Georgia,serif;margin-right:10px;`
        h.prepend(n)
      } else if (style.theme === 'ink') {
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
  customStyle(root, style.css)
}
let pending = Promise.resolve()
let last = {}
export function render(doc) {
  const { style: s, text } = doc
  const { title, body } = splitTitle(text)
  const source = s.includeTitle ? text : body
  const markup = formatLocally(
    preprocessText(source),
    s.headerBg || s.accent,
    ...[1, 2, 3, 4].flatMap((i) => [s['h' + i + 'Color'] || s.accent, s['h' + i + 'Size'] + 'px']),
    { images: doc.images, links: s.links },
  )
  const root = $('article')
  root.innerHTML = markup
  const bundled = $('bundled-photo')
  if (bundled)
    for (const img of all('img[src="assets/mangrove.jpg"]', root))
      img.src = 'data:image/jpeg;base64,' + bundled.textContent
  const plain = htmlToPlainText(markup.split('<p data-reference-heading')[0])
  const count = wordCount(plain)
  const minutes = Math.max(1, Math.ceil(count / 350))
  const tasks = []
  for (const img of all('img', root)) {
    img.onerror = () => {
      img.dataset.broken = ''
    }
    img.onload = () => {
      delete img.dataset.broken
    }
  }
  const lead =
    all('p:not([data-math],[data-reference],[data-reference-heading])', root)
      .map((p) => p.textContent.trim())
      .find(Boolean) || ''
  const summary =
    lead.length <= 100
      ? lead
      : lead.slice(0, 99).match(/^.*[。！？.!?]/u)?.[0] || Array.from(lead).slice(0, 99).join('') + '…'
  applyTheme(root, s)
  const code = all('pre code[data-language]', root)
  if (code.length) tasks.push(import('./highlight.js').then((m) => code.forEach(m.highlight)))
  for (const node of all('[data-math]', root)) tasks.push(drawFormula(node))
  pending = Promise.all(tasks)
  const head = title || doc.name
  $('article-head').hidden = !head || (s.includeTitle && !!title)
  $('headline').textContent = head
  $('author').textContent = doc.author
  $('meta').textContent = `${count} 字  ·  约 ${minutes} 分钟阅读`
  $('count').textContent = count + ' 字'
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
  const issues = []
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
