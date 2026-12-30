/* =========================================================================
   CHAIN REACTION — data layer
   -------------------------------------------------------------------------
   Every page talks to the data through this module only. Two backends sit
   behind the same functions:

     firestore  Firebase Auth + Cloud Firestore, the real multiplayer site.
     local      localStorage in this browser, shared live between its tabs
                through the 'storage' event. Used for tests and for a demo
                on one machine; it has no security rules.

   Paths are Firestore paths: 'matches/abc' is a document,
   'matches/abc/chains' a collection. Values are plain JSON (no Timestamps:
   times are stored as epoch milliseconds, so both backends agree).
   ========================================================================= */
import { FIREBASE_CONFIG } from './config.js';

const params = new URLSearchParams(location.search);
const configured = !/^PASTE/.test(FIREBASE_CONFIG.apiKey || '');
export const BACKEND = (params.get('backend') === 'local' || !configured) ? 'local' : 'firestore';

let impl = null;

/* persistence: 'session' keeps a login per browser TAB (players: several
   seats can be tested from one computer), 'local' keeps it per browser
   (facilitators). */
export async function ready(opts){
  if(impl) return impl;
  opts = opts || {};
  impl = BACKEND === 'local' ? makeLocal(opts) : await makeFirestore(opts);
  return impl;
}

/* ---- the public API, forwarded to whichever backend is live ---- */
export const onAuth        = (cb) => impl.onAuth(cb);
/* resolves with the restored user (or null) once the backend has looked:
   right after start-up currentUser() is null on Firebase even for a
   signed-in tab, because persistence is read asynchronously */
export const authReady     = () => impl.authReady();
export const currentUser   = () => impl.currentUser();
export const signInAnon    = () => impl.signInAnon();
export const signInEmail   = (e, p) => impl.signInEmail(e, p);
export const signOutUser   = () => impl.signOut();
export const createLogin   = (e, p) => impl.createLogin(e, p);
export const resetPassword = (e) => impl.resetPassword(e);
export const getDoc        = (p) => impl.getDoc(p);
export const setDoc        = (p, d, merge) => impl.setDoc(p, d, !!merge);
export const updateDoc     = (p, d) => impl.updateDoc(p, d);
export const deleteDoc     = (p) => impl.deleteDoc(p);
export const batch         = (ops) => impl.batch(ops);
export const listCol       = (p, w) => impl.listCol(p, w);
export const watchDoc      = (p, cb, err) => impl.watchDoc(p, cb, err);
export const watchCol      = (p, cb, err, w) => impl.watchCol(p, cb, err, w);

/* One listener for all the facilitator's tabs of a browser. The console, the
   live screen and the debrief look at the same orders, and Firestore bills
   every order to each of them: here one tab listens to the server and passes
   everything on to the others, on this computer (BroadcastChannel). A Web Lock
   says which one: when that tab goes, the next takes over by itself. A tab that
   gets no answer (the other one put to sleep by the browser), or a browser
   without locks or channels, listens for itself. */
const FEED_ASK = 20000, FEED_SILENCE = 2500;
export function watchTogether(p, cb, err){
  let ch = null;
  try{ if(navigator.locks && navigator.locks.request) ch = new BroadcastChannel('cr.feed ' + p); }catch(e){ ch = null; }
  if(!ch) return watchCol(p, cb, err);
  let un = null, list = null, no = 0, heard = 0, over = false, dead = false, free = null;
  const listen = () => {
    if(un || over || dead) return;
    un = watchCol(p, (l) => { list = l; no = Date.now() + Math.random(); ch.postMessage({ no, list }); cb(l); },
      (e) => { dead = true; un = null; if(free) free(); if(err) err(e); });      /* refused: another tab may do better */
  };
  ch.onmessage = ({ data:d }) => {
    if(d.ask !== undefined){ if(un) ch.postMessage(!list || d.ask === no ? { no } : { no, list }); return; }
    if(un) return;
    heard = performance.now();
    if(d.list && d.no !== no){ no = d.no; list = d.list; cb(d.list); }
  };
  const ask = () => {
    if(un) return;
    const at = performance.now(); ch.postMessage({ ask:no });
    setTimeout(() => { if(heard < at) listen(); }, FEED_SILENCE);
  };
  const ab = new AbortController();
  navigator.locks.request('cr.feed ' + p, { signal:ab.signal }, () => over ? null : new Promise((done) => { free = done; listen(); })).catch(() => {});
  ask();
  const timer = setInterval(ask, FEED_ASK);
  return () => { over = true; clearInterval(timer); ab.abort(); if(free) free(); if(un) un(); ch.close(); };
}

/* A friendlier message than the SDK's for the errors people actually meet. */
export function explain(err){
  const c = (err && (err.code || err.message)) || String(err);
  if(/permission|insufficient/i.test(c)) return 'Not allowed — wrong code or password, or no access to this match.';
  if(/invalid-credential|wrong-password|user-not-found|invalid-login/i.test(c)) return 'Wrong e-mail or password.';
  if(/email-already-in-use/i.test(c)) return 'An account already exists for this e-mail.';
  if(/weak-password/i.test(c)) return 'Password too short — at least 6 characters.';
  if(/invalid-email/i.test(c)) return 'That e-mail address is not valid.';
  if(/unavailable|offline|network/i.test(c)) return 'No connection to the server — check the network and try again.';
  /* auth: 100 new accounts an hour from one address (a room behind one wifi) */
  if(/too-many-requests|auth\/quota/i.test(c)) return 'Too many sign-ins from this network in the last hour. Try again in a few minutes, or connect this computer through a phone.';
  if(/resource-exhausted|quota/i.test(c)) return 'The free Firebase quota of the day is used up. Switch the project to the Blaze plan to go on today.';
  if(/admin-restricted|operation-not-allowed/i.test(c)) return 'This sign-in method is not enabled in the Firebase console.';
  return String(c);
}

/* =========================================================================
   FIRESTORE
   ========================================================================= */
async function makeFirestore(opts){
  const F = await import('../vendor/firebase.js');
  /* Player pages run as a separate named app whose login lives only in the
     tab (sessionStorage): an admin who opens a seat's link with "Play" in
     the same browser stays signed in to the admin pages, and several seats
     can be played side by side from one computer. */
  let app, auth;
  if(opts.persistence === 'session'){
    app = F.initializeApp(FIREBASE_CONFIG, opts.appName || 'seat');
    auth = F.initializeAuth(app, { persistence: F.browserSessionPersistence });
  }else{
    app = F.initializeApp(FIREBASE_CONFIG);
    auth = F.getAuth(app);
    await F.setPersistence(auth, F.browserLocalPersistence);
  }
  /* long-polling auto-detection: corporate proxies often break the
     streaming channel Firestore prefers, and this falls back on its own */
  const db = F.initializeFirestore(app, { experimentalAutoDetectLongPolling: true });

  const ref = (p) => F.doc(db, p);
  const col = (p, w) => {
    const c = F.collection(db, p);
    return w ? F.query(c, F.where(w[0], w[1], w[2])) : c;
  };
  const userOf = (u) => u ? { uid:u.uid, email:u.email || null, anon:u.isAnonymous } : null;

  const first = new Promise((res) => {
    const un = F.onAuthStateChanged(auth, (u) => { un(); res(userOf(u)); });
  });
  return {
    onAuth(cb){ return F.onAuthStateChanged(auth, (u) => cb(userOf(u))); },
    authReady(){ return first; },
    currentUser(){ return userOf(auth.currentUser); },
    async signInAnon(){ return userOf((await F.signInAnonymously(auth)).user); },
    async signInEmail(e, p){ return userOf((await F.signInWithEmailAndPassword(auth, e, p)).user); },
    signOut(){ return F.signOut(auth); },
    /* Creates an e-mail account WITHOUT signing the current user out: a
       second, throw-away app instance does the creation. */
    async createLogin(e, p){
      const tmp = F.initializeApp(FIREBASE_CONFIG, 'create-' + Date.now());
      try{
        const a2 = F.getAuth(tmp);
        await F.setPersistence(a2, F.inMemoryPersistence);
        const cred = await F.createUserWithEmailAndPassword(a2, e, p);
        const uid = cred.user.uid;
        await F.signOut(a2);
        return uid;
      }finally{ await F.deleteApp(tmp); }
    },
    resetPassword(e){ return F.sendPasswordResetEmail(auth, e); },
    async getDoc(p){ const s = await F.getDoc(ref(p)); return s.exists() ? s.data() : null; },
    setDoc(p, d, merge){ return F.setDoc(ref(p), d, merge ? { merge:true } : {}); },
    updateDoc(p, d){ return F.updateDoc(ref(p), d); },
    deleteDoc(p){ return F.deleteDoc(ref(p)); },
    async batch(ops){
      const b = F.writeBatch(db);
      ops.forEach((o) => {
        if(o.op === 'delete') b.delete(ref(o.path));
        else if(o.op === 'update') b.update(ref(o.path), o.data);
        else b.set(ref(o.path), o.data, o.merge ? { merge:true } : {});
      });
      return b.commit();
    },
    async listCol(p, w){
      const s = await F.getDocs(col(p, w));
      return s.docs.map((d) => ({ id:d.id, data:d.data() }));
    },
    /* Without a connection the SDK answers a new listener from the page's own
       memory, empty on a page just opened: "does not exist" then only means
       "not known", and is not passed on - a player who reloads without network
       was signed out by it. The metadata changes are asked for, and not passed
       on either: without them the server's own "does not exist", when it comes
       at last, looks like nothing new to the SDK and is never told. */
    watchDoc(p, cb, err){
      let last;
      return F.onSnapshot(ref(p), { includeMetadataChanges:true }, (s) => {
        if(!s.exists() && s.metadata.fromCache) return;
        const d = s.exists() ? s.data() : null, j = JSON.stringify(d);
        if(j !== last){ last = j; cb(d); }
      }, err || console.error);
    },
    watchCol(p, cb, err, w){
      let told = false;
      return F.onSnapshot(col(p, w), { includeMetadataChanges:true }, (s) => {
        if(told ? !s.docChanges().length : s.empty && s.metadata.fromCache) return;
        told = true;
        cb(s.docs.map((d) => ({ id:d.id, data:d.data() })));
      }, err || console.error);
    }
  };
}

/* =========================================================================
   LOCAL (one browser, many tabs)
   ========================================================================= */
function makeLocal(opts){
  const DBKEY = 'cr.localdb.v1', USERS = 'cr.localusers.v1';
  const SESSION = opts.persistence === 'session' ? sessionStorage : localStorage;
  const SKEY = 'cr.localsession.v1';
  const read = () => { try{ return JSON.parse(localStorage.getItem(DBKEY)) || {}; }catch(e){ return {}; } };
  const write = (all) => { localStorage.setItem(DBKEY, JSON.stringify(all)); fire(); };
  const users = () => { try{ return JSON.parse(localStorage.getItem(USERS)) || {}; }catch(e){ return {}; } };
  const clone = (o) => o == null ? null : JSON.parse(JSON.stringify(o));
  const rid = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);

  let user = null;
  try{ user = JSON.parse(SESSION.getItem(SKEY)); }catch(e){ user = null; }
  const authCbs = [];
  const setUser = (u) => {
    user = u;
    if(u) SESSION.setItem(SKEY, JSON.stringify(u)); else SESSION.removeItem(SKEY);
    authCbs.forEach((cb) => cb(clone(user)));
  };

  /* listeners: re-evaluated on every change, here or in another tab */
  const watchers = new Set();
  const fire = () => watchers.forEach((w) => w());
  window.addEventListener('storage', (e) => { if(e.key === DBKEY) fire(); });

  const isCol = (p) => p.split('/').length % 2 === 1;
  const childrenOf = (all, p, w) => Object.keys(all)
    .filter((k) => k.startsWith(p + '/') && k.split('/').length === p.split('/').length + 1)
    .map((k) => ({ id:k.split('/').pop(), data:clone(all[k]) }))
    .filter((d) => !w || match(d.data, w));
  const match = (d, w) => {
    const v = d[w[0]];
    if(w[1] === '==') return v === w[2];
    if(w[1] === 'array-contains') return Array.isArray(v) && v.indexOf(w[2]) >= 0;
    return true;
  };
  const merge = (a, b) => {
    const out = Object.assign({}, a || {});
    Object.keys(b).forEach((k) => {
      if(b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]))
        out[k] = merge(out[k], b[k]);
      else out[k] = b[k];
    });
    return out;
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  /* a read-modify-write of the whole store must not interleave with one in
     another tab, or a write is lost: one lock across the tabs of the origin */
  const locked = (fn) => navigator.locks && navigator.locks.request
    ? navigator.locks.request('cr.localdb', fn) : fn();
  /* the tests cut the "network": every read and write then fails the way
     Firestore does without a connection, and the listeners fall silent
     (window.CR_OUTAGE = true) */
  const outage = () => { if(window.CR_OUTAGE) throw { code:'unavailable', message:'simulated outage' }; };
  const mutate = (fn) => locked(async () => { await tick(); outage(); const all = read(); const r = fn(all); write(all); return r; });

  return {
    onAuth(cb){ authCbs.push(cb); setTimeout(() => cb(clone(user)), 0); return () => {}; },
    async authReady(){ return clone(user); },
    currentUser(){ return clone(user); },
    async signInAnon(){ setUser({ uid:'anon-' + rid(), email:null, anon:true }); return clone(user); },
    async signInEmail(e, p){
      const u = users()[String(e).toLowerCase()];
      if(!u || u.pass !== p) throw { code:'auth/invalid-credential' };
      setUser({ uid:u.uid, email:String(e).toLowerCase(), anon:false });
      return clone(user);
    },
    async signOut(){ setUser(null); },
    async createLogin(e, p){
      const all = users(), k = String(e).toLowerCase();
      if(all[k]) throw { code:'auth/email-already-in-use' };
      if(!p || p.length < 6) throw { code:'auth/weak-password' };
      all[k] = { uid:'user-' + rid(), pass:p };
      localStorage.setItem(USERS, JSON.stringify(all));
      return all[k].uid;
    },
    async resetPassword(){ return; },
    async getDoc(p){ await tick(); outage(); return clone(read()[p] || null); },
    setDoc(p, d, m){ return mutate((all) => { all[p] = m ? merge(all[p], clone(d)) : clone(d); }); },
    updateDoc(p, d){ return mutate((all) => {
      if(!all[p]) throw { code:'not-found' }; all[p] = merge(all[p], clone(d)); }); },
    deleteDoc(p){ return mutate((all) => { delete all[p]; }); },
    batch(ops){ return mutate((all) => {
      ops.forEach((o) => {
        if(o.op === 'delete') delete all[o.path];
        else if(o.op === 'update') all[o.path] = merge(all[o.path], clone(o.data));
        else all[o.path] = o.merge ? merge(all[o.path], clone(o.data)) : clone(o.data);
      }); }); },
    async listCol(p, w){ await tick(); outage(); return childrenOf(read(), p, w); },
    watchDoc(p, cb){
      let last;
      const w = () => { if(window.CR_OUTAGE) return; const v = JSON.stringify(read()[p] || null); if(v !== last){ last = v; cb(JSON.parse(v)); } };
      watchers.add(w); setTimeout(w, 0);
      return () => watchers.delete(w);
    },
    watchCol(p, cb, err, wh){
      let last;
      const w = () => { if(window.CR_OUTAGE) return; const v = JSON.stringify(childrenOf(read(), p, wh)); if(v !== last){ last = v; cb(JSON.parse(v)); } };
      watchers.add(w); setTimeout(w, 0);
      return () => watchers.delete(w);
    },
    isCol
  };
}
