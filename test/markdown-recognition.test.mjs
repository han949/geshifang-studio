import assert from 'node:assert/strict'
import test from 'node:test'

import { formatLocally } from '../src/utils/localFormatter.js'
import {
  inspectMarkdownStructure,
  preprocessText,
  validateRenderedStructure,
} from '../src/utils/textProcessor.js'

const reportedMarkdown = `- Demo Requests（演示请求）
- SRS List（SRS 列表）
- Reprojection console（重投影控制台）
- WCS Request Builder（WCS 请求构建器）`

test('识别用户报告的 Markdown 无序列表', () => {
  const html = formatLocally(preprocessText(reportedMarkdown))

  assert.equal((html.match(/<ul\b/g) || []).length, 1)
  assert.equal((html.match(/<li\b/g) || []).length, 4)
  assert.match(html, /<li[^>]*>Demo Requests（演示请求）<\/li>/)
  assert.match(html, /<li[^>]*>WCS Request Builder（WCS 请求构建器）<\/li>/)
})

test('兼容网页和 Office 复制出的列表符号与空格', () => {
  const markdown = '-\u00a0不间断空格\n＋ 不是列表\n+ 加号列表\n– 短破折号\n－ 全角连字符\n• 项目符号'
  const html = formatLocally(markdown)

  assert.equal((html.match(/<li\b/g) || []).length, 5)
  assert.match(html, /<p[^>]*>＋ 不是列表<\/p>/)
})

test('检测 AI 输出丢失列表结构并允许本地结果通过', () => {
  const expected = inspectMarkdownStructure(reportedMarkdown)
  assert.deepEqual(expected, { unorderedItems: 4, orderedItems: 0, taskItems: 0 })

  const lost = validateRenderedStructure(reportedMarkdown, '<p>Demo Requests（演示请求）</p>')
  assert.equal(lost.valid, false)

  const localHtml = formatLocally(reportedMarkdown)
  assert.equal(validateRenderedStructure(reportedMarkdown, localHtml).valid, true)
})

test('结构检测忽略代码块里的伪列表', () => {
  const markdown = '```md\n- 这不是正文列表\n```\n\n- 这才是列表'
  assert.deepEqual(inspectMarkdownStructure(markdown), {
    unorderedItems: 1,
    orderedItems: 0,
    taskItems: 0,
  })
})

test('识别转义项目符号、Unicode 缩进和多组二级列表', () => {
  const markdown = `本章涵盖以下内容：
\\
\\- Java 方面的考量
\u00a0  - 使用受支持的 JRE
\u00a0  - 在 Java 17 上运行
\u00a0  - 在 Java 11 上运行
\\- 容器方面的考量
\u00a0  - 优化 JVM
\u00a0  - 使用较新的 Marlin 光栅化器
\u00a0  - 启用 CORS
\\- 配置方面的考量
\u00a0  - 一般性指导
\u00a0  - GeoServer 数据管理员指导
\u00a0  - GeoServer 管理员指导
\u00a0  - 系统管理员指导
\u00a0  - 应用服务器指导
\u00a0  - 安全与服务加固
\u00a0  - 会话管理
\\- 数据方面的考量
\u00a0  - 使用外部数据目录
\u00a0  - 使用空间数据库
\u00a0  - 选择性能最佳的栅格格式
\\- Linux 启动脚本
\u00a0  - Debian/Ubuntu
\u00a0  - Suse
\u00a0  - 在 Tomcat 中启动 GeoServer
\\- 其他考量
\u00a0  - 单独托管你的应用
\u00a0  - 为服务器设置代理
\u00a0  - 发布服务器的 capabilities 文档
\u00a0  - 集群化
\\- 故障排查
\u00a0  - 检查 WFS 请求
\u00a0  - 利用 GeoServer 自身的日志
\u00a0  - 记录服务请求
\u00a0  - 服务器状态 JVM 控制台
\u00a0  - 使用 JDK 工具获取栈转储和内存转储
\u00a0  - XStream
\\- 让集群节点在管理界面中可识别`

  const preprocessed = preprocessText(markdown)
  const html = formatLocally(preprocessed)

  assert.doesNotMatch(html, />\\<\/p>/)
  assert.equal((html.match(/<ul\b/g) || []).length, 8)
  assert.equal((html.match(/<li\b/g) || []).length, 37)
  assert.match(html, /Java 方面的考量<ul[\s\S]*使用受支持的 JRE/)
  assert.match(html, /<\/ul><\/li><li[^>]*>容器方面的考量<ul/)
  assert.match(html, /<\/ul><\/li><li[^>]*>让集群节点在管理界面中可识别<\/li>/)
  assert.deepEqual(inspectMarkdownStructure(preprocessed), {
    unorderedItems: 37,
    orderedItems: 0,
    taskItems: 0,
  })
})

test('围栏支持语言信息串、波浪线与长围栏，且不吞掉后续正文', () => {
  const md = '```c++\nint main() { return 0; }\n```\n\n# 后续标题\n\n正文段落'
  const html = formatLocally(preprocessText(md))

  assert.equal((html.match(/<pre\b/g) || []).length, 1)
  assert.match(html, /<h1[^>]*>后续标题<\/h1>/)
  assert.match(html, /正文段落/)
  assert.ok(!/正文段落[\s\S]*<\/code>/.test(html), '正文不应被并入代码块')
})

test('波浪线围栏与反引号围栏同样可用', () => {
  const html = formatLocally(preprocessText('~~~\ncode here\n~~~\n\n正文段落'))
  assert.equal((html.match(/<pre\b/g) || []).length, 1)
  assert.match(html, /正文段落/)
})

test('代码块长行折行而非横向溢出', () => {
  const html = formatLocally('```js\nconst url = "https://example.com/a/very/long/path/that/never/ends"\n```')
  assert.match(html, /white-space:pre-wrap/)
  assert.match(html, /overflow-wrap:anywhere/)
  assert.doesNotMatch(html, /overflow-x:auto/)
})

test('孤立管道符行按正文保留，不被静默丢弃', () => {
  const html = formatLocally('| 必须保留的文本 |')
  assert.match(html, /必须保留的文本/)
  assert.doesNotMatch(html, /<table/)
})

test('表体中的分隔线不会删除其前面的数据行', () => {
  const md = '| 列 |\n| --- |\n| 不能丢失的甲 |\n| --- |\n| 乙 |'
  const html = formatLocally(md)
  assert.match(html, /不能丢失的甲/)
  assert.match(html, /乙/)
})

test('单元格内的转义管道符不拆列', () => {
  const md = '| A\\|B | C |\n| --- | --- |\n| 1 | 2 |'
  const html = formatLocally(md)
  assert.equal((html.match(/<th\b/g) || []).length, 2)
  assert.match(html, /A\|B/)
})

test('4 空格缩进的列表项按列表处理，不误判为代码块', () => {
  const html = formatLocally('- 父项\n    - 子项甲\n    - 子项乙')
  assert.doesNotMatch(html, /<pre/)
  assert.equal((html.match(/<li\b/g) || []).length, 3)
})

test('表格外层带滚动容器，多列时设置最小宽度，少列时自适应', () => {
  const wide = formatLocally(
    '| 一 | 二 | 三 | 四 | 五 |\n| --- | --- | --- | --- | --- |\n| a | b | c | d | e |',
  )
  assert.match(wide, /data-gs-table-scroll/)
  assert.match(wide, /overflow-x:auto/)
  assert.match(wide, /min-width:450px/)

  const narrow = formatLocally('| 一 | 二 |\n| --- | --- |\n| a | b |')
  assert.match(narrow, /data-gs-table-scroll/)
  assert.doesNotMatch(narrow, /min-width:/)
})
