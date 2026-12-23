// Offline Invasion: the pilot's own decisions (InvCore, cut out of the client)
// against the game's real ship and alien numbers and flight rules.
//   node sim.js [runs] [seconds] [v]
// GUESSED, because only the server knows them: what each wave is made of, how
// the aliens steer and aim, what a rock takes to break and what it drops.
// So a good score here means the flying and choices are sound, not that a real
// match goes the same.
const fs = require('fs'), D = require(__dirname + '/ships.json'), W0 = process.env.CLIENT || __dirname + '/../../clients/studio-client.user.js';
const src = fs.readFileSync(process.env.CORE || W0, 'utf8');
const C = new Function(src.slice(src.indexOf('/*{INVCORE*/'), src.indexOf('/*}INVCORE*/')) + 'return InvCore')();
if (process.env.P) Object.assign(C.TU, JSON.parse(process.env.P));      // e.g. P='{"low":.3}'
const HALF = 150, hy = Math.hypot, PI = Math.PI, LAG = 5;              // (5 ticks: ~80 ms round trip)
const wr = d => ((d + HALF) % (2 * HALF) + 2 * HALF) % (2 * HALF) - HALF;
const at = (v, l) => Array.isArray(v) ? v[Math.min(l, v.length - 1)] : v;
const mix = (r, l, L) => Array.isArray(r) ? r[0] + (r[1] - r[0]) * Math.min(l, L) / L : r;
const PLAN = [ [[10, 0, 6]], [[10, 0, 5], [11, 0, 3]], [[13, 0, 6], [10, 1, 5]], [[14, 0, 5], [11, 1, 3]], [[16, 0, 5], [10, 3, 1]], [[18, 0, 4], [11, 1, 4], [12, 0, 1]],
  [[17, 0, 5], [14, 1, 4], [19, 0, 1]], [[16, 1, 5], [18, 1, 3], [15, 0, 1]], [[17, 1, 5], [11, 2, 4], [12, 1, 1], [16, 3, 1]], [[20, 0, 1], [10, 2, 5]] ];
// (RAMS=1: every wave is Piranhas; SHIP=<code>: the ship to start in)
if (process.env.RAMS) for (let i = 0; i < PLAN.length; i++) PLAN[i] = [[16, Math.min(2, i / 2 | 0), 5]];
function rng(s) { return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// (HALF: the modding docs' map_size for Invasion is 30)
function run(seed, secs, verbose) {
  const R = rng(seed), B = C.create(), st = { deaths: 0, kills: 0, rocks: 0, dmg: 0, wave: 0, cpu: 0, n: 0, by: {}, ups: [], states: {}, shots: 0, hits: 0, done: false };
  let code = +process.env.SHIP || 101, lvl = [0, 0, 0, 0, 0, 0, 0, 0], sp, me, bolts = [], mine = [], aliens = [], rocks = [], gems = [], id = 1, q = [], nextWave = process.env.RAMS ? 120 : 60 * 30, lives = 4;
  function spec() {
    const T = D.ships[code], s = T.specs, L = T.level, l = i => lvl[i];
    const guns = T.lasers.map(g => ({ ...g, d: mix(g.damage, l(4), L), S: mix(g.speed, l(5), L), next: 0 })).sort((a, b) => b.d * b.number - a.d * a.number);
    sp = { T, L, top: .004 * mix(s.ship.speed, l(6), L), inr: Math.exp(Math.log(.5) / (3000 / mix(s.ship.acceleration, l(7), L))), turn: .15 * mix(s.ship.rotation, l(7), L) / 100, shield: mix(s.shield.capacity, l(0), L), sreg: mix(s.shield.reload, l(1), L), gen: mix(s.generator.capacity, l(2), L), greg: mix(s.generator.reload, l(3), L), cap: L * L * 20, guns };
  }
  spec();
  // (the guesses vary from match to match, so nothing is tuned to one of them)
  const V = { acc: .15 + R() * .3, lead: R(), hold: 18 + R() * 25, rock: 8 + R() * 10, drop: .7 + R() * .8, rest: 10 + R() * 20, num: .8 + R() * .5, clear: R() < .75, rocks: 12 + R() * 12 | 0, dash: 30 + R() * 40, ram: 20 + R() * 30 };
  // (secondaries: what drops and how often, who homes, who a blast hurts: guesses too)
  Object.assign(V, { box: process.env.NOBOX ? 0 : .12 + R() * .2, home: R() < .7, self: R() < .5 }); let bar = [], boxes = [], shells = [];
  const DROP = [10, 10, 10, 11, 11, 12, 20, 20, 21, 90, 91], AMMO = { 10: 4, 11: 2, 12: 1, 20: 8, 21: 4, 90: 2, 91: 2 }, RATE = { 10: .5, 11: .2, 12: 1, 20: 4, 21: 1, 90: 1, 91: 1 }, INR = { 10: 250, 11: 200, 12: 20 };
  function spawn(full) { me = { x: (R() - .5) * 60, y: (R() - .5) * 60, vx: 0, vy: 0, r: 0, fric: 1, stun: 0, shield: sp.shield, gen: sp.gen, gems: 0, top: sp.top, inr: sp.inr, turn: sp.turn, safe: 180 }; }
  spawn();
  const rock = () => rocks.push({ id: id++, x: (R() - .5) * 2 * HALF, y: (R() - .5) * 2 * HALF, vx: (R() - .5) * .1, vy: (R() - .5) * .1, rad: 3 + R() * 4, hp: 0 });
  for (let i = 0; i < 28; i++) rock();
  rocks.forEach(r => r.hp = r.rad * V.rock);
  const kill = why => { st.deaths++; if (st.dAt > t - 90) st.right = (st.right || 0) + 1; st.by[why] = (st.by[why] || 0) + 1; if (verbose) console.log('  dead', (t / 60).toFixed(0) + 's', D.ships[code].name, 'wave', st.wave, why); if (--lives <= 0) st.over = true; bar = []; code = Math.max(101, D.ships[code].level > 1 ? code : 101); spec(); spawn(); q = []; B.away = false; };
  const hurt = (d, why) => { if (me.safe > 0) return; st.dmg += d; me.shield -= d; if (me.shield < 0) { me.gems += me.shield; me.shield = 0; if (me.gems < 0) { me.gems = 0; kill(why); } } };
  let got = 0, t = 0, out = { aim: 0, up: false, fire: false };
  for (; t < secs * 60 && !st.over && !st.done; t++) {
    // waves
    if (t >= nextWave && !aliens.length && (!V.clear || !rocks.length || !st.wave)) { if (st.wave) for (let i = 0; i < V.rocks; i++) { rock(); rocks[rocks.length - 1].hp = rocks[rocks.length - 1].rad * V.rock; } if (st.wave >= PLAN.length) { st.done = true; break; } PLAN[st.wave++].forEach(([c, l, n]) => { const A = D.aliens[c]; for (let i = 0; i < Math.max(1, Math.round(n * V.num)); i++) { const a = R() * 2 * PI, d = 100 + R() * 40; aliens.push({ id: id++, code: c, lv: l, x: wr(me.x + Math.cos(a) * d), y: wr(me.y + Math.sin(a) * d), vx: 0, vy: 0, r: a, hp: at(A.shield, l), max: at(A.shield, l), rad: A.rad * at(A.scale, l), next: t + 60, orb: R() < .5 ? 1 : -1, dash: 0 }); } }); if (verbose) console.log('  wave', st.wave, 'at', (t / 60).toFixed(0) + 's', D.ships[code].name, 'gems', me.gems | 0); }
    if (!aliens.length && t > nextWave && (!V.clear || !rocks.length)) { nextWave = t + 60 * V.rest; if (st.wave) st.clears = (st.clears || 0) + 1; }
    // the pilot, 20 times a second, on what a client would see
    if (t % 3 === 0) {
      const see = o => Math.abs(wr(o.x - me.x)) < 75 && Math.abs(wr(o.y - me.y)) < 60, g = sp.guns[0], t0 = process.hrtime.bigint();
      const p = { ...me }; for (let i = 0; i < LAG; i++) C.phys(p, q[i] ? q[i].aim : out.aim, q[i] ? q[i].up : out.up);
      const fwd = o => ({ ...o, x: wr(o.x + o.vx * LAG), y: wr(o.y + o.vy * LAG) });
      out = C.tick(B, { now: t / 60 * 1000 + 1, grow: code !== 604, half: HALF, me: { ...p, rad: sp.T.radius, shieldMax: sp.shield, genMax: sp.gen, regen: sp.greg, gemCap: sp.cap, tier: sp.L }, gun: { S: g.S, k: 1, cost: g.d * g.number },
        aliens: aliens.filter(see).map(a => ({ ...fwd(a), tr: a.dash ? a.r : Math.atan2(wr(me.y - a.y), wr(me.x - a.x)), dash: a.dash > 0, dv: .004 * at(D.aliens[a.code].laser_speed, a.lv), inr: Math.exp(Math.log(.5) * at(D.aliens[a.code].accel, a.lv) / 3000) })), rocks: rocks.filter(see).map(fwd), gems: gems.filter(see).map(x => ({ x: x.x, y: x.y, v: x.v, age: (t - x.t) / 60 })), picks: boxes.filter(see).map(x => ({ x: x.x, y: x.y, age: (t - x.t) / 60 })), weapons: bar.map(w => ({ code: w.code, ammo: w.ammo, ready: t >= w.next })),
        wave: st.wave, left: aliens.length, rocksLeft: rocks.length, bolts: bolts.map(b => ({ x: b.x0, y: b.y0, a: b.a, S: b.S, vx: b.vx, vy: b.vy, age: b.age + LAG / 60, dmg: b.d, r: b.r })), far: aliens.map(a => ({ x: a.x, y: a.y })).concat(rocks.map(r => ({ x: r.x, y: r.y, rock: true }))) });
      st.cpu += Number(process.hrtime.bigint() - t0) / 1e6; st.n++; st.states[out.state] = (st.states[out.state] || 0) + 1;
      if (out.use && !process.env.NOUSE && !(st.uAt > t - 24)) {
        const w = bar[out.use.i], K = C.WP[w.code]; st.uAt = t; st.used = st.used || {}; st.used[K.n] = (st.used[K.n] || 0) + 1; w.next = t + 60 / RATE[w.code];
        if (w.code === 91) me.shield = Math.min(sp.shield, me.shield + 100); else if (w.code === 90) me.gen = Math.min(sp.gen, me.gen + 100); else shells.push({ x: me.x, y: me.y, vx: K.mine ? 0 : me.vx, vy: K.mine ? 0 : me.vy, r: me.r, tr: me.r, K, code: w.code, t });
        if (--w.ammo <= 0) bar.splice(out.use.i, 1);
      }
      if (out.doomed && me.safe <= 0 && !(st.dAt > t - 90)) { st.dAt = t; st.doom = (st.doom || 0) + 1; }
      // upgrades: the ship at full gems, stats once it's the last one
      if (me.gems >= sp.cap && code !== 604) { const n = C.nextShip(D.ships, code, 604); if (n) { code = n; const h = me.shield / sp.shield; lvl = lvl.map(() => 0); spec(); me.gems = 0; st.t = st.t || {}; st.t[sp.L] = t / 60 | 0; me.shield = h * sp.shield; me.top = sp.top; me.inr = sp.inr; me.turn = sp.turn; st.ups.push(n + '@' + (t / 60 | 0)); } }
      else if (code !== 604 && sp.L >= 2 && lvl[3] < Math.min(C.TU.early, sp.L) && me.gems > 5 * sp.L + 20) { lvl[3]++; me.gems -= 5 * sp.L; spec(); }
      else if (code === 604 && me.gems > 5 * sp.L + 120) { const s = C.nextStat(lvl, sp.L); if (s != null) { lvl[s]++; me.gems -= 5 * sp.L; spec(); me.top = sp.top; me.inr = sp.inr; me.turn = sp.turn; } }
    }
    q.push(out); const w = q.length > LAG ? q.shift() : q[0];
    if (me.safe > 0) me.safe--;
    C.phys(me, w.aim, w.up); me.x = wr(me.x); me.y = wr(me.y);
    me.shield = Math.min(sp.shield, me.shield + sp.sreg / 60); me.gen = Math.min(sp.gen, me.gen + sp.greg / 60);
    if (w.fire) sp.guns.forEach(g => { const c = g.d * g.number; if (t >= g.next && me.gen >= c) { me.gen -= c; g.next = t + 60 / g.rate; st.shots++; for (let i = 0; i < g.number; i++) mine.push({ x0: me.x, y0: me.y, x: me.x, y: me.y, a: me.r + (g.angle || 0) * PI / 180, S: g.S, vx: me.vx, vy: me.vy, age: 0, d: g.d }); } });
    const fly = b => { b.age += 1 / 60; const D2 = b.S * (1 - Math.exp(-b.age / 2)); b.px = b.x; b.py = b.y; b.x = wr(b.x0 + Math.cos(b.a) * D2 + 60 * b.vx * b.age); b.y = wr(b.y0 + Math.sin(b.a) * D2 + 60 * b.vy * b.age); return b.age < (b.S >= 100 ? -2 * Math.log(1 - 63 / b.S) : 2); };
    mine = mine.filter(b => { if (!fly(b)) return false; for (const a of aliens) if (hy(wr(b.x - a.x), wr(b.y - a.y)) < a.rad + .4) { a.hp -= b.d; st.hits++; return false; } for (const r of rocks) if (hy(wr(b.x - r.x), wr(b.y - r.y)) < r.rad) { r.hp -= b.d; return false; } return true; });
    bolts = bolts.filter(b => { if (!fly(b)) return false; if (hy(wr(b.x - me.x), wr(b.y - me.y)) < sp.T.radius * .8 + b.r) { hurt(b.d, 'shot by ' + b.n); return false; } for (const r of rocks) if (hy(wr(b.x - r.x), wr(b.y - r.y)) < r.rad) return false; return true; });
    shells = shells.filter(z => {
      const age = t - z.t, near = aliens.map(a => ({ a, d: hy(wr(a.x - z.x), wr(a.y - z.y)) - a.rad })).sort((p, q) => p.d - q.d);
      if (!z.K.mine) {
        if (V.home && z.code === 11 && near[0] && near[0].d < 60) z.tr = Math.atan2(wr(near[0].a.y - z.y), wr(near[0].a.x - z.x));
        z.r += Math.atan2(Math.sin(z.tr - z.r), Math.cos(z.tr - z.r)) * .06; const f = Math.exp(Math.log(.5) * INR[z.code] / 3000), v = .004 * z.K.v; z.vx = z.vx * f + v * Math.cos(z.r) * (1 - f); z.vy = z.vy * f + v * Math.sin(z.r) * (1 - f); z.x = wr(z.x + z.vx); z.y = wr(z.y + z.vy);
        if (rocks.some(r => { if (hy(wr(r.x - z.x), wr(r.y - z.y)) < r.rad) { r.hp -= z.K.dmg; return true; } })) return false;
      }
      if (age < z.K.arm) return true;
      if (near[0] && near[0].d < (z.K.mine ? 4 : 1)) { near.forEach(n => { const k = Math.max(0, 1 - Math.max(0, n.d) / z.K.area); const h = Math.min(Math.max(0, n.a.hp), z.K.dmg * k); n.a.hp -= h; st.secDmg = (st.secDmg || 0) + h; }); if (V.self) { const d = hy(wr(me.x - z.x), wr(me.y - z.y)); if (d < z.K.area) hurt(z.K.dmg * (1 - d / z.K.area) * .5, 'own blast'); } return false; }
      return age < (z.K.mine ? 1800 : 180);
    });
    boxes = boxes.filter(x => { if (bar.length < sp.L && hy(wr(x.x - me.x), wr(x.y - me.y)) < sp.T.radius + 2) { bar.push({ code: x.code, ammo: AMMO[x.code], next: t + 30 }); st.boxes = (st.boxes || 0) + 1; return false; } if (bar.length < sp.L && t - x.t < 420) x.free = (x.free || 0) + 1; if (t - x.t < 600) return true; const why = (x.free || 0) < 150 ? 'full' : 'missed'; st[why] = (st[why] || 0) + 1; return false; });
    aliens = aliens.filter(a => { if (a.hp > 0) return true; st.kills++; const v = Math.min(60, (4 + a.max / 25) * V.drop); for (let i = 0; i < Math.ceil(v / 6); i++) gems.push({ x: a.x + (R() - .5) * 8, y: a.y + (R() - .5) * 8, v: 6, t }); return false; });
    rocks = rocks.filter(r => { if (r.hp > 0) return true; st.rocks++; if (R() < V.box) boxes.push({ x: r.x, y: r.y, code: DROP[R() * DROP.length | 0], t }); const v = r.rad * 3 * V.drop; st.rg = (st.rg || 0) + v; for (let i = 0; i < 3; i++) gems.push({ rock: 1, x: r.x + (R() - .5) * 6, y: r.y + (R() - .5) * 6, v: v / 3, t }); return false; });
    gems = gems.filter(g => { if (hy(wr(g.x - me.x), wr(g.y - me.y)) < sp.T.radius + 2 && me.gems < sp.cap) { me.gems = Math.min(sp.cap, me.gems + g.v); got += g.v; if (g.rock) st.rgot = (st.rgot || 0) + g.v; return false; } if (g.rock && t - g.t >= 600 && me.gems >= sp.cap) st.rg -= g.v; return t - g.t < 600; });
    for (const a of aliens) {
      const A = D.aliens[a.code], dx = wr(me.x - a.x), dy = wr(me.y - a.y), d = hy(dx, dy), S = at(A.laser_speed, a.lv), dps = at(A.damage, a.lv);
      a.hp = Math.min(a.max, a.hp + at(A.regen, a.lv) / 60);
      const ram = a.code === 16; if (ram && d < 50 && !a.dash && R() < .01) { a.dash = V.dash; st.dashes = (st.dashes || 0) + 1; a.r = Math.atan2(dy, dx); } if (a.dash > 0) a.dash--; else a.dash = 0; const go = ram && a.dash > 0;
      let to = Math.atan2(dy, dx); if (!ram) to += d < V.hold ? a.orb * 2 : d < V.hold * 1.6 ? a.orb * 1.2 : 0;
      a.r += Math.atan2(Math.sin(to - a.r), Math.cos(to - a.r)) * (go ? .035 : .05);
      const v = .004 * (go ? at(A.laser_speed, a.lv) : at(A.speed, a.lv)), f = Math.exp(Math.log(.5) * at(A.accel, a.lv) / 3000);
      a.vx = Math.cos(a.r) * v + (a.vx - Math.cos(a.r) * v) * f; a.vy = Math.sin(a.r) * v + (a.vy - Math.sin(a.r) * v) * f; a.x = wr(a.x + a.vx); a.y = wr(a.y + a.vy);
      if (!ram && t >= a.next && d < 55) { a.next = t + 60 / at(A.rate, a.lv); const tt = d / S; bolts.push({ x0: a.x, y0: a.y, x: a.x, y: a.y, a: Math.atan2(dy + me.vy * 60 * tt * V.lead, dx + me.vx * 60 * tt * V.lead) + (R() - .5) * V.acc, S, vx: 0, vy: 0, age: 0, d: dps, r: .35 * Math.pow(dps / 10, .75), n: A.name }); }
      if (d < a.rad + sp.T.radius) { if (go) { hurt(V.ram * (1 + a.lv / 2), 'rammed by ' + A.name); st.rammed = (st.rammed || 0) + 1; a.dash = 0; } else hurt(ram ? 1 : 2, 'touched ' + A.name); if (go || ram) st.r0 = 1; me.vx -= dx / d * -.05; me.vy -= dy / d * -.05; }
    }
    for (const r of rocks) { r.x = wr(r.x + r.vx); r.y = wr(r.y + r.vy); const dx = wr(me.x - r.x), dy = wr(me.y - r.y), d = hy(dx, dy); if (d < r.rad + sp.T.radius) { hurt(.5, 'rock'); me.vx += dx / d * .08; me.vy += dy / d * .08; } }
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
