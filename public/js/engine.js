/* =========================================================================
   CHAIN REACTION — the engine
   -------------------------------------------------------------------------
   A four-link supply chain, played week by week:

        link 1 ───▶ link 2 ───▶ link 3 ───▶ link 4 ───▶ customers
        maker       central     regional    store
        (atelier,   warehouse   hub,        boutique,
         cellars…)              importer…   shop…)

   Goods flow down the chain, orders flow up. Each link sees only its own
   stock, the orders it receives and what it has sent itself.

   The whole chain is a pure function of its parameters and of the orders
   each link placed: nothing else is stored. Every page - a player, the
   admin, the live screen, the debrief - replays the same orders and gets
   the same weeks. Links played by the computer are part of that function:
   a bot orders by a rule of thumb with a little seeded noise, so every
   page computes the same bot orders without anybody writing them down.

   Week w, for every link at the same time:
     1. goods arrive     what the supplier sent ship[k] weeks ago (the maker:
                         what it ordered info[0] + ship[0] weeks ago)
     2. an order arrives what the next link ordered info[k+1] weeks ago
                         (the store: this week's customer demand)
     3. ship             as much as possible of that order plus the backlog
                         (the store may lose the sale instead: lostSales)
     4. order            the player's decision, read by the supplier info[k]
                         weeks later (the maker: production starts after
                         info[0] weeks and takes ship[0] weeks)
   Delays between links are at least one week - everybody plays the same
   week at the same time - so week w needs only orders of the weeks before
   it: once every link has ordered for week w-1, week w is known for the
   whole chain.

   Only + - * / and Math.round/floor/min/max are used on the numbers the
   pages must agree on: every browser computes them bit for bit alike.
   ========================================================================= */

export const LINKS = 4;

/* ---------------------------------------------------------------------------
   Products. Each preset is a starting point the facilitator can change game
   by game and chain by chain (names, delays, costs, demand).

   Delays - the same for every product, those of the beer game developed
   with CentraleSupélec: an order takes 2 weeks to reach the supplier, goods
   2 weeks to arrive; the maker gets its production 4 weeks after ordering
   it (2 weeks before production starts, 2 weeks of production).
     info[k]: weeks for link k's order to reach its supplier (link 1: weeks
              before production starts).
     ship[k]: weeks for goods to reach link k from its supplier (link 1:
              production time).
   Costs - the proportions of that game (0.5 for a unit in stock, 1 for a
   unit owed, per week, for a case priced 100), from ONE parameter, the price
   of a unit:
     stock     0.5 % of the price a week (about 26 % a year), rounded (niceCost)
     shortage  twice the stock cost (a unit owed, per week)
   As in the classic game, every link carries a backlog (no lost sale).
   Customers buy 4 a week; by default (a pulse) 8 a week from week 3 to
   week 6, then 4 again.
   --------------------------------------------------------------------------- */
export const STOCK_PCT = 0.5;           /* % of the price, per unit in stock and per week */
export const SHORT_FACTOR = 2;          /* a unit owed costs twice a unit in stock */
/* a cost that reads well: steps of 0.5 under 10, whole units under 100,
   steps of 5 above */
export function niceCost(x){
  if(!(x > 0)) return 0;
  if(x < 10) return Math.max(0.5, Math.round(x * 2) / 2);
  if(x < 100) return Math.round(x);
  return Math.round(x / 5) * 5;
}
/* the weekly stock and shortage costs of a unit sold at `price` */
export function costsFromPrice(price){
  const hold = niceCost(price * STOCK_PCT / 100);
  return { hold, back:hold * SHORT_FACTOR };
}
const BASE = {
  info: [2, 2, 2, 2], ship: [2, 2, 2, 2], lostSales: false,
  stock0: [12, 12, 12, 12], flow0: 4, demand: { kind: 'pulse', base: 4, peak: 8, at: 3, len: 4 }, currency: '€'
};
function preset(label, tagline, p){
  const c = costsFromPrice(p.price);
  const params = Object.assign(JSON.parse(JSON.stringify(BASE)), p, { hold:[c.hold, c.hold, c.hold, c.hold], back:[c.back, c.back, c.back, c.back] });
  return { label, tagline, params };
}
export const PRODUCTS = {
  bag: preset('Leather goods', 'A handbag, from the atelier to the boutique', {
    names: ['Atelier', 'Central warehouse', 'Regional hub', 'Boutique'], short: ['Atelier', 'Central', 'Hub', 'Boutique'],
    customer: 'Clients', unit: 'bags', unit1: 'bag', unitNote: 'a handbag',
    price: 2000,
    story: 'A celebrity is seen with the bag: from week 3 the boutique sells twice as many, for four weeks, then sales go back to normal.'
  }),
  champagne: preset('Champagne', 'A cuvée, from the cellars to the wine shop', {
    names: ['Cellars', 'Maison warehouse', 'Importer', 'Wine shop'], short: ['Cellars', 'Maison', 'Importer', 'Shop'],
    customer: 'Consumers', unit: 'cases', unit1: 'case', unitNote: 'a case of 6 bottles',
    price: 300,
    story: 'A famous critic praises the cuvée: from week 3 the shop sells twice as many cases, for four weeks, then sales go back to normal.'
  }),
  perfume: preset('Perfume', 'A fragrance, from the plant to the beauty store', {
    names: ['Plant', 'Central DC', 'Distributor', 'Beauty store'], short: ['Plant', 'Central', 'Distributor', 'Store'],
    customer: 'Shoppers', unit: 'cartons', unit1: 'carton', unitNote: 'a carton of 6 bottles',
    price: 600,
    story: 'A new face in the campaign: from week 3 the store sells twice as many, for four weeks, then sales go back to normal.'
  }),
  watches: preset('Watches', 'A watch, from the manufacture to the boutique', {
    names: ['Manufacture', 'Central warehouse', 'Regional hub', 'Boutique'], short: ['Manufacture', 'Central', 'Hub', 'Boutique'],
    customer: 'Clients', unit: 'watches', unit1: 'watch', unitNote: 'a watch',
    price: 8000,
    story: 'A new ambassador wears it: from week 3 the boutique sells twice as many, for four weeks, then sales go back to normal.'
  }),
  jewelry: preset('Jewelry', 'A jewel, from the atelier to the boutique', {
    names: ['Atelier', 'Central warehouse', 'Regional hub', 'Boutique'], short: ['Atelier', 'Central', 'Hub', 'Boutique'],
    customer: 'Clients', unit: 'pieces', unit1: 'piece', unitNote: 'a jewel',
    price: 10000,
    story: 'An actress wears it on the red carpet: from week 3 the boutique sells twice as many, for four weeks, then sales go back to normal.'
  }),
  classic: preset('Classic beer game', 'The original: beer, from the brewery to the retailer', {
    names: ['Brewery', 'Distributor', 'Wholesaler', 'Retailer'], short: ['Brewery', 'Distributor', 'Wholesaler', 'Retailer'],
    customer: 'Consumers', unit: 'cases', unit1: 'case', unitNote: '', currency: 'pts',
    price: 100,
    story: 'Customers buy 4 cases a week, 8 from week 3 to week 6, then 4 again.'
  })
};
export const PRODUCT_KEYS = ['bag', 'champagne', 'perfume', 'watches', 'jewelry', 'classic'];

export const DEMAND_KINDS = {
  pulse:  'Pulse — up for a few weeks, then back to normal',
  step:   'Step — one change, for good',
  season: 'Season — a peak, then back',
  launch: 'Launch — a rush, then a new level',
  custom: 'Custom — week by week'
};

const clone = (o) => JSON.parse(JSON.stringify(o));
const int = (v, lo, hi, d) => {
  v = Math.floor(Number(v));
  if(!isFinite(v)) v = d;
  return Math.max(lo, Math.min(hi, v));
};
const num = (v, lo, hi, d) => {
  v = Number(v);
  if(!isFinite(v)) v = d;
  return Math.max(lo, Math.min(hi, v));
};
const arr4 = (a, f) => [0, 1, 2, 3].map((k) => f(Array.isArray(a) ? a[k] : a, k));

/* The preset of a product, ready to play. */
export function presetParams(key){
  const pr = PRODUCTS[key] || PRODUCTS.bag;
  return normalize(Object.assign({ product: PRODUCTS[key] ? key : 'bag', label: pr.label }, clone(pr.params)));
}

/* Any parameter set as the engine needs it: every field present, every
   number in range. Pages run it on what they read, so a document edited by
   hand in the console can never stop a chain. */
export function normalize(p){
  p = p ? clone(p) : {};
  const base = presetParams.inner(p.product);
  const q = {};
  q.product = PRODUCTS[p.product] ? p.product : 'custom';
  q.changed = !!p.changed;                 /* a preset the facilitator has changed (its icon stays) */
  q.label = String(p.label || (PRODUCTS[p.product] || {}).label || 'Custom').slice(0, 40);
  q.names = arr4(p.names, (v, k) => String(v || base.names[k]).slice(0, 28));
  q.short = arr4(p.short, (v, k) => String(v || q.names[k]).slice(0, 14));
  q.customer = String(p.customer || base.customer).slice(0, 28);
  q.unit = String(p.unit || base.unit).slice(0, 16);
  q.unit1 = String(p.unit1 || base.unit1).slice(0, 16);
  q.unitNote = String(p.unitNote == null ? (base.unitNote || '') : p.unitNote).slice(0, 40);
  /* the price of a unit sets the costs (stock 0.5 % a week, shortage twice
     that, rounded); without a price, the costs given link by link */
  q.price = num(p.price, 0, 1e7, base.price || 0);
  q.currency = String(p.currency == null ? base.currency : p.currency).slice(0, 6);
  /* the maker may plan the same week (0); between links an order takes at
     least a week, and goods too */
  q.info = arr4(p.info, (v, k) => int(v, k === 0 ? 0 : 1, 12, base.info[k]));
  q.ship = arr4(p.ship, (v, k) => int(v, 1, 16, base.ship[k]));
  q.hold = arr4(p.hold, (v, k) => num(v, 0, 1e5, base.hold[k]));
  q.back = arr4(p.back, (v, k) => num(v, 0, 1e6, base.back[k]));
  if(q.price > 0){
    const c = costsFromPrice(q.price);
    q.hold = [c.hold, c.hold, c.hold, c.hold]; q.back = [c.back, c.back, c.back, c.back];
  }
  q.lostSales = !!p.lostSales;
  q.stock0 = arr4(p.stock0, (v, k) => int(v, 0, 9999, base.stock0[k]));
  q.flow0 = int(p.flow0, 0, 999, base.flow0);
  q.demand = normDemand(p.demand || base.demand, q.flow0);
  q.story = String(p.story == null ? (base.story || '') : p.story).slice(0, 240);
  return q;
}
/* the raw preset (no normalizing), for normalize's defaults */
presetParams.inner = (key) => clone((PRODUCTS[key] || PRODUCTS.bag).params);

function normDemand(d, flow0){
  d = d || {};
  const kind = DEMAND_KINDS[d.kind] ? d.kind : 'pulse';
  const b = int(d.base, 0, 999, flow0);
  if(kind === 'pulse') return { kind, base:b, peak:int(d.peak, 0, 999, b * 2), at:int(d.at, 1, 200, 3), len:int(d.len, 1, 52, 4) };
  if(kind === 'step') return { kind, base:b, to:int(d.to, 0, 999, b * 2), at:int(d.at, 1, 200, 3) };
  if(kind === 'season') return { kind, base:b, peak:int(d.peak, 0, 999, b * 2), start:int(d.start, 1, 200, 3),
    rise:int(d.rise, 0, 52, 3), len:int(d.len, 0, 52, 4), fall:int(d.fall, 0, 52, 2) };
  if(kind === 'launch') return { kind, base:b, peak:int(d.peak, 0, 999, b * 3), at:int(d.at, 1, 200, 3),
    len:int(d.len, 1, 52, 4), to:int(d.to, 0, 999, b * 2) };
  const vals = (Array.isArray(d.values) ? d.values : String(d.values || '').split(/[\s,;]+/))
    .map((v) => int(v, 0, 999, NaN)).filter((v) => isFinite(v)).slice(0, 200);
  return { kind:'custom', values: vals.length ? vals : [b] };
}

/* Customer demand, week 1..weeks (index 0 unused). The same for every chain
   with the same parameters: a room compares like with like. */
export function demandSeries(d, weeks){
  const out = [d.base == null ? 0 : d.base];
  for(let w = 1; w <= weeks; w++) out.push(demandAt(d, w));
  return out;
}
export function demandAt(d, w){
  if(d.kind === 'pulse') return w >= d.at && w < d.at + d.len ? d.peak : d.base;
  if(d.kind === 'step') return w >= d.at ? d.to : d.base;
  if(d.kind === 'season'){
    const s = d.start, top = s + d.rise, end = top + d.len, back = end + d.fall;
    if(w < s) return d.base;
    if(w < top) return Math.round(d.base + (d.peak - d.base) * (w - s + 1) / (d.rise + 1));
    if(w < end) return d.peak;
    if(w < back) return Math.round(d.peak - (d.peak - d.base) * (w - end + 1) / (d.fall + 1));
    return d.base;
  }
  if(d.kind === 'launch'){
    if(w < d.at) return d.base;
    if(w < d.at + d.len) return d.peak;
    return d.to;
  }
  const v = d.values;
  return v[Math.min(w - 1, v.length - 1)];
}

/* ---------------------------------------------------------------------------
   Seeded noise for the bots: one number in [0, 1) per (seed, link, week),
   from integer arithmetic only.
   --------------------------------------------------------------------------- */
export function hash(str){
  let h = 2166136261 >>> 0;
  str = String(str);
  for(let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
export function rand01(str){
  let a = hash(str) | 0;
  a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/* ---------------------------------------------------------------------------
   Bots. A link played by the computer orders the way people do in this game
   (J. Sterman, "Modeling managerial behavior", 1989): it smooths the orders
   it receives into an expected demand, corrects its stock towards a target,
   and counts only part of what is already on its way:

       order = expected + alpha x (anchor - net stock - beta x on order)

   With beta < 1 the goods already ordered are under-counted, so it orders
   again what is already coming - the human mistake that makes the wave.
   Each bot has its own temper (alpha, beta, theta, noise), drawn once from
   the seed. The CALM bot of the debrief uses the same rule but counts all
   that is on its way (beta = 1), and scales its target with demand.
   --------------------------------------------------------------------------- */
export function persona(seed, k){
  const r = (n) => rand01(seed + '|persona|' + k + '|' + n);
  return {
    theta: 0.25 + 0.3 * r(1),       /* how fast the expected demand follows the orders received */
    alpha: 0.2 + 0.25 * r(2),       /* how hard the stock is pulled back to its target */
    beta:  0.1 + 0.35 * r(3),       /* the share of the goods on their way it counts */
    noise: 0.15 + 0.2 * r(4),       /* how often it nudges its order by a unit or so */
    calm:  false
  };
}
export const CALM = { theta:0.25, alpha:0.3, beta:1, noise:0, calm:true };

function botOrder(p, k, w, L, per, seed){
  const lead = p.info[k] + p.ship[k] - 1;                     /* weeks of goods and orders in the pipe, after this week's receipt */
  const expected = L.exp[w];
  const net = L.stock[w] - L.back[w];
  const onOrder = L.onOrder[w];
  const target = p.stock0[k];
  const anchor = per.calm ? target + expected * lead : target + per.beta * p.flow0 * lead;
  let raw = expected + per.alpha * (anchor - net - per.beta * onOrder);
  if(per.noise > 0 && rand01(seed + '|n|' + k + '|' + w) < per.noise){
    const step = Math.max(1, Math.round(Math.abs(raw) * 0.1));
    raw += rand01(seed + '|s|' + k + '|' + w) < 0.5 ? -step : step;
  }
  return Math.max(0, Math.min(999, Math.round(raw)));
}

/* ---------------------------------------------------------------------------
   The simulation.
     p       normalized parameters
     orders  [o1, o2, o3, o4]: per link, { week: quantity } as the players
             placed them (missing week = not ordered yet)
     opts    { weeks, bots:[b1..b4] (true = computer), seed, personas? }
   Returns, per link, arrays indexed by week (0 = the start):
     recv   goods received          inc    order received (store: demand)
     sent   goods sent              stock  stock at the end of the week
     back   backlog at the end      lost   sales lost (store, lostSales)
     cost   cost of the week        order  order placed (undefined: not yet)
     exp    expected demand (bots)  onOrder goods ordered, not yet received
   and known = the last week computed (every link's state known),
   next[k] = the week link k has to order next (weeks + 1: done).
   --------------------------------------------------------------------------- */
export function simulate(p, orders, opts){
  opts = opts || {};
  const W = int(opts.weeks, 1, 200, 36);
  const bots = opts.bots || [false, false, false, false];
  const seed = String(opts.seed || 'chain');
  const per = opts.personas || [0, 1, 2, 3].map((k) => persona(seed, k));
  const dem = demandSeries(p.demand, W);
  const L = [0, 1, 2, 3].map((k) => ({
    recv:[0], inc:[0], sent:[0], stock:[p.stock0[k]], back:[0], lost:[0], cost:[0], order:[],
    exp:[p.flow0], onOrder:[p.flow0 * (p.info[k] + p.ship[k])], bot: !!bots[k]
  }));
  const given = (k, w) => {
    const o = orders && orders[k];
    if(!o) return undefined;
    const v = o[w];
    if(v === undefined || v === null || v === '') return undefined;
    const n = Math.floor(Number(v));
    return isFinite(n) && n >= 0 ? Math.min(n, 9999) : undefined;
  };
  const orderAt = (k, t) => t < 1 ? p.flow0 : L[k].order[t];
  const sentAt = (k, t) => t < 1 ? p.flow0 : L[k].sent[t];
  let known = 0;
  for(let w = 1; w <= W; w++){
    if(w > 1 && L.some((x) => x.order[w - 1] === undefined)) break;
    for(let k = 0; k < LINKS; k++){
      const x = L[k];
      const recv = k === 0 ? orderAt(0, w - p.info[0] - p.ship[0]) : sentAt(k - 1, w - p.ship[k]);
      const inc = k === LINKS - 1 ? dem[w] : orderAt(k + 1, w - p.info[k + 1]);
      const avail = x.stock[w - 1] + recv;
      const due = x.back[w - 1] + inc;
      const sent = Math.min(avail, due);
      let back = due - sent, lost = 0;
      if(k === LINKS - 1 && p.lostSales){ lost = back; back = 0; }
      x.recv[w] = recv; x.inc[w] = inc; x.sent[w] = sent;
      x.stock[w] = avail - sent; x.back[w] = back; x.lost[w] = lost;
      x.cost[w] = p.hold[k] * x.stock[w] + p.back[k] * (back + lost);
      const seenDemand = opts.shareDemand ? dem[w] : inc;      /* what-if: every link sees the customers' demand */
      x.exp[w] = per[k].theta * seenDemand + (1 - per[k].theta) * x.exp[w - 1];
      /* on order after this week's receipt: everything ordered before this
         week that has not arrived yet (onOrder[0] already holds the orders
         placed before the game, week 0 included) */
      x.onOrder[w] = x.onOrder[w - 1] + (w > 1 ? x.order[w - 1] : 0) - recv;
    }
    for(let k = 0; k < LINKS; k++){
      const g = given(k, w);
      L[k].order[w] = g !== undefined ? g : (L[k].bot ? botOrder(p, k, w, L[k], per[k], seed) : undefined);
    }
    known = w;
  }
  const next = L.map((x) => {
    for(let w = 1; w <= known; w++) if(x.order[w] === undefined) return w;
    return known === W ? W + 1 : known + 1;
  });
  return { weeks:W, demand:dem, known, links:L, next, params:p };
}

/* The week a link plays now: its first week without an order, if that week
   is known; else it waits (for the chain). */
export function seatWeek(sim, k){
  const n = sim.next[k];
  if(n > sim.weeks) return { week:sim.weeks, done:true, waiting:false };
  return { week:n, done:false, waiting:n > sim.known };
}

/* What link k sees in week w (after shipping, before ordering): the week's
   numbers and the pipelines around it. Quantities on their way to the link,
   and those it sent, are visible; the orders its customer link has posted
   are not (envelopes). */
export function view(sim, k, w){
  const p = sim.params, x = sim.links[k];
  const v = {
    week:w, link:k,
    stockBefore:x.stock[w - 1], backBefore:x.back[w - 1],
    recv:x.recv[w], inc:x.inc[w], due:x.back[w - 1] + x.inc[w], sent:x.sent[w],
    stock:x.stock[w], back:x.back[w], lost:x.lost[w], cost:x.cost[w],
    total:0, order:x.order[w],
    goodsIn:[], planned:[], ordersOut:[], ordersIn:0, goodsOut:[]
  };
  for(let t = 1; t <= w; t++) v.total += x.cost[t];
  const orderAt = (j, t) => t < 1 ? p.flow0 : sim.links[j].order[t];
  const sentAt = (j, t) => t < 1 ? p.flow0 : sim.links[j].sent[t];
  if(k === 0){
    /* production under way: started info[0] weeks after being ordered,
       ready ship[0] weeks later */
    const lag = p.info[0] + p.ship[0];
    for(let d = 1; d <= p.ship[0]; d++){
      const t = w + d - lag;            /* the week it was ordered */
      if(t <= w - 1 || (t < 1)) v.goodsIn.push({ qty:orderAt(0, t), in:d });
    }
    for(let t = w - p.info[0] + 1; t <= w - 1; t++){
      if(t + p.info[0] + p.ship[0] > w + p.ship[0]) v.planned.push({ qty:orderAt(0, t), in:t + p.info[0] - w });
    }
  }else{
    for(let d = 1; d <= p.ship[k]; d++){
      const t = w + d - p.ship[k];      /* the week the supplier sent it */
      v.goodsIn.push({ qty:sentAt(k - 1, t), in:d });
    }
    for(let t = w - p.info[k] + 1; t <= w - 1; t++) v.ordersOut.push({ qty:orderAt(k, t), in:t + p.info[k] - w });
  }
  if(k < LINKS - 1){
    v.ordersIn = Math.max(0, p.info[k + 1] - 1);
    for(let d = 1; d <= p.ship[k + 1]; d++){
      const t = w + d - p.ship[k + 1];
      v.goodsOut.push({ qty:sentAt(k, t), in:d });
    }
  }
  return v;
}

/* ---------------------------------------------------------------------------
   Figures for the results and the debrief, over weeks 1..upTo.
   amplification = spread of a link's orders / spread of customer demand.
   --------------------------------------------------------------------------- */
const sd = (a) => {
  if(a.length < 2) return 0;
  const m = a.reduce((s, v) => s + v, 0) / a.length;
  return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / a.length);
};
export function stats(sim, upTo){
  const p = sim.params;
  const W = Math.min(upTo == null ? sim.known : upTo, sim.known);
  const dem = sim.demand.slice(1, W + 1);
  const dsd = sd(dem);
  const links = sim.links.map((x, k) => {
    let hold = 0, back = 0, lost = 0, maxBack = 0, maxStock = 0, maxOrder = 0;
    const ords = [];
    for(let w = 1; w <= W; w++){
      hold += p.hold[k] * x.stock[w];
      back += p.back[k] * (x.back[w] + x.lost[w]);
      lost += x.lost[w];
      maxBack = Math.max(maxBack, x.back[w]);
      maxStock = Math.max(maxStock, x.stock[w]);
      if(x.order[w] !== undefined){ ords.push(x.order[w]); maxOrder = Math.max(maxOrder, x.order[w]); }
    }
    const osd = sd(ords);
    return { hold, back, cost:hold + back, lost, maxBack, maxStock, maxOrder,
             amplification: dsd > 0 ? osd / dsd : null };
  });
  return { weeks:W, links, total:links.reduce((s, l) => s + l.cost, 0),
           demandTotal: dem.reduce((s, v) => s + v, 0), demandMax: Math.max(0, ...dem) };
}

/* The same chain, every link played by a given kind of bot: the yardstick
   of the debrief ("what if every link counted what is on its way?"). */
export function replay(p, weeks, seed, kind, extra){
  const per = [0, 1, 2, 3].map((k) => kind === 'calm' ? CALM : persona(seed, k));
  return simulate(p, [{}, {}, {}, {}], Object.assign({ weeks, bots:[true, true, true, true], seed, personas:per }, extra || {}));
}

/* An amount in the currency of its parameters, written in full, so that the
   lines of a screen add up: 12 600 €, never "13 k€", and a half stays a half
   (112,5 €). Spaces are no-break spaces: "2 000 €" never breaks across two
   lines. */
export function money(v, p){
  const c = (p && p.currency) || '', NB = '\u00a0';
  const r = Math.round(v * 10) / 10;
  const s = r.toLocaleString('fr-FR', { maximumFractionDigits:1 }).replace(/[\u202f\u00a0 ]/g, NB);
  return c ? s + NB + (c === 'pts' && Math.abs(r) === 1 ? 'pt' : c) : s;
}
/* The scale of a chart, the only place where an amount is shortened: every
   tick in the same unit (k, M), picked from the top of the scale. */
export function moneyAxis(v, p, top){
  const t = Math.abs(top == null ? v : top);
  const u = t >= 2e6 ? ['M', 1e6] : t >= 2e4 ? ['k', 1e3] : null;
  if(!u || !v) return money(v, p);
  const c = (p && p.currency) || '', NB = '\u00a0';
  const s = (Math.round(v / u[1] * 100) / 100).toLocaleString('fr-FR', { maximumFractionDigits:2 }).replace(/[\u202f\u00a0 ]/g, NB) + NB + u[0];
  return c ? s + (/^[A-Za-z]/.test(c) ? NB : '') + c : s;
}

