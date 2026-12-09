// 房屋試算｜💸 出售頁：房地合一稅、自住優惠、售出瀑布、稅率時間帶、出售時點
function buildSaleInputs() {
 const fx = S.sale.priceMode === 'fixed';
 $('saleIn').innerHTML = `<div class="sub" style="margin-top:0">買進</div><div class="g">${fld('house.buyDate')}${fld('house.price')}${fld('house.buyCost')}${fld('house.improve')}${fld('house.selfSince')}</div>
  <div class="sub">出售</div><div class="g">${fld('sale.date')}${fld('sale.priceMode')}${fx ? fld('sale.price') : fld('sale.est') + fld('sale.growth')}${fld('sale.brokerPct')}${fld('sale.other')}${fld('sale.feeMode')}${fld('sale.landGain')}${fld('sale.usedSelf')}${fld('sale.landUsed')}</div>`;
}

function calcSale() {
 if (!$('saleRes') || !R) return;
 const D = rentS(), d = saleDates(D), a = saleCalc(D, NOW), b = saleCalc(D, NOW, { rented: true });
 const rs = D.rent.start, rentHit = b.rented;
 // 結論：一直自住比賣房實拿；出租路線比「合計」＝賣房實拿＋出租期間比自住多（少）的現金流
 const mn = RN(b);
 let v = `<b>${d.sale.replace(/-/g, '/')}</b> 以 <b>${w1(a.price)} 萬</b>賣出${S.sale.priceMode === 'fixed' ? '' : `（目前估 ${w1((+S.sale.est > 0 ? +S.sale.est : +S.house.price) * 1e4)} 萬、每年 ${+S.sale.growth || 0}%）`}：`;
 v += `一直自住，房地合一稅 <b>${w1(a.tax)} 萬</b>（${a.selfOK ? '可用自住優惠' : a.taxNote}），還完房貸實拿 <b>${w1(a.net)} 萬</b>。`;
 if (rentHit) {
  const dt = b.total - a.net;
  v += `<br>如果照出租計畫從 ${ymTxt(rs)} ${mn}，房地合一稅 <b>${w1(b.tax)} 萬</b>、賣房實拿 ${w1(b.net)} 萬（${b.net <= a.net ? '少' : '多'} ${w1(Math.abs(a.net - b.net))} 萬）；` +
   `出租這 ${dur(b.flow.months)} 的現金流比自住${b.cf >= 0 ? '多' : '少'} <b>${w1(Math.abs(b.cf))} 萬</b>。` +
   `合計<b class="${dt >= 0 ? 'pos' : 'neg'}">比一直自住${dt >= 0 ? '多' : '少'} ${w1(Math.abs(dt))} 萬</b>。`;
 }
 if (!a.selfOK && a.next) v += `<br><span class="h">再等到 ${a.next.replace(/-/g, '/')} 出售，稅率會再降一級。</span>`;
 $('saleRes').innerHTML = v;

 // 瀑布（選一直自住或出租後）
 const path = S.sale.path === 'rent' && rentHit ? 'rent' : 'self', x = path === 'rent' ? b : a;
 $('saleSeg').innerHTML = `<div class="seg"><button class="${path === 'self' ? 'on' : ''}" onclick="setSalePath('self')">一直自住</button><button class="${path === 'rent' ? 'on' : ''}" onclick="setSalePath('rent')"${rentHit ? '' : ' disabled title="出租計畫在出售日之後"'}>依出租計畫</button></div>`;
 const steps = [['售價', x.price, 'c2'], ['仲介與出售費用', -x.cash, 'c8'], ['土地增值稅', -x.landTax, 'c3'], ['房地合一稅', -x.tax, 'c4'], ['還清房貸', -x.loanBal, 'c5']];
 if (path === 'rent') steps.push(['出租期間現金流', x.cf, x.cf >= 0 ? 'pos' : 'neg']);
 const mx = Math.max(1, x.price, x.price + (path === 'rent' ? Math.max(0, x.cf) : 0));
 let cum = 0;
 $('saleWf').innerHTML = steps.map(([n, v2, c], i) => {
  const from = i ? cum + v2 : 0, to = i ? cum : v2; if (i) cum += v2; else cum = v2;
  const l = Math.min(from, to) / mx * 100, w = Math.abs(v2) / mx * 100;
  return `<div class="wf"><span>${n}</span><span class="wft"><i style="left:${Math.max(0, l)}%;width:${Math.max(0.5, w)}%;background:${thV(c)}"></i></span><span class="wfv">${i ? (v2 > 0 ? '+' : v2 < 0 ? '−' : '') : ''}${w1(Math.abs(v2))}</span></div>`;
 }).join('') + `<div class="wf tot"><span>${path === 'rent' ? '合計' : '實拿'}</span><span class="wft"><i style="left:0;width:${Math.max(0, x.total) / mx * 100}%;background:var(--pos)"></i></span><span class="wfv ${x.total >= 0 ? 'pos' : 'neg'}">${w1(x.total)}</span></div><div class="h" style="text-align:right">單位：萬元${path === 'rent' ? '；合計＝賣房實拿＋出租期間比自住多（少）的現金流' : ''}</div>`;

 // 明細表（兩條路）
 const row = (t, f, cls = '') => `<tr class="${cls}"><td>${t}</td><td>${f(a, 0)}</td><td>${rentHit ? f(b, 1) : '—'}</td></tr>`;
 const nc = S.sale.feeMode === 'nocert';
 $('saleT').innerHTML = `<tr><th>萬元</th><th>一直自住</th><th>依出租計畫</th></tr>` +
  row('成交價', y => w1(y.price)) + row('− 取得成本', y => w1(y.cost)) + row('− 取得費用', y => w1(y.buyCost)) + row('− 改良裝修', y => w1(y.improve)) +
  row(`− 出售費用${nc ? '（沒有單據：3%）' : ''}`, y => w1(y.fee)) + row('− 土地漲價總數額', y => w1(y.landGain)) + row('<b>課稅所得</b>', y => `<b>${w1(y.gain)}</b>`, 'tot') +
  row('持有期間', y => y.held.toFixed(1) + ' 年') + row('適用', y => y.selfOK ? '自住優惠' : `${y.rate}%`) +
  row('<b>房地合一稅</b>', y => `<b>${w1(y.tax)}</b>`, 'tot') + row('土地增值稅', y => `${w1(y.landTax)}<small class="h">（${y.landSelf ? '自用 10%' : '一般 20%'}）</small>`) +
  (nc ? row('實際出售費用', y => w1(y.cash)) : '') +
  row('還清房貸', y => w1(y.loanBal)) + row('<b>賣房實拿</b>', y => `<b>${w1(y.net)}</b>`, 'tot') +
  row('出租期間現金流（比自住）', (y, r) => r ? `<span class="${y.cf >= 0 ? 'pos' : 'neg'}">${y.cf >= 0 ? '+' : '−'}${w1(Math.abs(y.cf))}</span>` : '0') +
  row('<b>合計</b>', y => `<b>${w1(y.total)}</b>`, 'tot');
 const why = (y, t) => y.why.length ? `${t}不能用自住優惠：${y.why.join('；')}。` : '';
 const notes = [why(a, '一直自住'), rentHit ? why(b, '依出租計畫') : ''].filter(Boolean).map(t => `<div class="h">${esc(t)}</div>`);
 if (rentHit) {
  const p = b.flow.parts, it = (n, v3) => v3 ? `${n} ${v3 > 0 ? '+' : '−'}${w1(Math.abs(v3))}` : '';
  notes.push(`<div class="h">出租期間現金流（${ymTxt(rs)}～${ymTxt(YM.add(DT.ym(b.sale), -1))}，${dur(b.flow.months)}，${mn}，月租與你的房租每年 ${+(D.rent.growth || 0)}%）：` +
   [it('租金', p.income), it('租賃所得稅', p.tax), it(p.pay > 0 ? '房貸月付少付' : '房貸月付多付', p.pay), it('持有稅費差', p.hold), it('修繕', p.repair), it('自己租屋', p.myRent), it('轉貸費用', p.refi)].filter(Boolean).join('、') + ' 萬。</div>');
 }
 // 有沒有單據哪一種稅比較少
 const alt = [a, rentHit ? b : null].filter(Boolean).map(y => y.tax - y.altTax).reduce((m, z) => Math.max(m, z), 0);
 if (alt >= 1000) notes.push(`<div class="hl b">💡 改成「${nc ? '有單據：仲介費＋其他' : '沒有單據：成交價 3%，上限 30 萬'}」申報，房地合一稅最多可以少 ${w1(alt)} 萬（看上面的「出售費用單據」）。實際付的仲介費不變。</div>`);
 $('saleWhy').innerHTML = notes.join('');

 // 稅率時間帶：取得日起 12 年
 const B = POLICY.houseLand.brackets, start = d.buy, end = DT.addY(d.buy, 12), span = Date.parse(end) - Date.parse(start);
 const pos = s => Math.max(0, Math.min(100, (Date.parse(s) - Date.parse(start)) / span * 100));
 let prev = start, seg = '';
 const col = r => `var(--b${r})`;
 for (const [y, r] of B) { const to = y === Infinity ? end : DT.addY(d.buy, y); seg += `<i style="left:${pos(prev)}%;width:${pos(to) - pos(prev)}%;background:${col(r)}">${r}%</i>`; prev = to; }
 const selfAt = DT.addY(d.self, POLICY.houseLand.self.years);
 const today = `${NOW}-15`;
 $('saleBand').innerHTML = `<div class="band">${seg}<b class="sf" style="left:${pos(selfAt)}%;width:${100 - pos(selfAt)}%"></b>` +
  `<u style="left:${pos(today)}%" title="今天"></u><u class="sl" style="left:${pos(d.sale)}%" title="出售日"></u></div>
  <div class="bandl"><span>${start.slice(0, 7).replace('-', '/')} 取得</span><span>${end.slice(0, 4)}</span></div>
  <div class="h">色塊是房地合一稅率；<span style="color:var(--ok)">墨青色框線</span>是可以用自住優惠的期間（${selfAt.replace(/-/g, '/')} 起，條件是出售前 6 年沒有出租）；<b style="color:var(--pri)">│</b>今天　<b style="color:var(--c4)">│</b>出售日。</div>`;

 drawSaleChart(D);
}
// 出租方式的名稱（出售頁沿用 🔑 出租頁選的方式）
const RN = y => `${(POLICY.rentModes[y.flow ? y.flow.mode : 'normal'] || POLICY.rentModes.normal).name}`;
function setSalePath(p) { S.sale.path = p; save(); calcSale(); }

// 出售時點：今天起 12 年，每個月賣出的實拿（兩條路）
function drawSaleChart(D) {
 const cv = $('saleCv'); if (!cv || !cv.getBoundingClientRect().width) return;
 const sc = saleScan(D, NOW, NOW, 144), sale = DT.ym(saleDates(D).sale), hasRent = sc.some(x => x.rent.rented);
 const info = i => {
  if (i < 0) { $('saleCvi').textContent = '按住圖表左右拖動，看每個月賣出的實拿與稅'; return; }
  const x = sc[i];
  $('saleCvi').innerHTML = `<b>${ymTxt(x.ym)}</b>｜一直自住：實拿 ${w1(x.self.net)} 萬、稅 ${w1(x.self.tax)} 萬${x.self.selfOK ? '（自住優惠）' : `（${x.self.rate}%）`}` +
   (x.rent.rented ? `<span style="color:var(--bad)">｜出租：合計 ${w1(x.rent.total)} 萬（賣房實拿 ${w1(x.rent.net)}＋出租期間 ${x.rent.cf >= 0 ? '+' : '−'}${w1(Math.abs(x.rent.cf))}）、稅 ${w1(x.rent.tax)} 萬（${x.rent.rate}%）</span>` : '');
 };
 const ser = [{ name: '一直自住 實拿', color: 'c1', type: 'line', data: sc.map(x => x.self.net / 1e4) },
  { name: '一直自住 稅', color: 'c1', type: 'step', axis: 'R', width: 1.5, dash: [2, 3], data: sc.map(x => x.self.tax / 1e4) }];
 if (hasRent) ser.push({ name: '出租 合計', color: 'bad', type: 'line', dash: [5, 4], data: sc.map(x => x.rent.rented ? x.rent.total / 1e4 : null) },
  { name: '出租 稅', color: 'bad', type: 'step', axis: 'R', width: 1.5, dash: [2, 3], data: sc.map(x => x.rent.rented ? x.rent.tax / 1e4 : null) });
 const si = sc.findIndex(x => x.ym === sale);
 drawChart(cv, { x: sc.map(x => x.ym), xl: s => s.slice(2, 4) + '/' + s.slice(5), series: ser, fmtL: v => v + '萬', fmtR: v => v + '萬', now: 0, marks: si >= 0 ? [{ i: si, color: 'c4' }] : [], onHover: info });
 info(-1);
 $('saleLg').innerHTML = `<i style="background:var(--c1)"></i>一直自住：實拿（左軸）<i style="background:repeating-linear-gradient(90deg,var(--c1) 0 2px,transparent 2px 5px)"></i>稅（右軸）` +
  (hasRent ? `<i style="background:repeating-linear-gradient(90deg,var(--bad) 0 4px,transparent 4px 7px)"></i>依出租計畫：合計（賣房實拿＋出租期間現金流）` : '') + '<i style="background:var(--c4);height:8px;width:8px"></i>預計出售日';
}
