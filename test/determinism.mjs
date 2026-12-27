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
