import { BOTS, VERSIONS, botById } from './bots.js';
import { runDuel, runLeague, compareVersions, logHash, START_CAPACITY } from './engine.js';

const $ = (sel, el = document) => el.querySelector(sel);
const params = new URLSearchParams(location.search);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

document.getElementById('topStats').innerHTML = `
  <div><b>6</b><i>reference bots</i></div>
  <div><b>60</b><i>orders per duel</i></div>
  <div><b>150</b><i>league duels</i></div>
  <div><b>1</b><i>hash per duel</i></div>`;

// ---------- shared duel viewer (Arena + Replay) ----------
function flatEvents(log) {
  // Flatten both legs; each event knows which bot sat in seat 0/1.
  const out = [];
  for (const leg of log.legs) {
    const seat0 = botById(leg.seat0);
    const seat1 = botById(leg.seat1);
    for (const ev of leg.events) out.push({ ...ev, seat0, seat1 });
  }
  return out;
}

function capSegs(left, color) {
  let s = '';
  for (let i = 0; i < START_CAPACITY; i++) s += `<i class="${i < left ? 'on' : ''}"></i>`;
  return `<div class="cap-segs" style="--c:${color}">${s}</div>`;
}

function botPanel(bot, seat, bid, ev, isWinner) {
  const cap = seat === 0 ? ev.cap0 : ev.cap1;
  const score = seat === 0 ? ev.score0 : ev.score1;
  const barPct = bid === null ? 0 : Math.min(100, (bid / 28) * 100);
  return `<div class="bot-panel ${isWinner ? 'winner' : ''}" style="--c:${bot.color}">
    ${isWinner ? `<div class="profit-pop">+${ev.profit} pts</div>` : ''}
    <div class="seat">Seat ${seat}${seat === 0 ? ' · wins ties' : ''}</div>
    <h2>${esc(bot.name)}</h2>
    <p class="tag">${esc(bot.tagline)}</p>
    <div class="bid-label">Sealed bid</div>
    ${bid === null ? '<div class="bid-num pass">PASS</div>' : `<div class="bid-num">${bid}</div>`}
    <div class="bid-bar"><i style="width:${barPct}%"></i></div>
    <div class="score-row"><span class="score">${score} <small>pts this leg</small></span>
    <span class="cap-label">${cap}/${START_CAPACITY} capacity</span></div>
    ${capSegs(cap, bot.color)}
  </div>`;
}

function duelHTML(log, step) {
  const events = flatEvents(log);
  const ev = events[step];
  const a = botById(log.botA); const b = botById(log.botB);
  // Cumulative duel score up to this step (leg 1 final counts once leg 2 starts).
  let cumA = 0; let cumB = 0;
  for (let i = 0; i <= step; i++) {
    const e = events[i];
    if (e.winnerSeat !== null) {
      const winnerId = e.winnerSeat === 0 ? e.seat0.id : e.seat1.id;
      if (winnerId === log.botA) cumA += e.profit; else cumB += e.profit;
    }
  }
  const done = step === events.length - 1;
  const verdict = done
    ? (log.winner === null
      ? `Draw ${log.totalA}–${log.totalB} over both legs.`
      : `${botById(log.winner).name} wins the duel ${Math.max(log.totalA, log.totalB)}–${Math.min(log.totalA, log.totalB)} over both legs.`)
    : '';
  const cells = events.map((e, i) => {
    const winnerId = e.winnerSeat === null ? null : (e.winnerSeat === 0 ? e.seat0.id : e.seat1.id);
    const cls = winnerId === null ? '' : (winnerId === log.botA ? 'w0' : 'w1');
    return `<button data-step="${i}" class="${cls} ${i === step ? 'cur' : ''}" title="Leg ${e.leg} order ${e.index + 1}">${e.index + 1}</button>`;
  }).join('');
  return `
  <div class="duel-grid">
    ${botPanel(ev.seat0, 0, ev.bid0, ev, ev.winnerSeat === 0)}
    <div class="order-card">
      <div class="k">Leg ${ev.leg} of 2 · seats ${ev.leg === 1 ? 'as drawn' : 'swapped'}</div>
      <div class="order-no">ORDER ${ev.index + 1} / 30</div>
      <div class="k">Price ceiling</div>
      <div class="ceiling">${ev.ceiling}</div>
      <div class="meta">size <b>${ev.size} units</b> · cost <b>${ev.cost}</b></div>
      <div class="meta">max profit <b>${ev.ceiling - ev.cost}</b> · lowest bid wins</div>
      <div class="vs">${esc(a.name)} vs ${esc(b.name)}</div>
      <div class="meta">duel score so far <b>${cumA}–${cumB}</b> · hash #${log.hash}</div>
    </div>
    ${botPanel(ev.seat1, 1, ev.bid1, ev, ev.winnerSeat === 1)}
  </div>
  <p class="reason">${esc(ev.reason)}${verdict ? ` <b>${esc(verdict)}</b>` : ''}</p>
  ${scoreChart(events, step, a, b, log.botA)}
  <div class="timeline" style="--ca:${a.color};--cb:${b.color}">${cells}</div>
  <div class="timeline-labels"><span>LEG 1 · ${esc(a.name)} in seat 0</span><span>LEG 2 · ${esc(b.name)} in seat 0</span></div>`;
}

// Cumulative duel-score lines for both bots, drawn up to the current step.
function scoreChart(events, step, a, b, botAId) {
  const W = 1180; const H = 92; const pad = 8;
  let cumA = 0; let cumB = 0; const ptsA = [[0, 0]]; const ptsB = [[0, 0]];
  events.forEach((e, i) => {
    if (e.winnerSeat !== null) {
      const winnerId = e.winnerSeat === 0 ? e.seat0.id : e.seat1.id;
      if (winnerId === botAId) cumA += e.profit; else cumB += e.profit;
    }
    ptsA.push([i + 1, cumA]); ptsB.push([i + 1, cumB]);
  });
  const maxY = Math.max(10, cumA, cumB);
  const xy = ([x, y]) => `${(pad + (x / 60) * (W - 2 * pad)).toFixed(1)},${(H - pad - (y / maxY) * (H - 2 * pad)).toFixed(1)}`;
  const upto = (pts) => pts.slice(0, step + 2).map(xy).join(' ');
  const full = (pts) => pts.map(xy).join(' ');
  const curX = pad + ((step + 1) / 60) * (W - 2 * pad);
  return `<div class="chart-wrap">
    <div class="chart-labels"><span style="color:${a.color}">■ ${esc(a.name)} cumulative</span>
    <span>duel score progression · 60 orders · leg break at 30</span>
    <span style="color:${b.color}">${esc(b.name)} cumulative ■</span></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="score-chart" aria-label="Cumulative score chart">
      <line x1="${W / 2}" y1="0" x2="${W / 2}" y2="${H}" stroke="#22305a" stroke-dasharray="4 4"/>
      <polyline points="${full(ptsA)}" fill="none" stroke="${a.color}" stroke-width="1.5" opacity="0.35"/>
      <polyline points="${full(ptsB)}" fill="none" stroke="${b.color}" stroke-width="1.5" opacity="0.35"/>
      <polyline points="${upto(ptsA)}" fill="none" stroke="${a.color}" stroke-width="3"/>
      <polyline points="${upto(ptsB)}" fill="none" stroke="${b.color}" stroke-width="3"/>
      <line x1="${curX}" y1="0" x2="${curX}" y2="${H}" stroke="#ffffff" stroke-width="1.5" opacity="0.7"/>
    </svg></div>`;
}

function botOptions(selected, extra = []) {
  return [...BOTS, ...extra].map((b) =>
    `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
}

function seedHashHTML(log) {
  return `<div class="seedhash"><small>Seed · duel-log hash</small>
    <div class="big">${esc(log.seed)} · <code>#${log.hash}</code></div></div>`;
}

// ---------- Arena ----------
const arena = { a: 'marge', b: 'taktik', seed: params.get('seed') || '42', step: 14, playing: false, timer: null, log: null };

function renderArena() {
  arena.log = runDuel(botById(arena.a), botById(arena.b), arena.seed);
  arena.step = Math.min(arena.step, 59);
  const el = $('#screen-arena');
  el.innerHTML = `
    <div class="controls">
      <label>Bot A<select id="arenaA">${botOptions(arena.a)}</select></label>
      <label>Bot B<select id="arenaB">${botOptions(arena.b)}</select></label>
      <label>Seed<input class="seed" id="arenaSeed" type="text" value="${esc(arena.seed)}"></label>
      <button class="btn" id="arenaRandom">Random seed</button>
      <button class="btn primary" id="arenaRun">Run duel</button>
      ${seedHashHTML(arena.log)}
    </div>
    <div id="arenaDuel">${duelHTML(arena.log, arena.step)}</div>
    <div class="transport">
      <button class="btn" id="arenaBack">◀ Step back</button>
      <button class="btn primary" id="arenaPlay">${arena.playing ? 'Pause' : 'Play'}</button>
      <button class="btn" id="arenaFwd">Step forward ▶</button>
      <span class="pos">Order ${arena.step + 1} / 60</span>
      <span class="spacer"></span>
      <label style="display:flex;gap:6px;align-items:center;color:var(--muted);font-weight:700">Speed
        <select id="arenaSpeed"><option value="1400">0.5×</option><option value="750" selected>1×</option><option value="350">2×</option></select></label>
      <button class="btn" id="arenaRestart">Restart</button>
      <button class="btn" id="arenaExport">Export log JSON</button>
    </div>`;
  const rerun = () => { arena.a = $('#arenaA').value; arena.b = $('#arenaB').value; arena.seed = $('#arenaSeed').value || '42'; arena.step = 0; stopArena(); renderArena(); };
  $('#arenaRun').onclick = rerun;
  $('#arenaA').onchange = rerun; $('#arenaB').onchange = rerun;
  $('#arenaRandom').onclick = () => { arena.seed = String(Math.floor(Math.random() * 100000)); arena.step = 13; renderArena(); };
  $('#arenaBack').onclick = () => { stopArena(); arena.step = Math.max(0, arena.step - 1); renderArena(); };
  $('#arenaFwd').onclick = () => { stopArena(); arena.step = Math.min(59, arena.step + 1); renderArena(); };
  $('#arenaRestart').onclick = () => { stopArena(); arena.step = 0; renderArena(); };
  $('#arenaPlay').onclick = () => (arena.playing ? stopArena() : startArena());
  $('#arenaExport').onclick = () => downloadJSON(arena.log, `botarena-duel-${arena.log.seed}-${arena.log.hash}.json`);
  el.querySelectorAll('.timeline button').forEach((btn) => {
    btn.onclick = () => { stopArena(); arena.step = Number(btn.dataset.step); renderArena(); };
  });
}
function startArena() {
  arena.playing = true;
  const speed = Number($('#arenaSpeed')?.value || 750);
  arena.timer = setInterval(() => {
    if (arena.step >= 59) { stopArena(); renderArena(); return; }
    arena.step++; renderArena();
    if (arena.playing) startArenaTimerOnly(speed);
  }, speed);
  renderArena();
}
function startArenaTimerOnly() { /* timer already running; renderArena rebuilt the DOM */ }
function stopArena() {
  arena.playing = false;
  if (arena.timer) { clearInterval(arena.timer); arena.timer = null; }
}

// ---------- Replay ----------
const replay = { a: 'marge', b: 'taktik', seed: params.get('seed') || '42', step: 17, log: null, imported: null };

function renderReplay() {
  replay.log = replay.imported || runDuel(botById(replay.a), botById(replay.b), replay.seed);
  replay.step = Math.min(replay.step, 59);
  const events = flatEvents(replay.log);
  const el = $('#screen-replay');
  el.innerHTML = `
    <div class="controls">
      <label>Bot A<select id="repA">${botOptions(replay.a, VERSIONS)}</select></label>
      <label>Bot B<select id="repB">${botOptions(replay.b, VERSIONS)}</select></label>
      <label>Open from seed<input class="seed" id="repSeed" type="text" value="${esc(replay.seed)}"></label>
      <button class="btn primary" id="repOpen">Open replay</button>
      ${seedHashHTML(replay.log)}
    </div>
    <p class="note" style="margin-top:0">Replay seed <b>${esc(replay.log.seed)}</b> · log hash <code>#${replay.log.hash}</code> ·
      ${esc(botById(replay.log.botA).name)} ${replay.log.totalA} – ${replay.log.totalB} ${esc(botById(replay.log.botB).name)}.
      Same seed and bots always rebuild this exact log — step through and read why every order was won or lost.</p>
    <div id="repDuel">${duelHTML(replay.log, replay.step)}</div>
    <div class="transport">
      <button class="btn" id="repBack">◀ Previous order</button>
      <span class="pos">Order ${replay.step + 1} / 60</span>
      <button class="btn primary" id="repFwd">Next order ▶</button>
      <span class="spacer"></span>
      <button class="btn" id="repExport">Export log JSON</button>
    </div>
    <h3 class="sec">Every order, explained</h3>
    <div class="order-list">${events.map((e, i) => `
      <button data-step="${i}" class="${i === replay.step ? 'cur' : ''}">
        <span>L${e.leg} #${e.index + 1} · size ${e.size} · ceiling ${e.ceiling} · bids ${e.bid0 ?? 'pass'} / ${e.bid1 ?? 'pass'}</span>
        <span>${e.winnerSeat === null ? 'unfilled' : `${esc((e.winnerSeat === 0 ? e.seat0 : e.seat1).name)} +${e.profit}`}</span>
      </button>`).join('')}</div>`;
  const open = () => {
    replay.a = $('#repA').value; replay.b = $('#repB').value;
    replay.seed = $('#repSeed').value || '42'; replay.imported = null; replay.step = 0; renderReplay();
  };
  $('#repOpen').onclick = open; $('#repA').onchange = open; $('#repB').onchange = open;
  $('#repBack').onclick = () => { replay.step = Math.max(0, replay.step - 1); renderReplay(); };
  $('#repFwd').onclick = () => { replay.step = Math.min(59, replay.step + 1); renderReplay(); };
  $('#repExport').onclick = () => downloadJSON(replay.log, `botarena-duel-${replay.log.seed}-${replay.log.hash}.json`);
  el.querySelectorAll('[data-step]').forEach((btn) => {
    btn.onclick = () => { replay.step = Number(btn.dataset.step); renderReplay(); };
  });
}

// ---------- Leaderboard ----------
function renderLeague(seedBase = '1') {
  const seeds = [0, 1, 2, 3, 4].map((i) => String(Number(seedBase) + i || i + 1));
  const league = runLeague(BOTS, seeds);
  const el = $('#screen-league');
  const pairWins = {};
  for (const r of league.results) {
    const key = [r.a, r.b].sort().join('|');
    pairWins[key] = pairWins[key] || {};
    if (r.winner) pairWins[key][r.winner] = (pairWins[key][r.winner] || 0) + 1;
  }
  const matrix = `<table class="matrix"><tr><th></th>${BOTS.map((b) => `<th>${esc(b.name)}</th>`).join('')}</tr>
    ${BOTS.map((row) => `<tr><th style="text-align:left"><span class="dot" style="background:${row.color}"></span>${esc(row.name)}</th>
      ${BOTS.map((col) => {
        if (row.id === col.id) return '<td>—</td>';
        const wins = pairWins[[row.id, col.id].sort().join('|')]?.[row.id] || 0;
        const total = seeds.length * 2;
        return `<td class="${wins > total / 2 ? 'win' : wins < total / 2 ? 'lose' : ''}">${wins}/${total}</td>`;
      }).join('')}</tr>`).join('')}</table>`;
  el.innerHTML = `
    <div class="controls">
      <label>Seed set starts at<input class="seed" id="leagueSeed" type="text" value="${esc(seedBase)}"></label>
      <button class="btn primary" id="leagueRun">Re-run league</button>
      <div class="seedhash"><small>Round-robin · both seat orders</small>
      <div class="big">${league.duels} duels · seeds ${seeds.join(', ')}</div></div>
    </div>
    <table><tr><th># Bot</th><th>W</th><th>D</th><th>L</th><th>League points (3/1)</th><th>Avg score / duel</th><th>Duels</th></tr>
    ${league.standings.map((r, i) => `<tr class="${i === 0 ? 'first' : ''}">
      <td>${i + 1}. <span class="dot" style="background:${r.color}"></span><b>${esc(r.name)}</b></td>
      <td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td class="pts">${r.points}</td>
      <td>${r.avgScore.toFixed(1)}</td><td>${r.duels}</td></tr>`).join('')}
    </table>
    <h3 class="sec">Head-to-head wins (of ${seeds.length * 2} duels per pair)</h3>
    ${matrix}
    <p class="note">Every pair plays both seat orders on every seed, so seat priority can never decide the league.
    Change the seed set and re-run: the table is recomputed live from the same deterministic engine.</p>
    <h3 class="sec">Meet the bots</h3>
    <div class="cols">${BOTS.map((b) => `<p class="note" style="margin:4px 0"><span class="dot" style="background:${b.color}"></span><b style="color:var(--ink)">${esc(b.name)}</b> — ${esc(b.tagline)}</p>`).join('')}</div>
    <h3 class="sec">Closest duels in the seed mine (all pairs, seeds 1–40)</h3>
    <div class="order-list" style="max-height:190px">${closestDuels().map((d) => `
      <button data-close="${d.a}|${d.b}|${d.seed}">
        <span>${esc(botById(d.a).name)} vs ${esc(botById(d.b).name)} · seed ${d.seed} · hash #${d.hash}</span>
        <span><b>${d.totalA}–${d.totalB}</b> · margin ${Math.abs(d.totalA - d.totalB)} · open replay →</span>
      </button>`).join('')}</div>`;
  el.querySelectorAll('[data-close]').forEach((btn) => {
    btn.onclick = () => {
      const [a, b, seed] = btn.dataset.close.split('|');
      replay.a = a; replay.b = b; replay.seed = seed; replay.imported = null; replay.step = 59;
      renderReplay(); switchScreen('replay');
    };
  });
  $('#leagueRun').onclick = () => renderLeague($('#leagueSeed').value || '1');
}

function closestDuels() {
  const found = [];
  for (let i = 0; i < BOTS.length; i++) {
    for (let j = i + 1; j < BOTS.length; j++) {
      for (let seed = 1; seed <= 40; seed++) {
        const d = runDuel(BOTS[i], BOTS[j], String(seed));
        found.push({ a: d.botA, b: d.botB, seed: d.seed, totalA: d.totalA, totalB: d.totalB, hash: d.hash });
      }
    }
  }
  return found.sort((x, y) => Math.abs(x.totalA - x.totalB) - Math.abs(y.totalA - y.totalB)).slice(0, 6);
}

// ---------- Version comparison ----------
function renderCompare(x = 'taktik-v1', y = 'taktik-v2') {
  const opponents = ['sprint', 'marge', 'sniper'].map(botById);
  const seeds = ['11', '22', '33', '44', '55'];
  const cmp = compareVersions(botById(x), botById(y), opponents, seeds);
  const el = $('#screen-compare');
  const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
  el.innerHTML = `
    <div class="controls">
      <label>Version X<select id="cmpX">${VERSIONS.map((v) => `<option value="${v.id}" ${v.id === x ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
      <label>Version Y<select id="cmpY">${VERSIONS.map((v) => `<option value="${v.id}" ${v.id === y ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
      <button class="btn primary" id="cmpRun">Compare on identical tasks</button>
      <div class="seedhash"><small>Same 3 opponents · same 5 seeds</small>
      <div class="big">${cmp.duels} duels each</div></div>
    </div>
    <div class="cols">
      <div>
        <p class="verdict">${esc(botById(y).name)} vs ${esc(botById(x).name)}:
          <span class="big-diff ${cmp.diff >= 0 ? 'diff-pos' : 'diff-neg'}">${sign(cmp.diff)} pts</span></p>
        <p class="note">Total score ${cmp.totalX} → ${cmp.totalY} · duel wins ${cmp.winsX} → ${cmp.winsY} ·
          ${cmp.flipped.length} orders changed outcome. Identical orders, identical opponents — only the bot changed.</p>
        <table><tr><th>Opponent</th><th>${esc(botById(x).name)}</th><th>${esc(botById(y).name)}</th><th>Diff</th><th>Wins X→Y</th></tr>
        ${cmp.perOpponent.map((r) => `<tr><td><b>${esc(r.name)}</b></td><td>${r.scoreX}</td><td>${r.scoreY}</td>
          <td class="${r.diff >= 0 ? 'diff-pos' : 'diff-neg'}">${sign(r.diff)}</td><td>${r.winsX} → ${r.winsY}</td></tr>`).join('')}
        </table>
      </div>
      <div>
        <h3 class="sec" style="margin-top:0">Orders where the result flipped (biggest first)</h3>
        <div class="order-list" style="max-height:420px">
        ${cmp.flipped.slice(0, 40).map((f) => `<button type="button">
          <span>vs ${esc(botById(f.opponent).name)} · seed ${esc(f.seed)} · L${f.leg} #${f.index + 1} · size ${f.size} · ceiling ${f.ceiling} · bid ${f.bidX ?? 'pass'} → ${f.bidY ?? 'pass'}</span>
          <span class="${f.delta >= 0 ? 'diff-pos' : 'diff-neg'}">${f.wonX ? `+${f.profitX}` : 'lost'} → ${f.wonY ? `+${f.profitY}` : 'lost'} (${sign(f.delta)})</span>
        </button>`).join('') || '<p class="note" style="padding:12px">No order changed.</p>'}
        </div>
      </div>
    </div>`;
  const rerun = () => renderCompare($('#cmpX').value, $('#cmpY').value);
  $('#cmpRun').onclick = rerun; $('#cmpX').onchange = rerun; $('#cmpY').onchange = rerun;
}

// ---------- Developer ----------
function downloadJSON(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}

function renderDev() {
  const el = $('#screen-dev');
  el.innerHTML = `
  <div class="cols">
    <div>
      <h3 class="sec" style="margin-top:0">The bot interface</h3>
      <p class="note">A bot is a plain JavaScript function. It sees only the visible state — the order,
      its own capacity and score, the seat, the seed — never the opponent's hidden bid.
      Return an integer bid, or <code>null</code> to pass. A bid counts only if
      <code>cost &lt; bid ≤ ceiling</code> and you hold enough capacity.</p>
      <pre><code>// game/src/bots.js — add yours to BOTS
export function myBot(state) {
  const { order, cost, capacityLeft, ordersLeft } = state;
  // order: { index, size (1-5), ceiling (8-28) }
  // cost = 3 * size · capacityLeft starts at 24
  if (capacityLeft &lt; order.size) return null; // pass
  const headroom = order.ceiling - cost;
  if (headroom &lt; 3) return null;              // too thin
  return cost + Math.ceil(headroom * 0.3);    // sealed bid
}

{ id: 'mybot', name: 'MyBot',
  tagline: 'what it does', color: '#38bdf8', fn: myBot }</code></pre>
      <p class="note">Keep it deterministic: no <code>Math.random()</code>, no clock. Derive any
      pseudo-randomness from <code>state.seed</code> + <code>order.index</code> like Zufall-fix does,
      or your duels will not replay. Then it appears in Arena, Replay and the league automatically.</p>
      <h3 class="sec">Rules in one breath</h3>
      <p class="note">30 orders per leg, size 1–5, ceiling 8–28, 24 capacity, cost 3/unit.
      Lowest valid sealed bid wins and earns bid − cost; ties go to seat 0.
      The same 30 orders replay with seats swapped; higher total wins the duel.</p>
    </div>
    <div>
      <h3 class="sec" style="margin-top:0">Duel log: export / import</h3>
      <p class="note">Export the current Arena duel as JSON, or paste a log here to load it into
      Replay. The hash is recomputed on import — a tampered log will not match.</p>
      <div class="controls">
        <button class="btn primary" id="devExport">Export current duel</button>
        <button class="btn" id="devCopy">Copy JSON</button>
        <label style="text-transform:none;letter-spacing:0">Import file<input type="file" id="devFile" accept=".json,application/json"></label>
      </div>
      <textarea id="devText" placeholder="Paste a duel log JSON here, then Import…"></textarea>
      <div class="controls" style="margin-top:10px">
        <button class="btn primary" id="devImport">Import into Replay</button>
        <span class="note" id="devMsg"></span>
      </div>
    </div>
  </div>
  <h3 class="sec">Bot playground: write a bot, fight the league</h3>
  <p class="note">Edit the function body, then run it against all 6 reference bots on seeds 1–5
  (60 duels, both seat orders). It runs locally in your browser — nothing is uploaded.
  Beat Sniper's 126 league points and you have a champion.</p>
  <div class="controls">
    <label>Bot name<input type="text" id="pgName" value="MyBot"></label>
    <button class="btn primary" id="pgRun">Fight the league (60 duels)</button>
    <span class="note" id="pgMsg"></span>
  </div>
  <textarea id="pgCode" style="min-height:150px">// state: { order:{index,size,ceiling}, cost, capacityLeft, ordersLeft, score, opponentScore, seat, seed, leg }
// return an integer bid, or null to pass
const headroom = state.order.ceiling - state.cost;
if (state.capacityLeft < state.order.size) return null;
if (headroom / state.order.size < 1.8) return null;      // skip thin orders
const scarce = state.capacityLeft / Math.max(1, state.ordersLeft * 3);
return state.cost + Math.max(1, Math.round(headroom * (0.15 + (1 - scarce) * 0.4)));</textarea>
  <div id="pgResult"></div>`;
  $('#devExport').onclick = () => downloadJSON(arena.log, `botarena-duel-${arena.log.seed}-${arena.log.hash}.json`);
  $('#devCopy').onclick = async () => {
    $('#devText').value = JSON.stringify(arena.log, null, 2);
    try { await navigator.clipboard.writeText($('#devText').value); $('#devMsg').textContent = 'Copied.'; }
    catch { $('#devMsg').textContent = 'JSON is in the box — copy it manually.'; }
  };
  const doImport = (text) => {
    try {
      const log = JSON.parse(text);
      if (!log || !Array.isArray(log.legs) || log.legs.length !== 2) throw new Error('not a duel log');
      const check = logHash(log);
      replay.imported = log; replay.step = 0;
      $('#devMsg').textContent = check === log.hash
        ? `Hash verified #${check} — opening Replay.`
        : `Warning: stored hash #${log.hash} ≠ recomputed #${check}. Opening anyway.`;
      renderReplay(); switchScreen('replay');
    } catch (err) { $('#devMsg').textContent = `Import failed: ${err.message}`; }
  };
  $('#devImport').onclick = () => doImport($('#devText').value);
  $('#devFile').onchange = async (e) => { const f = e.target.files[0]; if (f) doImport(await f.text()); };
  $('#pgRun').onclick = () => {
    try {
      const body = $('#pgCode').value;
      // Local-only playground: the visitor's own code, in their own browser.
      const fn = new Function('state', body);
      const mine = { id: 'playground', name: $('#pgName').value || 'MyBot', tagline: 'playground bot', color: '#38bdf8', fn };
      const league = runLeague([...BOTS, mine], ['1', '2', '3', '4', '5']);
      const rank = league.standings.findIndex((r) => r.bot === 'playground') + 1;
      const me = league.standings[rank - 1];
      $('#pgMsg').textContent = '';
      $('#pgResult').innerHTML = `
        <p class="verdict">${esc(me.name)} finishes #${rank} of 7 — ${me.w}W ${me.d}D ${me.l}L,
        <span class="pts">${me.points} pts</span>, avg ${me.avgScore.toFixed(1)} per duel.</p>
        <table><tr><th># Bot</th><th>W</th><th>D</th><th>L</th><th>Points</th><th>Avg score</th></tr>
        ${league.standings.map((r, i) => `<tr class="${r.bot === 'playground' ? 'first' : ''}">
          <td>${i + 1}. <span class="dot" style="background:${r.color}"></span><b>${esc(r.name)}</b></td>
          <td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td class="pts">${r.points}</td><td>${r.avgScore.toFixed(1)}</td></tr>`).join('')}
        </table>`;
    } catch (err) {
      $('#pgMsg').textContent = `Bot error: ${err.message}`;
      $('#pgResult').innerHTML = '';
    }
  };
}

// ---------- tabs / boot ----------
function switchScreen(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.screen === name));
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
}
document.querySelectorAll('.tab').forEach((t) => { t.onclick = () => switchScreen(t.dataset.screen); });
document.addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  const active = document.querySelector('.screen.active')?.id;
  if (e.key === 'ArrowRight' && active === 'screen-arena') { stopArena(); arena.step = Math.min(59, arena.step + 1); renderArena(); }
  if (e.key === 'ArrowLeft' && active === 'screen-arena') { stopArena(); arena.step = Math.max(0, arena.step - 1); renderArena(); }
  if (e.key === 'ArrowRight' && active === 'screen-replay') { replay.step = Math.min(59, replay.step + 1); renderReplay(); }
  if (e.key === 'ArrowLeft' && active === 'screen-replay') { replay.step = Math.max(0, replay.step - 1); renderReplay(); }
});

renderArena();
renderReplay();
renderLeague();
renderCompare();
renderDev();

const shot = params.get('shot');
if (shot === 'replay') switchScreen('replay');
else if (shot === 'league') switchScreen('league');
else if (shot === 'compare') switchScreen('compare');
else if (shot === 'dev') switchScreen('dev');
else switchScreen('arena');
