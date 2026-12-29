/* =========================================================================
   CHAIN REACTION — the QR code of a seat card (drawn as on Sold Out's cards)
   -------------------------------------------------------------------------
   Holds the seat's login and nothing else (LIMA-3): the smallest code there
   is (version 1, 21 x 21 modules) with the strongest correction (level H),
   so its squares are large enough for a laptop's camera, card held by hand.
   It carries no address on purpose: scanned with a phone it opens nothing -
   the player would find themselves playing on the phone instead of the PC.
   Alphanumeric mode: 0-9 A-Z space $%*+-./: and ten characters at most.
   ========================================================================= */
const SET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const N = 21, DATA = 9, ECC = 17;

function mul(x, y){
  let z = 0;
  for(let i = 7; i >= 0; i--){ z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; }
  return z;
}
function correction(data){
  const div = new Array(ECC).fill(0); div[ECC - 1] = 1;
  for(let i = 0, root = 1; i < ECC; i++, root = mul(root, 2))
    for(let j = 0; j < ECC; j++){ div[j] = mul(div[j], root); if(j + 1 < ECC) div[j] ^= div[j + 1]; }
  const out = new Array(ECC).fill(0);
  data.forEach((b) => { const f = b ^ out.shift(); out.push(0); div.forEach((c, i) => { out[i] ^= mul(c, f); }); });
  return out;
}
/* how hard a finished symbol is to read: the standard's four penalties */
function penalty(m){
  const lines = m.map((r) => r.map((b) => b ? '1' : '0').join('')); let p = 0, dark = 0;
  for(let x = 0; x < N; x++) lines.push(m.map((r) => r[x] ? '1' : '0').join(''));
  lines.forEach((s) => {
    (s.match(/0{5,}|1{5,}/g) || []).forEach((r) => { p += r.length - 2; });
    p += 40 * ((s.match(/(?=10111010000)/g) || []).length + (s.match(/(?=00001011101)/g) || []).length);
  });
  for(let y = 0; y < N - 1; y++) for(let x = 0; x < N - 1; x++)
    if(m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
  m.forEach((r) => r.forEach((b) => { if(b) dark++; }));
  return p + 10 * Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N));
}
const MASK = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
  (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0
];

/* the 21 rows of modules, true = dark; null when the text cannot be held */
export function qrMatrix(text){
  const v = Array.from(String(text || '').toUpperCase(), (c) => SET.indexOf(c));
  if(!v.length || v.length > 10 || v.indexOf(-1) >= 0) return null;
  const bits = [], push = (val, len) => { for(let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(2, 4); push(v.length, 9);
  for(let i = 0; i < v.length; i += 2) if(i + 1 < v.length) push(v[i] * 45 + v[i + 1], 11); else push(v[i], 6);
  push(0, Math.min(4, DATA * 8 - bits.length));
  while(bits.length % 8) bits.push(0);
  const data = [];
  for(let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for(let pad = 0xEC; data.length < DATA; pad ^= 0xEC ^ 0x11) data.push(pad);
  const all = data.concat(correction(data));

  const m = Array.from({ length:N }, () => new Array(N).fill(false)), fixed = Array.from({ length:N }, () => new Array(N).fill(false));
  const set = (x, y, dark) => { m[y][x] = dark; fixed[y][x] = true; };
  for(let i = 0; i < N; i++){ set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  [[3, 3], [N - 4, 3], [3, N - 4]].forEach(([cx, cy]) => {
    for(let dy = -4; dy <= 4; dy++) for(let dx = -4; dx <= 4; dx++){
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if(x >= 0 && x < N && y >= 0 && y < N) set(x, y, d !== 2 && d !== 4);
    }
  });
  /* the fifteen format bits (level H, the mask), written twice */
  const format = (mask) => {
    const f = (2 << 3) | mask; let rem = f;
    for(let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const b = ((f << 10) | rem) ^ 0x5412, bit = (i) => ((b >>> i) & 1) === 1;
    for(let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for(let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for(let i = 0; i < 8; i++) set(N - 1 - i, 8, bit(i));
    for(let i = 8; i < 15; i++) set(8, N - 15 + i, bit(i));
    set(8, N - 8, true);
  };
  format(0);                         /* reserves their place before the data is laid */
  for(let right = N - 1, k = 0; right >= 1; right -= 2){
    if(right === 6) right = 5;
    for(let vert = 0; vert < N; vert++) for(let j = 0; j < 2; j++){
      const x = right - j, y = ((right + 1) & 2) === 0 ? N - 1 - vert : vert;
      if(!fixed[y][x] && k < all.length * 8){ m[y][x] = ((all[k >>> 3] >>> (7 - (k & 7))) & 1) === 1; k++; }
    }
  }
  const apply = (i) => { for(let y = 0; y < N; y++) for(let x = 0; x < N; x++) if(!fixed[y][x] && MASK[i](x, y)) m[y][x] = !m[y][x]; };
  let pick = 0, low = Infinity;
  for(let i = 0; i < 8; i++){ apply(i); format(i); const p = penalty(m); if(p < low){ low = p; pick = i; } apply(i); }
  apply(pick); format(pick);
  return m;
}

/* The dark modules as one outline with its corners rounded. The edge of each
   dark area is followed all the way round, so modules that touch make a single
   shape: drawn one by one they would leave hairlines between them on paper.
   The three large squares are drawn apart, a little rounder.
   How round was measured, not chosen by eye: with these radii the webcams (640
   and 1280 pixels, sharp or a little out of focus, card askew) read the card as
   often as its square drawing up to 25 cm; with rounder ones (.45, and 2 on
   the large squares) the small webcam starts to miss it at 20 cm. */
const R = .35, EYE = [1.4, .8, .6];                        /* in modules: any corner; the large squares, from outside in */
function outline(m){
  const eye = (x, y) => (x < 7 && y < 7) || (x > N - 8 && y < 7) || (x < 7 && y > N - 8);
  const dark = (x, y) => x >= 0 && y >= 0 && x < N && y < N && m[y][x] && !eye(x, y);
  const steps = new Map();                                 /* corner -> the edges that leave it, the dark area on their right */
  const edge = (x, y, dx, dy) => { const k = x + ',' + y; if(!steps.has(k)) steps.set(k, []); steps.get(k).push([dx, dy]); };
  for(let y = 0; y < N; y++) for(let x = 0; x < N; x++) if(dark(x, y)){
    if(!dark(x, y - 1)) edge(x, y, 1, 0);
    if(!dark(x + 1, y)) edge(x + 1, y, 0, 1);
    if(!dark(x, y + 1)) edge(x + 1, y + 1, -1, 0);
    if(!dark(x - 1, y)) edge(x, y + 1, 0, -1);
  }
  const f = (v) => +v.toFixed(2); let d = '';
  while(steps.size){
    let [x, y] = steps.keys().next().value.split(',').map(Number), dir = null; const path = [];
    for(let k = x + ',' + y; steps.has(k); k = x + ',' + y){
      const out = steps.get(k);
      /* two areas that touch by a corner stay two: turn right, along our own */
      const i = dir && out.length > 1 ? out.findIndex((e) => e[0] === -dir[1] && e[1] === dir[0]) : 0;
      dir = out.splice(i, 1)[0]; if(!out.length) steps.delete(k);
      path.push([x, y, dir]); x += dir[0]; y += dir[1];
    }
    path.forEach(([px, py, b], i) => {
      const a = path[(i || path.length) - 1][2];
      if(a[0] === b[0] && a[1] === b[1]) return;           /* straight on */
      d += (d && !d.endsWith('Z') ? 'L' : 'M') + f(px - a[0] * R) + ' ' + f(py - a[1] * R)
        + 'A' + R + ' ' + R + ' 0 0 ' + (a[0] * b[1] > a[1] * b[0] ? 1 : 0) + ' ' + f(px + b[0] * R) + ' ' + f(py + b[1] * R);
    });
    d += 'Z';
  }
  const box = (x, y, s, r) => { const a = 'a' + r + ' ' + r + ' 0 0 1 ', l = f(s - 2 * r);
    return 'M' + f(x + r) + ' ' + y + 'h' + l + a + r + ' ' + r + 'v' + l + a + -r + ' ' + r + 'h' + -l + a + -r + ' ' + -r + 'v' + -l + a + r + ' ' + -r + 'Z'; };
  [[0, 0], [N - 7, 0], [0, N - 7]].forEach(([x, y]) => { d += box(x, y, 7, EYE[0]) + box(x + 1, y + 1, 5, EYE[1]) + box(x + 2, y + 2, 3, EYE[2]); });
  return d;
}
/* the code as an inline SVG, with its margin of white: four modules is the
   standard's; less where white paper goes on around it */
export function qrSVG(text, label, white = 4, color = '#000'){
  const m = qrMatrix(text), S = N + 2 * white; if(!m) return '';
  return '<svg class="qr" viewBox="' + -white + ' ' + -white + ' ' + S + ' ' + S + '" role="img" aria-label="' + label
    + '"><rect x="' + -white + '" y="' + -white + '" width="' + S + '" height="' + S + '" fill="#fff"/><path fill="' + color + '" fill-rule="evenodd" d="' + outline(m) + '"/></svg>';
}
