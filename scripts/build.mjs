import { build, context } from 'esbuild'
import { cp, mkdir, writeFile, copyFile, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const watch = process.argv.includes('--watch')
const outdir = process.env.BUILD_DIR || 'dist'
await mkdir(outdir, { recursive: true })
await cp('public', outdir, { recursive: true })
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const index = await readFile('public/index.html', 'utf8')
await writeFile(join(outdir, 'index.html'), index.replaceAll('?v=VERSION', '?v=' + version))
const { licenses } = await import('./licenses.mjs')
await writeFile(join(outdir, 'licenses.txt'), licenses)
await copyFile('node_modules/mathjax/es5/tex-svg.js', join(outdir, 'math.js'))
await writeFile(join(outdir, '.nojekyll'), '')
const settings = {
  entryPoints: ['src/app.js', 'src/studio.css'],
  bundle: true,
  format: 'esm',
  splitting: true,
  outdir,
  target: ['chrome109', 'safari16.4', 'firefox116'],
  minify: !watch,
  sourcemap: watch,
  legalComments: 'linked',
  chunkNames: 'chunks/[name]-[hash]',
  logLevel: 'info',
}
if (watch) {
  const ctx = await context(settings)
  await ctx.watch()
  await import('../server.mjs')
} else {
  await build(settings)
}
