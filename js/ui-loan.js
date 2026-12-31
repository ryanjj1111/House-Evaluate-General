// 房屋試算｜💰 房貸頁：輸入、重點卡、提醒、提前還款、升息壓力、📅 明細
let R = null;   // 最近一次的計算結果（圖表、明細共用）

// 重點卡（可在圖表的 ⚙️ 關掉）
const CARDS = [['c_val', '目前估值'], ['c_eq', '帳面權益'], ['c_sell', '今天賣掉實拿'], ['c_roe', '自備款報酬率'], ['c_pay', '本月月付'], ['c_bal', '剩餘本金'], ['c_next', '下次利率調整'], ['c_off', '預計還清'], ['c_int', '未來利息'], ['c_grace', '寬限期']];

const ADJ_TIP = '房貸利率中途改變時用這裡，不要改上面的利率。\n選「從哪個月的扣款開始」和「升息或降息多少」（半碼＝0.125%、1 碼＝0.25%），那個月起每一段利率都一起加減，月付用當時的剩餘本金和期數重算。\n那個月以前的利率、月付、餘額完全不變。可以加很多筆，會依序累加。\n出租頁的違規後利率、轉貸利率照你填的算，不會自動加減。';

function buildLoanInputs() {
 const L = S.loan;
 $('loanIn').innerHTML = `<div class="g">${fld('loan.amt')}${fld('loan.disb')}${fld('loan.yrs')}${fld('loan.grace')}${fld('loan.method')}</div>
 <details style="margin-top:6px"><summary style="font-weight:600;font-size:12.5px">進階：對齊銀行實際扣款</summary>
  <div class="g3">${fld('loan.first')}${fld('loan.amStart')}${fld('loan.amN')}</div>
  <div class="h" style="margin-top:4px">通常留空。銀行的第一次本息扣款月份或期數和這裡算的不同時再填，例如：首次本息月 2027-04、本息期數 324。</div></details>
 <div class="h" id="loanInfo" style="margin-top:6px"></div>`;

 let r = `<div class="g">${fld('loan.rateMode')}${L.rateMode === 'single' ? fld('loan.rate') : '<div></div>'}</div>`;
 if (L.rateMode === 'qingan') r += `<div class="g" style="margin-top:6px">${fld('loan.qa.sub')}${fld('loan.qa.base')}</div>`;
 else if (L.rateMode === 'custom') {
  r += `<div class="row r-lad h" style="margin-top:6px"><span>起始年月</span><span>年利率（%）</span><span></span></div>` +
   L.ladder.map((x, i) => `<div class="row r-lad">${cell(`loan.ladder.${i}.from`, 'month')}${cell(`loan.ladder.${i}.r`, 'number', 'step="0.005" min="0" max="15"')}<button onclick="delRow('loan.ladder',${i})" aria-label="刪除">🗑</button></div>`).join('') +
   `<button onclick="addRow('loan.ladder')">＋新增一段</button>`;
 }
 if (L.rateMode !== 'custom') {
  r += `<div class="sub">利率調整（升息／降息）${tipI(ADJ_TIP, '利率調整')}</div><div id="adjNew"></div>` +
   (L.adj.length ? `<div class="row r-adj h"><span>從哪個月起</span><span>升或降</span><span>幅度（%）</span><span></span></div>` : '') +
   L.adj.map((x, i) => `<div class="row r-adj">${cell(`loan.adj.${i}.from`, 'month', 'aria-label="從哪個月起"')}<select data-p="loan.adj.${i}.dir" data-t="sel" aria-label="升或降"><option value="up"${x.dir !== 'down' ? ' selected' : ''}>升息 ＋</option><option value="down"${x.dir === 'down' ? ' selected' : ''}>降息 −</option></select>${cell(`loan.adj.${i}.d`, 'number', 'step="0.005" min="0" max="5" aria-label="幅度（%）"')}<button onclick="delRow('loan.adj',${i})" aria-label="刪除">🗑</button></div>`).join('') +
   `<button onclick="addRow('loan.adj')">＋新增一筆</button><div class="h" id="adjOut" style="margin-top:4px"></div>`;
 }
 $('rateIn').innerHTML = r + `<div class="lad" id="ladChips"></div>`;

 $('preIn').innerHTML = `<div class="sub" style="margin-top:2px">一次提前還款</div>` +
  (L.pre.length ? `<div class="row r-pre h"><span>年月</span><span>金額（萬）</span><span>方式</span><span></span></div>` : '') +
  L.pre.map((x, i) => `<div class="row r-pre">${cell(`loan.pre.${i}.ym`, 'month')}${cell(`loan.pre.${i}.amt`, 'number', 'step="1" min="0"')}<select data-p="loan.pre.${i}.mode" data-t="sel"><option value="term"${x.mode !== 'pay' ? ' selected' : ''}>縮短年限</option><option value="pay"${x.mode === 'pay' ? ' selected' : ''}>降低月付</option></select><button onclick="delRow('loan.pre',${i})" aria-label="刪除">🗑</button></div>`).join('') +
  `<button onclick="addRow('loan.pre')">＋新增一筆</button>
  <div class="sub">每月多還本金</div><div class="g">${fld('loan.extra.amt')}${fld('loan.extra.from')}</div>`;

 $('stIn').innerHTML = `<div class="g" style="margin-bottom:6px">${fld('stressPct')}<div></div></div>`;
}
function addRow(path) {
 const A = getP(path) || [], L = S.loan;
 if (path === 'loan.ladder') A.push({ from: A.length ? YM.add(A[A.length - 1].from, 12) : String(L.disb).slice(0, 7), r: A.length ? A[A.length - 1].r : 2 });
 else if (path === 'loan.adj') A.push({ from: YM.add(NOW, 1), dir: 'up', d: 0.125 });
 else A.push({ ym: YM.add(NOW, 6), amt: 50, mode: 'term' });
 setP(path, A); save(); buildInputs(); calc();
}
function delRow(path, i) { const A = getP(path) || []; A.splice(i, 1); setP(path, A); save(); buildInputs(); calc(); }

// 官方基準利率調整：一鍵套用、不用（記在 view.adjSkip，之後還是可以自己加）
function useAdj(id) {
 const o = POLICY.rateAdj.find(x => x.id === id); if (!o) return;
 const x = { from: o.from, dir: o.dir, d: o.d, id: o.id }, i = S.loan.adj.findIndex(a => a.id === id);   // 套用過但月份或幅度被清空的，直接補回原來那筆
 if (i < 0) S.loan.adj.push(x); else S.loan.adj[i] = x;
 save(); buildInputs(); calc(); toast(`已套用：${ymTxt(o.from)} 起${o.dir === 'down' ? '降' : '升'} ${o.d}%`);
}
function skipAdj(id) { if (!V().adjSkip.includes(id)) V().adjSkip.push(id); save(); calc(); }

const openAdj = () => pendingAdj(S.loan).filter(x => !V().adjSkip.includes(x.id));   // 還沒套用、也沒按「不用」的
const notch = d => d === 0.125 ? '半碼' : `${+(d / 0.25).toFixed(2)} 碼`;
function goAdj() { tab('L'); const d = document.querySelector('details[data-k="rate"]'); d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'center' }); }

// 📈 利率：每筆調整前後的利率與月付、還沒套用的官方調整
function renderAdj() {
 const L = S.loan, o = $('adjOut'), n = $('adjNew'); if (!o || !n) return;
 const E = adjEffects(L), p0 = YM.p(L.disb);
 const early = L.adj.filter(a => YM.ok(a.from) && YM.p(a.from) < p0);
 const half = L.adj.map((a, i) => [i + 1, [YM.ok(a.from) ? '' : '月份', +a.d ? '' : '幅度'].filter(Boolean)]).filter(x => x[1].length);
 o.innerHTML = E.map(x => `<div>${ymTxt(x.from)} 起${x.d < 0 ? '降' : '升'} ${pc(Math.abs(x.d))}：` + (x.r1 == null ? '不在還款期間，沒有影響' :
   `利率 ${pc(x.r0)} → <b>${pc(x.r1)}</b>，月付 ${f0(x.pay0)} → <b>${f0(x.pay1)} 元</b>（${sg(x.pay1 - x.pay0)}）`) + '</div>').join('') +
  early.map(a => `<div>⚠️ ${ymTxt(a.from)} 早於撥款月，沒有套用（撥款時的利率已經包含）。</div>`).join('') +
  half.map(([i, m]) => `<div>⚠️ 第 ${i} 筆還沒填${m.join('、')}，沒有套用。</div>`).join('') +
  (E.length ? '<div>調整月份以前的利率、月付、餘額都不變。</div>' : '');
 n.innerHTML = openAdj().map(x => {
  const e = adjEffects({ ...L, adj: [...L.adj.filter(a => a.id !== x.id), { ...x }] }).find(y => y.id === x.id) || {}, w = x.dir === 'down' ? '降' : '升';
  // 已經把上面的利率改成調整後數字的，提醒先改回來，避免重複計算
  const sum = POLICY.qingan.sub, b = numOrNull(L.qa.base), same = (p, q) => p != null && Math.abs(p - q) < 1e-6;
  const dup = [same(numOrNull(L.qa.sub), x.sub1) ? `「補貼後利率」${pc(L.qa.sub)} → ${pc(x.sub0)}` : '', same(b, x.sub1 + sum) ? `「原利率」${pc(b)} → ${pc(x.sub0 + sum)}` : ''].filter(Boolean);
  return `<div class="hl y" style="margin:0 0 6px">📢 青安基準利率 ${x.eff.replace(/-/g, '/')} 起調${w}${notch(x.d)}（${x.d}%）。${e.r1 != null ? `套用後，${ymTxt(x.from)} 起利率 ${pc(e.r0)} → ${pc(e.r1)}，月付 ${f0(e.pay0)} → ${f0(e.pay1)} 元；之前的月份不變。` : ''}` +
   (dup.length ? `<br>⚠️ 上面的利率看起來已經是調整後的數字，套用前請先改回撥款時的利率，不然會重複計算：${dup.join('、')}。` : '') +
   `<div style="display:flex;gap:6px;margin-top:6px"><button class="pri" onclick="useAdj('${x.id}')">套用</button><button onclick="skipAdj('${x.id}')">不用</button></div></div>`;
 }).join('');
}

function calcLoan() {
 const L = S.loan;
 if (!(+L.amt > 0) || !YM.ok(L.disb)) { $('cards').innerHTML = '<div class="h">請先填寫貸款金額與撥款日。</div>'; ['loanInfo', 'ladChips', 'adjOut', 'adjNew', 'alerts', 'preOut', 'stT'].forEach(k => { if ($(k)) $(k).innerHTML = ''; }); R = null; return false; }
 renderAdj();
 const sm = loanSummary(L, NOW), T = sm.T, rows = sm.rows, ladder = loanLadder(L);
 const pe = (L.pre.some(x => +x.amt > 0) || +L.extra.amt > 0) ? prepayEffect(L, NOW) : null;
 R = { sm, T, rows, ladder, pe };
 const cur = sm.cur;

 $('loanInfo').innerHTML = `首期 ${ymTxt(T.first)}｜寬限期繳息 ${T.graceN} 期｜本息 ${T.amN} 期（${ymTxt(T.amStart)} 起）｜到期 ${ymTxt(T.last)}`;
 const lc = $('ladChips');
 if (lc) lc.innerHTML = ladder.length < 2 ? '' : ladder.slice().sort((a, b) => YM.p(a.from) - YM.p(b.from)).map((x, i, A) => {
  const on = YM.p(x.from) <= YM.p(NOW) && (!A[i + 1] || YM.p(A[i + 1].from) > YM.p(NOW));
  return `<span class="${on ? 'now' : ''}">${ymTxt(x.from)} 起 ${pc(x.r)}</span>`;
 }).join('');

 // 未來利率變化、寬限期
 const chg = [];
 for (let i = 1; i < rows.length; i++) if (rows[i].r !== rows[i - 1].r && YM.p(rows[i].ym) >= YM.p(NOW)) chg.push(rows[i]);
 const grEnd = rows.find(x => !x.grace), inGrace = cur && cur.grace, nx = chg[0];

 // 重點卡
 const card = (k, t, b, s, tip) => V().hide[k] ? '' : `<div class="c"><small>${t}${tip ? tipI(tip, t) : ''}</small><b>${b}</b>${s ? `<span class="sub2">${s}</span>` : ''}</div>`;
 const left = cur ? YM.diff(NOW, sm.payoff) + 1 : 0;
 $('cards').innerHTML = assetCards(sm, card) +
  card('c_pay', '本月月付', cur ? f0(cur.base) + ' 元' : '—', cur ? `利率 ${pc(cur.r)}${cur.grace ? '・寬限期' : ''}` : '', '本月應繳的本金＋利息，不含提前還款。') +
  card('c_bal', '剩餘本金', w1(sm.balNow) + ' 萬', `已還 ${((1 - sm.balNow / (L.amt * 1e4)) * 100).toFixed(1)}%`, '到上個月為止的剩餘本金（推算值），可以和銀行對帳單比對。') +
  card('c_next', '下次利率調整', nx ? ymTxt(nx.ym) : '—', nx ? `${pc(nx.r)}・月付約 ${f0(nx.base)} 元` : '目前沒有排定', '依「利率」設定的階梯和利率調整推算。之後央行再升息、降息，到「📈 利率」的「利率調整」加一筆。') +
  card('c_off', '預計還清', ymTxt(sm.payoff), cur ? `還有 ${dur(left)}` : '', pe ? '已含提前還款的效果。' : '') +
  card('c_int', '未來利息', w1(sm.intFuture) + ' 萬', `全期利息 ${w1(sm.intTotal)} 萬`, '從本月起到還清，還要付的利息總額（以目前的利率設定推算）。') +
  card('c_grace', '寬限期', grEnd ? (inGrace ? `剩 ${YM.diff(NOW, grEnd.ym)} 期` : '已結束') : '—', grEnd ? `${ymTxt(grEnd.ym)} 起本息攤還` : '', '寬限期只繳利息；結束後要在剩下的年限內還完全部本金，月付會跳升。');

 // 提醒
 const al = openAdj().map(x => ['y', `📢 青安基準利率調${x.dir === 'down' ? '降' : '升'}${notch(x.d)}，你的試算還沒算進去。<button onclick="goAdj()" style="margin-left:4px;padding:2px 8px;font-size:12px">去套用</button>`]);
 if (L.rateMode === 'qingan' && (L.qa.base === '' || L.qa.base == null)) al.push(['b', `ℹ️ 原利率留空，先用補貼後利率＋0.5%（${pc(+L.qa.sub + 0.5)}）估計補貼結束後的利率${ladder[ladder.length - 1].r !== round4(+L.qa.sub + 0.5) ? `，加上利率調整後是 ${pc(ladder[ladder.length - 1].r)}` : ''}；可以向銀行確認後填入。`]);
 if (inGrace && grEnd && YM.diff(NOW, grEnd.ym) <= 12) al.push(['y', `⚠️ 寬限期再 ${YM.diff(NOW, grEnd.ym)} 個月結束，月付會從 ${f0(cur.base)} 元增加到約 ${f0(grEnd.base)} 元，請先準備好現金流。`]);
 const n12 = chg.filter(x => YM.diff(NOW, x.ym) <= 12 && x.r !== (cur ? cur.r : 0));
 if (cur && !inGrace && n12.length) { const x = n12[0], up = x.r > cur.r; al.push([up ? 'y' : 'g', `⏳ ${ymTxt(x.ym)} 利率${up ? '調升' : '調降'}為 ${pc(x.r)}，月付約${up ? '增加' : '減少'} ${f0(Math.abs(x.base - cur.base))} 元。`]); }
 $('alerts').innerHTML = al.map(([c, t]) => `<div class="hl ${c}">${t}</div>`).join('');

 // 提前還款結果
 $('preOut').innerHTML = pe ? `<div class="hl g">✅ 省下利息約 <b>${w1(pe.saved)} 萬</b>，${pe.months > 0 ? `提早 <b>${dur(pe.months)}</b> 還清（${ymTxt(pe.payoff0)} → ${ymTxt(pe.payoff)}）` : `還款年限不變（${ymTxt(pe.payoff)} 還清），之後月付降低`}。</div>`
  : `<div class="h" style="margin-top:6px">新增一筆試試看：例如明年拿 50 萬提前還款，可以省多少利息。</div>`;

 // 升息壓力
 const bps = [25, 50], cu = Math.round((+S.stressPct || 0) * 1000) / 10; if (cu > 0 && !bps.includes(cu)) bps.push(cu);
 const ss = cur ? stress(L, NOW, bps) : [];
 $('stT').innerHTML = cur ? `<tr><th>情境</th><th>本月起月付</th><th>每月增加</th><th>未來利息增加</th></tr><tr><td>目前利率</td><td>${f0(cur.base)}</td><td>—</td><td>—</td></tr>` +
  ss.map(x => `<tr><td>升息 ${+(x.bp / 100).toFixed(3)}%${x.bp % 25 === 0 ? `（${x.bp / 25} 碼）` : ''}</td><td>${f0(x.pay)}</td><td class="bad">+${f0(x.dPay)}</td><td class="bad">+${w1(x.dInt)} 萬</td></tr>`).join('') : '';
 return true;
}

// ---------- 資產總覽卡：目前估值、帳面權益、今天賣掉實拿、自備款報酬率
// 估值用 💸 出售頁的「目前估價」（可以從 🏘️ 社區實價帶入），沒填用取得價。
function assetStats(sm) {
 const L = S.loan, H = S.house || {}, X = S.sale || {};
 const hasEst = +X.est > 0, est = (hasEst ? +X.est : +H.price || 0) * 1e4;
 if (!(est > 0)) return null;
 const price = (+H.price || 0) * 1e4, buyCost = +H.buyCost || 0, improve = (+H.improve || 0) * 1e4, bal = sm.balNow;
 const eq = est - bal;
 // 投入＝自備款（取得價 − 貸款金額 ＋ 取得費用 ＋ 改良裝修）＋ 已還的本金；賺的＝估值 − 取得價 − 取得費用 − 改良裝修
 const own = price - (+L.amt || 0) * 1e4 + buyCost + improve, paid = Math.max(0, (+L.amt || 0) * 1e4 - bal), inv = own + paid;
 const gain = est - price - buyCost - improve, roe = inv > 0 ? gain / inv : null;
 const D = saleDates(S), yrs = Math.max(0, holdYears(D.buy, TODAY));
 const ann = roe != null && yrs >= 1 && 1 + roe > 0 ? Math.pow(1 + roe, 1 / yrs) - 1 : null;
 let sell = null;
 if (TODAY > D.buy) try { sell = saleCalc({ ...S, sale: { ...X, priceMode: 'growth', est: est / 1e4 } }, NOW, { date: TODAY }); } catch (e) { }
 return { hasEst, est, price, bal, eq, own, paid, inv, gain, roe, ann, yrs, sell };
}
function assetCards(sm, card) {
 const a = assetStats(sm); if (!a) return '';
 const pct = v => (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(1) + '%', cls = v => v >= 0 ? 'pos' : 'neg';
 const up = a.price > 0 ? a.est / a.price - 1 : null, sl = a.sell;
 return card('c_val', '目前估值', w1(a.est) + ' 萬', a.hasEst ? (up != null ? `比買進 <span class="${cls(up)}">${pct(up)}</span>` : '') : '用取得價（沒填估價）',
   '💸 出售頁的「目前估價」，可以用 🏘️ 社區實價帶入，或問房仲。\n沒填時先用取得價。') +
  card('c_eq', '帳面權益', w1(a.eq) + ' 萬', `貸款成數 ${(a.bal / a.est * 100).toFixed(0)}%`,
   '目前估值 − 剩餘本金：帳面上屬於你的部分。\n還沒扣賣房的仲介費和稅，真的賣掉拿回多少看「今天賣掉實拿」。') +
  card('c_sell', '今天賣掉實拿', sl ? w1(sl.net) + ' 萬' : '—', sl ? (sl.selfOK ? '可用自住優惠' : `房地合一稅 ${w1(sl.tax)} 萬（${sl.rate}%）`) : '',
   '假設今天用目前估值賣掉：扣仲介與出售費用、土地增值稅、房地合一稅，再還清房貸，拿回的現金。\n持有 2 年內稅率 45%、5 年內 35%、10 年內 20%；設籍自住滿 6 年而且沒出租過，可以用自住優惠（400 萬內免稅）。💸 出售頁可以看哪一天賣比較划算。') +
  card('c_roe', '自備款報酬率', a.roe == null ? '—' : `<span class="${cls(a.roe)}">${pct(a.roe)}</span>`, a.roe == null ? '' : `投入 ${w1(a.inv)} 萬${a.ann != null ? `・年化 ${pct(a.ann)}` : ''}`,
   '房子漲的錢 ÷ 你投入的錢。\n房子漲的錢＝目前估值 − 取得價 − 取得費用 − 改良裝修。\n投入＝自備款（取得價 − 貸款金額 ＋ 取得費用 ＋ 改良裝修）＋ 到目前已還的本金。已付的利息、管理費、稅像房租一樣是住的成本，不算進去；也還沒扣賣房的費用和稅。');
}

// ---------- 📅 年度明細
function buildTable() {
 if (!R) { $('yt').innerHTML = ''; return; }
 const Y = byYear(R.rows), ny = NOW.slice(0, 4), op = V().open;
 let h = '<tr><th>年</th><th>期數</th><th>利率</th><th>月付（元）</th><th>本金</th><th>利息</th><th>提前還</th><th>年底餘額</th></tr>';
 for (const y of Y) {
  const ms = R.rows.filter(x => x.ym.startsWith(y.y)), pays = ms.map(x => x.base), lo = Math.min(...pays), hi = Math.max(...pays);
  h += `<tr class="yr${y.y === ny ? ' now' : ''}" onclick="tgYear('${y.y}')"><td>${op[y.y] ? '▾' : '▸'} ${y.y}</td><td>${y.n}${y.grace ? `<small class="h">（寬限 ${y.grace}）</small>` : ''}</td><td>${y.rMin === y.rMax ? pc(y.rMin) : pc(y.rMin) + '→' + pc(y.rMax)}</td><td>${Math.abs(hi - lo) < 1 ? f0(hi) : f0(lo) + '~' + f0(hi)}</td><td>${w1(y.prin)}</td><td>${w1(y.int)}</td><td>${y.extra ? w1(y.extra) : ''}</td><td>${w1(y.bal)}</td></tr>`;
  if (op[y.y]) for (const x of ms) h += `<tr class="mo${x.grace ? ' gr' : ''}"><td>${ymTxt(x.ym)}</td><td>${x.grace ? '寬限' : '本息'}</td><td>${pc(x.r)}</td><td>${f0(x.base)}</td><td>${f0(x.prin)}</td><td>${f0(x.int)}</td><td>${x.extra ? f0(x.extra) : ''}</td><td>${w1(x.bal)}</td></tr>`;
 }
 $('yt').innerHTML = h + '<tr><td colspan="8" class="h" style="text-align:left">年度金額單位：萬元；展開後的月份明細為元（餘額為萬元）。</td></tr>';
}
function tgYear(y) { const op = V().open; if (op[y]) delete op[y]; else op[y] = 1; save(); buildTable(); }
