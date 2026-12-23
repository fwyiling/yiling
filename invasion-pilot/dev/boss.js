// Waves 3 (the Fortress) and 4 (the shower) on their own, from the small ships
// a real match gets there with: node boss.js <seed0> <runs>   (CORE, P)
// One process a core, each every 4th run; a run is stopped at SECS of play.
const cp = require('child_process'), [, , s0, n, part] = process.argv, SECS = +process.env.SECS || 150, J = 4;
const C = (process.env.SC || '11:402:110,11:402:20,3:402:110,4:402:20,4:503:60').split(',');
if (part != null) {
  // (wave 11: a Fortress alone, the end of wave 3 as recorded)
  require('./waves.js').W.push({ gems: 300, rocks: 28, at: [[5, 1, [[12, 0, 1]]]], box: [10, 11, 20] });
  const m = require('./sim.js'), out = [];
  C.forEach((k, c) => { const [w, ship, g] = k.split(':').map(Number); for (let i = 0; i < +n; i++) if ((c + i) % J === +part) { const x = m.run(+s0 + i * 977 + w * 31 + ship, SECS, false, { wave: w, ship, gems: g }); out.push({ c, d: x.deaths, t: x.secs, dn: x.done ? 1 : 0, g: x.gems, hp: x.hpk || 0, dm: x.dmg, by: x.by, st: x.states, bk: x.bigK || 0, up: x.ups.length }); } });
  process.stdout.write(JSON.stringify(out));
} else Promise.all([0, 1, 2, 3].map(j => new Promise((ok, no) => cp.execFile(process.execPath, [__filename, s0, n, j], { maxBuffer: 1e8 }, (e, o) => e ? no(e) : ok(JSON.parse(o)))))).then(L => {
  L = L.flat(); const sum = (l, f) => l.reduce((a, x) => a + f(x), 0), o = []; let D = 0, K = 0;
  const top = (l, f, q) => { const z = {}; l.forEach(x => { for (const b in x[f]) z[b] = (z[b] || 0) + x[f][b]; }); const S = Object.values(z).reduce((a, b) => a + b, 0); return Object.entries(z).sort((a, b) => b[1] - a[1]).slice(0, 5).map(e => e[0] + ' ' + (q ? (100 * e[1] / S | 0) + '%' : 'x' + e[1])).join(', '); };
  C.forEach((k, c) => { const l = L.filter(x => x.c === c), N = l.length; D += sum(l, x => x.d) / N; K += sum(l, x => x.dn) / N; o.push(`  w${k}g: ${(sum(l, x => x.d) / N).toFixed(2)} deaths, boss killed ${sum(l, x => x.bk)}/${N}, cleared ${sum(l, x => x.dn)}, ships ${sum(l, x => x.up)}, ${sum(l, x => x.t) / N | 0}s, dmg ${sum(l, x => x.dm) / N | 0}, gems ${sum(l, x => x.g) / N | 0} | ${top(l, 'by')} | ${top(l, 'st', 1)}`); });
  console.log((process.env.TAG || '').padEnd(8), 'deaths a wave', (D / C.length).toFixed(2), 'cleared', (100 * K / C.length).toFixed(0) + '%' + (process.env.Q ? '' : '\n' + o.join('\n')));
});
