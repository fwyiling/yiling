// Reads a match recording (the panel's "Save file", .sbrec.gz) and prints what
// the server really did: each wave's rocks and aliens, how each alien moves,
// what rocks and aliens drop, and what was left when the next wave came.
//   node read-rec.js <file> [half map, if the file doesn't say]
const fs = require('fs'), zlib = require('zlib'), D = require('./ships.json');
let f = fs.readFileSync(process.argv[2]); if (f[0] === 31 && f[1] === 139) f = zlib.gunzipSync(f);
const nl = f.indexOf(10), H = JSON.parse(f.subarray(0, nl)), HALF = H.half || +process.argv[3] || 150, hy = Math.hypot;
const wr = d => ((d + HALF) % (2 * HALF) + 2 * HALF) % (2 * HALF) - HALF, med = a => { a = a.slice().sort((x, y) => x - y); return a.length ? +a[a.length >> 1].toFixed(2) : null; };
const GUN = { 10: 'Rockets', 11: 'Missiles', 12: 'Torpedo', 20: 'Space Mines', 21: 'Heavy Mines', 40: 'Mining Pod', 41: 'Attack Pod', 42: 'Defense Pod', 90: 'Power Cells', 91: 'Shield Cells' };
let o = nl + 1; console.log('client', H.client, 'half map', HALF);
H.matches.forEach((M, mi) => {
  const end = o + M.bytes, waves = [], al = {}, kinds = {}, rocks = {}, gone = [], drops = {}, shots = {}, fired = {}; let me = null, w = null, n = 0, last = 0, deaths = 0, picked = 0;
  for (; o + 6 <= end;) {
    const ms = f.readUInt32LE(o), len = f.readUInt16LE(o + 4), b = f.subarray(o + 6, o + 6 + len); o += 6 + len; n++; last = ms;
    if (b[0] === 206) { const nr = b.readUInt16LE(6), na = b.readUInt16LE(8); if (!w || b[1] !== w.n) { if (w) w.end = { ms, rocks: w.r, aliens: w.a }; w = { n: b[1], ms, rocks: nr, aliens: na, kinds: {} }; waves.push(w); } w.r = nr; w.a = na; w.maxA = Math.max(w.maxA || 0, na); w.maxR = Math.max(w.maxR || 0, nr); if (!na && w.maxA && !w.clear) w.clear = ms; }
    else if (b[0] === 0 && len >= 48) { if (b[1] === (me ? me.id : b[1])) me = { id: b[1], x: b.readFloatLE(16), y: b.readFloatLE(20) }; }
    else if (b[0] === 220) {
      const id = b.readUInt16LE(2), c = b[1], l = b[5], A = al[id] = al[id] || { c, l, n: 0 }, K = kinds[c + ':' + l] = kinds[c + ':' + l] || { n: 0, v: [], d: [], dashD: [], turn: [], kills: 0 };
      if (!A.n++) { K.n++; if (w) w.kinds[c + ':' + l] = (w.kinds[c + ':' + l] || 0) + 1; }
      A.x = b.readFloatLE(10); A.y = b.readFloatLE(14); K.v.push(60 * hy(b.readFloatLE(18), b.readFloatLE(22)));
      if (me) { const dx = wr(me.x - A.x), dy = wr(me.y - A.y), d = hy(dx, dy), t = b.readFloatLE(34) - Math.atan2(dy, dx); K.d.push(d); K.turn.push(Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) * 180 / Math.PI); if (c === 16) { const go = b[38] & 1; if (go && !A.go) K.dashD.push(d); if (!go && A.go) (K.dashT = K.dashT || []).push((ms - A.goAt) / 1000); if (go && !A.go) A.goAt = ms; A.go = go; } }
    }
    else if (b[0] === 222) { const A = al[b.readUInt16LE(2)]; if (A) { kinds[A.c + ':' + A.l].kills++; gone.push({ ms, x: A.x, y: A.y, k: D.aliens[A.c] ? D.aliens[A.c].name + ' ' + (A.l + 1) : 'alien ' + A.c }); } }
    else if (b[0] === 111) rocks[b.readUInt16LE(2)] = { x: b.readFloatLE(8), y: b.readFloatLE(12), s: b[1] };
    else if (b[0] === 112) { const r = rocks[b.readUInt16LE(2)]; if (r) gone.push({ ms, x: r.x, y: r.y, k: 'rock' }); }
    else if (b[0] === 120 || b[0] === 184) { const g = b[0] === 120, x = b.readFloatLE(8), y = b.readFloatLE(12); let best = null; for (let i = gone.length - 1; i >= 0 && ms - gone[i].ms < 1500; i--) { const d = hy(wr(gone[i].x - x), wr(gone[i].y - y)); if (d < 25 && (!best || d < best.d)) best = { d, k: gone[i].k }; } const q = drops[best ? best.k : 'unknown'] = drops[best ? best.k : 'unknown'] || { gems: 0, guns: {} }; if (g) q.gems += b[5]; else q.guns[GUN[b[1]] || b[1]] = (q.guns[GUN[b[1]] || b[1]] || 0) + 1; }
    else if (b[0] === 183) picked++;
    else if (b[0] === 150 && me && b[1] === me.id) deaths++;
    else if (b[0] === 251) { const j = JSON.parse(b.subarray(1)); if (j.name === '1gjk3') fired[GUN[j.data.type] || j.data.type] = (fired[GUN[j.data.type] || j.data.type] || 0) + 1; }
  }
  o = end; const nm = k => { const [c, l] = k.split(':'); return (D.aliens[c] ? D.aliens[c].name : 'alien ' + c) + ' ' + (+l + 1); };
  console.log(`\nmatch ${mi + 1}: ${(last / 1000).toFixed(0)} s, ${n} packets${M.full ? ' (cut: full)' : ''}, deaths ${deaths}, weapons picked ${picked}, fired ${JSON.stringify(fired)}, other packets ${JSON.stringify(M.other)}`);
  waves.forEach(v => console.log(`  wave ${v.n} at ${(v.ms / 1000).toFixed(0)}s: ${v.maxA} aliens, ${v.maxR} rocks | seen ${Object.entries(v.kinds).map(([k, c]) => c + ' ' + nm(k)).join(', ')}${v.clear ? ' | aliens gone at ' + (v.clear / 1000).toFixed(0) + 's' : ''}${v.end ? ` | next wave with ${v.end.rocks} rocks, ${v.end.aliens} aliens left` : ''}`));
  Object.entries(kinds).forEach(([k, K]) => console.log(`  ${nm(k)}: seen ${K.n}, killed ${K.kills}, speed ${med(K.v)} (top ${Math.max(...K.v).toFixed(0)}) /s, distance to me ${med(K.d)}, heading off me ${med(K.turn)} deg${K.dashD.length ? `, dashes ${K.dashD.length} from ${med(K.dashD)} away for ${med(K.dashT || [])} s` : ''}`));
  const ct = {}; gone.forEach(g => ct[g.k] = (ct[g.k] || 0) + 1);
  Object.entries(drops).forEach(([k, q]) => console.log(`  drops from ${k} (${ct[k] || 0} destroyed): ${(q.gems / Math.max(1, ct[k] || 1)).toFixed(1)} gems each, weapons ${JSON.stringify(q.guns)}`));
});
