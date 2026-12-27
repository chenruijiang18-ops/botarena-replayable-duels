import assert from 'node:assert';
import { BOTS, botById } from '../game/src/bots.js';
import { generateOrders, runDuel, runLeague, compareVersions } from '../game/src/engine.js';

const orders = generateOrders('42');
assert.equal(orders.length, 30);
for (const o of orders) { assert.ok(o.size >= 1 && o.size <= 5); assert.ok(o.ceiling >= 8 && o.ceiling <= 28); }
assert.deepEqual(generateOrders('42'), orders);

const d1 = runDuel(botById('sprint'), botById('taktik'), '42');
const d2 = runDuel(botById('sprint'), botById('taktik'), '42');
assert.equal(JSON.stringify(d1), JSON.stringify(d2));
assert.equal(d1.hash, d2.hash);
console.log('seed 42 Sprint vs Taktik:', d1.totalA, '-', d1.totalB, 'hash', d1.hash, 'winner', d1.winner);
for (const leg of d1.legs) for (const e of leg.events) {
  assert.ok(e.cap0 >= 0 && e.cap1 >= 0);
  if (e.winnerSeat !== null) assert.equal(e.profit, (e.winnerSeat === 0 ? e.bid0 : e.bid1) - e.cost);
}
const league = runLeague(BOTS, ['1','2','3','4','5']);
console.log('league duels', league.duels);
for (const r of league.standings) console.log(r.name, r.w+'W', r.d+'D', r.l+'L', r.points+'pts', 'avg', r.avgScore.toFixed(1));
assert.equal(league.duels, 150);
const cmp = compareVersions(botById('taktik-v1'), botById('taktik-v2'), ['sprint','marge','sniper'].map(botById), ['11','22','33','44','55']);
console.log('compare diff', cmp.diff, 'flipped', cmp.flipped.length);
console.log('ALL DETERMINISM TESTS PASS');

// Seat-swap + tie priority + every pair stable across seeds.
import { runLeg } from '../game/src/engine.js';
const tieBot = (id) => ({ id, name: id, fn: (s) => (s.cost + 2 <= s.order.ceiling && s.capacityLeft >= s.order.size ? s.cost + 2 : null) });
const tieLeg = runLeg(tieBot('x'), tieBot('y'), generateOrders('9'), '9', 1);
for (const e of tieLeg.events) if (e.bid0 !== null && e.bid0 === e.bid1) assert.equal(e.winnerSeat, 0);
for (const a of BOTS) for (const b of BOTS) {
  if (a.id === b.id) continue;
  const x = runDuel(a, b, '777'); const y = runDuel(a, b, '777');
  assert.equal(x.hash, y.hash);
  assert.equal(x.totalA, x.legs[0].score0 + x.legs[1].score1);
  assert.equal(x.totalB, x.legs[0].score1 + x.legs[1].score0);
  assert.equal(x.legs[0].seat0, a.id); assert.equal(x.legs[1].seat0, b.id);
  assert.deepEqual(x.orders, generateOrders('777'));
}
console.log('SEAT-SWAP + TIE + ALL-PAIRS TESTS PASS');
