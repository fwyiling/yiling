// Offline Invasion: the pilot's own decisions (InvCore, cut out of the client)
// against the game's real ship and alien numbers and flight rules.
//   node sim.js [runs] [seconds] [v]
// Measured in the recording of 2026-12-23 22:14: the Fortress aims where you
// will be (0.03 rad off, its own speed in the shot), a rock takes about
// 5 x radius^2 x speed, and wave 4 is size 40 rocks falling at 42 a second,
// about one a second.
// The waves, splits, spawners and drops are waves.js (from the wiki); the
// flying is the game's own physics. Still unknown, so different in every match
// and never tuned to one value (V below): how aliens pick their heading (here:
// at you, some matches with a detour up close), how well they aim, what a rock
// takes to break, how often weapons drop.
const fs = require('fs'), D = require(__dirname + '/ships.json'), W0 = process.env.CLIENT || __dirname + '/../../clients/studio-client.user.js';
// (a gem taken stays in sight until the server's word on it: about a ping)
const GLAG = +(process.env.GEMLAG || 8);
const src = fs.readFileSync(process.env.CORE || W0, 'utf8');
const C = new Function(src.slice(src.indexOf('/*{INVCORE*/'), src.indexOf('/*}INVCORE*/')) + 'return InvCore')();
if (process.env.P) Object.assign(C.TU, JSON.parse(process.env.P));      // e.g. P='{"low":.3}'
const HALF = 150, hy = (x, y) => Math.sqrt(x * x + y * y), PI = Math.PI, LAG = 5;              // (5 ticks: ~80 ms round trip)
const wr = d => ((d + HALF) % (2 * HALF) + 2 * HALF) % (2 * HALF) - HALF;
const at = (v, l) => Array.isArray(v) ? v[Math.min(l, v.length - 1)] : v;
const mix = (r, l, L) => Array.isArray(r) ? r[0] + (r[1] - r[0]) * Math.min(l, L) / L : r;
const Q = require('./waves.js');
function rng(s) { return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// (WAVE=<n> starts there, SHIP=<code> in that ship)
// (HALF: the modding docs' map_size for Invasion is 30)
// (o: { wave, ship, lvl }: only that wave, from that ship, until its aliens are dead)
function run(seed, secs, verbose, o) {
  const R = rng(seed), B = C.create(), st = { deaths: 0, kills: 0, rocks: 0, dmg: 0, wave: 0, cpu: 0, n: 0, by: {}, ups: [], states: {}, shots: 0, hits: 0, done: false };
  const GOAL = +process.env.GOAL || (C.onPath ? 704 : 604);
  let code = o && o.ship || +process.env.SHIP || 101, lvl = o && o.lvl ? o.lvl.slice() : [0, 0, 0, 0, 0, 0, 0, 0], sp, me, out, bolts = [], mine = [], aliens = [], rocks = [], gems = [], taken = [], id = 1, q = [], waveAt = 0, fall = null, queue = [], lives = 4;
  function spec() {
    const T = D.ships[code], s = T.specs, L = T.level, l = i => lvl[i];
    const guns = T.lasers.map(g => ({ ...g, d: mix(g.damage, l(4), L), S: mix(g.speed, l(5), L), next: 0 })).sort((a, b) => b.d * b.number - a.d * a.number);
    sp = { T, L, top: .004 * mix(s.ship.speed, l(6), L), inr: Math.exp(Math.log(.5) / (3000 / mix(s.ship.acceleration, l(7), L))), turn: .15 * mix(s.ship.rotation, l(7), L) / 100, shield: mix(s.shield.capacity, l(0), L), sreg: mix(s.shield.reload, l(1), L), gen: mix(s.generator.capacity, l(2), L), greg: mix(s.generator.reload, l(3), L), cap: L * L * 20, guns };
  }
  spec();
  // (the guesses vary from match to match, so nothing is tuned to one of them)
  const V = { acc: .15 + R() * .3, lead: R(), hold: 18 + R() * 25, rock: 2.2 + R() * .9, see: 50 + R() * 10, drop: .7 + R() * .8, num: .85 + R() * .3, orbit: R() < .25, dash: 30 + R() * 40, ram: 12 + R() * 18 };
  // (secondaries: what drops and how often, who homes, who a blast hurts: guesses too)
  Object.assign(V, { box: process.env.NOBOX ? 0 : .08 + R() * .15, home: true, self: R() < .5 }); let bar = [], boxes = [], shells = [];
  const AMMO = { 40: 1, 41: 1, 42: 1, 10: 4, 11: 2, 12: 1, 20: 8, 21: 4, 90: 2, 91: 2 }, RATE = { 10: .5, 11: .2, 12: 1, 20: 4, 21: 1, 90: 1, 91: 1 }, INR = { 10: 250, 11: 200, 12: 20 };
  function spawn(full) { me = { x: (R() - .5) * 60, y: (R() - .5) * 60, vx: 0, vy: 0, r: 0, fric: 1, stun: 0, shield: sp.shield, gen: sp.gen, gems: o && o.gems && !st.deaths ? o.gems : 0, top: sp.top, inr: sp.inr, turn: sp.turn, safe: 180 }; }
  spawn();
  const pick = l => l[R() * l.length | 0];
  // (rocks break in two until small; at most 6 gems a break, none before wave 1)
  const rock = (o) => { const r = { id: id++, x: (R() - .5) * 2 * HALF, y: (R() - .5) * 2 * HALF, vx: (R() - .5) * .12, vy: (R() - .5) * .12, rad: 2 + R() * 2.4, hp: 0, g: 0, ...o }; r.hp = r.rad * r.rad * V.rock; rocks.push(r); };
  // (o.pile: a boss has just died 20 away and dropped so much)
  let pile = o && o.pile;
  const alien = (c, l, x, y, kid, splits) => { const A = D.aliens[c], hp = at(A.shield, l); aliens.push({ id: id++, code: c, lv: l, x: wr(x), y: wr(y), vx: 0, vy: 0, r: R() * 6.28, hp, max: hp, rad: A.rad * at(A.scale, l), next: t + 60, orb: R() < .5 ? 1 : -1, dash: 0, kid, split: !kid || splits, send: t + 60 * 5, g: kid ? 0 : Math.max(5, hp / 4) }); };
  const drop = (x, y, c) => { boxes.push({ x: wr(x), y: wr(y), code: c, t }); };
  const gem = (x, y, v, rk) => { if (v > 40) { for (; v > 0; v -= 6) { const a = R() * 6.28, d = 25 + R() * 25; gems.push({ x: wr(x + Math.cos(a) * d), y: wr(y + Math.sin(a) * d), v: Math.min(6, v), t }); } return; } for (; v > 0; v -= 6) gems.push({ rock: rk, x: wr(x + (R() - .5) * 8), y: wr(y + (R() - .5) * 8), v: Math.min(6, v), t }); };
  function begin(n) {
    st.wave = n; waveAt = t; if (NS > 1 && P[NS - 1]) { let w = 0; P.forEach(z => { let d = 1e9; P.forEach(y => { if (y !== z) d = Math.min(d, hy(wr(y.me.x - z.me.x), wr(y.me.y - z.me.y))); }); w += d; }); (st.meet = st.meet || {})[n] = w / NS | 0; } const w = Q.W[n - 1]; queue = [];
    w.at.forEach(([a, over, l]) => l.forEach(([c, lv, k]) => { k = k > 2 && n > 1 && n !== 8 ? Math.round(k * V.num) : k; for (let i = 0; i < k; i++) queue.push({ t: t + 60 * (a + over * i / k), c, lv }); }));
    const ag = queue.reduce((p, q) => p + Math.max(5, at(D.aliens[q.c].shield, q.lv) / 4), 0), rg = Math.max(60, w.gems - ag) / w.rocks * .6;
    if (w.shower) { fall = { n: Math.round(w.rocks * .55), v: .7 * w.shower ** .5, at: t + 240, g: rg }; } else for (let i = 0; i < w.rocks; i++) { const a = R() * 6.28, d = 15 + R() * 50; rock({ g: rg, ...(w.star ? { x: Math.cos(a) * d, y: Math.sin(a) * d } : {}), }); }
    if (verbose) console.log('  wave', n, 'at', (t / 60).toFixed(0) + 's', D.ships[code].name, 'gems', me.gems | 0, 'bar', bar.map(b => b.code + 'x' + b.ammo).join(' '));
  }
  // (o.team or TEAM=3: so many ships, each with its own pilot, sharing what
  // window.__synSquad shares. One ship's state is loaded into the names above at a time)
  const NS = Math.max(1, o && o.team || +process.env.TEAM || 1), P = []; let cur = 0, B1 = B;
  const save = () => { P[cur] = { B: B1, code, lvl, sp, me, q, out, bar, taken, lives, buyAt: st.buyAt, uAt: st.uAt, dAt: st.dAt }; };
  const load = k => { cur = k; const z = P[k]; B1 = z.B; code = z.code; lvl = z.lvl; sp = z.sp; me = z.me; q = z.q; out = z.out; bar = z.bar; taken = z.taken; lives = z.lives; st.buyAt = z.buyAt; st.uAt = z.uAt; st.dAt = z.dAt; };
  const each = f => { if (NS === 1) return f(); for (let k = 0; k < NS; k++) { load(k); f(); save(); } };
  const mates = () => { const L = []; for (let k = 0; k < NS; k++) if (k !== cur) { const z = P[k], I = z.B; L.push({ x: z.me.x, y: z.me.y, vx: z.me.vx, vy: z.me.vy, target: I.target != null ? I.target : null, goal: I.goal || null, away: !!I.away, full: z.me.gems >= z.sp.cap, slots: z.bar.length < z.sp.L, hp: z.me.shield / z.sp.shield }); } return L; };
  let t = 0; for (let i = 0; i < 20; i++) rock();
  const kill = why => { st.deaths++; if (st.dAt > t - 90) st.right = (st.right || 0) + 1; st.by[why] = (st.by[why] || 0) + 1; if (st.ws && st.ws[st.wave]) st.ws[st.wave].d++; (st.log = st.log || []).push(`w${st.wave}+${((t - waveAt) / 60) | 0}s ${D.ships[code].name} ${why} (${aliens.filter(a => hy(wr(a.x - me.x), wr(a.y - me.y)) < 60).length} near of ${aliens.length}, ${rocks.length} rocks, last ${out.state})`); if (verbose) console.log('  dead', (t / 60).toFixed(0) + 's', D.ships[code].name, 'wave', st.wave, why); if (--lives <= 0) st.over = true; bar = []; code = Math.max(101, D.ships[code].level > 1 ? code : 101); spec(); spawn(); q = []; B1.away = false; };
  // (recorded, two matches: 98% of the gems a hit takes lie about at once, in
  // lumps of ~5, thrown off at 6-10 a second and slowing; they can be had again after 1 s, for 10 s)
  const spill = v => { if (process.env.NOSPILL) return; for (; v >= .5;) { const n = Math.min(v, 1 + R() * 9), a = R() * 6.28, S = 6 + R() * 5; gems.push({ x: me.x, y: me.y, x0: me.x, y0: me.y, vx: Math.cos(a) * S, vy: Math.sin(a) * S, v: n, t, own: 1 }); v -= n; } };
  const hurt = (d, why) => { if (me.safe > 0) return; st.dmg += d; (st.dmgBy = st.dmgBy || {})[why] = (st.dmgBy[why] || 0) + d | 0; me.shield -= d; if (me.shield < 0) { const g0 = me.gems; me.gems += me.shield; st.glost = (st.glost || 0) + Math.min(g0, -me.shield); spill(Math.min(g0, -me.shield)); me.shield = 0; if (me.gems < 0) { me.gems = 0; kill(why); } } };
  let got = 0; out = { aim: 0, up: false, fire: false };
  save(); for (let k = 1; k < NS; k++) { code = o && o.ship || +process.env.SHIP || 101; lvl = o && o.lvl ? o.lvl.slice() : [0, 0, 0, 0, 0, 0, 0, 0]; bar = []; taken = []; q = []; B1 = C.create(); out = { aim: 0, up: false, fire: false }; spec(); spawn(); if (o) { const w = process.env.NEAR ? 15 : HALF, a = R() - .5, b = R() - .5; me.x = wr((process.env.NEAR ? P[0].me.x : 0) + a * 2 * w); me.y = wr((process.env.NEAR ? P[0].me.y : 0) + b * 2 * w); } cur = k; save(); } load(0);
  for (; t < secs * 60 && !st.over && !st.done; t++) {
    // waves: 2 minutes of rocks, then each once the last one's aliens and rocks are gone
    if (!st.wave) { if (o || process.env.WAVE) { rocks = []; begin(o ? o.wave : +process.env.WAVE); } else { if (rocks.length < 10) rock(); if (t >= 7200) { rocks = []; begin(1); } } }
    else if (o && o.clean && st.wave && !queue.length && !fall && !aliens.length && rocks.length < 15) { st.done = true; break; }
    else if (!queue.length && !fall && !aliens.length && rocks.length < 15) { if (st.wave >= 10) { st.done = true; break; } st.clears = (st.clears || 0) + 1; st['t' + (st.wave + 1)] = t / 60; begin(st.wave + 1); }
    // (o.after: from one wave into the next, and so many seconds of that)
    if (o && o.after && st.wave > o.wave) { if (!st.at0) st.at0 = { t, d: st.deaths, k: st.kills, g: got, l: st.glost || 0, b: st.back || 0 }; if (t - st.at0.t > o.after * 60) break; }
    if (o && !o.clean && !o.on && st.wave && !queue.length && !fall && !aliens.length) { st.done = true; break; }
    if (fall && t >= fall.at) { fall.at = t + 50 + R() * 20; rock({ rad: 4, g: fall.g, x: (R() - .5) * 2 * HALF, y: me.y + 95, vx: (R() - .5) * .2, vy: -fall.v }); if (--fall.n <= 0) fall = null; }
    if (NS > 1) load(t % NS);
    queue = queue.filter(z => { if (z.t > t) return true; const a = R() * 6.28, d = 70 + R() * 60; alien(z.c, z.lv, me.x + Math.cos(a) * d, me.y + Math.sin(a) * d); return false; });
    if (NS > 1 && t % 30 === 0 && aliens.length) P.forEach((z, k) => { let d = 1e9; P.forEach((y, i) => { if (i !== k) d = Math.min(d, hy(wr(y.me.x - z.me.x), wr(y.me.y - z.me.y))); }); st.mn = (st.mn || 0) + 1; if (d < 45) st.mt = (st.mt || 0) + 1; });
    // the pilot, 20 times a second, on what a client would see
    each(() => {
    if (t % 3 === 0) {
      const see = o => Math.abs(wr(o.x - me.x)) < 75 && Math.abs(wr(o.y - me.y)) < 60, seeA = o => Math.abs(wr(o.x - me.x)) < 100 && Math.abs(wr(o.y - me.y)) < 75, g = sp.guns[0], t0 = process.hrtime.bigint();
      const p = { ...me }; for (let i = 0; i < LAG; i++) { const z = q[i] || out; C.phys(p, z.aim, z.up, z.glide); }
      const fwd = o => ({ ...o, x: wr(o.x + o.vx * LAG), y: wr(o.y + o.vy * LAG) });
      out = C.tick(B1, { mates: NS > 1 ? mates() : [], now: t / 60 * 1000 + 1, rcs: process.env.RCS !== '0', grow: code !== GOAL, half: HALF, me: { ...p, rad: sp.T.radius, shieldMax: sp.shield, genMax: sp.gen, regen: sp.greg, gemCap: sp.cap, tier: sp.L }, gun: { S: g.S, k: 1, cost: g.d * g.number },
        aliens: aliens.filter(seeA).map(a => ({ ...fwd(a), tr: a.to == null ? a.r : a.to, dash: a.dash > 0, dv: .004 * at(D.aliens[a.code].laser_speed, a.lv), sv: .004 * at(D.aliens[a.code].speed, a.lv), inr: Math.exp(Math.log(.5) * at(D.aliens[a.code].accel, a.lv) / 3000) })), rocks: rocks.filter(see).map(fwd), gems: gems.concat(taken = taken.filter(g => t - g.gone < GLAG)).filter(see).map(x => ({ x: x.x, y: x.y, v: x.v, age: (t - x.t) / 60 })), picks: boxes.filter(see).map(x => ({ x: x.x, y: x.y, code: x.code, age: (t - x.t) / 60 })), weapons: bar.map(w => ({ code: w.code, ammo: w.ammo, ready: t >= w.next && !(w.code >= 40 && w.code < 50) })),
        wave: st.wave, left: aliens.length, rocksLeft: rocks.length, bolts: bolts.map(b => ({ x: b.x0, y: b.y0, a: b.a, S: b.S, vx: b.vx, vy: b.vy, age: b.age + LAG / 60, dmg: b.d, r: b.r })), far: aliens.map(a => ({ x: a.x, y: a.y })).concat(rocks.map(r => ({ x: r.x, y: r.y, rock: true }))) });
      st.cpu += Number(process.hrtime.bigint() - t0) / 1e6; st.n++; st.states[out.state] = (st.states[out.state] || 0) + 1; { const w = st.ws = st.ws || {}, q2 = w[st.wave] = w[st.wave] || { s: 0, d: 0, st: {} }; q2.s += .05; q2.st[out.state] = (q2.st[out.state] || 0) + .05; }
      if (process.env.TRACE && t % 30 === 0) { const b = aliens.filter(a => a.max >= 1000)[0]; console.log((t / 60).toFixed(1), out.state, 'sh', me.shield | 0, 'g', me.gems | 0, 'e', me.gen | 0, 'v', (60 * hy(me.vx, me.vy)).toFixed(0), 'lv', lvl.join(''), b ? 'big ' + hy(wr(b.x - me.x), wr(b.y - me.y)).toFixed(0) + ' hp ' + (b.hp | 0) : '', 'aliens', aliens.length, out.up ? 'up' : out.glide ? 'glide' : 'off', out.fire ? 'fire' : ''); }
      if (out.use && !process.env.NOUSE && !(st.uAt > t - 24)) {
        const w = bar[out.use.i], K = C.WP[w.code]; st.uAt = t; st.used = st.used || {}; st.used[K.n] = (st.used[K.n] || 0) + 1; w.next = t + 60 / RATE[w.code];
        if (w.code === 91) me.shield = Math.min(sp.shield, me.shield + 100); else if (w.code === 90) me.gen = Math.min(sp.gen, me.gen + 100); else shells.push({ x: me.x, y: me.y, vx: K.mine ? 0 : me.vx, vy: K.mine ? 0 : me.vy, r: me.r, tr: me.r, K, code: w.code, t });
        if (--w.ammo <= 0) bar.splice(out.use.i, 1);
      }
      if (out.doomed && me.safe <= 0 && !(st.dAt > t - 90)) { st.dAt = t; st.doom = (st.doom || 0) + 1; }
      // upgrades: the ship at full gems, stats once it's the last one
      const nx = code !== GOAL ? (C.onPath && !process.env.OLDPATH ? C.onPath : C.nextShip)(D.ships, code, GOAL) : null, by = C.spend ? C.spend(B1, { next: nx, gems: me.gems, cap: sp.cap, tier: sp.L, levels: lvl, wave: st.wave, risk: out.risk, doomed: out.doomed })
        : nx ? (me.gems >= sp.cap ? { ship: 1 } : null) : me.gems > 5 * sp.L + C.TU.res && C.nextStat(lvl, sp.L) != null ? { stat: C.nextStat(lvl, sp.L) } : null;
      if (by && t >= (st.buyAt || 0)) {
        st.buyAt = t + 72; const h = me.shield / sp.shield;
        if (by.ship) { code = nx; lvl = lvl.map(() => 0); me.gems = 0; spec(); me.shield = h * sp.shield; st.t = st.t || {}; st.t[sp.L - 1] = t / 60 | 0; st.ups.push(nx + '@' + (t / 60 | 0)); }
        else { lvl[by.stat]++; me.gems -= 5 * sp.L; spec(); st.stats = (st.stats || '') + by.stat; }
        me.top = sp.top; me.inr = sp.inr; me.turn = sp.turn;
      }
    }
    if (st.wave && !queue.length && !fall && !aliens.length) { st.cl = (st.cl || 0) + 1 / 60; if (st.r0c == null) st.r0c = rocks.length; const z = st.cst = st.cst || {}; z[out.state] = (z[out.state] || 0) + 1 / 60; st.ce = (st.ce || 0) + me.gen / sp.gen / 60; }
    q.push(out); const w = q.length > LAG ? q.shift() : q[0];
    if (me.safe > 0) me.safe--;
    C.phys(me, w.aim, w.up, w.glide); me.x = wr(me.x); me.y = wr(me.y);
    me.shield = Math.min(sp.shield, me.shield + sp.sreg / 60); me.gen = Math.min(sp.gen, me.gen + sp.greg / 60);
    if (w.fire) sp.guns.forEach(g => { const c = g.d * g.number; if (t >= g.next && me.gen >= c) { me.gen -= c; g.next = t + 60 / g.rate; st.shots++; for (let i = 0; i < g.number; i++) mine.push({ x0: me.x, y0: me.y, x: me.x, y: me.y, a: me.r + (g.angle || 0) * PI / 180, S: g.S, vx: me.vx, vy: me.vy, age: 0, d: g.d }); } });
    });
    const fly = b => { b.age += 1 / 60; const D2 = b.S * (1 - Math.exp(-b.age / 2)); b.px = b.x; b.py = b.y; b.x = wr(b.x0 + Math.cos(b.a) * D2 + 60 * b.vx * b.age); b.y = wr(b.y0 + Math.sin(b.a) * D2 + 60 * b.vy * b.age); return b.age < (b.S >= 100 ? -2 * Math.log(1 - 63 / b.S) : 2); };
    mine = mine.filter(b => { if (!fly(b)) return false; for (const a of aliens) if (hy(wr(b.x - a.x), wr(b.y - a.y)) < a.rad + .4) { a.hp -= b.d; st.hits++; return false; } for (const r of rocks) if (hy(wr(b.x - r.x), wr(b.y - r.y)) < r.rad) { r.hp -= b.d; r.vx += Math.cos(b.a) * .03 * b.d / r.rad / r.rad; r.vy += Math.sin(b.a) * .03 * b.d / r.rad / r.rad; return false; } return true; });
    bolts = bolts.filter(b => { if (!fly(b)) return false; let hit = false; each(() => { if (!hit && hy(wr(b.x - me.x), wr(b.y - me.y)) < sp.T.radius * .8 + b.r) { hit = true; hurt(b.d, 'shot by ' + b.n); } }); if (hit) return false; for (const r of rocks) if (hy(wr(b.x - r.x), wr(b.y - r.y)) < r.rad) return false; return true; });
    // (pods: attack 5 twice a second at the nearest, mining 10 a second at rocks)
    if (t % 30 === 0) each(() => bar.forEach(b => { if (b.code === 41) { let n = null, nd = 45; aliens.forEach(a => { const d = hy(wr(a.x - me.x), wr(a.y - me.y)); if (d < nd) { nd = d; n = a; } }); if (n) n.hp -= 5; } }));
    shells = shells.filter(z => {
      const age = t - z.t, near = aliens.map(a => ({ a, d: hy(wr(a.x - z.x), wr(a.y - z.y)) - a.rad })).sort((p, q) => p.d - q.d);
      if (!z.K.mine) {
        if (V.home && z.code !== 12 && near[0] && near[0].d < 60) z.tr = Math.atan2(wr(near[0].a.y - z.y), wr(near[0].a.x - z.x));
        z.r += Math.atan2(Math.sin(z.tr - z.r), Math.cos(z.tr - z.r)) * .06; const f = Math.exp(Math.log(.5) * INR[z.code] / 3000), v = .004 * z.K.v; z.vx = z.vx * f + v * Math.cos(z.r) * (1 - f); z.vy = z.vy * f + v * Math.sin(z.r) * (1 - f); z.x = wr(z.x + z.vx); z.y = wr(z.y + z.vy);
        if (rocks.some(r => { if (hy(wr(r.x - z.x), wr(r.y - z.y)) < r.rad) { r.hp -= z.K.dmg; return true; } })) return false;
      }
      if (age < z.K.arm) return true;
      if (near[0] && near[0].d < (z.K.mine ? 1.5 : 1)) { near.forEach(n => { const k = Math.max(0, 1 - Math.max(0, n.d) / z.K.area); const h = Math.min(Math.max(0, n.a.hp), z.K.dmg * k); n.a.hp -= h; st.secDmg = (st.secDmg || 0) + h; }); if (V.self) { const d = hy(wr(me.x - z.x), wr(me.y - z.y)); if (d < z.K.area) hurt(z.K.dmg * (1 - d / z.K.area) * .5, 'own blast'); } return false; }
      return age < (z.K.mine ? 3600 : 180);
    });
    boxes = boxes.filter(x => { let had = false; each(() => { if (!had && bar.length < sp.L && hy(wr(x.x - me.x), wr(x.y - me.y)) < sp.T.radius + 2) { had = true; bar.push({ code: x.code, ammo: AMMO[x.code], next: t + 30 }); st.boxes = (st.boxes || 0) + 1; } }); if (had) return false; if (bar.length < sp.L && t - x.t < 420) x.free = (x.free || 0) + 1; if (t - x.t < 600) return true; const why = (x.free || 0) < 150 ? 'full' : 'missed'; st[why] = (st[why] || 0) + 1; return false; });
    aliens.forEach(a => { if (a.max >= 1000 && !(a.hp > 0)) st.bigK = (st.bigK || 0) + 1; else if (a.max >= 1000) st.bigL = Math.min(st.bigL == null ? 1 : st.bigL, a.hp / a.max); });
    const spl = []; aliens = aliens.filter(a => { if (a.hp > 0) return true; st.kills++; if (!a.kid) st.hpk = (st.hpk || 0) + a.max; const k = a.code + ':' + a.lv, sp2 = a.split && Q.SPLIT[k], L = (Q.LOOT[st.wave] || {})[k] || (Q.LOOT[st.wave] || {})['*']; gem(a.x, a.y, a.g); if (sp2) spl.push([a, sp2]); if (L && !a.kid && (L.length === 1 || R() < V.box * 2)) drop(a.x, a.y, pick(L)); return false; });
    spl.forEach(([a, [c, l, n, again]]) => { for (let i = 0; i < n; i++) alien(c, l, a.x + (R() - .5) * a.rad * 3, a.y + (R() - .5) * a.rad * 3, true, again); });
    aliens.slice().forEach(a => { const Z = Q.SENDS[a.code + ':' + a.lv]; if (Z && t >= a.send) { a.send = t + 60 * Z[3]; if (aliens.length < 120) for (let i = 0; i < Z[2]; i++) alien(Z[0], Z[1], a.x + (R() - .5) * 12, a.y + (R() - .5) * 12, true); } });
    const brk = []; rocks = rocks.filter(r => { if (r.hp > 0 && !(st.wave && !aliens.length && !queue.length && r.hp < r.rad * r.rad * V.rock * .5)) return true; st.rocks++; const v = Math.min(6, r.g), left = r.g - v; if (st.wave) { gem(r.x, r.y, v, 1); st.rg = (st.rg || 0) + v; } const B2 = st.wave ? Q.W[st.wave - 1].box : [10, 11]; if (B2.length && R() < V.box) drop(r.x, r.y, pick(B2)); if (r.rad >= 2) brk.push([r, left]); return false; });
    brk.forEach(([r, left]) => { const a = R() * 6.28; [0, 1].forEach(k => rock({ x: wr(r.x + Math.cos(a + k * PI) * r.rad * .6), y: wr(r.y + Math.sin(a + k * PI) * r.rad * .6), vx: r.vx + Math.cos(a + k * PI) * .12, vy: r.vy + Math.sin(a + k * PI) * .12, rad: r.rad * (.66 + R() * .18), g: left / 2 })); });
    gems = gems.filter(g => { if (g.own) { const z = 1 - Math.exp(-(t - g.t) / 60); g.x = wr(g.x0 + g.vx * z); g.y = wr(g.y0 + g.vy * z); if (t - g.t < 60) return true; } let ate = false; each(() => { if (!ate && hy(wr(g.x - me.x), wr(g.y - me.y)) < sp.T.radius + 2 && me.gems < sp.cap) { me.gems = Math.min(sp.cap, me.gems + g.v); got += g.v; if (g.rock) st.rgot = (st.rgot || 0) + g.v; if (GLAG) taken.push({ ...g, gone: t }); ate = true; if (g.own) st.back = (st.back || 0) + g.v; } }); if (ate) return false; if (g.rock && t - g.t >= 600 && me.gems >= sp.cap) st.rg -= g.v; return t - g.t < 600; });
    // (o.low: outnumbered, shield nearly gone and o.low gems just knocked out, 9 s in)
    if (o && o.low && t === 540) { if (NS > 1) load(0); me.safe = 0; me.shield = 10; me.gems = 60; st.deaths = 0; st.glost = o.low; st.back = 0; st.kills = 0; got = 0; spill(o.low); if (NS > 1) save(); }
    if (pile && t > 60 && me) { gem(me.x + 20, me.y, pile); pile = 0; st.pile0 = st.gems || 0; }
    for (const a of aliens) {
      if (NS > 1) { let nk = 0, nd = 1e9; P.forEach((z, k) => { const d = hy(wr(z.me.x - a.x), wr(z.me.y - a.y)) + (z.me.safe > 0 ? 60 : 0); if (d < nd) { nd = d; nk = k; } }); load(nk); }
      const A = D.aliens[a.code], dx = wr(me.x - a.x), dy = wr(me.y - a.y), d = hy(dx, dy), S = at(A.laser_speed, a.lv), dps = at(A.damage, a.lv), front = Q.FRONT[a.code];
      a.hp = Math.min(a.max, a.hp + at(A.regen, a.lv) / 60);
      const ram = a.code === 16; if (ram && d < 50 && !a.dash && t >= a.next) { a.next = t + 60 / at(A.rate, a.lv) * (.8 + R() * .6); a.dash = V.dash; st.dashes = (st.dashes || 0) + 1; a.r = Math.atan2(dy, dx); } if (a.dash > 0) a.dash--; else a.dash = 0; const go = ram && a.dash > 0;
      if (!(a.wt > t)) { a.wt = t + 120 + R() * 240; a.wa = Math.atan2(dy, dx) + (R() - .5) * 4; } let to = go ? a.r : d > V.see && !ram ? a.wa : Math.atan2(dy, dx) + (d < 14 ? 2.6 * a.orb : 0); if (!ram && V.orbit) to += d < V.hold ? a.orb * 2 : d < V.hold * 1.6 ? a.orb * 1.2 : 0;
      // (recorded: it wants to face a ship within 70 for ~3 s at a time, then
      // looks elsewhere for ~2 s: 790 of 1863 looks at this ship, 949 at nobody)
      if (front && at(A.shield, a.lv) >= 1000) {
        if (t >= (a.lkT || 0)) { a.lk = !a.lk; a.lkT = t - Math.log(1 - R()) * (a.lk ? 170 : 120); a.lkA = Math.atan2(dy, dx) + (R() < .5 ? 1 : -1) * (1 + R() * 2); }
        if (!a.lk) to = a.lkA;
      }
      // (recorded, 2026-12-24, two matches: touched from behind a Hirsute never
      // turned to the ship, 0 of 36 looks; from the front it goes on as before)
      if (front && at(A.shield, a.lv) >= 1000 && d < a.rad + sp.T.radius + 4 && Math.cos(Math.atan2(dy, dx) - a.r) < 0) { to = Math.atan2(dy, dx) + PI + .3 * a.orb; st.glued = (st.glued || 0) + 1 / 60; }
      a.to = to; a.r += Math.atan2(Math.sin(to - a.r), Math.cos(to - a.r)) * .035;
      const v = .004 * (go ? at(A.laser_speed, a.lv) : at(A.speed, a.lv)), f = Math.exp(Math.log(.5) * at(A.accel, a.lv) / 3000);
      a.vx = Math.cos(a.r) * v + (a.vx - Math.cos(a.r) * v) * f; a.vy = Math.sin(a.r) * v + (a.vy - Math.sin(a.r) * v) * f; a.x = wr(a.x + a.vx); a.y = wr(a.y + a.vy);
      if (!ram && t >= a.next && d < Math.min(60, S * .63) + 4 && (!front || Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - a.r), Math.cos(Math.atan2(dy, dx) - a.r))) < .5)) { a.next = t + 60 / at(A.rate, a.lv); const sure = a.code === 12; let tt = d / S, ivx = sure ? a.vx : 0, ivy = sure ? a.vy : 0; if (sure) for (let n = 1; n < 150; n++) if (hy(dx + (me.vx - ivx) * n, dy + (me.vy - ivy) * n) <= S * (1 - Math.exp(-n / 120))) { tt = n / 60; break; } for (let z = 0, zn = Q.LASERS[a.code] || 1; z < zn; z++) bolts.push({ x0: a.x - Math.sin(a.r) * (z - (zn - 1) / 2), y0: a.y + Math.cos(a.r) * (z - (zn - 1) / 2), x: a.x, y: a.y, a: front ? a.r : sure ? Math.atan2(dy + (me.vy - ivy) * 60 * tt, dx + (me.vx - ivx) * 60 * tt) + (R() - .5) * .1 : Math.atan2(dy + me.vy * 60 * tt * V.lead, dx + me.vx * 60 * tt * V.lead) + (R() - .5) * V.acc, S, vx: ivx, vy: ivy, age: 0, d: dps, r: .35 * Math.pow(dps / 10, .75), n: A.name }); }
      if (d < a.rad + sp.T.radius) { if (go) { hurt(V.ram * at(A.mass, a.lv) / 150, 'rammed by ' + A.name); st.rammed = (st.rammed || 0) + 1; a.dash = 0; a.tc = t; } else if (!(a.tc > t - 40)) { a.tc = t; hurt(2 + hy(me.vx - a.vx, me.vy - a.vy) * 8, 'touched ' + A.name); } if (go || ram) st.r0 = 1; if (at(A.shield, a.lv) >= 1000) { me.vx = me.vx * .5 + a.vx * .5; me.vy = me.vy * .5 + a.vy * .5; } me.vx -= dx / d * -.05; me.vy -= dy / d * -.05; }
      if (NS > 1) save();
    }
    for (const r of rocks) { r.x = wr(r.x + r.vx); r.y = wr(r.y + r.vy); each(() => { const dx = wr(me.x - r.x), dy = wr(me.y - r.y), d = hy(dx, dy); if (d < r.rad + sp.T.radius) { const rv = hy(r.vx - me.vx, r.vy - me.vy); if (!(r.hitT > t - 20)) { r.hitT = t; hurt(rv * r.rad * r.rad * 5, 'rock'); r.hp -= rv * 30; } me.vx += dx / d * .08; me.vy += dy / d * .08; r.vx -= dx / d * .04; r.vy -= dy / d * .04; } }); }
  }
  st.secs = t / 60; st.gems = got; st.score = st.wave * 4 + st.kills / 2 + got / 25 + D.ships[code].level * 12 - st.deaths * 10; st.ship = D.ships[code].name; st.lvl = lvl.join(''); return st;
}
if (require.main === module) {
  const N = +process.argv[2] || 6, S = +process.argv[3] || 900, V = process.argv[4] === 'v', t = { w: 0, d: 0, k: 0, done: 0 };
  for (let i = 1; i <= N; i++) { const r = run(i * 7919, S, V); t.w += r.wave; t.d += r.deaths; t.k += r.kills; t.done += r.done ? 1 : 0; t.t6 = (t.t6 || 0) + +((r.ups.find(u => /^604/.test(u)) || '@' + S).split('@')[1]);
    const n = Object.values(r.states).reduce((a, b) => a + b, 0);
    if (process.argv[4] !== 'q') console.log(`#${i} wave ${r.wave}${r.done ? ' WON' : r.over ? ' lost' : ''} ${r.secs.toFixed(0)}s ${r.ship} [${r.lvl}] kills ${r.kills} rocks ${r.rocks} deaths ${r.deaths} hit ${(100 * r.hits / Math.max(1, r.shots)).toFixed(0)}% ${(r.cpu / r.n).toFixed(2)}ms/tick | ${r.ups.join(' ')} | doomed ${r.doom || 0}, right ${r.right || 0}, rammed ${r.rammed || 0}, cleared ${r.clears || 0} | ${Object.entries(r.states).map(([k, v]) => k + ' ' + (100 * v / n).toFixed(0)).join(', ')} | ${Object.entries(r.by).map(([k, v]) => k + ' x' + v).join(', ')}`); }
  console.log(`avg wave ${(t.w / N).toFixed(1)}, deaths ${(t.d / N).toFixed(1)}, kills ${(t.k / N).toFixed(0)}, won ${t.done}/${N}, Condor at ${(t.t6 / N).toFixed(0)}s`);
}
module.exports = { run, C };
