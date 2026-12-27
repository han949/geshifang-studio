import hljs from 'highlight.js/lib/core'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import javascript from 'highlight.js/lib/languages/javascript'
import r from 'highlight.js/lib/languages/r'
import bash from 'highlight.js/lib/languages/bash'
import json from 'highlight.js/lib/languages/json'
import xml from 'highlight.js/lib/languages/xml'
import { htmlToPlainText } from './utils/htmlText.js'

for (const [name, grammar] of Object.entries({ python, sql, javascript, r, bash, json, xml }))
  hljs.registerLanguage(name, grammar)
const palette = {
  comment: '#a3aec2',
  keyword: '#edafff',
  built_in: '#a3ceff',
  attr: '#99d4ff',
  string: '#afe4a2',
  number: '#ffbc85',
  literal: '#ffd19e',
  title: '#9ad9ff',
  operator: '#88c5f7',
}
export function highlight(code) {
  const language = code.dataset.language
  if (!language || !hljs.getLanguage(language)) return
  const source = htmlToPlainText('x' + code.innerHTML + 'x').slice(1, -1)
  if (source.length > 30000) return
  const value = hljs.highlight(source, { language, ignoreIllegals: true }).value
  code.innerHTML = value
    .replace(/\t/g, '    ')
    .replace(/^ +/gm, (s) => '&nbsp;'.repeat(s.length))
    .replace(/\n/g, '<br>')
  for (const span of code.querySelectorAll('span')) {
    const color = palette[span.classList[0]?.replace('hljs-', '')]
    if (color) span.style.color = color
    span.removeAttribute('class')
  }
}
