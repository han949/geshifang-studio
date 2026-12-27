import test from 'node:test'
import assert from 'node:assert/strict'
import {
  prepareMarkdown,
  imageResolver,
  localImagePath,
  isMarkdown,
  markdownChoices,
  droppedFiles,
  filePath,
} from '../src/markdownImport.js'

const item = (path) => ({ name: path.split('/').pop(), webkitRelativePath: path })
test('MD 文件名、Windows 的双扩展名和辅助文件', () => {
  for (const name of ['AI.md', 'AI.MD', '文章.markdown', '示例.MDOWN', '稿件.mkd', '文稿.md.txt'])
    assert.ok(isMarkdown({ name }))
  for (const name of ['AI.txt', 'AI.md.zip', 'AI.md.html']) assert.ok(!isMarkdown({ name }))
  const md = item('正文/index.md'),
    code = item('正文/代码块.md'),
    other = item('另一篇/index.md')
  assert.deepEqual(markdownChoices([item('说明.txt'), md, code]), [md])
  assert.deepEqual(markdownChoices([code]), [code])
  assert.deepEqual(markdownChoices([md, other]), [md, other])
})
test('AI 的外层 Markdown 围栏和 YAML 头不变成正文，内部示例和段落保留', () => {
  const inner = '## 范围\n\n```python\nprint(1)\n```\n\n结论。'
  const raw =
    '\uFEFF```markdown\r\n---\r\ntitle: "解读"\r\nauthor: 作者甲\r\ndescription: >-\r\n  研究区域\r\n  及结果\r\ntags:\r\n  - 影像\r\n---\r\n' +
    inner +
    '\n```\r\n'
  assert.deepEqual(prepareMarkdown(raw), {
    text: '# 解读\n\n' + inner,
    author: '作者甲',
    summary: '研究区域 及结果',
  })
  assert.deepEqual(
    prepareMarkdown("---\n标题：备选标题\n作者: '小白'\n摘要: 测试\n---\n~~~MD\n# 原标题\n\n正文\n~~~"),
    { text: '# 原标题\n\n正文', author: '小白', summary: '测试' },
  )
})
test('正文示例、无关分隔线和没有正文的元信息保持原样', () => {
  for (const input of [
    '```markdown\n# 例子\n```\n\n正文\n\n```sh\nls\n```',
    '```javascript\nx()\n```',
    '---\n作者的话\n---\n正文',
    '# 标题\n\n---\nauthor: 所有者\n---',
    '---\ntitle: 文稿\n---\n',
    '---\nabc: unknown\n---\n\n结语',
    '```markdown\n# 未结束',
    '    普通缩进\n\n  正文',
  ])
    assert.equal(prepareMarkdown(input).text, input)
})
test('文件夹内按原稿所在路径解析相对路径和同名图，忽略文外地址', () => {
  const first = item('稿件/A/图片/图 1.png'),
    second = item('稿件/B/图片/图 1.png'),
    single = item('稿件/shared.JPG')
  const resolve = imageResolver([first, second, single], item('稿件/A/index.md'))
  assert.equal(resolve('图片\\图%201.PNG?width=23'), first)
  assert.equal(resolve('<../B/图片/图 1.png>'), second)
  assert.equal(resolve('../shared.jpg#view'), single)
  assert.equal(resolve('shared.JPG'), null)
  assert.equal(resolve('../../../shared.jpg'), null)
  for (const path of [
    'https://host/shared.JPG',
    '//host/x',
    'data:image/png;base64,99',
    'pasted:0',
    'blob:1',
  ]) {
    assert.equal(localImagePath(path), '')
    assert.equal(resolve(path), null)
  }
})
test('后补图片时优先匹配路径，不靠顺序猜同名文件', () => {
  const a = item('配图/a/map.png'),
    b = item('配图/b/map.png'),
    c = item('配图/town.png')
  const resolve = imageResolver([a, b, c])
  assert.equal(resolve('map.png'), null)
  assert.equal(resolve('a/map.png'), a)
  assert.equal(resolve('配图/b/map.png'), b)
  assert.equal(resolve('assets/town.png'), c)
  assert.equal(resolve('no.png'), null)
})
test('文件夹拖入会读取整个目录的多批条目并保留层级', async () => {
  const file = (name) => ({ name, isFile: true, file: (resolve) => resolve({ name }) })
  const dir = (name, ...entries) => ({
    name,
    isDirectory: true,
    createReader: () => ({ readEntries: (done) => done(entries.shift() ?? []) }),
  })
  const root = dir('文章', [file('index.md'), file('其他.pdf')], [dir('子目录', [file('photo.jpg')])])
  const files = await droppedFiles({ files: [], items: [{ webkitGetAsEntry: () => root }] })
  assert.deepEqual(files.map(filePath), ['文章/index.md', '文章/子目录/photo.jpg'])
  assert.deepEqual(await droppedFiles({ files, items: [] }), files)
})
