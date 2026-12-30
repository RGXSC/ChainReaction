"""End-to-end test of a Chain Reaction match, on the LOCAL backend.

One browser: a facilitator tab and player tabs (each tab is its own anonymous
login: sessionStorage), sharing the match through localStorage. Checks:
  - super admin set-up with a plain login; a new match with its chains and
    seat logins (CITY-1..CITY-4), Others wait unticked, logins shown before the start,
  - seat links sign in, an unknown login is refused (tests/login.py has the
    rest: cards, camera, one computer for several games, an older match),
  - the order starts at 0, the arrows and Enter set it, and it is confirmed before it is sent,
  - week 1 is open before the start, week 2 waits for the start and for the
    whole chain; a seat waits for its partners,
  - a chain with three computer seats plays along with its one player,
  - the seats move their hand of the room clock only while a chain is waited; ticking
    Others wait sets every hand from the orders,
  - pause at the end of the week, resume; Others wait makes the room wait for a
    chain, "open the next week anyway" frees the others,
  - a seat handed to the computer mid-game, then handed back: its history kept,
  - a network cut: the order is kept on the device and sent when it is back,
  - a reload mid-week resumes at the same step; two screens on one seat: the
    first order wins,
  - the whole chain stays hidden until revealed; live screen, waves, debrief,
    CSV; a chain played only by bots keeps pace with the room,
  - restart and removal of a chain; a full practice game; no page errors.

  python3 tests/e2e.py            (serves public/ on a free port)
Screenshots go to tests/out/.
"""
import asyncio, json, http.server, socketserver, threading, functools, pathlib, sys
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'tests' / 'out'
OUT.mkdir(exist_ok=True)

# the tests never touch the real project: config.js is served unconfigured,
# so every page runs on the local backend (localStorage shared by the tabs)
LOCAL_CONFIG = (b"export const FIREBASE_CONFIG = { apiKey: 'PASTE-TEST' };\n"
                b"export const PUBLIC_HOST = '';\nexport const PROJECT_HOSTS = [];\n")

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def do_GET(self):
        if self.path.split('?')[0].endswith('/js/config.js'):
            self.send_response(200)
            self.send_header('Content-Type', 'text/javascript')
            self.send_header('Content-Length', str(len(LOCAL_CONFIG)))
            self.end_headers(); self.wfile.write(LOCAL_CONFIG); return
        super().do_GET()

def serve():
    h = functools.partial(Quiet, directory=str(ROOT / 'public'))
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), h)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]

FAILS, ERRORS = [], []
def T(s):
    """page text with plain spaces (amounts are written with no-break spaces)"""
    return s.replace('\xa0', ' ').replace('\u202f', ' ')

def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: FAILS.append(msg)

def watch(pg, name):
    pg.on('pageerror', lambda e: ERRORS.append(name + ': ' + str(e)))
    pg.on('console', lambda m: ERRORS.append(name + ' console: ' + m.text) if m.type == 'error' else None)

async def db(pg):
    return json.loads(await pg.evaluate("localStorage.getItem('cr.localdb.v1')") or '{}')

async def state(pg):
    return await pg.evaluate('window.CR.state()')

# for the tests that have nothing to do with it: the tour of week 1, skipped as soon as it opens
SKIP_TOUR = "new MutationObserver(() => { const b = document.getElementById('tour-skip'); if(b) b.click(); }).observe(document, { childList:true, subtree:true });"

async def week_steps(pg):
    """steps 1 to 3 of the week, if the week is open"""
    for _ in range(3):
        b = await pg.query_selector('#b-next')
        if not b: return
        await b.click(); await pg.wait_for_timeout(30)

async def order(pg, q):
    await week_steps(pg)
    if not await pg.query_selector('#in-order'): return False
    await pg.fill('#in-order', str(q)); await pg.click('#b-order'); await pg.click('#b-confirm'); await pg.wait_for_timeout(90)
    return True

async def confirm(pg):
    await pg.wait_for_selector('.modal [data-ok]', timeout=3000)
    await pg.click('.modal [data-ok]'); await pg.wait_for_timeout(500)

def human(st, inc, stock, back):
    return max(0, round(inc + 0.5 * (12 - stock + back)))

async def smart_order(pg):
    await week_steps(pg)
    if not await pg.query_selector('#in-order'): return False
    v = await pg.evaluate('(() => { const G = window.CR.G; const x = G.sim.links[G.link]; const w = G.week; return [x.inc[w], x.stock[w], x.back[w]]; })()')
    await pg.fill('#in-order', str(human(None, *v))); await pg.click('#b-order'); await pg.click('#b-confirm'); await pg.wait_for_timeout(90)
    return True

async def main():
    srv, port = serve()
    base = f'http://127.0.0.1:{port}/'
    async with async_playwright() as pwr:
        br = await pwr.chromium.launch()
        ctx = await br.new_context(viewport={'width': 1440, 'height': 900})

        print('\n— facilitator set-up')
        ad = await ctx.new_page(); watch(ad, 'admin')
        await ad.goto(base + 'admin.html'); await ad.wait_for_timeout(400)
        check(await ad.is_visible('#v-boot'), 'first visit: the super admin set-up screen')
        await ad.fill('#bo-name', 'Roberto'); await ad.fill('#bo-email', 'roberto'); await ad.fill('#bo-pass', 'secret1')
        await ad.click('#bo-go'); await ad.wait_for_timeout(700)
        check(await ad.is_visible('#v-main'), 'signed in as super admin with a plain login')
        await ad.click('#btn-new'); await ad.wait_for_timeout(200)
        await ad.fill('#nm-name', 'Test seminar'); await ad.fill('#nm-n', '3'); await ad.fill('#nm-weeks', '12')
        await ad.select_option('#nm-prod', 'bag')
        summary = T(await ad.inner_text('#nm-psum'))
        check('orders 2 wk · goods 2 wk' in summary and '4 weeks after' in summary and 'price 2 000 € → stock 10 €, shortage 20 €' in summary,
              'new match: the original lead times and a 2 000 € bag (10 € in stock, 20 € owed a week)')
        await ad.click('#nm-pedit'); await ad.wait_for_timeout(300)
        check(await ad.query_selector('[data-arr="hold"]') is None and await ad.query_selector('#pp-value') is None, 'the editor asks for the price only')
        await ad.fill('#pp-price', '4000'); await ad.press('#pp-price', 'Tab'); await ad.wait_for_timeout(250)
        dv = T(await ad.inner_text('#pp-derive'))
        check('20 €' in dv and '40 €' in dv, 'the editor works the costs out: a 4 000 € bag, 20 € a week in stock, 40 € owed')
        await ad.screenshot(path=str(OUT / '0-params-editor.png'))
        await ad.click('#modal-root > .modal-back:last-child [data-ok]'); await ad.wait_for_timeout(300)
        check('price 4 000 € → stock 20 €, shortage 40 €' in T(await ad.inner_text('#nm-psum')), 'the new match takes the edited parameters')
        await ad.click('#modal-root > .modal-back:last-child [data-ok]'); await ad.wait_for_timeout(1800)
        d = await db(ad)
        codes = sorted(k.split('/')[1] for k in d if k.startswith('codes/'))
        keys = {k.split('/')[-1]: v['pass'] for k, v in d.items() if '/secrets/' in k}
        link = lambda s: base + 'play.html?code=' + s.replace('-', '').lower()
        chains = sorted(set(c.split('-')[0] for c in codes))
        check(len(codes) == 12 and all(c.split('-')[1] in '1234' for c in codes), f'3 chains x 4 seats: {", ".join(chains)}')
        A, B, C = chains
        mid = d['codes/' + codes[0]]['match']
        clock = d[f'matches/{mid}/clock/now']
        check(all(v is False for v in clock['wait'].values()), 'Others wait unticked on every chain')
        shown = await ad.eval_on_selector_all('#c-table td.code', 'e => e.map((x) => x.textContent)')
        check(await ad.is_checked('#c-codes') and sorted(shown) == [c.replace('-', '').lower() for c in codes] and all(keys[c] == c.replace('-', '').lower() for c in codes)
              and 'assword' not in await ad.inner_text('#v-main'), 'the logins shown before the start, as they are typed; no password anywhere')
        cp = d[f'matches/{mid}/chains/{A}']['params']
        check(cp['price'] == 4000 and cp['hold'] == [20, 20, 20, 20] and cp['back'] == [40, 40, 40, 40] and cp['info'] == [2, 2, 2, 2] and cp['ship'] == [2, 2, 2, 2],
              'every chain starts with the parameters of the game')
        await ad.click('#b-params'); await ad.wait_for_timeout(300)
        await ad.fill('#pp-price', '3000'); await ad.press('#pp-price', 'Tab'); await ad.wait_for_timeout(250)
        await ad.click('#pp-alllead'); await ad.wait_for_timeout(150)
        await ad.click('#modal-root > .modal-back:last-child [data-ok]'); await ad.wait_for_timeout(900)
        d = await db(ad)
        check(all(d[f'matches/{mid}/chains/{c}']['params']['hold'] == [15, 15, 15, 15] and d[f'matches/{mid}/chains/{c}']['params']['back'] == [30, 30, 30, 30] for c in chains)
              and d[f'matches/{mid}']['params']['price'] == 3000, 'Parameters of the game: every chain follows (a 3 000 € bag: 15 € / 30 €)')
        # chain B: the computer plays three seats; chain C: all four (a demo chain)
        for k in range(3):
            await ad.click(f'tr[data-s="{B}-{k+1}"] [data-a="bot"]'); await ad.wait_for_timeout(150)
        for k in range(4):
            await ad.click(f'tr[data-s="{C}-{k+1}"] [data-a="bot"]'); await ad.wait_for_timeout(150)
        await ad.wait_for_timeout(500)
        await ad.screenshot(path=str(OUT / '1-admin-lobby.png'), full_page=True)

        print('\n— seats join')
        bad = await ctx.new_page(); watch(bad, 'bad')
        await bad.goto(base + f'play.html?code={A.lower()}7'); await bad.wait_for_timeout(700)
        check(await bad.is_visible('#login-error'), 'a login that does not exist is refused: ' + (await bad.inner_text('#login-error'))[:60])
        await bad.close()
        P = {}
        for s in [f'{A}-1', f'{A}-2', f'{A}-3', f'{A}-4', f'{B}-4']:
            pg = await ctx.new_page(); watch(pg, s)
            await pg.goto(link(s)); await pg.wait_for_timeout(500)
            P[s] = pg
        st = await state(P[f'{A}-2'])
        check(st['screen'] == 'brief', 'a seat link signs straight in, to the briefing')
        txt = T(await P[f'{A}-2'].inner_text('#screen-brief'))
        check('Central warehouse' in txt and 'Atelier' in txt and "Don't exchange figures" in txt and 'All the sharing happens in the tool' in txt and 'No talking' not in txt
              and 'lowest cost' in txt and 'whole chain' not in txt and 'together' not in txt,
              'the briefing names the link, its supplier and the rules (no exchange of figures: all the sharing happens in the tool)')
        check('15 € per bag in stock' in txt and 'sells for 3 000 €' in txt and '30 € per bag owed' in txt and 'twice the stock cost' in txt,
              'the briefing gives the price and the costs it sets')
        check('celebrity' not in txt.lower(), 'the briefing never tells what the customers will do')
        await P[f'{A}-2'].screenshot(path=str(OUT / '2-briefing.png'), full_page=True)
        for i, (s, pg) in enumerate(P.items()):
            await pg.fill('#in-name', ['Anne', 'Marco', 'Lea', 'Tom', 'Ines'][i]); await pg.click('#btn-board'); await pg.wait_for_timeout(150)
        first = P[f'{A}-1']
        await first.wait_for_timeout(700)
        check(await first.is_visible('#tour') and 'You run the Atelier' in await first.inner_text('#tour'),
              'week 1: from the briefing to the board, the page shows the player around')
        shown = [s for s, pg in P.items() if await pg.query_selector('#tour')]
        check(shown == list(P), 'the tour comes to every player, on the same computer too')
        for s, pg in P.items():
            if pg is not first: await pg.click('#tour-skip'); await pg.wait_for_timeout(120)
        await first.click('#tour-next'); await first.wait_for_timeout(400)
        await first.screenshot(path=str(OUT / '3-tour.png'))
        await first.click('#tour-skip'); await first.wait_for_timeout(400)
        check(await first.query_selector('#tour') is None and await first.is_visible('#b-next'), 'skipped: the board is ready to play')
        check('Atelier' in await first.inner_text('#chainband .n.me') and await first.query_selector('.unit.maker .uline') is not None,
              'the chain at the top of the page shows the player\'s link; the maker\'s square holds its production line')
        shop = P[f'{A}-4']
        check(await shop.query_selector('.unit.shop .counter [data-track="ship"]') is not None and await shop.query_selector('[data-track="oin"]') is None
              and await P[f'{A}-2'].query_selector('.mecard') is not None,
              'the shop reads in one line: its stock, what it sells; a middle link sits between its supplier and its customer')
        check((await shop.inner_text('.end.clients .ask .q')).strip() == '?', 'the clients stand at the end of the board; what they ask for is hidden at step 1')
        await shop.click('#b-next'); await shop.wait_for_timeout(250)
        check((await shop.inner_text('.end.clients .ask .q')).strip() == '4' and 'bags this week' in await shop.inner_text('.end.clients .ask'),
              'step 2: the clients ask for 4 bags this week')
        await P[f'{A}-1'].screenshot(path=str(OUT / '3-board-week1.png'))

        print('\n— the order: 0 by default, the arrows and Enter, then a confirmation')
        hub = P[f'{A}-3']
        await week_steps(hub); await hub.wait_for_timeout(150)
        check(await hub.input_value('#in-order') == '0', 'the order starts at 0')
        for _ in range(5): await hub.keyboard.press('ArrowUp')
        await hub.keyboard.press('ArrowDown')
        check(await hub.input_value('#in-order') == '4', 'the up and down arrows set the number')
        await hub.keyboard.press('Enter'); await hub.wait_for_timeout(50)
        t = T(await hub.inner_text('#act'))
        check(await hub.query_selector('#b-confirm') is not None and 'You order 4 bags from the Central warehouse' in t and 'cannot be changed' in t,
              'Enter places the order: the player is asked to confirm it')
        await hub.keyboard.press('Enter'); await hub.wait_for_timeout(50)
        st = await state(hub)
        check(await hub.query_selector('#b-confirm') is not None and st['next'][2] == 1, 'a second Enter straight away does not confirm: a double tap never sends an order')
        await hub.keyboard.press('Escape'); await hub.wait_for_timeout(100)
        check(await hub.query_selector('#b-confirm') is None and await hub.input_value('#in-order') == '4', 'Escape goes back to the number')
        await hub.fill('#in-order', '6')
        await order(P[f'{A}-1'], 4); await hub.wait_for_timeout(300)
        check(await hub.input_value('#in-order') == '6', 'a partner orders, the board is redrawn: the number being typed stays')
        await hub.fill('#in-order', '4'); await hub.click('#b-order'); await hub.wait_for_timeout(50)
        await order(P[f'{A}-2'], 4); await hub.wait_for_timeout(300)
        t = T(await hub.inner_text('#act'))
        check(await hub.query_selector('#b-confirm') is not None and 'You order 4 bags' in t, 'and so does the confirmation')
        await hub.screenshot(path=str(OUT / '3-order-confirm.png'))
        await hub.click('#b-change'); await hub.wait_for_timeout(100)
        check(await hub.input_value('#in-order') == '4', 'Change goes back to the number too')
        await hub.click('#b-order'); await hub.click('#b-confirm'); await hub.wait_for_timeout(120)
        st = await state(hub)
        check(st['next'][2] == 2, 'confirmed: the order is sent')

        print('\n— week 1 before the start, then the chain clock')
        for s in [f'{A}-1', f'{A}-2', f'{A}-3']: await order(P[s], 4)
        st = await state(P[f'{A}-1'])
        check(st['known'] == 1 and st['next'][0] == 2, 'after ordering week 1, the seat waits (3 of 4 links)')
        t = await P[f'{A}-1'].inner_text('#action')
        check('3 of 4' in t, 'the waiting panel counts the links that have ordered')
        await P[f'{A}-1'].screenshot(path=str(OUT / '4-waiting-partners.png'))
        await order(P[f'{A}-4'], 4); await order(P[f'{B}-4'], 4)
        await P[f'{A}-1'].wait_for_timeout(500)
        t = await P[f'{A}-1'].inner_text('#action')
        check('starts the game' in t, 'chain ready, week 2 waits for the facilitator\'s start')
        await ad.click('#b-start'); await confirm(ad)
        await P[f'{A}-1'].wait_for_timeout(500)
        st = await state(P[f'{A}-1'])
        check(st['week'] == 2 and st['step'] == 1, 'started: week 2 opens for the chain')
        st = await state(P[f'{B}-4'])
        check(st['week'] == 2, 'the chain with three computer seats goes on with its one player')

        print('\n— a few weeks, a laggard, the pause')
        for w in range(2, 5):
            for pg in P.values(): await smart_order(pg)
        for s in [f'{A}-1', f'{A}-2', f'{A}-4', f'{B}-4']: await smart_order(P[s])
        await ad.wait_for_timeout(800)
        st = await state(P[f'{A}-1'])
        check(st['known'] == 5 and st['next'][2] == 5, 'week 5: the regional hub has not ordered, its chain waits')
        rows = await ad.inner_text('#c-table')
        check('week 5 · to order' in rows, 'the admin sees which seat the chain waits for')
        await ad.screenshot(path=str(OUT / '5-admin-running.png'), full_page=True)
        await ad.click('#b-pause'); await ad.wait_for_timeout(500)
        m = (await db(ad))[f'matches/{mid}']
        check(m['paused'] and m['holdWeek'] == 6, f'pause at the end of week {m["holdWeek"]} (the week the chain furthest ahead plays)')
        await smart_order(P[f'{A}-3'])                     # A closes week 5
        for s in [f'{A}-1', f'{A}-2', f'{A}-3', f'{A}-4', f'{B}-4']: await smart_order(P[s])   # week 6
        await P[f'{A}-1'].wait_for_timeout(500)
        st = await state(P[f'{A}-1'])
        t = await P[f'{A}-1'].inner_text('#action')
        check(st['next'][0] == 7 and 'Paused' in t, 'paused: week 7 does not open')
        await P[f'{A}-1'].screenshot(path=str(OUT / '6-paused.png'))
        await ad.click('#b-resume'); await ad.wait_for_timeout(600)
        st = await state(P[f'{A}-1'])
        check(st['week'] == 7 and st['step'] == 1, 'resumed: week 7 opens')

        print('\n— the room waits for a chain; open the next week anyway')
        await ad.click(f'tbody[data-c="{B}"] [data-c="wait"]'); await ad.wait_for_timeout(600)
        m = (await db(ad))[f'matches/{mid}']
        check(m.get('waitAny') is True, 'Others wait ticked on one chain: the match knows the room waits')
        for s in [f'{A}-1', f'{A}-2', f'{A}-3', f'{A}-4']: await smart_order(P[s])   # A closes 7, B has not
        await P[f'{A}-1'].wait_for_timeout(700)
        t = await P[f'{A}-1'].inner_text('#action')
        check('other chains' in t, 'chain A, ready, waits for the other chain')
        w = await ad.inner_text('#m-waiting')
        check('The room waits for' in w, 'the admin is told the room waits for chain B')
        await ad.click('#b-force'); await confirm(ad)
        await P[f'{A}-1'].wait_for_timeout(700)
        st = await state(P[f'{A}-1'])
        check(st['week'] == 8, 'opened anyway: chain A plays week 8 while B catches up')
        await smart_order(P[f'{B}-4'])
        await ad.click(f'tbody[data-c="{B}"] [data-c="wait"]'); await ad.wait_for_timeout(500)

        print('\n— a seat handed to the computer, then back')
        before = (await db(ad))[f'matches/{mid}/orders/{A}']['o2'].copy()
        await ad.click(f'tr[data-s="{A}-2"] [data-a="bot"]'); await confirm(ad)
        await P[f'{A}-2'].wait_for_timeout(600)
        t = await P[f'{A}-2'].inner_text('#action')
        check('autopilot' in t, 'the player sees the computer play its link')
        await P[f'{A}-2'].screenshot(path=str(OUT / '7-autopilot.png'))
        for w in range(8, 10):
            for s in [f'{A}-1', f'{A}-3', f'{A}-4', f'{B}-4']: await smart_order(P[s])
            if w == 8:
                # nobody waited while week 8 was played: the seats did not move their hands of the clock.
                # Others wait ticked now, with B level with A: the hands are set from the orders, A plays on
                await ad.wait_for_timeout(600)
                stale = (await db(ad))[f'matches/{mid}/clock/now']['done'].get(f'{B}-4')
                await ad.click(f'tbody[data-c="{B}"] [data-c="wait"]'); await ad.wait_for_timeout(900)
                hand = (await db(ad))[f'matches/{mid}/clock/now']['done'].get(f'{B}-4')
                st = await state(P[f'{A}-1']); t = await P[f'{A}-1'].inner_text('#action')
                check(stale == 7 and hand == 8 and st['week'] == 9 and 'other chains' not in t,
                      f'no hands moved while nobody waits ({stale}); Others wait ticked: every hand set from the orders ({hand}), chain A plays on')
                await ad.click(f'tbody[data-c="{B}"] [data-c="wait"]'); await ad.wait_for_timeout(500)
        await ad.wait_for_timeout(600)
        await ad.click(f'tr[data-s="{A}-2"] [data-a="bot"]'); await ad.wait_for_timeout(1000)
        after = (await db(ad))[f'matches/{mid}/orders/{A}']['o2']
        check(all(after[k] == v for k, v in before.items()) and len(after) == 9, 'handed back: the weeks the bot played are written down, the past unchanged')
        st = await state(P[f'{A}-2'])
        check(st['week'] == 10 and st['step'] == 1, 'the player takes over at week 10')

        print('\n— network cut, reload, two screens')
        await P[f'{A}-3'].evaluate('window.CR_OUTAGE = true')
        await order(P[f'{A}-3'], 7)
        await P[f'{A}-3'].wait_for_timeout(600)
        st = await state(P[f'{A}-3'])
        banner = await P[f'{A}-3'].query_selector('#net-banner')
        check(st['pending'] == 1 and banner is not None, 'network cut: the order stays on the device, a banner says so')
        await P[f'{A}-3'].evaluate('window.CR_OUTAGE = false')
        await P[f'{A}-3'].wait_for_timeout(6500)
        st = await state(P[f'{A}-3'])
        check(st['pending'] == 0 and await P[f'{A}-3'].query_selector('#net-banner') is None, 'network back: the order is sent, the banner goes')
        await week_steps(P[f'{A}-1'])
        await P[f'{A}-1'].reload(); await P[f'{A}-1'].wait_for_timeout(900)
        st = await state(P[f'{A}-1'])
        check(st['screen'] == 'game' and st['step'] == 4, 'a reload mid-week comes back at the same step')
        twin = await ctx.new_page(); watch(twin, 'twin')
        await twin.goto(link(A + '-1')); await twin.wait_for_timeout(800)
        await twin.evaluate('window.CR_OUTAGE = true')
        await order(twin, 33)
        await order(P[f'{A}-1'], 6)
        await twin.evaluate('window.CR_OUTAGE = false'); await twin.wait_for_timeout(6500)
        o1 = (await db(ad))[f'matches/{mid}/orders/{A}']['o1']
        check(o1.get('10') == 6, 'two screens on one seat: the first order of the week wins (6, not 33)')
        await twin.close()
        # a seat opened in the middle of the game: the tour only on a computer that never showed it
        came = []
        for forget in ('', "localStorage.removeItem('cr.tour.v1');"):
            late = await ctx.new_page(); watch(late, 'late'); await late.goto(base + '404.html')
            await late.evaluate("(s) => { Object.keys(localStorage).filter((k) => k.startsWith('cr.seat.cache.') && k.endsWith(s)).forEach((k) => localStorage.removeItem(k)); " + forget + " }", f'{A}-1')
            await late.goto(link(A + '-1')); await late.wait_for_selector('#screen-brief:not(.hidden)'); await late.click('#btn-board'); await late.wait_for_timeout(800)
            came.append((await state(late))['screen'] == 'game' and bool(await late.query_selector('#tour'))); await late.close()
        check(came == [False, True], 'in the middle of a game: no tour for the facilitator who opens a seat, a tour for somebody new to it')
        for s in [f'{A}-2', f'{A}-4', f'{B}-4']: await smart_order(P[s])
        # the player's own weeks, at the bottom of the board: figures, no curve
        await shop.click('#hist > summary'); await shop.wait_for_timeout(300)
        n = await shop.evaluate("[document.querySelectorAll('#hist-body table.hist tbody tr').length, document.querySelectorAll('#hist-body svg').length, document.querySelector('#hist > summary').textContent]")
        check(n[0] >= 9 and n[1] == 0 and f'({n[0]})' in n[2], f'"Your weeks so far": {n[0]} weeks in figures, no curve of the orders'); await shop.click('#hist > summary')

        print('\n— to the end')
        for w in range(11, 13):
            for pg in P.values(): await smart_order(pg)
        await ad.wait_for_timeout(900)
        st = await state(P[f'{A}-4'])
        check(st['screen'] == 'end', 'week 12 ordered: game over')
        t = (await P[f'{A}-4'].inner_text('#screen-end')).lower()
        check('your total cost' in t and 'what everyone ordered' not in t, 'the whole chain stays hidden until the facilitator shows it')
        live = await ctx.new_page(); watch(live, 'live')
        await live.set_viewport_size({'width': 1280, 'height': 720})
        await live.goto(base + f'live.html?m={mid}'); await live.wait_for_timeout(1000)
        lt = await live.inner_text('#v-live')
        check(A.capitalize() in lt and C.capitalize() in lt, 'the live screen ranks every chain')
        await live.screenshot(path=str(OUT / '8-live.png'))
        await ad.click('#b-reveal'); await confirm(ad)
        await P[f'{A}-4'].wait_for_timeout(700)
        t = (await P[f'{A}-4'].inner_text('#screen-end')).lower()
        check('what everyone ordered' in t and 'what happened at the counter' in t, 'shown: the players see the whole chain, and what the customers did')
        rows = await P[f'{A}-4'].eval_on_selector_all('#end-table tbody tr', "e => e.map((r) => [...r.children].map((c) => c.textContent))")
        want = await P[f'{A}-4'].evaluate("(() => { const s = window.CR.G.sim, W = window.CR.G.weeks, big = (a) => Math.max(...a.slice(1, W + 1)); return [s.demand, ...[3, 2, 1, 0].map((k) => s.links[k].order)].map((a) => [(a.slice(1, W + 1).reduce((x, y) => x + y, 0) / W).toFixed(1), String(big(a))]); })()")
        check([r[1:] for r in rows] == want and not await P[f'{A}-4'].query_selector('#screen-end svg polyline'), f'in figures, no curve: those wait for the debrief ({rows[0]}, {rows[-1]})')
        await P[f'{A}-4'].screenshot(path=str(OUT / '9-end-revealed.png'), full_page=True)
        await live.wait_for_timeout(1200)
        check(await live.is_visible('#v-waves'), 'the live screen switches to the waves once the chain is shown')
        await live.screenshot(path=str(OUT / '10-live-waves.png'))

        print('\n— the demo chain, the debrief, the CSV')
        d = await db(ad)
        cC = d.get(f'matches/{mid}/orders/{C}', {})
        check(all(len(cC.get('o' + str(k), {})) == 0 for k in range(1, 5)), 'the all-computer chain writes nothing (every page replays it)')
        res = await ad.inner_text('#r-table')
        check(C.capitalize() in res and '12' in res, 'the all-computer chain kept pace with the room (12 weeks)')
        await ad.screenshot(path=str(OUT / '11-admin-end.png'), full_page=True)
        deb = await ctx.new_page(); watch(deb, 'debrief')
        await deb.goto(base + f'debrief.html?m={mid}'); await deb.wait_for_timeout(900)
        check(await deb.is_visible('#b-rev'), 'debrief step 1 hides the demand until the room has guessed')
        await deb.click('#b-rev'); await deb.wait_for_timeout(400)
        for t in range(2, 5):
            await deb.click(f'.tab[data-t="{t}"]'); await deb.wait_for_timeout(600)
            await deb.screenshot(path=str(OUT / f'12-debrief-{t}.png'), full_page=True)
        txt = await deb.inner_text('#stage')
        check('Typical players' in txt and 'Calm players' in txt and await deb.query_selector('.tab[data-t="5"]') is None, 'debrief: it ends on the bill, beside the two yardsticks played by bots')
        # steps 2 and 3 build their chart one line at a time, from the customers up to the maker
        await deb.click('.tab[data-t="2"]'); await deb.wait_for_timeout(400)
        lines = lambda: deb.evaluate("document.querySelectorAll('#ch2 svg polyline, #ch2 svg path').length")
        hidden = lambda: deb.evaluate("document.querySelectorAll('#stage tr.later').length")
        a = (await lines(), await hidden())
        await deb.keyboard.press('ArrowRight'); await deb.wait_for_timeout(300)
        b = (await lines(), await hidden())
        await deb.click('.bstep[data-b="5"]'); await deb.wait_for_timeout(300)
        c = (await lines(), await hidden())
        await deb.keyboard.press('ArrowRight'); await deb.wait_for_timeout(300)
        t3 = await deb.evaluate("document.querySelector('.tab.on').dataset.t + ':' + document.querySelectorAll('#ch3 svg polyline, #ch3 svg path').length")
        check(a == (1, 4) and b == (2, 3) and c == (5, 0) and t3 == '3:1',
              f'debrief step 2 adds its lines one by one from the customers {a} {b} {c}, then → opens step 3 on the shop alone ({t3})')
        # the results for the players, as a PDF: the match, then one page per chain
        async with deb.expect_download() as dl:
            await deb.click('#b-pdf')
        d = await dl.value
        pdf = open(await d.path(), 'rb').read()
        pages = pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages')
        check(pdf[:5] == b'%PDF-' and pages == 4 and d.suggested_filename.startswith('Chain Reaction results - '),
              f'PDF for the players: {pages} pages (the match and 3 chains), "{d.suggested_filename}"')
        async with deb.expect_download() as dl:
            await deb.click('#b-csv')
        f = await (await dl.value).path()
        lines = open(f, encoding='utf-8-sig').read().splitlines()
        check(lines[0].startswith('chain;product;link;week') and len(lines) == 1 + 3 * 4 * 12, f'CSV: {len(lines) - 1} rows (3 chains x 4 links x 12 weeks)')

        print('\n— restart and remove')
        await ad.click(f'tbody[data-c="{B}"] [data-a="reset"]'); await confirm(ad)
        await P[f'{B}-4'].wait_for_timeout(800)
        st = await state(P[f'{B}-4'])
        check(st['screen'] == 'brief', 'a restarted chain sends its players back to the briefing')
        await ad.click('#b-addchain'); await ad.wait_for_timeout(1200)
        d = await db(ad)
        nchains = len([k for k in d if k.startswith(f'matches/{mid}/chains/')])
        check(nchains == 4, 'a chain added during the match')
        rm = await ad.query_selector_all('[data-a="remove"]')
        check(len(rm) >= 1, 'a chain that has not played can be removed')
        before = len([k for k in d if k.startswith('codes/')])
        await rm[-1].click(); await confirm(ad); await ad.wait_for_timeout(800)
        d = await db(ad)
        check(len([k for k in d if k.startswith('codes/')]) == before - 4, 'removed: its four codes are gone')
        await ad.evaluate('window.print = () => { window.__printed = 1; }')
        await ad.click('#b-cards'); await ad.click('.modal [data-one]'); await ad.wait_for_function('window.__printed')
        cards = await ad.query_selector_all('#cards .tcard')
        check(len(cards) == 5, f'seat cards: one per human seat ({len(cards)})')

        print('\n— a practice game')
        solo = await ctx.new_page(); watch(solo, 'solo')
        await solo.goto(base + 'play.html?solo'); await solo.wait_for_timeout(400)
        await solo.click('#solo-products button[data-p="watches"]'); await solo.click('#solo-links button[data-l="0"]')
        await solo.click('#btn-solo-go'); await solo.wait_for_timeout(200); await solo.click('#btn-board'); await solo.wait_for_timeout(800)
        check(await solo.is_visible('#tour') and not await solo.is_checked('#g-fast'), 'a practice game too opens on the tour, Fast off'); await solo.click('#tour-skip'); await solo.wait_for_timeout(200)
        await solo.wait_for_timeout(1500); check((await state(solo))['step'] == 1, 'nothing moves by itself')
        await solo.check('#g-fast'); await solo.wait_for_timeout(3000)
        st = await state(solo)
        check(st['step'] == 4, 'fast mode plays steps 1 to 3 by itself')
        await solo.uncheck('#g-fast')
        for w in range(36):
            await smart_order(solo)
        await solo.wait_for_timeout(500)
        st = await state(solo)
        t = (await solo.inner_text('#screen-end')).lower()
        check(st['screen'] == 'end' and 'what everyone ordered' in t, 'practice: 36 weeks, then the whole chain at once')
        await solo.screenshot(path=str(OUT / '13-practice-end.png'), full_page=True)

        await br.close()
    srv.shutdown()
    check(not ERRORS, 'no page errors' + ('' if not ERRORS else ': ' + ' | '.join(ERRORS[:5])))
    print('\n' + ('ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED'))
    sys.exit(1 if FAILS else 0)

if __name__ == '__main__': asyncio.run(main())
