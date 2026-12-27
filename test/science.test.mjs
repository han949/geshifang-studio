import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanStyle, withLayout } from '../src/model.js'
import { outlines, outlineLayouts } from '../src/outlines.js'
import { blocks, componentText } from '../src/components.js'
import {
  citeFigure,
  numbered,
  scanPhotos,
  rewritePhotos,
  stripFigureIds,
  photoMarkup,
} from '../src/layout.js'
import {
  lookupDOI,
  asRecord,
  referenceTarget,
  parseLibrary,
  selectedReferences,
  cleanReferences,
  citationMarkup,
  referenceText,
} from '../src/references.js'
import { formatLocally } from '../src/utils/localFormatter.js'
import { searchDesktop, handleZotero } from '../zotero.mjs'
test('五个新建提纲使用独立版式，升级与未知值保留旧排版', () => {
  assert.equal(new Set(Object.values(outlineLayouts)).size, 5)
  assert.equal(cleanStyle({ layout: 'unknown' }).layout, 'classic')
  assert.equal(cleanStyle().autoFigure, false)
  for (const key of Object.keys(outlines)) {
    const style = withLayout({ size: 17 }, outlineLayouts[key])
    assert.equal(style.layout, outlineLayouts[key])
    assert.equal(style.size, 17)
    assert.deepEqual(cleanStyle(style), style)
  }
})
test('12 种科研组件各有三种外观，可以保留选择的正文', () => {
  assert.equal(Object.keys(blocks).length, 12)
  for (const [key, [title]] of Object.entries(blocks)) {
    for (const v of ['bar', 'frame', 'line']) {
      const markup = componentText(key, v, title, '**原文**\n补充内容')
      assert.equal(markup, ':::' + key + '-' + v + ' ' + title + '\n**原文**\n补充内容\n:::')
    }
  }
  assert.throws(() => componentText('context', 'line', '', ':::paper\n原文\n:::'))
  assert.throws(() => componentText('context', 'line', '', ' '))
})
test('图号引用保持独立标记，改图注、改地址和移动原图不丢失', () => {
  const text = '![第一幅](aa.png)\n![第二幅](bb.png)\n见'
  const first = citeFigure(text, scanPhotos(text), 1, text.length)
  const photos = scanPhotos(first.text)
  const id = photos[1].id
  assert.match(id, /^[0-9a-f-]{12}$/)
  assert.equal(first.pos, first.text.length)
  assert.ok(first.text.endsWith('[图 2](#fig-' + id + ')'))
  assert.equal(stripFigureIds(first.text, photos), text + '[图 2](#fig-' + id + ')')
  const other = rewritePhotos(first.text, photos, (p) => photoMarkup('替换', p.src, '自绘'))
  assert.equal(scanPhotos(other)[1].id, id)
  const moved = photos[1].raw + '\n' + photos[0].raw
  const second = citeFigure(moved, scanPhotos(moved), 0, 0)
  assert.ok(second.text.startsWith('[图 1](#fig-' + id + ')'))
  assert.equal(second.text.match(/<!--fig:/g).length, 1)
  assert.throws(() => citeFigure(text, scanPhotos(text), 0, 4))
})
test('刊头、行内和围栏代码不占正文图号', () => {
  const source =
    ':::masthead-line 专栏\n![图片](banner.jpg)\n:::\n`![例](a)`\n~~~\n![例](b)\n~~~\n![图 8  海岸](b.jpg)'
  assert.deepEqual(numbered(scanPhotos(source)), ['图片', '图 1  海岸'])
})
const sample = {
  title: 'Synthetic',
  author: [
    { family: 'Chen', given: 'A' },
    { family: 'Li', given: 'B' },
  ],
  DOI: '10.1000/demo',
  issued: { 'date-parts': [[2025, 12]] },
  'container-title': 'Journal',
  volume: '1',
  issue: '2',
  page: '10–14',
}
test('CSL JSON 提取卷期页码，只保留书目白名单', () => {
  const records = parseLibrary(
    '\uFEFF' + JSON.stringify([{ ...sample, extra: 'private', abstract: 'private' }, { title: '' }]),
  )
  assert.equal(records.length, 1)
  assert.equal(
    referenceText(records[0]),
    'Chen A, Li B. Synthetic. Journal, 2025, 1(2), 10–14. https://doi.org/10.1000/demo',
  )
  assert.doesNotMatch(JSON.stringify(records), /private/)
  assert.throws(() => parseLibrary('['))
})
test('RIS 多记录与常用别名、非 DOI 文献', () => {
  const [a, b] = parseLibrary(
    'TY  - JOUR\r\nTI  - 甲\r\nAU  - Wang\r\nAU  - Li\r\nSP  - 4\r\nEP  - 9\r\nDO  - 10.1000/XY\r\nER  -\r\nTY  - BOOK\r\nT1  - 乙\r\nY1  - 2020/01/02/\r\nA1  - 张三\r\nER  -',
  )
  assert.equal(a.authors, 'Wang, Li')
  assert.equal(a.pages, '4–9')
  assert.equal(a.doi, '10.1000/xy')
  assert.equal(b.year, '2020')
  assert.equal(b.authors, '张三')
  const key = referenceTarget(b)
  assert.equal(referenceTarget(b, key), key)
  assert.equal(citationMarkup(b, key), '[张三，2020](' + key + ')')
})
test('优先 Crossref，未命中才尝试 DataCite，并核对返回 DOI', async (t) => {
  const seen = []
  const mock = t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.credentials, 'omit')
    seen.push(url)
    return Response.json(
      url.includes('crossref')
        ? { message: sample }
        : {
            data: {
              attributes: {
                titles: [{ title: 'Coast' }],
                publicationYear: 2022,
                doi: '10.1000/data',
                creators: [{ name: 'Team' }],
              },
            },
          },
    )
  })
  assert.equal((await lookupDOI('DOI: 10.1000/demo')).provider, 'Crossref')
  assert.equal(seen.length, 1)
  const fallback = await lookupDOI('https://doi.org/10.1000/DATA')
  assert.equal(fallback.provider, 'DataCite')
  assert.equal(fallback.record.authors, 'Team')
  assert.equal(fallback.record.title, 'Coast')
  assert.deepEqual(seen.slice(1), [
    'https://api.crossref.org/works/10.1000/data',
    'https://api.datacite.org/dois/10.1000/data',
  ])
  await assert.rejects(lookupDOI('not a doi'))
  await assert.rejects(lookupDOI('10.1000/unknown'))
  const counter = mock.mock.callCount()
  await assert.rejects(lookupDOI('10.1000/demo', AbortSignal.abort()))
  assert.equal(mock.mock.callCount(), counter)
})
test('编号按首次出现排序、去重，忽略代码和未使用条目，清理 HTML', () => {
  const a = 'https://doi.org/10.1000/demo',
    b = 'ref:demo',
    c = 'ref:unused'
  const refs = cleanReferences({
    [a]: asRecord(sample),
    [b]: { title: '<b>本地</b>', url: 'javascript:alert(1)' },
    [c]: { title: '私有条目' },
    'file:///test': { title: 'private' },
  })
  const text =
    '[乙](ref:demo) [甲](' +
    a +
    ') [甲](http://dx.doi.org/10.1000/Demo)\n`[丙](ref:unused)`\n~~~\n[丙](ref:unused)\n~~~'
  assert.deepEqual(Object.keys(selectedReferences({ text, references: refs })), [b, a])
  const html = formatLocally(text, ...Array(9), { references: refs, links: false })
  assert.match(html, /\[1\] 本地/)
  assert.equal(html.match(/data-paper=/g).length, 2)
  assert.doesNotMatch(html, /javascript:|私有条目/)
})
test('Zotero 仅请求本机 API，过滤附件、回收站和非书目字段', async () => {
  const items = await searchDesktop('样本&x=3', async (url, opts) => {
    assert.equal(url.origin, 'http://127.0.0.1:23119')
    assert.equal(url.searchParams.get('q'), '样本&x=3')
    assert.equal(opts.redirect, 'error')
    return Response.json([
      { data: { title: '附件', itemType: 'attachment' } },
      { data: { deleted: true, title: '回收站' } },
      {
        data: {
          title: '公开',
          key: 'private',
          abstractNote: 'private',
          creators: [{ creatorType: 'author', lastName: 'Zhou' }],
        },
      },
    ])
  })
  assert.equal(items.length, 1)
  assert.equal(items[0].authors, 'Zhou')
  assert.doesNotMatch(JSON.stringify(items), /private/)
  await assert.rejects(searchDesktop(' '))
})
test('Zotero 检索拒绝跨站请求和缺少自定义请求头的请求', async () => {
  for (const headers of [
    {},
    { 'x-geshifang': 'bibliography', 'sec-fetch-site': 'cross-site' },
    { 'x-geshifang': 'bibliography', origin: 'https://example.com' },
  ]) {
    assert.equal(
      await handleZotero({ method: 'GET', headers, url: '/api/zotero?q=demo' }, null, (_, status) => status),
      403,
    )
  }
})
