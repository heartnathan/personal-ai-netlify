// 串流保護：上游在半路斷線、拋錯或長時間沒有任何位元組時，
// 不再讓瀏覽器只看到「network error」或永遠轉圈，而是送出一個看得懂的 {error} 事件後正常結束。
// 用在 /api/chat 回給瀏覽器的最後一層（伺服器保存也會收到同一段錯誤，不會存成半截空白）。

export const STREAM_IDLE_MS = 120_000

export function streamIdleMs(env = {}) {
  const n = Number(env && env.STREAM_IDLE_SECONDS)
  return Number.isFinite(n) && n >= 10 ? Math.min(600, n) * 1000 : STREAM_IDLE_MS
}

function errorEvent(message, code) {
  return `data: ${JSON.stringify({ error: { message, code } })}\n\ndata: [DONE]\n\n`
}

/**
 * @param {ReadableStream<Uint8Array>} stream
 * @param {{ idleMs?: number, log?: (msg: string) => void }} [opts]
 */
export function guardStream(stream, { idleMs = STREAM_IDLE_MS, log = (m) => console.error(m) } = {}) {
  if (!stream) return stream
  const enc = new TextEncoder()
  const dec = new TextDecoder()
  const reader = stream.getReader()
  let closed = false
  let sawData = false // 有沒有出現過任何 data: 行
  let tail = ''
  let head = '' // 還沒看到 data: 之前的前 4KB，用來辨認「用 SSE 標頭回傳的 JSON 錯誤」
  const fail = (controller, message, code) => {
    if (closed) return
    closed = true
    log(`chat stream ${code}: ${message}`)
    try { controller.enqueue(enc.encode('\n' + errorEvent(message, code))) } catch {}
    try { controller.close() } catch {}
    try { Promise.resolve(reader.cancel()).catch(() => {}) } catch {}
  }
  return new ReadableStream({
    async pull(controller) {
      if (closed) return
      let timer
      const idle = new Promise((resolve) => {
        timer = setTimeout(() => resolve({ idle: true }), idleMs)
      })
      try {
        const r = await Promise.race([reader.read(), idle])
        if (r.idle) {
          fail(controller, `供應商超過 ${Math.round(idleMs / 1000)} 秒沒有回傳任何內容，已中止。可稍後重試或換一個模型。`, 'upstream_idle')
          return
        }
        if (r.done) {
          if (!sawData && head.trim()) {
            fail(controller, nonSseMessage(head), 'upstream_not_sse')
            return
          }
          closed = true
          controller.close()
          return
        }
        if (!sawData) {
          const text = dec.decode(r.value, { stream: true })
          if (head.length < 4096) head += text
          tail = (tail + text).slice(-64) // 跨片段的「data:」也找得到
          if (/(^|\n)\s*data:/.test(head) || /(^|\n)\s*data:/.test(tail)) sawData = true
        }
        controller.enqueue(r.value)
      } catch (err) {
        const detail = err && err.message ? String(err.message).slice(0, 200) : String(err || '')
        fail(controller, `與供應商的連線在回答途中中斷${detail ? `（${detail}）` : ''}，回答可能不完整。`, 'upstream_stream_error')
      } finally {
        clearTimeout(timer)
      }
    },
    cancel(reason) {
      closed = true
      try { Promise.resolve(reader.cancel(reason)).catch(() => {}) } catch {}
    },
  })
}

// 上游宣稱是串流卻沒有任何 data: 行（常見於代理把 JSON 錯誤用 text/event-stream 回傳）
export function nonSseMessage(text) {
  const t = String(text || '').trim()
  try {
    const j = JSON.parse(t)
    const m = j && (j.error && (j.error.message || j.error) || j.message || j.detail)
    if (m) return '供應商錯誤：' + (typeof m === 'string' ? m : JSON.stringify(m)).slice(0, 300)
  } catch {}
  return '供應商回傳的不是串流格式：' + t.replace(/\s+/g, ' ').slice(0, 200)
}
