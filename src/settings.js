import { $, on, all, action, ask, toast, modal, closeModal, icon, el, protect } from './ui.js'
import { baseStyle, themes, gaps, cleanStyle, layouts, withLayout } from './model.js'
import { storeTemplate, removeTemplate, templates } from './store.js'
import { download } from './files.js'

export function setupStyle(get, change) {
  const set = (values) => {
    change(cleanStyle({ ...get(), ...values }))
    refresh()
  }
  function themeButton([theme, label, accent, tint]) {
    const b = action(
      null,
      '',
      () => {
        set({ theme, accent, headerBg: '', h1Color: '', h2Color: '', h3Color: '', h4Color: '' })
        if ($('dialog').open) closeModal()
      },
      'theme',
    )
    b.dataset.theme = theme
    b.title = label
    const preview = el('span', 'specimen')
    preview.style.setProperty('--accent', accent)
    preview.style.setProperty('--paper', tint)
    preview.append(el('b', '', 'Aa'), icon('Check'))
    preview.setAttribute('aria-hidden', 'true')
    b.append(preview, el('span', '', label))
    return b
  }
  function refresh() {
    const s = get()
    for (const field of all('[data-setting]')) {
      const value = s[field.dataset.setting]
      if (field.type === 'checkbox') field.checked = value
      else field.value = field.id === 'leading' ? value.toFixed(1) : value
    }
    $('size').textContent = s.size + ' px'
    $('hex').textContent = s.accent.toUpperCase()
    all('[data-step]').forEach(
      (b) =>
        (b.disabled =
          (s.size === 12 && b.dataset.step === '-1') || (s.size === 24 && b.dataset.step === '1')),
    )
    const active = themes.find((t) => t[0] === s.theme)
    const shown = themes.slice(0, 6)
    if (!shown.includes(active)) shown[5] = active
    if (shown.map((t) => t[0]).join() !== $('themes').dataset.ids) {
      $('themes').replaceChildren(...shown.map(themeButton))
      $('themes').dataset.ids = shown.map((t) => t[0]).join()
    }
    all('[data-theme]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.theme === s.theme))
  }
  for (const [id, [label]] of Object.entries(layouts)) $('articleLayout').add(new Option(label, id))
  for (const n of gaps) $('gap').add(new Option(n + ' px', n))
  for (const field of all('[data-setting]')) {
    field.addEventListener('input', () =>
      field.dataset.setting === 'layout'
        ? set(withLayout(get(), field.value))
        : set({ [field.dataset.setting]: field.type === 'checkbox' ? field.checked : field.value }),
    )
  }
  for (const b of all('[data-step]')) b.onclick = () => set({ size: get().size + Number(b.dataset.step) })
  on('reset', () => set(baseStyle))
  on('saveTemplate', () =>
    ask(
      '保存为模板',
      '模板名称',
      '',
      async (name) => {
        if ((await templates()).some((t) => t.id === name) && !confirm('同名模板已存在，覆盖它吗？')) return
        await storeTemplate(name, get())
        toast('已保存到我的模板')
      },
      '保存',
    ),
  )
  const openTemplates = async () => {
    const records = await templates()
    const body = modal(
      '我的模板',
      '<div id="library"></div><h3>全部主题</h3><div class="grid"></div><div class="actions"></div>',
    )
    if (!records.length)
      $('library').append(el('p', 'muted', '保存常用的字号、配色和标题样式，下次写稿可以直接套用。'))
    for (const t of records) {
      const row = el('div', 'row')
      row.append(
        action(
          'Palette',
          t.id,
          () => {
            set(t.style)
            closeModal()
          },
          'title-btn',
        ),
        action(
          'Trash2',
          '删除',
          async () => {
            if (confirm('删除模板「' + t.id + '」？')) {
              await removeTemplate(t.id)
              await openTemplates()
            }
          },
          'danger',
        ),
      )
      $('library').append(row)
    }
    body.querySelector('.grid').append(...themes.map(themeButton))
    body.querySelector('.actions').append(
      action('FileUp', '导入 JSON', () => $('jsonfile').click(), 'outline'),
      action(
        'Download',
        '导出全部模板',
        () =>
          download(
            '格式坊模板.json',
            JSON.stringify(Object.fromEntries(records.map((t) => [t.id, t.style])), null, 2),
            'application/json',
          ),
        'outline',
      ),
    )
    refresh()
  }
  on('templates', openTemplates)
  on(
    'jsonfile',
    async (e) => {
      const f = e.target.files[0]
      e.target.value = ''
      if (!f) return
      if (f.size > 1500000) throw new Error('模板文件过大')
      let data
      try {
        data = JSON.parse(await f.text())
      } catch {
        throw new Error('请导入模板 JSON 文件')
      }
      const pairs = Object.entries(data || {}).filter(
        ([id, t]) =>
          id.trim() &&
          !['__proto__', 'constructor', 'prototype'].includes(id) &&
          t &&
          typeof t === 'object' &&
          Object.keys(t).some((k) => Object.hasOwn(baseStyle, k)),
      )
      if (!pairs.length || pairs.length > 100) throw new Error('请选择包含 1 到 100 个模板的 JSON 文件')
      const existing = new Set((await templates()).map((t) => t.id))
      for (const [id, t] of pairs) {
        let name = id,
          n = 1
        while (existing.has(name)) name = id + ' (' + n++ + ')'
        await storeTemplate(name, t)
        existing.add(name)
      }
      await openTemplates()
      toast('已导入 ' + pairs.length + ' 个模板')
    },
    'change',
  )
  on('advanced', () => {
    const body = modal('标题与自定义样式')
    const s = get()
    const form = el('div', 'advanced')
    const changes = {}
    for (let i = 1; i <= 5; i++) {
      const key = i === 5 ? 'headerBg' : 'h' + i + 'Color'
      const line = el('label', 'control', i === 5 ? '表头底色' : 'H' + i + ' 标题')
      line.append(el('span', 'space'))
      if (i !== 5) {
        const size = el('select')
        for (let n = 12; n <= 36; n++) size.add(new Option(n + ' px', n))
        size.value = s['h' + i + 'Size']
        size.onchange = () => (changes['h' + i + 'Size'] = size.value)
        line.append(size)
      }
      const color = el('input')
      color.type = 'color'
      color.value = s[key] || (i === 2 || i === 5 ? s.accent : '#333b47')
      color.oninput = () => (changes[key] = color.value)
      line.append(color)
      form.append(line)
    }
    const css = el('textarea', 'css')
    css.placeholder = 'p { text-align: left; }'
    css.value = s.css
    css.maxLength = 12000
    css.spellcheck = false
    form.append(
      el('h3', '', '自定义 CSS'),
      el('p', 'muted', '支持正文内的字体、颜色、间距、边框等常用属性。仅对正文生效，复制时保留。'),
      css,
    )
    const actions = el('div', 'actions')
    actions.append(
      action(
        'RotateCcw',
        '清空自定义',
        () => {
          const { theme, accent } = s
          const keys = Object.keys(s).filter((k) => /^(h\d|headerBg|css)/.test(k))
          set({ ...Object.fromEntries(keys.map((k) => [k, baseStyle[k]])), theme, accent })
          closeModal()
        },
        'outline',
      ),
      action(
        'Check',
        '应用',
        () => {
          set({ ...changes, css: css.value })
          closeModal()
        },
        'primary',
      ),
    )
    body.append(form, actions)
  })
  return refresh
}
