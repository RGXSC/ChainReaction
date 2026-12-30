"""The debrief as a presentation: one way through its four pages and, inside them, line by
line. The two small buttons, a click on the page, the wheel of a mouse, a trackpad, the
arrows and a presenter's remote all take the same way, forward and back. Every page read
without scrolling on a projector; on a window too small, the wheel scrolls first.

  python3 tests/debrief.py                (25 s)
"""
import asyncio, sys
from playwright.async_api import async_playwright
from e2e import OUT, FAILS, ERRORS, T, serve, check, watch, confirm

# the whole way: page, then how much of it is shown (1 = the question or the first line)
WAY = ['1.1', '1.2'] + [f'2.{i}' for i in range(1, 6)] + [f'3.{i}' for i in range(1, 5)] + ['4.1']
AT = """(() => { const t = document.querySelector('.tab.on').dataset.t, n = document.querySelectorAll('.bstep:not(.off)').length;
  return t + '.' + (t === '1' ? (document.getElementById('b-rev') ? 1 : 2) : n || 1); })()"""

async def main():
    srv, port = serve(); base = f'http://127.0.0.1:{port}/'
    async with async_playwright() as pw:
        br = await pw.chromium.launch(); ctx = await br.new_context(viewport={'width':1440, 'height':810})
        ad = await ctx.new_page(); watch(ad, 'console'); await ad.goto(base + 'admin.html'); await ad.wait_for_selector('#v-boot:not(.hidden)')
        for k, v in (('#bo-name', 'Roberto'), ('#bo-email', 'roberto'), ('#bo-pass', 'secret1')): await ad.fill(k, v)
        await ad.click('#bo-go'); await ad.wait_for_selector('#v-main:not(.hidden)'); await ad.click('#btn-new'); await ad.fill('#nm-name', 'Seminar'); await ad.fill('#nm-n', '2'); await ad.click('.modal [data-ok]')
        await ad.wait_for_function('document.querySelectorAll("#c-table tbody[data-c]").length === 2'); await ad.wait_for_timeout(500)
        for s in await ad.eval_on_selector_all('#c-table tr[data-s]', 'e => e.map((x) => x.dataset.s)'): await ad.click(f'tr[data-s="{s}"] [data-a="bot"]'); await ad.wait_for_timeout(130)
        await ad.click('#b-start'); await confirm(ad); m = await ad.evaluate("localStorage.getItem('cr.admin.match')")
        p = await ctx.new_page(); watch(p, 'debrief'); await p.goto(base + f'debrief.html?m={m}'); await p.wait_for_selector('#main:not(.hidden)'); await p.wait_for_timeout(300)
        at = lambda: p.evaluate(AT)
        async def walk(step, n=len(WAY) - 1, wait=60):
            out = [await at()]
            for _ in range(n): await step(); await p.wait_for_timeout(wait); out.append(await at())
            return out

        print('\n— the two buttons')
        t = T(await p.inner_text('#main')); check('To discuss' not in t and 'TO DISCUSS' not in t and await p.is_visible('#b-prev') and await p.is_visible('#b-next') and await p.is_disabled('#b-prev'), 'Previous and Next in the corner; at the start there is nothing before')
        go = await walk(lambda: p.click('#b-next')); check(go == WAY and await p.is_disabled('#b-next'), f'Next: page by page and line by line, {len(WAY)} stops: {" ".join(go)}')
        back = await walk(lambda: p.click('#b-prev')); check(back == WAY[::-1] and await p.is_disabled('#b-prev'), 'Previous: the very same way back, each page whole before it loses its lines, the answer of page 1 hidden again')
        n = await p.evaluate("[...document.querySelectorAll('.tab')].map((t) => { t.click(); return document.getElementById('main').innerText.toLowerCase().includes('to discuss'); })"); check(n == [False] * 4 and 'what changes it' not in T(await p.inner_text('#main')).lower(), 'four pages, nothing "to discuss" on any of them, no fifth one')

        print('\n— a click on the page')
        await p.click('.tab[data-t="1"]'); await p.click('#b-prev') if not await p.is_disabled('#b-prev') else None; await p.wait_for_timeout(80)
        start = await at(); go = await walk(lambda: p.mouse.click(700, 560), 6); await p.click('.tab[data-t="3"]'); here = await at(); await p.mouse.click(60, 790); await p.wait_for_timeout(80); end = await at(); check(start == '1.1' and go == WAY[:7] and WAY.index(end) == WAY.index(here) + 1, f'a click anywhere goes on, on a chart and beside the page too: {" ".join(go)}')
        await p.click('.tab[data-t="2"]'); await p.click('.bstep[data-b="2"]'); a = await at(); await p.click('.tab[data-t="4"]'); b = await at(); await p.click('#chainsel'); await p.keyboard.press('Escape'); c = await at()
        check((a, b, c) == ('2.2', '4.1', '4.1'), 'a name in the bar, a page number, the menu of the chains keep their own meaning')
        await p.evaluate("(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#stage h2')); getSelection().removeAllRanges(); getSelection().addRange(r); })()")
        await p.evaluate("document.querySelector('#stage h2').click()"); a = await at(); await p.evaluate('getSelection().removeAllRanges()'); check(a == '4.1', 'a text being selected does not turn the page')

        print('\n— the wheel')
        await p.click('.tab[data-t="1"]'); await p.keyboard.press('ArrowLeft'); await p.wait_for_timeout(450); await p.mouse.move(700, 500)
        go = await walk(lambda: p.mouse.wheel(0, 100), len(WAY) - 1, 420); check(go == WAY, 'one notch, one step: ' + ' '.join(go))
        await p.mouse.wheel(0, 100); await p.wait_for_timeout(420); a = await at(); back = await walk(lambda: p.mouse.wheel(0, -100), len(WAY) - 1, 420); check(a == '4.1' and back == WAY[::-1], 'the other way, all the way back; nothing past the end')
        # a flick on a trackpad: a second of small moves that die away, one step
        flick = lambda way: p.evaluate("""async (way) => { for(let d = 34, i = 0; i < 60; i++, d *= .93) { window.dispatchEvent(new WheelEvent('wheel', { deltaY:way * d, bubbles:true, cancelable:true })); await new Promise((r) => setTimeout(r, 16)); } }""", way)
        await flick(1); a = await at(); await p.wait_for_timeout(400); await flick(1); b = await at(); await p.wait_for_timeout(400); await flick(-1); c = await at(); check((a, b, c) == ('1.2', '2.1', '1.2'), 'a flick on a trackpad is one step, whatever its length')
        await p.keyboard.down('Control'); await p.mouse.wheel(0, 100); await p.keyboard.up('Control'); await p.wait_for_timeout(200); check(await at() == '1.2', 'Ctrl and the wheel keep zooming')

        print('\n— the keyboard, a remote, another chain')
        await p.click('.tab[data-t="1"]'); await p.keyboard.press('ArrowLeft'); ks = ['ArrowRight', 'PageDown', ' ']; i = iter(range(99)); go = await walk(lambda: p.keyboard.press(ks[next(i) % 3])); j = iter(range(99)); back = await walk(lambda: p.keyboard.press(['ArrowLeft', 'PageUp'][next(j) % 2]))
        check(go == WAY and back == WAY[::-1], 'the arrows, PageDown, PageUp and Space take the same way')
        opts = await p.eval_on_selector_all('#chainsel option', 'e => e.map((x) => x.value)'); await p.keyboard.press('ArrowRight'); await p.select_option('#chainsel', opts[1]); await p.wait_for_timeout(150); a = await at(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); b = await at()
        check(a == '1.1' and b == '2.1' and await p.input_value('#chainsel') == opts[1], 'another chain starts from the question, and the arrows are the presenter\'s again, not the menu\'s')

        print('\n— every window')
        for name, w, h, whole in (('laptop on a projector', 1440, 810, True), ('full HD', 1920, 950, True), ('big screen', 2560, 1300, True), ('small laptop', 1366, 650, False), ('tablet', 1024, 768, False), ('phone', 390, 760, False)):
            await p.set_viewport_size({'width':w, 'height':h}); await p.wait_for_timeout(350); over, across, tall = [], [], []
            for t in range(1, 5):
                await p.click(f'.tab[data-t="{t}"]'); await p.wait_for_timeout(120)
                if await p.query_selector('#b-rev'): await p.click('#b-rev'); await p.wait_for_timeout(120)
                v = await p.evaluate("(() => { const d = document.documentElement, c = document.querySelector('.crchart svg'); return [d.scrollHeight - innerHeight, d.scrollWidth - innerWidth, c ? Math.round(c.getBoundingClientRect().height) : 0]; })()"); over.append(v[0]); across.append(v[1]); tall.append(v[2])
                if name == 'laptop on a projector': await p.wait_for_timeout(1200); await p.screenshot(path=str(OUT / f'12-debrief-{t}.png'))
            check((max(over) <= 0 if whole else True) and max(across) <= 0 and min(x for x in tall if x) >= 240, f'{name}, {w} x {h}: ' + ('read without scrolling' if max(over) <= 0 else f'scrolls by {over}') + f', the charts {[x for x in tall if x]} px high')
        # a window too small: the wheel shows the end of the page first
        await p.set_viewport_size({'width':1366, 'height':330}); await p.wait_for_timeout(350); await p.click('.tab[data-t="4"]'); await p.keyboard.press('ArrowLeft'); await p.click('.tab[data-t="4"]'); await p.wait_for_timeout(500); await p.mouse.move(700, 260)
        y0 = await p.evaluate('scrollY'); await p.mouse.wheel(0, 100); await p.wait_for_timeout(500); y1 = await p.evaluate('scrollY'); a = await at(); await p.mouse.wheel(0, -900); await p.wait_for_timeout(600); b = (await p.evaluate('scrollY'), await at()); await p.mouse.wheel(0, -100); await p.wait_for_timeout(500); c = await at()
        check(y1 > y0 and a == '4.1' and b == (0, '4.1') and c == '3.4', f'a page taller than the window scrolls first ({y0} -> {y1} px), then a new turn of the wheel moves on')
        await br.close()
    srv.shutdown(); check(not ERRORS, 'no page errors' + ('' if not ERRORS else ': ' + ' | '.join(ERRORS[:5])))
    print('\n' + ('ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED')); sys.exit(1 if FAILS else 0)

if __name__ == '__main__': asyncio.run(main())
