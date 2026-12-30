"""Signing in, on the LOCAL backend: the login alone (typed, by a link, or read
from the card by the webcam), the seat cards, one computer used for several
games, two players on one seat, and a match made when seats had a password.
Shorter than tests/e2e.py, which plays a whole match (it lends the helpers).

  python3 tests/login.py
"""
import asyncio, json, math, re, sys
from playwright.async_api import async_playwright
from e2e import OUT, FAILS, ERRORS, T, serve, check, watch, db, state, order, confirm

typed = lambda s: s.replace('-', '').lower()

CAM = OUT / 'camera.y4m'      # what the fake webcam films
def film(rows, turn=9, unit=8, w=640, h=480):
    """A card held a little askew in front of the webcam: the code `rows` (True = dark) on white paper, before a grey room."""
    c, s, n, y_ = math.cos(math.radians(turn)), math.sin(math.radians(turn)), len(rows), bytearray(); half = (n / 2 + 5) * unit
    for y in range(h):
        for x in range(w):
            u, v = (x - w / 2) * c + (y - h / 2) * s, (y - h / 2) * c - (x - w / 2) * s
            i, j = math.floor(u / unit + n / 2), math.floor(v / unit + n / 2)
            y_.append(118 + (x >> 5) if abs(u) > half or abs(v) > half else 34 if 0 <= i < n and 0 <= j < n and rows[j][i] else 226)
    frame = b'FRAME\n' + bytes(y_) + bytes([128]) * (w * h // 2)
    CAM.write_bytes(b'YUV4MPEG2 W%d H%d F10:1 Ip A1:1 C420jpeg\n' % (w, h) + frame * 10)

SESS = "JSON.parse(sessionStorage.getItem('cr.seat.session.v1') || 'null')"
async def new_match(ad, name, n, prod='bag'):
    await ad.bring_to_front(); await ad.click('#btn-new'); await ad.fill('#nm-name', name); await ad.fill('#nm-n', str(n)); await ad.select_option('#nm-prod', prod)
    before = {k for k in await db(ad) if k.startswith('codes/')}
    await ad.click('.modal [data-ok]'); await ad.wait_for_selector('.modal', state='detached'); await ad.wait_for_timeout(500)
    return sorted(k.split('/')[1] for k in await db(ad) if k.startswith('codes/') and k not in before)
async def screen(p): return (await state(p))['screen']
async def on_brief(p): await p.wait_for_selector('#screen-brief:not(.hidden)', timeout=15000); await p.wait_for_timeout(150)
async def card(p, code):
    """the login of a card, typed on the sign-in screen"""
    await p.fill('#in-code', typed(code)); await p.click('#btn-login')
async def board(p, name):
    """from the briefing to the board; tells whether the tour came"""
    if await p.query_selector('#in-name'): await p.fill('#in-name', name)
    await p.click('#btn-board'); await p.wait_for_timeout(700)
    if not await p.query_selector('#tour-skip'): return False
    await p.click('#tour-skip'); await p.wait_for_timeout(300); return True
async def leave(p, sel='#g-signout'):
    await p.click(sel); await p.click('#b-leave'); await p.wait_for_selector('#login-card:not(.hidden)', timeout=8000); await p.wait_for_timeout(300)
async def offered(p): return await p.inner_text('#btn-rejoin') if await p.is_visible('#again') else None
async def by_address(p, base):
    """what Play on the home page does: the players' page reached by its address"""
    await p.goto(base); await p.click('.play'); await p.wait_for_timeout(600)

async def main():
    srv, port = serve(); base = f'http://127.0.0.1:{port}/'
    async with async_playwright() as pwr:
        film([[False]])                         # the camera has to film something from the start
        # the whole browser, not the headless shell: it has the fake webcam
        br = await pwr.chromium.launch(channel='chromium', args=['--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={CAM}'])
        ctx = await br.new_context(viewport={'width':1440, 'height':900}, permissions=['camera'])
        ad = await ctx.new_page(); watch(ad, 'admin'); await ad.goto(base + 'admin.html'); await ad.wait_for_selector('#v-boot:not(.hidden)')
        for k, v in (('#bo-name', 'Roberto'), ('#bo-email', 'roberto'), ('#bo-pass', 'secret1')): await ad.fill(k, v)
        await ad.click('#bo-go'); await ad.wait_for_selector('#v-main:not(.hidden)')
        one = await new_match(ad, 'Morning session', 2); two = await new_match(ad, 'Afternoon session', 1, 'champagne')
        d = await db(ad); m1, m2 = d['codes/' + one[0]]['match'], d['codes/' + two[0]]['match']
        A, B = one[0][:-2], one[4][:-2]

        print('\n— the home page and the login')
        H = await ctx.new_page(); watch(H, 'home'); await H.goto(base)
        links = await H.eval_on_selector_all('a', 'e => e.map((x) => x.getAttribute("href"))')
        check(links == ['play.html', 'play.html?solo'] and await H.inner_text('.play b') == 'Play' and 'assword' not in await H.inner_text('body'),
              'the home page: Play, a quiet way to practise alone, no way to the console')
        await H.screenshot(path=str(OUT / '20-home.png')); await H.click('.play'); await H.wait_for_selector('#login-card:not(.hidden)')
        check(await H.evaluate('document.activeElement.id') == 'in-code' and await H.query_selector('#in-pass') is None, 'one field, the login, ready to be typed; no password')
        n0 = await H.evaluate("Object.keys(sessionStorage).length")
        await H.fill('#in-code', 'hello'); await H.press('#in-code', 'Enter'); await H.wait_for_timeout(300)
        t = await H.inner_text('#login-error')
        check('Unknown login' in t and await H.evaluate("document.activeElement.id") == 'in-code' and await H.evaluate("Object.keys(sessionStorage).length") == n0,
              'something that is not a login: said at once, the field ready again, no account made for it')
        sloppy = ' ' + A.title() + ' 02 '
        await H.fill('#in-code', sloppy); await H.press('#in-code', 'Enter'); await on_brief(H)
        t = T(await H.inner_text('#screen-brief'))
        check((await H.evaluate(SESS)) == { 'm':m1, 's':A + '-2' } and 'Central warehouse' in t, f'"{sloppy}" and Enter let the player in, and the briefing says who they are: Central warehouse')
        await H.close()

        print('\n— the card shown to the camera')
        code_of = lambda text: ad.evaluate("(t) => import('./js/qr.js').then((m) => m.qrMatrix(t))", text)
        K = await ctx.new_page(); watch(K, 'camera'); await K.goto(base + 'play.html'); await K.wait_for_selector('#scan-offer:not(.hidden)')
        check(await K.is_visible('#in-code'), 'a computer with a camera: scan the card, or type its login')
        await K.screenshot(path=str(OUT / '21-login-camera.png'))
        film(await code_of('HELLO-YOU')); await K.click('#btn-scan'); await K.wait_for_selector('#scan-box:not(.hidden)')
        await K.wait_for_function("document.getElementById('scan-msg').textContent.includes('not a card of this game')", timeout=15000)
        check(await K.is_hidden('#in-code'), 'another code: it says it is not a card of the game, and goes on looking')
        await K.screenshot(path=str(OUT / '22-scan.png'))
        await K.keyboard.press('Escape'); await K.wait_for_function("document.getElementById('scan-cam').srcObject === null", timeout=3000)
        check(await K.is_hidden('#scan-box') and await K.is_visible('#in-code'), 'Esc gives the field back and switches the camera off')
        film(await code_of(A + '-4'), turn=-14); await K.wait_for_timeout(300); await K.click('#btn-scan'); await on_brief(K)
        check((await K.evaluate(SESS))['s'] == A + '-4' and 'Boutique' in await K.inner_text('#screen-brief'), 'the card shown to the camera opens the right role: ' + typed(A + '-4') + ', the Boutique')
        await K.close()
        N = await ctx.new_page(); watch(N, 'blocked')
        await N.add_init_script("navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }")
        await N.goto(base + 'play.html'); await N.wait_for_selector('#scan-offer:not(.hidden)'); await N.click('#btn-scan'); await N.wait_for_timeout(300)
        check('blocked' in await N.inner_text('#login-error') and await N.is_visible('#in-code'), 'a camera the company blocks: it says so, the login is typed')
        await N.close()

        print('\n— one seat, two players')
        X = await br.new_context(viewport={'width':1366, 'height':768}); await X.add_init_script("navigator.mediaDevices && (navigator.mediaDevices.enumerateDevices = async () => [])")
        # another computer: another browser profile over the same (local) data
        store = await ad.evaluate("localStorage.getItem('cr.localdb.v1')")
        P1 = await ctx.new_page(); watch(P1, 'marie'); await P1.goto(base + 'play.html'); await P1.wait_for_selector('#login-card:not(.hidden)')
        await card(P1, A + '-1'); await on_brief(P1); check(await board(P1, 'Marie') and not await P1.is_checked('#g-fast'), 'week 1: Marie is shown around the board, and Fast is off'); await P1.wait_for_timeout(400)
        seen = (await db(ad)).get(f'matches/{m1}/seen/{A}-1'); check(bool(seen) and seen.get('name') == 'Marie', 'Marie plays the Atelier: the console knows she is there')
        store = await ad.evaluate("localStorage.getItem('cr.localdb.v1')")
        P2 = await X.new_page(); watch(P2, 'paul'); await P2.goto(base); await P2.evaluate("(v) => localStorage.setItem('cr.localdb.v1', v)", store)
        await P2.goto(base + 'play.html'); await P2.wait_for_selector('#login-card:not(.hidden)'); check(await P2.is_hidden('#btn-scan'), 'no camera, no button: the login is typed')
        await card(P2, A + '-1'); await P2.wait_for_selector('#taken-card:not(.hidden)', timeout=5000)
        t = T(await P2.inner_text('#taken-card')); await P2.screenshot(path=str(OUT / '23-seat-taken.png'))
        check('The Atelier is already being played' in t and 'Marie is playing it on another computer, in chain ' + A.title() in t and typed(A + '-1') in t, 'the number typed wrong opens the role of a partner: Paul is told who plays it before he takes it')
        await P2.click('#btn-taken-back'); check(await P2.is_visible('#in-code') and await P2.evaluate('document.activeElement.id') == 'in-code' and await P2.evaluate(SESS) is None, 'he types his login again')
        await card(P2, A + '-3'); await on_brief(P2); check('Regional hub' in await P2.inner_text('#screen-brief'), 'his own role, nobody there: straight in')
        P3 = await X.new_page(); watch(P3, 'marie again'); await P3.goto(base + 'play.html'); await card(P3, A + '-1'); await P3.wait_for_selector('#taken-card:not(.hidden)'); await P3.click('#btn-taken-go'); await on_brief(P3)
        check((await P3.evaluate(SESS))['s'] == A + '-1', 'Marie changes computer: "Yes, it is my seat" lets her in')
        P4 = await X.new_page(); watch(P4, 'play'); await P4.goto(base + 'play.html?code=' + typed(A + '-1')); await on_brief(P4); check(True, 'by a link (the facilitator\'s Play), nobody is asked')
        await X.close()

        print('\n— one computer, another game')
        await P1.check('#g-fast'); await P1.wait_for_function('window.CR.state().step === 4', timeout=6000); await order(P1, 4); await P1.wait_for_timeout(300)
        await P1.reload(); await P1.wait_for_timeout(1300); check(await screen(P1) == 'game' and await P1.is_checked('#g-fast') and not await P1.query_selector('#tour'), 'a page reloaded goes straight on with its seat: Fast as Marie left it, no second tour')
        await by_address(P1, base)
        check(await P1.is_visible('#login-card') and A.title() in (await offered(P1) or '') and 'Morning session' in (await offered(P1) or ''), 'Play on the home page: the sign-in screen, and one line to go on: "' + str(await offered(P1)) + '"')
        await P1.screenshot(path=str(OUT / '24-continue.png'))
        await P1.click('#btn-rejoin'); await P1.wait_for_timeout(700); check(await screen(P1) == 'game' and (await state(P1))['next'][0] == 2, 'that line comes back to the board, the order kept')
        uid = await P1.evaluate("JSON.stringify(sessionStorage)")
        await leave(P1)
        check(await P1.evaluate(SESS) is None and 'Atelier' in (await offered(P1) or ''), 'Sign out, next to the name of the chain: the next player can sit down')
        await card(P1, two[3]); await on_brief(P1); t = T(await P1.inner_text('#screen-brief'))
        check((await P1.evaluate(SESS)) == { 'm':m2, 's':two[3] } and 'Wine shop' in t and 'Afternoon session' in await P1.inner_text('#screen-brief, body'), 'the card of the afternoon: another match, another role, nothing left of the morning')
        accounts = {k.split('/')[-1] for k in await db(ad) if '/claims/' in k}
        mine = [k for k, v in (await db(ad)).items() if '/claims/' in k and v['seat'] in (A + '-1', two[3])]
        check(len({k.split('/')[-1] for k in mine}) < len(mine), 'and the same anonymous account: Firebase allows a hundred new ones an hour in a room')
        toured = await board(P1, 'Zoe'); st0 = await state(P1); await P1.wait_for_timeout(1900); st1 = await state(P1)
        check(toured and not await P1.is_checked('#g-fast') and st0['step'] == st1['step'] == 1, 'Zoe is shown around too, and her steps wait for her: Marie\'s Fast stayed with Marie\'s seat'); await order(P1, 6)
        d = await db(ad); check(d[f'matches/{m1}/orders/{A}']['o1'] == {'1':4} and d[f'matches/{m2}/orders/{two[0][:-2]}']['o4'] == {'1':6}, 'each order in its own game')
        await leave(P1); await card(P1, A + '-1'); await P1.wait_for_timeout(700)
        check(await P1.is_hidden('#taken-card') and await screen(P1) in ('brief', 'game') and (await state(P1))['next'][0] == 2 and await P1.is_checked('#g-fast'), 'back to the morning\'s card on the same computer: no question, the order and Fast still there')
        # the chain restarted: a new game, so the briefing, the tour and Fast off - and once more in the middle of the tour
        restart = lambda: ad.click(f'tbody[data-c="{A}"] [data-a="reset"]')
        await ad.bring_to_front(); await ad.click('#mlist >> text=Morning session'); await ad.wait_for_timeout(600); await restart(); await confirm(ad); await on_brief(P1)
        await P1.click('#btn-board'); await P1.wait_for_timeout(700); shown = bool(await P1.query_selector('#tour')); await ad.wait_for_timeout(1100); await restart(); await confirm(ad); await on_brief(P1)
        check(shown and not await P1.query_selector('#tour'), 'the chain restarted: the tour again; restarted in the middle of it, the tour makes way for the briefing')
        check(await board(P1, 'Marie') and not await P1.is_checked('#g-fast') and await P1.is_visible('#b-next'), 'a game started again starts like a new one: shown around, Fast off')
        # a seat taken away forgets itself: the chain removed under a player who has not ordered
        await P1.close(); Q = await ctx.new_page(); watch(Q, 'removed'); await Q.goto(base + 'play.html?code=' + typed(B + '-2')); await on_brief(Q)
        await ad.bring_to_front(); await ad.click('#mlist >> text=Morning session'); await ad.wait_for_timeout(600)
        await ad.click(f'tbody[data-c="{B}"] [data-a="remove"]'); await confirm(ad); await Q.wait_for_timeout(900)
        check(await Q.is_visible('#login-card') and B.title() not in (await offered(Q) or ''), 'the facilitator removes a chain: its players are back at the sign-in, which does not offer that seat')
        await Q.close()

        print('\n— a match made when seats had a password')
        await ad.evaluate("""([m, c]) => { const k = 'cr.localdb.v1', d = JSON.parse(localStorage.getItem(k)); for(const s of [1, 2, 3, 4]) d['matches/' + m + '/secrets/' + c + '-' + s].pass = 'cedar3' + s;
            delete d['matches/' + m].loginOnly; localStorage.setItem(k, JSON.stringify(d)); }""", [m2, two[0][:-2]])
        O = await ctx.new_page(); watch(O, 'old link'); await O.goto(base + 'play.html?code=' + two[0] + '&key=cedar31'); await on_brief(O)
        check('key=' not in O.url and (await O.evaluate(SESS))['s'] == two[0], 'a link sent with its password still signs in, the password out of the address')
        await O.close(); O = await ctx.new_page(); await O.goto(base + 'play.html'); await card(O, two[1]); await O.wait_for_selector('#login-error:not(.hidden)')
        check('not open yet' in await O.inner_text('#login-error'), 'its login alone: "' + (await O.inner_text('#login-error'))[:70] + '…"')
        await ad.reload(); await ad.wait_for_selector('#v-main:not(.hidden)'); await ad.wait_for_timeout(400); await ad.click('#mlist >> text=Afternoon session'); await ad.wait_for_timeout(1200)
        d = await db(ad); check(d['matches/' + m2].get('loginOnly') is True and all(d[f'matches/{m2}/secrets/{s}']['pass'] == typed(s) for s in two), 'an admin opens the match once: its logins work alone')
        await card(O, two[1]); await on_brief(O); check((await O.evaluate(SESS))['s'] == two[1], 'the same login now lets the player in'); await O.close()

        print('\n— the cards')
        await ad.click('#mlist >> text=Morning session'); await ad.wait_for_timeout(600); await ad.click('#b-addchain'); await ad.wait_for_timeout(900)
        await ad.evaluate('window.__asked = 0; window.print = () => { window.__asked++; }')
        await ad.click('#b-cards'); await ad.wait_for_selector('.modal [data-ok]'); t = await ad.inner_text('.modal')
        check('two-sided' in t and 'long edge' in t and '8 cards on 1 A4 sheet' in t, 'before printing, it says how to set the printer')
        await ad.click('.modal [data-ok]'); await ad.wait_for_function('window.__asked > 0'); await ad.emulate_media(media='print')
        CARDS = """() => [...document.querySelectorAll('.tpage')].map((pg) => { const w = pg.getBoundingClientRect(), mid = w.left + w.width / 2;
            return { back:pg.classList.contains('back'), cuts:pg.querySelectorAll('.cut > svg').length, cards:[...pg.querySelectorAll('.tcard:not(.none)')].map((c) => { const r = c.getBoundingClientRect(), t = (q) => c.querySelector(q).textContent;
              const over = [...c.querySelectorAll('*')].some((e) => { const q = e.getBoundingClientRect(); return q.width && !e.closest('svg') && (q.right > r.right - 10 || q.bottom > r.bottom - 6 || q.left < r.left + 10); })
                || [...c.querySelectorAll('.b, .nm, .val')].some((e) => e.scrollWidth > e.clientWidth + 1);
              const lab = c.querySelector('.who .lab').getBoundingClientRect(), pl = c.querySelector('.place').getBoundingClientRect();
              return { x:(r.left + r.right) / 2 - mid, y:r.top - w.top, role:t('.nm'), chain:t('.ch'), login:t('.val'), url:t('.url'), on:[...c.querySelectorAll('.place svg')].findIndex((s) => s.classList.contains('on')), over:over || pl.bottom > lab.top }; }) }; })"""
        pg = await ad.evaluate(CARDS); front, back = pg[0]['cards'], {c['login']: c for c in pg[1]['cards']}
        check([p['back'] for p in pg] == [False, True] and len(front) == 8 and [p['cuts'] for p in pg] == [15, 0] and not any(c['over'] for p in pg for c in p['cards']), 'two chains, one sheet: 8 cards and their backs, nothing cut, a small cross at each corner of the fronts only')
        check([c['role'] for c in front[:4]] == ['Atelier', 'Central warehouse', 'Regional hub', 'Boutique'] and [c['on'] for c in front] == [0, 1, 2, 3] * 2 and all(c['login'] == typed(c['chain'].replace('Chain ', '')) + str(c['on'] + 1) for c in front),
              'each card says the role first, its chain and its place in it, then the login: ' + ', '.join(c['role'] + ' ' + c['login'] for c in front[:4]))
        check(all(c['login'] in back and back[c['login']]['role'] == c['role'] and abs(c['x'] + back[c['login']]['x']) < 1 and abs(c['x']) > 50 and abs(c['y'] - back[c['login']]['y']) < 1 for c in front), 'behind every card, once the sheet is turned on its long edge, the same seat')
        read = await ad.evaluate('''async () => { const { reader, loginOf } = await import('./js/scan.js'); const read = await reader(), out = [];
            for(const c of document.querySelectorAll('.tcard:not(.none)')){
              const im = new Image(); await new Promise((r) => { im.onload = r; im.src = 'data:image/svg+xml,' + encodeURIComponent(c.querySelector('.qr').outerHTML.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="232" height="232"')); });
              const cv = document.createElement('canvas'); cv.width = cv.height = 232; const g = cv.getContext('2d'); g.drawImage(im, 0, 0);
              out.push([c.querySelector('.val').textContent, String(loginOf(await read(g.getImageData(0, 0, 232, 232)))).replace('-', '').toLowerCase()]); }
            return out; }''')
        check(len(read) == 16 and all(a == b for a, b in read), 'the code of every card, on both faces, reads as the login printed beside it')
        check(all(c['url'] == base[7:-1] or c['url'] == base for c in front) and 'assword' not in await ad.evaluate("document.getElementById('cards').textContent"), 'the bare address of the site at the bottom, no password: ' + front[0]['url'])
        pdf = await ad.pdf(prefer_css_page_size=True, print_background=False); check(len(re.findall(rb'/Type\s*/Page[^s]', pdf)) == 2, 'on paper: one sheet, two faces')
        (OUT / 'seat-cards.pdf').write_bytes(pdf)
        await br.close()
    srv.shutdown()
    check(not ERRORS, 'no page errors' + ('' if not ERRORS else ': ' + ' | '.join(ERRORS[:5])))
    print('\n' + ('ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED')); sys.exit(1 if FAILS else 0)

asyncio.run(main())
