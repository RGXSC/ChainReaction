/* =========================================================================
   CHAIN REACTION — the player's page
   -------------------------------------------------------------------------
   Two ways in:
     online  a seat of a match: code + password (or a link carrying both).
             An anonymous account claims the seat; the security rules check
             the password. The page listens to three documents only - the
             match, its chain, and the chain's orders - and to the room's
             clock just while it waits at the start of a week for other
             chains (when the facilitator made the room wait).
     solo    ?solo: a practice game in this browser, the three other links
             played by bots.
   The state of the chain is never stored: it is replayed from the orders
   by the engine, the same way on every page. An order placed here is kept
   on this device until the server has it (network cuts, reloads).
   ========================================================================= */
import * as S from './store.js';
import { P, weeksOf, roomAllows, clockChains, chainOfSeat, linkOfSeat, normCode, esc, fmt, plural } from './match.js';
import { PRODUCTS, PRODUCT_KEYS, LINKS, presetParams, normalize, simulate, seatWeek, view, stats, money, demandSeries } from './engine.js';
import { icon, linkIcon, productIcon } from './icons.js';
import { mountChart, LINK_COLORS, DEMAND_COLOR } from './chart.js';

const $ = (id) => document.getElementById(id);
const SESS = 'cr.seat.session.v1';                   /* this tab's seat */
const LAST = 'cr.seat.last.v1';                      /* this device's last seat, to rejoin */
const SOLO = 'cr.solo.v1';
const cacheKey = (m, s) => 'cr.seat.cache.' + m + '.' + s;
const stepKey = (m, s) => 'cr.seat.step.' + m + '.' + s;
const BEAT = 180000;

const G = {
  mode:null,                         /* 'online' | 'solo' */
  m:null, seat:null, chainId:null, link:0,
  match:null, chain:null, ordersDoc:null, clock:null,
  pending:{},                        /* week -> quantity ordered here, not yet on the server */
  briefed:false, name:'', resetAt:0,
  params:null, weeks:36, bots:[false, false, false, false], seed:'',
  sim:null,
  week:0, step:1, gate:0,            /* the week on screen, its step, the last week the room let through */
  fast:false, solo:null
};
let unsubs = [], unsubClock = null, beat = null, pushTimer = null, retryTimer = null, pushing = false;
let fastTimer = null, histChart = null, endChart = null, lastWrite = 0;
let saveState = 'ok', failingSince = 0, saveReason = '';

/* ------------------------------------------------------------------ utils */
function show(id){
  ['login', 'solo', 'brief', 'game', 'end'].forEach((s) => $('screen-' + s).classList.toggle('hidden', s !== id));
}
function toast(msg){
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 3200);
}
function modal(html, cls){
  const back = document.createElement('div'); back.className = 'modal-back';
  back.innerHTML = '<div class="modal ' + (cls || '') + '">' + html + '</div>';
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if(e.key === 'Escape'){ e.preventDefault(); close(); } };
  back.addEventListener('click', (e) => { if(e.target === back) close(); });
  document.addEventListener('keydown', onKey);
  $('modal-root').appendChild(back);
  back.querySelectorAll('[data-close]').forEach((b) => b.onclick = close);
  return { box:back.firstChild, close };
}
const P_ = () => G.params;
const unitN = (n) => n === 1 ? P_().unit1 : P_().unit;
const cur = (v) => money(v, P_());
const supplierName = (k) => k === 0 ? 'production' : P_().names[k - 1];
const customerName = (k) => k === LINKS - 1 ? P_().customer : P_().names[k + 1];
const linkName = (k) => P_().names[k];
const wk = (n) => n + ' ' + plural(n, 'week', 'weeks');
const isDenied = (e) => /permission|insufficient/i.test((e && (e.code || e.message)) || '');

/* ------------------------------------------------------------ the chain */
function ordersArr(){
  if(G.mode === 'solo'){
    return [0, 1, 2, 3].map((k) => k === G.link ? Object.assign({}, G.solo.orders) : {});
  }
  const d = G.ordersDoc || {};
  const arr = [0, 1, 2, 3].map((k) => Object.assign({}, d['o' + (k + 1)] || {}));
  Object.keys(G.pending).forEach((w) => { if(arr[G.link][w] === undefined) arr[G.link][w] = G.pending[w]; });
  return arr;
}
function recompute(){
  if(!G.params) return;
  G.sim = simulate(G.params, ordersArr(), { weeks:G.weeks, bots:G.bots, seed:G.seed });
  render();
}
/* the room as this tab should count it: its own hand moved to the week it
   has ordered here, even before the server has it */
function roomList(){
  if(!G.clock) return [];
  const mine = G.sim ? Math.max(0, G.sim.next[G.link] - 1) : 0;
  const c = JSON.parse(JSON.stringify(G.clock));
  c.done = c.done || {};
  if(c.done[G.seat] !== null && (c.done[G.seat] || 0) < mine) c.done[G.seat] = mine;
  return clockChains(c, G.weeks);
}

/* ---------------------------------------------------------------- route */
function render(){
  if(!G.params || !G.sim) return;
  if(!G.briefed){ show('brief'); renderBrief(); return; }
  const sw = seatWeek(G.sim, G.link);
  if(sw.done){ stopFast(); show('end'); renderEnd(); return; }
  show('game');
  renderGame(sw);
}

/* ============================================================ briefing */
function chainMap(host, opts){
  opts = opts || {};
  const p = P_();
  let h = '';
  for(let k = 0; k < LINKS; k++){
    const bot = G.mode === 'online' && G.bots[k] && k !== G.link;
    const tag = k === G.link ? '<span class="tag">you</span>' : bot ? '<span class="tag bot">computer</span>' : '<span class="tag" style="visibility:hidden">·</span>';
    h += '<div class="node' + (k === G.link ? ' me' : '') + '"><div class="ic">' + linkIcon(k, 22) + '</div>'
      + '<span class="nm" title="' + esc(p.names[k]) + '">' + esc(p.names[k]) + '</span>' + tag + '</div>'
      + '<div class="arrow">→</div>';
  }
  h += '<div class="node cust"><div class="ic">' + icon('customers', 22) + '</div><span class="nm">' + esc(p.customer)
    + '</span><span class="tag" style="visibility:hidden">·</span></div>';
  host.innerHTML = h;
}
function rulesHTML(){
  const p = P_(), k = G.link, u = p.unit, u1 = p.unit1;
  const card = (ic, title, body, hot) => '<div class="rule' + (hot ? ' hot' : '') + '"><div class="ic">' + icon(ic, 24)
    + '</div><h3>' + title + '</h3><p>' + body + '</p></div>';
  const sup = k === 0 ? null : linkName(k - 1), cus = customerName(k);
  const out = [];
  const of = /\bof (.+)$/.exec(p.unitNote || '');          /* "a case of 6 bottles" -> "(6 bottles each)" */
  const what = of ? ' (' + esc(of[1]) + ' each)' : '';
  out.push(card(LINK_ICONS_NAME[k], 'Your link',
    k === 0 ? 'You make the <b>' + esc(u) + '</b>' + what + ' and send them to the <b>' + esc(cus) + '</b>.'
    : k === LINKS - 1 ? 'You sell the <b>' + esc(u) + '</b>' + what + ' to your <b>' + esc(p.customer.toLowerCase()) + '</b>. The <b>' + esc(sup) + '</b> supplies you.'
    : 'You hold the <b>' + esc(u) + '</b>' + what + ' between the <b>' + esc(sup) + '</b> and the <b>' + esc(cus) + '</b>.'));
  out.push(card('calendar', 'Each week', 'Goods arrive, an order arrives, you ship what you can, then you <b>order</b>.'));
  if(k === 0){
    out.push(card('slip', 'Production orders', 'What you order starts production <b>' + (p.info[0] ? wk(p.info[0]) + ' later' : 'the same week') + '</b>.'));
    out.push(card('production', 'Production time', 'Then it takes <b>' + wk(p.ship[0]) + '</b> to be ready.'));
  }else{
    out.push(card('slip', 'Orders travel', 'Your order reaches the ' + esc(sup) + ' <b>' + wk(p.info[k]) + '</b> later.'));
    out.push(card('truck', 'Goods travel', 'Goods take <b>' + wk(p.ship[k]) + '</b> from the ' + esc(sup) + ' to you.'));
  }
  const worth = p.value ? ' ' + cap(p.unitNote || ('a ' + u1)) + ' is worth <b>' + esc(cur(p.value)) + '</b> at cost'
    + (p.price ? ', <b>' + esc(cur(p.price)) + '</b> in the shop' : '') + '.' : '';
  out.push(card('coin', 'Stock costs', '<b>' + esc(cur(p.hold[k])) + '</b> per ' + esc(u1) + ' in stock, per week.' + worth));
  const twice = p.hold[k] > 0 && Math.abs(p.back[k] - 2 * p.hold[k]) < 1e-9 ? ' — twice the stock cost' : '';
  if(k === LINKS - 1 && p.lostSales){
    out.push(card('alert', 'A missed sale', 'A client who finds nothing leaves: <b>' + esc(cur(p.back[k])) + '</b> per sale lost.', true));
  }else{
    out.push(card('alert', 'Shortage costs', 'What you cannot ship is <b>owed</b>, and shipped later: <b>' + esc(cur(p.back[k])) + '</b> per ' + esc(u1)
      + ' owed, per week' + twice + '.', true));
  }
  out.push(card('box', 'At the start', '<b>' + p.stock0[k] + '</b> ' + esc(u) + ' in stock; <b>' + p.flow0 + '</b> a week ordered, arriving and sold.'));
  out.push(card('mute', 'No talking', 'The only message you send is your order. Keep your numbers to yourself.'));
  out.push(card('envelope', 'What you see', k === LINKS - 1 ? 'Your own link. You alone see what the clients buy.'
    : 'Your own link only: not the others\' stock, not what the clients buy.'));
  out.push(card('goal', 'The goal', 'The <b>lowest total cost for the whole chain</b>. Your chain wins or loses together.'));
  return out.join('');
}
const LINK_ICONS_NAME = ['factory', 'warehouse', 'hub', 'store'];
const cap = (t) => esc(String(t).charAt(0).toUpperCase() + String(t).slice(1));
function renderBrief(){
  const p = P_();
  $('brief-where').textContent = G.mode === 'solo' ? '— practice' : '— ' + (G.match && G.match.name || '');
  $('brief-title').textContent = 'You run the ' + linkName(G.link);
  $('brief-sub').textContent = p.label + (G.mode === 'online' ? ' · chain ' + ((G.chain && G.chain.name) || G.chainId) : ' · the computer plays the three other links');
  chainMap($('brief-map'));
  $('brief-rules').innerHTML = rulesHTML();
  $('brief-name-card').classList.toggle('hidden', G.mode !== 'online');
  if(G.mode === 'online' && document.activeElement !== $('in-name')) $('in-name').value = G.name || '';
  $('brief-who').innerHTML = G.mode === 'online'
    ? 'Not your seat? <button class="signout" id="btn-signout" type="button">Sign out</button>'
    : '<a href="#" id="btn-newsolo">Choose another product or link</a>';
  const so = $('btn-signout'); if(so) so.onclick = signOut;
  const ns = $('btn-newsolo'); if(ns) ns.onclick = (e) => { e.preventDefault(); newPractice(); };
}
$('btn-board').onclick = async () => {
  G.briefed = true;
  if(G.mode === 'online'){
    const name = $('in-name').value.replace(/\s+/g, ' ').trim().slice(0, 24);
    if(name !== (G.name || '')){
      G.name = name;
      S.setDoc(P.chain(G.m, G.chainId), { players:{ [String(G.link + 1)]: name || null } }, true).catch((e) => console.warn('name not saved', e));
    }
    cacheLocal();
    beatNow();
  }else saveSolo();
  window.scrollTo(0, 0);
  render();
};

/* =============================================================== game */
function renderGame(sw){
  const p = P_();
  const spectator = G.mode === 'online' && G.bots[G.link];
  const chainReady = !sw.waiting;
  let playing = false, reason = null;
  if(spectator){ reason = 'bot'; }
  else if(!chainReady){ reason = 'chain'; }
  else if(G.mode === 'online' && sw.week > G.gate){
    /* a week already begun on this tab is never taken back by a pause */
    const st = readStep();
    if(st && st.week === sw.week) G.gate = sw.week;
    if(sw.week <= G.gate || roomOpen(sw.week)){ G.gate = sw.week; playing = true; }
    else reason = 'room';
  }else playing = true;
  syncClockListener(reason === 'room');

  /* the week on screen: the one being played, else the last one played */
  const shownWeek = playing ? sw.week : Math.max(1, Math.min(G.sim.known, sw.week - 1));
  if(playing && G.week !== sw.week){
    stopFast();
    G.week = sw.week;
    const st = readStep();
    G.step = st && st.week === sw.week ? st.step : 1;
    saveStep();
  }
  const step = playing ? G.step : 5;               /* 5 = the week is over */
  const v = view(G.sim, G.link, shownWeek);
  if(!playing){
    /* the order placed this week sits in the pipe already */
    v.order = G.sim.links[G.link].order[shownWeek];
  }

  /* ---- header ---- */
  $('g-week').textContent = sw.week;
  $('g-of').textContent = (G.match && G.match.showWeeks) ? 'of ' + G.weeks : '';
  $('g-pic').innerHTML = productIcon(p.product, 26);
  $('g-title').textContent = linkName(G.link);
  $('g-sub').textContent = p.label + ' · ' + (G.mode === 'online' ? 'chain ' + ((G.chain && G.chain.name) || G.chainId) + ' · ' + ((G.match && G.match.name) || '') : 'practice');
  const stockShown = step <= 1 ? v.stockBefore : step === 2 ? v.stockBefore + v.recv : v.stock;
  const backShown = step <= 2 ? v.backBefore : v.back;
  const lost = p.lostSales && G.link === LINKS - 1;
  setKpi('k-stock', stockShown, false);
  $('k-back-k').textContent = lost ? 'Lost sales' : 'Backlog';
  setKpi('k-back', lost ? (step >= 3 ? v.lost : 0) : backShown, true);
  $('k-cost').textContent = step >= 3 ? cur(v.cost) : '—';
  $('k-total').textContent = cur(step >= 3 ? v.total : v.total - v.cost);
  document.querySelectorAll('#g-steps .step').forEach((el) => {
    const s = Number(el.dataset.s);
    el.classList.toggle('active', playing && s === step);
    el.classList.toggle('done', s < step);
  });
  $('g-fast').checked = G.fast;

  renderAction(sw, v, step, reason);
  renderLedger(v, step, shownWeek);
  chainMap($('g-map'));
  renderLanes(v, step);
  renderHistory(shownWeek, step);
  if(playing && G.fast && step <= 3) runFast();
}
function setKpi(id, v, badIfPositive){
  const el = $(id); el.textContent = fmt(v);
  el.classList.toggle('bad', badIfPositive && v > 0);
  el.classList.toggle('zero', !badIfPositive && v === 0);
}
function roomOpen(w){
  if(G.mode !== 'online') return true;
  if(G.match && G.match.waitAny && !G.clock) return false;      /* not known yet: the listener brings it */
  return roomAllows(G.match, w, roomList());
}

/* --------------------------------------------------------- the action */
function renderAction(sw, v, step, reason){
  const a = $('action'), p = P_(), k = G.link;
  const u = (n) => '<b>' + fmt(n) + ' ' + esc(unitN(n)) + '</b>';
  if(reason){
    a.innerHTML = waitingHTML(sw, reason);
    return;
  }
  const pill = '<span class="pill">Week ' + v.week + ' · step ' + step + ' of 4</span>';
  if(step === 1){
    const text = k === 0
      ? (v.recv ? 'Production finishes ' + u(v.recv) + '.' : 'No production finishes this week.')
      : (v.recv ? 'The truck from the ' + esc(supplierName(k)) + ' arrives with ' + u(v.recv) + '.'
                : 'Nothing arrives this week: the ' + esc(supplierName(k)) + ' sent nothing ' + wk(p.ship[k]) + ' ago.');
    a.innerHTML = pill + '<h2>Goods in</h2><p>' + text + '</p>'
      + '<div class="eq"><b>' + fmt(v.stockBefore) + '</b><span class="op">in stock +</span><b>' + fmt(v.recv) + '</b><span class="op">=</span><b>'
      + fmt(v.stockBefore + v.recv) + '</b></div>'
      + '<div class="actions"><button class="btn-go btn-xl" id="b-next" type="button">' + (v.recv ? 'Unload the goods' : 'Next') + '</button></div>';
  }else if(step === 2){
    const text = k === LINKS - 1
      ? esc(p.customer) + ' ask for ' + u(v.inc) + ' this week.'
      : 'The order from the ' + esc(customerName(k)) + ' arrives: ' + u(v.inc) + '.';
    const owed = v.backBefore ? ' You still owe ' + u(v.backBefore) + ' from before.' : '';
    a.innerHTML = pill + '<h2>Order in</h2><p>' + text + owed + '</p>'
      + '<div class="eq">' + (v.backBefore ? '<b>' + fmt(v.backBefore) + '</b><span class="op">owed +</span>' : '')
      + '<b>' + fmt(v.inc) + '</b><span class="op">ordered =</span><b>' + fmt(v.due) + '</b><span class="op">to ship</span></div>'
      + '<div class="actions"><button class="btn-go btn-xl" id="b-next" type="button">Ship</button></div>';
  }else if(step === 3){
    const lost = p.lostSales && k === LINKS - 1;
    let text;
    if(v.due === 0) text = 'Nothing to ship this week. ' + (v.stock ? fmt(v.stock) + ' stay in stock.' : 'Your stock is empty.');
    else if(v.sent >= v.due) text = 'You ' + (k === LINKS - 1 ? 'sell' : 'ship') + ' all ' + u(v.sent) + '. ' + (v.stock ? fmt(v.stock) + ' stay in stock.' : 'Your stock is empty.');
    else if(lost) text = 'You have only ' + u(v.sent) + ': <b>' + fmt(v.lost) + ' ' + esc(unitN(v.lost)) + ' not sold</b> — those clients leave empty-handed.';
    else text = 'You have only ' + u(v.sent) + ' to ship: <b>' + fmt(v.back) + ' stay owed</b> to the ' + esc(customerName(k)) + '.';
    const short = lost ? v.lost : v.back;
    a.innerHTML = pill + '<h2>Ship</h2><p>' + text + '</p>'
      + '<div class="eq cost"><div class="l1"><span>Cost of the week</span><b>' + esc(cur(v.cost)) + '</b></div>'
      + '<div class="l2">' + fmt(v.stock) + ' in stock × ' + esc(cur(p.hold[k])) + ' + <span' + (short ? ' style="color:var(--warn);font-weight:700"' : '') + '>'
      + fmt(short) + ' ' + (lost ? 'lost' : 'owed') + '</span> × ' + esc(cur(p.back[k])) + '</div></div>'
      + '<div class="actions"><button class="btn-go btn-xl" id="b-next" type="button">Next: your order</button></div>';
  }else{
    const q = k === 0
      ? 'How many ' + esc(p.unit) + ' go into production? ' + (p.info[0] ? 'Production starts in ' + wk(p.info[0]) + ', then takes ' : 'They take ')
        + wk(p.ship[0]) + '.'
      : 'How many ' + esc(p.unit) + ' do you order from the ' + esc(supplierName(k)) + '? Your order reaches them in ' + wk(p.info[k])
        + '; the goods take ' + wk(p.ship[k]) + ' more.';
    a.innerHTML = pill + '<h2>Your order</h2><p>' + q + '</p>'
      + '<div class="orderrow"><button type="button" id="b-minus" aria-label="One less">−</button>'
      + '<input type="number" id="in-order" min="0" max="999" step="1" inputmode="numeric" placeholder="?" aria-label="Your order">'
      + '<button type="button" id="b-plus" aria-label="One more">+</button></div>'
      + '<p id="order-err" class="err hidden" style="margin:-4px 0 10px;"></p>'
      + '<div class="actions"><button class="btn-primary btn-xl" id="b-order" type="button">Place the order</button></div>';
    const inp = $('in-order');
    const nudge = (d) => { const n = Math.max(0, Math.min(999, (Math.floor(Number(inp.value)) || 0) + d)); inp.value = n; inp.focus(); };
    $('b-minus').onclick = () => nudge(-1);
    $('b-plus').onclick = () => nudge(1);
    $('b-order').onclick = () => submitOrder(v);
    inp.addEventListener('keydown', (e) => { if(e.key === 'Enter'){ e.preventDefault(); submitOrder(v); } });
    setTimeout(() => { if(document.activeElement === document.body || !document.activeElement) inp.focus(); }, 30);
  }
  const nx = $('b-next');
  if(nx){ nx.onclick = () => advance(); setTimeout(() => nx.focus(), 30); }
}
function waitingHTML(sw, reason){
  const w = sw.week, p = P_();
  const prev = w - 1;
  if(reason === 'bot'){
    return '<span class="pill" style="background:#7a5a12">The computer plays</span><h2>Your link is on autopilot</h2>'
      + '<p>Your facilitator has handed the ' + esc(linkName(G.link)) + ' to the computer. It orders for you until they hand it back.</p>'
      + '<p class="small muted">Week ' + G.sim.known + ' of the chain is on the board.</p>';
  }
  if(reason === 'chain'){
    const dots = [0, 1, 2, 3].map((k) => {
      const ok = G.sim.next[k] > prev;
      return '<span class="' + (ok ? 'ok' : '') + '"><i></i>' + esc(p.short[k]) + (G.bots[k] && k !== G.link ? ' · computer' : '') + '</span>';
    }).join('');
    const n = [0, 1, 2, 3].filter((k) => G.sim.next[k] > prev).length;
    return '<span class="pill">Week ' + w + '</span><h2>Week ' + w + ' opens soon</h2>'
      + '<p>Every link plays the same week. Week ' + w + ' opens as soon as every link of your chain has placed its order for week '
      + prev + '.</p><p class="small" style="margin:0;"><b>' + n + ' of 4</b> links have ordered.</p><div class="dots">' + dots + '</div>'
      + pendingNote();
  }
  /* the room */
  const m = G.match || {};
  let h = '<span class="pill">Week ' + w + '</span>';
  if(!m.started) h += '<h2>Week ' + w + ' opens soon</h2><p>Your chain is ready. Week ' + w + ' opens when your facilitator starts the game.</p>';
  else if(m.paused && m.holdWeek && w > m.holdWeek) h += '<h2>Paused by the facilitator</h2><p>Week ' + w + ' opens when the game resumes. Take the time to look at your board.</p>';
  else if(m.waitAny && !G.clock) h += '<h2>Week ' + w + '</h2><p>Checking where the other chains are…</p>';
  else h += '<h2>Week ' + w + ' opens soon</h2><p>Your chain is ready. The room keeps the same pace: week ' + w
    + ' opens when the other chains have closed week ' + prev + '.</p>';
  return h + pendingNote();
}
function pendingNote(){
  return Object.keys(G.pending).length && saveState !== 'ok'
    ? '<div class="warnbox" style="margin-top:12px;">Your order is kept on this computer and sent as soon as the network is back.</div>' : '';
}
function advance(){
  stopFast();
  if(G.step >= 4) return;
  G.step++;
  saveStep();
  render();
}
async function submitOrder(v){
  const inp = $('in-order'), err = $('order-err');
  const raw = String(inp.value).trim();
  const n = Number(raw);
  err.classList.add('hidden');
  if(raw === '' || !isFinite(n) || n < 0 || Math.floor(n) !== n){
    err.textContent = 'Type a whole number, 0 or more.'; err.classList.remove('hidden'); inp.focus(); return;
  }
  if(n > 999){ err.textContent = 'At most 999 at a time.'; err.classList.remove('hidden'); inp.focus(); return; }
  /* a typo guard, not advice: only an order far above anything seen so far */
  const x = G.sim.links[G.link];
  let seen = G.params.flow0;
  for(let w = 1; w <= v.week; w++) seen = Math.max(seen, x.inc[w] || 0, x.order[w] || 0);
  if(n >= 40 && n > 5 * seen && !inp.dataset.sure){
    err.innerHTML = '<b>' + fmt(n) + ' ' + esc(unitN(n)) + '</b> — that is a lot more than ever before. Press the button again to confirm.';
    err.classList.remove('hidden'); inp.dataset.sure = '1';
    inp.addEventListener('input', () => { delete inp.dataset.sure; }, { once:true });
    return;
  }
  placeOrder(v.week, n);
}
function placeOrder(w, n){
  stopFast();
  if(G.mode === 'solo'){
    G.solo.orders[w] = n;
    saveSolo();
  }else{
    G.pending[w] = n;
    cacheLocal();
    schedulePush(0);
  }
  G.step = 1;
  recompute();
}

/* -------------------------------------------------- fast mode (1 to 3) */
function runFast(){
  if(fastTimer) return;
  fastTimer = setTimeout(() => { fastTimer = null; if(G.fast && G.step <= 3){ G.step++; saveStep(); render(); } }, 850);
}
function stopFast(){ clearTimeout(fastTimer); fastTimer = null; }
$('g-fast').addEventListener('change', (e) => {
  G.fast = e.target.checked;
  try{ localStorage.setItem('cr.fast', G.fast ? '1' : ''); }catch(err){}
  if(!G.fast) stopFast();
  render();
});
document.addEventListener('keydown', (e) => {
  if(e.key !== 'Enter' || $('screen-game').classList.contains('hidden')) return;
  if(document.querySelector('.modal-back')) return;
  const t = e.target;
  if(t && (t.tagName === 'INPUT' || t.tagName === 'BUTTON' || t.tagName === 'SUMMARY')) return;
  const nx = $('b-next'); if(nx){ e.preventDefault(); nx.click(); }
});

/* --------------------------------------------------------- the ledger */
function renderLedger(v, step, week){
  const p = P_(), k = G.link, lost = p.lostSales && k === LINKS - 1;
  $('ledger-title').textContent = step >= 5 ? 'Week ' + week + ', closed' : 'Week ' + week + ', line by line';
  const row = (label, val, on, cls) => '<tr class="' + (on ? '' : 'off') + (cls ? ' ' + cls : '') + '"><td>' + label + '</td><td class="n">'
    + (on ? val : '·') + '</td></tr>';
  const short = lost ? v.lost : v.back;
  let h = row('Stock at the start', fmt(v.stockBefore), true)
    + row('+ ' + (k === 0 ? 'Produced' : 'Received'), fmt(v.recv), step >= 1, step === 1 ? 'hl' : '')
    + row(v.backBefore ? 'Owed from before' : 'Nothing owed from before', fmt(v.backBefore), true)
    + row('+ Ordered by the ' + (k === LINKS - 1 ? esc(p.customer.toLowerCase()) : esc(customerName(k))), fmt(v.inc), step >= 2, step === 2 ? 'hl' : '')
    + row(k === LINKS - 1 ? 'Sold' : 'Shipped', fmt(v.sent), step >= 3, step === 3 ? 'hl' : '')
    + row('Stock at the end', fmt(v.stock), step >= 3)
    + row(lost ? 'Sales lost' : 'Owed at the end', '<span style="color:' + (short ? 'var(--warn)' : 'inherit') + '">' + fmt(short) + '</span>', step >= 3)
    + row('Cost of the week', esc(cur(v.cost)), step >= 3)
    + row('Your order', v.order === undefined ? '—' : fmt(v.order), step >= 5, 'tot');
  $('ledger').innerHTML = h;
}

/* ---------------------------------------------------------- the board */
function slot(q, t, cls, ic, title){
  return '<div class="slot ' + (cls || '') + (q === 0 ? ' zero' : '') + '" title="' + esc(title || '') + '">' + icon(ic, 18)
    + '<span class="q">' + (q == null ? '?' : fmt(q)) + '</span><span class="t">' + t + '</span></div>';
}
let compact = false;                       /* long pipes: '3 wk' rather than 'in 3 wk' */
const inW = (d) => d === 0 ? 'now' : (compact ? '' : 'in ') + d + ' wk';
function renderLanes(v, step){
  const p = P_(), k = G.link, last = k === LINKS - 1;
  compact = Math.max(p.ship[k], p.info[k], k < LINKS - 1 ? Math.max(p.ship[k + 1], p.info[k + 1]) : 0) > 4;
  const lanes = $('lanes');
  /* left end: the supplier (or production) */
  const leftEnd = '<div class="end" style="grid-column:1;">' + (k === 0 ? icon('production', 28) : linkIcon(k - 1, 28))
    + '<span>' + esc(k === 0 ? 'Production' : linkName(k - 1)) + '</span><small>' + (k === 0 ? 'your line' : 'your supplier') + '</small></div>';
  const rightEnd = '<div class="end" style="grid-column:5;">' + (last ? icon('customers', 28) : linkIcon(k + 1, 28))
    + '<span>' + esc(last ? p.customer : linkName(k + 1)) + '</span><small>' + (last ? 'they buy from you' : 'your customer') + '</small></div>';

  /* top left: my orders travelling to the supplier (or production planned) */
  let tl = '';
  const outList = k === 0 ? v.planned : v.ordersOut;
  const mineNow = step >= 5 && v.order !== undefined;
  const outSlots = outList.slice().sort((a, b) => a.in - b.in)
    .map((o) => slot(o.qty, k === 0 ? 'starts ' + inW(o.in) : inW(o.in), 'mine', 'slip', 'You ordered it'));
  if(mineNow){
    const lagIn = k === 0 ? p.info[0] : p.info[k];
    if(k !== 0 || p.info[0] > 0) outSlots.push(slot(v.order, k === 0 ? 'starts ' + inW(lagIn) : inW(lagIn), 'mine fresh', 'slip', 'Your order of this week'));
  }
  tl = lane(k === 0 ? 'Production planned' : 'Your orders, on their way', '◀', outSlots,
    k === 0 ? (p.info[0] ? 'nothing planned' : 'production starts the week you order')
      : (p.info[k] === 1 && !mineNow ? 'none: an order reaches the ' + supplierName(k) + ' the next week' : 'none'));

  /* bottom left: goods travelling to me (or in production) */
  const inSlots = [];
  if(step <= 1) inSlots.push({ html:slot(v.recv, 'now', 'now pulse', k === 0 ? 'box' : 'truck', 'Arriving this week'), d:0 });
  v.goodsIn.forEach((g) => inSlots.push({ html:slot(g.qty, inW(g.in), '', k === 0 ? 'box' : 'truck', k === 0 ? 'Ready in ' + wk(g.in) : 'Arrives in ' + wk(g.in)), d:g.in }));
  if(mineNow && k === 0 && p.info[0] === 0) inSlots.push({ html:slot(v.order, inW(p.ship[0]), 'fresh', 'box', 'Your order of this week'), d:p.ship[0] });
  inSlots.sort((a, b) => b.d - a.d);
  const bl = lane(k === 0 ? 'In production' : 'Goods on their way to you', '▶', inSlots.map((x) => x.html), 'none');

  /* top right: orders travelling from my customer (hidden) */
  const trSlots = [];
  if(last){
    if(step <= 2) trSlots.push(slot(step === 2 ? v.inc : null, 'now', 'now env' + (step === 2 ? ' pulse' : ' hidden-q'), 'customers', 'This week\'s clients'));
  }else{
    if(step <= 2) trSlots.push(slot(step === 2 ? v.inc : null, 'now', 'now env' + (step === 2 ? ' pulse' : ' hidden-q'), 'envelope', 'The order arriving this week'));
    for(let d = 1; d <= v.ordersIn; d++) trSlots.push(slot(null, inW(d), 'env hidden-q', 'envelope', 'An order on its way: you will see it when it arrives'));
  }
  const tr = lane(last ? 'Clients at the counter' : 'Orders on their way to you', '◀', trSlots,
    last ? (step <= 2 ? '' : 'served') : (step <= 2 ? '' : 'none — your customer orders one week at a time'));

  /* bottom right: goods I sent, travelling to my customer */
  const brSlots = [];
  if(last){
    if(step >= 3) brSlots.push(slot(v.sent, 'sold', 'fresh', p.product, 'Sold this week'));
  }else{
    v.goodsOut.slice().sort((a, b) => b.in - a.in).forEach((g) => {
      const thisWeek = g.in === p.ship[k + 1];
      if(thisWeek && step < 3) return;
      brSlots.push(slot(g.qty, inW(g.in), thisWeek ? 'fresh' : '', 'truck', thisWeek ? 'Shipped this week' : 'On its way'));
    });
  }
  const br = lane(last ? 'Sold' : 'Your shipments, on their way', '▶', brSlots, last ? 'after shipping' : 'none');

  /* me */
  const stockShown = step <= 1 ? v.stockBefore : step === 2 ? v.stockBefore + v.recv : v.stock;
  const backShown = step <= 2 ? v.backBefore : v.back;
  const lost = p.lostSales && last;
  const max = Math.max(20, stockShown, p.stock0[k] * 2);
  const due = step === 2 ? v.due : null;
  const me = '<div class="mecard" style="grid-column:3;">'
    + '<div class="who">' + linkIcon(k, 22) + '<div><small>you</small>' + esc(linkName(k)) + '</div></div>'
    + '<div class="stock"><span class="k">In stock</span><span class="v' + (stockShown === 0 ? ' zero' : '') + '">' + fmt(stockShown) + '</span></div>'
    + '<div class="barwrap"><i style="width:' + Math.min(100, stockShown / max * 100) + '%"></i></div>'
    + (lost ? '<div class="row"><span>Lost this week</span><b class="' + (step >= 3 && v.lost ? 'bad' : '') + '">' + (step >= 3 ? fmt(v.lost) : '—') + '</b></div>'
            : '<div class="row"><span>Owed (backlog)</span><b class="' + (backShown ? 'bad' : '') + '">' + fmt(backShown) + '</b></div>')
    + (due !== null && due > 0 ? '<div class="row"><span>To ship now</span><b>' + fmt(due) + '</b></div>' : '')
    + '</div>';

  lanes.innerHTML = leftEnd
    + '<div style="grid-column:2;grid-row:1;">' + tl + '</div>'
    + '<div style="grid-column:2;grid-row:2;">' + bl + '</div>'
    + me
    + '<div style="grid-column:4;grid-row:1;">' + tr + '</div>'
    + '<div style="grid-column:4;grid-row:2;">' + br + '</div>'
    + rightEnd;
}
function lane(cap, dir, slots, empty){
  return '<div class="lane"><div class="cap"><span>' + esc(cap) + '</span><span class="dir">' + (dir === '◀' ? '←' : '→') + '</span></div>'
    + '<div class="track">' + (slots.length ? slots.join('') : (empty ? '<span class="none">' + esc(empty) + '</span>' : '')) + '</div></div>';
}

/* ---------------------------------------------------------- history */
function renderHistory(week, step){
  const p = P_(), x = G.sim.links[G.link], k = G.link, lost = p.lostSales && k === LINKS - 1;
  const last = step >= 5 ? week : week - 1;
  const det = $('hist');
  det.querySelector('summary').textContent = 'Your weeks so far' + (last > 0 ? ' (' + last + ')' : '');
  if(!det.open){ if(histChart){ histChart.destroy(); histChart = null; } return; }
  if(last < 1){ $('hist-body').innerHTML = '<p class="muted small" style="margin:10px 0 0;">Your first week is under way.</p>'; return; }
  let rows = '';
  for(let w = last; w >= 1; w--){
    const short = lost ? x.lost[w] : x.back[w];
    rows += '<tr><td>' + w + '</td><td>' + fmt(x.recv[w]) + '</td><td>' + fmt(x.inc[w]) + '</td><td>' + fmt(x.sent[w]) + '</td><td>'
      + fmt(x.stock[w]) + '</td><td class="' + (short ? 'bad' : '') + '">' + fmt(short) + '</td><td class="mine">'
      + (x.order[w] === undefined ? '—' : fmt(x.order[w])) + '</td><td>' + esc(cur(x.cost[w])) + '</td></tr>';
  }
  $('hist-body').innerHTML = '<div id="hist-chart" style="margin-top:12px;"></div><div class="histscroll"><table class="hist"><thead><tr><th>Week</th><th>'
    + (k === 0 ? 'Produced' : 'Received') + '</th><th>Ordered to you</th><th>' + (k === LINKS - 1 ? 'Sold' : 'Shipped') + '</th><th>Stock</th><th>'
    + (lost ? 'Lost' : 'Owed') + '</th><th>Your order</th><th>Cost</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  const incSeries = [undefined], ordSeries = [undefined];
  for(let w = 1; w <= last; w++){ incSeries.push(x.inc[w]); ordSeries.push(x.order[w]); }
  if(histChart) histChart.destroy();
  histChart = mountChart($('hist-chart'), { theme:'light', weeks:Math.max(last, 8), upTo:last, height:200, weekWord:'Week',
    series:[
      { name:k === LINKS - 1 ? 'What clients asked for' : 'Ordered to you', label:'to you', color:DEMAND_COLOR.light, values:incSeries, dash:true },
      { name:'Your orders', label:'yours', color:LINK_COLORS.light[k], values:ordSeries, width:2.5 }
    ] });
}
$('hist').addEventListener('toggle', () => render());

/* ================================================================ end */
function renderEnd(){
  const p = P_(), k = G.link, st = stats(G.sim);
  const revealed = G.mode === 'solo' || !!(G.match && G.match.revealed);
  $('end-title').textContent = 'Game over';
  $('end-sub').textContent = G.weeks + ' weeks played' + (G.mode === 'online' ? ' — thank you!' : '.');
  const me = st.links[k];
  let h = '<div class="tiles">'
    + tile('Your total cost', cur(me.cost), true)
    + tile(p.lostSales && k === LINKS - 1 ? 'Sales you lost' : 'Your biggest backlog', fmt(p.lostSales && k === LINKS - 1 ? me.lost : me.maxBack))
    + tile('Your biggest stock', fmt(me.maxStock))
    + tile('Your biggest order', fmt(me.maxOrder))
    + '</div>';
  if(!revealed){
    h += '<div class="card"><h2>What happened in the rest of the chain?</h2><p class="muted" style="margin:0;">Your facilitator shows it in a moment: '
      + 'what the clients really bought, what each link ordered, and what it cost the chain.</p></div>';
  }else{
    const maxCost = Math.max(1, ...st.links.map((l) => l.cost));
    h += '<div class="card"><h2>The chain: ' + esc(cur(st.total)) + '</h2><p class="muted small" style="margin:0 0 8px;">Cost of stock and backlog, link by link, over '
      + G.weeks + ' weeks.</p><div class="costbars">'
      + st.links.map((l, j) => '<div class="r' + (j === k ? ' me' : '') + '"><span class="l">' + esc(p.names[j]) + (j === k ? ' (you)' : '') + '</span>'
        + '<span class="bar"><i style="width:' + (l.cost / maxCost * 100) + '%;background:' + LINK_COLORS.light[j] + '"></i></span><span class="n">'
        + esc(cur(l.cost)) + '</span></div>').join('') + '</div></div>'
      + '<div class="card"><h2>What everyone ordered</h2><p class="muted small" style="margin:0 0 10px;">The dashed line is what the '
      + esc(p.customer.toLowerCase()) + ' really bought. Each link ordered from the one before it.</p><div id="end-chart"></div>'
      + (p.story ? '<p class="small" style="margin:12px 0 0;"><b>What happened at the counter:</b> ' + esc(p.story) + '</p>' : '') + '</div>';
  }
  if(G.mode === 'solo'){
    h += '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:40px;"><button class="btn-primary btn-xl" id="b-again" type="button">Play again</button>'
      + '<button class="btn-xl" id="b-other" type="button">Another product or link</button></div>';
  }else{
    h += '<p class="small muted" style="margin-bottom:40px;">' + esc((G.match && G.match.name) || '') + ' · chain ' + esc((G.chain && G.chain.name) || G.chainId)
      + ' · <button class="signout" id="btn-signout2" type="button">Sign out</button></p>';
  }
  $('end-body').innerHTML = h;
  if(revealed){
    const series = [{ name:p.customer + ' bought', label:p.customer, color:DEMAND_COLOR.light, values:G.sim.demand, dash:true, width:2.5 }];
    for(let j = LINKS - 1; j >= 0; j--){
      series.push({ name:p.names[j] + (j === k ? ' (you)' : ''), label:p.short[j] + (j === k ? ' (you)' : ''),
                    color:LINK_COLORS.light[j], values:G.sim.links[j].order, width:j === k ? 3 : 2 });
    }
    if(endChart) endChart.destroy();
    endChart = mountChart($('end-chart'), { theme:'light', weeks:G.weeks, upTo:G.weeks, height:320, series, weekWord:'Week' });
  }
  const a = $('b-again'); if(a) a.onclick = () => { G.solo.orders = {}; G.solo.seed = 'solo' + Date.now().toString(36); G.seed = G.solo.seed; saveSolo(); recompute(); };
  const o = $('b-other'); if(o) o.onclick = newPractice;
  const so = $('btn-signout2'); if(so) so.onclick = signOut;
}
const tile = (k, v, me) => '<div class="tile' + (me ? ' me' : '') + '"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>';

$('g-help').onclick = () => {
  const mm = modal('<h2 style="margin-bottom:6px;">The rules</h2><p class="muted" style="margin:0 0 6px;">You run the <b>' + esc(linkName(G.link))
    + '</b>.</p><div class="chainmap" id="help-map"></div><div class="rules" style="margin-bottom:10px;">' + rulesHTML() + '</div>'
    + '<div style="display:flex;justify-content:flex-end;"><button class="btn-primary" type="button" data-close>Back to the board</button></div>');
  chainMap(mm.box.querySelector('#help-map'));
};

/* ===================================================== step persistence */
function readStep(){
  if(G.mode === 'solo') return G.solo.step || null;
  try{ return JSON.parse(sessionStorage.getItem(stepKey(G.m, G.seat))); }catch(e){ return null; }
}
function saveStep(){
  const s = { week:G.week, step:G.step };
  if(G.mode === 'solo'){ G.solo.step = s; saveSolo(); return; }
  try{ sessionStorage.setItem(stepKey(G.m, G.seat), JSON.stringify(s)); }catch(e){}
}

/* ================================================================= solo */
function newPractice(){
  try{ localStorage.removeItem(SOLO); }catch(e){}
  location.href = location.pathname + (window.CR_SOLO_ONLY ? '' : '?solo');
}
function saveSolo(){
  if(!G.solo) return;
  G.solo.briefed = G.briefed;
  try{ localStorage.setItem(SOLO, JSON.stringify(G.solo)); }catch(e){}
}
/* the practice page alone (a preview): no links to the other pages */
if(window.CR_SOLO_ONLY) document.querySelectorAll('.solo-foot').forEach((x) => x.classList.add('hidden'));
function startSolo(){
  let saved = null;
  try{ saved = JSON.parse(localStorage.getItem(SOLO)); }catch(e){ saved = null; }
  if(saved && PRODUCTS[saved.product]){ enterSolo(saved); return; }
  show('solo');
  let product = 'bag', link = 3;
  const drawP = () => {
    $('solo-products').innerHTML = PRODUCT_KEYS.map((key) => '<button type="button" data-p="' + key + '" aria-pressed="' + (key === product)
      + '"><span class="ic">' + productIcon(key, 30) + '</span><b>' + esc(PRODUCTS[key].label) + '</b><small>' + esc(PRODUCTS[key].tagline) + '</small></button>').join('');
    $('solo-products').querySelectorAll('button').forEach((b) => b.onclick = () => { product = b.dataset.p; drawP(); drawL(); });
  };
  const drawL = () => {
    const pr = presetParams(product);
    $('solo-links').innerHTML = [0, 1, 2, 3].map((k) => '<button type="button" data-l="' + k + '" aria-pressed="' + (k === link) + '"><span class="ic">'
      + linkIcon(k, 30) + '</span><b>' + esc(pr.names[k]) + '</b><small>' + (k === 0 ? 'makes them' : k === 3 ? 'sells them' : 'link ' + (k + 1) + ' of 4') + '</small></button>').join('');
    $('solo-links').querySelectorAll('button').forEach((b) => b.onclick = () => { link = Number(b.dataset.l); drawL(); });
  };
  drawP(); drawL();
  $('btn-solo-go').onclick = () => enterSolo({ product, link, seed:'solo' + Date.now().toString(36), orders:{}, weeks:36, briefed:false });
}
function enterSolo(s){
  G.mode = 'solo'; G.solo = s;
  G.params = presetParams(s.product); G.weeks = s.weeks || 36; G.link = s.link;
  G.bots = [0, 1, 2, 3].map((k) => k !== s.link);
  G.seed = s.seed; G.briefed = !!s.briefed;
  G.match = { name:'Practice', started:true, weeks:G.weeks };
  try{ if(!window.CR_SOLO_ONLY) history.replaceState(null, '', location.pathname + '?solo'); }catch(e){}
  saveSolo();
  recompute();
}

/* =============================================================== online */
function cacheLocal(){
  if(G.mode !== 'online') return;
  try{ localStorage.setItem(cacheKey(G.m, G.seat), JSON.stringify({ pending:G.pending, briefed:G.briefed, name:G.name,
    resetAt:G.resetAt, match:G.match, chain:G.chain, orders:G.ordersDoc })); }catch(e){}
}
function readCache(m, s){ try{ return JSON.parse(localStorage.getItem(cacheKey(m, s))); }catch(e){ return null; } }

function applyChain(){
  const c = G.chain || {};
  if((c.resetAt || 0) > (G.resetAt || 0)){
    /* the facilitator restarted the chain: from the briefing again (a
       device that had not begun has nothing to forget, and is not told) */
    const had = G.briefed || Object.keys(G.pending).length > 0;
    G.resetAt = c.resetAt || 0;
    G.pending = {}; G.week = 0; G.step = 1; G.gate = 0; G.briefed = false;
    try{ sessionStorage.removeItem(stepKey(G.m, G.seat)); }catch(e){}
    if(had) toast('Your facilitator restarted your chain');
  }
  G.params = normalize(c.params || presetParams('bag'));
  G.weeks = weeksOf(G.match);
  const b = c.bots || {};
  G.bots = [0, 1, 2, 3].map((k) => !!b[String(k + 1)]);
  G.seed = G.m + '|' + G.chainId + '|' + (c.resetAt || 0);
  const pl = c.players || {};
  if(pl[String(G.link + 1)] && !G.name) G.name = pl[String(G.link + 1)];
}

async function enter(m, seat){
  G.mode = 'online'; G.m = m; G.seat = seat; G.chainId = chainOfSeat(seat); G.link = linkOfSeat(seat);
  const cache = readCache(m, seat) || {};
  G.pending = cache.pending || {}; G.briefed = !!cache.briefed; G.name = cache.name || ''; G.resetAt = cache.resetAt || 0;
  try{
    G.match = await S.getDoc(P.match(m));
    G.chain = await S.getDoc(P.chain(m, G.chainId));
    if(!G.match || !G.chain) throw { code:'permission-denied' };
    G.ordersDoc = (await S.getDoc(P.orders(m, G.chainId))) || {};
  }catch(e){
    if(isDenied(e) || !cache.match || !cache.chain) throw e;
    G.match = cache.match; G.chain = cache.chain; G.ordersDoc = cache.orders || {};
    toast('No connection — continuing from the copy on this computer');
  }
  applyChain();
  dropSeenPending();
  cacheLocal();
  unsubs.push(S.watchDoc(P.match(m), (d) => {
    if(!d){ signOut(); return; }
    G.match = d; G.weeks = weeksOf(d); cacheLocal(); recompute();
  }, onDenied));
  unsubs.push(S.watchDoc(P.chain(m, G.chainId), (d) => {
    if(!d){ signOut(); return; }                 /* the facilitator removed the chain */
    G.chain = d; applyChain(); cacheLocal(); recompute();
  }, onDenied));
  unsubs.push(S.watchDoc(P.orders(m, G.chainId), (d) => {
    G.ordersDoc = d || {};
    dropSeenPending();
    cacheLocal(); recompute();
  }, onDenied));
  recompute();
  if(Object.keys(G.pending).length) schedulePush(0);
  startHeartbeat();
}
/* orders the server already has: ours landed, or another screen of this
   seat ordered first (the admin playing in its place) - the server wins */
function dropSeenPending(){
  const mine = (G.ordersDoc || {})['o' + (G.link + 1)] || {};
  Object.keys(G.pending).forEach((w) => {
    if(mine[w] === undefined) return;
    if(Number(mine[w]) !== Number(G.pending[w])) toast('Week ' + w + ' was ordered from another screen: ' + mine[w]);
    delete G.pending[w];
  });
}
const onDenied = (e) => { if(isDenied(e)) signOut(); };

/* The clock of the room, listened to only while this seat waits for other
   chains at the start of a week - and only if the facilitator makes the
   room wait at all (match.waitAny). */
function syncClockListener(want){
  want = want && G.mode === 'online' && !!(G.match && G.match.waitAny);
  if(want && !unsubClock){
    unsubClock = S.watchDoc(P.clock(G.m), (d) => { G.clock = d || { done:{}, wait:{} }; render(); }, onDenied);
  }else if(!want && unsubClock){
    unsubClock(); unsubClock = null; G.clock = null;
  }
}

function schedulePush(ms){
  clearTimeout(pushTimer);
  pushTimer = setTimeout(doPush, ms == null ? 300 : ms);
}
async function doPush(){
  if(G.mode !== 'online' || pushing) return;
  const weeks = Object.keys(G.pending).map(Number).sort((a, b) => a - b);
  if(!weeks.length) return;
  pushing = true;
  const w = weeks[0], q = G.pending[w], n = String(G.link + 1);
  const ops = [
    { op:'set', path:P.orders(G.m, G.chainId), merge:true, data:{ ['o' + n]: { [w]: q } } },
    { op:'set', path:P.clock(G.m), merge:true, data:{ done:{ [G.seat]: w } } },
    { op:'set', path:P.seen(G.m, G.seat), merge:true, data:{ lastSeen:Date.now(), week:w + 1 } }
  ];
  try{
    if(S.BACKEND === 'local'){
      /* no security rules here: the first order of a week wins, as on Firebase */
      const srv = await S.getDoc(P.orders(G.m, G.chainId));
      const have = srv && srv['o' + n] && srv['o' + n][w];
      if(have !== undefined){ G.ordersDoc = srv; dropSeenPending(); throw { skip:true }; }
    }
    try{ await S.batch(ops); }
    catch(err){
      /* the clock refused (a chain removed, rules older than the page): the
         order still goes */
      if(!isDenied(err)) throw err;
      try{ await S.batch([ops[0], ops[2]]); }
      catch(err2){
        if(!isDenied(err2)) throw err2;
        /* refused: the week was already ordered from another screen */
        const srv = await S.getDoc(P.orders(G.m, G.chainId));
        if(srv && srv['o' + n] && srv['o' + n][w] !== undefined){ G.ordersDoc = srv; dropSeenPending(); throw { skip:true }; }
        throw err2;
      }
    }
    lastWrite = Date.now();
    delete G.pending[w];
    cacheLocal();
    if(saveState !== 'ok'){ setSaveState('ok'); toast('Sent — you are online again'); }
  }catch(err){
    if(err && err.skip){ cacheLocal(); recompute(); }
    else if(isDenied(err) && G.bots[G.link]){
      /* the facilitator handed the seat to the computer meanwhile: the bot orders that week */
      delete G.pending[w]; cacheLocal(); setSaveState('ok');
    }
    else if(isDenied(err)){ setSaveState('denied', S.explain(err)); toast('Not sent — ' + S.explain(err)); }
    else{
      console.warn('order not sent yet', err);
      if(saveState === 'ok') toast('Not sent yet — retrying');
      setSaveState('retrying');
      clearTimeout(retryTimer); retryTimer = setTimeout(() => schedulePush(0), 5000);
    }
  }finally{
    pushing = false;
    if(Object.keys(G.pending).length && saveState === 'ok') schedulePush(50);
    render();
  }
}

/* the facilitator sees when each seat was last active */
function beatNow(){
  if(G.mode !== 'online' || navigator.onLine === false || document.hidden) return;
  lastWrite = Date.now();
  S.setDoc(P.seen(G.m, G.seat), { lastSeen:lastWrite, name:G.name || null }, true).catch(() => {});
}
function startHeartbeat(){
  const ping = () => { if(Date.now() - lastWrite >= BEAT) beatNow(); };
  if(!beat) document.addEventListener('visibilitychange', () => { if(!document.hidden && beat) ping(); });
  clearInterval(beat);
  beatNow();
  beat = setInterval(ping, BEAT);
}

/* one banner for everything about the connection */
function updateBanner(){
  let b = $('net-banner');
  let msg = '';
  if(G.mode === 'online'){
    if(navigator.onLine === false) msg = 'Connection lost — your order is kept on this computer and sent when the network is back.';
    else if(saveState === 'retrying') msg = 'Not sent since ' + new Date(failingSince).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })
      + ' — this page keeps trying. If it lasts, tell your facilitator.';
    else if(saveState === 'denied') msg = 'Not sent — ' + (saveReason || 'the server refused it') + '. Tell your facilitator.';
  }
  if(!msg){ if(b) b.remove(); return; }
  if(!b){ b = document.createElement('div'); b.id = 'net-banner'; document.body.appendChild(b); }
  b.textContent = msg;
}
function setSaveState(st, reason){
  if(st === 'retrying' && saveState !== 'retrying') failingSince = Date.now();
  saveState = st; saveReason = reason || '';
  updateBanner();
}
window.addEventListener('online', () => { updateBanner(); if(G.mode === 'online') schedulePush(0); });
window.addEventListener('offline', updateBanner);

async function signOut(){
  unsubs.forEach((u) => { try{ u(); }catch(e){} }); unsubs = [];
  if(unsubClock){ try{ unsubClock(); }catch(e){} unsubClock = null; }
  clearInterval(beat); clearTimeout(pushTimer); clearTimeout(retryTimer);
  sessionStorage.removeItem(SESS);
  try{ await S.signOutUser(); }catch(e){}
  location.replace(location.pathname);
}

async function login(){
  const err = $('login-error');
  const code = normCode($('in-code').value), pass = $('in-pass').value.trim().toLowerCase();
  err.classList.add('hidden');
  if(!code || !pass){ err.textContent = 'Please type both your code and the password.'; err.classList.remove('hidden'); return; }
  $('btn-login').disabled = true;
  try{
    if(!S.currentUser()) await S.signInAnon();
    const map = await S.getDoc(P.code(code));
    if(!map) throw { code:'unknown-code' };
    if(S.BACKEND === 'local'){
      const sec = await S.getDoc(P.secret(map.match, code));
      if(!sec || sec.pass !== pass) throw { code:'permission-denied' };
    }
    await S.setDoc(P.claim(map.match, S.currentUser().uid), { seat:code, pass, at:Date.now() });
    sessionStorage.setItem(SESS, JSON.stringify({ m:map.match, s:code }));
    await enter(map.match, code);
    try{ localStorage.setItem(LAST, JSON.stringify({ code, key:pass, link:G.params ? linkName(G.link) : '', game:G.match ? G.match.name : '' })); }catch(e){}
  }catch(e){
    console.warn('not signed in', e);
    show('login');
    $('loading-card').classList.add('hidden'); $('login-card').classList.remove('hidden');
    err.textContent = e && e.code === 'unknown-code' ? 'Unknown code — check your card.' : S.explain(e);
    err.classList.remove('hidden');
  }finally{
    $('btn-login').disabled = false;
  }
}
$('btn-login').addEventListener('click', login);
['in-code', 'in-pass'].forEach((id) => $(id).addEventListener('keydown', (e) => { if(e.key === 'Enter') login(); }));

/* ================================================================ start */
async function start(){
  try{ G.fast = localStorage.getItem('cr.fast') === '1'; }catch(e){}
  const url = new URLSearchParams(location.search);
  if(url.has('solo') || window.CR_SOLO_ONLY){ startSolo(); return; }
  show('login');
  if(S.BACKEND === 'local'){
    const b = $('mode-banner');
    b.innerHTML = '<strong>Local demo mode</strong> — this site has no Firebase project yet: games exist in this browser only.';
    b.classList.remove('hidden');
  }
  await S.ready({ persistence:'session' });
  const urlCode = normCode(url.get('code') || ''), urlKey = (url.get('key') || '').trim().toLowerCase();
  if(urlKey){
    url.delete('key');
    history.replaceState(null, '', location.pathname + (url.toString() ? '?' + url.toString() : ''));
  }
  await S.authReady();
  let saved = null;
  try{ saved = JSON.parse(sessionStorage.getItem(SESS)); }catch(e){ saved = null; }
  if(urlCode && urlKey && !(saved && saved.s === urlCode)){
    $('in-code').value = urlCode; $('in-pass').value = urlKey;
    $('login-card').classList.add('hidden'); $('loading-card').classList.remove('hidden');
    await login();
    return;
  }
  if(saved && S.currentUser()){
    $('login-card').classList.add('hidden'); $('loading-card').classList.remove('hidden');
    try{ await enter(saved.m, saved.s); return; }
    catch(e){ console.error(e); sessionStorage.removeItem(SESS); }
    $('loading-card').classList.add('hidden'); $('login-card').classList.remove('hidden');
  }
  if(urlCode) $('in-code').value = urlCode;
  let last = null;
  try{ last = JSON.parse(localStorage.getItem(LAST)); }catch(e){ last = null; }
  if(last && last.code && (!urlCode || urlCode === last.code)){
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn-primary btn-xl'; b.id = 'btn-rejoin';
    b.style.cssText = 'width:100%;margin-bottom:16px;';
    b.textContent = 'Rejoin ' + (last.link || last.code) + (last.game ? ' — ' + last.game : '');
    b.addEventListener('click', () => { $('in-code').value = last.code; $('in-pass').value = last.key; login(); });
    $('login-card').insertBefore(b, $('login-card').querySelector('h2').nextSibling);
  }
  ($('in-code').value ? $('in-pass') : $('in-code')).focus();
}
start();

/* for the tests */
window.CR = { G, state:() => ({ week:G.week, step:G.step, known:G.sim && G.sim.known, next:G.sim && G.sim.next,
  screen:['login', 'solo', 'brief', 'game', 'end'].find((s) => !$('screen-' + s).classList.contains('hidden')),
  pending:Object.keys(G.pending).length, save:saveState }) };
