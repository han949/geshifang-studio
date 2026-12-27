import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import {
  cleanStyle,
  splitTitle,
  wordCount,
  withoutLineNumbers,
  setTitle,
  legacyDocuments,
  safeName,
  baseStyle,
} from '../src/model.js'
import { preprocessText } from '../src/utils/textProcessor.js'
import { formatLocally } from '../src/utils/localFormatter.js'
import { htmlToPlainText } from '../src/utils/htmlText.js'
import { outlines } from '../src/outlines.js'
test('仅处理完整的 Markdown 行号列，保留空行、原始缩进和代码数字', () => {
  const md = '# 示例\n\n## 方法\n```\n\t10\t20\n```\n'
  const numbered =
    '\uFEFF' +
    md
      .slice(0, -1)
      .split('\n')
      .map((line, i) => i + 1 + '\t' + line)
      .join('\n') +
    '\n'
  assert.equal(withoutLineNumbers(numbered), md)
})
test('数字列表、表格和断行的序号不变', () => {
  for (const md of [
    '1. 第一项\n2. 第二项',
    '1\t# 标题\n3\t正文\n4\t结束',
    '1\t名称\n2\t温度\n3\t降水',
    '1\t# 内容\n2\t内容',
  ])
    assert.equal(withoutLineNumbers(md), md)
})
const display = (text, options = {}) =>
  formatLocally(
    preprocessText(text),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    options,
  )
test('只拆出文首一级标题，保留正文中的标题和缩进', () => {
  assert.deepEqual(splitTitle('\uFEFF\n# **论文**\r\n\r\n    x'), { title: '论文', body: '    x' })
  for (const text of ['## 小标题', '一段话\n# 项目', '```\n# Python\n```'])
    assert.deepEqual(splitTitle(text), { title: '', body: text })
  assert.equal(setTitle({ text: '# A\n\nB' }, 'C'), '# C\n\nB')
  assert.equal(setTitle({ text: '# A\n\nB' }, ''), 'B')
  assert.match(display('    x=1'), /<pre /)
})
test('相同 DOI 合并为一个脚注，保留带括号地址和参数', () => {
  const html = display(
    '[作者](https://doi.org/10.1000/a(1)?a=1&b=2)\n[同文](https://doi.org/10.1000/a(1)?a=1&b=2)',
  )
  assert.equal((html.match(/<sup /g) || []).length, 2)
  assert.equal((html.match(/data-reference /g) || []).length, 1)
  assert.match(html, /a\(1\)\?a=1&amp;b=2/)
  assert.doesNotMatch(display('正文'), /参考链接/)
})
test('原文链接模式和公众号链接都保留超链接', () => {
  assert.match(display('[文献](https://example.org)', { links: false }), /href="https:\/\/example.org"/)
  assert.match(display('[推文](https://mp.weixin.qq.com/s/test)'), /href=/)
  assert.doesNotMatch(display('[推文](https://mp.weixin.qq.com.evil.example/s/test)'), /href=/)
})
test('缺图可定位，粘贴的本地图片从当前稿件解析', () => {
  assert.match(display('![图](pasted:2)'), /data-missing-image=/)
  assert.match(
    display('![图](pasted:0)', { images: ['data:image/png;base64,eA=='] }),
    /data:image\/png;base64,eA==/,
  )
  assert.match(display('![图](fig1.png)'), /待补图片/)
  assert.match(display('![图](https://site.example/测试(1).png)'), /测试\(1\).png/)
})
test('纯文本和旧模板都不能把标签或脚本插进文章', () => {
  const html = display(
    '<script>alert(1)</script>\n[标签](javascript:x)\n![图](data:text/html,abc)\n![x](file:///a.png)',
  )
  assert.doesNotMatch(html, /<script|<img|href=/i)
  assert.match(html, /&lt;script&gt;/)
  assert.doesNotThrow(() => display('a\0IMG\0 b'))
  const style = cleanStyle(
    JSON.parse(
      '{"__proto__":{"demo":1},"font":"constructor","accent":"test","h1Size":"25px","size":80,"gap":-42}',
    ),
  )
  assert.equal(style.demo, undefined)
  assert.deepEqual(style, { ...baseStyle, h1Size: 25 })
})
test('多行 LaTeX、行内公式与代码示例互不干扰', () => {
  const html = display('$$\n\\frac{x}{y}\n$$\n比例 $x/y$\n`$x$`\n```\n$$ x $$\n```')
  assert.equal((html.match(/data-math=/g) || []).length, 2)
  assert.doesNotMatch(html, /https?:/)
  assert.match(html, /\$\$ x \$\$/)
})
test('计数、文件名和无效实体转换', () => {
  assert.equal(wordCount('GIS 与 NDVI 0.7，海岸。'), 6)
  assert.equal(safeName('地图/NDVI:测试?'), '地图-NDVI-测试-')
  assert.equal(htmlToPlainText('&#99999999;'), '&#99999999;')
})
test('旧格式兼容纯文本、命名草稿、图片和手改预览，不回写旧键', () => {
  const keys = {
    geshifang_draft: '# 工作区',
    geshifang_draft_images: '["a"]',
    geshifang_draft_preview: '<p>特别说明</p>',
    geshifang_drafts: JSON.stringify({ 早期: '文字', 影像: { text: '图片', images: ['b'] } }),
  }
  const result = legacyDocuments({ getItem: (k) => keys[k] ?? null })
  assert.equal(result.length, 3)
  assert.equal(result[0].oldPreview, keys.geshifang_draft_preview)
  assert.equal(result[1].text, '文字')
  assert.deepEqual(result[2].images, ['b'])
  assert.notEqual(result[2].id, result[0].id)
})
test('五种提纲均包含单独的标题与替换提示', () => {
  assert.equal(Object.keys(outlines).length, 5)
  for (const outline of Object.values(outlines)) {
    const { title, body } = splitTitle(outline)
    assert.ok(title)
    assert.match(body, /〔/)
  }
  assert.match(display(outlines['GIS 教程']), /data-language="python"/)
})
