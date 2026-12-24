// Outnumbered, shield gone, 100 gems just knocked out of it (as at 1605 s of
// the 2026-12-24 15:47 recording: two orange Piranhas, two small, three Crabs):
// does it live 25 s, and what does it get back?   N=60 T=label node rescue.js  (CORE, P as in sim.js; TEAM)
const W = require('./waves.js').W;
W[4] = { gems: 0, rocks: 25, at: [[0, 1, [[16, 1, 2], [16, 0, 2], [11, 2, 1], [11, 1, 2]]]], box: [] };
const m = require('./sim.js'), e = process.env, n = +e.N || 60;
let d = 0, b = 0, l = 0, g = 0, k = 0;
for (let i = 0; i < n; i++) { const x = m.run((+e.SEED || 1) * 5077 + i * 131, 34, false, { team: +e.TEAM || 1, wave: 5, ship: 405, gems: 60, lvl: [3, 0, 0, 2, 0, 2, 2, 0], low: 100 }); d += x.deaths > 0 ? 1 : 0; b += x.back || 0; l += x.glost || 0; g += x.gems; k += x.kills; }
console.log((e.T || '').padEnd(16), 'died', (100 * d / n).toFixed(0) + '%', '| knocked out', (l / n).toFixed(0), 'had back', (b / n).toFixed(0), '| all gems got', (g / n).toFixed(0), '| kills', (k / n).toFixed(1));
