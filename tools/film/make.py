"""Chain Reaction — the players' intro film: the picture (voice.py and sound.py make the rest).
Films two kinds of scenes at 1920 x 1080, 30 fps:
  - drawn scenes (film.html): title, the chain, your link, the costs, the goal, the end;
  - the real game (public/play.html, practice mode on the local backend), with captions.
Film time is driven frame by frame: the page's clock is a fake one, and every
CSS / Web animation is paused and stepped, so the film is the same on any machine.
What is said, what is read and when: sheet.py, in beats of the music.

  python3 voice.py MODELS                                            the voice, and whether it fits
  python3 make.py /path/to/public silent-en.mp4                      the picture
  python3 make.py /path/to/public silent-fr.mp4 --captions=fr        the same, with French captions (or it)
  python3 make.py /path/to/public silent-fr.mp4 --captions=fr --preview    stills only (one a second), to check before a full render
  python3 sound.py track.mp3 silent-en.mp4 film-en.mp4 silent-fr.mp4 film-fr.mp4    the voice over the music, under each picture
"""
import asyncio, http.server, socketserver, threading, functools, pathlib, sys, os, subprocess
from playwright.async_api import async_playwright
from sheet import SCENES, CUES, DO, CHORD, CAPTIONS, TWICE, ATEND, ENTER, BRIEF, FPS, at, scene_times

PUBLIC = pathlib.Path(sys.argv[1]).resolve()
OUT = pathlib.Path(sys.argv[2]).resolve()
PREVIEW = '--preview' in sys.argv
ONLY = [a.split('=')[1] for a in sys.argv if a.startswith('--only=')]
LG = ([a.split('=')[1] for a in sys.argv if a.startswith('--captions=')] or ['en'])[0]
CAP = CAPTIONS[LG]
HERE = pathlib.Path(__file__).resolve().parent
WORK = HERE / 'work' / ('picture-' + LG); WORK.mkdir(parents=True, exist_ok=True)
VW, VH, DSF = 1440, 810, 4 / 3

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
    .rule{ transition:border-color .25s, box-shadow .25s; }
    .rule.film-on{ border-color:#d4a017 !important; box-shadow:0 0 0 3px rgba(212,160,23,.45), 0 10px 26px rgba(14,31,60,.16); }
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
      if(!Number(spot.style.opacity)){ spot.style.transition = 'opacity .4s'; }          /* it opens where it is wanted; from there it moves */
      Object.assign(spot.style, { left:(l - 8) + 'px', top:(t - 8) + 'px', width:(r - l + 16) + 'px', height:(b - t + 16) + 'px' });
      spot.getBoundingClientRect(); spot.style.transition = Number(spot.style.opacity) ? '' : 'opacity .4s'; spot.style.opacity = 1;
    },
    light(ns){ ns.forEach((n) => { const c = document.querySelector('#brief-rules .rule:nth-child(' + n + ')'); if(c) c.classList.add('film-on'); }); },
    veil(on){ veil.style.opacity = on ? 1 : 0; }
  };
})()"""

class Shot:
    """one scene: frames go to its own encoded file (or, in preview, one still a second)"""
    def __init__(self, pg, name, clock=False):
        self.pg, self.name, self.clock, self.n, self.proc = pg, name, clock, 0, None
        self.f0, self.f1 = scene_times(name)
    async def __aenter__(self):
        if not PREVIEW:
            self.tmp = WORK / (self.name + '.part.mp4')
            self.proc = await asyncio.create_subprocess_exec('ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', '-',
                '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-r', str(FPS), str(self.tmp), stdin=asyncio.subprocess.PIPE)
        return self
    async def __aexit__(self, et, ev, tb):
        if et is None: assert self.n == self.f1 - self.f0, f'{self.name}: {self.n} frames, {self.f1 - self.f0} wanted'
        if self.proc:
            self.proc.stdin.close(); code = await self.proc.wait()
            if code == 0 and et is None: os.replace(self.tmp, WORK / (self.name + '.mp4'))
        print(f'  {self.name}: {self.f0 / FPS:.2f} s -> {self.f1 / FPS:.2f} s, {self.n} frames', flush=True)
    async def tick(self):
        if self.clock: await self.pg.clock.run_for(33 if self.n % 3 else 34)
        await self.pg.evaluate(STEP, 1000 / FPS)
        self.n += 1; t = self.f0 + self.n - 1                                    # the frame just drawn, counted from the start of the film
        if PREVIEW:
            if t % FPS == FPS // 2: await self.pg.screenshot(path=str(WORK / f'still-{t // FPS:03d}.jpg'), type='jpeg', quality=88)
        else:
            self.proc.stdin.write(await self.pg.screenshot(type='jpeg', quality=92)); await self.proc.stdin.drain()
    async def until(self, beat, later=0):
        """go on to a beat of the music (and some seconds after it)"""
        stop = round((at(beat) + later) * FPS) - self.f0
        while self.n < stop: await self.tick()
    async def end(self, before=0):
        while self.n < self.f1 - self.f0 - round(before * FPS): await self.tick()

def moments(name):
    """when the elements of a drawn scene appear, in seconds into the scene: a little before their word"""
    s0 = scene_times(name)[0] / FPS
    b = lambda beat: round(at(beat) - s0, 3)
    c = lambda key, i, later=0: round(at(CUES[key][i]) + later - .08 - s0, 3)
    return {
        's-title': lambda: dict(brand=.1, name=b(0) - .16, tag=b(1), how=c('title', 1)),
        's-chain': lambda: dict({ f'n{k}': b(dict(SCENES)['s-chain'] + .8 + k / 2) for k in range(5) }, goods=c('chain', 1), orders=c('chain', 2), each=c('chain', 3)),
        's-yours': lambda: dict(mine=c('yours', 0, .45), own=c('yours', 1), share=c('yours', 2)),
        's-costs': lambda: dict(stock=c('costs', 1), owe=c('costs', 2), twice=c('costs', 2, TWICE)),
        's-goal': lambda: dict(lowest=c('goal', 1), stock=c('goal', 1, .5), plus=c('goal', 1, .75), owe=c('goal', 1, .85), when=c('goal', 1, ATEND + .3)),
        's-end': lambda: dict(todo1=c('end', 1), todo2=c('end', 2), todo3=c('end', 3), last=b(CHORD) - .12),
    }[name]()

async def drawn(pg, name):
    """a scene of film.html, faded out over its last moments - but the last one stays: it says what to do next"""
    async with Shot(pg, name) as s:
        await pg.evaluate('([id, when]) => window.scene(id, when)', [name, moments(name)])
        said = CAP.get(name[2:]) or []                                           # French and Italian: a caption for each piece of what is said
        if said: await pg.evaluate("() => window.caption('')")
        for beat, text in zip(CUES[name[2:]], said): await s.until(beat, -.06); await pg.evaluate('(t) => window.caption(t)', text)
        if name != SCENES[-1][0]:
            await s.end(before=.45); await pg.evaluate('(id) => window.sceneOut(id)', name)
        await s.end()

async def main():
    port = serve(); base = f'http://127.0.0.1:{port}/'
    want = lambda name: not ONLY or name in ONLY
    order = [n for n, _ in SCENES]
    async with async_playwright() as pw:
        br = await pw.chromium.launch()
        ctx = await br.new_context(viewport={'width': VW, 'height': VH}, device_scale_factor=DSF)

        # ---- the drawn scenes
        if any(want(n) for n in order if n.startswith('s-')):
            pg = await ctx.new_page()
            await pg.goto((HERE / 'film.html').as_uri()); await pg.wait_for_timeout(300)
            for name in order:
                if name.startswith('s-') and want(name): await drawn(pg, name)
            await pg.close()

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
            cap = lambda n, key: g.evaluate('([n, h]) => window.film.cap(n, h)', [n, CAP[key] if key else ''])
            spot = lambda *sels: g.evaluate('(s) => window.film.spot(s)', list(sels) or None)
            veil = lambda on: g.evaluate('(on) => window.film.veil(on)', on)
            light = lambda *ns: g.evaluate('(ns) => window.film.light(ns)', list(ns))
            OIN, IN, OUT_, SHIP, ME, ACT = '[data-track="oin"]', '[data-track="in"]', '[data-track="oout"]', '[data-track="ship"]', '[data-me]', '#action'

            async with Shot(g, 'ui-brief', clock=True) as s:
                await veil(False); await cap(None, 'brief')
                for (later, cards) in zip(BRIEF, [(3, 4), (5, 6), (8, 9)]):         # the delays, the costs, the rules: the cards light up when they are named
                    await s.until(CUES['brief'][0], later); await light(*cards)
                await s.end(before=.5); await veil(True); await s.end()
            await g.click('#btn-board'); await cap(None, ''); await g.clock.run_for(200)
            async with Shot(g, 'ui-board', clock=True) as s:
                await veil(False); await s.until(DO['board']); await cap(None, 'board')
                await s.until(CUES['board'][1]); await spot(ACT)
                # 1. goods in: the truck is unloaded on the second piece of the sentence
                await s.until(DO['step1']); await cap(1, 'step1'); await spot(IN, ME)
                await s.until(DO['unload']); await g.click('#b-next')
                # 2. order in
                await s.until(DO['step2']); await cap(2, 'step2'); await spot(ME, OIN)
                # 3. ship
                await s.until(DO['ship']); await g.click('#b-next'); await cap(3, 'step3'); await spot(ME, SHIP)
                # 4. your order
                await s.until(DO['next']); await g.click('#b-next'); await cap(4, 'step4'); await spot(ACT)
                await s.until(DO['order']); await cap(4, 'order')
                for k in range(4): await s.until(CUES['order'][0], .1 + k * .2); await g.keyboard.press('ArrowUp')
                await s.until(CUES['order'][0], ENTER); await g.keyboard.press('Enter'); await spot(ACT)          # the panel is a little lower now
                # and the next week
                await s.until(DO['confirm']); await g.click('#b-confirm'); await spot(); await cap(None, 'week2')
                await s.until(CUES['week2'][1], -.1); await cap(None, 'travel'); await spot(OUT_, IN)
                await s.end(before=.55); await spot(); await veil(True); await s.end()
            print('  game page errors:', errs[:5])
            await g.close()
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
