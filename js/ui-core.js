// 房屋試算｜畫面共用：格式、儲存、欄位、收合、分頁、使用說明。計算都在 engine.js。
// 資料只存在這個瀏覽器（localStorage），可匯出／匯入 JSON；「↺ 重置」回到預設值。
const KEY = 'hc-v2', OLD = 'hc-v1', GKEY = 'hc-gd', BKEY = 'hc-bak', BMAX = 3;
const NOW = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); })();
const TODAY = (() => { const d = new Date(); return NOW + '-' + String(d.getDate()).padStart(2, '0'); })();
let S = norm(DEF);
let DEMO = false;
// 實價登錄開放資料的出處與授權（政府資料開放授權條款第 1 版要求註明出處）
const LVR_SRC = '<a href="https://plvr.land.moi.gov.tw/DownloadOpenData" target="_blank" rel="noopener">內政部實價登錄開放資料</a>，依<a href="https://data.gov.tw/license" target="_blank" rel="noopener">政府資料開放授權條款第 1 版</a>利用';   // 示範模式：載入虛構資料，所有修改都不存檔
const V = () => S.view;
const $ = id => document.getElementById(id);

// ---------- 格式
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f0 = v => Math.round(v || 0).toLocaleString('zh-TW');
const w1 = v => (Math.round((v || 0) / 1e3) / 10).toLocaleString('zh-TW', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pc = v => (+v || 0).toFixed(3).replace(/0$/, '') + '%';
const ymTxt = s => s ? esc(String(s).replace('-', '/')) : '—';   // 年月可能來自匯入的設定檔，一律跳脫
const dur = m => { m = Math.max(0, m | 0); const y = Math.floor(m / 12), r = m % 12; return (y ? y + ' 年' : '') + (r ? (y ? ' ' : '') + r + ' 個月' : (y ? '' : '0 個月')); };
const sg = v => (v >= 0 ? '+' : '−') + f0(Math.abs(v));
const plain = h => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent; };
function toast(t) { const e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', 2600); }

// ---------- 儲存
function load() {
 let o = null;
 try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { }
 if (o && o.data) o = { ...o.data, ui: o.ui };                              // v2：{ data, ui }
 if (!o) { try { const old = JSON.parse(localStorage.getItem(OLD) || 'null'); if (old && old.mine) o = { ...old.mine, ui: old.ui }; } catch (e) { } }
 S = norm(o || DEF);
}
function save() { if (DEMO) return; try { localStorage.setItem(KEY, JSON.stringify({ data: S })); } catch (e) { } }
function resetD() {
 if (DEMO) { toast('示範模式中不能重置，請先離開示範'); return; }
 if (!confirm('清除目前所有設定，回到預設值？（會先自動存一份還原點）')) return;
 backup('重置前');
 try { localStorage.removeItem(KEY); localStorage.removeItem(OLD); } catch (e) { }
 S = norm(DEF); save(); build(); toast('已回到預設值，可以從「🕘 還原點」復原');
}

// ---------- 還原點：匯入、重置、還原之前自動存一份（只存在這個瀏覽器，最多 BMAX 份，新的在前）
function bakList() { try { const a = JSON.parse(localStorage.getItem(BKEY) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.data) : []; } catch (e) { return []; } }
function backup(why) {
 if (DEMO) return;
 try { const a = bakList(); a.unshift({ t: new Date().toISOString(), why, data: clone(S) }); localStorage.setItem(BKEY, JSON.stringify(a.slice(0, BMAX))); } catch (e) { }
 renderBak();
}
const bakT = t => { const d = new Date(t), z = n => String(n).padStart(2, '0'); return isNaN(d) ? '—' : `${d.getFullYear()}/${z(d.getMonth() + 1)}/${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
function renderBak() {
 const el = $('bakL'); if (!el) return;
 const a = bakList();
 el.innerHTML = a.length ? a.map((b, i) => { const L = b.data.loan || {}, H = b.data.house || {};
   return `<div class="bk"><span><b>${bakT(b.t)}</b>　${esc(b.why)}<small class="h">（貸款 ${esc(L.amt)} 萬・取得價 ${esc(H.price)} 萬）</small></span><button onclick="restoreBak(${i})">還原</button></div>`; }).join('') +
   `<div class="h">匯入、重置、還原之前會自動存一份，最多留 ${BMAX} 份。只存在這個瀏覽器，換手機還是要用匯出的設定檔。</div>`
  : `<div class="h">還沒有還原點。匯入、重置之前會自動存一份，最多留 ${BMAX} 份。</div>`;
}
function tgBak() { const el = $('bakL'), op = el.style.display === 'none'; el.style.display = op ? 'block' : 'none'; $('bakB').classList.toggle('on', op); if (op) renderBak(); }
function restoreBak(i) {
 if (DEMO) { toast('示範模式中不能還原，請先離開示範'); return; }
 const b = bakList()[i]; if (!b) return;
 if (!confirm(`還原到 ${bakT(b.t)}（${b.why}）的設定？目前的設定會先存成一份還原點。`)) return;
 backup('還原前');
 S = norm(b.data); save(); build(); toast('已還原 ' + bakT(b.t) + ' 的設定');
}

// ---------- 示範模式：給別人看時用虛構資料，不動到自己的設定（重新整理也會回到自己的資料）
function demoOn() {
 if (DEMO) return;
 const v = clone(S.view);
 DEMO = true;
 S = norm({ ...clone(DEMO_DATA), view: { ...v, open: {} } });
 S.rent.start = NOW;   // 出租從進入示範的當月開始
 build(); demoUI(); window.scrollTo(0, 0);
 toast('示範模式：虛構的房子，修改不會存檔');
}
function demoOff() { if (!DEMO) return; DEMO = false; load(); build(); demoUI(); toast('已回到你的資料'); }
function demoUI() {
 document.body.classList.toggle('demo', DEMO);
 $('demoBar').style.display = DEMO ? 'flex' : 'none';
 $('demoB').classList.toggle('on', DEMO);
 $('demoB').title = DEMO ? '離開示範，回到你的資料' : '用虛構的房子給別人看，不會動到你的資料';
}
function expJson() {
 const d = new Date(), z = n => String(n).padStart(2, '0'), name = `房屋試算-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}.json`;
 const blob = new Blob([JSON.stringify({ app: 'house-evaluate', v: DATA_V, exported: d.toISOString(), data: S }, null, 1)], { type: 'application/json' });
 const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
 setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
 toast('已匯出 ' + name);
}
function impJson(inp) {
 const f = inp.files && inp.files[0]; if (!f) return;
 if (DEMO) { inp.value = ''; toast('示範模式中不能匯入，請先離開示範'); return; }
 const rd = new FileReader();
 rd.onload = () => {
  try {
   const o = JSON.parse(rd.result), d = o && o.data ? o.data : o;
   if (!d || !d.loan) throw new Error('格式不對');
   backup('匯入前');
   S = norm(d); save(); build(); toast('已匯入設定檔，原本的設定存成還原點');
  } catch (e) { toast('匯入失敗：' + e.message); }
  inp.value = '';
 };
 rd.readAsText(f);
}

// ---------- 路徑讀寫（'loan.qa.sub'、'loan.pre.0.amt'）
function getP(path) { return path.split('.').reduce((o, k) => o == null ? o : o[k], S); }
function setP(path, v) { const ks = path.split('.'), last = ks.pop(); let o = S; for (const k of ks) { if (o[k] == null) o[k] = {}; o = o[k]; } o[last] = v; }

// ---------- 欄位（定義在 fields.js；o 可覆寫：l 名稱、ph、tip）
function fld(path, o = {}) {
 const F = { ...(FIELDS[path] || {}), ...o }, t = F.t || 'number', v = getP(path), lab = F.l || path;
 const head = `<span class="lt">${esc(lab)}${F.tip ? tipI(F.tip, lab) : ''}</span>`;
 if (t === 'sel') return `<label>${head}<select data-p="${path}" data-t="sel"${F.rb ? ' data-rb="1"' : ''}>${F.o.map(([k, n]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
 const at = (F.step ? ` step="${F.step}"` : '') + (F.min != null ? ` min="${F.min}"` : '') + (F.max != null ? ` max="${F.max}"` : '') + (F.ph ? ` placeholder="${esc(F.ph)}"` : '');
 return `<label>${head}<input type="${t}" data-p="${path}" data-t="${t}" value="${esc(v ?? '')}"${at}${t === 'number' ? ' inputmode="decimal"' : ''}${F.rb ? ' data-rb="1"' : ''}></label>`;
}
// 表格列裡的小欄位（利率階梯、提前還款）
function cell(path, t, extra = '') {
 const v = getP(path);
 return `<input type="${t}" data-p="${path}" data-t="${t}" value="${esc(v ?? '')}"${t === 'number' ? ' inputmode="decimal"' : ''} ${extra}>`;
}
function onField(e) {
 const el = e.target; if (!el.dataset || !el.dataset.p) return;
 const t = el.dataset.t; let v = el.value;
 if (t === 'number') v = v === '' ? '' : +v;
 if (t === 'sel') { if (v === 'true' || v === 'false') v = v === 'true'; else if (/^-?\d+(\.\d+)?$/.test(v)) v = +v; }
 el.classList.toggle('bad', t === 'number' && el.value !== '' && !el.checkValidity());
 setP(el.dataset.p, v); save();
 // 要重畫輸入區時延後一點：直接換掉 innerHTML 會讓正在編輯的欄位失焦，再觸發一次 change
 if (el.dataset.rb && e.type === 'change') { clearTimeout(onField.rb); onField.rb = setTimeout(buildInputs, 0); }
 clearTimeout(onField.t); onField.t = setTimeout(calc, e.type === 'input' ? 250 : 0);
}

// ---------- 區塊收合（<details class="p fd" data-k="...">，狀態記在 view.fold：1 收、0 開；沒記錄時有 data-shut 的預設收起來）
function applyFold() {
 document.querySelectorAll('details.fd[data-k]').forEach(d => { const f = V().fold[d.dataset.k]; d.open = f == null ? !d.hasAttribute('data-shut') : !+f; });
}
document.addEventListener('toggle', e => {
 const d = e.target; if (!d.matches || !d.matches('details.fd[data-k]')) return;
 V().fold[d.dataset.k] = d.open ? 0 : 1;
 save();
 if (d.open && d.dataset.k === 'chart' && R) requestAnimationFrame(drawMain);
 if (d.open && d.dataset.k === 'saleTime' && R) requestAnimationFrame(() => drawSaleChart(rentS()));
}, true);

// ---------- 分頁
function tab(t) {
 V().tab = t; save();
 document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
 document.querySelectorAll('.pg').forEach(p => p.classList.toggle('on', p.id === 'pg' + t));
 if (R) { drawMain(); if (t === 'X') drawSaleChart(rentS()); }
}
function segOn(id, k, v) { document.querySelectorAll(`#${id} button`).forEach(b => b.classList.toggle('on', b.dataset[k] === String(v))); }

// ---------- 使用說明
function showGd() { $('gdn').checked = (() => { try { return localStorage.getItem(GKEY) === '1'; } catch (e) { return false; } })(); $('gd').style.display = 'flex'; }
function closeGd() { try { if ($('gdn').checked) localStorage.setItem(GKEY, '1'); else localStorage.removeItem(GKEY); } catch (e) { } $('gd').style.display = 'none'; }
function gdGo(id) { const d = $(id); if (!d) return; d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function buildStatic() {
 const Q = POLICY.qingan, ex = qinganLadder('2024-03', 1.775);
 $('fmQ').innerHTML = `自撥款日起 ${Q.full / 12} 年完整補貼（合計 ${Q.sub / 0.25} 碼），之後每年少半碼（${Q.step}%），遞減 ${Q.steps} 次後回到原利率。例：2024-03 撥款、補貼後 1.775%：` +
  ex.map(x => `<code>${ymTxt(x.from)} ${pc(x.r)}</code>`).join(' → ') + '（還沒加上之後的升降息）。';
 $('fmSrc').innerHTML = `政策資料確認日：${POLICY.date}。來源：<a href="${Q.url}" target="_blank" rel="noopener">${esc(Q.src)}</a>、` + [...POLICY.rateAdj.map(x => [x.src, x.url]), ...POLICY.rentSrc, [POLICY.refi.src, POLICY.refi.url], ...POLICY.houseLand.src].map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(t)}</a>`).join('、') + '。';
}
