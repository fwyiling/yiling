#!/usr/bin/env node
// The Yiling Client: the web client (clients/studio-client.user.js, on the
// game's own three.js r85) for Tampermonkey, as clients/yiling-client.user.js:
//   - named Yiling Client (its own userscript header; the panel shows it)
//   - without the GENESIS crossover: every block marked <app-only> ...
//     </app-only> in the source is left out (the connection, its keys, its
//     panel rows)
//   - without comments (esbuild's output, then the comments it keeps inside
//     arrays and objects, cut where acorn finds them)
//   node tools/build-yiling.js
const fs = require("fs"), path = require("path");
const esbuild = require("esbuild"), acorn = require("acorn");
const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "clients/studio-client.user.js"), "utf8");
const end = src.indexOf("// ==/UserScript==") + "// ==/UserScript==".length;
const version = (src.match(/@version\s+(\S+)/) || [])[1] || "0";

// 1. the app-only blocks out
let body = src.slice(end);
const before = body.length;
body = body.replace(/^[ \t]*\/\/ <app-only>[^\n]*\n[\s\S]*?^[ \t]*\/\/ <\/app-only>[^\n]*\n/gm, "");
if (/<app-only>|<\/app-only>/.test(body)) throw new Error("an <app-only> block isn't closed");
if (/supabase|8db7db49/i.test(body)) throw new Error("GENESIS crossover code is still in");

// 2. its name, before anything reads it
body = 'window.__studioBrand = "YILING CLIENT";\n' + body;

// 3. no comments
let code = esbuild.transformSync(body, { loader: "js", legalComments: "none", charset: "ascii" }).code.replace(/\/\* @__PURE__ \*\/ /g, "");
const cuts = [];
acorn.parse(code, { ecmaVersion: "latest", onComment: (b, t, s, e) => cuts.push([s, e]) });
for (let i = cuts.length - 1; i >= 0; i--) {
  let [s, e] = cuts[i];
  const ls = code.lastIndexOf("\n", s - 1) + 1, le = code.indexOf("\n", e);
  // (a line that was only the comment goes too)
  if (!code.slice(ls, s).trim() && !code.slice(e, le < 0 ? code.length : le).trim()) { s = ls; e = le < 0 ? code.length : le + 1; }
  code = code.slice(0, s) + code.slice(e);
}
const left = [];
acorn.parse(code, { ecmaVersion: "latest", onComment: () => left.push(1) });
if (left.length) throw new Error(left.length + " comments left");

const header = [
  "// ==UserScript==",
  "// @name         Yiling Client",
  "// @namespace    yiling",
  "// @version      " + version,
  "// @description  Starblast.io client: smoother frames, FOV zoom and wide view, full map radar with names, big radar, ESP, Aim Assist, Dodge Assist, Duel Pilot, combat hotkeys, auto upgrade, allies & enemies marks, low-poly gems and asteroids. \\ opens the settings (with a guide).",
  "// @match        https://starblast.io/*",
  "// @run-at       document-start",
  "// @grant        none",
  "// ==/UserScript==",
  ""
].join("\n");
const out = path.join(root, "clients/yiling-client.user.js");
fs.writeFileSync(out, header + "\n" + code);
console.log("clients/yiling-client.user.js: v" + version + ", " + (before - body.length + 40) + " chars of app-only code out, " + cuts.length + " comments out, " + (header.length + code.length) + " chars");
