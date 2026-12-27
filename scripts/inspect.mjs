import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
process.env.PORT = '0'
const { server } = await import('../server.mjs')
if (!server.listening) await new Promise((resolve) => server.once('listening', resolve))
await mkdir('.tmp', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    deviceScaleFactor: 1.5,
  })
  page.on('pageerror', (e) => console.log('PAGE', e.stack))
  page.on('console', (e) => console.log('console', e.type(), e.text().slice(0, 250)))
  page.on('requestfailed', (r) => console.log('fail', r.url().slice(0, 100)))
  await page.goto(process.argv[2] || 'http://localhost:' + server.address().port + '/')
  await page.waitForTimeout(700)
  console.log(
    await page
      .locator('body')
      .innerText()
      .then((t) => t.slice(0, 300)),
  )
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [390, 844],
    [1024, 768],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(220)
    console.log(
      width,
      await page.evaluate(() =>
        [...document.querySelectorAll('#top,.tools,#styles,#canvas,.cm-scroller,#paper')].map((el) => [
          el.id || el.className,
          el.clientWidth,
          el.scrollWidth,
        ]),
      ),
    )
    const screenshot = await page.screenshot({ path: '.tmp/screen-' + width + '.png' })
    if (width === 1440 && !process.argv[2]) {
      await sharp(screenshot).webp({ quality: 91 }).toFile('docs/studio.webp')
      await page.click('#publish')
      await page.waitForTimeout(200)
      await sharp(await page.locator('#dialog').screenshot())
        .webp({ quality: 92 })
        .toFile('docs/check.webp')
      await page.click('#close')
    }
  }
} finally {
  await browser.close()
  server.close()
}
