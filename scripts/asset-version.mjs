import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

// 資產版本：在整個建置的最後一步（主題加進 app.css 之後）依內容雜湊產生，
// 部署後 ?v= 一定跟著內容改變，避免瀏覽器沿用 immutable 快取的舊 app.js／app.css。
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'assets');

export function assetVersion(dir = outDir) {
  const h = crypto.createHash('sha256');
  for (const f of ['app.js', 'app.css', 'i18n.js', 'prompts.js']) {
    const fp = path.join(dir, f);
    if (fs.existsSync(fp)) h.update(fs.readFileSync(fp));
  }
  return h.digest('hex').slice(0, 12);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ver = assetVersion();
  fs.writeFileSync(path.join(root, 'src', 'asset_version.js'), `export const ASSET_V = '${ver}'\n`);
  console.log('Asset version ' + ver);
}
