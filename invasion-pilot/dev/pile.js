// The moment after a boss died: its gems (150) sprayed about, 45 rocks in sight, no aliens.
//   node pile.js        what it got of them in 11 s, in 40 tries   (CORE, P as in sim.js; SHIP)
const W = require('./waves.js').W;
W[0] = { gems: 0, rocks: 45, at: [], box: [] };
const m = require('./sim.js');
const n = 40;
let g = 0, d = 0;
for (let i = 0; i < n; i++) {
  const x = m.run(300 + i * 77, 11, false, { wave: 1, ship: +(process.env.SHIP || 402), gems: 5, lvl: [3, 0, 0, 3, 0, 3, 3, 0], pile: 150, clean: true });
  g += x.gems; d += x.deaths;
}
console.log((process.env.T || '').padEnd(12), 'gems got per boss', (g / n).toFixed(1), 'deaths', d);
