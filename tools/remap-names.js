#!/usr/bin/env node
// When Starblast changes its game code, this renames the game's scrambled
// names in the client to match. Two styles so far: IlO01 (five of I l O 0 1,
// to 2026-12-22) and six letters and digits with at least one digit
// (OfZq5G, JD3jEd; from the 2026-12-22 evening release); both are read.
//
//   node tools/remap-names.js <old game page> <new game page> [client files...]
//
// The old game page is the repo's index.js (the page the client was written
// against); the new one is the page saved from https://starblast.io/. The
// game's code is the page's biggest inline script that isn't three.js.
//
// First the strict way, for a release that only reshuffled the names: the
// text between identifiers must be identical (numbers aside), the two codes
// are aligned name by name, and each old name must map to one new name.
// When the code itself changed (2026-12: the three.js r187 release, a new
// menu, new ships), the anchored way: every run of K tokens that reads the
// same in both (the game's names and short local names left out of the
// comparison) and occurs once in each is an anchor, and inside the anchors
// each old name votes for the new name in its place; the most votes wins,
// and names whose votes split are listed for a look by hand. Code that
// changed around a name can still need fixing by hand: run the mock tests.
// The client files are rewritten in one pass (no chains), only names that
// exist in the old game. Then copy the new page over index.js, so the mock
// runs the new game.
const fs = require("fs");
const [oldF, newF, ...clients] = process.argv.slice(2);
if (!oldF || !newF) { console.error("usage: remap-names.js <old page> <new page> [client files...]"); process.exit(2); }
function gameScript(f) {
  const h = fs.readFileSync(f, "utf8");
  if (!/<script/i.test(h)) return h;
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/g; let m, best = "";
  while ((m = re.exec(h))) if (!/src=/.test(m[1]) && !/three\.js 0\./.test(m[2].slice(0, 300)) && m[2].length > best.length) best = m[2];
  return best;
}
const pa = fs.readFileSync(oldF, "utf8"), pb = fs.readFileSync(newF, "utf8");
const ID = /[A-Za-z_$][\w$]*/g, OBF = { test: v => /^[IlO][IlO01]{4}$/.test(v) || /^(?=[\w$]*\d)[A-Za-z$][A-Za-z0-9$]{5,6}$/.test(v) && /[A-Za-z]/.test(v) };
let map = null, how = "";
// 1. strict
(function strict() {
  const NUM = /\d+(\.\d+)?(e[+-]?\d+)?/g, sa = pa.replace(ID, ""), sb = pb.replace(ID, "");
  if (sa.replace(NUM, "#") !== sb.replace(NUM, "#")) return;
  const ta = pa.match(ID), tb = pb.match(ID), m = {};
  if (ta.length !== tb.length) return;
  for (let i = 0; i < ta.length; i++) {
    const x = ta[i], y = tb[i];
    if (x === y) continue;
    if (OBF.test(x) && OBF.test(y)) { if (m[x] && m[x] !== y) return; m[x] = y; }
  }
  map = m; how = "strict (only names changed)";
})();
// 2. anchored
if (!map) {
  const acorn = require("acorn"), K = +(process.env.K || 24);
  const toks = src => {
    const out = [];
    for (const t of acorn.tokenizer(src, { ecmaVersion: "latest", allowHashBang: true, allowReturnOutsideFunction: true })) {
      const v = t.value != null ? String(t.value) : t.type.label, nm = t.type.label === "name";
      out.push({ v, obf: nm && OBF.test(v), n: nm && OBF.test(v) ? "\u00a7" : nm && v.length <= 2 ? "?" : (t.type.label === "string" ? "s:" : "") + v });
    }
    return out;
  };
  const A = toks(gameScript(oldF)), B = toks(gameScript(newF));
  const grams = T => { const g = new Map(); for (let i = 0; i + K <= T.length; i++) { let k = ""; for (let j = 0; j < K; j++) k += T[i + j].n + "\u0001"; const e = g.get(k); g.set(k, e === undefined ? i : -1); } return g; };
  const GA = grams(A), GB = grams(B), votes = {};
  let anchors = 0;
  for (const [k, i] of GA) {
    if (i < 0) continue;
    const j = GB.get(k);
    if (j === undefined || j < 0) continue;
    anchors++;
    for (let d = 0; d < K; d++) if (A[i + d].obf) { const o = A[i + d].v, n = B[j + d].v; (votes[o] = votes[o] || {})[n] = (votes[o][n] || 0) + 1; }
  }
  map = {};
  const split = [];
  for (const o in votes) {
    const e = Object.entries(votes[o]).sort((a, b) => b[1] - a[1]);
    map[o] = e[0][0];
    if (e.length > 1 && e[1][1] > e[0][1] * .25) split.push(o + ": " + e.slice(0, 3).map(x => x.join(" x")).join(", "));
  }
  how = "anchored (the code changed): " + anchors + " anchors of " + K + " tokens" + (split.length ? "; split votes: " + split.join(" | ") : "");
}
const changed = Object.keys(map).filter(k => map[k] !== k);
console.log(changed.length + " game names renamed, " + how);
const oldNames = new Set(gameScript(oldF).match(ID).filter(t => OBF.test(t)));
for (const f of clients) {
  const s = fs.readFileSync(f, "utf8"), used = {}, missing = {};
  const newNames = new Set(gameScript(newF).match(ID));
  const out = s.replace(/[A-Za-z_$][\w$]*/g, n => {
    if (!OBF.test(n) || !oldNames.has(n)) return n;
    if (!map[n]) { if (!newNames.has(n)) missing[n] = 1; return n; }
    if (map[n] !== n) used[n] = map[n];
    return map[n];
  });
  fs.writeFileSync(f, out);
  console.log(f + ": " + Object.keys(used).length + " names: " + Object.entries(used).map(e => e.join("->")).join(" ") +
    (Object.keys(missing).length ? " | not found in the new game (check by hand): " + Object.keys(missing).join(" ") : ""));
}
