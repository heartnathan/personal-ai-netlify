// 防止只改產物 public/assets/app.js：前端原始檔（src/web/）必須含同樣功能，否則重建會遺失
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { readWebSource } from '../scripts/web-source.mjs'

const src = readWebSource()
const app = fs.readFileSync(new URL('../public/assets/app.js', import.meta.url), 'utf8')

test('frontend: temperature, tool-call merge fix, ordering buttons exist in source and build', () => {
  for (const s of ['ta_temperature', 'set-temperature', 'provider-up-btn', 'data-mcp-move', 'fn.name !== c.name']) {
    assert.ok(src.includes(s), `src/web 前端原始檔缺少 ${s}`)
    assert.ok(app.includes(s), `app.js 缺少 ${s}（請跑 node scripts/extract-assets.mjs）`)
  }
  assert.ok(!src.includes('c.name += fn.name'), '平行工具名稱不可串接')
})
