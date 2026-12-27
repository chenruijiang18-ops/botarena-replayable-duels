// BotArena reference bots. A bot is a pure function: visible state in, integer bid or null (pass) out.
// Deterministic: no Math.random, no Date. Zufall-fix derives its "randomness" from seed+leg+index.

function clampBid(state, bid) {
  const { order, cost, capacityLeft } = state;
  if (capacityLeft < order.size) return null;
  if (!Number.isFinite(bid)) return null;
  const b = Math.round(bid);
  if (b <= cost || b > order.ceiling) return null;
  return b;
}

// Sprint: bids cost+1, wins volume, earns 1 pt per order. Starves late.
function sprint(state) {
  return clampBid(state, state.cost + 1);
}

// Marge: bids for margin, ~55% of the way from cost to ceiling. Passes thin orders.
function marge(state) {
  const { order, cost } = state;
  const headroom = order.ceiling - cost;
  if (headroom < 4) return null;
  return clampBid(state, cost + Math.max(2, Math.round(headroom * 0.45)));
}

// Taktik factory: aggression shades how close to cost it bids when capacity is scarce
// relative to the orders still to come. v1 is patient, v2 presses harder.
export function makeTaktik(aggression) {
  return function taktik(state) {
    const { order, cost, capacityLeft, ordersLeft } = state;
    const headroom = order.ceiling - cost;
    if (headroom < 2) return null;
    // Expected future demand: average size 3 per remaining order.
    const demand = Math.max(1, ordersLeft * 3);
    const scarcity = Math.min(1, capacityLeft / demand); // 1 = plenty, 0 = starved
    // Plenty of capacity -> bid low to win. Scarce -> only win at a fat margin.
    const shade = 0.12 + (1 - scarcity) * 0.62 - aggression * 0.18;
    const profitPerUnit = headroom / order.size;
    if (scarcity < 0.35 && profitPerUnit < 1.6 + aggression) return null; // save units
    return clampBid(state, cost + Math.max(1, Math.round(headroom * Math.max(0.06, shade))));
  };
}

// Zufall-fix: seeded pseudo-random bid in (cost, ceiling], sometimes passes. Fully reproducible.
function zufallFix(state) {
  const { order, cost, seed, leg, seat } = state;
  let h = 2166136261 >>> 0;
  const s = `${seed}|${leg}|${order.index}|${seat}|zufall`;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  const r = ((h >>> 0) % 1000) / 1000;
  if (r < 0.15) return null;
  const headroom = order.ceiling - cost;
  if (headroom < 1) return null;
  return clampBid(state, cost + 1 + Math.floor(r * headroom));
}

// Sniper: only strikes when profit per capacity unit is high; bids just under ceiling.
function sniper(state) {
  const { order, cost } = state;
  const headroom = order.ceiling - cost;
  if (headroom / order.size < 2.4) return null;
  return clampBid(state, order.ceiling - Math.max(1, Math.round(headroom * 0.25)));
}

// Wall: conserves capacity early (high bids / passes), spends freely in the last third.
function wall(state) {
  const { order, cost, ordersLeft } = state;
  const headroom = order.ceiling - cost;
  if (headroom < 2) return null;
  const late = ordersLeft <= 10;
  if (!late && headroom / order.size < 2.0) return null;
  const shade = late ? 0.15 : 0.6;
  return clampBid(state, cost + Math.max(1, Math.round(headroom * shade)));
}

export const BOTS = [
  { id: 'sprint', name: 'Sprint', tagline: 'cost+1, wins volume, starves late', color: '#22d3ee', fn: sprint },
  { id: 'marge', name: 'Marge', tagline: 'bids for margin, passes thin orders', color: '#f472b6', fn: marge },
  { id: 'taktik', name: 'Taktik', tagline: 'shades bids by capacity scarcity', color: '#a3e635', fn: makeTaktik(0.5) },
  { id: 'zufall', name: 'Zufall-fix', tagline: 'seeded pseudo-random, reproducible', color: '#facc15', fn: zufallFix },
  { id: 'sniper', name: 'Sniper', tagline: 'waits for fat profit per unit', color: '#fb923c', fn: sniper },
  { id: 'wall', name: 'Wall', tagline: 'conserves early, spends late', color: '#818cf8', fn: wall },
];

// Version variants for the comparison screen: same brain, different aggression.
export const VERSIONS = [
  { id: 'taktik-v1', name: 'Taktik v1', tagline: 'pressing shade (aggression 0.85)', color: '#a3e635', fn: makeTaktik(0.85) },
  { id: 'taktik-v2', name: 'Taktik v2', tagline: 'patient shade (aggression 0.2)', color: '#4ade80', fn: makeTaktik(0.2) },
  { id: 'marge-v1', name: 'Marge v1', tagline: 'margin 55% (reference)', color: '#f472b6', fn: marge },
  { id: 'sprint-v1', name: 'Sprint v1', tagline: 'cost+1 (reference)', color: '#22d3ee', fn: sprint },
];

export function botById(id) {
  return BOTS.find((b) => b.id === id) || VERSIONS.find((b) => b.id === id) || BOTS[0];
}
