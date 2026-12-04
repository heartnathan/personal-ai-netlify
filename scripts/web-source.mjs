import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// 前端原始檔已拆成 src/web/：
//   page.html     外殼（<head>、<body>、<script> 標籤），含 /*@STYLES@*/、<!--@MARKUP@-->、/*@SCRIPT@*/ 三個位置
//   styles.css    全部樣式
//   markup.html   App 的 HTML 結構
//   js/NN-*.js    同一個 IIFE 依功能切開的片段，依檔名順序直接串接（共用同一個閉包，不是 ES 模組）
// readWebSource() 組回完整頁面，給 scripts/extract-assets.mjs 與測試使用。
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function webDir(base = root) {
  return path.join(base, 'src', 'web');
}

export function webScriptFiles(base = root) {
  const dir = path.join(webDir(base), 'js');
  return fs.readdirSync(dir).filter((f) => /^\d{2}-[\w-]+\.js$/.test(f)).sort();
}

export function readWebScript(base = root) {
  const dir = path.join(webDir(base), 'js');
  return webScriptFiles(base).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
}

export function readWebSource(base = root) {
  const dir = webDir(base);
  const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
  const page = read('page.html');
  for (const mark of ['/*@STYLES@*/', '<!--@MARKUP@-->', '/*@SCRIPT@*/']) {
    if (page.split(mark).length !== 2) throw new Error('src/web/page.html 必須剛好含一個 ' + mark);
  }
  // 用函式取代，避免內容裡的 $& 等被當成替換樣式
  return page
    .replace('/*@STYLES@*/', () => read('styles.css'))
    .replace('<!--@MARKUP@-->', () => read('markup.html'))
    .replace('/*@SCRIPT@*/', () => readWebScript(base));
}

// node scripts/web-source.mjs > /tmp/full.html：輸出組好的完整頁面（除錯用）
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(readWebSource());
}
