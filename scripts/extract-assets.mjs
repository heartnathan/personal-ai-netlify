import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readWebSource } from './web-source.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 由前端原始檔（src/web/，readWebSource() 組成完整頁面）產生 app.css（主題前）與 app.js；測試也用它比對產物是否與原始檔一致。 */
export function extractAssets(html) {

  const cssMatch = html.match(/<style>([\s\S]*?)<\/style>/);
  if (!cssMatch) throw new Error('No <style> block in src/web/page.html');
  const css = cssMatch[1].trim() + '\n';

  const markupStart = html.indexOf('<div class="ta-app">');
  const scriptTag = html.indexOf('\n<script>', markupStart);
  if (markupStart < 0 || scriptTag < 0) throw new Error('Could not locate app markup');
  const markup = html
    .slice(markupStart, scriptTag)
    .trim()
    .replace(/__AVATAR_URI__/g, '/avatar.png');

  const iifeStart = html.indexOf('(function() {', scriptTag);
  const iifeEnd = html.lastIndexOf('</script>');
  if (iifeStart < 0 || iifeEnd < 0) throw new Error('Could not locate app script');
  let iife = html.slice(iifeStart, iifeEnd).trim().replace(/__AVATAR_URI__/g, '/avatar.png');

  if (!iife.startsWith('(function() {')) throw new Error('Unexpected IIFE shape');
  const inject =
    '(function() {\n' +
    '  var _root = document.getElementById(\'app\');\n' +
    '  if (_root) _root.innerHTML = ' + JSON.stringify(markup) + ';\n';
  iife = inject + iife.slice('(function() {'.length);

  return { css, js: iife + '\n', markupLength: markup.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const html = readWebSource(root);
  const outDir = path.join(root, 'public', 'assets');
  fs.mkdirSync(outDir, { recursive: true });
  const { css, js, markupLength } = extractAssets(html);
  fs.writeFileSync(path.join(outDir, 'app.css'), css);
  fs.writeFileSync(path.join(outDir, 'app.js'), js);
  console.log('Wrote public/assets/app.css (' + css.length + ' chars)');
  console.log('Wrote public/assets/app.js (' + js.length + ' chars, markup ' + markupLength + ')');
}
