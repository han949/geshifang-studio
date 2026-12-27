import { strict as assert } from 'node:assert'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

export async function checkMarkdownImport({ page, click, wait, waitText, clipboard, logged }) {
  const choose = async (target, files) => {
    const picker = page.waitForEvent('filechooser')
    if (target === 'shortcut') await page.keyboard.press('Control+o')
    else await click(target)
    const fileChooser = await picker
    if (target === '#import' || target === 'shortcut') {
      assert.match(await fileChooser.element().getAttribute('accept'), /\.md,/)
      assert.equal(fileChooser.isMultiple(), false)
    }
    await fileChooser.setFiles(files)
  }
  const source = (name, text) => ({ name, mimeType: 'text/markdown', buffer: Buffer.from(text) })
  const wrap = source(
    'AI 提供的文章.md',
    '```markdown\n---\ntitle: 标题单独复制\nauthor: 测试作者\nsummary: 测试摘要\n---\n\n## 海岸植被\n\n**图像分类**结果。\n\n```python\nprint(123)\n```\n```',
  )
  await page.selectOption('#articleLayout', 'classic')
  const include = page.locator('[data-setting=includeTitle]')
  if (await include.isChecked()) await include.click()
  await choose('#import', wrap)
  await waitText('#headline', '标题单独复制')
  await waitText('#article h2', '海岸植被')
  await waitText('#article pre', '123')
  await click('#publish')
  await wait('#editSummary')
  assert.equal(await page.inputValue('#editSummary'), '测试摘要')
  assert.equal(await page.inputValue('#editAuthor'), '测试作者')
  await click('#close')
  await click('#copy')
  await waitText('#toast', '正文已复制')
  const rich = (await clipboard())['text/html']
  assert.match(rich, /<h2[^>]*style=/)
  assert.match(rich, /图像分类/)
  assert.doesNotMatch(rich, /标题单独复制|测试摘要|```markdown|\*\*图像分类\*\*/)
  const paste = await page.context().newPage()
  try {
    await paste.setContent('<div contenteditable="true" id="body"></div>')
    await paste.click('#body')
    await paste.keyboard.press('Control+v')
    await paste.waitForSelector('#body h2', { timeout: 3000 })
    assert.match(await paste.innerText('#body'), /海岸植被/)
    assert.equal(await paste.locator('pre').count(), 1)
    assert.ok((await paste.locator('#body [style]').count()) > 1)
  } finally {
    await paste.close()
    await page.bringToFront()
  }
  logged('顶栏导入 MD、AI 围栏、作者和摘要、复制后普通粘贴保留富文本和代码')
  const directory = resolve(await mkdtemp('.tmp/md-import-'))
  const photo = await readFile('public/assets/mangrove.jpg')
  const imageDir = join(directory, '图片')
  await mkdir(imageDir)
  await writeFile(join(imageDir, '图 1.jpg'), photo)
  await writeFile(join(directory, '图 1.jpg'), 'not the referenced image')
  await writeFile(join(directory, '说明.txt'), '说明')
  await writeFile(join(directory, '代码块.md'), '# 辅助代码')
  const mdPath = join(directory, 'index.md')
  const body = '# 带图文章\n\n![测量点](图片/图%201.jpg)\n\n完成。'
  await writeFile(mdPath, body)
  await page.locator('.cm-content').focus()
  await choose('shortcut', mdPath)
  await waitText('#headline', '带图文章')
  await wait('#missingNotice')
  await page.locator('.cm-content').focus()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('编辑保留')
  await waitText('#article', '编辑保留')
  await choose('#supplement', imageDir)
  await page.locator('#missingNotice').waitFor({ state: 'hidden' })
  await waitText('#article', '编辑保留')
  const loaded = () => page.waitForFunction(() => document.querySelector('#article img')?.naturalWidth > 0)
  await loaded()
  await click('#new')
  await wait('#empty')
  await choose('#folder', directory)
  await waitText('#headline', '带图文章')
  await loaded()
  assert.equal(await page.locator('#article img').count(), 1)
  assert.equal(await page.isVisible('#missingNotice'), false)
  assert.equal(await readFile(mdPath, 'utf8'), body)
  await writeFile(join(directory, '第二篇.md'), '# 第二篇\n\n这是选中的稿件')
  await choose('#folder', directory)
  await waitText('#dialog-title', '选择 Markdown 正文')
  await page.fill('#modal input', '第二篇')
  assert.equal(await page.locator('.manuscript').count(), 1)
  await click('#modal .manuscript')
  await waitText('#headline', '第二篇')
  await waitText('#article', '这是选中的稿件')
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(new File(['# 拖入原稿\n\n普通正文'], '文稿.MD', { type: 'text/markdown' }))
    document.body.dispatchEvent(
      new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
    )
  })
  await waitText('#headline', '拖入原稿')
  logged('Ctrl+O、文件夹补图保留编辑、同名图和辅助文件、搜索多篇原稿、直接拖入')
  for (const width of [1440, 1161, 1024, 931, 930, 851, 801, 768, 510, 425, 390, 375, 360, 345, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await delay(35)
    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll('#top,#editor .bar,#viewer .bar')]
        .filter((n) => n.scrollWidth > n.clientWidth + 1)
        .map((n) => [n.id || n.parentElement.id, n.scrollWidth, n.clientWidth]),
    )
    assert.deepEqual(overflow, [], '工具栏宽度 ' + width + ' ' + JSON.stringify(overflow))
    assert.ok(await page.isVisible('#import'))
    assert.ok(await page.isVisible('#copy'))
  }
  await choose('#import', source('移动端.MARKDOWN', '# 移动端\n\n预览可见'))
  await waitText('#article', '预览可见')
  assert.ok(await page.isVisible('#article'))
  await page.setViewportSize({ width: 1440, height: 900 })
  logged('320 到 1440 像素的导入入口和复制按钮，窄屏导入自动预览')
  const temporary = await page.context().newPage()
  try {
    await temporary.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }))
    await temporary.goto(page.url())
    await temporary.locator('#status').filter({ hasText: '临时排版' }).waitFor({ timeout: 7000 })
    await temporary.locator('#mdFile').setInputFiles(wrap)
    await temporary.locator('#headline').filter({ hasText: '标题单独复制' }).waitFor({ timeout: 7000 })
    await temporary.click('#copy')
    await temporary.locator('#toast').filter({ hasText: '正文已复制' }).waitFor({ timeout: 4000 })
    const pasted = await temporary.evaluate(async () => await navigator.clipboard.readText())
    assert.match(pasted, /图像分类/)
    await temporary.click('#drafts')
    assert.match(await temporary.innerText('#modal'), /临时草稿/)
  } finally {
    await temporary.close()
    await page.bringToFront()
  }
  logged('浏览器禁用本地数据库时允许临时导入、排版、复制并提示备份')
}
