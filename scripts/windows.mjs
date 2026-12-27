import { mkdir, readFile, writeFile, mkdtemp, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync, strToU8 } from 'fflate'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const runtime = process.argv[2]
if (!runtime) throw new Error('请指定官方解压版 Node.js Windows x64 目录')
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const name = 'geshifang-studio-' + version + '-win-x64'
const output = '.release/' + name + '.zip'
await mkdir('.tmp', { recursive: true })
await mkdir('.release', { recursive: true })
const base = await mkdtemp('.tmp/site-')
process.env.BUILD_DIR = base
await import('./build.mjs')
const files = {}
const add = async (key, path) => (files[name + '/' + key] = await readFile(path))
const string = (key, text) => (files[name + '/' + key] = strToU8(text.replace(/\r?\n/g, '\r\n') + '\r\n'))
for (const root of ['server.mjs', 'zotero.mjs', 'src/references.js', 'src/doi.js', 'LICENSE'])
  await add(root, root)
for (const path of await readdir(base, { recursive: true, withFileTypes: true })) {
  if (!path.isFile() || path.name === '.nojekyll') continue
  const file = join(path.parentPath, path.name).replaceAll('\\', '/')
  if (!file.startsWith(base + '/')) throw new Error('构建目录不匹配')
  await add('dist/' + file.slice(base.length + 1), file)
}
await add('node.exe', join(runtime, 'node.exe'))
await add('Node-LICENSE.txt', join(runtime, 'LICENSE'))
string('package.json', JSON.stringify({ private: true, type: 'module', version }))
string(
  'Start.cmd',
  `@echo off
setlocal
cd /d "%~dp0"
set "PORT="
set "GS_OPEN=1"
"%~dp0node.exe" server.mjs
if errorlevel 1 pause`,
)
string(
  '使用说明.txt',
  `格式坊 Studio ${version} · Windows x64

完整解压后双击 Start.cmd 即可使用。若页面没有自动打开，请将控制台显示的本机网址复制到浏览器。
启动后请保留命令行窗口，关闭窗口即停止服务。建议使用 Chrome 或 Edge。
点「导入 MD」或按 Ctrl + O 选择原稿。带本地图片的文章可点「导入文件夹」，或在预览中补图。
点「复制到公众号」后，在公众号草稿正文中按 Ctrl + V。首行标题可从「发布检查」单独复制。
草稿按浏览器和网址保存。跨设备、端口或切换版本前，请导出图文包备份。
直接查找文献请先打开 Zotero 并在高级设置中允许本机 API。在编辑器中点「文献 → Zotero」。
也可离线导入 CSL JSON 或 RIS。点击 DOI 解析时会联网查询元数据。
请把排好的正文复制到公众号后台，检查图片、公式和链接后自行确认发布。
更多用法见 https://github.com/han949/geshifang-studio

包含来自 https://nodejs.org/ 的 Node.js，许可见 Node-LICENSE.txt。
其他前端依赖的许可见 dist/licenses.txt。`,
)
await writeFile(output, zipSync(files, { level: 5 }))
console.log(output, Object.keys(files).length, 'files, web root', base)
