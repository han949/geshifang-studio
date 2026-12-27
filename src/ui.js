import {
  createElement,
  Plus,
  Minus,
  FolderOpen,
  History,
  Moon,
  Sun,
  CircleHelp,
  Download,
  ChevronDown,
  ClipboardCheck,
  Copy,
  SquarePen,
  FileUp,
  Search,
  Maximize2,
  Minimize2,
  Undo2,
  Redo2,
  Heading,
  Bold,
  Italic,
  Strikethrough,
  TextQuote,
  List,
  ListOrdered,
  Link2,
  Link2Off,
  Image,
  Table2,
  CodeXml,
  Ellipsis,
  Eye,
  Monitor,
  Smartphone,
  Palette,
  RotateCcw,
  ChevronRight,
  SlidersHorizontal,
  BookmarkPlus,
  X,
  Check,
  CloudCheck,
  CloudOff,
  FileText,
  FileCode2,
  FileArchive,
  Printer,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Type,
  NotebookText,
  ListChecks,
  Sigma,
  Sparkles,
  Trash2,
  FilePlus2,
  ExternalLink,
  CircleCheck,
  TriangleAlert,
  FileImage,
  BookOpen,
  ArchiveRestore,
  FileDown,
  TextCursorInput,
  EllipsisVertical,
  Pencil,
  Clipboard,
  Pilcrow,
  SeparatorHorizontal,
  FileInput,
  ListTree,
  Text,
  ClipboardCopy,
} from 'lucide'
const icons = {
  Plus,
  Minus,
  FolderOpen,
  History,
  Moon,
  Sun,
  CircleHelp,
  Download,
  ChevronDown,
  ClipboardCheck,
  Copy,
  SquarePen,
  FileUp,
  Search,
  Maximize2,
  Minimize2,
  Undo2,
  Redo2,
  Heading,
  Bold,
  Italic,
  Strikethrough,
  TextQuote,
  List,
  ListOrdered,
  Link2,
  Link2Off,
  Image,
  Table2,
  CodeXml,
  Ellipsis,
  Eye,
  Monitor,
  Smartphone,
  Palette,
  RotateCcw,
  ChevronRight,
  SlidersHorizontal,
  BookmarkPlus,
  X,
  Check,
  CloudCheck,
  CloudOff,
  FileText,
  FileCode2,
  FileArchive,
  Printer,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Type,
  NotebookText,
  ListChecks,
  Sigma,
  Sparkles,
  Trash2,
  FilePlus2,
  ExternalLink,
  CircleCheck,
  TriangleAlert,
  FileImage,
  BookOpen,
  ArchiveRestore,
  FileDown,
  TextCursorInput,
  EllipsisVertical,
  Pencil,
  Clipboard,
  Pilcrow,
  SeparatorHorizontal,
  FileInput,
  ListTree,
  Text,
  ClipboardCopy,
}
export const $ = (id) => document.getElementById(id)
export const all = (selector, root = document) => [...root.querySelectorAll(selector)]
export function icon(name, cls = '') {
  return createElement(icons[name], { class: cls, 'aria-hidden': 'true' })
}
export function hydrate(root = document) {
  all('i[data-icon]', root).forEach((i) => i.replaceWith(icon(i.dataset.icon, i.className)))
  for (const b of all('button[title]', root))
    if (!b.getAttribute('aria-label') && !b.textContent.trim()) b.setAttribute('aria-label', b.title)
}
export function el(tag, cls, text) {
  const element = document.createElement(tag)
  if (cls) element.className = cls
  if (text != null) element.textContent = text
  return element
}
export function action(name, label, handler, cls = '') {
  const b = el('button', cls, label)
  if (name) b.prepend(icon(name))
  b.addEventListener('click', protect(handler))
  return b
}
export const protect = (handler) => async (e) => {
  try {
    return await handler(e)
  } catch (error) {
    console.error(error)
    toast(error.message || '操作失败，请重试', true)
  }
}
export function on(id, handler, event = 'click') {
  $(id).addEventListener(event, protect(handler))
}
let timer
export function toast(message, warn = false) {
  clearTimeout(timer)
  const box = $('toast')
  box.hidden = false
  box.classList.toggle('warn', warn)
  box.replaceChildren(icon(warn ? 'TriangleAlert' : 'CircleCheck'), document.createTextNode(message))
  timer = setTimeout(() => (box.hidden = true), warn ? 5200 : 3000)
}
export function closeModal() {
  $('dialog').close()
}
export function modal(title, html = '') {
  closeMenu()
  $('dialog-title').textContent = title
  const content = $('modal')
  content.innerHTML = html
  hydrate(content)
  if (!$('dialog').open) $('dialog').showModal()
  $('dialog').append($('toast'))
  content.scrollTop = 0
  return content
}
export function ask(title, label, value, handler, caption = '确定') {
  const body = modal(title, '<label class="field"><span></span><input id="answer" maxlength="160"></label>')
  body.querySelector('span').textContent = label
  const input = $('answer')
  input.value = value
  const ok = action(
    'Check',
    caption,
    async () => {
      if (!input.value.trim()) return toast('请先输入内容', true)
      closeModal()
      await handler(input.value.trim())
    },
    'primary',
  )
  body.append(ok)
  input.select()
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      ok.click()
    }
  }
}
let anchor
function closeMenu() {
  $('menu').hidden = true
  if (anchor) anchor.removeAttribute('aria-expanded')
  anchor = null
}
export function menu(target, entries) {
  if (anchor === target) return closeMenu()
  closeMenu()
  anchor = target
  target.setAttribute('aria-expanded', 'true')
  const panel = $('menu')
  panel.replaceChildren()
  for (const entry of entries) {
    if (!entry) {
      panel.append(el('hr'))
      continue
    }
    const [symbol, label, run, hint] = entry
    const button = action(symbol, label, () => {
      closeMenu()
      return run()
    })
    if (hint) button.append(el('kbd', '', hint))
    panel.append(button)
  }
  panel.hidden = false
  const rect = target.getBoundingClientRect()
  panel.style.left = Math.max(8, Math.min(rect.left, innerWidth - panel.offsetWidth - 10)) + 'px'
  panel.style.top = Math.max(8, Math.min(rect.bottom + 6, innerHeight - panel.offsetHeight - 10)) + 'px'
}
export function initUI() {
  hydrate()
  on('close', closeModal)
  $('dialog').addEventListener('click', (e) => {
    if (e.target !== $('dialog')) return
    const rect = e.target.getBoundingClientRect()
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      closeModal()
  })
  $('dialog').addEventListener('close', () => {
    if (!$('dialog').open) {
      document.body.append($('toast'))
      $('modal').replaceChildren()
    }
  })

  document.addEventListener('pointerdown', (e) => {
    if (!anchor?.contains(e.target) && !$('menu').contains(e.target)) closeMenu()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu()
    if (anchor && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      const items = all('button', $('menu'))
      const index = items.indexOf(document.activeElement)
      items[(items.length + index + (e.key === 'ArrowDown' ? 1 : -1)) % items.length]?.focus()
    }
  })
  window.addEventListener('resize', closeMenu)
}
