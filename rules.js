// Net Pay. Copyright (c) 2026 Martin Carlos Araya. All rights reserved. See LICENSE.txt.
// Net Pay: rules only, no drawing. Grid is g[y][x], y=0 at the top.
// Cell types: G gas, O oil, W water, S shale, D well.
const Rules = (() => {
  // ---- numbers to tune ----
  const T = {
    value: { G: 6, O: 10 },        // $M per block
    rate: 3,                       // blocks a well drains per piece placed, times its number of stacked wells
    injRate: 2, injLoss: 0.5,      // with injection support: production speed-up, share of pressure loss that remains
    breakthrough: 4, trap: 3,      // injecting into oil: 1 in 4 blocks leaves water; into gas: 1 in 3 gas blocks is trapped
    faultEvery: [0, 45, 30, 20, 11], faultWarn: 5, bigThrow: 0.6, reverse: 0.5, // pieces between faults per setting (0 = off), warning, chance of 2 rows, chance of rising
    loss: 1, easyLoss: 0.6,       // scales pressure lost to production; easy uses easyLoss
    waterCost: 1,                  // $M per water block
    drawdown: 1.8, drawdownAquifer: 0.8, // pressure per produced block
    disposal: 0.7, wellCost: 20, buried: 4,  // pressure costs
    sealGain: 1.5, regional: 12,   // pressure gained per newly sealed block / wall-to-wall
    basement: 3,                   // pressure when a barren bottom row compacts
    perfect: 25,                   // $M if already in order when sealed
    fieldEvery: 30, fieldGain: 8,  // pieces per field, pressure on a new field
    shaleRows: 1.5, earlyShale: 0.05, // shale is rare until this many rows of blocks
    wellRows: 2.5, wellTarget: 5,  // no wells until this many rows and this many oil/gas blocks
  };
  // Block mix per difficulty: relative weights of oil, gas, water, shale and wells (each set adds to 100), and F, how often faults slip.
  const LEVELS = {
    easy: { O: 31, G: 20, W: 9, S: 13, D: 27, F: 1, flat: true }, // flat: shale only comes as four in a line, which roofs a field sooner
    medium: { O: 23, G: 17, W: 17, S: 15, D: 28, F: 2 },
    hard: { O: 16, G: 15, W: 25, S: 22, D: 22, F: 3 },
  };
  // Preset fields with a recovery goal. `of` is what the goal counts; only blocks in place at the start count.
  const SCENARIOS = {
    rim: {
      name: 'Thin oil rim', of: 'O', goal: 80, limit: 24, gasMax: 40, mix: { O: 10, G: 8, W: 14, S: 14, D: 54, F: 0 },
      brief: 'A gas cap sits on a thin layer of oil. Recover the oil and leave the gas cap in place.',
      tip: 'A well drains only at its own depth and below. Where can you enter under the gas?',
      rows: ['..SSSSS..', '.SGGGGGS.', 'SGGGGGGGS', 'OOOOOOOOO', 'WWWWWWWWW', 'WWWWWWWWW'],
    },
    aquifer: {
      name: 'Strong aquifer', of: 'O', goal: 70, limit: 18, encroach: 1, mix: { O: 20, G: 18, W: 14, S: 14, D: 34, F: 0 },
      brief: 'The water is on the move: with every piece, it floods one more oil block from the edges inward.',
      tip: 'Time is reserves. Drill the crest early, then speed it up with a second well or an injector.',
      rows: ['...OOO...', '..OOOOO..', '.OOOOOOO.', 'OOOOOOOOO', 'WWWWWWWWW', 'WWWWWWWWW'],
    },
    faulted: {
      name: 'Faulted field', of: 'GO', goal: 80, limit: 26, mix: { O: 18, G: 14, W: 14, S: 14, D: 40, F: 4 },
      brief: 'Three sealed compartments, and a new fault every 11 pieces.',
      tip: 'Each compartment needs its own wells. A slip can break a seal or join two compartments.',
      rows: ['SSS...SSS', 'GGG...GGG', 'OOO...OOO', 'OOOSSSOOO', 'SSSGGGSSS', 'SSSOOOSSS', 'SSSOOOSSS'],
    },
  };
  const counts = (sc, c) => !!c && !!c.orig && sc.of.includes(c.t);
  const board = (rows, h) => [...Array(Math.max(0, h - rows.length)).fill('.'.repeat(rows[0].length)), ...rows];
  const share = (mix, k) => mix[k] / (mix.O + mix.G + mix.W + mix.S + mix.D);
  const DENS = { G: 0, O: 1, W: 2 };
  const N4 = [[0, 1], [1, 0], [-1, 0], [0, -1]];
  const cell = (t, o) => ({ t, lvl: t === 'D' ? 1 : 0, sealed: false, counted: false, ...o });
  const empty = (w, h) => Array.from({ length: h }, () => Array(w).fill(null));
  const at = (g, x, y) => (g[y] ? g[y][x] : undefined);
  const fluid = c => !!c && c.t in DENS;
  const hc = c => !!c && (c.t === 'G' || c.t === 'O');

  // Two touching fluids communicate if same fluid, or lighter directly above heavier,
  // or both inside a sealed (equilibrated) reservoir.
  function open(a, b, vertical) { // a is above b when vertical
    if (a.t === b.t) return true;
    return !!vertical && DENS[a.t] < DENS[b.t];
  }
  function linked(g, x, y, dx, dy) {
    const a = at(g, x, y), b = at(g, x + dx, y + dy);
    if (!fluid(a) || !fluid(b)) return false;
    if (a.sealed && b.sealed) return true;
    return dy > 0 ? open(a, b, true) : dy < 0 ? open(b, a, true) : open(a, b, false);
  }
  function flood(g, x, y, ok) {
    const seen = new Set([y * 99 + x]), out = [{ x, y, d: 0 }];
    for (let i = 0; i < out.length; i++) {
      const p = out[i];
      for (const [dx, dy] of N4) {
        const X = p.x + dx, Y = p.y + dy, k = Y * 99 + X;
        if (seen.has(k) || at(g, X, Y) === undefined || !ok(p.x, p.y, dx, dy, at(g, X, Y))) continue;
        seen.add(k); out.push({ x: X, y: Y, d: p.d + 1 });
      }
    }
    return out;
  }
  const compartment = (g, x, y) => flood(g, x, y, (a, b, dx, dy, c) => hc(c) && linked(g, a, b, dx, dy));
  const waterBody = (g, x, y) => flood(g, x, y, (a, b, dx, dy, c) => !!c && c.t === 'W');

  function settle(g) {
    const moves = [];
    for (let x = 0; x < g[0].length; x++) {
      let to = g.length - 1;
      for (let y = g.length - 1; y >= 0; y--) {
        const c = g[y][x]; if (!c) continue;
        if (y !== to) { g[y][x] = null; g[to][x] = c; moves.push({ c, x, y, to }); }
        to--;
      }
    }
    return moves;
  }

  // A fluid is sealed when no path avoiding shale leads to the surface.
  // Only shale seals. A cased well merely plugs the hole it drilled itself, with that shale still on both sides.
  const wall = (g, x, y) => {
    const c = g[y][x]; if (!c) return false; if (c.t === 'S') return true;
    const shale = X => X < 0 || X >= g[0].length || [-1, 0, 1].some(d => { const n = at(g, X, y + d); return !!n && n.t === 'S'; });
    return c.t === 'D' && !!c.cased && shale(x - 1) && shale(x + 1);
  };
  function mark(g) {
    const w = g[0].length, seen = new Set(), q = [];
    for (let x = 0; x < w; x++) if (!wall(g, x, 0)) { q.push([x, 0]); seen.add(x); }
    while (q.length) {
      const [x, y] = q.pop();
      for (const [dx, dy] of N4) {
        const c = at(g, x + dx, y + dy), k = (y + dy) * 99 + x + dx;
        if (c === undefined || seen.has(k) || wall(g, x + dx, y + dy)) continue;
        seen.add(k); q.push([x + dx, y + dy]);
      }
    }
    g.forEach((r, y) => r.forEach((c, x) => { if (fluid(c)) c.sealed = !seen.has(y * 99 + x); }));
  }
  function regions(g) {
    const seen = new Set(), out = [];
    g.forEach((r, y) => r.forEach((c, x) => {
      if (!fluid(c) || !c.sealed || seen.has(y * 99 + x)) return;
      const f = flood(g, x, y, (a, b, dx, dy, n) => fluid(n) && n.sealed);
      f.forEach(p => seen.add(p.y * 99 + p.x)); out.push(f);
    }));
    return out;
  }
  function segregate(g, reg) {
    const slots = [...reg].sort((a, b) => a.y - b.y || a.x - b.x);
    const src = slots.map(p => ({ c: g[p.y][p.x], x: p.x, y: p.y })).sort((a, b) => DENS[a.c.t] - DENS[b.c.t]);
    // keep a block in place when its slot already holds the right fluid
    const want = src.map(s => s.c.t), moves = [], free = [], left = [];
    slots.forEach((p, i) => { if (g[p.y][p.x].t !== want[i]) { free.push({ ...p, t: want[i] }); left.push({ c: g[p.y][p.x], x: p.x, y: p.y }); } });
    for (const f of free) {
      let b = -1, bd = 1e9;
      left.forEach((s, i) => { const d = Math.abs(s.x - f.x) + Math.abs(s.y - f.y); if (s.c.t === f.t && d < bd) { bd = d; b = i; } });
      const s = left.splice(b, 1)[0]; moves.push({ c: s.c, x: s.x, y: s.y, tx: f.x, ty: f.y });
    }
    moves.forEach(m => { g[m.ty][m.tx] = m.c; });
    return moves;
  }

  // What would a well at (x,y) with this many stacked wells do? It only reaches blocks at or below
  // the depth where it enters the fluid; anything higher stays behind as attic oil or gas.
  function plan(g, x, y, lvl) {
    const p = { x, y, lvl, cut: [], gone: [], water: [], caps: [], bottom: y, kind: '', G: 0, O: 0, npv: 0, dp: 0, attic: 0, shared: 0, tags: [] };
    const h = g.length, got = new Set(), wet = new Set();
    const book = (q, pay, cost) => { // blocks another well is already producing are paid only once
      if (g[q.y][q.x].by) p.shared++; else { p.npv += pay; p.dp -= cost; }
      return { ...q, pay, cost };
    };
    const produce = Y => {
      if (got.has(Y * 99 + x)) return;
      const f = flood(g, x, Y, (a, b, dx, dy, c) => b + dy >= Y && hc(c) && linked(g, a, b, dx, dy)).filter(q => !got.has(q.y * 99 + q.x));
      p.attic += compartment(g, x, Y).filter(q => q.y < Y && !got.has(q.y * 99 + q.x)).length;
      let gas = 0, oil = 0, aq = false, sealed = false;
      f.forEach(q => {
        const c = g[q.y][q.x]; got.add(q.y * 99 + q.x);
        c.t === 'G' ? gas++ : oil++; const b = at(g, q.x, q.y + 1);
        if (b && b.t === 'W') aq = true; if (c.sealed) sealed = true;
      });
      if (gas && oil) p.tags.push('gas-cap drive'); if (aq) p.tags.push('water drive'); if (sealed) p.tags.push('sealed');
      p.G += gas; p.O += oil;
      const m = (1 + (gas && oil ? 0.5 : 0) + (aq ? 0.5 : 0) + (sealed ? 1 : 0)) * (1 + f.length / 20);
      f.forEach(q => p.gone.push(book(q, Math.round(T.value[g[q.y][q.x].t] * m), (aq ? T.drawdownAquifer : T.drawdown) * T.loss)));
      // shale resting on the pool loses its support once the pool is empty
      const top = {}; f.forEach(q => { top[q.x] = Math.min(top[q.x] ?? 99, q.y); });
      for (const X in top) { const c = at(g, +X, top[X] - 1); if (c && c.t === 'S') p.caps.push({ x: +X, y: top[X] - 1 }); }
    };
    const soak = f => f.forEach(q => { const k = q.y * 99 + q.x; if (!wet.has(k)) { wet.add(k); p.water.push(book(q, -T.waterCost, T.disposal)); } });
    const soakBody = Y => soak(flood(g, x, Y, (a, b, dx, dy, c) => b + dy >= Y && !!c && c.t === 'W'));
    let Y = y + 1;
    if (lvl === 1) {
      const c = at(g, x, Y);
      if (c && c.t === 'S') { p.kind = 'wait'; return p; }
      if (hc(c)) produce(Y); else if (c && c.t === 'W') soakBody(Y);
      p.bottom = Math.min(Y, h - 1);
    } else {
      while (Y < h && g[Y][x] && g[Y][x].t === 'S') p.cut.push({ x, y: Y++ });
      if (lvl === 2) {
        const c = at(g, x, Y);
        if (hc(c)) produce(Y); else if (c && c.t === 'W') soakBody(Y);
        p.bottom = Math.min(Y, h - 1);
      } else {
        for (; Y < h; Y++) {
          const c = g[Y][x]; if (!c) continue;
          if (c.t === 'S') p.cut.push({ x, y: Y }); else if (hc(c)) produce(Y); else if (c.t === 'W') soak([{ x, y: Y, d: 0 }]);
        }
        p.bottom = h - 1;
      }
    }
    const cut = new Set(p.cut.map(q => q.y * 99 + q.x)); p.caps = p.caps.filter(q => !cut.has(q.y * 99 + q.x));
    p.tags = [...new Set(p.tags)];
    const rig = at(g, x, y), busy = rig && rig.t === 'D' && jobs(g, rig.id).length > 0;
    p.kind = p.gone.length ? 'produce' : p.water.length ? 'water' : busy ? 'boost' : 'dry';
    
    p.turns = Math.ceil((p.gone.length + p.water.length) / (T.rate * lvl));
    return p;
  }

  // ---- injection wells: they support every pool they are connected to, above or below ----
  // Entry depths of an injector at (x,y). A standing one never passes shale that was not drilled.
  function entries(g, x, y, lvl, drilled) {
    const out = [], h = g.length; let Y = y + 1;
    if (!drilled && lvl > 1) while (Y < h && g[Y][x] && g[Y][x].t === 'S') Y++;
    for (; Y < h; Y++) {
      const c = g[Y][x];
      if (c && c.t === 'S') { if (drilled || lvl < 3) break; continue; }
      if (fluid(c)) out.push(Y);
      if (lvl < 3) break;
    }
    return out;
  }
  // mode W: clean support from the aquifer. O: breakthrough. G: traps gas (also from water under a gas-only pool).
  function support(g, x, y, lvl, drilled) {
    const at2 = new Map(), pool = [];
    for (const Y of entries(g, x, y, lvl, drilled)) {
      if (at2.has(Y * 99 + x)) continue;
      const f = flood(g, x, Y, (a, b, dx, dy, c) => fluid(c) && (linked(g, a, b, dx, dy) || g[b][a].flood || c.flood)), t = g[Y][x].t; // the flooded zone transmits pressure
      const oil = f.some(q => g[q.y][q.x].t === 'O'), mode = t === 'W' && !oil ? 'G' : t;
      f.forEach(q => { at2.set(q.y * 99 + q.x, mode); if (hc(g[q.y][q.x])) pool.push(q); });
    }
    return { at: at2, pool, modes: new Set(pool.map(q => at2.get(q.y * 99 + q.x))) };
  }
  function planInjector(g, x, y, lvl) {
    const h = g.length, p = { x, y, lvl, inj: true, cut: [], gone: [], water: [], caps: [], tags: [], bottom: y, kind: '', G: 0, O: 0, npv: 0, dp: 0, attic: 0, shared: 0, turns: 0 };
    const under = at(g, x, y + 1); p.pool = [];
    if (lvl === 1 && under && under.t === 'S') { p.kind = 'wait'; return p; }
    if (lvl > 1) for (let Y = y + 1; Y < h && g[Y][x]; Y++) { if (g[Y][x].t === 'S') p.cut.push({ x, y: Y }); else if (lvl === 2) break; }
    const e = entries(g, x, y, lvl, false), S = support(g, x, y, lvl, false);
    p.pool = S.pool; p.modes = S.modes; p.bottom = e.length ? e[e.length - 1] : Math.min(y + 1 + p.cut.length, h - 1);
    p.kind = S.pool.length ? 'inject' : e.length ? 'idle' : 'dry';
    return p;
  }
  const injectors = g => { const out = []; g.forEach((r, y) => r.forEach((c, x) => { if (c && c.t === 'D' && c.inj && c.on) out.push({ x, y, c, sup: support(g, x, y, c.lvl, true) }); })); return out; };

  // ---- producing wells: a landed well books its blocks, then drains a few per piece placed ----
  let uid = 1;
  const jobs = (g, id) => { const out = []; if (id) g.forEach((r, y) => r.forEach((c, x) => { if (c && c.by && c.by.includes(id)) out.push({ x, y, c }); })); return out; };
  const capsOf = (g, id) => { const out = []; g.forEach((r, y) => r.forEach((c, x) => { if (c && c.cap && c.cap.includes(id)) out.push({ x, y }); })); return out; };
  function release(g, id) {
    if (!id) return;
    g.flat().forEach(c => {
      if (!c) return;
      if (c.by) { c.by = c.by.filter(i => i !== id); if (!c.by.length) { c.by = null; c.pay = c.cost = undefined; } }
      if (c.cap) { c.cap = c.cap.filter(i => i !== id); if (!c.cap.length) c.cap = null; }
    });
  }
  const producing = g => g.flat().some(c => c && c.by);
  const active = g => g.flat().some(c => c && (c.by || c.on || c.id)); // c.id: also a well with nothing left, which flow() clears away
  function* flow(g) {
    // Support lasts: a booked block keeps it while its injector works, even once drained gaps separate them.
    const aided = (i, c, x, y) => i.sup.at.get(y * 99 + x) || (c.aid && c.aid[i.c.iid]);
    const wells = [], taken = new Set(), inj = injectors(g), held = new Set(inj.map(i => i.x)); // blocks under an injector go last in their row
    inj.forEach(i => { i.c.iid ||= Date.now() * 100 + (uid++ % 100); });
    if (inj.length) g.forEach((r, y) => r.forEach((c, x) => { if (hc(c) && c.by) inj.forEach(i => { const m = aided(i, c, x, y); if (m) c.aid = { ...c.aid, [i.c.iid]: m }; }); }));
    g.forEach((r, y) => r.forEach((c, x) => {
      if (!c || c.t !== 'D' || !c.id) return;
      const mine = jobs(g, c.id), modes = q => (hc(q.c) ? inj.map(i => aided(i, q.c, q.x, q.y)).filter(Boolean) : []);
      const fast = mine.some(q => modes(q).some(m => m !== 'G'));
      // the top level goes first, nearest blocks before far ones; the block under the well goes last so the well never sinks below its pool
      const cells = mine.filter(q => !taken.has(q.c)).sort((a, b) => a.y - b.y || held.has(a.x) - held.has(b.x) || (a.x === x) - (b.x === x) || Math.abs(a.x - x) - Math.abs(b.x - x)).slice(0, T.rate * c.lvl * (fast ? T.injRate : 1));
      cells.forEach(q => {
        taken.add(q.c); const m = modes(q); q.pay = q.c.pay; q.cost = q.c.cost * (m.length ? T.injLoss : 1);
        if (m.includes('G') && q.c.t === 'G') { c.gn = (c.gn || 0) + 1; if (c.gn % T.trap === 0) { q.trapped = q.wet = true; q.pay = q.cost = 0; } }
        else if (m.includes('O')) { c.on2 = (c.on2 || 0) + 1; if (c.on2 % T.breakthrough === 0) q.wet = true; }
        if (q.wet) q.c.wet = true;
      });
      wells.push({ x, y, c, cells, trapped: cells.filter(q => q.trapped).length, npv: cells.reduce((n, q) => n + q.pay, 0) });
    }));
    const all = wells.flatMap(w => w.cells), n = t => all.filter(q => q.c.t === t && !q.trapped).length;
    if (all.length) yield { k: 'flow', wells, G: n('G'), O: n('O'), W: n('W'), trapped: all.filter(q => q.trapped).length, wet: all.filter(q => q.wet && !q.trapped).length,
      inj: inj.map(i => ({ x: i.x, y: i.y, to: all.filter(q => hc(q.c) && aided(i, q.c, q.x, q.y)) })).filter(i => i.to.length),
      npv: all.reduce((a, q) => a + q.pay, 0), dp: -all.reduce((a, q) => a + q.cost, 0) };
    all.forEach(q => { g[q.y][q.x] = null; });
    // injected water is heavier: it takes its place under the oil and gas left in that column
    const from = new Map(), water = [];
    all.filter(q => q.wet).sort((a, b) => b.y - a.y).forEach(q => {
      let e = q.y; for (let y = q.y + 1; y < g.length && (!g[y][q.x] || hc(g[y][q.x])); y++) if (g[y][q.x]) e = y;
      for (let y = q.y; y < e; y++) { const c = g[y][q.x] = g[y + 1][q.x]; if (c && !from.has(c)) from.set(c, y + 1); }
      const w = cell('W', { sealed: q.c.sealed, counted: q.c.counted, fuse: q.c.fuse, flood: true }); g[e][q.x] = w; water.push(w);
    });
    if (water.length) { const moves = []; g.forEach((r, y) => r.forEach((c, x) => { if (from.has(c)) moves.push({ c, x, y: from.get(c), to: y }); })); yield { k: 'rise', moves, water }; }
    for (const w of wells) {
      if (jobs(g, w.c.id).length) continue;
      const caps = capsOf(g, w.c.id); let deeper = false;
      for (let y = w.y + 1; y < g.length; y++) if (hc(g[y][w.x])) deeper = true;
      const stay = w.c.lvl === 2 && deeper;
      yield { k: 'done', x: w.x, y: w.y, caps, stay };
      caps.forEach(q => { g[q.y][q.x] = null; });
      release(g, w.c.id); w.c.id = 0; if (!stay) g[w.y][w.x] = null;
    }
    if (wells.length) yield* calm(g);
    let left = false; // an injector leaves when no oil or gas is connected to it any more
    for (const i of injectors(g)) if (!i.sup.pool.length && !g.flat().some(c => c && c.by && c.aid && c.aid[i.c.iid])) { yield { k: 'leave', x: i.x, y: i.y }; g[i.y][i.x] = null; left = true; }
    if (left) yield* calm(g);
    if (!injectors(g).length) g.flat().forEach(c => { if (c) c.flood = false; });
  }

  // Moving aquifer: floods n oil blocks that sit on water, the deepest and outermost first. That oil is lost.
  function* encroach(g, n) {
    const mid = (g[0].length - 1) / 2, front = [];
    g.forEach((r, y) => r.forEach((c, x) => { const b = at(g, x, y + 1); if (c && c.t === 'O' && b && b.t === 'W') front.push({ c, x, y }); }));
    const cells = front.sort((a, b) => b.y - a.y || Math.abs(b.x - mid) - Math.abs(a.x - mid) || a.x - b.x).slice(0, n);
    if (!cells.length) return;
    yield { k: 'flood', cells };
    cells.forEach(q => { g[q.y][q.x] = cell('W', { sealed: q.c.sealed, counted: q.c.counted, fuse: q.c.fuse }); });
    yield* calm(g);
  }
  // Plays a landing well forward to the end of production, with and without it, on copies of the board.
  function forecast(g, x, y, inj) {
    const run = put => {
      const b = g.map(r => r.map(c => c && { ...c })), r = { npv: 0, dp: 0, trapped: 0, wet: 0, turns: 0 }; let well = null;
      if (put) b[y][x] = well = cell('D', { inj });
      const old = new Set(b.flat().map(c => c && c.id)), add = e => { r.npv += e.npv || 0; r.dp += e.dp || 0; r.trapped += e.trapped || 0; r.wet += e.wet || 0; };
      if (put) for (const e of resolve(b, well)) add(e);
      for (let i = 1; producing(b) && i < 99; i++) {
        if (b.flat().some(c => c && c.by && (!put || inj || c.by.some(k => !old.has(k))))) r.turns = i;
        for (const e of flow(b)) add(e);
      }
      return r;
    };
    const a = run(true), b = run(false);
    return { npv: a.npv - b.npv, dp: a.dp - b.dp, trapped: a.trapped - b.trapped, wet: a.wet - b.wet, turns: a.turns, before: b.turns };
  }

  // ---- faults: a vertical plane left of column x; one side moves by `drop` rows ----
  // Normal fault: the side drops and its lowest blocks leave the board. Reverse fault (up): it rises on new shale.
  // Nothing else is needed for juxtaposition: after the slip, sand facing shale is closed and sand facing sand is open.
  function newFault(g) {
    const w = g[0].length;
    const f = { x: 2 + Math.floor(Math.random() * (w - 3)), side: Math.random() < .5 ? 'L' : 'R', drop: Math.random() < T.bigThrow ? 2 : 1, up: true };
    f.up = Math.random() < T.reverse && faultMoves(g, { ...f, drop: 99 }).n >= f.drop + 3; // a side only rises with room to spare
    return f;
  }
  const drops = (f, x) => (f.side === 'L' ? x < f.x : x >= f.x);
  function faultMoves(g, f) { // which blocks move where, which leave, which rise into view
    const h = g.length, w = g[0].length, out = { lost: [], moves: [], rise: [], n: f.drop }, side = [...Array(w).keys()].filter(x => drops(f, x));
    if (f.up) { // never pushes the stack closer than a few rows to the surface
      const top = Math.min(...side.map(x => { let y = 0; while (y < h && !g[y][x]) y++; return y; })), n = out.n = Math.max(0, Math.min(f.drop, top - (h > 10 ? 5 : 0)));
      for (const x of side) { for (let y = 0; y < h; y++) if (g[y][x] && n) out.moves.push({ c: g[y][x], x, y, to: y - n }); for (let i = 0; i < n; i++) out.rise.push({ c: cell('S'), x, y: h + n - 1 - i, to: h - 1 - i }); }
      return out;
    }
    for (const x of side) {
      let n = 0; while (n < f.drop && g[h - 1 - n][x] && g[h - 1 - n][x].t !== 'D') { out.lost.push({ c: g[h - 1 - n][x], x, y: h - 1 - n }); n++; }
      if (n) for (let y = 0; y < h - n; y++) if (g[y][x]) out.moves.push({ c: g[y][x], x, y, to: y + n });
    }
    return out;
  }
  function reach(g, x, y) { // oil and gas in contact with the well at (x,y)
    const out = new Set();
    for (let Y = y + 1; Y < g.length; Y++) if (hc(g[Y][x]) && !out.has(g[Y][x])) compartment(g, x, Y).forEach(q => out.add(g[q.y][q.x]));
    return out;
  }
  function* slip(g, f) {
    const wells = () => { const m = new Map(); g.forEach((r, y) => r.forEach((c, x) => { if (c && c.t === 'D' && c.id) m.set(c, reach(g, x, y)); })); return m; };
    const before = wells(), sealed = g.flat().filter(c => fluid(c) && c.sealed), m = faultMoves(g, f);
    const apply = () => { m.lost.forEach(q => { g[q.y][q.x] = null; }); m.moves.forEach(q => { g[q.y][q.x] = null; }); [...m.moves, ...m.rise].forEach(q => { g[q.to][q.x] = q.c; }); };
    if (f.up) apply(); // rising blocks are drawn coming up from below the board
    yield { k: 'fault', fault: f, ...m };
    if (!f.up) apply();
    mark(g); g.flat().forEach(c => { if (c) c.aid = null; }); // contacts are judged afresh across the fault
    const on = new Set(g.flat()), after = wells(); let cut = 0;
    for (const [well, was] of before) { // a producer loses the blocks that the fault moved out of contact
      const now = after.get(well) || new Set();
      was.forEach(c => { if (on.has(c) && !now.has(c) && c.by && c.by.includes(well.id)) { c.by = c.by.filter(i => i !== well.id); cut++; if (!c.by.length) { c.by = null; c.pay = c.cost = undefined; } } });
    }
    g.forEach((r, y) => r.forEach((c, x) => { // ...and the shale across the fault that no longer rests on its blocks
      if (!c || !c.cap) return;
      const under = at(g, x, y + 1), at2 = id => { for (const q of g) { const i = q.findIndex(k => k && k.id === id); if (i >= 0) return i; } return -1; };
      c.cap = c.cap.filter(id => { const X = at2(id); return X >= 0 && (drops(f, X) === drops(f, x) || !!(under && under.by && under.by.includes(id))); });
      if (!c.cap.length) c.cap = null;
    }));
    const kept = sealed.filter(c => on.has(c)), broken = kept.filter(c => !c.sealed).length;
    yield { k: 'slipped', fault: f, had: kept.length, broken, cut, lostHC: m.lost.filter(q => hc(q.c)).length };
    yield* calm(g);
  }

  // Full bottom row of shale and water, with no oil or gas resting on its water.
  function barren(g) {
    const h = g.length - 1;
    return g[h].every((c, x) => c && (c.t === 'S' || (c.t === 'W' && !hc(g[h - 1][x])))) && g[h].some(c => c.t === 'S');
  }

  // Yields one event per visible step so the page can animate it. Bots just run it through.
  function* resolve(g, well) {
    let m = settle(g); if (m.length) yield { k: 'settle', moves: m };
    if (well) {
      let x, y; g.forEach((r, j) => r.forEach((c, i) => { if (c === well) { x = i; y = j; } }));
      yield { k: 'spud', x, y, npv: -T.wellCost }; // every well is paid for when it lands, useful or not
      let rig = well; const b = at(g, x, y + 1);
      if (b && b.t === 'D') { g[y][x] = null; rig = b; y++; b.lvl = Math.min(3, b.lvl + 1); b.inj = !!well.inj; b.on = false; if (b.inj) { release(g, b.id); b.id = 0; } yield { k: 'stack', x, y, lvl: b.lvl }; }
      const p = (rig.inj ? planInjector : plan)(g, x, y, rig.lvl); // the last well stacked decides what it is
      if (p.kind === 'wait') yield { k: 'rig', x, y };
      else if (p.kind === 'boost') yield { k: 'boost', x, y };
      else {
        yield { k: 'drill', plan: p }; // production pays as it flows
        p.cut.forEach(q => { g[q.y][q.x] = null; }); if (p.cut.length) rig.cased = true;
        if (p.kind === 'dry' || p.kind === 'idle') g[y][x] = null; else commit(g, rig, p);
      }
    }
    yield* calm(g);
  }

  // Puts a well to work according to its plan: producers book their blocks and the shale above, injectors switch on.
  function commit(g, rig, p) {
    if (p.inj) { rig.on = true; return; }
    rig.id ||= Date.now() * 100 + (uid++ % 100);
    for (const q of [...p.gone, ...p.water]) { const c = g[q.y][q.x]; if (!c.by) { c.by = []; c.pay = q.pay; c.cost = q.cost; } if (!c.by.includes(rig.id)) c.by = [...c.by, rig.id]; }
    for (const q of p.caps) { const c = g[q.y][q.x]; c.cap = [...(c.cap || []), rig.id]; }
  }
  // A waiting rig that comes to rest on open oil or gas starts working, already paid for. On the bare floor it leaves.
  function* wake(g) {
    for (let y = 0; y < g.length; y++) for (let x = 0; x < g[0].length; x++) {
      const c = g[y][x]; if (!c || c.t !== 'D' || c.id || c.on) continue;
      if (y === g.length - 1) { yield { k: 'leave', x, y }; g[y][x] = null; continue; }
      if (!fluid(g[y + 1][x])) continue;
      const p = (c.inj ? planInjector : plan)(g, x, y, c.lvl);
      if (p.kind !== 'produce' && p.kind !== 'inject') continue;
      yield { k: 'drill', plan: p, woke: true }; commit(g, c, p);
    }
  }

  // Let the board come to rest: settle, lose buried rigs, compact the basement, seal and segregate.
  function* calm(g) {
    let m;
    for (let again = true; again;) {
      again = false;
      m = settle(g); if (m.length) yield { k: 'settle', moves: m };
      for (let y = 1; y < g.length; y++) for (let x = 0; x < g[0].length; x++)
        if (g[y][x] && g[y][x].t === 'D' && g[y - 1][x]) { yield { k: 'buried', x, y, dp: -T.buried }; release(g, g[y][x].id); g[y][x] = null; again = true; }
      if (again) continue;
      if (barren(g)) { yield { k: 'basement', y: g.length - 1, dp: T.basement }; g[g.length - 1].fill(null); again = true; continue; }
      mark(g);
      for (const reg of regions(g)) {
        const fresh = reg.filter(p => !g[p.y][p.x].counted).length;
        const old = reg.map(p => ({ ...p, c: g[p.y][p.x] })), moves = segregate(g, reg);
        if (!fresh && !moves.length) continue;
        old.forEach(p => { p.c.counted = true; });
        const wide = fresh > 0 && new Set(reg.map(p => p.x)).size === g[0].length;
        const perfect = !moves.length && fresh >= 4 && new Set(old.map(p => p.c.t)).size > 1;
        yield { k: 'seal', region: reg, moves, fresh, wall: wide, perfect, npv: perfect ? T.perfect : 0, dp: Math.round(fresh * T.sealGain + (wide ? T.regional : 0)) };
      }
      if (barren(g)) again = true; // segregation can leave the bottom row barren
    }
    yield* wake(g);
  }

  const SHAPES = { I2: [[0, 0], [1, 0]], I3: [[0, 0], [1, 0], [2, 0]], I4: [[0, 0], [1, 0], [2, 0], [3, 0]], L3: [[0, 0], [1, 0], [0, 1]], I1: [[0, 0]] };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function fl(m) { let r = Math.random() * (m.O + m.G + m.W); return (r -= m.O) < 0 ? 'O' : (r -= m.G) < 0 ? 'G' : 'W'; }
  function piece(k, mix) {
    if (k === 'D') return { s: SHAPES.I1, t: ['D'] };
    const s = SHAPES[k === 'S' ? pick(mix && mix.flat ? ['I4'] : ['I3', 'I3', 'L3', 'I2']) : pick(['I2', 'I3', 'L3', 'L3'])];
    if (k === 'S') return { s, t: s.map(() => 'S') };
    const a = fl(mix), b = Math.random() < .5 ? a : fl(mix), i = Math.floor(Math.random() * s.length);
    return { s, t: s.map((_, j) => (j === i ? b : a)) };
  }
  // ---- the dealer: what comes next depends on the board ----
  const count = (g, ok) => g.flat().filter(c => c && ok(c)).length;
  const rows = g => count(g, c => c.t !== 'D') / g[0].length; // blocks on the board, in full rows
  const wellReady = g => rows(g) >= T.wellRows && count(g, hc) >= T.wellTarget;
  // d = { q: queue, mix: block weights, since: pieces dealt since the last well }
  // Never two wells in a row: a well that would follow another one waits behind the next other piece.
  function spread(d) {
    for (let i = 0; i < d.q.length; i++) {
      if (d.q[i].t[0] !== 'D' || (i ? d.q[i - 1].t[0] : d.last) !== 'D') continue;
      const j = d.q.findIndex((p, n) => n > i && p.t[0] !== 'D'); if (j > 0) d.q.splice(i, 0, d.q.splice(j, 1)[0]); else { d.q.splice(i--, 1); d.since = 1; }
    }
  }
  function deal(g, d) { do { draw(g, d); spread(d); } while (d.q.length < 4); }
  function draw(g, d) {
    d.since ??= 0; const mix = (d.mix ??= { ...LEVELS.medium }), well = share(mix, 'D'), shale = share(mix, 'S') / (1 - well);
    const run = k => d.q.length > 1 && d.q.slice(-2).every(p => p.t[0] === k); // at most two shales in a row
    while (d.q.length < 4 || d.q.every(p => p.t[0] === 'D')) {
      // judge the board as it will be when this piece arrives
      const soon = rows(g) + d.q.reduce((n, p) => n + (p.t[0] === 'D' ? 0 : p.t.length), 0) / g[0].length;
      const p = well * Math.min(1.35, 0.85 + 0.1 * (soon - T.wellRows)); // wells come more often as the stack grows
      if (soon >= T.wellRows && d.since > 0 && (d.since >= 2 / well || Math.random() < p)) { d.q.push(piece('D')); d.since = 0; continue; }
      const s = soon < T.shaleRows ? Math.min(T.earlyShale, shale) : shale;
      d.q.push(piece(!run('S') && Math.random() < s ? 'S' : 'F', mix)); d.since++;
    }
  }
  // A well whose target has gone (for example after a big drain) waits behind the next other piece.
  function take(g, d) {
    deal(g, d);
    const i = wellReady(g) && d.last !== 'D' ? 0 : d.q.findIndex(p => p.t[0] !== 'D');
    const p = d.q.splice(i, 1)[0]; d.last = p.t[0]; deal(g, d); return p;
  }
  // The block a piece turns around: the second of three or four in a line, otherwise the first one (the corner of the L).
  const pivot = s => (s.length > 2 && s.every(p => p[1] === s[0][1]) ? 1 : 0);
  // Quarter turn clockwise on screen (y points down); block k does not move.
  const spin = (s, k) => s.map(([x, y]) => [s[k][0] - (y - s[k][1]), s[k][1] + (x - s[k][0])]);
  function turn(s) { const r = s.map(([x, y]) => [-y, x]), mx = Math.min(...r.map(p => p[0])), my = Math.min(...r.map(p => p[1])); return r.map(([x, y]) => [x - mx, y - my]); }
  return { T, SCENARIOS, counts, board, LEVELS, share, cell, empty, at, fluid, hc, open, linked, settle, mark, plan, planInjector, forecast, resolve, flow, encroach, producing, active, jobs, rows, wellReady, deal, take, turn, pivot, spin, newFault, drops, faultMoves, slip };
})();
if (typeof module !== 'undefined') module.exports = Rules;
