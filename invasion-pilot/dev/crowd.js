// One wave flown by a squad spread over the map (the state of the 2026-12-24
// 15:47 recording: Pioneers, 75 gems), and what became of the gems hits took:
//   W=5 TEAM=3 N=8 SEED=1 T=label node crowd.js   (CORE, P, NOSPILL as in sim.js; SHIP LV G SECS)
// together = share of the time a mate is within 45; deaths and gems are per ship, "had back" = of the gems knocked out, picked up again (by any of them)
// W=16 is wave 5 without its Chickens: the swarm and the Hirsutes, from the start
const WV = require('./waves.js').W; WV[15] = { gems: 1200, rocks: 30, star: 1, at: [[0, 25, [[16, 1, 8], [11, 2, 6], [14, 0, 8]]], [45, 1, [[15, 0, 2]]]], box: [41, 42] };
const m = require('./sim.js'), e = process.env, n = +e.N || 8, T = +e.TEAM || 3;
let d = 0, l = 0, b = 0, g = 0, k = 0, s = 0, done = 0, bk = 0, mt = 0, mn = 0; const by = {};
for (let i = 0; i < n; i++) {
  const x = m.run((+e.SEED || 1) * 7919 + i * 977, +e.SECS || 200, false, { team: T, wave: +e.W || 5, ship: +e.SHIP || 405, gems: +(e.G || 75), lvl: (e.LV || '30020220').split('').map(Number) });
  d += x.deaths; l += x.glost || 0; b += x.back || 0; g += x.gems; k += x.kills; s += x.secs; done += x.done ? 1 : 0; bk += x.bigK || 0; mt += x.mt || 0; mn += x.mn || 0; for (const q in x.by) by[q] = (by[q] || 0) + x.by[q];
}
console.log(JSON.stringify({ T: e.T || '', n, d: +(d / n / T).toFixed(2), got: g / n / T | 0, lost: l / n / T | 0, back: +(b / Math.max(1, l)).toFixed(2), kills: +(k / n).toFixed(1), secs: s / n | 0, together: +(mt / Math.max(1, mn)).toFixed(2), done, big: +(bk / n).toFixed(2), by: e.BY ? by : undefined }));
