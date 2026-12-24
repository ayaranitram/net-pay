// Net Pay. Copyright (c) 2026 Martin Carlos Araya. All rights reserved. See LICENSE.txt.
// Draws a grid and plays the events from Rules.resolve as animations. Used by the game and the how-to scenes.
const COL = { G: '#e9573f', O: '#3f9d58', W: '#3a80d2', S: '#8b8088', D: '#ffcf33', I: '#62d2ff' }; // I: a well used as an injector
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const ease = t => (t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

class Field {
  constructor(canvas, w, h, on = () => {}) {
    Object.assign(this, { canvas, w, h, on, c: canvas.getContext('2d'), g: Rules.empty(w, h), tw: [], parts: [], texts: [], string: null, glow: null, paused: false, shake: 0, time: 0, faultPlan: null, scar: null, epoch: 0, extra: null });
  }
  load(rows) { this.epoch++; this.tw = []; this.parts = []; this.texts = []; this.string = this.glow = this.faultPlan = this.scar = null; this.g = rows.map(r => [...r].map(t => (t === '.' ? null : Rules.cell(t)))); Rules.mark(this.g); this.g.flat().forEach(c => { if (c && c.sealed) { c.counted = true; c.fuse = 0; } }); }
  size(s) {
    const d = Math.min(3, devicePixelRatio || 1); this.s = s; this.canvas.width = this.w * s * d; this.canvas.height = this.h * s * d;
    this.canvas.style.width = this.w * s + 'px'; this.canvas.style.height = this.h * s + 'px'; this.d = d; this.tiles = {};
  }
  tween(ms, fn, still) { if (calm.matches && !still) ms = Math.min(ms, 60); const ep = this.epoch; return new Promise((res, rej) => this.tw.push({ t: 0, ms, fn, res: () => (ep === this.epoch ? res() : rej(0)) })); }

  // ---- event animations ----
  run(well) { return this.play(Rules.resolve(this.g, well)); } // a piece has landed
  slip(f) { return this.play(Rules.slip(this.g, f)); }          // a fault moves
  flow() { return this.play(Rules.flow(this.g)); }              // producing wells drain their next blocks
  async play(steps) {
    const ep = this.epoch;
    for (const e of steps) {
      this.on(e); await this.show(e);
      if (ep !== this.epoch) throw 0;
    }
  }
  async show(e) {
    const s = this.s;
    if (e.k === 'settle') {
      const far = Math.max(...e.moves.map(m => m.to - m.y));
      e.moves.forEach(m => { m.c.oy = m.y - m.to; });
      await this.tween(90 + 45 * far, t => e.moves.forEach(m => { m.c.oy = (m.y - m.to) * (1 - t * t); }));
      e.moves.forEach(m => { m.c.oy = 0; });
      if (far > 1) this.shake = 3;
    }
    if (e.k === 'spud') this.say(`−$${-e.npv}M`, e.x, e.y - 2.3, '#ffb4a5');
    if (e.k === 'stack' || e.k === 'rig' || e.k === 'boost') { this.dust(e.x, e.y + 1, COL.D, 8); await this.tween(220, () => {}); }
    if (e.k === 'buried') { this.say('Rig lost', e.x, e.y, '#ffb4a5'); this.dust(e.x, e.y, COL.D, 14); const c = this.g[e.y][e.x]; await this.tween(280, t => { c.fade = 1 - t; }); }
    if (e.k === 'basement') { const r = this.g[e.y]; this.shake = 6; this.say('Basement compacts', (this.w - 1) / 2, e.y - 1, '#fff'); await this.tween(480, t => r.forEach(c => { c.squash = 1 - t; })); }
    if (e.k === 'done') { // the pool is empty: its shale cap collapses and the rig leaves unless more lies deeper
      if (e.caps.length) this.shake = 4; e.caps.forEach(q => this.dust(q.x, q.y, COL.S, 5)); const rig = this.g[e.y][e.x];
      await this.tween(280, t => { e.caps.forEach(q => { this.g[q.y][q.x].fade = 1 - t; }); if (!e.stay) rig.fade = 1 - t; });
    }
    if (e.k === 'drill') {
      const p = e.plan, st = this.string = { x: p.x, y0: p.y, y1: p.y + .5 };
      const deep = p.bottom - p.y;
      await this.tween(120 + deep * 85, t => { st.y1 = p.y + .5 + deep * t; p.cut.forEach(q => { if (q.y < st.y1) this.g[q.y][q.x].bore = 1; }); });
      if (p.kind === 'dry') { this.say('Dry hole', p.x, p.y - .4, '#ffb4a5'); this.dust(p.x, p.bottom, '#6d5a55', 12); await this.tween(420, t => p.cut.forEach(q => { this.g[q.y][q.x].fade = 1 - t; })); }
      else { if (p.inj) this.say(p.kind === 'idle' ? 'No effect' : 'Injector', p.x, p.y - .6, '#a9e4ff'); await this.tween(160, t => p.cut.forEach(q => { this.g[q.y][q.x].fade = 1 - t; })); }
      this.string = null;
    }
    if (e.k === 'flow') {
      const gap = Math.min(170, 600 / Math.max(...e.wells.map(w => w.cells.length))), span = Math.max(...e.wells.map(w => w.cells.length - 1)) * gap + 450, hit = new Set();
      e.wells.forEach(w => { if (w.cells.length) this.say(w.npv < 0 ? `−$${-w.npv}M` : `+$${w.npv}M`, w.x, w.y - 1.4, w.npv < 0 ? '#a9d0ff' : '#ffe27a'); });
      const lost = e.wells.reduce((n, w) => n + w.trapped, 0); if (lost) this.say(`${lost} gas trapped`, (this.w - 1) / 2, Math.min(...e.wells.map(w => w.y)) - 2.8, '#ffb4a5');
      e.inj.forEach(i => { for (let n = 0; n < 18; n++) { const q = i.to[n % i.to.length]; this.parts.push({ flow: 1, end: .72, x: i.x + .35 + Math.random() * .3, y: i.y + .8, tx: q.x + .2 + Math.random() * .6, ty: q.y + .5 + Math.random() * .4, up: 0, t: -n * .05, col: COL.W, r: .09 }); } });
      await this.tween(span, t => e.wells.forEach(w => w.cells.forEach((q, i) => {
        const k = Math.max(0, Math.min(1, (t * span - i * gap) / 450)); q.c.drain = k;
        if (k > 0 && !hit.has(q.c)) { hit.add(q.c); for (let n = 0; n < 5; n++) this.parts.push({ flow: 1, x: q.x + .2 + Math.random() * .6, y: q.y + .2 + Math.random() * .6, tx: w.x + .5, ty: Math.max(q.y, w.y + 1) + .5, up: w.y - 1, t: -n * .07, col: COL[q.c.t], r: .09 }); }
      })));
    }
    if (e.k === 'flood') { // the aquifer takes an oil block: water fills it from below
      e.cells.forEach(q => { q.c.drown = .01; }); await this.tween(420, t => e.cells.forEach(q => { q.c.drown = Math.max(.01, t); }));
    }
    if (e.k === 'rise') { // injected water comes in from below and lifts what is left above it
      await this.tween(320, t => { e.moves.forEach(m => { m.c.oy = (m.y - m.to) * (1 - ease(t)); }); e.water.forEach(c => { c.squash = t; }); });
      e.moves.forEach(m => { m.c.oy = 0; }); e.water.forEach(c => { c.squash = undefined; });
    }
    if (e.k === 'fault') { // one side slides along the fault; what leaves or enters does so below the board
      const f = e.fault, all = [...e.moves, ...e.rise, ...e.lost.map(q => ({ ...q, to: q.y + e.n }))]; this.scar = { x: f.x, t: 0 }; this.shake = 9;
      const set = k => all.forEach(q => { q.c.oy = f.up ? (q.y - q.to) * (1 - k) : (q.to - q.y) * k; }); set(0);
      for (let y = 0; y < this.h; y++) if (this.g[y][f.x] || this.g[y][f.x - 1]) this.dust(f.x - .5, y, '#e9d8c4', 3);
      await this.tween(260 + 260 * e.n, t => { this.shake = 6 * (1 - t); set(ease(t)); }); all.forEach(q => { q.c.oy = 0; });
    }
    if (e.k === 'slipped' && e.had) { this.say(e.broken ? 'Seal broken' : 'Seal holds', e.fault.x - .5, Math.max(1, this.g.findIndex(r => r.some(Boolean)) - 1), e.broken ? '#ffb4a5' : '#fff', true); await this.tween(350, () => {}); }
    if (e.k === 'leave') { const rig = this.g[e.y][e.x]; await this.tween(260, t => { rig.fade = 1 - t; }); }
    if (e.k === 'seal') {
      const cells = [...e.region].map(p => this.g[p.y][p.x]);
      e.moves.forEach(m => { m.c.ox = m.x - m.tx; m.c.oy = m.y - m.ty; });
      if (e.fresh) {
        this.glow = { region: e.region, t: 0 };
        if (e.fresh > 2) this.say(e.wall ? 'Field-wide seal' : e.perfect ? 'Perfect order' : 'Sealed', e.region.reduce((a, p) => a + p.x, 0) / e.region.length, Math.min(...e.region.map(p => p.y)) - 1.2, '#fff', e.wall);
      }
      await this.tween(e.fresh ? 480 : 160, t => { if (this.glow) this.glow.t = t; cells.forEach(c => { c.fuse = Math.min(c.fuse ?? 1, 1 - t); }); });
      if (e.moves.length) await this.tween(850, t => { const k = 1 - ease(t); e.moves.forEach(m => { m.c.ox = (m.x - m.tx) * k; m.c.oy = (m.y - m.ty) * k; }); });
      e.moves.forEach(m => { m.c.ox = m.c.oy = 0; }); this.glow = null;
    }
  }
  say(txt, x, y, col, big) { this.texts.push({ txt, x: x + .5, y: Math.max(.8, y + .5), col, t: 0, big }); }
  dust(x, y, col, n) { if (!calm.matches) for (let i = 0; i < n; i++) this.parts.push({ x: x + Math.random(), y: y + Math.random() * .4, vx: (Math.random() - .5) * 3, vy: -Math.random() * 3, t: 0, col, r: .07 }); }

  // ---- drawing ----
  tile(t, v) {
    const id = t + v; if (this.tiles[id]) return this.tiles[id];
    const s = this.s * this.d, o = document.createElement('canvas'); o.width = o.height = Math.ceil(s); const c = o.getContext('2d');
    let r = v * 7919 + t.charCodeAt(0); const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 5; i++) rnd();
    c.fillStyle = COL[t]; c.fillRect(0, 0, s, s);
    if (t === 'S') { // laminated shale
      for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#766b74' : '#9c9199'; c.beginPath(); const y = s * (i + .3) / 6; c.moveTo(0, y); c.quadraticCurveTo(s / 2, y + s * (rnd() - .5) * .12, s, y); c.lineTo(s, y + s * .07); c.lineTo(0, y + s * .07); c.fill(); }
    } else {
      // sand grains, with the pore fluid between them
      c.globalAlpha = .2; c.fillStyle = '#ffe9b8';
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.beginPath(); c.ellipse(s * (i + .5 + (rnd() - .5) * .25) / 4, s * (j + .5 + (rnd() - .5) * .25) / 4, s * .1, s * .085, rnd() * 3, 0, 7); c.fill(); }
      c.globalAlpha = .9; c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = s * .05; c.lineCap = 'round';
      if (t === 'G') for (const [x, y, q] of [[.34, .62, .11], [.62, .4, .08], [.66, .72, .055]]) { c.beginPath(); c.arc(s * x, s * y, s * q, 0, 7); c.stroke(); }
      if (t === 'O') { c.fillStyle = '#10331c'; c.beginPath(); c.moveTo(s * .5, s * .22); c.bezierCurveTo(s * .82, s * .6, s * .72, s * .8, s * .5, s * .8); c.bezierCurveTo(s * .28, s * .8, s * .18, s * .6, s * .5, s * .22); c.fill(); c.strokeStyle = '#d8ffe0'; c.lineWidth = s * .035; c.beginPath(); c.arc(s * .5, s * .62, s * .1, 1.8, 3.1); c.stroke(); }
      if (t === 'W') for (const y of [.4, .62]) { c.beginPath(); c.moveTo(s * .22, s * y); c.quadraticCurveTo(s * .36, s * (y - .14), s * .5, s * y); c.quadraticCurveTo(s * .64, s * (y + .14), s * .78, s * y); c.stroke(); }
    }
    return (this.tiles[id] = o);
  }
  faultLine(x, a) {
    const c = this.c, X = x * this.s, H = this.h * this.s; c.save(); c.globalAlpha = a; c.lineCap = 'round';
    for (const [col, w] of [['#1a1015', 6], ['#ffffff', 2.5]]) { c.strokeStyle = col; c.lineWidth = w; c.setLineDash([this.s * .45, this.s * .28]); c.beginPath(); c.moveTo(X, 0); c.lineTo(X, H); c.stroke(); } c.restore();
  }
  warn(f) { // announced fault: which side will move, which way, how far and when
    const c = this.c, s = this.s, m = Rules.faultMoves(this.g, f), sg = f.side === 'L' ? -1 : 1; c.save();
    c.fillStyle = `rgba(20,10,16,${.45 + .15 * Math.sin(this.time / 250)})`; m.lost.forEach(q => c.fillRect(q.x * s, q.y * s, s, s)); // blocks that will drop out of the board
    this.faultLine(f.x, .95);
    const arrow = (x, y, up, big) => { const k = s * (big ? .34 : .2), d = up ? -1 : 1; c.beginPath(); c.moveTo(x - k * .35, y - d * k * 1.3); c.lineTo(x + k * .35, y - d * k * 1.3); c.lineTo(x + k * .35, y); c.lineTo(x + k, y); c.lineTo(x, y + d * k * 1.3); c.lineTo(x - k, y); c.lineTo(x - k * .35, y); c.closePath(); c.fillStyle = '#fff'; c.strokeStyle = '#1a1015'; c.lineWidth = 3; c.stroke(); c.fill(); };
    const y = s * (this.h > 10 ? 5.2 : 1); for (let i = 0; i < m.n; i++) arrow((f.x + sg * .6) * s, y + (i - (m.n - 1) / 2) * s * .95, f.up, true);
    if (!f.left) { c.restore(); return; } // how-to scenes need no countdown
    const txt = `Fault in ${f.left}`, F = Math.max(13, s * .5); c.font = `700 ${F}px "Barlow Condensed", "Arial Narrow", sans-serif`; c.textAlign = 'center';
    const w = c.measureText(txt).width + F * .8, X = Math.max(w / 2 + 2, Math.min(this.w * s - w / 2 - 2, f.x * s)), Y = y - s * (this.h > 10 ? 1.9 : .75);
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(X - w / 2, Y - F * .75, w, F * 1.4, F * .3); c.fill(); c.fillStyle = '#3a1d24'; c.fillText(txt, X, Y + F * .3); c.restore();
  }
  derrick(x, y, lvl, inj) { // drill rig; grows with each stacked well
    const c = this.c, s = this.s, top = y - (lvl - 1) * .28 * s; c.save();
    c.fillStyle = inj ? '#143d54' : '#4a3a12'; c.fillRect(x + s * .08, y + s * .84, s * .84, s * .16);
    c.strokeStyle = inj ? COL.I : COL.D; c.lineWidth = Math.max(1.5, s * .075); c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x + s * .16, y + s * .86); c.lineTo(x + s * .4, top + s * .12); c.lineTo(x + s * .6, top + s * .12); c.lineTo(x + s * .84, y + s * .86); c.stroke();
    c.lineWidth = Math.max(1, s * .045); c.beginPath();
    const H = y + s * .86 - top - s * .12, n = 2 + lvl; let L = 1;
    for (let i = 0; i <= n; i++) { const f = i / n, yy = y + s * .86 - H * f, half = s * (.34 - .24 * f); c[i ? 'lineTo' : 'moveTo'](x + s / 2 + L * half, yy); L = -L; } c.stroke();
    c.fillStyle = '#fff'; c.fillRect(x + s * .36, top + s * .05, s * .28, s * .1);
    if (lvl > 1) for (let i = 0; i < lvl; i++) { c.fillStyle = '#e4002b'; c.beginPath(); c.arc(x + s * (.5 + (i - (lvl - 1) / 2) * .24), y + s * .92, s * .075, 0, 7); c.fill(); }
    { // arrow: down for an injector, up for a producer
      if (!inj) { c.translate(0, 2 * y + s * 1.14); c.scale(1, -1); }
      const m = x + s / 2; c.beginPath(); c.moveTo(m - s * .1, y + s * .3); c.lineTo(m + s * .1, y + s * .3); c.lineTo(m + s * .1, y + s * .54); c.lineTo(m + s * .24, y + s * .54); c.lineTo(m, y + s * .84); c.lineTo(m - s * .24, y + s * .54); c.lineTo(m - s * .1, y + s * .54); c.closePath();
      c.strokeStyle = '#1a1015'; c.lineWidth = Math.max(2, s * .1); c.stroke(); c.fillStyle = '#fff'; c.fill();
    }
    c.restore();
  }
  block(c, x, y, v) {
    const k = this.c, s = this.s, a = c.fade ?? 1; if (a <= 0) return; k.save(); k.globalAlpha *= a;
    if (c.t === 'D') this.derrick(x, y, c.lvl, c.inj);
    else {
      if (c.squash !== undefined) { k.translate(0, y + s); k.scale(1, c.squash); k.translate(0, -y - s); }
      if (c.drain) { // emptied sand stays behind for a moment as the fluid level falls
        k.fillStyle = '#4b3a36'; k.globalAlpha = (1 - c.drain) * .9; k.fillRect(x, y, s, s); k.globalAlpha = 1;
        const cut = s * c.drain; k.beginPath(); k.rect(x, y + cut, s, s - cut); k.clip();
      }
      k.drawImage(this.tile(c.t, v), x, y, s + .5, s + .5);
      if (c.drown) { k.save(); k.beginPath(); k.rect(x, y + s * (1 - c.drown), s + .5, s * c.drown + .5); k.clip(); k.drawImage(this.tile('W', v), x, y, s + .5, s + .5); k.restore(); }
      if (c.bore) { k.fillStyle = '#1a1015'; k.fillRect(x + s * .38, y, s * .24, s); }
    }
    k.restore();
  }
  barrier(x0, y0, x1, y1, a) { // tight cemented contact between unlike fluids
    const c = this.c, s = this.s; c.save(); c.globalAlpha = a; c.lineCap = 'round';
    c.strokeStyle = '#1a1015'; c.lineWidth = s * .2; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    c.strokeStyle = '#f7ead2'; c.lineWidth = s * .075; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.restore();
  }
  frame(dt) {
    if (!this.s) return; const { c, s, g, w, h } = this;
    if (!this.paused) {
      if (this.rush) dt *= 4; // the player is waiting to land a piece
      this.time += dt;
      for (const t of [...this.tw]) { t.t += dt; t.fn(Math.min(1, t.t / t.ms)); if (t.t >= t.ms) { this.tw.splice(this.tw.indexOf(t), 1); t.res(); } }
      const q = dt / 1000;
      this.parts = this.parts.filter(p => { p.t += q * (p.flow ? 1.5 : 1.6); if (!p.flow) { p.x += p.vx * q; p.y += p.vy * q; p.vy += 9 * q; } return p.t < (p.end ?? (p.flow ? 1.6 : 1)); });
      this.texts = this.texts.filter(t => (t.t += q / 1.7) < 1); this.shake *= .85;
      for (const r of g) for (const k of r) {
        if (!k) continue;
        if (!k.sealed && k.fuse < 1) k.fuse = Math.min(1, k.fuse + q * 3);
        // a pool that is resealed without a seal event still loses its barriers
        if (k.sealed && !this.glow && k.fuse !== 0) k.fuse = Math.max(0, (k.fuse ?? 1) - q * 3);
      }
    }
    c.setTransform(this.d, 0, 0, this.d, 0, 0); c.clearRect(0, 0, w * s, h * s);
    c.fillStyle = '#20141b'; c.fillRect(0, 0, w * s, h * s);
    c.fillStyle = '#ffffff0a'; for (let x = 1; x < w; x += 2) c.fillRect(x * s, 0, s, h * s);
    c.save(); if (this.shake > .3 && !calm.matches) c.translate((Math.random() - .5) * this.shake, (Math.random() - .5) * this.shake);
    const moving = k => k.ox || Math.abs(k.oy || 0) > .02;
    const V = (x, y) => (x * 5 + y * 3) % 4;
    // still blocks first, then moving ones on top
    for (const pass of [0, 1]) g.forEach((r, y) => r.forEach((k, x) => { if (k && !!moving(k) === !!pass) this.block(k, (x + (k.ox || 0)) * s, (y + (k.oy || 0)) * s, V(x, y)); }));
    // contacts
    g.forEach((r, y) => r.forEach((a, x) => {
      if (!Rules.fluid(a) || moving(a) || a.drain) return;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const b = Rules.at(g, x + dx, y + dy); if (!Rules.fluid(b) || moving(b) || b.drain || a.t === b.t) continue;
        const l = dx ? [(x + 1) * s, y * s + s * .06, (x + 1) * s, (y + 1) * s - s * .06] : [x * s + s * .06, (y + 1) * s, (x + 1) * s - s * .06, (y + 1) * s];
        if (Rules.open(a, b, !!dy)) { c.strokeStyle = '#ffffffb0'; c.lineWidth = 1.5; c.setLineDash([s * .1, s * .1]); c.beginPath(); c.moveTo(l[0], l[1]); c.lineTo(l[2], l[3]); c.stroke(); c.setLineDash([]); }
        else { const f = Math.min(a.fuse ?? 1, b.fuse ?? 1); if (f > .02) this.barrier(...l, f); }
      }
    }));
    if (this.glow) { // light sweeps along the new seal
      const G = this.glow, x0 = Math.min(...G.region.map(p => p.x)), x1 = Math.max(...G.region.map(p => p.x)), at = x0 - 1 + (x1 - x0 + 3) * G.t;
      for (const p of G.region) { const u = Rules.at(g, p.x, p.y - 1); if (u && u.t === 'S') { c.globalAlpha = Math.max(.15, 1 - Math.abs(p.x - at) / 2); c.fillStyle = '#fff'; c.fillRect(p.x * s, (p.y - 1) * s, s, s); } } c.globalAlpha = 1;
    }
    // blocks a well is producing carry a yellow dot; the well shows how many are left
    const left = {};
    g.forEach((r, y) => r.forEach((k, x) => { if (!k || !k.by) return; k.by.forEach(i => { left[i] = (left[i] || 0) + 1; }); if (k.drain) return; c.fillStyle = '#1a1015'; c.beginPath(); c.arc((x + (k.ox || 0) + .82) * s, (y + (k.oy || 0) + .18) * s, s * .13, 0, 7); c.fill(); c.fillStyle = COL.D; c.beginPath(); c.arc((x + (k.ox || 0) + .82) * s, (y + (k.oy || 0) + .18) * s, s * .085, 0, 7); c.fill(); }));
    if (this.scar) { this.scar.t += this.paused ? 0 : dt / 5000; if (this.scar.t >= 1) this.scar = null; else this.faultLine(this.scar.x, 1 - this.scar.t); }
    if (this.faultPlan) this.warn(this.faultPlan);
    if (this.extra) this.extra(c, s, V);
    g.forEach((r, y) => r.forEach((k, x) => {
      if (!k || k.t !== 'D' || !left[k.id]) return; const X = (x + .5) * s, Y = Math.max(.3, y + (k.oy || 0) - .22 - (k.lvl - 1) * .28) * s; // above the rig
      c.font = `700 ${Math.max(12, s * .5)}px "Barlow Condensed", "Arial Narrow", sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round'; c.strokeStyle = '#1a1015'; c.lineWidth = 5; c.strokeText(left[k.id], X, Y + s * .16); c.fillStyle = '#fff'; c.fillText(left[k.id], X, Y + s * .16);
    }));
    if (this.string) {
      const t = this.string, x = (t.x + .5) * s; c.fillStyle = '#1a1015'; c.fillRect(x - s * .13, (t.y0 + .8) * s, s * .26, (t.y1 - t.y0 - .8) * s);
      c.fillStyle = '#e8e2d8'; c.fillRect(x - s * .06, (t.y0 + .8) * s, s * .12, Math.max(0, t.y1 - t.y0 - .8) * s);
      const b = t.y1 * s; c.fillStyle = COL.D; c.beginPath(); c.moveTo(x - s * .17, b); c.lineTo(x + s * .17, b); c.lineTo(x, b + s * .26); c.fill();
    }
    for (const p of this.parts) {
      if (p.t < 0) continue; let { x, y } = p; c.globalAlpha = p.flow ? 1 : 1 - p.t;
      if (p.flow) { if (p.t < .7) { const k = ease(p.t / .7); x += (p.tx - x) * k; y += (p.ty - y) * k; } else { x = p.tx; y = p.ty + (p.up - p.ty) * (p.t - .7) / .9; } }
      c.fillStyle = p.flow ? '#fff' : p.col; c.beginPath(); c.arc(x * s, y * s, p.r * s * 1.35, 0, 7); c.fill(); if (p.flow) { c.fillStyle = p.col; c.beginPath(); c.arc(x * s, y * s, p.r * s, 0, 7); c.fill(); }
    }
    c.globalAlpha = 1; c.restore();
    c.textAlign = 'center'; c.lineJoin = 'round';
    for (const t of this.texts) {
      let f = Math.max(15, s * (t.big ? .95 : .66)); c.font = `700 ${f}px "Barlow Condensed", "Arial Narrow", sans-serif`;
      const tw = c.measureText(t.txt).width; if (tw > w * s - 12) { f *= (w * s - 12) / tw; c.font = `700 ${f}px "Barlow Condensed", "Arial Narrow", sans-serif`; }
      const half = Math.min(tw, w * s - 12) / 2 + 5, x = Math.max(half, Math.min(w * s - half, t.x * s));
      c.globalAlpha = Math.min(1, (1 - t.t) * 2.5); c.strokeStyle = '#1a1015'; c.lineWidth = 6; const y = t.y * s - (calm.matches ? 0 : t.t * s * .9) + f * .3; c.strokeText(t.txt, x, y); c.fillStyle = t.col; c.fillText(t.txt, x, y);
    }
    c.globalAlpha = 1;
  }
}
