import assert from 'node:assert/strict'
import test from 'node:test'

import { formatLocally } from '../src/utils/localFormatter.js'

/* ===== 行内语法：斜体 / 下划线粗体 ===== */

test('斜体 *文字* 渲染为 em', () => {
  const html = formatLocally('这是 *斜体* 文字')
  assert.match(html, /<em style="font-style:italic;">斜体<\/em>/)
  assert.doesNotMatch(html, /\*斜体\*/)
})

test('斜体 _文字_ 渲染为 em', () => {
  const html = formatLocally('这是 _斜体_ 文字')
  assert.match(html, /<em style="font-style:italic;">斜体<\/em>/)
})

test('下划线粗体 __文字__ 渲染为 strong', () => {
  const html = formatLocally('这是 __粗体__ 文字')
  assert.match(html, /<strong style="font-weight:700; color:#1A3C6D;">粗体<\/strong>/)
  assert.doesNotMatch(html, /__粗体__/)
})

test('双星号粗体优先于单星号斜体', () => {
  const html = formatLocally('**粗** 与 *斜*')
  assert.match(html, /<strong style="font-weight:700; color:#1A3C6D;">粗<\/strong>/)
  assert.match(html, /<em style="font-style:italic;">斜<\/em>/)
})

test('snake_case 标识符不被误判为斜体', () => {
  const html = formatLocally('变量 my_var_name 保持原样')
  assert.doesNotMatch(html, /<em/)
  assert.match(html, /my_var_name/)
})

test('代码块内的星号与下划线不被解析', () => {
  const html = formatLocally('```\n**not bold**\n*x*\n```')
  assert.doesNotMatch(html, /<strong|<em/)
  assert.match(html, /\*\*not bold\*\*/)
})

/* ===== 行内代码反引号数量成对匹配 ===== */

test('双反引号行内代码不残留多余反引号', () => {
  const html = formatLocally('`a` 和 ``b``')
  const codes = html.match(/<code[^>]*>([^<]*)<\/code>/g) || []
  assert.equal(codes.length, 2)
  assert.match(codes[0], />a</)
  assert.match(codes[1], />b</)
  assert.doesNotMatch(html, /`<code/)
})

/* ===== 有序列表起始序号 ===== */

test('有序列表保留起始序号', () => {
  const html = formatLocally('3. 第三\n4. 第四')
  assert.match(html, /<ol start="3"/)
})

test('从 1 开始的有序列表不输出 start', () => {
  const html = formatLocally('1. 第一\n2. 第二')
  assert.doesNotMatch(html, /<ol start=/)
})

test('列表样式不再出现重复 margin 声明', () => {
  const html = formatLocally('- 一\n- 二')
  const ulTag = html.match(/<ul[^>]*style="([^"]*)"/)[1]
  assert.equal((ulTag.match(/margin:/g) || []).length, 1)
})

/* ===== 表头文字色自适应 ===== */

test('深色表头使用白字', () => {
  const html = formatLocally('| A | B |\n| --- | --- |\n| 1 | 2 |', '#1A3C6D')
  assert.match(html, /<th style="background:#1A3C6D; color:#FFFFFF;/)
})

test('浅色表头自动改用深色文字，保证可读', () => {
  const html = formatLocally('| A | B |\n| --- | --- |\n| 1 | 2 |', '#FFF8E1')
  assert.match(html, /<th style="background:#FFF8E1; color:#1A1A1A;/)
  assert.doesNotMatch(html, /color:#FFFFFF/)
})

test('浅色表头的分隔线改用深色，避免不可见', () => {
  const html = formatLocally('| A | B |\n| --- | --- |\n| 1 | 2 |', '#FFF8E1')
  assert.match(html, /border-right:1px solid rgba\(0,0,0,0\.12\)/)
})

test('非法表头色值回退为白字', () => {
  const html = formatLocally('| A | B |\n| --- | --- |\n| 1 | 2 |', 'not-a-color')
  assert.match(html, /color:#FFFFFF/)
})

/* ===== 块级公式 ===== */

test('独立成行的 $公式$ 交给本地排版，不发出网络请求', () => {
  const html = formatLocally('$$ E = mc^2 $$')
  assert.match(html, /data-math="E = mc\^2"/)
  assert.doesNotMatch(html, /https?:/)
  assert.match(html, /text-align:center/)
})

test('行内出现的 $$ 不当作公式处理', () => {
  const html = formatLocally('质能方程 $$ E=mc^2 $$ 很重要')
  assert.doesNotMatch(html, /data-math/)
  assert.match(html, /\$\$ E=mc\^2 \$\$/)
})

/* ===== 标题层级映射 ===== */

test('标题层级映射遵循标准 Markdown（#→H1 … ####→H4）', () => {
  const map = { '# A': 'h1', '## A': 'h2', '### A': 'h3', '#### A': 'h4', '##### A': 'h4', '###### A': 'h4' }
  for (const [md, tag] of Object.entries(map)) {
    assert.match(formatLocally(md), new RegExp(`<${tag}[ >]`), `${md} 应为 ${tag}`)
  }
})

test('# 与 ## 不再撞级，可形成完整层次', () => {
  const html = formatLocally('# 一级\n\n## 二级\n\n### 三级')
  assert.match(html, /<h1[^>]*>一级<\/h1>/)
  assert.match(html, /<h2[^>]*>二级<\/h2>/)
  assert.match(html, /<h3[^>]*>三级<\/h3>/)
})

test('【标题】无尾随文字也能识别为 H3', () => {
  const html = formatLocally('【小标题】')
  assert.match(html, /<h3[^>]*>小标题<\/h3>/)
})

test('【标题】正文保留完整文字不丢字', () => {
  const html = formatLocally('【小标题】正文内容')
  assert.match(html, /<h3[^>]*>小标题 正文内容<\/h3>/)
})

test('中文/阿拉伯数字章节序号均识别为 H1', () => {
  assert.match(formatLocally('第三章 概述'), /<h1[^>]*>概述<\/h1>/)
  assert.match(formatLocally('第3章 概述'), /<h1[^>]*>概述<\/h1>/)
})

/* ===== 低对比度色值修正 ===== */

test('行内代码使用达标的深红字', () => {
  const html = formatLocally('这是 `代码` 示例')
  assert.match(html, /color:#C53030/)
})

test('脚注与图片说明使用达标的灰色', () => {
  const html = formatLocally('参考 [链接](https://example.com)\n\n![说明](https://example.com/a.png)')
  assert.match(html, /font-size:12px; color:#767676/)
  assert.match(html, /font-size:13px;color:#767676/)
})
