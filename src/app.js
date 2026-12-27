import { $, all, on, icon, el, action, initUI, toast, protect, menu, modal, closeModal } from './ui.js'
import { newDocument, cleanStyle, withLayout, setTitle, articleTitle, safeName } from './model.js'
import {
  openStudio,
  isTemporary,
  useTemporaryDrafts,
  hydrateDocument,
  demo,
  localGet,
  localSet,
  drafts,
  getDraft,
  saveDraft,
  snapshots,
  removeDraft,
  snapshot,
  listTitle,
} from './store.js'
import { bindImports, showMissingImages } from './importUI.js'
import { setupEditor, syncScroll } from './editor.js'
import { setupStyle } from './settings.js'
import { render, ready, review } from './render.js'
import {
  copyArticle,
  copyClipboard,
  exportFile,
  portableMd,
  pasteHTML,
  loadFiles,
  attachPictures,
  readImage,
  download,
  resolveLocalName,
} from './files.js'

import { scanPhotos, photoMarkup, rewritePhotos, updateSlider } from './layout.js'
import { writingTools } from './workbench.js'
import { outlines, outlineLayouts } from './outlines.js'
import { openLibrary } from './library.js'
import { openComponents } from './components.js'

initUI()
let doc,
  renderTimer,
  saveTimer,
  dirty = false,
  sync = localGet('sync', 'true') === 'true'
let rendered = false,
  lastSaved = 0,
  lastSnapshot = 0
function status(label, warning = false) {
  if (isTemporary()) {
    label = '临时排版，请导出'
    warning = true
  }
  $('status').replaceChildren(icon(warning ? 'CloudOff' : 'CloudCheck'), document.createTextNode(label))
  $('status').classList.toggle('error', warning)
}
async function save(quiet = false) {
  clearTimeout(saveTimer)
  if (!dirty) return true
  const current = doc,
    stamp = current.updated
  try {
    await saveDraft(current)
    if (doc === current && doc.updated === stamp) {
      dirty = false
      lastSaved = stamp
      status('已保存到本地')
    }
    return true
  } catch {
    status('未保存，请导出', true)
    if (!quiet) toast('本地存储不可用或空间不足，请导出图文包备份', true)
    return false
  }
}
function redraw() {
  clearTimeout(renderTimer)
  rendered = false
  try {
    render(doc)
    showMissingImages()
    workbench.refresh()
    rendered = true
  } catch (err) {
    console.error(err)
    toast('排版失败，请检查原文', true)
  }
}
function change(fields, redrawNeeded = true) {
  Object.assign(doc, fields)
  doc.updated = Math.max(Date.now(), doc.updated + 1)
  dirty = true
  status('保存中…')
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => save(true), 360)
  if (redrawNeeded) {
    rendered = false
    clearTimeout(renderTimer)
    renderTimer = setTimeout(redraw, 90)
  }
}
async function fresh() {
  if (!rendered) redraw()
  if (!rendered) throw new Error('预览未更新，暂时不能复制，请检查原文')
  return ready()
}
function checkpoint() {
  return snapshot(doc).then(() => (lastSnapshot = Date.now()))
}
async function saveVersion() {
  if (isTemporary()) return toast('浏览器存储不可用，请导出备份', true)
  if (!(await save())) return
  await checkpoint()
  toast('已保存当前版本')
}
const editor = setupEditor({
  change: (text) => change({ text }),
  files: (selected) => handleFiles(selected),
  pasteHTML,
  ai: assist,
})
const refresh = setupStyle(
  () => doc.style,
  (style) => change({ style }),
)
function show(next) {
  doc = next
  doc.style = cleanStyle(doc.style)
  dirty = false
  lastSaved = doc.updated
  lastSnapshot = Date.now()
  if (!isTemporary()) localSet('current', doc.id)
  editor.load(doc.text)
  $('canvas').scrollTop = 0
  refresh()
  redraw()
  status('已保存到本地')
}
async function switchTo(next, create = false) {
  if (!(await save())) return
  if (doc.text.trim()) await checkpoint()
  if (create) await saveDraft(next)
  closeModal()
  show(next)
  setPane('editor')
  if (!doc.text) editor.focus()
  return true
}
function startBlank() {
  if (!doc.text.trim() && !doc.name && !doc.images.length) {
    setPane('editor')
    editor.focus()
    return
  }
  return switchTo(newDocument('', { style: doc.style }), true)
}
async function showDrafts() {
  if (!(await save())) return
  const records = await drafts()
  const area = modal('草稿箱')
  const actions = el('div', 'actions')
  actions.style.marginTop = '0'
  actions.append(
    action(
      'Plus',
      '新建文章',
      () => {
        closeModal()
        return startBlank()
      },
      'primary',
    ),
    action('FileUp', '导入', () => $('files').click(), 'outline'),
    action('BookOpen', '载入示例', () => switchTo(demo(), true), 'outline'),
  )
  area.append(
    actions,
    el('h3', '', (isTemporary() ? '当前标签页 · ' : '当前浏览器 · ') + records.length + ' 篇'),
  )
  for (const d of records) {
    const row = el('div', 'row')
    const b = action(
      'FileText',
      '',
      async () => {
        if (doc.id === d.id) return closeModal()
        await switchTo(await getDraft(d.id))
      },
      'title-btn',
    )
    const label = el('div')
    label.append(
      el('b', '', listTitle(d)),
      el('small', 'muted', (d.id === doc.id ? '当前 · ' : '') + date(d.updated)),
    )
    b.append(label)
    row.append(
      b,
      action('Copy', '副本', async () =>
        switchTo(
          {
            ...(await hydrateDocument(d)),
            id: crypto.randomUUID(),
            updated: Date.now(),
            text: setTitle(d, listTitle(d) + ' - 副本'),
          },
          true,
        ),
      ),
    )
    if (d.id !== doc.id)
      row.append(
        action(
          'Trash2',
          '删除',
          async () => {
            if (!confirm('删除「' + listTitle(d) + '」和它的历史版本？')) return
            await removeDraft(d.id)
            await showDrafts()
          },
          'danger',
        ),
      )
    area.append(row)
  }
  area.append(
    el(
      'p',
      'muted',
      isTemporary()
        ? '临时草稿会在刷新或关闭本页后消失，请先导出备份。'
        : '草稿保存在这台设备当前浏览器中。清理网站数据前，请先导出图文包。',
    ),
  )
}
const date = (ms) => new Date(ms).toLocaleString('zh-CN', { hour12: false })
async function historyPanel() {
  if (isTemporary()) return toast('当前为临时排版，版本历史不可用，请导出备份', true)
  const versions = await snapshots(doc.id)
  const area = modal('版本历史')
  area.append(
    el(
      'p',
      'muted',
      '按 Ctrl + S、切换草稿或复制排版正文时记录版本。每篇保留最近 20 个版本，恢复时会新建副本。',
    ),
  )
  area.append(
    action(
      'History',
      '保存当前版本',
      async () => {
        await saveVersion()
        await historyPanel()
      },
      'outline',
    ),
  )
  if (doc.oldPreview) {
    area.append(
      action('FileInput', '提取旧版手改预览', () => {
        const text = pasteHTML(doc.oldPreview)
        return switchTo(newDocument(text, { name: '旧版手改预览' }), true)
      }),
    )
  }
  for (const item of versions) {
    const row = el('div', 'row')
    const info = el('div', 'space')
    info.append(el('b', '', date(item.updated)), el('p', 'muted', item.doc.text.trim().slice(0, 48)))
    row.append(
      info,
      action(
        'ArchiveRestore',
        '恢复副本',
        async () =>
          switchTo(
            { ...(await hydrateDocument(item.doc)), id: crypto.randomUUID(), updated: Date.now() },
            true,
          ),
        'outline',
      ),
    )
    area.append(row)
  }
}
async function insertImages(chosen) {
  const current = doc
  const images = await Promise.all(chosen.map(readImage))
  if (current !== doc) throw new Error('已切换草稿，请重新插入')
  const first = doc.images.length
  const used = new Set()
  const mapped = rewritePhotos(doc.text, scanPhotos(doc.text), ({ caption, src, source, raw }) => {
    const index = chosen.findIndex((f) => resolveLocalName(src) === f.name)
    if (index < 0 || src === 'assets/mangrove.jpg') return raw
    used.add(index)
    return photoMarkup(caption, 'pasted:' + (first + index), source)
  })
  const md = images
    .map((data, i) => (used.has(i) ? '' : '![图片](pasted:' + (first + i) + ')'))
    .filter(Boolean)
    .join('\n\n')
  doc.images.push(...images)
  if (used.size) {
    editor.replace(mapped + (md ? '\n\n' + md + '\n' : ''))
    toast('已补齐 ' + used.size + ' 张同名插图')
  } else editor.insert('\n' + md + '\n')
  setPane('editor')
}
async function supplement(files) {
  const current = doc,
    stamp = doc.updated
  const result = await attachPictures(doc.text, files, { start: doc.images.length })
  if (current !== doc || stamp !== doc.updated) throw new Error('文章已更改，请重新选择配图文件夹')
  if (!result.matched) return toast('未匹配到图片，请直接选择存放图片的子文件夹，或将配图拖入页面', true)
  doc.images.push(...result.images)
  editor.replace(result.text)
  closeModal()
  redraw()
  toast('已补齐 ' + result.matched + ' 处本地图片')
}
async function openManuscript(chosen) {
  const current = doc
  const next = await loadFiles(chosen, doc.style, () =>
    confirm(
      '检测到整篇 Markdown 都带有连续行号。要在导入的副本中移除行号吗？原文件将保持不变，取消则保留行号。',
    ),
  )
  if (current !== doc) throw new Error('已切换草稿，请重新导入')
  if (!(await switchTo(next, true))) return
  exitFocus()
  if (window.matchMedia('(max-width:930px)').matches) setPane('viewer')
  if (isTemporary()) return toast('临时排版，可复制正文。刷新或关闭前请导出备份', true)
  if (rendered)
    toast(
      $('missingNotice').hidden ? '已排版，可直接复制到公众号' : '正文已排版，请直接选择存放图片的文件夹补图',
    )
}
const handleFiles = bindImports({ open: openManuscript, supplement, insertImages })
async function copied(text, label) {
  await copyClipboard(text)
  toast(label + '已复制')
}
async function copy(plain = false) {
  await fresh()
  const check = review(doc)
  if (/〔[^〕]+〕/.test(doc.text) && !confirm('文中还有 〔 〕 标出的写作提示，是否继续复制？')) return
  if (
    (check.missing || check.bad || check.formulas) &&
    !confirm('正文有未加载的图片或公式。保留占位内容并继续复制？')
  )
    return
  await copyArticle(plain)
  if (!plain) checkpoint().catch(() => status('未保存版本', true))
  toast(
    plain ? '纯文本已复制' : '正文已复制，粘贴到公众号后台' + (check.imgs.length ? '后请核对图片' : '即可'),
  )
}
async function exportAs(kind) {
  await fresh()
  if (kind === 'png' || kind === 'print') {
    exitFocus()
    setPane('viewer')
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  }
  await exportFile(doc, kind)
}
on('copy', () => copy())
on('copyOptions', () =>
  menu($('copyOptions'), [
    ['ClipboardCopy', '复制排版正文', () => copy()],
    ['Type', '复制纯文本', () => copy(true)],
    ['Heading1', '复制标题', async () => copied((await fresh()).title, '标题')],
    ['Text', '复制摘要', async () => copied(doc.summary || (await fresh()).summary, '摘要')],
    ['FileCode2', '复制 Markdown', async () => copied(await portableMd(doc), 'Markdown')],
  ]),
)
on('export', () =>
  menu($('export'), [
    ['FileArchive', '图文包（含本地图片）', () => exportAs('zip'), 'ZIP'],
    ['FileText', 'Markdown', () => exportAs('md'), 'MD'],
    ['FileCode2', '排版正文', () => exportAs('html'), 'HTML'],
    ['Image', '导出长图', () => exportAs('png'), 'PNG'],
    ['Printer', '打印 / 存为 PDF', () => exportAs('print')],
  ]),
)
async function publish() {
  const data = await fresh()
  const body = modal(
    '发布检查',
    `
    <label class="field"><span class="inline">文章标题<button id="copyTitle"><i data-icon="Copy"></i>复制标题</button></span><input id="editTitle" placeholder="填写标题，同步到原文第一行"></label>
    <label class="field">作者 / 公众号名<input id="editAuthor" placeholder="仅在预览中显示，可留空"></label>
    <label class="field"><span class="inline">摘要<button id="copySummary"><i data-icon="Copy"></i>复制摘要</button></span><textarea id="editSummary" placeholder="留空时摘取首段"></textarea></label>
    <label class="option">复制正文时包含标题<input type="checkbox" role="switch" id="editInclude"></label>
    <div class="checks" id="checks"></div>
    <div class="actions"><button id="copyBody" class="primary"><i data-icon="Copy"></i>复制正文</button><button id="pack" class="outline"><i data-icon="FileArchive"></i>图文包</button><a class="button outline" href="https://mp.weixin.qq.com/" rel="noopener noreferrer" target="_blank">打开公众号后台<i data-icon="ExternalLink"></i></a></div>`,
  )
  $('editTitle').value = data.title
  $('editAuthor').value = doc.author
  $('editSummary').value = doc.summary
  $('editSummary').placeholder = data.summary || '填写摘要'
  $('editInclude').checked = doc.style.includeTitle
  function updateChecks() {
    if (!body.isConnected || !$('checks')) return
    const check = review(doc)
    const ok = el(
      'div',
      'hint',
      `${$('count').textContent} · ${check.imgs.length} 张配图 · ${check.refs} 条参考链接`,
    )
    ok.prepend(icon('CircleCheck'))
    $('checks').replaceChildren(ok)
    for (const issue of check.issues) {
      const line = el('div', 'hint note', issue)
      line.prepend(icon('TriangleAlert'))
      $('checks').append(line)
    }
  }
  updateChecks()
  const edited = async () => {
    await fresh()
    updateChecks()
  }
  on(
    'editTitle',
    (e) => {
      doc.name = ''
      editor.replace(setTitle(doc, e.target.value))
      change({ name: '' })
      return edited()
    },
    'change',
  )
  on('editAuthor', (e) => change({ author: e.target.value }), 'input')
  on('editSummary', (e) => change({ summary: e.target.value }, false), 'input')
  on(
    'editInclude',
    (e) => {
      change({ style: { ...doc.style, includeTitle: e.target.checked } })
      refresh()
      return edited()
    },
    'change',
  )
  on('copyTitle', () => copied($('editTitle').value, '标题'))
  on('copySummary', () => copied(doc.summary || data.summary, '摘要'))
  on('copyBody', () => copy())
  on('pack', () => exportAs('zip'))
}
on('publish', publish)
on('article', (e) => {
  const img = e.target.closest('img')
  if (img && !img.closest('[data-slider]') && !img.hasAttribute('data-formula')) {
    e.preventDefault()
    const body = modal('文章配图')
    const view = el('img', 'cover')
    view.src = img.src
    body.append(view, el('p', 'muted', img.alt))
    if (img.dataset.index)
      body.append(
        action('Pencil', '编辑图注与来源', () => workbench.photos(Number(img.dataset.index)), 'outline'),
      )
    if (img.src.startsWith('data:') || img.getAttribute('src') === 'assets/mangrove.jpg') {
      body.append(
        action(
          'Download',
          '保存图片',
          async () => {
            const blob = await fetch(img.src).then((r) => r.blob())
            download(safeName(img.alt || '图片') + '.' + (blob.type.split('/')[1] || 'png'), blob)
          },
          'outline',
        ),
      )
    } else {
      const a = el('a', 'button outline', '打开原图')
      a.href = img.src
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      body.append(a)
    }
  }
  const link = e.target.closest('a')
  if (link && !link.getAttribute('href').startsWith('#')) {
    e.preventDefault()
    window.open(link.href, '_blank', 'noopener,noreferrer')
  }
})
async function assist() {
  const { hasApiKey, chat, formatWithAI } = await import('./utils/deepseekClient.js')
  if (!(await hasApiKey())) {
    modal(
      'AI 辅助',
      '<p>此功能需要本地服务和自己的 DeepSeek API Key。在线版使用本地排版，不会发送原稿。</p><p>在本地设置环境变量 <code>DEEPSEEK_API_KEY</code> 后，运行 <code>npm start</code>。可按需设置 <code>DEEPSEEK_MODEL</code>。</p><a href="https://github.com/han949/geshifang-studio#本地运行" target="_blank" rel="noopener">查看本地使用说明</a>',
    )
    return
  }
  const selected = editor.selected()
  const original = doc
  modal(
    'AI 辅助',
    `<p>仅在点击生成后把下方文字发送给 DeepSeek。请核对数字、引用和术语后再应用。</p>
  <label class="field">原文<textarea id="prompt"></textarea></label>
  <label class="field">处理方式<select id="task"><option>润色</option><option>精简</option><option>扩写</option><option>翻译成英文</option><option>翻译成日文</option><option>翻译成韩文</option><option>整理排版</option></select></label>
  <label class="field">结果<textarea id="result"></textarea></label>
  <div class="actions"><button id="generate" class="primary">生成</button><button id="use" disabled class="outline">${selected ? '替换选区' : '应用到全文'}</button></div>`,
  )
  $('prompt').value = selected || doc.text
  const result = $('result')
  on('generate', async () => {
    const text = $('prompt').value,
      task = $('task').value
    if (!text.trim() || /data:image/i.test(text)) throw new Error('请选取不含嵌入图片数据的文字')
    const button = $('generate')
    button.disabled = true
    button.textContent = '正在生成…'
    try {
      const output =
        task === '整理排版'
          ? await formatWithAI(text)
          : await chat([
              {
                role: 'system',
                content:
                  '请' +
                  task +
                  '以下文字。保留 Markdown 结构、研究数据、术语、引用和链接，只返回处理后的原文。',
              },
              { role: 'user', content: text },
            ])
      result.value = output
      if (result.isConnected) $('use').disabled = !output.trim()
    } finally {
      button.disabled = false
      button.textContent = '生成'
    }
  })
  on('use', async () => {
    if (!result.value.trim() || original !== doc) return
    await checkpoint()
    if (!result.isConnected || original !== doc) return
    closeModal()
    if (selected) editor.insert(result.value)
    else editor.replace(result.value)
  })
}
function setPane(pane) {
  document.body.dataset.pane = pane
}
for (const b of all('[data-tab]')) b.onclick = () => setPane(b.dataset.tab)
for (const id of ['wide', 'phone'])
  on(id, () => {
    $('canvas').classList.toggle('narrow', id === 'phone')
    $('wide').setAttribute('aria-pressed', id === 'wide')
    $('phone').setAttribute('aria-pressed', id === 'phone')
    localSet('width', id)
  })
function displaySync() {
  $('sync').setAttribute('aria-pressed', sync)
  $('sync').replaceChildren(icon(sync ? 'Link2' : 'Link2Off'), document.createTextNode('同步滚动'))
}
function toggleDark(dark) {
  document.documentElement.classList.toggle('dark', dark)
  $('dark').replaceChildren(icon(dark ? 'Sun' : 'Moon'))
  localSet('dark', String(dark))
}
function focus(target) {
  const enabled = !document.body.hasAttribute('data-focus')
  document.body.toggleAttribute('data-focus', enabled)
  target.closest('section').classList.toggle('enlarged', enabled)
  target.replaceChildren(icon(enabled ? 'Minimize2' : 'Maximize2'))
  const title = enabled ? '退出专注模式' : target.closest('#editor') ? '专注编辑' : '放大预览'
  target.title = title
  target.setAttribute('aria-label', title)
}
all('.focus').forEach((b) => (b.onclick = () => focus(b)))
function exitFocus() {
  document.querySelector('.enlarged .focus')?.click()
}
window.matchMedia('(max-width:930px)').addEventListener('change', exitFocus)
on('dark', () => toggleDark(!document.documentElement.classList.contains('dark')))
on('sync', () => {
  sync = !sync
  displaySync()
  localSet('sync', String(sync))
})
on('new', () => {
  exitFocus()
  return startBlank()
})
on('outline', () =>
  menu($('outline'), [
    ['FilePlus2', '空白文章', startBlank],
    null,
    ...Object.entries(outlines).map(([title, text]) => [
      'NotebookText',
      title,
      async () => {
        exitFocus()
        await switchTo(newDocument(text, { style: withLayout(doc.style, outlineLayouts[title]) }), true)
        toast('已新建提纲，替换 〔 〕 中的提示即可开始写作')
      },
    ]),
  ]),
)
const tools = { get: () => doc, editor, change, setPane, exitFocus }
on('references', () => openLibrary(tools))
on('blocks', () => openComponents(tools))
on('drafts', showDrafts)
on('history', historyPanel)
on('help', () => {
  modal(
    '使用格式坊',
    `
    <h3>从原稿到公众号</h3>
    <p>点击「导入 MD」或拖入 AI 生成的 .md 文件，预览会立即排版。点「复制到公众号」，在公众号草稿正文中按 Ctrl + V。首行的 # 标题会单独显示，可从「发布检查」复制。</p>
    <p>带本地配图时，点「导入文件夹」选择包含原稿和图片的文件夹。也可以先导入正文，再点「选择配图文件夹」补图。每次导入都会新建草稿，原文件保持不变。</p>
    <p>点「新建」右侧箭头可选科普、论文或 GIS 提纲。链接框支持 DOI。可直接粘贴截图、Excel 单元格和网页富文本。图片的替代文字会变成图注，点击预览图片可单独保存。</p>
    <p>点「发布检查」复制标题、摘要和正文。到公众号后台分别粘贴，确认图片、表格和公式后发送手机预览，再手动发布。</p>
    <h3>科研写作</h3>
    <p>用「组件」插入关键发现、数据来源等内容，点「公众号资料」可保存栏目和文末信息。在「文献」中解析 DOI 或从 Zotero 导入，插入后按正文出现顺序生成书目。</p>
    <p>把光标放在正文，打开「图片管理」，点目标图片的「引用」。移动配图时请连同后面的图号标记一起移动，预览和复制时会自动更新编号。手写的图号请自行核对。</p>
    <h3>常用快捷键</h3><div id="keys"></div>
    <h3>数据与备份</h3>
    <p>稿件和模板只保存在当前浏览器。用图文包在设备之间搬运文章，网络图片需要联网加载。AI 辅助位于编辑工具栏的更多菜单中。</p>
    <a href="https://github.com/han949/geshifang-studio" target="_blank" rel="noopener">格式坊 Studio v2.2.2 · GitHub</a>`,
  )
  for (const [label, key] of [
    ['导入 MD', 'Ctrl + O'],
    ['保存版本', 'Ctrl + S'],
    ['复制到公众号', 'Ctrl + Shift + C'],
    ['查找和替换', 'Ctrl + F'],
    ['加粗 / 斜体 / 链接', 'Ctrl + B / I / K'],
    ['撤销 / 重做', 'Ctrl + Z / Y'],
    ['退出专注模式', 'Esc'],
  ]) {
    const row = el('div', 'row', label)
    row.append(el('kbd', '', key))
    $('keys').append(row)
  }
})
on('more', () =>
  menu($('more'), [
    ['FolderOpen', '导入文章文件夹', () => $('articleFolder').click()],
    ['FileUp', '选择原稿、配图或 ZIP', () => $('files').click()],
    ['CloudCheck', '保存版本', saveVersion],
    ['History', '版本历史', historyPanel],
    ['Moon', '切换深浅色', () => $('dark').click()],
    ['CircleHelp', '使用说明', () => $('help').click()],
  ]),
)
document.addEventListener(
  'keydown',
  protect(async (e) => {
    if (e.isComposing || $('dialog').open) return
    if (e.key === 'Escape') return exitFocus()
    if (!(e.ctrlKey || e.metaKey)) return
    const key = e.key.toLowerCase()
    if (key === 'o' && !e.shiftKey && !e.altKey) {
      e.preventDefault()
      $('mdFile').click()
      return
    }
    if (key === 's') {
      e.preventDefault()
      await saveVersion()
    }
    if (key === 'c' && e.shiftKey) {
      e.preventDefault()
      await copy()
    }
  }),
)
const pauseSync = syncScroll(editor, $('canvas'), () => sync)
const workbench = writingTools({
  editor,
  get: () => doc,
  pauseSync,
  exitFocus,
  setPane,
  change,
  save,
  enableNumbers() {
    change({ style: { ...doc.style, autoFigure: true } })
    refresh()
  },
})
$('article').addEventListener('input', updateSlider)
displaySync()
toggleDark(localGet('dark') === 'true')
if (localGet('width') === 'phone') $('phone').click()
window.addEventListener('pagehide', () => save(true))
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save(true)
})
window.addEventListener('beforeunload', (e) => {
  if (dirty) {
    save(true)
    e.preventDefault()
    e.returnValue = true
  }
})
window.addEventListener(
  'focus',
  protect(async () => {
    if (!doc || dirty || isTemporary()) return
    const latest = await getDraft(doc.id)
    if (latest && latest.updated > lastSaved && !dirty) show(latest)
  }),
)
setInterval(() => {
  if (doc && doc.updated > lastSnapshot && doc.text) checkpoint().catch(() => status('版本保存失败', true))
}, 120000)
async function start() {
  try {
    show(await openStudio())
  } catch (err) {
    console.warn('本地存储不可用', err)
    show(useTemporaryDrafts())
    toast('当前浏览器无法保存草稿，请导出图文包备份', true)
  }
}
start()
