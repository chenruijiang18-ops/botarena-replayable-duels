// BotArena engine: sealed-bid delivery duels. Pure ESM, no DOM, no network.
// Same seed + same bots => byte-identical duel log (and hash), in browser and Node alike.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function mulberry32(a) {
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 30 orders: size 1-5, ceiling 8-28. Deterministic from the seed string.
export function generateOrders(seed) {
  const rand = mulberry32(hashSeed(`botarena-orders:${seed}`));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rand() * 5),
      ceiling: 8 + Math.floor(rand() * 21),
    });
  }
  return orders;
}

function validBid(bot, state) {
  let bid;
  try { bid = bot.fn(state); } catch { return null; }
  if (bid === null || bid === undefined) return null;
  if (!Number.isInteger(bid)) return null;
  if (bid <= state.cost || bid > state.order.ceiling) return null;
  if (state.capacityLeft < state.order.size) return null;
  return bid;
}

function reasonFor(ev, seat0, seat1) {
  const { bid0, bid1, ceiling, cost, winnerSeat } = ev;
  if (bid0 === null && bid1 === null) {
    if (ceiling <= cost) return `Both passed: ceiling ${ceiling} does not beat cost ${cost}. Nobody can profit.`;
    return `Both passed at ceiling ${ceiling} (cost ${cost}): neither bot wanted this order.`;
  }
  if (bid0 !== null && bid1 === null) return `${seat1.name} passed, so ${seat0.name} takes it at ${bid0} (+${bid0 - cost}).`;
  if (bid0 === null && bid1 !== null) return `${seat0.name} passed, so ${seat1.name} takes it at ${bid1} (+${bid1 - cost}).`;
  if (bid0 === bid1) return `Tie at ${bid0}: fixed seat priority gives it to seat 0 (${seat0.name}), +${bid0 - cost}.`;
  const winner = winnerSeat === 0 ? seat0 : seat1;
  const loser = winnerSeat === 0 ? seat1 : seat0;
  const winBid = winnerSeat === 0 ? bid0 : bid1;
  const loseBid = winnerSeat === 0 ? bid1 : bid0;
  return `${winner.name} bid ${winBid} < ${loser.name} ${loseBid}: lowest bid wins, +${winBid - cost} profit.`;
}

// One leg: seat0 bot vs seat1 bot over the 30 orders. Seat 0 wins ties.
export function runLeg(seat0, seat1, orders, seed, leg) {
  const cap = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const events = [];
  for (const order of orders) {
    const cost = order.size * COST_PER_UNIT;
    const mkState = (seat) => ({
      order, cost,
      capacityLeft: cap[seat],
      ordersLeft: ORDERS_PER_LEG - order.index,
      score: score[seat],
      opponentScore: score[1 - seat],
      seat, seed, leg,
    });
    const bid0 = validBid(seat0, mkState(0));
    const bid1 = validBid(seat1, mkState(1));
    let winnerSeat = null;
    if (bid0 !== null && bid1 !== null) winnerSeat = bid0 <= bid1 ? 0 : 1; // tie -> seat 0
    else if (bid0 !== null) winnerSeat = 0;
    else if (bid1 !== null) winnerSeat = 1;
    let profit = 0;
    if (winnerSeat !== null) {
      const winBid = winnerSeat === 0 ? bid0 : bid1;
      profit = winBid - cost;
      cap[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    const ev = {
      leg, index: order.index, size: order.size, ceiling: order.ceiling, cost,
      bid0, bid1, winnerSeat, profit,
      cap0: cap[0], cap1: cap[1], score0: score[0], score1: score[1],
    };
    ev.reason = reasonFor(ev, seat0, seat1);
    events.push(ev);
  }
  return { leg, seat0: seat0.id, seat1: seat1.id, events, score0: score[0], score1: score[1] };
}

// Short hash of the canonical duel log: 8 hex chars, FNV-1a over the JSON.
export function logHash(log) {
  const canonical = JSON.stringify({
    seed: log.seed, a: log.botA, b: log.botB,
    legs: log.legs.map((l) => [l.seat0, l.seat1, l.events.map((e) => [e.bid0, e.bid1, e.winnerSeat, e.profit])]),
    totalA: log.totalA, totalB: log.totalB,
  });
  let h = 2166136261 >>> 0;
  for (let i = 0; i < canonical.length; i++) { h ^= canonical.charCodeAt(i); h = Math.imul(h, 16777619); }
  // Second pass with a different prime mix to spread short inputs.
  let h2 = 42424242 >>> 0;
  for (let i = canonical.length - 1; i >= 0; i--) { h2 ^= canonical.charCodeAt(i); h2 = Math.imul(h2, 2654435761); }
  return ((h ^ h2) >>> 0).toString(16).padStart(8, '0');
}

// A duel: same 30 orders twice, seats swapped. Higher total wins.
export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const leg1 = runLeg(botA, botB, orders, seed, 1);
  const leg2 = runLeg(botB, botA, orders, seed, 2);
  const totalA = leg1.score0 + leg2.score1;
  const totalB = leg1.score1 + leg2.score0;
  const log = {
    game: 'botarena', version: 1, seed: String(seed),
    botA: botA.id, botB: botB.id, orders,
    legs: [leg1, leg2], totalA, totalB,
    winner: totalA > totalB ? botA.id : totalB > totalA ? botB.id : null,
  };
  log.hash = logHash(log);
  return log;
}

// Round-robin: every pair, both seat orders, over the given seeds.
export function runLeague(bots, seeds) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b.id, name: b.name, color: b.color, w: 0, d: 0, l: 0, points: 0, scoreSum: 0, duels: 0,
  }]));
  const results = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        for (const [a, b] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
          const duel = runDuel(a, b, seed);
          results.push({ a: a.id, b: b.id, seed: String(seed), totalA: duel.totalA, totalB: duel.totalB, winner: duel.winner, hash: duel.hash });
          const ta = table.get(a.id); const tb = table.get(b.id);
          ta.duels++; tb.duels++;
          ta.scoreSum += duel.totalA; tb.scoreSum += duel.totalB;
          if (duel.winner === a.id) { ta.w++; tb.l++; ta.points += 3; }
          else if (duel.winner === b.id) { tb.w++; ta.l++; tb.points += 3; }
          else { ta.d++; tb.d++; ta.points += 1; tb.points += 1; }
        }
      }
    }
  }
  const standings = [...table.values()]
    .map((r) => ({ ...r, avgScore: r.duels ? r.scoreSum / r.duels : 0 }))
    .sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
  return { standings, results, seeds: seeds.map(String), duels: results.length };
}

// Version X vs Y against the same opponents on the same seeds; list flipped orders.
export function compareVersions(botX, botY, opponents, seeds) {
  const perOpponent = [];
  const flipped = [];
  let totalX = 0; let totalY = 0; let winsX = 0; let winsY = 0; let drawsX = 0; let drawsY = 0;
  for (const opp of opponents) {
    let scoreX = 0; let scoreY = 0; let wX = 0; let wY = 0;
    for (const seed of seeds) {
      const dx = runDuel(botX, opp, seed);
      const dy = runDuel(botY, opp, seed);
      scoreX += dx.totalA; scoreY += dy.totalA;
      if (dx.winner === botX.id) wX++; else if (dx.winner === null) drawsX++;
      if (dy.winner === botY.id) wY++; else if (dy.winner === null) drawsY++;
      // Diff order by order: the version bot sits in seat 0 in leg 1, seat 1 in leg 2.
      for (let leg = 0; leg < 2; leg++) {
        const seat = leg === 0 ? 0 : 1;
        for (let k = 0; k < ORDERS_PER_LEG; k++) {
          const ex = dx.legs[leg].events[k];
          const ey = dy.legs[leg].events[k];
          const wonX = ex.winnerSeat === seat;
          const wonY = ey.winnerSeat === seat;
          const profitX = wonX ? ex.profit : 0;
          const profitY = wonY ? ey.profit : 0;
          if (wonX !== wonY || profitX !== profitY) {
            flipped.push({
              opponent: opp.id, seed: String(seed), leg: leg + 1, index: k,
              size: ex.size, ceiling: ex.ceiling,
              bidX: seat === 0 ? ex.bid0 : ex.bid1,
              bidY: seat === 0 ? ey.bid0 : ey.bid1,
              wonX, wonY, profitX, profitY,
              delta: profitY - profitX,
            });
          }
        }
      }
    }
    totalX += scoreX; totalY += scoreY; winsX += wX; winsY += wY;
    perOpponent.push({ opponent: opp.id, name: opp.name, scoreX, scoreY, diff: scoreY - scoreX, winsX: wX, winsY: wY, duels: seeds.length });
  }
  flipped.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return {
    botX: botX.id, botY: botY.id, perOpponent, flipped,
    totalX, totalY, diff: totalY - totalX, winsX, winsY, drawsX, drawsY,
    duels: opponents.length * seeds.length,
  };
}
