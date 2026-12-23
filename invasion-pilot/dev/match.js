// The Invasion Pilot in the real game page: a small server with the game's
// packets and the simulator's numbers; the page flies the ship by its control
// messages. Proves the wiring (what it reads, its keys, upgrades, respawn),
// not how a real match goes.
//   BOX=1 rocks drop weapons; REC=<file> saves the client's own recording at the end (read it with read-rec.js)
//   CL=<client> GAME=<index.js> OUT=<dir> SECS=40 KEY=<ecp key> LATE=1 node match.js
const M = require('../../duel-pilot/dev/mock'), fs = require('fs'), D = require('./ships.json');
const CL = process.env.CL || __dirname + '/../../clients/studio-client.user.js', OUT = process.env.OUT || '/tmp', SECS = +process.env.SECS || 40;
const src = fs.readFileSync(__dirname + '/../../clients/studio-client.user.js', 'utf8');
const C = new Function(src.slice(src.indexOf('/*{INVCORE*/'), src.indexOf('/*}INVCORE*/')) + 'return InvCore')();
const HALF = 160, wr = d => ((d + HALF) % (2 * HALF) + 2 * HALF) % (2 * HALF) - HALF, hy = Math.hypot, at = (v, l) => Array.isArray(v) ? v[Math.min(l, v.length - 1)] : v, mix = (r, l, L) => Array.isArray(r) ? r[0] + (r[1] - r[0]) * l / L : r;
let word = 0, words = 0, code = +process.env.SHIP || 101, lvl = 0, sp, me, id = 1, tick = 1000, wsx = null, nWave = 1, joins = [], coast = 0, coastFire = 0;
const st = { fired: 0, hitA: 0, hitMe: 0, kills: 0, rocks: 0, deaths: 0, ups: [], specs: [], respawns: 0, gems: 0, lives: 0, drops: 0, picked: 0, used: {} };
const bar = [], boxes = [], AMMO = { 10: 4, 11: 2, 12: 1, 20: 8, 21: 4, 40: 1, 90: 2, 91: 2 };
const sendBar = () => buf(5 + 3 * bar.length, b => { b[0] = 175; bar.forEach((w, i) => { b[5 + 3 * i] = w.c; b[6 + 3 * i] = w.a; b[7 + 3 * i] = Math.max(0, w.next - tick); }); });
function box(x, y) { const c = [10, 11, 20, 20, 90, 91, 12][st.drops++ % 7], q = { id: id++ & 65535, c, x: wr(x), y: wr(y), t: tick }; boxes.push(q); buf(24, b => { b[0] = 184; b[1] = c; b.writeUInt32LE(tick, 2); b.writeUInt16LE(q.id, 6); b.writeFloatLE(q.x, 8); b.writeFloatLE(q.y, 12); }); }
const L = i => lvl >>> 4 * i & 15;
function spec() { const T = D.ships[code], s = T.specs, l = T.level; sp = { T, l, top: .004 * mix(s.ship.speed, L(6), l), inr: Math.exp(Math.log(.5) / (3000 / mix(s.ship.acceleration, L(7), l))), turn: .15 * mix(s.ship.rotation, L(7), l) / 100, shield: mix(s.shield.capacity, L(0), l), sreg: mix(s.shield.reload, L(1), l), gen: mix(s.generator.capacity, L(2), l), greg: mix(s.generator.reload, L(3), l), guns: T.lasers.map(g => ({ ...g, d: Math.round(mix(g.damage, L(4), l)), S: mix(g.speed, L(5), l), next: 0 })) }; if (me) Object.assign(me, { top: sp.top, inr: sp.inr, turn: sp.turn }); }
spec();
const born = () => { me = { x: 0, y: 0, vx: 0, vy: 0, r: 0, stun: 0, fric: 1, top: sp.top, inr: sp.inr, turn: sp.turn, shield: sp.shield, gen: sp.gen, gems: +process.env.GEMS || 0, alive: true, safe: tick + 60 * 12 }; };
born();
const aliens = [], rocks = [], bolts = [], mine = [], gems = [];
const addA = (c, l) => { const A = D.aliens[c], a = Math.random() * 6.28; aliens.push({ id: id++, c, l, x: wr(me.x + Math.cos(a) * 70), y: wr(me.y + Math.sin(a) * 70), vx: 0, vy: 0, r: a, hp: at(A.shield, l), max: at(A.shield, l), rad: A.rad * at(A.scale, l) * .8, next: tick + 60 }); };
(code < 500 ? [[10, 0], [10, 0], [10, 0]] : [[10, 0], [11, 0], [14, 0], [16, 0], [17, 0], [18, 0]]).forEach(x => addA(...x)); if (process.env.BOSS) addA(20, 0); if (process.env.BOX) setTimeout(() => { for (let i = 0; i < 4; i++) box(me.x + 15 + 6 * i, me.y + 10); }, 16000);
for (let i = 0; i < 24; i++) rocks.push({ id: id++, x: (Math.random() - .5) * 320, y: (Math.random() - .5) * 320, vx: .03, vy: .02, size: 30 + Math.random() * 40 | 0, hp: 40 });
const buf = (n, f) => { const b = Buffer.alloc(n); f(b); wsx && wsx.send(b); };
function volley(who, h, list) { buf(8 + 32 * list.length, b => { b[0] = 100; b[1] = who; b.writeUInt16LE(h, 2); b.writeUInt32LE(tick, 4); list.forEach((q, i) => { const o = 8 + 32 * i; [q.x0, q.y0, 0, q.vx, q.vy, q.S].forEach((v, j) => b.writeFloatLE(v, o + 4 * j)); b.writeUInt16LE(q.id, o + 24); b.writeFloatLE(q.a, o + 26); b[o + 30] = 1; b[o + 31] = q.d; }); }); }
function gem(x, y, v) { const g = { id: id++ & 65535, x, y, v, t: tick }; gems.push(g); buf(24, b => { b[0] = 120; b.writeUInt32LE(tick, 1); b[5] = v; b.writeUInt16LE(g.id, 6); b.writeFloatLE(x, 8); b.writeFloatLE(y, 12); }); }
const fly = b => { b.age += 1 / 60; const d = b.S * (1 - Math.exp(-b.age / 2)); b.x = wr(b.x0 + Math.cos(b.a) * d + 60 * b.vx * b.age); b.y = wr(b.y0 + Math.sin(b.a) * d + 60 * b.vy * b.age); return b.age < (b.S >= 100 ? -2 * Math.log(1 - 63 / b.S) : 2); };
function step() {
  tick++;
  if (me.alive) {
    C.phys(me, (word % 4096) * Math.PI / 180, !!(word & 4096), !!(word & 16384)); me.x = wr(me.x); me.y = wr(me.y); me.shield = Math.min(sp.shield, me.shield + sp.sreg / 60); me.gen = Math.min(sp.gen, me.gen + sp.greg / 60);
    if (word & 8192) { const out = []; sp.guns.forEach(g => { const c = g.d * g.number; if (tick >= g.next && me.gen >= c) { me.gen -= c; g.next = tick + 60 / g.rate; out.push({ id: id++ & 65535, x0: me.x, y0: me.y, x: me.x, y: me.y, a: me.r + (g.angle || 0) * Math.PI / 180, S: g.S, vx: me.vx, vy: me.vy, age: 0, d: g.d }); } }); if (out.length) { st.fired += out.length; mine.push(...out); volley(7, me.gen, out); } }
  }
  const each = (l, f) => { for (let i = l.length - 1; i >= 0; i--) if (!f(l[i])) l.splice(i, 1); };
  each(mine, b => { if (!fly(b)) return false; for (const a of aliens) if (hy(wr(b.x - a.x), wr(b.y - a.y)) < a.rad) { a.hp -= b.d; st.hitA++; return false; } for (const r of rocks) if (hy(wr(b.x - r.x), wr(b.y - r.y)) < r.size / 10) { r.hp -= b.d; return false; } return true; });
  each(bolts, b => { if (!fly(b)) return false; if (me.alive && hy(wr(b.x - me.x), wr(b.y - me.y)) < sp.T.radius * .8) { st.hitMe++; me.shield -= b.d; if (me.shield < 0) { me.gems += me.shield; me.shield = 0; if (me.gems < 0) { me.gems = 0; me.alive = false; st.deaths++; buf(13, q => { q[0] = 150; q[1] = 7; q[12] = b.d; }); } } buf(13, q => { q[0] = 101; q.writeUInt16LE(b.id, 2); q.writeFloatLE(b.x, 4); q.writeFloatLE(b.y, 8); q[12] = 7; }); return false; } return true; });
  each(aliens, a => { if (a.hp > 0) return true; st.kills++; buf(8, b => { b[0] = 222; b.writeUInt16LE(a.id, 2); b.writeUInt16LE(7, 4); b.writeUInt16LE(10, 6); }); for (let i = 0; i < 3; i++) gem(a.x + i * 2 - 2, a.y, 5); return false; });
  each(rocks, r => { if (r.hp > 0) return true; st.rocks++; buf(4, b => { b[0] = 112; b.writeUInt16LE(r.id, 2); }); for (let i = 0; i < 3; i++) gem(r.x + i * 2 - 2, r.y, 6); if (process.env.BOX) box(r.x, r.y); return false; });
  each(boxes, q => { if (me.alive && bar.length < sp.l && hy(wr(q.x - me.x), wr(q.y - me.y)) < sp.T.radius + 2) { bar.push({ c: q.c, a: AMMO[q.c], next: tick + 30 }); st.picked++; buf(4, b => { b[0] = 183; b[1] = 7; b.writeUInt16LE(q.id, 2); }); sendBar(); return false; } return tick - q.t < 600; });
  each(gems, g => { if (me.alive && me.gems < sp.l * sp.l * 20 && hy(wr(g.x - me.x), wr(g.y - me.y)) < sp.T.radius + 2) { me.gems = Math.min(sp.l * sp.l * 20, me.gems + g.v); st.gems += g.v; buf(4, b => { b[0] = 121; b[1] = 7; b.writeUInt16LE(g.id, 2); }); return false; } return tick - g.t < 600; });
  if (!aliens.length) { nWave++; for (let i = 0; i < 5; i++) addA(code < 500 ? 10 + (Math.random() * 2 | 0) : [10, 11, 13, 14, 16, 17, 18][Math.random() * 7 | 0], 0); }
  aliens.forEach(a => { const A = D.aliens[a.c], dx = wr(me.x - a.x), dy = wr(me.y - a.y), d = hy(dx, dy), to = Math.atan2(dy, dx) + (d < 25 ? 2 : 0); a.r += Math.atan2(Math.sin(to - a.r), Math.cos(to - a.r)) * .05; const v = .004 * at(A.speed, a.l); a.vx += (Math.cos(a.r) * v - a.vx) * .04; a.vy += (Math.sin(a.r) * v - a.vy) * .04; a.x = wr(a.x + a.vx); a.y = wr(a.y + a.vy);
    if (me.alive && tick > me.safe && a.c !== 16 && tick >= a.next && d < 55) { a.next = tick + 60 / at(A.rate, a.l); const b = { id: id++ & 65535, x0: a.x, y0: a.y, x: a.x, y: a.y, a: Math.atan2(dy, dx) + (Math.random() - .5) * .2, S: at(A.laser_speed, a.l), vx: 0, vy: 0, age: 0, d: at(A.damage, a.l) }; bolts.push(b); volley(0, 120, [b]); } });
  rocks.forEach(r => { r.x = wr(r.x + r.vx); r.y = wr(r.y + r.vy); });
}
let t0 = 0, n = 0;
function frame(ws) {
  wsx = ws; const now = Date.now(); if (!t0) t0 = now; if (process.env.KILL && now - t0 > 9000 && !st.deaths && me.alive) { me.alive = false; st.deaths++; buf(13, q => { q[0] = 150; q[1] = 7; q[12] = 30; }); } for (; n < (now - t0) * .06; n++) step(); if (process.env.TRACE && n % 60 < 3) console.log(JSON.stringify({ t: n / 60 | 0, code, gems: me.gems | 0, sh: me.shield | 0, a: aliens.length }));
  const b = Buffer.alloc(56), T = tick * 1000 / 60;
  b[1] = 7; b[2] = (me.alive ? 1 : 0) | (word & 4096 ? 2 : 0) | (3 << 2); b[3] = 40; b.writeUInt32LE(Math.round(T), 4); b.writeUInt32LE(tick, 8); b.writeUInt16LE(word % 4096, 12); b.writeUInt16LE(code, 14); [me.x, me.y, me.vx, me.vy, me.r, 0].forEach((v, i) => b.writeFloatLE(v, 16 + 4 * i)); b[41] = 100; b.writeUInt16LE(Math.max(0, me.shield) | 0, 42); b.writeUInt16LE(me.gen | 0, 44); b.writeUInt16LE(me.gems | 0, 46); b.writeUInt32LE(120, 48); b.writeUInt32LE(lvl >>> 0, 52); ws.send(b);
  aliens.forEach(a => { if (hy(wr(a.x - me.x), wr(a.y - me.y)) < 90) buf(39, q => { q[0] = 220; q[1] = a.c; q.writeUInt16LE(a.id, 2); q[4] = Math.max(1, a.hp / a.max * 255) | 0; q[5] = a.l; q.writeUInt32LE(tick, 6); [a.x, a.y, a.vx, a.vy, a.r, 0, a.r].forEach((v, i) => q.writeFloatLE(v, 10 + 4 * i)); }); });
  rocks.forEach(r => { if (hy(wr(r.x - me.x), wr(r.y - me.y)) < 90) buf(25, q => { q[0] = 111; q[1] = r.size; q.writeUInt16LE(r.id, 2); q.writeUInt32LE(tick, 4); [r.x, r.y, r.vx, r.vy].forEach((v, i) => q.writeFloatLE(v, 8 + 4 * i)); }); });
  buf(10 + 5 * (rocks.length + aliens.length), q => { q[0] = 206; q[1] = nWave; q.writeUInt16LE(rocks.length, 6); q.writeUInt16LE(aliens.length, 8); rocks.concat(aliens).forEach((r, i) => { const o = 10 + 5 * i; q.writeUInt16LE(r.id, o); q[o + 2] = 40; q.writeInt8(Math.max(-128, Math.min(127, r.x / HALF * 128 | 0)), o + 3); q.writeInt8(Math.max(-128, Math.min(127, r.y / HALF * 128 | 0)), o + 4); }); });
}
(async () => {
  const pre = `try{localStorage.setItem('STUDIO_crossover','0');localStorage.setItem('STUDIO_inv',JSON.stringify({warned:true}));localStorage.setItem('STUDIO_fastctl','1');}catch(e){};
    (function(){var S=WebSocket.prototype.send;WebSocket.prototype.send=function(d){try{window.__ctl(String(d).slice(0,3000));}catch(e){}return S.apply(this,arguments)}})();`;
  const L = await M.launch({ client: CL, raw: true, size: 2 * HALF, frame, mode: { id: 'invasion', map_size: 32, rcs_toggle: process.env.RCS !== '0' }, viewport: { width: +process.env.W || 800, height: +process.env.H || 450 }, args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'], startWait: 6000, wait: 5000,
    preInit: (process.env.NOCAP ? '' : fs.readFileSync(__dirname + '/../../studio/dev/capture.js', 'utf8')) + pre,
    beforeGoto: async p => { await p.exposeFunction('__ctl', d => { if (/^\d+$/.test(d)) { word = +d; words++; if (word & 16384) coast++; if ((word & 16384) && (word & 8192)) coastFire++; return; } let j; try { j = JSON.parse(d); } catch (e) { return; }
      if (j.name === 'ojct:4') joins.push({ mode: j.data.mode, key: j.data.ecp_key || null, steam: j.data.steamid || null });
      else if (j.name === 'respawn') { st.respawns++; if (!me.alive) born(); }
      else if (j.name === 'upgrade_spec') { st.specs.push(j.data); if (me.gems >= 5 * sp.l) { me.gems -= 5 * sp.l; lvl = (lvl + (1 << 4 * j.data)) >>> 0; spec(); } }
      else if (j.name === 'buy_life') st.lives++;
      else if (j.name === '1gjk3') { const w = bar[j.data.index]; if (w && w.c === j.data.type && tick >= w.next) { st.used[w.c] = (st.used[w.c] || 0) + 1; w.next = tick + 60; if (w.c === 91) me.shield = Math.min(sp.shield, me.shield + 100); else if (w.c === 90) me.gen = Math.min(sp.gen, me.gen + 100); if (--w.a <= 0) bar.splice(j.data.index, 1); sendBar(); } else st.badUse = (st.badUse || 0) + 1; }
      else if (j.data && !/get_name|enter|ship_type/.test(j.name) || typeof j.data === 'number') { const c = typeof j.data === 'number' ? j.data : j.data.type || j.data.code; const nx = D.ships[code].next[c === 1 || c === 0 ? c : D.ships[code].next.indexOf(+c)]; st.ups.push(j.name + ':' + JSON.stringify(j.data)); if (nx && me.gems >= sp.l * sp.l * 20) { code = nx; lvl = 0; me.gems = 0; spec(); } } }); } });
  const p = L.page;
  if (process.env.KEY) await p.evaluate(k => { const g = window.activeStarblastGame; for (const o of Object.values(g).concat(Object.values(window.VDcdU0 || {}))) if (o && typeof o === 'object' && 'key' in o && 'custom' in o) { o.key = k; window.__keyed = 1; } }, process.env.KEY);
  if (!process.env.LATE) await p.evaluate(() => __synInv.set(true));
  await p.evaluate(() => window.activeStarblastGame.start('invasion', 'TESTER', false, 36)); await p.waitForTimeout(6000);
  // (the menu's own start sets this; the test starts the game past the menu, and without it Continue and Respawn do nothing)
  await p.evaluate(() => { const g = window.activeStarblastGame; for (const o of Object.values(g)) if (o && typeof o === 'object' && o.C66K4j === false) o.C66K4j = true; });
  if (process.env.LATE) await p.evaluate(() => __synInv.set(true));
  if (process.env.DBG) console.log(JSON.stringify(await p.evaluate(() => { const g = __SB_GAME__, sc = g.CxMl8z; return { id: window.__synMyShipId, stat: window.__synShipStat, sc: !!sc, world: !!(sc && sc.NE6VqU), me: !!(sc && sc.kGRXJ5), ship: !!(sc && sc.ship), al: (__synShipStat[__synMyShipId]||{}).alive, warn: 1, mode: g.mode && g.mode.id }; })));
  const see = () => p.evaluate(() => { const V = __synInv, I = V.I; return { why: V.why, st: V.out && V.out.state, tgt: V.out && V.out.why, n: V.n, wave: V.wave, left: V.left, far: V.far.length, next: V.next, lv: V.levels && V.levels.join(''), a: I && I.aliens.length, r: I && I.rocks.length, g: I && I.gems.length, b: I && I.bolts.length, me: I && { x: +I.me.x.toFixed(1), y: +I.me.y.toFixed(1), sh: I.me.shield, gen: Math.round(I.me.gen), gems: I.me.gems, tier: I.me.tier }, S: I && I.gun.S, k: I && I.gun.k, sent: __synAim.sentWord }; });
  const T0 = Date.now(); let k = 0;
  while (Date.now() - T0 < SECS * 1000) { await p.waitForTimeout(SECS * 1000 / 6); console.log(JSON.stringify(await see())); if (process.env.BTN) await p.screenshot({ path: OUT + '/btn' + k + '.png' }); if (++k === 3) await p.screenshot({ path: OUT + '/inv.png' }); }
  if (process.env.REC && process.env.RELOAD) { await p.reload({ waitUntil: 'commit' }); await p.waitForFunction(() => window.__synInv && __synInv.recs.length, null, { timeout: 20000 }); console.log('after a reload:', JSON.stringify(await p.evaluate(() => __synInv.recs.map(r => r.n)))); }
  if (process.env.REC) { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.evaluate(() => __synInv.saveRec())]); await dl.saveAs(process.env.REC); console.log('recording', dl.suggestedFilename(), fs.statSync(process.env.REC).size, 'bytes'); }
  console.log('names', JSON.stringify(await p.evaluate(() => ({ from: __studioNames.from, changed: __studioNames.changed, missing: __studioNames.missing }))));
  console.log('server', JSON.stringify({ ship: D.ships[code].name, words, coast, coastFire, joins, ...st }), 'errors', L.errs().slice(0, 4).join(' | ') || 'none');
  await L.browser.close(); process.exit(0);
})();
