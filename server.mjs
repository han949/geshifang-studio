import { handleZotero } from './zotero.mjs'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('./dist/', import.meta.url))
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.txt': 'text/plain',
  '.png': 'image/png',
}
const key = process.env.DEEPSEEK_API_KEY
const json = (res, code, data) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

async function api(req, res, url) {
  if (url === '/api/zotero') return handleZotero(req, res, json)
  if (url === '/api/status' && req.method === 'GET') return json(res, 200, { aiEnabled: !!key })
  if (url !== '/api/chat' || req.method !== 'POST') return json(res, 404, {})
  if (
    req.headers.origin !== 'http://' + req.headers.host ||
    !/^application\/json\b/i.test(req.headers['content-type'] || '')
  ) {
    return json(res, 403, {})
  }
  if (!key) return json(res, 503, {})
  let body = ''
  req.setEncoding('utf8')
  for await (const part of req) {
    body += part
    if (body.length > 200000) return json(res, 413, {})
  }
  let messages
  try {
    messages = JSON.parse(body).messages
  } catch {
    return json(res, 400, {})
  }
  if (
    !Array.isArray(messages) ||
    !messages.length ||
    !messages.every((m) => ['system', 'user'].includes(m?.role) && typeof m.content === 'string')
  ) {
    return json(res, 400, {})
  }
  try {
    const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(90000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
        temperature: 0.3,
        max_tokens: 8192,
        messages,
      }),
    })
    if (!response.ok) return json(res, response.status, {})
    const data = await response.json()
    json(res, 200, { choices: data.choices })
  } catch {
    json(res, 502, {})
  }
}

export const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  try {
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host || '')) return json(res, 403, {})
    const path = decodeURIComponent(req.url.split('?')[0])
    if (path.startsWith('/api/')) return await api(req, res, path)
    if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, {})
    const file = resolve(root, path === '/' ? 'index.html' : '.' + path)
    const type = mime[extname(file)]
    if (
      !type ||
      !file.startsWith(root) ||
      file.includes('\0') ||
      file
        .slice(root.length)
        .split(sep)
        .some((s) => s.startsWith('.'))
    )
      return json(res, 404, {})
    const data = await readFile(file)
    res.writeHead(200, {
      'Content-Type': type.startsWith('image/') ? type : type + '; charset=utf-8',
      'Cache-Control': 'no-cache',
    })
    res.end(data)
  } catch {
    json(res, 404, {})
  }
})
let port = Number(process.env.PORT ?? 8899)
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && !process.env.PORT && port < 8909) server.listen(++port, '127.0.0.1')
  else {
    console.error(e.message)
    process.exitCode = 1
  }
})
server.on('listening', () => {
  const home = 'http://localhost:' + server.address().port + '/'
  console.log('格式坊  ' + home)
  if (process.env.GS_OPEN === '1' && process.platform === 'win32') {
    const open = spawn(
      resolve(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe'),
      ['url.dll,FileProtocolHandler', home],
      { windowsHide: true, stdio: 'ignore' },
    )
    open.on('error', () => console.log('请用浏览器打开 ' + home))
    open.unref()
  }
})
server.listen(port, '127.0.0.1')
