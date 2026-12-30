/* =========================================================================
   CHAIN REACTION — where each chain of a match is, for the facilitator's
   pages (admin, live screen, debrief): the same replay of the orders, the
   same "closed" week, on every page.
   ========================================================================= */
import * as S from './store.js';
import { normalize, simulate, stats } from './engine.js';
import { P, weeksOf, roomWeek } from './match.js';

export function chainInfo(matchId, M, c, ordersDoc){
  const W = weeksOf(M);
  const p = normalize(c.data.params);
  const bots = [0, 1, 2, 3].map((k) => !!((c.data.bots || {})[String(k + 1)]));
  const d = ordersDoc || {};
  const orders = [0, 1, 2, 3].map((k) => d['o' + (k + 1)] || {});
  const sim = simulate(p, orders, { weeks:W, bots, seed:matchId + '|' + c.id + '|' + (c.data.resetAt || 0) });
  const humans = [0, 1, 2, 3].filter((k) => !bots[k]);
  /* the last week every human seat has ordered */
  const closed = Math.min(W, humans.length ? Math.min(...humans.map((k) => sim.next[k] - 1)) : sim.known);
  const played = orders.some((o) => Object.keys(o).length > 0);
  return { c, id:c.id, p, sim, bots, humans, orders, closed, played };
}

/* Every chain of the match. A chain played only by bots would run to the
   last week at once: it keeps pace with the furthest chain that has people
   in it (and shows nothing before the game starts). */
export function roomInfo(matchId, M, chains, ordersDocs){
  const W = weeksOf(M);
  const list = chains.map((c) => chainInfo(matchId, M, c, (ordersDocs || {})[c.id]));
  const people = list.filter((x) => x.humans.length);
  const front = people.length ? Math.max(...people.map((x) => x.closed)) : W;
  list.forEach((x) => {
    if(!x.humans.length){ x.closed = Math.min(x.closed, M && M.started ? front : 0); x.played = x.closed > 0; }
    x.st = stats(x.sim, x.closed);
    x.finished = x.closed >= W;
  });
  return list;
}

/* While the room waits for some chains ("Others wait", match.waitAny), the
   facilitators' pages say in the match itself up to which week it is open
   (match.openTo): the players' pages listen to the match already, so a week
   opens with one write, and nobody has to watch the hands of everybody else.
   list: the chains as match.js counts them, { id, data:{ weekDone, active } }.
   patience: the live screen lets the console go first, and does it alone if
   the console is closed. */
let opening = 0, openTimer = null, openAt = 0;
export function keepRoomOpen(matchId, M, list, patience){
  const w = M && M.started && M.waitAny && list.length ? roomWeek(M, list) : 0;
  if(!w || w === M.openTo){ clearTimeout(openTimer); opening = 0; return; }
  if(opening === w && Date.now() - openAt < (patience || 0) + 4000) return;      /* being done */
  clearTimeout(openTimer); opening = w; openAt = Date.now();
  openTimer = setTimeout(() => {
    S.updateDoc(P.match(matchId), { openTo:w }).catch((e) => { opening = 0; console.warn('the room not opened', e); });
  }, patience || 0);
}
