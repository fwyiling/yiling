      /*{INVCORE*/
      // ---- InvCore: how the Invasion Pilot decides ----
      // No game objects in here: state in, keys out, so the offline simulator
      // (invasion-pilot/dev/sim.js) runs this same code. Every tick it flies a
      // few dozen choices of heading and engine 1.2 s ahead in the game's own
      // ship physics, among the aliens, their shots, the rocks and the gems,
      // and takes the cheapest.
      var InvCore = (function() {
        var PI = Math.PI;
        function hy(x, y) { return Math.sqrt(x * x + y * y); }   // (Math.hypot is several times slower)
        function wr(d, h) { var s = 2 * h; return ((d + h) % s + s) % s - h; }
        function sd(a, b) { return Math.atan2(Math.sin(a - b), Math.cos(a - b)); }
        // What each alien is, from the game's own table (ALIEN_TYPES), a value
        // per level: shield, damage a shot, shots a second, shot speed. And
        // how it's fought: keep = the distance held from it, pri = how much
        // sooner than its distance says it's picked, ram = it hits by ramming
        // front = it only shoots where it points (the table's fire kind 1), so
        // beside or behind it is safe. (Candlesticks fire 5 at once, Forks 4.)
        var AL = {
          10: { name: "Chicken", hp: [10, 20, 50, 1000], dmg: [8, 10, 15, 30], rate: [1, 2, 3, 2], keep: [24, 26, 30, 44], pri: 0 },
          11: { name: "Crab", front: 1, hp: [30, 60, 120], dmg: [8, 10, 15], rate: [5, 5, 5], keep: [28, 32, 36], pri: 8 },
          12: { name: "Fortress", hp: [1200, 2500], dmg: [15, 50], rate: [3, 2], keep: [44, 48], pri: -25 },
          13: { name: "Caterpillar", hp: [50], dmg: [1], rate: [1], keep: [18], pri: -5 },
          14: { name: "Candlestick", hp: [80, 80, 80], dmg: [20, 25, 25], front: 1, rate: [2, 3, 4], keep: [34, 36, 38], pri: 6 },
          15: { name: "Hirsute", front: 1, hp: [1500, 2500], dmg: [50, 80], rate: [2, 1.7], keep: [46, 50], pri: -25 },
          16: { name: "Piranha", hp: [40, 75, 120, 1750], dmg: [1, 1, 1, 1], rate: [.25, .5, .75, 1], keep: [36, 40, 42, 50], pri: 14, ram: [20, 35, 50, 90] },
          17: { name: "Pointu", front: 1, hp: [80, 100, 150], dmg: [5, 6, 7], rate: [6, 7, 8], keep: [34, 36, 40], pri: 8 },
          18: { name: "Fork", hp: [100, 200, 300], dmg: [60, 60, 60], front: 1, rate: [.8, 1.3, 2], keep: [34, 38, 42], pri: 4 },
          19: { name: "Saucer", hp: [1000, 2500, 4000], dmg: [120, 150, 200], rate: [.3, .4, .5], keep: [44, 48, 50], pri: -20 },
          20: { name: "Boss", hp: [5000, 10000], dmg: [200, 300], rate: [1, 1.2], keep: [48, 52], pri: -40 }
        };
        var OTHER = { name: "Alien", hp: [500], dmg: [30], rate: [1], keep: [42], pri: 0 };
        function kind(code) { return AL[code] || OTHER; }
        function lv(a, n) { return a[Math.min(n || 0, a.length - 1)]; }
        // one tick of the game's ship physics
        function phys(q, aim, up) {
          if (!(q.stun > 0)) {
            var d = sd(aim, q.r);
            if (Math.abs(d) < 5 * q.turn) q.r += d * .2; else q.r += (d > 0 ? 1 : -1) * Math.min(Math.abs(d), q.turn);
            var tx = 0, ty = 0, f = up ? q.inr : Math.pow(q.inr, q.fric);
            if (up) { tx = q.top * Math.cos(q.r); ty = q.top * Math.sin(q.r); }
            q.vx = tx + (q.vx - tx) * f; q.vy = ty + (q.vy - ty) * f;
          } else q.stun--;
          q.x += q.vx; q.y += q.vy;
        }
        // n ticks at once, near enough (the lookahead's; the heading's end over
        // the hop is the mean of where it was and is)
        function hop(q, aim, up, n) {
          var d = sd(aim, q.r), r0 = q.r;
          if (Math.abs(d) < 5 * q.turn) q.r += d * (1 - Math.pow(.8, n)); else q.r += (d > 0 ? 1 : -1) * Math.min(Math.abs(d), q.turn * n);
          var f = Math.pow(q.inr, up ? n : n * q.fric), a = (r0 + q.r) / 2, tx = up ? q.top * Math.cos(a) : 0, ty = up ? q.top * Math.sin(a) : 0, vx = q.vx, vy = q.vy;
          q.vx = tx + (vx - tx) * f; q.vy = ty + (vy - ty) * f;
          q.x += (vx + q.vx) / 2 * n; q.y += (vy + q.vy) / 2 * n;
        }
        function reach(S) { return S >= 100 ? 63 : S * (1 - Math.exp(-1)); }
        // An alien flown ahead in the game's own alien physics, from the heading
        // the server says it's turning to (target_r): its nose goes .035 of
        // the way there a tick and its speed closes on its own along the nose.
        // Where it is, and points, each `step` ticks, seen from me. A dashing
        // Piranha does 240-300 against a ship's ~110: it can't be outrun, only
        // stepped aside from. `at`: as if it dashed at me now.
        function alienTrack(a, me, n, step, at) {
          var x = wr(a.x - me.x, me.half), y = wr(a.y - me.y, me.half), vx = a.vx, vy = a.vy, ar = a.r || 0, to = at ? Math.atan2(-y, -x) : a.tr != null ? a.tr : ar, v = at || a.dash ? a.dv || 1 : a.sv || hy(vx, vy), f = a.inr || .944, out = [{ x: x, y: y, r: ar }];
          for (var j = 1; j <= n; j++) {
            for (var c = 0; c < step; c++) { ar += sd(to, ar) * .035; vx = vx * f + v * Math.cos(ar) * (1 - f); vy = vy * f + v * Math.sin(ar) * (1 - f); x += vx; y += vy; }
            out.push({ x: x, y: y, r: ar });
          }
          return out;
        }
        // Where to point to hit something moving on straight (per-tick speeds):
        // the shot slows as it goes, S(1 - e^(-t/2)), and carries k of ours.
        function lead(me, t, S, k) {
          var life = S >= 100 ? -2 * Math.log(1 - 63 / S) : 2, x0 = wr(t.x - me.x, me.half), y0 = wr(t.y - me.y, me.half), last = null;
          for (var i = 1; i / 60 <= life; i++) {
            var x = x0 + (t.vx - k * me.vx) * i, y = y0 + (t.vy - k * me.vy) * i, d = hy(x, y);
            last = { a: Math.atan2(y, x), t: i / 60, d: d, hit: false };
            if (d - t.rad * .6 <= S * (1 - Math.exp(-i / 120))) { last.hit = true; return last; }
          }
          return last || { a: Math.atan2(y0, x0), t: 0, d: hy(x0, y0), hit: false };
        }
        // the tuned numbers (searched for in the simulator): ttd / burst / give
        // are when it breaks off, back / esc the shield it returns at; keep = share of
        // each alien's distance; thr / bolt = how much aliens near and shots
        // count; nose = keeping the gun on it; cone = share of its size fired at
        var TU = { ttd: 5.05, burst: 1.6, give: 0.0844, back: 0.677, keep: 1.47, thr: 0.0682, bolt: 6.06, nose: 0.055, cone: 0.857, mine: 27.7, rocks: 43.8, early: 0, full: 0.782, kite: 0.518, gem: 1.32, pull: 0.00956, thrA: 0.174, rng: 29.7, bw: 0.248, esc: 0.311, sure: 20, ram: 2.5, ramKeep: 1.47, ramNose: 2.5, stall: 4, fight: 20, sweep: .04, sweepD: 45, worth: .8, cells: .45, first: 1, big: 5, grab: .06, grabD: 80, grabK: .25, grabL: 1.2, crowd: .6, res: 60, front: 1, rockV: .6, seek: .3 };
        // The secondaries, from the game's own table (WEAPON_TYPES): damage,
        // blast radius, speed, ticks until armed (mines: none in Invasion, by the wiki, though
        // the table says 2 and 4 s). Pods work by themselves.
        var WP = {
          10: { n: "Rockets", dmg: 50, area: 20, v: 250, arm: 0, seek: 1 }, 11: { n: "Missiles", dmg: 150, area: 30, v: 160, arm: 60, seek: 1 }, 12: { n: "Torpedo", dmg: 500, area: 35, v: 140, arm: 120 },
          20: { n: "Space Mines", dmg: 50, area: 15, arm: 0, mine: 1 }, 21: { n: "Heavy Mines", dmg: 200, area: 30, arm: 0, mine: 1 },
          90: { n: "Power Cells", cell: 1 }, 91: { n: "Shield Cells", cell: 1 }
        };
        // Which secondary to use now, if any (its slot in the bar). A rocket is
        // for something with most of its damage left to take, with the nose on
        // it, no rock between and itself out of the blast; what's already on
        // its way counts as done. Mines go down where an alien is about to be.
        // Cells go in when nearly a whole one fits. With the bar full it's less
        // choosy (a full bar picks nothing up); certain to die, it uses all.
        function arm(B, I, o) {
          var me = I.me, W = I.weapons || [], half = I.half, best = null, bs = 0, i;
          B.sent = (B.sent || []).filter(function(x) { return x.t > I.now; });
          function left(a) { var h = a.hp; B.sent.forEach(function(x) { if (x.id === a.id) h -= x.d; }); return Math.max(0, h); }
          var ws = W.map(function(w, n) { return { i: n, c: w.code, ok: w.ready && w.ammo > 0, w: WP[w.code] }; }).filter(function(w) { return w.ok && w.w; });
          if (!ws.length) return null;
          var crowded = W.length >= me.tier, worth = o.doomed ? 0 : TU.worth * (crowded ? TU.crowd : 1), miss = me.shieldMax - me.shield, low = me.genMax - me.gen;
          for (i = 0; i < ws.length; i++) {
            if (ws[i].c === 91 && (o.doomed && miss > 20 || miss >= Math.min(95, me.shieldMax * .6) && (B.away || o.near && o.hp < TU.cells))) return ws[i];
            if (ws[i].c === 90 && o.fighting && me.gen < me.genMax * .25 && low >= Math.min(95, me.genMax * .7)) return ws[i];
          }
          ws.forEach(function(w) {
            var K = w.w, v = K.v * .004;
            if (K.cell) return;
            if (K.mine) {
              // (dropped where it is, armed at once, and goes off on contact:
              // for what is about to come through this very spot, by its own
              // path, or what follows close behind)
              var sp = hy(me.vx, me.vy), sum = 0;
              if (B.mineAt && hy(wr(B.mineAt.x - me.x, half), wr(B.mineAt.y - me.y, half)) < 4) return;
              I.aliens.forEach(function(a) {
                if (a.d > 48 || !a.tk) return;
                var hit = a.d - a.rad < me.rad + 5, x = wr(a.x - me.x, half), y = wr(a.y - me.y, half);
                for (var n = 1; n < a.tk.length && !hit; n++) if (hy(a.tk[n].x, a.tk[n].y) < a.rad + 1.5) hit = true;
                if (!hit && sp > .15 && (x * me.vx + y * me.vy) / (Math.max(1, a.d) * sp) < (crowded ? -.4 : -.8) && a.tr != null && Math.abs(sd(a.tr, Math.atan2(-y, -x))) < (crowded ? .6 : .3)) hit = true;
                if (hit) sum += Math.min(K.dmg, left(a));
              });
              if (sum > 0 && sum >= K.dmg * worth && sum > bs) { bs = sum; best = { i: w.i, c: w.c, w: K, at: { x: me.x, y: me.y } }; }
              return;
            }
            I.aliens.forEach(function(a) {
              var x = wr(a.x - me.x, half), y = wr(a.y - me.y, half), t = a.d / v;
              if (a.d > 72 || !o.doomed && (a.d < K.area * .7 + me.rad || t < K.arm * .9)) return;
              x += a.vx * t * .8; y += a.vy * t * .8;
              var d = hy(x, y), at = Math.atan2(y, x);
              if (Math.abs(sd(me.r, at)) > Math.atan2(a.rad * .8 + 1, d) + (K.seek ? TU.seek : 0)) return;
              for (var n = 0; n < I.rocks.length; n++) {
                var rx = wr(I.rocks[n].x - me.x, half), ry = wr(I.rocks[n].y - me.y, half), al = rx * Math.cos(me.r) + ry * Math.sin(me.r);
                if (al > 0 && al < Math.min(d, 40) && Math.abs(ry * Math.cos(me.r) - rx * Math.sin(me.r)) < I.rocks[n].rad + 1) return;
              }
              var sum = Math.min(K.dmg, left(a));
              I.aliens.forEach(function(b) { if (b !== a && hy(wr(b.x - a.x, half), wr(b.y - a.y, half)) < K.area * .6) sum += Math.min(K.dmg * .5, left(b)); });
              if (sum > 0 && sum >= K.dmg * worth && sum > bs) { bs = sum; best = { i: w.i, c: w.c, w: K, id: a.id, t: I.now + t * 17 + 300 }; }
            });
          });
          if (best) { if (best.at) B.mineAt = best.at; else B.sent.push({ id: best.id, d: best.w.dmg, t: best.t }); }
          return best;
        }
        function create() { return { state: "START", target: null, away: false, aim: null, up: false, n: 0, why: "" }; }
        // How much an alien can hurt from where it is (its damage a second,
        // against what we have left), and the energy it takes to kill it.
        function weigh(a) {
          var K = kind(a.code);
          a.K = K; a.dps = lv(K.dmg, a.lv) * lv(K.rate, a.lv) + (K.ram ? lv(K.ram, a.lv) : 0); a.keep = lv(K.keep, a.lv);
          a.big = lv(K.hp, a.lv) >= 1000;
        }
        function tick(B, I) {
          var me = I.me, half = I.half, S = I.gun.S, k = I.gun.k, i, j, c;
          me.half = half; B.n++;
          var hp = me.shield / Math.max(1, me.shieldMax), pool = me.shield + me.gems;   // (at no shield, gems take the hits)
          var aliens = I.aliens, near = 0, dps = 0, nearest = 1e9;
          for (i = 0; i < aliens.length; i++) {
            var a = aliens[i]; weigh(a);
            a.d = hy(wr(a.x - me.x, half), wr(a.y - me.y, half));
            if (a.d < nearest) nearest = a.d;
            if (a.d < 70) { near++; dps += a.dps; }
          }
          // ---- fall back ----
          // No shield is fine while there are gems: they take the hits. So it
          // goes by life = shield + gems, how fast that is lost and how fast
          // gems and shield come back. It breaks off only when it would be
          // dead in `ttd` seconds at this rate, when one more burst could kill
          // it, or when the gems lost since the shield went have cost it more
          // than `give` of the next upgrade and are still going.
          var life = me.shield + me.gems, dt = B.at ? Math.min(.5, Math.max(.001, (I.now - B.at) / 1000)) : .05, bare = hp < .08;
          if (B.life == null || B.tier !== me.tier) { B.loss = B.gain = 0; B.peak = me.gems; }
          else {
            // (a drop in gems with the shield up is something bought, not a hit)
            var dg = me.gems - B.gems, ds = me.shield - B.sh, lost = Math.max(0, -ds) + (bare ? Math.max(0, -dg) : 0), won = Math.max(0, ds) + Math.max(0, dg);
            B.loss += (lost / dt - B.loss) * Math.min(1, dt / 3); B.gain += (won / dt - B.gain) * Math.min(1, dt / 5);
          }
          B.at = I.now; B.tier = me.tier; B.gems = me.gems; B.sh = me.shield; B.life = life;
          if (!bare || me.gems > B.peak) B.peak = me.gems;
          var net = B.loss - B.gain, ttd = net > .5 ? life / net : 99, burst = Math.min(dps, 150) * TU.burst + 12, gone = B.peak - me.gems;
          if (near && (ttd < TU.ttd || life < burst || bare && I.grow && !(I.now < B.brave) && net > 0 && gone > TU.give * me.gemCap)) {
            if (!B.away) { B.peak = me.gems; B.away = true; B.awayAt = I.now; B.awayHp = hp; }
          }
          // (running from something faster gets nowhere, with the energy bar
          // full: after `stall` s without the shield coming back, and with life to
          // spare, it turns on what follows it, gems lost or not, for `fight` s)
          if (B.away && I.now - B.awayAt > TU.stall * 1000) {
            if (hp < B.awayHp + .12 && nearest < 60 && life > burst * 1.3 && ttd > TU.ttd) { B.away = false; B.brave = I.now + TU.fight * 1000; }
            else { B.awayAt = I.now; B.awayHp = hp; }
          }

          if (B.away && (hp > TU.back || life > burst * 1.6 && ttd > TU.ttd * 2 && hp > TU.esc || hp > TU.esc && nearest > 75)) B.away = false;
          // ---- what to go for ----
          // (its path ahead, and with that the speed to aim off for)
          for (i = 0; i < aliens.length; i++) { a = aliens[i]; if (a.d > 95) continue; a.tk = alienTrack(a, me, 14, 5, false); a.vx = (a.tk[6].x - a.tk[0].x) / 30; a.vy = (a.tk[6].y - a.tk[0].y) / 30; }
          // Aliens by distance, ones that can't be killed in reasonable time
          // left for last; else a rock for its gems; else the wave's list.
          var tgt = null, best = 1e9, power = Math.max(8, me.regen);
          for (i = 0; i < aliens.length; i++) {
            a = aliens[i];
            var secs = a.hp / power, sc = a.d - a.K.pri + Math.min(60, secs * (me.tier >= 6 ? .5 : 1.5)) - (a.id === B.target ? 14 : 0);
            if (a.d > 110) continue;
            if (sc < best) { best = sc; tgt = a; }
          }
          var hard = tgt && tgt.big && me.tier < TU.big, rock = null, rb = 1e9;
          for (i = 0; i < I.rocks.length; i++) {
            var rk = I.rocks[i]; rk.d = hy(wr(rk.x - me.x, half), wr(rk.y - me.y, half));
            var rs = rk.d + rk.rad * 1.2 - (-1 - rk.id === B.target ? 10 : 0);
            if (rk.d < 90 && rs < rb) { rb = rs; rock = rk; }
          }
          var goal = null, keep = 0, state, mining = false, sweep = null;
          if (B.away) state = "RECOVER";
          else if (tgt && !(rock && (hard || me.tier < TU.first && rb < tgt.d + (me.tier < 4 && me.gems < me.gemCap ? TU.rocks : 0) - TU.mine))) { state = "FIGHT"; keep = tgt.keep * (tgt.K.ram ? TU.ramKeep : TU.keep); }
          // (a wave's aliens come before the rocks: with none in sight it goes
          // to them, unless what's here is too big for this ship)
          else if (rock && !(I.left > 0 && !hard && me.tier >= TU.first && I.far.some(function(f) { return !f.rock; }))) { state = "MINE"; tgt = rock; keep = 16 + rock.rad; }
          else {
            tgt = null; state = "WAIT";
            // (a small ship goes for the rocks first, a big one for the aliens)
            var fb = 1e9;
            for (i = 0; i < I.far.length; i++) {
              var f = I.far[i], fd = hy(wr(f.x - me.x, half), wr(f.y - me.y, half)), fs = fd + ((f.rock ? me.tier >= TU.first : me.tier < TU.first) ? 1e4 : 0);
              if (fs < fb) { fb = fs; goal = f; }
            }
            if (goal) state = goal.rock ? "TO ROCKS" : "TO ALIENS";
          }
          // The next wave comes once this one's aliens and rocks are gone: with
          // no alien left it clears the rocks across the map, whatever its
          // gems, and before the last one it waits for its shield.
          if (I.left === 0 && !aliens.length && !B.away && I.wave > 0) {
            var last = I.rocksLeft <= 1;
            if (last && hp < .9 && !(B.holdAt && I.now - B.holdAt > 40000)) { if (!B.holdAt) B.holdAt = I.now; state = "READY UP"; if (tgt === rock) tgt = null; keep = 0; goal = null; }
            else if (rock || goal) state = "CLEAR ROCKS";
          } else B.holdAt = 0;
          // Wave 8 opens with two ramming bosses among a dense field of rocks:
          // broken up they fly everywhere, so it leaves them be until aliens
          // have come and gone.
          if (B.wave !== I.wave) { B.wave = I.wave; B.seen = false; }
          if (I.left > 0 || aliens.length) B.seen = true;
          if (I.wave === 8 && !B.seen && !B.away) { state = "READY UP"; tgt = null; keep = 0; goal = null; rock = null; }
          B.target = tgt ? (tgt === rock ? -1 - tgt.id : tgt.id) : null;
          // (falling back, the energy still refills: it shoots what it can from
          // there, the nearest alien, or a rock when none is close)
          if (B.away) {
            var na = aliens.length ? aliens.reduce(function(p, q) { return q.d < p.d ? q : p; }) : null;
            tgt = na && na.d < reach(S) + 5 ? na : rock || na;
            if (tgt === rock) keep = rock ? 16 + rock.rad : 0;
          }
          // A weapon drop is worth a detour, in a fight too, while there's a
          // slot for it, it can be reached before it's gone, and what is about
          // couldn't kill it on the way.
          var slots = (I.weapons || []).length < me.tier, grab = null, gb = 1e9;
          if (slots && (!near || life > burst * TU.grabL && ttd > 3)) I.picks.forEach(function(g) {
            // (a pod sits in its slot for good: only with room to spare)
            if (g.code >= 40 && g.code < 50 && me.tier - (I.weapons || []).length < 2) return;
            var d = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)), sc = d - (B.grab && hy(wr(g.x - B.grab.x, half), wr(g.y - B.grab.y, half)) < 3 ? 10 : 0);
            if (d < (B.away ? 30 : TU.grabD) && d / (me.top * 60) + .4 < 10 - (g.age || 0) && sc < gb) { gb = sc; grab = g; }
          });
          B.grab = grab ? { x: grab.x, y: grab.y } : null;
          // Loose gems come before the next rock, and before going anywhere: one
          // it can still reach in time, with no alien worth minding close by.
          if (!grab && !B.away && state !== "FIGHT" && me.gems < me.gemCap) {
            var sb = 1e9;
            I.gems.forEach(function(g) {
              var d = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)), sc = d - g.v * .5 - (B.sweep && hy(wr(g.x - B.sweep.x, half), wr(g.y - B.sweep.y, half)) < 3 ? 8 : 0);
              if (d < TU.sweepD && d / (me.top * 60) + .4 < 10 - (g.age || 0) && sc < sb) { sb = sc; sweep = g; }
            });
          }
          B.sweep = sweep ? { x: sweep.x, y: sweep.y } : null;
          if (grab) { goal = grab; if (state !== "FIGHT") { if (!B.away) { tgt = null; keep = 0; } state = "PICKUP"; } }
          if (sweep) { state = "GEMS"; goal = sweep; tgt = null; keep = 0; }
          mining = !!rock && tgt === rock;
          var sol = tgt ? lead(me, tgt, S, k) : null, R = reach(S);
          // ---- loose gems and pickups in sight ----
          var full = me.gems >= me.gemCap, gems = [];
          if (!full) I.gems.forEach(function(g) { var d = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)); if (d < 60) gems.push({ x: g.x, y: g.y, v: Math.min(20, g.v), d: d }); });
          I.picks.forEach(function(g) { var d = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)); if (d < 70) gems.push({ x: g.x, y: g.y, v: slots ? 25 : 4, d: d }); });
          gems.sort(function(p, q) { return p.d - q.d; }); gems = gems.slice(0, 10);
          // ---- the choices ----
          var heads = [], N = 12;
          for (i = 0; i < N; i++) heads.push(i / N * 2 * PI);
          if (sol) heads.push(sol.a);
          if (gems[0]) heads.push(Math.atan2(wr(gems[0].y - me.y, half), wr(gems[0].x - me.x, half)));
          if (gems[1]) heads.push(Math.atan2(wr(gems[1].y - me.y, half), wr(gems[1].x - me.x, half)));
          if (goal) heads.push(Math.atan2(wr(goal.y - me.y, half), wr(goal.x - me.x, half)));
          if (B.aim != null) heads.push(B.aim);
          // where everything will be, every 4 ticks
          var STEP = 5, M = 14, ms = I.bolts, bx = [], ths = [], rks = [];
          for (i = 0; i < ms.length; i++) {
            var L = ms[i], pts = [];
            var fl = L.S >= 100 ? -2 * Math.log(1 - 63 / L.S) : 2;
            for (j = 0; j <= M; j++) {
              var age = L.age + j * STEP / 60;
              if (age > fl + .05) break;
              var D = L.S * (1 - Math.exp(-Math.max(0, age) / 2));
              pts.push({ x: wr(L.x + Math.cos(L.a) * D + 60 * L.vx * age - me.x, half), y: wr(L.y + Math.sin(L.a) * D + 60 * L.vy * age - me.y, half) });
            }
            // (only shots that can come near in that time)
            var nr = 1e9; for (j = 0; j < pts.length; j++) nr = Math.min(nr, hy(pts[j].x, pts[j].y) - j * STEP * Math.max(me.top, hy(me.vx, me.vy)));
            if (pts.length > 1 && nr < me.rad + 6) bx.push({ p: pts, r: L.r || .4, dmg: L.dmg });
          }
          aliens.slice().sort(function(p, q) { return p.d - p.dps * .1 - q.d + q.dps * .1; }).slice(0, 8).forEach(function(a) { if (a.d < 80) ths.push({ p: a.tk, front: a.K.front ? TU.front : 0, rad: a.rad, w: Math.min(3, .4 + a.dps / Math.max(60, pool) * 6), ram: !!a.K.ram, hit: Math.min(3, .8 + a.rad * .12) }); });
          // (rammers: the dash under way, and the one that could start now)
          var rams = [], ramIn = false;
          aliens.forEach(function(a) {
            if (!a.K.ram || a.d > (a.dash ? 95 : 55)) return;
            var tk = a.dash && a.tk || alienTrack(a, me, M, STEP, !a.dash);
            rams.push({ p: tk, rad: a.rad, w: a.dash ? TU.ram : TU.ram * .22 });
            if (a.dash) for (var z = 0; z < tk.length; z++) if (hy(tk[z].x - me.vx * z * STEP, tk[z].y - me.vy * z * STEP) < a.rad + me.rad + 4) ramIn = true;
          });
          for (i = 0; i < I.rocks.length; i++) { rk = I.rocks[i]; var rx = wr(rk.x - me.x, half), ry = wr(rk.y - me.y, half); if (hy(rx, ry) < 30 + rk.rad + 70 * hy(rk.vx, rk.vy)) rks.push({ x: rx, y: ry, vx: rk.vx, vy: rk.vy, rad: rk.rad }); }
          var tx0 = tgt ? wr(tgt.x - me.x, half) : 0, ty0 = tgt ? wr(tgt.y - me.y, half) : 0, off = sol ? sd(sol.a, Math.atan2(ty0, tx0)) : 0;
          var loaded = me.gen >= Math.min(I.gun.cost, me.genMax * .6), bc = 1e9, pick = null, least = 1e9;
          for (var h = 0; h < heads.length; h++) for (var u = 0; u < 2; u++) {
            var q = { x: 0, y: 0, vx: me.vx, vy: me.vy, r: me.r, stun: me.stun || 0, top: me.top, inr: me.inr, turn: me.turn, fric: me.fric };
            var cost = 0, dmg = 0, got = {}, hitB = {}, px = 0, py = 0, w = 1;
            for (j = 1; j <= M; j++) {
              if (q.stun > 0) for (c = 0; c < STEP; c++) phys(q, heads[h], !!u); else hop(q, heads[h], !!u, STEP);
              w = 1 - j / M * .5;
              // shots: the closest they pass between two looks
              for (i = 0; i < bx.length; i++) {
                if (hitB[i]) continue;
                var P = bx[i].p; if (j >= P.length) continue;
                var ax = P[j - 1].x - px, ay = P[j - 1].y - py, ex = P[j].x - q.x - ax, ey = P[j].y - q.y - ay, ee = ex * ex + ey * ey, tt = ee > 0 ? Math.max(0, Math.min(1, -(ax * ex + ay * ey) / ee)) : 0;
                var gap = hy(ax + ex * tt, ay + ey * tt) - me.rad - bx[i].r;
                if (gap < 0) { hitB[i] = 1; if (j * STEP <= TU.sure && gap < -.25 * me.rad) dmg += bx[i].dmg; cost += w * (TU.bw + bx[i].dmg / Math.max(25, pool) * TU.bolt); }
                else if (gap < 1.2) cost += w * .05 * (1.2 - gap);
              }
              for (i = 0; i < ths.length; i++) {
                var T = ths[i], tp = T.p[j], hx = q.x - tp.x, hy2 = q.y - tp.y, dd = hy(hx, hy2) - T.rad - me.rad, tw = T.w;
                // (one that only shoots forward: its front is worse, its back better)
                if (T.front) { var fc = (hx * Math.cos(tp.r) + hy2 * Math.sin(tp.r)) / Math.max(1, hy(hx, hy2)); tw *= 1 + T.front * (fc > 0 ? fc * fc * .6 : fc * .6); }
                if (dd < 1.5) cost += w * T.hit * .6; else cost += w * tw * (B.away ? TU.thrA : TU.thr) * Math.exp(-dd / ((T.ram ? 1.45 : 1) * TU.rng));
              }
              for (i = 0; i < rams.length; i++) {
                if (hitB["r" + i]) continue;
                var A0 = rams[i].p[j - 1], A1 = rams[i].p[j], ox = A0.x - px, oy = A0.y - py, qx = A1.x - q.x - ox, qy = A1.y - q.y - oy, qq = qx * qx + qy * qy, tq = qq > 0 ? Math.max(0, Math.min(1, -(ox * qx + oy * qy) / qq)) : 0;
                var gp = hy(ox + qx * tq, oy + qy * tq) - rams[i].rad - me.rad;
                if (gp < 1) { hitB["r" + i] = 1; cost += w * rams[i].w; } else if (gp < 5) cost += w * rams[i].w * .06 * (5 - gp) / 4;
              }
              for (i = 0; i < rks.length; i++) {
                var K2 = rks[i], rd = hy(K2.x + K2.vx * j * STEP - q.x, K2.y + K2.vy * j * STEP - q.y) - K2.rad - me.rad;
                if (rd < 1.5) cost += w * (.35 + TU.rockV * Math.min(2.5, hy(K2.vx - q.vx, K2.vy - q.vy) * K2.rad / 4));
              }
              if (tgt) {
                var gx = tx0 + tgt.vx * j * STEP - q.x, gy = ty0 + tgt.vy * j * STEP - q.y, gd = hy(gx, gy);
                var out = (gd - keep) / keep; if (!B.away || mining) cost += (grab ? TU.grabK : B.away ? .5 : 1) * w * .05 * Math.min(4, out > 0 ? out * out * 1.6 + out * .4 : out * out * 1.4);
                // the nose on the shot while there's energy for it
                if (loaded && j <= 10 && gd < R + 6) { var ne = Math.abs(sd(q.r, Math.atan2(gy, gx) + off));   var nw = (1 + TU.full * me.gen / me.genMax) * (B.away ? TU.kite : 1) * (tgt.K && tgt.K.ram ? TU.ramNose : 1); if (ne < .12) cost -= TU.nose * nw; else if (ne < 1.5) cost -= TU.nose * .35 * (1.5 - ne) / 1.5 * nw; }
              }
              for (i = 0; i < gems.length; i++) if (!got[i] && hy(wr(gems[i].x - me.x, half) - q.x, wr(gems[i].y - me.y, half) - q.y) < me.rad + 2) { got[i] = 1; cost -= TU.gem * w * (.12 + .035 * gems[i].v) * (B.away ? .5 : 1); }
              px = q.x; py = q.y;
            }
            // nearer the closest gems, or the place to go
            if (gems.length && (!tgt || mining || tgt.d > 26 || B.away)) for (i = 0; i < Math.min(3, gems.length); i++) if (!got[i]) cost += TU.pull * hy(wr(gems[i].x - me.x, half) - q.x, wr(gems[i].y - me.y, half) - q.y) / (i + 1) * (B.away ? .3 : 1);
            if (goal) cost += (grab ? TU.grab : sweep ? TU.sweep : .02) * hy(wr(goal.x - me.x, half) - q.x, wr(goal.y - me.y, half) - q.y);
            if ((state === "WAIT" || state === "READY UP") && u) cost += .1;
            // (steady hands: no change of mind for nothing)
            if (B.aim != null) cost += .05 * Math.abs(sd(heads[h], B.aim)) / PI + (!!u !== B.up ? .03 : 0);
            if (dmg < least) least = dmg;
            if (cost < bc) { bc = cost; pick = { a: heads[h], up: !!u, hits: Object.keys(hitB).length }; }
          }
          // ---- the nose, and the trigger ----
          var aim = pick.a, fire = false, whom = null;
          if (sol && Math.abs(sd(aim, sol.a)) < .3) aim = sol.a;
          // it fires at whatever the nose is really on: the target, or any
          // alien in line (rocks only when they're the target)
          aliens.concat(mining || sweep && rock ? [rock] : []).forEach(function(o) {
            if (fire || o.d > R + o.rad) return;
            var s = lead(me, o, S, k);
            if (s.hit && Math.abs(sd(me.r, s.a)) < Math.atan2(o.rad * TU.cone + .4, s.d)) { fire = true; whom = o; }
          });
          if (ramIn) state = "SIDESTEP";
          B.aim = pick.a; B.up = pick.up; B.state = state;
          B.why = state === "FIGHT" ? tgt.K.name + " " + (1 + (tgt.lv || 0)) : state === "RECOVER" ? "shield " + Math.round(hp * 100) + "%, " + me.gems + " gems" : "";
          var doomed = least >= pool && least > 0, use = arm(B, I, { hp: hp, near: near, doomed: doomed, fighting: state === "FIGHT" && !!whom });
          return { use: use ? { i: use.i, code: use.c, name: use.w.n } : null, aim: aim, up: pick.up, fire: fire, state: state, why: B.why, dodging: pick.hits, target: B.target, near: near,
            // certain to die: every way out there is takes more than it has left
            doomed: doomed };
        }
        // ---- ships and upgrades ----
        // The way from one ship to another in the game's ship tree (`next` of
        // each type): the ship to pick now, null when there's none.
        function nextShip(types, from, to) {
          if (from === to || !types[from]) return null;
          var seen = {}, q = [[from, null]]; seen[from] = 1;
          while (q.length) {
            var it = q.shift(), nx = types[it[0]] && types[it[0]].next || [];
            for (var i = 0; i < nx.length; i++) {
              var c = nx[i]; if (seen[c]) continue; seen[c] = 1;
              var first = it[1] || c;
              if (c === to) return first;
              q.push([c, first]);
            }
          }
          return null;
        }
        // Stats, in the order that wins this mode. A shot costs its damage in
        // energy, so over a wave the damage done is the energy regained: that
        // first, then staying alive, then shot speed, then the burst.
        // (0 shield, 1 shield regen, 2 energy, 3 energy regen, 4 damage,
        // 5 shot speed, 6 ship speed, 7 agility)
        var ORDER = [3, 0, 1, 5, 2, 4, 7, 6];
        function nextStat(levels, max) {
          for (var half = 1; half <= 2; half++) for (var i = 0; i < ORDER.length; i++) if ((levels[ORDER[i]] || 0) < Math.ceil(max * half / 2)) return ORDER[i];
          return null;
        }
        return { create: create, tick: tick, phys: phys, lead: lead, kind: kind, lv: lv, nextShip: nextShip, nextStat: nextStat, AL: AL, WP: WP, TU: TU };
      })();
      /*}INVCORE*/
