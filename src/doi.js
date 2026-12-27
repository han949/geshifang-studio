export function normalizeDOI(input) {
  let text = String(input || '')
    .trim()
    .replace(/^doi\s*:\s*/i, '')
  if (/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i.test(text)) {
    text = text.replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i, '').split(/[?#]/)[0]
    try {
      text = decodeURIComponent(text)
    } catch {
      return ''
    }
  }
  return /^10\.\d{4,9}\/[^\s<>"\u0000-\u001f]+$/i.test(text) ? text.toLowerCase() : ''
}
export function canonicalLink(href) {
  const doi = normalizeDOI(href)
  return doi ? 'https://doi.org/' + encodeURI(doi).replace(/[?#]/g, encodeURIComponent) : href
}
