// The squad in the real game page: one small world, a server for up to 5
// ships, your page and its wingman windows joining it. Proves they join the
// same lobby, fly, share targets and leave when they should; not how a real
// match goes.
//   CL=<client> GAME=<index.js> OUT=<dir> SECS=50 node squad.js
//   STRANGERS=2 that many other players
//   PRE=25 seconds before the aliens come and the lobby closes; UNLISTED=1 it
//   isn't on the game's server list; POW=18 the join puzzle; REC=<file> the saved recording
//   LIMIT=2 the server takes 2 ships from one network; STRANGER=30 another
//   player turns up after 30 s; MANUAL=1 you fly yourself; OVER=1 wing 1 loses its lives
//   LEADOUT=1 you lose yours; HIDE=1 the tab is hidden (no frames, timers once a second); BAD=1 wing 1's window fails
const M = require('../../duel-pilot/dev/mock'), fs = require('fs'), D = require('./ships.json');
const E = process.env, CL = E.CL || __dirname + '/../../clients/studio-client.user.js', OUT = E.OUT || '/tmp', SECS = +E.SECS || 50, PRE = +E.PRE || 25, SYS = 4242;
const src = fs.readFileSync(__dirname + '/../../clients/studio-client.user.js', 'utf8');
const C = new Function(src.slice(src.indexOf('/*{INVCORE*/'), src.indexOf('/*}INVCORE*/')) + 'return InvCore')();
const HALF = 160, wr = d => ((d + HALF) % (2 * HALF) + 2 * HALF) % (2 * HALF) - HALF, hy = Math.hypot, at = (v, l) => Array.isArray(v) ? v[Math.min(l, v.length - 1)] : v, lo = r => Array.isArray(r) ? r[0] : r;
const CODE = +E.SHIP || 402, T = D.ships[CODE], sp = { top: .004 * lo(T.specs.ship.speed), inr: Math.exp(Math.log(.5) / (3000 / lo(T.specs.ship.acceleration))), turn: .15 * lo(T.specs.ship.rotation) / 100, shield: lo(T.specs.shield.capacity), sreg: lo(T.specs.shield.reload), gen: lo(T.specs.generator.capacity), greg: lo(T.specs.generator.reload) };
const ships = {}, aliens = [], rocks = [], gems = [], bolts = [], log = [], joins = []; let tick = 1000, id = 100, t0 = Date.now(), n = 0, wave = 0, split = 0, looks = 0;
const addA = (c, x, y) => { const A = D.aliens[c]; aliens.push({ id: id++, c, x: wr(x), y: wr(y), vx: 0, vy: 0, r: 0, hp: at(A.shield, 0), max: at(A.shield, 0), rad: A.rad * at(A.scale, 0) * .8, next: tick + 60 }); };
const swarm = () => { for (let i = 0; i < 10; i++) addA(10 + i % 2, (Math.random() - .5) * 160, (Math.random() - .5) * 160); };
for (let i = 0; i < 20; i++) rocks.push({ id: id++, x: (Math.random() - .5) * 320, y: (Math.random() - .5) * 320, vx: .03, vy: .02, size: 40, hp: 40 });
const pk = (len, f) => { const b = Buffer.alloc(len); f(b); return b; }, all = b => Object.values(ships).forEach(s => { try { s.ws.send(b); } catch (e) {} });
const volley = (who, gen, L) => all(pk(8 + 32 * L.length, b => { b[0] = 100; b[1] = who; b.writeUInt16LE(gen | 0, 2); b.writeUInt32LE(tick, 4); L.forEach((q, i) => { const o = 8 + 32 * i; [q.x0, q.y0, 0, q.vx, q.vy, q.S].forEach((v, j) => b.writeFloatLE(v, o + 4 * j)); b.writeUInt16LE(q.id, o + 24); b.writeFloatLE(q.a, o + 26); b[o + 30] = 1; b[o + 31] = q.d; }); }));
const fly = b => { b.age += 1 / 60; const d = b.S * (1 - Math.exp(-b.age / 2)); b.x = wr(b.x0 + Math.cos(b.a) * d + 60 * b.vx * b.age); b.y = wr(b.y0 + Math.sin(b.a) * d + 60 * b.vy * b.age); return b.age < 2; };
const each = (l, f) => { for (let i = l.length - 1; i >= 0; i--) if (!f(l[i])) l.splice(i, 1); };
const drop = (x, y, v) => { const g = { id: id++ & 65535, x, y, v, t: tick }; gems.push(g); all(pk(24, b => { b[0] = 120; b.writeUInt32LE(tick, 1); b[5] = v; b.writeUInt16LE(g.id, 6); b.writeFloatLE(x, 8); b.writeFloatLE(y, 12); })); };
function step() {
  tick++;
  const S = Object.values(ships).filter(s => s.alive);
  S.forEach(s => { C.phys(s, (s.word % 4096) * Math.PI / 180, !!(s.word & 4096), !!(s.word & 16384)); s.x = wr(s.x); s.y = wr(s.y); s.shield = Math.min(sp.shield, s.shield + sp.sreg / 60); s.gen = Math.min(sp.gen, s.gen + sp.greg / 60);
    if (s.word & 8192 && tick >= s.next && s.gen >= 20) { s.gen -= 20; s.next = tick + 12; s.shots++; const q = { by: s, id: id++ & 65535, x0: s.x, y0: s.y, a: s.r, S: 160, vx: s.vx, vy: s.vy, age: 0, d: 20 }; bolts.push(q); volley(s.id, s.gen, [q]); } });
  each(bolts, b => { if (!fly(b)) return false;
    if (b.by) { for (const a of aliens) if (hy(wr(b.x - a.x), wr(b.y - a.y)) < a.rad) { a.hp -= b.d; b.by.hits++; a.last = b.by; return false; } for (const r of rocks) if (hy(wr(b.x - r.x), wr(b.y - r.y)) < 4) { r.hp -= b.d; return false; } return true; }
    for (const s of S) if (s.alive && hy(wr(b.x - s.x), wr(b.y - s.y)) < T.radius * .8) { s.shield -= b.d; all(pk(13, q => { q[0] = 101; q.writeUInt16LE(b.id, 2); q.writeFloatLE(b.x, 4); q.writeFloatLE(b.y, 8); q[12] = s.id; })); if (s.shield < 0) { s.gems += s.shield; s.shield = 0; if (s.gems < 0) kill(s); } return false; } return true; });
  each(aliens, a => { if (a.hp > 0) return true; a.last.kills++; all(pk(8, b => { b[0] = 222; b.writeUInt16LE(a.id, 2); b.writeUInt16LE(a.last.id, 4); b.writeUInt16LE(10, 6); })); for (let i = 0; i < 3; i++) drop(a.x + i * 2 - 2, a.y, 5); return false; });
  each(rocks, r => { if (r.hp > 0) return true; all(pk(4, b => { b[0] = 112; b.writeUInt16LE(r.id, 2); })); drop(r.x, r.y, 6); drop(r.x + 2, r.y, 6); return false; });
  each(gems, g => { for (const s of S) if (s.gems < 320 && hy(wr(g.x - s.x), wr(g.y - s.y)) < T.radius + 2) { s.gems = Math.min(320, s.gems + g.v); s.got += g.v; all(pk(4, b => { b[0] = 121; b[1] = s.id; b.writeUInt16LE(g.id, 2); })); return false; } return tick - g.t < 600; });
  if (!aliens.length && S.length && Date.now() - t0 > PRE * 1000) { wave++; swarm(); }
  aliens.forEach(a => { const s = S.slice().sort((p, q) => hy(wr(p.x - a.x), wr(p.y - a.y)) - hy(wr(q.x - a.x), wr(q.y - a.y)))[0]; if (!s) return; const A = D.aliens[a.c], dx = wr(s.x - a.x), dy = wr(s.y - a.y), d = hy(dx, dy), to = Math.atan2(dy, dx) + (d < 25 ? 2 : 0), v = .004 * at(A.speed, 0); a.r += Math.atan2(Math.sin(to - a.r), Math.cos(to - a.r)) * .05; a.vx += (Math.cos(a.r) * v - a.vx) * .04; a.vy += (Math.sin(a.r) * v - a.vy) * .04; a.x = wr(a.x + a.vx); a.y = wr(a.y + a.vy);
    if (tick > s.safe && tick >= a.next && d < 55) { a.next = tick + 60 / at(A.rate, 0); const b = { id: id++ & 65535, x0: a.x, y0: a.y, a: Math.atan2(dy, dx) + (Math.random() - .5) * .2, S: at(A.laser_speed, 0), vx: 0, vy: 0, age: 0, d: at(A.damage, 0) }; bolts.push(b); volley(0, 120, [b]); } });
}
function kill(s) { s.alive = false; s.deaths++; all(pk(13, q => { q[0] = 150; q[1] = s.id; q[12] = 30; })); }
const stranger = () => E.STRANGER && Date.now() - t0 > E.STRANGER * 1000;
function news() {
  const now = Date.now(); for (; n < (now - t0) * .06; n++) step();
  const L = Object.values(ships).filter(s => s.in);
  L.forEach(me => { const send = (len, f) => { try { me.ws.send(pk(len, f)); } catch (e) {} };
    L.forEach(s => send(56, b => { b[1] = s.id; b[2] = (s.alive ? 1 : 0) | (s.word & 4096 ? 2 : 0) | 12; b[3] = 40; b.writeUInt32LE(Math.round(tick * 1000 / 60), 4); b.writeUInt32LE(tick, 8); b.writeUInt16LE(s.word % 4096, 12); b.writeUInt16LE(CODE, 14); [s.x, s.y, s.vx, s.vy, s.r, 0].forEach((v, i) => b.writeFloatLE(v, 16 + 4 * i)); b[41] = 100; b.writeUInt16LE(Math.max(0, s.shield) | 0, 42); b.writeUInt16LE(s.gen | 0, 44); b.writeUInt16LE(s.gems | 0, 46); }));
    aliens.forEach(a => { if (hy(wr(a.x - me.x), wr(a.y - me.y)) < 90) send(39, q => { q[0] = 220; q[1] = a.c; q.writeUInt16LE(a.id, 2); q[4] = Math.max(1, a.hp / a.max * 255) | 0; q.writeUInt32LE(tick, 6); [a.x, a.y, a.vx, a.vy, a.r, 0, a.r].forEach((v, i) => q.writeFloatLE(v, 10 + 4 * i)); }); });
    rocks.forEach(r => { if (hy(wr(r.x - me.x), wr(r.y - me.y)) < 90) send(25, q => { q[0] = 111; q[1] = r.size; q.writeUInt16LE(r.id, 2); q.writeUInt32LE(tick, 4); [r.x, r.y, r.vx, r.vy].forEach((v, i) => q.writeFloatLE(v, 8 + 4 * i)); }); });
    send(10 + 5 * (rocks.length + aliens.length), q => { q[0] = 206; q[1] = wave; q.writeUInt16LE(rocks.length, 6); q.writeUInt16LE(aliens.length, 8); rocks.concat(aliens).forEach((r, i) => { const o = 10 + 5 * i; q.writeUInt16LE(r.id, o); q[o + 2] = 40; q.writeInt8(Math.max(-128, Math.min(127, r.x / HALF * 128 | 0)), o + 3); q.writeInt8(Math.max(-128, Math.min(127, r.y / HALF * 128 | 0)), o + 4); }); });
    const R = L.map(s => [s.id, s.x, s.y]).concat(stranger() ? Array.from({ length: +E.STRANGERS || 1 }, (_, i) => [60 + i, 50 + 9 * i, 50]) : []); send(2 + 8 * R.length, q => { q[0] = 200; q[1] = R.length; R.forEach((s, i) => { const o = 2 + 8 * i; q[o] = s[0]; q.writeInt8(s[1] / HALF * 127 | 0, o + 1); q.writeInt8(s[2] / HALF * 127 | 0, o + 2); q[o + 3] = 1 | 3 << 5; q[o + 7] = 1; }); }); });
}
let next = 7;
function server(ws) {
  let s = null; const js = (name, data) => ws.send(JSON.stringify({ name, data }));
  // (POW=<bits>: the server's join puzzle, as the live one sends it; the answer is checked)
  const ch = E.POW ? { c: 'mock' + (Math.random() * 1e9 | 0), d: +E.POW } : null; if (ch) setTimeout(() => js('challenge', ch), 50);
  ws.onMessage(m => { if (typeof m !== 'string') return; if (/^\d+$/.test(m)) { if (s) { s.word = +m; s.words++; } return; } if (m === 'ping') return ws.send('pong'); let j; try { j = JSON.parse(m); } catch (e) { return; }
    if (j.name === 'ojct:4' && !s) { const d = j.data, L = Object.values(ships); let pow = null; if (ch) { const q = d.pow, h = q && require('crypto').createHash('sha256').update(q.c + ':' + q.n).digest(); pow = !!q && q.c === ch.c && h.readUInt32BE(0) >>> (32 - ch.d) === 0; } joins.push({ t: +((Date.now() - t0) / 1000).toFixed(1), pow,  name: d.player_name, mode: d.mode, pref: d.preferred, key: d.ecp_key || null });
      if (wave > 0) { js('cannot_join', {}); ws.close(); return; }
      if (E.LIMIT && L.length >= +E.LIMIT) { js('error', 'Too many players from your network are already in this game.'); ws.close(); return; }
      s = { id: next++, ws, name: d.player_name, word: 0, words: 0, x: L.length * 12, y: 0, vx: 0, vy: 0, r: 0, stun: 0, fric: 1, top: sp.top, inr: sp.inr, turn: sp.turn, shield: sp.shield, gen: sp.gen, gems: 0, alive: true, next: 0, safe: tick + 300, shots: 0, hits: 0, kills: 0, deaths: 0, got: 0, in: false }; ships[s.id] = s;
      js('welcome', { version: 92, seed: 4994, size: 2 * HALF, systemid: SYS, region: 'Europe', mode: { id: 'invasion', map_size: 32, rcs_toggle: true, max_level: 7, crystal_capacity: [20, 80, 180, 320, 500, 720, 980, 1280] } }); }
    else if (j.name === 'enter' && s) js('entered', { shipid: s.id, team: 0 });
    else if (j.name === 'respawn' && s) { s.in = true; if (!s.alive) Object.assign(s, { alive: true, shield: sp.shield, gems: 0, x: 0, y: 0, vx: 0, vy: 0, safe: tick + 300 }); } });
  ws.onClose(() => { if (s) { s.leftAt = (Date.now() - t0) / 1000 | 0; log.push(s); delete ships[s.id]; } });
}
(async () => {
  const sim = [{ location: 'Europe', address: '10.0.0.1:3002', systems: [{ name: 'Alpha', id: SYS, mode: 'invasion', players: 1, survival: false, time: 60, unlisted: false, open: true }] }];
  setInterval(() => { sim[0].systems[0].open = wave === 0; }, 200); if (E.UNLISTED) sim[0].systems[0].id = 999;
  const L = await M.launch({ client: CL, server, sim, viewport: { width: 1100, height: 640 }, args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'], wait: 4000, preInit: (E.HIDE ? "(function(){var H=function(){try{return !!window.top.__hid}catch(e){return false}},r=window.requestAnimationFrame.bind(window),si=window.setInterval.bind(window);Object.defineProperty(document,'hidden',{get:H,configurable:true});window.requestAnimationFrame=function(f){return r(function g(t){if(H())return setTimeout(function(){r(g)},200);f(t)})};window.setInterval=function(f,ms){var a=0;return si(function(){var n=Date.now();if(H()&&n-a<1000)return;a=n;f()},ms)}})();" : "") + "try{localStorage.setItem('STUDIO_crossover','0');localStorage.setItem('STUDIO_inv',JSON.stringify({warned:true}));localStorage.setItem('STUDIO_fastctl','1')}catch(e){}; (function(){ // (a number is sent as text, as a real socket does)\nvar S=WebSocket.prototype.send;WebSocket.prototype.send=function(d){return S.call(this,typeof d==='number'?String(d):d)}})();" });
  const p = L.page; await p.evaluate(m => { if (!m) __synInv.set(true); __synSquad.set(true); }, E.MANUAL);
  await p.evaluate(() => document.querySelector('#play').click()); t0 = Date.now(); n = 0; setInterval(news, 50);
  const see = () => p.evaluate(() => ({ note: __synSquad.note, wings: __synSquad.wings.map(w => w.n + ':' + w.st + (w.why ? '(' + w.why + ')' : '')), m: Object.entries(__synSquad.m).map(([k, m]) => k + ':' + m.id + ' ' + m.st + ' tgt ' + m.target), mates: __synInv.I && __synInv.I.mates && __synInv.I.mates.length }));
  const poll = setInterval(async () => { try { const t = await p.evaluate(() => Object.values(__synSquad.m).filter(m => m.alive && m.target != null).map(m => m.target)); if (t.length > 1) { looks++; if (new Set(t).size === t.length) split++; } } catch (e) {} }, 500);
  if (E.BAD) await p.evaluate(() => { const i = setInterval(() => { const w = __synSquad.wings[0]; if (w && w.el) { clearInterval(i); w.st = 'refused'; w.why = 'its window failed (test)'; } }, 20); });
  let over = false, w0 = null; const words = () => Object.fromEntries(log.concat(Object.values(ships)).map(s => [s.id, s.words]));
  for (let i = 0; i < 5; i++) { await p.waitForTimeout(SECS * 200); console.log(((Date.now() - t0) / 1000 | 0) + 's', JSON.stringify(await see())); if (E.OVER && i === 2 && !over) { over = true; const f = p.frames().find(f => /yc-wing:1/.test(f.name())); await f.evaluate(() => location.reload()); }
    if (i === 2 && (E.LEADOUT || E.HIDE)) { w0 = words(); if (E.HIDE) await p.evaluate(() => { window.__hid = true; }); if (E.LEADOUT) console.log('lead out:', await p.evaluate(() => { const g = window.__sbGameObj || Object.values((window.module && module.exports.settings) || {}).find(x => x && x.killed && x.mode); if (!g) return 'no game'; g.killed(0, true, { score: 1, kills: 0, deaths: 3, wave: 1, gameover: true, mode: 'invasion' }); return 'ok'; })); } }
  if (w0) { const w1 = words(); console.log('words sent since:', JSON.stringify(Object.fromEntries(Object.keys(w1).map(k => [k, w1[k] - (w0[k] || 0)])), null, 0), 'over', SECS * .4, 's'); console.log('bg ticks', JSON.stringify(await Promise.all(p.frames().map(f => f.evaluate(() => window.__ycBg && window.__ycBg.ticks).catch(() => null))))); }
  await p.screenshot({ path: OUT + '/squad.png' }); clearInterval(poll);
  if (E.REC) { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.evaluate(() => __synInv.saveRec())]); await dl.saveAs(E.REC); }
  console.log('joins', JSON.stringify(joins)); log.concat(Object.values(ships)).forEach(s => console.log(' ', s.id, s.name, 'words', s.words, 'shots', s.shots, 'hits', s.hits, 'kills', s.kills, 'gems', s.got, 'deaths', s.deaths, s.leftAt != null ? 'left at ' + s.leftAt + 's' : ''));
  console.log('all on different targets', split, 'of', looks, 'looks | errors', L.errs().slice(0, 4).join(' | ') || 'none'); await L.browser.close(); process.exit(0);
})();
