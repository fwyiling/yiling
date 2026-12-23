// Does the client still find every scrambled game name on a page?
//   node tools/check-names.js <page.html> [<page.html> ...]
// Prints each page's names, and exits 1 if any name wasn't found.
const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "../clients/studio-client.user.js"), "utf8");
const m = /\/\/ <game-names>\n([\s\S]*?)\/\/ <\/game-names>/.exec(src);
const { GN, findGameNames } = new Function(m[1] + "\nreturn { GN: GN, findGameNames: findGameNames };")();
let bad = 0;
for (const f of process.argv.slice(2)) {
  const t = Date.now(), R = findGameNames(fs.readFileSync(f, "utf8")), all = Object.keys(GN);
  const lost = all.filter(k => !R.names[k]);
  console.log(`${f}: ${all.length - lost.length} of ${all.length} found in ${Date.now() - t} ms${lost.length ? ", NOT FOUND: " + lost.join(", ") : ""}`);
  console.log("  " + all.map(k => k + "=" + R.names[k]).join(" "));
  if (lost.length) bad = 1;
}
process.exit(bad);
