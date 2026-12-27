import assert from 'node:assert/strict'
import test from 'node:test'

import { tabTextToMarkdownTable } from '../src/utils/tablePaste.js'
import { formatLocally } from '../src/utils/localFormatter.js'

test('制表符文本转换为 Markdown 表格', () => {
  const md = tabTextToMarkdownTable('名称\t数值\nA\t1\nB\t2')
  assert.equal(md, '| 名称 | 数值 |\n| --- | --- |\n| A | 1 |\n| B | 2 |')
})

test('列数以最大值为准，后续多出的列不被截断', () => {
  const md = tabTextToMarkdownTable('甲\t乙\n1\t2\t3')
  const lines = md.split('\n')
  assert.equal(lines[0], '| 甲 | 乙 |  |')
  assert.equal(lines[2], '| 1 | 2 | 3 |')
  assert.equal((lines[1].match(/---/g) || []).length, 3)
})

test('单元格内的管道符被转义，不破坏列结构', () => {
  const md = tabTextToMarkdownTable('a|b\tc\n1\t2')
  assert.match(md, /\| a\\\|b \| c \|/)
  // 转义后交给渲染器，列数应保持为 2
  const html = formatLocally(md)
  assert.equal((html.match(/<th\b/g) || []).length, 2)
  assert.match(html, /a\|b/)
})

test('行数不足时返回空串', () => {
  assert.equal(tabTextToMarkdownTable('只有一行'), '')
  assert.equal(tabTextToMarkdownTable(''), '')
  assert.equal(tabTextToMarkdownTable(null), '')
})

test('兼容 CRLF 换行与首尾空行', () => {
  const md = tabTextToMarkdownTable('\r\n名称\t数值\r\nA\t1\r\n\r\n')
  assert.equal(md, '| 名称 | 数值 |\n| --- | --- |\n| A | 1 |')
})
