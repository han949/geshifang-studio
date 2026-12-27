import { systemPrompt, userPromptTemplate } from '../config/promptConfig.js'

const CHAT_API = '/api/chat'
const STATUS_API = '/api/status'

let aiEnabledCache = null

/**
 * 查询服务端是否已配置 API Key（结果缓存，页面生命周期内只查一次）
 * @returns {Promise<boolean>}
 */
export async function hasApiKey() {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) return false
  if (aiEnabledCache !== null) return aiEnabledCache
  try {
    const res = await fetch(STATUS_API)
    if (!res.ok) {
      aiEnabledCache = false
      return false
    }
    const data = await res.json()
    aiEnabledCache = !!data.aiEnabled
  } catch {
    aiEnabledCache = false
  }
  return aiEnabledCache
}

export class DeepSeekTypesetError extends Error {
  constructor(message, code) {
    super(message)
    this.name = 'DeepSeekTypesetError'
    this.code = code
  }
}

/**
 * 通过本地代理调用 DeepSeek 对话接口
 * @param {Array<{role: string, content: string}>} messages
 * @param {{temperature?: number, max_tokens?: number}} [options]
 * @returns {Promise<string>}
 */
export async function chat(messages, options = {}) {
  let response
  try {
    response = await fetch(CHAT_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, ...options }),
    })
  } catch (err) {
    throw new DeepSeekTypesetError('无法连接本地服务，请确认已通过 npm start 启动', 'NETWORK_FAIL')
  }

  if (!response.ok) {
    const status = response.status
    if (status === 503) {
      throw new DeepSeekTypesetError('API Key 未配置，请设置环境变量 DEEPSEEK_API_KEY ', 'NO_KEY')
    } else if (status === 401) {
      throw new DeepSeekTypesetError('API Key 无效或已过期，请检查配置', 'AUTH_FAIL')
    } else if (status === 429) {
      throw new DeepSeekTypesetError('请求过于频繁，请稍后重试', 'RATE_LIMIT')
    } else {
      throw new DeepSeekTypesetError(`API 请求失败 (${status})，请重试`, 'API_ERROR')
    }
  }

  const data = await response.json()
  if (!data.choices || !data.choices[0] || !data.choices[0].message) {
    throw new DeepSeekTypesetError('API 返回格式异常', 'PARSE_ERROR')
  }
  if (data.choices[0].finish_reason === 'length')
    throw new DeepSeekTypesetError('输出被截断，请分段处理', 'TRUNCATED')
  return data.choices[0].message.content
}

/**
 * AI 排版保留 Markdown，由本地排版引擎负责样式。
 * @param {string} text - 原始 Markdown 文本
 * @returns {Promise<string>} - 整理后的 Markdown
 */
export async function formatWithAI(text) {
  // 使用函数形式替换，避免文章中的 $&、$' 等被 replace 解析为特殊模式
  const userPrompt = userPromptTemplate.replace('{{text}}', () => text)
  return await chat(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { temperature: 0.3, max_tokens: 8192 },
  )
}
