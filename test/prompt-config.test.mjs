import assert from 'node:assert/strict'
import test from 'node:test'

import { systemPrompt, userPromptTemplate } from '../src/config/promptConfig.js'

// promptConfig.js 是一个大型模板字符串，内部反引号必须转义（写作 \`）。
// 一旦漏转义会提前终止模板字符串，导致浏览器端动态 import 抛 SyntaxError；
// 这个模块只在用户打开 AI 辅助时动态加载。
// 说明：本文件顶部的 import 若失败，整套测试即报错，本身即语法护栏。

test('systemPrompt 是可用的非空字符串', () => {
  assert.equal(typeof systemPrompt, 'string')
  assert.ok(systemPrompt.length > 300, 'systemPrompt 不应异常变短')
  assert.equal(typeof userPromptTemplate, 'string')
})

test('systemPrompt 覆盖关键排版规范章节', () => {
  for (const key of ['标题层级', '正文段落', '加粗规则', '斜体规则', '代码', '表格规则', '列表', '公式']) {
    assert.ok(systemPrompt.includes(key), `systemPrompt 应包含「${key}」章节`)
  }
})

test('systemPrompt 标题映射与本地解析器一致（# → 一级）', () => {
  assert.ok(systemPrompt.includes('# 开头'), '应说明 # → 一级标题')
  assert.ok(systemPrompt.includes('## 开头'), '应说明 ## → 二级标题')
})

test('AI 只整理原稿，公式与插图交由本地渲染', () => {
  assert.ok(systemPrompt.includes('Markdown'))
  assert.ok(systemPrompt.includes('不得改写'))
  assert.doesNotMatch(systemPrompt, /https?:|<img/i)
})
