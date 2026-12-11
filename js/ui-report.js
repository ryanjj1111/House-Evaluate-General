// ---------- 💬 回報問題：產生一段回報文字（類型、描述、版本、畫面、裝置），由使用者自己複製或分享（LINE 等）
// 不會自動送出任何資料；設定檔預設不附，勾了才用分享（或下載）附上
const RP_TYPES = [['bug', '算錯或壞掉'], ['idea', '功能建議'], ['ask', '看不懂']];
const RP_TAB = { L: '房貸', R: '出租', X: '出售' };
let rpType = 'bug';

// 版本：index.html 裡 js 的 ?v=（tools/bump.mjs 每次改版更新），例 202612111530 → 2026-12-11 15:30
function appVer() {
 const s = document.querySelector('script[src*="ui-core.js"]'), m = s && /[?&]v=(\d{12})/.exec(s.getAttribute('src'));
 if (!m) return '未知';
 const v = m[1];
 return `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)} ${v.slice(8, 10)}:${v.slice(10, 12)}`;
}
function devInfo() {
 const u = navigator.userAgent || '';
 const os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad'
  : /Android/.test(u) ? 'Android' : /Mac OS X/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : '其他';
 const br = / Line\//.test(u) ? 'LINE 內建瀏覽器' : /EdgA?\//.test(u) ? 'Edge' : /SamsungBrowser/.test(u) ? 'Samsung' : /FxiOS|Firefox/.test(u) ? 'Firefox'
  : /CriOS|Chrome/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : '其他';
 const pwa = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone ? '・主畫面 App' : '';
 return `${os}・${br}・${window.innerWidth}×${window.innerHeight}${pwa}`;
}
function rpMeta() {
 const d = new Date(), z = n => String(n).padStart(2, '0');
 return [['版本', appVer()], ['畫面', RP_TAB[V().tab] || '房貸'], ['裝置', devInfo()], ['示範模式', DEMO ? '是' : '否'],
  ['時間', `${d.getFullYear()}/${z(d.getMonth() + 1)}/${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`]];
}
function rpText() {
 const t = (RP_TYPES.find(x => x[0] === rpType) || RP_TYPES[0])[1], msg = $('rpMsg').value.trim();
 return `【房屋試算 回報】\n類型：${t}\n內容：${msg}\n──\n` + rpMeta().map(([k, v]) => `${k}：${v}`).join('\n') +
  ($('rpCfg').checked ? '\n（附上設定檔）' : '');
}
function rpRender() {
 $('rpTypes').innerHTML = RP_TYPES.map(([k, n]) => `<button class="${k === rpType ? 'on' : ''}" onclick="rpSet('${k}')">${n}</button>`).join('');
 $('rpMeta').innerHTML = rpMeta().filter(x => x[0] !== '時間').map(([k, v]) => `${k}　${esc(v)}`).join('<br>');
}
function rpSet(k) { rpType = k; rpRender(); }
function showRp() { $('rpErr').textContent = ''; $('rpOut').style.display = 'none'; rpRender(); $('rp').style.display = 'flex'; }
function closeRp() { $('rp').style.display = 'none'; }
function rpCheck() {
 if ($('rpMsg').value.trim()) { $('rpErr').textContent = ''; return true; }
 $('rpErr').textContent = '先寫一下發生什麼事'; $('rpMsg').focus(); return false;
}
function rpFile() {
 const d = new Date(), z = n => String(n).padStart(2, '0'), name = `房屋試算-回報-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}.json`;
 return new File([JSON.stringify({ app: 'house-evaluate', v: DATA_V, exported: d.toISOString(), data: S }, null, 1)], name, { type: 'application/json' });
}
async function rpCopyText(t) {
 try { await navigator.clipboard.writeText(t); return true; } catch (e) { }
 try { const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return ok; } catch (e) { return false; }
}
function rpDownload(f) {
 const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click();
 setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
async function rpCopy() {
 if (!rpCheck()) return;
 const ok = await rpCopyText(rpText());
 if ($('rpCfg').checked) rpDownload(rpFile());
 toast(ok ? ($('rpCfg').checked ? '已複製回報文字，設定檔已下載，請一起傳給作者' : '已複製回報文字，貼到 LINE 傳給作者') : '複製失敗，請長按下面的文字自己複製');
 if (!ok) { const o = $('rpOut'); o.value = rpText(); o.style.display = 'block'; o.select(); }
}
async function rpShare() {
 if (!rpCheck()) return;
 const text = rpText();
 if (!navigator.share) { rpCopy(); return; }
 const data = { title: '房屋試算 回報', text };
 if ($('rpCfg').checked) {
  const f = rpFile();
  if (navigator.canShare && navigator.canShare({ files: [f] })) data.files = [f];
  else rpDownload(f);   // 不能分享檔案的瀏覽器：先下載，請使用者另外傳
 }
 try { await navigator.share(data); closeRp(); }
 catch (e) { if (e && e.name !== 'AbortError') rpCopy(); }
}
