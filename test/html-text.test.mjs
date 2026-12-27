import assert from 'node:assert/strict'
import test from 'node:test'

import { htmlToPlainText } from '../src/utils/htmlText.js'

test('纯文本转换保留代码块换行', () => {
  const html = '<pre><code>第一行<br>第二行<br>&nbsp;&nbsp;缩进行</code></pre>'
  assert.equal(htmlToPlainText(html), '第一行\n第二行\n  缩进行')
})

test('纯文本转换用制表符分隔表格单元格', () => {
  const html = '<table><tbody><tr><td>A</td><td>B</td></tr><tr><td>1</td><td>2</td></tr></tbody></table>'
  assert.equal(htmlToPlainText(html), 'A\tB\n1\t2')
})

test('纯文本转换保留段落与列表的换行', () => {
  const html = '<p>第一段</p><p>第二段</p><ul><li>甲</li><li>乙</li></ul>'
  assert.equal(htmlToPlainText(html), '第一段\n第二段\n甲\n乙')
})

test('纯文本转换解码 HTML 实体并压缩多余空行', () => {
  const html = '<p>a &amp; b</p><p>&lt;tag&gt;</p><p></p><p></p><p>结尾</p>'
  const text = htmlToPlainText(html)
  assert.equal(text, 'a & b\n<tag>\n\n结尾')
  assert.ok(!/\n{3,}/.test(text), '不应出现连续三个以上换行')
})

test('属性值中的 > 不会截断标签解析', () => {
  const html = '<p>前<img alt="a > b" src="x.png">后</p>'
  assert.equal(htmlToPlainText(html), '前后')
})

test('script 与 style 内容不进入纯文本', () => {
  const html = '<style>p{color:red}</style><p>正文</p><script>var a=1</script>'
  assert.equal(htmlToPlainText(html), '正文')
})

test('空输入返回空串', () => {
  assert.equal(htmlToPlainText(''), '')
  assert.equal(htmlToPlainText(null), '')
  assert.equal(htmlToPlainText(undefined), '')
})
