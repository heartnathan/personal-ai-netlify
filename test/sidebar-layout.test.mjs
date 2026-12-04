// 側邊欄版面：聊天標題單行、專案／文件／Prompts 在主畫面完整頁面、最近專案捷徑、收合、拖曳（鍵盤）調整寬度
import test from 'node:test'
import assert from 'node:assert/strict'

import { createEntity } from '../src/repo/entities.js'
import { boot, makeDb, read, waitFor } from './helpers/frontend-harness.mjs'

const answer = () => 'data: {"choices":[{"delta":{"content":"好"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'

test('css: chat titles are one line (last .history-title rule is nowrap, no 2-line clamp)', () => {
  const css = read('src/web/styles.css')
  const rules = [...css.matchAll(/(^|\})\s*([^{}]*\.history-title[^{}]*)\{([^}]*)\}/g)].filter((m) => !/:hover|\.archived/.test(m[2]))
  const last = rules[rules.length - 1][3]
  assert.match(last, /white-space:\s*nowrap/)
  assert.match(last, /text-overflow:\s*ellipsis/)
  assert.doesNotMatch(last, /line-clamp:\s*2/)
})

test('sidebar has no tab strip; projects/docs/prompts open as main pages', async () => {
  const db = await makeDb()
  await createEntity(db, 'projects', { id: 'p1', name: '京都旅行' })
  const env = await boot(answer, { db })
  const { w } = env
  const $ = (id) => w.document.getElementById(id)
  try {
    assert.equal(w.document.querySelector('.sb-tabs'), null)
    assert.ok($('history-search-box').hidden, '搜尋框預設收起')
    $('tab-projects').click()
    assert.ok(w.document.querySelector('.ta-main').classList.contains('page-open'))
    assert.equal($('main-page').hidden, false)
    await waitFor(() => $('main-page-list').querySelector('[data-proj="p1"]'))
    assert.equal($('history-list').querySelector('.proj-card'), null, '專案卡片不在側邊欄')
    assert.match($('main-page-title').textContent, /專案|Proyectos|Projects/)
    // 再點一次（或按關閉）回到聊天
    $('main-page-close').click()
    assert.equal($('main-page').hidden, true)
    assert.ok(!w.document.querySelector('.ta-main').classList.contains('page-open'))
    $('tab-docs').click()
    assert.ok($('tab-docs').classList.contains('active'))
    // 新對話會關掉頁面
    $('new-chat-btn').click()
    assert.equal($('main-page').hidden, true)
  } finally { await env.close() }
})

test('recent project shortcuts sit above dated chats and switch project', async () => {
  const db = await makeDb()
  await createEntity(db, 'projects', { id: 'p1', name: '京都旅行' })
  const env = await boot(answer, { db })
  const { w } = env
  const $ = (id) => w.document.getElementById(id)
  try {
    await waitFor(() => $('history-list').querySelector('[data-proj-shortcut="p1"]'))
    $('tab-projects').click()
    $('history-list').querySelector('[data-proj-shortcut="p1"]').click()
    assert.equal($('main-page').hidden, true, '切換專案會回到聊天')
    await waitFor(() => $('history-list').querySelector('.proj-bar'))
  } finally { await env.close() }
})

test('desktop collapse/expand and keyboard resize are remembered', async () => {
  const env = await boot(answer)
  const { w } = env
  const $ = (id) => w.document.getElementById(id)
  const html = w.document.documentElement
  try {
    Object.defineProperty(w, 'innerWidth', { value: 1280, configurable: true })
    $('sidebar-collapse-btn').click()
    assert.ok(html.classList.contains('sb-collapsed'))
    assert.equal(w.localStorage.getItem('ta_sb_collapsed'), '1')
    $('sidebar-toggle-btn').click()
    assert.ok(!html.classList.contains('sb-collapsed'))
    assert.equal(w.localStorage.getItem('ta_sb_collapsed'), null)
    // jsdom 沒有版面：寬度從 0 起算，會被夾到最小 220；再按右鍵 +16
    const rz = $('sb-resizer')
    rz.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    assert.equal(html.style.getPropertyValue('--sb'), '220px')
    assert.equal(w.localStorage.getItem('ta_sb_width'), '220')
    rz.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true }))
    assert.equal(html.style.getPropertyValue('--sb'), '')
    assert.equal(w.localStorage.getItem('ta_sb_width'), null)
    // 搜尋鈕展開搜尋框，Esc 收起
    $('history-search-btn').click()
    assert.equal($('history-search-box').hidden, false)
    $('history-search').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    assert.equal($('history-search-box').hidden, true)
  } finally { await env.close() }
})
