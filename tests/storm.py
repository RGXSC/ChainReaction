"""A match where everything happens at random, on the LOCAL backend: orders one by one
or all at the same moment, a seat played on two screens, seats handed to the computer
and back, restarts, pauses, Others wait, the next week opened anyway, network cuts,
reloads, the console closed and opened again. Every so often every page - players,
console, live screen - is compared with what the orders in the database say, worked
out by the engine apart from the pages; and an order placed must never change.

  python3 tests/storm.py [seeds...]           (1 min a seed; 1 2 3 6 by default)

An even seed is played "strict": no second screen, the console always open, and no
look of an idle page (play.js lookIfIdle, syncRoom) to put things right: what a page
shows must be right by itself. A seed that divides by three is played on a slow
network: everything a page sends or hears takes up to a quarter of a second, in the
order of the server. The clocks of the pages go twenty times faster.
"""
import asyncio, json, random, re, sys
from playwright.async_api import async_playwright
from e2e import ROOT, serve

F, WEEKS, STEPS = 20, 14, 200
FAILS, ERR = [], []
def bad(m): FAILS.append(m); print('  FAIL', m)
# the network is back: the listeners catch up, as Firestore's do
BACK = "(() => { window.CR_OUTAGE = false; window.dispatchEvent(new StorageEvent('storage', { key:'cr.localdb.v1' })); })()"
# a slow network: a write takes time to arrive, its answer to come back, and what a page hears comes late, in order
SLOW = r"""
function __slow(I){
  const lag = () => 20 + 230 * Math.random() ** 2, W = {}; let last = 0;
  const later = (f) => { last = Math.max(last + .5, performance.now() + lag()); setTimeout(f, last - performance.now()); };
  ['getDoc', 'listCol', 'setDoc', 'updateDoc', 'deleteDoc', 'batch'].forEach((k) => { W[k] = async (...a) => { await new Promise((r) => setTimeout(r, lag())); const x = await I[k](...a); await new Promise(later); return x; }; });
  ['watchDoc', 'watchCol'].forEach((k) => { W[k] = (p, cb, err, w) => { let on = true; const un = I[k](p, (d) => later(() => { if(on) cb(d); }), err, w); return () => { on = false; un(); }; }; });
  return new Proxy(I, { get:(o, k) => W[k] || (typeof o[k] === 'function' ? o[k].bind(o) : o[k]) });
}
"""
# one seat goes through its week, if it can
PLAY = """async (q) => { const $ = (s) => document.querySelector(s); if(window.CR.state().screen === 'brief') $('#btn-board').click(); if(window.CR.state().screen !== 'game') return;
  for(let i = 0; i < 6 && !$('#in-order') && $('#b-next'); i++) $('#b-next').click(); if($('#b-change')) $('#b-change').click(); if(!$('#in-order')) return;
  $('#in-order').value = q; $('#in-order').dispatchEvent(new Event('input')); $('#b-order').click(); await new Promise((r) => setTimeout(r, 12)); if($('#b-confirm')) $('#b-confirm').click(); }"""
# where a player's page is
PAGE = """(() => { const G = window.CR.G, st = window.CR.state(), l = G.sim && G.sim.links[G.link]; return { screen:st.screen, playing:!!G.playing, week:G.week, next:G.sim && G.sim.next[G.link], known:G.sim && G.sim.known,
  bot:G.bots[G.link], shown:G.shown, stock:l && l.stock[G.shown], back:l && l.back[G.shown], pending:st.pending, save:st.save, text:document.querySelector('#act').textContent.slice(0, 80) }; })()"""
# the chains as the orders in the database tell them
TRUTH = """async ([d, m, W]) => { const E = await import('./js/engine.js'), out = {}; Object.keys(d).filter((k) => k.startsWith('matches/' + m + '/chains/')).forEach((k) => {
  const c = k.split('/').pop(), x = d[k], o = d['matches/' + m + '/orders/' + c], bots = [1, 2, 3, 4].map((j) => !!((x.bots || {})[j])), people = [0, 1, 2, 3].filter((j) => !bots[j]);
  const s = E.simulate(E.normalize(x.params), [1, 2, 3, 4].map((j) => o['o' + j] || {}), { weeks:W, bots, seed:m + '|' + c + '|' + (x.resetAt || 0) });
  out[c] = { bots, next:s.next, known:s.known, closed:Math.min(W, people.length ? Math.min(...people.map((j) => s.next[j] - 1)) : s.known), stock:s.links.map((l) => l.stock), back:s.links.map((l) => l.back) }; }); return out; }"""

async def storm(pw, seed):
    rnd, strict, slow = random.Random(seed), seed % 2 == 0, seed % 3 == 0; srv, port = serve(); base = f'http://127.0.0.1:{port}/'; pub = ROOT / 'public'
    fast = lambda m: m[0] if strict and m[1].startswith('LOOK_') else f'{m[1]} = {max(1, round(int(m[2]) / F))}'
    play = re.sub(r'\b(BEAT|TICK|LOOK_\w+|CONFIRM_MS) = (\d+)', fast, (pub / 'js/play.js').read_text(encoding='utf-8')); admin = (pub / 'admin.html').read_text(encoding='utf-8').replace('}, 15000);', '}, 750);')
    br = await pw.chromium.launch(args=['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows']); ctx = await br.new_context(viewport={'width':1366, 'height':768}); ctx.set_default_timeout(20000)
    await ctx.add_init_script("try{ localStorage.setItem('cr.tour.v1', '1') }catch(e){}")
    if slow: store = (pub / 'js/store.js').read_text(encoding='utf-8').replace('? makeLocal(opts) :', '? __slow(makeLocal(opts)) :') + SLOW; await ctx.route('**/js/store.js', lambda r: r.fulfill(body=store, content_type='text/javascript; charset=utf-8'))
    await ctx.route('**/js/play.js', lambda r: r.fulfill(body=play, content_type='text/javascript; charset=utf-8')); await ctx.route('**/admin.html*', lambda r: r.fulfill(body=admin, content_type='text/html; charset=utf-8'))
    ctx.on('page', lambda p: (p.on('pageerror', lambda e: ERR.append(str(e)[:200])), p.on('console', lambda m: ERR.append('console ' + m.text[:200]) if m.type == 'error' else None)))
    ad = await ctx.new_page(); await ad.goto(base + 'admin.html'); await ad.wait_for_selector('#v-boot:not(.hidden)')
    for k, v in (('#bo-name', 'Roberto'), ('#bo-email', 'roberto'), ('#bo-pass', 'secret123')): await ad.fill(k, v)
    await ad.click('#bo-go'); await ad.wait_for_selector('#v-main:not(.hidden)'); await ad.click('#btn-new'); await ad.fill('#nm-name', 'Storm'); await ad.fill('#nm-n', '3'); await ad.fill('#nm-weeks', str(WEEKS)); await ad.click('.modal [data-ok]')
    async def console_ready(): await ad.wait_for_function('document.querySelectorAll("#c-table tbody[data-c]").length === 3')
    await console_ready(); await ad.wait_for_timeout(600); live = await ctx.new_page(); m = await ad.evaluate("localStorage.getItem('cr.admin.match')"); await live.goto(base + f'live.html?m={m}')
    async def db(): return json.loads(await live.evaluate("localStorage.getItem('cr.localdb.v1')"))
    seats = await ad.eval_on_selector_all('#c-table tr[data-s]', 'e => e.map((x) => x.dataset.s)'); chains = sorted({s.split('-')[0] for s in seats})
    async def press(sel): return await ad.evaluate("(s) => { const e = document.querySelector(s); if(!e || e.closest('.hidden')) return false; e.click(); return true; }", sel)       # whatever is redrawn meanwhile
    async def yes(): await ad.wait_for_timeout(30); await press('.modal [data-ok]'); await ad.wait_for_timeout(60)
    for k in (1, 2, 3): await press(f'tr[data-s="{chains[2]}-{k}"] [data-a="bot"]'); await ad.wait_for_timeout(80)                                                                    # one player with three bots
    P, cut, before = {}, set(), {}
    for s in [s for s in seats if s[:-2] != chains[2] or s.endswith('4')] + ([] if strict else [chains[0] + '-2 again']):                                                              # and a seat on two screens
        p = await ctx.new_page(); await p.goto(base + 'play.html?code=' + s.split()[0].replace('-', '').lower()); await p.wait_for_function("window.CR && window.CR.state().screen !== 'login'"); await p.evaluate("window.CR.state().screen === 'brief' && document.querySelector('#btn-board').click()"); P[s] = p
    await press('#b-start'); await yes()
    order = lambda s: P[s].evaluate(PLAY, rnd.randint(0, 14))

    async def compare(when):
        for s in list(cut): await P[s].evaluate(BACK); cut.discard(s)
        for t in range(60):
            await live.wait_for_timeout(400 if not t else 300); d = await db(); M = d[f'matches/{m}']; C = await live.evaluate(TRUTH, [d, m, WEEKS]); wrong = []
            wait = (d.get(f'matches/{m}/clock/room') or {}).get('wait', {}); people = [c for c in C if not all(C[c]['bots'])]; waited = [C[c]['closed'] for c in C if wait.get(c)]
            room = min(WEEKS, max((min(waited) if waited else max(C[c]['closed'] for c in people) if people else WEEKS) + 1, M['forceWeek'])); hold = M['holdWeek'] if M['paused'] else 999
            for s, p in P.items():
                c, k = s[:s.index('-')], int(s[s.index('-') + 1]) - 1; x = C[c]; n = x['next'][k]; g = await p.evaluate(PAGE)
                if g['screen'] == 'brief': continue                                                    # restarted, not back on its board yet
                want = 'end' if n > WEEKS else 'computer' if x['bots'][k] else 'chain' if n > x['known'] else 'room' if n > hold or (n > 1 and not M['started']) or (M['waitAny'] and n > room) else 'plays'
                got = 'end' if g['screen'] == 'end' else 'computer' if g['bot'] else 'plays' if g['playing'] else 'chain' if g['next'] > g['known'] else 'room'
                if want == 'room' and got == 'plays' and g['week'] == n: continue                      # a week begun is never taken back
                if got != want or (want in ('plays', 'chain', 'room') and g['next'] != n) or (want == 'plays' and (g['stock'], g['back']) != (x['stock'][k][g['shown']], x['back'][k][g['shown']])): wrong.append(f'{s}: "{got}" week {g["next"]}, should be "{want}" week {n} ({g["text"]!r}, {g["pending"]} not sent, {g["save"]})')
            I = {} if ad.is_closed() else await ad.evaluate("Object.fromEntries([...document.querySelectorAll('#c-table tbody[data-c]')].map((t) => [t.dataset.c, t.querySelector('.cstat').textContent]))")
            L = await live.evaluate("Object.fromEntries([...document.querySelectorAll('#tdots .tdot')].map((e) => e.textContent.split(' · ')))")
            for c in people:
                if I and not I.get(c, '').endswith(f' {C[c]["closed"]}/{WEEKS}'): wrong.append(f'console, {c}: {I.get(c)!r}, {C[c]["closed"]} weeks closed')
                if L.get(c.capitalize()) != str(min(C[c]['closed'] + 1, WEEKS)): wrong.append(f'live screen, {c}: {L.get(c.capitalize())!r}, {C[c]["closed"]} weeks closed')
            if not wrong: break
        else: bad(f'{when}: ' + ' | '.join(wrong[:4]))
        for k, v in d.items():
            if '/orders/' not in k: continue
            run = d[k.replace('/orders/', '/chains/')].get('resetAt') or 0; was = before.get(k)
            if was and was[0] == run and any(v[o].get(w) != q for o in was[1] for w, q in was[1][o].items()): bad(f'{when}: an order placed has changed in {k}: {was[1]} -> {v}')
            before[k] = (run, v)

    for step in range(STEPS):
        r, s = rnd.random(), rnd.choice(list(P)); console = not ad.is_closed()
        if r < .22:                                                                                    # a week: everybody orders, some at the very same moment
            who = [(x, rnd.choice([0, 0, 0, .02, .06, .15])) for x in P if rnd.random() < .93]; rnd.shuffle(who)
            async def go(x, t): await asyncio.sleep(t); await order(x)
            await asyncio.gather(*[go(x, t) for x, t in who])
        elif r < .80: await order(s)
        elif r < .83: console and await press(f'tbody[data-c="{rnd.choice(chains)}"] [data-c="wait"]')
        elif r < .87: console and await press(f'tr[data-s="{rnd.choice(seats)}"] [data-a="bot"]') and await yes()
        elif r < .885: console and (await press('#b-pause') or await press('#b-resume'))
        elif r < .895: console and await press('#b-force') and await yes()
        elif r < .90: console and await press(f'tbody[data-c="{rnd.choice(chains)}"] [data-a="reset"]') and await yes()
        elif r < .93:
            if s in cut: await P[s].evaluate(BACK); cut.discard(s)
            else: await P[s].evaluate('window.CR_OUTAGE = true'); cut.add(s)
        elif r < .955: cut.discard(s); await P[s].reload(); await P[s].wait_for_function("window.CR && window.CR.state().screen !== 'login'")
        elif r < .965 and not strict:
            if console: await ad.close()
            else: ad = await ctx.new_page(); await ad.goto(base + 'admin.html'); await console_ready()
        await live.wait_for_timeout(rnd.choice([0, 0, 10, 40, 90]))
        if step % 65 == 64: await compare(f'seed {seed}, step {step}')
    if ad.is_closed(): ad = await ctx.new_page(); await ad.goto(base + 'admin.html'); await console_ready()
    await compare(f'seed {seed}, the end'); n = sum(len(o) for k, v in (await db()).items() if '/orders/' in k for o in v.values()); await br.close(); srv.shutdown()
    print(f'  {"ok  " if not FAILS else "    "} seed {seed}{" (strict)" if strict else ""}{" (slow network)" if slow else ""}: {STEPS} steps, {n} orders standing, every page as the orders say')

async def main():
    async with async_playwright() as pw:
        for seed in [int(a) for a in sys.argv[1:]] or [1, 2, 3, 6]: await storm(pw, seed)
    if ERR: bad('page errors: ' + ' | '.join(sorted(set(ERR))[:3]))
    print('\n' + ('ALL PASSED' if not FAILS else f'{len(FAILS)} FAILED')); sys.exit(1 if FAILS else 0)

if __name__ == '__main__': asyncio.run(main())
