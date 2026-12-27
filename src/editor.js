import { EditorView, keymap, lineNumbers, placeholder, highlightActiveLineGutter } from '@codemirror/view'
import { EditorState, Prec, Transaction } from '@codemirror/state'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { GFM } from '@lezer/markdown'
import { markdown } from '@codemirror/lang-markdown'
import { defaultKeymap, history, historyKeymap, indentWithTab, redo, undo } from '@codemirror/commands'
import { search, searchKeymap, openSearchPanel } from '@codemirror/search'
import { $, on, menu, ask, all, toast, protect } from './ui.js'
import { tabTextToMarkdownTable } from './utils/tablePaste.js'

const highlight = HighlightStyle.define([
  { tag: tags.heading1, color: 'var(--ink)', fontSize: '1.32em', fontWeight: '700', lineHeight: '1.55' },
  {
    tag: [tags.heading2, tags.heading3, tags.heading4],
    color: 'var(--ink)',
    fontSize: '1.12em',
    fontWeight: '700',
  },
  { tag: tags.quote, color: 'var(--muted)' },
  { tag: tags.strong, fontWeight: '700', color: 'var(--ink)' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.link, color: 'var(--blue)' },
  { tag: tags.url, color: 'var(--muted)', fontFamily: 'Consolas, monospace', fontSize: '.92em' },
  { tag: tags.monospace, color: '#b4505f', fontFamily: 'Consolas, monospace' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.processingInstruction, color: 'var(--blue)' },
])
const phrases = {
  Find: '查找',
  Replace: '替换',
  next: '下一个',
  previous: '上一个',
  all: '全选',
  'match case': '区分大小写',
  regexp: '正则表达式',
  'by word': '全字匹配',
  replace: '替换',
  'replace all': '全部替换',
  close: '关闭',
}
const snippets = {
  bold: ['**', '**', '加粗文字'],
  italic: ['*', '*', '斜体文字'],
  strike: ['~~', '~~', '删除线'],
  code: ['`', '`', 'code'],
  block: ['\n```python\n', '\n```\n', 'print("Hello")'],
  formula: ['\n$$ ', ' $$\n', 'E = mc^2'],
  math: ['$', '$', 'x^2'],
  table: ['\n| ', ' | 内容 |\n| --- | --- |\n| 甲 | 说明 |\n| 乙 | 说明 |\n', '项目'],
  hr: ['\n---\n', '', ''],
}
const prefixes = { quote: '> ', bullet: '- ', ordered: '1. ', task: '- [ ] ' }
export function setupEditor({ change, files, pasteHTML, ai }) {
  const insert = (text, start = text.length, end = start) => {
    const { from, to } = view.state.selection.main
    view.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: from + start, head: from + end },
      scrollIntoView: true,
      userEvent: 'input',
    })
    view.focus()
  }
  function selected() {
    const { from, to } = view.state.selection.main
    return view.state.sliceDoc(from, to)
  }
  function md(key) {
    if (snippets[key]) {
      const [before, after, help] = snippets[key]
      const text = selected() || help
      insert(before + text + after, before.length, before.length + text.length)
    } else {
      const {
        doc,
        selection: {
          main: { from, to },
        },
      } = view.state
      const first = doc.lineAt(from),
        last = doc.lineAt(Math.max(from, to - 1))
      const changes = []
      for (let i = first.number; i <= last.number; i++) {
        const line = doc.line(i)
        const header = key.startsWith('h')
        const replace = header ? line.text.match(/^#{1,6}\s+/)?.[0] || '' : ''
        const prefix = header
          ? key === 'h0'
            ? ''
            : '#'.repeat(+key[1]) + ' '
          : key === 'ordered'
            ? i - first.number + 1 + '. '
            : prefixes[key]
        changes.push({ from: line.from, to: line.from + replace.length, insert: prefix })
      }
      view.dispatch({ changes, scrollIntoView: true, userEvent: 'input' })
      view.focus()
    }
    return true
  }
  function addLink(image = false) {
    const text = selected() || (image ? '图片' : '链接文字')
    ask(
      image ? '插入网络图片' : '插入链接',
      image ? '图片网址' : '网页地址或论文 DOI',
      'https://',
      (url) => {
        if (!image) url = url.replace(/^(?:doi:\s*)?(10\.\d{4,9}\/\S+)$/i, 'https://doi.org/$1')
        if (!/^https?:\/\/[^/\s]+/i.test(url)) return toast('请输入完整的 http 或 https 地址', true)
        const prefix = image ? '![' : '['
        insert(`${prefix}${text}](${url.replaceAll(' ', '%20')})`, prefix.length, prefix.length + text.length)
      },
      '插入',
    )
    return true
  }
  function paste(e) {
    const data = e.clipboardData
    if (!data) return false
    const plain = data.getData('text/plain')
    const html = data.getData('text/html')
    const table =
      plain.includes('\t') &&
      plain
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .every((s) => s.includes('\t'))
    if (table) {
      const rows = tabTextToMarkdownTable(plain)
      if (rows) {
        insert('\n' + rows + '\n')
        return true
      }
    }
    if (data.files.length) {
      protect(files)([...data.files])
      return true
    }
    if (
      html &&
      !/^(?:#{1,6} |```|[-*] |\|.+\|)/m.test(plain) &&
      /<(?:h[1-6]|ul|ol|table|blockquote|pre|img|strong|em|a\s+href)\b/i.test(html)
    ) {
      const text = pasteHTML(html)
      if (text) {
        insert(text)
        return true
      }
    }
    return false
  }
  const extensions = [
    lineNumbers(),
    history(),
    highlightActiveLineGutter(),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({ 'aria-label': 'Markdown 原文', spellcheck: 'false' }),
    placeholder('输入或粘贴文章，也可以拖入 Markdown 文件和图片…'),
    EditorState.phrases.of(phrases),
    search({ top: true }),
    markdown({ extensions: [GFM] }),
    syntaxHighlighting(highlight),
    Prec.highest(
      keymap.of([
        { key: 'Mod-b', run: () => md('bold') },
        { key: 'Mod-i', run: () => md('italic') },
        { key: 'Mod-k', run: () => addLink() },
      ]),
    ),
    keymap.of([...historyKeymap, ...searchKeymap, ...defaultKeymap, indentWithTab]),
    EditorView.domEventHandlers({ paste }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) change(update.state.doc.toString())
    }),
  ]
  const state = (doc) => EditorState.create({ doc, extensions })
  const view = new EditorView({ state: state(''), parent: $('cm') })
  on('undo', () => {
    undo(view)
    view.focus()
  })
  on('redo', () => {
    redo(view)
    view.focus()
  })
  on('link', () => addLink())
  on('search', () => openSearchPanel(view))
  on('headings', () =>
    menu(
      $('headings'),
      ['正文', '一级标题', '二级标题', '三级标题', '四级标题'].map((name, i) => [
        i ? 'Heading' + i : 'Pilcrow',
        name,
        () => md('h' + i),
        '#'.repeat(i),
      ]),
    ),
  )
  on('image', () =>
    menu($('image'), [
      ['FileImage', '选择本地图片', () => $('photo').click()],
      ['Link2', '使用网络图片', () => addLink(true)],
    ]),
  )
  on('inserts', () =>
    menu($('inserts'), [
      ['Sigma', '独立公式', () => md('formula'), '$$'],
      ['Sigma', '行内公式', () => md('math'), '$'],
      ['CodeXml', '代码块', () => md('block')],
      ['CodeXml', '行内代码', () => md('code')],
      ['ListChecks', '任务清单', () => md('task')],
      ['ListOrdered', '有序列表', () => md('ordered')],
      ['Strikethrough', '删除线', () => md('strike')],
      ['SeparatorHorizontal', '分隔线', () => md('hr')],
      null,
      ['Sparkles', 'AI 辅助', ai],
    ]),
  )
  all('[data-md]').forEach((b) => (b.onclick = () => md(b.dataset.md)))
  return {
    view,
    selected,
    insert,
    replace(text, pos) {
      view.dispatch({
        ...(pos != null ? { selection: { anchor: pos }, scrollIntoView: true } : {}),
        changes: { from: 0, to: view.state.doc.length, insert: text },
        annotations: Transaction.userEvent.of('input'),
      })
    },
    load(text) {
      view.setState(state(text))
      view.scrollDOM.scrollTop = 0
    },
    jump(line, select = false) {
      const l = view.state.doc.line(Math.min(view.state.doc.lines, Math.max(1, Number(line))))
      view.dispatch({
        selection: { anchor: l.from, head: select ? l.to : l.from },
        effects: EditorView.scrollIntoView(l.from, { y: 'center' }),
      })
      view.focus()
    },
    focus: () => view.focus(),
  }
}
export function syncScroll(editor, preview, enabled) {
  const source = editor.view.scrollDOM
  let owner,
    frame,
    ignoreUntil = 0
  function bind(a, b) {
    a.addEventListener(
      'scroll',
      () => {
        if (
          performance.now() < ignoreUntil ||
          !enabled() ||
          (owner && owner !== a) ||
          !a.clientHeight ||
          !b.clientHeight
        )
          return
        const max = a.scrollHeight - a.clientHeight
        if (max <= 0) return
        owner = a
        b.scrollTop = (a.scrollTop / max) * (b.scrollHeight - b.clientHeight)
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => (owner = null))
        })
      },
      { passive: true },
    )
  }
  bind(source, preview)
  bind(preview, source)
  return () => {
    ignoreUntil = performance.now() + 350
  }
}
