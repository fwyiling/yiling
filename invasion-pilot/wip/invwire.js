      // ---- Invasion Pilot ----
      // Plays Invasion for you, solo, up to the Condor (or the ship you pick):
      // mines and fights for gems, upgrades, buys stats, dodges, falls back to
      // recover, presses the game's own Continue button after a death. The
      // decisions are InvCore's (above); this part reads the game and presses
      // the keys. It never plays a run that could be ranked: with it on, the
      // game is joined without your ECP key (the public Invasion rankings are
      // an ECP perk), and in a run joined with one it stays off.
      var IV_KEY = "STUDIO_inv", IV = { on: false, active: false, why: "off", out: null, B: null, I: null, readout: true, ctl: null, wave: 0, left: 0, far: [], farAt: 0, runs: null, upAt: 0, statAt: 0, wpAt: 0, btnAt: 0, n: 0, ship: 604, warned: false };
      try { var ivs = JSON.parse(localStorage.getItem(IV_KEY) || "{}"); if (ivs.readout === false) IV.readout = false; if (ivs.warned) IV.warned = true; if (+ivs.ship > 100) IV.ship = +ivs.ship; } catch (e) {}
      IV.pressed = {};
      window.__synInv = IV;
      IV.core = InvCore;
      function ivSave() { try { localStorage.setItem(IV_KEY, JSON.stringify({ readout: IV.readout, warned: IV.warned, ship: IV.ship })); } catch (e) {} }
      function ivMode() { var g = getGS(), w = window.__synWelcome; return g && g.mode && g.mode.id === "invasion" || !!(w && w.data && w.data.mode && w.data.mode.id === "invasion" && inGame()); }
      // the join request, on its way out: see above. (Kept: whether this run
      // was joined with a key.)
      window.__synInvJoin = function(d) {
        if (d.indexOf('"ojct:4"') === -1) return d;
        var j; try { j = JSON.parse(d); } catch (e) { return d; }
        if (!j || !j.data || !("mode" in j.data)) return d;
        // (a custom game's own mode isn't known yet: the game sends "survival")
        if (IV.on && (j.data.mode === "invasion" || j.data.preferred)) { j.data.ecp_key = null; j.data.steamid = null; }
        IV.keyed = !!(j.data.ecp_key || j.data.steamid);
        if (j.data.mode === "invasion" || j.data.preferred) ivRecNew();
        return IV.on ? JSON.stringify(j) : d;
      };
      // The match recorder: the server's own packets about ships, aliens, rocks,
      // shots, gems and weapons, and the keys sent, with their times, so the
      // simulator can be rebuilt from real matches. No names, chat or keys;
      // kept in memory only (the last 3 matches) until you save the file.
      var IV_OPS = {}, IV_MAX = 48e6;
      [0, 100, 101, 102, 103, 110, 111, 112, 120, 121, 150, 175, 180, 181, 182, 183, 184, 185, 186, 187, 190, 206, 220, 221, 222].forEach(function(o) { IV_OPS[o] = 1; });
      IV.recs = [];
      function ivRecNew() { IV.recs.push({ at: Date.now(), t0: performance.now(), buf: new Uint8Array(1 << 18), n: 0, other: {}, full: false }); if (IV.recs.length > 3) IV.recs.shift(); }
      function ivRecPut(b) {
        var R = IV.recs[IV.recs.length - 1];
        if (!R || R.full || !b.length) return;
        if (!IV_OPS[b[0]] && b[0] < 250) { R.other[b[0]] = (R.other[b[0]] || 0) + 1; return; }
        var need = R.n + 6 + b.length;
        if (need > IV_MAX) { R.full = true; return; }
        if (need > R.buf.length) { var nb = new Uint8Array(Math.min(IV_MAX, Math.max(need, R.buf.length * 2))); nb.set(R.buf.subarray(0, R.n)); R.buf = nb; }
        var dv = new DataView(R.buf.buffer);
        dv.setUint32(R.n, performance.now() - R.t0, true); dv.setUint16(R.n + 4, b.length, true); R.buf.set(b, R.n + 6); R.n = need;
      }
      // (what came in: b; what was sent: a control word (250) or one of the
      // game's own few messages below (251))
      window.__synInvRec = function(b) {
        if (!IV.recs.length || !ivMode()) return;
        if (b[0] !== 255) { ivRecPut(b); return; }
        for (var i = 1; i < b.length;) { var l = b[i++]; if (l && i + l <= b.length) ivRecPut(b.subarray(i, i + l)); i += l; }
      };
      window.__synInvSent = function(d) {
        if (!IV.recs.length || !ivMode()) return;
        if (/^\d+$/.test(d)) { if (+d === IV.sentLast) return; IV.sentLast = +d; ivRecPut(new Uint8Array([250, d & 255, d >> 8 & 255])); return; }
        var j; try { j = JSON.parse(d); } catch (e) { return; }
        if (j && /^(UF10l|1gjk3|upgrade_spec|respawn|buy_life)$/.test(j.name)) ivRecPut(new TextEncoder().encode("\u0000" + JSON.stringify({ name: j.name, data: j.data })).map(function(c, i) { return i ? c : 251; }));
      };
      IV.saveRec = function() {
        var L = IV.recs.filter(function(R) { return R.n > 0; }), g = getGS(), v = window.__studio && window.__studio.version;
        if (!L.length) { hkToast("Nothing recorded yet: play an Invasion match first", "Invasion recorder"); return null; }
        var head = new TextEncoder().encode(JSON.stringify({ format: 1, client: v || "", half: _aegisMapHalf || 0, matches: L.map(function(R) { return { bytes: R.n, other: R.other, full: R.full }; }) }) + "\n");
        var blob = new Blob([head].concat(L.map(function(R) { return R.buf.subarray(0, R.n); })));
        var put = function(bl, ext) { var a = document.createElement("a"); a.href = URL.createObjectURL(bl); a.download = "invasion-" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-") + ext; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function() { URL.revokeObjectURL(a.href); }, 30000); hkToast("Saved " + a.download, "Invasion recorder"); };
        if (typeof CompressionStream === "function") new Response(blob.stream().pipeThrough(new CompressionStream("gzip"))).blob().then(function(z) { put(z, ".sbrec.gz"); }, function() { put(blob, ".sbrec"); }); else put(blob, ".sbrec");
        return L.length;
      };
      // the wave packet (opcode 206): the wave, and where every rock and alien is
      window.__synInvWave = function(b) {
        if (b.length < 10) return;
        var dv = new DataView(b.buffer, b.byteOffset, b.byteLength), nr = dv.getUint16(6, true), na = dv.getUint16(8, true), H = _aegisMapHalf || 0, far = [];
        for (var i = 0, o = 10; i < nr + na && o + 5 <= b.length; i++, o += 5) far.push({ x: dv.getInt8(o + 3) / 128 * H, y: dv.getInt8(o + 4) / 128 * H, rock: i < nr });
        IV.wave = b[1]; IV.left = na; IV.rocksLeft = nr; IV.far = far; IV.farAt = Date.now();
      };
      var IV_RAD = {};
      function ivAlienRad(a) {
        var k = a.code + ":" + a.level;
        if (IV_RAD[k]) return IV_RAD[k];
        var sh = a.type && a.type.shape, sc = a.getSpec ? +a.getSpec("scale") || 1 : 1, r = Array.isArray(sh) && sh.length ? sh.reduce(function(p, q) { return p + +q; }, 0) / sh.length * sc : 4;
        return (IV_RAD[k] = Math.max(1, r));
      }
      // something moving on straight from its last state to when our word lands
      function ivAt(o, vx, vy, H) { return { x: o.x + vx * H * 60, y: o.y + vy * H * 60 }; }
      function ivTick(now) {
        IV.active = false;
        if (!inGame()) { IV.why = "not in a match"; return null; }
        if (!ivMode()) { IV.why = "this isn't Invasion"; return null; }
        if (IV.keyed) { IV.why = "this run counts for the rankings: rejoin with the pilot on"; return null; }
        var W = duWorld(), mid = myId(), ms = mid != null ? _synStat[mid] : null;
        if (!W || !ms || !ms.alive) { IV.why = "waiting to respawn"; IV.B = null; ivRespawn(now); return null; }
        var mc = duCtlById(W, mid) || W.me, sp = duSpec(mc, W.g);
        if (!sp) { IV.why = "reading your ship"; return null; }
        if (now - ms.ts > 1500) { IV.why = "no news from the server"; return null; }
        if (!IV.B) IV.B = InvCore.create();
        var H = lead(ms), q = duState(ms, sp, A.sentWord), pg = ping(), aliens = [], rocks = [], bolts = [], picks = [];
        (W.w.aliens || []).forEach(function(a) {
          if (!a || a.killed || typeof a.x !== "number") return;
          var p = ivAt(a, a[GN.vx] || 0, a[GN.vy] || 0, pg / 1000);
          aliens.push({ id: a.id, code: a.code, lv: a.level || 0, x: p.x, y: p.y, vx: a[GN.vx] || 0, vy: a[GN.vy] || 0, rad: ivAlienRad(a), r: a.r || 0, tr: a.target_r, dash: !!a.dashing, dv: a.dash_speed, sv: a.speed, inr: a[GN.inertia], hp: Math.max(1, (a.shield > 0 ? a.shield : 255) / 255 * (a.max_shield || 100)) });
        });
        (W.w[GN.rocks] || []).forEach(function(r) {
          if (!r || r.killed || typeof r.x !== "number") return;
          var p = ivAt(r, r[GN.vx] || 0, r[GN.vy] || 0, pg / 1000);
          rocks.push({ id: r.id, x: p.x, y: p.y, vx: r[GN.vx] || 0, vy: r[GN.vy] || 0, rad: Math.max(1.5, (r.model_size || r.size || 30) / 10) });
        });
        var cl = W.sc[GN.gems] && W.sc[GN.gems].collectibles;
        for (var k in W.sc) { if (cl) break; var v = W.sc[k]; if (v && typeof v === "object" && Array.isArray(v.collectibles)) cl = v.collectibles; }
        (cl || []).forEach(function(c) { if (c && typeof c.x === "number" && !(c.eat_time > 0)) picks.push({ x: c.x, y: c.y, code: c.type, age: W.tick != null && typeof c[GN.born] === "number" ? Math.max(0, (W.tick - c[GN.born]) / 60) : 0 }); });
        DG.inc.forEach(function(L) {
          var ow = _synLaserOwner[L.id];
          if (L.dmg >= 1 && !(ow && ow[0] !== 0)) bolts.push({ x: L.x, y: L.y, a: L.a, S: L.S, vx: L.vx, vy: L.vy, age: (now + pg / 2 - L.t0) / 1000, dmg: L.dmg, r: L.r || .4 });
        });
        var gen = Math.min(sp.genMax, (ms.gen || 0) + sp.regen * Math.max(0, now - ms.ts) / 1000), T = mc.type || mc.instance && mc.instance.type || {}, tier = T.level || Math.floor(ms.code / 100);
        var S = A.speed > 10 ? A.speed : sp.S;
        var bar = W.g.weapons && W.g.weapons.weapons, wps = Array.isArray(bar) ? bar.map(function(w) { return w ? { code: w.code, ammo: w.ammo, ready: !(w.next_shot > W.tick) && now - IV.wpAt > 400 } : { code: 0, ammo: 0, ready: false }; }) : [];
        IV.I = { now: now, weapons: wps, grow: ms.code !== IV.ship, half: _aegisMapHalf || 1e9, me: { x: q.x, y: q.y, vx: q.vx, vy: q.vy, r: q.r, stun: q.stun, top: sp.top, inr: sp.inr, turn: sp.turn, fric: sp.fric || 1, rad: sp.rad,
            shield: ms.shield, shieldMax: sp.shieldMax, gen: gen, genMax: sp.genMax, regen: sp.regen, gems: ms.crystals || 0, gemCap: tier * tier * 20, tier: tier },
          gun: { S: S, k: A.k > 0 ? A.k : 1, cost: sp.cost }, aliens: aliens, rocks: rocks, gems: duGems(W, H), picks: picks, bolts: bolts, wave: IV.wave, left: IV.left, rocksLeft: IV.rocksLeft, far: now - IV.farAt < 6000 ? IV.far : [] };
        var out = InvCore.tick(IV.B, IV.I);
        IV.active = true; IV.pressed = {}; IV.out = out; IV.why = out.state; IV.n++; IV.mine = sp; IV.tier = tier;
        ivBuy(now, W, ms, T, tier, out.doomed);
        // (a secondary: the pilot picks which and when, the server fires it)
        if (out.use) { var AF = gameAct(); IV.wpAt = now; if (AF && AF.fire && AF.g === W.g) { IV.used = (IV.used || 0) + 1; try { AF.snd[AF.fire](out.use.i, out.use.code); IV.lastUse = { n: out.use.name, at: now }; } catch (e) {} } }
        return out;
      }
      // The ship, then its stats, then lives; each through the game's own
      // buttons and messages, at most one a second. The server decides.
      function ivBuy(now, W, ms, T, tier, doomed) {
        // (certain to die, what's aboard would be lost: it's spent at once, on
        // the ship when the bar is full, else on stats)
        if (now - IV.upAt < (doomed ? 90 : 1200)) return;
        IV.upAt = now;
        var g = W.g, gems = ms.crystals || 0, cap = tier * tier * 20, reg = typeReg(g), lv = [], next = null;
        for (var i = 0; i < 8; i++) lv.push(ms.lv != null ? ms.lv >>> 4 * i & 15 : 0);
        IV.levels = lv;
        if (reg && ms.code !== IV.ship) {
          var types = {};
          reg.types.forEach(function(t) { if (t && t.code) { var nx = null; try { nx = typeof reg.next === "function" ? reg.next(t) : null; } catch (e) {} types[t.code] = { next: (nx || []).filter(Boolean).map(function(x) { return x.code; }) }; } });
          next = InvCore.nextShip(types, ms.code, IV.ship);
        }
        IV.next = next;
        var P = upgradePanel(g, hudOf(g));
        if (next && !(doomed && gems < cap)) {
          if (gems < cap || g.mode.shipCanUpgrade && g.mode.shipCanUpgrade() === false || !P) return;
          var b = P.buttons.filter(function(x) { return x && x.type && x.type.code === next && typeof x.buttonPressed === "function"; })[0];
          if (b) { b.buttonPressed(); hkToast(shipName(next), "Invasion Pilot"); IV.upAt = now + 2500; }
          return;
        }
        // (gems stand in for shield when it's gone: some always stay aboard)
        if (!doomed && IV.out && IV.out.near && ms.shield < IV.mine.shieldMax * .3) return;
        var st = InvCore.nextStat(lv, tier), A2 = gameAct();
        if (st != null && gems >= 5 * tier + (doomed ? 0 : InvCore.TU.res)) { if (A2 && typeof A2.snd.upgradeSpec === "function") A2.snd.upgradeSpec(st); else if (_aegisWS && _aegisWS.readyState === 1) _aegisWS.send(JSON.stringify({ name: "upgrade_spec", data: st })); return; }
        if (st == null && gems >= cap && P && g.mode.shipCanBuyLife && g.mode.shipCanBuyLife() && A2 && typeof A2.snd.buyLife === "function") { A2.snd.buyLife(); hkToast("Extra life", "Invasion Pilot"); IV.upAt = now + 3000; }
      }
      // back in after a death: the game's own Continue, then Respawn, each once
      // the game shows it (its own wait is left alone, whatever Fast respawn
      // says). Continue is pressed once: again would start its fade over.
      function ivRespawn(now) {
        if (now - IV.btnAt < 700) return;
        IV.btnAt = now;
        var ids = ["respawn_btn", "continue_btn"];
        for (var i = 0; i < 2; i++) {
          var bs = document.querySelectorAll("#" + ids[i]);
          for (var n = 0; n < bs.length; n++) {
            var b = bs[n], r = b.getBoundingClientRect(), op = 1;
            for (var e = b; e && e.nodeType === 1; e = e.parentElement) op *= +getComputedStyle(e).opacity;
            if (!(r.width > 4 && r.height > 4) || op < .6 || getComputedStyle(b).visibility === "hidden" || b.disabled || now - (IV.pressed[ids[i]] || 0) < 8000) continue;
            IV.pressed[ids[i]] = now; b.click(); return;
          }
        }
      }
      IV.frame = function(now) {
        var out = null;
        try { out = ivTick(now); } catch (e) { IV.why = "error: " + (e && e.message || e); out = null; }
        var P = window.__synPilot;
        if (!P || !P.inv) P = window.__synPilot = { inv: true, on: false, alive: false, ctl: null, aim: false, fight: null };
        IV.ctl = out ? (Math.round(out.aim * 180 / Math.PI) % 360 + 360) % 360 + (out.up ? 4096 : 0) + (out.fire ? 8192 : 0) : null;
        P.on = P.alive = out != null; P.ctl = IV.ctl;
      };
      IV.set = function(on) {
        on = !!on;
        if (on === IV.on) return;
        if (on && !IV.warned) { ivConfirm(); return; }
        IV.on = on; IV.B = null; IV.active = false; IV.ctl = null;
        if (on && DU.on) DU.set(false);
        if (!on && window.__synPilot && window.__synPilot.inv) { window.__synPilot.on = window.__synPilot.alive = false; window.__synPilot.ctl = null; }
        hkToast(on ? "On: it plays Invasion for you" : "Off: the ship is yours", "Invasion Pilot");
        IV.changed && IV.changed();
      };
      IV.toggle = function() { IV.set(!IV.on); };
      IV.setReadout = function(v) { IV.readout = !!v; ivSave(); };
      IV.setShip = function(c) { IV.ship = +c || 604; ivSave(); };
      function ivConfirm() {
        duStyle();
        if (document.getElementById("syn-duel-warn")) return;
        var d = document.createElement("div");
        d.id = "syn-duel-warn";
        d.innerHTML = '<div class="box"><div class="in"><h3>INVASION PILOT PLAYS FOR YOU</h3>' +
          "It flies, shoots, upgrades and comes back after a death by itself until you switch it off (\\ panel, Combat, or its hotkey).<br><br>" +
          "Its runs aren't ranked: turn it on before you join, and the game is joined without your ECP key, so your badge and finish don't show in that match and nothing goes on the public Invasion rankings. In a run you joined with your ECP it stays off." +
          '<div class="bt"><button class="no">CANCEL</button><button class="go">TURN ON</button></div></div></div>';
        document.body.appendChild(d);
        d.querySelector(".no").onclick = function() { d.remove(); IV.changed && IV.changed(); };
        d.querySelector(".go").onclick = function() { d.remove(); IV.warned = true; ivSave(); IV.set(true); };
      }
      // what each wave of Season 1 brings (from the Starblast wiki)
      var IV_WAVES = ["Chickens", "Chickens, Crabs, then the purple Chicken", "Chickens, Crabs, then a Fortress", "rock shower, then Piranhas (they ram)", "Chickens, Piranhas, Crabs, Candlesticks, then 2 Hirsutes", "Candlesticks, Pointus, then a red Saucer", "Piranhas, 2 Saucers, then a red Fortress", "2 purple Piranhas (they ram), then 30 Pointus", "Candlesticks, Forks, Piranhas, Pointus, then 3 Hirsutes", "Crabs, Piranhas, Hirsutes, then the Final Boss"];
      var ivRo = null, ivRoAt = 0;
      function ivReadout(now) {
        if (now - ivRoAt < 150) return;
        ivRoAt = now;
        if (!(IV.on && IV.readout && inGame())) { if (ivRo) ivRo.style.display = "none"; return; }
        duStyle();
        if (!ivRo) { ivRo = document.createElement("div"); ivRo.id = "syn-inv-ro"; ivRo.className = "syn-pilot-ro"; ivRo.innerHTML = '<div class="in"></div>'; document.body.appendChild(ivRo); }
        ivRo.style.display = "block";
        var o = IV.out, I = IV.I, row = function(k, v) { return '<div class="row"><span class="k">' + k + "</span><span>" + esc2(v) + "</span></div>"; }, h = '<div class="hd"><span>INVASION PILOT</span>';
        if (!IV.active || !o || !I) h += '<span class="st ' + (IV.keyed ? "warn" : "dim") + '">IDLE</span></div>' + row("WHY", IV.why);
        else {
          h += '<span class="st ' + (o.state === "FIGHT" ? "hot" : o.state === "RECOVER" ? "warn" : "") + '">' + o.state + "</span></div>";
          if (o.why) h += row("TARGET", o.why);
          h += row("WAVE", (IV.wave || "waiting") + " · " + IV.left + " aliens, " + (IV.rocksLeft || 0) + " rocks left");
          if (!IV.wave) h += row("NOW", "before wave 1 (2 min): rocks drop rockets and missiles, no gems");
          else if (IV_WAVES[IV.wave - 1]) h += row("BRINGS", IV_WAVES[IV.wave - 1]);
          h += row("SHIELD", Math.round(I.me.shield) + " / " + Math.round(I.me.shieldMax));
          h += row("GEMS", I.me.gems + " / " + I.me.gemCap);
          if (I.weapons.length) h += row("WEAPONS", I.weapons.map(function(w) { var K = InvCore.WP[w.code]; return (K ? K.n : w.code === 40 ? "Mining Pod" : w.code === 41 ? "Attack Pod" : w.code === 42 ? "Defense Pod" : "?") + (K ? " ×" + w.ammo : ""); }).join(", "));
          h += row("SHIP", IV.mine.name + (IV.next ? " → " + shipName(IV.next) : IV.levels ? " · stats " + IV.levels.join("") : ""));
        }
        ivRo.firstChild.innerHTML = h;
      }
      (function ivLoop() { requestAnimationFrame(ivLoop); ivReadout(Date.now()); })();
