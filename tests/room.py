"""Who listens to what, on the LOCAL backend: the live screen fed by the console, the
players' pages that listen to their chain only while they wait for it, the room opened
by the facilitators' pages - or, with all of them closed, by the clock -, a page
reloaded without network, and what the real Firebase library answers without one.

  python3 tests/room.py                       (3 min; tests/quota.py counts a whole match)
"""
import asyncio, re, sys
from playwright.async_api import async_playwright
from e2e import ROOT, FAILS, ERRORS, T, serve, check, watch, db, state, order, confirm
from quota import COUNT

heard = lambda p, what: p.evaluate("(w) => (window.__ops || []).filter((o) => o.k !== 'write' && o.p.includes(w)).reduce((a, o) => a + o.n, 0)", what)
async def tick(ad, chain): await ad.click(f'tbody[data-c="{chain}"] [data-c="wait"]'); await ad.wait_for_timeout(250)
async def week(pages, q=4):
    for p in pages: await order(p, q)
    await pages[0].wait_for_timeout(400)

async def main():
    srv, port = serve(); base = f'http://127.0.0.1:{port}/'; js = ROOT / 'public' / 'js'
    store = re.sub(r"\? makeLocal\(opts\) :", "? __count(makeLocal(opts)) :", (js / 'store.js').read_text(encoding='utf-8')) + COUNT
    soon = dict(LOOK_ROOM=9000, LOOK_ROOM_ALONE=800, LOOK_IDLE=9000, TICK=3000)                 # a minute, 15 s, 3 minutes and a minute in a room
    play = re.sub(r'\b(LOOK_ROOM_ALONE|LOOK_ROOM|LOOK_IDLE|TICK) = (\d+)', lambda m: f'{m[1]} = {soon[m[1]]}', (js / 'play.js').read_text(encoding='utf-8'))
    async with async_playwright() as pw:
        br = await pw.chromium.launch(); ctx = await br.new_context(viewport={'width':1440, 'height':900})
        await ctx.add_init_script("try{ localStorage.setItem('cr.tour.v1', '1') }catch(e){}")
        await ctx.route('**/js/store.js', lambda r: r.fulfill(body=store, content_type='text/javascript')); await ctx.route('**/js/play.js', lambda r: r.fulfill(body=play, content_type='text/javascript'))
        ad = await ctx.new_page(); watch(ad, 'console'); await ad.goto(base + 'admin.html'); await ad.wait_for_selector('#v-boot:not(.hidden)')
        for k, v in (('#bo-name', 'Roberto'), ('#bo-email', 'roberto'), ('#bo-pass', 'secret1')): await ad.fill(k, v)
        await ad.click('#bo-go'); await ad.wait_for_selector('#v-main:not(.hidden)'); await ad.click('#btn-new'); await ad.fill('#nm-name', 'Room'); await ad.fill('#nm-n', '2'); await ad.fill('#nm-weeks', '14'); await ad.click('.modal [data-ok]')
        await ad.wait_for_function('document.querySelectorAll("#c-table tbody[data-c]").length === 2'); await ad.wait_for_timeout(500)
        d = await db(ad); codes = sorted(k.split('/')[1] for k in d if k.startswith('codes/')); mid = d['codes/' + codes[0]]['match']; A, B = codes[0][:-2], codes[4][:-2]; at = f'matches/{mid}'
        P = {}
        for c in codes:
            p = await ctx.new_page(); watch(p, c); await p.goto(base + 'play.html?code=' + c.replace('-', '').lower()); await p.wait_for_selector('#screen-brief:not(.hidden)'); await p.click('#btn-board'); P[c] = p
        a, b = [P[f'{A}-{k}'] for k in (1, 2, 3, 4)], [P[f'{B}-{k}'] for k in (1, 2, 3, 4)]

        print('\n— one listener for the console and the live screen')
        live = await ctx.new_page(); watch(live, 'live'); await live.goto(base + f'live.html?m={mid}'); await live.wait_for_timeout(700)
        await ad.click('#b-start'); await confirm(ad); await week(a)
        dots = lambda: live.eval_on_selector_all('#tdots .tdot', 'e => e.map((x) => x.textContent)')
        check(await heard(live, '/orders') == 0 and await heard(live, '/chains') == 0 and f'{A.capitalize()} · 2' in await dots(), 'the live screen follows the orders without listening to them: the console passes them on')
        t = await ad.inner_text(f'tr[data-s="{A}-3"] .seen'); sn = (await db(ad))[f'{at}/seen/{A}-3']['lastSeen']; now = await ad.evaluate('Date.now()')
        check(re.match(r'^\d s ago$', t) and now - sn > 1500, f'"Last seen" comes from the orders ({t}), the page itself wrote {(now - sn) / 1000:.0f} s ago')
        await ad.close(); await week(a)
        check(await heard(live, '/orders') >= 2 and f'{A.capitalize()} · 3' in await dots(), 'the console closed: the live screen listens for itself, and goes on')
        ad = await ctx.new_page(); watch(ad, 'console'); await ad.goto(base + 'admin.html'); await ad.wait_for_function('document.querySelectorAll("#c-table tbody[data-c]").length === 2'); await week(a)
        check(await heard(ad, '/orders') == 0 and 'Week 4' in await ad.inner_text(f'tbody[data-c="{A}"] .cstat'), 'opened again, the console is told by the live screen in turn')

        print('\n— a player listens to the chain only while waiting for it')
        n0 = [await heard(p, '/orders') for p in a]; await order(a[0], 5); await a[0].wait_for_timeout(300)
        t = T(await a[0].inner_text('#act')); check('1 of 4' in t, 'ordered: the page waits, and counts the links that have ordered')
        await order(a[1], 5); await a[0].wait_for_timeout(300); t = T(await a[0].inner_text('#act'))
        check('2 of 4' in t and await heard(a[2], '/orders') == n0[2] and await heard(a[3], '/orders') == n0[3], 'the next order is counted there; those who are still playing hear nothing')
        await order(a[2], 5); await order(a[3], 5); await a[0].wait_for_timeout(400); st = [await state(p) for p in a]
        got = [await heard(p, '/orders') - n for p, n in zip(a, n0)]; own = 1                                    # the local backend reads the orders back before each order
        check([s['week'] for s in st] == [5] * 4 and got == [4 + own, 3 + own, 2 + own, 1 + own], f'the week opens for the four; heard: {[g - own for g in got]} instead of 4 each')

        print('\n— the seat played from another screen')
        twin = await ctx.new_page(); watch(twin, 'twin'); await twin.goto(base + f'play.html?code={A.lower()}2'); await twin.wait_for_timeout(500); await order(twin, 9); await twin.wait_for_timeout(200)
        await order(a[1], 3); await a[1].wait_for_timeout(400); o2 = (await db(ad))[f'{at}/orders/{A}']['o2']
        check(o2['5'] == 9 and 'ordered from another screen: 9' in T(await a[1].inner_text('body')), 'both ordered the same week: the first order wins, and the other screen is told')
        await order(a[0], 5); await order(a[2], 5); await order(a[3], 5); await twin.wait_for_timeout(300); await order(twin, 8); await a[1].bring_to_front(); await a[1].wait_for_timeout(13500); st = await state(a[1])
        check(st['next'][1] == 7, 'left on the same week, the first screen looks by itself and catches up'); await twin.close()
        for p in (a[0], a[2], a[3]): await order(p, 5)

        print('\n— the room waits: who opens the next week')
        for _ in range(6): await week(b)                                # both chains have closed week 6
        await tick(ad, A); await tick(ad, B); M = (await db(ad))[at]; check(M['waitAny'] and M['openTo'] == 7, f'Others wait ticked on both: the match says the room is at week {M.get("openTo")}')
        await week(a); t = T(await a[0].inner_text('#act')); check('Week 8' in t and 'other chains' in t, 'the chain ahead waits for the other')
        await week(b); await a[0].wait_for_timeout(300); st = await state(a[0]); M = (await db(ad))[at]
        check(M['openTo'] == 8 and st['week'] == 8 and await heard(a[0], '/clock/') == 0, 'the other closes week 7: week 8 opens for both, and no player had to watch the clock')
        await live.close(); await ad.close(); await week(a); await week(b[:3]); t = T(await a[0].inner_text('#act')); check('Week 9' in t and 'other chains' in t, 'all the facilitator\'s pages closed: the chain ahead still waits')
        await order(b[3], 4); await a[0].wait_for_timeout(9500); st = await state(a[0])
        check(st['week'] == 9 and await heard(a[0], '/clock/') >= 1, 'the last order comes in: the pages look at the clock, and week 9 opens without any facilitator')
        live = await ctx.new_page(); watch(live, 'live'); await live.goto(base + f'live.html?m={mid}'); await live.wait_for_timeout(600); await week(a); await week(b); await live.wait_for_timeout(2300); M = (await db(live))[at]
        check(M['openTo'] == 10 and (await state(a[0]))['week'] == 10, 'the live screen alone opens the room too')
        ad = await ctx.new_page(); watch(ad, 'console'); await ad.goto(base + 'admin.html'); await ad.wait_for_function('document.querySelectorAll("#c-table tbody[data-c]").length === 2'); await ad.wait_for_timeout(400)
        await week(a); await ad.click(f'tbody[data-c="{B}"] [data-a="reset"]'); await confirm(ad); M = (await db(ad))[at]; t = T(await a[0].inner_text('#act'))
        check(M['openTo'] == 1 and 'Week 11' in t and 'other chains' in t, 'a chain restarted: the room waits for it again')
        await tick(ad, B); st = await state(a[0]); check(st['week'] == 11, 'nobody waits for it any more: the other goes on')

        print('\n— a page reloaded without network')
        p = a[2]; await p.click('#b-next'); await p.add_init_script('window.CR_OUTAGE = !window.__back'); await p.reload(); await p.wait_for_timeout(700); st = await state(p)
        check(st['screen'] == 'game' and st['week'] == 11 and st['step'] == 2 and 'continuing from the copy' in T(await p.inner_text('body')), 'it goes on from the copy on the computer, at the same step')
        await order(p, 6); await p.wait_for_timeout(300); st = await state(p); check(st['pending'] == 1 and 'kept on this computer' in T(await p.inner_text('#act')), 'the order is kept')
        await p.evaluate('window.CR_OUTAGE = false'); await p.wait_for_timeout(5600); st = await state(p)
        check(st['pending'] == 0 and (await db(ad))[f'{at}/orders/{A}']['o3']['11'] == 6, 'and sent when the network is back')
        await ctx.close()

        print('\n— the real Firebase library, its network cut')
        ctx = await br.new_context(); await ctx.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort('internetdisconnected'))
        await ctx.route('**/js/config.js', lambda r: r.fulfill(content_type='text/javascript', body="export const FIREBASE_CONFIG = { apiKey:'test', projectId:'test', appId:'test' }; export const PUBLIC_HOST = ''; export const PROJECT_HOSTS = [];"))
        p = await ctx.new_page(); await p.goto(base + 'css/'); said = await p.evaluate("""async () => { const S = await import('/js/store.js'), out = [S.BACKEND]; await S.ready({ persistence:'session' });
          S.watchDoc('matches/abc', (d) => out.push('doc ' + JSON.stringify(d))); S.watchCol('matches/abc/orders', (d) => out.push('list ' + JSON.stringify(d)));
          await S.getDoc('matches/abc').then(() => out.push('read'), (e) => out.push(String(e.code))); await new Promise((r) => setTimeout(r, 2500)); return out; }""")
        check(said == ['firestore', 'unavailable'], f'a reading fails, and a listener keeps quiet rather than say "it does not exist": {said}')
        await br.close()
    srv.shutdown()
    check(not ERRORS, 'no page errors' + ('' if not ERRORS else ': ' + ' | '.join(ERRORS[:5])))
    print('\n' + ('ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED')); sys.exit(1 if FAILS else 0)

if __name__ == '__main__': asyncio.run(main())
