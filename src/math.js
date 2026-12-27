let startup
const cache = new Map()
function engine() {
  if (startup) return startup
  window.MathJax = {
    startup: { typeset: false },
    svg: { fontCache: 'none' },
    // 禁用会发出额外请求的宏包加载。
    tex: { packages: ['base', 'ams', 'newcommand', 'noundefined'], maxBuffer: 8000, maxMacros: 1000 },
    options: { enableMenu: false },
  }
  startup = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const inline = document.getElementById('bundled-math')
    script.src = inline
      ? URL.createObjectURL(
          new Blob([Uint8Array.from(atob(inline.textContent), (c) => c.charCodeAt(0))], {
            type: 'text/javascript',
          }),
        )
      : './math.js'
    script.onload = () => {
      if (inline) URL.revokeObjectURL(script.src)
      resolve(window.MathJax.startup.promise)
    }
    script.onerror = () => reject(new Error('公式组件加载失败'))
    document.head.append(script)
  })
  return startup
}
async function rasterize(tex, display) {
  await engine()
  if (tex.length > 5000) throw new Error('公式过长')
  const result = window.MathJax.tex2svg(tex, { display, em: 16, ex: 8, containerWidth: 560 })
  const svg = result.querySelector('svg')
  if (!svg || svg.querySelector('[data-mml-node="merror"],[data-mjx-error],image,foreignObject'))
    throw new Error('公式语法错误')
  const width = Math.ceil(parseFloat(svg.getAttribute('width')) * 8)
  const height = Math.ceil(parseFloat(svg.getAttribute('height')) * 8)
  if (width < 1 || height < 1 || width > 3500 || height > 1200) throw new Error('公式尺寸异常')
  svg.setAttribute('width', width * 3)
  svg.setAttribute('height', height * 3)
  svg.setAttribute('color', '#202836')
  const image = new Image()
  image.src =
    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width * 3
  canvas.height = height * 3
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0)
  return { url: canvas.toDataURL(), width, offset: svg.style.verticalAlign }
}
export async function drawFormula(node) {
  const tex = node.dataset.math
  const display = node.tagName === 'P'
  const key = [display, tex].join(':')
  try {
    if (!cache.has(key)) {
      if (cache.size > 120) cache.delete(cache.keys().next().value)
      cache.set(key, rasterize(tex, display))
    }
    const { url, width, offset } = await cache.get(key)
    const img = new Image()
    img.alt = tex
    img.src = url
    img.dataset.formula = ''
    img.style.cssText = `width:${width}px;max-width:100%;height:auto;vertical-align:${display ? 'middle' : offset || 'baseline'};`
    node.replaceChildren(img)
    node.removeAttribute('data-math')
  } catch {
    node.dataset.formulaError = ''
    node.textContent = (display ? '$$' : '$') + tex + (display ? '$$' : '$')
  }
}
