// 一次跑完全部測試：自動找 tools/test/ 裡的 *-test.mjs、*_test.py，全部通過結束碼 0，有失敗列出原因並結束碼 1
//   node tools/test/all.mjs            全部
//   node tools/test/all.mjs rent       只跑檔名包含這些字的
// 不需要安裝套件、不連網路。GitHub 自動檢查（.github/workflows/test.yml）跑同一支，新測試放進資料夾就會跑到。
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { spawnSync } from 'node:child_process';
const DIR = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(DIR, '../..');
const pick = process.argv.slice(2);
const files = fs.readdirSync(DIR).filter(f => /[-_]test\.(mjs|py)$/.test(f)).filter(f => !pick.length || pick.some(k => f.includes(k))).sort();
if (!files.length) { console.error('找不到測試' + (pick.length ? '：' + pick.join('、') : '')); process.exit(1); }
const py = ['python3', 'python'].find(c => spawnSync(c, ['--version']).status === 0);
const bad = [];
for (const f of files) {
  const cmd = f.endsWith('.py') ? py : process.execPath, t = Date.now();
  const r = cmd ? spawnSync(cmd, [path.join(DIR, f)], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }) : { status: 1, stdout: '', stderr: '找不到 Python 3' };
  const ok = r.status === 0;
  console.log(`${ok ? '✓' : '✗'} ${f}（${((Date.now() - t) / 1000).toFixed(1)} 秒）`);
  if (!ok) bad.push([f, (r.stdout || '') + (r.stderr || '') + (r.error ? String(r.error) : '')]);
}
for (const [f, out] of bad) console.log(`\n── ${f} 的輸出（最後 60 行）──\n${out.trim().split('\n').slice(-60).join('\n')}`);
console.log(`\n${files.length - bad.length}／${files.length} 個測試檔通過`);
process.exit(bad.length ? 1 : 0);
