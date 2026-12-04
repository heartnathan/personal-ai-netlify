// 穩定化：產物與原始檔一致、串流保護（半路斷線／長時間無回應）、前端錯誤回報、
// 空回答與連線提早結束時給出看得懂的訊息，而不是空白泡泡。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { JSDOM } from 'jsdom'
import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'

import app from '../src/app.js'
import { createSession } from '../src/auth.js'
import { guardStream } from '../src/stream_guard.js'
import { extractAssets } from '../scripts/extract-assets.mjs'
import { readWebSource, webScriptFiles } from '../scripts/web-source.mjs'

const root = path.resolve(new URL('..', import.meta.url).pathname)
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitFor(fn, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(40) }
  throw new Error('timeout waiting for condition')
}
const enc = new TextEncoder()
async function readAll(stream) {
  const r = stream.getReader(); const dec = new TextDecoder(); let s = ''
  for (;;) { const { done, value } = await r.read(); if (done) return s; s += dec.decode(value, { stream: true }) }
}

// ---- 建置防呆 ----

test('build: committed public/assets/app.js matches the frontend source in src/web/ (do not edit the build output by hand)', () => {
  const { js } = extractAssets(readWebSource())
  const committed = read('public/assets/app.js')
  assert.ok(committed === js, 'public/assets/app.js 與 src/web/ 原始檔不一致：請改 src/web/ 後執行 npm run build，不要直接改產物')
})

test('build: app.js parses as JavaScript', () => {
  const { js } = extractAssets(readWebSource())
  assert.doesNotThrow(() => new vm.Script(js, { filename: 'app.js' }))
})

test('build: src/web layout — single-file source is gone, script parts are ordered and non-empty', () => {
  assert.ok(!fs.existsSync(path.join(root, 'src/web_decoded.html')), '前端已拆到 src/web/，不要再新增 src/web_decoded.html')
  const files = webScriptFiles()
  assert.ok(files.length >= 10)
  assert.ok(files[0].startsWith('00-'))
  for (const f of files) assert.ok(read('src/web/js/' + f).trim().length > 0, f + ' 是空的')
  assert.ok(read('src/web/js/' + files[0]).startsWith('(function() {'))
  assert.ok(read('src/web/js/' + files[files.length - 1]).trimEnd().endsWith('})();'))
})

// ---- 串流保護 ----

test('guardStream: passes bytes through unchanged', async () => {
  const src = new ReadableStream({ start(c) { c.enqueue(enc.encode('data: {"content":"a"}\n\n')); c.enqueue(enc.encode('data: [DONE]\n\n')); c.close() } })
  assert.equal(await readAll(guardStream(src, { log() {} })), 'data: {"content":"a"}\n\ndata: [DONE]\n\n')
})

test('guardStream: upstream error mid-stream becomes an {error} event + [DONE]', async () => {
  let n = 0
  const src = new ReadableStream({ pull(c) { if (n++ === 0) c.enqueue(enc.encode('data: {"content":"半"}\n\n')); else c.error(new Error('socket hang up')) } })
  const out = await readAll(guardStream(src, { log() {} }))
  assert.match(out, /"content":"半"/)
  assert.match(out, /upstream_stream_error/)
  assert.match(out, /socket hang up/)
  assert.ok(out.trimEnd().endsWith('data: [DONE]'))
})

test('guardStream: no bytes for idleMs becomes an upstream_idle error', async () => {
  const src = new ReadableStream({ pull() { return new Promise(() => {}) } })
  const out = await readAll(guardStream(src, { idleMs: 50, log() {} }))
  assert.match(out, /upstream_idle/)
  assert.ok(out.trimEnd().endsWith('data: [DONE]'))
})

// ---- 前端錯誤回報端點 ----

const envBase = () => ({ APP_PASSWORD: 'pw', AUTH_SECRET: 'test-secret-that-is-long-enough-123456', ENCRYPTION_KEY: Buffer.alloc(32, 4).toString('base64') })

test('POST /api/client-error: requires login, logs clipped entries', async () => {
  const env = envBase()
  const post = (headers, body) => app.fetch(new Request('https://example.com/api/client-error', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://example.com', ...headers }, body: JSON.stringify(body) }), env)
  assert.equal((await post({}, { message: 'x' })).status, 401)
  const cookie = `__Host-session=${encodeURIComponent(await createSession(env, 1))}`
  const logged = []
  const orig = console.error
  console.error = (...a) => logged.push(a.join(' '))
  try {
    const res = await post({ cookie }, { errors: [{ where: 'stream', message: 'boom'.repeat(300), stack: 'at x' }] })
    assert.equal(res.status, 200)
  } finally { console.error = orig }
  const line = logged.find((l) => l.startsWith('[client-error]'))
  assert.ok(line)
  assert.match(line, /"where":"stream"/)
  assert.ok(JSON.parse(line.slice('[client-error] '.length)).message.length <= 500)
})

// ---- 前端（jsdom）：錯誤要看得見 ----

async function makeDb() {
  const pg = new PGlite({ extensions: { pg_trgm } })
  await pg.exec(read('db/migrations/0001_init.sql'))
  await pg.exec(read('db/migrations/0003_model_kinds.sql'))
  return {
    query: async (text, params = []) => (await pg.query(text, params)).rows,
    tx: (st) => pg.transaction(async (t) => { const out = []; for (const [q, p] of st) out.push((await t.query(q, p || [])).rows); return out }),
  }
}

async function boot(upstreamFn) {
  const db = await makeDb()
  const env = { ...envBase(), __db: db }
  const cookie = `__Host-session=${encodeURIComponent(await createSession(env, 1))}`
  const clientErrors = []
  const serverCall = async (url, init = {}) => {
    const headers = new Headers(init.headers || {})
    headers.set('cookie', cookie)
    if (init.method && init.method !== 'GET') headers.set('origin', 'https://example.com')
    if (String(url).includes('/api/client-error')) clientErrors.push(...JSON.parse(init.body).errors)
    return app.fetch(new Request(new URL(url, 'https://example.com/'), { method: init.method || 'GET', headers, body: init.body }), env)
  }
  const prov = await (await serverCall('/api/providers', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: '自建', base_url: 'https://llm.example.com/v1', models: ['m1'] }) })).json()
  const pid = prov.provider.id
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body)
    if (body.stream === false) return Response.json({ choices: [{ message: { content: '{"memories":[]}' } }] })
    return new Response(upstreamFn(body), { headers: { 'content-type': 'text/event-stream' } })
  }
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>', { url: 'https://example.com/', runScripts: 'outside-only', pretendToBeVisual: true })
  const w = dom.window
  w.fetch = async (input, init = {}) => {
    const res = await serverCall(typeof input === 'string' ? input : input.url, init)
    return new Response(await res.arrayBuffer(), { status: res.status, headers: res.headers })
  }
  Object.assign(w, {
    TextDecoder, TextEncoder, ReadableStream, TA_GEO: {}, scrollTo: () => {}, confirm: () => true, alert: () => {},
    matchMedia: () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }),
    marked: { parse: (t) => String(t), setOptions() {}, use() {}, Renderer: function () {} },
  })
  w.console.error = () => {}
  w.HTMLElement.prototype.scrollIntoView = function () {}
  w.HTMLElement.prototype.scrollTo = function () {}
  for (const f of ['i18n/zh-TW.js', 'i18n.js', 'app.js', 'prompts.js']) {
    if (fs.existsSync(path.join(root, 'public/assets', f))) w.eval(read('public/assets/' + f))
  }
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'))
  w.dispatchEvent(new w.Event('load'))
  await waitFor(() => w.document.querySelector(`[data-model="${pid}|m1"]`))
  const send = (text) => {
    w.document.querySelector(`[data-model="${pid}|m1"]`).click()
    const inp = w.document.getElementById('prompt-input')
    inp.value = text
    inp.dispatchEvent(new w.Event('input', { bubbles: true }))
    w.document.getElementById('send-btn').click()
  }
  const lastAi = () => { const els = w.document.querySelectorAll('.msg-row.ai'); return els.length ? els[els.length - 1].textContent : '' }
  const close = async () => { await sleep(500); globalThis.fetch = originalFetch; w.close() }
  return { w, send, lastAi, clientErrors, close }
}

test('frontend: upstream drops mid-answer → partial answer kept and a readable error shown', async () => {
  const env = await boot(() => {
    let n = 0
    return new ReadableStream({ pull(c) { if (n++ === 0) c.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"前半段回答"}}]}\n\n')); else c.error(new Error('socket hang up')) } })
  })
  try {
    env.send('你好')
    await waitFor(() => /連線在回答途中中斷/.test(env.lastAi())).catch((e) => { throw new Error(e.message + ' | last=' + env.lastAi()) })
    assert.match(env.lastAi(), /前半段回答/)
    await waitFor(() => /前半段回答/.test(env.w.localStorage.getItem('ta_ai_chats') || ''))
  } finally { await env.close() }
})

test('frontend: provider returns nothing → explicit message instead of an empty bubble', async () => {
  const env = await boot(() => 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
  try {
    env.send('你好')
    await waitFor(() => /模型沒有回傳任何內容/.test(env.lastAi()))
  } finally { await env.close() }
})

test('frontend: stream closes before [DONE]/finish_reason with no content → connection error, reported to server', async () => {
  const env = await boot(() => '')
  try {
    env.send('你好')
    await waitFor(() => /連線在回答完成前中斷/.test(env.lastAi()))
    await waitFor(() => env.clientErrors.some((e) => e.where === 'streamTruncated'), 5000)
  } finally { await env.close() }
})

test('frontend: uncaught errors surface in a banner and are reported', async () => {
  const env = await boot(() => 'data: [DONE]\n\n')
  try {
    const ev = new env.w.ErrorEvent('error', { error: new Error('測試錯誤'), message: '測試錯誤' })
    env.w.dispatchEvent(ev)
    await waitFor(() => /測試錯誤/.test(env.w.document.getElementById('ta-error-banner')?.textContent || ''))
    await waitFor(() => env.clientErrors.some((e) => e.where === 'window' && /測試錯誤/.test(e.message)), 5000)
  } finally { await env.close() }
})
