import { readFile } from 'node:fs/promises'
const { packages } = JSON.parse(await readFile('package-lock.json', 'utf8'))
const notices = new Map()
for (const [dir, entry] of Object.entries(packages)) {
  if (!dir || entry.dev) continue
  const text = (await readFile(dir + '/LICENSE', 'utf8')).trim()
  if (!notices.has(text)) notices.set(text, [])
  notices.get(text).push(dir.slice('node_modules/'.length) + ' ' + entry.version)
}
export const licenses = [
  'GeshiFang Studio · https://github.com/han949/geshifang-studio\nBased on https://github.com/moduwusuowei/geshifang',
  (await readFile('LICENSE', 'utf8')).trim(),
  ...Array.from(notices, ([text, packages]) => packages.join(', ') + '\n\n' + text),
].join('\n\n--------------------------------\n\n')
