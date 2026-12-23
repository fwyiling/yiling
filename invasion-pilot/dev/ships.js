// node ships.js: the game's ship and alien tables (from ../../index.js) into ships.json for sim.js
const fs = require('fs'), s = fs.readFileSync(__dirname + '/../../index.js', 'utf8');
function objAt(j) { let d = 0, k = j; for (; k < s.length; k++) { if (s[k] === '{') d++; if (s[k] === '}' && --d === 0) break; } return new Function('return ' + s.slice(j, k + 1))(); }
const T = {}, lv = [];
let end = s.indexOf('BATTLE_SHIP_TYPES=new');
for (const m of s.matchAll(/\.add\((?=\{name:"[^"]+",level:\d)/g)) { if (end > 0 && m.index > end) break; const t = objAt(m.index + 5); T[t.code] = t; }
for (const c in T) (lv[T[c].level] = lv[T[c].level] || []).push(T[c]);
lv.forEach(l => l && l.sort((a, b) => a.model - b.model));
// (the game's own ShipTypes.next)
function next(t) {
  if (t.next) return t.next.filter(c => T[c]);
  const n = lv[t.level + 1]; if (!n) return [];
  const a = Math.max(0, Math.round((t.model - 1) / Math.max(1, lv[t.level].length - 1) * (n.length - 2)));
  return n.slice(a, a + 2).map(x => x.code);
}
const ships = {};
for (const c in T) { const t = T[c]; ships[c] = { name: t.name, code: t.code, level: t.level, radius: t.radius, specs: t.specs, next: next(t), lasers: t.lasers.map(l => ({ x: +l.x, y: +l.y, angle: l.angle, damage: l.damage, rate: l.rate, speed: l.speed, number: l.number || 1 })) }; }
const RAD = {}, aliens = {}, a0 = s.indexOf('(ALIEN_TYPES=new this.AlienTypes)');
for (const m of s.slice(a0, s.indexOf('alienStep(', a0)).matchAll(/\{code:(\d+),name:"/g)) { const o = objAt(a0 + m.index); const n = s.slice(a0 + m.index).match(/speed:[^}]*?(\w+):(\[[\d,]+\]|\d+),shield:/); aliens[o.code] = { name: o.name, damage: o.damage, rate: o.rate, laser_speed: o.laser_speed, speed: o.speed, accel: n ? JSON.parse(n[2]) : 150, shield: o.shield, regen: o.regen, scale: o.scale, mass: o.mass, rad: o.shape ? Math.max(...o.shape) : 6 }; }
fs.writeFileSync(__dirname + '/ships.json', JSON.stringify({ ships, aliens }));
console.log(Object.keys(ships).length + ' ships, ' + Object.keys(aliens).length + ' aliens');
