// 各家供應商真實串流格式的怪癖（test/fixtures/streams/*.sse），從伺服器 /api/chat 一路跑到畫面。
// 每份資料都用固定種子切成 1～40 位元組的隨機片段送出（會切斷 UTF-8 多位元組字元與 data: 行），
// 模擬網路分段到達。新增供應商怪癖時：加一份 .sse 與一筆下方的案例即可。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { createEntity } from '../src/repo/entities.js'
import { textFromSse } from '../src/chat.js'
import { boot, makeDb, root, waitFor } from './helpers/frontend-harness.mjs'

const fixture = (name) => fs.readFileSync(path.join(root, 'test/fixtures/streams', name))

function chunked(bytes, seed = 7) {
  let s = seed
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s }
  let i = 0
  return new ReadableStream({
    pull(c) {
      if (i >= bytes.length) { c.close(); return }
      const n = 1 + (rnd() % 40)
      c.enqueue(bytes.slice(i, i + n))
      i += n
    },
  })
}

const TEXT_CASES = [
  ['openai-text.sse', '台北今天晴，最高 28°C。'],
  ['deepseek-reasoning.sse', '答案是 42。'],
  ['openrouter-crlf-keepalive.sse', '第一句。第二句。'],
  ['ollama-text.sse', '哈囉！'],
  ['azure-filter.sse', 'Azure 回答'],
]

for (const [file, expected] of TEXT_CASES) {
  test(`stream ${file}: full answer shown and saved`, async () => {
    const env = await boot(() => chunked(fixture(file)))
    try {
      env.send('你好')
      await waitFor(() => env.lastAi().includes(expected))
      assert.doesNotMatch(env.lastAi(), /錯誤|中斷|沒有回傳/)
      assert.doesNotMatch(env.lastAi(), /使用者問天氣/) // 推理內容不顯示成回答
      await waitFor(() => (env.w.localStorage.getItem('ta_ai_chats') || '').includes(expected))
      assert.ok(!env.clientErrors.some((e) => /Truncated/.test(e.where)), JSON.stringify(env.clientErrors))
    } finally { await env.close() }
  })
}

test('textFromSse (server-side save) handles CRLF, keep-alive comments and data: without space', () => {
  assert.equal(textFromSse(fixture('openrouter-crlf-keepalive.sse').toString('utf8')), '第一句。第二句。')
  assert.equal(textFromSse(fixture('deepseek-reasoning.sse').toString('utf8')), '答案是 42。')
})

const TOOL_CASES = [
  ['openai-parallel-tools.sse', ['docs__list', 'docs__search']],
  ['gemini-parallel-noindex.sse', ['docs__list', 'docs__search']],
  ['vllm-tools-noid.sse', ['docs__list', 'docs__search']],
  ['mistral-tool.sse', ['docs__list']],
]

for (const [file, names] of TOOL_CASES) {
  test(`stream ${file}: tool calls parsed, each result sent back with a unique tool_call_id`, async () => {
    const db = await makeDb()
    await createEntity(db, 'projects', { id: 'p1', name: '家' })
    await createEntity(db, 'documents', { id: 'd1', title: '寵物筆記', content: '家裡的貓叫小花。', project_id: 'p1' })
    const env = await boot((body, n) => chunked(fixture(n === 1 ? file : 'answer-after-tools.sse'), n), { db })
    try {
      env.send('我的貓叫什麼？')
      await waitFor(() => env.allAi().includes('貓叫小花。'), 20000)
      const second = env.upstreamBodies[1]
      assert.ok(second, '應該有第二次上游請求')
      const asst = second.messages.find((m) => m.role === 'assistant' && Array.isArray(m.tool_calls))
      assert.deepEqual(asst.tool_calls.map((c) => c.function.name), names)
      for (const c of asst.tool_calls) assert.doesNotThrow(() => JSON.parse(c.function.arguments), c.function.arguments)
      const ids = asst.tool_calls.map((c) => c.id)
      assert.ok(ids.every((id) => typeof id === 'string' && id.length > 0), '每個工具呼叫都要有 id：' + JSON.stringify(ids))
      assert.equal(new Set(ids).size, ids.length, 'id 不可重複')
      const toolMsgs = second.messages.filter((m) => m.role === 'tool')
      assert.deepEqual(toolMsgs.map((m) => m.tool_call_id), ids)
      assert.ok(toolMsgs.some((m) => /小花|d1/.test(m.content)), JSON.stringify(toolMsgs))
    } finally { await env.close() }
  })
}

test('stream openrouter-midstream-error.sse: partial text kept, provider error shown', async () => {
  const env = await boot(() => chunked(fixture('openrouter-midstream-error.sse')))
  try {
    env.send('你好')
    await waitFor(() => /Provider returned error/.test(env.lastAi()))
    assert.match(env.lastAi(), /前面/)
  } finally { await env.close() }
})

test('stream proxy-json-error.sse: JSON error body labelled as SSE becomes a readable error', async () => {
  const env = await boot(() => chunked(fixture('proxy-json-error.sse')))
  try {
    env.send('你好')
    await waitFor(() => /Invalid API key provided/.test(env.lastAi()))
  } finally { await env.close() }
})

test('stream openai-length.sse: answer cut by the output limit is shown with a note', async () => {
  const env = await boot(() => chunked(fixture('openai-length.sse')))
  try {
    env.send('你好')
    await waitFor(() => /這段回答寫到一半/.test(env.lastAi()))
    await waitFor(() => /輸出長度上限/.test(env.lastAi()))
  } finally { await env.close() }
})
