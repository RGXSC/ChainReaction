"""What a match costs on the free Firebase plan: a whole game played by a few
chains on the LOCAL backend, the console and the live screen open in one browser,
every read and write counted the way Firestore bills them (one read per document
fetched, and per document a listener receives; one write per document written).
Prints the bill per chain and how many chains a day hold in the free quota;
fails when a chain costs more than the figures below.

  python3 tests/quota.py [chains=3] [wait]     (wait: Others wait ticked on every chain)

The game is played twenty times faster than in a room (a week is a minute and a
half long there), and so do the clocks of the pages. "with the rules": the pricing
page also bills the documents the security rules look up at every request; the
console of Sold Out on 13 November 2026 agrees with the count without them.
"""
import asyncio, json, re, sys
from playwright.async_api import async_playwright
from e2e import ROOT, serve

N = next((int(a) for a in sys.argv[1:] if a.isdigit()), 3); WAIT = 'wait' in sys.argv; F = 20
MAX = dict(writes=400, reads=850) if WAIT else dict(writes=225, reads=660)      # per chain of four players, 36 weeks

COUNT = r"""
function __count(I){
  const L = window.__ops = [], W = {}, size = (d) => d ? JSON.stringify(d).length : 0, add = (k, p, n, b) => L.push({ k, p, n, b });
  W.getDoc = async (p) => { const d = await I.getDoc(p); add('get', p, 1, size(d)); return d; };
  W.listCol = async (p, w) => { const l = await I.listCol(p, w); add('get', p, Math.max(1, l.length), size(l)); return l; };
  W.setDoc = async (p, d, m) => { const r = await I.setDoc(p, d, m); add('write', p, 1, size(d)); return r; };
  W.updateDoc = async (p, d) => { const r = await I.updateDoc(p, d); add('write', p, 1, size(d)); return r; };
  W.batch = async (ops) => { const r = await I.batch(ops); add('write', ops[0].path, ops.length, ops.reduce((a, o) => a + size(o.data), 0)); return r; };
  W.watchDoc = (p, cb, err) => I.watchDoc(p, (d) => { add('heard', p, 1, size(d)); cb(d); }, err);
  W.watchCol = (p, cb, err, w) => { let was = null; return I.watchCol(p, (l) => { const now = {}; l.forEach((x) => { now[x.id] = JSON.stringify(x.data); });
    const ch = was ? l.filter((x) => was[x.id] !== now[x.id]) : l; if(!was || ch.length) add('heard', p, was ? ch.length : Math.max(1, l.length), size(ch)); was = now; cb(l); }, err, w); };
  return new Proxy(I, { get:(o, k) => W[k] || (typeof o[k] === 'function' ? o[k].bind(o) : o[k]) });
}
"""
# a player: reads the board, thinks, goes through the steps, orders like most people do
PLAY = r"""window.__play = async ([seed, name, min, max]) => {
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), q = (s) => document.querySelector(s), G = window.CR.G;
  const until = async (f) => { while(!f()) await sleep(15); };
  q('#in-name').value = name; q('#btn-board').click();
  while(true){
    await until(() => window.CR.state().screen === 'end' || q('#b-next') || q('#in-order')); if(window.CR.state().screen === 'end') return;
    const w = G.week, x = G.sim.links[G.link]; await sleep(min + rnd() * (max - min));
    while(q('#b-next')){ q('#b-next').click(); await sleep(12); }
    if(!q('#in-order')) continue;
    q('#in-order').value = Math.max(0, Math.round(x.inc[w] + .5 * (12 - x.stock[w] + x.back[w]) + 3 * (rnd() - .5))); q('#in-order').dispatchEvent(new Event('input')); q('#b-order').click();
    await until(() => q('#b-confirm') && !q('#b-confirm').disabled); q('#b-confirm').click(); await until(() => G.sim.next[G.link] > w);
  }
}"""

async def main():
    srv, port = serve(); base = f'http://127.0.0.1:{port}'; pub = ROOT / 'public'
    def patch(name, pat, new):
        s = (pub / name).read_text(encoding='utf-8'); assert re.search(pat, s), (name, pat); return re.sub(pat, new, s)
    fast = lambda m: m[1] + ' = ' + str(round(int(m[2]) / F))
    store = patch('js/store.js', r"\? makeLocal\(opts\) :", "? __count(makeLocal(opts)) :") + COUNT
    play = patch('js/play.js', r'\b(BEAT|TICK|LOOK_\w+|CONFIRM_MS) = (\d+)', fast)
    async with async_playwright() as pw:
        br = await pw.chromium.launch(args=['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows']); ctx = await br.new_context(viewport={'width':1366, 'height':768})
        await ctx.add_init_script("try{ localStorage.setItem('cr.tour.v1', '1') }catch(e){}")
        await ctx.route('**/js/store.js', lambda r: r.fulfill(body=store, content_type='text/javascript')); await ctx.route('**/js/play.js', lambda r: r.fulfill(body=play, content_type='text/javascript'))
        A = await ctx.new_page(); await A.goto(base + '/admin.html'); await A.wait_for_selector('#v-boot:not(.hidden)')
        for k, v in (('#bo-name', 'Roberto'), ('#bo-email', 'roberto'), ('#bo-pass', 'secret123')): await A.fill(k, v)
        await A.click('#bo-go'); await A.wait_for_selector('#v-main:not(.hidden)'); await A.click('#btn-new'); await A.fill('#nm-name', 'Quota'); await A.fill('#nm-n', str(N)); await A.click('.modal [data-ok]')
        await A.wait_for_function('(n) => document.querySelectorAll("#c-table tbody[data-c]").length === n', arg=N); await A.wait_for_timeout(600)
        seats = await A.eval_on_selector_all('#c-table tr[data-s]', 'e => e.map((x) => x.dataset.s)')
        if WAIT:
            for c in sorted({s.split('-')[0] for s in seats}): await A.click(f'tbody[data-c="{c}"] [data-c="wait"]'); await A.wait_for_timeout(150)
        await A.evaluate('window.__ops.length = 0')                     # setting the match up is not playing it
        L = await ctx.new_page(); await L.goto(base + '/live.html?m=' + await A.evaluate("localStorage.getItem('cr.admin.match')")); T = []
        for s in seats:
            p = await ctx.new_page(); await p.goto(base + '/play.html?code=' + s.replace('-', '').lower()); await p.wait_for_function("window.CR.state().screen === 'brief'"); await p.add_script_tag(content=PLAY); T.append(p)
        await A.bring_to_front(); await A.click('#b-start'); await A.click('.modal [data-ok]')
        await asyncio.gather(*[p.evaluate('(c) => window.__play(c)', [101 + 7 * i, 'P' + str(i), 25000 / F, 110000 / F]) for i, p in enumerate(T)]); await A.wait_for_timeout(1500)
        ops = {n: await p.evaluate('window.__ops') for n, p in [('console', A), ('live screen', L)] + [('player ' + seats[i], p) for i, p in enumerate(T)]}; await br.close()
    srv.shutdown()
    for n, l in ops.items():                                            # the local backend has no rules: it reads the key and the orders back itself
        if n.startswith('player'): ops[n] = [o for i, o in enumerate(l) if not (o['k'] == 'get' and ('/secrets/' in o['p'] or '/orders/' in o['p'] and i + 1 < len(l) and l[i + 1]['k'] == 'write' and '/orders/' in l[i + 1]['p']))]
    read = lambda o: o['k'] != 'write'
    of = lambda who: sum(o['n'] for n, l in ops.items() if n.startswith(who) for o in l if read(o)) / N
    r, w, out = of(''), sum(o['n'] for l in ops.values() for o in l if not read(o)) / N, sum(o['b'] for l in ops.values() for o in l if read(o)) / N / 1e6
    rules = sum(2 if o['k'] == 'write' and '/orders/' in o['p'] and n.startswith('player') else 0 if o['p'].startswith('codes/') else 1 for n, l in ops.items() for o in l) / N
    print(f'{N} chains{", all waited for" if WAIT else ""}, per chain and per game: {w:.0f} writes, {r:.0f} reads (players {of("player"):.0f}, console {of("console"):.0f}, live screen {of("live"):.0f}; {r + rules:.0f} with the rules), {out:.1f} MB downloaded')
    print(f'free plan, one console open: {50000 / r:.0f} chains a day by the reads ({50000 / (r + rules):.0f} with the rules), {20000 / w:.0f} by the writes')
    ok = w <= MAX['writes'] and r <= MAX['reads'] and of('live') <= 25; print('OK' if ok else f'TOO MUCH: at most {MAX}, and the live screen fed by the console'); sys.exit(0 if ok else 1)
if __name__ == '__main__': asyncio.run(main())
