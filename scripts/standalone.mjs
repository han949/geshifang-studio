import { build } from 'esbuild'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { licenses } from './licenses.mjs'

const b64 = async (f) => (await readFile('dist/' + f)).toString('base64')
const result = await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  supported: { 'top-level-await': false },
  write: false,
  legalComments: 'inline',
  target: ['chrome109', 'safari16.4', 'firefox116'],
})
const code = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
const cspHash = createHash('sha256').update(code).digest('base64')
const mark = 'data:image/svg+xml;base64,' + (await b64('mark.svg'))
const css = await readFile('dist/studio.css', 'utf8')
const demo = await b64('assets/mangrove.jpg')
const math = await b64('math.js')
const index = (await readFile('dist/index.html', 'utf8'))
  .replace(/\?v=[\d.]+(?=">)/g, '')
  .replace("default-src 'self';", `default-src 'self';script-src 'sha256-${cspHash}' blob:;`)
  .replace("connect-src 'self';", "connect-src 'self' data:;")
  .replaceAll('./mark.svg', mark)
  .replace('<link rel="stylesheet" href="./studio.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="./app.js"></script>', '')
  .replace(
    '</body>',
    () => `<script type="text/plain" id="bundled-photo">${demo}</script>
    <script type="text/plain" id="bundled-math">${math}</script>
    <script type="text/plain" id="licenses">${licenses.replace(/<\/script/gi, '<\\/script')}</script>
    <script>${code}</script></body>`,
  )
await mkdir('.release', { recursive: true })
const version = JSON.parse(await readFile('package.json', 'utf8')).version
const out = '.release/geshifang-studio-' + version + '.html'
await writeFile(out, index)
console.log(out, Buffer.byteLength(index), 'bytes')
