/* =========================================================================
   CHAIN REACTION — the player's page
   -------------------------------------------------------------------------
   Two ways in:
     online  a seat of a match: its card shown to the camera (scan.js), the
             login printed on it, or a link. An anonymous account claims the
             seat; the security rules check that the login exists. The page
             listens to three documents only - the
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
import { P, weeksOf, roomAllows, clockChains, chainOfSeat, linkOfSeat, normCode, isCode, codeLabel, seatKey, cityName, esc, fmt, plural } from './match.js';
import { PRODUCTS, PRODUCT_KEYS, LINKS, presetParams, normalize, simulate, seatWeek, view, stats, money, demandSeries } from './engine.js';
import { icon, linkIcon, productIcon } from './icons.js';
import { cameraThere, scan, whyNot } from './scan.js';
import { mountChart, LINK_COLORS, DEMAND_COLOR } from './chart.js';

const $ = (id) => document.getElementById(id);
const SESS = 'cr.seat.session.v1';                   /* this tab's seat */
const LAST = 'cr.seat.last.v1';                      /* this device's last seat, to rejoin */
const LAST_FOR = 12 * 3600e3;                        /* for the day: the next session on this computer is somebody else's */
const CACHE_FOR = 10 * 24 * 3600e3;
const SOLO = 'cr.solo.v1';
const cacheKey = (m, s) => 'cr.seat.cache.' + m + '.' + s;
const stepKey = (m, s) => 'cr.seat.step.' + m + '.' + s;
/* the sign of life (seen/{seat}): on arriving, then every five minutes while the page is in sight. Not with
   the orders: the facilitator's page sees each of them come in, and knows from that who is there */
const BEAT = 300000, TICK = 60000;
/* the chain's orders, for a page that is not listening to them (syncOrders): a look after three minutes
   on the same week, then less and less often; at once when the page comes back to sight after a minute */
const LOOK_IDLE = 180000, LOOK_MAX = 1800000, LOOK_BACK = 60000;
/* the room, when it waits: the facilitator's page says when a week opens (match.openTo). In case that page
   is closed, the clock is looked at now and then - more often if the last week did not open through it */
const LOOK_ROOM = 60000, LOOK_ROOM_ALONE = 15000;

const G = {
  mode:null,                         /* 'online' | 'solo' */
  m:null, seat:null, chainId:null, link:0,
  match:null, chain:null, ordersDoc:null, clock:null,
  pending:{},                        /* week -> quantity ordered here, not yet on the server */
  sent:{},                           /* week -> quantity ordered here, on the server */
  fresh:true,                        /* the partners' orders are known up to now */
  held:null,                         /* a chain whose seats changed hands, kept until its orders are read */
  briefed:false, name:'', resetAt:0,
  params:null, weeks:36, bots:[false, false, false, false], seed:'',
  sim:null,
  week:0, step:1, gate:0,            /* the week on screen, its step, the last week the room let through */
  fast:false,                        /* the Fast box: off at the start of every game, kept with the seat's own copy */
  tourDue:false,                     /* the briefing has just been read: the board opens on the tour */
  solo:null
};
let unsubs = [], unsubOrders = null, roomTimer = null, beat = null, pushTimer = null, retryTimer = null, pushing = false;
let lastLook = 0, lookWait = LOOK_IDLE, looking = false;
let fastTimer = null, endChart = null, lastWrite = 0;
let saveState = 'ok', failingSince = 0, saveReason = '';
/* the order being typed this week: what is in the field, and whether the player is on the confirmation.
   Kept here because the band is redrawn whenever the chain moves (a partner's order arrives). */
let draft = { week:0, value:'0', confirm:false, n:0, at:0 };
const CONFIRM_MS = 400;             /* the Confirm button wakes up after this: a double click or a held Enter never confirms */

/* ------------------------------------------------------------------ utils */
function show(id){
  ['login', 'solo', 'brief', 'game', 'end'].forEach((s) => $('screen-' + s).classList.toggle('hidden', s !== id));
  $('chainband').classList.toggle('hidden', !(id === 'brief' || id === 'game') || !G.params);
  bandCenter();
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
/* the product's own word for the people who buy it: clients, consumers, shoppers */
const custs = () => String(P_().customer || 'customers').toLowerCase();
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
  syncOrders();
  band();
  G.playing = false;
  if(!G.briefed){ syncRoom(false); show('brief'); renderBrief(); return; }
  const sw = seatWeek(G.sim, G.link);
  if(sw.done){ stopFast(); syncRoom(false); show('end'); renderEnd(); return; }
  show('game');
  renderGame(sw);
}

/* ============================================================ briefing */
/* the chain, in the band at the very top of the page: the player's own
   link stands out */
function band(){
  const p = P_();
  let h = '';
  for(let k = 0; k < LINKS; k++){
    const me = k === G.link, bot = G.mode === 'online' && G.bots[k] && !me;
    h += '<span class="n' + (me ? ' me' : '') + (bot ? ' bot' : '') + '">' + linkIcon(k, me ? 18 : 15) + esc(p.names[k])
      + (me ? '<small>you</small>' : bot ? '<small>computer</small>' : '') + '</span><span class="a">→</span>';
  }
  h += '<span class="n cust">' + icon('customers', 15) + esc(p.customer) + '</span>';
  const host = $('band-chain');
  if(host.dataset.h !== h){ host.dataset.h = h; host.innerHTML = h; requestAnimationFrame(bandCenter); }
}
/* on a narrow screen the band scrolls sideways: the player's own link stays in view */
function bandCenter(){
  const inner = document.querySelector('#chainband .inner'), me = inner && inner.querySelector('.n.me');
  if(!me || !inner.clientWidth || inner.scrollWidth <= inner.clientWidth) return;
  const a = inner.getBoundingClientRect(), b = me.getBoundingClientRect();
  inner.scrollLeft += (b.left + b.width / 2) - (a.left + a.width / 2);
}
window.addEventListener('resize', bandCenter);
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
  const priced = p.price ? ' ' + cap(p.unitNote || ('a ' + u1)) + ' sells for <b>' + esc(money(p.price, p, true)) + '</b>.' : '';
  out.push(card('coin', 'Stock costs', '<b>' + esc(cur(p.hold[k])) + '</b> per ' + esc(u1) + ' in stock, per week.' + priced));
  const twice = p.hold[k] > 0 && Math.abs(p.back[k] - 2 * p.hold[k]) < 1e-9 ? ' — twice the stock cost' : '';
  if(k === LINKS - 1 && p.lostSales){
    out.push(card('alert', 'A missed sale', 'A customer who finds nothing leaves: <b>' + esc(cur(p.back[k])) + '</b> per sale lost.', true));
  }else{
    out.push(card('alert', 'Shortage costs', 'What you cannot ship is <b>owed</b>, and shipped later: <b>' + esc(cur(p.back[k])) + '</b> per ' + esc(u1)
      + ' owed, per week' + twice + '.', true));
  }
  out.push(card('box', 'At the start', '<b>' + p.stock0[k] + '</b> ' + esc(u) + ' in stock; <b>' + p.flow0 + '</b> a week ordered, arriving and sold.'));
  /* the rule, as told everywhere (briefing, film, guide): players may talk, but figures travel through the tool only */
  out.push(card('tool', 'Don\'t exchange figures', '<b>All the sharing happens in the tool</b>: the only message you send is your order.'));
  out.push(card('envelope', 'What you see', k === LINKS - 1 ? 'Your own link. You alone see what the ' + esc(custs()) + ' buy.'
    : 'Your own link only: not the others\' stock, not what the ' + esc(custs()) + ' buy.'));
  /* the goal, as told to players (briefing, film): the lowest cost - never "for the whole chain", never "your link's" */
  out.push(card('goal', 'The goal', 'The <b>lowest cost</b> at the end of the game.'));
  return out.join('');
}
const LINK_ICONS_NAME = ['factory', 'warehouse', 'hub', 'store'];
const cap = (t) => esc(String(t).charAt(0).toUpperCase() + String(t).slice(1));
function renderBrief(){
  const p = P_();
  $('brief-where').textContent = G.mode === 'solo' ? '— practice' : '— ' + (G.match && G.match.name || '');
  $('brief-title').textContent = 'You run the ' + linkName(G.link);
  $('brief-sub').textContent = p.label + (G.mode === 'online' ? ' · chain ' + ((G.chain && G.chain.name) || G.chainId) : ' · the computer plays the three other links');
  $('brief-rules').innerHTML = rulesHTML();
  $('brief-name-card').classList.toggle('hidden', G.mode !== 'online');
  if(G.mode === 'online' && document.activeElement !== $('in-name')) $('in-name').value = G.name || '';
  $('brief-who').innerHTML = G.mode === 'online'
    ? 'Not your seat? <button class="signout" id="btn-signout" type="button">Sign out</button>'
    : '<a href="#" id="btn-newsolo">Choose another product or link</a>';
  const so = $('btn-signout'); if(so) so.onclick = () => signOut(true);       /* not their seat: it is not offered again */
  const ns = $('btn-newsolo'); if(ns) ns.onclick = (e) => { e.preventDefault(); newPractice(); };
}
$('btn-board').onclick = async () => {
  G.briefed = true; G.tourDue = true;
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
  const before = boardShot();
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
  G.playing = playing;
  syncRoom(reason === 'room');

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
  G.shown = shownWeek; G.shownStep = step;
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
  $('g-signout').classList.toggle('hidden', G.mode !== 'online');
  $('g-sub').textContent = p.label + ' · ' + (G.mode === 'online' ? 'chain ' + ((G.chain && G.chain.name) || G.chainId) + ' · ' + ((G.match && G.match.name) || '') : 'practice');
  const stockShown = step <= 1 ? v.stockBefore : step === 2 ? v.stockBefore + v.recv : v.stock;
  const backShown = step <= 2 ? v.backBefore : v.back;
  const lost = p.lostSales && G.link === LINKS - 1;
  setKpi('k-stock', stockShown, false);
  $('k-back-k').textContent = lost ? 'Lost sales' : 'Backlog';
  setKpi('k-back', lost ? (step >= 3 ? v.lost : 0) : backShown, true);
  $('k-cost').textContent = step >= 3 ? cur(v.cost) : '—';
  $('k-total').textContent = cur(step >= 3 ? v.total : v.total - v.cost);
  document.querySelector('#g-steps .step[data-s="3"] span:last-child').textContent = G.link === LINKS - 1 ? 'Sell' : 'Ship';
  document.querySelectorAll('#g-steps .step').forEach((el) => {
    const s = Number(el.dataset.s);
    el.classList.toggle('active', playing && s === step);
    el.classList.toggle('done', s < step);
  });
  $('g-fast').checked = G.fast;

  renderAction(sw, v, step, reason);
  renderLedger(v, step, shownWeek);
  renderLanes(v, step);
  boardMove(before);
  renderHistory(shownWeek, step);
  if(playing && G.fast && step <= 3 && !tourOn) runFast();
  /* From the briefing to the board: the player is shown around. In week 1 every time, whoever sat
     at this computer before; later in a game only on a computer that never showed it - for
     somebody who joins late, not for the facilitator who opens a seat to free a room. */
  if(G.tourDue){
    G.tourDue = false;
    let seen = false;
    try{ seen = !!localStorage.getItem(TOUR); localStorage.setItem(TOUR, '1'); }catch(e){}
    if(sw.week === 1 || !seen) setTimeout(startTour, 500);
  }
}
function setKpi(id, v, badIfPositive){
  const el = $(id); el.textContent = fmt(v);
  el.classList.toggle('bad', badIfPositive && v > 0);
  el.classList.toggle('zero', !badIfPositive && v === 0);
}
function roomOpen(w){
  return G.mode !== 'online' || roomAllows(G.match, w, roomList());
}

/* --------------------------------------------------------- the action */
function renderAction(sw, v, step, reason){
  const a = $('act'), p = P_(), k = G.link, shop = k === LINKS - 1;
  const u = (n) => '<b>' + fmt(n) + ' ' + esc(unitN(n)) + '</b>';
  if(reason){
    a.innerHTML = '<div class="a-txt wide">' + waitingHTML(sw, reason) + '</div>';
    return;
  }
  if(step === 1){
    const text = k === 0
      ? (v.recv ? 'Production finishes ' + u(v.recv) + '.' : 'No production finishes this week.')
      : (v.recv ? 'The truck from the ' + esc(supplierName(k)) + ' arrives with ' + u(v.recv) + '.'
                : 'Nothing arrives this week: the ' + esc(supplierName(k)) + ' sent nothing ' + wk(p.ship[k]) + ' ago.');
    a.innerHTML = '<div class="a-txt"><p>' + text + '</p></div>'
      + '<div class="eq"><b>' + fmt(v.stockBefore) + '</b><span class="op">in stock +</span><b>' + fmt(v.recv) + '</b><span class="op">=</span><b>'
      + fmt(v.stockBefore + v.recv) + '</b></div>'
      + '<div class="actions"><button class="btn-go btn-xl" id="b-next" type="button">' + (v.recv ? (k === 0 ? 'Put them in stock' : 'Unload the goods') : 'Next') + '</button></div>';
  }else if(step === 2){
    const text = k === LINKS - 1
      ? esc(p.customer) + ' ask for ' + u(v.inc) + ' this week.'
      : 'The order from the ' + esc(customerName(k)) + ' arrives: ' + u(v.inc) + '.';
    const owed = v.backBefore ? ' You still owe ' + u(v.backBefore) + ' from before.' : '';
    a.innerHTML = '<div class="a-txt"><p>' + text + owed + '</p></div>'
      + '<div class="eq">' + (v.backBefore ? '<b>' + fmt(v.backBefore) + '</b><span class="op">owed +</span>' : '')
      + '<b>' + fmt(v.inc) + '</b><span class="op">' + (shop ? 'asked' : 'ordered') + ' =</span><b>' + fmt(v.due) + '</b><span class="op">to ' + (shop ? 'serve' : 'ship') + '</span></div>'
      + '<div class="actions"><button class="btn-go btn-xl" id="b-next" type="button">' + (shop ? 'Serve the ' + esc(custs()) : 'Ship') + '</button></div>';
  }else if(step === 3){
    const lost = p.lostSales && k === LINKS - 1;
    let text;
    if(v.due === 0) text = 'Nothing to ' + (shop ? 'sell' : 'ship') + ' this week. ' + (v.stock ? fmt(v.stock) + ' stay in stock.' : 'Your stock is empty.');
    else if(v.sent >= v.due) text = 'You ' + (shop ? 'sell' : 'ship') + ' all ' + u(v.sent) + '. ' + (v.stock ? fmt(v.stock) + ' stay in stock.' : 'Your stock is empty.');
    else if(lost) text = 'You have only ' + u(v.sent) + ': <b>' + fmt(v.lost) + ' ' + esc(unitN(v.lost)) + ' not sold</b> — those ' + esc(custs()) + ' leave empty-handed.';
    else text = 'You have only ' + u(v.sent) + ' to ' + (shop ? 'sell' : 'ship') + ': <b>' + fmt(v.back) + ' stay owed</b> to the ' + esc(shop ? custs() : customerName(k)) + '.';
    const short = lost ? v.lost : v.back;
    a.innerHTML = '<div class="a-txt"><p>' + text + '</p></div>'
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
    if(draft.week !== v.week) draft = { week:v.week, value:'0', confirm:false, n:0, at:0 };
    if(draft.confirm){
      /* the confirmation: an order, once sent, is never changed */
      const n = draft.n;
      const x = G.sim.links[k];
      let seen = G.params.flow0;
      for(let w = 1; w <= v.week; w++) seen = Math.max(seen, x.inc[w] || 0, x.order[w] || 0);
      /* a typo guard, not advice: only an order far above anything seen so far */
      const big = n >= 40 && n > 5 * seen ? '<p class="err" style="margin-top:6px;">That is a lot more than ever before.</p>' : '';
      a.innerHTML = '<div class="a-txt"><p>' + (k === 0 ? 'You put ' + u(n) + ' into production.' : 'You order ' + u(n) + ' from the ' + esc(supplierName(k)) + '.')
        + '</p><p class="small muted">Once confirmed, an order cannot be changed.</p>' + big + '</div>'
        + '<div class="eq sure"><span class="op">Your order</span><b id="sure-n">' + fmt(n) + '</b><span class="op">' + esc(unitN(n)) + '</span></div>'
        + '<div class="actions"><button class="btn-xl" id="b-change" type="button">Change</button>'
        + '<button class="btn-primary btn-xl" id="b-confirm" type="button">Confirm</button></div>';
      const ok = $('b-confirm');
      const wake = () => { if(!ok.isConnected) return; ok.disabled = false; const f = document.activeElement; if(!f || f === document.body) ok.focus(); };
      const left = CONFIRM_MS - (performance.now() - draft.at);
      if(left > 0){ ok.disabled = true; setTimeout(wake, left); } else setTimeout(wake, 0);
      ok.onclick = () => { if(draft.confirm && draft.week === v.week) placeOrder(v.week, draft.n); };
      $('b-change').onclick = () => { draft.confirm = false; render(); };
    }else{
      a.innerHTML = '<div class="a-txt"><p>' + q + '</p></div>'
        + '<div><div class="orderrow"><button type="button" id="b-minus" aria-label="One less">−</button>'
        + '<input type="number" id="in-order" min="0" max="999" step="1" inputmode="numeric" value="' + esc(draft.value) + '" aria-label="Your order">'
        + '<button type="button" id="b-plus" aria-label="One more">+</button></div>'
        + '<p class="orderkeys"><span><kbd>↑</kbd><kbd>↓</kbd>change the number</span><span><kbd>Enter</kbd>place the order</span></p>'
        + '<p id="order-err" class="err hidden"></p></div>'
        + '<div class="actions"><button class="btn-primary btn-xl" id="b-order" type="button">Place the order</button></div>';
      const inp = $('in-order');
      inp.addEventListener('input', () => { draft.value = inp.value; });
      inp.addEventListener('focus', () => { try{ inp.select(); }catch(e){} });
      $('b-minus').onclick = () => nudgeOrder(-1);
      $('b-plus').onclick = () => nudgeOrder(1);
      $('b-order').onclick = () => askOrder(v);
      setTimeout(() => { if(inp.isConnected && (document.activeElement === document.body || !document.activeElement)) inp.focus(); }, 30);
    }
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
      const ok = k === G.link || ((G.fresh || G.bots[k]) && G.sim.next[k] > prev);
      return '<span class="' + (ok ? 'ok' : '') + '"><i></i>' + esc(p.short[k]) + (G.bots[k] && k !== G.link ? ' · computer' : '') + '</span>';
    }).join('');
    const n = [0, 1, 2, 3].filter((k) => G.sim.next[k] > prev).length;
    return '<span class="pill">Week ' + w + '</span><h2>Week ' + w + ' opens soon</h2>'
      + '<p>Every link plays the same week. Week ' + w + ' opens as soon as every link of your chain has placed its order for week '
      + prev + '.</p><p class="small" style="margin:0;">' + (G.fresh ? '<b>' + n + ' of 4</b> links have ordered.' : 'Your order is placed.')      /* no count before the partners' orders are here */
      + '</p><div class="dots">' + dots + '</div>'
      + pendingNote();
  }
  /* the room */
  const m = G.match || {};
  let h = '<span class="pill">Week ' + w + '</span>';
  if(!m.started) h += '<h2>Week ' + w + ' opens soon</h2><p>Your chain is ready. Week ' + w + ' opens when your facilitator starts the game.</p>';
  else if(m.paused && m.holdWeek && w > m.holdWeek) h += '<h2>Paused by the facilitator</h2><p>Week ' + w + ' opens when the game resumes. Take the time to look at your board.</p>';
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
/* one more or one less (the - and + buttons, the up and down arrows) */
function nudgeOrder(d){
  const inp = $('in-order'); if(!inp) return;
  const n = Math.max(0, Math.min(999, (Math.floor(Number(inp.value)) || 0) + d));
  inp.value = n; draft.value = String(n);
  $('order-err').classList.add('hidden');
  if(document.activeElement !== inp) inp.focus(); else try{ inp.select(); }catch(e){}
}
/* "Place the order": the number is checked, then the player is asked to confirm it */
function askOrder(v){
  const inp = $('in-order'), err = $('order-err');
  if(!inp) return;
  const raw = String(inp.value).trim();
  const n = Number(raw);
  err.classList.add('hidden');
  if(raw === '' || !isFinite(n) || n < 0 || Math.floor(n) !== n){
    err.textContent = 'Type a whole number, 0 or more.'; err.classList.remove('hidden'); inp.focus(); return;
  }
  if(n > 999){ err.textContent = 'At most 999 at a time.'; err.classList.remove('hidden'); inp.focus(); return; }
  draft.value = String(n); draft.n = n; draft.confirm = true; draft.at = performance.now();
  render();
}
function placeOrder(w, n){
  stopFast();
  draft = { week:0, value:'0', confirm:false, n:0, at:0 };
  if(G.mode === 'solo'){
    G.solo.orders[w] = n;
    saveSolo();
  }else{
    G.pending[w] = n;
    G.fresh = false;                                       /* the partners may have ordered since this page last heard of them */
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
  if(G.mode === 'solo') saveSolo(); else cacheLocal();
  if(!G.fast) stopFast();
  render();
});
/* the keyboard: Enter is the button of the step; at step 4 the arrows set the order, Enter places it,
   Enter again confirms it and Escape goes back to change it */
document.addEventListener('keydown', (e) => {
  if($('screen-game').classList.contains('hidden')) return;
  if(document.querySelector('.modal-back') || tourOn) return;
  const t = e.target, tag = t && t.tagName, inp = $('in-order');
  if(e.key === 'Enter' && e.repeat){ e.preventDefault(); return; }       /* a held key never walks through the steps */
  if(inp && (e.key === 'ArrowUp' || e.key === 'ArrowDown')){
    if(tag === 'SELECT' || tag === 'TEXTAREA' || (tag === 'INPUT' && t !== inp && t.type !== 'checkbox')) return;
    e.preventDefault(); nudgeOrder(e.key === 'ArrowUp' ? 1 : -1); return;
  }
  if(e.key === 'Escape' && $('b-change')){ e.preventDefault(); $('b-change').click(); return; }
  if(e.key !== 'Enter') return;
  if(inp && t === inp){ e.preventDefault(); $('b-order').click(); return; }
  if(tag === 'INPUT' || tag === 'BUTTON' || tag === 'SUMMARY') return;
  const nx = $('b-next') || $('b-order') || $('b-confirm');
  if(nx && !nx.disabled){ e.preventDefault(); nx.click(); }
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
    /* before step 3 the rate only: the stock and the backlog of the end of the week are not known yet */
    + row('Stock cost: ' + (step >= 3 ? fmt(v.stock) + ' × ' + esc(cur(p.hold[k])) : esc(cur(p.hold[k])) + ' per ' + esc(p.unit1)), esc(cur(v.stock * p.hold[k])), step >= 3)
    + row((lost ? 'Lost sales cost: ' : 'Backlog cost: ') + (step >= 3 ? fmt(short) + ' × ' + esc(cur(p.back[k]))
          : esc(cur(p.back[k])) + ' per ' + (lost ? 'sale lost' : esc(p.unit1) + ' owed')), esc(cur(short * p.back[k])), step >= 3)
    + row('Cost of the week', '<b>' + esc(cur(v.cost)) + '</b>', step >= 3)
    + row('Your order', v.order === undefined ? '—' : fmt(v.order), step >= 5, 'tot');
  $('ledger').innerHTML = h;
}

/* ---------------------------------------------------------- the board */
/* Every piece on the board has a key - what it is and the week it set off -
   so that from one picture to the next the page knows which piece moved
   where, and can show it moving (boardMove). */
function piece(q, cls, ic, title, key){
  return '<div class="slot ' + (cls || '') + (q === 0 ? ' zero' : '') + '" data-key="' + key + '" title="' + esc(title || '') + '">'
    + icon(ic, 22) + '<span class="q">' + (q == null ? '?' : fmt(q)) + '</span></div>';
}
/* a place of a row: its caption (when the piece on it arrives), and the piece if there is one.
   A caption that counts weeks comes in three lengths (starts in 2 wk · in 2 wk · 2 wk): fitBoard
   writes the longest one the row has room for */
const place = (t, html, cls) => {
  const c = Array.isArray(t) ? t : null;
  return '<div class="place' + (cls ? ' ' + cls : '') + '">' + (html || '<div class="hole"></div>') + '<span class="t"'
    + (c ? ' data-c0="' + c[0] + '" data-c1="' + c[1] + '" data-c2="' + c[2] + '"' : '') + '>' + (c ? c[0] : t) + '</span></div>';
};
const inW = (d) => d === 0 ? 'now' : ['in ' + d + ' wk', d + ' wk', d + ' wk'];
const startsW = (d) => ['starts in ' + d + ' wk', 'in ' + d + ' wk', d + ' wk'];
function renderLanes(v, step){
  const p = P_(), k = G.link, last = k === LINKS - 1, maker = k === 0, w = v.week;
  const lanes = $('lanes');
  const mineNow = step >= 5 && v.order !== undefined;
  const at = (list, d) => list.find((x) => x.in === d);

  /* my orders travelling to the supplier (they move to the left) - at the
     maker, production planned */
  const ko = (t) => (maker ? 'm' : 'o') + t;
  const outPlaces = [];
  for(let d = 1; d <= p.info[k]; d++){
    const o = at(maker ? v.planned : v.ordersOut, d);
    const html = o ? piece(o.qty, 'mine', 'slip', 'You ordered it', ko(w + d - p.info[k]))
      : (d === p.info[k] && mineNow ? piece(v.order, 'mine fresh', 'slip', 'Your order of this week', ko(w))
      : (d === p.info[k] && step === 4 ? '<div class="hole next">your order</div>' : ''));
    outPlaces.push(place(maker ? startsW(d) : inW(d), html));
  }
  const tl = lane(maker ? 'Planned' : 'Your orders, on their way', '◀', outPlaces, 'production starts the week you order', 'oout');

  /* goods travelling to me (they move to the right) - at the maker, the
     production line */
  const lagIn = maker ? p.info[0] + p.ship[0] : p.ship[k];          /* a piece due in d weeks set off at week w + d - lagIn */
  const kg = (d) => (maker ? 'm' : 'g') + (w + d - lagIn);
  const inPlaces = [];
  for(let d = p.ship[k]; d >= 1; d--){
    const g = at(v.goodsIn, d);
    const html = g ? piece(g.qty, '', maker ? 'box' : 'truck', maker ? 'Ready in ' + wk(d) : 'Arrives in ' + wk(d), kg(d))
      : (mineNow && maker && p.info[0] === 0 && d === p.ship[0] ? piece(v.order, 'fresh', 'box', 'Your order of this week', 'm' + w)
      : (maker && p.info[0] === 0 && d === p.ship[0] && step === 4 ? '<div class="hole next">your order</div>' : ''));
    inPlaces.push(place(inW(d), html));
  }
  inPlaces.push(place('now', step <= 1 ? piece(v.recv, 'now pulse', maker ? 'box' : 'truck', 'Arriving this week', kg(0)) : '', 'now'));
  const bl = lane(maker ? 'In production' : 'Goods on their way to you', '▶', inPlaces, '', 'in');

  /* orders travelling from my customer (hidden until they arrive). The shop
     has no such row: its clients stand at the end of the board (asks) */
  const inPl = [];
  if(!last){
    const lagO = p.info[k + 1];
    inPl.push(place('now', step <= 2 ? piece(step === 2 ? v.inc : null, 'now env' + (step === 2 ? ' pulse' : ' hidden-q'), 'envelope', 'The order arriving this week', 'e' + (w - lagO)) : '', 'now'));
    for(let d = 1; d <= v.ordersIn; d++) inPl.push(place(inW(d), piece(null, 'env hidden-q', 'envelope', 'An order on its way: you will see it when it arrives', 'e' + (w + d - lagO))));
  }
  const tr = last ? '' : lane('Orders on their way to you', '◀', inPl, '', 'oin');

  /* goods I sent, travelling to my customer - at the shop, what is sold */
  const outPl = [];
  if(last){
    outPl.push(place('to the ' + esc(p.customer.toLowerCase()), step >= 3 ? piece(v.sent, 'fresh', p.product, 'Sold this week', 'x' + w) : ''));
  }else{
    for(let d = p.ship[k + 1]; d >= 1; d--){
      const g = at(v.goodsOut, d), thisWeek = d === p.ship[k + 1];
      outPl.push(place(inW(d), g && !(thisWeek && step < 3) ? piece(g.qty, thisWeek ? 'fresh' : '', 'truck', thisWeek ? 'Shipped this week' : 'On its way', 's' + (w + d - p.ship[k + 1])) : ''));
    }
  }
  const br = lane(last ? 'Sold this week' : 'Your shipments, on their way', '▶', outPl, '', 'ship');

  /* my stock */
  const stockShown = step <= 1 ? v.stockBefore : step === 2 ? v.stockBefore + v.recv : v.stock;
  const backShown = step <= 2 ? v.backBefore : v.back;
  const lost = p.lostSales && last;
  const max = Math.max(20, stockShown, p.stock0[k] * 2);
  const due = step === 2 ? v.due : null;
  const who = (sub) => '<div class="who">' + linkIcon(k, 24) + '<div><small>you</small>' + esc(linkName(k)) + '</div>'
    + (sub ? '<span class="sub">— ' + sub + '</span>' : '') + '</div>';
  /* what the stock and the backlog cost. The week is counted on the figures after step 3 (engine:
     hold x stock + back x (owed or lost)), so before step 3 the line gives the rate only - an amount
     shown then would be one that is never charged; from step 3, units x rate = amount */
  const shortShown = lost ? (step >= 3 ? v.lost : null) : backShown;
  const costRow = (n, c, bad, per) => step < 3
    ? '<div class="crow rate"><span>' + esc(cur(c)) + ' per ' + per + '</span></div>'
    : '<div class="crow' + (bad ? ' bad' : '') + '"><span>' + fmt(n) + ' × ' + esc(cur(c)) + ' a week</span><b>' + esc(cur(n * c)) + '</b></div>';
  const stock = '<div class="stock"><span class="k">In stock</span><span class="v' + (stockShown === 0 ? ' zero' : '') + (stockShown >= 1000 ? ' long' : '')
    + '" data-stock="' + stockShown + '">'
    + fmt(stockShown) + '</span></div>'
    + '<div class="barwrap"><i style="width:' + Math.min(100, stockShown / max * 100) + '%"></i></div>'
    + costRow(stockShown, p.hold[k], false, esc(p.unit1) + ', per\u00a0week')
    + (lost ? '<div class="merow"><span>Lost this week</span><b class="' + (step >= 3 && v.lost ? 'bad' : '') + '">' + (step >= 3 ? fmt(v.lost) : '—') + '</b></div>'
            : '<div class="merow"><span>Owed (backlog)</span><b class="' + (backShown ? 'bad' : '') + '">' + fmt(backShown) + '</b></div>')
    + costRow(shortShown, p.back[k], !!shortShown, lost ? 'sale lost' : esc(p.unit1) + ' owed, per\u00a0week')
    + (due !== null && due > 0 ? '<div class="merow"><span>To ' + (last ? 'serve' : 'ship') + ' now</span><b>' + fmt(due) + '</b></div>' : '')
    + '<div class="ctot' + (step >= 3 ? '' : ' wait') + '" title="Counted on the stock and the backlog after step 3"><span>Cost of the week</span><b>'
    + (step >= 3 ? esc(cur(v.cost)) : '—') + '</b></div>';
  const end = (side, ic, name, note) => '<div class="end ' + side + '" style="grid-column:' + (side === 'left' ? 1 : 5) + ';">' + ic
    + '<span>' + esc(name) + '</span><small>' + note + '</small></div>';
  const cell = (col, row, html) => '<div style="grid-column:' + col + ';grid-row:' + row + ';">' + html + '</div>';

  let h;
  if(maker){
    /* the maker's square holds its own production line: planning on the top
       row, production coming back along the bottom row - a U on its side */
    h = '<div class="unit maker">' + who('your production line')
      + '<div class="uline l" data-tour="line"><span class="knot" title="Production starts">' + icon('production', 24) + '</span>' + tl
      + '<div class="bend">↓ production starts</div>' + bl + '</div>'
      + '<div class="stockcol" data-me>' + stock + '</div></div>'
      + cell(4, 1, tr) + cell(4, 2, br) + end('right', linkIcon(k + 1, 30), linkName(k + 1), 'your customer');
  }else if(last){
    /* the shop reads in one line, from left to right: its stock, what it
       sells this week, its clients - who stand at the end of the board with
       what they ask for this week (hidden until step 2) */
    const known = step >= 2;
    const asks = '<div class="ask' + (known ? ' known' : '') + (step === 2 ? ' now pulse' : '') + '" data-key="c' + w + (known ? 'r' : 'h') + '">'
      + '<span class="k">ask for</span><span class="q">' + (known ? fmt(v.inc) : '?') + '</span>'
      + '<span class="u">' + (known ? esc(unitN(v.inc)) + ' ' : '') + 'this week</span></div>';
    h = end('left', linkIcon(k - 1, 30), linkName(k - 1), 'your supplier') + cell(2, 1, tl) + cell(2, 2, bl)
      + '<div class="unit shop">' + who('your counter')
      + '<div class="stockcol" data-me>' + stock + '</div>'
      + '<div class="counter">' + br + '</div></div>'
      + '<div class="end right clients" style="grid-column:5;">' + icon('customers', 30) + '<span>' + esc(p.customer) + '</span><small>your customers</small>' + asks + '</div>';
  }else{
    h = end('left', linkIcon(k - 1, 30), linkName(k - 1), 'your supplier') + cell(2, 1, tl) + cell(2, 2, bl)
      + '<div class="mecard" data-me style="grid-column:3;">' + who('') + stock + '</div>'
      + cell(4, 1, tr) + cell(4, 2, br) + end('right', linkIcon(k + 1, 30), linkName(k + 1), 'your customer');
  }
  lanes.classList.toggle('shop', last);
  lanes.innerHTML = h;
  fitBoard();
}
function lane(cap, dir, slots, empty, track){
  /* the pieces and the empty places of a row are arrows pointing the way it travels
     (al: to the left, ar: to the right) - the flow reads at a glance */
  const d = dir === '◀' ? 'al' : 'ar';
  const marked = slots.map((s) => s.replace(/class="(slot|hole)\b/g, 'class="$1 ' + d));
  return '<div class="lane" data-track="' + track + '"><div class="cap"><span>' + esc(cap) + '</span><span class="dir">' + (dir === '◀' ? '←' : '→') + '</span></div>'
    + '<div class="track">' + (marked.length ? marked.join('') : (empty ? '<span class="none">' + esc(empty) + '</span>' : '')) + '</div></div>';
}
/* The board fits the room it has: side by side while every place keeps room for its piece; in one
   column, as on a phone, when a row is too long for that (.stack); a row that is still tight packs
   its pieces (.tight, .tiny) and takes the longest of its captions that fits. Only sizes change:
   every piece stays on its place. */
const PLACE_OK = 64, PLACE_MIN = 44;
function fitBoard(){
  const lanes = $('lanes');
  if(!lanes || !lanes.firstChild) return;
  const tracks = [...lanes.querySelectorAll('.lane .track')].filter((t) => t.querySelector('.place'));
  const room = (t) => t.querySelector('.place').getBoundingClientRect().width;
  const phone = !!(window.matchMedia && window.matchMedia('(max-width:760px)').matches);
  tracks.forEach((t) => t.classList.remove('tight', 'tiny'));
  lanes.classList.toggle('stack', phone);
  if(tracks.length && tracks.every((t) => room(t) > 0)){
    if(!phone && tracks.some((t) => room(t) < PLACE_MIN)) lanes.classList.add('stack');
    tracks.forEach((t) => {
      const w = room(t);
      t.classList.toggle('tight', w < PLACE_OK); t.classList.toggle('tiny', w < PLACE_MIN);
      const caps = [...t.querySelectorAll('.place .t[data-c0]')];
      for(let lvl = 0; lvl < 3; lvl++){
        caps.forEach((c) => { c.textContent = c.dataset['c' + lvl]; });
        if(caps.every((c) => c.offsetWidth <= c.parentElement.clientWidth - 3)) break;      /* a caption never touches the next one */
      }
    });
  }
  fitBend();
}
/* the bend of the U joins the middle of its two rows, whatever their height */
function fitBend(){
  const u = document.querySelector('#lanes .uline');
  if(!u) return;
  const tracks = u.querySelectorAll('.track');
  if(tracks.length < 2) return;
  const ur = u.getBoundingClientRect();
  if(!ur.height) return;
  const y = (tr) => { const r = (tr.querySelector('.hole, .slot') || tr).getBoundingClientRect(); return r.top + r.height / 2; };
  u.style.setProperty('--u-top', (y(tracks[0]) - ur.top) + 'px');
  u.style.setProperty('--u-bot', (ur.bottom - y(tracks[1])) + 'px');
}
window.addEventListener('resize', fitBoard);

/* ------------------------------------------------ the board, in motion */
/* From one picture of the board to the next, each piece slides from where
   it was to where it is. A piece that leaves a row goes where it was
   heading (into the stock, to the supplier, to the customer); a new one
   comes from where it set off. */
const still = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
/* a phone or a tablet: no arrow keys, no Enter key to talk about */
const noKeys = () => !!(window.matchMedia && window.matchMedia('(hover:none), (pointer:coarse)').matches);
function boardShot(){
  const host = $('lanes');
  if(!host || !host.firstChild || $('screen-game').classList.contains('hidden') || G.shown === undefined) return null;
  const items = {};
  host.querySelectorAll('[data-key]').forEach((el) => {
    const tr = el.closest('[data-track]');
    items[el.dataset.key] = { r:el.getBoundingClientRect(), track:tr ? tr.dataset.track : '', html:el.outerHTML };
  });
  const sv = host.querySelector('[data-stock]');
  return { items, week:G.shown, step:G.shownStep, stock:sv ? Number(sv.dataset.stock) : null, link:G.link };
}
function boardMove(before){
  if(!before || still() || before.link !== G.link) return;
  const w = G.shown, st = G.shownStep;
  /* only one step or one week further: a reload or a jump is not filmed */
  if(!((before.week === w && st >= before.step) || before.week + 1 === w)) return;
  const host = $('lanes');
  const rect = (sel) => { const el = host.querySelector(sel); return el ? el.getBoundingClientRect() : null; };
  const me = rect('[data-me]'), left = rect('.end.left') || rect('.uline.l .knot'), right = rect('.end.right');
  const mid = (r) => ({ x:r.left + r.width / 2, y:r.top + r.height / 2 });
  const ease = 'cubic-bezier(.3,.75,.25,1)';
  const now = {};
  host.querySelectorAll('[data-key]').forEach((el) => { now[el.dataset.key] = el; });
  Object.keys(now).forEach((key) => {
    const el = now[key], r = el.getBoundingClientRect(), b = before.items[key];
    let from = b ? b.r : null;
    if(!b){
      const tr = el.closest('[data-track]'), t = tr ? tr.dataset.track : '';
      from = t === 'in' ? left : t === 'oin' ? right : (t === 'oout' || t === 'ship') ? me : null;
    }
    if(!from){ el.animate([{ opacity:0, transform:'scale(.7)' }, { opacity:1, transform:'none' }], { duration:400, easing:'ease-out' }); return; }
    const a = mid(from), c = mid(r), dx = a.x - c.x, dy = a.y - c.y;
    if(Math.abs(dx) + Math.abs(dy) < 2) return;
    el.animate([{ transform:'translate(' + dx + 'px,' + dy + 'px)' + (b ? '' : ' scale(.5)'), opacity:b ? 1 : 0 }, { transform:'none', opacity:1 }],
      { duration:b ? 800 : 700, easing:ease });
  });
  Object.keys(before.items).forEach((key) => {
    if(now[key]) return;
    const b = before.items[key];
    const to = (b.track === 'in' || b.track === 'oin') ? me : b.track === 'oout' ? left : b.track === 'ship' ? right : null;
    if(to) fly(b, to);
  });
  /* the stock counts what came in, or went out */
  const sv = host.querySelector('[data-stock]');
  if(sv && before.stock !== null && Number(sv.dataset.stock) !== before.stock) countTo(sv, before.stock, Number(sv.dataset.stock));
}
function fly(b, to){
  const box = document.createElement('div');
  box.innerHTML = b.html;
  const el = box.firstChild;
  el.classList.remove('pulse'); el.classList.add('ghost'); el.removeAttribute('data-key');
  Object.assign(el.style, { left:b.r.left + 'px', top:b.r.top + 'px', width:b.r.width + 'px', height:b.r.height + 'px' });
  document.body.appendChild(el);
  const dx = to.left + to.width / 2 - (b.r.left + b.r.width / 2), dy = to.top + to.height / 2 - (b.r.top + b.r.height / 2);
  const an = el.animate([{ transform:'none', opacity:1 }, { transform:'translate(' + dx + 'px,' + dy + 'px) scale(.5)', opacity:0.1 }],
    { duration:700, easing:'cubic-bezier(.5,0,.6,1)' });
  an.onfinish = () => el.remove();
  setTimeout(() => el.remove(), 1500);
}
function countTo(el, a, b){
  const t0 = performance.now(), dur = 700;
  const tick = (t) => {
    if(!el.isConnected) return;
    const f = Math.min(1, (t - t0) / dur);
    el.textContent = fmt(Math.round(a + (b - a) * f));
    if(f < 1) requestAnimationFrame(tick);
  };
  el.textContent = fmt(a);
  requestAnimationFrame(tick);
}

/* ============================================================== the tour */
/* The first week of a game: the page shows the player around the board, one
   part at a time. Mechanics only - never what to do. */
const TOUR = 'cr.tour.v1';
let tourOn = false, closeTour = null;
function tourSteps(){
  const p = P_(), k = G.link, maker = k === 0, last = k === LINKS - 1;
  const T = [];
  T.push({ t:['#chainband .n.me'], h:'You run the ' + linkName(k), p:'Your place in the chain is always shown up here. '
    + (maker ? 'You make the ' + p.unit + '; the ' + customerName(k) + ' orders them from you.'
      : last ? 'The ' + supplierName(k) + ' supplies you; you sell to the ' + p.customer.toLowerCase() + '.'
      : 'The ' + supplierName(k) + ' supplies you; the ' + customerName(k) + ' orders from you.') });
  T.push({ t:['.weekbox', '.kpis'], h:'Your week, in numbers', p:'The week being played, your stock, what you owe (your backlog), the cost of this week and your total so far.' });
  T.push({ t:['#action'], h:'Four steps a week', p:'Goods in, order in, ' + (last ? 'sell' : 'ship') + ', your order. This band tells you what happens at each step; its button takes you to the next one.' });
  T.push({ t:['#g-steps .step[data-s="4"]'], h:'Step 4: your order', demo:true, p:noKeys()
    ? 'Your order starts at 0. Set the number with − and +, or type it. You place the order, then you confirm it: after that, it cannot be changed.'
    : 'Your order starts at 0. Set the number with the ↑ and ↓ keys, or type it, or use − and +. Enter places the order, then you confirm it: '
      + 'after that, it cannot be changed.' });
  if(maker){
    T.push({ t:['[data-tour="line"]'], h:'Your production line', p:'What you order is planned on the top row' + (p.info[0] ? ' for ' + wk(p.info[0]) : '')
      + ', then produced along the bottom row for ' + wk(p.ship[0]) + ', and lands in your stock. Every week, each piece moves one place.' });
  }else{
    T.push({ t:['[data-track="oout"]'], h:'Your orders, on their way', p:'An order takes ' + wk(p.info[k]) + ' to reach the ' + supplierName(k) + '. Every week it moves one place to the left.' });
    T.push({ t:['[data-track="in"]'], h:'Goods on their way to you', p:'Goods take ' + wk(p.ship[k]) + ' to come from the ' + supplierName(k) + '. Every week they move one place to the right; the one marked “now” arrives this week.' });
  }
  T.push({ t:['[data-me]'], h:'Your stock', p:'What you hold, and what you owe. Each ' + p.unit1 + ' in stock costs ' + cur(p.hold[k]) + ' a week; each ' + p.unit1 + ' '
    + (p.lostSales && last ? 'you cannot sell costs ' + cur(p.back[k]) + '.' : 'owed costs ' + cur(p.back[k]) + ' a week.') });
  if(last){
    T.push({ t:['.unit.shop .counter', '.end.right'], h:'Your counter, your ' + p.customer.toLowerCase(), p:'The ' + p.customer.toLowerCase()
      + ' are on the right. At step 2 you see how many ' + p.unit + ' they ask for this week; at step 3, what you sell leaves your stock for them.' });
  }else{
    T.push({ t:['[data-track="oin"]'], h:'Orders on their way to you', p:'The orders of the ' + customerName(k) + ' take ' + wk(p.info[k + 1]) + ' to reach you. You see an order only when it arrives.' });
    T.push({ t:['[data-track="ship"]'], h:'Your shipments', p:'What you ship takes ' + wk(p.ship[k + 1]) + ' to reach the ' + customerName(k) + '.' });
  }
  T.push({ t:['#ledger-card'], h:'This week, line by line', p:'What came in, what went out, what it cost.' });
  T.push({ t:['#g-help'], h:'The rules, any time', p:'The rules are here, and this tour too.' });
  return T;
}
function startTour(){
  if(tourOn || $('screen-game').classList.contains('hidden')) return;
  const steps = tourSteps().filter((x) => x.t.some((sel) => document.querySelector(sel)));
  if(!steps.length) return;
  tourOn = true; stopFast();
  const root = document.createElement('div');
  root.id = 'tour';
  root.innerHTML = '<div class="spot"></div><div class="pop" role="dialog" aria-modal="true" aria-labelledby="tour-h"><div class="k" id="tour-k"></div>'
    + '<h3 id="tour-h"></h3><p id="tour-p"></p><div id="tour-demo"></div><div class="row"><button type="button" class="btn-ghost" id="tour-skip">Skip the tour</button><span class="sp"></span>'
    + '<button type="button" id="tour-back">Back</button><button type="button" class="btn-primary" id="tour-next">Next</button></div></div>';
  document.body.appendChild(root);
  const spot = root.querySelector('.spot'), pop = root.querySelector('.pop');
  let i = 0;
  const box = () => {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    steps[i].t.forEach((sel) => { const el = document.querySelector(sel); if(!el) return; const q = el.getBoundingClientRect();
      l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); });
    return { left:l - 6, top:t - 6, width:r - l + 12, height:b - t + 12 };
  };
  /* a phone: the bubble is a sheet at the bottom of the screen, and what it shows scrolls into the room above it */
  const sheet = () => window.innerWidth <= 760 || window.innerHeight <= 520;
  const place = () => {
    const q = box(), W = window.innerWidth, H = window.innerHeight;
    Object.assign(spot.style, { left:q.left + 'px', top:q.top + 'px', width:q.width + 'px', height:q.height + 'px' });
    pop.classList.toggle('sheet', sheet());
    if(sheet()){ pop.style.left = ''; pop.style.top = ''; return; }
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    let top = q.top + q.height + 14, left = q.left;
    if(top + ph > H - 10) top = q.top - ph - 14;                         /* above */
    if(top < 10){ top = Math.max(10, Math.min(H - ph - 10, q.top + 10)); left = q.left + q.width + 14;      /* beside */
      if(left + pw > W - 10) left = q.left - pw - 14; }
    left = Math.max(10, Math.min(W - pw - 10, left));
    Object.assign(pop.style, { left:left + 'px', top:Math.max(10, top) + 'px' });
  };
  /* the order keys, played in a loop: up to 5, down to 4, Enter places it, Enter confirms it */
  let demoTimer = null;
  const demo = (on) => {
    clearInterval(demoTimer); demoTimer = null;
    const host = root.querySelector('#tour-demo');
    if(!on){ host.innerHTML = ''; return; }
    const touch = noKeys();
    host.innerHTML = '<div class="keydemo" aria-hidden="true"><div class="kd-box"><b>0</b><small>your order</small></div>'
      + '<div class="kd-row"><kbd data-k="up">' + (touch ? '+' : '↑') + '</kbd><kbd data-k="down">' + (touch ? '−' : '↓') + '</kbd><span>set the number</span></div>'
      + '<div class="kd-row"><kbd data-k="enter">' + (touch ? 'Place the order' : 'Enter') + '</kbd><span>' + (touch ? 'then confirm' : 'place it, then confirm') + '</span></div></div>';
    const boxEl = host.querySelector('.kd-box'), num = boxEl.querySelector('b'), cap = boxEl.querySelector('small');
    const F = [['', 0, '', 'your order'], ['up', 1], ['up', 2], ['up', 3], ['up', 4], ['up', 5], ['down', 4],
               ['enter', 4, 'ask', 'confirm?'], ['enter', 4, 'sent', 'ordered'], ['', 4, 'sent', 'ordered']];
    const frame = (f) => {
      host.querySelectorAll('kbd').forEach((kb) => kb.classList.toggle('on', kb.dataset.k === f[0]));
      num.textContent = f[1]; boxEl.className = 'kd-box' + (f[2] ? ' ' + f[2] : ''); cap.textContent = f[3] || 'your order';
      if(f[0]) setTimeout(() => host.querySelectorAll('kbd').forEach((kb) => kb.classList.remove('on')), 260);
    };
    if(still()){ frame(['', 4, '', 'your order']); return; }
    let j = 0; frame(F[0]);
    demoTimer = setInterval(() => { j = (j + 1) % F.length; frame(F[j]); }, 620);
  };
  const go = (n) => {
    i = Math.max(0, Math.min(steps.length - 1, n));
    const x = steps[i];
    root.querySelector('#tour-k').textContent = (i + 1) + ' of ' + steps.length;
    root.querySelector('#tour-h').textContent = x.h;
    root.querySelector('#tour-p').textContent = x.p;
    demo(!!x.demo);
    root.querySelector('#tour-back').disabled = i === 0;
    root.querySelector('#tour-next').textContent = i === steps.length - 1 ? 'Start playing' : 'Next';
    const el = document.querySelector(x.t[x.t.length - 1]);
    const q = el.getBoundingClientRect();
    if(sheet()){
      pop.classList.add('sheet'); pop.style.left = ''; pop.style.top = '';
      document.body.style.paddingBottom = '70vh';                /* room to bring the last parts of the page above the sheet */
      const b = box(), band = $('chainband'), top = (band ? band.offsetHeight : 0) + 12;
      const free = window.innerHeight - pop.offsetHeight - 20 - top;
      /* in the middle of the room above the sheet when it fits, its top first when it does not */
      const want = b.height <= free ? top + (free - b.height) / 2 : top;
      if(Math.abs(b.top - want) > 4) window.scrollBy({ top:b.top - want, behavior:still() ? 'auto' : 'smooth' });
    }else if(q.top < 150 || q.bottom > window.innerHeight - 40) el.scrollIntoView({ block:'center', behavior:still() ? 'auto' : 'smooth' });
    place(); setTimeout(place, 320); setTimeout(place, 650);
    root.querySelector('#tour-next').focus();
  };
  closeTour = () => {
    tourOn = false; closeTour = null; clearInterval(demoTimer); root.remove(); document.body.style.paddingBottom = '';
    window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); document.removeEventListener('keydown', onKey, true);
  };
  const end = () => {
    if(closeTour) closeTour();
    window.scrollTo({ top:0, behavior:still() ? 'auto' : 'smooth' });
    render();
  };
  const onKey = (e) => {
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); end(); }
    else if(e.key === 'ArrowRight'){ e.preventDefault(); if(i === steps.length - 1) end(); else go(i + 1); }
    else if(e.key === 'ArrowLeft'){ e.preventDefault(); go(i - 1); }
  };
  root.querySelector('#tour-skip').onclick = end;
  root.querySelector('#tour-back').onclick = () => go(i - 1);
  root.querySelector('#tour-next').onclick = () => { if(i === steps.length - 1) end(); else go(i + 1); };
  window.addEventListener('resize', place); window.addEventListener('scroll', place, true); document.addEventListener('keydown', onKey, true);
  go(0);
}

/* ---------------------------------------------------------- history */
/* The player's own weeks, in figures. No curve: a line of orders beside a line of demand would show
   the wave while it is being made (until the end of December 2026 it did). */
function renderHistory(week, step){
  const p = P_(), x = G.sim.links[G.link], k = G.link, lost = p.lostSales && k === LINKS - 1;
  const last = step >= 5 ? week : week - 1;
  const det = $('hist');
  det.querySelector('summary').textContent = 'Your weeks so far' + (last > 0 ? ' (' + last + ')' : '');
  if(!det.open) return;
  if(last < 1){ $('hist-body').innerHTML = '<p class="muted small" style="margin:10px 0 0;">Your first week is under way.</p>'; return; }
  let rows = '';
  for(let w = last; w >= 1; w--){
    const short = lost ? x.lost[w] : x.back[w];
    rows += '<tr><td>' + w + '</td><td>' + fmt(x.recv[w]) + '</td><td>' + fmt(x.inc[w]) + '</td><td>' + fmt(x.sent[w]) + '</td><td>'
      + fmt(x.stock[w]) + '</td><td class="' + (short ? 'bad' : '') + '">' + fmt(short) + '</td><td class="mine">'
      + (x.order[w] === undefined ? '—' : fmt(x.order[w])) + '</td><td>' + esc(cur(x.stock[w] * p.hold[k])) + '</td><td class="' + (short ? 'bad' : '') + '">'
      + esc(cur(short * p.back[k])) + '</td><td><b>' + esc(cur(x.cost[w])) + '</b></td></tr>';
  }
  $('hist-body').innerHTML = '<div class="histscroll"><table class="hist"><thead><tr><th>Week</th><th>'
    + (k === 0 ? 'Produced' : 'Received') + '</th><th>Ordered to you</th><th>' + (k === LINKS - 1 ? 'Sold' : 'Shipped') + '</th><th>Stock</th><th>'
    + (lost ? 'Lost' : 'Owed') + '</th><th>Your order</th><th>Stock cost</th><th>' + (lost ? 'Lost sales cost' : 'Backlog cost') + '</th><th>Cost</th></tr></thead><tbody>'
    + rows + '</tbody></table></div>';
}
$('hist').addEventListener('toggle', () => render());

/* ================================================================ end */
function renderEnd(){
  const p = P_(), k = G.link, st = stats(G.sim);
  const solo = G.mode === 'solo', revealed = solo || !!(G.match && G.match.revealed);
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
      + 'what the ' + esc(custs()) + ' really bought, what each link ordered, and what it cost the chain.</p></div>';
  }else{
    const maxCost = Math.max(1, ...st.links.map((l) => l.cost));
    h += '<div class="card"><h2>The chain: ' + esc(cur(st.total)) + '</h2><p class="muted small" style="margin:0 0 8px;">Cost of stock and backlog, link by link, over '
      + G.weeks + ' weeks.</p><div class="costbars">'
      + st.links.map((l, j) => '<div class="r' + (j === k ? ' me' : '') + '"><span class="l">' + esc(p.names[j]) + (j === k ? ' (you)' : '') + '</span>'
        + '<span class="bar"><i style="width:' + (l.cost / maxCost * 100) + '%;background:' + LINK_COLORS.light[j] + '"></i></span><span class="n">'
        + esc(cur(l.cost)) + '</span></div>').join('') + '</div></div>'
      /* a match: the figures only, the curves belong to the debrief, where they come one by one; a practice game has no debrief and shows them */
      + '<div class="card"><h2>What everyone ordered</h2><p class="muted small" style="margin:0 0 10px;">'
      + (solo ? 'The dashed line is what the ' + esc(p.customer.toLowerCase()) + ' really bought. Each link ordered from the one before it.</p><div id="end-chart"></div>'
        : 'Each link ordered from the one before it.</p>' + endTable(st))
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
  if(solo){
    const series = [{ name:p.customer + ' bought', label:p.customer, color:DEMAND_COLOR.light, values:G.sim.demand, dash:true, width:2.5 }];
    for(let j = LINKS - 1; j >= 0; j--){
      series.push({ name:p.names[j] + (j === k ? ' (you)' : ''), label:p.short[j] + (j === k ? ' (you)' : ''),
                    color:LINK_COLORS.light[j], values:G.sim.links[j].order, width:j === k ? 3 : 2 });
    }
    if(endChart) endChart.destroy();
    endChart = mountChart($('end-chart'), { theme:'light', weeks:G.weeks, upTo:G.weeks, height:320, series, weekWord:'Week' });
  }
  const a = $('b-again'); if(a) a.onclick = () => { G.fast = false; G.solo.orders = {}; G.solo.seed = 'solo' + Date.now().toString(36); G.seed = G.solo.seed; saveSolo(); recompute(); };
  const o = $('b-other'); if(o) o.onclick = newPractice;
  const so = $('btn-signout2'); if(so) so.onclick = askSignOut;
}
/* what the customers bought and what each link ordered, week after week, in two figures */
function endTable(st){
  const p = P_(), k = G.link, row = (name, vals, big, me) => {
    const v = vals.slice(1, G.weeks + 1).filter((x) => x != null);
    return '<tr><td>' + name + '</td><td>' + (v.reduce((a, b) => a + b, 0) / Math.max(1, v.length)).toFixed(1) + '</td><td' + (me ? ' class="mine"' : '') + '>' + fmt(big) + '</td></tr>';
  };
  return '<table class="hist" id="end-table" style="max-width:520px;"><thead><tr><th></th><th>Average a week</th><th>Biggest week</th></tr></thead><tbody>'
    + row('<i>' + esc(p.customer) + ' bought</i>', G.sim.demand, st.demandMax)
    + [3, 2, 1, 0].map((j) => row('<b>' + esc(p.names[j]) + '</b>' + (j === k ? ' (you)' : ''), G.sim.links[j].order, st.links[j].maxOrder, j === k)).join('') + '</tbody></table>';
}
const tile = (k, v, me) => '<div class="tile' + (me ? ' me' : '') + '"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>';

$('g-help').onclick = () => {
  const mm = modal('<h2 style="margin-bottom:6px;">The rules</h2><p class="muted" style="margin:0 0 6px;">You run the <b>' + esc(linkName(G.link))
    + '</b>.</p><div class="rules" style="margin-bottom:10px;">' + rulesHTML() + '</div>'
    + '<div class="foot"><button type="button" id="b-tour">Show me around the board</button>'
    + '<button class="btn-primary" type="button" data-close>Back to the board</button></div>');
  mm.box.querySelector('#b-tour').onclick = () => { mm.close(); startTour(); };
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
  G.solo.briefed = G.briefed; G.solo.fast = G.fast;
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
  G.seed = s.seed; G.briefed = !!s.briefed; G.fast = !!s.fast;
  G.match = { name:'Practice', started:true, weeks:G.weeks };
  try{ if(!window.CR_SOLO_ONLY) history.replaceState(null, '', location.pathname + '?solo'); }catch(e){}
  saveSolo();
  recompute();
}

/* =============================================================== online */
function cacheLocal(){
  if(G.mode !== 'online') return;
  try{
    localStorage.setItem(cacheKey(G.m, G.seat), JSON.stringify({ pending:G.pending, briefed:G.briefed, fast:G.fast, name:G.name,
      resetAt:G.resetAt, match:G.match, chain:G.chain, orders:G.ordersDoc, at:Date.now() }));
    if(G.params && G.match) localStorage.setItem(LAST, JSON.stringify({ code:G.seat, at:Date.now(), game:G.match.name,
      seat:linkName(G.link) + ', chain ' + ((G.chain && G.chain.name) || cityName(G.chainId)) }));
  }catch(e){}
}
/* the copies of games played on this computer long ago */
function tidyCaches(){
  try{
    Object.keys(localStorage).filter((k) => /^cr\.seat\.cache\./.test(k)).forEach((k) => {
      const c = JSON.parse(localStorage.getItem(k)) || {};
      if(!c.at){ c.at = Date.now(); localStorage.setItem(k, JSON.stringify(c)); }
      else if(Date.now() - c.at > CACHE_FOR) localStorage.removeItem(k);
    });
  }catch(e){}
}
function readCache(m, s){ try{ return JSON.parse(localStorage.getItem(cacheKey(m, s))); }catch(e){ return null; } }

function applyChain(){
  const c = G.chain || {};
  if((c.resetAt || 0) > (G.resetAt || 0)){
    /* the facilitator restarted the chain: from the briefing again (a
       device that had not begun has nothing to forget, and is not told) */
    const had = G.briefed || Object.keys(G.pending).length > 0;
    G.resetAt = c.resetAt || 0;
    G.ordersDoc = {}; G.sent = {};                         /* every order of the chain was erased with it */
    G.pending = {}; G.week = 0; G.step = 1; G.gate = 0; G.briefed = false; G.fast = false;
    if(closeTour) closeTour();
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
  G.pending = cache.pending || {}; G.briefed = !!cache.briefed; G.fast = !!cache.fast; G.name = cache.name || ''; G.resetAt = cache.resetAt || 0;
  G.sent = {}; G.fresh = true; G.held = null;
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
  lastLook = Date.now();
  applyChain();
  dropSeenPending();
  cacheLocal();
  unsubs.push(S.watchDoc(P.match(m), (d) => {
    if(!d){ signOut(true); return; }
    G.match = d; G.weeks = weeksOf(d); cacheLocal(); recompute();
  }, onDenied));
  unsubs.push(S.watchDoc(P.chain(m, G.chainId), (d) => {
    if(!d){ signOut(true); return; }             /* the facilitator removed the chain */
    const old = G.chain || {}, seats = (c) => [1, 2, 3, 4].map((k) => !!((c.bots || {})[k])).join();
    if(seats(d) !== seats(old) && (d.resetAt || 0) === (old.resetAt || 0)){ changeSeats(d); return; }
    G.held = null; G.chain = d; applyChain(); cacheLocal(); recompute();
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
const onDenied = (e) => { if(isDenied(e)) signOut(true); };

/* The orders of the chain are listened to only while they can change this
   screen: this seat has ordered and waits for its partners, the computer
   plays it, or the chain is finishing. While its player plays the week,
   nothing there can (an order placed never changes), and Firestore bills
   every order to every page that listens. Its own order goes first: the
   answer then holds it, and what the partners have ordered meanwhile. */
function ordersWanted(){
  if(G.mode !== 'online' || !G.sim) return false;
  if(G.sim.next.every((n) => n > G.weeks)) return false;
  const sw = seatWeek(G.sim, G.link);
  return G.bots[G.link] || sw.done || sw.waiting;
}
function syncOrders(){
  const want = ordersWanted();
  if(want && !unsubOrders){
    if(Object.keys(G.pending).length && saveState === 'ok') return;
    unsubOrders = S.watchDoc(P.orders(G.m, G.chainId), gotOrders, onDenied);
  }else if(!want && unsubOrders){
    unsubOrders(); unsubOrders = null;
    lastLook = Date.now(); lookWait = LOOK_IDLE;
  }
}
function gotOrders(d){
  d = d || {};
  const o = 'o' + (G.link + 1);
  /* what the server has taken from this seat is never taken back by an older answer */
  if(Object.keys(G.sent).some((w) => (d[o] || {})[w] === undefined)) d = Object.assign({}, d, { [o]: Object.assign({}, G.sent, d[o]) });
  G.ordersDoc = d; G.fresh = true;
  dropSeenPending();
  cacheLocal(); recompute();
}
/* A seat handed to the computer, or back to its player: the numbers depend on
   what that seat had ordered by then, and the page may not know it. The orders
   are read first, and both show together. */
async function changeSeats(d){
  G.held = d;
  let o = null;
  try{ o = await S.getDoc(P.orders(G.m, G.chainId)); }
  catch(e){ if(!isDenied(e)) setTimeout(() => { if(G.held === d) changeSeats(d); }, 3000); return; }
  if(G.held !== d || G.mode !== 'online') return;          /* changed again meanwhile, or this page left */
  G.held = null; G.chain = d; applyChain(); gotOrders(o);
}
/* A page that is not listening looks now and then all the same: the facilitator
   may have played the seat from another screen (Play), or the computer slept.
   Otherwise the player finds out on ordering: the first order of a week wins. */
async function lookAtOrders(){
  if(looking || unsubOrders || G.mode !== 'online') return;
  looking = true; lastLook = Date.now();
  try{
    const m = G.m, seat = G.seat, d = await S.getDoc(P.orders(m, G.chainId));
    if(d && !unsubOrders && G.mode === 'online' && G.m === m && G.seat === seat && JSON.stringify(d) !== JSON.stringify(G.ordersDoc)) gotOrders(d);
  }catch(e){}
  looking = false;
}
function lookIfIdle(back){
  if(G.mode !== 'online' || !G.playing || unsubOrders || document.hidden || navigator.onLine === false) return;
  const since = Date.now() - lastLook;
  if(back ? since < LOOK_BACK : since < lookWait) return;
  if(!back) lookWait = Math.min(LOOK_MAX, lookWait * 2);
  lookAtOrders();
}

/* The room, when it waits for some chains (match.waitAny): the match, which
   every page has, says up to which week it is open. While this seat waits
   for that alone, the clock is looked at now and then, in case no
   facilitator's page is there to say it. */
function syncRoom(want){
  const M = G.match || {};
  want = want && G.mode === 'online' && !!M.started && !!M.waitAny && !(M.paused && M.holdWeek && G.sim.next[G.link] > M.holdWeek);
  if(!want){ clearTimeout(roomTimer); roomTimer = null; G.clock = null; return; }
  if(roomTimer) return;
  const w = G.sim.next[G.link], m = G.m;
  roomTimer = setTimeout(async () => {
    let d = null;
    try{ d = await S.getDoc(P.clock(m)); }catch(e){}
    roomTimer = null;
    if(G.mode !== 'online' || G.m !== m) return;
    if(d) G.clock = d;
    render();
  }, (M.openTo || 0) >= w - 1 ? LOOK_ROOM : LOOK_ROOM_ALONE);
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
  /* the order, and with it this seat's hand of the room clock - only while the room waits for a
     chain (match.waitAny: nobody reads the hands otherwise; the facilitator's page sets them all
     when the room starts waiting) */
  const order = { op:'set', path:P.orders(G.m, G.chainId), merge:true, data:{ ['o' + n]: { [w]: q } } };
  const hand = G.match && G.match.waitAny ? { op:'set', path:P.clock(G.m), merge:true, data:{ done:{ [G.seat]: w } } } : null;
  const ops = [order, hand].filter(Boolean);
  try{
    if(S.BACKEND === 'local'){
      /* no security rules here: the first order of a week wins, as on Firebase */
      const srv = await S.getDoc(P.orders(G.m, G.chainId));
      const have = srv && srv['o' + n] && srv['o' + n][w];
      if(have !== undefined){ G.ordersDoc = srv; G.fresh = true; dropSeenPending(); throw { skip:true }; }
    }
    try{ await S.batch(ops); }
    catch(err){
      /* the clock refused (a chain removed, rules older than the page): the
         order still goes */
      if(!isDenied(err)) throw err;
      try{
        if(!hand) throw err;
        await S.batch(ops.filter((o) => o !== hand));
      }
      catch(err2){
        if(!isDenied(err2)) throw err2;
        /* refused: the week was already ordered from another screen */
        const srv = await S.getDoc(P.orders(G.m, G.chainId));
        if(srv && srv['o' + n] && srv['o' + n][w] !== undefined){ G.ordersDoc = srv; G.fresh = true; dropSeenPending(); throw { skip:true }; }
        throw err2;
      }
    }
    if(G.pending[w] === q){
      /* taken by the server: it stands among the chain's orders from now on, whether this page listens to them or not */
      G.sent[w] = q;
      G.ordersDoc = Object.assign({}, G.ordersDoc, { ['o' + n]: Object.assign({}, (G.ordersDoc || {})['o' + n], { [w]: q }) });
      delete G.pending[w];
    }
    cacheLocal();
    if(saveState !== 'ok'){ setSaveState('ok'); toast('Sent — you are online again'); }
  }catch(err){
    if(err && err.skip){ cacheLocal(); recompute(); }
    else if(isDenied(err) && (G.bots[G.link] || (G.held && (G.held.bots || {})[n]))){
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

/* the facilitator sees when each seat was last there (lastWrite: the last sign of life written) */
function beatNow(){
  if(G.mode !== 'online' || navigator.onLine === false || document.hidden) return;
  lastWrite = Date.now();
  S.setDoc(P.seen(G.m, G.seat), { lastSeen:lastWrite, name:G.name || null }, true).catch(() => {});
}
function startHeartbeat(){
  const tick = () => {
    if(G.sim && G.sim.next[G.link] > G.weeks) return;      /* the game is over for this seat: nobody waits for it any more */
    if(Date.now() - lastWrite >= BEAT - TICK / 2) beatNow();
    lookIfIdle();
  };
  if(!beat) document.addEventListener('visibilitychange', () => { if(!document.hidden && beat){ tick(); lookIfIdle(true); } });
  clearInterval(beat);
  beatNow();
  beat = setInterval(tick, TICK);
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

/* leaving a game in progress, or a finished one, for another card. The orders
   are on the server: nothing is lost, and the sign-in screen offers the seat
   again. */
function askSignOut(){
  const kept = Object.keys(G.pending).length;
  const mm = modal('<h2 style="margin-bottom:8px;">Leave this game?</h2><p class="muted" style="margin:0 0 16px;">'
    + (kept ? 'Your last order is not sent yet. It stays on this computer: come back here to send it.'
            : 'Your orders are saved. To come back, show your card again or type your login.')
    + '</p><div class="foot"><button type="button" data-close>Cancel</button><button class="btn-primary" type="button" id="b-leave">Sign out</button></div>');
  mm.box.querySelector('#b-leave').onclick = () => { mm.close(); signOut(); };
  mm.box.querySelector('#b-leave').focus();
}
$('g-signout').onclick = askSignOut;
/* forget: this computer has no more business with that seat (wrong seat, chain
   removed, match deleted), so the sign-in screen does not offer it.
   This tab keeps its anonymous account: it opens nothing by itself, and the
   next player to sit here claims their own seat with it. Signing out would make
   a new one each time, and Firebase allows a hundred an hour from one address -
   a whole room behind one wifi. */
function signOut(forget){
  if(forget === true){
    try{ const l = JSON.parse(localStorage.getItem(LAST)); if(l && l.code === G.seat) localStorage.removeItem(LAST); }catch(e){}
  }
  unsubs.forEach((u) => { try{ u(); }catch(e){} }); unsubs = [];
  if(unsubOrders){ try{ unsubOrders(); }catch(e){} unsubOrders = null; }
  clearInterval(beat); clearTimeout(pushTimer); clearTimeout(retryTimer); clearTimeout(roomTimer);
  sessionStorage.removeItem(SESS);
  G.mode = null; document.body.inert = true;               /* nothing more to play on this page: it is on its way out */
  const be = new URLSearchParams(location.search).get('backend');
  location.replace(location.pathname + (be ? '?backend=' + be : ''));
}

/* This device claims the seat: the security rules compare the key with the
   seat's own (its login). oldKey: the password carried by a link sent before
   the end of December 2026, for a match no admin has opened since. */
async function claim(m, code, oldKey){
  const prove = async (pass) => {
    if(S.BACKEND === 'local'){
      /* no security rules in local mode: check the key here */
      const sec = await S.getDoc(P.secret(m, code));
      if(!sec || sec.pass !== pass) throw { code:'permission-denied' };
    }
    await S.setDoc(P.claim(m, S.currentUser().uid), { seat:code, pass, at:Date.now() });
  };
  try{ await prove(seatKey(code)); }
  catch(e){ if(!oldKey || !isDenied(e)) throw e; await prove(oldKey); }
}
/* The four seats of a chain differ by one digit, the player's link: typed
   wrong, the login opens the seat of a partner. When somebody is at that seat
   on another screen (its sign of life is fresh, and this computer never played
   it), the player is asked before anything else - by a link nobody is: it
   cannot be mistyped, and a facilitator's Play takes a seat on purpose. */
const TAKEN = BEAT + 2 * TICK;
async function takenBy(m, code){
  if(readCache(m, code)) return null;
  try{
    const sn = await S.getDoc(P.seen(m, code));
    if(!sn || !sn.lastSeen || Math.abs(Date.now() - sn.lastSeen) > TAKEN) return null;
    const c = await S.getDoc(P.chain(m, chainOfSeat(code))), k = linkOfSeat(code);
    return { name:sn.name || ((c && c.players) || {})[String(k + 1)] || '', seat:normalize((c && c.params) || presetParams('bag')).names[k],
             chain:(c && c.name) || cityName(chainOfSeat(code)) };
  }catch(e){ return null; }                                /* not known: the briefing says which seat it is */
}
function askTaken(t, code){
  return new Promise((res) => {
    $('taken-title').textContent = 'The ' + t.seat + ' is already being played';
    $('taken-text').innerHTML = esc((t.name || 'Somebody') + ' is playing it on another computer, in chain ' + t.chain) + '. Is <b>' + esc(codeLabel(code))
      + '</b> the login on your card? The number at the end is your place in the chain.';
    ['login-card', 'loading-card'].forEach((id) => $(id).classList.add('hidden')); $('taken-card').classList.remove('hidden');
    $('btn-taken-back').focus();
    const end = (go) => { $('taken-card').classList.add('hidden'); res(go); };
    $('btn-taken-back').onclick = () => end(false); $('btn-taken-go').onclick = () => end(true);
  });
}
function backToLogin(){
  show('login'); $('loading-card').classList.add('hidden'); $('login-card').classList.remove('hidden');
  $('in-code').focus(); $('in-code').select();             /* ready to be typed again */
}
async function login(oldKey, byLink){
  const err = $('login-error'), code = normCode($('in-code').value);
  err.classList.add('hidden');
  if(!code){ err.textContent = 'Please type the login printed on your card.'; err.classList.remove('hidden'); $('in-code').focus(); return; }
  $('btn-login').disabled = true;
  try{
    if(!isCode(code)) throw { code:'unknown-code' };
    if(!S.currentUser()) await S.signInAnon();
    const map = await S.getDoc(P.code(code));
    if(!map) throw { code:'unknown-code' };
    await claim(map.match, code, oldKey);
    const t = byLink ? null : await takenBy(map.match, code);
    if(t && !await askTaken(t, code)){ backToLogin(); return; }
    sessionStorage.setItem(SESS, JSON.stringify({ m:map.match, s:code }));
    await enter(map.match, code);
  }catch(e){
    console.warn('not signed in', e);
    err.textContent = e && e.code === 'unknown-code' ? 'Unknown login — check your card.'
      : isDenied(e) ? 'This game is not open yet — ask your facilitator to open it on the admin page, then try again.'
      : S.explain(e);
    err.classList.remove('hidden');
    backToLogin();
  }finally{
    $('btn-login').disabled = false;
  }
}
$('btn-login').addEventListener('click', () => login());
$('in-code').addEventListener('keydown', (e) => { if(e.key === 'Enter' && !e.repeat) login(); });

/* The player shows the card to the camera instead of typing its login. The
   login typed stays on the same screen: a computer without a camera never
   sees the button, one that blocks it says so and leaves the field. */
let scanning = null;
function showScan(on){
  $('scan-box').classList.toggle('hidden', !on);
  $('scan-offer').classList.toggle('hidden', on);
  $('type-box').classList.toggle('hidden', on);
  $('again').classList.toggle('hidden', on || !$('btn-rejoin').textContent);
}
function stopScan(){                   /* at once, even while the browser still asks about the camera */
  if(!scanning) return;
  scanning.abort(); scanning = null;
  showScan(false); $('in-code').focus();
}
async function scanCard(){
  if(scanning) return;
  const err = $('login-error'), msg = $('scan-msg'), stop = scanning = new AbortController();
  err.classList.add('hidden');
  msg.textContent = 'Your browser asks whether this page may use the camera: say yes.';
  showScan(true); $('btn-scan-stop').focus();
  let read = null, trouble = null;
  try{
    read = await scan($('scan-cam'), {
      live(){ msg.textContent = 'Show the code of your card to the camera, 15 to 20 cm away.'; },
      other(){ msg.textContent = 'That is not a card of this game. Show the code printed on your card.'; },
      slow(){ msg.textContent = 'Nothing read yet: hold the card flat and closer, without glare — or cancel and type the login printed on it.'; }
    }, stop.signal);
  }catch(e){ trouble = e; console.warn('camera', e); }
  if(stop.signal.aborted) return;
  scanning = null;
  showScan(false);
  if(read){ $('in-code').value = codeLabel(read); await login(); return; }
  err.textContent = whyNot(trouble); err.classList.remove('hidden');
  $('in-code').focus();
}
$('btn-scan').addEventListener('click', scanCard);
$('btn-scan-stop').addEventListener('click', stopScan);
document.addEventListener('keydown', (e) => { if(e.key === 'Escape') stopScan(); });
window.addEventListener('pagehide', stopScan);

/* ================================================================ start */
async function start(){
  try{ localStorage.removeItem('cr.fast'); }catch(e){}       /* until the end of December 2026 Fast stayed on for whoever played next on the computer */
  const url = new URLSearchParams(location.search);
  if(url.has('solo') || window.CR_SOLO_ONLY){ startSolo(); return; }
  show('login');
  if(S.BACKEND === 'local'){
    const b = $('mode-banner');
    b.innerHTML = '<strong>Local demo mode</strong> — this site has no Firebase project yet: games exist in this browser only.';
    b.classList.remove('hidden');
  }
  cameraThere().then((yes) => { if(yes && !scanning) $('scan-offer').classList.remove('hidden'); });
  tidyCaches();
  await S.ready({ persistence:'session' });
  const urlCode = normCode(url.get('code') || ''), urlKey = (url.get('key') || '').trim().toLowerCase();
  if(urlKey){
    /* a link sent when seats had a password: take it out of the address bar */
    url.delete('key');
    history.replaceState(null, '', location.pathname + (url.toString() ? '?' + url.toString() : ''));
  }
  await S.authReady();
  let saved = null;
  try{ saved = JSON.parse(sessionStorage.getItem(SESS)); }catch(e){ saved = null; }
  if(urlCode && !(saved && saved.s === urlCode)){
    /* a seat's link: sign straight in (and in place of whoever this tab was) */
    $('in-code').value = codeLabel(urlCode);
    $('login-card').classList.add('hidden'); $('loading-card').classList.remove('hidden');
    await login(urlKey, true);
    return;
  }
  const mine = saved && S.currentUser() ? saved : null;
  /* A page reloaded (or restored, or reached by Back) goes straight on with
     its seat. Arriving by the address - typed, or Play on the home page - is
     another matter: somebody may be sitting down here with another card, so
     the sign-in screen comes first and offers this tab's seat below. */
  if(mine && (urlCode || !cameByAddress()) && await resume(mine)) return;
  if(urlCode) $('in-code').value = codeLabel(urlCode);
  offerAgain(mine && sessionStorage.getItem(SESS) ? mine : null, urlCode);
  ($('in-code').value ? $('btn-login') : $('in-code')).focus();
}
function cameByAddress(){
  const nav = performance.getEntriesByType('navigation')[0];
  return !document.wasDiscarded && !!nav && nav.type === 'navigate';
}
async function resume(s){
  $('login-card').classList.add('hidden'); $('loading-card').classList.remove('hidden');
  let ok = false;
  try{ await enter(s.m, s.s); ok = true; }
  catch(e){ console.error(e); sessionStorage.removeItem(SESS); }
  $('loading-card').classList.add('hidden'); if(!ok) $('login-card').classList.remove('hidden');
  return ok;
}
/* One line under the sign-in: the seat this tab holds, or the last one played
   on this computer today - for a tab closed by mistake. A line and not a
   button like the others: the next player to sit here has their own card. */
function offerAgain(mine, urlCode){
  let last = null;
  try{ last = JSON.parse(localStorage.getItem(LAST)); }catch(e){ last = null; }
  let who = last && last.code && last.seat && Date.now() - (last.at || 0) < LAST_FOR && (!urlCode || urlCode === last.code) ? last : null;
  if(mine && !(who && who.code === mine.s)) who = { code:mine.s, seat:codeLabel(mine.s), game:((readCache(mine.m, mine.s) || {}).match || {}).name };
  if(!who) return;
  $('btn-rejoin').textContent = 'Continue as ' + who.seat + (who.game ? ' · ' + who.game : '');
  $('btn-rejoin').addEventListener('click', async () => {
    if(mine && await resume(mine)) return;
    $('in-code').value = codeLabel(who.code); login();
  });
  $('again').classList.remove('hidden');
}
start();

/* for the tests */
window.CR = { G, state:() => ({ week:G.week, step:G.step, known:G.sim && G.sim.known, next:G.sim && G.sim.next,
  screen:['login', 'solo', 'brief', 'game', 'end'].find((s) => !$('screen-' + s).classList.contains('hidden')),
  pending:Object.keys(G.pending).length, save:saveState }) };
