"""Screenshots of the real screens for the admin guide.
Runs the site on the local backend (no Firebase), signs in as a plain admin
(named by a super admin first), creates a match and plays it to the end.
Usage: python3 guide_shots.py /path/to/chainreaction/public /path/to/out
"""
import asyncio, json, http.server, socketserver, threading, functools, pathlib, sys
from playwright.async_api import async_playwright

PUBLIC = pathlib.Path(sys.argv[1]).resolve()
OUT = pathlib.Path(sys.argv[2]).resolve(); OUT.mkdir(parents=True, exist_ok=True)

# local backend, but the addresses shown are the real site's
CONFIG = (b"export const FIREBASE_CONFIG = { apiKey: 'PASTE-GUIDE' };\n"
          b"export const PUBLIC_HOST = 'chain-reaction-rg.web.app';\n"
          b"export const PROJECT_HOSTS = ['127.0.0.1'];\n")
HIDE = '#mode-banner{display:none !important;} .toast{display:none !important;}'

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def do_GET(self):
        if self.path.split('?')[0].endswith('/js/config.js'):
            self.send_response(200); self.send_header('Content-Type', 'text/javascript')
            self.send_header('Content-Length', str(len(CONFIG))); self.end_headers(); self.wfile.write(CONFIG); return
        super().do_GET()

def serve():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(H, directory=str(PUBLIC)))
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv.server_address[1]

ERRORS = []
async def newpage(ctx, name):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: ERRORS.append(name + ': ' + str(e)))
    await pg.add_init_script("document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = "
                             + json.dumps(HIDE) + "; document.head.appendChild(s); });")
    return pg

async def shot(target, name, **kw):
    await target.screenshot(path=str(OUT / (name + '.jpg')), type='jpeg', quality=86, **kw)
    print('  ' + name)

async def db(pg):
    return json.loads(await pg.evaluate("localStorage.getItem('cr.localdb.v1')") or '{}')

async def week_steps(pg):
    for _ in range(3):
        b = await pg.query_selector('#b-next')
        if not b: return
        await b.click(); await pg.wait_for_timeout(30)

ALPHA = {}
def human(inc, stock, back, a=0.5):
    return max(0, round(inc + a * (12 - stock + back)))

async def smart_order(pg):
    await week_steps(pg)
    if not await pg.query_selector('#in-order'): return False
    v = await pg.evaluate('(() => { const G = window.CR.G; const x = G.sim.links[G.link]; const w = G.week; return [x.inc[w], x.stock[w], x.back[w]]; })()')
    await pg.fill('#in-order', str(human(*v, ALPHA.get(pg, 0.5)))); await pg.click('#b-order'); await pg.click('#b-confirm'); await pg.wait_for_timeout(90)
    return True

async def confirm(pg):
    await pg.wait_for_selector('.modal [data-ok]', timeout=3000)
    await pg.click('.modal [data-ok]'); await pg.wait_for_timeout(500)

async def main():
    port = serve(); base = f'http://127.0.0.1:{port}/'
    async with async_playwright() as pw:
        br = await pw.chromium.launch()
        ctx = await br.new_context(viewport={'width': 1500, 'height': 900}, device_scale_factor=2)
        ad = await newpage(ctx, 'admin')
        await ad.goto(base + 'admin.html'); await ad.wait_for_timeout(500)
        # the super admin names an admin
        await ad.fill('#bo-name', 'Roberto'); await ad.fill('#bo-email', 'roberto'); await ad.fill('#bo-pass', 'secret1')
        await ad.click('#bo-go'); await ad.wait_for_timeout(800)
        await ad.click('#btn-users'); await ad.wait_for_timeout(300)
        await ad.fill('#u-name', 'Marie'); await ad.fill('#u-email', 'marie'); await ad.fill('#u-pass', 'tulip-42')
        await ad.click('.modal [data-ok]'); await ad.wait_for_timeout(900)
        await ad.click('.modal [data-x]'); await ad.wait_for_timeout(200)
        await ad.click('#btn-logout'); await ad.wait_for_timeout(700)
        # Marie signs in
        await ad.fill('#li-email', 'marie'); await ad.fill('#li-pass', 'tulip-42')
        await shot(ad, '01-signin')
        await ad.click('#li-go'); await ad.wait_for_timeout(900)
        await shot(ad, '02-console-empty')
        # a new match
        await ad.click('#btn-new'); await ad.wait_for_timeout(300)
        await ad.fill('#nm-name', 'Ops seminar — 15 January — room A'); await ad.fill('#nm-n', '3')
        await ad.select_option('#nm-prod', 'bag'); await ad.wait_for_timeout(200)
        await shot(await ad.query_selector('.modal'), '03-new-match')
        await ad.click('#nm-pedit'); await ad.wait_for_timeout(400)
        m2 = await ad.query_selector('#modal-root > .modal-back:last-child .modal')
        await shot(m2, '04-params-top')
        dem = await ad.query_selector('#modal-root > .modal-back:last-child h3.psec:nth-of-type(4)')
        await ad.evaluate("() => { const h = [...document.querySelectorAll('#modal-root > .modal-back:last-child h3.psec')].find(x => /demand/i.test(x.textContent)); h.scrollIntoView(); }")
        await ad.wait_for_timeout(300)
        await shot(ad, '05-params-demand')
        await ad.click('#modal-root > .modal-back:last-child [data-x]'); await ad.wait_for_timeout(300)
        await ad.fill('#nm-weeks', '20')                      # shorter, for the screenshots
        await ad.click('#modal-root > .modal-back:last-child [data-ok]'); await ad.wait_for_timeout(2000)
        d = await db(ad)
        codes = sorted(k.split('/')[1] for k in d if k.startswith('codes/'))
        chains = sorted(set(c.split('-')[0] for c in codes), key=lambda c: codes.index(c + '-1'))
        mid = d['codes/' + codes[0]]['match']
        order_ = [c for c in json.loads(json.dumps(chains))]
        A, B, C = order_[0], order_[1], order_[2]
        # chain B: the computer plays the maker; chain C: the computer plays everything
        await ad.click(f'tr[data-s="{B}-1"] [data-a="bot"]'); await ad.wait_for_timeout(200)
        for k in range(4):
            await ad.click(f'tr[data-s="{C}-{k+1}"] [data-a="bot"]'); await ad.wait_for_timeout(200)
        await ad.wait_for_timeout(600)
        await shot(ad, '06-console-lobby', full_page=True)
        cards = await ad.query_selector_all('#m-view > .card')
        await shot(cards[0], '06a-match-card'); await shot(cards[1], '06b-chains-card')
        # seats join
        P = {}
        names = ['Anne', 'Marco', 'Léa', 'Tom', 'Inès', 'Hugo', 'Sara']
        seats = [f'{A}-1', f'{A}-2', f'{A}-3', f'{A}-4', f'{B}-2', f'{B}-3', f'{B}-4']
        for i, s in enumerate(seats):
            pg = await newpage(ctx, s)
            await pg.goto(base + f'play.html?code={s}'); await pg.wait_for_timeout(600)
            await pg.set_viewport_size({'width': 1360, 'height': 860})
            P[s] = pg; ALPHA[pg] = [0.35, 0.8, 0.5, 0.65, 0.3, 0.9, 0.45][i]
        await shot(P[f'{A}-3'], '07-briefing', full_page=True)
        for i, s in enumerate(seats):
            await P[s].fill('#in-name', names[i]); await P[s].click('#btn-board'); await P[s].wait_for_timeout(150)
        first = P[seats[0]]
        await first.wait_for_timeout(900)
        # the tour's fourth step: the order and its keys
        await first.click('#tour-next'); await first.click('#tour-next'); await first.click('#tour-next'); await first.wait_for_timeout(600)
        await shot(first, '08-tour')
        for s in seats: await P[s].click('#tour-skip'); await P[s].wait_for_timeout(150)
        await first.wait_for_timeout(600)
        await shot(first, '08-board-maker')
        await shot(P[f'{A}-3'], '08-board-week1')
        await shot(P[f'{A}-4'], '08-board-shop')
        for s in seats: await smart_order(P[s])
        await ad.wait_for_timeout(800)
        await shot(ad, '09-console-ready', full_page=True)
        await ad.click('#b-start'); await confirm(ad)
        # a few weeks; the regional hub of chain A is slow at week 6
        for w in range(2, 6):
            for s in seats: await smart_order(P[s])
        for s in seats:
            if s != f'{A}-3': await smart_order(P[s])
        await ad.wait_for_timeout(900)
        await shot(ad, '10-console-running', full_page=True)
        cards = await ad.query_selector_all('#m-view > .card')
        await shot(cards[0], '10a-match-card'); await shot(cards[1], '10b-chains-card')
        await P[f'{A}-1'].wait_for_timeout(300)
        await shot(P[f'{A}-1'], '11-player-waiting')
        await smart_order(P[f'{A}-3'])
        live = await newpage(ctx, 'live')
        await live.set_viewport_size({'width': 1280, 'height': 720})
        await live.goto(base + f'live.html?m={mid}'); await live.wait_for_timeout(1200)
        for w in range(7, 21):
            for s in seats: await smart_order(P[s])
            if w == 12:
                await live.wait_for_timeout(900); await shot(live, '12-live')
        await ad.wait_for_timeout(1200)
        await shot(P[f'{A}-4'], '13-end-hidden', full_page=True)
        await ad.click('#b-reveal'); await confirm(ad)
        await P[f'{A}-4'].wait_for_timeout(900)
        await shot(P[f'{A}-4'], '14-end-revealed', full_page=True)
        await live.wait_for_timeout(1500)
        await shot(live, '15-live-waves')
        await shot(ad, '16-console-end', full_page=True)
        deb = await newpage(ctx, 'debrief')
        await deb.set_viewport_size({'width': 1280, 'height': 800})
        await deb.goto(base + f'debrief.html?m={mid}'); await deb.wait_for_timeout(1000)
        await shot(deb, '17-debrief-1-hidden')
        await deb.click('#b-rev'); await deb.wait_for_timeout(600)
        await shot(deb, '17-debrief-1')
        for t in range(2, 6):
            await deb.click(f'.tab[data-t="{t}"]'); await deb.wait_for_timeout(700)
            if t == 2:        # step 2 halfway through its build: the customers, the shop, the hub
                for _ in range(2): await deb.keyboard.press('ArrowRight'); await deb.wait_for_timeout(1700)
            await shot(deb, f'17-debrief-{t}', full_page=True)
        # the seat cards, as printed
        await ad.evaluate('window.print = () => { window.__printed = 1; }')
        await ad.click('#b-cards'); await ad.click('.modal [data-one]'); await ad.wait_for_function('window.__printed')
        await ad.emulate_media(media='print'); await ad.wait_for_timeout(300)
        # the card of a middle link, cut out along its crosses
        card = await ad.query_selector('#cards .tcard:nth-child(3)')
        if card: await shot(card, '18-seat-card')
        await ad.emulate_media(media='screen')
        print('errors:', ERRORS[:6])
        await br.close()

asyncio.run(main())
