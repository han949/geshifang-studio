import { $, all, el, modal, closeModal, toast, action, on } from './ui.js'
import { wrapBlocks } from './layout.js'
import { localGet, localSet } from './store.js'
import { splitTitle } from './model.js'

export const blocks = {
  insight: ['核心观点', '〔用一两句话概括关键判断及适用条件。〕'],
  paper: ['论文基本信息', '**〔题名〕**\n〔作者、期刊、年份和 DOI〕'],
  context: ['研究背景', '〔说明已有工作、研究空白和问题。〕'],
  finding: ['关键发现', '- 〔结果、效应大小和单位〕\n- 〔适用范围与不确定性〕'],
  workflow: ['方法流程', '1. 〔选取数据〕\n2. 〔处理与分析〕\n3. 〔独立验证〕'],
  data: [
    '数据来源',
    '**数据集** 〔名称、版本和来源〕\n**范围** 〔区域、年份和分辨率〕\n**许可** 〔授权和引用要求〕',
  ],
  warning: ['注意事项', '〔说明前提、常见错误与解决办法。〕'],
  code: ['代码说明', '**环境** 〔软件、版本和依赖〕\n**输入** 〔数据与参数〕\n**输出** 〔结果与单位〕'],
  reading: ['延伸阅读', '- 〔补充资料与原文链接〕'],
  author: ['作者介绍', '〔姓名、研究方向与联系方式〕'],
  previous: ['往期文章推荐', '- 〔文章标题与链接〕'],
  follow: ['文末关注卡片', '〔公众号名称、更新内容与关注提示〕'],
}
const variants = { bar: '色条', frame: '卡片', line: '简约' }
const types = { ...blocks, masthead: ['栏目'], signature: ['署名'] }
const valid = {}
for (const key of Object.keys(types)) {
  valid[key] = true
  for (const variant of Object.keys(variants)) valid[key + '-' + variant] = true
}
function styleBox(node, name, title, s) {
  const [type, variant = s.layout === 'notes' ? 'line' : type === 'warning' ? 'bar' : 'frame'] =
    name.split('-')
  const accent = type === 'warning' ? (s.theme === 'night' ? '#fdc976' : '#a9530f') : s.accent
  const soft = s.theme === 'night' ? '#253347' : accent + '0c'
  const border = accent + '55'
  const decoration = {
    bar: 'border-left:4px solid ' + accent + ';padding:13px 16px;background-color:' + soft,
    frame:
      'border:1px solid ' + border + ';border-radius:9px;background-color:' + soft + ';padding:16px 18px',
    line: 'border-top:1px solid ' + border + ';padding:12px 0 2px',
  }
  node.dataset.component = type
  node.dataset.variant = variant
  node.style.cssText =
    'margin:18px 0;line-height:' + s.leading + ';overflow-wrap:anywhere;' + decoration[variant]
  if (['follow', 'signature', 'masthead'].includes(type)) node.style.textAlign = 'center'
  for (const p of all('p', node)) Object.assign(p.style, { textIndent: '0', marginBottom: '7px' })
  if (node.lastElementChild) node.lastElementChild.style.marginBottom = '0'
  const heading = el('strong', '', title || types[type][0])
  heading.style.cssText =
    'display:block;color:' + accent + ';font-size:0.94em;letter-spacing:1px;margin:0 0 8px'
  if (variant === 'frame' && type === 'paper') {
    heading.style.cssText += ';padding:0 0 8px;border-bottom:1px solid ' + border
  }
  node.prepend(heading)
}
export function decorateComponents(root, s) {
  wrapBlocks(root, valid, (group, name, title) => styleBox(group, name, title, s))
}
export function componentText(key, variant, title, body) {
  if (!Object.hasOwn(types, key) || !Object.hasOwn(variants, variant)) throw new Error('未识别的组件')
  if (!body.trim()) throw new Error('请填写组件内容')
  if (/^\s*:::/m.test(body)) throw new Error('请把组件分开插入，避免嵌套标记')
  return (
    ':::' +
    key +
    '-' +
    variant +
    ' ' +
    (title.trim().replace(/[\r\n]/g, ' ') || types[key][0]) +
    '\n' +
    body.trim() +
    '\n:::'
  )
}

export function openComponents(tools) {
  const { get, editor, exitFocus, setPane } = tools
  const s = get().style
  const selection = editor.selected().trim()
  const sheet = modal(
    '科研组件库',
    `
  <div id="block-grid"></div>
  <div id="variants" class="research-tabs"></div>
  <label class="field">组件标题<input id="block-title" maxlength="80"></label>
  <label class="field">内容 · 支持 Markdown<textarea rows="3" id="block-body"></textarea></label>
  <div id="block-preview" aria-label="外观预览"></div>
  <div class="actions sticky-controls"><button id="profile" class="outline">公众号资料</button>
  <span class="space"></span><button id="addBlock" class="primary">插入组件</button></div>`,
  )
  let current,
    variant = s.layout === 'notes' ? 'line' : s.layout === 'science' ? 'bar' : 'frame'
  const title = $('block-title'),
    body = $('block-body')
  const values = {}
  function refresh() {
    for (const b of all('[data-block]', sheet)) b.setAttribute('aria-pressed', b.dataset.block === current)
    for (const b of all('[data-look]', sheet)) b.setAttribute('aria-pressed', b.dataset.look === variant)
    const sample = el('section')
    sample.append(el('div', '', body.value.replace(/[*`]/g, '').slice(0, 170)))
    styleBox(sample, current + '-' + variant, title.value, s)
    $('block-preview').replaceChildren(sample)
  }
  function choose(key) {
    if (current) values[current] = [title.value, body.value]
    current = key
    const [label, text] = values[key] || blocks[key]
    title.value = label
    body.value = values[key] ? text : selection || text
    refresh()
  }
  for (const [key, [label]] of Object.entries(blocks)) {
    const b = action(null, label, () => choose(key))
    b.dataset.block = key
    $('block-grid').append(b)
  }
  for (const [key, label] of Object.entries(variants)) {
    const b = action(null, label, () => {
      variant = key
      refresh()
    })
    b.dataset.look = key
    $('variants').append(b)
  }
  title.oninput = body.oninput = refresh
  if (s.theme === 'night') $('block-preview').style.cssText = 'background:#182132;color:#e3e9f4'
  choose('insight')
  on('profile', () => openProfile(tools))
  on('addBlock', () => {
    const markup = componentText(current, variant, title.value, body.value)
    closeModal()
    exitFocus()
    setPane('editor')
    editor.insert('\n\n' + markup + '\n\n')
  })
}

function openProfile(tools) {
  const { get, editor, change, setPane, exitFocus } = tools
  const sheet = modal(
    '公众号资料',
    '<p class="muted">保存在当前浏览器。可按需插入刊头和文末信息，留空的项目会跳过。</p>',
  )
  let saved = {}
  try {
    saved = JSON.parse(localGet('profile', '{}')) || {}
  } catch {}
  const inputs = {}
  for (const [k, label] of Object.entries({
    account: '公众号名称',
    column: '栏目名称',
    banner: '刊头图片网址（HTTPS）',
    author: '作者',
    bio: '作者简介',
    posts: '往期文章推荐（每行一条 Markdown 链接）',
    follow: '关注提示',
    signature: '文末署名',
  })) {
    const field = el('label', 'field', label)
    const input = el(['bio', 'posts', 'follow'].includes(k) ? 'textarea' : 'input')
    input.id = 'profile-' + k
    input.value = saved[k] || ''
    field.append(input)
    inputs[k] = input
    sheet.append(field)
  }
  const row = el('div', 'actions sticky-controls')
  sheet.append(row)
  row.append(
    action('ChevronRight', '返回', () => openComponents(tools)),
    action(null, '保存资料', () => save(false), 'outline'),
    action(null, '保存并插入', () => save(true), 'primary'),
  )
  function save(insert) {
    const data = Object.fromEntries(Object.entries(inputs).map(([k, field]) => [k, field.value.trim()]))
    if (data.banner && !/^https:\/\/[^/\s]+\/[^()\s]+$/i.test(data.banner))
      throw new Error('请使用完整 HTTPS 图片网址')
    const payload = JSON.stringify(data)
    localSet('profile', payload)
    if (localGet('profile') !== payload) throw new Error('浏览器未能保存资料')
    if (!insert) return toast('已保存公众号资料')
    const doc = get()
    const { account, column, banner, author, bio, posts, follow, signature } = data
    const has = (k) => new RegExp('^:::' + k + '(?:-| |$)', 'm').test(doc.text)
    const header = [banner ? '![图片](' + banner + ')' : '', column].filter(Boolean).join('\n')
    const start =
      !has('masthead') && (header || account)
        ? componentText('masthead', 'line', account && header ? account : '专栏', header || account)
        : ''
    const footer = []
    for (const [key, label, body] of [
      ['author', author || '作者介绍', bio],
      ['previous', '往期文章推荐', posts],
      ['follow', account || '关注我们', follow],
      ['signature', '署名', signature],
    ]) {
      if (body && !has(key)) footer.push(componentText(key, key === 'follow' ? 'frame' : 'line', label, body))
    }
    const { body } = splitTitle(doc.text)
    const prefix = doc.text.slice(0, doc.text.length - body.length)
    if (!doc.author && author) change({ author })
    if (start || footer.length) editor.replace(prefix + [start, body, ...footer].filter(Boolean).join('\n\n'))
    closeModal()
    exitFocus()
    setPane('editor')
    toast(start || footer.length ? '已插入资料，已存在的栏目保持原样' : '资料已保存，未重复插入')
  }
}
