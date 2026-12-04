// jsdom 前端測試共用：PGlite 資料庫、登入、建立一個供應商（模型 m1），上游 fetch 由測試提供。
// upstream(body, n) 回傳 string / Uint8Array / ReadableStream / Response，代表供應商的回應本文。
import fs from 'node:fs'
import path from 'node:path'
import { JSDOM } from 'jsdom'
import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'

import app from '../../src/app.js'
import { createSession } from '../../src/auth.js'

export const root = path.resolve(new URL('../..', import.meta.url).pathname)
export const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export async function waitFor(fn, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(40) }
  throw new Error('timeout waiting for condition')
}
export const envBase = () => ({ APP_PASSWORD: 'pw', AUTH_SECRET: 'test-secret-that-is-long-enough-123456', ENCRYPTION_KEY: Buffer.alloc(32, 4).toString('base64') })

export async function makeDb() {
  const pg = new PGlite({ extensions: { pg_trgm } })
  await pg.exec(read('db/migrations/0001_init.sql'))
  await pg.exec(read('db/migrations/0003_model_kinds.sql'))
  return {
    query: async (text, params = []) => (await pg.query(text, params)).rows,
    tx: (st) => pg.transaction(async (t) => { const out = []; for (const [q, p] of st) out.push((await t.query(q, p || [])).rows); return out }),
  }
}

export async function boot(upstream, { db, contentType = 'text/event-stream' } = {}) {
  db = db || await makeDb()
  const env = { ...envBase(), __db: db }
  const cookie = `__Host-session=${encodeURIComponent(await createSession(env, 1))}`
  const clientErrors = []
  const upstreamBodies = []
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
    upstreamBodies.push(body)
    const out = upstream(body, upstreamBodies.length)
    if (out instanceof Response) return out
    return new Response(out, { headers: { 'content-type': contentType } })
  }
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>', { url: 'https://example.com/', runScripts: 'outside-only', pretendToBeVisual: true })
  const w = dom.window
  w.fetch = async (input, init = {}) => {
    const res = await serverCall(typeof input === 'string' ? input : input.url, init)
    // 保留串流：把伺服器回應本文原樣交給前端（不先收齊），才測得到分段到達
    return new Response(res.body, { status: res.status, headers: res.headers })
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
  const allAi = () => [...w.document.querySelectorAll('.msg-row.ai')].map((el) => el.textContent).join('\n')
  const close = async () => { await sleep(500); globalThis.fetch = originalFetch; w.close() }
  return { w, db, pid, send, lastAi, allAi, clientErrors, upstreamBodies, close }
}
