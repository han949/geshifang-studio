import { $, all, on, el, action, menu, modal, protect, toast } from './ui.js'
import { isImage } from './files.js'
import { droppedFiles, filePath, localImagePath, markdownChoices } from './markdownImport.js'

export function showMissingImages() {
  const missing = all('[data-missing-image]', $('article')).filter((n) =>
    localImagePath(n.dataset.missingImage),
  )
  $('missingNotice').hidden = !missing.length
  $('missingCount').textContent = missing.length ? `${missing.length} 处本地图片待补` : ''
}

function chooseManuscript(choices, open) {
  const content = modal('选择 Markdown 正文')
  const query = el('input')
  query.type = 'search'
  query.placeholder = '按文章名或文件夹搜索'
  query.setAttribute('aria-label', query.placeholder)
  const field = el('label', 'field')
  field.append(el('span', '', `选中 ${choices.length} 个文件，每次打开一篇`), query)
  const list = el('div')
  content.append(field, list)
  choices.sort((a, b) => filePath(a).localeCompare(filePath(b), 'zh-CN', { numeric: true }))
  function refresh() {
    const filter = query.value.trim().toLowerCase()
    const rows = choices
      .filter((f) => filePath(f).toLowerCase().includes(filter))
      .map((f) => action('FileText', filePath(f), () => open(f), 'manuscript'))
    list.replaceChildren(...(rows.length ? rows : [el('p', '', '未找到匹配的 Markdown 文件')]))
  }
  query.oninput = refresh
  query.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing && list.childElementCount === 1)
      list.querySelector('button')?.click()
  }
  refresh()
  query.focus()
}

export function bindImports({ open, supplement, insertImages }) {
  function select(files, folder = false) {
    const photos = files.filter(isImage)
    const docs = markdownChoices(files)
    const openOne = (file) => open([file, ...photos])
    if (docs.length === 1) return openOne(docs[0])
    if (docs.length > 1) return chooseManuscript(docs, openOne)
    if (folder) {
      if (photos.length && !$('missingNotice').hidden) return supplement(photos)
      return toast('文件夹里没有 Markdown 文件，请选择包含 .md 正文的文件夹', true)
    }
    if (!files.length) return
    if (photos.length === files.length) return insertImages(photos)
    return open(files)
  }
  on('import', () => $('mdFile').click())
  on('folder', () => $('articleFolder').click())
  on('supplement', () => $('assetFolder').click())
  on('importOptions', () =>
    menu($('importOptions'), [
      ['FileUp', '导入 Markdown', () => $('mdFile').click(), 'Ctrl + O'],
      ['FolderOpen', '导入文章和配图文件夹', () => $('articleFolder').click()],
      ['FolderOpen', '补齐正文里的本地图片', () => $('assetFolder').click()],
      null,
      ['FileText', '选择原稿和配图、TXT、HTML 或 ZIP', () => $('files').click()],
    ]),
  )
  for (const id of ['mdFile', 'articleFolder', 'assetFolder', 'files', 'photo']) {
    on(
      id,
      (e) => {
        const selected = [...e.target.files]
        e.target.value = ''
        if (!selected.length) return
        return id === 'assetFolder' ? supplement(selected) : select(selected, id === 'articleFolder')
      },
      'change',
    )
  }
  const drop = el('div', '', '松开以导入 Markdown、文章文件夹或图片')
  drop.id = 'drop'
  drop.hidden = true
  document.body.append(drop)
  document.addEventListener(
    'dragover',
    (e) => {
      if (e.dataTransfer.types.includes('Files')) {
        e.preventDefault()
        drop.hidden = false
      }
    },
    true,
  )
  window.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) drop.hidden = true
  })
  document.addEventListener(
    'drop',
    protect(async (e) => {
      drop.hidden = true
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      e.stopPropagation()
      const files = await droppedFiles(e.dataTransfer)
      return select(files, !files.length || files.some((f) => filePath(f) !== f.name))
    }),
    true,
  )
  return select
}
