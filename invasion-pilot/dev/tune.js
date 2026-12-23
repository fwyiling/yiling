// Searches InvCore.TU on the real waves (waves.js), each from the ship you'd
// be in by then. Forks workers; a line a round to the log. Copy what you keep
// into TU, and check it on other matches first (CHECK).
//   node tune.js <seconds> [log]     CORE=<invcore.js> CHECK='{"ttd":5}' node tune.js 0
const { run, C } = require('./sim.js'), cp = require('child_process'), fs = require('fs');
const H = [2, 2, 2, 3, 1, 1, 0, 1], F = [6, 6, 6, 6, 4, 6, 3, 4];
const SC = [[2, 402], [3, 503], [4, 503], [5, 604, H], [6, 604, H], [7, 604, H], [8, 604, F], [9, 604, F], [10, 604, F]];
const W = require('./waves.js').W;
const D = require('./ships.json'), HP = W.map(w => w.at.reduce((p, g) => p + g[2].reduce((q, [c, l, n]) => q + n * [].concat(D.aliens[c].shield)[Math.min(l, [].concat(D.aliens[c].shield).length - 1)], 0), 0));
// a wave's worth: the share of its aliens' shield shot down, its gems taken
// home, how long the four lives lasted
function one(seed, i) { const [wave, ship, lvl] = SC[i], x = run(seed + i * 31, 170, false, { wave, ship, lvl }), k = Math.min(1, (x.hpk || 0) / HP[wave - 1]); return { s: 10 * k + 4 * Math.min(1, x.gems / W[wave - 1].gems) + (x.done ? 4 : 0) + 4 * (x.over ? x.secs / 170 : 1) - 2.5 * x.deaths, d: x.deaths, done: x.done, t: x.secs, k }; }
if (process.send) { const base = { ...C.TU }; process.on('message', m => { Object.assign(C.TU, base, m.P); process.send({ id: m.id, i: m.i, r: one(m.seed, m.i) }); }); return; }
const N = Math.max(2, require('os').cpus().length), kids = Array.from({ length: N }, () => cp.fork(__filename)), wait = [], jobs = {}; let id = 0;
kids.forEach(k => { k.free = true; k.on('message', m => { k.free = true; jobs[m.id](m); delete jobs[m.id]; pump(); }); });
function pump() { for (const k of kids) if (k.free && wait.length) { k.free = false; k.send(wait.shift()); } }
const job = (P, seed, i) => new Promise(ok => { jobs[++id] = ok; wait.push({ id, P, seed, i }); pump(); });
const score = async (P, seeds) => { const rs = await Promise.all(seeds.flatMap(s => SC.map((_, i) => job(P, s, i)))), w = {}; rs.forEach(m => { const z = w[SC[m.i][0]] = w[SC[m.i][0]] || { d: 0, n: 0, ok: 0, t: 0, k: 0 }; z.d += m.r.d; z.n++; z.ok += m.r.done ? 1 : 0; z.t += m.r.t; z.k += m.r.k; }); return { s: rs.reduce((a, m) => a + m.r.s, 0) / rs.length, d: rs.reduce((a, m) => a + m.r.d, 0) / rs.length, w }; };
const show = r => 'score ' + r.s.toFixed(2) + ' deaths/wave ' + r.d.toFixed(2) + ' | ' + Object.entries(r.w).map(([k, z]) => `w${k} ${(z.d / z.n).toFixed(1)}d ${(100 * z.k / z.n).toFixed(0)}% ${(z.t / z.n).toFixed(0)}s`).join(', ');
(async () => {
  if (process.env.CHECK) { const sd = (process.env.SEEDS || '50000,60000').split(',').map(Number); console.log(process.env.CHECK, show(await score(JSON.parse(process.env.CHECK), sd))); process.exit(0); }
  const log = process.argv[3] || '/tmp/inv-tune.log', end = Date.now() + 1000 * +process.argv[2], g = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.283 * Math.random());
  const fixed = new Set(['early', 'first', 'grabD', 'sure', 'rocks', 'mine', 'big', 'res']), keys = Object.keys(C.TU).filter(k => !fixed.has(k) && C.TU[k] > 0); let best = {}, sig = .3, gen = 0;
  while (Date.now() < end) {
    const seeds = [1000 + gen * 977], pop = [best]; while (pop.length < 8) { const P = { ...best }; keys.forEach(k => { if (Math.random() < .3) P[k] = +((P[k] ?? C.TU[k]) * Math.exp(sig * g())).toPrecision(3); }); pop.push(P); }
    const rs = await Promise.all(pop.map(P => score(P, seeds))); let b = 0; rs.forEach((r, i) => { if (r.s > rs[b].s + (b ? 0 : .4)) b = i; });
    if (b) best = pop[b]; else sig = Math.max(.12, sig * .93); gen++;
    fs.appendFileSync(log, `${gen} sig ${sig.toFixed(2)} base ${rs[0].s.toFixed(2)} best ${rs[b].s.toFixed(2)} ${JSON.stringify(best)}\n`);
  }
  process.exit(0);
})();
