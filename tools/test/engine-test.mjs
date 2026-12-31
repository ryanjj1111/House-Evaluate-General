// 計算核心的測試：用虛構的貸款跑 js/engine.js，和「用公式獨立算出來的數字」逐項比對。
// 目的：之後改程式，房貸數字不會悄悄跑掉。不含任何個人資料、不需要安裝套件。
//   node tools/test/engine-test.mjs     全部通過結束碼 0；有錯列出並結束碼 1
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ctx = vm.createContext({ console });
for (const f of ['js/policy.js', 'js/state.js', 'js/engine.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
vm.runInContext('globalThis.__E={YM,pmt,nper,qinganLadder,rateAt,loanLadder,adjList,adjEffects,pendingAdj,loanTiming,schedule,loanSummary,byYear,prepayEffect,stress,holdMonthly,rentTax,rateFrom,breachLoan,rentStart,rentLoan,isRefi,rentRows,refiCost,refiCompare,rentCompare,rentBreakeven,POLICY,DEF,norm,DT,holdRate,nextRateDrop,saleDates,saleCalc,saleScan,rentFlow,DATA_V,DEMO_DATA}', ctx);
const E = ctx.__E;

let fail = 0, pass = 0;
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
function ok(name, cond, info = '') { if (cond) pass++; else { fail++; console.log('✗', name, info); } }
const P = (P0, rPct, n) => { const i = rPct / 1200; return P0 * i / (1 - Math.pow(1 + i, -n)); };

// ---------- 1. 基本公式
ok('pmt 1000萬 2% 360期', near(E.pmt(1e7, 0.02, 360), 36961.6, 0.5), E.pmt(1e7, 0.02, 360));
ok('pmt 零利率', near(E.pmt(1200, 0, 12), 100, 1e-9));
ok('nper 反推', E.nper(1e7, 0.02, E.pmt(1e7, 0.02, 360)) === 360);
ok('年月加減', E.YM.add('2026-11', 3) === '2027-02' && E.YM.diff('2024-02', '2027-02') === 36);

// ---------- 2. 新青安階梯（虛構撥款 2024-03）
const Q = E.qinganLadder('2024-03', 1.775);
ok('新青安階梯 5 段', Q.length === 5, JSON.stringify(Q));
ok('第 4 年 +半碼', Q[1].from === '2027-03' && near(Q[1].r, 1.9, 1e-9));
ok('第 6 年 +1.5 碼', Q[3].from === '2029-03' && near(Q[3].r, 2.15, 1e-9));
ok('第 7 年回原利率', Q[4].from === '2030-03' && near(Q[4].r, 2.275, 1e-9));
ok('rateAt 取當期', E.rateAt(Q, '2027-02') === 1.775 && E.rateAt(Q, '2027-03') === 1.9);
ok('rateAt 升息 1 碼', near(E.rateAt(Q, '2028-01', { from: '2027-06', bp: 25 }), 2.15, 1e-9));

// ---------- 3. 虛構貸款：800 萬、30 年、寬限 24 期、新青安
const L = { amt: 800, disb: '2024-03-15', n: 360, grace: 24, method: 'pi', rateMode: 'qingan', qa: { sub: 1.775, base: '' } };
const T = E.loanTiming(L);
ok('首期＝撥款次月', T.first === '2024-04');
ok('首次本息月', T.amStart === '2026-04' && T.amN === 336 && T.graceN === 24, JSON.stringify(T));
const R = E.schedule(L);
const g = R.find(x => x.ym === '2025-01');
ok('寬限期只繳息', g.grace && near(g.pay, 8e6 * 0.01775 / 12, 0.01) && g.bal === 8e6);
const a1 = R.find(x => x.ym === '2026-04');
ok('首期本息＝公式', near(a1.base, P(8e6, 1.775, 336), 0.01), a1.base);
// 2027-03 利率變 1.9%：用當時剩餘本金、剩餘期數重算
const before = R.find(x => x.ym === '2027-02'), chg = R.find(x => x.ym === '2027-03');
const left = 336 - E.YM.diff('2026-04', '2027-03');
ok('利率變動後重算月付', near(chg.base, P(before.bal, 1.9, left), 0.01), [chg.base, P(before.bal, 1.9, left)]);
ok('期數與還清月', R.length === 360 && R[R.length - 1].ym === '2054-03' && R[R.length - 1].bal === 0, [R.length, R[R.length - 1].ym]);
const sumPrin = R.reduce((s, x) => s + x.prin + x.extra, 0);
ok('本金合計＝貸款', near(sumPrin, 8e6, 1), sumPrin);

// ---------- 4. 本金均攤
const Lp = { ...L, method: 'pp' }, Rp = E.schedule(Lp), p1 = Rp.find(x => x.ym === '2026-04');
ok('本金均攤每期本金', near(p1.prin, 8e6 / 336, 0.01));
ok('本金均攤總利息較少', Rp.reduce((s, x) => s + x.int, 0) < R.reduce((s, x) => s + x.int, 0));

// ---------- 5. 提前還款
const Lt = { ...L, pre: [{ ym: '2028-01', amt: 100, mode: 'term' }] };
const et = E.prepayEffect(Lt, '2026-01');
const Rt = E.schedule(Lt), t0 = Rt.find(x => x.ym === '2027-12'), t2 = Rt.find(x => x.ym === '2028-02');
ok('縮短年限：月付不變', near(t2.base, t0.base, 0.01));
ok('縮短年限：提早還清、省利息', et.months > 0 && et.saved > 0, JSON.stringify({ m: et.months, s: et.saved }));
const Lq = { ...L, pre: [{ ym: '2028-01', amt: 100, mode: 'pay' }] };
const Rq = E.schedule(Lq), q1 = Rq.find(x => x.ym === '2028-01'), q2 = Rq.find(x => x.ym === '2028-02');
const leftQ = 336 - E.YM.diff('2026-04', '2028-02');
ok('降低月付：期數不變、月付重算', Rq.length === 360 && near(q2.base, P(q1.bal, 1.9, leftQ), 0.01), [q2.base, P(q1.bal, 1.9, leftQ)]);
const Le = { ...L, extra: { amt: 5000, from: '2026-04' } };
const ee = E.prepayEffect(Le, '2026-01');
ok('每月多還 5,000：提早還清', ee.months > 0 && ee.saved > 0);

// ---------- 6. 首次本息月、本息期數可以覆寫（配合銀行實際排程）
const Lo = { ...L, amStart: '2026-03', amN: 337 };
const To = E.loanTiming(Lo);
ok('覆寫首次本息月', To.graceN === 23 && To.amN === 337 && To.last === '2054-03');

// ---------- 7. 升息壓力
const S = E.stress(L, '2027-06', [25, 50]);
ok('升息 1 碼月付增加', S[0].dPay > 0 && S[1].dPay > S[0].dPay && S[1].dInt > S[0].dInt);

// ---------- 7b. 利率調整（升息／降息）：生效月以前完全不變，生效月起每一段一起加減
const J = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const up1 = { from: '2027-01', dir: 'up', d: 0.125 }, dn1 = { from: '2027-01', dir: 'down', d: 0.125 };
const LS = { amt: 600, disb: '2025-02-10', yrs: 20, grace: 0, method: 'pi', rateMode: 'single', rate: 2.2 };
const lad = E.loanLadder({ ...L, adj: [up1] });
ok('新青安＋升息半碼：各階一起加', J(lad.map(x => [x.from, x.r]), [['2024-03', 1.775], ['2027-01', 1.9], ['2027-03', 2.025], ['2028-03', 2.15], ['2029-03', 2.275], ['2030-03', 2.4]]), JSON.stringify(lad));
ok('新青安＋降息半碼：各階一起減', J(E.loanLadder({ ...L, adj: [dn1] }).map(x => x.r), [1.775, 1.65, 1.775, 1.9, 2.025, 2.15]));
ok('單一利率＋升息', J(E.loanLadder({ ...LS, adj: [up1] }), [{ from: '2025-02', r: 2.2 }, { from: '2027-01', r: 2.325 }]));
ok('沒有調整：階梯和原本一樣', J(E.loanLadder(L), E.qinganLadder('2024-03', 1.775)) && J(E.schedule({ ...L, adj: [] }), E.schedule(L)));
const kinds = { 新青安: L, 本金均攤: Lp, 縮短年限: Lt, 降低月付: Lq, 每月多還: Le, 單一利率: LS, 寬限期中調整: { ...L, grace: 60 }, 填了原利率: { ...L, qa: { sub: 1.775, base: 2.4 } } };
for (const [name, X] of Object.entries(kinds)) for (const a of [up1, dn1]) {
 const w = `${name}＋${a.dir === 'up' ? '升息' : '降息'}`, A0 = E.schedule(X), A1 = E.schedule({ ...X, adj: [a] }), sgn = a.dir === 'up' ? 1 : -1;
 const o0 = A0.filter(x => x.ym < a.from), o1 = A1.filter(x => x.ym < a.from);
 ok(`${w}：生效月以前每一期都不變`, o0.length > 20 && J(o0, o1), [o0.length, o1.length]);
 const n0 = A0.filter(x => x.ym >= a.from), n1 = A1.filter(x => x.ym >= a.from), m = Math.min(n0.length, n1.length);
 ok(`${w}：生效月起利率都差半碼`, m > 100 && n0.slice(0, m).every((x, i) => near(n1[i].r - x.r, sgn * 0.125, 1e-9)));
 ok(`${w}：生效月的月付跟著${a.dir === 'up' ? '增加' : '減少'}`, sgn * (n1[0].base - n0[0].base) > 0, [n0[0].base, n1[0].base]);
}
const Ju = E.schedule({ ...L, adj: [up1] }), jb = Ju.find(x => x.ym === '2026-12'), j1 = Ju.find(x => x.ym === '2027-01');
ok('升息後月付＝公式（當時剩餘本金、剩餘期數、新利率）', near(j1.base, P(jb.bal, 1.9, 336 - E.YM.diff('2026-04', '2027-01')), 0.01), j1.base);
ok('升息不改變期數與還清月', Ju.length === 360 && Ju[359].ym === '2054-03' && Ju[359].bal === 0);
const s0 = E.loanSummary(L, '2027-01'), s1u = E.loanSummary({ ...L, adj: [up1] }, '2027-01');
ok('已繳利息、目前餘額不變；未來利息增加', s0.intPaid === s1u.intPaid && s0.balNow === s1u.balNow && s1u.intFuture > s0.intFuture);
const two = [{ from: '2027-01', dir: 'up', d: 0.125 }, { from: '2028-06', dir: 'down', d: 0.25 }];
const l2 = E.loanLadder({ ...LS, adj: two });
ok('先升後降會累加（順序不影響）', J(l2.map(x => x.r), [2.2, 2.325, 2.075]) && J(l2, E.loanLadder({ ...LS, adj: two.slice().reverse() })), JSON.stringify(l2));
ok('後來加的降息不影響前一次升息的期間', J(E.schedule({ ...LS, adj: [two[0]] }).filter(x => x.ym < '2028-06'), E.schedule({ ...LS, adj: two }).filter(x => x.ym < '2028-06')));
ok('同月升降相同幅度會抵銷', J(E.schedule({ ...LS, adj: [up1, dn1] }), E.schedule(LS)));
ok('利率最低 0%', E.loanLadder({ ...LS, adj: [{ from: '2027-01', dir: 'down', d: 5 }] })[1].r === 0);
ok('早於撥款月、沒填月份、幅度 0 或空白：不套用', E.adjList({ ...LS, adj: [{ from: '2024-01', dir: 'up', d: 1 }, { from: '', dir: 'up', d: 1 }, { from: '2027-01', dir: 'up', d: 0 }, { from: '2027-01', dir: 'up', d: '' }] }).length === 0);
const LC = { ...LS, rateMode: 'custom', ladder: [{ from: '2025-02', r: 2 }, { from: '2026-02', r: 2.4 }] };
ok('自訂多段利率不套用', J(E.schedule({ ...LC, adj: [up1] }), E.schedule(LC)));
// 出租：違規後利率照填的算，出租前的升息要算進去、出租後的不加
const SB = { loan: { ...L, adj: [up1, { from: '2029-01', dir: 'up', d: 0.125 }] }, rent: { start: '2028-01', breach: true, breachRate: 2.75 } }, RB = E.rentRows(SB);
ok('出租違規＋利率調整', near(RB.find(x => x.ym === '2027-02').r, 1.9, 1e-9) && RB.filter(x => x.ym >= '2028-01').every(x => x.r === 2.75));
const SF = { loan: { ...LS, adj: [up1, { from: '2029-01', dir: 'up', d: 0.125 }] }, rent: { start: '2028-01', breach: false, newRate: 2.6, refi: { yrs: 30, grace: 0 } } }, RF = E.rentRows(SF);
ok('轉貸＋利率調整：轉貸後照填的利率', RF.filter(x => x.ym >= '2028-01').every(x => x.r === 2.6) && near(RF.find(x => x.ym === '2027-12').r, 2.325, 1e-9));
const ef = E.adjEffects({ ...L, adj: [up1] })[0];
ok('調整前後的利率與月付', near(ef.r0, 1.775, 1e-9) && near(ef.r1, 1.9, 1e-9) && near(ef.pay1, j1.base, 0.01) && near(ef.pay0, R.find(x => x.ym === '2027-01').base, 0.01));
// 多筆：每一筆的「調整前」要把前面的（含同一個月的）都先算進去
const em = E.adjEffects({ ...L, adj: [{ from: '2027-01', dir: 'up', d: 0.25 }, { from: '2027-01', dir: 'up', d: 0.125, id: 'B' }, { from: '2027-02', dir: 'down', d: 0.25 }] });
ok('多筆調整：前後利率接得起來', J(em.map(x => [x.r0, x.r1]), [[1.775, 2.025], [2.025, 2.15], [2.15, 1.9]]) && em[1].id === 'B' && near(em[0].pay1, em[1].pay0, 0.01), JSON.stringify(em));
const e0 = E.adjEffects({ ...LS, adj: [{ from: '2025-02', dir: 'up', d: 0.125 }] })[0];
ok('撥款月就調整：看首期，不會說沒有影響', near(e0.r0, 2.2, 1e-9) && near(e0.r1, 2.325, 1e-9) && e0.pay1 > e0.pay0, JSON.stringify(e0));
ok('還清以後才調整：沒有影響', E.adjEffects({ ...LS, adj: [{ from: '2050-01', dir: 'up', d: 0.125 }] })[0].r1 === null);
// 官方基準利率調整的提示
const OF = [{ id: 'T1', eff: '2026-12-23', from: '2027-01', dir: 'up', d: 0.125 }];
const pend = o => E.pendingAdj({ ...L, ...o }, OF).length;
ok('官方調整：撥款在生效日前的新青安才提示', pend({}) === 1 && pend({ disb: '2026-12-22' }) === 1 && pend({ disb: '2026-12-23' }) === 0 && pend({ rateMode: 'single', rate: 2 }) === 0 && pend({ rateMode: 'custom', ladder: [] }) === 0);
ok('官方調整：套用過（就算改了月份）或自己加過同一筆就不再提示', pend({ adj: [{ id: 'T1', from: '2027-02', dir: 'up', d: 0.125 }] }) === 0 && pend({ adj: [up1] }) === 0 && pend({ adj: [dn1] }) === 1);
ok('官方調整：自己加的月份差 3 個月以內算同一筆，差更多、幅度不同的不算', pend({ adj: [{ ...up1, from: '2027-02' }] }) === 0 && pend({ adj: [{ ...up1, from: '2027-04' }] }) === 0 && pend({ adj: [{ ...up1, from: '2027-05' }] }) === 1 && pend({ adj: [{ ...up1, d: 0.25 }] }) === 1);
ok('官方調整：套用過但月份或幅度被清空，會再提示', pend({ adj: [{ id: 'T1', from: '', dir: 'up', d: 0.125 }] }) === 1 && pend({ adj: [{ id: 'T1', from: '2027-01', dir: 'up', d: '' }] }) === 1);
const OF2 = [...OF, { id: 'T2', eff: '2027-03-25', from: '2027-04', dir: 'up', d: 0.125 }], pend2 = adj => E.pendingAdj({ ...L, adj }, OF2).map(o => o.id).join();
ok('連續兩次同幅度升息：自己加的一筆只抵一次', pend2([up1]) === 'T2' && pend2([{ id: 'T1', ...up1 }]) === 'T2' && pend2([up1, { ...up1, from: '2027-04' }]) === '' && pend2([]) === 'T1,T2', [pend2([up1]), pend2([{ id: 'T1', ...up1 }])]);
ok('官方調整紀錄：欄位齊全、代號不重複', E.POLICY.rateAdj.every(o => o.id && /^\d{4}-\d{2}-\d{2}$/.test(o.eff) && E.YM.ok(o.from) && o.from >= o.eff.slice(0, 7) && ['up', 'down'].includes(o.dir) && o.d > 0 && near(Math.abs(o.sub1 - o.sub0), o.d, 1e-9) && o.src && o.url) && new Set(E.POLICY.rateAdj.map(o => o.id)).size === E.POLICY.rateAdj.length);

// ---------- 8. 年度彙總
const Y = E.byYear(R);
ok('年度彙總加總一致', near(Y.reduce((s, x) => s + x.int, 0), R.reduce((s, x) => s + x.int, 0), 0.01) && Y[0].y === '2024');

// ---------- 8b. 單一利率（預設）
const Ls = { amt: 600, disb: '2025-01-10', yrs: 20, grace: 0, method: 'pi', rateMode: 'single', rate: 2.2 };
const Rs = E.schedule(Ls);
ok('單一利率：每期月付相同', near(Rs[0].base, P(6e6, 2.2, 240), 0.01) && near(Rs[239].base, Rs[0].base, 0.01) && Rs.length === 240 && Rs[0].ym === '2025-02');

// ---------- 9. 出租：租賃所得稅
const RM = E.POLICY.rentModes;
ok('一般出租稅 32,000×57%×20%', near(E.rentTax(32000, RM.normal, 20), 3648, 1e-6));
ok('公益出租人稅 (32,000−15,000)×57%×20%', near(E.rentTax(32000, RM.public, 20), 1938, 1e-6));
ok('社宅稅 (28,800−15,000)×40%×20%', near(E.rentTax(28800, RM.socialLease, 20), 1104, 1e-6));
ok('月租低於免稅額不課稅', E.rentTax(14000, RM.socialManage, 20) === 0);
ok('管理費季繳換月', near(E.holdMonthly({ mgmt: 7500, mgmtPer: 'q' }).mgmt, 2500, 1e-9));

// ---------- 10. 新青安違規與出租比較（虛構）
const Sx = { loan: L, hold: { mgmt: 2400, mgmtPer: 'm', houseTax: 3600, landTax: 240, selfRate: 1, incomeRate: 12 },
 rent: { start: '2027-07', rent: 28000, vac: 1, mgmtBy: 'owner', repair: 1000, myRent: 20000, breach: true, breachRate: 2.75, newRate: '' } };
const Lb = E.breachLoan(L, '2027-07', 2.75);
ok('違規前利率不變', E.rateAt(E.loanLadder(Lb), '2027-06') === 1.9 && E.rateAt(E.loanLadder(Lb), '2027-07') === 2.75);
const cN = E.rentCompare(Sx, 'normal');
ok('違規多付利息 > 0', cN.breach && cN.breachInt > 0 && cN.months === 12);
ok('一般出租房屋稅 1.5 倍', near(cN.rent.houseTax, 300 * 1.5, 1e-9) && near(cN.rent.landTax, 20 * 5, 1e-9));
const cSoc = E.rentCompare(Sx, 'socialLease');
ok('社宅包租不計空租、9 折', cSoc.rent.vac === 0 && near(cSoc.rent.income, 28000 * 0.9, 1e-9));
const noQ = E.rentCompare({ ...Sx, rent: { ...Sx.rent, breach: false, newRate: '' } }, 'normal');
ok('不違規、利率留空：利息相同', !noQ.breach && !noQ.changed && near(noQ.breachInt, 0, 1e-9) && noQ.diff > cN.diff);
const refi = E.rentCompare({ ...Sx, rent: { ...Sx.rent, breach: false, newRate: 2.4 } }, 'normal');
ok('不違規、轉貸 2.4%：從出租月起改利率', !refi.breach && refi.changed && refi.newRate === 2.4 && refi.breachInt > 0 && refi.breachInt < cN.breachInt);
const brDef = E.rentCompare({ ...Sx, rent: { ...Sx.rent, breach: true, breachRate: '', newRate: 2.4 } }, 'normal');
ok('違規、違規後利率留空用 2.75%（不用轉貸利率）', brDef.newRate === 2.75);
const be = E.rentBreakeven(Sx, 'normal');
ok('打平月租讓差額 ≈ 0', Number.isFinite(be) && Math.abs(E.rentCompare(Sx, 'normal', be).diff) < 0.01, be);
const sum = cN.rent.income - cN.rent.tax - cN.rent.pay - cN.rent.mgmt - cN.rent.houseTax - cN.rent.landTax - cN.rent.repair - cN.rent.myRent;
ok('現金流各項加總一致', near(sum, cN.rent.net, 1e-9));

// ---------- 11. 打平月租在免稅額以內也正確（公益出租人、月租低）
const Slow = { ...Sx, rent: { ...Sx.rent, myRent: 0, repair: 0, breach: false, newRate: '' } };
const beLow = E.rentBreakeven(Slow, 'public');
ok('打平月租（免稅額內外都對）', Number.isFinite(beLow) && Math.abs(E.rentCompare(Slow, 'public', beLow).diff) < 0.01, beLow);

// ---------- 12. 快取：同樣條件回傳同一份結果
ok('還款表快取', E.schedule(L) === E.schedule(JSON.parse(JSON.stringify(L))));
ok('每月多還與一次提前還款分開記', (() => { const r = E.schedule({ ...L, extra: { amt: 3000, from: '2026-04' }, pre: [{ ym: '2027-01', amt: 10, mode: 'term' }] }); const a = r.find(x => x.ym === '2027-01'); return a.ex1 === 3000 && a.pre1 === 1e5 && a.extra === 103000; })());

// ---------- 12b. 轉貸
const Sr = { ...Sx, rent: { ...Sx.rent, breach: false, newRate: 2.4, refi: { yrs: '', grace: 0, fee: 5000, scriv: 8000, setFee: '', other: 3000, penalty: 0 } } };
ok('轉貸判斷', E.isRefi(Sr) && !E.isRefi(Sx) && !E.isRefi({ ...Sr, rent: { ...Sr.rent, newRate: '' } }));
const rc = E.refiCost(Sr), balR = E.schedule(L).filter(x => x.ym < '2027-07').pop().bal;
ok('轉貸費用：設定規費自動＝本金×120%×0.1%', near(rc.parts.setFee, Math.round(balR * 1.2 * 0.001), 0.5) && near(rc.total, 16000 + rc.parts.setFee, 0.5), rc);
const rc2 = E.refiCost({ ...Sr, rent: { ...Sr.rent, refi: { ...Sr.rent.refi, setFee: 1000, penalty: 1 } } });
ok('轉貸費用：手填設定規費、違約金 1%', near(rc2.total, 17000 + balR * 0.01, 0.5));
const same = E.rentRows(Sr), viaRate = E.schedule(E.rentLoan(Sr));
ok('年限留空＝只換利率', same.length === viaRate.length && near(same[same.length - 1].bal, 0, 1));
const S30 = { ...Sr, rent: { ...Sr.rent, refi: { ...Sr.rent.refi, yrs: 30 } } }, R30 = E.rentRows(S30);
const r0 = R30.find(x => x.ym === '2027-07');
ok('轉貸重設 30 年：從出租月起 360 期、月付＝公式', R30[R30.length - 1].ym === E.YM.add('2027-07', 359) && near(r0.base, P(balR, 2.4, 360), 0.01), [R30[R30.length - 1].ym, r0.base]);
const Sg = { ...Sr, rent: { ...Sr.rent, refi: { ...Sr.rent.refi, yrs: 30, grace: 12 } } }, Rg = E.rentRows(Sg);
ok('轉貸寬限 12 個月只繳息', Rg.find(x => x.ym === '2027-07').grace && !Rg.find(x => x.ym === '2028-07').grace);
const rx = E.refiCompare(Sr);
ok('轉貸 vs 違規：月付較低、回本月數＝費用÷每月少付', rx.alt === 'breach' && rx.save > 0 && rx.payback === Math.ceil(rx.cost.total / rx.save) && near(rx.rateB, 2.75, 1e-9) && near(rx.rateA, 2.4, 1e-9));
const cR = E.rentCompare(Sr, 'normal');
ok('出租比較含轉貸費用÷12', cR.refi && near(cR.rent.refi, rc.total / 12, 1e-9) && cR.self.refi === 0);
ok('設定檔轉換補上轉貸欄位', E.norm({ rent: { refi: { fee: 1 } } }).rent.refi.scriv === 8000 && E.norm({ rent: { refi: { fee: 1 } } }).rent.refi.fee === 1);

// ---------- 12c. 出售與房地合一稅（虛構）
ok('稅率邊界：滿 2 年當天 45%、隔天 35%', E.holdRate('2024-03-15', '2026-03-15') === 45 && E.holdRate('2024-03-15', '2026-03-16') === 35);
ok('稅率邊界：滿 5 年當天 35%、滿 10 年當天 20%、之後 15%', E.holdRate('2024-03-15', '2029-03-15') === 35 && E.holdRate('2024-03-15', '2029-03-16') === 20 && E.holdRate('2024-03-15', '2034-03-15') === 20 && E.holdRate('2024-03-15', '2034-03-16') === 15);
ok('2/29 加年', E.DT.addY('2024-02-29', 1) === '2025-02-28');
ok('下一次降稅日', E.nextRateDrop('2024-03-15', '2027-01-01') === '2029-03-16' && E.nextRateDrop('2024-03-15', '2035-01-01') === null);
const SS = { loan: L, hold: Sx.hold, rent: { ...Sx.rent, breach: false, newRate: '' },
 house: { buyDate: '2024-03-10', price: 1000, buyCost: 200000, improve: 0, selfSince: '' },
 sale: { date: '2030-03-20', priceMode: 'fixed', price: 1600, est: '', growth: 0, brokerPct: 2, other: 10000, feeMode: 'actual', landGain: 20, usedSelf: false, landUsed: false } };
const sa = E.saleCalc(SS, '2026-01');
const gainA = 16e6 - 10e6 - 2e5 - (16e6 * 0.02 + 10000) - 2e5;
ok('課稅所得', near(sa.gain, gainA, 0.01), [sa.gain, gainA]);
ok('自住滿 6 年：400 萬內免稅、超過 10%', sa.selfOK && near(sa.tax, (gainA - 4e6) * 0.1, 0.01), [sa.tax, sa.why]);
ok('土增稅自用 10%', sa.landSelf && near(sa.landTax, 2e5 * 0.1, 0.01));
const balAt = E.schedule(L).filter(x => x.ym < '2030-03').pop().bal;
ok('還清房貸＝出售前一個月的餘額', near(sa.loanBal, balAt, 0.01));
ok('實拿＝售價−費用−土增稅−房地合一稅−房貸', near(sa.net, 16e6 - sa.fee - sa.landTax - sa.tax - balAt, 0.01));
const sr = E.saleCalc(SS, '2026-01', { rented: true });
ok('出租過：不能用自住優惠，改用 20%（持有 6 年）', !sr.selfOK && sr.rate === 20 && near(sr.tax, gainA * 0.2, 0.01) && sr.why.some(w => w.includes('出租')));
ok('出租過：土增稅一般 20%', !sr.landSelf && near(sr.landTax, 2e5 * 0.2, 0.01));
const s5 = E.saleCalc({ ...SS, sale: { ...SS.sale, date: '2028-06-01' } }, '2026-01');
ok('自住未滿 6 年：用持有期間稅率 35%', !s5.selfOK && s5.rate === 35 && near(s5.tax, (16e6 - 10e6 - 2e5 - (16e6 * 0.02 + 10000) - 2e5) * 0.35, 0.01));
const snc = E.saleCalc({ ...SS, sale: { ...SS.sale, feeMode: 'nocert' } }, '2026-01');
ok('沒有單據：費用＝成交價 3%，上限 30 萬', near(snc.fee, 300000, 0.01));
const sg = E.saleCalc({ ...SS, sale: { ...SS.sale, priceMode: 'growth', est: 1200, growth: 2 } }, '2026-03');
ok('房價成長：目前估價 × (1+g)^年數', near(sg.price, 12e6 * Math.pow(1.02, 4), 1));
const sd = E.saleDates({ ...SS, house: { ...SS.house, buyDate: '' }, sale: { ...SS.sale, date: '' } });
ok('預設：取得日＝撥款日、出售日＝自住滿 6 年隔天', sd.buy === '2024-03-15' && sd.sale === '2030-03-16');
const scan = E.saleScan(SS, '2026-01', '2028-01', 36);
const jump = scan.findIndex(x => x.self.selfOK);
ok('逐月掃描：滿 6 年那個月起可用自住優惠', scan.length === 36 && jump > 0 && scan[jump].ym === '2030-03' && !scan[jump - 1].self.selfOK, scan[jump] && scan[jump].ym);

// ---------- 12d. 沒有單據：報稅扣 3%，實拿扣實際付的費用；另一種申報方式的稅
const cashA = 16e6 * 0.02 + 10000;
ok('沒有單據：課稅所得扣 3%（上限 30 萬）', near(snc.gain, 16e6 - 10e6 - 2e5 - 3e5 - 2e5, 0.01), snc.gain);
ok('沒有單據：實拿扣實際仲介費＋其他', near(snc.cash, cashA, 0.01) && near(snc.net, 16e6 - cashA - snc.landTax - snc.tax - balAt, 0.01), [snc.cash, snc.net]);
ok('有單據：fee＝cash', near(sa.fee, cashA, 0.01) && near(sa.cash, cashA, 0.01));
ok('另一種申報方式的稅', near(sa.altTax, Math.max(0, 16e6 - 10e6 - 2e5 - 3e5 - 2e5 - 4e6) * 0.1, 0.01) && near(snc.altTax, sa.tax, 0.01), [sa.altTax, snc.altTax, sa.tax]);
const s45 = E.saleCalc({ ...SS, sale: { ...SS.sale, date: '2026-01-10', feeMode: 'nocert' } }, '2026-01');
ok('沒有單據＋未滿 2 年：稅用 3% 費用、45%', s45.rate === 45 && near(s45.tax, (16e6 - 10e6 - 2e5 - 3e5 - 2e5) * 0.45, 0.01) && near(s45.altTax, (16e6 - 10e6 - 2e5 - cashA - 2e5) * 0.45, 0.01));

// ---------- 12e. 出租期間現金流（出售頁「依出租計畫」）
const zH = { mgmt: 0, mgmtPer: 'm', houseTax: 0, landTax: 0, selfRate: 1, incomeRate: 0 };
const zR = { start: '2027-01', rent: 30000, growth: 0, vac: 0, mgmtBy: 'owner', repair: 0, myRent: 0, breach: false, newRate: '', mode: 'normal' };
const F0 = E.rentFlow({ loan: L, hold: zH, rent: zR }, 'normal', '2027-01', '2029-01');
ok('出租現金流：只有租金＝月租 × 月數', F0.months === 24 && near(F0.sum, 30000 * 24, 0.01), F0);
const F1 = E.rentFlow({ loan: L, hold: zH, rent: { ...zR, growth: 10, myRent: 20000 } }, 'normal', '2027-01', '2029-04');
ok('租金每滿 12 個月成長、自己的房租也成長', F1.months === 27 && near(F1.parts.income, 30000 * (12 + 12 * 1.1 + 3 * 1.21), 0.01) && near(F1.parts.myRent, -20000 * (12 + 12 * 1.1 + 3 * 1.21), 0.01), F1.parts);
const F2 = E.rentFlow({ loan: L, hold: { ...zH, houseTax: 12000, landTax: 1200, incomeRate: 12 }, rent: { ...zR, vac: 1 } }, 'normal', '2027-01', '2028-01');
ok('空租、租賃所得稅、房屋稅地價稅差', near(F2.parts.income, 30000 * 11, 0.01) && near(F2.parts.tax, -30000 * 0.57 * 0.12 * 11, 0.01) && near(F2.parts.hold, -12 * (1500 - 1000 + 500 - 100), 0.01), F2.parts);
const F3 = E.rentFlow({ loan: L, hold: zH, rent: { ...zR, breach: true, breachRate: 2.75 } }, 'normal', '2027-01', '2028-01');
const bR = E.schedule(E.breachLoan(L, '2027-01', 2.75)), sR = E.schedule(L), sumB = (A, a, b) => A.filter(x => x.ym >= a && x.ym < b).reduce((t, x) => t + x.base, 0);
ok('新青安違規：多付的月付算進去', near(F3.parts.pay, -(sumB(bR, '2027-01', '2028-01') - sumB(sR, '2027-01', '2028-01')), 0.01) && F3.parts.pay < 0);
ok('出售日在出租前：沒有現金流', E.rentFlow({ loan: L, hold: zH, rent: zR }, 'normal', '2027-01', '2026-06').sum === 0);
const SR = { ...SS, hold: zH, rent: { ...zR, start: '2028-01' } };
const sr2 = E.saleCalc(SR, '2026-01', { rented: true }), ss2 = E.saleCalc(SR, '2026-01');
ok('出售頁：合計＝賣房實拿＋出租期間現金流；自住的現金流＝0', near(sr2.total, sr2.net + sr2.cf, 0.01) && near(sr2.cf, 30000 * 26, 0.01) && ss2.cf === 0 && ss2.total === ss2.net, [sr2.cf, sr2.flow && sr2.flow.months]);
const scan2 = E.saleScan(SR, '2026-01', '2028-06', 3);
ok('逐月掃描也有合計', scan2.every(x => near(x.rent.total, x.rent.net + x.rent.cf, 0.01)) && scan2[1].rent.flow.months === scan2[0].rent.flow.months + 1);

// ---------- 12f. 每年彙總記錄月份範圍（圖表最後一年標月份用）
const By = E.byYear(E.schedule(L));
ok('byYear 月份範圍', By[0].m0 === '2024-04' && By[0].m1 === '2024-12' && By[0].n === 9 && By[1].m0 === '2025-01' && By[1].m1 === '2025-12');
ok('設定檔：租金成長預設 1%，原本的值保留', E.norm({}).rent.growth === 1 && E.norm({ rent: { rent: 1 } }).rent.growth === 1 && E.norm({ rent: { growth: 0 } }).rent.growth === 0);

// ---------- 13. 設定檔轉換（舊版也能匯入）
const d0 = E.norm({});
ok('空資料補預設', d0.v === E.DATA_V && d0.house.btype === '大樓' && d0.house.park === false && d0.view.mk.age === '5' && d0.view.mk.soc === true && d0.loan.rateMode === 'single' && d0.view.rng === '10' && d0.view.from === 'disb' && d0.rent.breach === false);
const v1 = E.norm({ src: 'mine', mine: { v: 1, name: 'x', loan: { amt: 750, disb: '2024-05-10', rateMode: 'qingan', qa: { sub: 1.775 } }, stressBp: 50, rent: { qingan: true, breachRate: '' } }, ui: { tab: 'S' } });
ok('v1 我的資料：搬出 mine、碼數轉百分比、qingan 不沿用', v1.loan.amt === 750 && v1.loan.rateMode === 'qingan' && v1.stressPct === 0.5 && v1.rent.breach === false && !('qingan' in v1.rent) && !('name' in v1) && v1.view.tab === 'L');
const v2 = E.norm({ data: { v: 2, loan: { amt: 500 }, rent: { breach: true, newRate: 2.4 } } });
ok('v2 匯出檔：保留違規與轉貸利率', v2.loan.amt === 500 && v2.rent.breach === true && v2.rent.newRate === 2.4 && v2.view.cv === 'bal');
const v2u = E.norm({ loan: { amt: 1 }, ui: { tab: 'R', cv: 'pay', rng: 'all', pin: 1, open: { 2027: 1 } } });
ok('v2 localStorage 的 ui 搬進 view', v2u.view.tab === 'R' && v2u.view.cv === 'pay' && v2u.view.rng === 'all' && v2u.view.pin === 1 && v2u.view.open[2027] === 1);
const bad = E.norm({ loan: { rateMode: 'xx', pre: 'x' }, view: { tab: 'Z', rng: 7 } });
ok('不合法的值改回預設', bad.loan.rateMode === 'single' && Array.isArray(bad.loan.pre) && bad.view.tab === 'L' && bad.view.rng === '10');
const v3 = E.norm({ v: 3, house: { city: 'b', dist: '北屯區', rooms: 3, ping: 28.5 }, view: { fold: { market: 1 }, mk: { age: '10' } } });
ok('v3 → v4：房屋補完工年、型態、車位，保留原值與收合', v3.v === E.DATA_V && v3.v >= 4 && v3.house.rooms === 3 && v3.house.built === '' && v3.house.btype === '大樓' && v3.house.park === false && v3.view.fold.market === 1 && v3.view.mk.age === '10' && v3.view.mk.type === 'same');
ok('舊的明細分頁（Y）改回房貸頁', E.norm({ view: { tab: 'Y' } }).view.tab === 'L' && E.norm({ view: { tab: 'X' } }).view.tab === 'X');
ok('社區實價預設：含車位、不篩、不算 1 樓；房屋多車位坪數與車位價', (d => d.view.cm.mode === 'all' && d.view.cm.rooms.length === 0 && d.view.cm.no1 === true && d.house.carPing === '' && d.house.carPrice === '' && d.house.comm === null)(E.norm({})));
ok('社區實價設定保留', E.norm({ view: { cm: { mode: 'ex', rooms: [2] } } }).view.cm.rooms[0] === 2 && E.norm({ view: { cm: { mode: 'ex' } } }).view.cm.sort === 'ym');
ok('norm 不改到原物件', (() => { const o = { loan: { amt: 1 } }; E.norm(o); return !o.view; })());

const v5 = E.norm({ data: { v: 5, loan: { amt: 500, disb: '2024-06-01', rateMode: 'qingan', qa: { sub: 1.775, base: '' } }, rent: { growth: 2 } } });
ok('v5 → v6：多了空的利率調整，算出來的還款表和舊版相同', v5.v === E.DATA_V && E.DATA_V === 6 && Array.isArray(v5.loan.adj) && v5.loan.adj.length === 0 && Array.isArray(v5.view.adjSkip) && v5.rent.growth === 2 && JSON.stringify(E.schedule(v5.loan)) === JSON.stringify(E.schedule((({ adj, ...o }) => o)(v5.loan))));
const v6 = E.norm({ loan: { adj: [{ from: '2027-01', dir: 'up', d: 0.125, id: 'x' }, { from: '2028-01', dir: 'up', d: -0.25 }, { from: '2028-02', dir: 'down', d: -0.25 }, { from: '2028-03', d: '' }, null, 'x'] } }).loan.adj;
ok('利率調整：保留代號、負數轉成降息、空白保留、壞資料丟掉', v6.length === 4 && v6[0].id === 'x' && v6[0].d === 0.125 && v6[1].dir === 'down' && v6[1].d === 0.25 && v6[2].dir === 'down' && v6[2].d === 0.25 && v6[3].dir === 'up' && v6[3].d === '');
ok('負數在存檔前後算出來一樣', ['up', 'down'].every(dir => { const adj = [{ from: '2027-01', dir, d: -0.25 }]; return J(E.loanLadder({ ...LS, adj }), E.loanLadder({ ...LS, adj: E.norm({ loan: { adj } }).loan.adj })); }));

// ---------- 13b. 示範資料（虛構）：補完欄位後能正常計算，出租、出售都看得到
const DM = E.norm(E.DEMO_DATA);
ok('示範資料：新青安 900 萬、寬限 36 期', DM.loan.rateMode === 'qingan' && DM.loan.amt === 900 && E.loanTiming(DM.loan).graceN === 36 && DM.v === E.DATA_V);
ok('示範資料：已含 2026-12 升息半碼（2027-01 起 1.9%、2027-03 起 2.025%、補貼結束 2.4%）', (l => E.rateAt(l, '2026-12') === 1.775 && near(E.rateAt(l, '2027-01'), 1.9, 1e-9) && near(E.rateAt(l, '2027-03'), 2.025, 1e-9) && near(E.rateAt(l, '2030-03'), 2.4, 1e-9))(E.loanLadder(DM.loan)));
const dmS = { ...DM, rent: { ...DM.rent, start: '2027-03' } }, dmA = E.saleCalc(dmS, '2027-01'), dmB = E.saleCalc(dmS, '2027-01', { rented: true });
ok('示範資料：自住滿 6 年可用優惠、出租路線有現金流', dmA.selfOK && !dmB.selfOK && dmB.flow.months > 30 && Number.isFinite(dmB.total));
ok('示範資料不含出租開始與出售日（出租在進入示範時套用當月）', DM.rent.start === '' && DM.sale.date === '');
ok('示範資料：新青安違規預設否、搬出後房租 0', DM.rent.breach === false && DM.rent.myRent === 0);

// ---------- 14. 版本號：index.html 裡每個 js 的 ?v= 要一致（改版用 node tools/bump.mjs）
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const vs = [...html.matchAll(/\.js\?v=([\w.-]+)/g)].map(m => m[1]);
ok('js 版本號一致', vs.length >= 5 && new Set(vs).size === 1, [...new Set(vs)]);
const used = [...html.matchAll(/src="js\/([\w-]+)\.js/g)].map(m => m[1]);
ok('js 檔案都存在', used.every(f => fs.existsSync(path.join(ROOT, 'js', f + '.js'))), used);

console.log(`${pass} 項通過${fail ? `，${fail} 項失敗` : ''}`);
process.exit(fail ? 1 : 0);
