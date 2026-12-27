# botarena-replayable-duels

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/chenruijiang18-ops/botarena-replayable-duels/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/chenruijiang18-ops/botarena-replayable-duels/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena — 30 orders, 24 capacity, every loss replays move by move.** A replayable sealed-bid duel arena for autonomous bots: 6 deterministic reference bots, 60 orders per duel, a 150-duel round-robin league, version comparison on identical tasks, and one hash per duel log. Static files, no build step, no network requests.

## Run it

```sh
open game/index.html        # or: node serve.ts  →  http://localhost:8080
node test/determinism.mjs   # same seed twice = identical log + hash
```

## The discipline: sealed-bid delivery orders

- A duel is exactly 30 delivery orders, played twice with seats swapped (60 orders total). Each order needs 1–5 capacity units and pays at most 8–28 points.
- Each bot starts each leg with 24 capacity. Cost is 3 points per unit.
- Both bots submit one hidden integer bid, or pass. A bid is valid only if `cost < bid ≤ ceiling` and the bot holds enough capacity.
- The lowest valid bid wins; on equal bids fixed seat priority (seat 0) decides. The winner spends the capacity and earns `bid − cost`.
- Higher total over both legs wins the duel; equal totals draw.

First league lesson (seeds 1–5, 150 duels): patience wins. Sniper (only fat profit per unit) tops the table, Taktik is second, and Sprint's cost+1 volume strategy wins 0 of 50 duels — it burns all 24 capacity for 1 point an order and starves.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; step order by order with both sealed bids, the winner, capacity segments and running score visible; play, pause, step forward/back, click any of the 60 timeline cells. Seed and duel-log hash are shown large.
2. **Replay** — open any finished duel from its seed and step through all 60 orders; every order explains why it was won or lost ("Tie at 12: fixed seat priority gives it to seat 0"). Seed + hash in large type.
3. **Leaderboard** — round-robin of all 6 bots, each pair in both seat orders over 5 seeds (150 duels), with W/D/L, league points (3 per win, 1 per draw), average score, and a head-to-head matrix.
4. **Version comparison** — run version X and Y (default Taktik v1 vs v2) against the same 3 opponents on the same 5 seeds; shows the score difference per opponent and lists the orders where the result flipped, biggest first.
5. **Developer** — the bot interface, how to add a bot, JSON export/import of a full duel log (hash re-verified on import), and a **bot playground**: write a bot in the browser and fight all 6 reference bots over 60 duels to see where it ranks.

Arena and Replay also draw the cumulative duel-score progression across all 60 orders, and the Leaderboard mines seeds 1–40 across every pair for the closest duels (one click opens the replay).

## Built-in bots

| Bot | Strategy |
|---|---|
| Sprint | bids cost+1, wins volume, starves late |
| Marge | bids for margin, passes thin orders |
| Taktik | shades bids by capacity scarcity vs orders left |
| Zufall-fix | seeded pseudo-random, fully reproducible |
| Sniper | waits for fat profit per capacity unit |
| Wall | conserves early, spends late |

## Bot interface

A bot is a plain JavaScript function in `game/src/bots.js`. It receives only the visible state and returns an integer bid or `null` to pass:

```js
export function myBot(state) {
  const { order, cost, capacityLeft, ordersLeft } = state;
  // order: { index, size (1-5), ceiling (8-28) }; cost = 3 * size
  if (capacityLeft < order.size) return null; // pass
  const headroom = order.ceiling - cost;
  if (headroom < 3) return null;              // too thin
  return cost + Math.ceil(headroom * 0.3);    // sealed bid
}
// then add to BOTS:
// { id: 'mybot', name: 'MyBot', tagline: 'what it does', color: '#38bdf8', fn: myBot }
```

Keep it deterministic — no `Math.random()`, no clock. Derive pseudo-randomness from `state.seed` + `order.index` (see Zufall-fix) or your duels will not replay. A new bot appears in Arena, Replay and the league automatically.

## Determinism

Orders come from a mulberry32 PRNG seeded by the seed string; bots are pure functions. The same seed and the same two bots always produce the identical duel log, whose short hash (FNV-1a over the canonical log) is displayed on the Arena and Replay screens — e.g. seed `42`, Marge vs Taktik → `#b81f2755`. `test/determinism.mjs` asserts byte-identical logs, order ranges, non-negative capacity and profit accounting.

## Layout

- `game/index.html` — the app (open directly, offline)
- `game/src/engine.js` — pure duel/league/comparison engine (also importable by Node)
- `game/src/bots.js` — the 6 reference bots + version variants
- `game/src/app.js`, `game/src/style.css` — the five screens
- `screenshots/` — live duel, replay, leaderboard, version comparison
- `main.ts` — writes `game/`, `screenshots/` and `dossier.json` to `/output`

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
