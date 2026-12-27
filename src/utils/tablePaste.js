/**
 * 把从 Excel / 网页表格复制出的「制表符分隔文本」转换为 Markdown 管道表格。
 *
 * 两个关键约束：
 * 1. 列数以所有行的最大值为准，不能按首行截断，否则后续多出的列会被静默丢弃；
 * 2. 单元格内的 | 必须转义，否则粘贴后会破坏表格列结构。
 */

/**
 * @param {string} plain 制表符分隔的纯文本
 * @returns {string} Markdown 管道表格；行数不足时返回空串
 */
export function tabTextToMarkdownTable(plain) {
  if (!plain || typeof plain !== 'string') return ''

  const rows = plain
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((r) => r.trim())
  if (rows.length < 2) return ''

  const splitRows = rows.map((r) => r.split('\t').map((c) => c.trim().replace(/\|/g, '\\|')))
  const cols = Math.max(...splitRows.map((r) => r.length))

  const lines = splitRows.map((cells) => {
    while (cells.length < cols) cells.push('')
    return '| ' + cells.join(' | ') + ' |'
  })
  lines.splice(1, 0, '|' + ' --- |'.repeat(cols))
  return lines.join('\n')
}
