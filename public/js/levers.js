/* =========================================================================
   CHAIN REACTION — the yardsticks of the debrief, shared by the debrief page
   and the players' PDF: the same chain replayed by bots (typical players,
   an average of five runs; calm players).
   ========================================================================= */
import { normalize, stats, replay } from './engine.js';

export const SEEDS = ['a', 'b', 'c', 'd', 'e'];

export function avgCost(p, W, kind, extra){
  if(kind === 'calm') return stats(replay(p, W, 'calm', 'calm', extra)).total;
  /* an average of five runs: written to the unit, not to the decimal */
  return Math.round(SEEDS.reduce((s, sd) => s + stats(replay(p, W, sd, 'typical', extra)).total, 0) / SEEDS.length);
}

/* the cost of a reference chain, link by link */
export function splitRef(p, W, kind){
  if(kind === 'calm') return stats(replay(p, W, 'calm', 'calm')).links.map((l) => l.cost);
  const acc = [0, 0, 0, 0];
  SEEDS.forEach((sd) => stats(replay(p, W, sd, 'typical')).links.forEach((l, k) => { acc[k] += l.cost / SEEDS.length; }));
  return acc.map((v) => Math.round(v));
}

/* No longer used: step 5 of the debrief ("what changes it") was taken out on 30 December 2026, too hard to
   follow in the room. Kept for one more version, because a browser may hold the former page for an hour and
   that page asks for it: a module without this name would leave it blank. Remove it at the next update. */
export function levers(p, n){
  const base = avgCost(p, n, 'typical');
  const fast = normalize(Object.assign({}, p, { info:p.info.map((v, k) => k === 0 ? 0 : 1) }));
  const short = normalize(Object.assign({}, p, { ship:p.ship.map((v) => Math.max(1, Math.round(v / 2))) }));
  const all = normalize(Object.assign({}, fast, { ship:short.ship }));
  return { base, list:[
    { label:'Counting everything already on its way', short:'Count what is already on its way', cost:avgCost(p, n, 'calm'),
      note:'Same chain, same delays: each link subtracts what it has already ordered.' },
    { label:'Sharing the shop\'s sales with every link', short:'Share the shop\'s sales with every link', cost:avgCost(p, n, 'typical', { shareDemand:true }),
      note:'Each link plans on what the customers buy, not on the orders it receives.' },
    { label:'Orders read the next week', short:'Read the orders the next week', cost:avgCost(fast, n, 'typical'),
      note:'Every order delay cut to one week (planning at the maker: none).' },
    { label:'Production and transport twice as fast', short:'Make and ship twice as fast', cost:avgCost(short, n, 'typical'),
      note:'Every production and transport time halved.' },
    { label:'All of it', short:'All of it', cost:avgCost(all, n, 'calm', { shareDemand:true }),
      note:'Calm players, shared sales, short delays.' }
  ] };
}
