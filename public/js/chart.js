/* =========================================================================
   CHAIN REACTION — line charts (player end screen, live screen, debrief)
   -------------------------------------------------------------------------
   One SVG per chart, drawn at the container's own pixel width (redrawn on
   resize, so text is never stretched), recessive grid, 2px lines, the name
   of each line written at its end, a crosshair and a tooltip on hover.
   The four links keep the same colour on every page; customer demand is
   the neutral ink, dashed. Both palettes passed the colour-blind and
   contrast checks of the dataviz method (light on white, dark on #152a4d);
   gold sits under 3:1 on white, so every line is also named in words.
   ========================================================================= */
export const LINK_COLORS = {
  light: ['#c8502e', '#e0a100', '#16a39a', '#2264c4'],
  dark:  ['#e5484d', '#d18f00', '#12a08f', '#3f88e6']
};
export const DEMAND_COLOR = { light: '#12161b', dark: '#f6f3ec' };
const THEME = {
  light: { grid:'#e8ecf0', axis:'#c6ced7', text:'#525c68', strong:'#12161b', tip:'#ffffff', tipLine:'#c6ced7',
           cross:'#9aa7b3', ring:'#ffffff', zero:'#9aa7b3' },
  dark:  { grid:'#22395f', axis:'#26406b', text:'#a9b6cc', strong:'#f6f3ec', tip:'#0e1f3c', tipLine:'#26406b',
           cross:'#a9b6cc', ring:'#152a4d', zero:'#6b7fa3' }
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
  (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const fmtN = (v) => Math.round(v).toLocaleString('fr-FR').replace(/[\u202f\u00a0 ]/g, '\u00a0');

function niceStep(span){
  const raw = span / 4;
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

/* spec: { theme:'light'|'dark', weeks, upTo, height,
           series:[{ name, label, color, values:[_, w1, w2, …], dash, width, drawIn }],
           yTitle, fmt(v), legend:true, minY:0|null, weekLabel,
           scaleFrom:[series] - the scale (and the room for the line names) of these series rather than
           of the lines shown: a chart whose lines come one by one keeps its scale from the first one }
   A series with drawIn draws itself (about a second), then its name appears - not with reduced motion,
   and only when the chart is drawn, not when it is redrawn later at another width. */
const ANIM_CSS = '@keyframes crchart-draw{to{stroke-dashoffset:0}}@keyframes crchart-show{from{opacity:0}to{opacity:1}}';
function animCss(){
  if(document.getElementById('crchart-anim')) return;
  const st = document.createElement('style'); st.id = 'crchart-anim'; st.textContent = ANIM_CSS; document.head.appendChild(st);
}
export function mountChart(el, spec){
  const th = THEME[spec.theme || 'light'];
  const born = performance.now();
  const still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if(spec.series.some((s) => s.drawIn) && !still) animCss();
  el.classList.add('crchart');
  el.style.position = 'relative';
  el.innerHTML = '';
  if(spec.legend !== false){
    const lg = document.createElement('div');
    lg.className = 'crchart-legend';
    lg.innerHTML = spec.series.map((s) => '<span><i style="background:' + s.color
      + (s.dash ? ';background:repeating-linear-gradient(90deg,' + s.color + ' 0 5px,transparent 5px 8px)' : '')
      + '"></i>' + esc(s.name) + '</span>').join('');
    el.appendChild(lg);
  }
  const box = document.createElement('div');
  box.style.position = 'relative';
  el.appendChild(box);
  const tip = document.createElement('div');
  tip.className = 'crchart-tip';
  tip.style.cssText = 'position:absolute;pointer-events:none;display:none;z-index:5;padding:8px 10px;border-radius:8px;'
    + 'font-size:13px;line-height:1.35;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.18);'
    + 'background:' + th.tip + ';border:1.5px solid ' + th.tipLine + ';color:' + th.strong;
  box.appendChild(tip);
  const f = spec.fmt || fmtN;

  function draw(){
    const W = Math.max(150, box.clientWidth || el.clientWidth || 600);      /* never wider than its card (15 small charts on the live screen) */
    const H = spec.height || 300;
    const weeks = spec.weeks, upTo = Math.min(spec.upTo == null ? weeks : spec.upTo, weeks);
    let lo = spec.minY == null ? 0 : spec.minY, hi = 1;
    const scaleSet = spec.scaleFrom || spec.series;
    scaleSet.forEach((s) => { for(let w = 1; w <= upTo; w++){ const v = s.values[w];
      if(v == null) continue; hi = Math.max(hi, v); if(spec.minY == null) lo = Math.min(lo, v); } });
    const step = niceStep(hi - lo);
    hi = Math.ceil(hi / step) * step; lo = Math.floor(lo / step) * step;
    if(hi === lo) hi = lo + step;
    /* room on the left for the widest tick, on the right for the longest line name */
    let wide = 3;
    for(let v = lo; v <= hi + 1e-9; v += step) wide = Math.max(wide, String(f(v, hi)).length);   /* f(v, top of the scale): one unit for every tick */
    const longest = Math.max(4, ...scaleSet.map((s) => String(s.label || s.name).length));
    const padL = 14 + Math.round(wide * 7), padR = spec.endLabels === false ? 14 : Math.min(170, 26 + Math.round(longest * 7.4)), padT = 12, padB = 26;
    const X = (w) => padL + (weeks <= 1 ? 0 : (w - 1) / (weeks - 1)) * (W - padL - padR);
    const Y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
    let g = '';
    for(let v = lo; v <= hi + 1e-9; v += step){
      const y = Y(v).toFixed(1);
      g += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" stroke="'
        + (Math.abs(v) < 1e-9 && lo < 0 ? th.zero : th.grid) + '" stroke-width="1"/>'
        + '<text x="' + (padL - 8) + '" y="' + (Number(y) + 4) + '" fill="' + th.text + '" font-size="12" text-anchor="end">'
        + esc(f(v, hi)) + '</text>';
    }
    /* a week number every 1, 2, 4... weeks - and fewer on a narrow chart, so that they never run into each other */
    const LADDER = [1, 2, 4, 5, 8, 10, 12, 20, 30];
    let ei = LADDER.indexOf(weeks <= 14 ? 1 : weeks <= 30 ? 2 : weeks <= 48 ? 4 : 5);
    const perWeek = (W - padL - padR) / Math.max(1, weeks - 1);
    while(ei < LADDER.length - 1 && LADDER[ei] * perWeek < 22) ei++;
    const every = LADDER[ei];
    for(let w = 1; w <= weeks; w++){
      if(w !== 1 && w % every !== 0) continue;
      g += '<text x="' + X(w).toFixed(1) + '" y="' + (H - 7) + '" fill="' + (w <= upTo ? th.text : th.axis)
        + '" font-size="12" text-anchor="middle">' + w + '</text>';
    }
    if(spec.weekLabel) g += '<text x="' + (W - padR) + '" y="' + (H - 7) + '" fill="' + th.text + '" font-size="11" text-anchor="start" dx="6">'
      + esc(spec.weekLabel) + '</text>';
    const ends = [];
    spec.series.forEach((s) => {
      const pts = [];
      for(let w = 1; w <= upTo; w++){ const v = s.values[w]; if(v != null) pts.push([X(w), Y(v), w, v]); }
      if(!pts.length) return;
      const anim = s.drawIn && !still && performance.now() - born < 700;
      if(anim) g += '<path fill="none" stroke="' + s.color + '" stroke-width="' + (s.width || 2) + '" stroke-linejoin="round" stroke-linecap="round" '
        + 'pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" style="animation:crchart-draw 1.1s cubic-bezier(.4,0,.2,1) forwards" d="M'
        + pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L') + '"/>';
      else g += '<polyline fill="none" stroke="' + s.color + '" stroke-width="' + (s.width || 2) + '" stroke-linejoin="round" '
        + 'stroke-linecap="round"' + (s.dash ? ' stroke-dasharray="6 4"' : '') + ' points="'
        + pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '"/>';
      const last = pts[pts.length - 1];
      ends.push({ y:last[1], x:last[0], s, v:last[3], anim });
    });
    /* the names at the line ends, nudged apart so they never overlap */
    if(spec.endLabels !== false){
      ends.sort((a, b) => a.y - b.y);
      const gap = 15;
      for(let i = 1; i < ends.length; i++) if(ends[i].y - ends[i - 1].y < gap) ends[i].y = ends[i - 1].y + gap;
      const over = ends.length ? ends[ends.length - 1].y - (H - padB) : 0;
      if(over > 0) ends.forEach((e) => { e.y -= over; });
      ends.forEach((e) => {
        g += (e.anim ? '<g style="opacity:0;animation:crchart-show .3s ease 1s forwards">' : '')
          + '<line x1="' + (e.x + 4) + '" x2="' + (e.x + 14) + '" y1="' + e.y.toFixed(1) + '" y2="' + e.y.toFixed(1)
          + '" stroke="' + e.s.color + '" stroke-width="3" stroke-linecap="round"/>'
          + '<text x="' + (e.x + 18) + '" y="' + (e.y + 4).toFixed(1) + '" fill="' + th.strong + '" font-size="12.5" font-weight="700">'
          + esc(e.s.label || e.s.name) + '</text>' + (e.anim ? '</g>' : '');
      });
    }
    g += '<line class="cx" x1="0" x2="0" y1="' + padT + '" y2="' + (H - padB) + '" stroke="' + th.cross
      + '" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/><g class="dots"></g>'
      + '<rect class="hit" x="' + padL + '" y="0" width="' + (W - padL - padR) + '" height="' + H + '" fill="transparent"/>';
    const old = box.querySelector('svg'); if(old) old.remove();
    box.insertAdjacentHTML('afterbegin', '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H
      + '" role="img" aria-label="' + esc(spec.title || 'chart') + '" style="display:block;font-family:system-ui,-apple-system,Segoe UI,sans-serif">' + g + '</svg>');
    const svg = box.querySelector('svg'), hit = svg.querySelector('.hit'), cx = svg.querySelector('.cx'), dots = svg.querySelector('.dots');
    const hide = () => { cx.setAttribute('visibility', 'hidden'); dots.innerHTML = ''; tip.style.display = 'none'; };
    hit.addEventListener('mouseleave', hide);
    hit.addEventListener('mousemove', (ev) => {
      const r = svg.getBoundingClientRect();
      const x = ev.clientX - r.left;
      let w = Math.round(1 + (x - padL) / (W - padL - padR) * (weeks - 1));
      w = Math.max(1, Math.min(upTo, w));
      if(upTo < 1){ hide(); return; }
      cx.setAttribute('x1', X(w)); cx.setAttribute('x2', X(w)); cx.setAttribute('visibility', 'visible');
      let d = '', rows = '';
      spec.series.forEach((s) => {
        const v = s.values[w]; if(v == null) return;
        d += '<circle cx="' + X(w) + '" cy="' + Y(v) + '" r="4.5" fill="' + s.color + '" stroke="' + th.ring + '" stroke-width="2"/>';
        rows += '<div style="display:flex;gap:8px;align-items:center;justify-content:space-between"><span style="display:flex;gap:6px;align-items:center">'
          + '<i style="width:10px;height:10px;border-radius:2px;background:' + s.color + ';display:inline-block"></i>' + esc(s.name)
          + '</span><b style="font-variant-numeric:tabular-nums">' + esc(f(v)) + '</b></div>';
      });
      dots.innerHTML = d;
      tip.innerHTML = '<div style="font-weight:800;margin-bottom:4px">' + esc(spec.weekWord || 'Week') + ' ' + w + '</div>' + rows;
      tip.style.display = 'block';
      const left = X(w) + 14, tw = tip.offsetWidth;
      tip.style.left = (left + tw > W ? X(w) - tw - 14 : left) + 'px';
      tip.style.top = Math.max(0, Math.min(H - tip.offsetHeight, (ev.clientY - r.top) - tip.offsetHeight / 2)) + 'px';
    });
  }
  draw();
  let ro = null;
  if(window.ResizeObserver){ ro = new ResizeObserver(() => draw()); ro.observe(box); }
  return { redraw:draw, destroy(){ if(ro) ro.disconnect(); el.innerHTML = ''; } };
}

/* the legend style, once per page */
export const CHART_CSS = '.crchart-legend{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13px;margin:0 0 8px;}'
  + '.crchart-legend span{display:inline-flex;align-items:center;gap:6px;font-weight:600;}'
  + '.crchart-legend i{display:inline-block;width:16px;height:4px;border-radius:2px;}';
