/* =========================================================================
   CHAIN REACTION — match logic shared by every page
   -------------------------------------------------------------------------
   A match holds chains; a chain holds four seats, one per link. A seat is
   played by one player on their own computer, or by the computer (bot).
   Codes: one city per chain, one number per link - LIMA-1 (the maker)
   to LIMA-4 (the store) - typed "lima4". The chain's id is its city.
   ========================================================================= */
import { PUBLIC_HOST, PROJECT_HOSTS } from './config.js';

export const DEFAULT_WEEKS = 36;
export const MIN_WEEKS = 8, MAX_WEEKS = 60;
export const weeksOf = (m) => {
  const v = Math.floor(Number(m && m.weeks));
  return isFinite(v) ? Math.max(MIN_WEEKS, Math.min(MAX_WEEKS, v)) : DEFAULT_WEEKS;
};

/* Roles. A super admin names the admins; an admin runs the matches it is on. */
export const SUPER = 'superadmin', ADMIN = 'admin', REVOKED = 'revoked';
export const ROLE_LABEL = { superadmin:'super admin', admin:'admin', revoked:'no access' };

/* Admins may sign in with a plain login ("marie") instead of an e-mail:
   Firebase needs an e-mail, so a login becomes login@chainreaction.local. */
export const LOGIN_DOMAIN = 'chainreaction.local';
export function loginToEmail(s){
  s = String(s || '').trim().toLowerCase();
  if(!s) return '';
  if(s.indexOf('@') >= 0) return s;
  return s.replace(/[^a-z0-9._-]+/g, '.').replace(/^\.+|\.+$/g, '') + '@' + LOGIN_DOMAIN;
}
export function emailToLogin(e){
  e = String(e || '');
  return e.endsWith('@' + LOGIN_DOMAIN) ? e.slice(0, -LOGIN_DOMAIN.length - 1) : e;
}

/* where the players go: the short address on the project's own sites */
export function siteBase(){
  if(PUBLIC_HOST && PROJECT_HOSTS.indexOf(location.hostname) >= 0) return 'https://' + PUBLIC_HOST + '/';
  return location.origin + location.pathname.replace(/[^/]*$/, '');
}
/* what the players type in the address bar: the site's name and nothing after
   it. The home page has one button for them, Play, which leads to the
   sign-in screen (/play still opens that screen at once). */
export function playAddress(){
  return PUBLIC_HOST && PROJECT_HOSTS.indexOf(location.hostname) >= 0 ? PUBLIC_HOST : siteBase();
}
/* A seat signs in with its login alone (since the end of December 2026:
   before, the card also carried a password). The security rules still compare
   a key with the one kept in secrets/{seat}: that key is now the login. */
export const seatKey = (code) => codeLabel(code);
/* The link that signs a seat straight in: give it to the player (or to
   whoever takes over), not to the whole room. */
export function seatLink(code){
  const q = new URLSearchParams();
  q.set('code', codeLabel(code));
  const be = new URLSearchParams(location.search).get('backend');
  if(be) q.set('backend', be);
  return siteBase() + 'play.html?' + q.toString();
}

export const P = {
  bootstrap: 'config/bootstrap',
  admin:     (uid) => 'admins/' + uid,
  admins:    'admins',
  matches:   'matches',
  match:     (m) => 'matches/' + m,
  chains:    (m) => 'matches/' + m + '/chains',
  chain:     (m, c) => 'matches/' + m + '/chains/' + c,      /* name, params, bots, players, resetAt */
  ordersAll: (m) => 'matches/' + m + '/orders',
  orders:    (m, c) => 'matches/' + m + '/orders/' + c,      /* { o1:{week:qty}, … o4 } - the whole game */
  secrets:   (m) => 'matches/' + m + '/secrets',
  secret:    (m, s) => 'matches/' + m + '/secrets/' + s,     /* { pass } - facilitators only */
  claims:    (m) => 'matches/' + m + '/claims',
  claim:     (m, uid) => 'matches/' + m + '/claims/' + uid,  /* { seat, pass, at } */
  clock:     (m) => 'matches/' + m + '/clock/now',           /* { done:{seat:week}, wait:{chain:bool} } - for the players' pages */
  room:      (m) => 'matches/' + m + '/clock/room',          /* { wait:{chain:bool} } - for the facilitators' pages: no hands, so nothing to hear at each order */
  seenAll:   (m) => 'matches/' + m + '/seen',
  seen:      (m, s) => 'matches/' + m + '/seen/' + s,        /* { lastSeen, week, name } - facilitators' view */
  code:      (s) => 'codes/' + s                              /* { match, chain, link } */
};

/* ------------------------------------------------------------------ codes */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const PASSCH  = 'abcdefghjkmnpqrstuvwxyz23456789';
function rndInt(n){ const b = new Uint32Array(1); crypto.getRandomValues(b); return b[0] % n; }
const pick = (set, n) => { let s = ''; for(let i = 0; i < n; i++) s += set[rndInt(set.length)]; return s; };
export const newMatchId = () => 'm' + Date.now().toString(36) + pick(PASSCH, 4);
/* short, neutral cities, read aloud and typed from a card. Not Rome, nor
   Roma: "rome2" is the example in the login field, and an example must not
   open anybody's seat. */
export const CITIES = ('OSLO BERN LIMA NICE LYON BONN PISA BARI FARO CORK LUND BATH YORK GENT KIEL ULM '
  + 'RIGA GRAZ LINZ METZ CAEN ALBI PAU COMO ASTI LODI DOHA BAKU KOBE NARA AGEN VIGO TOUL LUGO ORAN').split(' ');
export const cityOrder = () => {
  const a = CITIES.slice();
  for(let i = a.length - 1; i > 0; i--){ const j = rndInt(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
};
export const randomPrefix = () => pick(LETTERS, 3);
export const seatCode = (chain, link) => chain + '-' + (link + 1);       /* link 0..3 -> LIMA-1..LIMA-4 */
export const chainOfSeat = (code) => String(code || '').split('-')[0];
export const linkOfSeat = (code) => Number(String(code || '').split('-')[1]) - 1;
export const codeLabel = (code) => String(code || '').replace('-', '').toLowerCase();
export const cityName = (c) => c.charAt(0) + c.slice(1).toLowerCase();
/* "lima4", "LIMA 4", "lima_04" all mean LIMA-4 */
export const normCode = (s) => {
  const c = String(s || '').trim().toUpperCase().replace(/\s+/g, '').replace(/_/g, '-');
  const m = /^([A-Z]{3,4})-?0*([1-4])$/.exec(c);
  return m ? m[1] + '-' + m[2] : c;
};
/* what a login looks like: anything else typed (the site's address, a first
   name) is answered at once, without asking the server */
export const isCode = (c) => /^[A-Z]{3,4}-[1-4]$/.test(c);
/* the password offered for a new admin (the seats have none): a short,
   neutral word and two digits without 0 or 1 */
const WORDS = ('amber azure cedar coral ivory jade linen maple olive onyx pearl sage slate stone teal topaz '
  + 'oak birch cobalt copper silver marble ochre flint').split(' ');
export const newPassword = () => WORDS[rndInt(WORDS.length)] + pick('23456789', 2);

/* ---------------------------------------------------------------------------
   The clock of the room. Inside a chain the four links always wait for each
   other: a week is known only once every link has ordered the week before
   (the engine says so). Between chains it is the facilitator's choice, as
   in Sold Out: "Others wait" ticked on a chain makes the whole room wait for
   it; unticked (the default) it plays at its own pace. A pause holds every
   chain at the end of the week that was open when it was pressed.

   Who says so. The facilitators' pages have every order: they work out up to
   which week the room is open and write it in the match (match.openTo), which
   every page listens to already: one write a week. The clock document,
   matches/{m}/clock/now, is there for a room without any facilitator's page
   open: a seat that waits looks at it now and then (play.js syncRoom).
     done.{seat}  the last week that seat has ordered (null: a bot plays it)
     wait.{chain} true: the others wait for it, false: they do not, null: removed
   A chain has closed the slowest of its human seats' weeks; a chain played
   only by bots never holds anybody.
   --------------------------------------------------------------------------- */
export function clockChains(clock, weeks){
  if(!clock) return [];
  const done = clock.done || {}, wait = clock.wait || {};
  return Object.keys(wait).filter((c) => wait[c] !== null && wait[c] !== undefined).map((c) => {
    const hands = Object.keys(done).filter((s) => chainOfSeat(s) === c && done[s] !== null && done[s] !== undefined)
      .map((s) => wk(done[s], weeks));
    return { id:c, data:{ weekDone: hands.length ? Math.min.apply(null, hands) : weeks, active: wait[c] !== false } };
  });
}
const wk = (v, weeks) => { v = Math.floor(Number(v)); return isFinite(v) ? Math.max(0, Math.min(weeks, v)) : 0; };
export function activeProgress(list){
  return (list || []).filter((p) => p.data && p.data.active !== false);
}
/* the last week every waited chain has closed (0 = none yet) */
export function syncedWeek(list, weeks){
  const act = activeProgress(list);
  if(!act.length) return 0;
  return Math.min.apply(null, act.map((p) => wk(p.data.weekDone, weeks)));
}
/* the week the chain furthest ahead is playing */
export function frontWeek(list, weeks){
  const top = Math.max.apply(null, [0].concat((list || []).map((p) => wk(p.data && p.data.weekDone, weeks))));
  return Math.min(weeks, top + 1);
}
/* the week the room is at, as the chains stand - whatever the pause, and "open the next week anyway" */
export function roomWeek(match, list){
  const weeks = weeksOf(match);
  return Math.min(weeks, activeProgress(list).length ? syncedWeek(list, weeks) + 1 : frontWeek(list, weeks));
}
/* the highest week a chain may play right now (0 = nothing open) */
export function openWeek(match, list){
  if(!match) return 0;
  const weeks = weeksOf(match);
  /* week 1 is open to every seat once it has read its briefing; week 2
     waits for the facilitator's start */
  if(!match.started) return 1;
  let w = Math.min(Math.max(roomWeek(match, list), match.forceWeek || 0), weeks);
  if(match.paused && match.holdWeek) w = Math.min(w, match.holdWeek);
  return w;
}
/* May a seat play week w, as far as the ROOM goes? (Its own chain is the
   engine's business.) The match document is enough: without any chain waited
   for nothing holds the seat, and with one the facilitator's page writes there
   up to which week the room is open (openTo). list, the chains read from the
   clock, is for a room whose facilitator's pages are all closed. */
export function roomAllows(match, w, list){
  if(!match) return false;
  const weeks = weeksOf(match);
  if(w > weeks) return false;
  if(!match.started) return w <= 1;
  if(match.paused && match.holdWeek && w > match.holdWeek) return false;
  if(!match.waitAny || w <= Math.max(match.openTo || 0, match.forceWeek || 0)) return true;
  return !!(list && list.length) && w <= openWeek(match, list);
}
/* the week shown on the live screen: closed by every waited chain */
export function shownWeek(match, list){
  const weeks = weeksOf(match);
  return Math.min(weeks, Math.max(syncedWeek(list, weeks), ((match && match.forceWeek) || 0) - 1));
}

/* ------------------------------------------------------------- formatting */
/* a number: no-break spaces, so that "1 802" never breaks across two lines */
export const fmt = (n) => Math.round(n || 0).toLocaleString('fr-FR').replace(/[\u202f\u00a0 ]/g, '\u00a0');
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
  (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
export const plural = (n, one, many) => n === 1 ? one : many;
