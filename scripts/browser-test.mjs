import { chromium } from 'playwright-core'
import { writeFile, mkdir, readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { strict as assert } from 'node:assert'
import { setTimeout as delay } from 'node:timers/promises'
process.env.PORT = '0'
delete process.env.DEEPSEEK_API_KEY
const { server } = await import('../server.mjs')
if (!server.listening) await new Promise((resolve) => server.once('listening', resolve))
const local = 'http://localhost:' + server.address().port + '/'
const url =
  process.argv[2] === 'offline'
    ? new URL(
        '../.release/geshifang-studio-' +
          JSON.parse(await readFile('package.json', 'utf8')).version +
          '.html',
        import.meta.url,
      ).href
    : process.argv[2] || local
await mkdir('.tmp', { recursive: true })
const browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', headless: true })
const errors = []
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  const logged = (s) => console.log('✓', s)
  const watch = (page) => {
    page.on('response', (r) => {
      if (r.status() >= 400) console.error('http', r.status(), r.url().slice(0, 160))
    })
    page.on('pageerror', (e) => {
      console.error(e.stack)
      errors.push(e.message)
    })
    page.on('console', (e) => {
      if (e.type() === 'error') {
        console.log('CONSOLE', e.text().slice(0, 160))
        errors.push(e.text().slice(0, 160))
      }
    })
    page.on('dialog', (d) => {
      console.log('dialog', d.type(), d.message().slice(0, 90))
      d.accept()
    })
  }
  watch(page)
  const click = (s) => page.locator(s).first().click()
  const text = (s) => page.locator(s).first().innerText()
  const wait = (s) => page.locator(s).first().waitFor()
  const waitText = async (selector, token) =>
    page.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [selector, token])
  const edit = async (md) => {
    await click('.cm-content')
    await page.keyboard.press('Control+a')
    await page.keyboard.insertText(md)
  }
  const clipboard = () =>
    page.evaluate(async () => {
      const [item] = await navigator.clipboard.read()
      const contents = {}
      for (const t of item.types)
        if (t.startsWith('text/')) contents[t] = await (await item.getType(t)).text()
      return contents
    })
  const file = async (label) => {
    await click('#export')
    const downloaded = page.waitForEvent('download', { timeout: 14000 })
    await page.locator('#menu button').filter({ hasText: label }).click()
    const item = await downloaded
    const content = await readFile(await item.path())
    return { name: item.suggestedFilename(), content }
  }
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await wait('#article img')
  await page
    .locator('#article img')
    .first()
    .evaluate((i) => i.decode())
  assert.match(await text('#headline'), /红树林/)
  await click('#publish')
  await wait('#checks')
  await page.screenshot({ path: '.tmp/publish.png' })
  await click('#copyTitle')
  assert.match((await clipboard())['text/plain'], /红树林的呼吸/)
  await click('#copyBody')
  await waitText('#toast', '正文已复制')
  const clip = await clipboard()
  assert.ok(clip['text/html'].includes('data:image/jpeg;base64,'))
  assert.ok(!clip['text/html'].includes('从太空看红树林的呼吸'))
  assert.ok(!clip['text/html'].includes('分钟阅读'))
  assert.ok(!clip['text/html'].includes('发布检查'))
  assert.match(clip['text/html'], /参考链接/)
  assert.match(clip['text/html'], /table/)
  await click('#close')
  logged('示例图、标题单独复制、正文与脚注')
  await click('#new')
  await wait('#empty')
  const input =
    '# GIS 测试\n\n**最新正文** 与 100 年，行内公式 $x^2$。\n\n## 1 结果\n\n$$ E = mc^2 $$\n\n```python\nimport os\nif True:\n    print("ok")\n```\n\n3. 三\n4. 四\n   - 子项\n\n| 地区 | 变化 |\n| --- | --- |\n| 东 | 0.3 |\n\n[甲](https://example.org/a(b)) [乙](https://example.org/a(b))'
  await edit(input)
  await wait('#article table')
  await wait('#article img[data-formula]')
  await page.waitForFunction(() => document.querySelectorAll('#article img[data-formula]').length === 2)
  await wait('#article pre span')
  await page.screenshot({ path: '.tmp/math.png' })
  assert.equal(await page.locator('#article [data-reference]').count(), 1)
  assert.match(await text('#article'), /https:\/\/example.org\/a\(b\)/)
  await click('[data-theme=forest]')
  await click('[data-step="1"]')
  await click('#phone')
  await waitText('#size', '17')
  await click('#copy')
  await delay(280)
  const got = await clipboard()
  assert.match(got['text/html'], /data:image\/png/)
  assert.match(got['text/html'], /17px/)
  assert.match(got['text/html'], /rgb\(8, 126, 100\)|#087e64/i)
  assert.ok(!got['text/html'].includes('class="'))
  assert.match(got['text/plain'], /三/)
  assert.ok(!got['text/plain'].includes('GIS 测试'))
  assert.match(got['text/plain'], /地区\t变化/)
  assert.match(got['text/plain'], /    print/)
  await click('#publish')
  await page.locator('#editTitle').fill('新标题 GIS')
  await page.locator('#editAuthor').fill('编辑测试')
  await page.locator('#editSummary').fill('手填摘要')
  await click('#editInclude')
  await click('#copySummary')
  assert.equal((await clipboard())['text/plain'], '手填摘要')
  await click('#close')
  await waitText('#article h1', '新标题 GIS')
  await page.keyboard.press('Control+s')
  await delay(620)
  await page.reload()
  await waitText('#article h1', '新标题 GIS')
  assert.equal(await text('#size'), '17 px')
  assert.equal(await page.locator('[data-theme=forest]').getAttribute('aria-pressed'), 'true')
  await click('#history')
  await wait('#modal .row')
  await click('#close')
  logged('代码、行内与独立公式、合并参考链接、标题回写、刷新恢复、版本历史')
  await click('#saveTemplate')
  await page.locator('#answer').fill('绿色模板')
  await page.keyboard.press('Enter')
  await waitText('#toast', '已保存到我的模板')
  await click('#reset')
  await click('#templates')
  await page.locator('#library button').filter({ hasText: '绿色模板' }).click()
  assert.equal(await text('#size'), '17 px')
  await click('#advanced')
  await page.locator('.css').fill('p { color:#112233; } body { display:none; }')
  await click('#modal .primary')
  await page.waitForFunction(() => document.querySelector('#article > p').style.color === 'rgb(17, 34, 51)')
  await click('#wide')
  await click('#reset')
  await edit('# 新标题\n\n上一版本')
  await waitText('#article', '上一版本')
  await edit('# 新标题\n\n刚刚输入的内容')
  await click('#copy')
  await delay(230)
  assert.match((await clipboard())['text/html'], /刚刚输入的内容/)
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.setData('text/plain', '编号\t位置\n1\t潮沟')
    document
      .querySelector('.cm-content')
      .dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await waitText('#article table', '潮沟')
  logged('模板、自定义样式、即时复制与表格粘贴')
  const photo = await readFile('public/assets/mangrove.jpg')
  await page.locator('#files').setInputFiles([
    {
      name: '遥感笔记.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# 图文包测试\n\n![潮沟](figs/潮沟.jpg)\n\n新的研究内容'),
    },
    { name: '潮沟.jpg', mimeType: 'image/jpeg', buffer: photo },
  ])
  await waitText('#headline', '图文包测试')
  await wait('#article img')
  await page.waitForFunction(() => document.querySelector('#article img').src.startsWith('data:'))
  await page.reload()
  await wait('#article img')
  const md = await file('Markdown')
  assert.match(md.content.toString(), /data:image\/jpeg;base64,/)
  const html = await file('HTML')
  assert.match(html.content.toString(), /新的研究内容/)
  const png = await file('长图')
  assert.equal(png.content.toString('hex', 0, 4), '89504e47')
  const zip = await file('ZIP')
  const pack = unzipSync(zip.content)
  assert.ok(strFromU8(pack['article.md']).includes('images/figure-01.jpeg'))
  assert.deepEqual(Buffer.from(pack['images/figure-01.jpeg']), photo)
  await click('#new')
  await wait('#empty')
  await page
    .locator('#files')
    .setInputFiles({ name: 'a.zip', mimeType: 'application/zip', buffer: zip.content })
  await waitText('#headline', '图文包测试')
  await wait('#article img')
  assert.ok((await page.locator('#article img').getAttribute('src')).startsWith('data:image/jpeg'))
  await click('#drafts')
  await page.locator('#modal .title-btn').filter({ hasText: '新标题' }).first().click()
  await waitText('#article', '刚刚输入的内容')
  logged('导入相对路径配图、切换草稿、Markdown、HTML、PNG 和 ZIP 回导')
  await page.setViewportSize({ width: 375, height: 770 })
  await click('[data-tab=viewer]')
  await wait('#paper')
  await click('[data-tab=styles]')
  await click('[data-theme=rose]')
  await click('[data-tab=editor]')
  await wait('.cm-content')
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  await click('#publish')
  await page.screenshot({ path: '.tmp/mobile-check.png' })
  await click('#close')

  logged('移动端布局切换')
  await page.setViewportSize({ width: 1366, height: 800 })
  await click('#outline')
  await page.locator('#menu button').filter({ hasText: '论文解读' }).click()
  await waitText('#article', '研究问题')
  await click('#publish')
  await waitText('#checks', '占位文字')
  await click('#close')
  await edit('# 试验\n\n![河道](fig1.jpg)\n\n$$\n\\frac{NIR - Red}{NIR + Red}\n$$')
  await wait('#article [data-missing-image]')
  await page.locator('#photo').setInputFiles({ name: 'fig1.jpg', mimeType: 'image/jpeg', buffer: photo })
  await wait('#article img[data-formula]')
  await wait('#article img:not([data-formula])')
  assert.equal(await page.locator('#article [data-missing-image]').count(), 0)
  assert.equal(await page.locator('#article img').count(), 2)
  await edit('在此引用')
  await page.keyboard.press('Control+a')
  await click('#link')
  await page.locator('#answer').fill('10.1000/test')
  await page.keyboard.press('Enter')
  await waitText('#article', 'https://doi.org/10.1000/test')
  await click('.cm-content')
  await page.keyboard.press('Control+a')
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.setData('text/plain', '研究进展 摘要文字')
    data.setData(
      'text/html',
      '<h1>研究进展</h1><p><strong>摘要文字</strong>和<em>方法</em></p><script>throw "bad"</script>',
    )
    document
      .querySelector('.cm-content')
      .dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await waitText('#headline', '研究进展')
  await waitText('#article strong', '摘要文字')
  assert.equal(await page.locator('#article script').count(), 0)
  logged('论文提纲、检查提醒、同名补图、多行公式、DOI、富文本粘贴')

  await page.setViewportSize({ width: 1440, height: 900 })
  await click('#new')
  await wait('#empty')
  await edit(
    '# 图文检查\n\n## 研究区\n\n见图 3，条件是 $x>0$。\n\n$$ E=mc^2 $$\n\n![图 1 变化](assets/mangrove.jpg)\n![图 1 海岸](assets/mangrove.jpg)\n\n## 结论\n\n[资料](https://doi.org/10.1000/Example) [别名](http://dx.doi.org/10.1000/example?utm_source=demo)',
  )
  await wait('[data-formula]')
  await click('#publish')
  await waitText('#checks', '图号重复')
  assert.match(await text('#checks'), /正文提到图 3/)
  await click('#close')
  assert.equal(await page.locator('[data-reference]').count(), 1)
  await click('#copy')
  await waitText('#toast', '正文已复制')
  const math = (await clipboard())['text/plain']
  assert.match(math, /\$x>0\$/)
  assert.match(math, /\$\$E=mc\^2\$\$/)
  await click('#jumpList')
  await page.locator('.toc-entry').filter({ hasText: '结论' }).click()
  await wait('.cm-activeLineGutter')
  assert.equal(await text('.cm-activeLineGutter'), '12')
  await click('#article h2')
  await page.waitForFunction(() => document.querySelector('.cm-activeLineGutter')?.textContent === '3')
  await click('#locate')
  await click('#gallery')
  await click('#renumber')
  await page.locator('[aria-label="来源与版权说明"]').first().fill('本人绘制')
  await page.locator('#photos [type=checkbox]').nth(0).check()
  await page.locator('#photos [type=checkbox]').nth(1).check()
  await page.selectOption('#layout', 'compare')
  await click('#group')
  await wait('[data-slider] input')
  await page.locator('[data-slider] input').fill('35')
  assert.match(await page.locator('[data-slider] img').last().getAttribute('style'), /35%/)
  await click('#copy')
  await delay(250)
  const pairClip = (await clipboard())['text/html']
  assert.doesNotMatch(pairClip, /<input|clip-path|:::compare|data-line/)
  assert.match(pairClip, /本人绘制/)
  assert.match(pairClip, /图 2/)
  const pairZip = await file('ZIP')
  await page
    .locator('#files')
    .setInputFiles({ name: 'group.zip', mimeType: 'application/zip', buffer: pairZip.content })
  await page.waitForFunction(
    () => document.querySelectorAll('[data-slider] img[data-photo="0"]').length === 2,
  )
  await waitText('#article', '本人绘制')
  await click('#gallery')
  await click('#ungroup')
  await page.locator('[data-slider]').waitFor({ state: 'detached' })
  await click('#gallery')
  await click('#bank')
  await wait('.asset')
  await click('.asset button')
  await page.waitForFunction(() => document.querySelectorAll('#article [data-figure]').length === 3)
  logged('大纲与双向定位、图号检查、DOI 合并、纯文本公式、交互对比与并排复制、素材复用')
  const fixtures = Array.from({ length: 8 }, (_, i) => ({
    name: 'img' + i + '.jpg',
    mimeType: 'image/jpeg',
    buffer: photo,
  }))
  const longText =
    '# 多图回归\n\n' +
    fixtures
      .map(
        (f, i) =>
          '## 章节 ' +
          i +
          '\n\n![观察](' +
          f.name +
          ')\n\n' +
          ('海岸植被与潮汐。'.repeat(12) + '\n\n').repeat(6),
      )
      .join('\n')
  await page
    .locator('#files')
    .setInputFiles([
      { name: 'long.md', mimeType: 'text/markdown', buffer: Buffer.from(longText) },
      ...fixtures,
    ])
  await waitText('#headline', '多图回归')
  await page.waitForFunction(() => document.querySelectorAll('#article img').length === 8)
  await page.evaluate(() => (window.originalPhoto = document.querySelector('#article img')))
  for (let i = 0; i < 4; i++) {
    await page.locator('.cm-content').focus()
    await page.keyboard.press('Control+End')
    await page.keyboard.insertText('追加文字' + i)
    await waitText('#article', '追加文字' + i)
    await page.evaluate(() => (document.querySelector('#toast').textContent = ''))
    await page.keyboard.press('Control+s')
    await waitText('#toast', '已保存当前版本')
  }
  const stats = await page.evaluate(async () => {
    const req = (r) =>
      new Promise((resolve, reject) => {
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject(r.error)
      })
    const db = await req(indexedDB.open('geshifang-studio:2'))
    const id = localStorage.getItem('geshifang-studio:2:current')
    const records = await req(db.transaction('snapshots').objectStore('snapshots').index('doc').getAll(id))
    const keys = new Set(records.flatMap((r) => r.doc.imageIds))
    const stored = await req(
      db
        .transaction('media')
        .objectStore('media')
        .get([...keys][0]),
    )
    db.close()
    return {
      kept: window.originalPhoto === document.querySelector('#article img'),
      num: records.length,
      unique: keys.size,
      images: records.map((x) => x.doc.imageIds.length),
      embedded: JSON.stringify(records).includes('data:image/'),
      asset: stored?.value?.startsWith('data:image/jpeg'),
    }
  })
  assert.deepEqual(stats, {
    kept: true,
    num: 4,
    unique: 1,
    images: [8, 8, 8, 8],
    embedded: false,
    asset: true,
  })
  await click('#history')
  await page.locator('#modal .row button').last().click()
  await page.waitForFunction(
    () =>
      document.querySelectorAll('#article img').length === 8 &&
      !document.querySelector('#article').textContent.includes('追加文字3'),
  )
  await click('#gallery')
  await page.locator('.photo-info button').nth(1).click()
  await page.waitForFunction(() => /压缩副本|较小/.test(document.querySelector('#toast').innerText))
  await click('#photoApply')
  await page.waitForFunction(() => document.querySelectorAll('#article img').length === 8)
  logged('八图长文节点复用、四次历史去重、恢复副本、压缩保护')
  const beforeDuplicate = await page.locator('#article img').evaluateAll((items) => items.map((i) => i.src))
  await click('#drafts')
  await page.locator('#modal .row').filter({ hasText: '当前 ·' }).getByText('副本', { exact: true }).click()
  await waitText('#headline', '多图回归 - 副本')
  assert.deepEqual(
    await page.locator('#article img').evaluateAll((items) => items.map((i) => i.src)),
    beforeDuplicate,
  )
  assert.equal(await page.locator('#article [data-missing-image]').count(), 0)
  logged('草稿箱原稿和新副本的所有本地图片内容一致')

  const { checkScience } = await import('./accept-science.mjs')
  await checkScience({ page, click, text, wait, waitText, edit, clipboard, file, logged })
  const { checkMarkdownImport } = await import('./accept-import.mjs')
  await checkMarkdownImport({ page, click, wait, waitText, clipboard, logged })
  const old = await browser.newContext()
  const oldPage = await old.newPage()
  watch(oldPage)
  await oldPage.addInitScript(() => {
    localStorage.setItem('geshifang_draft', '# 旧版文章\n\n原来的句子')
    localStorage.setItem('geshifang_drafts', JSON.stringify({ 旧草稿: '另一篇旧稿' }))
    localStorage.setItem('geshifang_draft_preview', '<p>修改过的内容</p>')
    localStorage.setItem('gs_templates', JSON.stringify({ 老模板: { indent: true, h1Size: '24px' } }))
  })
  await oldPage.goto(url)
  await oldPage.locator('#headline').waitFor({ timeout: 6000 })
  assert.equal(await oldPage.locator('#headline').innerText(), '旧版文章')
  await oldPage.locator('#drafts').click()
  await oldPage.locator('#modal .title-btn').filter({ hasText: '旧草稿' }).waitFor({ timeout: 6500 })
  assert.match(await oldPage.locator('#modal').innerText(), /旧草稿/)
  await oldPage.locator('#close').click()
  await oldPage.locator('#history').click()
  await oldPage.locator('#modal button').filter({ hasText: '提取旧版手改预览' }).click()
  await oldPage.waitForFunction(
    () => document.querySelector('#article').textContent.includes('修改过的内容'),
    null,
    { timeout: 6000 },
  )
  assert.equal(
    await oldPage.evaluate(() => localStorage.getItem('geshifang_draft')),
    '# 旧版文章\n\n原来的句子',
  )
  await oldPage.locator('#templates').click()
  await oldPage.locator('#library button').filter({ hasText: '老模板' }).click()
  assert.equal(await oldPage.locator('[data-setting=indent]').isChecked(), true)
  await old.close()
  logged('独立环境验证旧工作区、命名草稿、旧模板、旧手改预览提取')

  const v2 = await browser.newContext()
  const migrated = await v2.newPage()
  watch(migrated)
  const { newDocument } = await import('../src/model.js')
  const seed = newDocument('# 原有稿件\n\n![原图](pasted:0)', {
    images: ['data:image/jpeg;base64,' + photo.toString('base64')],
  })
  await migrated.addInitScript((doc) => {
    const start = indexedDB.open('geshifang-studio:2', 1)
    start.onupgradeneeded = () => {
      const db = start.result
      db.createObjectStore('articles', { keyPath: 'id' }).put(doc)
      db.createObjectStore('styles', { keyPath: 'id' })
      const snapshots = db.createObjectStore('snapshots', { keyPath: 'id' })
      snapshots.createIndex('doc', 'docId')
      snapshots.put({
        id: 'seed',
        docId: doc.id,
        updated: 2,
        doc: { ...doc, text: '# 历史副本\n\n![原图](pasted:0)', updated: 2 },
      })
    }
    start.onsuccess = () => start.result.close()
  }, seed)
  await migrated.goto(url)
  await migrated.locator('#article img').waitFor({ timeout: 7000 })
  assert.equal(await migrated.locator('#headline').textContent(), '原有稿件')
  await migrated.click('#history')
  await migrated.locator('#modal .row button').first().click()
  await migrated.waitForFunction(() => document.querySelector('#headline')?.innerText === '历史副本', null, {
    timeout: 5000,
  })
  assert.equal(await migrated.locator('#article img').getAttribute('src'), seed.images[0])
  await v2.close()
  logged('从 2.0 数据库迁移草稿和历史，还原图片原始字节')
  if (!process.argv[2]) {
    for (const path of ['server.mjs', 'package.json', '.git/config', 'src/app.js', '%'])
      assert.equal((await fetch(local + path)).status, 404)
    assert.deepEqual(await (await fetch(local + 'api/status')).json(), { aiEnabled: false })
    assert.equal(
      (
        await fetch(local + 'api/chat', {
          method: 'POST',
          headers: { Origin: 'https://example.com', 'Content-Type': 'application/json' },
          body: '{}',
        })
      ).status,
      403,
    )
    logged('本地服务仅提供构建产物，代理默认关闭')
  }
  assert.deepEqual(errors, [])
} catch (e) {
  const page = browser.contexts()[0]?.pages()[0]
  if (page) {
    await page.screenshot({ path: '.tmp/fail.png' })
    console.log(
      '状态',
      await page.locator('#status').textContent(),
      await page.locator('#toast').textContent(),
    )
  }
  throw e
} finally {
  await browser.close()
  server.close()
}
