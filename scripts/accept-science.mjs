import { strict as assert } from 'node:assert'
import { setTimeout as delay } from 'node:timers/promises'
export async function checkScience({ page, click, text, wait, waitText, edit, clipboard, file, logged }) {
  const fill = (id, value) => page.locator(id).fill(value)
  const end = async () => {
    await page.locator('.cm-content').focus()
    await page.keyboard.press('Control+End')
  }
  await click('#new')
  await wait('#empty')
  await edit('# 组件演示\n\n## 研究区\n\n正文内容')
  await waitText('#article', '正文内容')
  const designs = new Set()
  for (const key of ['classic', 'earth', 'science', 'steps', 'notes', 'tools']) {
    await page.selectOption('#articleLayout', key)
    await delay(200)
    designs.add(await page.locator('#article h2').getAttribute('style'))
    if (key === 'steps') assert.match(await text('#article h2'), /步骤 1/)
  }
  assert.equal(designs.size, 6)
  await page.selectOption('#articleLayout', 'steps')
  await edit(
    '# 校验长标题\n\n## 第一次配置一个 VeryLongTitleWithoutSpacesBeyondOneScreenForMobilePreview 的图层缓存\n\n打开[地图服务](https://example.org/maps)查看图层。',
  )
  await waitText('#article', '查看图层')
  await click('#phone')
  assert.ok(await page.locator('#article h2').evaluate((h) => h.scrollWidth <= h.clientWidth + 1))
  await click('#publish')
  assert.equal(await page.locator('#editSummary').getAttribute('placeholder'), '打开地图服务查看图层。')
  await click('#close')
  assert.equal(await text('#article sup'), '[1]')
  await click('#wide')
  logged('长标题换行和摘要去脚注，正文原有引用保留')
  await end()
  await click('#blocks')
  assert.equal(await page.locator('[data-block]').count(), 12)
  await click('[data-block="data"]')
  await click('[data-look="line"]')
  await fill('#block-body', '**来源** 公开演示数据')
  await click('#addBlock')
  await wait('[data-component=data][data-variant=line]')
  await click('#blocks')
  await click('#profile')
  await fill('#profile-account', '样例专栏')
  await fill('#profile-column', '从图读起')
  await fill('#profile-author', '示例作者')
  await fill('#profile-bio', '记录一些野外考察笔记。')
  await fill('#profile-posts', '[上一篇](https://mp.weixin.qq.com/s/demo)')
  await page.getByText('保存并插入', { exact: true }).click()
  await wait('[data-component=author]')
  await waitText('#article', '上一篇')
  await click('#blocks')
  await click('#profile')
  assert.equal(await page.inputValue('#profile-account'), '样例专栏')
  await page.getByText('保存并插入', { exact: true }).click()
  await wait('[data-component=masthead]')
  assert.equal(await page.locator('[data-component=author]').count(), 1)
  await click('#copy')
  await delay(260)
  const copied = (await clipboard())['text/html']
  assert.match(copied, /公开演示数据/)
  assert.doesNotMatch(copied, /:::|data-component/)
  logged('六种版式、组件多外观、公众号资料复用与正文复制')
  await edit('# 联动\n\n![近景](assets/mangrove.jpg)\n![远景](assets/mangrove.jpg)\n\n见')
  await waitText('#article', '远景')
  await end()
  await click('#gallery')
  await page.locator('.citeFigure').last().click()
  await waitText('#article a[href^="#fig-"]', '图 2')
  const id = (await page.locator('#article a').getAttribute('href')).slice(5)
  const link = '[图 2](#fig-' + id + ')'
  const target = '![远景](assets/mangrove.jpg)<!--fig:' + id + '-->'
  await edit('# 联动\n\n' + target + '\n![近景](assets/mangrove.jpg)\n\n见' + link)
  await waitText('#article a', '图 1')
  await waitText('#article [data-caption]', '图 1')
  await click('#copy')
  await delay(260)
  const figureCopy = await clipboard()
  assert.doesNotMatch(figureCopy['text/html'], /<!--fig:|#fig-/)
  assert.match(figureCopy['text/plain'], /见图 1/)
  const figures = await file('ZIP')
  await edit('![' + '近景](assets/mangrove.jpg)\n\n见' + link)
  await wait('#article [data-unresolved]')
  await click('#publish')
  await waitText('#checks', '图号引用失效')
  await click('#close')
  await page
    .locator('#files')
    .setInputFiles({ name: 'fig.zip', mimeType: 'application/zip', buffer: figures.content })
  await waitText('#article a', '图 1')
  await waitText('#article [data-caption]', '远景')
  logged('图号自动更新、删图提醒、复制与图文包重新导入')
  await edit('# 文献演示\n\n研究表明')
  await waitText('#article', '研究表明')
  await end()
  await page.route('https://api.crossref.org/works/**', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        message: {
          DOI: '10.1000/test-a',
          title: ['论文甲'],
          author: [{ family: '甲' }],
          issued: { 'date-parts': [[2024]] },
        },
      },
    }),
  )
  await click('#references')
  await fill('#query', 'https://doi.org/10.1000/test-A')
  await click('#lookup')
  await page.waitForFunction(() => document.querySelector('#ref-title')?.value === '论文甲')
  await click('#cite')
  await waitText('#article [data-paper]', '论文甲')
  await end()
  await click('#references')
  await click('#byImport')
  const entry = {
    DOI: '10.1000/test-b',
    title: '论文乙',
    author: [{ family: '乙' }],
    issued: { 'date-parts': [[2025]] },
  }
  await page.locator('#bibfile').setInputFiles({
    name: 'zotero.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify([entry, { title: '未引用文献' }])),
  })
  await fill('#query', '论文乙')
  await wait('.bib-result')
  await click('.bib-result')
  await click('#citeCard')
  await waitText('[data-component=paper]', '论文乙')
  await waitText('#article', '[2] 乙. 论文乙')
  await click('#references')
  await click('#byUsed')
  assert.equal(await page.locator('.bib-result').count(), 2)
  await click('#close')
  await click('#copy')
  await delay(240)
  assert.doesNotMatch((await clipboard())['text/html'], /:::|data-paper|未引用文献/)
  const bibA = '[甲](https://doi.org/10.1000/test-a)'
  const bibB = '[乙](https://doi.org/10.1000/test-b)'
  await edit(bibB + ' ' + bibA + ' ' + bibB)
  await waitText('#article [data-paper]', '[1] 乙. 论文乙')
  assert.equal(await page.locator('[data-paper]').count(), 2)
  assert.deepEqual(await page.locator('#article sup').allTextContents(), ['[1]', '[2]', '[1]'])
  await edit('保留' + bibB)
  await waitText('#article', '保留')
  assert.equal(await page.locator('[data-paper]').count(), 1)
  for (const type of ['Markdown', 'ZIP']) {
    const pack = await file(type)
    if (type === 'Markdown') {
      const metadata = decodeURIComponent(pack.content.toString())
      assert.doesNotMatch(metadata, /论文甲|未引用文献/)
    }
    await click('#new')
    await wait('#empty')
    await page
      .locator('#files')
      .setInputFiles({ name: pack.name, mimeType: 'application/octet-stream', buffer: pack.content })
    await waitText('#article [data-paper]', '[1] 乙. 论文乙')
  }
  await page.setViewportSize({ width: 375, height: 740 })
  for (const tool of ['blocks', 'references']) {
    await click('#' + tool)
    assert.ok(await page.locator('#modal').evaluate((n) => n.scrollWidth <= n.clientWidth + 1))
    await click('#close')
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  logged('DOI 接口模拟、CSL JSON、论文卡片、书目重排与删除、两种格式回导、窄屏弹窗')
}
