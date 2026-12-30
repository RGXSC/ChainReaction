"""Chain Reaction — the players' intro film.
Films two kinds of scenes at 1920 x 1080, 30 fps:
  - drawn scenes (film.html): title, the chain, your link, the costs, the goal, the end;
  - the real game (public/play.html, practice mode on the local backend), with captions.
Film time is driven frame by frame: the page's clock is a fake one, and every
CSS / Web animation is paused and stepped, so the film is the same on any machine.

  python3 make.py /path/to/public out.mp4            the film
  python3 make.py /path/to/public out.mp4 --preview  stills only (one a second), to check before a full render
"""
import asyncio, http.server, socketserver, threading, functools, pathlib, sys, os, subprocess
from playwright.async_api import async_playwright

PUBLIC = pathlib.Path(sys.argv[1]).resolve()
OUT = pathlib.Path(sys.argv[2]).resolve()
PREVIEW = '--preview' in sys.argv
ONLY = [a.split('=')[1] for a in sys.argv if a.startswith('--only=')]
HERE = pathlib.Path(__file__).resolve().parent
WORK = HERE / 'work'; WORK.mkdir(exist_ok=True)
FPS, VW, VH, DSF = 30, 1440, 810, 4 / 3

CONFIG = b"export const FIREBASE_CONFIG = { apiKey: 'PASTE-FILM' };\nexport const PUBLIC_HOST = '';\nexport const PROJECT_HOSTS = [];\n"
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

# every animation of the page, paused and moved on by dt milliseconds
STEP = """(dt) => { for(const a of document.getAnimations()){ try{
  if(a.playState === 'finished') continue;
  if(a.playState !== 'paused') a.pause();
  const t = (a.currentTime || 0) + dt, end = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
  if(t >= end) a.finish(); else a.currentTime = t;
}catch(e){} } }"""

# captions, a spotlight and a veil, laid over the game's own page
OVERLAY = r"""(() => {
  const st = document.createElement('style');
  st.textContent = `
    #mode-banner, #brief-who{ display:none !important; }
    .lanes{ --piece:84px !important; }
    #film-cap{ position:fixed; left:0; right:0; bottom:0; height:136px; z-index:200; pointer-events:none;
               background:linear-gradient(180deg, rgba(14,31,60,0) 0, #0e1f3c 30px); display:flex; align-items:flex-end; justify-content:center; padding:0 70px 26px; }
    #film-cap .in{ display:flex; align-items:center; gap:20px; color:#f6f3ec; font:650 30px/1.25 system-ui, sans-serif; animation:capin .5s cubic-bezier(.2,.7,.2,1) both; }
    #film-cap .n{ flex:none; width:56px; height:56px; border-radius:50%; background:#d4a017; color:#1a1205; font-weight:900; font-size:29px; display:grid; place-items:center; }
    #film-cap b{ color:#f3c64d; font-weight:800; }
    @keyframes capin{ from{ opacity:0; transform:translateY(16px); } to{ opacity:1; transform:none; } }
    #film-spot{ position:fixed; z-index:150; border-radius:16px; box-shadow:0 0 0 4px #d4a017, 0 0 0 9999px rgba(10,16,28,.48); pointer-events:none; opacity:0;
                transition:left .5s, top .5s, width .5s, height .5s, opacity .4s; left:400px; top:300px; width:600px; height:200px; }
    #film-veil{ position:fixed; inset:0; z-index:300; background:#0e1f3c; pointer-events:none; opacity:1; transition:opacity .45s; }
  `;
  document.head.appendChild(st);
  const mk = (id) => { const d = document.createElement('div'); d.id = id; document.body.appendChild(d); return d; };
  const cap = mk('film-cap'), spot = mk('film-spot'), veil = mk('film-veil');
  window.film = {
    cap(n, html){ cap.innerHTML = html ? '<div class="in">' + (n ? '<span class="n">' + n + '</span>' : '') + '<span>' + html + '</span></div>' : ''; },
    spot(sels){
      if(!sels){ spot.style.opacity = 0; return; }
      let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
      sels.forEach((s) => { const el = document.querySelector(s); if(!el) return; const q = el.getBoundingClientRect();
        l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); });
      Object.assign(spot.style, { left:(l - 8) + 'px', top:(t - 8) + 'px', width:(r - l + 16) + 'px', height:(b - t + 16) + 'px', opacity:1 });
    },
    veil(on){ veil.style.opacity = on ? 1 : 0; }
  };
})()"""

class Shot:
    """one scene: frames go to its own encoded file (or, in preview, one still a second)"""
    def __init__(self, pg, name, clock=False):
        self.pg, self.name, self.clock, self.n, self.proc = pg, name, clock, 0, None
    async def __aenter__(self):
        if not PREVIEW:
            self.tmp = WORK / (self.name + '.part.mp4')
            self.proc = await asyncio.create_subprocess_exec('ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', '-',
                '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-r', str(FPS), str(self.tmp), stdin=asyncio.subprocess.PIPE)
        return self
    async def __aexit__(self, et, ev, tb):
        if self.proc:
            self.proc.stdin.close(); code = await self.proc.wait()
            if code == 0 and et is None: os.replace(self.tmp, WORK / (self.name + '.mp4'))
        print(f'  {self.name}: {self.n} frames ({self.n / FPS:.1f} s)')
    async def tick(self):
        if self.clock: await self.pg.clock.run_for(33 if self.n % 3 else 34)
        await self.pg.evaluate(STEP, 1000 / FPS)
        self.n += 1
        if PREVIEW:
            if self.n % FPS == FPS // 2: await self.pg.screenshot(path=str(WORK / f'still-{self.name}-{self.n // FPS:02d}.jpg'), type='jpeg', quality=88)
        else:
            self.proc.stdin.write(await self.pg.screenshot(type='jpeg', quality=92)); await self.proc.stdin.drain()
    async def hold(self, seconds):
        for _ in range(round(seconds * FPS)): await self.tick()

async def drawn(pg, sid, seconds):
    """a scene of film.html, faded out over its last moments"""
    async with Shot(pg, sid) as s:
        await pg.evaluate('(id) => window.scene(id)', sid)
        await s.hold(seconds - 0.5)
        await pg.evaluate('(id) => window.sceneOut(id)', sid)
        await s.hold(0.5)

async def main():
    port = serve(); base = f'http://127.0.0.1:{port}/'
    want = lambda name: not ONLY or name in ONLY
    order = ['s-title', 's-chain', 's-yours', 'ui-brief', 'ui-board', 's-costs', 's-goal', 's-end']
    async with async_playwright() as pw:
        br = await pw.chromium.launch()
        ctx = await br.new_context(viewport={'width': VW, 'height': VH}, device_scale_factor=DSF)

        # ---- the drawn scenes
        pg = await ctx.new_page()
        await pg.goto((HERE / 'film.html').as_uri()); await pg.wait_for_timeout(300)
        for sid, sec in [('s-title', 4.6), ('s-chain', 9.6), ('s-yours', 7.6)]:
            if want(sid): await drawn(pg, sid, sec)

        # ---- the real game: a practice seat, the Regional hub
        if want('ui-brief') or want('ui-board'):
            g = await ctx.new_page()
            errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            await g.add_init_script("new MutationObserver(() => { const b = document.getElementById('tour-skip'); if(b) b.click(); }).observe(document, { childList:true, subtree:true });")      # the tour of week 1 has its own words
            await g.clock.install()
            await g.goto(base + 'play.html?solo'); await g.wait_for_timeout(500)
            await g.click('#solo-products button[data-p="bag"]'); await g.click('#solo-links button[data-l="2"]')
            await g.click('#btn-solo-go'); await g.wait_for_timeout(400)
            await g.evaluate(OVERLAY)
            await g.evaluate("""() => { document.getElementById('brief-where').textContent = '— Ops seminar'; document.getElementById('brief-sub').textContent = 'Leather goods · chain Kobe';
              const st = document.createElement('style'); st.textContent = '#g-sub{ visibility:hidden; position:relative; overflow:visible !important; min-width:360px; } #g-sub:after{ content:"Leather goods · chain Kobe · Ops seminar"; visibility:visible; position:absolute; left:0; top:0; white-space:nowrap; }'; document.head.appendChild(st); }""")
            await g.clock.pause_at(await g.evaluate('Date.now()') + 1000)
            cap = lambda n, html: g.evaluate('([n, h]) => window.film.cap(n, h)', [n, html])
            spot = lambda sels: g.evaluate('(s) => window.film.spot(s)', sels)
            veil = lambda on: g.evaluate('(on) => window.film.veil(on)', on)

            async with Shot(g, 'ui-brief', clock=True) as s:
                await veil(False); await cap(None, 'First, <b>your briefing</b>: your link, the delays, the costs, the rules.')
                await s.hold(4.6)
                await veil(True); await s.hold(0.5)
            await g.click('#btn-board'); await cap(None, ''); await g.clock.run_for(200)
            async with Shot(g, 'ui-board', clock=True) as s:
                await veil(False); await s.hold(0.4)
                await cap(None, 'This is <b>your board</b>. Your place in the chain is always at the top.'); await spot(['#chainband .n.me']); await s.hold(4.4)
                await cap(None, 'Every week has <b>four steps</b>. One button takes you to the next.'); await spot(['#action']); await s.hold(4.2)
                # 1. goods in
                await cap(1, '<b>Goods in.</b> What your supplier sent arrives.'); await spot(['[data-track="in"]', '[data-me]']); await s.hold(3.0)
                await g.click('#b-next'); await s.hold(2.4)
                # 2. order in
                await cap(2, '<b>Order in.</b> Your customer’s order reaches you.'); await spot(['[data-me]', '[data-track="oin"]']); await s.hold(3.4)
                await g.click('#b-next'); await cap(3, '<b>Ship.</b> You send what you can. What you cannot send stays owed.'); await spot(['[data-me]', '[data-track="ship"]']); await s.hold(5.0)
                # 4. your order
                await g.click('#b-next'); await cap(4, '<b>Your order.</b> You decide how much to ask your supplier for.'); await spot(['#action']); await s.hold(3.0)
                await cap(4, 'It starts at 0. <b>↑</b> and <b>↓</b> set the number, <b>Enter</b> places it.')
                for _ in range(4): await g.keyboard.press('ArrowUp'); await s.hold(0.5)
                await s.hold(1.6)
                await g.keyboard.press('Enter'); await cap(4, 'Then you <b>confirm</b> it. After that, an order cannot be changed.'); await s.hold(3.6)
                await g.click('#b-confirm'); await spot(None)
                await cap(None, 'Then a new week starts: everything on its way moves <b>one place</b>.'); await s.hold(4.8)
                await cap(None, '<b>Orders and goods take time to travel.</b> Your briefing tells you how long.'); await spot(['[data-track="oout"]', '[data-track="in"]']); await s.hold(4.8)
                await spot(None); await veil(True); await s.hold(0.5)
            print('  game page errors:', errs[:5])
            await g.close()

        for sid, sec in [('s-costs', 7.8), ('s-goal', 6.8), ('s-end', 6.4)]:
            if want(sid): await drawn(pg, sid, sec)
        await br.close()

    if PREVIEW: return
    missing = [n for n in order if not (WORK / (n + '.mp4')).exists()]
    if missing: print('missing scenes:', missing); return
    lst = WORK / 'list.txt'
    lst.write_text(''.join(f"file '{(WORK / (n + '.mp4')).as_posix()}'\n" for n in order))
    tmp = OUT.with_suffix('.part.mp4')
    r = subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', str(lst), '-c', 'copy', '-movflags', '+faststart', str(tmp)])
    if r.returncode == 0: os.replace(tmp, OUT); print('written', OUT)

asyncio.run(main())
