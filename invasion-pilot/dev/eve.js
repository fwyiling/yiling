// The end of one wave into the next (wave 4's last rocks, then 90 s of wave 5), a
// squad of 3: do they meet first, and what does it get them there?
//   N=5 SEED=5 T=label node eve.js   (CORE, P as in sim.js; NEXT=5 AFTER=90)
const e = process.env, nx = +e.NEXT || 5, n = +e.N || 5, W = require('./waves.js').W;
W[nx - 2] = { gems: 200, rocks: 24, at: [[1, 1, [[10, 0, 3]]]], box: [] };
const m = require('./sim.js'); let near = [], d = 0, k = 0, g = 0, l = 0, b = 0, w = 0, c = 0;
for (let i = 0; i < n; i++) { const x = m.run((+e.SEED || 5) * 1009 + i * 97, 400, false, { team: 3, wave: nx - 1, ship: +e.SHIP || 405, gems: 75, lvl: [3, 0, 0, 2, 0, 2, 2, 0], on: true, after: +e.AFTER || 90 }); const z = x.at0; if (!z) continue; c++; near.push(x.meet[nx]); w += z.t / 60; d += x.deaths - z.d; k += x.kills - z.k; g += x.gems - z.g; l += (x.glost || 0) - z.l; b += (x.back || 0) - z.b; }
console.log((e.T || '').padEnd(8), 'apart at the start', near.join(' '), '| came after', (w / c).toFixed(0) + 's', '| deaths/ship', (d / c / 3).toFixed(2), 'kills', (k / c).toFixed(1), 'gems/ship', (g / c / 3).toFixed(0), 'lost', (l / c / 3).toFixed(0), 'had back', (b / Math.max(1, l) * 100).toFixed(0) + '%');
