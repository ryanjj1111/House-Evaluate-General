// 房屋試算｜計算核心（純函式，不碰畫面；可用 node 測試：node tools/test/engine-test.mjs）
// 目前內容（P1）：房貸。多段利率、新青安補貼遞減、寬限期、本息／本金均攤、提前還款、升息壓力、年度彙總。
// 金額：設定裡的貸款與提前還款用「萬元」，每月額外還款用「元」；計算與輸出一律用「元」。利率用「%」。
// https://ryanjj1111.github.io/House-Evaluate-General/

// ---------- 年月工具（'2026-10' 這種字串）
const YM = {
 p(s) { const m = /^(\d{4})-(\d{1,2})/.exec(String(s || '')); return m ? (+m[1]) * 12 + (+m[2] - 1) : NaN; },
 s(n) { const y = Math.floor(n / 12), m = n - y * 12 + 1; return y + '-' + String(m).padStart(2, '0'); },
 add(s, k) { return YM.s(YM.p(s) + k); },
 diff(a, b) { return YM.p(b) - YM.p(a); },
 ok(s) { return Number.isFinite(YM.p(s)); }
};

// 每期本息均攤月付（P 本金、r 年利率小數、n 期數）
function pmt(P, r, n) {
 if (n <= 0) return P;
 const i = r / 12;
 if (Math.abs(i) < 1e-12) return P / n;
 return P * i / (1 - Math.pow(1 + i, -n));
}
// 固定月付下，還清 P 需要幾期
function nper(P, r, pay) {
 if (P <= 0) return 0;
 const i = r / 12;
 if (Math.abs(i) < 1e-12) return Math.ceil(P / pay - 1e-9);
 const x = 1 - P * i / pay;
 if (x <= 0) return Infinity;
 return Math.ceil(-Math.log(x) / Math.log(1 + i) - 1e-9);
}

// 新青安補貼遞減的利率階梯。disb：撥款年月；sub：補貼後利率（%）；base：原利率（%，留空＝sub＋補貼合計）
function qinganLadder(disb, sub, base, P = (typeof POLICY !== 'undefined' ? POLICY.qingan : { full: 36, step: 0.125, steps: 3, sub: 0.5 })) {
 const d = String(disb).slice(0, 7), b = Number.isFinite(+base) && base !== '' && base !== null ? +base : +sub + P.sub;
 const L = [{ from: d, r: +sub }];
 for (let k = 1; k <= P.steps; k++) L.push({ from: YM.add(d, P.full + (k - 1) * 12), r: Math.min(b, round4(+sub + P.step * k)) });
 L.push({ from: YM.add(d, P.full + P.steps * 12), r: b });
 return L;
}
const round4 = v => Math.round(v * 1e4) / 1e4;

// 某個月適用的利率（%）。ladder：[{from:'YYYY-MM', r:%}]；shock：{from, bp}（升息幾個基點，1 碼＝25）
function rateAt(ladder, ym, shock) {
 const L = (ladder || []).filter(x => YM.ok(x.from) && Number.isFinite(+x.r)).sort((a, b) => YM.p(a.from) - YM.p(b.from));
 if (!L.length) return 0;
 const p = YM.p(ym);
 let r = +L[0].r;
 for (const x of L) if (YM.p(x.from) <= p) r = +x.r;
 if (shock && +shock.bp && (!shock.from || YM.p(shock.from) <= p)) r += shock.bp / 100;
 return r;
}

// 利率調整（升息／降息）：L.adj＝[{ from:'YYYY-MM', dir:'up'|'down', d:幅度% }]。從 from 那個月起，之後每一段利率都加（減）d；from 之前完全不變。
// 單一利率、新青安適用；自訂多段利率本來就是逐段輸入，不套用。早於撥款月的不套用（撥款時的利率已經包含）。同一個月可以有好幾筆，會累加。
const adjDelta = a => a.dir === 'down' ? -Math.abs(+a.d || 0) : +a.d || 0;   // 選升息但填了負數，當成降息
function adjList(L) {
 if (L.rateMode === 'custom') return [];
 const p0 = YM.p(L.disb);
 return (L.adj || []).filter(a => a && YM.ok(a.from) && adjDelta(a) !== 0 && !(YM.p(a.from) < p0))
  .map(a => ({ ...a, from: YM.s(YM.p(a.from)) })).sort((a, b) => YM.p(a.from) - YM.p(b.from));
}
function applyAdj(base, adj) {
 if (!adj.length || !base.some(x => YM.ok(x.from))) return base;
 const ps = [...new Set([...base.filter(x => YM.ok(x.from)), ...adj].map(x => YM.p(x.from)))].sort((a, b) => a - b);
 return ps.map(p => {
  const from = YM.s(p), r = rateAt(base, from), on = adj.filter(a => YM.p(a.from) <= p);
  return { from, r: on.length ? Math.max(0, round4(on.reduce((s, a) => s + adjDelta(a), r))) : r };
 });
}

// 實際使用的利率階梯：single 單一利率（預設）、qingan 新青安自動產生、custom 自訂多段；前兩種再加上利率調整
function baseLadder(L) {
 if (L.rateMode === 'qingan') return qinganLadder(String(L.disb).slice(0, 7), L.qa && L.qa.sub, L.qa && L.qa.base);
 if (L.rateMode === 'custom') return L.ladder || [];
 return [{ from: String(L.disb || '').slice(0, 7), r: +L.rate || 0 }];
}
function loanLadder(L) { return applyAdj(baseLadder(L), adjList(L)); }

// 期數相關的推導值：首期、首次本息月、本息期數、寬限期期數
function loanTiming(L) {
 const disb = String(L.disb || '').slice(0, 7);
 const first = YM.ok(L.first) ? String(L.first).slice(0, 7) : YM.add(disb, 1);
 const G = Math.max(0, L.grace | 0);
 const amStart = YM.ok(L.amStart) ? String(L.amStart).slice(0, 7) : YM.add(first, G);
 const n = (+L.n > 0) ? (L.n | 0) : Math.round((+L.yrs || 30) * 12);
 const amN = (+L.amN > 0) ? (L.amN | 0) : Math.max(1, n - G);
 return { disb, first, amStart, amN, graceN: Math.max(0, YM.diff(first, amStart)), last: YM.add(amStart, amN - 1) };
}

// 還款明細（逐月）。opt.noPre：不含提前還款（當基準）；opt.shock：{from, bp} 升息壓力
// 規則：
//  1. 寬限期只繳利息（可提前還款，本金減少）。
//  2. 本息均攤：利率改變或「降低月付」型提前還款後，用「剩餘本金、剩餘期數」重算月付（浮動利率房貸的做法）。
//  3. 「縮短年限」型提前還款、每月額外還款：月付不變，剩餘期數重新計算。
//  4. 本金均攤：每期本金＝剩餘本金 ÷ 剩餘期數，利息另計。
function scheduleRaw(L, opt = {}) {
 const T = loanTiming(L), ladder = loanLadder(L), shock = opt.shock;
 const pre = opt.noPre ? [] : (L.pre || []).filter(e => YM.ok(e.ym) && +e.amt > 0);
 const ex = opt.noPre ? null : (L.extra && +L.extra.amt > 0 ? { amt: +L.extra.amt, from: YM.ok(L.extra.from) ? L.extra.from : T.amStart } : null);
 const pi = L.method !== 'pp';
 let bal = (+L.amt || 0) * 1e4, remain = T.amN, pay = null, pp = null, lastR = null, recalc = true;
 const rows = [], pS = YM.p(T.first), pA = YM.p(T.amStart);
 for (let p = pS; bal > 0.5 && p < pS + 12 * 60; p++) {
  const ym = YM.s(p), rP = rateAt(ladder, ym, shock), r = rP / 100, it = bal * r / 12;
  let prin = 0, payBase = it, grace = p < pA;
  if (!grace) {
   if (remain <= 0) remain = 1;
   if (recalc || rP !== lastR) { if (pi) pay = pmt(bal, r, remain); else pp = bal / remain; recalc = false; }
   prin = pi ? pay - it : pp;
   if (prin > bal) prin = bal;
   payBase = prin + it;
   bal -= prin; remain -= 1;
  }
  // 每月額外還款（縮短年限）
  let ex1 = 0, pre1 = 0, shorten = false;
  if (!grace && ex && p >= YM.p(ex.from) && bal > 0.5) { ex1 = Math.min(ex.amt, bal); bal -= ex1; shorten = true; }
  // 一次提前還款
  for (const e of pre) if (YM.p(e.ym) === p && bal > 0.5) {
   const a = Math.min(+e.amt * 1e4, bal); pre1 += a; bal -= a;
   if (e.mode === 'pay') recalc = true; else shorten = true;
  }
  const extra = ex1 + pre1;
  if (!grace && bal > 0.5 && shorten && !recalc) remain = pi ? Math.max(1, nper(bal, r, pay)) : Math.max(1, Math.ceil(bal / pp - 1e-9));
  lastR = rP;
  if (bal < 0.5) bal = 0;
  rows.push({ ym, r: rP, pay: payBase + extra, base: payBase, int: it, prin, extra, ex1, pre1, bal, grace });
 }
 return rows;
}

// 同樣的貸款條件只算一次（每改一個數字，畫面會呼叫好幾十次）。回傳的陣列請當唯讀。
const SCH_CACHE = new Map();
function schedule(L, opt = {}) {
 const k = JSON.stringify([L, opt]);
 let r = SCH_CACHE.get(k);
 if (!r) { r = scheduleRaw(L, opt); if (SCH_CACHE.size > 300) SCH_CACHE.clear(); SCH_CACHE.set(k, r); }
 return r;
}

// 總結。now：今天的年月（決定「目前月付」「已繳／未繳利息」）
function loanSummary(L, now, opt = {}) {
 const rows = schedule(L, opt), T = loanTiming(L), pn = YM.p(now);
 const sum = (A, k) => A.reduce((s, x) => s + x[k], 0);
 const past = rows.filter(x => YM.p(x.ym) < pn), fut = rows.filter(x => YM.p(x.ym) >= pn);
 const cur = fut[0] || null;
 return {
  rows, T, cur,
  balNow: past.length ? past[past.length - 1].bal : (+L.amt || 0) * 1e4,
  intTotal: sum(rows, 'int'), intPaid: sum(past, 'int'), intFuture: sum(fut, 'int'),
  paidTotal: sum(rows, 'pay'), payoff: rows.length ? rows[rows.length - 1].ym : '', n: rows.length,
  firstAm: rows.find(x => !x.grace) || null,
  maxPay: rows.reduce((m, x) => Math.max(m, x.base), 0)
 };
}

// 年度彙總（日曆年）
function byYear(rows) {
 const M = new Map();
 for (const x of rows) {
  const y = x.ym.slice(0, 4);
  if (!M.has(y)) M.set(y, { y, pay: 0, int: 0, prin: 0, extra: 0, bal: 0, rMin: x.r, rMax: x.r, n: 0, grace: 0, m0: x.ym, m1: x.ym });
  const o = M.get(y);
  o.m1 = x.ym; o.pay += x.pay; o.int += x.int; o.prin += x.prin; o.extra += x.extra; o.bal = x.bal; o.n++; o.grace += x.grace ? 1 : 0;
  o.rMin = Math.min(o.rMin, x.r); o.rMax = Math.max(o.rMax, x.r);
 }
 return [...M.values()];
}

// 提前還款效果：和「不提前還款」比較
function prepayEffect(L, now) {
 const a = loanSummary(L, now), b = loanSummary(L, now, { noPre: true });
 return { saved: b.intTotal - a.intTotal, months: b.n - a.n, payoff: a.payoff, payoff0: b.payoff, with: a, without: b };
}

// 升息壓力：從 from 起利率加 bp，回傳目前月付與總利息的變化
function stress(L, now, bpList = [25, 50]) {
 const base = loanSummary(L, now);
 return bpList.map(bp => {
  const s = loanSummary(L, now, { shock: { from: now, bp } });
  return { bp, pay: s.cur ? s.cur.base : 0, dPay: (s.cur ? s.cur.base : 0) - (base.cur ? base.cur.base : 0), dInt: s.intTotal - base.intTotal };
 });
}

// ================= 出租（P2）=================
// 持有成本換算成每月（自住時的金額）。H：{ mgmt, mgmtPer:'m'|'q'|'y', houseTax(元/年), landTax(元/年) }
function holdMonthly(H = {}) {
 const per = H.mgmtPer === 'q' ? 3 : H.mgmtPer === 'y' ? 12 : 1;
 return { mgmt: (+H.mgmt || 0) / per, houseTax: (+H.houseTax || 0) / 12, landTax: (+H.landTax || 0) / 12 };
}
// 某一個月的租賃所得稅（m：當月實收租金；rate：綜所稅邊際稅率 %）
//   應稅所得 = max(0, 月租 − 每屋每月免稅額) × (1 − 必要費用率)
function rentTax(m, M, rate) { return Math.max(0, m - (M.exempt || 0)) * (1 - M.exp) * (+rate || 0) / 100; }

// 從某個月起改用新利率（出租後轉貸、或新青安違規後重新核定）。改用後就是填的那個利率，之後的利率調整不會自動加上去
function rateFrom(L, from, rate) {
 const lad = loanLadder(L).filter(x => YM.p(x.from) < YM.p(from));
 return { ...L, rateMode: 'custom', ladder: [...lad, { from: String(from).slice(0, 7), r: +rate }] };
}
const breachLoan = rateFrom;   // 舊名稱
// 每一筆利率調整的效果：開始影響的那一期（撥款月就調整的，看首期）的利率與月付，調整前 → 調整後（前面的調整都已經算進去）
function adjEffects(L) {
 const A = adjList(L);
 return A.map((a, i) => {
  const at = adj => schedule({ ...L, adj }).find(x => x.ym >= a.from) || null, x0 = at(A.slice(0, i)), x1 = at(A.slice(0, i + 1));
  return { id: a.id, from: a.from, d: adjDelta(a), r0: x0 ? x0.r : null, r1: x1 ? x1.r : null, pay0: x0 ? x0.base : null, pay1: x1 ? x1.base : null };
 });
}
// 還沒套用的官方基準利率調整（只有新青安）：撥款日在生效日以前，而且沒有套用過、也沒有自己加過
// 自己加過＝同方向同幅度、月份差 3 個月以內（各銀行開始用新利率的月份不同）；自己加的一筆只抵一次官方調整。沒填完整的不算
function pendingAdj(L, list = POLICY.rateAdj) {
 if (L.rateMode !== 'qingan' || !YM.ok(L.disb)) return [];
 const A = adjList(L), own = A.filter(a => !list.some(o => o.id === a.id));
 return list.filter(o => {
  if (!(String(L.disb) < o.eff) || A.some(a => a.id === o.id)) return false;
  const i = own.findIndex(a => Math.abs(YM.p(a.from) - YM.p(o.from)) <= 3 && near6(adjDelta(a), adjDelta(o)));
  if (i >= 0) own.splice(i, 1);
  return i < 0;
 });
}
const near6 = (a, b) => Math.abs(a - b) < 1e-6;

// 出租後的貸款：
//  breach（新青安出租違規）：出租那個月起改用違規後利率 breachRate（留空用政策預設 2.75%）。違規會終止補貼、追回違規日起已撥的補貼並重新核定條件，經濟上等於從違規日起就沒有補貼。
//  沒有違規：有填「出租後利率」newRate（例如轉貸成一般房貸）就從出租那個月起改用；留空＝利率不變。
function rentStart(S) { const R = S.rent || {}; return YM.ok(R.start) ? String(R.start).slice(0, 7) : loanTiming(S.loan).amStart; }
const numOrNull = v => v === '' || v == null || !Number.isFinite(+v) ? null : +v;
function rentLoan(S) {
 const L = S.loan, R = S.rent || {}, start = rentStart(S);
 if (L.rateMode === 'qingan' && R.breach === true) { const br = numOrNull(R.breachRate); return rateFrom(L, start, br != null ? br : POLICY.qinganBreach.rate); }
 const nr = numOrNull(R.newRate);
 return nr != null ? rateFrom(L, start, nr) : L;
}
// 是否轉貸：沒有違規、有填出租後利率
function isRefi(S) { const R = S.rent || {}; return !(S.loan.rateMode === 'qingan' && R.breach === true) && numOrNull(R.newRate) != null; }
// 出租後的還款表。
//  轉貸時可以重設年限、寬限期：從出租那個月起，用當時的剩餘本金開一筆新貸款（年限留空＝剩下的期數不變）。
//  其他情況（違規、只改利率、不變）沿用原本的期數，只換利率。
function rentRows(S) {
 const L = S.loan, R = S.rent || {}, start = rentStart(S), base = schedule(L);
 if (!isRefi(S)) { const RL = rentLoan(S); return RL === L ? base : schedule(RL); }
 const f = R.refi || {}, yrs = numOrNull(f.yrs), gr = Math.max(0, numOrNull(f.grace) || 0);
 if (yrs == null && !gr) return schedule(rentLoan(S));
 const p0 = YM.p(start), before = base.filter(x => YM.p(x.ym) < p0);
 const bal = before.length ? before[before.length - 1].bal : (+L.amt || 0) * 1e4;
 if (bal <= 0.5) return base;
 const left = base.filter(x => YM.p(x.ym) >= p0).length;
 const L2 = {
  amt: bal / 1e4, disb: YM.add(start, -1) + '-01', first: start, n: yrs != null ? Math.max(1, Math.round(yrs * 12)) : Math.max(gr + 1, left), grace: gr,
  method: L.method, rateMode: 'single', rate: numOrNull(R.newRate),
  pre: (L.pre || []).filter(e => YM.ok(e.ym) && YM.p(e.ym) >= p0), extra: L.extra && YM.p(L.extra.from || start) >= p0 ? L.extra : { amt: L.extra ? L.extra.amt : 0, from: start }
 };
 return before.concat(schedule(L2));
}
// 轉貸一次性費用（元）：開辦費＋代書費＋設定規費（留空＝設定金額 × 0.1%，設定金額＝本金 × 120%）＋其他＋原貸違約金（剩餘本金 × %）
function refiCost(S) {
 if (!isRefi(S)) return { total: 0, bal: 0, parts: {} };
 const f = (S.rent || {}).refi || {}, start = rentStart(S), base = schedule(S.loan), p0 = YM.p(start);
 const before = base.filter(x => YM.p(x.ym) < p0), bal = before.length ? before[before.length - 1].bal : (+S.loan.amt || 0) * 1e4;
 const P = POLICY.refi, setFee = numOrNull(f.setFee) != null ? +f.setFee : Math.round(bal * P.setRatio * P.setRate);
 const parts = { fee: +f.fee || 0, scriv: +f.scriv || 0, setFee, other: +f.other || 0, penalty: bal * (+f.penalty || 0) / 100 };
 return { total: Object.values(parts).reduce((a, b) => a + b, 0), bal, parts };
}

// 出租 vs 自住：從開始出租的月份起 12 個月的「平均每月現金流」。
// 兩邊都在還房貸本金，所以差額主要來自：租金 − 租賃所得稅 − 多付的利息 − 變重的房屋稅地價稅 − 修繕 − 自己在外面租房。
// S：{ loan, hold, rent }；rentOverride：試算不同月租（求損益兩平用）
function rentCompare(S, modeKey, rentOverride) {
 const L = S.loan, H = S.hold || {}, Rn = S.rent || {}, M = POLICY.rentModes[modeKey];
 const start = rentStart(S);
 const p0 = YM.p(start), win = rows => rows.filter(x => YM.p(x.ym) >= p0 && YM.p(x.ym) < p0 + 12);
 const avg = (A, k) => A.length ? A.reduce((s, x) => s + x[k], 0) / 12 : 0;
 const h = holdMonthly(H);
 const breach = L.rateMode === 'qingan' && Rn.breach === true, RA = rentRows(S), base = schedule(L);
 const sRows = win(base), rRows = win(RA), rc = refiCost(S);
 const market = rentOverride != null ? rentOverride : (+Rn.rent || 0);
 const mRent = market * M.factor, vac = M.noVac ? 0 : Math.min(12, Math.max(0, +Rn.vac || 0)), on = (12 - vac) / 12;
 const selfRate = +H.selfRate || 1;
 const self = { pay: avg(sRows, 'base'), int: avg(sRows, 'int'), mgmt: h.mgmt, houseTax: h.houseTax, landTax: h.landTax, income: 0, tax: 0, repair: 0, myRent: 0 };
 const rent = {
  pay: avg(rRows, 'base'), int: avg(rRows, 'int'), mgmt: Rn.mgmtBy === 'tenant' ? 0 : h.mgmt,
  houseTax: h.houseTax / selfRate * M.houseRate, landTax: h.landTax * M.landX,
  income: mRent * on, tax: rentTax(mRent, M, H.incomeRate) * on, repair: +Rn.repair || 0, myRent: +Rn.myRent || 0, mRent, vac,
  refi: rc.total / 12
 };
 self.refi = 0;
 const net = o => o.income - o.tax - o.pay - o.mgmt - o.houseTax - o.landTax - o.repair - o.myRent - o.refi;
 self.net = net(self); rent.net = net(rent);
 return { mode: modeKey, M, start, self, rent, diff: rent.net - self.net, breach, refi: isRefi(S), refiCost: rc, changed: RA !== base, newRate: RA !== base && rRows.length ? rRows[0].r : null, breachInt: rent.int - self.int, months: sRows.length };
}
// 轉貸 vs 不轉貸（新青安：直接出租違規；一般房貸：原利率）。回本月數＝一次性費用 ÷ 每月少付的月付
function refiCompare(S) {
 if (!isRefi(S)) return null;
 const start = rentStart(S), p0 = YM.p(start), q = S.loan.rateMode === 'qingan';
 const alt = { ...S, rent: { ...S.rent, breach: q, newRate: '' } };
 const A = rentRows(S).filter(x => YM.p(x.ym) >= p0), B = rentRows(alt).filter(x => YM.p(x.ym) >= p0);
 const m12 = X => X.slice(0, 12).reduce((s, x) => s + x.base, 0) / 12, sum = (X, k) => X.reduce((s, x) => s + x[k], 0);
 const c = refiCost(S), save = m12(B) - m12(A);
 return { alt: q ? 'breach' : 'keep', cost: c, payA: m12(A), payB: m12(B), save, payback: save > 0 ? Math.ceil(c.total / save) : Infinity,
  intA: sum(A, 'int'), intB: sum(B, 'int'), endA: A.length ? A[A.length - 1].ym : '', endB: B.length ? B[B.length - 1].ym : '', rateA: A.length ? A[0].r : 0, rateB: B.length ? B[0].r : 0 };
}

// 損益兩平月租：出租後每月現金流＝自住時的月租（市場租金）。找不到回傳 Infinity
// 差額對月租 m 是分段直線：租金 m×f×on，租賃所得稅 max(0, m×f − 免稅額)×(1−費用率)×稅率×on，其餘和月租無關。
function rentBreakeven(S, modeKey) {
 const c0 = rentCompare(S, modeKey, 0), M = c0.M, on = (12 - c0.rent.vac) / 12, f = M.factor;
 const k = (1 - M.exp) * (+(S.hold || {}).incomeRate || 0) / 100;
 const s1 = f * on, s2 = f * on * (1 - k), d0 = c0.diff;
 if (d0 >= 0) return 0;
 if (s1 <= 0) return Infinity;
 const m1 = (M.exempt || 0) / f, d1 = d0 + s1 * m1;
 if (d1 >= 0) return -d0 / s1;
 return s2 > 0 ? m1 - d1 / s2 : Infinity;
}

// ================= 出售（P3）=================
// 日期工具（'2029-11-15'）
const DT = {
 ok(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s)); },
 addY(s, n) { const [y, m, d] = String(s).split('-').map(Number); const t = new Date(Date.UTC(y + n, m - 1, d)); if (t.getUTCMonth() !== m - 1) t.setUTCDate(0); return t.toISOString().slice(0, 10); },
 addD(s, n) { const t = new Date(s + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); },
 ym(s) { return String(s).slice(0, 7); }
};
// 房地合一稅率：出售日在「取得日＋2 年」當天以前 45%，之後依級距（法條：在 2 年以內、超過 2 年未逾 5 年…）
function holdRate(buy, sale) {
 for (const [y, r] of POLICY.houseLand.brackets) if (y === Infinity || sale <= DT.addY(buy, y)) return r;
 return 15;
}
// 下一次稅率下降的日期（超過級距年數的隔天）
function nextRateDrop(buy, sale) {
 for (const [y] of POLICY.houseLand.brackets) if (y !== Infinity && sale <= DT.addY(buy, y)) return DT.addD(DT.addY(buy, y), 1);
 return null;
}
// 房屋資料的預設值：取得日留空用撥款日、自住起始留空用取得日、出售日留空用「自住滿 6 年的隔天」
function saleDates(S) {
 const H = S.house || {}, buy = DT.ok(H.buyDate) ? H.buyDate : (DT.ok(S.loan.disb) ? S.loan.disb : '2020-01-01');
 const self = DT.ok(H.selfSince) ? H.selfSince : buy;
 const sale = DT.ok((S.sale || {}).date) ? S.sale.date : DT.addD(DT.addY(self, POLICY.houseLand.self.years), 1);
 return { buy, self, sale };
}
// 出售試算。rented：依出租計畫（出租那個月起一直出租到出售）；now：今天年月（房價成長從今天算）
function saleCalc(S, now, opt = {}) {
 const H = S.house || {}, X = S.sale || {}, P = POLICY.houseLand, D = saleDates(S), sale = opt.date || D.sale;
 const est = (+X.est > 0 ? +X.est : +H.price || 0) * 1e4, g = (+X.growth || 0) / 100;
 const yrs = Math.max(0, YM.diff(now, DT.ym(sale))) / 12;
 const price = X.priceMode === 'fixed' && +X.price > 0 ? +X.price * 1e4 : est * Math.pow(1 + g, yrs);
 const rs = YM.ok((S.rent || {}).start) ? S.rent.start : null;
 const rented = !!opt.rented && rs && YM.p(rs) <= YM.p(DT.ym(sale));
 // 費用：實際付出去的（cash）一定是仲介費＋其他，算實拿用這個。
 // 報稅可以減除的（fee）：有單據＝仲介費＋其他；沒單據＝成交價 3%，上限 30 萬。算課稅所得用這個。
 const broker = price * (+X.brokerPct || 0) / 100, other = +X.other || 0, cash = broker + other;
 const noCert = Math.min(price * P.noCertPct / 100, P.noCertCap);
 const nc = X.feeMode === 'nocert', fee = nc ? noCert : cash, altFee = nc ? cash : noCert;
 const cost = (+H.price || 0) * 1e4, buyCost = +H.buyCost || 0, improve = (+H.improve || 0) * 1e4, landGain = (+X.landGain || 0) * 1e4;
 const gainOf = f => price - cost - buyCost - improve - f - landGain;
 const gain = gainOf(fee);
 // 自住優惠
 const selfFull = sale >= DT.addY(D.self, P.self.years);
 const why = [];
 if (!selfFull) why.push(`設籍自住到出售還沒滿 ${P.self.years} 年（${DT.addY(D.self, P.self.years)} 才滿）`);
 if (rented) why.push(`出售前 ${P.self.years} 年內有出租（${ymTxtE(rs)} 起）`);
 if (X.usedSelf) why.push(`${P.self.years} 年內已經用過自住優惠`);
 const selfOK = !why.length;
 const rate = holdRate(D.buy, sale);
 const taxOf = g => selfOK ? Math.max(0, g - P.self.exempt) * P.self.rate / 100 : Math.max(0, g) * rate / 100;
 const tax = taxOf(gain), altTax = taxOf(gainOf(altFee));
 const taxNote = selfOK ? `自住優惠：${P.self.exempt / 1e4} 萬以內免稅，超過部分 ${P.self.rate}%` : `稅率 ${rate}%`;
 // 土地增值稅
 const landSelf = !rented && !X.landUsed;
 const landTax = landGain * (landSelf ? POLICY.landInc.self : POLICY.landInc.normal) / 100;
 // 還清房貸
 const rows = rented ? rentRows(S) : schedule(S.loan), pS = YM.p(DT.ym(sale));
 const before = rows.filter(x => YM.p(x.ym) < pS);
 const loanBal = before.length ? before[before.length - 1].bal : (rows.length && YM.p(rows[0].ym) >= pS ? (+S.loan.amt || 0) * 1e4 : 0);
 const net = price - cash - landTax - tax - loanBal;
 // 出租路線：出租期間每個月比自住多（少）的現金流加總，合計＝實拿＋出租期間現金流（一直自住的現金流當基準 0）
 const flow = rented ? rentFlow(S, (S.rent || {}).mode, rs, DT.ym(sale)) : null, cf = flow ? flow.sum : 0;
 return { sale, price, fee, cash, broker, other, feeMode: nc ? 'nocert' : 'actual', altFee, altTax, cost, buyCost, improve, landGain, gain, rate, selfOK, why, tax, taxNote, landSelf, landTax, loanBal, net, flow, cf, total: net + cf, rented, held: holdYears(D.buy, sale), next: nextRateDrop(D.buy, sale) };
}

// 出租期間（from 起、到 to 的前一個月）每個月「出租 − 自住」的現金流加總。
// 出租：租金（扣空租）− 租賃所得稅 − 房貸月付（出租後利率）− 管理費 − 房屋稅地價稅（出租稅率）− 修繕 − 自己租屋，第一個月再扣轉貸費用。
// 自住：− 房貸月付 − 管理費 − 房屋稅地價稅（自住稅率）。
// 市場月租和自己的房租每滿 12 個月依「租金每年成長」調一次。兩邊都扣全額月付，因為實拿已經各自扣掉當時的剩餘房貸。
function rentFlow(S, modeKey, from, to) {
 const M = POLICY.rentModes[modeKey] || POLICY.rentModes.normal, H = S.hold || {}, Rn = S.rent || {}, h = holdMonthly(H);
 const p0 = YM.p(from), p1 = YM.p(to), g = (+Rn.growth || 0) / 100;
 const parts = { income: 0, tax: 0, pay: 0, hold: 0, repair: 0, myRent: 0, refi: 0 };
 if (!(p1 > p0)) return { months: 0, sum: 0, parts, mode: modeKey, g };
 const idx = rows => { const m = new Map(); for (const x of rows) m.set(x.ym, x.base); return m; };
 const sP = idx(schedule(S.loan)), rP = idx(rentRows(S));
 const vac = M.noVac ? 0 : Math.min(12, Math.max(0, +Rn.vac || 0)), on = (12 - vac) / 12, selfRate = +H.selfRate || 1;
 const holdS = h.mgmt + h.houseTax + h.landTax;
 const holdR = (Rn.mgmtBy === 'tenant' ? 0 : h.mgmt) + h.houseTax / selfRate * M.houseRate + h.landTax * M.landX;
 for (let p = p0; p < p1; p++) {
  const ym = YM.s(p), up = Math.pow(1 + g, Math.floor((p - p0) / 12)), m = (+Rn.rent || 0) * up * M.factor;
  parts.income += m * on; parts.tax -= rentTax(m, M, H.incomeRate) * on;
  parts.pay -= (rP.get(ym) || 0) - (sP.get(ym) || 0);
  parts.hold -= holdR - holdS;
  parts.repair -= +Rn.repair || 0; parts.myRent -= (+Rn.myRent || 0) * up;
 }
 parts.refi = -refiCost(S).total;
 return { months: p1 - p0, sum: Object.values(parts).reduce((a, b) => a + b, 0), parts, mode: modeKey in POLICY.rentModes ? modeKey : 'normal', g };
}
const ymTxtE = s => String(s || '').replace('-', '/');
function holdYears(buy, sale) { return (Date.parse(sale) - Date.parse(buy)) / (365.2425 * 864e5); }
// 逐月掃描出售時點（從 from 起 n 個月）：一直自住 vs 依出租計畫
function saleScan(S, now, from, n) {
 const D = saleDates(S), day = D.buy.slice(8, 10), out = [];
 for (let k = 0; k < n; k++) {
  const ym = YM.add(from, k), dd = Math.min(+day, 28), date = `${ym}-${String(dd).padStart(2, '0')}`;
  out.push({ ym, self: saleCalc(S, now, { date }), rent: saleCalc(S, now, { date, rented: true }) });
 }
 return out;
}

if (typeof module !== 'undefined') module.exports = { YM, pmt, nper, qinganLadder, rateAt, loanLadder, adjList, adjEffects, pendingAdj, loanTiming, schedule, scheduleRaw, loanSummary, byYear, prepayEffect, stress, holdMonthly, rentTax, rateFrom, breachLoan, rentStart, rentLoan, isRefi, rentRows, refiCost, refiCompare, rentCompare, rentBreakeven, DT, holdRate, nextRateDrop, saleDates, saleCalc, saleScan, rentFlow };
