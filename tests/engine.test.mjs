/* Unit tests of the engine (node tests/engine.test.mjs).
   Also prints, for every product, how a chain of typical-player bots and a
   chain of calm bots fare: a quick look at whether the presets play well. */
import { presetParams, normalize, simulate, stats, replay, view, seatWeek, demandSeries,
         PRODUCT_KEYS, PRODUCTS, money, moneyAxis, niceCost, costsFromPrice } from '../public/js/engine.js';

let fails = 0;
const check = (cond, msg) => { console.log((cond ? '  ok   ' : '  FAIL ') + msg); if(!cond) fails++; };
const orders = (fn, W) => [0, 1, 2, 3].map((k) => { const o = {}; for(let w = 1; w <= W; w++){ const v = fn(k, w); if(v !== undefined) o[w] = v; } return o; });

/* 1. steady state: constant demand, everybody orders the flow */
{
  const p = presetParams('classic');
  p.demand = { kind:'step', base:4, to:4, at:5 };
  const s = simulate(normalize(p), orders(() => 4, 20), { weeks:20 });
  check(s.known === 20, 'a full season is computed when every order is there');
  check(s.links.every((x) => x.stock.slice(1, 21).every((v) => v === 12) && x.back.slice(1, 21).every((v) => v === 0)),
    'steady state: every link keeps 12 in stock, no backlog');
  check(Math.abs(stats(s).total - 4 * 20 * 12 * 0.5) < 1e-9, 'steady state cost = 4 links x 20 weeks x 12 x 0.5');
  check(s.next.every((n) => n === 21), 'every link has ordered every week');
}

/* 2. conservation, delays */
{
  const p = presetParams('classic');                    /* info [1,2,2,2], ship [2,2,2,2] */
  const s = simulate(p, orders((k, w) => (k === 3 && w === 3) ? 100 : 4, 30), { weeks:30 });
  check(s.links[2].inc[5] === 100, 'an order placed by the retailer in week 3 reaches the wholesaler in week 5 (info 2)');
  check(s.links[2].inc[4] === 4 && s.links[2].inc[6] === 4, '… and only then');
  let ok = true;
  for(let k = 0; k < 4; k++) for(let w = 1; w <= 30; w++){
    const x = s.links[k];
    if(x.stock[w] - x.back[w] !== x.stock[w - 1] - x.back[w - 1] + x.recv[w] - x.inc[w]) ok = false;
    if(x.stock[w] < 0 || x.back[w] < 0 || x.sent[w] < 0) ok = false;
    if(x.stock[w] > 0 && x.back[w] > 0) ok = false;
  }
  check(ok, 'net stock moves by received - ordered, never negative, never stock and backlog together');
  ok = true;
  for(let k = 1; k < 4; k++) for(let w = 1; w <= 30; w++){
    const t = w - p.ship[k];
    if(s.links[k].recv[w] !== (t < 1 ? p.flow0 : s.links[k - 1].sent[t])) ok = false;
  }
  check(ok, 'goods sent arrive ship[k] weeks later');
  ok = true;
  for(let w = 1; w <= 30; w++){
    const t = w - p.info[0] - p.ship[0];
    if(s.links[0].recv[w] !== (t < 1 ? p.flow0 : s.links[0].order[t])) ok = false;
  }
  check(ok, 'the brewery gets what it ordered info[0] + ship[0] weeks before');
}

/* 3. lost sales at the store (an option; the presets carry a backlog) */
{
  const p = normalize(Object.assign(presetParams('perfume'), { lostSales:true }));
  const s = simulate(p, orders(() => 0, 12), { weeks:12 });
  const st = s.links[3];
  check(st.back.every((v) => v === 0), 'lost sales: the store never carries a backlog');
  check(st.lost.slice(1).reduce((a, v) => a + v, 0) > 0, '… it loses sales when it runs out');
  check(st.cost[12] === p.back[3] * st.lost[12] + p.hold[3] * st.stock[12], '… and pays the shortage cost per sale lost');
}

/* 4. waiting */
{
  const p = presetParams('classic');
  const o = orders((k, w) => (k === 1 && w >= 3) ? undefined : 4, 10);
  const s = simulate(p, o, { weeks:10 });
  check(s.known === 3, 'a link that has not ordered week 3 holds the chain at week 3 (week 4 unknown)');
  check(s.next[1] === 3 && seatWeek(s, 1).week === 3 && !seatWeek(s, 1).waiting, 'that link plays week 3');
  check(s.next[0] === 4 && seatWeek(s, 0).waiting, 'the others wait for week 4');
}

/* 5. bots: deterministic, and they make the wave */
{
  const p = presetParams('classic');
  const a = simulate(p, [{}, {}, {}, {}], { weeks:36, bots:[true, true, true, true], seed:'m1|LIMA' });
  const b = simulate(p, [{}, {}, {}, {}], { weeks:36, bots:[true, true, true, true], seed:'m1|LIMA' });
  check(JSON.stringify(a.links.map((x) => x.order)) === JSON.stringify(b.links.map((x) => x.order)), 'bots are deterministic');
  const c = simulate(p, [{}, {}, {}, {}], { weeks:36, bots:[true, true, true, true], seed:'m1|OSLO' });
  check(JSON.stringify(a.links.map((x) => x.order)) !== JSON.stringify(c.links.map((x) => x.order)), 'another seed, other tempers');
  const st = stats(a);
  check(st.links[0].amplification > st.links[3].amplification && st.links[3].amplification > 1,
    'typical bots amplify demand, more and more upstream (' + st.links.map((l) => l.amplification.toFixed(1)).join(' / ') + ')');
  const calm = stats(replay(p, 36, 'x', 'calm'));
  check(calm.total < st.total, 'calm bots (count what is on its way) cost less: ' + Math.round(calm.total) + ' vs ' + Math.round(st.total));
  /* a human with three bots */
  const h = simulate(p, orders((k, w) => k === 2 ? 6 : undefined, 5), { weeks:36, bots:[true, true, false, true], seed:'z' });
  check(h.known === 6 && h.next[2] === 6, 'with one human, bots play along and the chain waits for the human');
}

/* 6. what a link sees */
{
  const p = presetParams('bag');                    /* info [2,2,2,2], ship [2,2,2,2] */
  const s = simulate(p, orders(() => 4, 9), { weeks:20 });
  const v0 = view(s, 0, 5), v2 = view(s, 2, 5), v3 = view(s, 3, 5);
  check(v0.goodsIn.length === 2 && v0.planned.length === 1, 'atelier: 1 order planned, 2 weeks of production under way');
  check(v2.goodsIn.length === 2 && v2.ordersOut.length === 1 && v2.ordersIn === 1 && v2.goodsOut.length === 2,
    'regional hub: 2 trucks coming, 1 order on its way up, 1 envelope coming down, its trucks to the boutique');
  check(v3.goodsOut.length === 0 && v3.ordersIn === 0, 'boutique: customers buy at the counter');
  const long = normalize(Object.assign(presetParams('watches'), { info:[2, 1, 1, 1], ship:[8, 1, 2, 1] }));
  const sw = simulate(long, orders(() => 4, 9), { weeks:20 });
  check(view(sw, 0, 5).planned.length === 1 && view(sw, 0, 5).goodsIn.length === 8, 'a long pipe: 1 order planned, 8 weeks in production');
}

/* 6b. the presets: the original lead times, and the costs of the CentraleSupélec
   game in proportion to the price (stock 0.5 %, shortage 1 %, per week) */
{
  const ok = PRODUCT_KEYS.every((k) => {
    const p = presetParams(k);
    return p.info.join() === '2,2,2,2' && p.ship.join() === '2,2,2,2' && !p.lostSales && p.stock0.join() === '12,12,12,12'
      && p.flow0 === 4 && p.demand.kind === 'pulse' && p.demand.peak === 8 && p.demand.at === 3 && p.demand.len === 4 && p.back.every((b, j) => b === 2 * p.hold[j]);
  });
  check(ok, 'every product: orders 2 weeks, goods 2 weeks, 12 in stock, 4 a week, 8 in weeks 3-6, then 4 again, backlog, shortage = 2 x stock');
  check(demandSeries(presetParams('bag').demand, 9).slice(1).join(',') === '4,4,8,8,8,8,4,4,4', 'the default demand: a pulse from week 3, four weeks long');
  check(normalize({ demand:{ kind:'step' } }).demand.at === 3 && normalize({ demand:{ kind:'season' } }).demand.start === 3
    && normalize({ demand:{ kind:'launch' } }).demand.at === 3, 'every demand profile changes from week 3 by default');
  check(niceCost(0.2) === 0.5 && niceCost(1.4) === 1.5 && niceCost(12.4) === 12 && niceCost(144) === 145 && niceCost(0) === 0,
    'costs are rounded the way people quote them (0.5 steps, units, 5s)');
  const c = costsFromPrice(100);
  check(c.hold === 0.5 && c.back === 1, 'a case priced 100: 0.5 a week in stock, 1 a week owed (the CentraleSupélec game)');
  const b = costsFromPrice(2000);
  check(b.hold === 10 && b.back === 20, 'a 2 000 € bag: 10 € a week in stock, 20 € a week owed');
  const cl = presetParams('classic');
  check(cl.price === 100 && cl.hold[0] === 0.5 && cl.back[0] === 1, 'the classic preset is the CentraleSupélec game');
  const q = normalize(Object.assign(presetParams('bag'), { price:4000, hold:[1, 1, 1, 1], back:[3, 3, 3, 3] }));
  check(q.hold.join() === '20,20,20,20' && q.back.join() === '40,40,40,40', 'the price sets the costs of the four links (4 000 € → 20 / 40)');
  check(money(1.5, cl) === '1,5\u00a0pts' && money(10000, presetParams('bag'), true) === '10\u00a0000\u00a0€', 'small costs keep their half, a price is written in full, never split across lines');
  const bag = presetParams('bag');
  check(money(12600, bag) === '12\u00a0600\u00a0€' && money(1770400, bag) === '1\u00a0770\u00a0400\u00a0€' && money(112.5, presetParams('champagne')) === '112,5\u00a0€'
        && money(100.5, cl) === '100,5\u00a0pts' && money(1, cl) === '1\u00a0pt' && money(0, bag) === '0\u00a0€',
    'an amount is written in full, whatever its size, and keeps its half: the lines of a screen add up');
  check(moneyAxis(5000, bag, 20000) === '5\u00a0k€' && moneyAxis(2500, bag, 12500) === '2\u00a0500\u00a0€' && moneyAxis(1.5e6, bag, 3e6) === '1,5\u00a0M€' && moneyAxis(0, bag, 3e6) === '0\u00a0€',
    'only the scale of a chart is shortened, every tick in the same unit');
}

/* 7. normalize keeps bad input in range */
{
  const q = normalize({ product:'bag', info:[-3, 0, 'x', 99], ship:[0, 1, 2, 3], hold:'a', demand:{ kind:'custom', values:'4, 5,x;6' } });
  check(q.info[0] === 0 && q.info[1] === 1 && q.info[2] === 2 && q.info[3] === 12, 'delays clamped (maker may plan at 0, links at least 1, nonsense = the preset)');
  check(q.ship[0] === 1, 'production takes at least a week');
  check(JSON.stringify(q.demand.values) === '[4,5,6]', 'custom demand parsed from text');
  check(demandSeries(q.demand, 5).slice(1).join(',') === '4,5,6,6,6', 'custom demand holds its last value');
}

/* the presets, played by typical bots and by calm bots */
console.log('\nproduct      total typical   total calm   amplif. maker/central/regional/store   max backlog');
for(const key of PRODUCT_KEYS){
  const p = presetParams(key);
  const W = 40;
  const runs = ['A', 'B', 'C', 'D', 'E'].map((sd) => stats(replay(p, W, 'seed' + sd, 'typical')));
  const avg = runs.reduce((s, r) => s + r.total, 0) / runs.length;
  const calm = stats(replay(p, W, 'x', 'calm'));
  const amp = [0, 1, 2, 3].map((k) => (runs.reduce((s, r) => s + (r.links[k].amplification || 0), 0) / runs.length).toFixed(1)).join(' / ');
  const mb = Math.max(...runs.map((r) => Math.max(...r.links.map((l) => l.maxBack))));
  console.log(key.padEnd(12) + money(avg, p).padStart(12) + money(calm.total, p).padStart(14) + '   ' + amp.padEnd(34) + mb);
}
console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED');
process.exit(fails ? 1 : 0);
