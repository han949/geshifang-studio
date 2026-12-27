import { $, el, action, modal, closeModal, protect, toast } from './ui.js'
import {
  labels,
  cleanRecord,
  parseLibrary,
  lookupDOI,
  referenceTarget,
  citationMarkup,
  selectedReferences,
} from './references.js'
import { normalizeDOI } from './doi.js'

let imported = []
const tidy = (s) =>
  s
    .replace(/[\n\r`\[\]]/g, ' ')
    .replace(/([*_])\1/g, '')
    .trim()
export function openLibrary({ get, editor, change, setPane, exitFocus }) {
  const doc = get()
  const selection = editor.selected().trim()
  const sheet = modal(
    '文献与引文',
    `
    <div class="research-tabs"><button id="byDOI">DOI 解析</button><button id="byZotero">Zotero</button><button id="byImport">导入文献</button><button id="byUsed">本文引用</button></div>
    <div id="research-area"></div>`,
  )
  const content = $('research-area')
  let controller
  $('dialog').addEventListener('close', () => controller?.abort(), { once: true })
  function entry(raw = {}, target = '', provider = '') {
    const record = cleanRecord(raw)
    const form = el('div', 'bib-form')
    const fields = {}
    const more = el('details', 'bib-details span2')
    const moreGrid = el('div', 'bib-form')
    more.append(el('summary', '', '原文网址、卷期和页码'), moreGrid)
    form.append(
      el(
        'p',
        'muted span2',
        provider ? provider + ' · 请校对题名、作者和出处后再插入。' : '可手动填写，没有 DOI 的条目也能插入。',
      ),
    )
    for (const [id, label] of Object.entries(labels)) {
      const row = el('label', 'field', label)
      const input = el('input')
      input.value = record[id]
      input.id = 'ref-' + id
      if (!['year', 'journal', 'volume', 'issue'].includes(id)) row.classList.add('span2')
      fields[id] = input
      row.append(input)
      if (['volume', 'issue', 'pages', 'url'].includes(id)) moreGrid.append(row)
      else form.append(row)
    }
    form.append(more)
    function insert(mode) {
      const raw = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.value]))
      const record = cleanRecord(raw)
      if (!record.title) throw new Error('请填写论文题名')
      if (raw.doi && !normalizeDOI(raw.doi)) throw new Error('请核对 DOI')
      if (raw.url && !record.url) throw new Error('请使用 HTTPS 或 HTTP 网址')
      if (get() !== doc) throw new Error('请在当前草稿重新打开文献面板')
      const id = referenceTarget(record, target)
      if (mode === 'edit' && id !== target) throw new Error('文献地址变更时，请重新插入引文')
      const label =
        !normalizeDOI(selection) && selection.length < 70 && !selection.includes('\n') ? selection : ''
      const ref = citationMarkup(record, id, label)
      const card = [
        ':::paper 论文信息',
        '**' + tidy(record.title) + '**',
        tidy(record.authors),
        tidy(
          [record.journal, record.year, record.volume, record.issue, record.pages]
            .filter(Boolean)
            .join(' · '),
        ),
        citationMarkup(record, id, record.doi ? 'DOI ' + record.doi : '文献出处'),
        ':::',
      ]
        .filter(Boolean)
        .join('\n')
      change({ references: { ...doc.references, [id]: record } })
      closeModal()
      if (mode === 'edit') return toast('已更新文末书目信息')
      exitFocus()
      setPane('editor')
      editor.insert(mode === 'card' ? '\n\n' + card + '\n\n' : ref)
    }
    const actions = el('div', 'actions span2')
    const cite = action('BookOpen', '插入引用', () => insert('cite'), 'primary')
    cite.id = 'cite'
    const card = action('FileText', '插入论文卡片', () => insert('card'), 'outline')
    card.id = 'citeCard'
    actions.append(cite, card)
    if (target) actions.append(action('Pencil', '更新书目信息', () => insert('edit'), 'outline'))
    actions.classList.add('sticky-controls')
    form.append(actions)
    return form
  }
  function tab(id) {
    controller?.abort()
    controller = new AbortController()
    const { signal } = controller
    for (const b of sheet.querySelectorAll('.research-tabs button'))
      b.setAttribute('aria-pressed', b.id === id)
    content.replaceChildren()
    const row = el('div', 'query-bar')
    const input = el('input')
    input.id = 'query'
    function searchBar(hint, value = '') {
      input.placeholder = hint
      input.value = value
      input.setAttribute('aria-label', hint)
      row.append(input)
      content.append(row)
      input.focus()
    }
    function search(label, callback) {
      const submit = action(
        'Search',
        label,
        async () => {
          if (!input.value.trim()) throw new Error('请先填写检索内容')
          submit.disabled = true
          submit.textContent = '查询中…'
          try {
            await callback(input.value.trim())
          } catch (e) {
            if (!signal.aborted) toast(e.message, true)
          } finally {
            submit.disabled = false
            submit.textContent = label
          }
        },
        'primary',
      )
      submit.id = 'lookup'
      row.append(submit)
      input.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault()
          submit.click()
        }
      }
    }
    const results = el('div', 'bib-results')
    function show(rows, source) {
      results.replaceChildren()
      if (!rows.length) results.append(el('p', 'muted', '没有匹配条目。'))
      if (rows.length > 50)
        results.append(el('p', 'muted', '匹配 ' + rows.length + ' 条，展示前 50 条。可继续筛选。'))
      for (const [key, record] of rows.slice(0, 50)) {
        const button = action(
          null,
          '',
          () => {
            const prev = [...content.childNodes]
            const back = action('ChevronRight', '返回列表', () => content.replaceChildren(...prev))
            content.replaceChildren(back, entry(record, key, source))
            sheet.scrollTop = 0
          },
          'bib-result',
        )
        button.append(
          el('b', '', record.title),
          el(
            'small',
            '',
            [record.authors, record.year, record.journal, record.doi].filter(Boolean).join(' · '),
          ),
        )
        results.append(button)
      }
    }
    if (id === 'byDOI') {
      searchBar('粘贴 DOI 或 doi.org 链接', normalizeDOI(selection))
      content.append(el('p', 'muted', '仅发送 DOI 到 Crossref，未取到时再查 DataCite。'), results)
      results.append(entry())
      search('解析', async (q) => {
        const { record, provider } = await lookupDOI(q, signal)
        if (!signal.aborted) {
          results.replaceChildren(entry(record, '', provider))
          if (sheet.scrollHeight > sheet.clientHeight) results.scrollIntoView({ block: 'nearest' })
        }
      })
    }
    if (id === 'byZotero') {
      if (!['127.0.0.1', 'localhost'].includes(location.hostname)) {
        content.append(
          el(
            'p',
            '',
            '请在 Windows 本地版或 npm start 打开的页面中直接检索，并保持 Zotero 运行。网页版和离线单文件可以导入 Zotero 导出的 CSL JSON 或 RIS。',
          ),
        )
        const link = el('a', 'button outline', '下载本地版')
        link.href = 'https://github.com/han949/geshifang-studio/releases/latest'
        link.rel = 'noopener'
        link.target = '_blank'
        content.append(
          action('FileUp', '导入 Zotero 文件', () => tab('byImport'), 'primary'),
          link,
        )
      } else {
        searchBar('题名、作者或年份', selection.slice(0, 100))
        input.maxLength = 180
        content.append(
          el('p', 'muted', '只读检索本机 Zotero 个人文库。请启用 Zotero 高级设置中的本机 API。'),
          results,
        )
        search('搜索', async (q) => {
          results.replaceChildren()
          const res = await fetch('/api/zotero?q=' + encodeURIComponent(q), {
            headers: { 'X-Geshifang': 'bibliography' },
            signal,
          })
          if (!res.ok) throw new Error('无法访问 Zotero，请打开桌面客户端并启用本机 API。')
          const items = (await res.json()).items
          if (!signal.aborted)
            show(
              items.map((r) => ['', r]),
              'Zotero 桌面版',
            )
        })
      }
    }
    if (id === 'byUsed') {
      content.append(
        el('p', 'muted', '按首次引用顺序排列，移动或删除正文中的引用后，文末编号自动更新。'),
        results,
      )
      show(Object.entries(selectedReferences(doc)), '本文引用')
    }
    if (id === 'byImport') {
      searchBar('在导入的文献中筛选')
      const file = el('input')
      file.type = 'file'
      file.id = 'bibfile'
      file.hidden = true
      file.accept = '.ris,.json'
      row.append(
        file,
        action('FileUp', '选择文件', () => file.click(), 'outline'),
      )
      const clear = action('X', '清空导入列表', () => {
        imported = []
        input.value = ''
        results.replaceChildren()
      })
      content.append(
        el('p', 'muted', '支持 CSL JSON 和 RIS。关闭页面后清空导入列表，只有插入的条目随草稿保存。'),
        results,
        clear,
      )
      function filter() {
        const words = input.value.trim().toLowerCase().split(/\s+/)
        show(
          imported
            .filter((r) => words.every((w) => Object.values(r).join(' ').toLowerCase().includes(w)))
            .map((r) => ['', r]),
          '本地文件',
        )
      }
      input.oninput = filter
      if (imported.length) filter()
      file.onchange = protect(async () => {
        const chosen = file.files[0]
        if (!chosen) return
        if (chosen.size > 40 * 1024 * 1024) throw new Error('请分批导出，单个文件不超过 40 MB')
        const records = parseLibrary(await chosen.text())
        if (!records.length) throw new Error('没有识别到题名，请导出 CSL JSON 或 RIS')
        imported = records
        input.value = ''
        filter()
      })
    }
  }
  for (const b of sheet.querySelectorAll('.research-tabs button')) b.onclick = () => tab(b.id)
  tab('byDOI')
}
