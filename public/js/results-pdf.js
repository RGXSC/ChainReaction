/* =========================================================================
   CHAIN REACTION — the results for the players, as a PDF (debrief, button
   "PDF for the players"). Few words, the figures of the debrief:
     page 1   the bill of every chain, how much the orders swung from the
              customers up to the maker, what changes the bill;
     then     one page per chain: what each link ordered, stock and backlog,
              the biggest order and the bill of each link.
   A4 landscape, vector only (lines, bars, text) with jsPDF's Helvetica:
   pdfText() keeps every string inside its character set.
   resultsData() works on the chains of room.js roomInfo(); drawResults()
   takes the jsPDF constructor (window.jspdf.jsPDF in the page, the node
   build in tests) and returns the document.
   ========================================================================= */
import { LINKS, money } from './engine.js';
import { LINK_COLORS, DEMAND_COLOR } from './chart.js';
import { levers, splitRef } from './levers.js';

/* ---------- what goes in it ---------- */
const mean = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;

export function resultsData(I, M, W, now){
  const list = I.filter((x) => x.closed > 0);
  const all = list.length > 0 && list.every((x) => x.finished);
  /* all finished: by total; otherwise by cost per week played (as the console's Results) */
  const rate = (x) => x.st.total / Math.max(1, x.closed);
  list.sort((a, b) => all ? a.st.total - b.st.total : rate(a) - rate(b));
  const p0 = list.length ? list[0].p : null;
  const sameP = list.every((x) => JSON.stringify(x.p) === JSON.stringify(p0));
  const sameProduct = list.every((x) => x.p.product === (p0 && p0.product));
  /* the levers, once per set of parameters and weeks */
  const memo = new Map();
  const lev = (x) => { const k = JSON.stringify([x.p, x.closed]); if(!memo.has(k)) memo.set(k, levers(x.p, x.closed)); return memo.get(k); };
  const leverRows = list.length ? lev(list[0]).list.map((l, i) => ({ short:l.short,
    pct:mean(list.map((x) => { const L = lev(x); return L.base > 0 ? (L.list[i].cost - L.base) / L.base : 0; })) })) : [];
  /* chains of different products are not compared: one group per product, ranked inside it,
     the product of the best chain first */
  const groups = [];
  list.forEach((x) => { let g = groups.find((y) => y.product === x.p.product); if(!g) groups.push(g = { product:x.p.product, label:x.p.label, list:[] }); g.list.push(x); });
  const chains = [].concat(...groups.map((g) => g.list.map((x, i) => {
    const pl = x.c.data.players || {};
    return { name:x.c.data.name, rank:i + 1, of:g.list.length, group:g.product, p:x.p, closed:x.closed, finished:x.finished, total:x.st.total,
      demand:x.sim.demand, demandMax:x.st.demandMax,
      links:[0, 1, 2, 3].map((k) => { const l = x.st.links[k], s = x.sim.links[k];
        return { name:x.p.names[k], short:x.p.short[k], player:x.bots[k] ? 'computer' : (pl[String(k + 1)] || ''), bot:!!x.bots[k],
          cost:l.cost, hold:l.hold, back:l.back, lost:l.lost, maxOrder:l.maxOrder, amp:l.amplification,
          order:s.order, net:s.stock.map((v, w) => v - s.back[w]) }; }) };
  })));
  /* two yardsticks beside the chains, when they all played the same game to the end */
  const refs = all && sameP && p0 ? [
    { name:'Typical players', links:splitRef(p0, W, 'typical') },
    { name:'Calm players', links:splitRef(p0, W, 'calm') }
  ].map((r) => Object.assign(r, { total:r.links.reduce((s, v) => s + v, 0) })) : [];
  const swing = [0, 1, 2, 3].map((k) => mean(list.map((x) => x.st.links[k].amplification).filter((v) => v != null)));
  return { name:M.name || '', weeks:W, all, sameProduct, p:p0, chains, groups:groups.map((g) => ({ product:g.product, label:g.label })), refs, swing, leverRows,
    date:(now || new Date()).toLocaleDateString('en-GB', { day:'numeric', month:'long', year:'numeric' }) };
}

/* the file the browser saves: letters, digits, spaces and . _ - only */
export function resultsFile(R){
  const n = String(R.name || 'match').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'match';
  return 'Chain Reaction results - ' + n + '.pdf';
}

/* ---------- Helvetica's characters (WinAnsi) ---------- */
const WIN = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const enc = (ch) => { const c = ch.codePointAt(0); return (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN.has(ch); };
const MAP = { '\u2212':'–', '\u202f':'\u00a0', '\u2009':' ', '\u2192':'>', 'ł':'l', 'Ł':'L', 'đ':'d', 'Đ':'D', 'ı':'i', 'ħ':'h', 'ŋ':'n' };
export function pdfText(s){
  let out = '';
  for(const ch of String(s == null ? '' : s)){
    if(enc(ch)){ out += ch; continue; }
    if(MAP[ch]){ out += MAP[ch]; continue; }
    const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    out += base && [...base].every(enc) ? base : '?';
  }
  return out;
}
/* a first name Helvetica cannot write (another script) is left out rather than printed as "???" */
const nameOk = (s) => { const t = pdfText(s); return t && (t.match(/\?/g) || []).length <= t.length / 3 ? t : ''; };

/* ---------- drawing ---------- */
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const tint = (c, a) => c.map((v) => Math.round(v + (255 - v) * a));
const C = { navy:hex('#0e1f3c'), gold:hex('#b8860b'), ink:hex('#12161b'), soft:hex('#5b6573'), faint:hex('#8a94a1'),
            line:hex('#d5dbe2'), grid:hex('#e9edf1'), good:hex('#1d7a46'), bad:hex('#b42318'), panel:hex('#f4f6f8') };
const LINKC = LINK_COLORS.light.map(hex), DEM = hex(DEMAND_COLOR.light);
const PW = 297, PH = 210, ML = 14, MR = 14, XR = PW - MR;
const NB = '\u00a0';
const fmtN = (v) => Math.round(v).toLocaleString('fr-FR').replace(/[\u202f\u00a0 ]/g, NB);
const xTimes = (v) => v == null ? '—' : '×' + NB + v.toFixed(1);
const pct = (v) => { const d = Math.round(v * 100); return d === 0 ? '0%' : (d < 0 ? '–' : '+') + Math.abs(d) + '%'; };

function font(doc, size, bold){ doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); }
function txt(doc, s, x, y, o){
  o = o || {};
  font(doc, o.size || 10, o.bold);
  doc.setTextColor(...(o.color || C.ink));
  doc.text(pdfText(s), x, y, Object.assign({ align:o.align || 'left' }, o.space ? { charSpace:o.space } : {}));
}
const wOf = (doc, s, size, bold) => { font(doc, size, bold); return doc.getTextWidth(pdfText(s)); };
/* a text shortened with "…" to fit a width */
function fit(doc, s, w, size, bold){
  let t = pdfText(s);
  if(wOf(doc, t, size, bold) <= w) return t;
  while(t.length > 1 && wOf(doc, t + '…', size, bold) > w) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}
const label = (doc, s, x, y) => txt(doc, String(s).toUpperCase(), x, y, { size:7.5, bold:true, color:C.soft, space:0.3 });
function box(doc, x, y, w, h, color){ if(w <= 0 || h <= 0) return; doc.setFillColor(...color); doc.rect(x, y, w, h, 'F'); }
function sample(doc, x, y, color, dash){       /* a short stroke: the key of a line */
  doc.setDrawColor(...color); doc.setLineWidth(dash ? 0.5 : 0.9); doc.setLineCap(dash ? 'butt' : 'round');
  doc.setLineDashPattern(dash ? [1.3, 0.9] : [], 0); doc.line(x, y, x + 6, y); doc.setLineDashPattern([], 0);
}
/* a bar split in parts, a hair of white between them */
function parts(doc, x, y, w, h, vals, colors, max){
  let cx = x;
  vals.forEach((v, i) => { const pw = max > 0 ? v / max * w : 0; if(pw <= 0) return;
    box(doc, cx, y, Math.max(0.2, pw - (i < vals.length - 1 ? 0.35 : 0)), h, colors[i]); cx += pw; });
}

function frame(doc, R, page, pages){
  txt(doc, 'CHAIN REACTION', ML, 12, { size:8, bold:true, color:C.gold, space:0.7 });
  if(R.name) txt(doc, fit(doc, R.name, 150, 8.5), XR, 12, { size:8.5, color:C.soft, align:'right' });
  doc.setDrawColor(...C.line); doc.setLineWidth(0.2); doc.line(ML, PH - 11.5, XR, PH - 11.5);
  txt(doc, 'Chain Reaction · results · ' + R.date, ML, PH - 7, { size:7, color:C.faint });
  txt(doc, page + ' / ' + pages, XR, PH - 7, { size:7, color:C.faint, align:'right' });
}

function niceStep(span){
  const raw = span / 4, p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9)))), m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}
/* a line chart: weeks across, the series' values up; a missing week breaks a line */
function plot(doc, x, y, w, h, series, o){
  const weeks = o.weeks, upTo = Math.min(o.upTo, weeks);
  let lo = o.free ? Infinity : 0, hi = o.free ? -Infinity : 1;
  series.forEach((s) => { for(let v, k = 1; k <= upTo; k++){ v = s.values[k]; if(v == null) continue; hi = Math.max(hi, v); lo = Math.min(lo, v); } });
  if(!isFinite(lo)){ lo = 0; hi = 1; }
  if(o.free){ lo = Math.min(lo, 0); hi = Math.max(hi, 1); }
  const step = niceStep(hi - lo);
  hi = Math.ceil(hi / step) * step; lo = Math.floor(lo / step) * step; if(hi === lo) hi = lo + step;
  let wide = 0;
  for(let v = lo; v <= hi + 1e-9; v += step) wide = Math.max(wide, wOf(doc, fmtN(v), 6.5));
  const x0 = x + wide + 2, x1 = x + w, y0 = y, y1 = y + h - 5;
  const X = (k) => x0 + (weeks <= 1 ? 0 : (k - 1) / (weeks - 1)) * (x1 - x0), Y = (v) => y1 - (v - lo) / (hi - lo) * (y1 - y0);
  for(let v = lo; v <= hi + 1e-9; v += step){
    const zero = Math.abs(v) < 1e-9 && lo < 0;
    doc.setDrawColor(...(zero ? C.faint : C.grid)); doc.setLineWidth(zero ? 0.3 : 0.15); doc.line(x0, Y(v), x1, Y(v));
    txt(doc, fmtN(v), x0 - 1.6, Y(v) + 1.1, { size:6.5, color:C.soft, align:'right' });
  }
  let every = weeks <= 14 ? 1 : weeks <= 30 ? 2 : 4;
  while(every * (x1 - x0) / Math.max(1, weeks - 1) < 6.5) every *= 2;
  for(let k = 1; k <= weeks; k++) if(k === 1 || k % every === 0)
    txt(doc, String(k), X(k), y1 + 3.6, { size:6.5, color:k <= upTo ? C.soft : C.line, align:'center' });
  doc.setLineJoin('round');
  series.forEach((s) => {
    doc.setDrawColor(...s.color); doc.setLineWidth(s.width || 0.55); doc.setLineCap(s.dash ? 'butt' : 'round');
    doc.setLineDashPattern(s.dash ? [1.3, 0.9] : [], 0);
    let run = [];
    const flush = () => { if(run.length > 1) doc.lines(run.slice(1).map((pt, i) => [pt[0] - run[i][0], pt[1] - run[i][1]]), run[0][0], run[0][1], [1, 1], 'S', false);
      else if(run.length === 1){ doc.setFillColor(...s.color); doc.circle(run[0][0], run[0][1], 0.45, 'F'); } run = []; };
    for(let k = 1; k <= upTo; k++){ const v = s.values[k]; if(v == null){ flush(); continue; } run.push([X(k), Y(v)]); }
    flush();
    doc.setLineDashPattern([], 0);
  });
}

/* ---------- page 1: the match ---------- */
function pageMatch(doc, R){
  const n = R.chains.length, P0 = R.p;
  txt(doc, 'Results', ML, 31, { size:30, bold:true, color:C.navy });
  txt(doc, n + (n > 1 ? ' chains' : ' chain') + ' · ' + R.weeks + ' weeks' + (R.sameProduct ? ' · ' + P0.label : '') + '.  The lower the cost, the better.',
    ML, 39.5, { size:10.5, color:C.soft });

  /* the bill, chain by chain */
  const L0 = ML, L1 = 176;
  label(doc, R.all ? 'The bill, chain by chain' : 'The bill so far, chain by chain', L0, 53);
  /* one group per product (the bars of a group on its own scale), and the two yardsticks */
  const rows = [], multi = R.groups.length > 1;
  R.groups.forEach((g) => {
    const cs = R.chains.filter((c) => c.group === g.product);
    const gmax = Math.max(1, ...cs.map((c) => c.total), ...R.refs.map((r) => r.total));
    if(multi) rows.push({ header:true, name:g.label });
    cs.forEach((c) => rows.push({ name:'Chain ' + c.name, sub:c.finished ? '' : 'week ' + c.closed + ' of ' + R.weeks, links:c.links.map((l) => l.cost),
      total:c.total, p:c.p, rank:c.rank, max:gmax }));
  });
  R.refs.forEach((r) => rows.push({ name:r.name, ref:true, links:r.links, total:r.total, p:P0, max:Math.max(1, ...R.chains.map((c) => c.total), ...R.refs.map((x) => x.total)) }));
  const units = rows.reduce((s, r) => s + (r.header ? 0.75 : 1), 0);
  const rh = Math.max(6.2, Math.min(10.5, 112 / Math.max(1, units)));
  const under = rh >= 8;              /* the week of a chain still playing: under its name, or beside it */
  const nameW = Math.min(56, Math.max(...rows.filter((r) => !r.header).map((r) => wOf(doc, r.name, 10, true) + (r.sub && !under ? 2 + wOf(doc, r.sub, 6.8) : 0))) + 1);
  const bx = L0 + 7 + nameW + 3, bw = L1 - 24 - bx;
  let y = 58;
  rows.forEach((r) => {
    if(r.header){ txt(doc, r.name, L0 + 7, y + rh * 0.75 - 1.6, { size:8, bold:true, color:C.navy }); y += rh * 0.75; return; }
    const mid = y + rh / 2;
    if(r.ref){ doc.setDrawColor(...C.line); doc.setLineWidth(0.2); doc.setLineDashPattern([0.8, 0.8], 0); doc.line(L0, y - 0.6, L1, y - 0.6); doc.setLineDashPattern([], 0); }
    if(!r.ref) txt(doc, String(r.rank), L0, mid + 1.6, { size:11, bold:true, color:r.rank === 1 ? C.gold : C.navy });
    const nm = fit(doc, r.name, nameW - (r.sub && !under ? 2 + wOf(doc, r.sub, 6.8) : 0), 10, !r.ref);
    txt(doc, nm, L0 + 7, mid + (r.sub && under ? 0.2 : 1.5), { size:10, bold:!r.ref, color:r.ref ? C.soft : C.ink });
    if(r.sub) txt(doc, r.sub, under ? L0 + 7 : L0 + 7 + wOf(doc, nm, 10, true) + 2, under ? mid + 3.6 : mid + 1.4, { size:6.8, color:C.soft });
    const bh = Math.min(5.2, rh - 2.2);
    parts(doc, bx, mid - bh / 2, bw, bh, r.links, r.ref ? LINKC.map((c) => tint(c, 0.55)) : LINKC, r.max);
    txt(doc, money(r.total, r.p), L1, mid + 1.5, { size:10, bold:!r.ref, color:r.ref ? C.soft : C.ink, align:'right' });
    y += rh;
  });
  /* the key of the bars */
  y += 4;
  let lx = bx;
  const names = R.sameProduct ? P0.names : ['Maker', 'Central', 'Regional', 'Store'];
  names.forEach((nm, k) => { box(doc, lx, y - 2.4, 3, 3, LINKC[k]); txt(doc, nm, lx + 4.2, y, { size:7.5, color:C.soft }); lx += 6.5 + wOf(doc, nm, 7.5); });
  if(R.refs.length) txt(doc, 'Typical and calm players: the computer, on the same game.', bx, y + 5.5, { size:7, color:C.faint });
  if(multi) txt(doc, 'One product, one ranking: chains of different products are not compared.', bx, y + 5.5, { size:7, color:C.faint });

  /* how much the orders swung, from the customers up to the maker */
  const Rx = 190;
  label(doc, 'How much the orders swung', Rx, 53);
  txt(doc, 'compared with what the ' + (R.sameProduct ? P0.customer.toLowerCase() : 'customers') + ' bought' + (n > 1 ? ' · average of the chains' : ''),
    Rx, 58, { size:7.5, color:C.soft });
  const sw = [{ name:R.sameProduct ? P0.customer : 'Customers', v:1, color:DEM }]
    .concat([3, 2, 1, 0].map((k) => ({ name:R.sameProduct ? P0.names[k] : ['Maker', 'Central', 'Regional', 'Store'][k], v:R.swing[k], color:LINKC[k] })));
  const smax = Math.max(2, ...sw.map((s) => s.v || 0)), sx = Rx + 34, sbw = XR - 14 - sx;
  y = 64;
  sw.forEach((s) => {
    txt(doc, fit(doc, s.name, 32, 9), Rx, y + 3.3, { size:9, color:C.ink });
    if(s.v != null) box(doc, sx, y, Math.max(0.6, s.v / smax * sbw), 4.4, s.color);
    txt(doc, xTimes(s.v), XR, y + 3.4, { size:9.5, bold:true, align:'right' });
    y += 8.2;
  });

  /* what changes the bill */
  y += 6;
  label(doc, 'What changes the bill', Rx, y);
  txt(doc, 'the same ' + (n > 1 ? 'games' : 'game') + ', replayed by the computer, one change at a time', Rx, y + 5, { size:7.5, color:C.soft });
  y += 12;
  R.leverRows.forEach((l, i) => {
    const last = i === R.leverRows.length - 1;
    if(last){ doc.setDrawColor(...C.line); doc.setLineWidth(0.2); doc.line(Rx, y - 3.6, XR, y - 3.6); }
    txt(doc, l.short, Rx, y + 1.2, { size:9, bold:last, color:C.ink });
    txt(doc, pct(l.pct), XR, y + 1.4, { size:11, bold:true, color:l.pct <= 0 ? C.good : C.bad, align:'right' });
    y += 8;
  });
}

/* ---------- one page per chain ---------- */
function pageChain(doc, R, c){
  const p = c.p;
  txt(doc, 'Chain ' + c.name, ML, 30, { size:24, bold:true, color:C.navy });
  txt(doc, p.label + ' · ' + (c.finished ? R.weeks + ' weeks' : 'week ' + c.closed + ' of ' + R.weeks) + (c.of > 1 ? ' · rank ' + c.rank + ' of ' + c.of : ''),
    ML, 37.5, { size:10, color:C.soft });
  txt(doc, 'TOTAL COST', XR, 22.5, { size:7.5, bold:true, color:C.soft, align:'right' });
  txt(doc, money(c.total, p), XR, 32, { size:22, bold:true, align:'right' });

  /* what each link ordered: the customers, then the links from the shop up to the maker */
  const order = [3, 2, 1, 0];
  const S1 = [{ name:p.customer, color:DEM, dash:true, width:0.5, values:c.demand }]
    .concat(order.map((k) => ({ name:p.short[k], color:LINKC[k], values:c.links[k].order })));
  label(doc, 'What each link ordered, week by week', ML, 48);
  let lx = ML;
  S1.forEach((s) => { sample(doc, lx, 52, s.color, s.dash); txt(doc, s.name, lx + 7.5, 53.1, { size:7.5, color:C.ink }); lx += 12 + wOf(doc, s.name, 7.5); });
  plot(doc, ML, 57, 186, 77, S1, { weeks:R.weeks, upTo:c.closed });

  /* stock and backlog */
  label(doc, 'Stock (above 0) and backlog (below 0)', ML, 145);
  plot(doc, ML, 149, 186, 46, order.map((k) => ({ name:p.short[k], color:LINKC[k], values:c.links[k].net })), { weeks:R.weeks, upTo:c.closed, free:true });

  /* the biggest order of each link: the wave in five numbers */
  const Rx = 214;
  box(doc, Rx - 5, 42.5, XR - Rx + 5 + 2, 153, C.panel);
  label(doc, 'Biggest order', Rx, 48);
  txt(doc, 'swing', XR, 48, { size:6.8, color:C.faint, align:'right' });
  let y = 53;
  const big = [{ name:p.customer, who:'', v:c.demandMax, amp:1, color:DEM, dash:true }]
    .concat(order.map((k) => { const l = c.links[k]; return { name:p.names[k], who:l.bot ? 'computer' : nameOk(l.player), v:l.maxOrder, amp:l.amp, color:LINKC[k] }; }));
  big.forEach((b) => {
    sample(doc, Rx, y + 2.1, b.color, b.dash);
    txt(doc, fit(doc, b.name, 30, 8.5, true), Rx + 8, y + 2.9, { size:8.5, bold:true });
    if(b.who) txt(doc, fit(doc, b.who, 30, 6.8), Rx + 8, y + 6.1, { size:6.8, color:C.soft });
    txt(doc, fmtN(b.v), XR - 14, y + 3.4, { size:11, bold:true, align:'right' });
    txt(doc, xTimes(b.amp), XR, y + 3.2, { size:7.5, color:C.soft, align:'right' });
    y += 9;
  });

  /* the bill, link by link: stock, and backlog (and sales lost) */
  y += 6;
  label(doc, 'The bill, link by link', Rx, y);
  y += 4.5;
  const lmax = Math.max(1, ...c.links.map((l) => l.cost)), bw = XR - Rx;
  order.forEach((k) => {
    const l = c.links[k];
    txt(doc, fit(doc, p.names[k], 40, 8.5, true), Rx, y + 2.6, { size:8.5, bold:true });
    txt(doc, money(l.cost, p), XR, y + 2.6, { size:9, bold:true, align:'right' });
    parts(doc, Rx, y + 4, bw, 3.4, [l.hold, l.back], [LINKC[k], tint(LINKC[k], 0.6)], lmax);
    y += 10.5;
  });
  box(doc, Rx, y - 1.3, 2.8, 2.8, C.soft); txt(doc, 'stock', Rx + 4, y + 1.1, { size:7, color:C.soft });
  box(doc, Rx + 14, y - 1.3, 2.8, 2.8, tint(C.soft, 0.6));
  txt(doc, p.lostSales ? 'backlog and sales lost' : 'backlog', Rx + 18, y + 1.1, { size:7, color:C.soft });
}

export function drawResults(jsPDF, R){
  const doc = new jsPDF({ orientation:'landscape', unit:'mm', format:'a4', compress:true });
  doc.setProperties({ title:pdfText('Chain Reaction - results' + (R.name ? ' - ' + R.name : '')), subject:'Results of the match', creator:'Chain Reaction' });
  const pages = 1 + R.chains.length;
  pageMatch(doc, R); frame(doc, R, 1, pages);
  R.chains.forEach((c, i) => { doc.addPage(); pageChain(doc, R, c); frame(doc, R, i + 2, pages); });
  return doc;
}
