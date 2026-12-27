import test from 'node:test'
import assert from 'node:assert/strict'
import { scanPhotos, photoMarkup, rewritePhotos } from '../src/layout.js'
import { groupRange, splitGroups, numbered } from '../src/workbench.js'
import { normalizeDOI, canonicalLink } from '../src/doi.js'
import { formatLocally } from '../src/utils/localFormatter.js'
test('DOI 地址统一，普通网页保留参数', () => {
  for (const value of [
    '10.1000/XYZ',
    'doi: 10.1000/xyz',
    'https://DX.doi.org/10.1000/XYZ?utm_source=x',
    'http://doi.org/10.1000%2FXYZ#sec',
  ])
    assert.equal(normalizeDOI(value), '10.1000/xyz')
  assert.equal(canonicalLink('https://example.org/a?q=1'), 'https://example.org/a?q=1')
  assert.equal(normalizeDOI('https://notdoi.org/10.1000/Test'), '')
  assert.equal(
    (
      formatLocally('[1](https://dx.doi.org/10.1000/A) [2](https://doi.org/10.1000/a?x)').match(
        /data-reference /g,
      ) || []
    ).length,
    1,
  )
})
test('相同文件的图注、括号、来源和代码块', () => {
  const original =
    '![图 1 海岸](map(2).jpg "自绘")\n![图 1 内陆](map(2).jpg)\n```md\n![伪图](fig.png)\n```\n`![假图](map.jpg)`'
  const images = scanPhotos(original)
  assert.equal(images.length, 2)
  assert.equal(images[0].source, '自绘')
  assert.equal(images[0].src, 'map(2).jpg')
  assert.deepEqual(numbered(images), ['图 1  海岸', '图 2  内陆'])
  assert.equal(
    rewritePhotos(original, images, (p) => photoMarkup(p.caption, p.src, p.source)),
    original,
  )
})
for (const [mode, count] of [
  ['pair', 2],
  ['grid', 4],
  ['slide', 3],
  ['compare', 2],
])
  test(mode + ' 组图可恢复', () => {
    const source = Array.from({ length: count }, (_, i) => '![图](pasted:' + i + ')').join('\n')
    const grouped = groupRange(source, scanPhotos(source), mode)
    assert.equal(splitGroups(grouped), source)
  })
test('不允许跨段落组合或静默吞掉原文', () => {
  const s = '![图](a.jpg)\n有意义的文字\n![图](b.jpg)'
  assert.throws(() => groupRange(s, scanPhotos(s), 'pair'), /相邻/)
  assert.throws(() => groupRange(s, scanPhotos(s), 'grid'), /4/)
})
