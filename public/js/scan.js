/* =========================================================================
   CHAIN REACTION — reads the code of a seat card with the computer's camera
   -------------------------------------------------------------------------
   Used by the sign-in screen (play.js); the same reader as Sold Out's. The
   picture stays on the computer: it is looked at in the page and dropped.
   Two readers, loaded on the first click only: zxing (WebAssembly, 0.4 MB),
   which copes with a card held askew or a little out of focus, and jsQR
   (plain script) where the browser refuses WebAssembly.
   ========================================================================= */
const file = (name) => new URL('../vendor/' + name, import.meta.url).href;
const phone = () => matchMedia('(pointer:coarse)').matches;

/* is there a camera this page may ask for? (the browser says so without asking anybody) */
export async function cameraThere(){
  try{
    const md = navigator.mediaDevices;
    return !!(md && md.getUserMedia) && (await md.enumerateDevices()).some((d) => d.kind === 'videoinput');
  }catch(e){ return false; }
}

let ready = null;
function script(src){
  return new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = src;
    s.onload = ok; s.onerror = () => { s.remove(); ko(new Error('not loaded: ' + src)); };
    document.head.appendChild(s);
  });
}
/* zxing itself, from the copy we compressed (0.4 MB instead of 1: fifty
   computers fetch it in the same minute). A browser that cannot unpack it, or
   a network that refuses the file, gets the plain one. */
async function wasm(){
  try{
    const r = await fetch(file('zxing-reader.wasm.gz')), b = r.ok ? await r.arrayBuffer() : null, h = b && new Uint8Array(b, 0, 2);
    if(h && h[0] === 0x1f && h[1] === 0x8b) return await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if(h && h[0] === 0 && h[1] === 0x61) return b;              /* unpacked on the way by the server */
  }catch(e){ /* the plain copy */ }
  const r = await fetch(file('zxing-reader.wasm'));
  if(!r.ok) throw new Error('wasm ' + r.status);
  return r.arrayBuffer();
}
/* the reader: a picture (ImageData) in, the text of its code out ('' when there is none) */
export function reader(){
  if(!ready){
    ready = (async () => {
      try{
        const [bin] = await Promise.all([wasm(), script(file('zxing-reader.js'))]);
        const Z = window.ZXingWASM; await Z.prepareZXingModule({ overrides:{ wasmBinary:bin }, fireImmediately:true });
        const how = { formats:['QRCode'], tryHarder:true, tryRotate:true, tryInvert:false, tryDownscale:true, maxNumberOfSymbols:1 };
        return async (img) => { const r = await Z.readBarcodes(img, how); return r[0] && r[0].isValid ? r[0].text : ''; };
      }catch(e){
        console.warn('zxing cannot run here, jsQR instead:', e && e.message);
        await script(file('jsqr.js'));
        return async (img) => { const r = window.jsQR(img.data, img.width, img.height, { inversionAttempts:'dontInvert' }); return r ? r.data : ''; };
      }
    })();
    ready.catch(() => { ready = null; });        /* no network: the next click tries again */
  }
  return ready;
}

/* The login a code holds: LIMA-3, or a seat's link; null for any other code. */
export function loginOf(text){
  let c = String(text || '').trim();
  const q = /[?&]code=([^&#]+)/.exec(c); if(q) c = decodeURIComponent(q[1]);
  const m = /^([A-Za-z]{3,4})[-_ ]?([1-4])$/.exec(c);
  return m ? m[1].toUpperCase() + '-' + m[2] : null;
}

/* Opens the camera in the <video> given and looks until a seat card shows up.
   on.live()    the picture is there
   on.other()   a code was read, but not a seat card's
   on.slow()    nothing read after a while
   signal       an AbortSignal: stops everything
   Gives the login, or null when stopped; throws what the browser says when
   the camera cannot be opened. */
export async function scan(video, on, signal){
  const stream = await navigator.mediaDevices.getUserMedia({ audio:false,
    video:{ width:{ ideal:1280 }, height:{ ideal:720 }, facingMode:phone() ? 'environment' : 'user' } });
  const stop = () => { stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  if(signal.aborted){ stop(); return null; }
  let slow = 0;
  try{
    video.srcObject = stream;
    video.classList.toggle('mirror', !phone());    /* like a mirror: easier to aim with */
    await video.play();
    on.live();
    const read = await reader();
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently:true });
    slow = setTimeout(on.slow, 9000);
    while(!signal.aborted){
      const W = video.videoWidth, H = video.videoHeight;
      if(video.readyState >= 2 && W){
        cv.width = W; cv.height = H; g.drawImage(video, 0, 0);
        const text = await read(g.getImageData(0, 0, W, H));
        if(text && !signal.aborted){ const login = loginOf(text); if(login) return login; on.other(); }
      }
      await new Promise((r) => setTimeout(r, 40));
    }
    return null;
  }finally{ clearTimeout(slow); stop(); }
}

/* why the camera did not open, in words a player can act on */
export function whyNot(e){
  const n = e && e.name;
  if(n === 'NotAllowedError' || n === 'SecurityError') return 'The camera is blocked on this computer. Type the login printed on your card instead.';
  if(n === 'NotFoundError' || n === 'OverconstrainedError') return 'No camera found on this computer. Type the login printed on your card instead.';
  if(n === 'NotReadableError' || n === 'AbortError') return 'The camera is used by another application (Teams, Zoom…). Close it and scan again, or type the login printed on your card.';
  return 'The card could not be scanned here. Type the login printed on it instead.';
}
