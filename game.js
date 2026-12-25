// Net Pay. Copyright (c) 2026 Martin Carlos Araya. All rights reserved. See LICENSE.txt.
{
const $ = i => document.getElementById(i), W = 9, H = 16, T = Rules.T;
const store = { get: k => { try { return localStorage.getItem('netpay-' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('netpay-' + k, v); } catch {} } };
let S, busy = false, mode = 'idle', acc = 0, saved = null, best = 0, muted = store.get('mute') === '1';
const F = new Field($('board'), W, H, event);

// ---- difficulty: which block mix the dealer uses ----
const NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard', custom: 'Custom' }, BLOCKS = [['O', 'Oil', 5], ['G', 'Gas', 0], ['W', 'Water', 0], ['S', 'Shale', 0], ['D', 'Wells', 5], ['F', 'Faults', 0, 3]], OFTEN = ['Off', 'Rare', 'Some', 'Often'];
let level = store.get('level'), custom = null;
try { const m = JSON.parse(store.get('mix')); if (m) m.F ??= 2; if (m && BLOCKS.every(([k, , lo, hi = 60]) => m[k] >= lo && m[k] <= hi)) custom = m; } catch {}
if (!NAMES[level] || (level === 'custom' && !custom)) level = 'medium';
const mixOf = l => ({ ...(l === 'custom' ? custom : Rules.LEVELS[l]) });
// ---- top 10: the highest NPVs of open fields, on every difficulty ----
let top10 = null; try { const t = JSON.parse(store.get('top')); if (Array.isArray(t)) top10 = t.filter(e => e && Number.isFinite(e.v) && NAMES[e.l]).slice(0, 10); } catch {}
const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
function enter(v, l, d = today()) { // returns the place in the list, or 0
  if (!(v > 0)) return 0; const e = { v, l, d }; let i = top10.findIndex(q => q.v < v); if (i < 0) i = top10.length;
  if (i > 9) return 0; top10.splice(i, 0, e); top10.length = Math.min(10, top10.length); store.set('top', JSON.stringify(top10)); return i + 1;
}
const bestKey = l => (l === 'medium' ? 'best' : 'best-' + l);

if (!top10) { top10 = []; for (const l in NAMES) enter(+store.get(bestKey(l)), l, ''); } // first visit with this version: start from the records already kept

// ---- sound ----
let ac; const tone = (f, d = .1, type = 'sine', v = .08, to) => {
  if (muted) return; try { ac ??= new AudioContext(); ac.resume(); const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(g).connect(ac.destination); o.start(); o.stop(t + d); } catch {}
};
const chord = a => a.forEach((f, i) => setTimeout(() => tone(f, .35, 'triangle', .07), i * 80));

// ---- game state ----
const fresh = () => ({ level, mix: mixOf(level), npv: 0, P: 100, n: 0, field: 1, q: [], hold: null, held: false, cur: null, st: { G: 0, O: 0, W: 0, pG: 0, pO: 0, pW: 0, dry: 0, wells: 0, seals: 0, big: 0, inj: 0, trap: 0 } });
const setLoss = () => { T.loss = S.level === 'easy' ? T.easyLoss : 1; };
const speed = () => Math.max(130, 850 - 75 * (S.field - 1));
const cells = p => p.s.map(([x, y], i) => ({ x: p.x + x, y: p.y + y, t: p.t[i], inj: !!p.inj }));
// A piece only fits above the top of a column: gaps left by drained blocks are about to be filled from above.
const clear = (x, y) => { for (let j = 0; j <= y; j++) if (F.g[j][x]) return false; return true; };
const fits = p => cells(p).every(c => c.x >= 0 && c.x < W && c.y >= 0 && c.y < H && clear(c.x, c.y));
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// Event notes stay up long enough to read; tips (such as a well preview) wait behind them.
let notes = [], tip = null, held = 0, told = false;
const note = t => { notes.push(t); if (notes.length > 2) notes.shift(); };
const put = t => { if ($('say').textContent !== t) $('say').textContent = t; };
function talk(dt) {
  held = Math.max(0, held - dt); if (held) return;
  if (notes.length) { put(notes.shift()); held = notes.length ? 1200 : 1800; } else if (tip) put(tip);
}
const wideShort = matchMedia('(orientation:landscape) and (max-height:640px)'), compact = () => innerWidth <= 700 || wideShort.matches;
// ---- scenarios: a preset field with a recovery goal and a number of pieces ----
const SCN = Rules.SCENARIOS, scn = () => S && S.scn && SCN[S.scn];
const recovery = () => Math.floor(100 * S.got / S.total + 1e-9), gasUsed = () => Math.ceil(100 * S.gasGot / Math.max(1, S.gasTotal) - 1e-9);
const doneKey = k => 'scn-' + k;
function verdict() { // null while the field is still open
  const c = scn(); if (!c) return null;
  if (100 * S.got / S.total >= c.goal) return [true, `Goal reached with ${many(Math.max(0, c.limit - S.n), 'piece')} to spare.`];
  if (c.gasMax && gasUsed() > c.gasMax) return [false, `You produced ${gasUsed()}% of the gas cap. The limit was ${c.gasMax}%.`];
  return null;
}
function hud() {
  const P = Math.max(0, Math.ceil(S.P)); $('npv').textContent = (S.npv < 0 ? '−' : '') + `$${Math.abs(S.npv)}M`; $('pnum').textContent = P + '%'; $('pbar').style.width = P + '%'; $('press').classList.toggle('low', P < 30);
  $('bl').textContent = `Best NPV, ${NAMES[S.level].toLowerCase()}`; $('best').textContent = `$${Math.max(best, S.npv)}M`; $('lvl').textContent = S.field; $('npvl').textContent = 'NPV'; $('fl').textContent = 'Field';
  const c = scn(); if (c) {
    const left = Math.max(0, c.limit - S.n + (S.cur ? 1 : 0)); $('npvl').textContent = `Goal ${c.goal}%, ${left} left`; $('npv').textContent = recovery() + '%';
    $('bl').textContent = c.gasMax ? `Gas used, limit ${c.gasMax}%` : 'NPV'; $('best').textContent = c.gasMax ? gasUsed() + '%' : (S.npv < 0 ? '−' : '') + `$${Math.abs(S.npv)}M`; $('fl').textContent = 'Pieces left'; $('lvl').textContent = left;
  }
  mini($('next'), S.q.slice(0, compact() ? 1 : 3)); mini($('hold'), [S.hold]);
}
const icon = new Field(document.createElement('canvas'), 3, 2);
function mini(cv, list) {
  const small = compact(), s = small ? 12 : 25, d = Math.min(3, devicePixelRatio || 1), w = (small ? 3 : 4) * s, h = list.length * (2 * s + (small ? 0 : 9));
  cv.width = w * d; cv.height = h * d; cv.style.width = w + 'px'; cv.style.height = h + 'px'; if (icon.s !== s || icon.d !== d) icon.size(s);
  const c = cv.getContext('2d'); c.scale(d, d); icon.c = c;
  list.forEach((p, i) => {
    if (!p) return; const k = Math.min(1, w / s / (1 + Math.max(...p.s.map(q => q[0])))); // long pieces shrink to fit on phones
    c.save(); c.translate(0, i * (2 * s + 9)); c.scale(k, k); p.s.forEach(([x, y], j) => icon.block(Rules.cell(p.t[j]), x * s, y * s, j)); c.restore();
  });
}
// Faults are announced a few pieces ahead and slip once the last of those pieces has landed.
const showFault = () => { F.faultPlan = S.fault ? { ...S.fault, left: Math.max(1, S.fault.at - S.n + 1) } : null; };
function lockFault() { S.fault = null; S.nextFault = S.n + T.faultEvery[S.mix.F ?? 2]; showFault(); note('The fault is locked: that side is too high to rise.'); }
function plotFault() {
  const every = T.faultEvery[S.mix.F ?? 2]; if (every) S.nextFault ??= S.n - 1 + every;
  if (S.fault && !Rules.faultMoves(F.g, S.fault).n) lockFault();
  if (every && !S.fault && S.n > S.nextFault - T.faultWarn && Rules.rows(F.g) >= T.wellRows) {
    S.fault = { ...Rules.newFault(F.g), at: S.n + T.faultWarn - 1 }; tone(70, .5, 'triangle', .12);
    note(`Fault ahead: the ${S.fault.side === 'L' ? 'left' : 'right'} side will ${S.fault.up ? 'rise' : 'drop'} ${many(S.fault.drop, 'row')} in ${T.faultWarn} pieces.`);
  }
  showFault();
}
// No room for the piece, but a well is still draining: let it finish, then try again.
async function retry(p) {
  busy = true; F.rush = true; const run = S; await prod; if (S !== run || mode === 'over') return;
  F.rush = false; busy = false; spawn(p);
}
function spawn(p, held) { // held: taken from the queue by Hold, so no turn has passed
  if (!p && held) p = Rules.take(F.g, S);
  if (!p) { p = Rules.take(F.g, S); S.n++; S.held = false; if (S.n % T.fieldEvery === 0 && !S.scn) { S.field++; S.P = Math.min(100, S.P + T.fieldGain); note(`Field ${S.field}: faster drilling, +${T.fieldGain}% pressure.`); } plotFault(); }
  S.cur = { s: p.s, o: p.s, t: p.t, x: 0, y: 0 }; S.cur.x = Math.floor((W - 1 - Math.max(...p.s.map(q => q[0]))) / 2); acc = 0;
  if (fits({ ...S.cur, y: 1 })) S.cur.y = 1; // leaves room to turn upwards
  if (!fits(S.cur)) { S.cur = null; hud(); if (prod) return retry(p); return end('The stack reached the surface.'); }
  hud(); if (!prod) keep(); preview();
}
function landing() { const p = { ...S.cur }; while (fits({ ...p, y: p.y + 1 })) p.y++; return p; }
let spunAt = -1e9, aim = null, prod = null; // prod: production running while the next piece falls
const over = a => (a.turns > 1 ? ` in ${a.turns} pieces` : '');
function injectorTip(a, p, rig) {
  if (a.kind === 'wait') return `Injector, −$${T.wellCost}M: waits on the shale as a rig. Stack another well on it to drill through.`;
  if (a.kind === 'dry') return `Dry hole, −$${T.wellCost}M: nothing to inject into.`;
  if (a.kind === 'idle') return `Injector, −$${T.wellCost}M: no effect, because no oil or gas is connected to this water.`;
  const left = rig && rig.id ? Rules.jobs(F.g, rig.id).length : 0;
  if (left) return `Injector, −$${T.wellCost}M: converts this producer and leaves its ${many(left, 'block')} in place.`;
  const side = a.modes.has('G') ? 'traps 1 in 3 gas blocks' : a.modes.has('O') ? '1 in 4 blocks leaves water' : '';
  const f = Rules.forecast(F.g, p.x, p.y, true), save = Math.round(f.dp);
  if (!save && f.turns >= f.before && !f.trapped && !f.wet) return `Injector, −$${T.wellCost}M: stands by until a producer reaches this pool${side ? ` (${side})` : ''}.`;
  return `Injector, −$${T.wellCost}M: ${f.turns < f.before ? `pool drains in ${many(f.turns, 'piece')}, not ${f.before}` : 'no faster'}, saves ${save}% pressure${f.trapped > 0 ? `, traps ${f.trapped} gas (−$${Math.abs(f.npv + T.wellCost)}M)` : f.wet > 0 ? `, leaves ${many(f.wet, 'water block')}` : ''}.`;
}
function preview() { // show what this well would do before it lands
  aim = null; if (!S.cur) return; const well = S.cur.t[0] === 'D';
  $('turn').textContent = !well ? 'Turn' : S.cur.inj ? 'Produce' : 'Inject';
  if (S.cur.t[0] !== 'D') { if (told) tip = 'Keep gas above oil above water to connect them.'; told = false; return; } told = true;
  const p = landing(), b = Rules.at(F.g, p.x, p.y + 1), rig = b && b.t === 'D';
  aim = (p.inj ? Rules.planInjector : Rules.plan)(F.g, p.x, rig ? p.y + 1 : p.y, rig ? Math.min(3, b.lvl + 1) : 1);
  if (p.inj) { tip = injectorTip(aim, p, rig ? b : null); return; }
  const fc = aim.gone.length ? Rules.forecast(F.g, p.x, p.y, false) : null;
  if (fc) Object.assign(aim, { npv: fc.npv, dp: fc.dp, turns: fc.turns });
  const a = aim, cost = `${a.dp < 0 ? '−' : ''}${Math.round(Math.abs(a.dp))}% pressure`;
  tip = (a.kind === 'boost' ? `Well, −$${T.wellCost}M: stacks on this producer and speeds it up.` : a.kind === 'wait' ? `Well, −$${T.wellCost}M: waits on the shale as a rig. Stack another on it to drill through.` : a.kind === 'dry' ? `Dry hole, −$${T.wellCost}M: nothing to produce here.` : a.kind === 'water' ? `Produces ${many(a.water.length, 'water block')}${over(a)}: −$${Math.abs(a.npv) + T.wellCost}M net, ${cost}.` : a.shared === a.gone.length ? `Well, −$${T.wellCost}M: speeds up a pool that is already producing (${many(a.gone.length, 'block')} shared).` : `${[a.O && `${a.O} oil`, a.G && `${a.G} gas`].filter(Boolean).join(' + ')}${over(a)}: ${a.npv < 0 ? '−' : '+'}$${Math.abs(a.npv)}M net, ${cost}${a.tags.length && !(a.attic && compact()) ? ` (${a.tags.join(', ')})` : ''}.${a.attic ? ` Leaves ${many(a.attic, 'block')} above the well.` : ''}${fc && fc.trapped > 0 ? ` Injection traps ${fc.trapped} gas.` : ''}`);
}
function act(a) {
  if (a === 'pause') return mode === 'play' ? pause() : mode === 'pause' && resume();
  if (mode !== 'play' || busy || !S.cur) return; const p = S.cur;
  if (a === 'left' || a === 'right') { const q = { ...p, x: p.x + (a === 'left' ? -1 : 1) }; if (fits(q)) { S.cur = q; tone(240, .04, 'square', .025); } }
  if (a === 'turn' && p.t[0] === 'D') { S.cur = { ...p, inj: !p.inj }; tone(p.inj ? 340 : 260, .09, 'triangle', .07); }
  else if (a === 'turn') { 
    // the pivot stays where it is; only if a wall or block is in the way does the piece shift by one
    const s = Rules.spin(p.s, Rules.pivot(p.o));
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, -1], [0, 1], [2, 0], [-2, 0], [0, -2]]) { const q = { ...p, s, x: p.x + dx, y: p.y + dy }; if (fits(q)) { S.cur = q; spunAt = F.time; tone(340, .05, 'square', .025); break; } }
  }
  if (a === 'down') return step();
  if (a === 'drop') { S.cur = landing(); return lock(true); }
  if (a === 'hold' && !S.held) { const h = S.hold; S.hold = { s: p.o, t: p.t }; spawn(h, true); S.held = true; hud(); return; }
  preview();
}
function step() { acc = 0; const q = { ...S.cur, y: S.cur.y + 1 }; if (fits(q)) S.cur = q; else lock(); }
async function produce() {
  const me = prod = (async () => { try { await F.flow(); if (scn()?.encroach) await F.play(Rules.encroach(F.g, scn().encroach)); return true; } catch (e) { if (e) throw e; return false; } })();
  if (!await me || prod !== me) return; prod = null;
  if (mode !== 'play' && mode !== 'pause') return; if (S.P <= 0) return end('Reservoir pressure ran out.'); const v = verdict(); if (v) return end(v[1], v[0]);
  if (S.cur && !busy) preview();
}
async function lock(hard) {
  if (prod) { // let the running production finish (sped up); the stack may be lower afterwards
    busy = true; F.rush = true; const run = S; await prod; if (S !== run) return; F.rush = false; busy = false;
    if (mode === 'over' || S.P <= 0 || !S.cur) return;
    if (hard) S.cur = landing(); else if (fits({ ...S.cur, y: S.cur.y + 1 })) { preview(); return; } // the stack sank: it falls on over a changed board
  }
  busy = true; aim = tip = null; told = false; let well = null;
  for (const c of cells(S.cur)) { const k = Rules.cell(c.t, c.t === 'D' ? { inj: c.inj } : {}); F.g[c.y][c.x] = k; if (c.t === 'D') { well = k; S.st.wells++; if (c.inj) S.st.inj = (S.st.inj || 0) + 1; } else if (c.t in S.st) S.st[c.t]++; }
  S.cur = null; tone(110, .09, 'triangle', .13);
  try {
    await F.run(well);
    if (S.fault && S.n >= S.fault.at && !Rules.faultMoves(F.g, S.fault).n) lockFault();
    if (S.fault && S.n >= S.fault.at && S.P > 0) { const f = S.fault; S.fault = null; S.nextFault = S.n + T.faultEvery[S.mix.F ?? 2]; showFault(); await F.slip(f); }
  } catch (e) { if (e) throw e; return; }
  busy = false; if (S.P <= 0) return end('Reservoir pressure ran out.');
  if (scn() && S.n >= scn().limit) return finish();
  spawn(); if (mode === 'play' && (Rules.active(F.g) || scn()?.encroach)) produce();
}
async function finish() { // last piece landed: the wells still drain what they have booked
  busy = true; const run = S; hud(); if (Rules.producing(F.g)) note('Last piece landed. The wells finish their pools.');
  try { for (let i = 0; i < 99 && !verdict() && S.P > 0 && Rules.producing(F.g); i++) { await F.flow(); if (S !== run) return; hud(); } } catch (e) { if (e) throw e; return; }
  if (S !== run) return; const v = S.P > 0 ? verdict() || [false, `No pieces left: you recovered ${recovery()}% of the ${scn().goal}% goal.`] : [false, 'Reservoir pressure ran out.']; end(v[1], v[0]);
}
function event(e) {
  S.npv += e.npv || 0; S.P = Math.min(100, S.P + (e.dp || 0)); const st = S.st;
  if (e.k === 'drill') {
    const p = e.plan; st.big = Math.max(st.big, p.gone.length); if (p.kind === 'dry') st.dry++;
    tone(90, .3, 'sawtooth', .04, 60);
    if (p.inj && p.kind === 'idle') note('No oil or gas was connected to that water: the injector had no effect.');
    if (e.woke && p.inj) note('A waiting rig reached the pool and starts injecting.');
    if (p.gone.length) note(`${e.woke ? 'A waiting rig reached the pool' : 'Well on production'}: ${many(p.gone.length, 'block')}${over(p)}${p.tags.length ? ' (' + p.tags.join(', ') + ')' : ''}.`);
  }
  if (e.k === 'flow' && scn()) e.wells.forEach(w => w.cells.forEach(q => { if (q.trapped || !q.c.orig) return; if (Rules.counts(scn(), q.c)) S.got++; if (q.c.t === 'G') S.gasGot++; }));
  if (e.k === 'flood') { S.flooded = (S.flooded || 0) + e.cells.length; tone(180, .25, 'sine', .05, 120); }
  if (e.k === 'flow') { st.pG += e.G; st.pO += e.O; st.pW += e.W + e.wet; st.trap = (st.trap || 0) + e.trapped; [...Array(Math.min(4, e.G + e.O))].forEach((_, i) => setTimeout(() => tone([392, 494, 587, 784][i], .22, 'triangle', .05), i * 150)); }
  if (e.k === 'fault') { st.faults = (st.faults || 0) + 1; tone(55, .8, 'sawtooth', .09, 32); }
  if (e.k === 'slipped') {
    if (e.broken) st.broken = (st.broken || 0) + 1;
    note(`${e.broken ? 'The fault broke the seal: sand now faces sand.' : e.had ? 'The seal holds: sand still faces shale across the fault.' : 'The fault slipped.'}${e.cut ? ` ${many(e.cut, 'block')} lost contact with the well.` : e.lostHC ? ` ${many(e.lostHC, 'oil or gas block')} dropped out of reach.` : ''}`);
  }
  if (e.k === 'done') { if (e.stay) note('This level is drained. The rig stays: more oil or gas lies deeper.'); }
  if (e.k === 'seal' && e.fresh) { st.seals++; chord([262, 330, 392]); note(`${e.wall ? 'Field-wide seal' : 'Reservoir sealed'}: +${e.dp}% pressure.${e.moves.length ? ' Barriers dissolve and the fluids segregate.' : e.perfect ? ` Already in order: +$${e.npv}M.` : ''}`); }
  if (e.k === 'rig' || e.k === 'stack' || e.k === 'boost') tone(520, .08, 'square', .04);
  if (e.k === 'basement') { tone(60, .4, 'triangle', .16); note('Barren bottom row compacts into basement.'); }
  if (e.k === 'buried') { tone(130, .3, 'sawtooth', .05, 50); note(`You buried a well: −${T.buried}% pressure.`); }
  hud();
}
function cover(t, p, b) { $('ct').textContent = t; $('cp').textContent = p; $('go').textContent = b; $('cover').hidden = false; }
// Keeps a record even if the field is abandoned.
const live = on => store.set('live', on && S && !S.scn && (mode === 'play' || mode === 'pause') ? JSON.stringify([S.level, S.npv, today()]) : ''); // a field left open; counted only if the page never comes back
function bank() { if (!S || S.scn || (mode !== 'play' && mode !== 'pause')) return; enter(S.npv, S.level); if (S.npv > best) { best = S.npv; store.set(bestKey(S.level), best); } }
addEventListener('pagehide', () => live(true));
function start(k) { const c = typeof k === 'string' ? SCN[k] : null; bank(); live(false); best = +store.get(bestKey(level)) || 0; F.load(Rules.board(c ? c.rows : ['.'.repeat(W)], H)); S = fresh();
  if (c) { let gas = 0, n = 0; F.g.flat().forEach(q => { if (!q || !Rules.hc(q)) return; q.orig = true; if (q.t === 'G') gas++; if (Rules.counts(c, q)) n++; }); Object.assign(S, { scn: k, level: 'medium', mix: { ...c.mix }, got: 0, total: n, gasGot: 0, gasTotal: gas }); }
  setLoss(); busy = false; prod = null; F.rush = false; mode = 'play'; F.paused = false; $('cover').hidden = true; notes = []; held = 0; told = false; tip = null; put(c ? c.tip : 'Stack fluids. Keep gas above oil above water to connect them.'); if (c) held = 5000; spawn(); }
function pause() { if (mode !== 'play') return; mode = 'pause'; F.paused = true; $('pause').textContent = 'Resume'; $('pause').setAttribute('aria-pressed', 'true'); cover('Paused', 'The field will wait for you.', 'Resume'); }
function resume() { mode = 'play'; F.paused = false; $('cover').hidden = true; $('pause').textContent = 'Pause'; $('pause').setAttribute('aria-pressed', 'false'); }
let shownAt = 0; const tooSoon = () => performance.now() - shownAt < 600; // ignore keys and taps meant for the game
function end(why, won) {
  mode = 'over'; busy = false; saved = null; S.cur = null; const s = S.st, c = scn(), rec = !c && S.npv > best, place = c ? 0 : enter(S.npv, S.level); live(false); if (rec) { best = S.npv; store.set(bestKey(S.level), best); }
  const hc = s.G + s.O, out = s.pG + s.pO, liq = s.pO + s.pW, pc = (a, b) => (b ? Math.round(100 * a / b) + '%' : '–');
  $('why').textContent = why; $('rn').textContent = $('npv').textContent; $('rb').textContent = (place ? `Number ${place} in your top 10. ` : '') + (rec ? `Your best on ${NAMES[S.level]}.` : `Your best on ${NAMES[S.level]}: $${best}M`);
  $('rt').textContent = c ? (won ? 'Goal reached' : 'Goal missed') : 'Field report'; $('again').textContent = c ? (won ? 'Play it again' : 'Try again') : 'Drill a new field'; $('chg').textContent = c ? 'Other scenarios' : 'Change difficulty';
  if (c) {
    const was = +store.get(doneKey(S.scn)) || 0, now = won ? Math.max(1, c.limit - S.n + 1) : 0; if (now > was) store.set(doneKey(S.scn), now); // pieces to spare, plus one
    $('rn').textContent = recovery() + '%'; $('rb').textContent = `${c.name}: recover ${c.goal}% of the ${c.of === 'O' ? 'oil' : 'oil and gas'}${c.gasMax ? `, using at most ${c.gasMax}% of the gas` : ''}.`;
  }
  $('rows').innerHTML = [...(c ? [['NPV', (S.npv < 0 ? '−' : '') + `$${Math.abs(S.npv)}M`], ['Pieces used', `${S.n} of ${c.limit}`], ...(c.gasMax ? [['Gas cap produced', gasUsed() + '%']] : []), ...(c.encroach ? [['Oil lost to the aquifer', many(S.flooded || 0, 'block')]] : [])] : [['Difficulty', NAMES[S.level]]]), ...(c ? [] : [['Recovery factor', pc(out, hc)]]), ['Oil and gas blocks produced', `${s.pO} and ${s.pG}`], ['Water cut', pc(s.pW, liq)], ['Largest pool', many(s.big, 'block')], ['Reservoirs sealed', s.seals], ['Faults and broken seals', `${s.faults || 0} and ${s.broken || 0}`], ['Wells drilled', `${s.wells} for $${s.wells * T.wellCost}M`], ['Dry holes', s.dry], ['Injectors and trapped gas', `${s.inj || 0} and ${many(s.trap || 0, 'block')}`]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  if (won) chord([392, 494, 587, 784]); else tone(220, .7, 'triangle', .1, 70); hud(); if (c) $('npv').textContent = recovery() + '%'; shownAt = performance.now(); $('report').showModal();
}

// falling piece, landing ghost and well preview
F.extra = (c, s, V) => {
  if (!S || !S.cur) return; const p = S.cur, L = landing();
  if (aim && !busy) {
    const pulse = .35 + .25 * Math.sin(F.time / 170);
    c.fillStyle = `rgba(255,255,255,${pulse})`; for (const q of [...aim.gone, ...aim.water]) c.fillRect(q.x * s, q.y * s, s, s);
    if (aim.pool) { c.fillStyle = `rgba(98,210,255,${pulse})`; for (const q of aim.pool) c.fillRect(q.x * s, q.y * s, s, s); }
    c.strokeStyle = aim.inj ? COL.I : COL.D; c.lineWidth = 2; c.setLineDash([5, 4]); c.beginPath(); c.moveTo((aim.x + .5) * s, (p.y + 1) * s); c.lineTo((aim.x + .5) * s, (aim.bottom + .5) * s); c.stroke(); c.setLineDash([]);
  }
  const cols = {}; for (const q of cells(L)) (cols[q.x] ??= []).push(q); // blocks settle one by one, so the ghost does too
  for (const x in cols) { let f = H; while (f > 0 && F.g[f - 1][x]) f--; cols[x].sort((a, b) => b.y - a.y).forEach((q, i) => { const y = f - 1 - i; const col = COL[q.inj && q.t === 'D' ? 'I' : q.t]; c.globalAlpha = .28; c.fillStyle = col; c.fillRect(x * s, y * s, s, s); c.globalAlpha = .9; c.strokeStyle = col; c.lineWidth = 2; c.strokeRect(x * s + 2, y * s + 2, s - 4, s - 4); }); }
  c.globalAlpha = 1; const all = cells(p), hub = all[Rules.pivot(p.o)], swing = calm.matches ? 1 : Math.min(1, (F.time - spunAt) / 130), hx = (hub.x + .5) * s, hy = (hub.y + .5) * s;
  c.save(); if (swing < 1 && all.length > 1) { c.translate(hx, hy); c.rotate((swing - 1) * Math.PI / 2); c.translate(-hx, -hy); }
  all.forEach((q, i) => F.block(Rules.cell(q.t, { inj: q.inj }), q.x * s, q.y * s, i));
  c.strokeStyle = '#fff'; c.lineWidth = 2; if (p.t[0] !== 'D') all.forEach(q => { c.beginPath(); for (const [dx, dy, a, b, d, e] of [[0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1]]) if (!all.some(r => r.x === q.x + dx && r.y === q.y + dy)) { c.moveTo((q.x + a) * s, (q.y + b) * s); c.lineTo((q.x + d) * s, (q.y + e) * s); } c.stroke(); });
  c.restore();
};

// ---- how-to scenes: the real rules on a small board ----
const SC = [
  ['Order opens compartments', 'Gas over oil over water is a valid contact, drawn as a dashed line. Anything else forms a pale barrier. A well drains the oil and gas it can reach without crossing one.', ['.....', '.....', '.....', 'GGOWO', 'OOOGO', 'WWOGG'], [[0, 'D']]],
  ['Wells drain what lies below', 'A well reaches connected blocks at its own depth or deeper. Oil and gas higher up stay behind, so land on the crest to get everything. Every well costs $20M when it lands, even a dry hole.', ['.....', '.....', 'GG...', 'OO...', 'OOOOO', 'WWWWW'], [[3, 'D']]],
  ['Large pools take time', `A well drains the ${T.rate} nearest blocks for each piece you place, level by level, and shows how many are left. Add a second well, or stack one on top, to go faster. Do not bury a producing well.`, ['.....', '.....', '.....', 'OOOOO', 'OOOOO', 'OOOOO'], [[1, 'D', 1], [3, 'D']]],
  ['Shale seals the reservoir', 'Close every path to the surface with shale; nothing else seals. Barriers dissolve, fluids sort themselves, and you gain pressure. The seal may step up or down one block.', ['.....', '.....', '.....', 'SS..S', 'OGWOG', 'GWOGW'], [[2, 'S'], [3, 'S']]],
  ['Two wells drill the seal', 'One well on shale waits as a rig. A second drills through it to the first fluid below. Sealed pools pay at least double, and the shale above them collapses once they are empty.', ['.....', '.....', 'SSSSS', 'GGGGG', 'OOOOO', 'WWWWW'], [[2, 'D'], [2, 'D']]],
  ['Three wells reach everything', 'When a level is drained and oil or gas remains deeper in the column, the rig stays. A third well produces every level below it.', ['.....', '.....', 'SSSSS', 'GGGGG', 'SSSSS', 'OOOOO'], [[2, 'D'], [2, 'D'], [2, 'D']]],
  ['Inject at the flank', 'Press Turn on a falling well to make it an injector. In water connected to oil it doubles the drain rate and halves the pressure loss. In water with no oil or gas connected it does nothing, and you still pay for the well.', ['.....', '.....', '.....', '.OOOO', '.OOOO', 'WWWWW'], [[0, 'I', 1], [2, 'D']]],
  ['Injection can backfire', 'Injected into oil, 1 block in 4 leaves water behind. Injected into gas, or water under gas alone, production is no faster and 1 gas block in 3 is trapped.', ['.....', '.....', '.....', '.....', 'GGGGG', 'GGGGG'], [[0, 'I', 1], [3, 'D']]],
  ['A fault can break a seal', 'When a side moves farther than the shale is thick, sand faces sand and the reservoir leaks. Faults are announced 5 pieces ahead, so produce early or thicken the seal.', ['.....', '.....', 'SSSSS', 'GGGGG', 'OOOOO', 'WWWWW'], [[3, 'F', 2]]],
  ['Or the shale holds', 'When the move is no larger than the seal, sand still faces shale and nothing leaks. A side can drop and lose its lowest blocks, or rise on new shale.', ['.....', '.....', 'SSSSS', 'GGGGG', 'OOOOO', 'WWWWW'], [[3, 'F', 1, true]]],
  ['Water costs you', 'A well in water produces the water at its depth and below, but you pay for disposal and lose pressure. Water left under oil is useful: it halves the pressure loss and pays a bonus.', ['.....', '.....', '.....', '.....', 'OWWWO', 'OWWOO'], [[1, 'D']]],
  ['Clear the basement', 'A full bottom row of shale compacts away. Water may fill gaps in it if no oil or gas sits on that water. You lose when pressure runs out or the stack reaches the surface.', ['.....', '.....', '.....', '.....', 'OS.O.', 'SSWS.'], [[4, 'S']]],
];
$('scenes').innerHTML = SC.map(([t, p]) => `<div class="scene"><canvas aria-hidden="true"></canvas><div><h3>${t}</h3><p>${p}</p></div></div>`).join('');
const demos = [...$('scenes').querySelectorAll('canvas')].map((cv, i) => { const f = new Field(cv, 5, 6); f.size(28); f.load(SC[i][2]); return f; });
let showing = 0;
async function play(f, sc, id) {
  try {
    while (id === showing) {
      f.load(sc[2]); await f.tween(1300, () => {}, true);
      for (const [x, t, quick, up] of sc[3]) {
        if (t === 'F') { const q = { x, side: 'R', drop: quick, up }; f.faultPlan = q; await f.tween(1700, () => {}, true); f.faultPlan = null; await f.slip(q); await f.tween(1800, () => {}, true); continue; }
        const c = t === 'I' ? Rules.cell('D', { inj: true }) : Rules.cell(t); f.g[0][x] = c; await f.tween(350, () => {}, true); await f.run(c.t === 'D' ? c : null); await f.flow(); while (!quick && Rules.producing(f.g)) { await f.tween(350, () => {}, true); await f.flow(); } await f.tween(quick ? 200 : 900, () => {}, true);
      }
      await f.tween(1500, () => {}, true);
    }
  } catch (e) { if (e) throw e; }
}
function guide() { pause(); $('guide').showModal(); const id = ++showing; demos.forEach((f, i) => play(f, SC[i], id)); }
$('guide').addEventListener('close', () => { showing++; demos.forEach((f, i) => f.load(SC[i][2])); });

// ---- difficulty dialog: works on a draft until the player starts a field with it ----
const faultIcon = f => { const c = f.c, s = f.s; for (const [x, dy] of [[0, -.12], [.54, .2]]) { ['#c98a55', '#8b8088', '#3f9d58', '#3a80d2'].forEach((col, i) => { c.fillStyle = col; c.fillRect(x * s, (dy + i * .3) * s, s * .46, s * .3); }); } };
let draft, dl; const chip = new Field(document.createElement('canvas'), 1, 1);
$('mixrows').innerHTML = BLOCKS.map(([k, n, lo, hi = 60]) => `<label for="w${k}"><canvas></canvas><span>${n}</span><input type="range" id="w${k}" min="${lo}" max="${hi}"><output for="w${k}"></output></label>`).join('');
const rowsM = [...$('mixrows').children];
rowsM.forEach((el, i) => {
  const [k] = BLOCKS[i], cv = el.querySelector('canvas'); chip.canvas = cv; chip.c = cv.getContext('2d'); chip.size(30); chip.c.scale(chip.d, chip.d); k === 'F' ? faultIcon(chip) : chip.block(Rules.cell(k), 0, 0, 1);
  el.querySelector('input').oninput = e => { draft[k] = +e.target.value; named(); };
});
function named() { dl = Object.keys(Rules.LEVELS).find(l => !!Rules.LEVELS[l].flat === !!draft.flat && BLOCKS.every(([b]) => Rules.LEVELS[l][b] === draft[b])) || 'custom'; showMix(); }
{ const cv = $('flaticon'); chip.canvas = cv; chip.c = cv.getContext('2d'); chip.size(30); chip.c.scale(chip.d, chip.d); for (let i = 0; i < 4; i++) { chip.c.save(); chip.c.translate(i * 7.5, 11); chip.c.scale(.23, .26); chip.block(Rules.cell('S'), 0, 0, i); chip.c.restore(); } }
$('wflat').onchange = e => { draft.flat = e.target.checked; named(); };
function showMix() {
  $('wflat').checked = !!draft.flat;
  BLOCKS.forEach(([k], i) => { const p = k === 'F' ? OFTEN[draft.F] : Math.round(100 * Rules.share(draft, k)) + '%', inp = rowsM[i].querySelector('input'); inp.value = draft[k]; inp.setAttribute('aria-valuetext', p); rowsM[i].querySelector('output').textContent = p; });
  document.querySelectorAll('#levels button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.l === dl); if (b.dataset.l === 'custom') b.disabled = !custom && dl !== 'custom'; });
}
function openMix() { dl = level; draft = mixOf(level); showMix(); $('mixnote').textContent = mode === 'pause' ? 'Starting with this mix ends the field you paused.' : 'Best scores are kept separately for each difficulty.'; $('mix').showModal(); }
$('levels').onclick = e => { const l = e.target.dataset.l; if (!l) return; if (l === 'custom') { if (dl !== 'custom') draft = { ...custom }; } else draft = { ...Rules.LEVELS[l] }; dl = l; showMix(); };
const nameLevel = () => { $('diff').textContent = 'Difficulty: ' + NAMES[level]; }; nameLevel();
$('mixgo').onclick = () => { level = dl; if (dl === 'custom') { custom = { ...draft }; store.set('mix', JSON.stringify(custom)); } store.set('level', level); $('mix').close(); document.activeElement?.blur(); $('pause').textContent = 'Pause'; $('pause').setAttribute('aria-pressed', 'false'); nameLevel(); start(); };
$('mixshut').onclick = () => $('mix').close(); $('diff').onclick = e => { e.currentTarget.blur(); openMix(); };

// ---- scenario menu ----
$('sclist').innerHTML = Object.entries(SCN).map(([k, c]) => `<div class="scn"><canvas aria-hidden="true"></canvas><div><h3>${c.name}</h3><p>${c.brief}</p><p class="goal">Recover ${c.goal}% of the ${c.of === 'O' ? 'oil' : 'oil and gas'} in ${c.limit} pieces${c.gasMax ? `, using at most ${c.gasMax}% of the gas` : ''}.</p><div class="tools"><button data-k="${k}">Play</button><span></span></div></div></div>`).join('');
const maps = [...$('sclist').querySelectorAll('canvas')].map((cv, i) => { const f = new Field(cv, W, 8); f.size(14); f.load(Rules.board(Object.values(SCN)[i].rows, 8)); return f; });
function openScenarios() {
  $('sclist').querySelectorAll('.scn').forEach(el => { const k = el.querySelector('button').dataset.k, d = +store.get(doneKey(k)) || 0; el.querySelector('.tools span').textContent = d ? `Done, best with ${many(d - 1, 'piece')} to spare` : ''; });
  $('scnote').textContent = mode === 'pause' ? 'Starting a scenario ends the field you paused.' : 'Only the oil and gas in place at the start counts towards the goal.'; maps.forEach(f => f.frame(0)); $('scenarios').showModal();
}
$('sclist').onclick = e => { const k = e.target.dataset.k; if (!k) return; $('scenarios').close(); document.activeElement?.blur(); $('pause').textContent = 'Pause'; $('pause').setAttribute('aria-pressed', 'false'); start(k); };

// ---- top 10 dialog ----
function openTop() {
  $('toplist').innerHTML = top10.map((e, i) => `<li><b>${i + 1}</b><span class="num">$${Math.round(e.v)}M</span><span>${NAMES[e.l]}</span><span class="day"></span></li>`).join('');
  [...$('toplist').children].forEach((li, i) => { const d = /^\d{4}-\d\d-\d\d$/.test(top10[i].d) ? new Date(top10[i].d + 'T12:00') : null; li.querySelector('.day').textContent = d ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Earlier'; });
  $('toplist').hidden = !top10.length; $('topnote').textContent = top10.length ? 'Open fields only. The list is kept on this device.' : 'Finish an open field with a positive NPV and it will appear here.'; $('top').showModal();
}
$('topbtn').onclick = e => { e.currentTarget.blur(); openTop(); }; $('topshut').onclick = () => $('top').close();

// ---- install as an app ----
let ask = null; const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const offer = () => { $('install').hidden = installed() || !(ask || matchMedia('(pointer:coarse)').matches); };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; offer(); });
addEventListener('appinstalled', () => { ask = null; $('install').hidden = true; });
$('install').onclick = async e => {
  e.currentTarget.blur(); if (ask) { const a = ask; ask = null; a.prompt(); await a.userChoice; return offer(); }
  $(apple ? 'howapple' : 'howother').hidden = false; $('app').showModal();
};
$('appshut').onclick = () => $('app').close(); offer();
if (installed()) navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear the scores
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

// ---- controls ----
const KEY = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'turn', ArrowDown: 'down', ' ': 'drop', c: 'hold', p: 'pause', Escape: 'pause' };
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === ' ' && e.target.closest?.('button') && !e.target.closest('#pad')) return; // let a focused button work
  if (k === 'm') return mute(); const a = KEY[k]; if (!a || ((mode === 'idle' || mode === 'pause') && a !== 'pause')) return;
  e.preventDefault(); if (e.repeat && !['left', 'right', 'down'].includes(a)) return; act(a);
});
$('pad').addEventListener('click', e => { const b = e.target.closest('button'); if (b) act(b.dataset.a); });
let g0 = null; const bd = $('board');
bd.addEventListener('pointerdown', e => { g0 = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: e.timeStamp, moved: false }; bd.setPointerCapture(e.pointerId); });
bd.addEventListener('pointermove', e => { if (!g0) return; const s = F.s * .9; while (Math.abs(e.clientX - g0.x) > s) { const r = e.clientX > g0.x; act(r ? 'right' : 'left'); g0.x += r ? s : -s; g0.moved = true; } });
bd.addEventListener('pointerup', e => { if (!g0) return; const dy = e.clientY - g0.sy, dx = e.clientX - g0.sx; if (dy > 50 && dy > Math.abs(dx) * 1.5 && e.timeStamp - g0.t < 500) act('drop'); else if (!g0.moved && Math.hypot(dx, dy) < 12) act('turn'); g0 = null; });
bd.addEventListener('pointercancel', () => { g0 = null; });
const mute = () => { muted = !muted; store.set('mute', muted ? '1' : '0'); label(); };
const label = () => { $('mute').textContent = $('mute2').textContent = muted ? 'Sound off' : 'Sound on'; };
label(); $('mute').onclick = $('mute2').onclick = e => { mute(); e.currentTarget.blur(); };
$('go').onclick = () => { $('go').blur(); mode === 'pause' ? resume() : start(); }; $('scen').onclick = e => { e.currentTarget.blur(); openScenarios(); }; $('scshut').onclick = () => $('scenarios').close(); $('how').onclick = $('help').onclick = e => { e.currentTarget.blur(); guide(); };
$('pause').onclick = e => { e.currentTarget.blur(); act('pause'); }; $('shut').onclick = () => $('guide').close();
$('again').onclick = () => { if (!tooSoon()) $('report').close(); }; $('report').addEventListener('cancel', e => { if (tooSoon()) e.preventDefault(); }); let change = false; $('chg').onclick = () => { if (!tooSoon()) { change = true; $('report').close(); } };
$('report').addEventListener('close', () => {
  document.activeElement?.blur(); if (!change) return start(S.scn);
  change = false; mode = 'idle'; if (S.scn) { cover('Pick a field', 'Choose a scenario, or start an open field.', 'Start drilling'); return openScenarios(); } cover('Ready for a new field?', 'Same rules, your choice of blocks.', 'Start drilling'); openMix();
});
addEventListener('blur', () => { if (mode === 'play') pause(); }); document.addEventListener('visibilitychange', () => { live(document.hidden); if (document.hidden) pause(); });

// ---- start ----
function keep() { saved = JSON.stringify({ S, g: F.g.map(r => r.map(c => c && { t: c.t, lvl: c.lvl, sealed: c.sealed, counted: c.counted, by: c.by, pay: c.pay, cost: c.cost, cap: c.cap, id: c.id, inj: c.inj, cased: c.cased, on: c.on, gn: c.gn, on2: c.on2, flood: c.flood, aid: c.aid, iid: c.iid, orig: c.orig })) }); }
function boot(d) {
  if (S) return; // the player already started
  S = fresh(); S.hold = { s: [[0, 0]], t: ['D'] };
  if (!(d && d.saved)) try { const [l, v, day] = JSON.parse(store.get('live') || '[]'); if (NAMES[l]) enter(v, l, day || ''); if (NAMES[l] && v > (+store.get(bestKey(l)) || 0)) store.set(bestKey(l), v); } catch {}
  store.set('live', '');
  if (d && d.saved) { const o = JSON.parse(d.saved); S = o.S; S.level ??= 'medium'; F.g = o.g; F.g.flat().forEach(c => { if (c && c.sealed) c.fuse = 0; }); saved = d.saved; mode = 'play'; pause(); }
  else F.load(['.........', '.........', '.........', '.........', '.........', '.........', '.........', '.........', '.........', '......D..', '.....SSS.', 'GG..SGGGS', 'OGGSOGGOO', 'OOWGOOOOO', 'WOOGWOOWW', 'WWOOWWWWW']);
  setLoss();  showFault(); best = +store.get(bestKey(S.level)) || 0; Rules.deal(F.g, S); fit(); hud();
}
function fit() {
  const st = $('stage'), small = innerWidth <= 700 && !wideShort.matches, h = st.clientHeight - 14, w = (small ? innerWidth - 24 : Math.min(innerWidth - 340, 600)) - 10;
  const s = Math.max(12, Math.floor(Math.min(h / H, w / W))); if (s !== F.s) { F.size(s); document.querySelector('main').style.setProperty('--bw', s * W + 10 + 'px'); }
}
const ro = new ResizeObserver(() => { fit(); if (S) hud(); }); ro.observe(document.querySelector('main'));
let last = 0; function loop(t) { const dt = Math.min(50, t - last); last = t; if (mode !== 'pause') talk(dt); if (mode === 'play' && !busy && S.cur) { acc += dt; if (acc > speed()) step(); } F.frame(dt); if ($('guide').open) demos.forEach(f => f.frame(dt)); requestAnimationFrame(loop); }
boot({}); requestAnimationFrame(loop);
}
