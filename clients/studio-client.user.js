// ==UserScript==
// @name         Syndicate Studio
// @namespace    syndicate
// @version      2.8.11
// @description  Starblast for recording: the game exactly as it looks, with less work for the GPU. Optional (in the \ panel): FOV zoom and extended view, full map radar with names, leaderboard ship icons, ESP, ship colour highlights, no stars, fast respawn, team lock bypass, Aim Assist, join a custom game by its link, Leave Game in the menu.
// @match        https://starblast.io/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
//
// Sections 1-4 leave every pixel the same: they only drop work the game
// asks for that changes nothing. Section 5 trades scenery for frames, only
// while frames are being dropped:
//
// 1. GPU STATE CACHE. Starblast's three.js (r85) re-sends the same values
//    every frame: in a measured match 78% of uniform uploads repeated the
//    value already in place, and buffers, attributes, textures and blend
//    state were re-bound with what was already bound. Each one is a trip
//    through the browser's GPU command queue. Here a call that would set
//    a state to the value it already has is not sent. The cache is kept per
//    context and starts empty (the first call always goes through), and
//    anything that can change state behind it (a deleted buffer or texture,
//    a relinked program, a vertex array switch, a lost context) clears the
//    part it affects.
//
// 2. TEXTURE UPLOADS OF UNCHANGED CANVASES. The scoreboard is redrawn on a
//    256x512 canvas and sent to the GPU every frame, with the same text
//    nearly every time. Every drawing call on a canvas that goes to the GPU
//    is noted (with the drawing state it starts from), and an upload whose
//    drawing is exactly the last one's, into the same texture with the same
//    settings, is not sent again: same calls on a cleared canvas, same
//    pixels. Anything it can't vouch for (a video, a WebGL canvas, an image
//    still loading, pixels written directly, a canvas not cleared first,
//    fonts loading meanwhile) is uploaded as before.
//
// 3. VERTEX ARRAYS (section 4 below): the per-object buffer setup three.js
//    repeats before every draw is made once per setup and bound with one
//    call. localStorage STUDIO_novao = "1" turns just this off.
//
// 4. THE FAST GPU. WebGL asks for the high-performance GPU (the discrete
//    one on a laptop with two) unless the game asked otherwise.
//
// 5. NO FPS DROPS (section 5 below; this one does change what's drawn):
//    the game's own auto quality, which rebuilds the whole renderer when it
//    kicks in, is off; instead, while frames are being dropped, galaxies,
//    nebulae, planets, background and finally resolution go down a step at
//    a time, and come back once it runs clean. F9 shows FPS and the step.
//
// 6. LIGHTER EFFECTS (section 6 below; these change what's drawn): the
//    Syndicate client's performance options, on by default: particle
//    effects off, High-Perf Lasers, Disable Suns, HUD Throttle,
//    Off-Screen Asteroid Culling, Static Objects, Stop Spinning. Each has a
//    switch in the game's Settings, in a "Syndicate Studio" section under
//    the vanilla ones (with one for section 5).
//
// KEYS (in game or in the lobby): \\ opens a settings panel (the game's
// own switches, then the Studio ones); ] turns every Studio change off,
// and ] again brings back what was on.
//
// In the Syndicate Studio app, F11 makes the window fill the screen with
// no frame (for recording).
//
// localStorage STUDIO_off = "1" turns it all off (reload). STUDIO_verify =
// "1" checks every skipped call against the real GPU state and every
// skipped upload against the canvas pixels, and counts any difference
// (window.__studio.stats()); it is slow, for testing only.
// ---- a wingman's window (the squad: see the Invasion Pilot) ----
// The game again, in a small frame of the page: silent, 30 steps a second, its
// picture drawn 5 times a second, and no ad or analytics scripts.
(function() {
  "use strict";
  var m = null, P = null;
  try { if (window.parent !== window && window.parent.location.origin === location.origin) { P = window.parent; m = /^yc-wing:([1-3]):(\d+):(.*)$/.exec(window.name); } } catch (e) {}
  if (!m || !P.__synSquad) return;
  window.__ycWing = { n: +m[1], sys: m[2], name: decodeURIComponent(m[3]), squad: P.__synSquad };
  try { HTMLMediaElement.prototype.play = function() { return Promise.resolve(); }; } catch (e) {}
  try { var AN = AudioNode.prototype, con = AN.connect; AN.connect = function(d) { if (d instanceof AudioDestinationNode) return d; return con.apply(this, arguments); }; } catch (e) {}
  var raf = window.requestAnimationFrame.bind(window), q = [], id = 0, last = -1e9, n = 0, busy = false, asked = false;
  function ask() { if (!asked) { asked = true; raf(function(t) { asked = false; turn(t); }); } }
  window.__ycTurn = function() { if (q.length) turn(performance.now()); };
  function turn(t) {
    if (t - last < 30) { ask(); return; }
    last = t; n++; busy = false;
    var L = q; q = [];
    L.forEach(function(c) { if (c.f) try { c.f(t); } catch (e) { setTimeout(function() { throw e; }); } });
  }
  window.requestAnimationFrame = function(f) { q.push({ id: ++id, f: f }); if (!busy) { busy = true; ask(); } return id; };
  window.cancelAnimationFrame = function(i) { q.forEach(function(c) { if (c.id === i) c.f = null; }); };
  [ window.WebGLRenderingContext, window.WebGL2RenderingContext ].forEach(function(G) {
    if (G) [ "drawArrays", "drawElements", "clear", "drawArraysInstanced", "drawElementsInstanced", "drawRangeElements" ].forEach(function(k) {
      var f = G.prototype[k];
      if (typeof f === "function") G.prototype[k] = function() { if (n % 6) return; return f.apply(this, arguments); };
    });
  });
  new MutationObserver(function(L) {
    L.forEach(function(x) { x.addedNodes.forEach(function(e) { if (e.tagName === "SCRIPT" && e.src && !/^https:\/\/(starblast\.io\/|[^\/]*\/ajax\/libs\/webfont\/)/.test(e.src)) { e.type = "text/plain"; e.remove(); } }); });
  }).observe(document, { childList: true, subtree: true });
})();
// ---- in a tab you aren't looking at ----
// There the browser stops the frames and runs timers once a second or less, so
// the pilot and the wingmen would stand still. While the pilot or the squad is
// on, a small worker (its timer isn't slowed) keeps them going in a hidden tab,
// each window by itself. Otherwise nothing here differs from the browser's own.
(function() {
  "use strict";
  var B = window.__ycBg = { jobs: [], want: null, on: false, ticks: 0 }, W = null;
  var raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window), q = new Map(), id = 0, wing = !!window.__ycWing;
  function real(i) { q.get(i).r = raf(function(t) { var c = q.get(i); if (c) { q.delete(i); c.f(t); } }); }
  if (!wing) {
    window.requestAnimationFrame = function(f) { q.set(++id, { f: f, r: 0 }); if (!B.on) real(id); return id; };
    window.cancelAnimationFrame = function(i) { var c = q.get(i); if (c) { q.delete(i); if (c.r) caf(c.r); } };
  }
  function safe(f, a) { try { f(a); } catch (e) { setTimeout(function() { throw e; }); } }
  function tick() {
    if (!B.on) return;
    if (!document.hidden) return look();
    B.ticks++;
    var now = performance.now();
    if (wing) window.__ycTurn();
    else { var L = Array.from(q.keys()); L.forEach(function(i) { var c = q.get(i); if (c) { q.delete(i); if (c.r) caf(c.r); safe(c.f, now); } }); }
    B.jobs.forEach(function(j) { if (now - j.at >= j.ms) { j.at = now; safe(j.f); } });
  }
  function look() {
    var on = document.hidden && (wing || !!(B.want && B.want()));
    if (on === B.on) return;
    if (on && !W) {
      try { W = new Worker(URL.createObjectURL(new Blob([ "var t=0;onmessage=function(e){clearInterval(t);if(e.data)t=setInterval(function(){postMessage(0)},33)}" ], { type: "text/javascript" }))); W.onmessage = tick; }
      catch (e) { return; }
    }
    B.on = on; W.postMessage(on);
    if (!on) q.forEach(function(c, i) { if (!c.r) real(i); });
  }
  document.addEventListener("visibilitychange", look);
  setInterval(look, 1000);
})();
window.__perfCoreCfg = { keys: { off: "STUDIO_off", verify: "STUDIO_verify", novao: "STUDIO_novao", gov: "STUDIO_gov" }, govDefault: "1" };
// #region perf-core (clients/shared/perf-core.js, copied in by tools/splice-shared.js: edit it there)
// PERF CORE: the frame-rate work shared by the Studio and Syndicate clients.
// It runs at document-start, before the game makes its WebGL context, its
// settings or its laser system. The host sets window.__perfCoreCfg first:
//   { keys: { off, verify, novao, gov }, govDefault: "1" }
// (localStorage names for: everything off, verify mode, no vertex arrays,
// the governor) and then drives it through window.__perfCore:
//   on            flags the host keeps up to date (noparticles, highperf,
//                 disablesuns, hudthrottle, offscreencull, staticobj, nospin)
//   setGov(on, persist)   the no-FPS-drops governor
//   onRender(fn, order)   fn(scene, camera, info, renderer) before every
//                 draw of every renderer (lower order first; info.world is
//                 true for the game's world scene)
//   afterRender(fn)       fn(scene, camera, info, renderer) after it
//   whenClass(test, install)  install(proto, name) once a game class whose
//                 prototype passes test(proto) exists (one scan of window
//                 per half second for every request, not one each)
//   settings()    the game's settings object; cullScale() how far out
//                 asteroids still count as near (1 = 1,400)
//   ownsTimer(id) true for the core's own intervals (a host that clears
//                 every timer, to stop a page it replaces, must spare them)
//   stats(), gov, fx, readout(el)   for checking
//
// 1. GPU STATE CACHE. Starblast's three.js (r85) re-sends the same values
//    every frame: in a measured match 78% of uniform uploads repeated the
//    value already in place, and buffers, attributes, textures and blend
//    state were re-bound with what was already bound. A call that would set
//    a state to the value it already has is not sent. The cache is kept per
//    context, starts empty, and anything that can change state behind it (a
//    deleted object, a relinked program, a vertex array switch, a lost
//    context) clears the part it affects.
// 2. TEXTURE UPLOADS OF UNCHANGED CANVASES. A canvas whose drawing since its
//    last upload is exactly the same calls on a cleared canvas, uploaded to
//    the same texture with the same settings, is not sent again.
// 3. VERTEX ARRAYS. The per-object buffer setup three.js repeats before
//    every draw is made once per setup and bound with one call.
// 4. THE FAST GPU (powerPreference high-performance).
// 5. NO FPS DROPS: the game's auto quality (which rebuilds the renderer) off;
//    while frames are dropped, galaxies, nebulae, planets, background and
//    finally resolution go down a step at a time, and come back once clean.
// 6. LIGHTER EFFECTS, each behind a flag in `on`.
// Sections 1-4 change no pixel; verify mode checks every skipped call
// against the real GPU state and every skipped upload against the pixels.
(function() {
  "use strict";
  if (window.__perfCore) return;
  var CFG = window.__perfCoreCfg || {}, K = CFG.keys || {};
  var LS = function(k) { try { return k ? localStorage.getItem(k) : null; } catch (e) { return null; } };
  var OFF = LS(K.off) === "1", VERIFY = LS(K.verify) === "1";
  var ST = { skipped: {}, sent: {}, uploadsSkipped: 0, uploadsSent: 0, mismatch: 0, mismatchWhat: [] };
  var ON = {}, PRE = [], POST = [], WAIT = [], TIMERS = {};
  function every(fn, ms) { var id = setInterval(fn, ms); TIMERS[id] = 1; return id; }
  var CORE = window.__perfCore = { version: "1.0.0", off: OFF, verify: VERIFY, on: ON,
    stats: function() { return JSON.parse(JSON.stringify(ST)); },
    onRender: function(fn, order) { fn.__order = order || 0; PRE.push(fn); PRE.sort(function(a, b) { return a.__order - b.__order; }); }, afterRender: function(fn) { POST.push(fn); },
    whenClass: function(test, install, ms) { WAIT.push({ test: test, install: install, until: performance.now() + (ms || 120000) }); if (!SOON) SOON = setTimeout(findClasses, 0); },
    settings: function() { return null; }, setGov: function() {}, cullScale: function() { return 1; }, readout: function() {},
    ownsTimer: function(id) { return TIMERS[id] === 1; } };
  // (the class finder and the render pipeline serve the host even with the
  // GPU work switched off)
  var SOON = 0;
  function findClasses() {
    SOON = 0;
    if (!WAIT.length) return;
    var now = performance.now();
    WAIT = WAIT.filter(function(w) { return w.until > now; });
    for (var key in window) {
      if (!WAIT.length) break;
      var cls; try { cls = window[key]; } catch (e) { continue; }
      if (typeof cls !== "function" || !cls.prototype) continue;
      for (var i = WAIT.length - 1; i >= 0; i--) {
        var w = WAIT[i], hit = false;
        try { hit = w.test(cls.prototype, key); } catch (e) {}
        if (hit) { WAIT.splice(i, 1); try { w.install(cls.prototype, key); } catch (e) { console.warn("[perf-core] install failed:", e); } }
      }
    }
  }
  every(findClasses, 500);
  function skip(k) { ST.skipped[k] = (ST.skipped[k] || 0) + 1; }
  function bad(what) { ST.mismatch++; if (ST.mismatchWhat.length < 20) ST.mismatchWhat.push(what); }

  // ---- 4. the high-performance GPU ----
  var getCtx = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, attrs) {
    if (/^(webgl|webgl2|experimental-webgl)$/.test(type)) {
      var a = {}; if (attrs) for (var k in attrs) a[k] = attrs[k];
      if (a.powerPreference == null) a.powerPreference = "high-performance";
      if (a.failIfMajorPerformanceCaveat == null) a.failIfMajorPerformanceCaveat = false;
      // Low input lag (STUDIO_lowlatency "1", off by default: experimental):
      // the game's own canvas (the one with no see-through background; the
      // ship previews ask for alpha) is desynchronized: its frames go to the
      // screen without waiting for the page to be composited, about a frame
      // sooner. In the mock (SwiftShader) the canvas then kept its old frame
      // under each new one (the HUD smeared, the sun white): the game counts
      // on a fresh buffer each frame, which a real GPU's swap chain may or may
      // not give. Set when the context is made: applies on the next load.
      var low = false;
      try { low = a.alpha !== true && a.desynchronized == null && localStorage.getItem("STUDIO_lowlatency") === "1"; } catch (e) {}
      if (low) a.desynchronized = true;
      var c = getCtx.call(this, type, a);
      if (low && c && !this.__stLow) { this.__stLow = 1; try { CORE.lowLatency = !!(c.getContextAttributes() || {}).desynchronized; console.log("[Studio] low input lag (desynchronized canvas): " + (CORE.lowLatency ? "on" : "not supported here")); } catch (e) {} }
      if (c && !this.__stLost) { this.__stLost = 1; this.addEventListener("webglcontextlost", function() { if (c) c.__st = null; }); this.addEventListener("webglcontextrestored", function() { if (c) c.__st = null; }); }
      return c;
    }
    var r = getCtx.apply(this, arguments);
    if (type === "2d" && r) this.__is2d = 1;
    return r;
  };
  if (!OFF) {
    // ---- 1. the GPU state cache ----
    function S(gl) { return gl.__st || (gl.__st = { cap: {}, tex: {}, unit: undefined, buf: {}, fb: {}, rb: undefined, prog: undefined, att: {}, attOn: {}, ps: {}, v: {} }); }
    function same(a, b) { if (a === b) return true; if (!a || !b || a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i] && !(a[i] !== a[i] && b[i] !== b[i])) return false; return true; }
    function copy(v) { return v && typeof v.length === "number" && typeof v !== "string" ? Array.prototype.slice.call(v) : v; }
    function patch(P, name, make) { var f = P[name]; if (typeof f !== "function") return; P[name] = make(f); }

    function install(P) {
      var GL = WebGLRenderingContext;
      var ARRAY = GL.ARRAY_BUFFER, ELEM = GL.ELEMENT_ARRAY_BUFFER, TEX0 = GL.TEXTURE0;
      // simple values: key -> last args
      function simple(name, n) {
        patch(P, name, function(f) {
          return function() {
            var s = S(this), k = name + (n === 1 ? ":" + arguments[0] : ""), a = arguments, last = s.v[k];
            if (last && last.length === a.length) { var eq = true; for (var i = 0; i < a.length; i++) if (last[i] !== a[i]) { eq = false; break; } if (eq) { if (VERIFY) verifySimple(this, name, a); skip(name); return; } }
            s.v[k] = Array.prototype.slice.call(a);
            return f.apply(this, a);
          };
        });
      }
      ["depthMask", "depthFunc", "colorMask", "blendEquation", "blendEquationSeparate", "blendFunc", "blendFuncSeparate", "blendColor", "cullFace", "frontFace", "lineWidth", "clearColor", "clearDepth", "clearStencil", "polygonOffset", "viewport", "scissor", "depthRange", "sampleCoverage", "stencilMask"].forEach(function(n) { simple(n, 0); });
      patch(P, "stencilMaskSeparate", function(f) { return function() { delete S(this).v.stencilMask; return f.apply(this, arguments); }; });
      // pixelStorei keyed by pname
      patch(P, "pixelStorei", function(f) { return function(p, v) { var s = S(this); if (s.ps[p] === v) { skip("pixelStorei"); return; } s.ps[p] = v; return f.call(this, p, v); }; });
      // a blend change also covers its separate form and the other way round
      ["blendEquation", "blendEquationSeparate"].forEach(function(n) { var f0 = P[n]; P[n] = function() { var s = S(this); var other = n === "blendEquation" ? "blendEquationSeparate" : "blendEquation"; var r = f0.apply(this, arguments); delete s.v[other]; return r; }; });
      ["blendFunc", "blendFuncSeparate"].forEach(function(n) { var f0 = P[n]; P[n] = function() { var s = S(this); var other = n === "blendFunc" ? "blendFuncSeparate" : "blendFunc"; var r = f0.apply(this, arguments); delete s.v[other]; return r; }; });

      var CAPS = {}; [GL.BLEND, GL.CULL_FACE, GL.DEPTH_TEST, GL.DITHER, GL.POLYGON_OFFSET_FILL, GL.SAMPLE_ALPHA_TO_COVERAGE, GL.SAMPLE_COVERAGE, GL.SCISSOR_TEST, GL.STENCIL_TEST].forEach(function(c) { CAPS[c] = 1; });
      patch(P, "enable", function(f) { return function(c) { var s = S(this); if (CAPS[c] && s.cap[c] === true) { if (VERIFY && this.isEnabled(c) !== true) bad("enable " + c); skip("enable"); return; } if (CAPS[c]) s.cap[c] = true; return f.call(this, c); }; });
      patch(P, "disable", function(f) { return function(c) { var s = S(this); if (CAPS[c] && s.cap[c] === false) { if (VERIFY && this.isEnabled(c) !== false) bad("disable " + c); skip("disable"); return; } if (CAPS[c]) s.cap[c] = false; return f.call(this, c); }; });

      patch(P, "useProgram", function(f) { return function(p) { var s = S(this); if (s.prog === p && p !== undefined) { if (VERIFY && this.getParameter(GL.CURRENT_PROGRAM) !== p) bad("useProgram"); skip("useProgram"); return; } s.prog = p; return f.call(this, p); }; });
      patch(P, "linkProgram", function(f) { return function(p) { if (p) p.__stEp = (p.__stEp || 0) + 1; if (S(this).prog === p) S(this).prog = undefined; return f.call(this, p); }; });
      patch(P, "deleteProgram", function(f) { return function(p) { var s = S(this); if (p) p.__stEp = (p.__stEp || 0) + 1; if (s.prog === p) s.prog = undefined; return f.call(this, p); }; });
      patch(P, "getUniformLocation", function(f) { return function(p, n) { var l = f.call(this, p, n); if (l) { l.__stP = p; l.__stEp = p.__stEp || 0; } return l; }; });
      // uniforms: per location, only while its own program is the one in use
      function uni(name, vec) {
        patch(P, name, function(f) {
          return function(loc) {
            var s = S(this);
            if (!loc || loc.__stP === undefined || loc.__stP !== s.prog || s.prog === undefined || loc.__stEp !== (loc.__stP.__stEp || 0)) { if (loc) loc.__stV = undefined; return f.apply(this, arguments); }
            var a = arguments, v = vec ? a[a.length - 1] : null, key;
            if (vec && a.length !== (/Matrix/.test(name) ? 3 : 2)) { loc.__stV = undefined; return f.apply(this, a); }
            if (vec) { key = name + (a.length === 3 ? ":" + a[1] : ""); var lv = loc.__stV; if (lv && lv.k === key && same(lv.v, v)) { if (VERIFY) verifyUni(this, loc, v); skip(name); return; } loc.__stV = { k: key, v: copy(v) }; }
            else { key = name; var lv2 = loc.__stV, eq = lv2 && lv2.k === key && lv2.v.length === a.length - 1; if (eq) for (var i = 1; i < a.length; i++) if (lv2.v[i - 1] !== a[i]) { eq = false; break; } if (eq) { if (VERIFY) verifyUni(this, loc, Array.prototype.slice.call(a, 1)); skip(name); return; } loc.__stV = { k: key, v: Array.prototype.slice.call(a, 1) }; }
            return f.apply(this, a);
          };
        });
      }
      ["uniform1f", "uniform2f", "uniform3f", "uniform4f", "uniform1i", "uniform2i", "uniform3i", "uniform4i", "uniform1ui", "uniform2ui", "uniform3ui", "uniform4ui"].forEach(function(n) { uni(n, false); });
      ["uniform1fv", "uniform2fv", "uniform3fv", "uniform4fv", "uniform1iv", "uniform2iv", "uniform3iv", "uniform4iv", "uniformMatrix2fv", "uniformMatrix3fv", "uniformMatrix4fv"].forEach(function(n) { uni(n, true); });

      // buffers (vertex and index; with vertex arrays the index buffer is theirs)
      patch(P, "bindBuffer", function(f) { return function(t, b) { var s = S(this); if ((t === ARRAY || t === ELEM) && s.buf[t] === b && b !== undefined) { if (VERIFY && this.getParameter(t === ARRAY ? GL.ARRAY_BUFFER_BINDING : GL.ELEMENT_ARRAY_BUFFER_BINDING) !== b) bad("bindBuffer"); skip("bindBuffer"); return; } if (t === ARRAY || t === ELEM) s.buf[t] = b; return f.call(this, t, b); }; });
      patch(P, "deleteBuffer", function(f) { return function(b) { var s = S(this); for (var t in s.buf) if (s.buf[t] === b) s.buf[t] = null; for (var i in s.att) if (s.att[i] && s.att[i][0] === b) delete s.att[i]; return f.call(this, b); }; });
      patch(P, "enableVertexAttribArray", function(f) { return function(i) { var s = S(this); if (s.attOn[i] === true) { if (VERIFY && this.getVertexAttrib(i, GL.VERTEX_ATTRIB_ARRAY_ENABLED) !== true) bad("enableVAA"); skip("enableVertexAttribArray"); return; } s.attOn[i] = true; return f.call(this, i); }; });
      patch(P, "disableVertexAttribArray", function(f) { return function(i) { var s = S(this); if (s.attOn[i] === false) { if (VERIFY && this.getVertexAttrib(i, GL.VERTEX_ATTRIB_ARRAY_ENABLED) !== false) bad("disableVAA"); skip("disableVertexAttribArray"); return; } s.attOn[i] = false; return f.call(this, i); }; });
      patch(P, "vertexAttribPointer", function(f) { return function(i, sz, ty, no, str, off) { var s = S(this), b = s.buf[ARRAY], a = s.att[i]; if (b !== undefined && a && a[0] === b && a[1] === sz && a[2] === ty && a[3] === no && a[4] === str && a[5] === off) { if (VERIFY && (this.getVertexAttrib(i, GL.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) !== b || this.getVertexAttribOffset(i, GL.VERTEX_ATTRIB_ARRAY_POINTER) !== off)) bad("vertexAttribPointer"); skip("vertexAttribPointer"); return; } s.att[i] = b === undefined ? null : [b, sz, ty, no, str, off]; return f.apply(this, arguments); }; });
      ["vertexAttribIPointer", "vertexAttribDivisor"].forEach(function(n) { patch(P, n, function(f) { return function(i) { delete S(this).att[i]; return f.apply(this, arguments); }; }); });
      function vaoSwitch(f) { return function() { var s = S(this); s.buf[ELEM] = undefined; s.att = {}; s.attOn = {}; return f.apply(this, arguments); }; }
      patch(P, "bindVertexArray", vaoSwitch);

      // textures, per unit and target
      patch(P, "activeTexture", function(f) { return function(u) { var s = S(this); if (s.unit === u) { if (VERIFY && this.getParameter(GL.ACTIVE_TEXTURE) !== u) bad("activeTexture"); skip("activeTexture"); return; } s.unit = u; return f.call(this, u); }; });
      patch(P, "bindTexture", function(f) { return function(t, x) { var s = S(this); if (s.unit !== undefined) { var k = s.unit + ":" + t; if (s.tex[k] === x && x !== undefined) { if (VERIFY && t === GL.TEXTURE_2D && this.getParameter(GL.TEXTURE_BINDING_2D) !== x) bad("bindTexture"); skip("bindTexture"); return; } s.tex[k] = x; } return f.call(this, t, x); }; });
      patch(P, "deleteTexture", function(f) { return function(x) { var s = S(this); for (var k in s.tex) if (s.tex[k] === x) s.tex[k] = null; return f.call(this, x); }; });
      // framebuffers and renderbuffers
      patch(P, "bindFramebuffer", function(f) { return function(t, b) { var s = S(this); if (s.fb[t] === b && b !== undefined) { skip("bindFramebuffer"); return; } s.fb[t] = b; if (t === GL.FRAMEBUFFER) { s.fb[0x8CA8] = b; s.fb[0x8CA9] = b; } else { delete s.fb[GL.FRAMEBUFFER]; } return f.call(this, t, b); }; });
      patch(P, "deleteFramebuffer", function(f) { return function(b) { var s = S(this); for (var t in s.fb) if (s.fb[t] === b) s.fb[t] = null; return f.call(this, b); }; });
      patch(P, "bindRenderbuffer", function(f) { return function(t, b) { var s = S(this); if (s.rb === b && b !== undefined) { skip("bindRenderbuffer"); return; } s.rb = b; return f.call(this, t, b); }; });
      patch(P, "deleteRenderbuffer", function(f) { return function(b) { var s = S(this); if (s.rb === b) s.rb = null; return f.call(this, b); }; });

      // ---- 2. uploads of canvases whose drawing hasn't changed ----
      // (r125 on, three.js gives a texture its size once (texStorage2D) and
      // sends each new drawing with texSubImage2D: the whole canvas at 0,0 is
      // the same upload)
      function canvasUpload(f, gl, a, src, keyHead) {
          var s = S(gl), k = s.unit + ":" + a[0], tex = s.unit !== undefined ? s.tex[k] : undefined;
          if (tex && src && src.__is2d && src instanceof HTMLCanvasElement) {
            var key = keyHead.concat([s.ps[GL.UNPACK_FLIP_Y_WEBGL], s.ps[GL.UNPACK_PREMULTIPLY_ALPHA_WEBGL], s.ps[GL.UNPACK_COLORSPACE_CONVERSION_WEBGL], s.ps[GL.UNPACK_ALIGNMENT], src.width, src.height]).join(",");
            var d = src.__cd;
            var unchanged = d && tex.__stUp && tex.__stUp === d.up && d.key === key && s.ps[GL.UNPACK_FLIP_Y_WEBGL] !== undefined && s.ps[GL.UNPACK_PREMULTIPLY_ALPHA_WEBGL] !== undefined &&
              (d.n === 0 || d.ok && d.cur === d.last && fontEp === d.fe);
            if (unchanged) {
              if (VERIFY) verifyCanvas(src, d);
              d.cur = ""; d.n = 0; d.ok = false; d.started = false; d.bp = false;
              ST.uploadsSkipped++; return;
            }
            var r = f.apply(gl, a);
            var up = ++UPID; tex.__stUp = up;
            src.__cd = { up: up, key: key, last: d && d.ok ? d.cur : null, cur: "", n: 0, ok: false, started: false, bp: false, fe: fontEp };
            // (read twice: the first read of a GPU canvas comes back with a few
            // bytes off from the second, the copy every later read gives)
            if (VERIFY) try { var vg = src.getContext("2d"); vg.getImageData(0, 0, src.width, src.height); src.__cd.px = vg.getImageData(0, 0, src.width, src.height).data.slice(); } catch (e) {}
            ST.uploadsSent++; return r;
          }
          if (tex) tex.__stUp = 0; else if (keyHead[0] === "sub" && s.unit === undefined) BUMP++;
          return f.apply(gl, a);
      }
      patch(P, "texImage2D", function(f) {
        return function() { var a = arguments; return canvasUpload(f, this, a, a.length === 6 ? a[5] : null, [a[0], a[1], a[2], a[3], a[4]]); };
      });
      patch(P, "texSubImage2D", function(f) {
        return function() {
          var a = arguments;
          if (a.length === 7 && a[2] === 0 && a[3] === 0) return canvasUpload(f, this, a, a[6], ["sub", a[0], a[1], a[4], a[5]]);
          var s = S(this), x = s.unit !== undefined ? s.tex[s.unit + ":" + a[0]] : undefined; if (x) x.__stUp = 0; else if (s.unit === undefined) BUMP++;
          return f.apply(this, a);
        };
      });
      ["copyTexImage2D", "copyTexSubImage2D", "compressedTexImage2D", "compressedTexSubImage2D", "texStorage2D"].forEach(function(n) {
        patch(P, n, function(f) { return function(t) { var s = S(this), x = s.unit !== undefined ? s.tex[s.unit + ":" + t] : undefined; if (x) x.__stUp = 0; else if (s.unit === undefined) BUMP++; return f.apply(this, arguments); }; });
      });

      // verification helpers (the verify switch only)
      function verifySimple(gl, name, a) {
        var q = { depthMask: [GL.DEPTH_WRITEMASK], depthFunc: [GL.DEPTH_FUNC], cullFace: [GL.CULL_FACE_MODE], frontFace: [GL.FRONT_FACE], lineWidth: [GL.LINE_WIDTH], viewport: [GL.VIEWPORT], scissor: [GL.SCISSOR_BOX], colorMask: [GL.COLOR_WRITEMASK], clearColor: [GL.COLOR_CLEAR_VALUE] }[name];
        if (!q) return; var v = gl.getParameter(q[0]); var w = Array.prototype.slice.call(a);
        if (v && typeof v.length === "number") { if (!same(Array.prototype.slice.call(v).map(function(x) { return typeof x === "number" ? Math.fround(x) : x; }), w.map(function(x) { return typeof x === "number" ? Math.fround(x) : x; }))) bad(name + " " + JSON.stringify(Array.prototype.slice.call(v)) + " v " + JSON.stringify(w)); }
        else if (v !== w[0] && !(typeof v === "number" && Math.fround(v) === Math.fround(w[0]))) bad(name);
      }
      function verifyUni(gl, loc, v) {
        var g = gl.getUniform(loc.__stP, loc); var a = g && typeof g.length === "number" ? Array.prototype.slice.call(g) : [g];
        var b = Array.prototype.slice.call(v).map(function(x) { return typeof x === "boolean" ? x : Math.fround(x); });
        a = a.map(function(x) { return typeof x === "boolean" ? x : Math.fround(+x); });
        if (a.length === b.length) { for (var i = 0; i < a.length; i++) if (a[i] !== b[i] && !(a[i] !== a[i] && b[i] !== b[i]) && !(typeof a[i] === "boolean" || a[i] === +b[i])) { bad("uniform " + JSON.stringify(a.slice(0, 4)) + " v " + JSON.stringify(b.slice(0, 4))); return; } }
      }
    }
    var UPID = 0, BUMP = 0, fontEp = 0;
    function verifyCanvas(c, d) {
      try { var vg = c.getContext("2d"); vg.getImageData(0, 0, c.width, c.height); var px = vg.getImageData(0, 0, c.width, c.height).data, o = d.px; if (!o || o.length !== px.length) { bad("canvas size"); return; } for (var i = 0; i < px.length; i++) if (px[i] !== o[i]) { bad("canvas pixels " + c.width + "x" + c.height); return; } } catch (e) {}
    }
    // (the browser's own functions, for the vertex array layer below: it
    // sets up what it binds itself and must not go through the cache)
    var GP = WebGLRenderingContext.prototype, NAT = {};
    ["bindBuffer", "enableVertexAttribArray", "disableVertexAttribArray", "vertexAttribPointer", "getParameter", "getVertexAttrib", "getVertexAttribOffset", "getExtension"].forEach(function(k) { NAT[k] = GP[k]; });
    install(WebGLRenderingContext.prototype);
    if (window.WebGL2RenderingContext) install(WebGL2RenderingContext.prototype);

    // ---- 4. vertex arrays (WebGL 1, the game's) ----
    // Before every draw three.js (r85, no vertex arrays) binds each of the
    // object's buffers and points every attribute at it again: ~200 calls a
    // frame that the cache can't drop, because they differ object to object.
    // Here those calls only note what the game wants; at the draw, the setup
    // it adds up to (which buffers, how laid out, which index buffer) is
    // made once as a vertex array object and from then on bound with one
    // call. What the GPU draws from is exactly what the game set: the verify switch
    // checks it at every draw. A game that uses vertex arrays itself (or
    // instancing) gets everything handed back and the layer steps aside.
    var LZ_ON = LS(K.novao) !== "1", BID = new WeakMap(), NBID = 0;
    function bid(b) { if (!b) return "0"; var i = BID.get(b); if (!i) { i = ++NBID; BID.set(b, i); } return i; }
    function LZ(gl) {
      var L = gl.__lz;
      if (L) return L;
      L = gl.__lz = { mode: "pass" };
      if (!LZ_ON || !(gl instanceof WebGLRenderingContext)) return L;
      var e = null; try { e = NAT.getExtension.call(gl, "OES_vertex_array_object"); } catch (x) {}
      if (!e) return L;
      L.mode = "lazy"; L.ext = e; L.create = e.createVertexArrayOES.bind(e); L.bind = e.bindVertexArrayOES.bind(e); L.del = e.deleteVertexArrayOES.bind(e);
      L.D = { arr: null, elem: null, on: {}, ptr: {} }; L.act = null; L.cur = undefined; L.map = new Map(); L.refs = new Map(); L.scratch = null; L.scrElem = undefined; L.copies = new WeakMap();
      return L;
    }
    var ARRAY_B = WebGLRenderingContext.ARRAY_BUFFER, ELEM_B = WebGLRenderingContext.ELEMENT_ARRAY_BUFFER;
    function syncArr(gl, L) { if (L.act !== L.D.arr) { NAT.bindBuffer.call(gl, ARRAY_B, L.D.arr); L.act = L.D.arr; } }
    function syncElem(gl, L) {
      // (the index buffer belongs to the bound vertex array: changing it on
      // one of ours would change that setup, so a spare one takes it)
      if (!L.scratch) L.scratch = L.create();
      if (L.cur !== L.scratch) { L.bind(L.scratch); L.cur = L.scratch; L.scrElem = undefined; }
      if (L.scrElem !== L.D.elem) { NAT.bindBuffer.call(gl, ELEM_B, L.D.elem); L.scrElem = L.D.elem; }
    }
    function ensure(gl, L) {
      var D = L.D, idx = [], k = "";
      for (var i in D.on) if (D.on[i]) idx.push(+i);
      idx.sort(function(a, b) { return a - b; });
      for (var j = 0; j < idx.length; j++) { var p = D.ptr[idx[j]]; k += idx[j] + (p ? ":" + bid(p[0]) + "," + p[1] + "," + p[2] + "," + p[3] + "," + p[4] + "," + p[5] : ":-") + "|"; }
      k += "#" + bid(D.elem);
      var v = L.map.get(k);
      if (v) { if (L.cur !== v) { L.bind(v); L.cur = v; } }
      else {
        if (L.map.size > 3000) { L.map.forEach(function(x) { L.del(x); }); L.map.clear(); L.refs.clear(); }
        v = L.create(); L.bind(v); L.cur = v;
        for (var q = 0; q < idx.length; q++) {
          var pp = D.ptr[idx[q]];
          if (pp) { if (L.act !== pp[0]) { NAT.bindBuffer.call(gl, ARRAY_B, pp[0]); L.act = pp[0]; } NAT.vertexAttribPointer.call(gl, idx[q], pp[1], pp[2], pp[3], pp[4], pp[5]); ref(L, pp[0], k); }
          NAT.enableVertexAttribArray.call(gl, idx[q]);
        }
        NAT.bindBuffer.call(gl, ELEM_B, D.elem); ref(L, D.elem, k);
        L.map.set(k, v); skip("vertexArrayMade");
      }
      if (VERIFY) verifyVao(gl, L, idx);
    }
    function ref(L, b, k) { if (!b) return; var r = L.refs.get(b); if (!r) L.refs.set(b, r = []); r.push(k); }
    function verifyVao(gl, L, idx) {
      var D = L.D, n = NAT.getParameter.call(gl, gl.MAX_VERTEX_ATTRIBS);
      for (var i = 0; i < n; i++) {
        var want = !!D.on[i], has = NAT.getVertexAttrib.call(gl, i, gl.VERTEX_ATTRIB_ARRAY_ENABLED);
        if (want !== has) { bad("attrib " + i + " enabled " + has + " v " + want); return; }
        if (!want) continue;
        var p = D.ptr[i]; if (!p) continue;
        if (NAT.getVertexAttrib.call(gl, i, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) !== p[0] || NAT.getVertexAttrib.call(gl, i, gl.VERTEX_ATTRIB_ARRAY_SIZE) !== p[1] || NAT.getVertexAttrib.call(gl, i, gl.VERTEX_ATTRIB_ARRAY_TYPE) !== p[2] ||
          NAT.getVertexAttrib.call(gl, i, gl.VERTEX_ATTRIB_ARRAY_NORMALIZED) !== !!p[3] || NAT.getVertexAttrib.call(gl, i, gl.VERTEX_ATTRIB_ARRAY_STRIDE) !== p[4] || NAT.getVertexAttribOffset.call(gl, i, gl.VERTEX_ATTRIB_ARRAY_POINTER) !== p[5]) { bad("attrib " + i + " pointer"); return; }
      }
      if (NAT.getParameter.call(gl, gl.ELEMENT_ARRAY_BUFFER_BINDING) !== D.elem) bad("index buffer");
    }
    // hand everything back: the game's own vertex arrays, or instancing
    function toPass(gl) {
      var L = gl.__lz; if (!L || L.mode !== "lazy") { if (L) L.mode = "pass"; else gl.__lz = { mode: "pass" }; return; }
      var D = L.D; L.bind(null); L.cur = null;
      for (var i in D.on) { var p = D.ptr[i]; if (p) { NAT.bindBuffer.call(gl, ARRAY_B, p[0]); NAT.vertexAttribPointer.call(gl, +i, p[1], p[2], p[3], p[4], p[5]); } if (D.on[i]) NAT.enableVertexAttribArray.call(gl, +i); else NAT.disableVertexAttribArray.call(gl, +i); }
      for (var i2 in D.ptr) if (!(i2 in D.on)) { var p2 = D.ptr[i2]; NAT.bindBuffer.call(gl, ARRAY_B, p2[0]); NAT.vertexAttribPointer.call(gl, +i2, p2[1], p2[2], p2[3], p2[4], p2[5]); }
      NAT.bindBuffer.call(gl, ELEM_B, D.elem); NAT.bindBuffer.call(gl, ARRAY_B, D.arr);
      L.map.forEach(function(x) { L.del(x); }); if (L.scratch) L.del(L.scratch);
      L.mode = "pass"; var s = S(gl); s.att = {}; s.attOn = {}; s.buf = {};
    }
    (function(P) {
      function lz(name, fn) { var prev = P[name]; if (typeof prev !== "function") return; P[name] = function() { var L = LZ(this); if (L.mode !== "lazy") return prev.apply(this, arguments); return fn.call(this, L, prev, arguments); }; }
      lz("bindBuffer", function(L, prev, a) { if (a[0] === ARRAY_B) { if (L.D.arr === a[1]) skip("bindBuffer"); L.D.arr = a[1]; return; } if (a[0] === ELEM_B) { if (L.D.elem === a[1]) skip("bindBuffer"); L.D.elem = a[1]; return; } return prev.apply(this, a); });
      lz("enableVertexAttribArray", function(L, prev, a) { if (L.D.on[a[0]] === true) skip("enableVertexAttribArray"); L.D.on[a[0]] = true; });
      lz("disableVertexAttribArray", function(L, prev, a) { if (L.D.on[a[0]] === false) skip("disableVertexAttribArray"); L.D.on[a[0]] = false; });
      lz("vertexAttribPointer", function(L, prev, a) { var o = L.D.ptr[a[0]], b = L.D.arr; if (o && o[0] === b && o[1] === a[1] && o[2] === a[2] && o[3] === a[3] && o[4] === a[4] && o[5] === a[5]) skip("vertexAttribPointer"); L.D.ptr[a[0]] = [b, a[1], a[2], a[3], a[4], a[5]]; });
      function drawer(L, prev, a) { ensure(this, L); return prev.apply(this, a); }
      lz("drawArrays", drawer); lz("drawElements", drawer);
      function bufOp(L, prev, a) {
        var t = a[0]; if (t === ARRAY_B) syncArr(this, L); else if (t === ELEM_B) syncElem(this, L);
        return prev.apply(this, a);
      }
      lz("bufferSubData", function(L, prev, a) { var b = a[0] === ARRAY_B ? L.D.arr : a[0] === ELEM_B ? L.D.elem : null; if (b) L.copies.delete(b); return bufOp.call(this, L, prev, a); });
      lz("getBufferParameter", bufOp);
      // (an upload of exactly the bytes the buffer already holds, up to 4 KB:
      // same size, same use, same contents)
      lz("bufferData", function(L, prev, a) {
        var b = a[0] === ARRAY_B ? L.D.arr : a[0] === ELEM_B ? L.D.elem : null, d = a[1];
        if (b && d && typeof d === "object" && d.byteLength != null && d.byteLength <= 4096) {
          var u8 = new Uint8Array(d.buffer || d, d.byteOffset || 0, d.byteLength), c = L.copies.get(b);
          if (c && c.u === a[2] && c.d.length === u8.length) { var eq = true; for (var i = 0; i < u8.length; i++) if (c.d[i] !== u8[i]) { eq = false; break; } if (eq) { skip("bufferData"); return; } }
          var r = bufOp.call(this, L, prev, a); L.copies.set(b, { u: a[2], d: u8.slice() }); return r;
        }
        if (b) L.copies.delete(b);
        return bufOp.call(this, L, prev, a);
      });
      lz("deleteBuffer", function(L, prev, a) {
        var b = a[0], D = L.D, r = L.refs.get(b);
        if (r) { r.forEach(function(k) { var v = L.map.get(k); if (v) { L.del(v); L.map.delete(k); if (L.cur === v) L.cur = undefined; } }); L.refs.delete(b); }
        if (D.arr === b) D.arr = null; if (L.act === b) L.act = null; if (D.elem === b) D.elem = null; if (L.scrElem === b) L.scrElem = undefined;
        for (var i in D.ptr) if (D.ptr[i] && D.ptr[i][0] === b) D.ptr[i] = [null, D.ptr[i][1], D.ptr[i][2], D.ptr[i][3], D.ptr[i][4], D.ptr[i][5]];
        L.copies.delete(b);
        return prev.apply(this, a);
      });
      // what the game asks about comes from what it set
      lz("getParameter", function(L, prev, a) { if (a[0] === this.ARRAY_BUFFER_BINDING) return L.D.arr; if (a[0] === this.ELEMENT_ARRAY_BUFFER_BINDING) return L.D.elem; if (a[0] === 0x85B5) return null; return prev.apply(this, a); });
      lz("getVertexAttrib", function(L, prev, a) { ensure(this, L); return prev.apply(this, a); });
      lz("getVertexAttribOffset", function(L, prev, a) { ensure(this, L); return prev.apply(this, a); });
    })(WebGLRenderingContext.prototype);

    // vertex arrays and instancing from the WebGL 1 extensions: the game using
    // either gets the plain state back
    var getExt = WebGLRenderingContext.prototype.getExtension;
    WebGLRenderingContext.prototype.getExtension = function(n) {
      var e = getExt.call(this, n), gl = this;
      if (e && /vertex_array_object$/i.test(n) && !e.__stG && typeof e.bindVertexArrayOES === "function") { e.__stG = 1; var b = e.bindVertexArrayOES; e.bindVertexArrayOES = function() { toPass(gl); var s = S(gl); s.buf[WebGLRenderingContext.ELEMENT_ARRAY_BUFFER] = undefined; s.att = {}; s.attOn = {}; return b.apply(this, arguments); }; }
      // (three.js asks for instancing at start whether it uses it or not: the
      // layer steps aside on its first actual use)
      if (e && /instanced_arrays$/i.test(n) && !e.__stG && typeof e.vertexAttribDivisorANGLE === "function") {
        e.__stG = 1; var dv = e.vertexAttribDivisorANGLE, dai = e.drawArraysInstancedANGLE, dei = e.drawElementsInstancedANGLE;
        e.vertexAttribDivisorANGLE = function(i) { toPass(gl); delete S(gl).att[i]; return dv.apply(this, arguments); };
        e.drawArraysInstancedANGLE = function() { toPass(gl); return dai.apply(this, arguments); };
        e.drawElementsInstancedANGLE = function() { toPass(gl); return dei.apply(this, arguments); };
      }
      return e;
    };

    // ---- the drawing record of each canvas that goes to the GPU ----
    // Every call that can change a 2D canvas's pixels or drawing state is
    // added to the canvas's record since its last upload; the record counts
    // only if it starts by clearing the whole canvas with no transform or clip
    // (then the pixels depend on nothing but the record and the state it
    // started from, which is written in first).
    var CP = CanvasRenderingContext2D.prototype, OID = new WeakMap(), NID = 0;
    function oid(o) { var i = OID.get(o); if (!i) { i = ++NID; OID.set(o, i); } return i; }
    function val(x) {
      if (x == null || typeof x !== "object") return typeof x === "number" ? String(x) : typeof x === "string" ? JSON.stringify(x) : String(x);
      if (x instanceof HTMLCanvasElement) return x.__is2d ? "C" + oid(x) + "." + (x.__ver || 0) + "." + x.width + "x" + x.height : null;
      if (window.HTMLImageElement && x instanceof HTMLImageElement) return x.complete && x.naturalWidth ? "I" + oid(x) + "." + x.currentSrc : null;
      if (window.HTMLVideoElement && x instanceof HTMLVideoElement) return null;
      if (window.OffscreenCanvas && x instanceof OffscreenCanvas) return null;
      if (window.ImageData && x instanceof ImageData) return null;
      if (window.Path2D && x instanceof Path2D) return "P" + oid(x) + "." + (x.__ver || 0);
      if (x.__sig !== undefined) return x.__sig;
      if (typeof x.length === "number") { var parts = Array.prototype.map.call(x, val); return parts.indexOf(null) >= 0 ? null : "[" + parts.join(",") + "]"; }
      return "O" + oid(x) + "." + (x.__ver || 0);
    }
    var SETTER = {};
    var READONLY = { getImageData: 1, measureText: 1, isPointInPath: 1, isPointInStroke: 1, getTransform: 1, getLineDash: 1, createLinearGradient: 1, createRadialGradient: 1, createConicGradient: 1, createPattern: 1, createImageData: 1, getContextAttributes: 1, isContextLost: 1, constructor: 1, drawFocusIfNeeded: 1 };
    var PROPS = [];
    Object.getOwnPropertyNames(CP).forEach(function(k) {
      var d = Object.getOwnPropertyDescriptor(CP, k); if (!d) return;
      if (typeof d.value === "function" && !READONLY[k]) {
        var f = d.value;
        CP[k] = function() {
          var c = this.canvas; if (c) { c.__ver = (c.__ver || 0) + 1; var r = c.__cd; if (r) note(this, c, r, k, arguments); }
          if (k === "save") (this.__clip || (this.__clip = [0])).push(this.__clip[this.__clip.length - 1]);
          else if (k === "restore") { if (this.__clip && this.__clip.length > 1) this.__clip.pop(); }
          else if (k === "clip") { var cs = this.__clip || (this.__clip = [0]); cs[cs.length - 1] = 1; }
          else if (k === "reset") this.__clip = [0];
          return f.apply(this, arguments);
        };
      } else if (d.set && d.get && k !== "canvas") {
        PROPS.push(k); SETTER[k] = 1;
        Object.defineProperty(CP, k, { configurable: true, enumerable: d.enumerable, get: d.get, set: function(v) { var c = this.canvas; if (c) { var r = c.__cd; if (r) note(this, c, r, k, [v]); } return d.set.call(this, v); } });
      }
    });
    function note(ctx, c, r, k, a) {
      if (!r.started) {
        // (a style set before the clear only matters through the state the
        // clear reads in; the first drawing call decides whether it counts)
        if (SETTER[k]) return;
        r.started = true; r.ok = false;
        if (k === "clearRect" && !(ctx.__clip && ctx.__clip[ctx.__clip.length - 1])) {
          var t = ctx.getTransform ? ctx.getTransform() : null;
          if (t && t.isIdentity && a[0] <= 0 && a[1] <= 0 && a[0] + a[2] >= c.width && a[1] + a[3] >= c.height) {
            r.ok = true; var st = [];
            for (var i = 0; i < PROPS.length; i++) { try { st.push(val(ctx[PROPS[i]])); } catch (e) { st.push("?"); } }
            try { st.push(val(ctx.getLineDash())); } catch (e) {}
            if (st.indexOf(null) >= 0) r.ok = false;
            r.cur = st.join(";") + "|";
          }
        }
      }
      if (!SETTER[k]) r.n++;
      if (!r.ok) return;
      // (the path carries over from before the record: filling or stroking
      // it before a beginPath depends on what came earlier)
      if (k === "beginPath") r.bp = true;
      else if ((k === "fill" || k === "stroke" || k === "clip") && !r.bp && !(a[0] && typeof a[0] === "object")) { r.ok = false; return; }
      var s = k + "(";
      for (var j = 0; j < a.length; j++) { var v = val(a[j]); if (v === null) { r.ok = false; return; } s += (j ? "," : "") + v; }
      r.cur += s + ")";
      if (r.cur.length > 200000) r.ok = false;
    }
    // gradients and patterns are known by what they're made of, not which
    // object they are (the game makes the scoreboard's gradient anew every
    // frame): the same arguments and stops paint the same
    ["createLinearGradient", "createRadialGradient", "createConicGradient", "createPattern"].forEach(function(k) {
      var f = CP[k]; if (typeof f !== "function") return;
      CP[k] = function() { var g = f.apply(this, arguments); if (g && typeof g === "object") { var parts = Array.prototype.map.call(arguments, val); g.__sig = parts.indexOf(null) >= 0 ? null : k + "(" + parts.join(",") + ")"; } return g; };
    });
    if (window.CanvasGradient) { var acs = CanvasGradient.prototype.addColorStop; CanvasGradient.prototype.addColorStop = function(o, c) { var r = acs.call(this, o, c); if (this.__sig !== null) this.__sig = (this.__sig || "G" + oid(this)) + "|" + val(o) + "," + val(c); return r; }; }
    if (window.CanvasPattern && CanvasPattern.prototype.setTransform) { var pst = CanvasPattern.prototype.setTransform; CanvasPattern.prototype.setTransform = function(m) { var r = pst.apply(this, arguments); this.__sig = null; return r; }; }
    // what a record refers to that can change in place
    [window.Path2D && Path2D.prototype].forEach(function(PP) {
      if (!PP) return; Object.getOwnPropertyNames(PP).forEach(function(k) { var d = Object.getOwnPropertyDescriptor(PP, k); if (!d || typeof d.value !== "function" || k === "constructor") return; var f = d.value; PP[k] = function() { this.__ver = (this.__ver || 0) + 1; return f.apply(this, arguments); }; });
    });
    // a resize clears the canvas and its state: it doesn't count as the same
    ["width", "height"].forEach(function(k) {
      var d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, k); if (!d || !d.set) return;
      Object.defineProperty(HTMLCanvasElement.prototype, k, { configurable: true, enumerable: d.enumerable, get: d.get, set: function(v) { this.__ver = (this.__ver || 0) + 1; if (this.__cd) { this.__cd.n++; this.__cd.ok = false; } return d.set.call(this, v); } });
    });
    // text drawn before a font finished loading looks different after
    try { if (document.fonts) { document.fonts.addEventListener("loadingdone", function() { fontEp++; }); document.fonts.addEventListener("loading", function() { fontEp++; }); } } catch (e) {}
  }

  // ---- 5. no FPS drops: the quality governor ----
  // The game's own "auto" quality turns antialiasing off after ~8 s under
  // 45 FPS, and that rebuilds its whole renderer (a new GPU context, every
  // texture sent and every shader compiled again) at the very moment it's
  // struggling; it's switched off. Instead, while frames are being dropped
  // (frame times against the screen's refresh), the settings that take
  // effect at once go down one step at a time, the least visible first. In a
  // measured match (software GPU): galaxies, nebulae, planets and moons off
  // +51% FPS, background off +36%, full resolution off +52%. After a clean
  // while a step comes back; one that brings drops back waits twice as long.
  var GOV_ON = !OFF && (LS(K.gov) == null ? CFG.govDefault !== "0" : LS(K.gov) !== "0");
  var STEPS = [
    { name: "full quality", set: {} },
    { name: "galaxies off", set: { galaxies: false } },
    { name: "nebulae off", set: { galaxies: false, nebulae: false } },
    { name: "planets off", set: { galaxies: false, nebulae: false, planets: false, moons: false } },
    { name: "background off", set: { galaxies: false, nebulae: false, planets: false, moons: false, background: false } },
    { name: "lower resolution", set: { galaxies: false, nebulae: false, planets: false, moons: false, background: false, fullres: false } }
  ];
  var GV = CORE.gov = { on: GOV_ON, settings: null, step: 0, fps: 0, dropPct: 0, vsync: 0, changes: 0, wait: {}, lastChange: 0, log: [], steps: STEPS };
  // the game's settings object, found by its "forced" overrides (which its
  // check() reads before the saved value)
  var cands = [];
  try {
    Object.defineProperty(Object.prototype, "forced", { configurable: true,
      set: function(v) { Object.defineProperty(this, "forced", { value: v, writable: true, configurable: true, enumerable: true }); if (cands && cands.length < 50) cands.push(this); },
      get: function() { return undefined; } });
  } catch (e) {}
  function findSettings() {
    if (GV.settings) return GV.settings;
    for (var i = 0; cands && i < cands.length; i++) { var c = cands[i]; if (c && typeof c.check === "function" && c.parameters && c.parameters.fullres && c.parameters.antialias && c.forced) { GV.settings = c; break; } }
    if (GV.settings) { try { delete Object.prototype.forced; } catch (e) {} cands = null; GV.settings.auto = false; }
    // (not found within two minutes: a game update changed it; stand down)
    else if (performance.now() > 120000 && cands) { try { delete Object.prototype.forced; } catch (e) {} cands = null; }
    return GV.settings;
  }
  CORE.settings = findSettings;
  function apply(step) {
    var st = findSettings(); if (!st) return;
    var all = STEPS[STEPS.length - 1].set, want = STEPS[step].set;
    for (var k in all) { if (k in want) st.forced[k] = { value: want[k] }; else delete st.forced[k]; }
    GV.step = step; GV.lastChange = performance.now(); GV.changes++;
    GV.log.push(Math.round(performance.now() / 1000) + "s " + STEPS[step].name); if (GV.log.length > 30) GV.log.shift();
  }
  CORE.setGov = function(on, persist) {
    GV.on = GOV_ON = !!on;
    if (persist && K.gov) try { localStorage.setItem(K.gov, on ? "1" : "0"); } catch (e) {}
    if (!on && GV.step) apply(0);
  };
  // one frame time per frame (every requestAnimationFrame callback of a
  // frame is given the same time)
  var lastT = 0, D = [], raf = window.requestAnimationFrame;
  window.requestAnimationFrame = function(cb) {
    return raf.call(window, function(t) {
      if (t !== lastT) { if (lastT && t - lastT < 1000) { D.push(t - lastT); if (D.length > 600) D.shift(); } lastT = t; }
      return cb(t);
    });
  };
  every(function tick() {
    var st = findSettings(); if (st) st.auto = false;
    if (!GOV_ON || !st || document.hidden || D.length < 60) return;
    var now = performance.now(), recent = D.slice(-Math.min(D.length, 180));
    var srt = recent.slice().sort(function(a, b) { return a - b; });
    var vs = srt[Math.floor(srt.length * .1)]; GV.vsync = vs;
    var drops = 0, sum = 0; for (var i = 0; i < recent.length; i++) { sum += recent[i]; if (recent[i] > vs * 1.6) drops++; }
    GV.fps = Math.round(1000 * recent.length / sum); GV.dropPct = Math.round(1000 * drops / recent.length) / 10;
    var since = now - GV.lastChange;
    if (GV.dropPct >= 4 && since > 3000 && GV.step < STEPS.length - 1) {
      if (since < 8000 && GV.lastUp) GV.wait[GV.step] = Math.min(240000, (GV.wait[GV.step] || 20000) * 2);
      GV.lastUp = false; apply(GV.step + 1); D.length = 0;
    } else if (GV.dropPct < .6 && GV.step > 0 && since > (GV.wait[GV.step - 1] || 20000)) {
      GV.lastUp = true; apply(GV.step - 1); D.length = 0;
    }
  }, 1000);
  CORE.readout = function(el) { if (el) el.textContent = GV.fps + " fps · drops " + GV.dropPct + "% · " + STEPS[GV.step].name + (GOV_ON ? "" : " (governor off)"); };

  // ---- 6. lighter effects ----
  // Each is behind a flag in `on` (the host's settings). They change what's
  // drawn, on purpose, for frames; each works the moment its flag changes.
  var FXS = CORE.fx = { renderers: 0, world: false, sparks: false, lasers: 0, sun: false, trail: false, hud: { figures: false, info: false }, asteroids: false, culled: 0 };
  function wrapCtor(Orig, make) { var W = make(Orig); W.prototype = Orig.prototype; try { Object.setPrototypeOf(W, Orig); } catch (e) {} W.__perfW = 1; return W; }
  function trapProp(obj, name, wrap) {
    var val = obj[name]; if (val) val = wrap(val);
    try { Object.defineProperty(obj, name, { configurable: true, enumerable: true, get: function() { return val; }, set: function(v) { val = v && !v.__perfW ? wrap(v) : v; } }); } catch (e) {}
  }
  // (made with Reflect.construct: a three.js whose WebGLRenderer is a class,
  // r125 on, can not be called as a function; older ones are made the same)
  function threeTraps(T) { trapProp(T, "WebGLRenderer", function(R0) { return wrapCtor(R0, function(O) { return function() { var r = Reflect.construct(O, arguments, new.target || O); onRenderer(r); return r; }; }); }); }
  try {
    var t3v = window.THREE;
    if (t3v) threeTraps(t3v);
    else Object.defineProperty(window, "THREE", { configurable: true, enumerable: true, get: function() { return t3v; }, set: function(v) { t3v = v; if (v && typeof v === "object" && !v.__perfT) { try { Object.defineProperty(v, "__perfT", { value: 1 }); } catch (e) {} threeTraps(v); } } });
  } catch (e) {}
  // The one render hook: every renderer the game makes, from the moment it's
  // made. Before a world draw: the effects below, then the host's passes in
  // the order they were added; after it, the host's after-passes.
  var CAM = null, SC = new WeakMap();
  function onRenderer(r) {
    FXS.renderers++; var f = r.render;
    r.render = function(scene, cam) {
      var I = null;
      if (scene) { try { I = beforeRender(scene, cam); } catch (e) {} for (var i = 0; i < PRE.length; i++) try { PRE[i](scene, cam, I, this); } catch (e) {} }
      try { return f.apply(this, arguments); }
      finally { if (scene) for (var j = 0; j < POST.length; j++) try { POST[j](scene, cam, I, this); } catch (e) {} }
    };
  }
  function attrs(o) { return o && o.geometry && o.geometry.attributes ? o.geometry.attributes : null; }
  // what a scene holds, looked at again every 2 s (new ships, asteroids)
  function scan(scene, I) {
    I.lasers = []; I.sparks = []; I.spin = []; I.hedra = []; I.sun = null; I.at = performance.now();
    scene.traverse(function(o) {
      if (o.type === "Points") { var a = attrs(o); if (!a) return; if (a.speedratio) I.lasers.push(o); else if (a.speed && a.opac && a.time && !a.type && !a.figure && !a.startype) I.sparks.push(o); return; }
      if (o.type !== "Mesh") return;
      var g = o.geometry && o.geometry.type;
      if (g === "IcosahedronGeometry" || g === "OctahedronGeometry") I.hedra.push(o);
      else if (o.parent && o.parent.type === "Group") I.spin.push(o);
    });
    I.world = I.lasers.length > 0;
    // (the sun: a large mesh, not a group, at the middle of the world)
    if (I.world) for (var i = 0; i < scene.children.length; i++) { var c = scene.children[i]; if (!c || c.type === "Group" || !c.isMesh || !c.position || !c.scale) continue; if (Math.abs(c.position.x) > 5 || Math.abs(c.position.y) > 5 || c.scale.x < 20) continue; I.sun = c; break; }
  }
  function hide(o, off) { if (off) { if (o.visible) { o.visible = false; o.__pcHid = 1; } } else if (o.__pcHid) { o.visible = true; o.__pcHid = 0; } }
  function beforeRender(scene, cam) {
    var I = SC.get(scene); if (!I) { I = {}; SC.set(scene, I); scan(scene, I); }
    else if (performance.now() - I.at > 2000) scan(scene, I);
    if (!I.world) return I;
    FXS.world = true; FXS.lasers = I.lasers.length; FXS.sparks = I.sparks.length > 0; FXS.sun = !!I.sun;
    if (cam && cam.position) CAM = cam.position;
    var i;
    for (i = 0; i < I.sparks.length; i++) hide(I.sparks[i], ON.noparticles);
    if (I.sun) hide(I.sun, ON.disablesuns);
    if (ON.staticobj) for (i = 0; i < I.hedra.length; i++) I.hedra[i].rotation.set(0, 0, 0);
    if (ON.nospin) for (i = 0; i < I.spin.length; i++) I.spin[i].rotation.set(0, 0, 0);
    var st = findSettings();
    if (st && st.forced) { if (ON.noparticles) { st.forced.explolight = { value: false }; FXS.el = 1; } else if (FXS.el) { delete st.forced.explolight; FXS.el = 0; } }
    return I;
  }
  // High-Perf Lasers: the laser system's trail ring read as at most 5 points
  // while the flag is on (set on the object as the game builds it)
  try {
    Object.defineProperty(Object.prototype, "trail_size", { configurable: true, get: function() { return undefined; },
      set: function(v) { var real = v; Object.defineProperty(this, "trail_size", { configurable: true, enumerable: true, get: function() { return ON.highperf ? Math.max(1, Math.min(real, 5)) : real; }, set: function(n) { real = n; } }); FXS.trail = true; } });
  } catch (e) {}
  // HUD Throttle: the HUD bars (each bar on its own clock: setBar's first
  // argument) and the FPS/ping panel at most 15 times a second. The game
  // calls these only when a value changes, so a call that comes too soon is
  // kept and applied when its 1/15 s comes: the last value always shows.
  function throttle(proto, k, tag, perArg) {
    var o = proto[k]; if (typeof o !== "function" || o.__perfT) return;
    var w = function() {
      if (!ON.hudthrottle) return o.apply(this, arguments);
      var self = this, key = perArg ? String(arguments[0]) : "_", T = this.__pcHud || (this.__pcHud = {}), t = T[key] || (T[key] = { at: -1e9, args: null, timer: 0 });
      var n = performance.now(), wait = 66.6667 - (n - t.at);
      if (wait <= 0 && !t.timer) { t.at = n; return o.apply(this, arguments); }
      t.args = Array.prototype.slice.call(arguments);
      if (!t.timer) t.timer = setTimeout(function() { t.timer = 0; t.at = performance.now(); var a = t.args; t.args = null; if (a) o.apply(self, a); }, Math.max(0, wait));
    };
    w.__perfT = 1; w.__original = o; proto[k] = w; FXS.hud[tag] = true;
  }
  CORE.whenClass(function(p) { return typeof p.setBar === "function" && typeof p.updateLives === "function"; }, function(p) { throttle(p, "setBar", "figures", true); });
  CORE.whenClass(function(p) { return typeof p.repaint === "function" && /FPS|ping/.test(String(p.repaint)); }, function(p) { throttle(p, "repaint", "info", false); }, 60000);
  // Off-Screen Asteroid Culling: an asteroid farther than 1,400 (times
  // cullScale) from the camera has its model updated every 6th frame.
  CORE.whenClass(function(p) {
    var names = Object.getOwnPropertyNames(p);
    for (var i = 0; i < names.length; i++) { var d = Object.getOwnPropertyDescriptor(p, names[i]); if (!d || typeof d.value !== "function" || names[i] === "constructor") continue; var s = String(d.value); if (s.indexOf("rotation_period") >= 0 && s.indexOf("this.pop<15") >= 0 && /this\.[\w$]+\.rotation\.y=\w+%this\.rotation_period/.test(s)) { p.__pcCullName = names[i]; return true; } }
    return false;
  }, function(p) {
    var k = p.__pcCullName, o = p[k], mp = /this\.([\w$]+)\.rotation\.y=\w+%this\.rotation_period/.exec(String(o))[1];
    p[k] = function() {
      if (!ON.offscreencull || !CAM) return o.apply(this, arguments);
      var m = this[mp]; if (!m || !m.position) return o.apply(this, arguments);
      var dx = m.position.x - CAM.x, dy = m.position.y - CAM.y, r = 1400 * (CORE.cullScale() || 1);
      if (dx * dx + dy * dy <= r * r) return o.apply(this, arguments);
      this.__pcC = ((this.__pcC || 0) + 1) % 6; if (this.__pcC === 0) return o.apply(this, arguments);
      FXS.culled++;
    };
    FXS.asteroids = true;
  });
})();
// #endregion perf-core
// ---- Studio: its switches, ship outlines and keys, on the perf core ----
(function() {
  "use strict";
  if (window.__studio) return;
  var CORE = window.__perfCore, GV = CORE.gov;
  var LS = function(k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  // (the app it runs in names itself: Syndicate Studio or Sisyphus)
  var BRAND = String(window.__studioBrand || "SYNDICATE STUDIO").replace(/[<>&"]/g, "");
  var FX = {
    noparticles:   { name: "Remove particle effects", def: "1" },
    highperf:      { name: "High-Perf Lasers", def: "1" },
    disablesuns:   { name: "Disable Suns", def: "1" },
    hudthrottle:   { name: "HUD Throttle (15fps)", def: "1" },
    offscreencull: { name: "Off-Screen Asteroid Culling", def: "1" },
    staticobj:     { name: "Static Objects", def: "1" },
    nospin:        { name: "Stop Spinning", def: "1" },
    outlines:      { name: "Ship outlines (ship hue)", def: "1" },
    // (the game's own switch, its localStorage "effets": "0" turns off the
    // 2026-12 explosions; from the next match)
    lightfx:       { name: "Lighter explosions (the game's older ones; next match)", def: "0" }
  };
  var FXV = CORE.on;
  for (var fk in FX) { var fv = LS("STUDIO_fx_" + fk); FXV[fk] = !CORE.off && (fv == null ? FX[fk].def : fv) === "1"; }
  FXV.lightfx = LS("effets") === "0";
  window.__studio = { version: "2.8.11", off: CORE.off, verify: CORE.verify, stats: CORE.stats, gov: GV, fx: CORE.fx, fxOn: FXV };

  // Ship outlines: a copy of each ship part a little larger, back faces only,
  // in the part's own glow colour (the ship's hue), behind it; asteroids and
  // see-through parts skipped. New ships are picked up every 2 s.
  var OL = new WeakMap(), OLS = [];
  // (2.6.1: since the 2026-12 rewrite asteroids and snowballs aren't
  // icosahedron geometry any more; their models' meshes are marked as made,
  // so outlines stay on ships: 400 outlined asteroids doubled their drawing)
  CORE.whenClass(function(p) { return typeof p.getInstance === "function" && /new THREE\.Mesh\(this\.[\w$]+,/.test(String(p.getInstance)); }, function(p) {
    var gi = p.getInstance;
    p.getInstance = function() {
      var m = gi.apply(this, arguments);
      try { if (m && m.geometry) m.geometry.userData.ycNoOL = 1; } catch (e) {}
      return m;
    };
  }, 600000);
  CORE.onRender(function(scene, cam, I) {
    var T = window.THREE; if (!I || !I.world || !T || !T.MeshBasicMaterial) return;
    if (FXV.outlines && I.olAt !== I.at) {
      I.olAt = I.at;
      for (var i = 0; i < scene.children.length; i++) {
        var g = scene.children[i]; if (!g || g.type !== "Group") continue;
        g.traverse(function(o) {
          if (!o.isMesh || o.__stOL || OL.has(o) || !o.material || !o.geometry) return;
          var m = o.material; if (m.transparent === true || m.blending === T.AdditiveBlending) return;
          if (/hedron/i.test(o.geometry.type || "") || o.geometry.userData && o.geometry.userData.ycNoOL) return;
          if (!/^Mesh(Lambert|Phong|Standard|Basic)Material$/.test(m.type)) return;
          var hex = m.emissive && m.emissive.getHex() ? m.emissive.getHex() : m.color ? m.color.getHex() : 0xffffff;
          var ol = new T.Mesh(o.geometry, new T.MeshBasicMaterial({ color: hex, side: T.BackSide, depthWrite: false, transparent: true, opacity: .85 }));
          ol.scale.set(1.12, 1.12, 1.12); ol.__stOL = 1; o.add(ol); OL.set(o, ol); OLS.push(ol);
        });
      }
    }
    if (OLS.length && OLS.__on !== FXV.outlines) { for (var j = 0; j < OLS.length; j++) OLS[j].visible = FXV.outlines; OLS.__on = FXV.outlines; }
  });

  function setStudio(k, on) {
    ALLOFF = null; window.__studio.allOff = false;
    if (k === "gov") { CORE.setGov(on, true); return; }
    FXV[k] = on; try { localStorage.setItem("STUDIO_fx_" + k, on ? "1" : "0"); } catch (x) {}
    if (k === "lightfx") try { if (on) localStorage.setItem("effets", "0"); else localStorage.removeItem("effets"); } catch (x) {}
  }
  // ] : every Studio change off, and ] again: back to what was on before
  var ALLOFF = null;
  function allOff() {
    if (!ALLOFF) {
      ALLOFF = { fx: {}, gov: GV.on }; for (var k in FX) { ALLOFF.fx[k] = FXV[k]; FXV[k] = false; }
      CORE.setGov(false, false);
    } else {
      for (var k3 in ALLOFF.fx) FXV[k3] = ALLOFF.fx[k3]; CORE.setGov(ALLOFF.gov, false); ALLOFF = null;
    }
    window.__studio.allOff = !!ALLOFF;
    [document.querySelector(".modal .modalbody"), PANEL].forEach(function(b) { if (!b) return; var ins = b.querySelectorAll("input[data-studio]"); for (var i = 0; i < ins.length; i++) { var kk = ins[i].getAttribute("data-studio"); ins[i].checked = kk === "gov" ? GV.on : !!FXV[kk]; } });
  }
  function rows() { var r = [{ k: "gov", name: "No FPS drops (smart quality)", on: GV.on }]; for (var k in FX) r.push({ k: k, name: FX[k].name, on: FXV[k] }); return r; }
  // The game's own Settings, under its vanilla options: a section with the
  // same switches (the game builds its settings with buildSettings, a name
  // that survives its minifier)
  function addStudioRows(body) {
    if (!body || body.querySelector("[data-studio]")) return;
    var h = '<div class="option" style="margin-top:12px;opacity:.75;font-size:.8em;letter-spacing:.12em">' + BRAND + '</div>';
    rows().forEach(function(r) { h += '<div class="option">' + r.name + '<label class="switch"><input type="checkbox" data-studio="' + r.k + '"' + (r.on ? ' checked="checked"' : "") + '><div class="slider"></div></label></div>'; });
    body.insertAdjacentHTML("beforeend", h);
    body.addEventListener("change", function(e) { var k = e.target && e.target.getAttribute && e.target.getAttribute("data-studio"); if (k) setStudio(k, !!e.target.checked); });
  }
  CORE.whenClass(function(p) { return typeof p.buildSettings === "function"; }, function(p) {
    var bs = p.buildSettings;
    p.buildSettings = function() { var r = bs.apply(this, arguments); try { addStudioRows(document.querySelector(".modal .modalbody")); } catch (e) {} return r; };
  });
  // \ : a settings panel over the game (the game's own Settings screen
  // belongs to the lobby, hidden in a match): the game's switches, set
  // through its settings as its menu does, then the Studio ones
  var PANEL = null;
  // (its look, the home screen's: an anime-mecha cockpit terminal. Neon
  // cyan and magenta on near-black, cut corners, scanlines and a grid, HUD
  // brackets on the cards, square neon switches, Orbitron and Share Tech
  // Mono. A header (name, version, search, close), tabs down the left, the
  // page on the right. Small windows (the [ list) use the same classes
  // without the tabs.)
  var SB_CSS = (function(P) {
    var C = "#00ff41", M = "#00a83a", DK = "#000000", DIM = "rgba(0,255,65,.55)", LN = "rgba(0,255,65,.22)";
    var MONO = "'Share Tech Mono','JetBrains Mono',Consolas,'Courier New',monospace", HEAD = "Orbitron,'Share Tech Mono',Consolas,monospace";
    var CUT = "polygon(16px 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%,0 16px)", CUT2 = "polygon(7px 0,100% 0,100% calc(100% - 7px),calc(100% - 7px) 100%,0 100%,0 7px)";
    var SCAN = "repeating-linear-gradient(0deg,rgba(0,255,65,.04) 0 1px,transparent 1px 3px)", GRID = "linear-gradient(rgba(0,255,65,.05) 1px,transparent 1px) 0 0/24px 24px,linear-gradient(90deg,rgba(0,255,65,.05) 1px,transparent 1px) 0 0/24px 24px";
    return [
    "@keyframes sbBlink{50%{opacity:0}}",
    P + "{background:" + SCAN + "," + GRID + ",linear-gradient(160deg,#020a04," + DK + " 70%);border:0;border-radius:0;clip-path:" + CUT + ";filter:drop-shadow(0 0 1px " + C + ") drop-shadow(0 0 18px rgba(0,255,65,.25));box-shadow:inset 0 0 0 1px " + LN + ";color:#7dff9a;font-family:" + MONO + ";text-shadow:none;overflow:hidden}",
    P + " *{box-sizing:border-box}",
    P + " ::-webkit-scrollbar{width:7px}" + P + " ::-webkit-scrollbar-thumb{background:" + DIM + "}" + P + " ::-webkit-scrollbar-track{background:rgba(0,255,65,.05)}",
    P + " .modaltitle{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:12px;margin:0;padding:11px 16px 11px 22px;font-family:" + MONO + ";font-size:14px;font-weight:normal;letter-spacing:.16em;text-align:left;color:" + C + ";background:rgba(0,255,65,.07);border-bottom:1px solid " + LN + "}",
    P + " .yc-logo{width:11px;height:11px;flex:none;transform:rotate(45deg);background:" + C + ";box-shadow:0 0 10px " + C + "}",
    P + " .yc-name{font-family:" + HEAD + ";font-weight:900;font-size:16px;letter-spacing:.2em;color:#c8ffd4;text-shadow:0 0 10px rgba(0,255,65,.7)}",
    P + " .yc-ver{font-size:11px;letter-spacing:.12em;color:" + M + ";padding:1px 7px;border:1px solid rgba(0,200,70,.6);clip-path:" + CUT2 + "}",
    P + " .yc-search{margin-left:auto;width:min(230px,30vw);font-family:" + MONO + ";font-size:13px;letter-spacing:.08em;color:" + C + ";background:rgba(0,0,0,.5);border:1px solid " + LN + ";border-radius:0;padding:6px 10px;outline:none;clip-path:" + CUT2 + "}",
    P + " .yc-search::placeholder{color:" + DIM + "}" + P + " .yc-search:focus{border-color:" + C + ";box-shadow:0 0 10px rgba(0,255,65,.3)}",
    P + " .sbs-x{cursor:pointer;font-size:15px;line-height:1;padding:6px 9px;color:" + M + ";margin-left:auto;border:1px solid rgba(0,200,70,.5);clip-path:" + CUT2 + "}" + P + " .yc-search+.sbs-x{margin-left:0}" + P + " .sbs-x:hover{color:#c8ffd4;background:rgba(0,200,70,.35)}",
    P + " .yc-shell{display:grid;grid-template-columns:190px 1fr;min-height:0;height:calc(100% - 52px)}",
    P + " .yc-nav{padding:12px 10px;border-right:1px solid " + LN + ";background:rgba(0,0,0,.35);overflow:auto}",
    P + " .yc-tab{display:flex;align-items:center;gap:10px;width:100%;margin:0 0 4px;padding:9px 12px;font-family:" + MONO + ";font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:" + DIM + ";text-align:left;background:none;border:1px solid transparent;border-radius:0;cursor:pointer;position:relative;clip-path:" + CUT2 + "}",
    P + " .yc-tab:hover{color:#c8ffd4;border-color:" + LN + "}" + P + " .yc-tab.on{color:#c8ffd4;background:linear-gradient(90deg,rgba(0,255,65,.2),rgba(0,255,65,.04));border-color:rgba(0,255,65,.45)}",
    P + " .yc-tab.on:before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:" + M + ";box-shadow:0 0 8px " + M + "}",
    P + " .yc-ic{width:18px;text-align:center;color:" + C + ";font-size:14px;text-shadow:0 0 8px rgba(0,255,65,.7)}",
    P + " .modalbody{padding:6px 22px 22px;overflow:auto}",
    P + " .yc-shell .modalbody{height:100%;padding-bottom:48px}" + P + " .yc-miss{display:none!important}",
    P + " .yc-page{display:none}" + P + " .yc-page.on{display:block}" + P + " .yc-search-on .yc-page{display:block}" + P + " .yc-search-on .yc-page.yc-none{display:none}",
    P + " .yc-h{margin:14px 0 8px;font-family:" + HEAD + ";font-size:19px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:#c8ffd4;text-shadow:0 0 10px rgba(0,255,65,.6)}",
    P + " .yc-h:before{content:'// ';color:" + M + ";text-shadow:0 0 8px rgba(0,200,70,.7)}",
    P + " .yc-sub{margin:0 0 12px;font-size:12.5px;letter-spacing:.04em;color:" + DIM + "}",
    P + " .yc-card{position:relative;background:rgba(6,6,6,.7);border:1px solid " + LN + ";padding:2px 14px;margin-bottom:12px;clip-path:" + CUT2 + "}",
    P + " .yc-card:before,.studio-sb .yc-card:after{content:'';position:absolute;width:12px;height:12px;pointer-events:none}",
    P + " .yc-card:before{right:0;top:0;border-top:2px solid " + C + ";border-right:2px solid " + C + "}" + P + " .yc-card:after{left:0;bottom:0;border-bottom:2px solid " + M + ";border-left:2px solid " + M + "}",
    P + " .sbs-hint{opacity:1;color:" + DIM + ";font-size:12px;letter-spacing:.06em;text-align:center;margin:8px 0 10px;text-shadow:none}",
    P + " .studio-sec{margin:16px 0 6px;font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:" + M + "}",
    P + " .option{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:42px;margin:0;padding:6px 0;font-size:14px;letter-spacing:.03em;line-height:1.35;color:#a5ffb5;border:0;border-top:1px dashed rgba(0,255,65,.14);background:none}",
    P + " .yc-card .option:first-child,.studio-sb .modalbody>.option:first-of-type{border-top:0}",
    P + " .switch{position:relative;display:inline-block;flex:none;width:46px;height:22px;margin:0;cursor:pointer}",
    P + " .switch input{position:absolute;opacity:0;width:0;height:0;margin:0}",
    P + " .slider{position:absolute;inset:0;border-radius:0;background:rgba(0,0,0,.6);border:1px solid rgba(0,255,65,.35);transition:background .12s,border-color .12s;clip-path:" + CUT2 + "}",
    P + " .slider:before{content:'';position:absolute;left:3px;top:3px;width:14px;height:14px;border-radius:0;background:" + DIM + ";transition:transform .12s,background .12s}",
    P + " input:checked+.slider{background:rgba(0,255,65,.22);border-color:" + C + ";box-shadow:inset 0 0 10px rgba(0,255,65,.35)}",
    P + " input:checked+.slider:before{transform:translateX(24px);background:" + C + ";box-shadow:0 0 8px " + C + "}",
    P + " button{font-family:" + MONO + ";font-size:12.5px;letter-spacing:.1em;text-transform:uppercase;color:" + C + ";text-shadow:none;background:rgba(0,0,0,.5);border:1px solid rgba(0,255,65,.45);border-radius:0;padding:5px 12px;cursor:pointer;clip-path:" + CUT2 + "}",
    P + " button:hover{color:#c8ffd4;background:rgba(0,255,65,.18);border-color:" + C + "}",
    P + " select{font-family:" + MONO + "!important;font-size:12.5px;color:" + C + "!important;background:rgba(0,0,0,.6)!important;border:1px solid rgba(0,255,65,.45)!important;border-radius:0!important;padding:5px 8px!important}",
    P + " select option{background:#020a04;color:#7dff9a}",
    P + " input[type=range]{accent-color:" + C + "}" + P + " input[type=password],.studio-sb input[type=text]{font-family:" + MONO + ";font-size:13px;color:" + C + ";background:rgba(0,0,0,.5);border:1px solid rgba(0,255,65,.45);border-radius:0;padding:5px 8px}",
    P + " .yc-guide{font-size:13.5px;line-height:1.6;color:#7dff9a}" + P + " .yc-guide h3{margin:18px 0 6px;font-family:" + HEAD + ";font-size:13px;letter-spacing:.2em;text-transform:uppercase;color:" + C + "}" + P + " .yc-guide h3:before{content:'> ';color:" + M + "}",
    P + " .yc-guide p{margin:0 0 8px}" + P + " .yc-guide ul{margin:0 0 8px;padding-left:18px}" + P + " .yc-guide li{margin:3px 0}" + P + " .yc-guide li::marker{color:" + M + "}" + P + " .yc-guide b{color:#c8ffd4;font-weight:normal;text-shadow:0 0 6px rgba(0,255,65,.5)}",
    P + " .yc-keys{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:6px 0 10px}" + P + " kbd{display:inline-block;min-width:26px;text-align:center;font:12px/1 " + MONO + ";color:" + C + ";padding:5px 7px;background:rgba(0,0,0,.55);border:1px solid rgba(0,255,65,.5);border-radius:0;box-shadow:0 0 6px rgba(0,255,65,.25)}",
    P + " .yc-foot{position:absolute;left:0;right:0;bottom:0;padding:7px 18px;font-size:11.5px;letter-spacing:.12em;color:" + DIM + ";text-align:right;background:#010603;border-top:1px solid " + LN + ";pointer-events:none}",
    P + " .yc-foot:before{content:'\u25cf SYS.ONLINE';float:left;color:#c8ffd4;animation:sbBlink 1.6s steps(1) infinite}",
    "@media (max-width:640px){" + P + " .yc-shell{grid-template-columns:1fr}" + P + " .yc-nav{display:flex;overflow:auto;border-right:0;border-bottom:1px solid " + LN + "}" + P + " .yc-tab{width:auto;white-space:nowrap}}"
  ].join(""); })(".studio-modal.studio-sb");
  window.__studioSbCss = SB_CSS;
  // the tabs: one per section, each with its mark; the Guide last
  var TAB_IC = { "Game": "\u2699", "Performance": "\u26a1", "Camera": "\u25ce", "Visuals": "\u25c8", "Gameplay": "\u25b6", "GENESIS crossover": "\u2726", "Radar": "\u25c9", "Combat": "\u271c", "Combat hotkeys": "\u2328", "Guide": "?" };
  var TAB_SUB = {
    "Game": "The game's own settings, as in its Settings menu.",
    "Performance": "Less work for your graphics card. For the most: Enhanced Graphics off (Game tab) gives the game's classic look, and Lighter explosions.",
    "Camera": "How far you see: mouse-wheel zoom and the wider view.",
    "Visuals": "What ships, tags, gems and the scoreboard show.",
    "Gameplay": "Respawn, controls, teams, your name" + (window.__TAURI__ ? ", recording" : "") + ".",
    "GENESIS crossover": "Players of the GENESIS client, marked in gold.",
    "Radar": "The game's radar and the big radar (E).",
    "Combat": "Aim Assist, Dodge Assist and the Duel Pilot.",
    "Combat hotkeys": "Keys for weapons, gems, upgrades and the Duel Pilot. Click a key to set it."
  };
  function guideHtml() {
    var app = !!window.__TAURI__, xo = !!window.__studioCrossover;
    return '<div class="yc-guide">' +
      "<h3>Getting started</h3><p>Open starblast.io and join a match. Everything is set up already; press <kbd>\\</kbd> any time to open this window, and <kbd>Esc</kbd> or <kbd>\\</kbd> to close it. Changes save by themselves.</p>" +
      '<h3>Keys</h3><div class="yc-keys">' +
      "<kbd>\\</kbd><span>This window</span>" +
      "<kbd>[</kbd><span>Allies &amp; enemies: mark players green or red</span>" +
      "<kbd>]</kbd><span>Turn every mod off, and back on (to compare, or if something looks wrong)</span>" +
      "<kbd>E</kbd><span>The big radar over the screen</span>" +
      "<kbd>Q</kbd><span>Hold for Aim Assist (when it's on, Combat tab)</span>" +
      "<kbd>Wheel</kbd><span>Zoom in and out (Camera tab); <kbd>0</kbd> resets</span>" +
      "<kbd>F9</kbd><span>A small FPS readout</span>" +
      (app ? "<kbd>F11</kbd><span>Full screen</span>" : "") +
      "</div>" +
      "<h3>The tabs</h3><ul>" +
      "<li><b>Performance</b>: smoother frames for the same picture. Leave these on; <b>No FPS drops</b> lowers detail only while the game is struggling.</li>" +
      "<li><b>Camera</b>: zoom with the mouse wheel; <b>Extended view</b> shows more of the map.</li>" +
      "<li><b>Visuals</b>: ESP lines and boxes, stronger ship colours, extra info on ship tags (energy, lives), your own tag, low-poly gems and asteroids (faster), ship icons on the scoreboard.</li>" +
      "<li><b>Gameplay</b>: fast respawn, joining closed teams, your name in lowercase" + (app ? ", recording matches to Videos\\Starblast" : "") + ".</li>" +
      "<li><b>Radar</b>: the whole map on the game's radar with names and tiers; <kbd>E</kbd> opens a big radar.</li>" +
      "<li><b>Combat</b>: <b>Aim Assist</b> (hold <kbd>Q</kbd>, or while firing) leads your shots onto an enemy; <b>Dodge Assist</b> steers out of shots; the <b>Duel Pilot</b> plays a Speedster duel for you: pick the opponent (or Auto) and the Speedster (Auto, Revamp or Legacy). The <b>Invasion Pilot</b> plays Invasion for you: switch it on before you join. Its runs aren't ranked (it joins without your ECP).</li>" +
      "<li><b>Combat hotkeys</b>: give a key to quick-buys, Fire all, Full Equip (set a loadout per tier or ship), Sell all, Deposit gems and the Duel Pilot. Each is off until you set its key. <b>Auto Upgrade</b> upgrades to the ship you pick for each tier once your gems are full.</li>" +
      (xo ? "<li><b>GENESIS crossover</b>: GENESIS players get a gold tag, and see you too.</li>" : "") +
      "</ul>" +
      "<h3>Allies &amp; enemies</h3><p>Press <kbd>[</kbd>, then mark a player Ally (green) or Enemy (red). Their name shows in that colour on the radar, even with radar names off, and their ship tag's gem bar turns that colour. Marks are kept by name for the next matches.</p>" +
      "<h3>If something looks wrong</h3><ul>" +
      "<li>Press <kbd>]</kbd>: if the problem goes away, it's a mod: turn its row off here.</li>" +
      "<li>Reload the page after a Starblast update.</li>" +
      "<li>Slow game? Keep the tab visible and the Performance tab on; try Low poly (Visuals).</li>" +
      "</ul></div>";
  }
  function panel() {
    if (PANEL) { PANEL.remove(); PANEL = null; return; }
    var st = CORE.settings();
    var css0 = document.getElementById("studio-modal-sb");
    if (!css0) { css0 = document.createElement("style"); css0.id = "studio-modal-sb"; (document.head || document.documentElement).appendChild(css0); }
    if (css0.textContent !== SB_CSS) css0.textContent = SB_CSS;
    if (!document.getElementById("yc-fonts") && document.head) { var lk = document.createElement("link"); lk.id = "yc-fonts"; lk.rel = "stylesheet"; lk.href = "https://fonts.googleapis.com/css2?family=Orbitron:wght@700;900&family=Share+Tech+Mono&display=swap"; document.head.appendChild(lk); }
    PANEL = document.createElement("div");
    PANEL.className = "studio-modal studio-sb";
    PANEL.style.cssText = "position:fixed;left:50%;top:50%;right:auto;bottom:auto;transform:translate(-50%,-50%);margin:0;z-index:2147483647;width:min(880px,96vw);height:min(640px,90vh);padding:0;display:block;opacity:1;visibility:visible;box-sizing:border-box";
    function row(label, attr, on) { return '<div class="option">' + label + '<label class="switch"><input type="checkbox" ' + attr + (on ? ' checked="checked"' : "") + '><div class="slider"></div></label></div>'; }
    function sec(title) { return '<div class="studio-sec">' + title + "</div>"; }
    var h = "";
    if (st && st.parameters) {
      h += sec("Game");
      for (var k in st.parameters) { var P = st.parameters[k]; if (!P || typeof P.value !== "boolean" || P.type || (st.isHidden && st.isHidden(k))) continue; h += row(P.name || k, 'data-game="' + k + '"', P.value); }
    }
    h += sec("Performance");
    rows().forEach(function(r) { h += row(r.name, 'data-studio="' + r.k + '"', r.on); });
    if (window.__studioExt) h += window.__studioExt.rows(row, sec);
    PANEL.innerHTML = '<div class="modaltitle"><span class="yc-logo"></span><span class="yc-name">' + BRAND + '</span><span class="yc-ver">v' + window.__studio.version + '</span><input class="yc-search" type="text" placeholder="Search settings" spellcheck="false"><span class="sbs-x" title="Close (\\ or Esc)">&#x2715;</span></div>' +
      '<div class="yc-shell"><div class="yc-nav"></div><div class="modalbody"></div></div><div class="yc-foot">\\ close &nbsp;\u00b7&nbsp; ] all mods off / on &nbsp;\u00b7&nbsp; [ allies &amp; enemies</div>';
    // the sections become pages, each row list in a card
    var tmp = document.createElement("div"); tmp.innerHTML = h;
    var body = PANEL.querySelector(".modalbody"), nav = PANEL.querySelector(".yc-nav"), pages = [], cur = null;
    Array.prototype.slice.call(tmp.children).forEach(function(el) {
      if (el.classList.contains("studio-sec")) {
        var t = el.textContent;
        cur = document.createElement("div"); cur.className = "yc-page"; cur.setAttribute("data-page", t);
        cur.innerHTML = '<div class="yc-h">' + t + "</div>" + (TAB_SUB[t] ? '<div class="yc-sub">' + TAB_SUB[t] + "</div>" : "") + '<div class="yc-card"></div>';
        pages.push(cur); body.appendChild(cur);
      } else if (cur) cur.querySelector(".yc-card").appendChild(el);
    });
    var gp = document.createElement("div"); gp.className = "yc-page"; gp.setAttribute("data-page", "Guide");
    gp.innerHTML = '<div class="yc-h">Guide</div><div class="yc-sub">How to use ' + BRAND.toLowerCase().replace(/(^|\s)\S/g, function(c) { return c.toUpperCase(); }) + ".</div>" + guideHtml();
    pages.push(gp); body.appendChild(gp);
    pages.forEach(function(pg) {
      var t = pg.getAttribute("data-page"), b = document.createElement("button");
      b.type = "button"; b.className = "yc-tab"; b.setAttribute("data-tab", t);
      b.innerHTML = '<span class="yc-ic">' + (TAB_IC[t] || "\u2022") + "</span>" + (t === "Combat hotkeys" ? "Hotkeys" : t === "GENESIS crossover" ? "GENESIS" : t);
      nav.appendChild(b);
    });
    function show(t) {
      pages.forEach(function(pg) { pg.classList.toggle("on", pg.getAttribute("data-page") === t); });
      Array.prototype.forEach.call(nav.children, function(b) { b.classList.toggle("on", b.getAttribute("data-tab") === t); });
      body.scrollTop = 0;
      try { localStorage.setItem("STUDIO_panel_tab", t); } catch (x) {}
    }
    var last = LS("STUDIO_panel_tab");
    show(pages.some(function(pg) { return pg.getAttribute("data-page") === last; }) ? last : pages[0].getAttribute("data-page"));
    nav.addEventListener("click", function(e) { var b = e.target.closest && e.target.closest(".yc-tab"); if (b) { sr.value = ""; search(""); show(b.getAttribute("data-tab")); } });
    // search: every page's rows that match, the others hidden
    var sr = PANEL.querySelector(".yc-search");
    function search(q) {
      q = q.trim().toLowerCase();
      body.classList.toggle("yc-search-on", !!q);
      pages.forEach(function(pg) {
        var any = false;
        Array.prototype.forEach.call(pg.querySelectorAll(".yc-card > .option"), function(o) { var hit = !q || o.textContent.toLowerCase().indexOf(q) >= 0; o.classList.toggle("yc-miss", !hit); any = any || hit && !!q && o.style.display !== "none"; });
        pg.classList.toggle("yc-none", !!q && !any);
      });
    }
    sr.addEventListener("input", function() { search(sr.value); });
    sr.addEventListener("keydown", function(e) {
      if (e.key !== "Escape" && e.key !== "\\") return;
      e.preventDefault();
      if (e.key === "Escape" && sr.value) { sr.value = ""; search(""); } else panel();
    });
    PANEL.addEventListener("change", function(e) {
      var t = e.target, on = !!t.checked, g = t.getAttribute("data-game"), k2 = t.getAttribute("data-studio");
      if (g && st) { try { if (typeof st.set === "function") st.set(g, on); else st.parameters[g].value = on; } catch (x) {} return; }
      if (k2) setStudio(k2, on);
    });
    PANEL.addEventListener("keydown", function(e) { e.stopPropagation(); });
    (document.body || document.documentElement).appendChild(PANEL);
    PANEL.querySelector(".sbs-x").addEventListener("click", function() { panel(); });
    if (window.__studioExt) window.__studioExt.bind(PANEL);
  }
  // (the home screen's tiles open it, on a tab)
  window.__studioOpenPanel = function(tab) {
    if (tab) try { localStorage.setItem("STUDIO_panel_tab", tab); } catch (x) {}
    if (PANEL) { panel(); }
    panel();
  };
  // F9: a small readout (FPS, drops, quality step), for checking
  var HUD = null;
  setInterval(function() { CORE.readout(HUD); }, 500);
  try {
    window.addEventListener("keydown", function(e) {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      var t = e.target; if (t && (t.tagName === "INPUT" && t.type !== "checkbox" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "\\") { e.preventDefault(); e.stopPropagation(); panel(); }
      else if (e.key === "Escape" && PANEL) { e.preventDefault(); e.stopPropagation(); panel(); }
      else if (e.key === "]") { e.preventDefault(); e.stopPropagation(); allOff(); }
      else if (e.key === "F9") {
        e.preventDefault();
        if (HUD) { HUD.remove(); HUD = null; return; }
        HUD = document.createElement("div");
        HUD.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:2147483647;font:12px/1.4 monospace;color:#fff;background:rgba(0,0,0,.6);padding:3px 7px;border-radius:4px;pointer-events:none";
        (document.body || document.documentElement).appendChild(HUD); CORE.readout(HUD);
      } else if (e.key === "F11") {
        // (in the app: the window fills the screen with no frame)
        var T = window.__TAURI__, inv = T && (T.core && T.core.invoke || T.invoke);
        if (inv) { e.preventDefault(); e.stopPropagation(); inv("studio_fullscreen").catch(function() {}); }
      } else if (e.key === "F12") {
        // (in the app: the developer tools, which a browser would open itself)
        var T2 = window.__TAURI__, inv2 = T2 && (T2.core && T2.core.invoke || T2.invoke);
        if (inv2) { e.preventDefault(); e.stopPropagation(); inv2("studio_devtools").catch(function() {}); }
      }
    }, true);
  } catch (e) {}
})();
// ---- Studio: Syndicate's FOV zoom, full map radar with names, and Aim Assist ----
// The socket hook goes in at once (before the game connects); the features
// start once the page is up. Each has its switch in the \ panel, and ]
// (all mods off) takes them off too.
(function() {
  "use strict";
  if (window.__studioExt) return;
  var LS = function(k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var FEAT = {
    fov:        { key: "AEGIS_fov",        def: "1" },
    radarzoom:  { key: "AEGIS_radarzoom",  def: "0" },
    radarnames: { key: "AEGIS_radarnames", def: "1" },
    radaricons: { key: "AEGIS_radaricons", def: "0" },
    radartier:  { key: "AEGIS_radartier",  def: "1" },
    aim:        { key: "STUDIO_aim",       def: "0" },
    wide:       { key: "AEGIS_wideview",   def: "1" },
    nostars:    { key: "STUDIO_nostars",   def: "1" },
    lbicons:    { key: "STUDIO_lbicons",   def: "1" },
    teamlock:   { key: "STUDIO_teamlock",  def: "1" },
    fastrespawn:{ key: "AEGIS_fastrespawn", def: "1" },
    esp:        { key: "STUDIO_esp",       def: "1" },
    espboxes:   { key: "STUDIO_esp_boxes", def: "1" },
    tagextra:   { key: "STUDIO_tagextra",  def: "1" },
    tagzoomscale:{ key: "AEGIS_tagzoomscale", def: "1" },
    aimfire:    { key: "STUDIO_aim_fire",  def: null },
    survtimer:  { key: "STUDIO_survtimer", def: "1" },
    saturate:   { key: "STUDIO_saturate",  def: "1" },
    highcontrast:{ key: "AEGIS_highcontrast", def: "1" },
    teamhl:     { key: "STUDIO_teamhl",    def: "1" },
    record:     { key: "STUDIO_record",    def: "1" },
    bigradar:   { key: "STUDIO_bigradar",  def: "1" },
    lowlatency: { key: "STUDIO_lowlatency", def: "0" },
    fastctl:    { key: "STUDIO_fastctl",   def: "0" },
  // <app-only> (left out of the Yiling web build: tools/build-yiling.js)
    crossover:  { key: "STUDIO_crossover", def: "1" },
  // </app-only>
    autoupgrade:{ key: "STUDIO_autoupgrade_on", def: "0" },
    lowpoly:    { key: "STUDIO_lowpoly",   def: "1" },
    lowername:  { key: "STUDIO_lowername", def: "1" },
    selftag:    { key: "STUDIO_selftag",   def: "1" },
    home:       { key: "STUDIO_home",      def: "1" },
    noship:     { key: "STUDIO_noship",    def: "1" }
  };
  function espNear() { var v = LS("STUDIO_esp_range"); return v === "near"; }
  function espDist() { var v = parseFloat(LS("STUDIO_esp_dist")); return v >= 10 ? v : 100; }
  var FEAT_V = {};
  function featOn(f) {
    if (!FEAT[f]) return false;
    if (window.__studio && window.__studio.allOff) return false;
    var v = FEAT_V[f];
    // (a switch split off another starts as that one was: aim when firing, from Aim Assist)
    if (v === undefined) v = FEAT_V[f] = (LS(FEAT[f].key) || (FEAT[f].def == null ? LS("STUDIO_aim") || "0" : FEAT[f].def)) === "1";
    return v;
  }
  // Aim Assist is on when either of its triggers is: the held key, or firing
  function aimOn() { return featOn("aim") || featOn("aimfire"); }
  // (the control messages go through the aim code for the Duel Pilot as well:
  // its moves go out that way, with Aim Assist itself off)
  function ctlOn() { return aimOn() || !!(window.__synDuel && window.__synDuel.on) || !!(window.__synInv && window.__synInv.on); }
  function featSet(f, on) {
    FEAT_V[f] = !!on;
    try { localStorage.setItem(FEAT[f].key, on ? "1" : "0"); } catch (e) {}
  }

  // ---- game state off the wire ----
  var _nativeAB = Blob.prototype.arrayBuffer;
  // one copy of each game message's bytes, however many listeners read it
  function _synBytes(blob) { return blob.__synAB || (blob.__synAB = _nativeAB.call(blob)); }
  var _aegisShips = {}, _aegisNames = {}, _aegisWS = null;
  var _aegisTeamOf = {}, _aegisHueOf = {}, _aegisMapHalf = 400;
  // Control messages (the steering word) never go out faster than 90 in any
  // second, whoever sends them (the game or Aim Assist): more than ~120 a
  // second gets an IP ban. Over the limit, the newest word waits.
  var _ctlTimes = [], _ctlPend = null, _ctlTimer = 0, CTL_MAX = 90;
  function _synCtlSend(ws, d) {
    var now = performance.now();
    while (_ctlTimes.length && now - _ctlTimes[0] >= 1000) _ctlTimes.shift();
    if (_ctlTimes.length < CTL_MAX && !_ctlPend) {
      _ctlTimes.push(now);
      try { return Object.getPrototypeOf(ws).send.call(ws, d); } catch (e) { return; }
    }
    _ctlPend = { ws: ws, d: d };
    if (!_ctlTimer) _ctlTimer = setTimeout(function flush() {
      _ctlTimer = 0;
      var n2 = performance.now();
      while (_ctlTimes.length && n2 - _ctlTimes[0] >= 1000) _ctlTimes.shift();
      if (_ctlTimes.length >= CTL_MAX) { _ctlTimer = setTimeout(flush, Math.max(1, 1000 - (n2 - _ctlTimes[0]) + 1)); return; }
      var P = _ctlPend; _ctlPend = null;
      if (P && P.ws.readyState === 1) { _ctlTimes.push(n2); try { Object.getPrototypeOf(P.ws).send.call(P.ws, P.d); } catch (e) {} }
    }, Math.max(1, 1000 - (now - (_ctlTimes[0] || now)) + 1));
  }
  window.__synCtlSend = _synCtlSend;
  // Ship status packets (type 0) by ship id.
  var _synStat = {};
  window.__synShipStat = _synStat;
  function _synShipStatus(b) {
    if (b.length < 48 || b[0] !== 0) return;
    var dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    var tf = dv.getUint16(14, true), code = tf & 0x3FF;
    var r = dv.getFloat32(32, true);
    _synStat[b[1]] = {
      id: b[1], alive: (b[2] & 1) === 1, up: (b[2] & 2) === 2, code: code, tier: Math.floor(code / 100),
      x: dv.getFloat32(16, true), y: dv.getFloat32(20, true), vx: dv.getFloat32(24, true), vy: dv.getFloat32(28, true),
      angle: ((r * 180 / Math.PI) % 360 + 360) % 360, shield: dv.getUint16(42, true),
      crystals: dv.getUint16(46, true), score: b.length >= 52 ? dv.getUint32(48, true) : 0, ts: Date.now(),
      inv: (tf & 0x8000) !== 0, healing: (tf & 0x400) !== 0, gen: dv.getUint16(44, true), steer: dv.getUint16(12, true) % 360,
      glide: (tf & 0x4000) !== 0, side: b[2] & 32 ? 1 : b[2] & 64 ? -1 : 0, stun: b[40], spin: dv.getFloat32(36, true), tick: dv.getUint32(8, true),
      stime: dv.getUint32(4, true), lv: b.length >= 56 ? dv.getUint32(52, true) : null
    };
    _synClock(_synStat[b[1]]);
    _srvRate(_synStat[b[1]]);
    if (window.__synAimStat) try { window.__synAimStat(_synStat[b[1]]); } catch (e) {}
  }
  // The server's own rate, from the stamps in its ship status packets (its
  // clock in ms and its tick count): ticks a second is one over the other, so
  // the trip here doesn't come into it. Updates a second: how many different
  // states of one ship came in (the ship that got the most; ships far away
  // may be sent less often). Worked out over 3 s of the server's clock.
  var _srvW = null, SRV = window.__studioServer = { ticks: 0, updates: 0, at: 0 };
  function _srvRate(s) {
    if (!(s.stime > 0)) return;
    var W = _srvW;
    if (!W || s.stime < W.t0 - 1000 || s.stime - W.t1 > 2000 || s.ts - W.at > 5000) { _srvW = { t0: s.stime, k0: s.tick, t1: s.stime, k1: s.tick, at: s.ts, n: {} }; return; }
    W.at = s.ts;
    var c = W.n[s.id] || (W.n[s.id] = { last: 0, n: 0 });
    if (s.stime > c.last) { c.last = s.stime; c.n++; }
    if (s.stime > W.t1) { W.t1 = s.stime; W.k1 = s.tick; }
    var d = W.t1 - W.t0;
    if (d < 3000) return;
    var most = 0; for (var k in W.n) if (W.n[k].n > most) most = W.n[k].n;
    SRV.ticks = (W.k1 - W.k0) * 1000 / d; SRV.updates = most * 1000 / d; SRV.at = s.ts;
    _srvW = { t0: W.t1, k0: W.k1, t1: W.t1, k1: W.k1, at: s.ts, n: {} };
  }
  // (and what this client sends: control messages in the last second)
  function srvLine() {
    var now = performance.now(), n = 0;
    for (var i = 0; i < _ctlTimes.length; i++) if (now - _ctlTimes[i] < 1000) n++;
    if (!SRV.at || Date.now() - SRV.at > 10000) return "Server speed: shown in a match";
    return "Server: " + Math.round(SRV.ticks) + " ticks/s, " + Math.round(SRV.updates) + " ship updates/s · your controls: " + n + " sent/s";
  }
  // How old a ship's state really is: the least-delayed packets set the
  // offset between the server's clock and ours.
  var _synClkOff = null, _synClkAt = 0, _synClkOdd = 0, _synClkBad = false;
  function _synClock(s) {
    var v = s.ts - s.stime;
    if (!(s.stime > 0) || _synClkBad) return;
    if (_synClkOff != null && v - _synClkOff > 1500) { if (++_synClkOdd >= 6) { _synClkBad = true; _synClkOff = null; return; } } else _synClkOdd = 0;
    if (_synClkOff == null || Math.abs(v - _synClkOff) > 5000) { _synClkOff = v; _synClkAt = s.ts; return; }
    if (v < _synClkOff) _synClkOff = v; else _synClkOff += Math.min(v - _synClkOff, (s.ts - _synClkAt) * .0005);
    _synClkAt = s.ts;
  }
  function synAge(s, now) {
    now = now || Date.now();
    var byArrival = now - s.ts;
    if (_synClkOff == null || !(s.stime > 0)) return byArrival;
    var a = now - (s.stime + _synClkOff);
    return a >= byArrival - 5 && a - byArrival < 3000 ? a : byArrival;
  }
  window.__synAge = synAge;
  // Lasers in flight (type 100 volleys: laser id -> shooter).
  var _synLaserOwner = {}, _synLaserN = 0;
  function _synCombat(b) {
    var t = b[0], now = Date.now();
    if (t === 100) {
      if (b.length < 40) return;
      if (window.__synAimVolley) try { window.__synAimVolley(b); } catch (e) {}
      if (window.__synDodgeVolley) try { window.__synDodgeVolley(b); } catch (e) {}
      for (var o = 8; o + 32 <= b.length; o += 32) { _synLaserOwner[b[o + 24] | b[o + 25] << 8] = [b[1], now]; _synLaserN++; }
      if (_synLaserN > 3000) {
        for (var k in _synLaserOwner) if (now - _synLaserOwner[k][1] > 5000) delete _synLaserOwner[k];
        _synLaserN = 0;
      }
      return;
    }
    if (b.length < (t === 101 ? 13 : 12)) return;
    if (window.__synDodgeGone) try { window.__synDodgeGone(b[2] | b[3] << 8); } catch (e) {}
  }
  var SHIP_TTL = 6e3, NAME_THROTTLE = 4e3, BOT_ZERO_TTL = 5e3;
  // Names for radar ids: each id asked at most 3 times, 4 requests a second.
  var _aegisNameReq = {}, _aegisNameTries = {}, _aegisNameBucket = { t: 0, n: 0 };
  function requestName(id) {
    try {
      if (!_aegisWS || _aegisWS.readyState !== 1 || _aegisNames[id]) return;
      var now = Date.now();
      if (_aegisNameReq[id] && now - _aegisNameReq[id] < NAME_THROTTLE) return;
      if ((_aegisNameTries[id] || 0) >= 3) return;
      if (now - _aegisNameBucket.t > 1000) { _aegisNameBucket.t = now; _aegisNameBucket.n = 0; }
      if (_aegisNameBucket.n >= 4) return;
      _aegisNameBucket.n++;
      _aegisNameTries[id] = (_aegisNameTries[id] || 0) + 1;
      _aegisNameReq[id] = now;
      _aegisWS.send(JSON.stringify({ name: "get_name", data: { id: Number(id) } }));
    } catch (e) {}
  }
  function onBinary(b) {
    if (window.__synInvRec) { try { window.__synInvRec(b); } catch (e) {} }
    if (b[0] === 0) _synShipStatus(b);
    else if (b[0] === 100 || b[0] === 101 || b[0] === 103) _synCombat(b);
    else if (b[0] === 206 && window.__synInvWave) window.__synInvWave(b);
    else if (b[0] === 255) {
      for (var sy = 1; sy < b.length; ) {
        var sl = b[sy++];
        if (sy + sl <= b.length) {
          var st = b[sy];
          if (sl >= 48 && st === 0) _synShipStatus(b.subarray(sy, sy + sl));
          else if (st === 100 || st === 101 || st === 103) _synCombat(b.subarray(sy, sy + sl));
          else if (st === 206 && window.__synInvWave) window.__synInvWave(b.subarray(sy, sy + sl));
          else if (st === 200 || st === 201) radarContacts(b.subarray(sy, sy + sl));
        }
        sy += sl;
      }
    }
    if (b[0] === 200 || b[0] === 201) radarContacts(b);
  }
  // What the server says of players' places, over the last 20 s: type
  // __radarCheck() in the console (F12) while in a game. (2026-12-24: far
  // players gone from the radar after a game update whose own radar code is the same)
  var radarLog = [];
  window.__radarCheck = function() {
    var now = Date.now(), L = radarLog.filter(function(p) { return now - p.t < 20000; }), last = L[L.length - 1], me = window.__synMyShipId;
    if (!last) return "RADAR CHECK: the server has sent no player list in the last 20 s.";
    var near = 0, far = 0, moved = 0, zero = 0, alive = 0, off = 0, offAt = 0;
    last.s.forEach(function(q) {
      if (q[0] === me) return;
      // (marked off: dead, or hidden by the server; the game draws no dot for them)
      if (!q[3]) { off++; if (q[1] || q[2]) offAt++; return; }
      alive++;
      var st = _synStat[q[0]];
      if (st && now - st.ts < 1500) { near++; return; }
      if (q[1] === 0 && q[2] === 0) { zero++; return; }
      far++;
      if (L.some(function(p) { return p.s.some(function(o) { return o[0] === q[0] && (o[1] !== q[1] || o[2] !== q[2]); }); })) moved++;
    });
    return "RADAR CHECK (message " + last.op + ", " + L.length + " lists in 20 s): " + alive + " other players alive; " + near + " near you; " + far + " far away with a place, " + moved + " of them moving; " + zero + " far away with their place blanked (0,0); " + off + " marked off, dead or hidden by the server (" + offAt + " of those with a place). Listed in all: " + last.s.length + ". Survival started: " + (last.op === 201 ? "yes" : "no") + ".";
  };
  function radarContacts(b) {
    // radar contacts (200; 201 once survival starts)
    if (b.length < 10) return;
    try {
      var rl = [], rn = Math.min(b[1], Math.floor((b.length - 2) / 8));
      for (var ri = 0; ri < rn; ri++) { var ro = 2 + 8 * ri; rl.push([b[ro], b[ro + 1], b[ro + 2], b[ro + 3] & 1]); }
      radarLog.push({ t: Date.now(), op: b[0], s: rl }); while (radarLog.length > 60) radarLog.shift();
    } catch (e) {}
    var count = b[1];
    if (count < 1) return;
    var recSize = Math.floor((b.length - 2) / count);
    if (recSize < 5) return;
    var ts = Date.now();
    for (var i = 0; i < count; i++) {
      var off = 2 + i * recSize, id = b[off];
      if (id <= 0) continue;
      var bx = b[off + 1], by = b[off + 2];
      var alive = recSize >= 4 ? (b[off + 3] & 1) === 1 : true;
      if (!alive) { delete _aegisShips[id]; continue; }
      var x = (bx < 128 ? bx : bx - 256) * (_aegisMapHalf / 128);
      var y = (by < 128 ? by : by - 256) * (_aegisMapHalf / 128);
      var rTier = recSize >= 8 ? 1 + ((b[off + 3] >> 5) & 7) : null;
      var rCode = rTier != null ? 100 * rTier + 1 + b[off + 7] : null;
      var prev = _aegisShips[id];
      if (prev) {
        prev.tier = rTier; prev.code = rCode;
        var dt = (ts - prev.ts) / 1e3;
        if (dt > .02 && dt < 3) {
          var nvx = (x - prev.x) / dt, nvy = (y - prev.y) / dt;
          prev.vx = prev.vx === undefined ? nvx : prev.vx * .5 + nvx * .5;
          prev.vy = prev.vy === undefined ? nvy : prev.vy * .5 + nvy * .5;
        }
        prev.x = x; prev.y = y; prev.ts = ts;
        if (x === 0 && y === 0) { if (prev.zeroSince == null) prev.zeroSince = ts; } else prev.zeroSince = null;
      } else {
        _aegisShips[id] = { tier: rTier, code: rCode, x: x, y: y, curX: x, curY: y, vx: 0, vy: 0, ts: ts, zeroSince: x === 0 && y === 0 ? ts : null };
      }
    }
  }
  function onText(t, ws, u) {
    if (typeof t !== "string" || t.charAt(0) !== "{") return;
    var j;
    try { j = JSON.parse(t); } catch (e) { return; }
    if (window.__ycWingIn && j && j.name) { try { window.__ycWingIn(j); } catch (e) {} }
    if (!j || !j.data) return;
    if (j.name === "player_name") {
      _aegisNames[j.data.id] = j.data.player_name;
      if (typeof j.data.friendly === "number") _aegisTeamOf[j.data.id] = j.data.friendly;
      if (typeof j.data.hue === "number") _aegisHueOf[j.data.id] = j.data.hue;
    } else if (j.name === "entered") {
      if (typeof j.data.team === "number") window.__synMyTeam = j.data.team;
      if (typeof j.data.shipid === "number") window.__synMyShipId = j.data.shipid;
    } else if (j.name === "welcome") {
      // a new game: ship ids are reused, so last game's names and teams go
      _aegisTeamOf = {}; _aegisNames = {}; _aegisNameTries = {}; _aegisHueOf = {};
      window.__synMyTeam = null; window.__synMyShipId = null;
      for (var sk in _synStat) delete _synStat[sk];
      _synClkOff = null; _synClkOdd = 0; _synClkBad = false;
      window.__synWelcome = { data: j.data, url: u, ws: ws, ts: Date.now() };
      window.__synGameWS = ws;
      if (j.data.size > 0) _aegisMapHalf = Math.round(j.data.size / 2);
    }
  }
  (function hookWS() {
    var OrigWS = window.WebSocket;
    function PatchedWS(url, proto) {
      var ws = proto ? new OrigWS(url, proto) : new OrigWS(url);
      var u = String(url || "");
      if (/dankdmitron\.dev|pixelmelt\.dev/i.test(u)) return ws;
      if (!(/starblast|neuronality/i.test(u) || (/^wss?:\/\/\d{1,3}(?:\.\d{1,3}){3}/i.test(u) && !/127\.0\.0\.1/.test(u)))) return ws;
      // (the game also opens latency-probe sockets: a socket is the game's
      // for sure once it sends the join request)
      if (!_aegisWS || _aegisWS.readyState > 1) _aegisWS = ws;
      try { if (window.__synSpecAttach) window.__synSpecAttach(ws); } catch (e) {}
      ws.send = function(d) {
        if (typeof d === "string" && d.indexOf('"ojct:4"') !== -1) { _aegisWS = ws; window.__synGameWS = ws; }
        // Aim Assist: the heading in each control message is swapped for the solved aim
        if (typeof d === "number" || typeof d === "string" && /^\d+$/.test(d)) {
          var ad = d;
          if (ctlOn() && window.__synAimRewrite) { try { ad = window.__synAimRewrite(d, ws); } catch (e) { ad = d; } }
          if (window.__synInvSent) { try { window.__synInvSent(String(ad)); } catch (e) {} }
          return _synCtlSend(ws, ad);
        }
        // (the Invasion Pilot's runs are joined without the ECP key: never ranked)
        var a0 = d;
        if (typeof d === "string" && window.__synInvJoin) { try { d = window.__synInvJoin(d); } catch (e) { d = a0; } if (d === false) { try { ws.close(); } catch (e) {} return; } }
        if (typeof d === "string" && window.__synInvSent) { try { window.__synInvSent(d); } catch (e) {} }
        // (your name as typed, Lowercase names)
        if (typeof d === "string" && window.__studioNameCase) { try { var nd = window.__studioNameCase(d); if (nd !== d) return Object.getPrototypeOf(ws).send.call(ws, nd); } catch (e) {} }
        return Object.getPrototypeOf(ws).send.call(ws, d);
      };
      ws.addEventListener("message", function(evt) {
        var d = evt.data;
        if (d instanceof Blob) _synBytes(d).then(function(buf) { try { onBinary(new Uint8Array(buf)); } catch (e) {} }).catch(function() {});
        else if (d instanceof ArrayBuffer) { try { onBinary(new Uint8Array(d)); } catch (e) {} }
        else onText(d, ws, u);
      });
      // Game messages as bytes, not Blobs: a Blob is read back (async, a
      // copy) by each reader, the game and this client, before anything
      // happens. The game's handler gets the bytes the way it takes them
      // ({ arrayBuffer() }, as the spectator's injected messages do), in the
      // same task the message came in.
      try {
        var gameOn = null;
        ws.binaryType = "arraybuffer";
        Object.defineProperty(ws, "onmessage", { configurable: true, enumerable: true, get: function() { return gameOn; }, set: function(f) { gameOn = typeof f === "function" ? f : null; } });
        ws.addEventListener("message", function(evt) {
          if (!gameOn) return;
          var d = evt.data;
          if (d instanceof ArrayBuffer) gameOn.call(ws, { data: { arrayBuffer: function() { return Promise.resolve(d); }, byteLength: d.byteLength }, target: ws, currentTarget: ws, type: "message", origin: evt.origin });
          else gameOn.call(ws, evt);
        });
      } catch (e) {}
      ws.addEventListener("close", function() { if (_aegisWS === ws) _aegisWS = null; });
      return ws;
    }
    PatchedWS.prototype = OrigWS.prototype;
    PatchedWS.OPEN = OrigWS.OPEN;
    PatchedWS.CLOSED = OrigWS.CLOSED;
    PatchedWS.CONNECTING = OrigWS.CONNECTING;
    PatchedWS.CLOSING = OrigWS.CLOSING;
    Object.defineProperty(PatchedWS, "name", { value: "WebSocket" });
    window.WebSocket = PatchedWS;
  })();

  // ---- The game's scrambled names, looked up (2.7.0) ----
  // Starblast's page gives its own properties new six-character names at every
  // release. The ones this client reads are found again in the page's code each
  // time it loads, from the plain words next to them (mode names, status fields,
  // packet offsets), so a release that only reshuffles names breaks nothing. The
  // names below are the last release's: used for any that can't be found.
  // window.__studioNames says which were (tools/check-names.js tests a page).
  // <game-names>
  var GN = {
    hsv: "xx44tO",
    Ship: "vlR94i",
    scene: "CxMl8z",
    world: "NE6VqU",
    group: "PPW023",
    game: "VDcdU0",
    mesh: "R6hqEk",
    me: "kGRXJ5",
    tick: "H5BMtP",
    ctl: "FqZne5",
    inertia: "fhML7Z",
    turn: "B6NDOw",
    rocks: "YVy2wM",
    gems: "l3RrZ5",
    born: "DwG87g",
    vx: "ttS5eC",
    vy: "ntiAv0",
    hud: "aa7yfY",
    radar: "MC9kLI",
    dots: "pbO3DF",
    shown: "os7aPG",
    update: "WJ22c3",
    clock: "T9v3b2",
    psize: "RoN11m",
    w: "h9Pp3u",
    h: "c5wcOc",
    y: "OKHts8"
  };
  function findGameNames(src) {
    var W = "([\\w$]+)", X = "[\\w$]+", out = {}, missing = [];
    // [names, a plain landmark, how far around it to look, the pattern]
    [
      ["game", 'super("invasion","Invasion")', 20, 80, 'super\\("invasion","Invasion"\\),this\\.' + W + "="],
      ["scene world", ".survival_start=", 60, 20, "this\\." + X + "\\." + W + "\\." + W + "\\.survival_start="],
      ["me", ".status.contribution+=", 60, 30, "this\\." + X + "\\." + W + "\\.status\\.contribution\\+="],
      ["hud", ".figures.bonus(", 60, 20, "display\\.screen\\." + W + "\\.figures\\.bonus\\("],
      ["radar dots", ".updateAsteroidsAliens(", 80, 30, "display\\.screen\\." + X + "\\." + W + "\\." + W + "\\.updateAsteroidsAliens\\("],
      ["gems", "case 121:", 0, 200, "this\\." + X + "\\." + X + "\\." + W + "\\.eat\\("],
      ["tick", ">this.last_update+90", 40, 20, "\\." + W + ">this\\.last_update\\+90"],
      ["vx vy", ".getFloat32(18,!0)", 80, 80, "this\\.y=" + X + "\\.getFloat32\\(14,!0\\),this\\." + W + "=" + X + "\\.getFloat32\\(18,!0\\),this\\." + W + "=" + X + "\\.getFloat32\\(22,!0\\)"],
      ["inertia turn", "this.type.specs.ship.rotation", 120, 40, "this\\." + W + "=Math\\.exp\\(Math\\.log\\(\\.5\\)/\\(3e3/" + X + "\\)\\),this\\." + W + "=\\.15\\*"],
      ["ctl", ",shipmodel:", 60, 40, "\\{" + W + ":" + X + ",model:" + X + ",shipmodel:" + X + "\\}"],
      ["Ship", ".exportThumbnail(", 60, 20, W + "\\.exportThumbnail\\("],
      ["hsv", ".hsvToRgbHex(", 30, 20, W + "\\.hsvToRgbHex\\("],
      ["group mesh", '.rotation.order="ZYX"', 60, 140, "this\\." + W + "=new THREE\\.Group,this\\." + X + '\\.rotation\\.order="ZYX",this\\.' + X + "\\(\\),this\\." + W + "=new THREE\\.Mesh\\(this\\.geometry,this\\.material\\)"],
      ["born", "this.points=", 20, 80, "this\\.points=" + X + ",this\\." + W + "=" + X + ",this\\.id="],
      ["shown", 'getAttribute("oldpos").needsUpdate', 220, 10, 'getAttribute\\("' + W + '"\\)\\.needsUpdate=!0,this\\.geometry\\.getAttribute\\("time"\\)'],
      ["clock psize", ',mypos:{type:"v2"', 160, 20, W + ':\\{type:"f",value:\\(Date\\.now\\(\\)-this\\.' + X + "\\)/1e3\\}," + W + ':\\{type:"f",value:1\\},mypos:'],
      ["y w h", "this.px=", 10, 120, "this\\.px=" + X + ",this\\." + W + "=" + X + ",this\\." + W + "=" + X + ",this\\." + W + "=" + X + ",this\\.level="],
      ["rocks", "asteroidStatus(", 0, 200, "asteroidStatus\\(" + X + "\\)\\{[^}]*?=this\\." + W + ","],
      ["update", "alienStatus(", 0, 260, "\\.id===" + X + "\\)return " + X + "\\." + W + "\\("]
    ].forEach(function(r) {
      var keys = r[0].split(" "), re = new RegExp(r[4]), i = -1, m = null, tries = 0;
      while (!m && tries++ < 400 && (i = src.indexOf(r[1], i + 1)) !== -1) m = re.exec(src.slice(Math.max(0, i - r[2]), i + r[1].length + r[3]));
      if (m) keys.forEach(function(k, n) { out[k] = m[n + 1]; }); else missing = missing.concat(keys);
    });
    return { names: out, missing: missing };
  }
  // </game-names>
  function readGameNames() {
    var S = window.__studioNames;
    if (S && S.from === "page") return true;
    var list = document.scripts;
    for (var i = 0; i < list.length; i++) {
      var t = list[i].src ? "" : list[i].textContent;
      // (not this client itself, put in the page as a script; and not the
      // game's while it's still arriving)
      if (t.length < 5e5 || t.indexOf('super("invasion","Invasion")') === -1 || t.indexOf("<game-names>") !== -1 || t.indexOf("findGameNames") !== -1) continue;
      try {
        var R = findGameNames(t), changed = 0;
        if (R.missing.length && document.readyState === "loading") return false;
        for (var k in R.names) if (GN[k] !== R.names[k]) { GN[k] = R.names[k]; changed++; }
        window.__studioNames = { from: "page", changed: changed, missing: R.missing, names: GN };
        if (R.missing.length) console.warn("[Studio] game names not found on this page (the last known ones are used): " + R.missing.join(", "));
      } catch (e) { window.__studioNames = { from: "page", error: String(e), names: GN }; }
      return true;
    }
    return false;
  }
  // ---- the game's own state ----
  var _hashTrusted = false;
  window.addEventListener("hashchange", function() { _hashTrusted = true; });
  function inGame() {
    if (_hashTrusted && /^#\d+/.test(location.hash)) return true;
    if (_aegisWS && _aegisWS.readyState === 1 && document.querySelector("canvas")) return true;
    try {
      var ex = window.__sbGameObj ? { g: window.__sbGameObj } : window.module && window.module.exports && window.module.exports.settings;
      if (ex) for (var k in ex) {
        var g = ex[k];
        if (g && g.pending_respawn && "player_name" in g) return true;
        if (g && g.mode && g.mode.id && g.mode.id !== "welcome") { _hashTrusted = true; return true; }
      }
    } catch (e) {}
    return false;
  }
  // ---- Match recording (the app only) ----
  // From entering a match to leaving it or closing the app: the game's canvas
  // (the HUD included; the client's overlays left out) and its sound, into
  // Videos\Starblast. The app is handed each second as it's recorded and
  // appends it to the file, so there's no export to wait for: leaving (the
  // page reloads) or closing the app loses at most the last second. The
  // switch is in the \ panel; ] (all mods off) doesn't stop it.
  (function recorder() {
    var R = { on: false, mr: null, rc: null, path: null, err: null, audio: [] };
    window.__studioRec = R;
    function inv() { var T = window.__TAURI__; return T && T.core && T.core.invoke; }
    function wanted() { return !window.__ycWing && !!inv() && (LS(FEAT.record.key) || FEAT.record.def) === "1"; }
    // the game's sound: whatever goes to the speakers also goes to a stream
    // (only made in the app, with recording on)
    try {
      var AN = window.AudioNode && AudioNode.prototype, conn = AN && AN.connect, taps = new WeakMap();
      if (conn) AN.connect = function(dst) {
        var r = conn.apply(this, arguments);
        try {
          if (dst && window.AudioDestinationNode && dst instanceof AudioDestinationNode && wanted()) {
            var md = taps.get(dst.context);
            if (!md) { md = dst.context.createMediaStreamDestination(); taps.set(dst.context, md); R.audio.push(md); }
            conn.call(this, md);
          }
        } catch (e) {}
        return r;
      };
    } catch (e) {}
    // WebM VP8: decodes cleanly from the second-by-second pieces and is the
    // lightest to encode while playing (Chromium's MP4/H.264 recordings
    // decoded with broken blocks in a test). STUDIO_rec_mime picks another.
    function kind() {
      var M = window.MediaRecorder;
      if (!M || !M.isTypeSupported) return null;
      // (MP4 last: the Mac app's engine, Safari's, may record only that)
      var c = [["video/webm;codecs=vp8,opus", "webm"], ["video/webm;codecs=vp9,opus", "webm"], ["video/webm", "webm"], ["video/mp4", "mp4"]];
      var want = LS("STUDIO_rec_mime");
      if (want && M.isTypeSupported(want)) return [want, /mp4/.test(want) ? "mp4" : "webm"];
      for (var i = 0; i < c.length; i++) if (M.isTypeSupported(c[i][0])) return c[i];
      return null;
    }
    function stamp() { var d = new Date(), p = function(n) { return (n < 10 ? "0" : "") + n; }; return "starblast " + d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + "-" + p(d.getMinutes()) + "-" + p(d.getSeconds()); }
    // the app's calls go one after another, in recording order
    var queue = Promise.resolve();
    function call(cmd, args) { queue = queue.then(function() { var a = typeof args === "function" ? args() : args; return Promise.resolve(a).then(function(v) { return inv()(cmd, v); }); }).catch(function(e) { R.err = cmd + ": " + (e && e.message || e); }); return queue; }
    function start() {
      var cv = document.querySelector("#canvaswrapper canvas"), k = kind();
      if (!cv || !k) { R.err = k ? "no game canvas" : "no recorder in this engine"; return false; }
      // The video is one size from start to end: the game canvas renders
      // fewer pixels while zoomed out (FOV) or when the quality steps down,
      // and a recording that changed size there played wrong (stuck at the
      // first size in many players). Each frame is copied, scaled, onto a
      // canvas of the screen's full size (at most 1080 high), which is what's
      // recorded.
      var dpr = devicePixelRatio || 1, vw = Math.max(2, cv.clientWidth * dpr), vh = Math.max(2, cv.clientHeight * dpr), f = Math.min(1, 1080 / vh, 1920 / vw);
      var rc = document.createElement("canvas"); rc.width = Math.round(vw * f / 2) * 2; rc.height = Math.round(vh * f / 2) * 2;
      var rx = rc.getContext("2d", { alpha: false }), vt = null;
      if (!rx || !rc.captureStream) { R.err = "no recorder in this engine"; return false; }
      rx.imageSmoothingQuality = "high";
      // (a steady 60 frames a second at most: the screen refreshes at 144 Hz
      // and more, and an uneven, faster stream played sped up in some players)
      var next = 0;
      function copy(now) {
        if (R.rc !== rc) return;
        requestAnimationFrame(copy);
        now = now || performance.now();
        if (now < next) return;
        next = Math.max(next + 1000 / 60, now - 1000 / 60);
        var g = document.querySelector("#canvaswrapper canvas") || cv, gw = g.clientWidth, gh = g.clientHeight;
        if (!(g.width > 0 && gw > 0 && gh > 0)) return;
        // (the window's shape changed mid-match: fitted, black round it)
        var s = Math.min(rc.width / gw, rc.height / gh), dw = gw * s, dh = gh * s;
        if (Math.abs(dw - rc.width) > 1 || Math.abs(dh - rc.height) > 1) { rx.fillStyle = "#000"; rx.fillRect(0, 0, rc.width, rc.height); }
        try { rx.drawImage(g, (rc.width - dw) / 2, (rc.height - dh) / 2, dw, dh); } catch (e) {}
        // (a canvas off the page sends a frame only when told)
        if (vt && vt.requestFrame) vt.requestFrame();
      }
      var st = rc.captureStream(0), md = R.audio[0], a = md && md.stream.getAudioTracks()[0], mr;
      if (a) st.addTrack(a);
      try { mr = new MediaRecorder(st, { mimeType: k[0], videoBitsPerSecond: 8e6, audioBitsPerSecond: 128e3 }); } catch (e) { R.err = String(e); return false; }
      vt = st.getVideoTracks()[0];
      R.on = true; R.mr = mr; R.err = null; R.path = null; R.rc = rc; R.size = rc.width + "x" + rc.height;
      copy();
      call("rec_open", { name: stamp(), ext: k[1] }).then(function(p) { if (typeof p === "string") { R.path = p; try { localStorage.setItem("STUDIO_rec_last", p); localStorage.setItem("STUDIO_rec_told", "0"); } catch (e) {} } });
      // each second's piece, appended by the app as raw bytes
      mr.ondataavailable = function(e) { if (e.data && e.data.size) call("rec_chunk", function() { return e.data.arrayBuffer(); }); };
      mr.onstop = function() { call("rec_close"); };
      mr.start(1000);
      return true;
    }
    function stop(e) {
      var mr = R.mr;
      R.on = false; R.mr = null; R.rc = null;
      if (mr && mr.state !== "inactive") try { mr.stop(); } catch (x) {}
      // (still on the page: say so once the file is closed)
      if (mr && !(e && e.type === "pagehide")) queue.then(function() { setTimeout(told, 0); });
    }
    setInterval(function() {
      var ws = window.__synGameWS, inMatch = typeof window.__synMyShipId === "number" && ws && ws.readyState === 1;
      if (R.on && (!inMatch || !wanted())) stop();
      else if (!R.on && inMatch && wanted()) start();
    }, 500);
    addEventListener("pagehide", stop);
    // where the last match went (Leave Game reloads the page: told on the next one)
    function told() {
      var p = LS("STUDIO_rec_last");
      if (!p || LS("STUDIO_rec_told") !== "0" || !document.body) return;
      try { localStorage.setItem("STUDIO_rec_told", "1"); } catch (e) {}
      var d = document.createElement("div");
      d.textContent = "Match recorded: " + p;
      d.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;max-width:90vw;padding:8px 14px;font:13px/1.4 Play,Verdana,sans-serif;color:#fff;background:hsl(205,27%,18%);border:1px solid hsl(205,30%,45%);text-shadow:0 0 6px hsla(200,100%,70%,.55);pointer-events:none";
      document.body.appendChild(d);
      setTimeout(function() { d.remove(); }, 8000);
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function() { if (!R.on) told(); }); else told();
  })();
  // ---- Faster controls (STUDIO_fastctl, off by default) ----
  // The game sends your keys and heading on its 60 Hz tick, but while they
  // keep changing (turning, aiming) it stretches the gap between sends one
  // tick at a time up to 6 (100 ms), shrinking it only once they stop: about
  // 10 updates a second while you steer (a press of fire goes at once). With
  // the switch on the gap is held at STUDIO_fastctl_cap ticks (2: up to 30 a
  // second; 1: up to 60, every tick; the panel picks). The method and its counter are found by their code (the names
  // change with the game's builds).
  (function fastControls() {
    var CORE = window.__perfCore;
    if (!CORE || !CORE.whenClass) return;
    function cap() { var c = parseInt(LS("STUDIO_fastctl_cap"), 10); return c >= 1 && c <= 6 ? c : 2; }
    CORE.whenClass(function(p) {
      return Object.getOwnPropertyNames(p).some(function(n) { var f; if (n === "constructor") return false; try { f = p[n]; } catch (e) { return false; } return typeof f === "function" && /previous_shoot/.test(String(f)) && /=Math\.min\(6,this\.[\w$]+\+1\)/.test(String(f)); });
    }, function(P) {
      Object.getOwnPropertyNames(P).forEach(function(n) {
        var f = P[n], src = typeof f === "function" && n !== "constructor" ? String(f) : "", m = /previous_shoot/.test(src) && /this\.([\w$]+)=Math\.min\(6,this\.\1\+1\)/.exec(src);
        if (!m) return;
        var k = m[1];
        P[n] = function() {
          var on = featOn("fastctl"), c = on ? cap() : 0;
          if (on && this[k] > c) this[k] = c;
          var r = f.apply(this, arguments);
          if (on && this[k] > c) this[k] = c;
          return r;
        };
        window.__studioFastCtl = { method: n, counter: k };
      });
    }, 600000);
  })();
  // ---- Big radar (E) ----
  // The whole map over the middle of the screen, centred on you: every player
  // a dot in their colour with name and tier. Ships near you at their exact
  // place (their own status, carried on by their speed), the rest at their
  // radar place, gliding to each update. On its own see-through layer: the
  // game's view, camera and clicks are left alone. E (STUDIO_bigradar_key)
  // shows and hides it; the switch is in the panel.
  (function bigRadar() {
    var TIER = ["", "#c9d1d9", "#7ee787", "#56d4f5", "#7aa2ff", "#c08bff", "#ffa94d", "#ff5d73"];
    var cv = null, ctx = null, shown = false, drawn = false, disp = {}, last = 0;
    function key() { return String(LS("STUDIO_bigradar_key") || "e").toLowerCase(); }
    function wrapD(d, h) { var s = 2 * h; return ((d + h) % s + s) % s - h; }
    function ensure() {
      if (cv && cv.isConnected) return true;
      if (!document.body) return false;
      cv = document.createElement("canvas");
      cv.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147482000;display:none";
      document.body.appendChild(cv);
      ctx = cv.getContext("2d");
      return true;
    }
    document.addEventListener("keydown", function(e) {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || !e.key || e.key.toLowerCase() !== key()) return;
      var t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (!featOn("bigradar") || !inGame()) return;
      shown = !shown;
    }, true);
    function hide() { if (drawn) { cv.style.display = "none"; drawn = false; } }
    function frame() {
      requestAnimationFrame(frame);
      var now = Date.now(), dt = last ? Math.min(.1, (now - last) / 1000) : .016; last = now;
      if (!shown || !featOn("bigradar") || !inGame() || !ensure()) { if (cv) hide(); if (!inGame()) shown = false; return; }
      var me = window.__synMyShipId, my = me != null && _synStat[me], half = _aegisMapHalf > 0 ? _aegisMapHalf : 400;
      var mx, my2, mang = null;
      if (my && my.alive) { var ma = (now - my.ts) * .06; mx = my.x + my.vx * ma; my2 = my.y + my.vy * ma; mang = my.angle; }
      else if (me != null && _aegisShips[me]) { mx = _aegisShips[me].x; my2 = _aegisShips[me].y; }
      else { hide(); return; }
      var W = innerWidth, H = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      if (!drawn) { cv.style.display = "block"; drawn = true; }
      var c = ctx, R = .46 * Math.min(W, H), cx = W / 2, cy = H / 2, k = R / half, ch = .14 * R;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      // the frame: the map's square, corners cut
      function oct() { c.beginPath(); c.moveTo(cx - R + ch, cy - R); c.lineTo(cx + R - ch, cy - R); c.lineTo(cx + R, cy - R + ch); c.lineTo(cx + R, cy + R - ch); c.lineTo(cx + R - ch, cy + R); c.lineTo(cx - R + ch, cy + R); c.lineTo(cx - R, cy + R - ch); c.lineTo(cx - R, cy - R + ch); c.closePath(); }
      c.save();
      oct(); c.fillStyle = "rgba(8,16,30,.16)"; c.fill(); c.clip();
      // the grid moves with you (world lines, an eighth of the map apart)
      var step = half / 4, ox = wrapD(-mx, step) * k, oy = wrapD(my2, step) * k;
      c.strokeStyle = "rgba(140,190,255,.07)"; c.lineWidth = 1; c.beginPath();
      for (var gx = cx - R + ((ox % (step * k)) + step * k) % (step * k); gx < cx + R; gx += step * k) { c.moveTo(gx, cy - R); c.lineTo(gx, cy + R); }
      for (var gy = cy - R + ((oy % (step * k)) + step * k) % (step * k); gy < cy + R; gy += step * k) { c.moveTo(cx - R, gy); c.lineTo(cx + R, gy); }
      c.stroke();
      // the ships
      var ease = 1 - Math.exp(-dt * 10), ids = {}, id, boxes = [], items = [];
      // (a name over another, or over a dot, moves up or down to a free spot,
      // a line back to its dot)
      function spot(x, y, w) {
        var tries = [0, 13, -13, 26, -26, 39, -39, 52, -52];
        for (var i = 0; i < tries.length; i++) {
          var b = { x0: x, x1: x + w, y0: y + tries[i] - 7, y1: y + tries[i] + 7 }, ok = true;
          for (var j = 0; j < boxes.length && ok; j++) { var o = boxes[j]; if (b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) ok = false; }
          if (ok) { boxes.push(b); return { dy: tries[i] }; }
        }
        return null;
      }
      for (id in _aegisShips) ids[id] = 1;
      for (id in _synStat) ids[id] = 1;
      c.font = "600 12px Play, Verdana, sans-serif"; c.textBaseline = "middle"; c.lineJoin = "round";
      for (id in ids) {
        if (String(id) === String(me)) continue;
        var s = _synStat[id], r = _aegisShips[id], x, y, code;
        if (s && s.alive && now - s.ts < 600) { var a = (now - s.ts) * .06; x = s.x + s.vx * a; y = s.y + s.vy * a; code = s.code; }
        else if (r && now - r.ts < SHIP_TTL && !(r.zeroSince != null && now - r.zeroSince > BOT_ZERO_TTL)) { x = r.x; y = r.y; code = r.code; }
        else { delete disp[id]; continue; }
        var D = disp[id];
        if (!D || now - D.seen > 1500) D = disp[id] = { x: x, y: y, seen: now };
        // (exact places follow at once; radar ones glide)
        var e2 = s && s.alive && now - s.ts < 600 ? 1 : ease;
        D.x += wrapD(x - D.x, half) * e2; D.y += wrapD(y - D.y, half) * e2; D.seen = now;
        var px = cx + wrapD(D.x - mx, half) * k, py = cy - wrapD(D.y - my2, half) * k;
        var hue = _aegisHueOf[id];
        var mk2 = markOfId(id);
        items.push({ id: id, px: px, py: py, code: code, col: mk2 ? MARK_COL[mk2] : typeof hue === "number" ? "hsl(" + Math.round(hue) + ",100%,65%)" : "#e8eef5" });
      }
      // the dots, then the names round them (the dots count as taken space)
      items.forEach(function(it) {
        c.shadowColor = it.col; c.shadowBlur = 8; c.fillStyle = it.col;
        c.beginPath(); c.arc(it.px, it.py, 3.6, 0, 6.2832); c.fill();
        // (a GENESIS player: a gold ring round the dot)
        it.gen = !!(window.__studioCrossover && window.__studioCrossover.isGenesis(it.id));
        if (it.gen) { c.shadowBlur = 0; c.strokeStyle = "hsl(48,100%,62%)"; c.lineWidth = 1.5; c.beginPath(); c.arc(it.px, it.py, 6.5, 0, 6.2832); c.stroke(); }
        boxes.push({ x0: it.px - 5, x1: it.px + 5, y0: it.py - 5, y1: it.py + 5 });
      });
      c.shadowBlur = 0;
      boxes.push({ x0: cx - 8, x1: cx + 8, y0: cy - 9, y1: cy + 8 });
      items.forEach(function(it) {
        var nm = _aegisNames[it.id];
        if (nm == null) { requestName(it.id); return; }
        var tr = it.code ? Math.floor(it.code / 100) : 0, hasT = tr >= 1 && tr <= 7, nw = c.measureText(nm).width, w = nw + (hasT ? 24 : 4);
        var p = spot(it.px + 7, it.py, w), left = false;
        if (!p) { p = spot(it.px - 7 - w, it.py, w); left = !!p; }
        if (!p) return;
        var x0 = left ? it.px - 7 - w : it.px + 7, ly = it.py + p.dy;
        if (p.dy) { c.strokeStyle = it.col; c.globalAlpha = .45; c.lineWidth = 1; c.beginPath(); c.moveTo(it.px, it.py); c.lineTo(left ? x0 + w : x0, ly); c.stroke(); c.globalAlpha = 1; }
        c.strokeStyle = "rgba(0,0,0,.85)"; c.lineWidth = 3; c.fillStyle = it.gen ? "hsl(46,100%,66%)" : it.col;
        c.strokeText(nm, x0 + 1, ly); c.fillText(nm, x0 + 1, ly);
        if (hasT) {
          var tx = x0 + 5 + nw;
          c.font = "600 9px Play, Verdana, sans-serif";
          c.strokeStyle = TIER[tr]; c.lineWidth = 1; c.fillStyle = "rgba(0,0,0,.55)";
          c.fillRect(tx, ly - 6, 17, 12); c.strokeRect(tx + .5, ly - 5.5, 16, 11);
          c.fillStyle = TIER[tr]; c.fillText("T" + tr, tx + 3, ly + .5);
          c.font = "600 12px Play, Verdana, sans-serif";
        }
      });
      // you, at the centre, pointing where your nose points
      c.save(); c.translate(cx, cy); c.rotate(mang == null ? 0 : -(mang - 90) * Math.PI / 180);
      c.shadowColor = "#fff"; c.shadowBlur = 10; c.fillStyle = "#fff";
      c.beginPath(); c.moveTo(0, -8); c.lineTo(5.5, 6); c.lineTo(0, 3); c.lineTo(-5.5, 6); c.closePath(); c.fill();
      c.restore();
      c.restore();
      // the edge, lit
      oct(); c.strokeStyle = "hsla(200,70%,72%,.6)"; c.lineWidth = 1.5; c.shadowColor = "hsla(200,100%,70%,.6)"; c.shadowBlur = 10; c.stroke(); c.shadowBlur = 0;
      c.fillStyle = "hsla(200,70%,80%,.7)"; c.font = "600 11px Play, Verdana, sans-serif"; c.textAlign = "center";
      c.fillText("RADAR · " + key().toUpperCase() + " to close", cx, cy - R - 10); c.textAlign = "start";
    }
    requestAnimationFrame(frame);
  })();
  // <app-only> (left out of the Yiling web build: tools/build-yiling.js)
  // ---- GENESIS crossover (STUDIO_crossover, key in the panel) ----
  // GENESIS (Adonys's client) and this one share a Supabase Realtime channel
  // per match, as his CROSSOVER spec lays out: presence only (no broadcast,
  // no database). We announce { s: ship id, n: nickname, c: "studio", v: 1 };
  // GENESIS players see us with blue stars, and their ships get a mark here
  // (only where the game's own nickname for that ship matches). Channel:
  // "crossover-" + sha256(CROSSOVER_KEY + "|" + systemid@host)[0..40]. Raw
  // Phoenix on one websocket per tab: heartbeat 25 s, reconnect 2 s .. 60 s.
  // The crossover key is entered in the panel (kept on this PC, not in the
  // code); the Supabase address and publishable key are public by design.
  (function crossover() {
    var DEF_URL = "https://hszkhwvvdghgowjrgxyv.supabase.co", DEF_SKEY = "sb_publishable_CF_8a3kjvG3F73ADbhCOeQ_qWx5hAzX", NAME = "studio";
    // (the crossover key, built in at the user's ask: only they use this client)
    var DEF_XKEY = "8db7db49effdc5a2d6ea5f047523911de99026c0e79228d9";
    var PKEY = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now().toString(36);
    var X = { status: "off", match: null, channel: null, err: null };
    var ws = null, ref = 0, joinRef = null, topic = null, joined = false, hbPending = null, hbTimer = null;
    var backoff = 2000, retryAt = 0, joinRetryAt = 0, wantMatch = null, wantTopic = null, hashing = null;
    var pres = {}, genesis = {}, announced = null;
    function cfg() { return { url: LS("STUDIO_crossover_url") || DEF_URL, skey: LS("STUDIO_crossover_supakey") || DEF_SKEY, xkey: String(LS("STUDIO_crossover_key") || DEF_XKEY).trim() }; }
    function wanted() { return !window.__ycWing && featOn("crossover") && cfg().xkey.length > 0; }
    function nref() { return String(++ref); }
    function out(o) { if (ws && ws.readyState === 1) try { ws.send(JSON.stringify(o)); } catch (e) {} }
    function sha256hex(txt) {
      return crypto.subtle.digest("SHA-256", new TextEncoder().encode(txt)).then(function(b) { return Array.from(new Uint8Array(b), function(x) { return (x < 16 ? "0" : "") + x.toString(16); }).join(""); });
    }
    function hostOf(u) { return String(u || "").replace(/^wss?:\/\//, "").replace(/[/?#].*$/, ""); }
    function nickOf(id) { var n = _aegisNames[id]; return typeof n === "string" ? n.slice(0, 40) : null; }
    // (your own name: the server's for your ship, else the one you typed in)
    function myNick(me) { var n = nickOf(me); if (n) return n; try { var g = getGS(); if (g && typeof g.player_name === "string" && g.player_name.trim()) return g.player_name.trim().slice(0, 40); } catch (e) {} return null; }
    // a word on screen when the link changes (so it shows without the console)
    var toldStatus = null, toldIds = {};
    function toast(msg) {
      console.log("[Studio] " + msg);
      if (!document.body) return;
      var d = document.createElement("div");
      d.textContent = msg;
      d.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;max-width:90vw;padding:7px 14px;font:13px/1.4 Play,Verdana,sans-serif;color:hsl(48,100%,80%);background:hsl(205,27%,14%);border:1px solid hsl(48,90%,55%);text-shadow:0 0 6px hsla(48,100%,60%,.6);pointer-events:none";
      document.body.appendChild(d);
      setTimeout(function() { d.remove(); }, 5000);
    }
    function say(status, msg) { if (toldStatus === status) return; toldStatus = status; toast(msg); }
    function same(a, b) { return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase(); }
    // the GENESIS players: per presence key, its latest announcement
    function rebuild() {
      var g = {};
      for (var k in pres) {
        if (k === PKEY) continue;
        var ms = pres[k]; if (!ms || !ms.length) continue;
        var m = ms[ms.length - 1];
        if (m && m.c === "genesis" && typeof m.s === "number" && m.s % 1 === 0 && m.s >= 0 && m.s <= 65535) g[m.s] = String(m.n || "").slice(0, 40);
      }
      genesis = g;
    }
    function clearPeople() { pres = {}; genesis = {}; }
    function join() {
      if (!ws || ws.readyState !== 1 || !wantTopic) return;
      var c = cfg(), payload = { config: { broadcast: { self: false, ack: false }, presence: { key: PKEY, enabled: true }, postgres_changes: [], "private": false } };
      // (a legacy anon key, three parts with dots, goes along as the token)
      if (c.skey.split(".").length === 3) payload.access_token = c.skey;
      topic = wantTopic; joinRef = nref(); joined = false; announced = null; X.status = "joining";
      out({ topic: topic, event: "phx_join", ref: joinRef, join_ref: joinRef, payload: payload });
    }
    function leave() {
      if (topic && joinRef) out({ topic: topic, event: "phx_leave", payload: {}, ref: nref(), join_ref: joinRef });
      topic = null; joinRef = null; joined = false; announced = null; clearPeople();
    }
    function announce() {
      if (!joined) return;
      var me = window.__synMyShipId, n = me != null ? myNick(me) : null;
      if (typeof me !== "number" || me < 0 || me > 65535 || !n) return;
      var key = me + "|" + n;
      if (announced === key) return;
      announced = key;
      out({ topic: topic, event: "presence", ref: nref(), join_ref: joinRef, payload: { type: "presence", event: "track", payload: { s: me, n: n, c: NAME, v: 1 } } });
    }
    function onMsg(e) {
      var m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (!m) return;
      if (m.topic === "phoenix" && m.event === "phx_reply") { if (m.ref === hbPending) hbPending = null; return; }
      if (m.topic !== topic) return;
      if (m.event === "phx_reply" && m.ref === joinRef) {
        if (m.payload && m.payload.status === "ok") { joined = true; backoff = 2000; X.status = "joined"; X.err = null; announce(); say("joined", "GENESIS crossover: connected to this match's channel"); }
        else { X.status = "join refused"; X.err = JSON.stringify(m.payload && m.payload.response || m.payload).slice(0, 200); topic = null; joinRetryAt = Date.now() + 5000; say("refused", "GENESIS crossover: the server refused the channel (" + X.err + ")"); }
      } else if (m.event === "presence_state") {
        pres = {};
        var st = m.payload || {};
        for (var k in st) if (st[k] && st[k].metas) pres[k] = st[k].metas.slice();
        rebuild();
      } else if (m.event === "presence_diff") {
        var d = m.payload || {}, lv = d.leaves || {}, jn = d.joins || {};
        for (var k2 in lv) {
          if (!pres[k2]) continue;
          var gone = {}; (lv[k2].metas || []).forEach(function(x) { gone[x.phx_ref] = 1; });
          pres[k2] = pres[k2].filter(function(x) { return !gone[x.phx_ref]; });
          if (!pres[k2].length) delete pres[k2];
        }
        for (var k3 in jn) pres[k3] = (pres[k3] || []).concat(jn[k3].metas || []);
        rebuild();
      } else if (m.event === "phx_error" || m.event === "phx_close") {
        joined = false; topic = null; clearPeople(); X.status = "channel closed"; joinRetryAt = Date.now() + 5000;
      }
    }
    function connect() {
      var c = cfg(), base = c.url.replace(/^http/, "ws").replace(/\/+$/, "");
      try { ws = new WebSocket(base + "/realtime/v1/websocket?apikey=" + encodeURIComponent(c.skey) + "&vsn=1.0.0"); } catch (e) { X.err = String(e); retryAt = Date.now() + backoff; backoff = Math.min(60000, backoff * 2); return; }
      X.status = "connecting";
      ws.onopen = function() { hbPending = null; join(); };
      ws.onmessage = onMsg;
      ws.onerror = function() {};
      ws.onclose = function() {
        clearInterval(hbTimer); hbTimer = null; ws = null; joined = false; topic = null; joinRef = null; announced = null; clearPeople();
        if (wantMatch) { X.status = "reconnecting"; retryAt = Date.now() + backoff; backoff = Math.min(60000, backoff * 2); say("lost", "GENESIS crossover: connection lost, retrying in " + Math.round(backoff / 2000) + " s"); }
        else X.status = "off";
      };
      clearInterval(hbTimer);
      hbTimer = setInterval(function() {
        if (!ws || ws.readyState !== 1) return;
        // (the last heartbeat unanswered: the link is dead)
        if (hbPending) { try { ws.close(); } catch (e) {} return; }
        hbPending = nref();
        out({ topic: "phoenix", event: "heartbeat", payload: {}, ref: hbPending });
      }, 25000);
    }
    function disconnect() { leave(); if (ws) { var w = ws; ws = null; try { w.close(); } catch (e) {} } clearInterval(hbTimer); hbTimer = null; X.status = "off"; }
    setInterval(function() {
      var gws = window.__synGameWS, w = window.__synWelcome, inMatch = typeof window.__synMyShipId === "number" && gws && gws.readyState === 1 && w && w.data;
      if (!inMatch || !wanted()) {
        if (wantMatch || ws) { wantMatch = null; wantTopic = null; X.match = X.channel = null; disconnect(); }
        return;
      }
      var sys = w.data.systemid != null ? w.data.systemid : String(location.hash || "").replace(/^#/, "").split("@")[0];
      var match = sys + "@" + hostOf(w.url || gws.url);
      if (match !== wantMatch && hashing !== match) {
        // (a new match: leave the old channel, work out the new one's name)
        hashing = match;
        sha256hex(cfg().xkey + "|" + match).then(function(h) {
          if (hashing !== match) return;
          hashing = null;
          if (topic) leave();
          wantMatch = match; wantTopic = "realtime:crossover-" + h.slice(0, 40); toldIds = {}; toldStatus = null;
          X.match = match; X.channel = "crossover-" + h.slice(0, 40);
          if (ws && ws.readyState === 1) join();
        }, function(e) { hashing = null; X.err = "sha256: " + e; });
        return;
      }
      if (!wantMatch) return;
      if (!ws) { if (Date.now() >= retryAt) connect(); return; }
      if (ws.readyState === 1 && !topic && Date.now() >= joinRetryAt) join();
      announce();
      if (joined) verified().forEach(function(s) { if (!toldIds[s]) { toldIds[s] = 1; toast("GENESIS player here: " + (nickOf(s) || "#" + s)); } });
    }, 500);
    // their mark: no overlay of its own. Their ship tag is drawn gold with a
    // star (the tag hook), and their name shows gold on the game's radar
    // and the big radar (and the leaderboard)
    function verified() {
      var out2 = [];
      for (var s in genesis) { var n = nickOf(+s); if (n != null && same(n, genesis[s])) out2.push(+s); }
      return out2;
    }
    window.__studioCrossover = {
      isGenesis: function(id) { return joined && genesis[id] != null && same(nickOf(+id), genesis[id]); },
      any: function() { return joined && verified().length > 0; },
      stats: function() {
        var others = [];
        for (var k in pres) { var ms = pres[k], m = ms && ms[ms.length - 1]; if (m) others.push({ mine: k === PKEY, c: m.c, s: m.s, n: m.n, gameName: typeof m.s === "number" ? nickOf(m.s) : null }); }
        var me = window.__synMyShipId;
        return { status: X.status, match: X.match, channel: X.channel, joined: joined, announced: announced, me: me, myServerName: me != null ? nickOf(me) : null, myTypedName: (function() { try { return getGS().player_name; } catch (e) { return null; } })(), presences: others, genesis: JSON.parse(JSON.stringify(genesis)), verified: verified(), key: PKEY, error: X.err };
      }
    };
  })();
  // </app-only>
  window.__SB_GAME__ = null;
  // (2.6.2: the 2026-12-22 evening release no longer leaves the game in
  // module.exports, nor as a global. It's caught as it's made: its
  // constructor sets using_gamepad, which a one-time setter on
  // Object.prototype sees, keeps as the object's own property, and, on the
  // object with startPrivateGame (the game), records. A setter there before
  // this one is still called.)
  (function catchGame() {
    try {
      var prev = Object.getOwnPropertyDescriptor(Object.prototype, "using_gamepad");
      Object.defineProperty(Object.prototype, "using_gamepad", {
        configurable: true,
        get: prev && prev.get ? prev.get : function() { return undefined; },
        set: function(v) {
          if (prev && prev.set) { try { prev.set.call(this, v); } catch (e) {} }
          else Object.defineProperty(this, "using_gamepad", { value: v, writable: true, enumerable: true, configurable: true });
          try { if (typeof this.startPrivateGame === "function") caught(this); } catch (e) {}
        }
      });
    } catch (e) {}
    function caught(g) { if (window.__sbGameObj) return; readGameNames(); window.__sbGameObj = g; }
    // (2.8.3: a script manager can start this after the game was made, too
    // late to see that. The game's Settings, in use all the time, hold it: the
    // first call of any of their methods gives it, then they're put back.)
    var undo = null, iv = setInterval(function() {
      if (window.__sbGameObj) { clearInterval(iv); if (undo) undo(); return; }
      var P = window.Settings && window.Settings.prototype, back = [];
      if (undo || !P || typeof window.InvasionMode !== "function") return;
      Object.getOwnPropertyNames(P).forEach(function(m) {
        var d = Object.getOwnPropertyDescriptor(P, m), f = d && d.value;
        if (m === "constructor" || typeof f !== "function" || !d.configurable || !d.writable) return;
        var w = P[m] = function() {
          if (!window.__sbGameObj) try { for (var k in this) { var v = this[k]; if (v && typeof v.startPrivateGame === "function") { caught(v); break; } } } catch (e) {}
          return f.apply(this, arguments);
        };
        back.push(function() { if (P[m] === w) P[m] = f; });
      });
      undo = function() { back.forEach(function(b) { b(); }); };
    }, 250);
  })();
  setInterval(function() {
    try {
      var s = window.module && window.module.exports && window.module.exports.settings || {}, go = window.__sbGameObj;
      if (go) s = { g: go };
      for (var k in s) {
        var obj = s[k];
        if (!obj || !obj.mode || !obj.display || !obj.names || typeof obj.size !== "number") continue;
        var d = obj.display;
        for (var dk in d) {
          try {
            var v = d[dk];
            if (v && typeof v.render === "function" && v.domElement && v.domElement.isConnected) { window.__SB_GAME__ = obj; return; }
          } catch (e2) {}
        }
      }
    } catch (e) {}
  }, 500);
  (function namesLoop(n) { if (!readGameNames() && n < 1200) setTimeout(function() { namesLoop(n + 1); }, 50); })(0);
  // ---- The home screen (2.5.26; a cockpit since 2.5.28, STUDIO_home) ----
  // The game's menu as an anime-mecha cockpit: behind it, your picture if
  // you set one (\ > Visuals > Home background: a link, or a picture from
  // your PC kept in the browser), else plain dark; a HUD bar along the top
  // (the name, the system, a clock, ONLINE), the pilot console on the left
  // (the client, the maker maybeyiling to copy, the Discord invite, tips
  // typed in a terminal, the keys), launch in the middle (the game's name
  // box and PLAY) and the game's buttons on the right under HANGAR. All on
  // the home screen only (not in a match or on the death screen); the
  // game's own pieces keep working as they are; the switch gives back its
  // own look. (2.5.29's gears and circuit background: dropped at the
  // user's ask.)
  (function homeScreen() {
    var DISCORD = "https://discord.gg/fg3uJX46xX", USER = "maybeyiling";
    var TIPS = [
      "Press \\ for the settings and the Guide.",
      "[ marks players: allies green, enemies red, on the radar and their ship tags.",
      "Hold Q for Aim Assist once it's on (\\ \u2192 Combat).",
      "E opens the big radar: the whole map with names.",
      "Low poly gems and asteroids keep the frames smooth on a slow PC.",
      "Give keys to quick-buys, Fire all and Full Equip in \\ \u2192 Hotkeys.",
      "The mouse wheel zooms; 0 puts it back.",
      "Updates and help in the Discord: discord.gg/fg3uJX46xX"
    ];
    var C = "#00ff41", M = "#00a83a", Y = "#7dff9a", DK = "#000000", DIM = "rgba(0,255,65,.55)";
    var GRN = "grayscale(1) sepia(1) hue-rotate(75deg) saturate(3.2) brightness(1.02)";
    var CUT = "polygon(14px 0,100% 0,100% calc(100% - 14px),calc(100% - 14px) 100%,0 100%,0 14px)", CUT2 = "polygon(9px 0,100% 0,100% calc(100% - 9px),calc(100% - 9px) 100%,0 100%,0 9px)";
    var MONO = "'Share Tech Mono','JetBrains Mono',Consolas,'Courier New',monospace", HEAD = "Orbitron,'Share Tech Mono',Consolas,monospace";
    var SCAN = "repeating-linear-gradient(0deg,rgba(0,255,65,.045) 0 1px,transparent 1px 3px)", GRID = "linear-gradient(rgba(0,255,65,.06) 1px,transparent 1px) 0 0/22px 22px,linear-gradient(90deg,rgba(0,255,65,.06) 1px,transparent 1px) 0 0/22px 22px";
    var CSS = [
      "@keyframes ycBlink{50%{opacity:0}}@keyframes ycSweep{0%{transform:translateX(-110%)}60%,100%{transform:translateX(260%)}}",
      "@keyframes ycGlitchA{0%,86%,100%{clip-path:inset(0 0 100% 0);transform:none}88%{clip-path:inset(10% 0 55% 0);transform:translate(-3px,0)}92%{clip-path:inset(60% 0 8% 0);transform:translate(3px,0)}96%{clip-path:inset(30% 0 40% 0);transform:translate(-2px,0)}}",
      "@keyframes ycGlitchB{0%,88%,100%{clip-path:inset(0 0 100% 0);transform:none}90%{clip-path:inset(45% 0 30% 0);transform:translate(3px,0)}94%{clip-path:inset(5% 0 70% 0);transform:translate(-3px,0)}}",
      // the background: behind the menu (the overlay is its own layer), in
      // front of the game's stars: your picture (\\ > Visuals > Home
      // background), right-anchored, dark on the left for the console, light
      // scanlines and a vignette; without one, plain dark
      "#yc-bg{position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none;background:#000}",
      "#yc-bg canvas{position:absolute;inset:0;width:100%;height:100%;opacity:.55}",
      "#yc-bg .pic{position:absolute;inset:0;background-size:cover;background-position:70% center;background-repeat:no-repeat;opacity:0;transition:opacity .5s;filter:grayscale(1) sepia(1) hue-rotate(70deg) saturate(2.6) brightness(.78) contrast(1.15)}#yc-bg.has .pic{opacity:1}#yc-bg.has canvas{opacity:.18}",
      "#yc-bg .shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.92) 0,rgba(0,0,0,.7) 26%,rgba(0,0,0,.25) 52%,rgba(0,0,0,.1) 75%,rgba(0,0,0,.35)),linear-gradient(180deg,rgba(0,0,0,.6),transparent 18%,transparent 78%,rgba(0,0,0,.75))}",
      "#yc-bg .scan{position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(0,255,65,.035) 0 1px,transparent 1px 3px)}",
      "#yc-bg .vig{position:absolute;inset:0;box-shadow:inset 0 0 140px rgba(0,0,0,.75)}",
      // the HUD bar
      "#yc-top{position:fixed;left:0;right:0;top:0;height:34px;z-index:5;display:flex;align-items:center;gap:18px;padding:0 22px;font-family:" + MONO + ";font-size:12px;letter-spacing:.18em;color:" + C + ";background:linear-gradient(180deg,rgba(0,0,0,.95),rgba(0,0,0,.75));border-bottom:1px solid rgba(0,255,65,.35);pointer-events:none}",
      "#yc-top:after{content:'';position:absolute;left:0;right:0;bottom:-4px;height:3px;background:repeating-linear-gradient(-45deg," + Y + " 0 8px,transparent 8px 16px);opacity:.55}",
      "#yc-top .lg{width:9px;height:9px;transform:rotate(45deg);background:" + C + ";box-shadow:0 0 8px " + C + "}#yc-top .nm{font-family:" + HEAD + ";font-weight:900;letter-spacing:.24em;color:#c8ffd4;text-shadow:0 0 8px rgba(0,255,65,.7)}",
      "#yc-top .jp{color:" + M + "}#yc-top .mid{margin:0 auto;color:" + DIM + "}#yc-top .clk{color:#c8ffd4}#yc-top .on{display:flex;align-items:center;gap:6px;color:#5dff7d}#yc-top .on i{width:7px;height:7px;background:#c8ffd4;box-shadow:0 0 8px #c8ffd4;animation:ycBlink 1.1s steps(1) infinite}",
      // the pilot console (left)
      "#yc-home{position:fixed;left:24px;top:58px;width:min(380px,30vw);min-width:300px;z-index:4;font-family:" + MONO + ";color:#7dff9a;text-align:left;pointer-events:auto;filter:drop-shadow(0 0 18px rgba(0,255,65,.22))}",
      "#yc-home .cap{margin:0 0 6px 4px;font-size:11px;letter-spacing:.3em;color:" + M + "}",
      "#yc-home .fr{padding:1px;background:linear-gradient(135deg," + C + "," + DIM + " 40%," + M + ");clip-path:" + CUT + "}",
      "#yc-home .in{position:relative;clip-path:" + CUT + ";background:" + SCAN + "," + GRID + ",linear-gradient(160deg,#020a04," + DK + " 70%);padding:0 16px;overflow:hidden}",
      "#yc-home .in:after{content:'';position:absolute;top:0;bottom:0;width:35%;background:linear-gradient(90deg,transparent,rgba(0,255,65,.07),transparent);animation:ycSweep 5.5s ease-in-out infinite;pointer-events:none}",
      "#yc-home .br{position:absolute;width:14px;height:14px;border:2px solid " + C + ";pointer-events:none}",
      "#yc-home .br.a{left:6px;top:6px;border-right:0;border-bottom:0}#yc-home .br.b{right:6px;top:6px;border-left:0;border-bottom:0}#yc-home .br.c{left:6px;bottom:6px;border-right:0;border-top:0}#yc-home .br.d{right:6px;bottom:6px;border-left:0;border-top:0;border-color:" + M + "}",
      "#yc-home .bar{display:flex;align-items:center;gap:10px;margin:0 -16px;padding:7px 16px 6px 24px;font-size:10.5px;letter-spacing:.18em;color:" + C + ";background:rgba(0,255,65,.07);border-bottom:1px solid rgba(0,255,65,.3)}",
      "#yc-home .bar .jp{color:" + M + ";letter-spacing:.1em}",
      "#yc-home .ttl{position:relative;display:inline-block;margin:14px 0 2px;font-family:" + HEAD + ";font-size:32px;font-weight:900;letter-spacing:.14em;line-height:1;color:#c8ffd4;text-shadow:0 0 12px rgba(0,255,65,.7),0 0 2px #c8ffd4}",
      "#yc-home .ttl:before,#yc-home .ttl:after{content:attr(data-t);position:absolute;left:0;top:0;width:100%}",
      "#yc-home .ttl:before{color:#0b7a2c;text-shadow:none;animation:ycGlitchA 4.2s infinite}#yc-home .ttl:after{color:#c8ffd4;text-shadow:none;animation:ycGlitchB 4.2s infinite}",
      "#yc-home .ttl small{font-size:12px;letter-spacing:.42em;color:" + M + ";margin-left:10px;vertical-align:middle;text-shadow:0 0 8px rgba(0,200,70,.7)}",
      "#yc-home .grid{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;margin:10px 0 12px;font-size:12.5px}",
      "#yc-home .grid .k{color:" + DIM + ";letter-spacing:.14em}#yc-home .grid .k:after{content:' \u25b8'}#yc-home .grid .v{color:#c8ffd4;display:flex;align-items:center;gap:8px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      "#yc-home .cp{font:inherit;font-size:10.5px;letter-spacing:.14em;color:" + DK + ";background:" + C + ";border:0;padding:2px 7px;cursor:pointer;clip-path:polygon(5px 0,100% 0,100% calc(100% - 5px),calc(100% - 5px) 100%,0 100%,0 5px)}#yc-home .cp:hover{background:#c8ffd4}",
      "#yc-home .dc{position:relative;display:flex;align-items:center;justify-content:center;gap:10px;padding:11px 12px;font-family:" + HEAD + ";font-size:13px;font-weight:700;letter-spacing:.14em;color:#000;text-decoration:none;background:#00ff41;clip-path:" + CUT2 + ";transition:filter .12s,transform .12s}",
      "#yc-home .dc:hover{background:#c8ffd4;box-shadow:0 0 16px rgba(0,255,65,.5);transform:translateX(2px)}#yc-home .dc svg{width:21px;height:21px;fill:#000}",
      "#yc-home .term{margin:12px 0 0;padding:8px 10px;min-height:58px;font-size:12.5px;line-height:1.5;color:#7dff9a;background:rgba(0,0,0,.45);border-left:2px solid #c8ffd4}",
      "#yc-home .term .p{color:#c8ffd4}#yc-home .term .cur{display:inline-block;width:8px;height:14px;margin-left:2px;vertical-align:-2px;background:#c8ffd4;animation:ycBlink .9s steps(1) infinite}",
      "#yc-home .keys{display:grid;grid-template-columns:1fr 1fr;gap:5px 10px;margin:10px 0 12px;font-size:11.5px;color:" + DIM + ";letter-spacing:.06em}#yc-home .keys b{color:" + C + ";font-weight:normal}#yc-home .keys b:before{content:'['}#yc-home .keys b:after{content:'] '}",
      "#yc-home .haz{margin:0 -16px;padding:5px 16px;font-size:10px;letter-spacing:.2em;color:" + DK + ";font-weight:bold;background:repeating-linear-gradient(-45deg," + Y + " 0 12px," + DK + " 12px 24px);text-align:center}#yc-home .haz span{background:" + Y + ";padding:1px 8px}",
      "@media (max-height:760px){#yc-home .keys,#yc-home .grid .bd{display:none}#yc-home .ttl{font-size:26px}}",
      "@media (max-width:1050px){#yc-home{display:none!important}}",
      // launch (the middle) and the rest of the game's pieces, in the same look
      "body.yc-home #content{padding-top:52px}",
      "body.yc-home #player:before{content:'// LAUNCH SEQUENCE';display:block;margin:0 auto 10px;font-family:" + MONO + ";font-size:12px;letter-spacing:.34em;color:" + M + ";text-align:center;text-shadow:0 0 8px rgba(0,200,70,.6)}",
      "body.yc-home #player .inputwrapper{border-radius:0!important;background:" + SCAN + ",rgba(0,0,0,.88)!important;border:1px solid " + C + "!important;box-shadow:0 0 14px rgba(0,255,65,.35),inset 0 0 18px rgba(0,255,65,.08)!important;clip-path:" + CUT2 + "}",
      "body.yc-home #player .inputwrapper input{font-family:" + MONO + "!important;letter-spacing:.12em;color:" + C + "!important;text-shadow:0 0 6px rgba(0,255,65,.6)}",
      "body.yc-home #player .inputwrapper input::placeholder{color:" + DIM + "!important;letter-spacing:.14em}",
      "body.yc-home #play{border-radius:0!important;font-family:" + HEAD + "!important;letter-spacing:.2em;color:#000!important;background:" + SCAN + ",linear-gradient(90deg,#00ff41,#00c832)!important;border:0!important;clip-path:" + CUT2 + ";box-shadow:none!important;text-shadow:none!important;filter:drop-shadow(0 0 10px rgba(0,255,65,.35));transition:filter .12s,transform .12s}",
      "body.yc-home #play:hover{filter:drop-shadow(0 0 18px rgba(0,255,65,.6));transform:translateY(-1px)}body.yc-home #play span{color:#000!important}",
      "body.yc-home #play #game_modes{font-family:" + MONO + "!important;letter-spacing:.14em;color:#111111!important}",
      "body.yc-home #prevMode,body.yc-home #nextMode{color:" + C + "!important;text-shadow:0 0 10px " + C + "}",
      "body.yc-home .followtools:before{content:'// HANGAR';display:block;margin:0 0 6px 6px;font-family:" + MONO + ";font-size:11px;letter-spacing:.32em;color:" + M + ";text-align:left;text-shadow:0 0 8px rgba(0,200,70,.6)}",
      "body.yc-home .followtools a.big{border-radius:0!important;background:" + SCAN + ",linear-gradient(160deg,#020a04," + DK + ")!important;border:1px solid rgba(0,255,65,.45)!important;box-shadow:inset 3px 0 0 " + C + "!important;clip-path:" + CUT2 + ";font-family:" + MONO + "!important;letter-spacing:.1em;transition:transform .12s,border-color .12s}",
      "body.yc-home .followtools a.big:hover{border-color:" + M + "!important;box-shadow:inset 3px 0 0 " + M + "!important;transform:translateX(-3px)}",
      "body.yc-home .followtools a.big.gold{border-color:rgba(0,255,65,.75)!important;box-shadow:inset 3px 0 0 " + Y + "!important}",
      "body.yc-home .bottom-left .community{border-radius:0!important;background:" + SCAN + ",rgba(0,0,0,.85)!important;border:1px solid rgba(0,255,65,.4)!important;clip-path:" + CUT2 + ";font-family:" + MONO + "!important}",
      "body.yc-home .bottom-left .community[data-translate-base=music]{display:none!important}",
      "body.yc-home .bottom-left .community a{border-radius:0!important}",
      // the game's icons (its glyph font and its pictures alike) in the theme's green
      "body.yc-home .bottom-left .community a,body.yc-home .social,body.yc-home .followtools a.big i,body.yc-home .followtools a.big .ecplogo,body.yc-home #prevMode,body.yc-home #nextMode{filter:" + GRN + "}",
      "body.yc-home .followtools a.big,body.yc-home .followtools a.big span,body.yc-home .bottom-left .community a{color:#7dff9a!important;text-shadow:0 0 6px rgba(0,255,65,.45)!important}",
      // the logo: the client's, in place of the game's picture
      "body.yc-home #logo{opacity:1!important;max-width:none!important;width:auto!important}body.yc-home #logo img{display:none!important}#yc-logo{display:none}body.yc-home #yc-logo{display:block}",
      "#yc-logo{padding:4px 0 2px;text-align:center;font-family:" + HEAD + ";line-height:1}",
      "#yc-logo .t{position:relative;display:inline-block;font-size:clamp(40px,5.6vw,100px);font-weight:900;letter-spacing:.16em;color:#c8ffd4;text-shadow:0 0 18px rgba(0,255,65,.75),0 0 3px #fff}",
      "#yc-logo .t:before,#yc-logo .t:after{content:attr(data-t);position:absolute;left:0;top:0;width:100%}#yc-logo .t:before{color:#0b7a2c;text-shadow:none;animation:ycGlitchA 3.6s infinite}#yc-logo .t:after{color:#00ff41;text-shadow:none;animation:ycGlitchB 3.6s infinite}",
      "#yc-logo .s{margin-top:8px;font-family:" + MONO + ";font-size:clamp(11px,1.05vw,17px);letter-spacing:.32em;color:#00ff41;text-shadow:0 0 8px rgba(0,255,65,.6)}#yc-logo .s i{font-style:normal;color:#0b7a2c}",
      // the name box's pieces: the ECP badge in green, the ship-colour square framed
      "body.yc-home #player .inputwrapper img,body.yc-home #player .inputwrapper canvas,body.yc-home #player .inputwrapper .ecplogo,body.yc-home #player .inputwrapper i{filter:" + GRN + "}",
      "body.yc-home #player .colorwrapper{border:1px solid " + C + "!important;box-shadow:0 0 8px rgba(0,255,65,.5)!important;border-radius:0!important}",
      "body.yc-home #player .colorchosen{border-radius:0!important}",
      // the new menu (2026-12, the game's "epure" home): the 3D ship's place
      // takes the logo, the Christmas card gives way to the console, the
      // top buttons sit under the HUD bar, and every piece goes green
      "body.yc-home .sbn-carte,body.yc-home .sbn-mini,body.yc-home .sbe-vaisseau{display:none!important}",
      "#yc-logo.yc-fixed{position:fixed;left:50%;top:clamp(70px,19vh,230px);transform:translateX(-50%);z-index:3;pointer-events:none;white-space:nowrap}",
      "body.yc-home .sbe-haut{top:48px!important}",
      "body.yc-home .sbe-haut button{border-radius:0!important;background:" + SCAN + ",rgba(0,0,0,.7)!important;border:1px solid rgba(0,255,65,.55)!important;color:" + C + "!important;font-family:" + MONO + "!important;letter-spacing:.18em;clip-path:" + CUT2 + ";box-shadow:none!important}",
      "body.yc-home .sbe-haut button:hover{background:rgba(0,255,65,.18)!important;color:#c8ffd4!important}",
      "body.yc-home .sbe-modding,body.yc-home .sbe-atelier{border-radius:0!important;background:" + SCAN + ",rgba(0,0,0,.8)!important;border:1px solid rgba(0,255,65,.5)!important;box-shadow:inset 3px 0 0 " + C + "!important;clip-path:" + CUT2 + ";font-family:" + MONO + "!important;color:#7dff9a!important}",
      "body.yc-home .sbe-modding *,body.yc-home .sbe-atelier *{font-family:" + MONO + "!important;color:#7dff9a!important;letter-spacing:.08em}",
      "body.yc-home .sbe-modding:hover,body.yc-home .sbe-atelier:hover{border-color:" + C + "!important;box-shadow:inset 3px 0 0 #c8ffd4,0 0 14px rgba(0,255,65,.3)!important}",
      "body.yc-home .sbe-atelier img,body.yc-home .sbe-modding-titre i,body.yc-home .sbe-modding .sbg{filter:" + GRN + "}",
      "body.yc-home #player .sbe-modes{border-color:rgba(0,255,65,.3)!important}",
      "body.yc-home #player .sbe-onglet{font-family:" + MONO + "!important;letter-spacing:.06em;color:rgba(0,255,65,.55)!important}",
      "body.yc-home #player .sbe-onglet.est-choisi{color:#c8ffd4!important;text-shadow:0 0 8px rgba(0,255,65,.6)}",
      "body.yc-home #player .sbe-onglet.est-choisi:after{background:" + C + "!important;box-shadow:0 0 8px " + C + "}body.yc-home #player .sbe-onglet:not(.est-choisi):after{background:transparent!important;box-shadow:none!important}",
      "body.yc-home #player .sbe-lueur{background:radial-gradient(closest-side,rgba(0,255,65,.28),transparent)!important}",
      // (the new PLAY paints its face and its shine in ::before and ::after)
      "body.yc-home #play:before{background:" + SCAN + ",linear-gradient(180deg,#5dff7d,#00c832)!important}body.yc-home #play:after{background:linear-gradient(to right,rgba(0,255,65,.2),#c8ffd4 30%,#c8ffd4 70%,rgba(0,255,65,.2))!important}",
      "body.yc-home #play,body.yc-home #play *{color:#000!important;text-shadow:none!important}",
      "body.yc-home #player .inputwrapper input{letter-spacing:.06em!important}body.yc-home #player .inputwrapper input::placeholder{letter-spacing:.06em!important}",
      "body.yc-home #player .sbe-conseils,body.yc-home #player .sbe-conseils li{font-family:" + MONO + "!important;color:rgba(0,255,65,.7)!important;letter-spacing:.04em}",
      "body.yc-home #player .colorwrapper{border-radius:0!important}",
      // the game's MENU panel: green, and the client's settings and guide in it
      "#sbe-menu{background:" + SCAN + ",#000!important;border-left:1px solid rgba(0,255,65,.6)!important;box-shadow:-10px 0 30px rgba(0,255,65,.12)!important;font-family:" + MONO + "!important}",
      "#sbe-menu *:not(.sbg):not(.fa){font-family:" + MONO + "!important}#sbe-menu,#sbe-menu a,#sbe-menu button,#sbe-menu span{color:#7dff9a!important}",
      "#sbe-menu a:hover,#sbe-menu button:hover{color:#c8ffd4!important;text-shadow:0 0 8px rgba(0,255,65,.6)}#sbe-menu .sbg,#sbe-menu .fa,#sbe-menu img{filter:" + GRN + "}",
      "#sbe-menu hr,#sbe-menu [class*=filet],#sbe-menu [class*=sep]{border-color:rgba(0,255,65,.3)!important}",
      "#yc-menu{margin:6px 0 4px;padding:10px 28px 12px;border-top:1px solid rgba(0,255,65,.3);border-bottom:1px solid rgba(0,255,65,.3)}#yc-menu .h{font-size:11px;letter-spacing:.3em;color:" + M + "!important;margin-bottom:6px}",
      "#yc-menu button{display:block;width:100%;margin:2px 0;padding:8px 0;text-align:left;font-size:16px;background:none;border:0;cursor:pointer;color:#7dff9a!important}#yc-menu button b{display:inline-block;width:30px;color:" + C + "!important}",
      // the bottom tiles: Facebook and Twitter out, the client's settings and guide in
      "body.yc-home .social i.sbg-facebook,body.yc-home .social i.sbg-twitter{display:none!important}",
      ".social .yc-soc{display:none;cursor:pointer;vertical-align:baseline}body.yc-home .social .yc-soc{display:inline-block}",
      ".social .yc-soc svg{width:1em;height:1em;vertical-align:-.12em;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}",
      // the loading screen: a terminal booting
      "body.yc-theme .gameloader{font-family:" + MONO + "!important;color:#7dff9a}",
      "body.yc-theme .gameloaderwrapper{border-radius:0!important;border:1px solid " + C + "!important;background:#000!important;box-shadow:0 0 14px rgba(0,255,65,.35)!important;clip-path:" + CUT2 + "}",
      "body.yc-theme .loaderprogress{background:repeating-linear-gradient(90deg," + C + " 0 14px,transparent 14px 18px)!important;box-shadow:0 0 12px " + C + "}",
      "body.yc-theme .gameloader .textprogress{font-family:" + MONO + "!important;letter-spacing:.3em;color:" + C + "!important;text-shadow:0 0 8px rgba(0,255,65,.7)}",
      "body.yc-theme .gameloader .tutorial{filter:" + GRN + "}",
      "#yc-boot{box-sizing:border-box;width:min(600px,90%);margin:12px auto 4px;padding:8px 14px;min-height:112px;text-align:left;font-family:" + MONO + ";font-size:12.5px;line-height:1.5;color:#7dff9a;background:rgba(0,0,0,.7);border-left:2px solid " + C + "}",
      "#yc-boot .ok{color:" + C + "}#yc-boot .cur{display:inline-block;width:8px;height:14px;vertical-align:-2px;background:" + C + ";animation:ycBlink .9s steps(1) infinite}",
      "body:not(.yc-theme) #yc-boot{display:none}",
      // the new loader (2026-12, .sbc-chargement: warp stars, a column with
      // the mode, the text, a 3-part bar, a tip; the mouse guide under):
      // black and green, the stars green, the boot log under the bar
      "body.yc-theme .sbc-chargement{--sbc-teinte:135!important;background:radial-gradient(ellipse at 50% 46%,rgba(0,40,12,.6),#000 70%)!important}",
      "body.yc-theme .sbc-chargement .sbc-etoiles{filter:sepia(1) saturate(6) hue-rotate(68deg) brightness(.9)}",
      "body.yc-theme .sbc-colonne:before{background:radial-gradient(closest-side,rgba(0,0,0,.85),rgba(0,0,0,.55) 55%,transparent)!important}",
      "body.yc-theme .sbc-chargement .sbc-tete{font-family:" + MONO + "!important;color:" + M + "!important;letter-spacing:.35em}",
      "body.yc-theme .sbc-chargement .textprogress,body.yc-theme .sbc-chargement .loading-text{font-family:" + MONO + "!important;font-size:clamp(17px,2.2vw,24px)!important;letter-spacing:.08em!important;color:" + C + "!important;text-shadow:0 0 10px rgba(0,255,65,.6)!important;white-space:nowrap}",
      "body.yc-theme .sbc-chargement .textprogress:before,body.yc-theme .sbc-chargement .loading-text:before{content:'>\\00a0';color:" + M + "}",
      "body.yc-theme .sbc-chargement .sbc-barre span{border-radius:0!important;background:rgba(0,255,65,.18)!important;box-shadow:none!important}",
      "body.yc-theme .sbc-chargement .sbc-barre span:before,body.yc-theme .sbc-chargement .sbc-barre span:after{background:" + C + "!important;box-shadow:0 0 10px " + C + "!important;border-radius:0!important}",
      "body.yc-theme .sbc-chargement .sbc-conseil{font-family:" + MONO + "!important;color:#7dff9a!important;letter-spacing:.04em}",
      "body.yc-theme .sbc-chargement .tutorial,body.yc-theme .sbc-chargement .tutorial *{font-family:" + MONO + "!important;color:#7dff9a!important;border-color:rgba(0,255,65,.45)!important}",
      "body.yc-theme .sbc-chargement .mouse-left{background:rgba(0,255,65,.22)!important;color:#c8ffd4!important}",
      "body.yc-theme .sbc-chargement #yc-boot{width:min(560px,88vw);margin:6px auto 0;min-height:0;background:rgba(0,0,0,.6)}",
      // the game's own windows (ECP, leaderboard, modding, its settings): the
      // theme's frame, and what's inside in green
      "body.yc-theme .modal{background:" + SCAN + ",#000!important;border:1px solid rgba(0,255,65,.7)!important;border-radius:0!important;box-shadow:0 0 0 1px #000,0 0 24px rgba(0,255,65,.3)!important;clip-path:" + CUT + "}",
      "body.yc-theme .modal .header{background:rgba(0,255,65,.08)!important;border-bottom:1px solid rgba(0,255,65,.4)!important}",
      "body.yc-theme .modal .modaltitle{font-family:" + HEAD + "!important;letter-spacing:.12em;color:#c8ffd4!important;text-shadow:0 0 10px rgba(0,255,65,.6)!important}",
      "body.yc-theme .modal .close-modal{color:#00ff41!important;text-shadow:0 0 8px rgba(0,255,65,.7)!important}",
      "body.yc-theme .modal .modalbody,body.yc-theme .modal .header img,body.yc-theme .modal .header i,body.yc-theme .modal .header canvas,body.yc-theme .modal .header .fa{filter:" + GRN + "}",
      "body.yc-theme .modal .modalbody,body.yc-theme .modal .modalbody *:not(.fa):not(.sbg):not([class*=' fa-']):not([class*=' sbg-']){font-family:" + MONO + "!important}"
    ].join("");
    var DC_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.07.07 0 0 0-.08.04c-.21.38-.45.87-.61 1.25a18.27 18.27 0 0 0-5.48 0 12.64 12.64 0 0 0-.62-1.25.08.08 0 0 0-.08-.04 19.74 19.74 0 0 0-4.88 1.52.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.22-2a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1 0-.13l.37-.29a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08 0l.37.3a.08.08 0 0 1 0 .12c-.6.35-1.22.65-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.37 1.22 2a.08.08 0 0 0 .08.03 19.84 19.84 0 0 0 6-3.03.08.08 0 0 0 .03-.06c.5-5.18-.84-9.67-3.55-13.66a.06.06 0 0 0-.03-.03zM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42zm7.97 0c-1.18 0-2.15-1.08-2.15-2.42 0-1.33.95-2.42 2.15-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42z"/></svg>';
    var BG_KEY = "STUDIO_home_bg";
    function bgHtml() { return '<canvas></canvas><div class="pic"></div><div class="shade"></div><div class="scan"></div><div class="vig"></div>'; }
    // the digital rain: dim white characters falling in columns, brightest at
    // the head; ~20 frames a second, only while the home screen shows
    var RAIN = "01\u30a2\u30a4\u30a6\u30a8\u30aa\u30ab\u30ad\u30af\u30b1\u30b3\u30b5\u30b7\u30b9\u30bb\u30bd<>/\\{}[]#$%&*+=:;", rain = { cv: null, x: null, drops: [], at: 0, w: 0, h: 0 };
    function rainTick(now) {
      var cv = rain.cv;
      if (!cv || !cv.isConnected || !cv.offsetParent) return;
      if (now - rain.at < 50) return;
      rain.at = now;
      var w = cv.clientWidth, h = cv.clientHeight, fs = 16;
      if (w !== rain.w || h !== rain.h) { rain.w = cv.width = w; rain.h = cv.height = h; rain.x = cv.getContext("2d"); rain.drops = []; for (var i = 0; i < Math.ceil(w / fs); i++) rain.drops.push(Math.random() * -h / fs); }
      var x = rain.x;
      x.fillStyle = "rgba(0,0,0,.12)"; x.fillRect(0, 0, w, h);
      x.font = fs + "px 'Share Tech Mono',Consolas,monospace";
      for (var j = 0; j < rain.drops.length; j++) {
        var y = rain.drops[j] * fs, ch = RAIN.charAt(Math.random() * RAIN.length | 0);
        x.fillStyle = Math.random() < .08 ? "#c8ffd4" : "rgba(0,255,65,.55)";
        x.fillText(ch, j * fs, y);
        rain.drops[j] = y > h && Math.random() > .975 ? 0 : rain.drops[j] + .55;
      }
    }
    (function rainLoop(t) { requestAnimationFrame(rainLoop); try { rainTick(t || performance.now()); } catch (e) {} })();
    var bgShown = null;
    function bgPic() {
      if (!bg) return;
      var src = LS(BG_KEY) || "";
      if (src === bgShown) return;
      bgShown = src;
      var pic = bg.querySelector(".pic");
      bg.classList.toggle("has", !!src);
      if (pic) pic.style.backgroundImage = src ? 'url("' + src.replace(/"/g, "%22") + '")' : "";
    }
    window.__studioHomeBg = function() { bgShown = null; bgPic(); };
    var css = null, card = null, bg = null, top = null, tipI = 0, tipT = 0, typing = null;
    function brand() { return String(window.__studioBrand || "SYNDICATE STUDIO").replace(/[<>&"]/g, ""); }
    function build() {
      var ov = document.getElementById("overlay");
      if (!ov) return false;
      if (!document.getElementById("yc-fonts") && document.head) { var lk = document.createElement("link"); lk.id = "yc-fonts"; lk.rel = "stylesheet"; lk.href = "https://fonts.googleapis.com/css2?family=Orbitron:wght@700;900&family=Share+Tech+Mono&display=swap"; document.head.appendChild(lk); }
      var nm = brand().split(" "), big = nm[0], rest = nm.slice(1).join(" ") || "CLIENT";
      if (!bg || !bg.isConnected) { bg = document.createElement("div"); bg.id = "yc-bg"; bg.innerHTML = bgHtml(); ov.insertBefore(bg, ov.firstChild); rain.cv = bg.querySelector("canvas"); rain.w = 0; }
      if (!top || !top.isConnected) {
        top = document.createElement("div"); top.id = "yc-top";
        top.innerHTML = '<span class="lg"></span><span class="nm">' + big + "//" + rest + '</span><span>UNIT-01</span><span class="jp">\u6a5f\u52d5\u5175\u88c5\u30b7\u30b9\u30c6\u30e0</span><span class="mid">SECTOR \u25b8 STARBLAST.IO \u00b7 PILOT \u25b8 ' + USER + '</span><span class="clk"></span><span class="on"><i></i>ONLINE</span>';
        ov.appendChild(top);
      }
      var lg = document.getElementById("logo"), lgShown = lg && lg.getClientRects().length > 0;
      if (!document.getElementById("yc-logo")) {
        var y = document.createElement("div"); y.id = "yc-logo";
        y.innerHTML = '<div class="t" data-t="' + big + '">' + big + '</div><div class="s">' + rest + " <i>//</i> FOR STARBLAST.IO</div>";
        if (lgShown) lg.insertBefore(y, lg.firstChild); else { y.className = "yc-fixed"; ov.appendChild(y); }
      }
      var soc = document.querySelector(".social");
      if (soc && !soc.querySelector(".yc-soc")) {
        var mk = function(title, tab, svg) {
          var t = document.createElement("i"); t.className = "yc-soc"; t.title = title; t.innerHTML = svg;
          t.addEventListener("click", function(e) { e.preventDefault(); e.stopPropagation(); if (window.__studioOpenPanel) window.__studioOpenPanel(tab); });
          ["mousedown", "touchstart"].forEach(function(ev) { t.addEventListener(ev, function(e) { e.stopPropagation(); }); });
          soc.appendChild(t);
        };
        mk("Client settings (\\)", null, '<svg viewBox="0 0 24 24"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>');
        mk("Client guide", "Guide", '<svg viewBox="0 0 24 24"><path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4z"/><path d="M20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/></svg>');
      }
      if (card && card.isConnected) return true;
      card = document.createElement("div");
      card.id = "yc-home";
      card.innerHTML = '<div class="cap">// PILOT CONSOLE</div><div class="fr"><div class="in"><span class="br a"></span><span class="br b"></span><span class="br c"></span><span class="br d"></span>' +
        '<div class="bar"><span>' + big + "//" + rest + '</span><span class="jp">\u8d77\u52d5\u5b8c\u4e86</span></div>' +
        '<div class="ttl" data-t="' + big + '">' + big + "<small>" + rest + "</small></div>" +
        '<div class="grid"><span class="k">PILOT</span><span class="v">' + USER + ' <button type="button" class="cp" title="Copy the username">COPY</button></span>' +
        '<span class="k bd">BUILD</span><span class="v bd">v' + (window.__studio && window.__studio.version || "") + " \u00b7 starblast.io</span>" +
        '<span class="k">LINK</span><span class="v">discord.gg/fg3uJX46xX</span></div>' +
        '<a class="dc" href="' + DISCORD + '" target="_blank" rel="noopener">' + DC_SVG + "&gt; JOIN_THE_DISCORD</a>" +
        '<div class="term"><span class="p">pilot@' + big.toLowerCase() + '\u003a~$ </span><span class="t"></span><span class="cur"></span></div>' +
        '<div class="keys"><span><b>\\</b>settings + guide</span><span><b>[</b>allies / enemies</span><span><b>E</b>big radar</span><span><b>]</b>mods off / on</span></div>' +
        '<div class="haz"><span>CAUTION \u00b7 PILOT ASSIST ARMED</span></div></div></div>';
      ov.appendChild(card);
      var u = card.querySelector(".cp");
      u.addEventListener("click", function(e) {
        e.preventDefault(); e.stopPropagation();
        var done = function() { u.textContent = "COPIED"; setTimeout(function() { u.textContent = "COPY"; }, 1600); };
        try { navigator.clipboard.writeText(USER).then(done, function() { fallback(); done(); }); } catch (x) { fallback(); done(); }
        function fallback() { try { var t = document.createElement("textarea"); t.value = USER; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove(); } catch (y) {} }
      });
      // (its clicks are its own, not the game's menu)
      ["mousedown", "click", "touchstart"].forEach(function(ev) { card.addEventListener(ev, function(e) { e.stopPropagation(); }); });
      tip(true);
      return true;
    }
    // a tip typed out, a character at a time
    function tip(now) {
      var el = card && card.querySelector(".term .t");
      if (!el) return;
      if (!now && Date.now() - tipT < 7000) return;
      tipT = Date.now();
      var txt = TIPS[tipI++ % TIPS.length], i = 0;
      clearInterval(typing);
      el.textContent = "";
      typing = setInterval(function() { if (!el.isConnected || i >= txt.length) { clearInterval(typing); return; } el.textContent += txt.charAt(i++); }, 22);
    }
    function two(n) { return (n < 10 ? "0" : "") + n; }
    function menuEntries() {
      var mp = document.getElementById("sbe-menu");
      if (!mp || mp.querySelector("#yc-menu")) return;
      var d = document.createElement("div"); d.id = "yc-menu";
      d.innerHTML = '<div class="h">// ' + brand() + '</div><button type="button" data-t=""><b>\\</b>Client settings</button><button type="button" data-t="Guide"><b>?</b>Client guide</button><button type="button" data-t="dc"><b>#</b>Join the Discord</button>';
      d.addEventListener("click", function(e) {
        var b = e.target.closest && e.target.closest("button"); if (!b) return;
        e.preventDefault(); e.stopPropagation();
        var t = b.getAttribute("data-t");
        if (t === "dc") { window.open(DISCORD, "_blank", "noopener"); return; }
        if (window.__studioOpenPanel) window.__studioOpenPanel(t || null);
      });
      // (after the game's list, before its community links: the second block)
      var kids = mp.children, at = kids.length > 1 ? kids[1] : null;
      mp.insertBefore(d, at && at.nextSibling ? at.nextSibling : null);
    }
    setInterval(function() { try { if (featOn("home")) menuEntries(); } catch (e) {} }, 700);
    var BOOT = ["BOOT " + "\u0000NAME" + " ...", "LOADING PILOT PROFILE: " + USER + " ...", "CALIBRATING AIM ASSIST + DODGE ...", "SYNCING RADAR ARRAY ...", "LINKING TO SECTOR ...", "LAUNCH WINDOW OPEN"], boot = null, bootAt = 0, bootN = 0;
    function shownLoader() {
      var all = document.querySelectorAll(".gameloader");
      for (var i = 0; i < all.length; i++) { var g = all[i]; if (g.getClientRects().length && getComputedStyle(g).display !== "none" && getComputedStyle(g).visibility !== "hidden") return g; }
      return null;
    }
    function bootTick() {
      var gl = shownLoader(), showing = gl && featOn("home");
      if (!showing) { bootN = 0; return; }
      if (!boot || !boot.isConnected || !gl.contains(boot)) {
        if (!boot) { boot = document.createElement("div"); boot.id = "yc-boot"; }
        // (the new loader: in its column, under the bar; the old: under the text)
        var col = gl.querySelector(".sbc-colonne"), bar = col && col.querySelector(".sbc-barre"), tp = gl.querySelector(".textprogress");
        if (col) col.insertBefore(boot, bar ? bar.nextSibling : null); else gl.insertBefore(boot, tp ? tp.nextSibling : gl.firstChild);
        bootN = 0;
      }
      if (bootN === 0) bootAt = Date.now();
      var n = Math.min(BOOT.length, 1 + Math.floor((Date.now() - bootAt) / 420));
      if (n === bootN) return;
      bootN = n;
      var nm = brand().split(" "), name = nm[0] + "//" + (nm.slice(1).join(" ") || "CLIENT");
      boot.innerHTML = BOOT.slice(0, n).map(function(l, i) { var t = l.replace("\u0000NAME", name); return "&gt; " + t + (i < n - 1 || n === BOOT.length ? ' <span class="ok">[ OK ]</span>' : ""); }).join("<br>") + (n < BOOT.length ? ' <span class="cur"></span>' : "");
    }
    setInterval(function() { try { bootTick(); } catch (e) {} }, 120);
    setInterval(function() {
      try {
        var on = featOn("home");
        if (!document.body) return;
        // (the home screen: the name box and PLAY showing)
        var pl = document.getElementById("player"), home = on && !!pl && !pl.classList.contains("hide") && pl.getClientRects().length > 0 && getComputedStyle(pl).visibility !== "hidden";
        // (and the loading screen: the background and the bar behind it too)
        var loading = on && !home && !!shownLoader();
        document.body.classList.toggle("yc-home", home);
        document.body.classList.toggle("yc-theme", on);
        if (on && !css) { css = document.createElement("style"); css.id = "yc-home-css"; css.textContent = CSS; (document.head || document.documentElement).appendChild(css); }
        if (css) css.disabled = !on;
        if ((home || loading) && (!card || !card.isConnected || !bg || !bg.isConnected)) build();
        if (home || loading) bgPic();
        if (card) card.style.display = home ? "" : "none";
        var ylg = document.getElementById("yc-logo"); if (ylg && ylg.classList.contains("yc-fixed")) ylg.style.display = home ? "" : "none";
        [bg, top].forEach(function(el) { if (el) el.style.display = home || loading ? "" : "none"; });
        if (home) {
          tip(false);
          var d = new Date(), ck = top && top.querySelector(".clk");
          if (ck) ck.textContent = two(d.getHours()) + ":" + two(d.getMinutes()) + ":" + two(d.getSeconds());
        }
      } catch (e) {}
    }, 500);
  })();

  // ---- Ship finishes (2.5.34, STUDIO_finish) ----
  // Three animated finishes for your own ship, seen by you only (the game
  // sends the server one of its own finishes; others see yours as before):
  // MATRIX (green digital rain), NEON GRID (a circuit grid with a scan band)
  // and GLITCH (corrupting data blocks). Each is a small canvas drawn about
  // 20 times a second and lit onto the hull (its own texture kept for the
  // panel detail). Your ship is the scene's "ship" model; its hull meshes
  // are those using its "material"; a new build is picked up.
  (function shipFinishes() {
    var KEY = "STUDIO_finish", FIN = { matrix: 1, grid: 1, glitch: 1 }, CH = "01\u30a2\u30a4\u30a6\u30a8\u30aa\u30ab\u30ad\u30af<>/{}[]#$%";
    var P = {}, cur = { model: null, orig: null, key: null, meshes: [] };
    window.__studioFinishPads = P;
    function pad(k) {
      if (P[k]) return P[k];
      var T = window.THREE, c = document.createElement("canvas"); c.width = c.height = 256;
      var o = { c: c, x: c.getContext("2d"), tex: new T.CanvasTexture(c), at: 0, drops: [], t: 0 };
      for (var i = 0; i < 16; i++) o.drops.push(Math.random() * 16);
      o.x.fillStyle = "#000"; o.x.fillRect(0, 0, 256, 256);
      o.mat = new T.MeshLambertMaterial({ color: 0x0f2414, emissive: 0xffffff, emissiveMap: o.tex });
      return P[k] = o;
    }
    function draw(k, o, now) {
      var x = o.x; o.t++;
      if (k === "matrix") {
        x.fillStyle = "rgba(0,0,0,.18)"; x.fillRect(0, 0, 256, 256);
        x.font = "15px monospace";
        for (var i = 0; i < 16; i++) {
          x.fillStyle = Math.random() < .1 ? "#c8ffd4" : "#00ff41";
          x.fillText(CH.charAt(Math.random() * CH.length | 0), i * 16, o.drops[i] * 16);
          o.drops[i] = o.drops[i] > 17 && Math.random() > .9 ? 0 : o.drops[i] + 1;
        }
      } else if (k === "grid") {
        x.fillStyle = "#010603"; x.fillRect(0, 0, 256, 256);
        x.strokeStyle = "rgba(0,255,65,.45)"; x.lineWidth = 2;
        for (var g = 0; g <= 256; g += 32) { x.beginPath(); x.moveTo(g, 0); x.lineTo(g, 256); x.moveTo(0, g); x.lineTo(256, g); x.stroke(); }
        var y = (now / 8) % 300 - 22, gr = x.createLinearGradient(0, y - 30, 0, y + 30);
        gr.addColorStop(0, "rgba(0,255,65,0)"); gr.addColorStop(.5, "rgba(200,255,212,.95)"); gr.addColorStop(1, "rgba(0,255,65,0)");
        x.fillStyle = gr; x.fillRect(0, y - 30, 256, 60);
        x.fillStyle = "#00ff41";
        for (var n = 0; n < 6; n++) { var on = (Math.sin(now / 300 + n * 1.7) + 1) / 2; x.globalAlpha = on; x.fillRect(32 * ((n * 3) % 8) - 3, 32 * ((n * 5) % 8) - 3, 6, 6); }
        x.globalAlpha = 1;
      } else {
        x.fillStyle = "rgba(0,0,0,.35)"; x.fillRect(0, 0, 256, 256);
        for (var b = 0; b < 7; b++) { x.fillStyle = Math.random() < .25 ? "#c8ffd4" : Math.random() < .5 ? "#00ff41" : "#0b7a2c"; x.fillRect(Math.random() * 256, Math.random() * 256, 8 + Math.random() * 70, 2 + Math.random() * 14); }
        if (Math.random() < .35) { var sy = Math.random() * 256, sh = 4 + Math.random() * 30; x.drawImage(o.c, 0, sy, 256, sh, (Math.random() - .5) * 40, sy, 256, sh); }
        x.fillStyle = "rgba(0,255,65,.08)"; for (var l = 0; l < 256; l += 4) x.fillRect(0, l, 256, 1);
        if (Math.random() < .06) { x.fillStyle = "rgba(200,255,212,.6)"; x.fillRect(0, 0, 256, 256); }
      }
      o.tex.needsUpdate = true;
    }
    function myModel() {
      var g = getGS();
      if (!g) return null;
      for (var k in g) { try { var v = g[k]; if (v && v.ship && v.ship.material && "built_material" in v.ship) return v.ship; } catch (e) {} }
      return null;
    }
    function hull(model) {
      var out = [], seen = [];
      for (var k in model) {
        try {
          var v = model[k];
          if (v && v.isObject3D && seen.indexOf(v) < 0) { seen.push(v); v.traverse(function(o) { if (o.isMesh && (o.material === model.material || o.material === cur.mat)) out.push(o); }); }
        } catch (e) {}
      }
      return out;
    }
    function restore() { cur.meshes.forEach(function(m) { if (cur.orig) m.material = cur.orig; }); cur.meshes = []; cur.model = null; cur.orig = null; cur.key = null; }
    var CORE5 = window.__perfCore;
    if (!CORE5 || !CORE5.onRender) return;
    CORE5.onRender(function(scene, cam, I) {
      try {
        if (!I || !I.world) return;
        var k = LS(KEY), model = FIN[k] && inGame() && window.THREE && window.THREE.CanvasTexture ? myModel() : null;
        if (!model) { if (cur.model) restore(); return; }
        var o = pad(k), now = performance.now();
        if (cur.model !== model || cur.orig !== model.material || cur.key !== k) {
          restore();
          cur.model = model; cur.orig = model.material; cur.key = k;
          o.mat.map = model.material.map || null; o.mat.needsUpdate = true;
          cur.mat = o.mat;
          cur.meshes = hull(model);
          cur.meshes.forEach(function(m) { m.material = o.mat; });
        }
        if (now - o.at > 50) { o.at = now; draw(k, o, now); }
      } catch (e) {}
    });
  })();

  // ---- No 3D ship on the menu (2.6.0, STUDIO_noship) ----
  // The new menu (2026-12) shows a turning 3D ship (the showcase: follow()
  // builds its model, pose() turns it every frame). With this on, its holder
  // is hidden after each (not drawn at all).
  // (the showcase class isn't a global the class watcher sees: its live
  // object is looked for on the game's scene until found, and its class
  // patched)
  (function noMenuShip() {
    var done = false, tries = 0;
    function patch(P) {
      if (P.__ycNoShip) return;
      P.__ycNoShip = true;
      var orig = P.follow;
      // hidden after the game's own steps, it isn't drawn (three.js skips
      // hidden objects); the game's steps all still run (they read it).
      P.follow = function() {
        var r = orig.apply(this, arguments);
        if (this.pivot) this.pivot.visible = !featOn("noship");
        return r;
      };
      if (typeof P.pose === "function") {
        var pose = P.pose;
        P.pose = function() { var r = pose.apply(this, arguments); if (this.pivot && featOn("noship")) this.pivot.visible = false; return r; };
      }
    }
    // (it's the menu scene's epure_ship: one look at the game's direct
    // members, no walking; 2.6.1: the walk took ~100 ms a try)
    function find(g) {
      for (var k in g) {
        var v; try { v = g[k]; } catch (e) { continue; }
        var sh = v && typeof v === "object" ? v.epure_ship : null;
        if (sh && typeof sh.follow === "function" && typeof sh.wantedCode === "function") return sh;
      }
      return null;
    }
    var iv = setInterval(function() {
      try {
        if (done || ++tries > 600) { clearInterval(iv); return; }
        var g = getGS(); if (!g) return;
        var S = find(g);
        if (!S) return;
        patch(Object.getPrototypeOf(S));
        done = true; clearInterval(iv);
        if (S.pivot && featOn("noship")) S.pivot.visible = false;
      } catch (e) {}
    }, 1000);
  })();

  // ---- Ally / enemy marks ([ panel, 2.5.23) ----
  // Mark players ally or enemy, by name (kept across matches: ids are reused,
  // names are not). A marked player's name is green or red on the game's
  // radar (shown even with radar names off: then only marked and GENESIS
  // players) and on the big radar, and their ship tag's gem bar takes the
  // colour. [ opens the list: everyone in the match, then marked players
  // who aren't here.
  var MARK_KEY = "STUDIO_marks", MARK_C = null;
  var MARK_COL = { ally: "hsl(130,80%,58%)", enemy: "hsl(0,95%,62%)" }, MARK_BAR = { ally: "hsla(130,85%,55%,.9)", enemy: "hsla(0,100%,55%,.95)" };
  function markKey(n) { return String(n || "").replace(/^\s+|\s+$/g, "").toLowerCase(); }
  function marks() { if (MARK_C) return MARK_C; try { MARK_C = JSON.parse(LS(MARK_KEY) || "{}") || {}; } catch (e) { MARK_C = {}; } return MARK_C; }
  function markOf(name) { var k = markKey(name), m = k && marks()[k]; return m && (m.s === "ally" || m.s === "enemy") ? m.s : null; }
  function markOfId(id) { return id != null && _aegisNames[id] ? markOf(_aegisNames[id]) : null; }
  function markSet(name, side) {
    var k = markKey(name); if (!k) return;
    var M = marks();
    if (side === "ally" || side === "enemy") M[k] = { s: side, n: String(name).replace(/^\s+|\s+$/g, "") }; else delete M[k];
    MARK_C = M; try { localStorage.setItem(MARK_KEY, JSON.stringify(M)); } catch (e) {}
  }
  function anyMarks() { for (var k in marks()) return true; return false; }
  window.__aegisSideForPlayer = markOf;
  window.__studioMarks = { of: markOf, ofId: markOfId, set: markSet, any: anyMarks, col: MARK_COL };
  (function marksPanel() {
    var box = null;
    function close() { if (box) { box.remove(); box = null; } }
    // who's in the match: every id on the radar (it lists all players) or
    // seen up close lately; each name from what we've learned or the game's
    // own list, and for one still unknown the game is asked (its own lookup
    // retries every 2 s): the list fills in as names arrive
    var pending = 0;
    function players() {
      var me = window.__synMyShipId, now = Date.now(), ids = {}, seen = {}, out = [], g = getGS();
      var GN = g && g.names && Array.isArray(g.names.names) ? g.names.names : null, id;
      for (id in _aegisShips) { var a = _aegisShips[id]; if (a && now - a.ts < 15000) ids[id] = 1; }
      for (id in _synStat) { var st0 = _synStat[id]; if (st0 && now - st0.ts < 15000) ids[id] = 1; }
      pending = 0;
      for (id in ids) {
        if (+id === me) continue;
        var nm = _aegisNames[id] || GN && typeof GN[id] === "string" && GN[id] || "";
        nm = String(nm).replace(/^\s+|\s+$/g, "");
        if (!nm) { pending++; try { requestName(+id); if (g && g.names && typeof g.names.get === "function") g.names.get(+id); } catch (e) {} continue; }
        var k = markKey(nm); if (seen[k]) continue; seen[k] = 1;
        var st = _synStat[id];
        out.push({ name: nm, here: true, live: !st || !!st.alive });
      }
      out.sort(function(a, b) { return a.name.localeCompare(b.name); });
      var M = marks(), gone = [];
      for (var k2 in M) if (!seen[k2]) gone.push({ name: M[k2].n || k2, here: false });
      gone.sort(function(a, b) { return a.name.localeCompare(b.name); });
      return out.concat(gone);
    }
    function row(p) {
      var m = markOf(p.name), b = function(side, label) { return '<button type="button" data-mk="' + side + '" style="min-width:64px;' + (m === side || !m && side === "" ? "background:" + (side === "ally" ? "rgba(61,255,140,.28);color:#3dff8c;border-color:#3dff8c" : side === "enemy" ? "rgba(255,42,109,.32);color:#ff2a6d;border-color:#ff2a6d" : "rgba(0,255,65,.2);color:#c8ffd4;border-color:#00ff41") : "") + '">' + label + "</button>"; };
      return '<div class="option" data-mk-name="' + hkEsc(p.name) + '"><span style="color:' + (m ? MARK_COL[m] : "#fff") + '">' + hkEsc(p.name) + (p.here ? "" : ' <span style="opacity:.55;font-size:12px">(not in this match)</span>') + '</span><span style="display:flex;gap:6px">' + b("ally", "Ally") + b("", "None") + b("enemy", "Enemy") + "</span></div>";
    }
    function render() {
      if (!box) return;
      var list = players(), body = box.querySelector(".modalbody");
      var html = '<div class="sbs-hint">[ or Esc to close · green on the radar and their gem bar: ally · red: enemy</div>' +
        (list.length ? list.map(row).join("") : pending ? "" : '<div class="option" style="opacity:.7">' + (inGame() ? "Looking for players…" : "No players yet: join a match.") + "</div>") +
        (pending ? '<div class="option" style="opacity:.6;font-size:13px">Getting ' + pending + " more name" + (pending === 1 ? "" : "s") + "…</div>" : "");
      if (body.__html !== html) { body.__html = html; body.innerHTML = html; }
    }
    function open() {
      if (box) { close(); return; }
      if (!document.getElementById("studio-modal-sb") && window.__studioSbCss) { var css = document.createElement("style"); css.id = "studio-modal-sb"; css.textContent = window.__studioSbCss; (document.head || document.documentElement).appendChild(css); }
      box = document.createElement("div");
      box.className = "studio-modal studio-sb";
      box.style.cssText = "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);margin:0;z-index:2147483647;width:min(520px,94vw);max-height:86vh;overflow:auto;padding:0;display:block;box-sizing:border-box";
      box.innerHTML = '<div class="modaltitle"><span>Allies &amp; enemies</span><span class="sbs-x" title="Close ([ or Esc)">&#x2715;</span></div><div class="modalbody"></div>';
      box.addEventListener("click", function(e) {
        var t = e.target;
        if (t.closest && t.closest(".sbs-x")) { close(); return; }
        var b = t.closest && t.closest("[data-mk]"), r = b && b.closest("[data-mk-name]");
        if (!b || !r) return;
        markSet(r.getAttribute("data-mk-name"), b.getAttribute("data-mk"));
        render();
      });
      box.addEventListener("keydown", function(e) { e.stopPropagation(); });
      document.body.appendChild(box);
      render();
      (function again() { if (!box) return; var empty = !box.querySelector("[data-mk-name]"); if (!box.matches(":hover") || pending || empty) render(); setTimeout(again, pending || empty ? 500 : 2000); })();
    }
    window.addEventListener("keydown", function(e) {
      if (!e.isTrusted || e.repeat || e.ctrlKey || e.altKey || e.metaKey || window.__studioHK && window.__studioHK.binding) return;
      var t = e.target; if (t && (t.tagName === "INPUT" && t.type !== "checkbox" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "[") { e.preventDefault(); e.stopPropagation(); open(); }
      else if (e.key === "Escape" && box) { e.stopPropagation(); close(); }
    }, true);
    window.__studioMarks.open = open;
  })();

  // ---- Combat hotkeys (Syndicate's, 2.5.19) ----
  // Each has an on/off switch and a key (off, no key, until set in the \
  // panel). They use the game's own actions, found by what they do and not
  // by name (the game reshuffles its names at updates): the sender (the
  // object with removeWeapon, startTransfer and pushType), its buy call
  // (data {type}) and fire call (data {index, type}), the weapons bar and the
  // weapon flag its shoot checks. The server decides what's allowed, as for
  // the game's own buttons.
  var HK_LIST = [
    { id: "autostrafe", label: "Auto-Strafe (on / off)" },
    { id: "fireall", label: "Fire all weapons" },
    { id: "buy_rockets", label: "Quick-buy Rockets", code: 10 },
    { id: "buy_missiles", label: "Quick-buy Missiles", code: 11 },
    { id: "buy_mines", label: "Quick-buy Space Mines", code: 20 },
    { id: "buy_defpod", label: "Quick-buy Defense Pod", code: 42 },
    { id: "fullequip", label: "Full Equip (this ship's loadout)" },
    { id: "sellall", label: "Sell all weapons" },
    { id: "depositgems", label: "Deposit gems (again: stop)" },
    // (its own key handler, in the Duel Pilot)
    { id: "duelpilot", label: "Duel Pilot on / off" },
    { id: "invpilot", label: "Invasion Pilot on / off" }
  ];
  var HK_WEAPONS = [
    { code: 10, price: 100, label: "Rockets" }, { code: 11, price: 250, label: "Missiles" }, { code: 12, price: 500, label: "Torpedo" },
    { code: 20, price: 100, label: "Space Mines" }, { code: 21, price: 200, label: "Heavy Mines" },
    { code: 40, price: 120, label: "Mining Pod" }, { code: 41, price: 120, label: "Attack Pod" }, { code: 42, price: 120, label: "Defense Pod" }
  ];
  var HK_WBY = {}; HK_WEAPONS.forEach(function(w) { HK_WBY[w.code] = w; });
  // (the standard ships, for the pickers before a game gives its own list)
  var HK_SHIPS = { 101: "Fly", 201: "Delta-Fighter", 202: "Trident", 301: "Pulse-Fighter", 302: "Side-Fighter", 303: "Shadow X-1", 304: "Y-Defender",
    401: "Vanguard", 402: "Mercury", 403: "X-Warrior", 404: "Side-Interceptor", 405: "Pioneer", 406: "Crusader",
    501: "U-Sniper", 502: "FuryStar", 503: "T-Warrior", 504: "Aetos", 505: "Shadow X-2", 506: "Howler", 507: "Toscain", 508: "Bat-Defender",
    601: "Advanced-Fighter", 602: "Scorpion", 603: "Marauder", 604: "Condor", 605: "A-Speedster", 606: "Rock-Tower", 607: "H-Mercury", 608: "Barracuda", 609: "O-Defender",
    701: "Odyssey", 702: "Shadow X-3", 703: "Bastion", 704: "Aries" };
  var HK_C = null;
  function hkAll() { if (HK_C) return HK_C; try { HK_C = JSON.parse(LS("STUDIO_hotkeys") || "{}") || {}; } catch (e) { HK_C = {}; } return HK_C; }
  function hkGet(id) { var b = hkAll()[id] || {}; return { key: typeof b.key === "string" ? b.key : "", on: b.on === true }; }
  function hkSet(id, patch) {
    var s = hkAll(), b = s[id] || {};
    for (var k in patch) b[k] = patch[k];
    s[id] = b; HK_C = s;
    try { localStorage.setItem("STUDIO_hotkeys", JSON.stringify(s)); } catch (e) {}
  }
  function hkKeyName(k) { return !k ? "none" : k === " " ? "SPACE" : k.length === 1 ? k.toUpperCase() : k; }
  function hkMatch(id, e) {
    var b = hkGet(id);
    if (!b.on || !b.key) return false;
    return b.key.length === 1 ? !!e.key && e.key.toLowerCase() === b.key.toLowerCase() : e.key === b.key;
  }
  function hkJSON(k) { try { return JSON.parse(LS(k) || "{}") || {}; } catch (e) { return {}; } }
  function hkSave(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  // (the game's pieces, found again when the game object changes)
  var GA = { g: null, snd: null, buy: null, fire: null, flag: undefined };
  function gameAct() {
    var g = getGS();
    if (!g) return null;
    if (GA.g !== g || !GA.snd) {
      GA.g = g; GA.snd = null; GA.buy = GA.fire = null; GA.flag = undefined;
      for (var k in g) { try { var v = g[k]; if (v && typeof v.removeWeapon === "function" && typeof v.startTransfer === "function" && typeof v.pushType === "function") { GA.snd = v; break; } } catch (e) {} }
      if (GA.snd) {
        var p = Object.getPrototypeOf(GA.snd);
        Object.getOwnPropertyNames(p).forEach(function(n) {
          var f; try { f = p[n]; } catch (e) { return; }
          if (typeof f !== "function" || n === "constructor") return;
          var s = Function.prototype.toString.call(f);
          if (/data:\{type:\w+\}\}/.test(s)) GA.buy = n;
          else if (/data:\{index:\w+,type:\w+\}/.test(s)) GA.fire = n;
        });
      }
    }
    return GA.snd ? GA : null;
  }
  function hudOf(g) {
    var scr = g && g.display && g.display.screen;
    if (!scr) return null;
    for (var k in scr) { try { var v = scr[k]; if (v && typeof v.showWeaponStore === "function") return v; } catch (e) {} }
    return null;
  }
  function typeReg(g) {
    var m = g && g.mode;
    if (!m) return null;
    for (var k in m) { try { var v = m[k]; if (v && typeof v === "object" && v.types_by_code && Array.isArray(v.types)) return v; } catch (e) {} }
    return null;
  }
  function myCode(g) { var st = getMyStatus(g); return st && typeof st.type === "number" ? st.type : null; }
  function myLevel(g, code) {
    var reg = typeReg(g), T = reg && code != null && reg.types_by_code[code];
    return T && T.level > 0 ? T.level : code ? Math.floor(code / 100) : 0;
  }
  function shipName(code) {
    var reg = typeReg(getGS()), T = reg && reg.types_by_code[code];
    return T && T.name || HK_SHIPS[code] || "#" + code;
  }
  var hkToastBox = null;
  function hkToast(title, sub) {
    try {
      if (!document.body) return;
      if (!hkToastBox || !hkToastBox.isConnected) {
        hkToastBox = document.createElement("div");
        hkToastBox.style.cssText = "position:fixed;top:14px;right:14px;z-index:2147483000;display:flex;flex-direction:column;gap:6px;align-items:flex-end;pointer-events:none";
        document.body.appendChild(hkToastBox);
      }
      var d = document.createElement("div");
      d.style.cssText = "padding:6px 12px;font:13px/1.35 Play,Verdana,sans-serif;color:#e8f1f8;background:hsla(205,27%,14%,.92);border:1px solid hsla(205,30%,55%,.7);transition:opacity .3s";
      d.innerHTML = '<div style="font-size:10px;letter-spacing:.08em;opacity:.7;text-transform:uppercase"></div><div style="font-weight:600"></div>';
      d.firstChild.textContent = sub; d.lastChild.textContent = title;
      hkToastBox.appendChild(d);
      setTimeout(function() { d.style.opacity = "0"; setTimeout(function() { d.remove(); }, 320); }, 2000);
    } catch (e) {}
  }
  function noBuying(g) { var o = g && g.mode && g.mode.options; return !!(o && o.disable_weapons_purchase); }
  function fireAll() {
    var A = gameAct(), g = A && A.g, st = getMyStatus(g), hud = hudOf(g), wb = hud && hud.weapons_bar;
    if (!A || !A.fire || !wb || !g.weapons || !Array.isArray(g.weapons.weapons) || st && st.guided) return;
    if (A.flag === undefined) {
      A.flag = null;
      var p = Object.getPrototypeOf(wb);
      Object.getOwnPropertyNames(p).some(function(n) {
        var f; try { f = p[n]; } catch (e) { return false; }
        if (typeof f !== "function" || n === "constructor") return false;
        var s = Function.prototype.toString.call(f), m = s.indexOf("guided") >= 0 && s.match(/\]\.type\.(\w+)/);
        if (m) { A.flag = m[1]; return true; }
        return false;
      });
    }
    g.weapons.weapons.forEach(function(w, i) {
      if (w && w.type && (!A.flag || w.type[A.flag]) && !(wb.cooling && wb.cooling[i])) { try { A.snd[A.fire](i, w.code); } catch (e) {} }
    });
  }
  // buy one weapon; `pending` counts this press's earlier buys (the credits
  // and the bar only change when the server answers)
  function buyOne(A, code, pending) {
    var g = A.g, W = HK_WBY[code], lvl = myLevel(g, myCode(g));
    if (!W || !A.buy || !g.weapons || noBuying(g)) return false;
    var spent = 0; pending.forEach(function(c) { spent += HK_WBY[c] ? HK_WBY[c].price : 0; });
    if (g.weapons.credits - spent < W.price || g.weapons.weapons.length + pending.length >= lvl) return false;
    try { A.snd[A.buy](code); } catch (e) { return false; }
    pending.push(code);
    return true;
  }
  function quickBuy(code) {
    var A = gameAct();
    if (A && buyOne(A, code, [])) hkToast(HK_WBY[code].label, "Bought");
  }
  function sellAll() {
    var A = gameAct(), g = A && A.g;
    if (!A || !g.weapons || !Array.isArray(g.weapons.weapons)) return;
    var n = 0;
    for (var i = g.weapons.weapons.length - 1; i >= 0; i--) if (g.weapons.weapons[i]) { try { A.snd.removeWeapon(i); n++; } catch (e) {} }
    hkToast(n ? "Sold " + n + " weapon" + (n === 1 ? "" : "s") : "Nothing to sell", "Sell all");
  }
  // Full Equip: the ship's own loadout if it has one, else its tier's
  function loadoutFor(code) {
    var L = hkJSON("STUDIO_fullequip"), own = L["s" + code];
    return Array.isArray(own) && own.length ? own : Array.isArray(L["t" + Math.floor(code / 100)]) ? L["t" + Math.floor(code / 100)] : [];
  }
  function fullEquip() {
    var A = gameAct(), g = A && A.g, code = myCode(g);
    if (!A || !code || !g.weapons) return;
    var want = loadoutFor(code);
    if (!want.length) { hkToast("No loadout for " + shipName(code) + " (set it in the \\ panel)", "Full Equip"); return; }
    var have = {}, bought = [];
    g.weapons.weapons.forEach(function(w) { if (w) have[w.code] = (have[w.code] || 0) + 1; });
    want.forEach(function(c) { if (have[c]) { have[c]--; return; } buyOne(A, c, bought); });
    if (bought.length) hkToast(bought.map(function(c) { return HK_WBY[c].label; }).join(", "), "Full Equip");
  }
  var depWatch = null;
  function stopDeposit(A) {
    try { A.snd.endTransfer(); } catch (e) {}
    try { if (A.g.mode && typeof A.g.mode.undock === "function") A.g.mode.undock(); } catch (e) {}
    if (depWatch) { clearInterval(depWatch); depWatch = null; }
  }
  function gemsNow() { var s = _synStat[window.__synMyShipId]; return s && typeof s.crystals === "number" ? s.crystals : null; }
  function depositGems() {
    var A = gameAct();
    if (!A) return;
    if (depWatch) { stopDeposit(A); hkToast("Stopped", "Gems"); return; }
    var n = gemsNow();
    if (!(n > 0)) return;
    try { A.snd.startTransfer(); } catch (e) { return; }
    hkToast("Depositing " + n, "Gems");
    depWatch = setInterval(function() { var c = gemsNow(); if (!(c > 0) || !inGame()) stopDeposit(A); }, 500);
  }
  // Auto Upgrade: to the ship set for your tier, once your gems are full.
  // It presses the game's own upgrade button for that ship (the panel that
  // shows at full gems, level x level x 20; its first two buttons are the
  // ships after yours), as a click would: the server decides, as for a click.
  // (2.5.19 sent "ship_type", as Syndicate does: not the upgrade message.)
  var auNext = 0, UP = { g: null, p: null };
  function upgradePanel(g, hud) {
    if (UP.g === g && UP.p) return UP.p;
    UP.g = g; UP.p = null;
    var seen = [];
    (function walk(o, d) {
      if (UP.p || !o || typeof o !== "object" || d > 3 || seen.indexOf(o) >= 0) return;
      seen.push(o);
      if (Object.prototype.hasOwnProperty.call(o, "current_ship_can_upgrade") && Array.isArray(o.buttons)) { UP.p = o; return; }
      for (var k in o) { try { var v = o[k]; if (v && typeof v === "object" && !v.isObject3D && !(v instanceof Node)) walk(v, d + 1); } catch (e) {} }
    })(hud, 0);
    return UP.p;
  }
  setInterval(function() {
    try {
      if (!featOn("autoupgrade") || window.__synInv && window.__synInv.on || !inGame() || Date.now() < auNext) return;
      var g = getGS(), code = myCode(g);
      if (!g || !code) return;
      var target = +hkJSON("STUDIO_autoupgrade")[Math.floor(code / 100)];
      if (!target || target === code) return;
      var lvl = myLevel(g, code), gems = gemsNow();
      if (!(gems >= lvl * lvl * 20)) return;
      if (g.mode && typeof g.mode.shipCanUpgrade === "function" && g.mode.shipCanUpgrade() === false) return;
      var P = upgradePanel(g, hudOf(g));
      if (!P || P.visible === false) return;
      var btn = P.buttons.slice(0, 2).filter(function(b) { return b && b.type && b.type.code === target && typeof b.buttonPressed === "function"; })[0];
      if (!btn) return;
      auNext = Date.now() + 4000;
      btn.buttonPressed();
      hkToast(shipName(target), "Auto Upgrade");
    } catch (e) {}
  }, 500);
  // Auto-Strafe: taps A and D in turn, each held for half the interval (at most 200 ms)
  var strafe = null;
  function strafeEv(type, k) { document.dispatchEvent(new KeyboardEvent(type, { key: k, code: "Key" + k.toUpperCase(), keyCode: k.toUpperCase().charCodeAt(0), which: k.toUpperCase().charCodeAt(0), bubbles: true })); }
  function strafeMs() { var v = parseInt(LS("STUDIO_strafe_ms"), 10); return v >= 100 ? v : 1600; }
  function toggleStrafe() {
    if (strafe) { clearTimeout(strafe.t); strafe = null; strafeEv("keyup", "a"); strafeEv("keyup", "d"); hkToast("Off", "Auto-Strafe"); return; }
    strafe = { side: 0, t: null };
    hkToast("On", "Auto-Strafe");
    (function pulse() {
      if (!strafe) return;
      var ms = strafeMs(), hold = Math.min(200, Math.max(30, ms * .5), ms - 20), k = strafe.side ? "a" : "d";
      strafe.side = 1 - strafe.side;
      if (inGame()) { strafeEv("keydown", k); setTimeout(function() { strafeEv("keyup", k); }, hold); }
      strafe.t = setTimeout(pulse, ms);
    })();
  }
  window.__studioHK = { binding: false };
  window.addEventListener("keydown", function(e) {
    if (!e.isTrusted || e.repeat || window.__studioHK.binding || e.ctrlKey || e.altKey || e.metaKey) return;
    var t = e.target; if (t && (t.tagName === "INPUT" && t.type !== "checkbox" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (!inGame()) return;
    try {
      if (hkMatch("autostrafe", e)) toggleStrafe();
      if (hkMatch("invpilot", e) && window.__synInv) window.__synInv.toggle();
      if (hkMatch("fireall", e)) fireAll();
      HK_LIST.forEach(function(h) { if (h.code && hkMatch(h.id, e)) quickBuy(h.code); });
      if (hkMatch("fullequip", e)) fullEquip();
      if (hkMatch("sellall", e)) sellAll();
      if (hkMatch("depositgems", e)) depositGems();
    } catch (x) {}
  }, true);
  setInterval(function() { if (strafe && !inGame()) toggleStrafe(); }, 1000);

  // ---- Low poly (2.5.20, STUDIO_lowpoly): fewer triangles for gems and asteroids ----
  // Gems: the game's are a 20-triangle noisy icosahedron in a see-through
  // Phong material (lit per pixel). These are 10-14 triangle cut gems (a
  // point above and below a ring) in a Lambert material (lit per vertex),
  // same colour (colour-blind too), size, spin and pick-up.
  // Asteroids: every asteroid is one of a few shared models of 1280
  // triangles; with Low poly they're built from 80 (see below).
  (function lowPoly() {
    var CORE3 = window.__perfCore;
    if (!CORE3 || !CORE3.whenClass) return;
    var GEO = null, MAT = null;
    function gemGeo(T, sides, tw) {
      var top = .62, bot = -1.25, r = 1.2, pos = [];
      for (var i = 0; i < sides; i++) {
        var a0 = i / sides * Math.PI * 2 + tw, a1 = (i + 1) / sides * Math.PI * 2 + tw;
        var p0 = [r * Math.cos(a0), r * Math.sin(a0), 0], p1 = [r * Math.cos(a1), r * Math.sin(a1), 0];
        pos.push(0, 0, top, p0[0], p0[1], 0, p1[0], p1[1], 0);   // the crown
        pos.push(p0[0], p0[1], 0, 0, 0, bot, p1[0], p1[1], 0);   // the pavilion
      }
      var G = new T.BufferGeometry();
      (G.setAttribute || G.addAttribute).call(G, "position", new T.Float32BufferAttribute(pos, 3));
      // (not indexed: each face its own normal, so facets stay flat under per-vertex light)
      G.computeVertexNormals();
      return G;
    }
    function gemsReady(T) {
      if (GEO) return true;
      if (!T || !T.BufferGeometry || !T.Float32BufferAttribute || !T.MeshLambertMaterial) return false;
      GEO = [gemGeo(T, 5, 0), gemGeo(T, 6, .3), gemGeo(T, 7, .1), gemGeo(T, 6, 0)];
      MAT = new T.MeshLambertMaterial({ color: 16711680, emissive: 3342336, transparent: true, opacity: .9 });
      return true;
    }
    CORE3.whenClass(function(p) {
      var f = p && Object.prototype.hasOwnProperty.call(p, "getModelInstance") && p.getModelInstance;
      if (typeof f !== "function") return false;
      var s = Function.prototype.toString.call(f);
      return s.indexOf("colorblind") >= 0 && s.indexOf("16711680") >= 0;
    }, function(P) {
      var orig = P.getModelInstance;
      P.getModelInstance = function(id) {
        var m = orig.apply(this, arguments);
        try {
          if (featOn("lowpoly") && m && gemsReady(window.THREE)) {
            if (this.material && this.material.color) MAT.color.copy(this.material.color);
            m.geometry = GEO[(id >>> 0) % GEO.length];
            m.material = MAT;
          }
        } catch (e) {}
        return m;
      };
    }, 600000);
    // the asteroids (since the game's 2026-12 rewrite): each model starts
    // from an icosahedron its buildIcosahedron makes (detail 7: 1280
    // triangles), then shapes, shades, colours and builds its geometry from
    // it. With Low poly the icosahedron is detail 1 (80 triangles): the
    // game's own steps do the rest, so the shape, shading and colours are
    // its own. Models built after it's switched on use it.
    CORE3.whenClass(function(p) { return typeof p.buildIcosahedron === "function" && typeof p.buildGeometry === "function" && typeof p.getInstance === "function"; }, function(P) {
      var orig = P.buildIcosahedron;
      P.buildIcosahedron = function() {
        var T = window.THREE;
        if (!featOn("lowpoly") || !T || !T.IcosahedronGeometry) return orig.apply(this, arguments);
        var g = new T.IcosahedronGeometry(1, 1), e = g.attributes.position.array, seen = {}, idx = [];
        this.vertices = []; this.faces = [];
        for (var i = 0, n = e.length / 3; i < n; i++) {
          var k = Math.round(1e4 * e[3 * i]) + "_" + Math.round(1e4 * e[3 * i + 1]) + "_" + Math.round(1e4 * e[3 * i + 2]);
          if (seen[k] == null) { seen[k] = this.vertices.length; this.vertices.push(new T.Vector3(e[3 * i], e[3 * i + 1], e[3 * i + 2])); }
          idx[i] = seen[k];
        }
        for (var f = 0; f < idx.length; f += 3) this.faces.push({ a: idx[f], b: idx[f + 1], c: idx[f + 2] });
        g.dispose();
      };
    }, 600000);
  })();

  // ---- Lowercase names (2.5.19, STUDIO_lowername) ----
  // The game makes your name capitals before sending it. This sends it the
  // way you typed it: the name box shows what you type, it's kept, and the
  // join message carries it (only when it's the same name in capitals: the
  // game's own name check still applies). Others see it as sent.
  (function lowercaseNames() {
    var SEL = 'input[data-translate-placeholder="Your commander name"]';
    function box() { return document.querySelector(SEL); }
    var css = null;
    function typed() { return String(LS("STUDIO_nick_typed") || ""); }
    document.addEventListener("input", function(e) {
      if (e.target && e.target.matches && e.target.matches(SEL)) { try { localStorage.setItem("STUDIO_nick_typed", e.target.value.slice(0, 16)); } catch (x) {} }
    }, true);
    setInterval(function() {
      var on = featOn("lowername"), b = box();
      if (on && !css && document.head) { css = document.createElement("style"); css.textContent = SEL + "{text-transform:none!important}"; document.head.appendChild(css); }
      if (css) css.disabled = !on;
      // (the game puts back the capitals it kept: the typed name replaces them)
      var t = typed();
      if (on && b && t && document.activeElement !== b && b.value !== t && b.value === t.toUpperCase().substr(0, 16)) b.value = t;
    }, 400);
    window.__studioNameCase = function(d) {
      if (!featOn("lowername") || typeof d !== "string" || d.indexOf('"player_name"') < 0) return d;
      try {
        var j = JSON.parse(d), t = typed().substr(0, 16);
        if (j && j.data && typeof j.data.player_name === "string" && t && t !== j.data.player_name && t.toUpperCase() === j.data.player_name) { j.data.player_name = t; return JSON.stringify(j); }
      } catch (e) {}
      return d;
    };
  })();

  function getGS() {
    try {
      var sb = window.__SB_GAME__;
      if (sb && sb.mode && sb.names && "player_name" in sb) return sb;
      var go = window.__sbGameObj;
      if (go && go.mode && go.names && "player_name" in go) return go;
    } catch (e) {}
    try {
      var ex = window.module && window.module.exports;
      if (!ex) return null;
      var src = ex.settings || ex, keys = Object.keys(src);
      for (var i = 0; i < keys.length; i++) {
        try { var v = src[keys[i]]; if (v && v.mode && v.names && "player_name" in v) return v; } catch (e) {}
      }
    } catch (e) {}
    return null;
  }
  var _myKey = null;
  function getMyStatus(g) {
    if (!g) return null;
    try { var c = _myKey && g[_myKey]; if (c && c.status && typeof c.status.x === "number") return c.status; } catch (e) {}
    var keys = Object.keys(g);
    for (var i = 0; i < keys.length; i++) {
      try { var v = g[keys[i]]; if (v && v.status && typeof v.status.x === "number") { _myKey = keys[i]; return v.status; } } catch (e) {}
    }
    return null;
  }
  var _camAt = 0, _cam = null;
  function getActiveCamera() {
    try {
      var now = performance.now();
      if (_cam && _cam.isPerspectiveCamera && now - _camAt < 1000) return _cam;
      _camAt = now; _cam = null;
      var g = window.__SB_GAME__ || getGS();
      if (!g) return null;
      var keys = Object.keys(g);
      for (var i = 0; i < keys.length; i++) {
        var v = g[keys[i]];
        if (v && typeof v === "object" && !Array.isArray(v)) {
          var vk = Object.keys(v);
          for (var j = 0; j < vk.length; j++) {
            try { var c = v[vk[j]]; if (c && c.isPerspectiveCamera) return _cam = c; } catch (e) {}
          }
        }
      }
    } catch (e) {}
    return null;
  }
  function getScreenXform(g) {
    try {
      var canvas = document.querySelector("#canvaswrapper canvas");
      if (!canvas || !(g && g.display && g.display.width > 0 && g.display.height > 0)) return null;
      var rect = canvas.getBoundingClientRect();
      if (!(rect.width > 0) || !(rect.height > 0)) return null;
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    } catch (e) { return null; }
  }
  function worldToScreenPx(cam, wx, wy, g) {
    if (!cam || !cam.matrixWorldInverse || !cam.projectionMatrix) return null;
    var vi = cam.matrixWorldInverse.elements, pj = cam.projectionMatrix.elements;
    var vx = vi[0] * wx + vi[4] * wy + vi[12], vy = vi[1] * wx + vi[5] * wy + vi[13], vz = vi[2] * wx + vi[6] * wy + vi[14], vw = vi[3] * wx + vi[7] * wy + vi[15];
    var cx = pj[0] * vx + pj[4] * vy + pj[8] * vz + pj[12] * vw, cy = pj[1] * vx + pj[5] * vy + pj[9] * vz + pj[13] * vw, cw = pj[3] * vx + pj[7] * vy + pj[11] * vz + pj[15] * vw;
    if (cw <= 1e-4) return null;
    var xf = g && getScreenXform(g);
    if (xf) return { x: xf.left + (cx / cw * .5 + .5) * xf.width, y: xf.top + (-cy / cw * .5 + .5) * xf.height };
    return { x: (cx / cw * .5 + .5) * window.innerWidth, y: (-cy / cw * .5 + .5) * window.innerHeight };
  }
  // Aim Assist reads its hold key here (Q unless set in the \ panel)
  if (!window.__aegisGetKeybinds) window.__aegisGetKeybinds = function() {
    return { aimassist: { key: LS("STUDIO_aim_key") || "q", on: featOn("aim") }, duelpilot: hkGet("duelpilot") };
  };

  // Fast respawn: the game's respawn wait is skipped and the respawn asked
  // for at once, then again (gently) while the game still waits
  var _origSetTimeout = window.setTimeout;
  window.setTimeout = function(fn, delay) {
    if (delay > 500 && typeof fn === "function" && featOn("fastrespawn") && !(window.__synInv && window.__synInv.on)) {
      try {
        var src = Function.prototype.toString.call(fn);
        if (src.indexOf("killed(") >= 0 || src.indexOf("pending_respawn") >= 0) {
          fn();
          _origSetTimeout(function() { try { if (_aegisWS && _aegisWS.readyState === 1) _aegisWS.send(JSON.stringify({ name: "respawn" })); } catch (e) {} }, 50);
          return;
        }
      } catch (e) {}
    }
    return _origSetTimeout.apply(this, arguments);
  };
  var _fastResp = { last: 0, n: 0 };
  setInterval(function() {
    if (!featOn("fastrespawn") || window.__synInv && window.__synInv.on) return;
    try {
      var s = window.__sbGameObj ? { g: window.__sbGameObj } : window.module && window.module.exports && window.module.exports.settings, pending = false;
      if (!s) return;
      for (var k in s) { var g = s[k]; if (g && g.pending_respawn && "player_name" in g) { pending = true; break; } }
      if (!pending) { _fastResp.n = 0; return; }
      var now = Date.now();
      // (2.6.3: every second for 10 s: the server may hold a respawn until its
      // own wait is over, and the first request after that goes through)
      if (_fastResp.n >= 10 || now - _fastResp.last < 1000) return;
      if (_aegisWS && _aegisWS.readyState === 1) { _aegisWS.send(JSON.stringify({ name: "respawn" })); _fastResp.last = now; _fastResp.n++; }
    } catch (e) {}
  }, 250);
  // Extended FOV view: Syndicate's spectator engine, zoomed out with FOV
  // zoom it grows the asteroid window and places far ships
  (function synSpectator() {
    'use strict';
    var TAN = Math.tan((22.5 * Math.PI) / 180);
    var BASE_Z = 70;
    var now = function() { return performance.now(); };
    var S = {
      ws: null, welcome: null, seed: null, modeId: null, teams: [], mapSize: 0, world: 0, myId: null,
      players: new Map(), rocks: new Map(), field: null, tickBase: null, tickAt: 0, tickGuess: false,
      effects: [], survival: false, live: true
    };
    try { if (localStorage.getItem('syn_spec_live') === '0') S.live = false; } catch (e) {}
    var serverTick = function() { return S.tickBase == null ? null : S.tickBase + (Date.now() - S.tickAt) * 0.06; };
    function player(id) {
      var p = S.players.get(id);
      if (!p) {
        p = { id: id, name: '', hue: 0, team: null, code: 101, score: 0, rank: 0, alive: false,
          samples: [], exact: null, known: null, heading: 0, blend: null, wasExact: false, askedName: 0 };
        S.players.set(id, p);
      }
      return p;
    }
    function wrapDelta(d) { var W = S.world || 1; d = ((d % W) + W) % W; return d > W / 2 ? d - W : d; }
    function wrapPos(v) { var W = S.world || 1, h = W / 2; return ((((v + h) % W) + W) % W) - h; }
    function angleLerp(a, b, k) { var d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; }
    var first = function(a) { return Array.isArray(a) ? a[0] : a; };

    // ── sockets: every game socket is watched; the one that gets "welcome" is the game
    var watched = new WeakSet();
    window.__synSpecAttach = function(ws) {
      if (!ws || watched.has(ws)) return;
      watched.add(ws);
      ws.addEventListener('message', function(ev) {
        var d = ev.data;
        if (typeof d === 'string') {
          if (d.indexOf('"welcome"') !== -1 && ws !== S.ws) adopt(ws);
          if (ws === S.ws) onText(d);
        } else if (ws === S.ws) {
          if (d instanceof ArrayBuffer) onBinary(new DataView(d));
          else if (d instanceof Blob) _synBytes(d).then(function(b) { if (ws === S.ws) onBinary(new DataView(b)); });
          else if (d && d.arrayBuffer) d.arrayBuffer().then(function(b) { if (ws === S.ws) onBinary(new DataView(b)); });
        }
      });
    };
    function adopt(ws) {
      if (SP.active) exitSpectator();
      S.ws = ws; S.myId = null; S.tickBase = null; S.effects = [];
      S.players.clear(); S.rocks.clear(); SP.loaded = false;
    }
    function inject(buf) {
      if (!S.ws || typeof S.ws.onmessage !== 'function') return false;
      S.ws.onmessage({ data: { arrayBuffer: function() { return Promise.resolve(buf); } } });
      return true;
    }
    function sendJSON(obj) { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(obj)); }
    function onText(txt) {
      if (txt[0] !== '{') return;
      var m; try { m = JSON.parse(txt); } catch (e) { return; }
      var d = m.data;
      if (m.name === 'welcome') {
        var mode = d.mode || {};
        S.welcome = d; S.seed = d.seed; S.modeId = mode.id || null; S.teams = mode.teams || [];
        S.world = d.size || mode.map_size * 10 || 0; S.survival = false; S.field = null;
        S.mapSize = mode.map_size || S.world / 10;
        if (d.servertime != null) { S.tickBase = d.servertime * 0.06; S.tickAt = Date.now(); S.tickGuess = true; }
      } else if (m.name === 'entered') {
        S.myId = d.shipid;
      } else if (m.name === 'player_name') {
        var p = player(d.id); p.name = d.player_name; p.hue = d.hue; p.team = d.friendly;
      }
    }
    function onBinary(v) {
      var op = v.getUint8(0);
      if (op === 0) onShipStatus(v);
      else if (op === 200 || op === 201) { S.survival = op === 201; onScoreboard(v); }
      else if (op === 110) {
        var r = rockAt(v.getInt8(2), v.getInt8(3));
        S.rocks.set(v.getInt8(2) + ',' + v.getInt8(3), v.getUint32(4, true));
        if (r && (SP.active || testOn)) { S.effects.push({ kind: 'rock', x: r.x, y: r.y, t: now() }); fxRockDestroyed(r, v.getUint8(8)); }
      } else if (op === 210) {
        var base = v.getUint32(1, true);
        for (var o = 5; o + 2 < v.byteLength; o += 3) S.rocks.set(v.getInt8(o) + ',' + v.getInt8(o + 1), base + v.getUint8(o + 2));
      } else if (op === 150) {
        var victim = player(v.getUint8(1));
        if (SP.active || testOn) {
          var pos = renderPos(victim);
          if (pos) { fxKill(victim, pos, v.getUint8(2)); S.effects.push({ kind: 'kill', x: pos.x, y: pos.y, t: now() }); }
        }
        victim.alive = false; victim.known = null;
      }
    }
    function onShipStatus(v) {
      var tick = v.getUint32(8, true), est = serverTick();
      if (est == null || S.tickGuess || tick > est - 2) { S.tickBase = tick; S.tickAt = Date.now(); S.tickGuess = false; }
      var p = player(v.getUint8(1)), flags = v.getUint8(2);
      var e = p.exact = {
        at: now(), tick: tick, x: v.getFloat32(16, true), y: v.getFloat32(20, true),
        vx: v.getFloat32(24, true), vy: v.getFloat32(28, true), r: v.getFloat32(32, true),
        alive: (flags & 1) > 0, lives: (flags >> 2) & 7, type: v.getUint16(14, true) & 1023,
        shield: v.getUint16(42, true), generator: v.getUint16(44, true), gems: v.getUint16(46, true),
        score: v.getUint32(48, true), levels: v.getUint32(52, true)
      };
      p.code = e.type; p.alive = e.alive; p.score = e.score; p.heading = e.r; p.wasExact = true; p.blend = null;
      p.known = { shield: e.shield, gems: e.gems, generator: e.generator, levels: e.levels, lives: e.lives, code: e.type, at: Date.now() };
    }
    function onScoreboard(v) {
      var half = S.world / 2, t = now(), seen = new Set();
      for (var i = 0, n = v.getUint8(1); i < n; i++) {
        var o = 2 + 8 * i, id = v.getUint8(o), p = player(id);
        var flags = v.getUint8(o + 3), w = v.getUint32(o + 4, true), alive = (flags & 1) > 0;
        seen.add(id);
        if (alive && !p.alive) p.samples = [];
        p.alive = alive; p.rank = i; p.score = w & 0xffffff; p.code = 100 * (1 + ((flags >> 5) & 7)) + 1 + (w >>> 24);
        p.samples.push({ t: t, x: ((v.getInt8(o + 1) + 0.5) / 128) * half, y: ((v.getInt8(o + 2) + 0.5) / 128) * half });
        if (p.samples.length > 8) p.samples.shift();
        // (names: asked only while the spectator view or the map is up)
        if (!p.name && (SP.active || SP.wide || testOn) && Date.now() - p.askedName > 5000) { p.askedName = Date.now(); sendJSON({ name: 'get_name', data: { id: id } }); }
      }
      S.players.forEach(function(_, id) { if (!seen.has(id) && id !== S.myId) S.players.delete(id); });
      listDirty = true;
    }

    // ── positions: exact near us, radar (1×/s) far away; LIVE predicts, SMOOTH trails 1.25 s
    var BOARD_DELAY = 1250, SMOOTH_MS = 90, EXACT_MS = 1000, LIVE_MAX_AHEAD = 1.5, LIVE_SPRING_HZ = 0.8;
    var exactFresh = function(p, t) { return !!p.exact && t - p.exact.at < EXACT_MS; };
    // (exact from our own socket: the game draws that ship itself; exact from
    // a bot's view: the game does not know it, we place it)
    var ownExact = function(p, t) { return exactFresh(p, t) && !p.exact.bot; };
    function exactState(p, t) { var e = p.exact, dt = (t - e.at) * 0.06; return { x: wrapPos(e.x + e.vx * dt), y: wrapPos(e.y + e.vy * dt), vx: e.vx, vy: e.vy, exact: true }; }
    function boardState(p, t) {
      var s = p.samples;
      if (!s.length) return null;
      var rt = t - BOARD_DELAY, i = s.length - 2;
      while (i >= 0 && s[i].t > rt) i--;
      if (i < 0) return { x: s[0].x, y: s[0].y, vx: 0, vy: 0 };
      var P1 = s[i], P2 = s[i + 1];
      var P0 = s[i - 1] || { x: P1.x - wrapDelta(P2.x - P1.x), y: P1.y - wrapDelta(P2.y - P1.y) };
      var P3 = s[i + 2] || { x: P2.x + wrapDelta(P2.x - P1.x), y: P2.y + wrapDelta(P2.y - P1.y) };
      var X = [P0, P1, P2, P3].map(function(q) { return P1.x + wrapDelta(q.x - P1.x); });
      var Y = [P0, P1, P2, P3].map(function(q) { return P1.y + wrapDelta(q.y - P1.y); });
      var dt = Math.max(1, P2.t - P1.t), u = (rt - P1.t) / dt, extra = 0;
      if (u > 1) { extra = Math.min(u - 1, 0.5); u = 1; }
      var cr = function(a) { return 0.5 * (2 * a[1] + (a[2] - a[0]) * u + (2 * a[0] - 5 * a[1] + 4 * a[2] - a[3]) * u * u + (3 * a[1] - a[0] - 3 * a[2] + a[3]) * u * u * u); };
      var dcr = function(a) { return 0.5 * ((a[2] - a[0]) + 2 * (2 * a[0] - 5 * a[1] + 4 * a[2] - a[3]) * u + 3 * (3 * a[1] - a[0] - 3 * a[2] + a[3]) * u * u); };
      var vx = dcr(X), vy = dcr(Y), k = 1000 / 60 / dt;
      return { x: wrapPos(cr(X) + vx * extra), y: wrapPos(cr(Y) + vy * extra), vx: vx * k, vy: vy * k };
    }
    function smooth(p, b, t) {
      var sm = p.sm;
      if (!sm || t - sm.t > 2000 || Math.abs(wrapDelta(b.x - sm.x)) + Math.abs(wrapDelta(b.y - sm.y)) > 60) { p.sm = { x: b.x, y: b.y, t: t }; return; }
      if (t > sm.t) { var k = 1 - Math.exp(-(t - sm.t) / SMOOTH_MS); sm.x = wrapPos(sm.x + wrapDelta(b.x - sm.x) * k); sm.y = wrapPos(sm.y + wrapDelta(b.y - sm.y) * k); sm.t = t; }
      b.x = sm.x; b.y = sm.y;
    }
    function liveModel(p) {
      var s = p.samples, L = s[s.length - 1], A = s[s.length - 2], dt = A ? (L.t - A.t) / 1000 : 0;
      return { t: L.t, x: L.x, y: L.y, vx: dt > 0 ? wrapDelta(L.x - A.x) / dt : 0, vy: dt > 0 ? wrapDelta(L.y - A.y) / dt : 0 };
    }
    function liveState(p, t) {
      if (!p.samples.length) return null;
      var lastT = p.samples[p.samples.length - 1].t;
      if (!p.lv || p.lv.lastT !== lastT) p.lv = { lastT: lastT, m: liveModel(p) };
      var m = p.lv.m, age = Math.max(0, Math.min((t - m.t) / 1000, LIVE_MAX_AHEAD));
      var tgt = { x: wrapPos(m.x + m.vx * age), y: wrapPos(m.y + m.vy * age) }, z = p.spr;
      if (!z || t - z.t > 500) {
        z = p.spr = { x: tgt.x, y: tgt.y, vx: m.vx, vy: m.vy, t: t, px: tgt.x, py: tgt.y };
      } else if (t > z.t) {
        var dts = (t - z.t) / 1000;
        var tvx = wrapDelta(tgt.x - z.px) / dts, tvy = wrapDelta(tgt.y - z.py) / dts;
        if (Math.hypot(tvx, tvy) > 300) { tvx = m.vx; tvy = m.vy; }
        z.px = tgt.x; z.py = tgt.y;
        if (Math.abs(wrapDelta(tgt.x - z.x)) + Math.abs(wrapDelta(tgt.y - z.y)) > 80) { z.x = tgt.x; z.y = tgt.y; z.vx = tvx; z.vy = tvy; }
        else {
          var w = 2 * Math.PI * LIVE_SPRING_HZ, steps = Math.max(1, Math.ceil(dts / 0.02)), h = dts / steps;
          for (var i = 0; i < steps; i++) {
            z.vx += (w * w * wrapDelta(tgt.x - z.x) + 2 * w * (tvx - z.vx)) * h;
            z.vy += (w * w * wrapDelta(tgt.y - z.y) + 2 * w * (tvy - z.vy)) * h;
            z.x = wrapPos(z.x + z.vx * h); z.y = wrapPos(z.y + z.vy * h);
          }
        }
        z.t = t;
      }
      return { x: z.x, y: z.y, vx: z.vx / 60, vy: z.vy / 60 };
    }
    function renderPos(p, t) {
      t = t || now();
      if (exactFresh(p, t)) { var e = exactState(p, t); p.sm = { x: e.x, y: e.y, t: t }; return e; }
      var b;
      if (S.live) b = liveState(p, t);
      else if ((b = boardState(p, t))) smooth(p, b, t);
      if (!b) return null;
      if (p.wasExact && p.exact) {
        var ex = exactState(p, Math.min(t, p.exact.at + EXACT_MS));
        p.blend = { dx: wrapDelta(ex.x - b.x), dy: wrapDelta(ex.y - b.y), at: t };
        p.wasExact = false;
      }
      if (p.blend) {
        var k = 1 - (t - p.blend.at) / 1200;
        if (k <= 0) p.blend = null; else { b.x = wrapPos(b.x + p.blend.dx * k); b.y = wrapPos(b.y + p.blend.dy * k); }
      }
      return b;
    }

    // ── game internals, found by readable names or (whitespace-free) source
    var squash = function(s) { return String(s).replace(/\s+/g, ''); };
    function findClass(test) {
      var names = Object.getOwnPropertyNames(window);
      for (var i = 0; i < names.length; i++) {
        try { var v = window[names[i]]; if (typeof v === 'function' && v.prototype && test(v)) return v; } catch (e) {}
      }
      return null;
    }
    function protoFnBySource(cls, needle) {
      var keys = Object.getOwnPropertyNames(cls.prototype);
      for (var i = 0; i < keys.length; i++) {
        var d = Object.getOwnPropertyDescriptor(cls.prototype, keys[i]);
        // (not the constructor: in a class its source is the whole class)
        if (keys[i] !== 'constructor' && d && typeof d.value === 'function' && squash(d.value.toString()).indexOf(needle) !== -1) return keys[i];
      }
      return null;
    }
    function wrapProto(cls, name, fn) { var orig = cls.prototype[name]; cls.prototype[name] = function() { return fn(orig, this, arguments); }; }
    var G = {
      hooked: false, world: null, camFn: null, camKey: null, tickKey: null,
      Scene: null, scene: null, renderFn: null, sceneCamKey: null, cursor: null, lastTry: 0,
      game: function() {
        if (!this.world) return null;
        if (this._gameOf !== this.world) {
          this._game = Object.values(this.world).find(function(v) { return v && v.mode && v.mode.options && v.names; }) || null;
          this._gameOf = this._game ? this.world : null;
        }
        return this._game;
      },
      cam: function() { return this.world && this.camKey ? this.world[this.camKey] : null; },
      tick: function() {
        var w = this.world, est = serverTick();
        if (!w || est == null) return est;
        if (this.tickKey && typeof w[this.tickKey] === 'number' && Math.abs(w[this.tickKey] - est) < 600) return w[this.tickKey];
        var best = null, bd = 600, keys = Object.keys(w);
        for (var i = 0; i < keys.length; i++) {
          var v = w[keys[i]];
          if (typeof v === 'number' && Number.isInteger(v) && v > 1000 && Math.abs(v - est) < bd) { bd = Math.abs(v - est); best = keys[i]; }
        }
        this.tickKey = best;
        return best ? w[best] : est;
      },
      shipType: function(code) {
        var g = this.game();
        if (!g || !g.mode) return null;
        if (this._typesOf !== g.mode) {
          var vals = Object.values(g.mode);
          this._types = vals.find(function(v) { return v && v.types_by_code; });
          this._models = vals.find(function(v) { return v && v.ships_by_code; });
          this._typesOf = g.mode;
        }
        var t = this._types && this._types.types_by_code[code], m = this._models && this._models.ships_by_code[code];
        return t || m ? { t: t, m: m } : null;
      }
    };
    function installHooks() {
      if (G.hooked) return true;
      // (a scan of every global is not free: at most once a second until found)
      var t = now();
      if (t - G.lastTry < 1000) return false;
      G.lastTry = t;
      if (!window.THREE || !THREE.PerspectiveCamera) return false;
      var World = findClass(function(c) { return typeof c.prototype.initCamera === 'function' && typeof c.prototype.asteroidStatus === 'function'; });
      G.camFn = World && protoFnBySource(World, '.zoom=.995*');
      if (!G.camFn) return false;
      G.camKey = (squash(World.prototype[G.camFn].toString()).match(/this\.(\w+)\.zoom=\.995\*/) || [])[1];
      wrapProto(World, G.camFn, function(orig, self, args) {
        G.world = self;
        if (SP.active) return spectatorTick(self);
        var r = orig.apply(self, args);
        if (SP.wide) { try { synthShips(); driveShips(self); } catch (e) {} }
        return r;
      });
      wrapProto(THREE.PerspectiveCamera, 'updateProjectionMatrix', function(orig, cam, args) {
        if (G.scene && G.sceneCamKey && cam === G.scene[G.sceneCamKey]) {
          if (SP.active) {
            if (SP.orig == null) SP.orig = { z: cam.position.z, far: cam.far };
            cam.position.z = SP.z; cam.far = Math.max(1000, SP.z + 200);
          } else if (SP.orig != null) {
            // (back to exactly what the game had)
            cam.position.z = SP.orig.z; cam.far = SP.orig.far; SP.orig = null;
          }
        }
        return orig.apply(cam, args);
      });
      if (typeof window.Cursor === 'function' && window.Cursor.prototype.set) {
        wrapProto(window.Cursor, 'set', function(orig, self, args) { G.cursor = self; return orig.apply(self, args); });
      }
      G.hooked = true;
      return true;
    }
    function installSceneHooks() {
      var g = G.game();
      if (G.Scene && (G.renderFn || G._sceneGame === g)) return true;
      var scene = g && Object.values(g).find(function(v) { return v && typeof v === 'object' && Object.values(v).some(isRockRenderer); });
      if (!scene) return false;
      var fn = protoFnBySource(scene.constructor, '.fov=45*this.');
      G.Scene = scene.constructor; G.scene = scene; G._sceneGame = g;
      if (fn) {
        G.renderFn = fn;
        G.sceneCamKey = (squash(scene.constructor.prototype[fn].toString()).match(/this\.(\w+)\.fov=45\*this\./) || [])[1];
        wrapProto(G.Scene, fn, function(orig, self, args) { G.scene = self; return orig.apply(self, args); });
      } else {
        // (the render step is wrapped by another hook, ours or another
        // script's: the scene camera is then found by what it is; the scene
        // is found again for every new game)
        G.sceneCamKey = Object.keys(scene).find(function(k) { return scene[k] instanceof THREE.PerspectiveCamera; }) || null;
      }
      return !!G.sceneCamKey;
    }

    // ── rocks: the game's own generator, for the whole map
    var MODE_CLASS = { team: 'TeamMode', survival: 'SurvivalMode', invasion: 'InvasionMode', deathmatch: 'DeathMatchMode', battleroyale: 'BattleRoyaleMode', modding: 'ModdingMode' };
    function buildField() {
      if (S.seed == null || !S.mapSize) return null;
      G.FieldClass = G.FieldClass || findClass(function(c) { return typeof c.prototype.getCustomMap === 'function'; });
      if (!G.FieldClass) return null;
      var options = (S.welcome && S.welcome.mode) || {};
      var cls = window[MODE_CLASS[S.modeId]] || window.Mode;
      var density = cls && cls.prototype && cls.prototype.asteroidsDensityModifier;
      var mode = { options: options, asteroidsDensityModifier: function(x, y) { return density ? density.call({ options: options }, x, y) : 1; } };
      var half = S.mapSize / 2, gen = new G.FieldClass(S.seed, half, mode), out = {}, list = [];
      list.index = new Map();
      for (var cx = -half; cx < half; cx++) {
        for (var cy = -half; cy < half; cy++) {
          gen.get(cx, cy, out);
          if (!out.on) continue;
          var r = { cx: cx, cy: cy, x: out.x * 10, y: out.y * 10, size: out.size * 10 };
          list.push(r); list.index.set(cx + ',' + cy, r);
        }
      }
      return list;
    }
    var rockAt = function(cx, cy) { return (S.field && S.field.index.get(cx + ',' + cy)) || null; };
    function rockScale(r, tick) {
      var key = r.cx + ',' + r.cy, resp = S.rocks.get(key);
      if (resp == null || tick == null) return 1;
      if (tick <= 60 * resp - 60) return 0;
      if (tick < 60 * resp) return Math.sqrt((tick - (60 * resp - 60)) / 60);
      S.rocks.delete(key);
      return 1;
    }
    var isRockRenderer = function(v) { return v && typeof v === 'object' && typeof v.rebuild === 'function' && typeof v.number === 'number' && Array.isArray(v.models); };
    function rockRenderer() {
      var g = G.game(), list = [G.scene].concat(g ? Object.values(g) : []);
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (!c || typeof c !== 'object') continue;
        var r = Object.values(c).find(isRockRenderer);
        if (r) { G.scene = G.scene || c; return r; }
      }
      return null;
    }
    function* growRocksJob(inst, N) {
      var group = Object.values(inst).find(function(v) { return v instanceof THREE.Group; });
      if (!group) throw new Error('rock renderer has no group');
      var n0 = inst.number, old = group.children.slice(), fresh = [];
      for (var h = 0; h < N; h++) {
        for (var r = 0; r < N; r++) {
          var ref = old[(h % 10) * n0 + (r % 10)];
          var mi = ref && ref.model != null ? ref.model : (h * 7 + r * 3) % inst.models.length;
          var m = inst.models[mi].getInstance();
          m.model = mi;
          if (ref) { m.rotation.x = ref.rotation.x; m.rotation.y = ref.rotation.y; }
          m.visible = false;
          fresh.push(m);
        }
        yield fresh.length / (N * N);
      }
      group.children.length = 0;
      for (var i = 0; i < fresh.length; i++) group.add(fresh[i]);
      if (!SP.rocksOrig || SP.rocksOrig.inst !== inst) SP.rocksOrig = { inst: inst, group: group, children: old, number: n0 };
      inst.number = N;
      SP.rocksInst = inst; SP.rocksN = N;
    }

    // ── ship stats (the game's own formulas)
    function specValue(v, upg, level) { if (!Array.isArray(v)) return typeof v === 'number' ? v : 0; var i = Math.max(0, Math.min(1, upg / Math.max(1, level))); return v[0] * (1 - i) + v[1] * i; }
    var shieldSpec = function(st) { return st && st.t && st.t.specs && st.t.specs.shield; };
    var knownFor = function(p) { return p.known && p.known.code === p.code ? p.known : null; };
    function shieldCapacity(st, levels, fallback) { var spec = shieldSpec(st); return Math.max(1, spec ? specValue(spec.capacity, (levels >>> 0) & 15, st.t.level || 1) : fallback || 1); }
    var gemsCapacity = function(st, code) { var l = (st && st.t && st.t.level) || Math.floor(code / 100) || 1; return l * l * 20; };
    function estimateShield(p) {
      var st = G.shipType(p.code), spec = shieldSpec(st), k = knownFor(p);
      var cap = Math.max(spec ? shieldCapacity(st, k ? k.levels : 0) : 100, k ? k.shield : 0);
      if (!k) return cap;
      var reload = spec ? specValue(spec.reload, (k.levels >>> 4) & 15, st.t.level || 1) : 3;
      var factor = (S.welcome && S.welcome.mode && S.welcome.mode.shield_regen_factor) || 1;
      return Math.min(cap, k.shield + factor * reload * ((Date.now() - k.at) / 1000));
    }

    // ── the spectator camera and far ships
    var SP = { active: false, orig: null, loaded: false, loading: false, x: 0, y: 0, z: BASE_Z, zTarget: BASE_Z,
      follow: null, userZoomed: false, drag: null, mouseX: 0, mouseY: 0, rocksInst: null, rocksN: 0, lastSynth: 0, keysDown: new Set() };
    var maxZ = function() { return Math.max(BASE_Z, Math.min(S.world / 2, (SP.rocksN || 20) * 5) / TAN); };
    var unitsPerPixel = function() { return (2 * SP.z * TAN) / innerHeight; };
    function povZ(code) {
      var st = G.shipType(code);
      var radius = (st && ((st.t && st.t.radius) || (st.m && st.m.radius))) || 3;
      var zoom = Math.pow(radius / 3, 0.3) / ((st && ((st.m && st.m.zoom) || (st.t && st.t.zoom))) || 1);
      return (BASE_Z * Math.tan((22.5 * zoom * Math.PI) / 180)) / TAN;
    }
    function spectatorTick(world) {
      var cam = world[G.camKey];
      if (cam) {
        var ks = Object.keys(cam);
        for (var i = 0; i < ks.length; i++) if (typeof cam[ks[i]] === 'number') cam[ks[i]] = 0;
        cam.x = SP.x; cam.y = SP.y; cam.zoom = 1;
      }
      synthShips();
      driveShips(world);
    }
    function synthShips() {
      var t = now();
      if (t - SP.lastSynth < 200) return;
      SP.lastSynth = t;
      var tick = G.tick();
      if (tick == null) return;
      // (Wide View: only ships inside the zoomed-out window; every ship the
      // game is handed it simulates and draws each frame, seen or not)
      var cam = !SP.active && G.cam(), reach = Math.max(SP.wideN, 20) * 5 + 20;
      S.players.forEach(function(p) {
        if (p.id === S.myId || !p.alive || (!p.samples.length && !exactFresh(p, t)) || ownExact(p, t)) return;
        var st = renderPos(p, t);
        if (!st) return;
        if (cam && (Math.abs(wrapDelta(st.x - cam.x)) > reach || Math.abs(wrapDelta(st.y - cam.y)) > reach)) return;
        inject(buildShipPacket(p, st, Math.round(tick)));
      });
    }
    // (each ship entity's status object, looked up once, not every tick)
    var statusOf = new WeakMap();
    function driveShips(world) {
      if (!Array.isArray(world.ships)) return;
      var statusById = new Map();
      for (var i = 0; i < world.ships.length; i++) {
        var e = world.ships[i], s = statusOf.get(e);
        if (s === undefined) {
          var v = Object.values(e).find(function(o) { return o && o.status && typeof o.status.x === 'number' && o.status.id != null; });
          s = v ? v.status : null;
          statusOf.set(e, s);
        }
        if (s) statusById.set(s.id, s);
      }
      var t = now();
      S.players.forEach(function(p) {
        var s = p.id !== S.myId && p.alive && !ownExact(p, t) && statusById.get(p.id);
        var st = s && renderPos(p, t);
        if (!st) return;
        var sp = Math.hypot(st.vx, st.vy);
        if (p.aim && t < p.aim.until) p.heading = angleLerp(p.heading, p.aim.a, 0.25);
        else if (sp > 0.03) p.heading = angleLerp(p.heading, Math.atan2(st.vy, st.vx), 0.08);
        if (sp > 0.32) p.up = true; else if (sp < 0.18) p.up = false;
        s.x = st.x; s.y = st.y; s.r = p.heading; s.up = !!p.up;
        s.angle = ((Math.round((p.heading * 180) / Math.PI) % 360) + 360) % 360;
      });
    }
    function buildShipPacket(p, st, tick) {
      var v = new DataView(new ArrayBuffer(56)), k = knownFor(p), deg = Math.round((p.heading * 180) / Math.PI);
      v.setUint8(0, 0); v.setUint8(1, p.id);
      v.setUint8(2, (p.alive ? 1 : 0) | (p.up ? 2 : 0) | ((((k && k.lives) || 0) & 7) << 2));
      v.setUint8(3, Math.round(((p.hue || 0) * 256) / 360) & 255);
      v.setUint32(4, 0, true); v.setUint32(8, tick, true);
      v.setUint16(12, ((deg % 360) + 360) % 360, true); v.setUint16(14, p.code & 1023, true);
      [st.x, st.y, st.vx, st.vy, p.heading].forEach(function(f, i) { v.setFloat32(16 + 4 * i, f, true); });
      v.setUint8(41, Math.min(255, p.rank || 0));
      v.setUint16(42, Math.round(estimateShield(p)), true);
      v.setUint16(44, k ? k.generator : 0, true); v.setUint16(46, k ? k.gems : 0, true);
      v.setUint32(48, p.score >>> 0, true); v.setUint32(52, k ? k.levels >>> 0 : 0, true);
      return v.buffer;
    }
    // reconstructed shots and gems out of our bubble (who broke which rock,
    // who killed whom: the server tells the whole map); a reconstruction
    var FX = { laserId: 61000, gemId: 61000 };
    var fxId = function(key) { var v = FX[key]; FX[key] = v >= 65000 ? 61000 : v + 1; return v; };
    function inMyBubble(x, y) { var me = S.players.get(S.myId); return !!(me && me.exact) && Math.hypot(wrapDelta(x - me.exact.x), wrapDelta(y - me.exact.y)) < 110; }
    function laserSpecs(code) { var st = G.shipType(code), L = st && st.t && st.t.lasers; return Array.isArray(L) && L.length ? L : [{ x: 0, y: -2, speed: 150, damage: 5, type: 1, number: 1, spread: 0 }]; }
    function fireAt(p, tx, ty, volleys, gapMs) {
      var t = now(), pos = renderPos(p, t);
      if (!pos) return;
      var dx = wrapDelta(tx - pos.x), dy = wrapDelta(ty - pos.y);
      if (Math.hypot(dx, dy) > 95) return;
      var ang = Math.atan2(dy, dx);
      p.aim = { a: ang, until: t + volleys * gapMs + 400 };
      for (var i = 0; i < volleys; i++) setTimeout(function() { fireVolley(p, ang); }, 60 + i * gapMs);
    }
    function fireVolley(p, ang) {
      var pos = SP.active && p.alive && renderPos(p, now()), tick = G.tick();
      if (!pos || tick == null) return;
      var fx = Math.cos(ang), fy = Math.sin(ang), recs = [];
      laserSpecs(p.code).forEach(function(L) {
        var n = Math.max(1, Math.min(8, L.number || 1)), spread = ((L.spread || 0) * Math.PI) / 180, ox = +L.x || 0, oy = +L.y || 0;
        for (var k = 0; k < n; k++) recs.push([pos.x - fx * oy + fy * ox, pos.y - fy * oy - fx * ox, pos.vx || 0, pos.vy || 0, first(L.speed) || 150, ang + (n > 1 ? (k / (n - 1) - 0.5) * spread : 0), L.type || 1, Math.min(255, first(L.damage) || 5)]);
      });
      var v = new DataView(new ArrayBuffer(8 + 32 * recs.length));
      v.setUint8(0, 100); v.setUint8(1, p.id); v.setUint32(4, Math.round(tick), true);
      recs.forEach(function(r, i) {
        var o = 8 + 32 * i;
        [r[0], r[1], 0, r[2], r[3], r[4]].forEach(function(f, j) { v.setFloat32(o + 4 * j, f, true); });
        v.setUint16(o + 24, fxId('laserId'), true); v.setFloat32(o + 26, r[5], true); v.setUint8(o + 30, r[6]); v.setUint8(o + 31, r[7]);
      });
      inject(v.buffer);
    }
    function dropGems(x, y, count, points, eaterId, eatAfterMs) {
      var tick = G.tick();
      if (tick == null) return;
      var n = Math.max(1, Math.min(8, count)), v = new DataView(new ArrayBuffer(5 + 19 * n)), ids = [];
      v.setUint8(0, 120); v.setUint32(1, Math.round(tick), true);
      for (var i = 0; i < n; i++) {
        var o = 5 + 19 * i, a = Math.random() * 2 * Math.PI, r = 2 + Math.random() * 4, id = fxId('gemId');
        ids.push(id);
        v.setUint8(o, Math.max(1, Math.min(255, Math.round(points)))); v.setUint16(o + 1, id, true);
        [x, y, Math.cos(a) * r, Math.sin(a) * r].forEach(function(f, j) { v.setFloat32(o + 3 + 4 * j, f, true); });
      }
      inject(v.buffer);
      if (eaterId == null) return;
      ids.forEach(function(id, i) {
        setTimeout(function() {
          if (!SP.active) return;
          var w = new DataView(new ArrayBuffer(4));
          w.setUint8(0, 121); w.setUint8(1, eaterId); w.setUint16(2, id, true);
          inject(w.buffer);
        }, eatAfterMs + i * 110);
      });
    }
    function fxRockDestroyed(r, shooterId) {
      if (!SP.active || inMyBubble(r.x, r.y)) return;
      var sh = S.players.get(shooterId), ok = sh && sh.alive && !exactFresh(sh, now());
      if (ok) fireAt(sh, r.x, r.y, 2, 170);
      dropGems(r.x, r.y, 2 + Math.round(r.size / 3), Math.max(1, Math.round(r.size)), ok ? sh.id : null, 900);
    }
    function fxKill(victim, pos, killerId) {
      if (!SP.active || inMyBubble(pos.x, pos.y)) return;
      var k = S.players.get(killerId), ok = k && k.alive && k.id !== victim.id && !exactFresh(k, now());
      if (ok) fireAt(k, pos.x, pos.y, 3, 160);
      var level = Math.floor(victim.code / 100) || 1, gems = (victim.known && victim.known.gems) || level * level * 6;
      var n = Math.max(2, Math.min(8, Math.round(gems / 15)));
      dropGems(pos.x, pos.y, n, Math.max(1, gems / n), ok ? k.id : null, 1300);
    }

    // ── on / off
    function toggleSpectator() { if (SP.loading) return; if (SP.active) exitSpectator(); else enterSpectator(); }
    function enterSpectator() {
      if (!S.welcome) return toast('Start a game first');
      G.lastTry = 0;
      if (!installHooks() || !G.world) return notReady('world');
      if (!installSceneHooks()) return notReady('scene');
      releaseHeldInput();
      var cam = G.cam();
      SP.x = cam ? cam.x : 0; SP.y = cam ? cam.y : 0; SP.z = BASE_Z; SP.zTarget = BASE_Z; SP.follow = null; SP.active = true;
      if (G.cursor) G.cursor.visible = false;
      document.body.classList.add('syn-spec-on');
      listDirty = true;
      S.players.forEach(function(p) { p.askedName = 0; });
      if (SP.loaded && SP.rocksInst === rockRenderer()) ui.show(); else runLoading();
      paintHud();
    }
    function notReady(what) { toast('Game not ready yet (' + what + ' not found) — try again in a moment'); }
    // the game's own 20×20 rock window back (the big one cost frames after
    // leaving: the game walks every rock of it each frame)
    function shrinkRocks() {
      var o = SP.rocksOrig;
      if (!o || SP.rocksInst !== o.inst) return;
      try {
        // (dropped in one go: removing 10 000 children one by one is quadratic)
        o.group.children.length = 0;
        o.children.forEach(function(m) { o.group.add(m); });
        o.inst.number = o.number;
      } catch (e) {}
      SP.rocksOrig = null; SP.rocksInst = null; SP.rocksN = 0; SP.loaded = false;
    }
    function exitSpectator() {
      SP.active = false; SP.drag = null; SP.follow = null;
      shrinkRocks();
      document.body.classList.remove('syn-spec-on');
      if (G.cursor) G.cursor.visible = true;
      try { if (G.world && G.world.initCamera) G.world.initCamera(1); } catch (e) {}
      ui.hide();
      paintHud();
    }
    function paintHud() {
      var r = document.getElementById('aegis-hud-spec-row');
      if (r) r.classList.toggle('on', SP.active);
    }
    function runLoading() {
      SP.loading = true;
      var L = ui.loading;
      L.start();
      var steps = [
        function* () { yield 0.5; L.detail(0, 'seed ' + S.seed + ' · ' + (S.modeId || '?') + ' · ' + S.mapSize + '×' + S.mapSize + ' cells (' + S.world + ' units)'); },
        function* () {
          S.field = S.field || buildField();
          var inst = rockRenderer();
          if (!inst) throw new Error('rock renderer not found');
          var N = Math.max(20, Math.min(100, Math.ceil(S.mapSize / 10) * 10));
          if (SP.rocksInst !== inst || SP.rocksN < N) yield* growRocksJob(inst, N);
          var dead = S.field ? S.field.filter(function(r) { return rockScale(r, serverTick()) === 0; }).length : 0;
          L.detail(1, (S.field ? S.field.length : '?') + ' rocks · ' + dead + ' destroyed · window ' + SP.rocksN + '×' + SP.rocksN);
        },
        function* () {
          var t0 = now();
          while (now() - t0 < 3000) {
            var all = Array.from(S.players.values());
            var named = all.filter(function(p) { return p.name; }).length, ready = all.filter(function(p) { return p.samples.length >= 2; }).length;
            L.detail(2, all.length + ' players · ' + named + ' names · ' + ready + ' with position');
            if (all.length && named === all.length && ready >= all.filter(function(p) { return p.alive; }).length) break;
            yield Math.min(0.99, (now() - t0) / 3000);
          }
        },
        function* () {
          SP.lastSynth = 0; synthShips();
          for (var t0 = now(); now() - t0 < 400;) yield (now() - t0) / 400;
          L.detail(3, 'ships in place · name, shield and gems in the list');
        }
      ];
      var si = 0, it = null;
      (function frame() {
        if (!SP.active) { SP.loading = false; L.hide(); return; }
        try {
          for (var t0 = now(); now() - t0 < 12;) {
            if (!it) { L.step(si); it = steps[si](); }
            var r = it.next();
            if (!r.done) { L.progress(si, r.value); continue; }
            L.done(si); it = null;
            if (++si >= steps.length) {
              SP.loaded = true; SP.loading = false;
              setTimeout(function() { L.hide(); if (SP.active) ui.show(); }, 350);
              return;
            }
          }
        } catch (e) {
          console.error('[Syndicate spectator] loading failed', e);
          L.error(si, String(e.message || e));
          SP.loading = false;
          setTimeout(function() { L.hide(); exitSpectator(); }, 2500);
          return;
        }
        requestAnimationFrame(frame);
      })();
    }

    // ── input: while on, nothing reaches our own ship
    var BLOCK = ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'contextmenu', 'wheel', 'mousewheel', 'DOMMouseScroll', 'touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointerup', 'pointermove'];
    // (Studio: only its wide view is used; spectator mode has no key, ] is all mods off)
    var specKey = function() { return null; };
    function onAnyInput(e) {
      if (e.__synspec) return;
      if (e.type === 'keydown') SP.keysDown.add(e.keyCode);
      if (e.type === 'keyup') SP.keysDown.delete(e.keyCode);
      var a = document.activeElement;
      var typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
      if (e.type === 'keydown' && !typing && !e.ctrlKey && !e.altKey && !e.metaKey && (e.key === specKey() || (e.key === '[' && (SP.active || testOn)))) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.key === specKey()) toggleSpectator(); else testOn = !testOn;
        return;
      }
      if (!SP.active) return;
      if (e.target && e.target.closest && e.target.closest('.syn-spec-ui, #aegis, #aegis-hud, #aegis-bots-win')) return;
      // Our ship dead: the game's respawn screen needs its clicks and keys
      // (they were all swallowed and the Respawn button did nothing).
      var me = S.players.get(S.myId);
      // (our own status says it first: the radar can still list us as alive)
      if (me && (!me.alive || (me.exact && !me.exact.alive && now() - me.exact.at < 3000))) { if (e.type === 'mousemove') { SP.mouseX = e.clientX; SP.mouseY = e.clientY; } return; }
      // Only what is aimed at the game itself is ours: the game's own
      // buttons and panels (respawn, menus, chat) keep working.
      if (e.type.indexOf('key') !== 0 && e.type !== 'mousemove' && e.type !== 'mouseup' && e.type !== 'wheel' && e.target && e.target.tagName && e.target.tagName !== 'CANVAS' && e.target !== document.body && e.target !== document.documentElement) return;
      e.stopImmediatePropagation();
      if (e.type.indexOf('key') === 0) {
        if (e.type === 'keydown' && e.key === 'Escape') SP.follow = null;
        if (e.type === 'keydown' && e.key && e.key.toLowerCase() === 'l') toggleLive();
        if (e.type === 'keydown' && e.key === '[') testOn = !testOn;
        if (!/^F\d+$/.test(e.key)) e.preventDefault();
        return;
      }
      if (e.type === 'mousemove') {
        SP.mouseX = e.clientX; SP.mouseY = e.clientY;
        if (SP.drag) { var upp = unitsPerPixel(); SP.x = wrapPos(SP.drag.x - (e.clientX - SP.drag.mx) * upp); SP.y = wrapPos(SP.drag.y + (e.clientY - SP.drag.my) * upp); }
      } else if (e.type === 'mousedown') {
        e.preventDefault();
        if (e.button === 2) { SP.follow = null; SP.drag = { mx: e.clientX, my: e.clientY, x: SP.x, y: SP.y }; }
        else if (e.button === 0) { var id = shipUnderMouse(e.clientX, e.clientY); if (id != null) followPlayer(id); }
      } else if (e.type === 'mouseup') {
        if (e.button === 2) SP.drag = null;
      } else if (e.type === 'wheel') {
        e.preventDefault();
        if (SP.follow != null) SP.userZoomed = true;
        SP.zTarget = Math.max(25, Math.min(maxZ(), SP.zTarget * Math.pow(1.0015, e.deltaY)));
      } else if (e.type === 'contextmenu' || e.type === 'mousewheel' || e.type === 'DOMMouseScroll') {
        e.preventDefault();
      }
    }
    BLOCK.forEach(function(type) { window.addEventListener(type, onAnyInput, { capture: true, passive: false }); });
    function toggleLive() {
      S.live = !S.live;
      try { localStorage.setItem('syn_spec_live', S.live ? '1' : '0'); } catch (e) {}
      S.players.forEach(function(p) { p.lv = p.sm = p.spr = null; });
      toast(S.live ? 'Movement: LIVE (predicted, no delay)' : 'Movement: SMOOTH (1.25 s behind, fluid)');
    }
    function releaseHeldInput() {
      SP.keysDown.forEach(function(code) {
        var ev = new KeyboardEvent('keyup', { bubbles: true, cancelable: true });
        Object.defineProperty(ev, 'keyCode', { get: function() { return code; } });
        Object.defineProperty(ev, 'which', { get: function() { return code; } });
        ev.__synspec = true;
        document.dispatchEvent(ev);
      });
      SP.keysDown.clear();
      [0, 2].forEach(function(button) {
        var ev = new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: button, clientX: SP.mouseX, clientY: SP.mouseY });
        ev.__synspec = true;
        document.dispatchEvent(ev);
      });
    }
    function worldToScreen(x, y) { var upp = unitsPerPixel(); return { sx: innerWidth / 2 + wrapDelta(x - SP.x) / upp, sy: innerHeight / 2 - wrapDelta(y - SP.y) / upp }; }
    function shipUnderMouse(mx, my) {
      var best = null, bd = 40, t = now();
      S.players.forEach(function(p) {
        var pos = p.alive && renderPos(p, t);
        if (!pos) return;
        var s = worldToScreen(pos.x, pos.y), d = Math.hypot(s.sx - mx, s.sy - my);
        if (d < bd) { bd = d; best = p.id; }
      });
      return best;
    }
    function followPlayer(id) { var p = S.players.get(id); if (p) { SP.follow = id; SP.userZoomed = false; SP.zTarget = Math.min(maxZ(), povZ(p.code)); listDirty = true; } }
    function cameraFrame() {
      var t = now(), dt = Math.min(0.1, Math.max(0, (t - (SP.lastFrame || t)) / 1000));
      SP.lastFrame = t;
      var ease = function(tau) { return 1 - Math.exp(-dt / tau); };
      var p = SP.follow != null && S.players.get(SP.follow), pos = p && p.alive && renderPos(p, t);
      if (pos) {
        if (SP.lookId !== p.id) { SP.lookId = p.id; SP.lvx = pos.vx || 0; SP.lvy = pos.vy || 0; }
        SP.lvx += ((pos.vx || 0) - SP.lvx) * ease(0.4); SP.lvy += ((pos.vy || 0) - SP.lvy) * ease(0.4);
        SP.x = wrapPos(SP.x + wrapDelta(pos.x + 30 * SP.lvx - SP.x) * ease(0.13));
        SP.y = wrapPos(SP.y + wrapDelta(pos.y + 30 * SP.lvy - SP.y) * ease(0.13));
        if (!SP.userZoomed) SP.zTarget = Math.min(maxZ(), povZ(p.code));
      }
      SP.z += (SP.zTarget - SP.z) * ease(0.1);
    }

    // ── UI (Syndicate look)
    var CSS = [
      '.syn-spec-ui{font-family:Rajdhani,"Segoe UI",sans-serif;color:#e2e2e2;user-select:none;-webkit-font-smoothing:antialiased}',
      'body.syn-spec-on canvas{cursor:none!important}',
      '#syn-spec-list{position:fixed;left:0;top:50%;transform:translateY(-50%);z-index:100000;width:286px;max-height:80vh;overflow-y:auto;scrollbar-width:none;padding:1px;display:none;background:#474551;clip-path:polygon(0 0,calc(100% - 12px) 0,100% 12px,100% 100%,0 100%)}',
      '#syn-spec-list::-webkit-scrollbar{display:none}',
      '#syn-spec-list .in{background:rgba(18,20,20,.94);padding:6px 0 8px;clip-path:polygon(0 0,calc(100% - 12px) 0,100% 12px,100% 100%,0 100%)}',
      '#syn-spec-list .ttl{display:flex;justify-content:space-between;align-items:center;padding:6px 12px 8px;font-size:11px;font-weight:700;letter-spacing:.22em;color:#c6c1ff;border-bottom:1px solid rgba(198,193,255,.18);margin-bottom:4px}',
      '#syn-spec-list .ttl b{font-family:"JetBrains Mono",monospace;font-weight:500;letter-spacing:.06em;color:#928f9c}',
      '#syn-spec-list .hdr{font-size:10px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;padding:7px 12px 3px}',
      '#syn-spec-list .row{display:grid;grid-template-columns:26px 1fr auto;gap:8px;align-items:center;padding:4px 12px;cursor:pointer;font-size:13px;line-height:1.15;border-left:2px solid transparent}',
      '#syn-spec-list .row:hover{background:rgba(198,193,255,.07)}',
      '#syn-spec-list .row.sel{background:rgba(198,193,255,.14);border-left-color:#c6c1ff}',
      '#syn-spec-list .row.dead{opacity:.38}',
      '#syn-spec-list img{width:24px;height:24px;object-fit:contain}',
      '#syn-spec-list .nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}',
      '#syn-spec-list .sc{font-family:"JetBrains Mono",monospace;font-size:11px;text-align:right;color:#c8c4d3}',
      '#syn-spec-list .pg{font-size:9px;color:#928f9c}',
      '#syn-spec-list .bars{display:grid;gap:2px;margin-top:3px}',
      '#syn-spec-list .bar{height:3px;background:rgba(255,255,255,.08);overflow:hidden}',
      '#syn-spec-list .bar i{display:block;height:100%;transition:width .25s linear}',
      '#syn-spec-list .bar.sh i{background:linear-gradient(90deg,#7b74e6,#c6c1ff)}',
      '#syn-spec-list .bar.gm i{background:linear-gradient(90deg,#c25b8b,#ffb4d6)}',
      '#syn-spec-list .bar.unk{background:repeating-linear-gradient(90deg,rgba(255,180,214,.22) 0 4px,transparent 4px 8px)}',
      '#syn-spec-list .row.est .bar i{opacity:.55}',
      '#syn-spec-bar{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:100000;display:none;pointer-events:none;background:#474551;padding:1px;clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)}',
      '#syn-spec-bar .in{background:rgba(18,20,20,.92);padding:5px 14px;font-size:12px;letter-spacing:.06em;color:#c8c4d3;white-space:nowrap;clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)}',
      '#syn-spec-bar b{color:#c6c1ff;letter-spacing:.2em;margin-right:6px}',
      '#syn-spec-bar kbd{font-family:"JetBrains Mono",monospace;font-size:10px;color:#121414;background:#c6c1ff;padding:0 4px;margin:0 3px}',
      '#syn-spec-load{position:fixed;inset:0;z-index:100001;display:none;align-items:center;justify-content:center;background:radial-gradient(ellipse at center,rgba(30,28,52,.94),rgba(8,9,10,.97))}',
      '#syn-spec-load .box{width:min(460px,90vw)}',
      '#syn-spec-load h1{font-size:22px;letter-spacing:.32em;text-align:center;margin:0 0 6px;font-weight:700;color:#c6c1ff}',
      '#syn-spec-load h2{font-size:10px;letter-spacing:.3em;text-align:center;margin:0 0 22px;font-weight:600;color:#928f9c}',
      '#syn-spec-load .st{margin:12px 0}',
      '#syn-spec-load .st.wait{opacity:.32}',
      '#syn-spec-load .st.err .t{color:#ffb4ab}',
      '#syn-spec-load .t{display:flex;justify-content:space-between;font-size:14px;font-weight:600;letter-spacing:.06em}',
      '#syn-spec-load .d{font-family:"JetBrains Mono",monospace;font-size:10px;color:#928f9c;min-height:14px;margin-top:3px}',
      '#syn-spec-load .p{height:3px;background:rgba(255,255,255,.08);margin-top:5px}',
      '#syn-spec-load .p i{display:block;height:100%;width:0;background:linear-gradient(90deg,#7b74e6,#c6c1ff)}',
      '#syn-spec-toast{position:fixed;top:40%;left:50%;transform:translate(-50%,-50%);z-index:100002;display:none;pointer-events:none;background:#474551;padding:1px;clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)}',
      '#syn-spec-toast .in{background:rgba(18,20,20,.95);padding:10px 18px;font-size:13px;letter-spacing:.05em;clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)}'
    ].join('\n');
    function el(tag, attrs, parent) {
      if (!document.getElementById('syn-spec-css')) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'syn-spec-css', textContent: CSS }));
      var e = Object.assign(document.createElement(tag), attrs || {});
      if (parent) parent.appendChild(e);
      return e;
    }
    var esc = function(s) { return String(s).replace(/[&<>"']/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var myPing = function() { var g = G.game(); return g && g.ping != null ? g.ping : '?'; };
    var hsl = function(h, l) { return 'hsl(' + (h || 0) + ',75%,' + l + '%)'; };
    function toast(msg) {
      var t = document.getElementById('syn-spec-toast');
      if (!t) { t = el('div', { id: 'syn-spec-toast', className: 'syn-spec-ui' }, document.body); el('div', { className: 'in' }, t); }
      t.firstChild.textContent = msg;
      t.style.display = 'block';
      clearTimeout(toast.timer);
      toast.timer = setTimeout(function() { t.style.display = 'none'; }, 1800);
    }
    var icons = new Map();
    function shipIcon(code) {
      if (!icons.has(code)) {
        G.IconClass = G.IconClass || findClass(function(c) { return typeof c.getShipIcon === 'function'; });
        var canvas = null;
        try { canvas = G.IconClass && G.IconClass.getShipIcon(code); } catch (e) {}
        if (!canvas) return null;
        icons.set(code, { canvas: canvas, url: canvas.toDataURL ? canvas.toDataURL() : '' });
      }
      return icons.get(code);
    }
    var listDirty = true;
    var ui = {
      list: null, inner: null, bar: null, lastBuild: 0, lastHtml: '',
      show: function() {
        if (!this.list) {
          this.list = el('div', { id: 'syn-spec-list', className: 'syn-spec-ui' }, document.body);
          this.inner = el('div', { className: 'in' }, this.list);
          this.bar = el('div', { id: 'syn-spec-bar', className: 'syn-spec-ui' }, document.body);
          el('div', { className: 'in' }, this.bar);
          var self = this;
          ['mousedown', 'mouseup', 'click', 'wheel', 'contextmenu'].forEach(function(type) { self.list.addEventListener(type, function(e) { e.stopPropagation(); }); });
          // (mousedown: a click is lost when its row is rebuilt under it)
          this.list.addEventListener('mousedown', function(e) {
            var row = e.button === 0 && e.target.closest('.row');
            if (row) { followPlayer(+row.dataset.id); self.lastBuild = 0; }
          });
        }
        this.list.style.display = this.bar.style.display = 'block';
        this.lastHtml = ''; this.lastBuild = 0;
      },
      hide: function() { if (this.list) this.list.style.display = this.bar.style.display = 'none'; },
      update: function() {
        var t = now();
        if (!SP.active || !this.list || this.list.style.display === 'none' || t - this.lastBuild < 250) return;
        this.lastBuild = t;
        // (beside the Syndicate HUD panel while it is open, not under it)
        var hp = document.getElementById('aegis-hud');
        var left = hp && hp.style.display !== 'none' && hp.offsetWidth ? Math.round(hp.getBoundingClientRect().right + 8) + 'px' : '0px';
        if (this.list.style.left !== left) this.list.style.left = left;
        var key = specKey();
        var barHtml = '<b>SPECTATOR</b><kbd>' + esc(key) + '</kbd> exit · <kbd>SCROLL</kbd> zoom · <kbd>R-DRAG</kbd> move · <kbd>CLICK</kbd> follow · <kbd>ESC</kbd> unfollow · <kbd>[</kbd> map · <kbd>L</kbd> ' + (S.live ? 'live' : 'smooth') + ' · ' + myPing() + ' ms';
        if (this.bar.firstChild.innerHTML !== barHtml) this.bar.firstChild.innerHTML = barHtml;
        var groups = new Map();
        S.players.forEach(function(p) {
          var k = S.teams.length && p.team != null ? p.team : -1;
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(p);
        });
        var html = ['<div class="ttl">ALL PLAYERS<b>' + S.players.size + '</b></div>'], self = this;
        Array.from(groups.keys()).sort(function(a, b) { return a - b; }).forEach(function(k) {
          var list = groups.get(k).sort(function(a, b) { return b.score - a.score; }), team = S.teams[k];
          var title = team ? team.faction : S.survival || S.modeId === 'survival' ? 'Survival' : 'Players';
          html.push('<div class="hdr" style="color:' + (team ? hsl(team.hue, 72) : '#928f9c') + '">' + esc(title + ' · ' + list.length) + '</div>');
          list.forEach(function(p) { html.push(self.row(p, t)); });
        });
        var out = html.join('');
        if (out !== this.lastHtml) { this.inner.innerHTML = out; this.lastHtml = out; }
      },
      row: function(p, t) {
        var exact = exactFresh(p, t), k = knownFor(p), st = G.shipType(p.code), me = p.id === S.myId;
        var shield = exact ? p.exact.shield : Math.round(estimateShield(p));
        var shieldMax = shieldCapacity(st, exact ? p.exact.levels : k ? k.levels : 0, shield);
        var gems = exact ? p.exact.gems : k ? k.gems : null, gemsMax = gemsCapacity(st, p.code);
        var age = k && !exact ? Math.round((Date.now() - k.at) / 1000) : 0;
        var pct = function(a, b) { return Math.max(0, Math.min(100, (100 * a) / Math.max(1, b))).toFixed(0); };
        var tip = (st && st.t ? st.t.name : p.code) + ' · shield ' + shield + '/' + Math.round(shieldMax) + ' · gems ' + (gems == null ? '?' : gems) + '/' + gemsMax + (exact ? ' · live' : age ? ' · last seen ' + age + 's ago' : ' · estimated');
        var icon = shipIcon(p.code);
        return '<div class="row' + (p.alive ? '' : ' dead') + (SP.follow === p.id ? ' sel' : '') + (exact ? '' : ' est') + '" data-id="' + p.id + '" title="' + esc(tip) + '">' +
          '<img src="' + (icon ? icon.url : '') + '">' +
          '<div><div class="nm" style="color:' + hsl(p.hue, 74) + '">' + esc(p.name || '#' + p.id) + (me ? ' (you)' : '') + '</div>' +
          '<div class="bars"><div class="bar sh"><i style="width:' + pct(shield, shieldMax) + '%"></i></div>' +
          '<div class="bar gm' + (gems == null ? ' unk' : '') + '"><i style="width:' + (gems == null ? 0 : pct(gems, gemsMax)) + '%"></i></div></div></div>' +
          '<div class="sc">' + p.score + (me ? '<div class="pg">' + myPing() + ' ms</div>' : '') + '</div></div>';
      },
      loading: {
        root: null, rows: [],
        start: function() {
          if (!this.root) {
            this.root = el('div', { id: 'syn-spec-load', className: 'syn-spec-ui' }, document.body);
            var box = el('div', { className: 'box' }, this.root);
            el('h1', { textContent: 'SPECTATOR MODE' }, box);
            el('h2', { textContent: '[≜] SYNDICATE' }, box);
            this.rows = ['01 · FIND MAP', '02 · GENERATE MAP', '03 · FIND PLAYERS', '04 · PLACE PLAYERS'].map(function(name) {
              var r = el('div', {}, box), t = el('div', { className: 't' }, r);
              el('span', { textContent: name }, t);
              return { r: r, s: el('span', {}, t), d: el('div', { className: 'd' }, r), i: el('i', null, el('div', { className: 'p' }, r)) };
            });
          }
          this.rows.forEach(function(row) { row.r.className = 'st wait'; row.s.textContent = row.d.textContent = ''; row.i.style.width = '0'; });
          this.root.style.display = 'flex';
        },
        step: function(i) { this.rows[i].r.className = 'st'; this.rows[i].s.textContent = '…'; },
        progress: function(i, k) { this.rows[i].i.style.width = Math.round(100 * Math.max(0, Math.min(1, k))) + '%'; },
        detail: function(i, txt) { this.rows[i].d.textContent = txt; },
        done: function(i) { this.rows[i].i.style.width = '100%'; this.rows[i].s.textContent = '✓'; },
        error: function(i, msg) { this.rows[i].r.className = 'st err'; this.rows[i].s.textContent = '✗'; this.rows[i].d.textContent = msg; },
        hide: function() { if (this.root) this.root.style.display = 'none'; }
      }
    };

    // ── overlay canvas: crosshair, far-out labels, map overview
    var testOn = false, canvas = null, ctx = null;
    function label(txt, x, y, color, size, align) {
      ctx.font = '600 ' + (size || 12) + 'px Rajdhani, Arial, sans-serif'; ctx.textAlign = align || 'left';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.fillStyle = color;
      ctx.strokeText(txt, x, y); ctx.fillText(txt, x, y);
      ctx.lineWidth = 1; ctx.textAlign = 'left';
    }
    function dot(x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
    function drawOverlay() {
      if (!testOn && !SP.active) { if (canvas && canvas.style.display !== 'none') canvas.style.display = 'none'; return; }
      if (!canvas) {
        canvas = el('canvas', { id: 'syn-spec-overlay' }, document.body);
        Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', zIndex: 99999, pointerEvents: 'none' });
        ctx = canvas.getContext('2d');
      }
      canvas.style.display = 'block';
      var dpr = window.devicePixelRatio || 1, W = innerWidth, H = innerHeight;
      if (canvas.width !== W * dpr || canvas.height !== H * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (SP.active && !SP.loading) drawSpectatorOverlay(W, H);
      if (testOn) drawTestMap(W, H);
    }
    function drawSpectatorOverlay(W, H) {
      var t = now();
      if (SP.z > 180) {
        ctx.globalAlpha = Math.min(1, (SP.z - 180) / 120);
        S.players.forEach(function(p) {
          var pos = p.alive && renderPos(p, t);
          if (!pos) return;
          var s = worldToScreen(pos.x, pos.y);
          if (s.sx < -50 || s.sy < -50 || s.sx > W + 50 || s.sy > H + 50) return;
          dot(s.sx, s.sy, 3, hsl(p.hue, 65));
          label((p.name || '#' + p.id) + '  ' + p.score, s.sx, s.sy - 8, hsl(p.hue, 80), 12, 'center');
        });
        ctx.globalAlpha = 1;
      }
      var f = SP.follow != null && S.players.get(SP.follow);
      if (f) label('◉ FOLLOWING · ' + (f.name || '#' + f.id), W / 2, H - 70, '#c6c1ff', 15, 'center');
      // crosshair
      var mx = SP.mouseX, my = SP.mouseY;
      ctx.strokeStyle = '#c6c1ff'; ctx.lineWidth = 1.5; ctx.shadowBlur = 4; ctx.shadowColor = '#000';
      ctx.beginPath(); ctx.arc(mx, my, 9, 0, Math.PI * 2);
      ctx.moveTo(mx - 15, my); ctx.lineTo(mx - 5, my); ctx.moveTo(mx + 5, my); ctx.lineTo(mx + 15, my);
      ctx.moveTo(mx, my - 15); ctx.lineTo(mx, my - 5); ctx.moveTo(mx, my + 5); ctx.lineTo(mx, my + 15);
      ctx.stroke();
      ctx.shadowBlur = 0; ctx.lineWidth = 1;
    }
    function drawTestMap(W, H) {
      if (!S.world) return label('Waiting for a game…', 20, 30, '#e2e2e2', 16);
      S.field = S.field || buildField();
      // (below the spectator bar, right of the player list, and clear of the
      // game's scoreboard and radar on the right; it used to run under all three)
      var listOn = SP.active && ui.list && ui.list.style.display !== 'none';
      var ox = listOn ? (parseInt(ui.list.style.left, 10) || 0) + 300 : 20, oy = SP.active ? 56 : 20;
      var size = Math.max(240, Math.min(W - ox - 340 - 290, H - oy - 20)), sc = size / S.world;
      var half = S.world / 2, wrapW = function(v) { return ((v + half) % S.world + S.world) % S.world - half; };
      var px = function(x) { return ox + (wrapW(x) / S.world + 0.5) * size; }, py = function(y) { return oy + (0.5 - wrapW(y) / S.world) * size; };
      ctx.fillStyle = 'rgba(12,15,15,.9)'; ctx.fillRect(ox, oy, size, size);
      ctx.strokeStyle = 'rgba(198,193,255,.35)'; ctx.strokeRect(ox, oy, size, size);
      ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, size, size); ctx.clip();
      var tick = serverTick(), dead = 0;
      if (!S.field) label('Rock generator not found', ox + 10, oy + 20, '#ffb4ab', 13);
      (S.field || []).forEach(function(r) {
        var k = rockScale(r, tick);
        if (k <= 0) dead++;
        else dot(px(r.x), py(r.y), Math.max(0.8, r.size * sc * k), k < 1 ? 'rgba(155,231,176,.9)' : 'rgba(146,143,156,.7)');
      });
      var t = now();
      S.effects = S.effects.filter(function(e) { return t - e.t < 1500; });
      ctx.lineWidth = 2;
      S.effects.forEach(function(e) {
        var a = 1 - (t - e.t) / 1500;
        ctx.strokeStyle = (e.kind === 'kill' ? 'rgba(255,180,171,' : 'rgba(198,193,255,') + a + ')';
        ctx.beginPath(); ctx.arc(px(e.x), py(e.y), (e.kind === 'kill' ? 18 : 8) * (1.2 - a), 0, Math.PI * 2); ctx.stroke();
      });
      ctx.lineWidth = 1;
      if (SP.active) { var hw = (SP.z * TAN * W) / H, hh = SP.z * TAN; ctx.strokeStyle = 'rgba(198,193,255,.85)'; ctx.strokeRect(px(SP.x - hw), py(SP.y + hh), 2 * hw * sc, 2 * hh * sc); }
      var list = Array.from(S.players.values()).sort(function(a, b) { return b.score - a.score; });
      list.forEach(function(p) {
        var pos = p.alive && renderPos(p, t);
        if (!pos) return;
        var x = px(pos.x), y = py(pos.y);
        dot(x, y, p.id === S.myId ? 6 : 4, hsl(p.hue, 65));
        if (pos.exact) { ctx.strokeStyle = '#e2e2e2'; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.stroke(); }
        label(p.name || '#' + p.id, x + 7, y - 6, hsl(p.hue, 80), 12);
      });
      ctx.restore();
      var lx = ox + size + 16, ly = oy + 18;
      label(String(S.welcome.name || '') + '  ·  mode: ' + S.modeId + (S.survival ? ' (survival)' : ''), lx, ly, '#c6c1ff', 14);
      label('seed ' + S.seed + ' · map ' + S.mapSize + '×' + S.mapSize + ' cells · ' + S.world + ' units', lx, (ly += 16), '#928f9c', 12);
      label('rocks: ' + (S.field ? S.field.length : '?') + ' · destroyed: ' + dead + ' · tick ' + (tick ? Math.round(tick) : '?'), lx, (ly += 16), '#928f9c', 12);
      ly += 10;
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (ly > oy + size - 10) break;
        var icon = shipIcon(p.code);
        if (icon) try { ctx.drawImage(icon.canvas, lx, ly + 2, 18, 18); } catch (e) {}
        var txt = (p.name || '#' + p.id) + '  ' + p.score;
        if (p.known) txt += '  shield ' + p.known.shield + ' · gems ' + p.known.gems + (exactFresh(p, t) ? '' : ' (' + Math.round((Date.now() - p.known.at) / 1000) + 's old)');
        label(txt, lx + 24, ly + 15, p.alive ? hsl(p.hue, 75) : '#777', 12);
        ly += 21;
      }
    }

    window.__synSpectator = {
      toggle: toggleSpectator, isOn: function() { return SP.active; }, map: function() { testOn = !testOn; }, _G: G,
      status: function() {
        return { hooked: G.hooked, world: !!G.world, camFn: G.camFn, camKey: G.camKey, scene: !!G.scene, renderFn: G.renderFn,
          sceneCamKey: G.sceneCamKey, rocksN: SP.rocksN, tick: G.tick(), serverTick: serverTick(), players: S.players.size, active: SP.active, z: SP.z, wide: SP.wide, wideN: SP.wideN, myId: S.myId, me: (function() { var m = S.players.get(S.myId); return m ? { alive: m.alive, exact: !!(m.exact && m.exact.alive) } : null; })() };
      }
    };
    // ── wide view: zoomed out with FOV Zoom, the rock window grows to fit
    // and far ships are placed like in spectator mode
    SP.wide = false; SP.wideN = 0; SP.growing = false;
    function wideFrame() {
      var f = window.__synFovFactor ? window.__synFovFactor() : 1;
      var want = !SP.active && !SP.loading && !!S.welcome && featOn('wide') && !window.__synWideBlock && f > 1.25 && G.hooked && !!G.world;
      if (want && !SP.wide) { SP.wide = true; SP.lastSynth = 0; }
      if (!want && SP.wide) { SP.wide = false; if (!SP.active) shrinkRocks(); SP.wideN = 0; return; }
      if (!SP.wide || SP.growing) return;
      if (!installSceneHooks()) return;
      // (the game's window is 20×20 cells around the camera: enough for the
      // zoom-out, in steps of 10, at most 60)
      var N = Math.min(60, Math.max(20, Math.ceil((20 * f + 4) / 10) * 10));
      if (N <= SP.rocksN || N === SP.wideN) return;
      var inst = rockRenderer();
      if (!inst) return;
      SP.growing = true; SP.wideN = N;
      var job = growRocksJob(inst, N);
      (function step() {
        try {
          for (var t0 = now(); now() - t0 < 6;) { if (job.next().done) { SP.growing = false; return; } }
        } catch (e) { SP.growing = false; return; }
        requestAnimationFrame(step);
      })();
    }
    // ── what our bots see (app only): exact positions far beyond our own view
    var lastFeed = 0, feedBusy = false;
    function botFeed() {
      if (!(SP.active || SP.wide) || feedBusy || now() - lastFeed < 100) return;
      if (typeof isApp !== 'function' || !isApp()) return;
      lastFeed = now(); feedBusy = true;
      try {
        window.__TAURI__.core.invoke('bot_seen_ships', { maxAge: 0.5 }).then(function(list) {
          feedBusy = false;
          var t = now();
          (list || []).forEach(function(sh) {
            if (sh.id === S.myId) return;
            var p = player(sh.id);
            if (p.exact && !p.exact.bot && t - p.exact.at < EXACT_MS) return;
            var at = t - (sh.age || 0) * 1000;
            if (p.exact && p.exact.bot && p.exact.at >= at) return;
            var lv = p.known ? p.known.levels : 0;
            p.exact = { at: at, tick: 0, x: sh.x, y: sh.y, vx: sh.vx, vy: sh.vy, r: sh.r, alive: sh.alive, lives: 0, type: sh.code,
              shield: sh.shield, generator: sh.gen, gems: sh.crystals, score: sh.score, levels: lv, bot: true };
            p.code = sh.code; p.alive = sh.alive; p.heading = sh.r; p.wasExact = true; p.blend = null; p.up = sh.up;
            p.known = { shield: sh.shield, gems: sh.crystals, generator: sh.gen, levels: lv, lives: 0, code: sh.code, at: Date.now() };
          });
        }, function() { feedBusy = false; });
      } catch (e) { feedBusy = false; }
    }
    // main loop: next to nothing while off (a hook attempt at most once a second)
    var loopErrs = {};
    (function loop() {
      try {
        if (document.body && (S.welcome || SP.active)) {
          if (installHooks() && G.world) installSceneHooks();
          if (SP.active) { cameraFrame(); ui.update(); }
          wideFrame();
          botFeed();
          drawOverlay();
        }
      } catch (e) {
        // (once per kind of error: logging every frame costs frames itself)
        var k = String(e && e.message);
        if (!loopErrs[k]) { loopErrs[k] = 1; console.error('[Syndicate spectator]', e); }
        if (window.__synNoteError) window.__synNoteError('[spectator] ' + k, 'syndicate');
      }
      requestAnimationFrame(loop);
    })();
  })();

  function start() {
    // Remove stars: the star layer is the Points with a "startype"
    // attribute (the perf core tells them from sparks the same way)
    (function removeStars() {
      var CORE = window.__perfCore, STARS = [];
      if (!CORE || !CORE.onRender) return;
      CORE.onRender(function(scene, cam, I) {
        if (!I || !scene) return;
        if (I.starAt !== I.at) {
          I.starAt = I.at;
          STARS = STARS.filter(function(o) { return !!o.parent; });
          scene.traverse(function(o) {
            if (o.type === "Points" && o.geometry && o.geometry.attributes && o.geometry.attributes.startype && STARS.indexOf(o) < 0) STARS.push(o);
          });
        }
        var off = featOn("nostars");
        for (var i = 0; i < STARS.length; i++) {
          var o = STARS[i];
          if (off) { if (o.visible) { o.visible = false; o.__stStar = 1; } }
          else if (o.__stStar) { o.visible = true; o.__stStar = 0; }
        }
      });
    })();
    // Team lock bypass: a team's board on the team page sets
    // "enabled = start && team.open" each time it's drawn; with the switch
    // on, a started team's board stays clickable when the team is closed
    // (Syndicate takes "&& this.team.open" out of the game's source).
    (function teamlockBypass() {
      var CORE = window.__perfCore;
      if (!CORE || !CORE.whenClass) return;
      CORE.whenClass(function(p, key) { return key === "TeamBoard"; }, function(P) {
        Object.getOwnPropertyNames(P).forEach(function(n) {
          var fn = P[n], src;
          if (n === "constructor" || typeof fn !== "function") return;
          try { src = Function.prototype.toString.call(fn); } catch (e) { return; }
          if (!/this\.enabled\s*=\s*this\.start\s*&&\s*this\.team\.open/.test(src)) return;
          P[n] = function() {
            var r = fn.apply(this, arguments);
            if (this.start && this.team && !this.team.open && featOn("teamlock")) this.enabled = true;
            return r;
          };
        });
      }, 600000);
    })();
    // Saturated ship colours in the game's own drawing: a method holding
    // "this.hue,.5,1" or "this.hue,.5,.5" gets a copy with "this.hue,1,1"
    // (Syndicate's edit of the game's source), used while the switch is on.
    // A copy that can't run outside the game's own scope falls back to the
    // original for good. (The ship finishes are done in shipMaterials.)
    // The gravity field's size (survival, battle royale): the mode passes
    // sqrt((tick - start) / duration), which before the start (survival's
    // countdown) is the root of a negative, NaN; Math.max(1e-5, NaN) keeps
    // it, and the field's meshes got a NaN scale and drew garbage (rings
    // round the sun). Every updateRepulsor now takes NaN as the tiny size
    // the game means before the start. (Its push on ships was already off:
    // "distance < NaN" is false.) The mode's own method can't be patched in
    // its source: it reads the game's private config.
    (function fieldGuard() {
      var done = new WeakSet(), n = 0, iv = setInterval(function() {
        for (var key in window) {
          var cls; try { cls = window[key]; } catch (e) { continue; }
          var p = typeof cls === "function" && cls.prototype, f;
          try { f = p && Object.prototype.hasOwnProperty.call(p, "updateRepulsor") && p.updateRepulsor; } catch (e) { continue; }
          if (typeof f !== "function" || done.has(p)) continue;
          done.add(p);
          p.updateRepulsor = (function(orig) { return function(v) { if (typeof v === "number" && v !== v) arguments[0] = 1e-5; return orig.apply(this, arguments); }; })(f);
        }
        if (++n >= 30) clearInterval(iv);
      }, 2000);
    })();
    (function sourcePatches() {
      var RULES = [
        { feat: "saturate", word: "this.hue,.5,", rx: /this\.hue,\.5,(?:1|\.5)(?!\d)/g, to: "this.hue,1,1" },
        // (always on: the game's own mistakes) The upgrade animation
        // (ShipModel.bump): a new ship is scaled by 1.5 - cos(2pi sqrt(i)) over
        // 30 ticks, which ends at half size, then snaps to full size; the
        // shield's bump ends at 1.1 and snaps to 1.2. Each now ramps to where
        // it ends (start and peak as the game has them).
        { feat: null, word: "=1.5-Math.cos(Math.pow(", rx: /(\w+)=1\.5-Math\.cos\(Math\.pow\((\w+),\.5\)\*([^;,]*?)\*2\)/g, to: "$1=1.5-Math.cos(Math.pow($2,.5)*$3*2)+.5*$2" },
        { feat: null, word: "=1.2-.1*Math.cos(Math.pow(", rx: /(\w+)=1\.2-\.1\*Math\.cos\(Math\.pow\((\w+),\.5\)\*([^;,]*?)\*2\)/g, to: "$1=1.2-.1*Math.cos(Math.pow($2,.5)*$3*2)+.1*$2" }
      ];
      var seen = new WeakSet(), found = [];
      window.__studioPatches = found;
      function patch(holder, name, where) {
        var fn;
        try { fn = holder[name]; } catch (e) { return; }
        if (typeof fn !== "function" || seen.has(fn)) return;
        seen.add(fn);
        var src;
        try { src = Function.prototype.toString.call(fn); } catch (e) { return; }
        if (src.indexOf("[native code]") >= 0) return;
        var hits = RULES.filter(function(r) { return src.indexOf(r.word) >= 0 && src.replace(r.rx, r.to) !== src; });
        if (!hits.length) return;
        var variants = {}, broken = false, label = where + "." + name + " (" + hits.map(function(r) { return r.feat || "fix"; }).join(", ") + ")";
        function build(mask) {
          if (variants[mask] !== undefined) return variants[mask];
          var ns = src;
          hits.forEach(function(r, b) { if (mask & (1 << b)) ns = ns.replace(r.rx, r.to); });
          if (!/^(async\s+)?function\b/.test(ns)) ns = "function " + ns;
          var f = null;
          try { f = (0, eval)("(" + ns + ")"); } catch (e) {}
          return variants[mask] = f;
        }
        if (!build((1 << hits.length) - 1)) { found.push(label + " can't copy"); return; }
        var wrapped = function() {
          var mask = 0;
          if (!broken) for (var b = 0; b < hits.length; b++) if (hits[b].feat == null || featOn(hits[b].feat)) mask |= 1 << b;
          var f = mask ? build(mask) : null;
          if (!f) return fn.apply(this, arguments);
          try { return f.apply(this, arguments); }
          catch (e) {
            if (!(e instanceof ReferenceError)) throw e;
            broken = true;
            console.warn("[Studio] " + label + " needs the game's own scope, left as it was");
            return fn.apply(this, arguments);
          }
        };
        seen.add(wrapped);
        try { holder[name] = wrapped; found.push(label); } catch (e) {}
      }
      function scan() {
        for (var key in window) {
          var cls;
          try { cls = window[key]; } catch (e) { continue; }
          if (typeof cls !== "function" || seen.has(cls)) continue;
          var p = cls.prototype;
          if (p) {
            var names;
            try { names = Object.getOwnPropertyNames(p); } catch (e) { names = []; }
            for (var i = 0; i < names.length; i++) {
              if (names[i] === "constructor" || /^build\w*Material$/.test(names[i])) continue;
              var d = Object.getOwnPropertyDescriptor(p, names[i]);
              if (d && typeof d.value === "function" && names[i] !== "constructor") patch(p, names[i], key + ".prototype");
            }
          }
          var st;
          try { st = Object.getOwnPropertyNames(cls); } catch (e) { st = []; }
          for (var j = 0; j < st.length; j++) {
            if (st[j] === "prototype" || st[j] === "caller" || st[j] === "arguments") continue;
            var d2 = Object.getOwnPropertyDescriptor(cls, st[j]);
            if (d2 && typeof d2.value === "function") patch(cls, st[j], key);
          }
        }
      }
      // (the game's classes come with its script; looked for a minute)
      var n = 0, iv = setInterval(function() { try { scan(); } catch (e) {} if (++n >= 30) clearInterval(iv); }, 2000);
    })();
    // High contrast: every ship built in the full colour finish; team
    // highlight: in team games, other ships built plain green (yours) or
    // yellow (the other teams'); saturated colours: a finish's glow at full
    // saturation (the game builds it at half). Ships take it when the game
    // builds them (joining, respawning, upgrading).
    (function shipMaterials() {
      var CORE = window.__perfCore;
      if (!CORE || !CORE.whenClass) return;
      function teamColor(inst) {
        if (!featOn("teamhl")) return null;
        var wm = window.__synWelcome && window.__synWelcome.data && window.__synWelcome.data.mode;
        if (!(wm && (wm.id === "team" || Array.isArray(wm.teams) && wm.teams.length > 1))) return null;
        var id = inst.shipid, mine = window.__synMyShipId, mt = window.__synMyTeam, t = _aegisTeamOf[id];
        if (id == null || id === mine || typeof mt !== "number" || typeof t !== "number") return null;
        return t === mt ? 0x90ee90 : 0xeab308;
      }
      function darken(c) { var f = .35; return (Math.round((c >> 16 & 255) * f) << 16) | (Math.round((c >> 8 & 255) * f) << 8) | Math.round((c & 255) * f); }
      CORE.whenClass(function(p) { return typeof p.buildFullColorMaterial === "function" && typeof p.buildDefaultMaterial === "function"; }, function(P) {
        var full = P.buildFullColorMaterial;
        Object.getOwnPropertyNames(P).forEach(function(n) {
          if (!/^build\w*Material$/.test(n) || typeof P[n] !== "function") return;
          var orig = P[n];
          P[n] = function() {
            // (one build at a time: a finish that builds through another one is left alone)
            if (this.__stMat) return orig.apply(this, arguments);
            this.__stMat = 1;
            try {
              var hl = teamColor(this), T = window.THREE;
              if (hl != null && T && T.MeshPhongMaterial) { this.material = new T.MeshPhongMaterial({ color: hl, emissive: darken(hl), specular: 0x111111, shininess: 10 }); return; }
              var r = n !== "buildFullColorMaterial" && featOn("highcontrast") ? full.apply(this, arguments) : orig.apply(this, arguments);
              var m = this.material, H = window[GN.hsv];
              if (featOn("saturate") && m && m.emissive && m.emissive.setHex && typeof this.hue === "number" && H && typeof H.hsvToRgbHex === "function") m.emissive.setHex(H.hsvToRgbHex(this.hue, 1, 1));
              return r;
            } finally { this.__stMat = 0; }
          };
        });
      }, 600000);
    })();
    // Leaderboard ship icons: each player's row on the scoreboard gets a gap
    // before the name with their ship's icon drawn in it, in their hue.
    (function leaderboardIcons() {
      var GAP = "  ", hooked = [], iconOwner = null, iconAt = 0, tint = {}, byName = {}, names = [], nameAt = 0;
      function norm(s) { return String(s || "").replace(/(…|\.\.\.)\s*$/, "").replace(/\s+/g, " ").trim().toLowerCase(); }
      function shipIcon(code) {
        if (!iconOwner) {
          if (window[GN.Ship] && typeof window[GN.Ship].getShipIcon === "function") iconOwner = window[GN.Ship];
          else if (Date.now() - iconAt > 3000) {
            iconAt = Date.now();
            for (var k in window) {
              try { var v = window[k]; if (v && (typeof v === "function" || typeof v === "object") && typeof v.getShipIcon === "function") { iconOwner = v; break; } } catch (e) {}
            }
          }
        }
        try { return iconOwner ? iconOwner.getShipIcon(code) : null; } catch (e) { return null; }
      }
      function tinted(code, hue) {
        var key = code + ":" + hue;
        if (tint[key]) return tint[key];
        var src = shipIcon(code);
        if (!src || !(src.width > 0) || !(src.height > 0)) return null;
        var c = document.createElement("canvas");
        c.width = src.width; c.height = src.height;
        var x = c.getContext("2d");
        x.drawImage(src, 0, 0);
        x.globalCompositeOperation = "source-in";
        x.fillStyle = hue == null ? "#fff" : "hsl(" + hue + ",100%,62%)";
        x.fillRect(0, 0, c.width, c.height);
        return tint[key] = c;
      }
      function refreshNames() {
        var now = Date.now();
        if (now - nameAt < 1000) return;
        nameAt = now; byName = {}; names = [];
        function add(id, nm) {
          var t = norm(nm);
          if (!t) return;
          if (byName[t] === undefined) { byName[t] = +id; names.push(t); } else if (byName[t] !== +id) byName[t] = -1;
        }
        for (var id in _aegisNames) add(id, _aegisNames[id]);
        try {
          var g = getGS(), d = g && g.names && g.names.data;
          if (Array.isArray(d)) d.forEach(function(p) { if (p && p.player_name != null && p.id != null) { add(p.id, p.player_name); if (typeof p.hue === "number" && typeof _aegisHueOf[p.id] !== "number") _aegisHueOf[p.id] = p.hue; } });
        } catch (e) {}
      }
      function idFor(text) {
        var t = norm(text);
        if (!t || /^[\d\s.,:]+$/.test(t)) return null;
        var id = byName[t];
        if (id >= 0) return id;
        if (id === -1 || t.length < 4) return null;
        // (a long name the board cut short: the one name it starts)
        var hit = null;
        for (var i = 0; i < names.length; i++) if (names[i].length > t.length && names[i].indexOf(t) === 0) { if (hit != null) return null; hit = byName[names[i]]; }
        return hit >= 0 ? hit : null;
      }
      function codeOf(id) {
        var s = _synStat[id];
        if (s && s.code && Date.now() - s.ts < 5000) return s.code;
        var r = _aegisShips[id];
        return r && r.code ? r.code : s && s.code ? s.code : null;
      }
      function rowIcon(ctx, text, x) {
        if (typeof text !== "string") return null;
        var m = /^(\s*\d{1,3}[.)]\s*)?([\s\S]+)$/.exec(text);
        if (!m) return null;
        var pre = m[1] || "", rest = m[2], id = idFor(rest);
        if (id == null) return null;
        var code = codeOf(id);
        if (!code) return null;
        var hue = typeof _aegisHueOf[id] === "number" ? Math.round(_aegisHueOf[id]) : null;
        var img = tinted(code, hue);
        if (!img) return null;
        var nt = pre + GAP + rest;
        var fs = /(\d+(?:\.\d+)?)px/.exec(ctx.font), px = fs ? +fs[1] : 14;
        var wAll = ctx.measureText(nt).width, wPre = ctx.measureText(pre).width, wGap = ctx.measureText(GAP).width;
        var al = ctx.textAlign, left = al === "right" || al === "end" ? x - wAll : al === "center" ? x - wAll / 2 : x;
        var sz = Math.min(wGap * .95, px * 1.15);
        return { text: nt, img: img, ix: left + wPre + (wGap - sz) / 2, sz: sz };
      }
      function findDraw(proto) {
        var ns = Object.getOwnPropertyNames(proto);
        for (var i = 0; i < ns.length; i++) {
          var fn;
          if (ns[i] === "constructor") continue;
          try { fn = proto[ns[i]]; } catch (e) { continue; }
          if (typeof fn !== "function") continue;
          try {
            var src = Function.prototype.toString.call(fn);
            if (src.length > 500 && src.indexOf("fillText") >= 0 && src.indexOf("fillStyle") >= 0 && src.indexOf("hue") >= 0) return ns[i];
          } catch (e) {}
        }
        return null;
      }
      function hook(proto) {
        var name = findDraw(proto);
        if (!name || proto[name].__stLB) return false;
        var orig = proto[name];
        proto[name] = function(ctx) {
          var icons = featOn("lbicons"), XO = window.__studioCrossover, gen = !!(XO && XO.any && XO.any());
          if (!ctx || typeof ctx.fillText !== "function" || !icons && !gen) return orig.apply(this, arguments);
          refreshNames();
          var own = Object.prototype.hasOwnProperty.call(ctx, "fillText"), oFT = ctx.fillText;
          // (a GENESIS player's row: a gold tag after the name)
          function genTag(text, shown, x, y) {
            if (!gen || typeof text !== "string") return;
            var m = /^(\s*\d{1,3}[.)]\s*)?([\s\S]+)$/.exec(text), id = m ? idFor(m[2]) : null;
            if (id == null || !XO.isGenesis(id)) return;
            var w = ctx.measureText(shown).width, al = ctx.textAlign, left = al === "right" || al === "end" ? x - w : al === "center" ? x - w / 2 : x;
            var fs0 = ctx.fillStyle, ta = ctx.textAlign, f0 = ctx.font, px = /(\d+(?:\.\d+)?)px/.exec(f0);
            ctx.textAlign = "left"; ctx.fillStyle = "hsl(48,100%,62%)";
            ctx.font = f0.replace(/(\d+(?:\.\d+)?)px/, Math.max(8, Math.round((px ? +px[1] : 14) * .7)) + "px");
            oFT.call(ctx, " \u2726 GENESIS", left + w + 2, y);
            ctx.font = f0; ctx.fillStyle = fs0; ctx.textAlign = ta;
          }
          ctx.fillText = function(text, x, y) {
            var r = null;
            if (icons) try { r = rowIcon(ctx, text, x); } catch (e) {}
            if (!r) { var o = oFT.apply(ctx, arguments); try { genTag(text, text, x, y); } catch (e) {} return o; }
            try { return oFT.call(ctx, r.text, x, y); }
            finally {
              try {
                var b = ctx.textBaseline, ty = b === "middle" ? y - r.sz / 2 : b === "top" || b === "hanging" ? y : y - r.sz * .82;
                ctx.drawImage(r.img, r.ix, ty, r.sz, r.sz);
              } catch (e) {}
              try { genTag(text, r.text, x, y); } catch (e) {}
            }
          };
          try { return orig.apply(this, arguments); }
          finally { if (own) ctx.fillText = oFT; else delete ctx.fillText; }
        };
        proto[name].__stLB = true;
        return true;
      }
      setInterval(function() {
        try {
          var g = getGS(), mode = g && g.mode;
          if (!mode) return;
          var boards = [];
          if (mode.scoreboard) boards.push(mode.scoreboard);
          if (Array.isArray(mode.teamboards)) mode.teamboards.forEach(function(tb) { if (tb) boards.push(tb); });
          boards.forEach(function(b) {
            var p = Object.getPrototypeOf(b);
            if (p && hooked.indexOf(p) < 0 && hook(p)) hooked.push(p);
          });
        } catch (e) {}
      }, 400);
    })();
    // ESP: a line from your ship to every other ship, or only those within
    // the near distance, a light box round each one on screen, name and
    // distance; team games colour allies green and enemies red, others in
    // their hue. Ships in view are drawn where the game draws them (their
    // model, the same frame: drawn straight after the game's own render with
    // its camera), so the boxes sit on the ships and move with them; ships
    // beyond the view come from the radar (eased, dashed).
    (function esp() {
      var cv = document.createElement("canvas");
      cv.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:999987;display:none";
      document.body.appendChild(cv);
      var ctx = cv.getContext("2d"), dpr = 1, lastT = 0, drewAt = 0, CORE = window.__perfCore;
      function resize() { dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); }
      resize();
      addEventListener("resize", resize);
      function wrapD(d) { var size = _aegisMapHalf * 2; if (!(size > 0)) return d; d = (d % size + size) % size; return d > size / 2 ? d - size : d; }
      function teamGame() { var wm = window.__synWelcome && window.__synWelcome.data && window.__synWelcome.data.mode; return !!(wm && (wm.id === "team" || Array.isArray(wm.teams) && wm.teams.length > 1)); }
      function col(id, a) {
        if (teamGame()) {
          var mt = typeof window.__synMyTeam === "number" ? window.__synMyTeam : null;
          return mt != null && _aegisTeamOf[id] === mt ? "hsla(140,70%,55%," + a + ")" : "hsla(2,85%,60%," + a + ")";
        }
        var h = _aegisHueOf[id];
        return typeof h === "number" ? "hsla(" + Math.round(h) + ",100%,65%," + a + ")" : "rgba(255,255,255," + a + ")";
      }
      // a ship entry's controller (status, type): found once per entry
      var CTL = new WeakMap();
      function ctlOf(e) {
        var c = CTL.get(e);
        if (c === undefined) {
          c = null;
          for (var k in e) { try { var v = e[k]; if (v && v.status && typeof v.status.x === "number" && v.status.id != null) { c = v; break; } } catch (x) {} }
          CTL.set(e, c);
        }
        return c;
      }
      // a ship model's outline: its hull's farthest points in 16 directions,
      // in the model's own space (the hull only: not the name plate, flames,
      // shield or outlines, which are see-through), once per model; drawn
      // through the model's matrix each frame, they give a box that fits the
      // ship as it's turned (a big ship's long wings no longer make a box
      // round its whole turning circle)
      var HULL = new WeakMap(), DIRS = [];
      for (var di = 0; di < 16; di++) DIRS.push([Math.cos(di * Math.PI / 8), Math.sin(di * Math.PI / 8)]);
      function hullPoints(m) {
        var h = HULL.get(m);
        if (h) return h;
        var T = window.THREE, best = DIRS.map(function() { return null; }), bestD = DIRS.map(function() { return -Infinity; });
        try {
          m.updateMatrixWorld(true);
          var inv = new T.Matrix4(), rel = new T.Matrix4(), v = new T.Vector3();
          typeof inv.invert === "function" ? inv.copy(m.matrixWorld).invert() : inv.getInverse(m.matrixWorld);
          m.traverse(function(o) {
            var mt = o.material;
            if (!o.isMesh || !o.visible || o.__stOL || !o.geometry || !mt || mt.transparent || (T.AdditiveBlending && mt.blending === T.AdditiveBlending)) return;
            rel.multiplyMatrices(inv, o.matrixWorld);
            var g = o.geometry, pa = g.attributes && g.attributes.position, vs = g.vertices, n = pa ? pa.count : vs ? vs.length : 0, step = Math.max(1, Math.floor(n / 3000));
            for (var i = 0; i < n; i += step) {
              if (pa) v.set(pa.getX(i), pa.getY(i), pa.getZ(i)); else v.copy(vs[i]);
              v.applyMatrix4(rel);
              for (var k = 0; k < 16; k++) { var d = v.x * DIRS[k][0] + v.y * DIRS[k][1]; if (d > bestD[k]) { bestD[k] = d; best[k] = [v.x, v.y, v.z]; } }
            }
          });
        } catch (e) {}
        h = best.filter(function(q) { return q; });
        if (h.length) HULL.set(m, h);
        return h;
      }
      // a drawn ship's box on screen: its outline points through its matrix,
      // shifted like its middle (the map wraps), as a rectangle
      var _hv = null;
      function shipBox(m, cam, g, shx, shy) {
        var pts = hullPoints(m), T = window.THREE;
        if (!pts.length || !T) return null;
        if (!_hv) _hv = new T.Vector3();
        var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (var i = 0; i < pts.length; i++) {
          _hv.set(pts[i][0], pts[i][1], pts[i][2]).applyMatrix4(m.matrixWorld);
          var q = worldToScreenPx(cam, _hv.x + shx, _hv.y + shy, g);
          if (!q) return null;
          if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y;
        }
        return { x0: x0 - 4, y0: y0 - 4, x1: x1 + 4, y1: y1 + 4 };
      }
      // the ships the game is drawing this frame, by id
      function drawnShips() {
        var g = getGS(), sc = g && g[GN.scene], w = sc && sc[GN.world], out = {}, list = w && Array.isArray(w.ships) ? w.ships : [];
        for (var i = 0; i < list.length; i++) {
          var e = list[i], c = e && ctlOf(e), m = e && e.model;
          if (!c || !m || !m.position || c.status.alive === false || m.visible === false) continue;
          out[c.status.id] = { x: m.position.x, y: m.position.y, m: m };
        }
        return { list: out, me: sc && sc.ship && sc.ship[GN.group] && sc.ship[GN.group].position };
      }
      // Far ships: the radar gives each one's spot about once a second, in
      // coarse steps. Each is flown on between samples along the trend of
      // its last few (a least-squares fit, which also smooths the steps), at
      // most 1.5 s past the latest, and the drawn spot follows that with an
      // exponential correction, so it glides instead of jumping when a
      // sample lands. A ship leaving the view carries on from where it was
      // drawn, at the speed it was going.
      var TRK = {};
      function trk(id, x, y, now) {
        var T = TRK[id];
        if (!T || now - T.seen > 4000) T = TRK[id] = { s: [], ts: 0, x: x, y: y, vx: 0, vy: 0, w: 0, ex: null, seen: now };
        return T;
      }
      function seenExact(id, x, y, now) {
        var T = trk(id, x, y, now), E = T.ex;
        if (E && now - E.t > 4 && now - E.t < 500) {
          var dt = (now - E.t) / 1000, nvx = wrapD(x - E.x) / dt, nvy = wrapD(y - E.y) / dt;
          T.vx = T.vx * .85 + nvx * .15; T.vy = T.vy * .85 + nvy * .15;
        }
        T.ex = { t: now, x: x, y: y }; T.x = x; T.y = y; T.seen = now;
        T.s = [{ t: now, x: x, y: y }];
        var r = _aegisShips[id]; T.ts = r ? r.ts : 0;
      }
      function farPos(id, r, now, dt) {
        var T = trk(id, r.x, r.y, now);
        T.seen = now;
        if (r.ts !== T.ts) {
          T.ts = r.ts;
          var L = T.s[T.s.length - 1], sx = L ? L.x + wrapD(r.x - L.x) : r.x, sy = L ? L.y + wrapD(r.y - L.y) : r.y;
          // (a jump no ship could make: respawned, or a new ship on the id)
          if (L && Math.hypot(sx - L.x, sy - L.y) > Math.max(40, 70 * (r.ts - L.t) / 1000)) { T.s = []; T.vx = T.vy = 0; T.w = 0; T.x = r.x; T.y = r.y; sx = r.x; sy = r.y; }
          T.s.push({ t: r.ts, x: sx, y: sy });
          while (T.s.length > 5 || T.s.length > 1 && r.ts - T.s[0].t > 3500) T.s.shift();
          // (fitted only over samples at least 0.6 s apart: the radar's steps
          // over a short gap would read as a huge speed)
          if (T.s.length >= 2 && T.s[T.s.length - 1].t - T.s[0].t >= 600) {
            var n = T.s.length, mt = 0, mx = 0, my = 0, k, stt = 0, stx = 0, sty = 0;
            for (k = 0; k < n; k++) { mt += T.s[k].t; mx += T.s[k].x; my += T.s[k].y; }
            mt /= n; mx /= n; my /= n;
            for (k = 0; k < n; k++) { var a = (T.s[k].t - mt) / 1000; stt += a * a; stx += a * (T.s[k].x - mx); sty += a * (T.s[k].y - my); }
            if (stt > 1e-4) {
              var fvx = stx / stt, fvy = sty / stt, fs = Math.hypot(fvx, fvy);
              if (fs > 60) { fvx *= 60 / fs; fvy *= 60 / fs; fs = 60; }
              // its turn: how the fitted heading moved since the last fit
              var os = Math.hypot(T.vx, T.vy);
              if (fs > 5 && os > 5 && T.fitAt) {
                var dh = Math.atan2(T.vx * fvy - T.vy * fvx, T.vx * fvx + T.vy * fvy), ft = Math.max(.3, (r.ts - T.fitAt) / 1000);
                T.w = Math.max(-2, Math.min(2, T.w * .5 + dh / ft * .5));
              } else T.w = 0;
              T.vx = fvx; T.vy = fvy; T.fitAt = r.ts;
            }
          }
        }
        var last = T.s[T.s.length - 1];
        if (!last) { T.x = r.x; T.y = r.y; return T; }
        var ahead = Math.min(1.5, Math.max(0, (now - last.t) / 1000)), fade = ahead >= 1.5 ? 0 : 1;
        // (the fit is the velocity at the samples' mean time and place: it is
        // flown on from there, along its turn, to now)
        var bx = 0, by = 0, bt = 0, nb = T.s.length;
        for (var b = 0; b < nb; b++) { bx += T.s[b].x; by += T.s[b].y; bt += T.s[b].t; }
        var tx = bx / nb, ty = by / nb, fromMid = Math.min(3, (now - bt / nb) / 1000), vx = T.vx, vy = T.vy, stp = 6, h = fromMid / stp;
        for (var si = 0; si < stp; si++) {
          var ca = Math.cos(T.w * h), sa = Math.sin(T.w * h), nvx = vx * ca - vy * sa, nvy = vx * sa + vy * ca;
          tx += (vx + nvx) / 2 * h; ty += (vy + nvy) / 2 * h; vx = nvx; vy = nvy;
        }
        // carried on at its speed, the gap to the estimate closed over ~0.25 s
        T.x += vx * dt * fade; T.y += vy * dt * fade;
        var c = 1 - Math.exp(-dt / .25);
        T.x += wrapD(tx - T.x) * c; T.y += wrapD(ty - T.y) * c;
        return T;
      }
      // every ship to show: drawn ones exact, the rest from the radar, flown on between samples
      function ships(myId, now, dt, drawn) {
        var out = [];
        for (var id in drawn) {
          var n = +id;
          if (n === myId) continue;
          var d = drawn[id];
          seenExact(id, d.x, d.y, now);
          out.push({ id: n, x: d.x, y: d.y, exact: true, m: d.m });
        }
        for (var rid in _aegisShips) {
          var rn = +rid;
          if (rn === myId || drawn[rid]) continue;
          var st = _synStat[rid];
          if (st && !st.alive && now - st.ts < 3000) continue;
          var r = _aegisShips[rid];
          if (now - r.ts > SHIP_TTL || r.zeroSince != null && now - r.zeroSince > BOT_ZERO_TTL) continue;
          var T = farPos(rid, r, now, dt);
          out.push({ id: rn, x: T.x, y: T.y, exact: false });
        }
        for (var tid in TRK) if (now - TRK[tid].seen > 10000) delete TRK[tid];
        return out;
      }
      // (a point off screen is pulled back along the line to the edge, for its label)
      function edge(a, b, m) {
        var W = innerWidth, H = innerHeight;
        if (b.x >= m && b.y >= m && b.x <= W - m && b.y <= H - m) return { x: b.x, y: b.y, off: false };
        var dx = b.x - a.x, dy = b.y - a.y, t = 1;
        if (dx > 0) t = Math.min(t, (W - m - a.x) / dx); else if (dx < 0) t = Math.min(t, (m - a.x) / dx);
        if (dy > 0) t = Math.min(t, (H - m - a.y) / dy); else if (dy < 0) t = Math.min(t, (m - a.y) / dy);
        t = Math.max(0, t);
        return { x: a.x + dx * t, y: a.y + dy * t, off: true };
      }
      function drawEsp(g, cam, myId, mx, my, fdt) {
        var now = Date.now(), D = drawnShips(), list = ships(myId, now, fdt, D.list);
        // (your ship as drawn, while it's where your status says, give or take the smoothing)
        if (D.me && Math.hypot(wrapD(D.me.x - mx), wrapD(D.me.y - my)) < 15) { mx = D.me.x; my = D.me.y; }
        var me = worldToScreenPx(cam, mx, my, g);
        if (!me) return;
        var p1 = worldToScreenPx(cam, mx + 10, my, g), ppu = p1 ? Math.hypot(p1.x - me.x, p1.y - me.y) / 10 : 0;
        var near = espNear(), maxD = espDist(), boxes = featOn("espboxes"), RAD = window.__synAim && window.__synAim.RAD || {};
        ctx.font = "600 11px Play, Arial, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "bottom";
        ctx.lineJoin = "round";
        for (var i = 0; i < list.length; i++) {
          var t = list[i], dx = wrapD(t.x - mx), dy = wrapD(t.y - my);
          var dist = Math.round(Math.hypot(dx, dy));
          if (near && dist > maxD) continue;
          var p = worldToScreenPx(cam, mx + dx, my + dy, g);
          if (!p) continue;
          var e = edge(me, p, 28), nm = _aegisNames[t.id] || "#" + t.id;
          // the box: the drawn ship's outline (or, from the radar, its hull size)
          var B = null;
          if (boxes && !e.off && ppu > 0) {
            if (t.m) B = shipBox(t.m, cam, g, mx + dx - t.x, my + dy - t.y);
            if (!B) { var hr = Math.max(6, (RAD[(_aegisShips[t.id] || {}).code] || 3) * .8 * ppu); B = { x0: p.x - hr, y0: p.y - hr, x1: p.x + hr, y1: p.y + hr }; }
          }
          // (the line stops at the box)
          var lx = me.x - p.x, ly = me.y - p.y, k = 0, inBox = false;
          if (B) {
            var hw = Math.max(p.x - B.x0, B.x1 - p.x), hh = Math.max(p.y - B.y0, B.y1 - p.y);
            inBox = Math.abs(lx) <= hw && Math.abs(ly) <= hh;
            k = Math.min(Math.abs(lx) > 0 ? hw / Math.abs(lx) : Infinity, Math.abs(ly) > 0 ? hh / Math.abs(ly) : Infinity);
            if (!isFinite(k)) k = 0;
          }
          if (!inBox) {
            ctx.save();
            ctx.strokeStyle = col(t.id, t.exact ? .6 : .38);
            ctx.lineWidth = t.exact ? 1.5 : 1.2;
            if (!t.exact) ctx.setLineDash([6, 6]);
            ctx.beginPath(); ctx.moveTo(me.x, me.y); ctx.lineTo(p.x + lx * k, p.y + ly * k); ctx.stroke();
            ctx.restore();
          }
          if (B) {
            ctx.save();
            ctx.shadowColor = col(t.id, .9); ctx.shadowBlur = 8;
            ctx.fillStyle = col(t.id, .07); ctx.fillRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0);
            ctx.strokeStyle = col(t.id, t.exact ? .85 : .5); ctx.lineWidth = 1.2;
            ctx.strokeRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0);
            ctx.restore();
          }
          // the label: a ship on screen carries the game's own tag (its name),
          // so only the distance; off screen, at the edge, name and distance
          var label = e.off ? nm + "  " + dist : String(dist), lyPos = e.off ? e.y - 5 : B ? B.y0 - 3 : p.y - 10;
          ctx.lineWidth = 3; ctx.strokeStyle = "rgba(7,16,22,.85)"; ctx.strokeText(label, e.x, lyPos);
          ctx.fillStyle = col(t.id, .95); ctx.fillText(label, e.x, lyPos);
          if (!_aegisNames[t.id]) requestName(t.id);
        }
      }
      function frame(cam) {
        var now = Date.now(), fdt = lastT ? Math.min(.1, (now - lastT) / 1000) : .016; lastT = now;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, cv.width, cv.height);
        var g = getGS(), my = g && getMyStatus(g);
        if (!g || !my || !cam || my.alive === false || typeof my.x !== "number") return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawEsp(g, cam, my.id, my.x, my.y, fdt);
      }
      function on() { return featOn("esp") && inGame(); }
      // with the game's frame: after its world render, with its camera
      if (CORE && CORE.afterRender) CORE.afterRender(function(scene, cam, I) {
        if (!I || !I.world || !cam || !cam.isPerspectiveCamera || !on()) return;
        try {
          if (cv.style.display !== "block") cv.style.display = "block";
          frame(cam);
          drewAt = performance.now();
        } catch (e) {}
      });
      // (and on its own when the game's render isn't reaching the hook)
      (function loop() {
        requestAnimationFrame(loop);
        if (!on()) { if (cv.style.display !== "none") cv.style.display = "none"; return; }
        if (performance.now() - drewAt < 250) return;
        if (cv.style.display !== "block") cv.style.display = "block";
        try { frame(getActiveCamera()); } catch (e) {}
      })();
    })();
    // Join custom game: a mode after the game's own (after Create custom
    // game) under PLAY. With it picked, a box like the name box opens under
    // it for the game's link; PLAY (or Enter) joins the way opening the link
    // does: the link goes in the address and the game reads it again
    // ("#id@ip:port" a private game, "#id" a game by its id).
    (function joinCustomGame() {
      var CORE = window.__perfCore, JOIN = "studio_join", box = null, home = null;
      if (!CORE || !CORE.whenClass) return;
      function isNormal(modes) { return Array.isArray(modes) && modes.length && !modes.some(function(m) { return m && (m.id === "private" || m.id === "join"); }); }
      function addMode(h) {
        if (!isNormal(h.game_modes) || h.game_modes.some(function(m) { return m && m.id === JOIN; })) return false;
        h.game_modes.push({ name: "Join custom game", id: JOIN, custom_color: false });
        return true;
      }
      function parseLink(v) {
        v = String(v || "").trim();
        var m = v.match(/#?(\d+)@([\w][\w.-]*):(\d+)/);
        if (m) return "#" + m[1] + "@" + m[2] + ":" + m[3];
        m = v.match(/(?:#|^)(\d+)\/?$/);
        return m ? "#" + m[1] : null;
      }
      function ensureBox() {
        if (box && box.isConnected) return box;
        var form = document.getElementById("player"), name = form && form.querySelector(".inputwrapper");
        if (!name) return null;
        // (inside the form: the game's own name-box styles, and Enter plays)
        box = document.createElement("div");
        box.className = "inputwrapper";
        box.id = "studio-join";
        box.style.display = "none";
        box.innerHTML = '<input tabindex="0" type="text" spellcheck="false" autocomplete="off" placeholder="Paste the game link">';
        var inp = box.firstChild;
        inp.addEventListener("keydown", function(e) { if (e.key === "ArrowLeft" || e.key === "ArrowRight") e.stopPropagation(); });
        inp.addEventListener("input", function() { box.style.boxShadow = ""; });
        name.parentNode.insertBefore(box, name.nextSibling);
        return box;
      }
      function sync(h) {
        var b = ensureBox(), m = h && h.game_modes && h.game_modes[h.selectedMode];
        if (!b) return;
        var on = !!(m && m.id === JOIN);
        if ((b.style.display !== "none") !== on) {
          // (on its own line under the name box: the game's box is inline)
          b.style.display = on ? "table" : "none";
          b.style.margin = on ? "10px auto 0" : "";
          if (on) setTimeout(function() { try { b.firstChild.focus(); } catch (e) {} }, 50);
        }
      }
      CORE.whenClass(function(p) { return typeof p.gameModesLoader === "function" && typeof p.startGame === "function" && typeof p.changeGameMode === "function"; }, function(P) {
        var load = P.gameModesLoader, start = P.startGame, change = P.changeGameMode;
        P.gameModesLoader = function() { var r = load.apply(this, arguments); home = this; addMode(this); return r; };
        P.changeGameMode = function() { var r = change.apply(this, arguments); home = this; sync(this); return r; };
        P.startGame = function(ev) {
          var m = this.game_modes && this.game_modes[this.selectedMode];
          if (!m || m.id !== JOIN) return start.apply(this, arguments);
          if (ev && ev.preventDefault) ev.preventDefault();
          var b = ensureBox(), hash = parseLink(b && b.firstChild.value);
          if (!hash) {
            if (b) { b.style.boxShadow = "0 0 8px hsla(0,100%,65%,1)"; try { b.firstChild.focus(); } catch (e) {} }
            return;
          }
          try { history.replaceState(null, "", location.pathname + location.search + hash); } catch (e) { location.hash = hash; }
          load.call(this);
          this.selectedMode = 0;
          if (b) b.style.display = "none";
          return start.apply(this, arguments);
        };
      }, 600000);
      // (the hook can come after the game built PLAY's mode list: then the
      // mode and its label are added to what's there)
      var tries = 0, iv = setInterval(function() {
        try {
          if (++tries > 240) return clearInterval(iv);
          var h = home, g = getGS();
          if (!h && g) for (var k in g) { var v = g[k]; if (v && Array.isArray(v.game_modes) && typeof v.startGame === "function") { h = home = v; break; } }
          var list = document.getElementById("game_modes");
          if (!h || !list || !list.children.length) return;
          if (addMode(h) || list.children.length < h.game_modes.length) {
            if (list.children.length < h.game_modes.length) { var sp = document.createElement("span"); sp.textContent = "Join custom game"; list.appendChild(sp); }
            var nx = document.getElementById("nextMode");
            if (nx && h.selectedMode < h.game_modes.length - 1) nx.style.visibility = "visible";
          }
          ensureBox();
          clearInterval(iv);
        } catch (e) {}
      }, 500);
    })();
    // Leave Game in the game's menu (Esc, on the right): a button of the
    // game's own, using the game's own "quit to menu" (back to the start page).
    (function leaveGameButton() {
      var CORE = window.__perfCore;
      if (!CORE || !CORE.whenClass) return;
      CORE.whenClass(function(p, key) { return key === "GameMenu" && typeof p.createMainMenu === "function" && typeof p.addButton === "function"; }, function(P) {
        var create = P.createMainMenu;
        P.createMainMenu = function() {
          var r = create.apply(this, arguments);
          try {
            var G = this[GN.game], MB = window.MenuButton;
            if (MB && G && !G.is_mobile_app && Array.isArray(this.buttons) && !this.buttons.some(function(b) { return b && (b.id === "quit_to_menu" || b.id === "quit"); })) {
              this.leave = new MB(G, this, "LEAVE GAME", "quit_to_menu");
              this.addButton(this.leave);
            }
          } catch (e) {}
          return r;
        };
      }, 600000);
    })();
    // Ship tags (the game's name tag under each ship): each other ship's
    // energy, as a third bar between its shield and gem bars, all three the
    // same size in the space the game gives its two (as Syndicate does it),
    // and the lives it has left by its level; drawn into the tag itself, so
    // they move and resize with it. And tags that grow as you zoom out, so
    // they stay readable (Syndicate's "tags scale with zoom").
    (function shipTags() {
      var CORE = window.__perfCore, seen = new WeakSet();
      if (!CORE || !CORE.whenClass) return;
      function src(fn) { try { return Function.prototype.toString.call(fn); } catch (e) { return ""; } }
      // the tag class: one method draws the shield and gems bars, another
      // updates from the ship's status and its ShipInstance
      function find(p) {
        if (seen.has(p)) return null;
        seen.add(p);
        var draw = null, upd = null;
        Object.getOwnPropertyNames(p).forEach(function(n) {
          var f; try { f = p[n]; } catch (e) { return; }
          if (typeof f !== "function" || n === "constructor") return;
          var s = src(f);
          if (s.indexOf('"hsla(180,100%,75%,.75)"') >= 0 && s.indexOf(".65*") >= 0 && s.indexOf(".85*") >= 0) draw = n;
          if (s.indexOf("shield_capacity") >= 0 && s.indexOf("crystals_capacity") >= 0) upd = n;
        });
        return draw && upd ? { draw: draw, upd: upd } : null;
      }
      var ENERGY = "hsla(45,100%,70%,.85)", GAP = .015, BAR = (.35 - 2 * GAP) / 3;
      // the game draws, at .65 and .85 of the tag's height, each bar's dark
      // back then its fill (shield, then gems): these draw the three in their
      // place, in the same order, so what the game draws on top (the ship's
      // badge in the middle) stays on top
      function bars(c, o, info) {
        var fill = c.fillRect;
        return function(x, y, w, h) {
          var top = .65 * o, step = (BAR + GAP) * o, bh = BAR * o;
          if (Math.abs(y - (top - 1)) < .01) return fill.call(c, x, top - 1, w, bh + 2);
          if (Math.abs(y - (.85 * o - 1)) < .01) { fill.call(c, x, top + step - 1, w, bh + 2); return fill.call(c, x, top + 2 * step - 1, w, bh + 2); }
          if (Math.abs(y - top) < .01) return fill.call(c, x, top, w, bh);
          if (Math.abs(y - .85 * o) < .01) {
            var gem = c.fillStyle, full = info.full;
            c.fillStyle = ENERGY;
            fill.call(c, x, top + step, full * Math.max(0, Math.min(1, info.e / 100)), bh);
            c.fillStyle = gem;
            return fill.call(c, x, top + 2 * step, w, bh);
          }
          return fill.apply(c, arguments);
        };
      }
      // a GENESIS player's tag: the name in gold, a gold star after it
      function genName(c, name, o) {
        var ft = CanvasRenderingContext2D.prototype.fillText;
        return function(text, x, y) {
          if (text !== name) return ft.apply(c, arguments);
          var fs = c.fillStyle;
          c.fillStyle = "hsl(46,100%,66%)";
          ft.call(c, text, x, y);
          var r = o * .085, sx = x + c.measureText(text).width + r * 1.6;
          c.beginPath();
          for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r; c.lineTo(sx + Math.cos(a) * rr, y + Math.sin(a) * rr); }
          c.closePath(); c.fill();
          c.fillStyle = fs;
        };
      }
      // a marked player's gem bar (the game's .85 bar, light red) in their colour
      var GEM_N = (function() { try { var x = document.createElement("canvas").getContext("2d"); x.fillStyle = "hsla(0,100%,75%,.75)"; return x.fillStyle; } catch (e) { return null; } })();
      function sideBar(c, col) {
        var inner = c.fillRect;
        return function() { if (GEM_N && c.fillStyle === GEM_N) c.fillStyle = col; return inner.apply(c, arguments); };
      }
      function heart(c, x, y, r) {
        c.beginPath();
        c.moveTo(x, y + r * 1.3);
        c.bezierCurveTo(x - r * 2.2, y - r * .2, x - r * .9, y - r * 1.9, x, y - r * .6);
        c.bezierCurveTo(x + r * .9, y - r * 1.9, x + r * 2.2, y - r * .2, x, y + r * 1.3);
        c.fill();
      }
      var SELF = { t: null, par: null, id: null, nm: null }; window.__studioSelfTag = SELF;
      function tagMesh(t) { for (var q in t) { try { var v = t[q]; if (v && v.isMesh && v.material && v.material.map === t.texture) return v; } catch (e) {} } return null; }
      CORE.whenClass(function(p) { return !!find(p); }, function(P) {
        seen = new WeakSet();
        var k = find(P);
        if (!k) return;
        var draw = P[k.draw], upd = P[k.upd];
        P[k.draw] = function() {
          var info = this.__sbE, gen = this.__sbGen, side = this.__sbSide, cv = this.canvas, c = null, r;
          if ((info || gen || side) && !this.anonymous && cv) try {
            c = cv.getContext("2d");
            if (info) { info.full = cv.width - 2 * cv.width / 32; c.fillRect = bars(c, cv.height, info); }
            if (gen) c.fillText = genName(c, this.name, cv.height);
            if (side) c.fillRect = sideBar(c, MARK_BAR[side]);
          } catch (e) { c = null; }
          try { r = draw.apply(this, arguments); }
          finally { if (c) try { delete c.fillRect; delete c.fillText; } catch (e) {} }
          try {
            var m = this[GN.mesh];
            // the game sets the tag's size as it draws it: kept as the base
            if (m) this.__sbBase = [m.scale.x, m.scale.y];
            if (c && m && info.l != null) {
              // lives: a heart and the count, left of "Lv", in the tag's own
              // type and colour (and its stretch, as the game draws its text)
              var O = cv.width, o = cv.height, I = O / 32;
              c.save();
              c.scale(10 / m.scale.x, 2.5 / m.scale.y);
              c.font = Math.round(O / 512 * 32) + "pt Play";
              c.textAlign = "right"; c.textBaseline = "middle";
              c.fillStyle = "hsl(" + this.hue + ",50%,80%)";
              var x = O - 2 * I - c.measureText("Lv" + this.level).width - 1.2 * I, num = String(info.l);
              c.fillText(num, x, o / 6);
              heart(c, x - c.measureText(num).width - .7 * I, o / 6, o * .07);
              c.restore();
              this.texture.needsUpdate = true;
            }
          } catch (e) {}
          return r;
        };
        P[k.upd] = function(g, name, st, ins) {
          try {
            var mine = st && (st.id === window.__synMyShipId || g && g[GN.scene] && g[GN.scene][GN.me] && g[GN.scene][GN.me].status === st), md = g && g.mode, info = null;
            if (featOn("tagextra") && st && ins && !mine && !(md && md.anonymous_ships)) {
              var energy = ins.generator_capacity > 0 && typeof st.generator === "number" ? Math.min(100, Math.round(100 * st.generator / ins.generator_capacity)) : null;
              // lives left, as the game counts its own (lives - 1); none where
              // a starting ship has unlimited lives, or the count isn't sent
              var lives = typeof st.lives === "number" && st.lives > 0 ? st.lives - 1 : null;
              if (lives != null && md && md.infinite_base_lives && md.options && Math.floor(st.type / 100) === Math.floor((md.options.starting_ship || 101) / 100)) lives = null;
              if (energy != null) info = { e: energy, l: lives };
            }
            var key = info ? info.e + "|" + info.l : "";
            // (a change the game wouldn't redraw for: it redraws on any
            // value it keeps changing, so the shield is marked stale)
            if (key !== (this.__sbKey || "")) { this.__sbKey = key; this.__sbE = info; this.shield = -1; }
            // (a GENESIS player, by the crossover: redrawn when that changes)
            var XO = window.__studioCrossover, gen = !!(st && XO && !(md && md.anonymous_ships) && XO.isGenesis(st.id));
            if (gen !== !!this.__sbGen) { this.__sbGen = gen; this.shield = -1; }
            // (an ally / enemy mark: redrawn when that changes)
            var side = st && !mine && !(md && md.anonymous_ships) ? markOfId(st.id) : null;
            if (side !== (this.__sbSide || null)) { this.__sbSide = side; this.shield = -1; }
            // (the group the tags are drawn in, for your own)
            if (!this.__self) { var tm = tagMesh(this); if (tm && tm.parent) SELF.par = tm.parent; }
          } catch (e) {}
          var r = upd.apply(this, arguments);
          try {
            var m = this[GN.mesh];
            if (m && this.__sbBase) {
              var mul = featOn("tagzoomscale") ? Math.max(1, window.__aegisFovFactor || 1) : 1;
              if (m.scale.x !== this.__sbBase[0] * mul || m.scale.y !== this.__sbBase[1] * mul) m.scale.set(this.__sbBase[0] * mul, this.__sbBase[1] * mul, 1);
            }
          } catch (e) {}
          return r;
        };
        // Your own ship tag (2.5.23, STUDIO_selftag): the game draws none for
        // your ship. One of its own tags, placed over your ship right before
        // each world draw (as it places the others: 2 above the hull), filled
        // in by its own update; hidden when dead, guided or anonymous.
        CORE.onRender(function(scene, cam, I) {
          try {
            if (!I || !I.world) return;
            var T = SELF.t, g = featOn("selftag") && inGame() ? getGS() : null, st = g && getMyStatus(g), pl = st && _myKey && g[_myKey];
            if (!pl || !pl.instance || !pl.type || g.mode && g.mode.anonymous_ships) { if (T && T.__m) T.__m.visible = false; return; }
            var id = st.id != null ? st.id : window.__synMyShipId;
            if (id == null) return;
            if (!T) {
              T = new P.constructor(typeof st.hue === "number" ? st.hue : 0);
              T.__self = true; T.__m = tagMesh(T);
              if (!T.__m) return;
              SELF.t = T;
            }
            var par = SELF.par || scene;
            if (T.__m.parent !== par) par.add(T.__m);
            // (the name looked up once per id: the game asks the server for a missing one)
            if (SELF.id !== id || !SELF.nm) { var nm = g.names && g.names.get(id); if (!nm) return; SELF.id = id; SELF.nm = nm; }
            P[k.upd].call(T, g, SELF.nm, st, pl.instance);
            T.__m.position.set(st.x, st.y - 2 - (+pl.type.radius || 3), 1);
            T.__m.visible = !!st.alive && !st.guided;
          } catch (e) {}
        });
      }, 600000);
    })();
    // Survival timer: the time until Survival starts (when joining closes,
    // the mode's max_enter_time from the game's start), then "SURVIVAL",
    // top middle, in the game's own look.
    (function survivalTimer() {
      var el = null, base = null;
      setInterval(function() {
        try {
          var g = getGS(), md = g && g.mode, info = md && md.game_info, w = g && g[GN.scene] && g[GN.scene][GN.world];
          if (!featOn("survtimer") || !inGame() || !md || md.id !== "survival" || !info) { if (el) el.style.display = "none"; base = null; return; }
          if (!base || base.info !== info) {
            if (typeof info.servertime !== "number") return;
            base = { info: info, start: Date.now() - info.servertime };
          }
          if (!el) {
            el = document.createElement("div");
            el.style.cssText = "position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:9990;pointer-events:none;font:16px/1 Play,Verdana,sans-serif;letter-spacing:.06em;padding:6px 14px 7px;border-radius:3px;text-shadow:0 0 6px currentColor";
            document.body.appendChild(el);
          }
          var hue = typeof info.system_hue === "number" ? info.system_hue : 200;
          var left = (+md.max_enter_time || 1800) * 1000 - (Date.now() - base.start), txt, warn = false;
          if (w && w.survival || left <= 0) { txt = "SURVIVAL"; warn = true; }
          else {
            var m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
            txt = "SURVIVAL IN " + m + ":" + (s < 10 ? "0" : "") + s;
            warn = left < 5 * 60000;
          }
          el.textContent = txt;
          el.style.color = warn ? "hsl(15,100%,70%)" : "hsl(" + hue + ",50%,85%)";
          el.style.background = "hsla(" + hue + ",50%,12%,.7)";
          el.style.border = "1px solid " + (warn ? "hsla(15,100%,70%,.6)" : "hsla(" + hue + ",50%,70%,.5)");
          el.style.display = "block";
        } catch (e) {}
      }, 500);
    })();
    (function fovZoom() {
      var MIN_FOV = 1, MAX_FOV = 170, T_MIN = .4, T_MAX = 3, SENS = 9e-4, TAU = 170;
      var _fovFactor = 1, _fovTarget = 1, _fovInstalled = false, _nativeZoom = false;
      window.__synFovFactor = function() { return featOn("fov") && !_nativeZoom ? _fovFactor : 1; };
      function clamp(v, lo, hi) {
        return Math.max(lo, Math.min(hi, v));
      }
      function install(T) {
        if (!T || !T.PerspectiveCamera || _fovInstalled) return;
        _fovInstalled = true;
        var oU = T.PerspectiveCamera.prototype.updateProjectionMatrix;
        T.PerspectiveCamera.prototype.updateProjectionMatrix = function() {
          // (spectator mode runs its own zoom)
          if (!featOn("fov") || _nativeZoom || (window.__synSpectator && window.__synSpectator.isOn())) return oU.call(this);
          var keepFov = this.fov, keepFar = this.far;
          this.fov = clamp(keepFov * _fovFactor, MIN_FOV, MAX_FOV);
          this.far = keepFar * Math.max(1, _fovFactor);
          var r = oU.call(this);
          this.fov = keepFov;
          this.far = keepFar;
          return r;
        };
        var last = performance.now();
        (function tick(now) {
          var a = 1 - Math.exp(-(now - last) / TAU);
          last = now;
          _fovFactor += (_fovTarget - _fovFactor) * a;
          window.__aegisFovFactor = featOn("fov") && !_nativeZoom ? _fovFactor : 1;
          var val = document.getElementById("aegis-zoom-val");
          if (val) val.textContent = (1 / _fovFactor).toFixed(2) + "×";
          requestAnimationFrame(tick);
        })(last);
        console.log("[Studio] FOV hook installed on THREE.PerspectiveCamera");
      }
      (function watch() {
        if (window.THREE && window.THREE.PerspectiveCamera) install(window.THREE); else setTimeout(watch, 100);
      })();
      window.addEventListener("wheel", function(e) {
        if (window.__synSpectator && window.__synSpectator.isOn()) return;
        if (!featOn("fov") || !inGame()) return;
        if (!e.target || e.target.tagName !== "CANVAS") return;
        _nativeZoom = false;
        var dir = e.deltaY > 0 ? 1 : -1;
        _fovTarget = clamp(_fovTarget * Math.exp(dir * Math.abs(e.deltaY) * SENS), T_MIN, T_MAX);
      }, {
        passive: true
      });
      document.addEventListener("keydown", function(e) {
        if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
        if (!inGame() || !featOn("fov")) return;
        if (e.key === "0") {
          e.preventDefault();
          _nativeZoom = !_nativeZoom;
          _fovTarget = 1;
          _fovFactor = 1;
        }
      });
    })();
    (function aimAssist() {
      var CFG_KEY = "STUDIO_aim_cfg", CFG_DEF = { act: "both", confirm: 0, targets: "aim", cone: 30, autofire: "big", gate: true, others: true, marker: true, qsnap: true, drag: true, dodge: false, dodgeHow: "auto", dodgeMin: 0, kb: false, kbTurn: true, steady: false };
      function readCfg() {
        var c = {};
        try { c = JSON.parse(localStorage.getItem(CFG_KEY) || "{}") || {}; } catch (e) {}
        for (var k in CFG_DEF) if (c[k] == null) c[k] = CFG_DEF[k];
        return c;
      }
      var C = readCfg();
      addEventListener("syn-aim-cfg", function() { C = readCfg(); });
      addEventListener("storage", function(e) { if (e.key === CFG_KEY) C = readCfg(); });
      var A = {
        keyHeld: false, snap: false, forceLock: null, forced: false, sentWord: null, flags: null, userDeg: null, userFire: false, numeric: true, ws: null,
        lock: null, cand: null, candSince: 0, graceUntil: 0, shot: null, aim: null, fire: false, engaged: false,
        sentDeg: null, sentFire: null, sentAt: 0, speed: 0, k: 1, kN: 0, c: 0, p: 0, fit: null, vh: [], tracks: {}, lastSolve: null,
        gun: { fwd: 0, n: 0 }, ship: { code: null, maxRec: 0, maxVol: 0, genMax: 0, regen: 0 },
        my: { gen: null, genTs: 0, turn: 0, hist: [] }, pulse: { on: false, start: 0, cool: 0, big0: 0 }, lastBigAt: 0, bigShots: 0
      };
      window.__synAim = A;
      A.cfg = function() { return C; };
      var DT = 1 / 120, HULL = 2.2;
      function wrap(d) {
        var size = _aegisMapHalf * 2;
        if (!(size > 0)) return d;
        d = (d % size + size) % size;
        return d > size / 2 ? d - size : d;
      }
      function sdiff(a, b) { return ((a - b) % 360 + 540) % 360 - 180; }
      function angDiff(a, b) { return Math.abs(sdiff(a, b)); }
      function myId() {
        if (typeof window.__synMyShipId === "number") return window.__synMyShipId;
        var gs = getGS(), st = gs && getMyStatus(gs);
        return st ? st.id : null;
      }
      function ping() { var gs = getGS(); return gs && typeof gs.ping === "number" ? gs.ping : 80; }
      // (the game's own rule: a bolt slower than 100 lives 2 s, a faster one
      // -2 ln(1 - 63/S) s, i.e. it stops at 63)
      function laserLife(S) { return S >= 100 ? -2 * Math.log(1 - 63 / S) : 2; }
      function reach(S) { return S >= 100 ? 63 : S * (1 - Math.exp(-1)); }
      // Motion models: 0 straight, 1 fading turn (a juke), 2 held turn
      // (circling), 3 changing speed (burn or brake, fading).
      var TAU = [0, .6, 4, .5];
      function stateOf(x, y, vx, vy, w, ac) { return { x: x, y: y, h: Math.atan2(vy, vx), sp: Math.hypot(vx, vy) * 60, w: w || 0, ac: ac || 0 }; }
      function copyQ(q) { var o = {}; for (var k in q) o[k] = q[k]; return o; }
      // 4, the engine: the game's own ship physics (ShipPhysics, as the bots
      // run it): the nose turns towards the steering angle in the status
      // packet, and with the engine on the velocity closes on top speed along
      // the nose by the ship's inertia every tick; off, it bleeds away.
      // Per ship: speed, rotation, accel at level 1 (ships.rs).
      var ENG = {101: [125, 110, 100], 201: [110, 80, 110], 202: [110, 70, 90], 301: [105, 60, 80], 302: [100, 50, 100], 303: [120, 35, 90], 304: [80, 40, 70], 401: [75, 90, 75], 402: [85, 60, 60], 403: [75, 50, 90], 404: [80, 50, 110], 405: [90, 40, 50], 406: [75, 40, 80], 501: [70, 50, 60], 502: [70, 120, 150], 503: [80, 50, 90], 504: [90, 70, 110], 505: [110, 35, 140], 506: [85, 70, 90], 507: [70, 50, 80], 508: [70, 40, 90], 601: [70, 30, 70], 602: [75, 50, 80], 603: [85, 60, 80], 604: [95, 50, 80], 605: [90, 40, 90], 606: [85, 50, 80], 607: [75, 50, 55], 608: [70, 30, 130], 609: [70, 30, 80], 701: [45, 20, 150], 702: [110, 50, 90], 703: [80, 25, 105], 704: [75, 25, 95]};
      // The mode's movement options (welcome message): strafe power (RCS
      // sideways thrust; 0 = none), speed_mod, friction_ratio (coasting).
      var _mode = null, _modeAt = 0;
      function MODE() {
        var now = Date.now();
        if (_mode && now - _modeAt < 1000) return _mode;
        var m = window.__synWelcome && window.__synWelcome.data && window.__synWelcome.data.mode || {};
        _modeAt = now;
        return (_mode = { strafe: +m.strafe > 0 ? Math.min(1, +m.strafe) : 0, speed: +m.speed_mod > 0 ? +m.speed_mod : 1, fric: +m.friction_ratio > 0 ? +m.friction_ratio : 1 });
      }
      A.mode = MODE;
      // Hull radius per ship (ships.rs): what a bolt has to pass to miss.
      var RAD = {101: 1.856, 201: 3.33, 202: 2.804, 301: 2.851, 302: 2.343, 303: 2.823, 304: 3.834, 401: 4.646, 402: 3.514, 403: 4.352, 404: 3.427, 405: 3.553, 406: 4.922, 501: 4.83, 502: 5.299, 503: 5.051, 504: 3.38, 505: 3.78, 506: 3.96, 507: 5.01, 508: 4.187, 601: 6.064, 602: 5.858, 603: 3.573, 604: 3.586, 605: 3.621, 613: 3.621, 606: 4.524, 607: 4.676, 608: 5.888, 609: 4.449, 701: 9.054, 702: 6.807, 703: 10.53, 704: 8.225};
      A.RAD = RAD;
      // A ship's real top speed, inertia and turn per tick, upgrades and mods
      // included: from the game's own ship object (ShipInstance) while it is
      // in view, else from its type and the upgrade levels in its status
      // packets, else the level-1 table above.
      var SPEC = { at: 0, map: {} };
      function shipSpec(id) {
        var now = Date.now();
        if (now - SPEC.at > 300) {
          SPEC.at = now; SPEC.map = {};
          try {
            var g = getGS(), sc = g && g[GN.scene], w = sc && sc[GN.world];
            var add = function(c) { if (c && c.status && c.status.id != null) { var sp = duSpec(c, g); if (sp) SPEC.map[c.status.id] = sp; } };
            if (w && Array.isArray(w.ships)) for (var i = 0; i < w.ships.length; i++) add(duCtl(w.ships[i]));
            add(g && g[GN.me]); add(sc && sc[GN.me]);
          } catch (e) {}
        }
        return id != null ? SPEC.map[id] || null : null;
      }
      // the mode's ship types (the game keeps them on its mode object)
      var REG = { mode: null, reg: null };
      function shipTypes() {
        var g = getGS(), m = g && g.mode;
        if (!m) return null;
        if (REG.mode !== m) {
          REG.mode = m; REG.reg = null;
          for (var k in m) { try { var v = m[k]; if (v && typeof v === "object" && v.types_by_code && Array.isArray(v.types)) { REG.reg = v; break; } } catch (e) {} }
        }
        return REG.reg;
      }
      function physOf(id, code) {
        var P = shipSpec(id), M = MODE();
        if (P) return { top: P.top, inr: P.inr, turn: P.turn, exact: true };
        var st = id != null ? _synStat[id] : null, reg = shipTypes(), T = reg && reg.types_by_code[code], sh = T && T.specs && T.specs.ship;
        if (sh && st && st.lv != null && T.level > 0) {
          var L = function(r, lv) { return typeof r === "number" ? r : r[0] + (r[1] - r[0]) * Math.min(lv, T.level) / T.level; }, sl = st.lv >>> 24 & 15, ag = st.lv >>> 28 & 15;
          return { top: .004 * L(sh.speed, sl) * M.speed, inr: Math.exp(Math.log(.5) / (3000 / L(sh.acceleration, ag))), turn: .15 * L(sh.rotation, ag) / 100, exact: true };
        }
        var d = ENG[code] || [ 100, 50, 90 ];
        return { top: .004 * d[0] * M.speed, inr: Math.exp(Math.log(.5) / (3000 / d[2])), turn: .15 * d[1] / 100, exact: false };
      }
      A.physOf = physOf;
      function engState(src, tr) {
        var id = src.id != null ? src.id : tr && tr.id, ph = physOf(id, src.code), sp = Math.hypot(src.vx, src.vy), M = MODE();
        // top speed: the ship's own, upgrades included, as measured from how
        // it gathers speed under thrust (tr.topEst); before that is known,
        // never slower than it has been seen going. On RCS (glide) the game
        // keeps the speed exactly unless it is above the ship's top speed.
        var est = ph.exact ? 0 : tr && tr.topEst || 0, top = ph.exact ? ph.top : est ? Math.max(est, ph.top) : Math.max(ph.top, sp, tr && tr.vtop || 0);
        return { x: src.x, y: src.y, vx: src.vx, vy: src.vy, r: src.r, aim: src.aim, up: src.up,
          glide: !!src.glide || !!(tr && tr.gInf && !src.up), side: src.side || 0, stun: src.stun || 0, M: M,
          top: top, gcap: ph.exact || est ? top * 1.01 : Math.max(top, sp), inr: ph.inr, turn: ph.turn,
          h: Math.atan2(src.vy, src.vx), sp: sp * 60, w: 0, ac: 0 };
      }
      function step(m, q, dt) {
        if (m === 4) {
          // (ShipPhysics.OIlII: knocked back, it neither turns nor steers;
          // gliding (RCS off) with no thrust it keeps its speed, slowed only
          // above top speed; strafing thrusts across the nose; coasting
          // brakes by inertia ^ friction_ratio)
          var n = dt * 60, M = q.M || MODE(), sd = M.strafe > 0 ? q.side || 0 : 0;
          if (!(q.stun > 0)) {
            var dd = Math.atan2(Math.sin(q.aim - q.r), Math.cos(q.aim - q.r));
            if (Math.abs(dd) < 5 * q.turn) q.r += dd * (1 - Math.pow(.8, n)); else q.r += (dd > 0 ? 1 : -1) * Math.min(Math.abs(dd), q.turn * n);
          }
          var f = Math.pow(q.inr, n);
          if (q.stun > 0 || q.glide && !q.up && !sd) {
            if (Math.hypot(q.vx, q.vy) > (q.gcap || q.top)) { q.vx *= f; q.vy *= f; }
            if (q.stun > 0) q.stun = Math.max(0, q.stun - n);
          } else {
            var tx = 0, ty = 0;
            if (q.up) { tx = q.top * Math.cos(q.r); ty = q.top * Math.sin(q.r); }
            if (sd) {
              tx -= q.top * Math.sin(q.r) * M.strafe * sd; ty += q.top * Math.cos(q.r) * M.strafe * sd;
              var tl = Math.hypot(tx, ty); if (tl > q.top) { tx = tx / tl * q.top; ty = ty / tl * q.top; }
            }
            var ii = q.up ? f : Math.pow(q.inr, n * M.fric);
            q.vx = tx + (q.vx - tx) * ii; q.vy = ty + (q.vy - ty) * ii;
          }
          q.x += q.vx * n; q.y += q.vy * n;
          return;
        }
        if ((m === 1 || m === 2) && q.w) { q.h += q.w * dt; q.w *= Math.exp(-dt / TAU[m]); }
        if (m === 3 && q.ac) { q.sp = Math.max(0, q.sp + q.ac * dt); q.ac *= Math.exp(-dt / TAU[3]); }
        q.x += Math.cos(q.h) * q.sp * dt; q.y += Math.sin(q.h) * q.sp * dt;
      }
      // The shot from o (own fire spot) with own velocity v (per tick) at
      // target state q (at fire time, mutated). Returns { deg, t, x, y, hit }:
      // heading, flight time and meeting point, or the closest pass.
      // (e: the bolt's extra speed along its own heading, per tick: see the fit
      // in __synAimVolley)
      function solve(o, v, q, m, S, k, e) {
        var life = laserLife(S), pg = null, prx = 0, pry = 0, best = null;
        e = e || 0;
        for (var t = DT; t <= life + 1e-9; t += DT) {
          step(m, q, DT);
          var rx = wrap(q.x - o.x) - 60 * k * v.x * t, ry = wrap(q.y - o.y) - 60 * k * v.y * t;
          var gap = Math.hypot(rx, ry) - S * (1 - Math.exp(-t / 2)) - 60 * e * t;
          if (gap <= 0) {
            var f = pg != null && pg - gap > 0 ? pg / (pg - gap) : 1;
            var ax = prx + (rx - prx) * f, ay = pry + (ry - pry) * f;
            return { deg: (Math.atan2(ay, ax) * 180 / Math.PI + 360) % 360, t: t - DT * (1 - f), x: q.x, y: q.y, hit: true };
          }
          if (!best || gap < best.gap) best = { gap: gap, deg: (Math.atan2(ry, rx) * 180 / Math.PI + 360) % 360, t: t, x: q.x, y: q.y, hit: false };
          pg = gap; prx = rx; pry = ry;
        }
        return best;
      }
      // Closest pass of a bolt fired at `deg` (to pick the whole degree).
      function missAt(deg, o, v, q, m, S, k, e) {
        var life = laserLife(S), c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), best = 1e9;
        e = e || 0;
        for (var t = DT; t <= life + 1e-9; t += DT) {
          step(m, q, DT);
          var D = S * (1 - Math.exp(-t / 2)) + 60 * e * t;
          var dx = wrap(q.x - o.x) - c * D - 60 * k * v.x * t, dy = wrap(q.y - o.y) - s * D - 60 * k * v.y * t;
          var d = Math.hypot(dx, dy);
          if (d < best) best = d;
        }
        return best;
      }
      A.solve = solve;
      // Per ship: turn rate and speed change, and the self-check (every ~0.1 s
      // each model predicts where the ship is now from ~0.4 s ago).
      window.__synAimStat = function(s) {
        if (s.id === myId()) { ownStat(s); if (document.hidden && A.pump && C.dodge) try { A.pump(true); } catch (e) {} }
        var tr = A.tracks[s.id];
        if (!tr || !s.alive) { A.tracks[s.id] = { id: s.id, x: s.x, y: s.y, vx: s.vx, vy: s.vy, ts: s.ts, w: 0, ac: 0, T: 0, hist: [], e: [0, 0, 0, 0, 0], n: 0, chk: -1, vtop: 0, r: null, up: false, glide: false, slide: 0 }; return; }
        tr.vtop = Math.max((tr.vtop || 0) * .999, Math.hypot(s.vx, s.vy));
        // packets arrive bunched, so the time between them comes from how far
        // the ship went at its speed (the arrival times only when it sits still)
        var sp0 = Math.hypot(tr.vx, tr.vy), sp1 = Math.hypot(s.vx, s.vy), dtR = (s.ts - tr.ts) / 1000;
        var dt = sp0 + sp1 > .1 ? Math.hypot(wrap(s.x - tr.x), wrap(s.y - tr.y)) / ((sp0 + sp1) * 30) : dtR;
        if (dt < .008 && dtR < .5) return;
        if (dt > .5 || dtR > 1) { tr.x = s.x; tr.y = s.y; tr.vx = s.vx; tr.vy = s.vy; tr.ts = s.ts; tr.hist = []; tr.T = 0; tr.chk = -1; return; }
        if (sp0 > .05 && sp1 > .05) {
          var dh = Math.atan2(s.vy, s.vx) - Math.atan2(tr.vy, tr.vx);
          dh = Math.atan2(Math.sin(dh), Math.cos(dh));
          tr.w = tr.w * .6 + Math.max(-6, Math.min(6, dh / dt)) * .4;
        } else tr.w *= .5;
        tr.ac = tr.ac * .6 + Math.max(-400, Math.min(400, (sp1 - sp0) * 60 / dt)) * .4;
        // Strafing (modes with RCS strafe): the server sends no strafe keys
        // for other ships, so a sideways push across the nose that the engine
        // (or coasting) can not explain is taken as one, as the bots do it
        var M = MODE(), slide = s.side || 0;
        if (!slide && M.strafe > 0 && tr.r != null && !(s.stun > 0)) {
          var phS = physOf(s.id, s.code), inr = phS.inr, nT = Math.max(1, dt * 60);
          var top = phS.exact ? phS.top : Math.max(phS.top, sp0), evx = tr.vx, evy = tr.vy;
          if (tr.up) { var ff = Math.pow(inr, nT), ttx = top * Math.cos(tr.r), tty = top * Math.sin(tr.r); evx = ttx + (evx - ttx) * ff; evy = tty + (evy - tty) * ff; }
          else if (!tr.glide) { var fc = Math.pow(inr, nT * M.fric); evx *= fc; evy *= fc; }
          var ax = (s.vx - evx) / nT, ay = (s.vy - evy) / nT, rr = s.angle * Math.PI / 180;
          var lat = -Math.sin(rr) * ax + Math.cos(rr) * ay, thr = .25 * (1 - inr) * top * M.strafe;
          slide = lat > thr ? 1 : lat < -thr ? -1 : tr.slide && lat * tr.slide > -.3 * thr ? tr.slide : 0;
        }
        // the ship's real top speed: under thrust the game moves its velocity
        // toward top along the nose each tick, v1 = v0 f + top (1 - f), so two
        // packets give top (upgrades included); and RCS (glide) when the flag
        // is not sent: engine off, yet no slowing down as coasting would
        var inrE = physOf(s.id, s.code).inr, nTE = Math.max(1, dt * 60);
        if (tr.code !== s.code) { tr.code = s.code; tr.topEst = 0; }
        if (tr.up && s.up && !(s.stun > 0) && tr.r != null && !slide) {
          var fE = Math.pow(inrE, nTE), rE = s.angle * Math.PI / 180, cE = Math.cos(rE), sE = Math.sin(rE);
          if (1 - fE > .03) {
            var v0E = tr.vx * cE + tr.vy * sE, v1E = s.vx * cE + s.vy * sE, eE = (v1E - v0E * fE) / (1 - fE);
            if (eE > .05 && eE < 3 && Math.abs(-s.vx * sE + s.vy * cE) < .5 * eE) tr.topEst = tr.topEst ? tr.topEst * .6 + eE * .4 : eE;
          }
        }
        if (s.up || s.glide || s.stun > 0 || sp0 < .05) tr.gInf = false;
        else {
          var fcE = Math.pow(inrE, nTE * M.fric), ratio = sp1 / sp0;
          if (1 - fcE > .01) { if (ratio > 1 - (1 - fcE) * .3) tr.gInf = true; else if (ratio < 1 - (1 - fcE) * .7) tr.gInf = false; }
        }
        if (tr.up !== !!s.up || tr.glide !== !!s.glide) tr.flagAt = tr.T;
        tr.slide = slide; tr.r = s.angle * Math.PI / 180; tr.up = !!s.up; tr.glide = !!s.glide;
        tr.x = s.x; tr.y = s.y; tr.vx = s.vx; tr.vy = s.vy; tr.ts = s.ts; tr.T += dt;
        tr.hist.push({ T: tr.T, x: s.x, y: s.y, vx: s.vx, vy: s.vy, w: tr.w, ac: tr.ac, r: s.angle * Math.PI / 180, aim: (s.steer || 0) * Math.PI / 180, up: !!s.up, code: s.code, glide: !!s.glide, side: slide, stun: s.stun || 0 });
        while (tr.hist.length && tr.T - tr.hist[0].T > .8) tr.hist.shift();
        if (tr.T - tr.chk < .1) return;
        var e = null;
        for (var i = 0; i < tr.hist.length && tr.T - tr.hist[i].T >= .35; i++) e = tr.hist[i];
        if (!e) return;
        var H = tr.T - e.T, n = Math.max(1, Math.round(H / DT));
        for (var m = 0; m < 5; m++) {
          var q = m === 4 ? engState(e, tr) : stateOf(e.x, e.y, e.vx, e.vy, e.w, e.ac);
          for (var j = 0; j < n; j++) step(m, q, H / n);
          var err = Math.hypot(wrap(s.x - q.x), wrap(s.y - q.y));
          tr.e[m] = tr.n ? tr.e[m] * .85 + err * .15 : err;
        }
        tr.n++; tr.chk = tr.T;
      };
      function modelOf(tr) {
        if (!tr) return 0;
        // the engine model follows the game's own physics from the ship's
        // keys (thrust, RCS, strafe), which the packets carry exactly: it
        // leads just after they change (the other models still remember the
        // old motion) and whenever it fits as well as they do
        if (!window.__synAimNoEngine && tr.n >= 1) {
          if (tr.flagAt != null && tr.T - tr.flagAt < .8) return 4;
          var lo = Math.min(tr.e[0], tr.e[1], tr.e[2], tr.e[3]);
          if (tr.e[4] <= lo * 1.25 + .05) return 4;
        }
        if (tr.n < 6) return 0;
        var m = 1, top = window.__synAimNoEngine ? 4 : 5;
        for (var i = 2; i < top; i++) if (tr.e[i] < tr.e[m]) m = i;
        return tr.e[m] < tr.e[0] * .8 ? m : 0;
      }
      // Own ship: energy (level, refill rate, full bar) and turn rate.
      function ownStat(s) {
        var sh = A.ship, my = A.my;
        if (sh.code !== s.code) { sh.code = s.code; sh.maxRec = 0; sh.maxVol = 0; sh.genMax = 0; sh.regen = 0; A.gun.n = 0; A.gun.fwd = 0; my.turn = 0; A.smallS = 0; A.smallAt = 0; A.bigPer = 0; A.fit = null; A.kN = 0; A.k = 1; A.c = 0; A.p = 0; }
        // (your velocity by game tick: a volley is matched to the state before it)
        A.vh.push([s.tick, s.vx, s.vy]); if (A.vh.length > 40) A.vh.shift();
        if (typeof s.gen === "number") {
          // refill rate over a quarter second or more of steady rise (packets
          // arrive bunched; a shot or a full bar starts the window again)
          if (my.gen == null || s.gen <= my.gen) my.gh = [];
          my.gh = my.gh || [];
          my.gh.push([s.ts, s.gen]);
          var g0 = my.gh[0];
          if (s.ts - g0[0] >= 250) {
            var r = (s.gen - g0[1]) / ((s.ts - g0[0]) / 1000);
            if (r > 0 && r < 2000) sh.regen = sh.regen ? sh.regen * .7 + r * .3 : r;
            my.gh = [[s.ts, s.gen]];
          }
          if (s.gen > sh.genMax) sh.genMax = s.gen;
          my.gen = s.gen; my.genTs = s.ts;
        }
        my.hist.push([s.ts, s.angle]);
        while (my.hist.length > 2 && s.ts - my.hist[1][0] >= 250) my.hist.shift();
        var h0 = my.hist[0];
        if (s.ts - h0[0] >= 200) {
          var rate = Math.abs(sdiff(s.angle, h0[1])) / ((s.ts - h0[0]) / 1000);
          if (rate < 1500) my.turn = Math.max(my.turn * .998, rate);
        }
      }
      // Our volleys: laser speed, inherited drift, the gun's spot on the hull,
      // what one volley costs (a shot costs its damage) and when the biggest
      // gun fired.
      window.__synAimVolley = function(b) {
        var me = myId();
        if (me == null || b[1] !== me) return;
        var dv = new DataView(b.buffer, b.byteOffset, b.byteLength), bestO = -1, bestD = -1, sum = 0, now = Date.now(), sh = A.ship;
        for (var o = 8; o + 32 <= b.length; o += 32) { var d = b[o + 31]; sum += d; if (d > bestD) { bestD = d; bestO = o; } }
        if (bestO < 0) return;
        if (bestD > sh.maxRec) sh.maxRec = bestD;
        if (sum > sh.maxVol) sh.maxVol = sum;
        // Ships with guns of two kinds (the Condor's big gun and its quicker,
        // slower-flying side guns, the A-Speedster...): the small guns' speed
        // (by damage), and how often the big gun goes, so each shot can be led
        // for the gun that fires it
        var sS = 0, sW = 0;
        for (var o2 = 8; o2 + 32 <= b.length; o2 += 32) {
          var d2 = b[o2 + 31], sp2 = dv.getFloat32(o2 + 20, true);
          if (d2 < sh.maxRec * .9 && sp2 > 10 && sp2 < 2000) { sS += sp2 * Math.max(1, d2); sW += Math.max(1, d2); }
        }
        if (sW > 0) { A.smallS = A.smallS ? A.smallS * .7 + sS / sW * .3 : sS / sW; A.smallAt = now; }
        if (bestD >= sh.maxRec * .9) {
          var gap = A.lastBigAt ? now - A.lastBigAt : 0;
          // the big gun's reload: near the SHORTEST gap between its shots (a
          // shorter gap pulls it 30% of the way, so one shortened by bunched
          // packets doesn't stick; longer ones let it creep up 2%). It used
          // to average the gaps, and a ship short of energy fires every ~3 s,
          // so it learnt a 3 s "reload" (the Speedster's is 1 s) and then
          // held its fire (and led for the small guns) that long.
          if (gap > 150 && gap < 4000) A.bigPer = !A.bigPer ? gap : gap < A.bigPer ? A.bigPer * .7 + gap * .3 : Math.min(A.bigPer * 1.02, gap);
          A.lastBigAt = now; A.bigShots++;
        }
        var S = dv.getFloat32(bestO + 20, true), dx = dv.getFloat32(bestO + 12, true), dy = dv.getFloat32(bestO + 16, true);
        // (the biggest gun's speed: its shots are the ones that matter most)
        if (bestD < sh.maxRec * .9) return;
        if (S > 10 && S < 2000) A.speed = S;
        var my = _synStat[me];
        if (!my || now - my.ts > 400) return;
        // What a shot takes from the ship: d = k v + (c + p (v.u)) u, v your
        // velocity BEFORE the shot (from the state of the tick before it: the
        // latest one may already carry the shot's recoil), u the bolt's
        // heading. c is a push along the shot (recoil the server applies
        // before the bolt leaves: the X-3's big gun has 200), p a share of
        // only the speed along it. Fitted over recent big shots (least
        // squares, held near k 1, c 0, p 0 until the shots tell them apart:
        // flying straight ahead k and p can't be told apart; gliding they can).
        var vt = dv.getUint32(4, true), pre = null;
        for (var hi = A.vh.length - 1; hi >= 0; hi--) if (A.vh[hi][0] < vt) { pre = A.vh[hi]; break; }
        var pvx = pre ? pre[1] : my.vx, pvy = pre ? pre[2] : my.vy, la = dv.getFloat32(bestO + 26, true), ux = Math.cos(la), uy = Math.sin(la);
        if (isFinite(la) && isFinite(dx) && isFinite(dy)) {
          var F = A.fit || (A.fit = { m: [0, 0, 0, 0, 0, 0], b: [0, 0, 0], n: 0 }), vu = pvx * ux + pvy * uy;
          // basis vectors: v, u, (v.u) u; their dot products, decayed per shot
          var B = [[pvx, pvy], [ux, uy], [vu * ux, vu * uy]], M = F.m, R = F.b, dec = .95;
          for (var z = 0; z < 6; z++) M[z] *= dec;
          for (z = 0; z < 3; z++) R[z] *= dec;
          var ij = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]];
          for (z = 0; z < 6; z++) M[z] += B[ij[z][0]][0] * B[ij[z][1]][0] + B[ij[z][0]][1] * B[ij[z][1]][1];
          for (z = 0; z < 3; z++) R[z] += B[z][0] * dx + B[z][1] * dy;
          F.n++;
          var lam = .02, a11 = M[0] + lam, a12 = M[1], a13 = M[2], a22 = M[3] + lam, a23 = M[4], a33 = M[5] + lam;
          var r1 = R[0] + lam, r2 = R[1], r3 = R[2];
          var det = a11 * (a22 * a33 - a23 * a23) - a12 * (a12 * a33 - a23 * a13) + a13 * (a12 * a23 - a22 * a13);
          if (Math.abs(det) > 1e-9) {
            var kq = (r1 * (a22 * a33 - a23 * a23) - a12 * (r2 * a33 - a23 * r3) + a13 * (r2 * a23 - a22 * r3)) / det;
            var cq = (a11 * (r2 * a33 - a23 * r3) - r1 * (a12 * a33 - a23 * a13) + a13 * (a12 * r3 - r2 * a13)) / det;
            var pq = (a11 * (a22 * r3 - r2 * a23) - a12 * (a12 * r3 - r2 * a13) + r1 * (a12 * a23 - a22 * a13)) / det;
            if (isFinite(kq) && isFinite(cq) && isFinite(pq)) { A.k = Math.max(0, Math.min(1.5, kq)); A.c = Math.max(-5, Math.min(5, cq)); A.p = Math.max(-1.5, Math.min(1.5, pq)); A.kN++; }
          }
        }
        if (now - my.ts < 120) {
          var ds = (now - my.ts) / 1000, a = my.angle * Math.PI / 180;
          var rx = wrap(dv.getFloat32(bestO, true) - my.x - my.vx * 60 * ds), ry = wrap(dv.getFloat32(bestO + 4, true) - my.y - my.vy * 60 * ds);
          var fw = rx * Math.cos(a) + ry * Math.sin(a), lat = -rx * Math.sin(a) + ry * Math.cos(a);
          if (Math.abs(lat) < 3 && fw > -1 && fw < 30) { A.gun.fwd = A.gun.n ? A.gun.fwd * .8 + fw * .2 : fw; A.gun.n++; }
        }
      };
      // When a command sent now lands: the state's real age (its server time,
      // not when it arrived) plus the round trip. Other ships' states come
      // only when their keys change, and with the keys known the game's
      // physics flies them on exactly, so up to 2.5 s is followed (it was cut
      // at 0.6 s, which put a ship that coasted for a second well behind
      // where it was).
      function lead(s) { return Math.min(2.5, Math.max(0, (synAge(s) + ping()) / 1000)); }
      function own() {
        var me = myId();
        if (me == null) return null;
        var s = _synStat[me];
        if (s && s.alive && Date.now() - s.ts < 500) {
          // where you will be when the shot leaves, and how fast you will be
          // going (the bolt takes a share of that): your ship flown on by the
          // game's physics with the keys being sent now, so RCS off (glide),
          // strafing, braking and knock-back count, not a straight line
          var L = lead(s), w = A.sentWord != null ? A.sentWord : A.flags != null && A.userDeg != null ? A.flags + A.userDeg : null;
          var q = engState({ id: s.id, x: s.x, y: s.y, vx: s.vx, vy: s.vy, r: s.angle * Math.PI / 180, aim: (s.steer || 0) * Math.PI / 180, up: !!s.up, code: s.code, glide: s.glide, side: s.side, stun: s.stun }, A.tracks[me]);
          if (w != null) { q.aim = (w % 4096 % 360) * Math.PI / 180; q.up = (w & 4096) !== 0; q.glide = (w & 16384) !== 0; q.side = w & 32768 ? 1 : w & 65536 ? -1 : 0; }
          for (var i = 0, n = Math.max(1, Math.round(L / DT)); i < n; i++) step(4, q, L / n);
          // (and how fast the nose is still turning then, per tick)
          var q1 = copyQ(q); step(4, q1, 1 / 60);
          return { id: me, x: q.x, y: q.y, v: { x: q.vx, y: q.vy }, r: q.r, w: Math.atan2(Math.sin(q1.r - q.r), Math.cos(q1.r - q.r)), s: s };
        }
        var gs = getGS(), st = gs && getMyStatus(gs);
        return st && st.alive !== false ? { id: me, x: st.x, y: st.y, v: { x: 0, y: 0 }, s: null } : null;
      }
      // (for checks: a ship's chosen model and where it puts the ship T s from its last packet)
      A.predict = function(id, T) {
        var s = _synStat[id], tr = A.tracks[id]; if (!s) return null;
        var m = modelOf(tr), q = m === 4 ? engState({ id: s.id, x: s.x, y: s.y, vx: s.vx, vy: s.vy, r: s.angle * Math.PI / 180, aim: (s.steer || 0) * Math.PI / 180, up: !!s.up, code: s.code, glide: s.glide, side: s.side || tr && tr.slide || 0, stun: s.stun }, tr) : stateOf(s.x, s.y, s.vx, s.vy, tr ? tr.w : 0, tr ? tr.ac : 0);
        for (var i = 0, n = Math.max(1, Math.round(T / DT)); i < n; i++) step(m, q, T / n);
        return { m: m, e: tr && tr.e.map(function(x) { return +x.toFixed(3); }), x: q.x, y: q.y, vx: q.vx, vy: q.vy, sp: q.sp };
      };
      function onScreen(x, y) {
        var cam = getActiveCamera();
        if (!cam) return true;
        var p = worldToScreenPx(cam, x, y, getGS());
        return !!p && p.x > -20 && p.y > -20 && p.x < innerWidth + 20 && p.y < innerHeight + 20;
      }
      // Enemies we may shoot, with where they are from us.
      function enemies(me) {
        var wm = window.__synWelcome && window.__synWelcome.data && window.__synWelcome.data.mode, myTeam = null, out = [], now = Date.now();
        // teammates count in team games only (survival also carries a
        // "friendly" index, the same for everyone)
        if (wm && (wm.id === "team" || Array.isArray(wm.teams) && wm.teams.length > 1)) myTeam = typeof window.__synMyTeam === "number" ? window.__synMyTeam : _aegisTeamOf[me.id];
        var tag = window.__SYN_TAG || "≜ ";
        for (var id in _synStat) {
          var s = _synStat[id];
          if (!s.alive || s.inv || synAge(s, now) > 2500 || s.id === me.id) continue;
          if (typeof myTeam === "number" && _aegisTeamOf[s.id] === myTeam) continue;
          var nm = _aegisNames[s.id];
          if (nm && nm.indexOf(tag) === 0 || window.__synProfiles && window.__synProfiles[s.id]) continue;
          var dx = wrap(s.x - me.x), dy = wrap(s.y - me.y);
          out.push({ s: s, d: Math.hypot(dx, dy), deg: Math.atan2(dy, dx) * 180 / Math.PI });
        }
        return out;
      }
      // The shot at one ship: target moved to fire time by its best model,
      // fired from the gun's spot, rounded to the better whole degree.
      function shotAt(me, s, S, k, exact) {
        var L = lead(s), tr = A.tracks[s.id], m = modelOf(tr);
        // (only the engine model knows the keys; the fitted ones drift off sooner)
        if (m !== 4) L = Math.min(L, 1);
        var q = m === 4 ? engState({ id: s.id, x: s.x, y: s.y, vx: s.vx, vy: s.vy, r: s.angle * Math.PI / 180, aim: (s.steer || 0) * Math.PI / 180, up: !!s.up, code: s.code, glide: s.glide, side: s.side || tr && tr.slide || 0, stun: s.stun }, tr) : stateOf(s.x, s.y, s.vx, s.vy, m ? tr.w : 0, m ? tr.ac : 0);
        for (var i = 0, n = Math.max(1, Math.round(L / DT)); i < n; i++) step(m, q, L / n);
        // (the push along the shot depends on its heading: solved for the
        // heading to the target, then again for the heading found)
        var cc = A.kN ? A.c || 0 : 0, pp = A.kN ? A.p || 0 : 0;
        function push(deg) { var a = deg * Math.PI / 180; return cc + pp * (me.v.x * Math.cos(a) + me.v.y * Math.sin(a)); }
        var q0 = copyQ(q), o = { x: me.x, y: me.y }, e = push(Math.atan2(wrap(q0.y - me.y), wrap(q0.x - me.x)) * 180 / Math.PI);
        var r = solve(o, me.v, copyQ(q0), m, S, k, e);
        if (!r) return null;
        if (cc || pp) { var e1 = push(r.deg); if (Math.abs(e1 - e) > 1e-4) { e = e1; r = solve(o, me.v, copyQ(q0), m, S, k, e) || r; } }
        var fw = A.gun.n >= 2 ? A.gun.fwd : 0;
        if (fw > .3) {
          o = { x: me.x + Math.cos(r.deg * Math.PI / 180) * fw, y: me.y + Math.sin(r.deg * Math.PI / 180) * fw };
          r = solve(o, me.v, copyQ(q0), m, S, k, e) || r;
        }
        r.model = m; r.o = o; r.p = { x: q0.x, y: q0.y }; r.push = e;
        r.dist = S * (1 - Math.exp(-r.t / 2)) + 60 * e * r.t;
        if (exact) {
          var lo = Math.floor(r.deg), hi = lo + 1;
          r.ideg = (missAt(lo, o, me.v, copyQ(q0), m, S, k, e) <= missAt(hi, o, me.v, copyQ(q0), m, S, k, e) ? lo : hi) % 360;
        }
        return r;
      }
      // (its two triggers, each on its own switch: holding its key, firing)
      function active() {
        return featOn("aim") && A.keyHeld || featOn("aimfire") && A.userFire;
      }
      // The speed to lead for: the big gun's, unless the ship also has small
      // guns of another speed and the big gun will not go with the next shot
      // (still reloading, or the bar can not pay for it); then theirs.
      // The speed to lead for: always the biggest gun's (the side guns are
      // left to fly where they will), measured from your own volleys, else
      // your ship's own number with its upgrades (the game's ShipInstance).
      function bigSpeed() {
        if (A.speed > 10) return A.speed;
        var P = shipSpec(myId());
        return P && P.S > 10 ? P.S : 160;
      }
      function gunSpeed(now) { A.gunKind = "big"; return bigSpeed(); }
      // Pick, confirm and keep the lock; choose who this shot goes to.
      // Q: lock at once on the enemy nearest the cursor (or, with none on
      // screen, nearest the ship)
      function snapPick(me, list, R) {
        var cam = getActiveCamera(), gs = getGS(), best = null, bd = 1e9;
        list.forEach(function(e) {
          var p = cam && worldToScreenPx(cam, e.s.x, e.s.y, gs);
          if (!p || p.x < 0 || p.y < 0 || p.x > innerWidth || p.y > innerHeight) return;
          var d = Math.hypot(p.x - drag.real.x, p.y - drag.real.y);
          if (d < bd) { bd = d; best = e; }
        });
        if (best) return best;
        list.forEach(function(e) { if (e.d <= R * 1.6 && e.d < bd) { bd = e.d; best = e; } });
        return best;
      }
      function update() {
        var now = Date.now(), me = own(), user = active(), forced = !user && A.forceLock != null ? A.forceLock : null, act = user || forced != null;
        A.aim = null; A.shot = null; A.fire = false; A.lastSolve = null; A.forced = forced != null;
        if (user) A.graceUntil = now + 400;
        if (!me || A.userDeg == null && forced == null || (!act && now > A.graceUntil)) { A.lock = null; A.cand = null; A.engaged = false; return; }
        var S = gunSpeed(now), k = A.kN ? A.k : 1, R = reach(bigSpeed()), list = enemies(me), byId = {};
        list.forEach(function(e) { byId[e.s.id] = e; });
        var L = null;
        if (forced != null) {
          // the autopilot's fight: its target, no confirming
          A.lock = byId[forced] ? forced : null; A.cand = null; L = byId[forced] || null;
        } else {
          // the lock goes when its ship dies, shields up, or is far off
          L = A.lock != null ? byId[A.lock] : null;
          if (A.lock != null && (!L || L.d > R * 2.6 || C.targets === "screen" && !onScreen(L.s.x, L.s.y))) { A.lock = null; L = null; }
          if (C.qsnap && A.keyHeld && C.act !== "fire") {
            if (A.snap || A.lock == null) {
              var sp = snapPick(me, list, R);
              if (sp) { A.lock = sp.s.id; L = sp; A.snap = false; }
            }
            A.cand = null;
          } else {
            // who the cursor (or the screen) offers
            var pick = null, ps = 1e9;
            list.forEach(function(e) {
              var ad = angDiff(e.deg, A.userDeg), sc;
              if (C.targets === "screen") {
                if (!onScreen(e.s.x, e.s.y)) return;
                sc = e.d + ad * .25 + (e.d > R * 1.1 ? 100 : 0);
              } else {
                if (e.d > R * 1.6 || ad > C.cone && e.d > 6) return;
                sc = ad + e.d * .15;
              }
              if (e.s.id === A.lock) sc -= 15;
              if (sc < ps) { ps = sc; pick = e; }
            });
            // firing with no one near the cursor: the nearest enemy in reach,
            // as Q picks (2.6.1: the cone alone missed too often)
            if (!pick && A.lock == null && A.userFire && !A.keyHeld && C.targets !== "screen") pick = snapPick(me, list, R) || null;
            // confirm: the same ship has to stay picked for the confirm time; a
            // locked ship is only swapped for one the cursor sits on that long
            if (user) {
              var want = pick && pick.s.id !== A.lock ? pick.s.id : null;
              if (A.lock != null && C.targets === "screen") want = null;
              if (want != null) {
                if (A.cand !== want) { A.cand = want; A.candSince = now; }
                if (now - A.candSince >= C.confirm || A.lock == null && C.confirm <= 0) { A.lock = want; A.cand = null; L = byId[want]; }
              } else A.cand = null;
            }
          }
        }
        A.engaged = act && A.lock != null;
        if (!L) return;
        // the shot: the lock, or while it is out of reach any enemy in reach
        var r = shotAt(me, L.s, S, k, true), shot = L;
        if (r && !r.hit && C.others) {
          var best = null;
          list.forEach(function(e) {
            if (e === L || e.d > R * 1.05) return;
            var rr = shotAt(me, e.s, S, k, false);
            if (rr && rr.hit && (!best || rr.t < best.r.t)) best = { e: e, r: rr };
          });
          if (best) { shot = best.e; r = shotAt(me, best.e.s, S, k, true); }
        }
        if (!r) return;
        A.shot = shot.s.id;
        A.aim = r.ideg;
        // the nose: where the ship will point when this command lands. The
        // window is the target's own hull (three quarters of its radius) as
        // seen from here, so a small ship far off asks for a finer nose.
        var hull = (RAD[shot.s.code] || HULL / .75) * .75;
        var ms = me.s, aligned = false, tol = Math.max(.6, Math.atan2(hull, Math.max(r.dist, 1)) * 180 / Math.PI);
        // ship playbook: Mercury holds its front pulse until the nose is near
        // the middle of the target (3 seeds against a Condor: 8.1 -> 12.6
        // damage/s; the same tried on the Howler and the X-3 lost damage)
        var careful = AIM_CAREFUL[A.ship.code];
        if (careful && (C.autofire === "big" || !need())) tol = Math.max(.6, tol * careful);
        // Where the nose really is when the command lands: our ship flown on
        // in the game's physics with the keys being sent (own()). The nose
        // eases into its last few degrees (a fifth of the gap each tick), so
        // assuming it turns at full rate all the way called shots "aligned"
        // that left while it was still turning, and missed.
        if (me.r != null) aligned = angDiff(me.r * 180 / Math.PI, r.deg) <= tol;
        // Steady shots (from the Duel Pilot's recorded duels: shots that left
        // with the nose still swinging across the target hit 53-73%, steady
        // ones 80-96%): the nose still on the shot 3 ticks on, and had the
        // press landed 6 ticks early (it reaches the server a few ticks
        // either side of when it's meant to); past 10 away, not straight after
        // a swing of 40 deg or more in the last 0.4 s.
        var rh = A.rh || (A.rh = []);
        if (me.r != null) { rh.push({ t: now, r: me.r }); while (rh.length && now - rh[0].t > 600) rh.shift(); }
        if (aligned && C.steady && me.r != null && me.w != null) {
          var wd = me.w * 180 / Math.PI;
          if (angDiff(me.r * 180 / Math.PI + 3 * wd, r.deg) > tol * 1.6 || angDiff(me.r * 180 / Math.PI - 6 * wd, r.deg) > tol * 1.6) { aligned = false; A.steadyHeld = (A.steadyHeld || 0) + 1; }
          else if (r.dist > 10) for (var rk = 0; rk < rh.length; rk++) if (now - rh[rk].t < 400 && angDiff(me.r * 180 / Math.PI, rh[rk].r * 180 / Math.PI) > 40) { aligned = false; A.steadyHeld = (A.steadyHeld || 0) + 1; break; }
        }
        else if (ms) {
          var d = sdiff(r.deg, ms.angle), turn = Math.max(A.my.turn, 40) * lead(ms);
          var face = Math.abs(d) <= turn ? r.deg : ms.angle + (d > 0 ? turn : -turn);
          aligned = angDiff(face, r.deg) <= tol;
        }
        A.fire = fireWanted(r.hit && aligned, now);
        A.lastSolve = { target: shot.s.id, lock: A.lock, deg: r.deg, hit: r.hit, t: r.t, ix: r.x, iy: r.y, px: r.p.x, py: r.p.y, ox: r.o.x, oy: r.o.y, S: S, k: k, model: r.model, aligned: aligned, w: me.w, fw: A.gun.n >= 2 ? A.gun.fwd : 0 };
      }
      var AIM_CAREFUL = { 402: .6 };
      // Energy the next full volley needs (the biggest gun with the rest).
      function need() {
        var sh = A.ship;
        if (!sh.maxVol) return 0;
        return sh.genMax > 0 ? Math.min(sh.maxVol, sh.genMax * .97) : sh.maxVol;
      }
      // (projected from the last status by its age and a quarter of the ping,
      // not the whole ping: in a recorded duel the whole ping read 84 while
      // the server had 77-83, and those presses fired the side guns alone)
      function energyAt() {
        var my = A.my;
        if (my.gen == null) return null;
        return Math.min(A.ship.genMax || 1e9, my.gen + (A.ship.regen || 0) * Math.max(0, (Date.now() - my.genTs + ping() * .25) / 1000));
      }
      A.need = need; A.energyAt = energyAt;
      function fireWanted(onTarget, now) {
        var P = A.pulse;
        if (!A.engaged) { P.on = false; return false; }
        if (C.autofire === "off") return A.forced ? onTarget : A.userFire && (!C.gate || onTarget);
        // any shot: no holding back: on the target it fires, and your own
        // fire is never held (the side guns go whenever there's energy)
        if (C.autofire === "all") { P.on = false; return onTarget || A.userFire; }
        if (!need()) { P.on = false; return onTarget; }
        // biggest shot: one short press once the bar pays for the volley; let go
        // the moment the nose leaves the target (a press held on would fire
        // the volley wherever the nose had swung to by the time it went)
        if (P.on) {
          if (A.lastBigAt > P.big0) { P.on = false; P.cool = now + 120; }
          else if (!onTarget) { P.on = false; P.cool = now; }
          // (a short press: held on, the side guns come back while the volley's
          // report is still on its way and fire on their own)
          else if (now - P.start > 50) { P.on = false; P.cool = now + ping() + 200; }
          return P.on;
        }
        var e = energyAt();
        if (onTarget && now >= P.cool && e != null && e >= need()) { P.on = true; P.start = now; P.big0 = A.lastBigAt; }
        return P.on;
      }
      function rawSend(n) {
        var ws = A.ws && A.ws.readyState === 1 ? A.ws : window.__synGameWS;
        if (!ws || ws.readyState !== 1) return;
        try { if (window.__synCtlSend) window.__synCtlSend(ws, A.numeric ? n : String(n)); else Object.getPrototypeOf(ws).send.call(ws, A.numeric ? n : String(n)); } catch (e) {}
      }
      function compose() { return (A.flags - (A.flags & 8192)) + (A.fire ? 8192 : 0) + A.aim; }
      function userWord() { return A.flags + A.userDeg; }
      // The autopilot's word (window.__synPilot), when it is flying.
      function pilotWord() { var P = window.__synPilot; return P && P.on && P.alive && P.ctl != null ? P.ctl : null; }
      // What goes out: the autopilot steers; the assist takes the shot whenever
      // it has one (your lock, or the autopilot's fight); null = the game's own.
      function baseWord() {
        var pw = pilotWord();
        if (pw == null) { var dw = duelWord(); if (dw != null) return dw; }
        if (pw == null) return A.engaged && A.aim != null ? compose() : null;
        if (A.engaged && A.aim != null && A.lastSolve && A.lastSolve.hit) return (pw - pw % 4096 - (pw & 8192)) + (A.fire ? 8192 : 0) + A.aim;
        return pw;
      }
      // (a dodge under way takes the movement keys of whatever goes out: your
      // own controls, the assist's aim or the autopilot's)
      function finalWord() {
        var w = baseWord(), P = pilotWord() == null && duelWord() != null ? null : DG.plan || KB.plan;
        if (!P) return w;
        var b = w != null ? w : A.flags != null && A.userDeg != null ? userWord() : statusWord();
        return b == null ? w : dodgeWord(b, P);
      }
      A.finalWord = finalWord;

      // ---- Dodge Assist ----
      // Enemy bolts in flight (type 100 volleys, dropped when they hit
      // something or run out) are followed along the game's laser flight.
      // When one is on course to hit your ship, the ways out are flown ahead
      // in the game's own ship physics from the moment a command sent now
      // reaches the server: thrust across the bolt's path either way, thrust
      // along your nose, the engine off, other headings. The best that clears
      // every bolt in flight is flown until the bolt has gone by; when none
      // clears, the one that gets furthest from them.
      var DG = { inc: [], plan: null, state: "off", why: "", n: 0, miss: 0, at: 0, hitIn: 0 };
      A.dodgeState = DG;
      function foe(id, me) {
        if (id === me) return false;
        var wm = window.__synWelcome && window.__synWelcome.data && window.__synWelcome.data.mode, myTeam = null;
        if (wm && (wm.id === "team" || Array.isArray(wm.teams) && wm.teams.length > 1)) myTeam = typeof window.__synMyTeam === "number" ? window.__synMyTeam : _aegisTeamOf[me];
        // (only teammates' bolts are harmless; a Syndicate-tagged player,
        // your own second tab included, hurts like anyone else)
        return !(typeof myTeam === "number" && _aegisTeamOf[id] === myTeam);
      }
      window.__synDodgeVolley = function(b) {
        try { duVolley(b); } catch (e) {}
        if (!C.dodge && !DU.on && !(window.__synInv && window.__synInv.on)) return;
        var me = myId();
        if (me == null || b[1] === me || !foe(b[1], me)) return;
        var my = _synStat[me];
        if (!my || !my.alive) return;
        var dv = new DataView(b.buffer, b.byteOffset, b.byteLength), now = Date.now(), t0 = now - ping() / 2;
        for (var o = 8; o + 32 <= b.length; o += 32) {
          if (b[o + 30] === 6) continue;                                        // a healing laser
          var S = dv.getFloat32(o + 20, true), x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true);
          if (!(S > 1) || Math.hypot(wrap(x - my.x), wrap(y - my.y)) > 150) continue;
          // (a bolt has a width: the game draws it in proportion to (damage / 10)^0.75, so
          // a big shot is cleared by its own half-width as well as the hull's radius)
          var dmgB = b[o + 31];
          DG.inc.push({ id: b[o + 24] | b[o + 25] << 8, t0: t0, x: x, y: y, vx: dv.getFloat32(o + 12, true), vy: dv.getFloat32(o + 16, true), a: dv.getFloat32(o + 26, true), S: S, life: laserLife(S) * 1000, dmg: dmgB, r: Math.min(3, .3 * Math.pow(dmgB / 10, .75)) });
        }
        if (DG.inc.length > 120) DG.inc.splice(0, DG.inc.length - 120);
        // (in a tab you are not looking at the browser runs timers only once
        // a second, but messages still arrive: there it runs on them)
        if (document.hidden) try { pump(true); } catch (e) {}
      };
      window.__synDodgeGone = function(id) { for (var i = DG.inc.length - 1; i >= 0; i--) if (DG.inc[i].id === id) DG.inc.splice(i, 1); };
      // where a bolt is at server time T (ms), null once it is spent
      function boltAt(L, T) {
        var a = (T - L.t0) / 1000;
        if (a < 0 || T - L.t0 > L.life) return null;
        var D = L.S * (1 - Math.exp(-a / 2));
        return { x: L.x + Math.cos(L.a) * D + 60 * L.vx * a, y: L.y + Math.sin(L.a) * D + 60 * L.vy * a };
      }
      function statusWord() {
        var me = myId(), s = me != null ? _synStat[me] : null;
        return s && s.alive ? Math.round(s.steer || 0) % 360 + (s.up ? 4096 : 0) : null;
      }
      function ctlOf(w) { return { aim: (w % 4096 % 360) * Math.PI / 180, up: (w & 4096) !== 0, glide: (w & 16384) !== 0, side: w & 32768 ? 1 : w & 65536 ? -1 : 0 }; }
      function planCtl(p, c) {
        if (p.side) return { aim: c.aim, up: p.up != null ? p.up : c.up, glide: false, side: p.side };
        if (p.stop) return { aim: c.aim, up: false, glide: false, side: 0 };
        return { aim: p.ang, up: true, glide: false, side: 0 };
      }
      function dodgeWord(b, p) {
        var deg = b % 4096 % 360, fl = b - b % 4096;
        fl = fl - (fl & 32768) - (fl & 65536) - (fl & 16384);
        if (p.side) { if (p.up != null) fl = fl - (fl & 4096) + (p.up ? 4096 : 0); return fl + (p.side > 0 ? 32768 : 65536) + deg; }
        fl -= fl & 4096;
        if (p.stop) return fl + deg;
        return fl + 4096 + Math.round(((p.ang * 180 / Math.PI) % 360 + 360) % 360) % 360;
      }
      // your ship as the server last told it (with its own keys)
      function ownEng() {
        var me = myId(), s = me != null ? _synStat[me] : null;
        if (!s || !s.alive || Date.now() - s.ts > 600) return null;
        var q = engState({ id: s.id, x: s.x, y: s.y, vx: s.vx, vy: s.vy, r: s.angle * Math.PI / 180, aim: (s.steer || 0) * Math.PI / 180, up: !!s.up, code: s.code, glide: s.glide, side: s.side, stun: s.stun }, A.tracks[me]);
        q.T = s.ts - ping() / 2; q.rad = RAD[s.code] || 3;
        return q;
      }
      // Closest any bolt comes to the hull (< 0: a hit) and when, flying
      // `pre` until the command lands at Tc and `post` after.
      function clearance(q0, pre, post, Tc, bolts, end) {
        var q = copyQ(q0), T = q0.T, worst = 1e9, at = 0, set = false;
        q.aim = pre.aim; q.up = pre.up; q.glide = pre.glide; q.side = pre.side;
        while (T < end) {
          if (!set && T >= Tc) { set = true; q.aim = post.aim; q.up = post.up; q.glide = post.glide; q.side = post.side; }
          step(4, q, 1 / 60); T += 1000 / 60;
          for (var i = 0; i < bolts.length; i++) {
            var p = boltAt(bolts[i], T);
            if (!p) continue;
            var d = Math.hypot(wrap(p.x - q.x), wrap(p.y - q.y)) - q.rad - (bolts[i].r || 0);
            if (d < worst) { worst = d; at = T; }
          }
        }
        return { gap: worst, at: at, x: q.x, y: q.y };
      }
      var HIT = .25, SAFE = .9, RELEASE = 1.4;
      function dodgeTick(force) {
        var now = Date.now();
        if (!force && now - DG.at < 30) return;
        DG.at = now;
        if (!C.dodge) { DG.plan = null; DG.state = "off"; if (!DU.on) DG.inc.length = 0; return; }
        if (!inGame()) { DG.plan = null; DG.state = "idle"; DG.inc.length = 0; return; }
        var pg = ping();
        DG.inc = DG.inc.filter(function(L) { return now - L.t0 < L.life + 60; });
        var q0 = ownEng(), w0 = baseWord();
        if (w0 == null && A.flags != null && A.userDeg != null) w0 = userWord();
        if (w0 == null) w0 = statusWord();
        var min = +C.dodgeMin || 0, bolts = DG.inc.filter(function(L) { return L.dmg >= min; });
        if (!q0 || w0 == null) { DG.plan = null; DG.state = q0 ? "watching" : "idle"; return; }
        if (!bolts.length) { if (!evade(q0, now)) { DG.plan = null; DG.state = "watching"; } return; }
        var end = 0;
        bolts.forEach(function(L) { end = Math.max(end, L.t0 + L.life); });
        end = Math.min(end, now + 2500);
        var Tc = now + pg / 2 + 12, c0 = ctlOf(w0), sent = A.sentWord != null ? ctlOf(A.sentWord) : c0;
        var base = clearance(q0, sent, c0, Tc, bolts, end);
        if (base.gap >= HIT) { if (!evade(q0, now)) { DG.plan = null; DG.state = "watching"; } return; }
        DG.hitIn = Math.max(0, base.at - now);
        // a dodge under way goes on while it still clears
        // A dodge under way stops the moment letting go would still clear the
        // bolt with room to spare (checked again every 30 ms on the ship's real
        // state), so the ship only moves as far as it needs to; otherwise it
        // goes on while it still clears.
        if (DG.plan && !DG.plan.ev) {
          if (clearance(q0, sent, c0, Tc, bolts, end).gap >= RELEASE) { DG.plan = null; DG.state = "watching"; return; }
          if (clearance(q0, sent, planCtl(DG.plan, c0), Tc, bolts, end).gap >= .3) { DG.state = "dodging"; return; }
        }
        // the ways out, in order: strafe away from the bolt (keeps the aim),
        // strafe the other way, thrust across its path (the side needing less
        // turn first), the engine off, thrust along the nose
        var hb = null, hd = 1e9;
        bolts.forEach(function(L) { var p = boltAt(L, base.at); if (p) { var d = Math.hypot(wrap(p.x - q0.x), wrap(p.y - q0.y)); if (d < hd) { hd = d; hb = L; } } });
        // (it moves the ship itself out of the way: turn and thrust, or cut the
        // engine; no strafing. The hull it has to clear is the game's own hit
        // circle for the ship, its type radius, whatever way the ship tilts)
        var ba = hb ? hb.a : q0.r, plans = [];
        {
          var a1 = ba + Math.PI / 2, a2 = ba - Math.PI / 2;
          if (Math.abs(sdiff(a1 * 180 / Math.PI, q0.r * 180 / Math.PI)) > Math.abs(sdiff(a2 * 180 / Math.PI, q0.r * 180 / Math.PI))) { var t = a1; a1 = a2; a2 = t; }
          plans.push({ ang: a1 }, { ang: a2 }, { stop: true }, { ang: q0.r });
          // (then every 30 degrees round, nearest the nose first)
          var more = [];
          for (var k = 0; k < 12; k++) more.push(q0.r + k * Math.PI / 6);
          more.sort(function(x, y) { return Math.abs(Math.atan2(Math.sin(x - q0.r), Math.cos(x - q0.r))) - Math.abs(Math.atan2(Math.sin(y - q0.r), Math.cos(y - q0.r))); });
          more.slice(1).forEach(function(x) { plans.push({ ang: x }); });
        }
        // every way out is scored: a clear margin, keeping away from where
        // the bolt came from (closing in makes the next one unescapable),
        // little turning; failing a clear margin, the one that clears by most
        // if it clears at all. (It is let go again as soon as it can be.)
        var pick = null, best = null, bg = .35, ps = -1e9, anyP = null, anyG = base.gap + .2, sx = hb ? hb.x : q0.x, sy = hb ? hb.y : q0.y;
        var d0 = Math.hypot(wrap(q0.x - sx), wrap(q0.y - sy));
        for (var i = 0; i < plans.length; i++) {
          var r = clearance(q0, sent, planCtl(plans[i], c0), Tc, bolts, end), pl = plans[i];
          if (r.gap >= SAFE) {
            var away = Math.hypot(wrap(r.x - sx), wrap(r.y - sy)) - d0;
            var turn = pl.ang != null ? Math.abs(Math.atan2(Math.sin(pl.ang - q0.r), Math.cos(pl.ang - q0.r))) / Math.PI : 0;
            var sc = Math.min(r.gap, 3) + .06 * Math.max(-25, Math.min(25, away)) - .6 * turn;
            if (sc > ps) { ps = sc; pick = pl; }
          } else if (r.gap > bg) { bg = r.gap; best = pl; }
          if (r.gap > anyG) { anyG = r.gap; anyP = pl; }
        }
        if (!pick) pick = best;
        // no clean way out: still fly the one that gets furthest from the bolts
        // (it may clear the side guns' bolts, and next time the ship is moving)
        if (!pick && anyP) { if (DG.state !== "trapped") DG.miss++; DG.plan = anyP; DG.state = "trapped"; DG.why = "best try"; return; }
        if (pick) {
          if (!DG.plan) DG.n++;
          DG.plan = pick; DG.state = "dodging";
          DG.why = (pick.stop ? "engine off" : "thrust " + Math.round(((pick.ang * 180 / Math.PI) % 360 + 360) % 360) + "°");
        } else {
          if (DG.state !== "trapped") DG.miss++;
          DG.plan = null; DG.state = "trapped";
        }
      }
      // Before the shot: an enemy close by with its nose on us. From a standstill
      // a fast bolt fired from close in can't be escaped (a slow-turning ship
      // needs ~0.4 s just to turn across its line), so while an enemy aims at
      // us the ship is kept moving across its line of fire, a little away from
      // it, switching sides every 0.9 to 1.8 s so its lead is wrong; when a
      // bolt comes, the dodge has speed to work with. Not while you fire.
      var EV = { side: 0, until: 0 };
      function aimedBy(me, q0) {
        var best = null, bd = 1e9, now = Date.now();
        for (var k in _synStat) {
          var s = _synStat[k];
          if (!s || !s.alive || s.id === me || now - s.ts > 700 || !foe(s.id, me)) continue;
          var dx = wrap(q0.x - s.x), dy = wrap(q0.y - s.y), d = Math.hypot(dx, dy);
          if (d > 80 || d < 1) continue;
          var err = Math.abs(sdiff(s.angle, Math.atan2(dy, dx) * 180 / Math.PI)), lat = d * Math.sin(Math.min(90, err) * Math.PI / 180);
          if (err < 35 && lat < q0.rad + 9 && d < bd) { bd = d; best = { d: d, a: Math.atan2(dy, dx) }; }
        }
        return best;
      }
      function evade(q0, now) {
        if (C.dodgePre !== true || A.userFire || A.forced) { EV.side = 0; return false; }
        var th = aimedBy(myId(), q0);
        if (!th) { EV.side = 0; return false; }
        if (!EV.side || now > EV.until) {
          if (!EV.side) { var a1 = th.a + Math.PI / 2, a2 = th.a - Math.PI / 2; EV.side = Math.abs(sdiff(a1 * 180 / Math.PI, q0.r * 180 / Math.PI)) <= Math.abs(sdiff(a2 * 180 / Math.PI, q0.r * 180 / Math.PI)) ? 1 : -1; }
          else EV.side = -EV.side;
          EV.until = now + 900 + Math.random() * 900;
        }
        if (!DG.plan || !DG.plan.ev) DG.ev = (DG.ev || 0) + 1;
        DG.plan = { ang: th.a + EV.side * (Math.PI / 2 - .3), ev: true }; DG.state = "evading"; DG.why = "off the line of fire";
        return true;
      }
      // ---- Knockback Recovery ----
      // A hit knocks the ship back: for the knocked-back ticks the server
      // turns and steers nothing (the status packet says how many are left),
      // so the knock itself can't be undone. What can be won is the time after:
      // the moment the server gives control back, the best counter is already
      // there (a command sent now lands half a ping later). The ways back are
      // flown ahead in the game's own ship physics from the knocked state:
      // RCS strafe either way with or without the engine (keeps your aim), the
      // engine along the nose, coasting, and (if allowed and you are not
      // firing) turning to thrust against the drift. The one that brings the
      // ship back to the way it was going before the hit soonest is flown
      // until it is (or 1.5 s); then your controls are yours again.
      var KB = { plan: null, state: "off", why: "", n: 0, act: false, pre: null, tgt: null, end: 0, gain: 0 };
      A.kbState = KB;
      function kbCost(q0, sent, ctl, Tc, tgt, T1) {
        var q = copyQ(q0), T = q0.T, set = false, cost = 0, n = 0;
        q.aim = sent.aim; q.up = sent.up; q.glide = sent.glide; q.side = sent.side;
        while (T < T1) {
          if (!set && T >= Tc) { set = true; q.aim = ctl.aim; q.up = ctl.up; q.glide = ctl.glide; q.side = ctl.side; }
          step(4, q, 1 / 60); T += 1000 / 60;
          if (T >= Tc) { var ex = q.vx - tgt.vx, ey = q.vy - tgt.vy; cost += ex * ex + ey * ey; n++; }
        }
        return n ? cost / n : 0;
      }
      function kbTick() {
        if (!C.kb) { KB.plan = null; KB.act = false; KB.state = "off"; return; }
        var me = myId(), s = me != null ? _synStat[me] : null, now = Date.now();
        if (!inGame() || !s || !s.alive || now - s.ts > 600) { KB.plan = null; KB.act = false; KB.state = "idle"; return; }
        if (!(s.stun > 0) && !KB.act) { KB.pre = { vx: s.vx, vy: s.vy }; KB.state = "watching"; KB.plan = null; return; }
        var q0 = ownEng(); if (!q0) return;
        if (s.stun > 0 && (!KB.act || KB.stun0 < s.stun)) {
          // a (new) knock: aim for the way it was going before
          if (!KB.act) KB.n++;
          KB.act = true; KB.tgt = KB.pre || { vx: 0, vy: 0 }; KB.end = 0; KB.aim0 = A.userDeg != null ? A.userDeg : s.steer;
        }
        KB.stun0 = s.stun || 0;
        var stunMs = (s.stun || 0) * 1000 / 60;
        // (it holds the ship only until control comes back: the counter sent
        // during the knock lands on the first tick you can steer, then your
        // controls are yours)
        if (!(s.stun > 0) && !KB.end) KB.end = now + ping() / 2 + 34;
        if (KB.end && now > KB.end) { KB.act = false; KB.plan = null; KB.state = "watching"; KB.pre = { vx: s.vx, vy: s.vy }; return; }
        var w0 = A.flags != null && A.userDeg != null ? userWord() : statusWord(); if (w0 == null) return;
        // (you steer somewhere new: that is yours, recovery steps aside)
        if (A.userDeg != null && KB.aim0 != null && Math.abs(sdiff(A.userDeg, KB.aim0)) > 45) { KB.act = false; KB.plan = null; KB.state = "watching"; return; }
        var pg = ping(), Tc = now + pg / 2 + 12, c0 = ctlOf(w0), sent = A.sentWord != null ? ctlOf(A.sentWord) : c0, T1 = Math.max(now, q0.T + stunMs) + 900;
        var plans = [ { ang: c0.aim, keep: true }, { stop: true } ];
        if (q0.M.strafe > 0) plans.push({ side: 1, up: true }, { side: 1, up: false }, { side: -1, up: true }, { side: -1, up: false });
        if (C.kbTurn !== false && !A.userFire && !A.engaged) {
          var ea = Math.atan2(KB.tgt.vy - q0.vy, KB.tgt.vx - q0.vx);
          [ 0, .5, -.5 ].forEach(function(o) { plans.push({ ang: ea + o }); });
        }
        var base = kbCost(q0, sent, c0, Tc, KB.tgt, T1), best = null, bc = base * .8;
        plans.forEach(function(p) {
          var c = kbCost(q0, sent, planCtl(p, c0), Tc, KB.tgt, T1);
          if (p.ang != null && !p.keep) c += base * .1 * Math.abs(Math.atan2(Math.sin(p.ang - c0.aim), Math.cos(p.ang - c0.aim))) / Math.PI;
          if (c < bc) { bc = c; best = p; }
        });
        KB.gain = base > 0 ? 1 - bc / base : 0;
        KB.plan = best;
        KB.state = s.stun > 0 ? "knocked" : best ? "recovering" : "watching";
        KB.why = !best ? "your controls are best" : best.side ? "RCS " + (best.side > 0 ? "left" : "right") + (best.up ? " + engine" : "") : best.stop ? "coasting" : best.keep ? "engine" : "thrust against the drift";
      }
      /*DUELCORE{*/
      // The duel brain: what to do this tick, from a plain description of the
      // fight (no game objects), so the same code flies the ship here and in
      // the offline duel simulator. Positions in world units, velocities per
      // 60 Hz tick, angles in radians, energy in the game's units. Everything
      // in the input is already moved on to when a command sent now lands.
      var DuelCore = (function() {
        var PI = Math.PI, TAU = 2 * PI, D2R = PI / 180;
        function sd(a, b) { return Math.atan2(Math.sin(a - b), Math.cos(a - b)); }
        function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
        function hy(x, y) { return Math.sqrt(x * x + y * y); }
        function wr(d, h) { if (!(h > 0)) return d; var s = 2 * h; d = ((d % s) + s) % s; return d > h ? d - s : d; }
        // The game's ship physics for one tick (ShipPhysics: the nose eases
        // towards the steering angle, its turn speed smoothed; knocked back it
        // neither turns nor steers and keeps its speed; RCS off (glide) with the
        // engine off it keeps its speed too, slowed only above top speed).
        function phys(q) {
          var dd = sd(q.aim, q.r), st = q.stun > 0;
          if (Math.abs(dd) < 5 * q.turn && !st) { var p = q.r; q.r += .2 * dd; q.w = q.r - p; }
          else { if (!st) q.w = .8 * (q.w || 0) + .2 * q.turn * (dd < 0 ? -1 : dd > 0 ? 1 : 0); q.r += q.w || 0; }
          var sdv = q.strafe > 0 ? q.side || 0 : 0, s = q.top, n = 0, a = 0;
          if (q.up) { n = s * Math.cos(q.r); a = s * Math.sin(q.r); }
          if (sdv) {
            n -= s * Math.sin(q.r) * q.strafe * sdv; a += s * Math.cos(q.r) * q.strafe * sdv;
            var l = hy(n, a); if (l > s) { n = n / l * s; a = a / l * s; }
          }
          var inr = q.up ? q.inr : Math.pow(q.inr, q.fric || 1);
          if (st || !q.up && !sdv && q.glide) {
            if (!st && hy(q.vx, q.vy) > q.top) { q.vx *= inr; q.vy *= inr; }
            if (st) q.stun = Math.max(0, q.stun - 1);
          } else { q.vx = q.vx * inr + n * (1 - inr); q.vy = q.vy * inr + a * (1 - inr); }
          q.x += q.vx; q.y += q.vy;
        }
        function copy(o) { var c = {}; for (var k in o) c[k] = o[k]; return c; }
        function life(S) { return S >= 100 ? -2 * Math.log(1 - 63 / S) : 2; }
        // where a bolt is t s after now (null once spent)
        function boltAt(b, t) {
          var tt = b.age + t;
          if (tt < 0 || tt > life(b.S)) return null;
          var D = b.S * (1 - Math.exp(-tt / 2));
          return { x: b.x + Math.cos(b.a) * D + 60 * b.vx * tt, y: b.y + Math.sin(b.a) * D + 60 * b.vy * tt };
        }
        // Closest any bolt comes to the hull flying `ctl` (gap < 0: a hit).
        function clearance(me, ctl, bolts, H, half) {
          var q = copy(me), worst = 1e9, at = 0;
          q.aim = ctl.aim; q.up = ctl.up; q.glide = ctl.glide; q.side = ctl.side || 0;
          for (var k = 1; k <= H; k++) {
            phys(q);
            for (var i = 0; i < bolts.length; i++) {
              var p = boltAt(bolts[i], k / 60);
              if (!p) continue;
              var d = hy(wr(p.x - q.x, half), wr(p.y - q.y, half)) - me.rad - (bolts[i].r || 0);
              if (d < worst) { worst = d; at = k / 60; }
            }
          }
          return { gap: worst, at: at, x: q.x, y: q.y, r: q.r };
        }
        // A straight-line lead (for prefiring at where a ship should be).
        function lead(o, ov, k, p, pv, S) {
          var t = .2;
          for (var i = 0; i < 8; i++) {
            var rx = p.x + pv.x * 60 * t - o.x - ov.x * 60 * k * t, ry = p.y + pv.y * 60 * t - o.y - ov.y * 60 * k * t, d = hy(rx, ry);
            t = d >= S * .999 ? life(S) : -2 * Math.log(1 - d / S);
          }
          var rx2 = p.x + pv.x * 60 * t - o.x - ov.x * 60 * k * t, ry2 = p.y + pv.y * 60 * t - o.y - ov.y * 60 * k * t;
          return { a: Math.atan2(ry2, rx2), t: t, d: hy(rx2, ry2) };
        }
        function create(seed) {
          var s = (seed >>> 0) || 1234567;
          return {
            rnd: function() { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; },
            mode: "PRESS", modeAt: -1e9, ev: null, evAt: -1e9, evData: null, glide: null, glideAt: -1e9,
            lastFire: -1e9, fE: null, fEAt: null, foeShotAt: -1e9, foeShots: 0,
            pool: null, reSide: 1, reAt: -1e9, bearing: null, start: null, lastSeen: null, why: [], n: { toggles: 0 }
          };
        }
        // The opponent's energy: exact when the game sends it for them,
        // otherwise estimated: full at first, minus what each of their shots
        // cost (a shot costs its damage), plus their regen.
        function foeEnergy(B, I) {
          var f = I.foe, cap = f.genMax || I.me.genMax, rg = f.regen || I.me.regen;
          if (f.genExact != null) { B.fE = f.genExact; B.fEAt = I.now; B.fEx = true; }
          else {
            B.fEx = false;
            if (B.fE == null) { B.fE = cap; B.fEAt = I.now; }
            B.fE = Math.min(cap, B.fE + rg * Math.max(0, I.now - B.fEAt) / 1000); B.fEAt = I.now;
          }
          (I.foeShots || []).forEach(function(s) {
            // (a shot we did not think they could afford: they had more)
            if (!B.fEx) B.fE = Math.max(0, Math.max(B.fE, s.cost) - s.cost);
            if (s.at > B.foeShotAt) B.foeShotAt = s.at;
            B.foeShots++;
          });
          return B.fE;
        }
        // The gem pool: the densest cluster of gems on the field.
        function poolOf(B, I) {
          var g = I.gems || [], half = I.half, best = null, bn = 0;
          for (var i = 0; i < g.length; i++) {
            var n = 0;
            for (var j = 0; j < g.length; j++) if (hy(wr(g[j].x - g[i].x, half), wr(g[j].y - g[i].y, half)) < 18) n++;
            if (n > bn || n === bn && best && hy(wr(g[i].x - I.me.x, half), wr(g[i].y - I.me.y, half)) < hy(wr(best.x - I.me.x, half), wr(best.y - I.me.y, half))) { bn = n; best = g[i]; }
          }
          if (!best) { if (B.pool && I.now - B.pool.at > 4000) B.pool = null; if (B.pool) B.pool.n = 0; return B.pool; }
          var sx = 0, sy = 0, c = 0, ss = 0;
          for (var k = 0; k < g.length; k++) {
            var dx = wr(g[k].x - best.x, half), dy = wr(g[k].y - best.y, half);
            if (hy(dx, dy) < 18) { sx += dx; sy += dy; c++; }
          }
          var cx = best.x + sx / c, cy = best.y + sy / c;
          for (var m = 0; m < g.length; m++) { var ex = wr(g[m].x - cx, half), ey = wr(g[m].y - cy, half), e2 = ex * ex + ey * ey; if (e2 < 400) ss += e2; }
          B.pool = { x: cx, y: cy, n: c, r: Math.max(7, Math.sqrt(ss / c) * 1.4), at: I.now };
          return B.pool;
        }
        // Turn a wanted velocity and a facing into the keys: thrust along the
        // nose when the velocity needs fixing, otherwise face where we want to
        // (the enemy or the shot) and coast: RCS off keeps the speed (glide),
        // RCS on brakes.
        function drive(B, I, vd, face, o) {
          var me = I.me, ex = vd.x - me.vx, ey = vd.y - me.vy, err = hy(ex, ey), top = me.top, sp = hy(me.vx, me.vy), vdl = hy(vd.x, vd.y);
          var thr = Math.atan2(ey, ex), out = { aim: face, up: false, glide: B.glide, side: 0 };
          // (with RCS on, coasting brakes: fix the velocity sooner)
          var lim = (I.rcs ? .3 : .2) * top;
          // (SP.dh/dT, against jitter: a burn, once begun, goes on until the
          // velocity is within dh of the limit or dT ms have passed, and a
          // coast lasts dT ms unless the error doubles. Without it the engine
          // and the nose flipped every ~95 ms between the burn heading and
          // the enemy: in recorded duels 4-6 thrust toggles a second up close
          // (60% of burns under 150 ms), the human players 0.75-1.8.)
          var SPd = B.SPd || {}, Dv = B.drv || (B.drv = { on: false, at: -1e9 }), burn = err > lim;
          if (SPd.dT) {
            burn = Dv.on ? err > lim * (SPd.dh || 1) || I.now - Dv.at < SPd.dT : err > lim && (I.now - Dv.at >= SPd.dT || err > 2 * lim);
            if (burn !== Dv.on) { Dv.on = burn; Dv.at = I.now; }
          }
          if (o.hold) {
            // a shot is wanted: the nose stays on it; thrust only when that
            // also fixes the velocity, otherwise coast (RCS off keeps the speed)
            out.aim = face;
            out.up = burn && Math.cos(sd(face, thr)) > .6;
            if (!out.up) out.glide = !!I.rcs && !(sp > vdl + .3 * top && vdl < .4 * top);
            else out.glide = B.glide;
          } else if (burn) {
            var h = thr;
            // never show the side to a shot that can come: thrust headings
            // within 60 degrees of facing them or of showing the back
            if (o.guard) {
              var bf = o.bearing, d1 = sd(h, bf), d2 = sd(h, bf + PI), dd = Math.abs(d1) < Math.abs(d2) ? d1 : d2, base = Math.abs(d1) < Math.abs(d2) ? bf : bf + PI;
              if (Math.abs(dd) > 60 * D2R) h = base + (dd > 0 ? 60 : -60) * D2R;
            }
            out.aim = h;
            out.up = Math.abs(sd(me.r, h)) < 50 * D2R && Math.cos(sd(h, thr)) > .3;
            // (engine on: the RCS state does nothing now and is left as it is)
          } else {
            out.aim = face;
            // keep the speed while it is what we want; brake when too fast
            out.glide = !!I.rcs && !(sp > vdl + .25 * top && vdl < .5 * top);
            out.slow = sp > vdl + .25 * top && vdl < .5 * top;
          }
          // strafing modes: slide across while the nose stays on the face
          if (I.strafe > 0 && o.side) { out.side = o.side; out.aim = face; out.up = false; out.glide = false; }
          B.dbg = (o.hold ? "H" : burn ? "T" : "C") + " err=" + (err / top).toFixed(2) + " vd=" + (vdl / top).toFixed(2) + " dn=" + Math.round(sd(me.r, out.aim) / D2R);
          return out;
        }
        // The matchup, from both ships' real specs (dueling mods ship several
        // Speedsters: heavier, more agile, faster): who is heavier, turns
        // better, is faster, and the style that suits it.
        //   BRAWL    heavier: bumps, ram contact, knockback, push them out
        //   SKIRMISH lighter or more agile: no contact, side-step, kite, counter
        //   ROAM     faster: own the pool by mobility, re-enter often, punish pickups
        //   ANCHOR   slower: hold the pool, prefire, save energy, counter
        //   DUEL     even
        var STYLES = {
          DUEL:     { dwA: 36, dwP: 15, dwR: 57, bs: 16, ev: 14, evA: 1, evT: .35, sg: 6, rw: 500, aj: 6, cl: 1, clV: 25, clM: .25, clL: 1, kbT: 1, kbL: 14, kbC: 4, kbA: 1.5, rch: 3, bt: 1, sl: 40, slW: 80, bsS: 10, kg: 3, tS: 400, slQ: 1, tC: 10, dT: 250, dh: .5, gT: 1, gF: 1, tA: 1, tAg: 70, clA: 8, clAll: 1, fMin: 115, rcK: 1, fR: 32, lsP: .75, wD: 28, cut: 1, cutE: 1, cutM: .6, bump: 1, avoid: 0, reM: 14, reD: 28, poolW: 1.2, poke: .45, adv: 0, pre: 1.6 },
          BRAWL:    { dwA: 30, dwP: 0, dwR: 50, bs: 16, ev: 14, evA: 1, evT: .35, sg: 6, rw: 500, aj: 6, cl: 1, clV: 25, clM: .25, clL: 1, kbT: 1, kbL: 14, kbC: 4, kbA: 1.5, rch: 3, bt: 1, sl: 40, slW: 80, bsS: 10, kg: 3, tS: 400, slQ: 1, tC: 10, dT: 250, dh: .5, gT: 1, gF: 1, tA: 1, tAg: 70, clA: 8, clAll: 1, fMin: 115, rcK: 1, fR: 32, lsP: .75, wD: 28, cut: 1, cutE: 1, cutM: .6, bump: 2, avoid: 0, reM: 14, reD: 28, poolW: 1.2, poke: .45, adv: .25, pre: 1.6 },
          SKIRMISH: { dwA: 44, dwP: 27, dwR: 60, bs: 16, ev: 14, evA: 1, evT: .35, sg: 6, rw: 500, aj: 6, cl: 1, clV: 25, clM: .25, clL: 1, kbT: 1, kbL: 14, kbC: 4, kbA: 1.5, rch: 3, bt: 1, sl: 40, slW: 80, bsS: 10, kg: 3, tS: 400, slQ: 1, tC: 10, dT: 250, dh: .5, gT: 1, gF: 1, tA: 1, tAg: 70, clA: 8, clAll: 1, fMin: 115, rcK: 1, fR: 32, lsP: .75, wD: 28, cut: 1, cutE: 1, cutM: .6, bump: 0, avoid: 1, reM: 14, reD: 30, poolW: 1, poke: .4, adv: -.1, pre: 1.6 },
          ROAM:     { dwA: 40, dwP: 15, dwR: 58, bs: 16, ev: 14, evA: 1, evT: .35, sg: 6, rw: 500, aj: 6, cl: 1, clV: 25, clM: .25, clL: 1, kbT: 1, kbL: 14, kbC: 4, kbA: 1.5, rch: 3, bt: 1, sl: 40, slW: 80, bsS: 10, kg: 3, tS: 400, slQ: 1, tC: 10, dT: 250, dh: .5, gT: 1, gF: 1, tA: 1, tAg: 70, clA: 8, clAll: 1, fMin: 115, rcK: 1, fR: 32, lsP: .75, wD: 28, cut: 1, cutE: 1, cutM: .6, bump: 1, avoid: 0, reM: 6, reD: 18, poolW: 1.7, poke: .45, adv: .1, pre: 1.6 },
          AGILE:    { dwA: 32, dwP: 15, dwR: 55, bs: 16, ev: 14, evA: 1, evT: .35, sg: 6, rw: 500, aj: 6, cl: 1, clV: 25, clM: .25, clL: 1, kbT: 1, kbL: 14, kbC: 4, kbA: 1.5, rch: 3, bt: 1, sl: 40, slW: 80, bsS: 10, kg: 3, tS: 400, slQ: 1, tC: 10, dT: 250, dh: .5, gT: 1, gF: 1, tA: 1, tAg: 70, clA: 8, clAll: 1, fMin: 115, rcK: 1, fR: 32, lsP: .75, wD: 28, cut: 1, cutE: 1, cutM: .6, bump: 1, avoid: 0, reM: 14, reD: 28, poolW: 1.2, poke: .5, adv: 0, pre: 1.6 },
          ANCHOR:   { dwA: 32, dwP: 15, dwR: 50, bs: 16, ev: 14, evA: 1, evT: .35, sg: 6, rw: 500, aj: 6, cl: 1, clV: 25, clM: .25, clL: 1, kbT: 1, kbL: 14, kbC: 4, kbA: 1.5, rch: 3, bt: 1, sl: 40, slW: 80, bsS: 10, kg: 3, tS: 400, slQ: 1, tC: 10, dT: 250, dh: .5, gT: 1, gF: 1, tA: 1, tAg: 70, clA: 8, clAll: 1, fMin: 115, rcK: 1, fR: 32, lsP: .75, wD: 28, cut: 1, cutE: 1, cutM: .6, bump: 1, avoid: 0, reM: 8, reD: 22, poolW: 2.4, poke: .6, adv: 0, pre: 1.25 }
        };
        function tagOf(a, b) {
          var t = [], mr = a.mass / b.mass, tr = a.turn / b.turn, vr = a.top / b.top;
          if (mr > 1.15) t.push("HEAVY"); else if (mr < .87) t.push("LIGHT");
          if (tr > 1.15) t.push("AGILE");
          if (vr > 1.08) t.push("FAST"); else if (vr < .93) t.push("SLOW");
          return t.length ? t.join("+") : "EVEN";
        }
        // (a duel is normally the same variant on both sides: then the
        // variant itself sets the style, against the dueling mod's maxed
        // Legacy-Speedster, the one played: mass 175, rotation 80 (0.12 rad a
        // tick), speed 115 (0.46 a tick))
        var BASE = { mass: 175, turn: .12, top: .46 };
        // the dueling mod's two official Speedsters: A-Speedster ("NEW") and
        // Legacy-Speedster ("LEGACY", lighter, a little slower, turns less)
        function vtag(sp) { var n = String(sp && sp.name || ""); return /legacy/i.test(n) ? "LEGACY" : /speedster/i.test(n) ? "NEW" : null; }
        function matchup(I) {
          var a = I.me.spec, b = I.foe.spec;
          if (!a || !(a.mass > 0)) return { style: "DUEL", me: "?", foe: "?" };
          if (!b || !(b.mass > 0)) b = a;
          var mr = a.mass / b.mass, tr = a.turn / b.turn, vr = a.top / b.top;
          if (Math.abs(mr - 1) < .08 && Math.abs(tr - 1) < .08 && Math.abs(vr - 1) < .06) {
            var ar = a.mass / BASE.mass, at = a.turn / BASE.turn, av = a.top / BASE.top, v = "BASE", s0 = "DUEL";
            if (ar > 1.25) { v = "HEAVY"; s0 = "BRAWL"; } else if (at > 1.2) { v = "AGILE"; s0 = "AGILE"; } else if (av > 1.1) { v = "FAST"; s0 = "ROAM"; }
            v = vtag(a) || v;
            return { style: s0, me: v, foe: v, mirror: true };
          }
          // (NEW against LEGACY: heavier, so BRAWL; LEGACY against NEW: lighter, so SKIRMISH)
          var st = mr > 1.15 ? "BRAWL" : mr < .87 || tr > 1.15 ? "SKIRMISH" : vr > 1.08 ? "ROAM" : vr < .93 ? "ANCHOR" : "DUEL";
          return { style: st, me: (vtag(a) ? vtag(a) + " " : "") + tagOf(a, b), foe: (vtag(b) ? vtag(b) + " " : "") + tagOf(b, a) };
        }
        // ---- adapting to this opponent (SP.ad) ----
        // Some choices win against one kind of player and lose against
        // another (in the simulator, holding the spill after a body shot:
        // 63% v 50% against the rusher, 34% v 52% against the pilot itself;
        // the nose on the gems while taking them: 22% v 47% and 50% v 45%).
        // So at each such moment the pilot tries one way or the other, scores
        // it by the health swing over the next 2.5 s (shield + gems, theirs
        // taken off ours), and leans to what works against this opponent;
        // recent results count most, so it follows them if they change.
        var ADMEM = {}, ADM = ADMEM;
        function adStat(key) { return ADM[key] || (ADM[key] = { on: { n: 0, m: 0 }, off: { n: 1, m: 5 } }); }
        // (SP.ad: the moves it may vary, SP.adK, default rl,nw,bs,pn,bk:
        //   rl  touching them, their shot first and their gun loaded: hold off
        //       instead of 'ram it off us'
        //   nw  their shot first, ours not ready: keep pressing instead of waiting
        //   bs  a bump shot on: just shoot instead
        //   pn  their gun 0.45 s+ off: go in for the body shot from up to 22
        //   bk  they're stunned and ours is empty: take the gems, don't ram
        // "on" is the variation, "off" the usual move. One pick holds for 1.2 s,
        // and is scored by the health swing over the next 2.5 s.)
        function adHas(SP, key) { return !!SP.ad && ("," + (SP.adK || "rl,nw,bs,pn,bk") + ",").indexOf("," + key + ",") >= 0; }
        function adOn(B, SP, key, now, d0) {
          if (!adHas(SP, key)) return false;
          var A = B.adA || (B.adA = {}), a = A[key];
          if (!a || now - a.t > 1200) a = A[key] = { t: now, arm: adPick(B, key, now, d0) };
          return a.arm === "on";
        }
        function adPick(B, key, now, d0) {
          var st = adStat(key), g = function() { var u = 1 - B.rnd(), v = B.rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
          var son = st.on.m + g() * 90 / Math.sqrt(st.on.n + 1), soff = st.off.m + g() * 90 / Math.sqrt(st.off.n + 1), arm = son > soff ? "on" : "off";
          (B.adP = B.adP || []).push({ key: key, arm: arm, t: now, d0: d0 });
          return arm;
        }
        function adSettle(B, now, d) {
          if (!B.adP) return;
          B.adP = B.adP.filter(function(p) {
            if (now - p.t < 2500) return true;
            var r = Math.max(-400, Math.min(400, d - p.d0)), a = adStat(p.key)[p.arm];
            a.n = a.n * .9 + 1; a.m += (r - a.m) / a.n;
            return false;
          });
        }
        function adInfo() { var o = []; for (var k in ADMEM) o.push(k + " " + Math.round(ADMEM[k].on.m) + "/" + Math.round(ADMEM[k].off.m)); return o.join(" "); }
        function tick(B, I) {
          var me = I.me, f = I.foe, now = I.now, half = I.half || 1e9, why = [];
          var cost = I.shot.cost, S = I.shot.S, reach = S >= 100 ? 63 : S * (1 - Math.exp(-1)), top = me.top;
          var dx = wr(f.x - me.x, half), dy = wr(f.y - me.y, half), dist = hy(dx, dy), bear = Math.atan2(dy, dx), rr = me.rad + f.rad;
          var E = me.gen, cap = me.genMax, fE = foeEnergy(B, I), gemLead = (me.crystals || 0) - (f.crystals || 0);
          var gunR = me.gunReadyIn <= 20, canFire = gunR && E >= cost * .995 && !(me.stun > 0);
          var foeGunR = f.gunReadyIn <= 80, foeCan = foeGunR && fE >= cost * .97 && !(f.stun > 0);
          // (their nose on us: how far off, and whether a shot from them now would land)
          var fBear = Math.atan2(-dy, -dx), fErr = Math.abs(sd(f.r, fBear)) / D2R, fLat = dist * Math.sin(Math.min(90, fErr) * D2R);
          var aimedAt = fErr < 30 && fLat < me.rad + 6 && dist < reach * 1.05;
          var imminent = foeCan && aimedAt;
          var P = poolOf(B, I), pd = P ? hy(wr(P.x - me.x, half), wr(P.y - me.y, half)) : 0, fpd = P ? hy(wr(P.x - f.x, half), wr(P.y - f.y, half)) : 0;
          if (B.start == null) B.start = now;
          if (B.glide == null) B.glide = !!me.glide;
          // ---- who is ahead: energy (in shots), stun, shield, gems ----
          var MU = matchup(I), SP = STYLES[MU.style]; ADM = I.adMem || ADMEM;
          if (I.tune) { var SPc = {}; for (var kk in SP) SPc[kk] = SP[kk]; for (var kt in I.tune) SPc[kt] = I.tune[kt]; SP = SPc; }
          // (SP.fSG: a stunned ship's gun still fires; only its nose is stuck.
          // v HEAVENLY (17 Nov, 0-11) he fired 85 of his 332 volleys while
          // stunned and hit 33, 12 of 27 right after a contact; after the
          // pilot drove into him with his bar up, his shot came a median
          // 78 ms after the touch (43 of 81 such contacts went to him, 13 to
          // the pilot): it read his stun as "can't shoot" and rammed on. So
          // stunned with the bar up and the nose within fSG deg of us
          // (35 by default) counts as loaded)
          var fArm = !!SP.fSG && f.stun > 0 && foeGunR && fE >= cost * .97 && fErr < (SP.fSG > 1 ? SP.fSG : 35) && dist < reach * 1.05;
          if (fArm) foeCan = true;
          B.SPd = SP;
          var adv = SP.adv + (SP.wE != null ? SP.wE : .45) * cl((E - fE) / cost, -2, 2) + (f.stun > 0 ? 1.1 : 0) - (me.stun > 0 ? .4 : 0) +
            (SP.wS != null ? SP.wS : 1.6) * (me.shield / me.shieldMax - f.shield / f.shieldMax) + (SP.wG != null ? SP.wG : .3) * cl(gemLead / 15, -1.5, 1.5) + (gunR ? .15 : 0) - (foeGunR ? .15 : 0);
          // (decision variants: SP.wH, the whole health lead (shield + gems)
          // in 300s; SP.wT, whose big gun is back first, in seconds)
          if (SP.wH) adv += SP.wH * cl(((me.shield || 0) + (me.crystals || 0) - (f.shield || 0) - (f.crystals || 0)) / 300, -1.5, 1.5);
          if (SP.wT) adv += SP.wT * cl(Math.max(0, cost - fE) / Math.max(1, f.regen || 45) + (f.stun > 0 ? f.stun / 60 : 0) - Math.max(me.gunReadyIn / 1000, Math.max(0, cost - E) / Math.max(1, me.regen || 45)), -1, 1);
          var m = B.mode, dwell = now - B.modeAt > 450;
          // Aggressive by default: PRESS (charge, bump, shove them out of the
          // pool) unless behind; ATTACK when somewhat behind; RETREAT only when
          // clearly losing (energy, shield and gems all against us).
          if (dwell) {
            var aP = SP.aP != null ? SP.aP : -.2, aA = SP.aA != null ? SP.aA : -.75, aR = SP.aR != null ? SP.aR : -1.6, aX = SP.aX != null ? SP.aX : -.8;
            if (m === "ATTACK" && adv > aP) m = "PRESS";
            else if (m === "PRESS" && adv < aA) m = "ATTACK";
            else if (m === "ATTACK" && adv < aR) m = "RETREAT";
            else if (m === "RETREAT" && adv > aX) m = "ATTACK";
          }
          if (m !== B.mode) { B.mode = m; B.modeAt = now; }
          why.push(m === "PRESS" ? "ahead " + adv.toFixed(1) : m === "RETREAT" ? "behind " + adv.toFixed(1) : "even " + adv.toFixed(1));
          // ---- re-enter the pool when out of it with gems in it ----
          var reenter = P && P.n >= 3 && pd > P.r + SP.reM && m !== "RETREAT" && dist > SP.reD && !(f.stun > 0) && !(m === "PRESS" && fpd < P.r + 30);
          // (faster: their pickups are punished, a pressing chance when they sit in the pool)
          if (MU.style === "ROAM" && P && fpd < P.r && m === "ATTACK" && E >= cost && dwell) { m = B.mode = "PRESS"; B.modeAt = now; }
          if (reenter && B.state !== "REENTER") { B.reSide = B.rnd() < .5 ? -1 : 1; B.reAt = now; }
          // ---- incoming bolts ----
          var bolts = I.bolts || [], ctl0 = me.ctl || { aim: me.r, up: false, glide: B.glide, side: 0 }, threat = null;
          // ---- where their shots pass us (SP.bt) ----
          // Each of their big lasers is followed to its closest pass, and
          // where it crossed the hull is noted: ahead of the nose, behind the
          // tail, or over the middle. In the recorded duels players shooting
          // at the pilot side-on missed ahead of its nose 47 times and behind
          // it 12 (they aim at the cockpit, which lets lasers through);
          // NO MERCY BOT, the pilot itself and the simulator's players aim
          // at the centre and don't.
          var BT = B.bt || (B.bt = { seen: {}, f: 0, b: 0, m: 0 });
          if (SP.bt) {
            var btNow = {};
            bolts.forEach(function(b) {
              if ((b.r || 0) < 1) return;
              var k = Math.round(b.x * 4) + ":" + Math.round(b.y * 4) + ":" + Math.round(b.a * 50), p = boltAt(b, 0);
              btNow[k] = 1; if (!p) return;
              var ex = wr(p.x - me.x, half), ey = wr(p.y - me.y, half), d = hy(ex, ey), sb = BT.seen[k] || (BT.seen[k] = { d: d, al: 0, done: false });
              if (sb.done) return;
              if (d < sb.d) { sb.d = d; sb.al = ex * Math.cos(me.r) + ey * Math.sin(me.r); }
              else if (d > sb.d + 1.5) { sb.done = true; if (sb.d < 7) { if (sb.al > 2.2) BT.f++; else if (sb.al < -2.8) BT.b++; else BT.m++; } }
            });
            for (var bk in BT.seen) if (!btNow[bk]) { var sb2 = BT.seen[bk]; if (!sb2.done && sb2.d < 7) { if (sb2.al > 2.2) BT.f++; else if (sb2.al < -2.8) BT.b++; else BT.m++; } delete BT.seen[bk]; }
          }
          // (they aim at the cockpit: at least 6 passes ahead of the nose, and
          // twice as many there as behind the tail)
          var baitOn = !!SP.bt && BT.f >= 6 && BT.f >= 2 * (BT.b + 1);
          if (bolts.length && !(me.stun > 0)) {
            var c0 = clearance(me, ctl0, bolts, 55, half);
            if (c0.gap < .4) threat = c0;
          }
          // a bolt on course: the ways out, flown ahead (across it either way,
          // forward or back at an angle, coasting, braking); one that clears
          // with room and keeps the nose near them is flown; none: brace for
          // it just before it lands (and keep weaving until then)
          var dplan = null, hb = null;
          if (!threat) B.dodge = null;
          if (threat) {
            var hd = 1e9;
            bolts.forEach(function(b) { var p = boltAt(b, threat.at); if (p) { var d = hy(wr(p.x - me.x, half), wr(p.y - me.y, half)); if (d < hd) { hd = d; hb = b; } } });
            var ba0 = hb ? hb.a : bear, plans = [];
            [90, -90, 60, -60].forEach(function(o) { plans.push({ aim: ba0 + o * D2R, up: true, glide: B.glide, side: 0 }); });
            plans.push({ aim: me.r, up: false, glide: !!I.rcs, side: 0, coast: 1 }, { aim: me.r, up: false, glide: false, side: 0, brake: 1 }, { aim: me.r, up: true, glide: B.glide, side: 0 });
            if (I.strafe > 0) plans.push({ aim: ctl0.aim, up: false, glide: false, side: 1 }, { aim: ctl0.aim, up: false, glide: false, side: -1 });
            var bs = -1e9;
            // (a dodge under way is kept while it still clears: no dithering between ways out)
            if (B.dodge && now - B.dodge.at < 1200) {
              var keep = B.dodge.p, ck = clearance(me, keep, bolts, 55, half);
              if (ck.gap >= .3) { dplan = { p: keep, c: ck }; bs = 1e9; }
            }
            var tryP = null, tryG = threat.gap + (SP.tryGain != null ? SP.tryGain : .6);
            if (!dplan) plans.forEach(function(p) {
              var c = clearance(me, p, bolts, 55, half), sc = Math.min(c.gap, 3) * 2;
              if (c.gap > tryG) { tryG = c.gap; tryP = { p: p, c: c, partial: true }; }
              if (c.gap < .6) return;
              sc += 1.1 * Math.cos(sd(c.r, bear));
              if (P) sc -= .02 * hy(wr(P.x - c.x, half), wr(P.y - c.y, half));
              sc -= .02 * Math.abs(hy(wr(f.x - c.x, half), wr(f.y - c.y, half)) - 30);
              if (sc > bs) { bs = sc; dplan = { p: p, c: c }; }
            });
            // (no clean way out: the one that gets furthest from it, if that is
            // much further than going on; the margin here is generous, so it
            // often still clears)
            if (!dplan && tryP && !SP.noTry) dplan = tryP;
          }
          var state = m, out = null, vd = { x: 0, y: 0 }, weave = false, guard = foeCan && dist < reach * 1.15, fireOk = true;
          // ---- the shot first: the nose goes where the shot is ----
          var aim = I.aim, aRad = aim ? aim.deg * D2R : null, tol = Math.max(.8, Math.atan2(f.rad * .55, Math.max(dist, 1)) / D2R) * D2R;
          // (SP.tC: never wider than tC deg, however close. Up close the
          // target fills more of the view and the margin grew past 20 deg;
          // in a 29-minute session the pilot's close shots hit 85 of 89 with
          // the nose under 10 deg off, 10 of 16 at 14-20, 19 of 35 at 20+.)
          // (SP.tCc: at touch range, under 9, the cap is tCc instead. Over the
          // recorded duels the pilot's shots from under 8 hit 88% at 10-14 deg
          // off and 71% at 14-18; against FIGHT OR DIE it touched them loaded,
          // free and 6-16 deg off 8 times without firing.)
          if (SP.tC) tol = Math.min(tol, (SP.tCc && dist < 9 ? SP.tCc : SP.tC) * D2R);
          // (the nose as it will be when the command lands, on the shot now and
          // still on it 3 ticks on: never a volley that leaves while the nose
          // swings through them)
          // (and still on it had the shot left SP.aj ticks early: the press
          // reaches the server a few ticks either side of when it's meant to,
          // and a turning nose is that far off. In the recorded duels the
          // pilot's shots after a turn of 60 deg or more in the last 300 ms
          // hit 68-73%, the players' 86-96%. The margin is in nose angle, so
          // the turn speed allowed scales with how wide the target is: about
          // 0.09 rad a tick at 10, 0.03 at 30.)
          var aligned = !!aim && Math.abs(sd(me.r, aRad)) * .8 <= tol && Math.abs(sd(me.r + 3 * (me.w || 0), aRad)) * .8 <= tol * 1.3 &&
            Math.abs(sd(me.r - (SP.aj || 0) * (me.w || 0), aRad)) * .8 <= tol * 1.3 &&
            (!SP.wG || Math.abs(me.w || 0) < SP.wG || Math.abs(sd(me.r, aRad)) < 5 * D2R);
          // (SP.tS: not past 10 while the nose has swung more than 40 deg in
          // the last tS ms. 1.3.30-1.3.32 v YILING and FIGHT OR DIE: shots after
          // a 90+ deg turn in 300 ms hit 53-67%, 15 deg or less 80-85%; the
          // slant and slide swing the nose off them and back)
          var rh = B.rh || (B.rh = []); rh.push({ t: now, r: me.r }); while (rh.length && now - rh[0].t > 600) rh.shift();
          // (SP.tSo: not while their gun is up and on us: v FIGHT OR DIE
          // (21:01) it was loaded, nose 2-9 deg on, settled, held because the
          // nose had swung 72-92 deg in the 0.3 s before, and was shot first
          // (1084, 1106, 1116, 1223 s). SP.tSw: settled once it turns under
          // tSw rad a tick, whatever the swing before)
          if (SP.tS && aligned && dist > 10 && !(SP.tSo && foeCan && fErr < 25) && !(SP.tSw && Math.abs(me.w || 0) < SP.tSw && Math.abs(sd(me.r, aRad)) < tol)) { for (var rk = 0; rk < rh.length; rk++) if (now - rh[rk].t < SP.tS && Math.abs(sd(me.r, rh[rk].r)) > 40 * D2R) { aligned = false; break; } }
          // the chance it lands: a hull of radius R against a spread that grows
          // with the flight time and with how well their path has been
          // predicted lately (perr: miss 0.4 s ahead), 1 - e^(-R^2 / 2 s^2)
          var pHit = 0;
          if (aim && aim.hit) {
            // (coasting, engine off, they go straight: a surer shot)
            var sg = (.5 + (f.perr != null ? f.perr : 2) * Math.pow(aim.t / .4, 1.3)) * (f.up === false && !(f.stun > 0) ? (SP.coastK || .7) : 1), R = f.rad + .5;
            // (SP.hbR: the hull's real width across the laser. Over ~2,200
            // replayed shots a laser passing 2-3 from the centre hit 78% of
            // side-on hulls and 20% of nose- or tail-on ones (3-4: 25% v 2%):
            // nose-on it is ~2.2 wide each side, side-on ~3, not rad + .5)
            if (SP.hbR) R = SP.hbR * (2.3 + .9 * Math.abs(Math.sin(f.r - aim.deg * D2R)));
            pHit = 1 - Math.exp(-R * R / (2 * sg * sg));
          }
          // A person dodges a long shot: in a real duel (recorded) the pilot's
          // shots from 32 or closer all landed, from 38 on only 8 of 17. Past
          // ~0.28 s of flight the chance falls to half by 0.45 s (not when
          // they're stunned for the whole flight).
          var downAll = aim && aim.hit && f.stun > aim.t * 60;
          if (aim && aim.hit && !downAll && aim.t > .28) pHit *= Math.max(SP.lsF || .65, 1 - (aim.t - .28) / .17 * .35);
          if (downAll) pHit = Math.max(pHit, .95);
          var overcap = E + me.regen * .35 >= cap - .5;
          var counter = now - B.foeShotAt < 380 && B.foeShotAt > B.lastFire;
          // closing speed (units a second, + = coming at us)
          var closing = dist > .01 ? -((f.vx - me.vx) * dx + (f.vy - me.vy) * dy) / dist * 60 : 0;
          // The full volley as soon as the big gun is ready, if the shot is
          // good enough for how the fight stands (no spacing shots out).
          var needP = m === "PRESS" ? .35 : m === "ATTACK" ? .45 : .6;
          if (f.stun > 0 || counter) needP = Math.min(needP, .25);
          if (overcap) needP = Math.min(needP, .15);
          // Out-time them: up close with their gun ready, shoot first: the
          // knock spoils their shot (the recording: the pilot let a player
          // shoot first at point blank while it held a full bar)
          var outTime = dist < 32 && foeGunR && fE >= cost * .9 && !(f.stun > 0);
          if (outTime) needP = Math.min(needP, .25);
          // (SP.bLn: both loaded at 15-30, the bar goes down to bLn: in the
          // players' duel (Wiktor v Noto, 22 min) they fired 54% of the time
          // there and held 16% (fire +31..+34 over the next 2 s, hold -54);
          // the pilot held 47% and fired 24%)
          if (SP.bLn && foeGunR && fE >= cost && dist >= 15 && dist < 30) needP = Math.min(needP, SP.bLn);
          // Long shots (over ~0.3 s of flight) only when they're sure or free:
          // they knock little, are easy to dodge, and spend the bar the close
          // fight needs. Not while they're coming in (keep the shot for when
          // they arrive) unless the bar is full anyway.
          var longShot = aim && aim.hit && aim.t > .3 && !downAll;
          if (longShot) {
            var tArrive = Math.max(0, dist - 20) / Math.max(8, closing);
            var backInTime = E - cost + me.regen * tArrive >= cost;
            // (SP.lsP: in that session its shots from 35 on missed 25 of 80,
            // and a miss leaves the gun empty as they come in)
            // (SP.lsO: the bar for a long shot when the bar is full anyway;
            // v YILING at 19:02, 9 of 13 shots from 35+ missed, several only
            // because the bar was full)
            needP = Math.max(needP, overcap ? (SP.lsO || .4) : (SP.lsP || .5));
            if (!overcap && closing > 12 && dist < 50 && !backInTime) needP = 2;
          }
          // (SP.lsE: their gun is empty, so there's no hurry: close in rather
          // than shoot from past lsE. Spectated NND v ZΣX: the shooters were
          // 13-15 from the spill when the hit landed, the pilot 25; hit from
          // far, an empty victim took back 54% of its own spill)
          if (SP.lsE && !overcap && !downAll && dist > SP.lsE && fE < (f.cost || cost) * .9) needP = 2;
          // (SP.chH: up close, not into an empty foe charging straight at us.
          // The knock adds ~13 u/s along the shot to whatever speed they had,
          // so one coming in at 20 still drifts back over its own spill. Over
          // the recorded duels, close hits on a foe coming at the shooter: the
          // shooter took 47% of the spill, the victim 36%; moving away: 70%
          // v 16%. 49% of the pilot's close hits were on a foe coming at it,
          // ZΣX's and Noto's 29-31%.)
          if (SP.chH && aim && aRad != null && dist < 18 && !overcap && !(f.stun > 0) && !foeCan && (f.vx * Math.cos(aRad) + f.vy * Math.sin(aRad)) * 60 < -SP.chH) needP = 2;
          if (dist < 15 && !(fE >= (f.cost || cost) && !(f.stun > 0))) needP = Math.min(needP, .15);
          // (SP.dn: deny the pickup. Their gun empty, a fresh spill (under
          // 1.4 s old) within 14 of them: shoot now on a lower bar, before
          // they're on it. v FIGHT OR DIE (21:01) with the pilot loaded and
          // them empty it fired before their first pickup 12 times of 50
          // (they kept 138 gems) and after it 37 (they kept 2,221); its shot
          // came at a median 1.34 s, their pickup 1.05 s. Theirs, the other
          // way round: 27 of 50 before.)
          if (SP.dn && !(fE >= (f.cost || cost)) && !(f.stun > 0) && (I.gems || []).some(function(g) { return g.age != null && g.age < 1.4 && hy(wr(g.x - f.x, half), wr(g.y - f.y, half)) < 14; })) needP = Math.min(needP, SP.dn);
          var goodShot = !!(aim && aim.hit) && pHit >= needP;
          // pre-aim: the nose is on the shot by the time the gun is ready
          var turnT = aRad != null ? Math.abs(sd(me.r, aRad)) / (me.turn * 60) + .1 : 0, readyT = Math.max(me.gunReadyIn / 1000, (cost - E) / Math.max(1, me.regen));
          var preAim = goodShot && !(me.stun > 0) && readyT <= turnT + .3;
          // They're stunned (knocked back: no steering, no shooting). Double
          // shot when our gun is back before the stun ends: hold the nose on
          // them and fire the moment it's ready, which stuns them again and
          // pushes them further. If it won't be back in time, ram them: the
          // contact keeps them stunned (and spills their gems) while our gun
          // and energy come back.
          var foeDown = f.stun > 3 && !(me.stun > 0) && !fArm;
          // the gem nearest us (within 35, and not nearer them)
          var gemNear = null, gnd = 1e9;
          (I.gems || []).forEach(function(g) {
            var a1 = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)), a2 = hy(wr(g.x - f.x, half), wr(g.y - f.y, half));
            if (a1 < 35 && a1 < a2 * 1.2 && a1 < gnd) { gnd = a1; gemNear = g; }
          });
          var dblSoon = foeDown && E + me.regen * readyT >= cost && readyT <= f.stun / 60 + .06;
          if (dblSoon) preAim = true;
          // ---- shot priority: whose big shot comes first ----
          // (a strong duellist shoots when theirs is ready and, while the other
          // has the shot, takes gems and waits for their turn: in a recorded
          // duel one took 106 gems while behind on the shot and 37 while ahead)
          var fCost = f.cost || cost, fReg = f.regen || me.regen;
          var foeT = f.stun > 0 && !fArm ? f.stun / 60 + .1 : Math.max(f.gunReadyIn / 1000, (fCost - fE) / Math.max(1, fReg));
          var myT = me.stun > 0 ? Math.max(readyT, me.stun / 60) : readyT;
          // (a stunned foe counts too: after our double their stun ends while
          // our gun is still empty, and their bar is full. In a recorded duel
          // both sides took ~1.6 hits in the 3 s after landing a double.)
          // (only when their shot is near: up to 1.2 s it held back for most of
          // every reload after a trade, and read as passive)
          var theyLead = foeT + .3 < myT && foeT < .6;
          // ---- the health race: gems are health ----
          // In the dueling mod a hit takes the shield first and the rest from
          // the gems (720 at the start); the gems lost spill where the ship was
          // hit and a pickup adds its value back; out of gems, the ship dies.
          // So shield + gems is health, and every gem on the floor is health
          // for whoever takes it. (A tester: "it had gems beside it, on 30
          // gems, and went after me.")
          var myHP = (me.shield || 0) + (me.crystals || 0), fHP = f.crystals > 0 ? (f.shield || 0) + f.crystals : null;
          var adD = myHP - ((f.shield || 0) + (f.crystals || 0));
          if (SP.ad) adSettle(B, now, adD);
          var lethal = fHP != null && fHP <= cost * .95;
          var heal = null, healV = 0, healW = -1e9;
          (I.gems || []).forEach(function(g) {
            var gx = wr(g.x - me.x, half), gy = wr(g.y - me.y, half), a1 = hy(gx, gy); if (a1 > 30) return;
            var a2 = hy(wr(g.x - f.x, half), wr(g.y - f.y, half)); if (a1 > a2 * .9) return;
            // (a spilled gem can't be taken for its first ~0.95 s: only ones
            // that will be ready when we get there)
            if (g.age != null && g.age + a1 / Math.max(.1, top * 60) < .95) return;
            // in front of their gun while it is up: not worth the shot
            var off = Math.abs(sd(Math.atan2(wr(g.y - f.y, half), wr(g.x - f.x, half)), f.r));
            if (foeT < .4 && off < .45 && a2 < 40) return;
            var V = 0; (I.gems || []).forEach(function(h) { if (hy(wr(h.x - g.x, half), wr(h.y - g.y, half)) < 7) V += h.v || 1; });
            var w = V / (a1 + 8);
            if (w > healW) { healW = w; heal = g; healV = V; }
          });
          // Heal when low (under 300 of ~1020) and it's safe: no shot of our
          // own, and theirs is 0.6 s off or they're far. Wider rules (any gems
          // worth 8+, or cheap pickups beside us) were tried in the simulator
          // with the real health model: more time collecting, no more gems,
          // fewer wins (49-50% v 54% against 1.3.10 over 150 rounds).
          var lowHP = myHP < 300;
          // ---- claim the spill ----
          // In a recorded duel (sisyphus ai v a player, 2-8) the pilot landed
          // 67 more hits (292 v 225, 86% v 79%) and lost on gems: 10,363 v
          // 18,673. Of what its hits spilled it took 32% and the player took
          // back 48%; of what the player's hits spilled the player kept 66%.
          // The player follows the shot onto the gems (5-9 away when they
          // can be taken, even after shots from 20-30); the pilot was 17-26
          // away, firing from range. So: fresh gems (spilled in the last
          // 2.5 s), worth SP.clV or more, that we reach no later than them
          // (+SP.clM s): go and take them, shooting on the way when the shot
          // is there. Not into their loaded gun with ours empty up close.
          var claimG = null, claimV = 0, claimLead = 0, claimAge = 9;
          if (SP.cl && (!(me.stun > 0) || SP.spS)) {
            var topS = Math.max(1, top * 60), claimW = -1e9;
            // (SP.clA: gems up to clA s old, not only fresh spills; SP.clAll:
            // a pile's worth counts all its gems. Owner: it took the less
            // valuable pile; v Noto, 10 of 113 gem runs passed a pile worth
            // 1.5x+ as near and ours first, e.g. 52 gems 24 away over 82 at 5:
            // the 82 were more than 2.5 s old, so they didn't count)
            var clA = SP.clA || 2.5;
            (I.gems || []).forEach(function(g) {
              if (g.age == null || g.age > clA) return;
              var a1 = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)); if (a1 > 45) return;
              var a2 = hy(wr(g.x - f.x, half), wr(g.y - f.y, half));
              // (or later than them, if we get there loaded with their gun
              // still empty: their pickup becomes our close shot)
              var tMe = a1 / topS + (me.stun > 0 ? me.stun / 60 : 0), tFo = a2 / topS + (f.stun > 0 ? f.stun / 60 : 0);
              // (SP.spV: a ship flying away from the gems first has to stop
              // and turn: its speed away, over top speed, times spV seconds)
              if (SP.spV && a2 > 1) { var fTow = (f.vx * wr(g.x - f.x, half) + f.vy * wr(g.y - f.y, half)) / a2 * 60; if (fTow < 0) tFo += -fTow / topS * SP.spV; }
              if (tMe > tFo + SP.clM && !(SP.clL && myT < .15 && foeT > tMe + .2)) return;
              var V = 0; (I.gems || []).forEach(function(h) { if ((SP.clAll || h.age != null && h.age <= clA) && hy(wr(h.x - g.x, half), wr(h.y - g.y, half)) < 7) V += h.v || 1; });
              if (V < SP.clV) return;
              var w = V / (a1 + 8);
              // (SP.clH: the gem we were already going for counts clH times:
              // in a real duel a third of the nose's reversals came in CLAIM,
              // 2.8 a second, the pick flipping between gems of a ring)
              if (SP.clH && B.clPrev && hy(wr(g.x - B.clPrev.x, half), wr(g.y - B.clPrev.y, half)) < 2) w *= SP.clH;
              if (w > claimW) { claimW = w; claimG = g; claimV = V; claimLead = tFo - tMe; claimAge = g.age; }
            });
            B.clPrev = claimG ? { x: claimG.x, y: claimG.y } : null;
            if (claimG && !(f.stun > 0) && foeT < .2 && !canFire && dist < (SP.clR || 25) && !(SP.clF && claimLead > SP.clF)) claimG = null;
          }
          var wantHeal = heal && lowHP && !lethal && !(me.stun > 0) && !canFire && (foeT > .6 || dist > 40);
          // ---- what to do, by situation (measured on real duels) ----
          // From 3 recorded duels, every 0.25 s scored by the health swing over
          // the next 2 s (shield + gems, theirs taken off ours), by who is
          // loaded, the distance and gems near (avg; players' sample sizes):
          //  only us loaded:   <15 fire +39..+48, holding the shot -266 (the
          //                    pilot: -158); 15-30 push in +34 / fire +36;
          //                    30+ fire +29..44 or collect +27, push in -10..-30
          //  only them loaded: push in -32..-59 everywhere; 15-30 back off +44 /
          //                    hold +35
          //  both empty, gems near: collect +12..+28 (back off / hold / push in
          //                    -16..-35)
          //  both loaded:      fire when it's there; 15-30 without a shot back
          //                    off +14 / hold +10, push in -18
          var loadedMe = canFire, loadedFoe = (!(f.stun > 0) || fArm) && foeT < .2;
          // (the "hold tight under 15" row, +207, was tried and left out: at
          // that range "distance unchanged" is mostly ships tangled after a
          // bump, so it says little about what to choose, and in the
          // simulator it cost fights: 44% v 49% won against 1.3.11)
          var holdTight = false;
          var holdOff = !SP.nH && loadedFoe && loadedMe && dist >= 15 && dist < 30 && !goodShot && !SP.avoid;
          // (collecting: in those duels the pilot already took gems about as
          // often as the players, ~60% of the time with both empty and gems
          // near; forcing more of it lost fights. Where it differed: it held a
          // loaded shot up close 28% of the time (players 4%), rammed a loaded
          // enemy, and fired 9% of the time loaded at range with gems near
          // (players 30%).)

          // ---- events first: contact knockback, a bump, a dodge ----
          var contact = dist - rr;
          // ---- the bump shot: in loaded, the shot at the touch ----
          // In a recorded duel the player got to contact with their shot ready
          // 26 times (fired at the touch 20, hit 18), the pilot 4: it fired as
          // soon as it was loaded, from further out (from 30+: 12 of 22 hit).
          // With only us loaded and close, it closes in and holds the shot for
          // the touch: it lands surer, and shot plus bump send them further.
          // Only while we get there before their gun is back.
          var fAway = dist > .01 ? (f.vx * dx + f.vy * dy) / dist * 60 : 0, topU = top * 60;
          var tC = Math.max(0, contact - 2) / Math.max(2, (closing + topU - Math.max(0, fAway)) / 2);
          // (SP.pnR, owner: they've just missed from mid range and ours is
          // ready: go in for the body shot from up to pnR away, while we'd
          // touch them 0.25 s before their gun is back; if they recover in
          // time this stops holding and it just shoots, keeping the priority)
          var pnRv = SP.pnR;
          if (SP.ad && ("," + (SP.adK || "rl,nw,bs,pn,bk") + ",").indexOf(",pn,") >= 0 && foeT > .45 && canFire && !(f.stun > 0) && dist < 35) pnRv = adOn(B, SP, "pn", now, adD) ? (SP.pnR || 22) : 0;
          var pnOn = !!pnRv && foeT > .45, bsR = pnOn ? Math.max(SP.bs || 0, pnRv) : SP.bs, bsT = pnOn ? Math.min(1.2, foeT - .25) : .6;
          var bsGo = !!SP.bs && canFire && !(me.stun > 0) && !(f.stun > 0) && !lethal && !SP.avoid && contact > (SP.kbC != null ? SP.kbC : 2.6) && contact < bsR &&
            tC < bsT && foeT > tC + (B.bsAt && now - B.bsAt < 900 ? .05 : pnOn ? .25 : .2);
          // (SP.ad bs: against some players the plain shot does better)
          if (bsGo && !pnOn && adOn(B, SP, "bs", now, adD)) bsGo = false;
          if (bsGo) { if (!(B.bsAt && now - B.bsAt < 900)) B.bsAt = now; } else B.bsAt = 0;
          // ---- cut them off on the way to the gems ----
          // (in a recorded duel, with them running for fresh gems, their gun
          // empty and ours loaded within 25, the pilot shot every time, from
          // ~13 away, and never closed in; one of ten was point blank.) When
          // they're heading for fresh gems with their gun empty, and we get
          // to those gems no later than them (+0.4 s) loaded: go to the gems
          // and take the shot at the touch (pushes them off, we're on them).
          // (SP.cutE: also with our gun empty, if it's back no later than
          // theirs: then it's a body block, ram them off the pile. In a
          // recorded duel every gem run the pilot could have cut off came with
          // its own gun empty, and the player was the one who got there; with
          // the pilot under 0.4 s behind them it took 11% of those gems, the
          // player 64%. SP.cutM: how far behind them it may start, s.)
          var cutG = null;
          if (SP.cut && (canFire || SP.cutE && myT <= foeT + .1) && !(me.stun > 0) && !(f.stun > 0) && !lethal && !SP.avoid && dist < (SP.cutR || 35)) {
            // (SP.cuA: older gems count for a cut too, up to cuA s; owner: more
            // cuts. v Noto at 14:55 it cut 12 times in 4.5 min, 1% of the time)
            (I.gems || []).forEach(function(g) {
              if (g.age == null || g.age > (SP.cuA || 2.5)) return;
              var gx = wr(g.x - f.x, half), gy = wr(g.y - f.y, half), gd = hy(gx, gy); if (gd > 25 || gd < 2) return;
              var tow = (f.vx * gx + f.vy * gy) / gd * 60; if (tow < (SP.cutT || 8)) return;
              // (not gems that lie on their way to us: that's a charge, not a gem run)
              if (Math.abs(sd(Math.atan2(gy, gx), Math.atan2(-dy, -dx))) < (SP.cutA != null ? SP.cutA : 1)) return;
              var tMe = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)) / Math.max(1, topU), tFo = gd / Math.max(8, tow);
              if (tMe > tFo + (SP.cutM != null ? SP.cutM : .4) || foeT < tMe + .1) return;
              if (!cutG || gd < cutG.gd) cutG = { g: g, gd: gd, t: tMe };
            });
          }
          // ---- hold the spill (SP.spH, the Duel Pilot switch) ----
          // After our hit lands (their stun starts within 0.7 s of our shot),
          // for 1.6 s: the nose on the gems it spilled and hovering on them,
          // instead of ramming them while they're down. In the recorded
          // duels the strong players did this after their body shots: v the
          // pilot, Noto kept the nose on the spill (52-62%), thrust held, and
          // took 68-79% of those gems; the pilot, nose-on to them, 38-54%.
          // The simulator scores the ram higher (its spill races aren't
          // real enough), so this is a switch to try in real duels.
          var spillG = null;
          // (the older adaptive pair, spH and clN, only when SP.adK names them)
          if (SP.spH || adHas(SP, "spH") || SP.sL) {
            if (f.stun > 0 && !(B.fStun0 > 0) && now - (B.lastFire || 0) < 700) { B.spAt = now; B.spArm = adHas(SP, "spH") ? adPick(B, "spH", now, adD) : "on"; }
            B.fStun0 = f.stun;
            if (B.spAt && now - B.spAt < 1600 && B.spArm === "on") {
              var sgx = 0, sgy = 0, sgv = 0;
              (I.gems || []).forEach(function(g) { if (g.age == null || g.age > 1.8) return; var gx = wr(g.x - me.x, half), gy = wr(g.y - me.y, half); if (hy(gx, gy) > 20) return; var v = g.v || 1; sgx += gx * v; sgy += gy * v; sgv += v; });
              if (sgv >= (SP.clV || 25)) spillG = { x: me.x + sgx / sgv, y: me.y + sgy / sgv, v: sgv };
            }
          }
          // ---- their ram while only they're loaded: out of its line ----
          // In the recorded duels the pilot took 7 bumps a minute with only the
          // enemy loaded (the players: ~3), moving into them in 20 of 25. The
          // bumped ship is stunned twice as long (39 ticks v 20), and the
          // loaded one shoots it while it can't move: every hit the pilot took
          // on a stunned hull came 100-270 ms after a bump, and each knocked it
          // 33-41 units (a first hit: 5-10). So no ramming a loaded enemy;
          // with them coming in nose on us, sidestep their line (on every
          // ram it lost to the rusher in the simulator: 31-42% v 49%).
          var evade = !!SP.ev && loadedFoe && !canFire && !(me.stun > 0) && !SP.avoid && contact > 1.5 && contact < SP.ev && closing > 6 && contact / closing < .7 && contact / closing >= (SP.evT || 0) && (!SP.evA || aimedAt);
          // ms since our own stun ended (the nose is still swinging back)
          if (me.stun > 0) B.stunEnd = now;
          var recov = B.stunEnd > 0 ? now - B.stunEnd : 1e9;
          if (me.stun > 0 && SP.spS && claimG && claimAge < SP.spS && !loadedFoe) {
            // (stunned after our body shot: the nose on the spill, not on
            // them, so we're pointed at the gems when it ends)
            state = "CLAIM"; gemNear = claimG;
            why.unshift("stunned " + Math.round(me.stun) + "t: nose on the spill");
          } else if (me.stun > 0) {
            state = B.mode;
            why.unshift("stunned " + Math.round(me.stun) + "t: nose back on them");
          // (SP.kbC: how near the touch, in units between the hulls; 2.6 until
          // 1.3.25. Over a 25-minute duel v Noto, Noto's touch shots left
          // from under 8 (79 to the pilot's 48) and the pilot's from 8-12
          // (115 to 64): arriving, not touching. At 0.8, in the simulator
          // with the measured hull: 70-71% v 59-60%, better against all
          // three opponents and more of each spill taken.)
          } else if (contact < (SP.kbC != null ? SP.kbC : 2.6) + Math.max(0, closing) * Math.min(.12, (I.lag || .1) * .5) && canFire) {
            // (early by what we close while the press is on its way: the shot
            // has to leave at the touch, not after it)
            state = "KNOCKBACK";
            why.unshift("contact: shoot now");
          } else if (threat && (dplan || threat.at < .3) && !(SP.bump && contact < 9 && imminent) && !(canFire && goodShot && aligned)) {
            // (a good volley ready on the nose goes first: trade, don't flinch)
            state = "DODGE";
          } else if (evade) {
            state = "EVADE";
            why.unshift("they're loaded and ramming: off their line (" + Math.round(contact / closing * 1000) + " ms to contact)");
          } else if (SP.kd && loadedFoe && !canFire && myT > foeT + .2 && dist < SP.kd && !(f.stun > 0) && !(me.stun > 0)) {
            // (SP.kd: our gun empty, theirs loaded, and close: make space. In a
            // recorded round v MIXCANIX it took 8 of 8 touch shots this way:
            // the pilot had fired 1-1.8 s before (49-81 energy), sat 6-13
            // from them, and they charged in loaded at 16-21 a second; from
            // that close the contact came in under 0.3 s, too soon for the
            // sidestep. Owner's notes: up close, prone to bumps and knockback.)
            state = "SPACE";
            why.unshift("making space: their gun is loaded, ours back in " + Math.round(myT * 1000) + " ms");
          } else if (SP.sL && claimG && B.spAt && now - B.spAt < SP.sL * 1000 && claimAge < SP.sL + .3 && !(loadedFoe && contact < 6)) {
            // (SP.sL, from the players: after their clean short hits Wiktor
            // and Noto stayed on the spill until it could be taken and kept
            // 76-88% of it; the pilot pressed, shoved, rammed or shot again
            // in 60% of that time and kept 50-62%. So for sL s after our hit
            // lands, the spill comes before anything but a dodge or their ram)
            state = "CLAIM"; gemNear = claimG;
            why.unshift("on our spill: " + Math.round(claimV) + " gems");
          } else if (spillG && !(loadedFoe && contact < 6) && (!(SP.spH >= 2) || f.stun > 0 || !loadedFoe && foeT > (SP.spH >= 3 ? .4 : .15))) {
            state = "SPILL";
            why.unshift("holding the spill: " + Math.round(spillG.v) + " gems");
          } else if (cutG) {
            state = "CUT";
            why.unshift("cutting them off at the gems: shot at the touch (there in " + Math.round(cutG.t * 1000) + " ms)");
          } else if (bsGo) {
            state = "BUMPSHOT";
            why.unshift("bump shot: in loaded, fire at the touch (there in " + Math.round(tC * 1000) + " ms, their gun " + Math.round(foeT * 1000) + ")");
          } else if (SP.spP && claimG && claimAge < SP.spP) {
            // (a fresh spill we can get to first goes before ramming them)
            state = "CLAIM"; gemNear = claimG;
            why.unshift("claiming the spill: " + Math.round(claimV) + " gems");
          } else if (SP.bkC && foeDown && !canFire && !dblSoon && gemNear && (!SP.bkL || theyLead) && (function() {
              // (SP.bkC, owner: once they've been knocked about enough and we
              // have no shot left (gun empty, no double shot coming), pick up
              // the gems rather than keep ramming: a pile of at least bkC
              // fresh gems by the nearest one, while they're down. SP.bkL:
              // only when their gun is back first anyway, the next shot theirs)
              var v = 0; (I.gems || []).forEach(function(h) { if (h.age != null && h.age <= 3 && hy(wr(h.x - gemNear.x, half), wr(h.y - gemNear.y, half)) < 8) v += h.v || 1; });
              return v >= SP.bkC;
            })()) {
            state = "COLLECT";
            why.unshift("they're down " + Math.round(f.stun) + "t and the spill is big: taking the gems");
          } else if (foeDown && !canFire && !dblSoon && contact < 8 && (!theyLead || contact < 3) && !SP.avoid && !(gemNear && adOn(B, SP, "bk", now, adD)) &&
            // (SP.nbS: not when their gun is back by the time their stun ends
            // (+nbS s): v Noto (12:23, lost 2-5) 11 of his 63 body shots came
            // right after the pilot rammed him while he was stunned, and 21
            // within 0.4 s of a bump; the pilot's gun was empty for 60 of them)
            !(SP.nbS && foeT < f.stun / 60 + SP.nbS)) {
            state = "BUMP";
            why.unshift("they're stunned " + Math.round(f.stun) + "t: ram to keep them down");
          } else if (foeDown && !dblSoon && gemNear && !theyLead) {
            // knocked back, they can't come for the gems: take them
            state = "COLLECT";
            why.unshift("they're knocked back " + Math.round(f.stun) + "t: taking the gems");
          } else if (claimG) {
            state = "CLAIM"; gemNear = claimG;
            why.unshift("claiming the spill: " + Math.round(claimV) + " gems");
          } else if (SP.dsm && !canFire && !(f.stun > 0) && !(me.stun > 0) && foeT > .03 && foeT < SP.dsm && myT > foeT && contact < (SP.dsmR || 10) &&
            Math.abs(Math.sin(f.r - Math.atan2(-dy, -dx))) > .6) {
            // (SP.dsm, owner: disarm. Their gun is back first, within dsm s,
            // and their side is to us: ram it nose-first. A nose into a
            // shoulder stunned the shoulder 35-40 ticks and the nose 8-12 in
            // the recorded duels, so their shot waits and ours comes back.
            // v YILING (19:02) it was close, empty, with their side to it and
            // their shot due, and was shot.)
            state = "BUMP";
            why.unshift("disarm: their gun back in " + Math.round(foeT * 1000) + " ms, side to us: ram it");
          } else if (holdTight || holdOff) {
            state = "HOLD";
            why.unshift(holdTight ? "they're loaded, we're not, up close: hold tight (backing off or pushing in loses here)" : "both loaded, no shot yet: hold the gap, don't charge into theirs");
          } else if (wantHeal) {
            state = "COLLECT"; gemNear = heal;
            why.unshift((lowHP ? "low on health (" + Math.round(myHP) + "): " : "") + "taking " + Math.round(healV) + " gems" + (fHP != null ? " (health " + Math.round(myHP) + " v " + Math.round(fHP) + ")" : ""));
          } else if (SP.bump > 1 && contact < 7 && !canFire && !foeDown && !loadedFoe ||
            (m === "PRESS" || m === "ATTACK" && myT + .1 < foeT) && !SP.avoid && contact < 14 && !canFire && !dblSoon && !theyLead && !loadedFoe ||
            theyLead && !(f.stun > 0) && !SP.avoid && !canFire && contact < 1.5 && !(loadedFoe && (SP.rmL || adOn(B, SP, "rl", now, adD)))) {
            // (only when our gun is back no later than theirs: rammed while
            // they're loaded, we're the one stunned and shot. Already touching
            // with their shot first: nothing to lose, ram. SP.rmL: not when
            // their gun is loaded: v ZEX, 3 of his 7 body shots came while the
            // pilot was ramming him with his gun up.)
            state = "BUMP";
            why.unshift(theyLead ? "their shot first and they're on us: ram it off us" : "ram them: our gun is back first");
          } else if (theyLead && !canFire && m !== "RETREAT" && !(SP.nW || adOn(B, SP, "nw", now, adD))) {
            // (SP.nW: no waiting, it keeps pressing even with their shot first)
            // their shot first: don't walk into it; take gems off their nose
            // and come back when ours is ready
            state = "WAIT";
            why.unshift((f.stun > 0 ? "after our shots: they're up in " : "their shot first (") + Math.round(foeT * 1000) + " ms v ours " + Math.round(myT * 1000) + (f.stun > 0 ? ": off their nose, taking gems" : "): taking gems, off their nose"));
          } else if (reenter) state = "REENTER";
          // ---- where to be ----
          if (state === "DODGE") {
            // ways out, flown ahead: across the bolt either way, forward or
            // back at an angle, coasting, braking; the one that clears with
            // room and keeps the nose near them wins; none clears: brace
            var ba = hb ? hb.a : bear, best = dplan;
            if (best && (!B.dodge || B.dodge.p !== best.p)) B.dodge = { p: best.p, at: now };
            if (best) {
              out = { aim: best.p.aim, up: best.p.up, glide: best.p.glide, side: best.p.side, brake: best.p.brake, coast: best.p.coast };
              why.unshift(best.p.side ? "side-step (RCS strafe)" : best.p.up ? "side-step " + Math.round(((best.p.aim - ba) / D2R + 540) % 360 - 180) + "°" : best.p.coast ? "coast clear (RCS off)" : "brake clear (RCS on)");
              fireOk = !!best.p.side;
            } else {
              // counter knockback: RCS off, engine off, take it near-parallel:
              // face the shooter a little off line, or show the back
              var h1 = ba + PI + .26 * (sd(me.r, ba + PI) >= 0 ? 1 : -1), h2 = ba;
              out = { aim: Math.abs(sd(me.r, h1)) <= Math.abs(sd(me.r, h2)) + .3 ? h1 : h2, up: false, glide: !!I.rcs, side: 0, coast: 1 };
              why.unshift("brace: RCS off, nose along the bolt");
              // (facing the shooter is near-parallel too: the shot back may go)
              fireOk = I.aim && Math.abs(sd(I.aim.deg * D2R, ba + PI)) < 25 * D2R;
              if (fireOk) out.aim = I.aim.deg * D2R;
              state = "DODGE"; B.brace = now;
            }
          } else if (state === "WAIT") {
            // the best gem near us that isn't in front of their gun; none: a
            // spot ~28 out, well off their nose, on the side we're already on
            var gw = null, gws = -1e9;
            (I.gems || []).forEach(function(g) {
              var a1 = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)); if (a1 > 45) return;
              var gfx = wr(g.x - f.x, half), gfy = wr(g.y - f.y, half), a2 = hy(gfx, gfy), off = Math.abs(sd(Math.atan2(gfy, gfx), f.r));
              var sc = -a1 / 10 - (off < .5 && a2 < 40 ? 3 : 0) - (a2 < 12 ? 2 : 0);
              // (SP.wD: their shot first, so not gems within wD of them: v
              // FIGHT OR DIE (21:01), empty with them loaded, the pilot moved
              // toward them 71% of the time (they, the other way round, 51%)
              // and from 12-45 that cost 0.31-0.47 of their hits a second)
              if (SP.wD && foeT < .3 && a2 < SP.wD) sc -= SP.wP || 4;
              if (sc > gws) { gws = sc; gw = g; }
            });
            var wx, wy;
            if (gw) { wx = wr(gw.x - me.x, half); wy = wr(gw.y - me.y, half); }
            else {
              var side0 = sd(Math.atan2(-dy, -dx), f.r) >= 0 ? 1 : -1, wa = f.r + side0 * 1.7;
              wx = wr(f.x + Math.cos(wa) * 28 - me.x, half); wy = wr(f.y + Math.sin(wa) * 28 - me.y, half);
            }
            var wl = hy(wx, wy) || 1;
            wx /= wl; wy /= wl;
            // (SP.wD: inside wD with their gun up, not closing in: what takes
            // us toward them is swapped for across)
            if (SP.wD && foeT < .3 && dist < SP.wD && dist > 8) {
              var tw = (wx * dx + wy * dy) / Math.max(dist, .01);
              if (tw > 0) { wx -= tw * dx / dist; wy -= tw * dy / dist; var wl2 = hy(wx, wy); if (wl2 < .2) { var sg2 = sd(Math.atan2(-dy, -dx), f.r) >= 0 ? 1 : -1; wx = -dy / dist * sg2; wy = dx / dist * sg2; } else { wx /= wl2; wy /= wl2; } why.push("not closing in on their loaded gun"); }
            }
            // their gun up (or nearly) and their nose on us: not straight
            // there, across their line first (straight in or out is easy to lead)
            var fmx = wr(me.x - f.x, half), fmy = wr(me.y - f.y, half), fml = hy(fmx, fmy) || 1, offN = sd(Math.atan2(fmy, fmx), f.r);
            if (foeT < .3 && Math.abs(offN) < .55) {
              var sg = offN >= 0 ? 1 : -1, px = -fmy / fml * sg, py = fmx / fml * sg;
              wx = wx * .5 + px; wy = wy * .5 + py; wl = hy(wx, wy) || 1; wx /= wl; wy /= wl;
              why.push("across their line");
            }
            vd.x = wx * top; vd.y = wy * top;
          } else if (state === "HOLD") {
            vd.x = f.vx; vd.y = f.vy;
            var hmx = wr(me.x - f.x, half), hmy = wr(me.y - f.y, half), hml = hy(hmx, hmy) || 1, hoff = sd(Math.atan2(hmy, hmx), f.r);
            if (Math.abs(hoff) < .5) { var hs = hoff >= 0 ? 1 : -1; vd.x += -hmy / hml * hs * top * .6; vd.y += hmx / hml * hs * top * .6; why.push("off their nose"); }
          } else if (state === "SPACE") {
            // away at an angle, to the side away from their nose (kept 0.6 s),
            // the tail to them
            var axx = -dx / Math.max(dist, .01), axy = -dy / Math.max(dist, .01), offK = sd(Math.atan2(-dy, -dx), f.r);
            if (!(B.kdAt && now - B.kdAt < 600)) { B.kdSide = Math.abs(offK) < .08 ? (B.rnd() < .5 ? -1 : 1) : offK > 0 ? 1 : -1; B.kdAt = now; }
            var kca = Math.cos(.6), ksa = Math.sin(.6) * B.kdSide, kvx = axx * kca - axy * ksa, kvy = axx * ksa + axy * kca;
            vd.x = kvx * top; vd.y = kvy * top;
          } else if (state === "SPILL") {
            // onto the gems and hover there, nose on them
            var spx = wr(spillG.x - me.x, half), spy = wr(spillG.y - me.y, half), spl = hy(spx, spy) || 1, spa = Math.atan2(spy, spx);
            var sps = top * Math.min(1, Math.max(0, (spl - 1.5) / 9));
            vd.x = spx / spl * sps; vd.y = spy / spl * sps;
            if (spl > 3) out = { aim: spa, up: Math.abs(sd(me.r, spa)) < 60 * D2R && spl > 4, glide: !!I.rcs, side: 0 };
          } else if (state === "COLLECT" || state === "CLAIM") {
            var cx = wr(gemNear.x - me.x, half), cy = wr(gemNear.y - me.y, half);
            // (SP.rch: a gem is taken from 6.0 away (4,451 pickups in the
            // recorded duels), and a spill lands as a ring 6-10 round where
            // the hit was; the players circled 5.5-8 from its middle and took
            // it all. So: aim up to rch inside the gem, towards the middle of
            // its pile, not at the gem itself)
            if (SP.rch) {
              var pmx = 0, pmy = 0, pmv = 0;
              (I.gems || []).forEach(function(h) { if (h.age == null || h.age > 2.5) return; var hx = wr(h.x - gemNear.x, half), hyy = wr(h.y - gemNear.y, half); if (hy(hx, hyy) > 16) return; var v = h.v || 1; pmx += hx * v; pmy += hyy * v; pmv += v; });
              if (pmv) { pmx /= pmv; pmy /= pmv; var pml = hy(pmx, pmy); if (pml > .5) { var sh = Math.min(SP.rch, pml) / pml; cx += pmx * sh; cy += pmy * sh; } }
            }
            var cl2 = hy(cx, cy) || 1;
            // (full speed until close, then ease in: at full speed it ran over
            // the gems and circled back)
            // (SP.gF: the floor of that, as a share of top speed; the owner:
            // keep the thrust on going for gems, the players flew through)
            var cs = top * Math.min(1, Math.max(SP.gF || .35, cl2 / 12));
            // (SP.rT: a spilled gem can't be taken for its first ~0.95 s; at
            // full speed the pilot got onto its spill early, passed over gems
            // it couldn't take yet and was off them when they could be. After
            // its clean short hits (Wiktor, Noto, Canim) it was 6-7 from the
            // pile at 0.4-0.7 s and 9-11 at 1.0-1.5 s, keeping 50-62%; the
            // players were 5.5-8 at 1.0 s and kept 76-88%. So: arrive as it
            // ripens, rT of top speed at least)
            if (SP.rT && gemNear.age != null && gemNear.age < .95 && cl2 > 1) cs = Math.min(cs, Math.max(top * SP.rT, cl2 / Math.max(.05, (.95 - gemNear.age) * 60)));
            vd.x = cx / cl2 * cs; vd.y = cy / cl2 * cs;
          } else if (state === "KNOCKBACK") {
            // point blank: the shot pushes them along our line, out of the
            // pool. Driving into it (SP.kbT): in the recorded duels a close
            // shot pushed 12.3 a second with the shooter backing off, 14.1 at
            // 0-6 a second into it, 16.0 at 6-12 and 17.8 above 12 (~2,000
            // hits); the pilot's were fired standing still (0-1 a second).
            out = { aim: bear, up: SP.kbT ? Math.abs(sd(me.r, bear)) < 40 * D2R : false, glide: !!I.rcs, side: 0 };
          } else if (state === "EVADE") {
            // across their line and a little back, to the side away from
            // their nose (a coin flip when it's dead on us), kept 0.7 s
            var ex = -dx / Math.max(dist, .01), ey = -dy / Math.max(dist, .01), offE = sd(Math.atan2(-dy, -dx), f.r);
            if (!(B.evAt && now - B.evAt < 700)) { B.evSide = Math.abs(offE) < .08 ? (B.rnd() < .5 ? -1 : 1) : offE > 0 ? 1 : -1; B.evAt = now; }
            var evb = SP.evB != null ? SP.evB : .5, evx = -ey * B.evSide * .85 + ex * evb, evy = ex * B.evSide * .85 + ey * evb, evl = hy(evx, evy) || 1;
            vd.x = evx / evl * top; vd.y = evy / evl * top;
          } else if (state === "CUT") {
            // to the gems they're heading for, nose on where they'll be
            var cgx = wr(cutG.g.x - me.x, half), cgy = wr(cutG.g.y - me.y, half), cga = Math.atan2(cgy, cgx);
            // (SP.cutP: not straight down their line of sight to the gems: a
            // waypoint off to the side of their path, so we come in from
            // outside their nose; the last stretch straight. Owner's notes:
            // Offensive Positioning.)
            if (SP.cutP && hy(cgx, cgy) > 12) {
              var fdx = wr(cutG.g.x - f.x, half), fdy = wr(cutG.g.y - f.y, half), fdl = hy(fdx, fdy) || 1, px0 = -fdy / fdl, py0 = fdx / fdl;
              if (px0 * -cgx + py0 * -cgy < 0) { px0 = -px0; py0 = -py0; }
              var wpx = cgx + px0 * SP.cutP, wpy = cgy + py0 * SP.cutP; cga = Math.atan2(wpy, wpx);
            }
            out = { aim: cga, up: Math.abs(sd(me.r, cga)) < 70 * D2R, glide: false, side: 0 };
            if (hy(cgx, cgy) < 6) out.aim = bear;
          } else if (state === "BUMPSHOT") {
            // straight in where they'll be, nose on them for the shot
            var lb = lead(me, { x: 0, y: 0 }, 0, f, { x: f.vx, y: f.vy }, 60);
            out = { aim: lb.a, up: Math.abs(sd(me.r, lb.a)) < 70 * D2R, glide: false, side: 0 };
          } else if (state === "BUMP") {
            // full speed into them: contact knocks their nose off us
            var lv = lead(me, { x: 0, y: 0 }, 0, f, { x: f.vx, y: f.vy }, 60);
            out = { aim: lv.a, up: Math.abs(sd(me.r, lv.a)) < 95 * D2R, glide: false, side: 0 };
            fireOk = false;
          } else {
            var bestT = null, shove = false;
            if (state === "PRESS" && !SP.avoid) {
              // Charge them head-on. With gems about, from the pool side: get
              // between them and the gems first, then drive straight through
              // them, so the contact and the point-blank volley send them out
              // of the pool.
              bestT = { x: f.x + f.vx * 12, y: f.y + f.vy * 12 }; shove = true;
              // (in their reach with their shot due, the line in wanders 5-10
              // either side, switching at odd times: a straight charge is easy
              // to lead. Any other time it goes straight: weaving all the way
              // in let a rusher reach us first, 83% -> 60% won)
              if (dist > 18 && dist < 40 && foeT < .8) {
                if (!(now < B.jkAt)) { B.jk = (B.rnd() < .5 ? -1 : 1) * (5 + B.rnd() * 5); B.jkAt = now + 350 + B.rnd() * 550; }
                bestT.x += -Math.sin(bear) * B.jk; bestT.y += Math.cos(bear) * B.jk;
              }
              if (P && P.n >= 2 && fpd < P.r + 30) {
                var pux = wr(P.x - f.x, half), puy = wr(P.y - f.y, half), pul = hy(pux, puy) || 1; pux /= pul; puy /= pul;
                var poolSide = (-dx * pux - dy * puy) / Math.max(dist, .01);
                if (poolSide > .45 || dist < rr + 5) why.unshift("shove: driving them out of the pool");
                else {
                  var bx = -dx / Math.max(dist, .01), by = -dy / Math.max(dist, .01);
                  bestT = { x: f.x + pux * (rr + 9) + bx * 7, y: f.y + puy * (rr + 9) + by * 7 };
                  why.unshift("getting between them and the gems");
                }
              } else why.unshift("charging");
            } else {
              // a point on a ring round them: the ring by mode; on it, the spot
              // nearest the pool, off their nose, below them early on, and near us
              var Dw = state === "RETREAT" ? SP.dwR : state === "PRESS" ? (SP.dwP || SP.dwA) : SP.dwA;
              var early = now - B.start < 6000 || dist > reach * 1.2;
              var bt = -1e9;
              for (var k = 0; k < 24; k++) {
                var th = k * TAU / 24, tx = f.x + Math.cos(th) * Dw, ty = f.y + Math.sin(th) * Dw, sc2 = 0;
                var mdx = wr(tx - me.x, half), mdy = wr(ty - me.y, half), md = hy(mdx, mdy);
                sc2 -= md / 25;
                if (P && P.n >= 2) {
                  var pdx = wr(P.x - tx, half), pdy = wr(P.y - ty, half);
                  sc2 -= (state === "RETREAT" ? .5 : SP.poolW) * Math.max(0, hy(pdx, pdy) - P.r * .6) / 15;
                  if (state === "PRESS") sc2 += 1.2 * Math.cos(sd(th, Math.atan2(wr(P.y - f.y, half), wr(P.x - f.x, half))));
                }
                if (foeCan) sc2 -= 1.3 * Math.max(0, Math.cos(sd(th, f.r)) - .5) * 2;
                if (early) sc2 += .9 * cl((f.y - ty) / Dw, -1, 1);
                if (state === "RETREAT") sc2 -= .4 * Math.max(0, Math.cos(sd(th, f.r)));
                if (sc2 > bt) { bt = sc2; bestT = { x: tx, y: ty }; }
              }
            }
            if (state === "REENTER" && P) {
              // a curved way back in, from one side, never in a straight line
              var px = wr(P.x - me.x, half), py = wr(P.y - me.y, half), pl = hy(px, py) || 1, ux = px / pl, uy = py / pl;
              var bend = pl > P.r + 22 ? (P.r + 10) * B.reSide : 0;
              bestT = { x: P.x - uy * bend, y: P.y + ux * bend };
              why.unshift("back to the pool (" + P.n + " gems), curving " + (B.reSide > 0 ? "left" : "right"));
            }
            var tx2 = bestT.x, ty2 = bestT.y;
            if ((!shove || SP.shG) && state !== "RETREAT") {
              // pick up the gem nearest us that is closer to us than to them
              // (SP.shG: charging too, gems within shG on the way: v HEAVENLY
              // 5,683 gems went to him while it charged him, 11 from him and
              // 19 from it 0.6 s before; charging, it took none in passing)
              var gt = null, gd = 1e9, gR = shove ? SP.shG : 16;
              (I.gems || []).forEach(function(g) {
                var a1 = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)), a2 = hy(wr(g.x - f.x, half), wr(g.y - f.y, half));
                if (a1 < gR && a1 < a2 * .9 && a1 < gd && (!shove || g.age == null || g.age > .9)) { gd = a1; gt = g; }
              });
              if (gt) { tx2 = tx2 * .5 + (me.x + wr(gt.x - me.x, half)) * .5; ty2 = ty2 * .5 + (me.y + wr(gt.y - me.y, half)) * .5; }
            }
            var gx = wr(tx2 - me.x, half), gy = wr(ty2 - me.y, half), gl = hy(gx, gy);
            var spd = shove || state === "REENTER" ? top : Math.min(top, gl * .05 + (state === "PRESS" ? .15 * top : 0));
            if (gl > .01) { vd.x = gx / gl * spd; vd.y = gy / gl * spd; }
          }
          // ---- bump shots: at the touch, or once the bounce has settled ----
          // In a recorded duel the pilot's shots within 150 ms of a contact hit
          // 19 of 22 (and 23 of 27 just before it), but 150-400 ms after it only
          // 5 of 12: by then the knock has turned the nose and the drift. The
          // other player fired at the touch or waited (400 ms on: 20 of 24).
          if (contact < 1.2) { if (!(B.cAt > 0)) B.cAt = now; } else if (contact > 4) B.cAt = 0;
          var cdt = B.cAt > 0 ? now - B.cAt : -1, settling = cdt > 150 && cdt < 400;
          // (SP.bsS: not while the nose is already on them, within bsS deg and
          // steady: against FIGHT OR DIE and NO MERCY BOT it touched them
          // loaded, nose 2-6 deg off, held for the bounce and was rammed or
          // shot first; shots at a touch with the nose under 8 deg hit 34 of 34)
          if (settling && SP.bsS && aim && aRad != null && Math.abs(sd(me.r, aRad)) < SP.bsS * D2R && Math.abs(me.w || 0) < .03) settling = false;
          // ---- the volley ----
          var fire = false, fwhy = null, wantFace = false, soon = false;
          var visible = f.visible !== false;
          if (!fireOk || !canFire) {
            // (not ready, or the move can't take a shot)
          } else if (state === "BUMPSHOT") {
            fwhy = "bump shot: holding it for the touch";
          } else if (state === "CUT") {
            if (dist < 9 && goodShot) { wantFace = true; fire = aligned; fwhy = "cut: point blank"; } else fwhy = "cut: holding the shot for the touch";
          } else if (settling) {
            wantFace = true; fwhy = "bump: holding the shot till the bounce settles";
          } else if (state === "KNOCKBACK") {
            // (and steady: in a recorded duel most of the pilot's close misses
            // were touch shots fired with the nose 22-42 deg off and turning
            // 0.08-0.14 rad a tick; same timing margin as the other shots)
            // (SP.kbL: how far off the nose may be, at least; 20 deg until
            // 1.3.23. Over three duels the pilot's close shots hit 68 of 68
            // with the nose under 10 deg off, 19 of 24 at 10-20, 11 of 27 at
            // 20 and more. At 14 it won 56-57% v 55% in the simulator on two
            // sets of seeds; holding for a steady nose (kbW, kbS) didn't.)
            var kbLim = SP.kbL ? Math.max(tol, SP.kbL * D2R) : Math.max(tol, 20 * D2R);
            fire = Math.abs(sd(me.r, bear)) <= kbLim && (!SP.kbW || Math.abs(me.w || 0) < SP.kbW || Math.abs(sd(me.r, bear)) < 8 * D2R) && (!SP.kbS || Math.abs(sd(me.r - (SP.aj || 0) * (me.w || 0), bear)) <= kbLim && Math.abs(sd(me.r + 3 * (me.w || 0), bear)) <= kbLim * 1.3);
            // (SP.kbA: beyond kbA between the hulls it takes the ordinary aim
            // check, nose and swing on the lead: the 14 deg allowance was
            // set for shots at the touch, ~8 between centres. v Noto on
            // 1.3.50 (contact shot from 4 apart) 4 of the 8 misses were
            // these, from 9-12 with the nose 4-22 deg off and turning
            // 0.06-0.11 rad a tick; over five duels the contact shots that
            // missed turned 0.08-0.10 a tick, the ones that hit 0.04-0.06)
            if (SP.kbA && contact > SP.kbA && aim) fire = aligned;
            wantFace = true; fwhy = "knockback shot";
          } else if (!visible && !(aim && aim.hit)) {
            // FOV prefire: where they should be (last seen, pulled by the gems)
            if (f.seenAgo < 2500 && dist < reach * 1.15 && (overcap || E >= cost * SP.pre)) {
              var tp = { x: f.x, y: f.y };
              if (P && P.n >= 2) { tp.x = f.x * .65 + (f.x + wr(P.x - f.x, half)) * .35; tp.y = f.y * .65 + (f.y + wr(P.y - f.y, half)) * .35; }
              var pl2 = lead(me, { x: me.vx, y: me.vy }, I.shot.k || 1, tp, { x: f.vx, y: f.vy }, S);
              if (pl2.d < reach * 1.02) {
                aRad = pl2.a; wantFace = true;
                fire = Math.abs(sd(me.r, aRad)) * .8 <= 2.5 * D2R; fwhy = "prefire (off screen)";
              }
            }
          } else if (goodShot) {
            wantFace = true;
            fwhy = f.stun > 0 ? (now - B.lastFire < 1600 ? "double shot" : "they are stunned: full volley") : outTime && pHit < .35 ? "out-timing their shot" : counter ? "counter-shot after theirs" : overcap ? "energy full" : pHit > .8 ? "clean shot" : "full volley";
            fire = aligned;
            // (SP.fMin: keep a reserve: no ordinary shot under fMin energy,
            // unless they're stunned, it's point blank, the bar is full or
            // the hit is near certain. In the bullring duels ZEX fired at a
            // median 113-122 energy and CANIM 104-114, the pilot at 95-104:
            // its next shot came later)
            if (fire && SP.fMin && E < SP.fMin && !(f.stun > 0) && !overcap && dist > 12 && pHit < .9) { fire = false; why.push("keeping a reserve (" + Math.round(E) + " of " + SP.fMin + ")"); }
            // (SP.fR: no ordinary shot from further than fR: the spill lands by
            // them, not us. v Wiktor (22:31) the pilot landed 57 of its hits
            // from 25-40 and he took back 43% of what they spilled; he shot
            // from 12-25 (54 of his) and kept 69% of his. Not when they're
            // stunned, the bar is full or the shot is near certain.)
            if (fire && SP.fR && dist > SP.fR && !(f.stun > 0) && !overcap && pHit < .95) { fire = false; why.push("too far: the spill would be theirs (" + Math.round(dist) + ")"); }
          }
          // No shot while the nose is swinging fast: in a recorded duel the
          // misses that went far off were fired turning up to 0.21 rad a tick
          // with the nose 64-133 deg off (missed shots: turning 0.058 a tick,
          // hits 0.02). (Holding also when one of theirs was about to land, or
          // from 0.06 a tick, cost fights in the simulator: 40-44% v 51%.)
          if (fire && state !== "KNOCKBACK" && Math.abs(me.w || 0) > .09) { fire = false; why.push("steadying the shot"); }
          // Just out of a stun the nose is still swinging back: in the
          // recorded duels the pilot fired 33 shots in the first 300 ms after
          // its stun ended and hit 20 (61%); the player fired 2, the players in
          // a 25-minute duel once in 15-25 recoveries, waiting until 300 ms
          // on (90% and more). Wait too, unless they're stunned up close, or it's a
          // touch shot with the nose already steady on them. (SP.rw was 300
          // until 1.3.21; a simulator sweep put 500 ahead: 60-61% v 48-54%
          // against the pilot's own kind on three seed sets, level against
          // the rusher; 800 won more against its own kind but lost to the
          // rusher.)
          if (fire && recov < SP.rw && !(f.stun > 0 && dist < 15) &&
            (state !== "KNOCKBACK" || Math.abs(me.w || 0) > .09 || Math.abs(sd(me.r, bear)) > tol)) { fire = false; why.push("steadying after the knock (" + Math.round(recov) + " ms)"); }
          // (SP.sF: our own gun works stunned too: the nose can't be turned,
          // so it fires when the spin, flown on by the lag, brings it onto
          // the shot. v HEAVENLY he hit 33 of 85 that way, the pilot fired 14)
          if (SP.sF && !fire && me.stun > 0 && gunR && E >= cost * .995 && aim && aim.hit && visible) {
            var sfK = Math.round((I.lag || 0) * 60), sfR = me.r + (me.w || 0) * sfK, sfT = Math.max(tol, Math.atan2(f.rad * .7, Math.max(dist, 1)));
            if (Math.abs(sd(sfR, aRad)) <= sfT && Math.abs(sd(me.r, aRad)) <= sfT * 1.5) { fire = true; fwhy = "stunned shot: the spin is on them"; }
          }
          // (aim first: between shots it moves freely; from just before the
          // gun is ready the nose is on the shot and it only thrusts that way)
          // (SP.clN: taking gems, the nose goes to the gems, not onto the next
          // shot, unless they're loaded and near. Over a 25-minute duel v
          // Noto, nearer its own spilled gems (9 v 21 away) the pilot thrust
          // 44% of the time with the nose on the gems 30%, pre-aiming at
          // them, and took 46% of those gems; Noto in the same spot thrust
          // 91% and took 64%.)
          if ((state === "CLAIM" || state === "COLLECT") && B.state !== "CLAIM" && B.state !== "COLLECT") B.clArm = adHas(SP, "clN") ? adPick(B, "clN", now, adD) : SP.clN ? "on" : "off";
          if ((SP.clN || adHas(SP, "clN")) && B.clArm === "on" && (state === "CLAIM" || state === "COLLECT") && !fire && gemNear && hy(wr(gemNear.x - me.x, half), wr(gemNear.y - me.y, half)) > 3 && !(loadedFoe && dist < (SP.clN > 1 ? SP.clN : 20))) { wantFace = false; preAim = false; }
          soon = !wantFace && preAim;
          // ---- tip dodge (SP.tpD) ----
          // Their gun loaded and on us: the nose or the tail on them, never the
          // side. Over ~2,200 replayed shots a laser 2-3 off the centre hit
          // 78% of side-on hulls and 20% of nose- or tail-on ones. Moving
          // across their line, it thrusts that way and then glides with the
          // nose swung back on them (RCS), so the slide goes on, the side
          // doesn't show. (From the owner's notes: Tip Dodge; and re-entering
          // the pool, never show them the side.)
          var tipD = !!SP.tpD && !out && loadedFoe && aimedAt && !fire && !wantFace && !(me.stun > 0) && state !== "DODGE" && state !== "KNOCKBACK";
          if (tipD) {
            var vda = hy(vd.x, vd.y) > .01 ? Math.atan2(vd.y, vd.x) : me.r, tipA = Math.cos(vda - bear) >= 0 ? bear : bear + PI;
            if (Math.abs(sd(vda, tipA)) < (SP.tpD > 1 ? SP.tpD : 25) * D2R) tipA = vda;
            // (SP.tpA/tpV, the owner's angled tip: the nose or tail an angle
            // off them, up to tpA deg either side, swung slowly (tpV deg a
            // second) to a new random angle when it gets there, not snapped:
            // a hull that turns gradually is hard to read)
            if (SP.tpA) {
              var TP = B.tpO || (B.tpO = { a: 0, g: 0, at: now });
              var tdt = Math.min(.1, (now - TP.at) / 1000); TP.at = now;
              if (Math.abs(TP.g - TP.a) < 1) TP.g = (B.rnd() * 2 - 1) * SP.tpA;
              TP.a += cl(TP.g - TP.a, -(SP.tpV || 60) * tdt, (SP.tpV || 60) * tdt);
              tipA += TP.a * D2R;
            }
            out = drive(B, I, vd, tipA, { hold: true, guard: guard, bearing: bear });
            why.push("tip on them: their gun is loaded");
          }
          if (!out) {
            var faceAim = (wantFace || soon) && aRad != null ? aRad : bear;
            out = drive(B, I, vd, faceAim, { hold: wantFace || soon, guard: guard, bearing: bear });
            // (SP.gT: going for gems the engine stays on while the nose is
            // along the way we want to go, at speed: the speed match let it
            // coast. Players had thrust on 68-82% of the 0.6 s before a
            // pickup, the pilot 53-56%.)
            if (SP.gT && (state === "COLLECT" || state === "CLAIM") && !out.up && !out.slow) {
              var gvA = Math.atan2(vd.y, vd.x);
              if (hy(vd.x, vd.y) > .5 * top && Math.abs(sd(out.aim, gvA)) < 35 * D2R && Math.abs(sd(me.r, gvA)) < 35 * D2R) out.up = true;
            }
            if (soon) why.push(dblSoon ? "double shot: they're stunned " + Math.round(f.stun) + "t, gun back in " + Math.round(readyT * 1000) + " ms" : "pre-aiming: gun ready in " + Math.round(readyT * 1000) + " ms");
          } else if (wantFace && aRad != null && state !== "DODGE") out.aim = aRad;
          if (fwhy) why.push(fire ? fwhy : fwhy + " · lining up");
          // ---- after a knock: coast if the drift helps, otherwise brake or thrust back ----
          if (me.stun > 0) {
            out.up = false;
            out.aim = aRad != null ? aRad : bear;
            // (SP.spU: the last spU ticks of a stun, thrust held when the nose
            // is near where we go next, so it bites the moment the stun ends;
            // to a fresh spill if we can claim it and they're not loaded,
            // else at them. In a recorded session, knocked back by a body
            // shot, the players held thrust 50% of the time 0.75 s on and
            // 72% at 1 s, turned back to their spill and took 38% of it; the
            // pilot 25% and 43%, and 20%.)
            if (SP.spU && me.stun <= SP.spU) {
              var sgA = claimG && claimAge < 2 && !loadedFoe ? Math.atan2(wr(claimG.y - me.y, half), wr(claimG.x - me.x, half)) : bear;
              out.aim = sgA; out.up = Math.abs(sd(me.r, sgA)) < 75 * D2R;
            }
          }
          // ---- the bait (SP.bt, owner's notes: tip dodge with RCS) ----
          // Against a player who aims at the cockpit: crossing their line with
          // their gun loaded, slide nose-first (RCS glide, the nose leading
          // the drift), so the shot that leads the cockpit crosses ahead of
          // the hull, where it goes through. Side-on and sliding nose-first,
          // the players' hit rate on the pilot was ~46% (Noto 13/28, ADRIANA
          // 9/19, YILING 8/18); Noto's overall ~80%.
          if (baitOn && out && loadedFoe && !fire && !wantFace && !(me.stun > 0) && dist > 8 && dist < 40 && readyT > .25 &&
            (state === "EVADE" || state === "WAIT" || state === "RETREAT" || state === "COLLECT" || state === "CLAIM" || state === "REENTER" || state === "HOLD")) {
            var bvs = hy(me.vx, me.vy) * 60, bva = Math.atan2(me.vy, me.vx);
            if (bvs > 8 && Math.abs(Math.sin(bva - bear)) > .6) { out.aim = bva; out.up = !I.rcs; out.glide = !!I.rcs; why.push("bait: sliding nose-first (" + BT.f + " of their shots passed ahead of the nose)"); }
          }
          B.btInfo = SP.bt ? BT.f + "/" + BT.m + "/" + BT.b + (baitOn ? " BAIT" : "") : "";
          // ---- the slant (SP.sl, owner: dodge mid/long shots, don't run
          // straight into them) ----
          // Coming at them down their line with their gun up and on us: come
          // in at sl deg off it instead, one side for 0.6-1.1 s, then the
          // other. In the recorded duels shots from 18-50 hit 85% of hulls
          // moving under 3 u/s across the bolt and 75% of those over 10; the
          // pilot's median was 4.4, ZΣX's 7.6. Only while our own gun is a
          // while off or there's no good shot yet (the nose is back on the
          // shot before it's ready).
          // (SP.slG: also when our own gun is up but there's no good shot yet:
          // charging in nose-on, they shoot first. SP.slW: sitting still in
          // WAIT/HOLD with their shot on us, slide across at slW deg instead:
          // in the simulator that's where most of those moments were.)
          var slOn = SP.sl && out && out.aim != null && loadedFoe && fErr < 20 && !fire && !(me.stun > 0) &&
            dist >= (SP.slN || 20) && dist < (SP.slF || 50) && (!wantFace && readyT > (SP.slR || .4) || !SP.slQ && !goodShot && (!wantFace || SP.slG));
          if (slOn && (!B.slS || now > B.slT)) {
            var latV = -me.vx * Math.sin(bear) + me.vy * Math.cos(bear);
            B.slS = !B.slS ? (latV >= 0 ? 1 : -1) : -B.slS; B.slT = now + 600 + 500 * B.rnd();
          }
          if (slOn && out.up && Math.abs(sd(out.aim, bear)) < 35 * D2R &&
            (state === "PRESS" || state === "ATTACK" || state === "WAIT" || state === "COLLECT" || state === "CLAIM" || state === "HOLD" || state === "REENTER")) {
            out.aim = bear + B.slS * SP.sl * D2R; why.push("slant: their gun is up and on us, not straight down their line");
          } else if (slOn && SP.slW && !out.up && (state === "WAIT" || state === "HOLD") && hy(me.vx, me.vy) * 60 < 14) {
            out.aim = bear + B.slS * SP.slW * D2R; out.up = true; why.push("slant: not a still target with their shot on us");
          }
          // ---- the knock line (SP.kg, owner's idea) ----
          // Their gun up and on us, ours not ready, fresh gems near: stand
          // between them and the gems, kg in front of the gems on their line,
          // RCS off. Their hit adds ~13 u/s along the shot and, gliding, the
          // drift carries us through the gems (a full ship still takes them:
          // 164 pickups at 715+ gems in the FIGHT OR DIE duel). Only a trade
          // worth taking (owner): a shot it can't avoid anyway (inside kgR:
          // from under 25, 85-90% of shots land) and a pile worth at least kgM.
          var kgOn = false;
          if (SP.kg && out && !(me.stun > 0) && loadedFoe && fErr < 25 && !fire && (readyT > .3 || !goodShot) && dist > 8 && dist < (SP.kgR || 35) &&
            (state === "WAIT" || state === "HOLD" || state === "EVADE" || state === "RETREAT" || state === "COLLECT" || state === "CLAIM")) {
            var kgx = 0, kgy = 0, kgV = 0;
            (I.gems || []).forEach(function(g) {
              if (g.age == null || g.age > 3) return;
              var gx = wr(g.x - me.x, half), gy = wr(g.y - me.y, half);
              if (hy(gx, gy) < 16) { kgx += gx * (g.v || 1); kgy += gy * (g.v || 1); kgV += g.v || 1; }
            });
            if (kgV >= (SP.kgM || SP.clV || 25)) {
              kgx /= kgV; kgy /= kgV;
              var fgx = dx - kgx, fgy = dy - kgy, fgl = hy(fgx, fgy);
              if (fgl > 6) {
                var ktx = kgx + fgx / fgl * SP.kg, kty = kgy + fgy / fgl * SP.kg, ktl = hy(ktx, kty);
                out.aim = ktl > 1.5 ? Math.atan2(kty, ktx) : bear; out.up = ktl > 1.5; kgOn = true; B.kgUntil = now + 900;
                why.push("knock line: the gems behind us on their shot");
              }
            }
          }
          // ---- never take a bump side-on while they have the shot ----
          // (from the owner: bumping with the side of the ship in a high-risk
          // spot is the biggest taboo in duelling. In the recorded duels a
          // risky bump on the shoulder stunned that hull 35-40 ticks and the
          // other 8-12, and it was shot after 70-83% of them.) When their gun
          // comes back before ours and contact is about to happen, the hull
          // goes nose-on to them (or back-on, if already turning away) and
          // stops driving in. A sidestep only starts with time to clear
          // (SP.evT): moving across their line is side-on.
          // (only when the paths as they are now still meet: closest pass of
          // the two hulls under the hull sizes within 0.45 s. Bracing earlier
          // cut short sidesteps that would have cleared. In the simulator,
          // with side-on bumps modelled as measured, against the rusher: 43%
          // won v 29% for 1.3.15, side-on bumps while they're loaded 68 -> 38.)
          var rvx = (f.vx - me.vx) * 60, rvy = (f.vy - me.vy) * 60, rv2 = rvx * rvx + rvy * rvy;
          var tCl = rv2 > 1e-6 ? Math.max(0, -(dx * rvx + dy * rvy) / rv2) : 1e9, dCl = hy(dx + rvx * tCl, dy + rvy * tCl);
          var riskBump = !!SP.sg && !(f.stun > 0) && !(me.stun > 0) && foeT < .35 && foeT + .1 < myT && contact < SP.sg && closing > 2 &&
            tCl < .45 && dCl < rr + (SP.sgM != null ? SP.sgM : .5) && state !== "KNOCKBACK" && state !== "DODGE" && state !== "BUMPSHOT";
          if (riskBump && out.aim != null && Math.abs(Math.sin(sd(out.aim, bear))) > .5) {
            // (whichever is nearer the hull now: tail-on, driving straight
            // away; or nose-on, engine off so it doesn't drive in)
            var backOn = Math.abs(sd(me.r, bear)) > PI / 2;
            var ref = backOn ? bear + PI : bear;
            out.aim = ref + cl(sd(out.aim, ref), -.26, .26); out.up = backOn; out.side = 0;
            state = "BRACE"; why.unshift("bump coming while they're loaded: " + (backOn ? "back" : "nose") + " to them, never the side");
          }
          // ---- thrust on by default (SP.tA) ----
          // (owner: keep the engine on unless a stop is needed, e.g. a body
          // shot; a hull under thrust is harder to hit, and with RCS off it
          // slides on. The players had thrust on 64-79% of the time up close,
          // the pilot 57-61%.) Off for contact shots, braces, brake dodges,
          // settling, stuns and the shot itself; the nose not driven into
          // their loaded gun up close unless we mean to be on them; the nose
          // within tAg deg of where we want to go (or there's nowhere to go).
          if (SP.tA && !out.up && !fire && !(me.stun > 0) && !out.brake && !out.slow &&
            state !== "KNOCKBACK" && state !== "BUMPSHOT" && state !== "BRACE" && state !== "HOLD" && state !== "DODGE") {
            var tvl = hy(vd.x, vd.y), tvA = tvl > .01 ? Math.atan2(vd.y, vd.x) : me.r;
            var intoGun = loadedFoe && dist < 25 && Math.abs(sd(me.r, bear)) < 30 * D2R && state !== "PRESS" && state !== "BUMP" && state !== "CUT" && state !== "ATTACK";
            if (!intoGun && (tvl < .3 * top || Math.abs(sd(me.r, tvA)) < (SP.tAg || 45) * D2R)) { out.up = true; }
          }
          // ---- RCS: a real toggle, as a duellist taps Ctrl, each for a reason ----
          // Off (glide) is the fighting state: the momentum is kept while the
          // nose aims, shoots or braces. On (brake) only to stop: a brake
          // dodge, or settling into the pool out of a fight. Held at least
          // 1.5 s (a dodge or a brace: 0.3 s).
          if (I.rcs) {
            var g = B.glide, urgent = false, rwhy = null;
            // (SP.rcA: RCS on the whole time. SP.rcK, knocked back: 1 RCS on,
            // 2 RCS off (the knock carries on), 3 on only while it carries us
            // away from the pool, off when toward it. Owner's tests.)
            var rcKn = SP.rcK && me.stun > 0, rcAw = false;
            if (rcKn && SP.rcK === 3) { var pc = P && P.n ? P : null; rcAw = pc ? (me.vx * wr(pc.x - me.x, half) + me.vy * wr(pc.y - me.y, half)) < 0 : true; }
            if (SP.rcA) { g = false; urgent = true; rwhy = "RCS on (always)"; }
            else if (rcKn) { g = SP.rcK === 2 ? true : SP.rcK === 3 ? !rcAw : false; urgent = true; rwhy = g ? "RCS off: the knock carries on" : "RCS on: brake the knock"; }
            else if (out.brake) { g = false; urgent = true; rwhy = "RCS on: brake dodge"; }
            else if (out.coast) { g = true; urgent = true; rwhy = "RCS off: brace / coast clear"; }
            else if (SP.kg && (kgOn || me.stun > 0 && B.kgUntil > now)) { g = true; urgent = true; rwhy = "RCS off: their knock carries us into the gems"; }
            // Bumps: RCS on going in and while knocked back, so the bounce
            // bleeds off instead of carrying us out of the pool (gliding, the
            // knock keeps its whole speed: the pilot drifted away after every
            // bump in a real duel). Body shots and free movement stay RCS off.
            else if (state === "BUMP" || me.stun > 0 || contact < 6 && state !== "KNOCKBACK" && state !== "BUMPSHOT" && state !== "CUT" && !fire) { g = false; urgent = true; rwhy = "RCS on: bump, don't drift out of the pool"; }
            else if (state === "KNOCKBACK" || state === "BUMPSHOT" || state === "CUT" || fire && contact < 10) { g = true; urgent = true; rwhy = "RCS off: body shot"; }
            else if (out.slow && !weave) { g = false; rwhy = "RCS on: settle in the pool"; }
            else if (weave || dist < reach * 1.25 || state === "REENTER" || state === "COLLECT" || state === "CLAIM") { g = true; rwhy = "RCS off: free to turn and move unpredictably"; }
            if (g !== B.glide && now - B.glideAt > (urgent ? 300 : 1500)) { B.glide = g; B.glideAt = now; B.n.toggles++; B.rcsWhy = rwhy; }
          }
          out.glide = !!I.rcs && B.glide;
          // ---- a steadier nose ----
          // The pilot's nose reversed its turn ~3 times a second; the strong
          // players in a recorded duel 1.5-1.7. Much of it is noise: their
          // position is estimated between status packets, which come only when
          // their keys change, so the aim point jumps. Small heading changes
          // (under 20 deg) go half way each tick; big turns go straight.
          // Not while firing, dodging or on a contact shot.
          if (!fire && state !== "DODGE" && (SP.smK || state !== "KNOCKBACK" && state !== "BUMPSHOT" && state !== "CUT") && state !== "BRACE" && !(me.stun > 0) && out.aim != null && B.aimOut != null) {
            var dA = sd(out.aim, B.aimOut);
            if (Math.abs(dA) < 20 * D2R) out.aim = B.aimOut + dA * (SP.smF || .5);
          }
          B.aimOut = out.aim;
          // ---- a steadier engine (SP.uT) ----
          // Thrust spells last at least uT ms (on or off), except where a
          // switch is the point: dodging, bracing, a contact shot, firing,
          // stunned. Recorded up close, the pilot's burns had a median of
          // 98 ms (60% under 150), the human players' 280: users saw the bot
          // jitter.
          var upNow = !!out.up;
          if (SP.uT && B.upOut != null && upNow !== B.upOut && now - B.upAt < SP.uT && !fire && !(me.stun > 0) &&
            state !== "DODGE" && state !== "BRACE" && state !== "KNOCKBACK" && state !== "BUMPSHOT") out.up = upNow = B.upOut;
          if (upNow !== B.upOut) { B.upOut = upNow; B.upAt = now; }
          if (fire) B.lastFire = now;
          B.state = state; B.why = why;
          B.ev = state;
          return {
            aim: out.aim, up: !!out.up, glide: !!I.rcs && B.glide, side: out.side || 0, fire: fire, state: state, why: why,
            info: { bt: B.btInfo, hold: !!(wantFace || soon), weave: weave, style: MU.style, myTag: MU.me, foeTag: MU.foe, E: E, cap: cap, fE: fE, fEx: !!B.fEx, gemLead: gemLead, dist: dist, adv: adv, stun: me.stun || 0, fstun: f.stun || 0, pool: P, rcs: !!I.rcs && B.glide, imminent: imminent, pHit: pHit, needP: needP, al: !!aligned, m: m, threat: threat ? threat.gap : null }
          };
        }
        // The shot at a ship: it flown on in the game's physics (its keys,
        // `q`), the bolt from our gun (gunFwd ahead of the hull, along the
        // shot) taking k of our speed; the first meeting, or the closest pass.
        function aim(me, q0, S, k, gunFwd) {
          var o = { x: me.x, y: me.y }, res = null, L = life(S);
          // (the bolt's push along its own heading, as the aim assist fits it)
          var cc = A.kN ? A.c || 0 : 0, pp = A.kN ? A.p || 0 : 0, eA = Math.atan2(q0.y - me.y, q0.x - me.x);
          for (var pass = 0; pass < 3; pass++) {
            var q = copy(q0), best = null, pg = null, prx = 0, pry = 0, ep = cc + pp * (me.vx * Math.cos(eA) + me.vy * Math.sin(eA)); res = null;
            for (var i = 1; i / 60 <= L; i++) {
              var t = i / 60; phys(q);
              var rx = q.x - o.x - 60 * k * me.vx * t, ry = q.y - o.y - 60 * k * me.vy * t, gap = hy(rx, ry) - S * (1 - Math.exp(-t / 2)) - 60 * ep * t;
              if (gap <= 0) { var fr = pg != null && pg - gap > 0 ? pg / (pg - gap) : 1, ax = prx + (rx - prx) * fr, ay = pry + (ry - pry) * fr; res = { deg: Math.atan2(ay, ax) / D2R, t: t, hit: true, x: q.x, y: q.y }; break; }
              if (!best || gap < best.gap) best = { gap: gap, deg: Math.atan2(ry, rx) / D2R, t: t, hit: false, x: q.x, y: q.y };
              pg = gap; prx = rx; pry = ry;
            }
            res = res || best;
            var a = res.deg * D2R;
            if (!(gunFwd > .3) && !(pp && pass === 0)) break;
            eA = a; if (gunFwd > .3) o = { x: me.x + Math.cos(a) * gunFwd, y: me.y + Math.sin(a) * gunFwd };
          }
          return res;
        }
        return { create: create, tick: tick, phys: phys, clearance: clearance, boltAt: boltAt, life: life, lead: lead, aim: aim, matchup: matchup, STYLES: STYLES };
      })();
      /*}DUELCORE*/
      // ---- Duel Pilot ----
      // Flies and fights your Speedster in 1v1 duels (Combat window > DUEL
      // PILOT, its side panel switch, or its key). Its word goes out the way
      // the autopilot's does (window.__synDuel.ctl, the same priority, into
      // the game's own input and through the 90-a-second limit); what it knows
      // comes from the ship status packets, the Aim Assist's solver and bolt
      // list, and the game's own ship types (each variant's real specs) and
      // gems. RCS alone is switched as a person does it: a Ctrl tap the game
      // handles itself; its words carry the game's own RCS state unchanged.
      // The decisions are DuelCore's (above), the code the offline duel
      // simulator runs. Any real mouse or key input of yours takes the ship
      // back for a second.
      var DU_KEY = "syn_duel";
      var DU = { on: false, active: false, paused: false, why: "off", out: null, B: null, pauseUntil: 0, readout: true, warned: false,
        foe: null, mine: null, theirs: null, foeShots: [], foeLast: 0, fg: { vals: {}, n: 0 }, ctl: null, fireAt: 0, fireBig: 0, fireOn: false,
        tapAt: 0, tapping: false, taps: 0, n: 0, ring: [] };
      try { var dsv = JSON.parse(localStorage.getItem(DU_KEY) || "{}"); if (dsv.readout === false) DU.readout = false; if (dsv.warned) DU.warned = true; } catch (e) {}
      window.__synDuel = DU;
      DU.core = DuelCore;
      function duSave() { try { localStorage.setItem(DU_KEY, JSON.stringify({ readout: DU.readout, warned: DU.warned })); } catch (e) {} }
      // the duel opponent you picked (Combat window > DUEL OPPONENT), by name
      // so it holds across their respawns; "" = AUTO (the nearest enemy)
      DU.pick = "";
      function duName(id) { return String(_aegisNames[id] || "").replace(/^\s+|\s+$/g, ""); }
      DU.players = function() {
        var me = own(), mid = me ? me.id : null, now = Date.now(), out = [];
        for (var id in _synStat) {
          var st = _synStat[id], nm = duName(id);
          if (!st || st.id === mid || !nm) continue;
          var live = st.alive && synAge(st, now) < 2500;
          out.push({ id: st.id, name: nm, live: live, d: me && live ? Math.round(Math.hypot(wrap(st.x - me.x), wrap(st.y - me.y))) : null });
        }
        out.sort(function(a, b) { return (b.live - a.live) || ((a.d == null ? 1e9 : a.d) - (b.d == null ? 1e9 : b.d)) || a.name.localeCompare(b.name); });
        return out;
      };
      // Copy debug: the last ~4 s, newest last
      DU.debug = function() {
        var d0 = DU.ring.length ? DU.ring[0].t : 0;
        return JSON.stringify({ v: (typeof SYNDICATE_UPDATE_LOG !== "undefined" && SYNDICATE_UPDATE_LOG[0] && SYNDICATE_UPDATE_LOG[0].v) || "?", at: new Date().toISOString(), on: DU.on, why: DU.why, pick: DU.pick,
          ship: DU.mine && { name: DU.mine.name, code: DU.mine.code, S: DU.mine.S, cost: DU.mine.cost }, theirs: DU.theirs && { name: DU.theirs.name, code: DU.theirs.code }, ping: ping(), laserS: A.speed, k: A.k, c: A.c, p: A.p,
          keys: "t ms · st state · word sent · aim deg · up/fire/glide · me [x,y,nose,energy,gems,stun] · foe [id,x,y,energy,gems,stun] · shot [deg,hit,flight ms,p(hit)%] · dist",
          ticks: DU.ring.map(function(r) { var c = {}; for (var k in r) c[k] = r[k]; c.t = r.t - d0; return c; }) });
      };
      DU.setPick = function(name) { DU.pick = name || ""; DU.foe = null; if (DU.changed) DU.changed(); };
      // its key (Keybinds > Combat), off and unbound until you set one
      if (typeof KEYBIND_DEFAULTS === "object" && KEYBIND_DEFAULTS && !KEYBIND_DEFAULTS.duelpilot) KEYBIND_DEFAULTS.duelpilot = { key: "", on: false };
      window.__synCombatBindsExtra = [ { id: "duelpilot", label: "Duel Pilot on/off (Speedster duels)" } ];
      // ---- the game's ship types: each variant's real numbers ----
      function duWorld() {
        var g = getGS(), sc = g && g[GN.scene], w = sc && sc[GN.world], me = sc && (sc[GN.me] || sc.ship);
        if (!w || !me || !Array.isArray(w.ships)) return null;
        return { g: g, sc: sc, w: w, me: me, tick: typeof w[GN.tick] === "number" ? w[GN.tick] : null };
      }
      var duCtlOf = new WeakMap();
      function duCtl(e) {
        if (!e) return null;
        if (e[GN.ctl] && e[GN.ctl].status) return e[GN.ctl];
        var c = duCtlOf.get(e);
        if (c === undefined) { c = Object.values(e).find(function(o) { return o && o.status && typeof o.status.x === "number" && o.status.id != null; }) || null; duCtlOf.set(e, c); }
        return c;
      }
      function duCtlById(W, id) {
        if (W.me && W.me.status && W.me.status.id === id) return W.me;
        for (var i = 0; i < W.w.ships.length; i++) { var c = duCtl(W.w.ships[i]); if (c && c.status && c.status.id === id) return c; }
        return null;
      }
      // A ship's real numbers, from its type and its upgrades as the game
      // computes them (ShipInstance): top speed, inertia and turn per tick,
      // energy and shield, and its biggest gun (cost = damage x bolts).
      function duSpec(c, g) {
        var ins = c && c.instance, t = c && c.type || ins && ins.type;
        if (!ins || !t || !(ins.speed > 0)) return null;
        var sh = t.specs && t.specs.ship || {}, mo = g && g.mode && g.mode.options || {}, L = null;
        (ins.lasers || []).forEach(function(l) { if (l && l.type && (!L || l.damage * (l.type.number || 1) > L.damage * (L.type.number || 1))) L = l; });
        if (!L) return null;
        return { name: String(t.name || "#" + t.code), code: t.code, mass: +sh.mass || 100, top: ins.speed * (+mo.speed_mod || 1), inr: ins[GN.inertia], turn: ins[GN.turn], fric: +mo.friction_ratio || 1,
          genMax: ins.generator_capacity, regen: ins.generator_reload, shieldMax: ins.shield_capacity, cost: L.damage * (L.type.number || 1), mainDmg: L.damage, S: L.speed, rate: +L.type.rate || 1,
          rad: +t.radius || RAD[t.code] || 3, gunFwd: Math.max(0, -parseFloat(L.type.y) || 0) };
      }
      function duSpeedster(sp) { return !!sp && /speedster/i.test(sp.name); }
      // ---- the dueling mod's official Speedsters, recognised ----
      // Dueling mod 3.7.2 ships two, both maxed in a duel, with the same guns
      // (main 84 at speed 230, sides 12 at 130):
      //   A-Speedster (605, the mod's "NEW"): mass 230, speed 121, rotation 90, accel 135, size 1.6
      //   Legacy-Speedster (613, "LEGACY"):   mass 175, speed 115, rotation 80, accel 140, size 1.5
      // A ship is recognised by its name in the mode's ship list (a mod may
      // renumber them), else by those codes, else by its mass.
      var DU_OFFICIAL = { 605: { tag: "NEW", name: "A-Speedster", mass: 230 }, 613: { tag: "LEGACY", name: "Legacy-Speedster", mass: 175 } };
      var duModShips = { w: null, map: {} };
      function duModShip(code) {
        var wl = window.__synWelcome;
        if (duModShips.w !== wl) {
          duModShips.w = wl; duModShips.map = {};
          var list = wl && wl.data && wl.data.mode && wl.data.mode.ships;
          (Array.isArray(list) ? list : []).forEach(function(sj) {
            try {
              var o = typeof sj === "string" ? JSON.parse(sj) : sj, c = o && (o.typespec && o.typespec.code || (o.level && o.model ? o.level * 100 + o.model : null));
              if (c) duModShips.map[c] = { name: o.typespec && o.typespec.name || o.name, mass: o.specs && o.specs.ship && o.specs.ship.mass || o.typespec && o.typespec.specs && o.typespec.specs.ship && o.typespec.specs.ship.mass };
            } catch (e) {}
          });
        }
        return duModShips.map[code] || null;
      }
      // "NEW", "LEGACY" or null (not one of the duel Speedsters)
      function duKind(code) {
        var m = duModShip(code), nm = m && m.name || (DU_OFFICIAL[code] && DU_OFFICIAL[code].name) || "";
        if (!/speedster/i.test(nm)) return null;
        if (/legacy/i.test(nm)) return "LEGACY";
        if (m && m.mass && !DU_OFFICIAL[code]) return Math.abs(m.mass - 175) < Math.abs(m.mass - 230) ? "LEGACY" : "NEW";
        return "NEW";
      }
      function duKindName(code) { var m = duModShip(code), k = duKind(code); return (m && m.name || DU_OFFICIAL[code] && DU_OFFICIAL[code].name || "Speedster") + " (" + (k === "NEW" ? "Revamp" : "Legacy") + ")"; }
      DU.kindName = duKindName;
      DU.kind = duKind;
      // ---- Legacy or Revamp (the Combat Window's SPEEDSTER pick) ----
      // The pick sets which Speedster the pilot plays: its tuning, and on a
      // server whose mod offers it, the ship itself (the dueling mod's own
      // LEGACY / NEW button, "asLegacy", key 5; each press swaps the two).
      // ("AUTO", the default: the Speedster you're in, and never a switch)
      function duPickRaw() { try { var v = localStorage.getItem("AEGIS_duel_kind"); return v === "NEW" || v === "LEGACY" ? v : "AUTO"; } catch (e) { return "AUTO"; } }
      function duPick(code) { var v = duPickRaw(); return v !== "AUTO" ? v : duKind(code) || "LEGACY"; }
      DU.kindPick = duPick;
      // (the tuning was made on the Legacy-Speedster; for the Revamp's own
      // settings see the update log of the version that set them)
      // Revamp (A-Speedster both sides, simulator, 1,200 rounds a set v the
      // 1.3.33 pilot, itself and a fast shooter): only spills worth 40+ (25)
      // and no side-step off their ram (ev 0; heavier, it takes less knock):
      // 77.0% and 73.7% won v 69.0% and 71.3%
      // (1.3.55, overnight sweeps on the Revamp: contact shot from 6 apart
      // (4), the gem aim 4 inside the ring (3) and a slower last stretch onto
      // the gems (gF .6): +3.7, 0.0, +4.0, +2.0 points over four fresh sets)
      // (1.3.56, more aggressive: no waiting off their nose when their shot is
      // first (nW), leaning to PRESS (adv .5) and a closer stand-off (dwA 28,
      // 36): +5.7, +7.4, +4.0, +4.7 points over four fresh sets)
      var DU_REVAMP_TUNE = { clV: 40, ev: 0, kbC: 6, rch: 4, gF: .6, nW: 1, adv: .5, dwA: 28 };
      // three presses at most, 3 s apart, while the ship is the other duel
      // Speedster; then it says the server has no switch
      function duSwitchShip(ms, now) {
        if (duPickRaw() === "AUTO") { DU.swNote = null; return; }
        var S = DU.sw || (DU.sw = { n: 0, at: 0, key: "" }), want = duPick(ms.code), have = duKind(ms.code), key = want + ":" + ms.code;
        if (!have || have === want) { S.n = 0; S.key = key; DU.swNote = null; return; }
        if (S.key !== key) { S.key = key; S.n = 0; }
        if (S.n >= 3) { DU.swNote = "you're in the " + (have === "NEW" ? "A-Speedster" : "Legacy-Speedster") + ": this server has no Legacy / Revamp switch"; return; }
        if (now - S.at < 3000) return;
        var ws = window.__synGameWS;
        if (!ws || ws.readyState !== 1) return;
        S.at = now; S.n++; DU.swNote = "switching to the " + (want === "NEW" ? "A-Speedster" : "Legacy-Speedster");
        try { ws.send(JSON.stringify({ name: "modemsg", data: { name: "ui_component_clicked", id: "asLegacy" } })); } catch (e) {}
      }
      // While Dueling Mode is on: a chip at the top saying which Speedster you
      // fly and which your opponent flies, and what that matchup asks of you.
      (function duIdChip() {
        var el = null, last = "";
        function show(txt, sub) {
          if (!el) {
            el = document.createElement("div"); el.id = "syn-duel-id";
            el.style.cssText = "position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:9990;pointer-events:none;font-family:Play,Verdana,sans-serif;" +
              "padding:5px 14px 6px;background:linear-gradient(160deg,hsla(205,27%,18%,.92),hsla(205,30%,12%,.92));border-left:3px solid hsla(205,30%,45%,.55);border-right:3px solid hsla(205,30%,45%,.55);color:#fff;text-align:center;line-height:1.35;" +
              "box-shadow:0 0 14px rgba(0,0,0,.55)";
            document.body.appendChild(el);
          }
          var h = '<div style="font-size:13px;letter-spacing:.06em">' + txt + '</div>' + (sub ? '<div style="font-size:11px;letter-spacing:.04em;color:hsl(205,35%,70%)">' + sub + "</div>" : "");
          if (h !== last) { last = h; el.innerHTML = h; }
          el.style.display = "block";
        }
        function hide() { if (el) el.style.display = "none"; }
        setInterval(function() {
          try {
            if (!document.body || !(featOn("dueling") || DU.on) || !inGame()) return hide();
            var mid = myId(), ms = mid != null ? _synStat[mid] : null, now = Date.now();
            if (!ms || !ms.alive) return hide();
            var mk = duKind(ms.code);
            if (!mk) return hide();
            var fs = duFoe(ms, now), fk = fs ? duKind(fs.code) : null;
            var col = function(k) { return k === "LEGACY" ? "hsl(48,100%,62%)" : "hsl(200,80%,72%)"; };
            var txt = 'YOU <span style="color:' + col(mk) + '">' + duKindName(ms.code).toUpperCase() + "</span>" +
              (fs ? ' &nbsp;VS&nbsp; <span style="color:' + col(fk) + '">' + (fk ? duKindName(fs.code) : (duModShip(fs.code) || {}).name || "#" + fs.code).toUpperCase() + "</span>" : "");
            var sub = !fs ? "no opponent in view" : !fk ? "they are not in a duel Speedster" : mk === fk ? "mirror match" + (duName(fs.id) ? " · " + duName(fs.id) : "") :
              mk === "NEW" ? "you're heavier and turn better: bump, shove, knock them out of the pool" : "you're lighter and quicker off the mark: side-step their rams, counter-shoot, stay off their nose";
            show(txt, sub);
          } catch (e) { hide(); }
        }, 300);
      })();
      function duRcsMode(g) { var mo = g && g.mode && g.mode.options; return !!(mo && mo.rcs_toggle); }
      // a ship's status packet flown on to when a word sent now lands, in the
      // game's own physics with its keys (ours: the word going out)
      function duState(s, sp, w) {
        var q = { x: s.x, y: s.y, vx: s.vx, vy: s.vy, r: s.angle * Math.PI / 180, w: s.spin || 0, stun: s.stun || 0,
          aim: (w != null ? w % 4096 % 360 : s.steer || 0) * Math.PI / 180, up: w != null ? (w & 4096) !== 0 : !!s.up, glide: w != null ? (w & 16384) !== 0 : !!s.glide,
          side: w != null ? (w & 32768 ? 1 : w & 65536 ? -1 : 0) : s.side || 0, top: sp.top, inr: sp.inr, turn: sp.turn, fric: sp.fric, strafe: MODE().strafe };
        for (var i = 0, n = Math.round(lead(s) * 60); i < n; i++) DuelCore.phys(q);
        return q;
      }
      // their volleys (from the Dodge Assist's feed): what each cost them
      function duVolley(b) {
        if (!DU.on || b[1] !== DU.foe) return;
        var c = 0;
        for (var o = 8; o + 32 <= b.length; o += 32) c += b[o + 31];
        if (c > 0) { DU.foeShots.push({ cost: c, at: Date.now() }); DU.foeLast = Date.now(); }
      }
      // the gems on the field (the game's own), where they will be when our word lands
      function duGems(W, H) {
        var cm = W.sc && W.sc[GN.gems], list = cm && cm[GN.gems], out = [], tick = W.tick;
        if (!Array.isArray(list)) return out;
        list.forEach(function(c) {
          if (!c || typeof c.x !== "number" || c.eater || c.eat_time > 0) return;
          var k = 1, age = 9;
          if (tick != null && typeof c[GN.born] === "number") { age = (tick - c[GN.born]) / 60 + H; k = age > 0 ? 1 - Math.exp(-age) : 0; }
          out.push({ x: c.x + (c[GN.vx] || 0) * k, y: c.y + (c[GN.vy] || 0) * k, v: +c.points || 1, age: age });
        });
        return out;
      }
      // never an opponent: spectators and the dueling mod's own bot
      function duSkip(s) { return s.code === 191 || /^\s*(duel\s*bot|spectat)/i.test(duName(s.id)); }
      // The opponent: the one you picked, or the nearest live ship that is not
      // ours or a teammate. A ship whose keys have not changed sends no status
      // (gliding with RCS off: a second or more), so a state is kept for 2.5 s
      // by its real age; in a duel mod that puts both players on one team, the
      // nearest other ship is taken anyway.
      function duFoe(me, now) {
        if (DU.pick) {
          for (var pid in _synStat) {
            var ps = _synStat[pid];
            if (ps && ps.alive && ps.id !== me.id && synAge(ps, now) <= 2500 && duName(pid) === DU.pick) return ps;
          }
          return null;
        }
        var best = null, bd = 1e9, any = null, ad = 1e9;
        for (var id in _synStat) {
          var s = _synStat[id];
          if (!s || !s.alive || s.id === me.id || synAge(s, now) > 2500 || duSkip(s)) continue;
          var d = Math.hypot(wrap(s.x - me.x), wrap(s.y - me.y)) + (s.inv ? 200 : 0);
          if (d < ad) { ad = d; any = s; }
          if (foe(s.id, me.id) && d < bd) { bd = d; best = s; }
        }
        return best || any;
      }
      // Off screen (no status at all): the radar's spot for them, to close in on
      function duRadarFoe(me, now) {
        var best = null, bd = 1e9;
        for (var id in _aegisShips) {
          var r = _aegisShips[id], n = +id;
          if (!r || n === me.id || now - r.ts > 3000 || r.x === 0 && r.y === 0) continue;
          var nm = duName(n);
          if (DU.pick ? nm !== DU.pick : /^\s*(duel\s*bot|spectat)/i.test(nm)) continue;
          var d = Math.hypot(wrap(r.x - me.x), wrap(r.y - me.y));
          if (d < bd) { bd = d; best = { id: n, x: r.x, y: r.y, d: d, name: nm }; }
        }
        return best;
      }
      // their energy, exact when the packets show it changing for them
      function duFoeGen(fs, cap) {
        var v = fs.gen;
        if (typeof v !== "number") return null;
        var F = DU.fg;
        if (!F.vals[v]) { F.vals[v] = 1; F.n++; }
        return F.n >= 4 && v <= cap + 1 ? v : null;
      }
      // ---- the decision, every 16 ms (from the pump) ----
      function duTick(now) {
        DU.active = false; DU.out = null;
        if (!DU.on) { DU.why = "off"; return null; }
        if (!inGame()) { DU.why = "waiting for a match"; return null; }
        var mid = myId(), ms = mid != null ? _synStat[mid] : null;
        if (!ms || !ms.alive || now - ms.ts > 800) { DU.why = "waiting for your ship"; return null; }
        var W = duWorld(), msp = W && duSpec(duCtlById(W, mid), W.g);
        DU.mine = msp;
        if (!duSpeedster(msp)) { DU.why = "idle: not in a Speedster" + (msp ? " (" + msp.name + ")" : ""); return null; }
        var fs = duFoe(ms, now);
        // (the Legacy / Revamp pick: the ship swapped only with no one within 60)
        if (!fs || Math.hypot(wrap(fs.x - ms.x), wrap(fs.y - ms.y)) > 60) { try { duSwitchShip(ms, now); } catch (e) {} } else if (DU.sw) DU.sw.at = now;
        if (!fs) {
          DU.foe = null;
          // none in view: close in on the radar's spot for them, nose first
          var rf = duRadarFoe(ms, now), gi0 = gameInput();
          if (!rf) { DU.why = DU.pick ? "waiting for " + DU.pick + " (not on the radar)" : "idle: no opponent"; return null; }
          var ra = Math.atan2(wrap(rf.y - ms.y), wrap(rf.x - ms.x));
          DU.why = "closing in on " + (rf.name || "them") + " (radar, " + Math.round(rf.d) + " away)";
          DU.active = true;
          return DU.out = { aim: ra, up: Math.abs(Math.atan2(Math.sin(ra - ms.angle * Math.PI / 180), Math.cos(ra - ms.angle * Math.PI / 180))) < 1.2, fire: false, side: 0,
            glide: gi0 ? !!gi0.glide : !!ms.glide, state: "SEEK", why: [ DU.why ], info: null };
        }
        if (DU.foe !== fs.id) { DU.foe = fs.id; DU.fg = { vals: {}, n: 0 }; DU.foeShots = []; DU.foeLast = 0; DU.B = null; }
        var fsp = duSpec(duCtlById(W, fs.id), W.g) || msp;
        DU.theirs = fsp;
        var gi = gameInput(), pg = ping(), H = pg / 2000;
        if (!DU.B) { DU.B = DuelCore.create((now & 0x7fffffff) || 7); DU.B.glide = gi ? !!gi.glide : !!ms.glide; }
        // (RCS as the game has it, if it was switched by hand)
        if (gi && DU.B.glide !== !!gi.glide && now - DU.B.glideAt > 600) { DU.B.glide = !!gi.glide; DU.B.glideAt = now; }
        DU.paused = false;
        var meQ = duState(ms, msp, A.sentWord), fq = duState(fs, fsp, null), meO = own();
        // the shot: the Aim Assist's solver (ping lead, its model for their path)
        // (the big gun's real speed: measured from our own volleys, else the mod's ship type)
        var S = A.speed || msp.S, k = A.kN ? A.k : 1, sol = meO ? shotAt(meO, fs, S, k, true) : null, tr = A.tracks[fs.id];
        var bolts = [];
        DG.inc.forEach(function(L) {
          if (L.dmg < 1) return;
          var own2 = _synLaserOwner[L.id];
          if (own2 && own2[0] !== fs.id) return;
          bolts.push({ x: L.x, y: L.y, a: L.a, S: L.S, vx: L.vx, vy: L.vy, age: (now + pg / 2 - L.t0) / 1000, r: L.r || 0 });
        });
        var cam = getActiveCamera(), view = { w: 55, h: 31 };
        if (cam) { var p0 = worldToScreenPx(cam, ms.x, ms.y, W.g), p1 = worldToScreenPx(cam, ms.x + 10, ms.y, W.g); if (p0 && p1) { var ppu = Math.hypot(p1.x - p0.x, p1.y - p0.y) / 10; if (ppu > .01) view = { w: innerWidth / 2 / ppu, h: innerHeight / 2 / ppu }; } }
        // (the big gun's reload from the ship's own gun spec: the mod's A- and
        // Legacy-Speedster fire it once a second; energy is the real limit)
        var rate = msp.rate || 1, per = 1000 / rate, en = energyAt(), shots = DU.foeShots.splice(0);
        // A press is a 40 ms pulse. From then until our volley's report comes
        // back (or ping + 300 ms) the big gun counts as fired and its energy as
        // spent: held on meanwhile, the side guns came back and fired alone
        // (15 of the 25 side-only volleys in a recorded duel).
        // (no volley reported by ping + 160 ms: the press didn't take; the gun
        // is loaded again for the brain, not counted empty for another 140 ms)
        var pend = DU.press && !(A.lastBigAt > DU.press.big0) && now - DU.press.at < ping() + 160;
        if (DU.press && !pend) DU.press = null;
        var spent = pend && now - DU.press.at >= 40;
        // (the Combat Window's experimental "Spill first": the fresh spill
        // before ramming them, as the strong players play it)
        var duTune = {}; if (duPick(ms.code) === "NEW") for (var rvk in DU_REVAMP_TUNE) duTune[rvk] = DU_REVAMP_TUNE[rvk];
        try { if (localStorage.getItem("AEGIS_duel_spill") === "1") duTune.spP = 1.2; if (localStorage.getItem("AEGIS_duel_punish") !== "0") duTune.pnR = 22; var nrV = localStorage.getItem("AEGIS_duel_noram2"); if (nrV === "1" || nrV !== "0" && duPick(ms.code) === "NEW") { duTune.rmL = 1; duTune.fSG = 1; } if (localStorage.getItem("AEGIS_duel_adapt_on") === "1") duTune.ad = 1; } catch (e) { duTune.pnR = 22; }
        var I = {
          now: now, half: _aegisMapHalf || 1e9, rcs: duRcsMode(W.g), strafe: MODE().strafe, lag: (now - ms.ts + pg) / 1000, tune: duTune,
          me: { x: meQ.x, y: meQ.y, vx: meQ.vx, vy: meQ.vy, r: meQ.r, w: meQ.w, stun: meQ.stun, top: msp.top, inr: msp.inr, turn: msp.turn, fric: msp.fric, strafe: meQ.strafe,
            rad: msp.rad, shield: ms.shield, shieldMax: msp.shieldMax, gen: Math.max(0, Math.min(msp.genMax, en != null ? en : ms.gen) - (spent ? msp.cost : 0)), genMax: msp.genMax, regen: msp.regen, crystals: ms.crystals || 0,
            gunReadyIn: spent ? per : A.lastBigAt ? Math.max(0, per - (now - A.lastBigAt + pg)) : 0, glide: gi ? !!gi.glide : !!ms.glide,
            ctl: A.sentWord != null ? { aim: A.sentWord % 4096 % 360 * Math.PI / 180, up: (A.sentWord & 4096) !== 0, glide: (A.sentWord & 16384) !== 0, side: A.sentWord & 32768 ? 1 : A.sentWord & 65536 ? -1 : 0 } : null, spec: msp },
          foe: { x: fq.x, y: fq.y, vx: fq.vx, vy: fq.vy, r: fq.r, stun: fs.stun || 0, shield: fs.shield, shieldMax: fsp.shieldMax, crystals: fs.crystals || 0, rad: fsp.rad,
            gunReadyIn: DU.foeLast ? Math.max(0, 1000 / (fsp.rate || 1) - (now - DU.foeLast + pg)) : 0, genMax: fsp.genMax, regen: fsp.regen, cost: fsp.cost, genExact: duFoeGen(fs, fsp.genMax),
            visible: onScreen(fs.x, fs.y), seenAgo: now - fs.ts, perr: tr && tr.n ? tr.e[modelOf(tr)] : null, spec: fsp, up: !!fs.up },
          foeShots: shots, shot: { cost: msp.cost, S: S, rate: rate, k: k }, aim: sol ? { deg: sol.ideg != null ? sol.ideg : sol.deg, hit: sol.hit, t: sol.t } : null,
          bolts: bolts, gems: W ? duGems(W, H + .05) : [], view: view
        };
        // (what it has learnt against this player: kept per name, saved every 15 s)
        if (duTune.ad) {
          if (!DU.adMems) { try { DU.adMems = JSON.parse(localStorage.getItem("AEGIS_duel_adapt") || "{}") || {}; } catch (e) { DU.adMems = {}; } }
          var adKey = duName(fs.id) || "#" + fs.id, adM = DU.adMems[adKey] || (DU.adMems[adKey] = {});
          adM.__t = now; I.adMem = adM;
          if (!DU.adSaved || now - DU.adSaved > 15000) {
            DU.adSaved = now;
            try {
              var names = Object.keys(DU.adMems).sort(function(a, b) { return (DU.adMems[b].__t || 0) - (DU.adMems[a].__t || 0); });
              names.slice(40).forEach(function(n) { delete DU.adMems[n]; });
              localStorage.setItem("AEGIS_duel_adapt", JSON.stringify(DU.adMems));
            } catch (e) {}
          }
        }
        var out = DuelCore.tick(DU.B, I);
        DU.active = true; DU.out = out; DU.I = I; DU.why = out.state; DU.n++;
        if (window.__synRecPilot) try { window.__synRecPilot(out); } catch (e) {}
        return out;
      }
      // RCS, as a person switches it: a Ctrl tap (down, up 90 ms later; a tap
      // toggles, a hold is momentary) that the game's own key handler takes
      function duTapCtrl(now) {
        if (DU.tapping || now - DU.tapAt < 300) return;
        DU.tapping = true; DU.tapAt = now; DU.taps++;
        function ev(type) {
          var e = new KeyboardEvent(type, { key: "Control", code: "ControlLeft", bubbles: true, cancelable: true, ctrlKey: type === "keydown" });
          // (the game reads keyCode, which a made event leaves at 0)
          try { Object.defineProperty(e, "keyCode", { get: function() { return 17; } }); Object.defineProperty(e, "which", { get: function() { return 17; } }); } catch (x) {}
          (document.body || document.documentElement).dispatchEvent(e);
        }
        ev("keydown");
        setTimeout(function() { ev("keyup"); DU.tapping = false; }, 90);
      }
      // The word: heading, thrust, fire and strafe from the brain; RCS is the
      // game's own state, carried through as it is.
      function duWord(out, now) {
        var deg = ((Math.round(out.aim * 180 / Math.PI) % 360) + 360) % 360;
        // fire: pressed only while the brain says so (the nose on the shot and
        // steady). It used to stay pressed until the volley went or 250 ms
        // passed, whatever the nose did meanwhile: shots left mid-swing.
        // A press, once begun, is held at least 60 ms (until our volley is
        // seen sooner): the brain's fire sometimes flickered on for one frame
        // (median 17 ms), too short for the game to take, and the press was
        // still booked as a shot, so the gun counted as empty for ~0.4 s. In
        // a recorded duel 47 of 522 presses fired nothing, several of them
        // point blank at a contact.
        var was = DU.fireOn;
        DU.fireOn = !!out.fire || !!(DU.press && now - DU.press.at < 60 && !(A.lastBigAt > DU.press.big0));
        if (DU.fireOn && !was && !DU.press) DU.press = { at: now, big0: A.lastBigAt || 0 };
        // (no strafe from the pilot, even where the mode has it: only what a
        // player flies with, the owner's call)
        var side = 0;
        return deg + (out.up ? 4096 : 0) + (DU.fireOn ? 8192 : 0) + (side > 0 ? 32768 : side < 0 ? 65536 : 0);
      }
      function duelWord() {
        if (!DU.on || !DU.active || DU.paused || DU.ctl == null) return null;
        var gi = gameInput();
        return DU.ctl + (gi && gi.glide ? 16384 : 0);
      }
      DU.frame = function(now) {
        var out = null;
        try { out = duTick(now); } catch (e) { DU.why = "error: " + (e && e.message || e); DU.active = false; out = null; }
        if (!out) { DU.ctl = null; DU.fireOn = false; return; }
        DU.ctl = duWord(out, now);
        // (the last ~4 s, for Copy debug)
        var I0 = DU.I, nf = out.info;
        DU.ring.push({ t: now, st: out.state, why: (out.why || []).slice(0, 3).join(" · "), word: DU.ctl, aim: Math.round(out.aim * 573) / 10, up: out.up ? 1 : 0, fire: out.fire ? 1 : 0, glide: out.glide ? 1 : 0,
          me: I0 && nf ? [ Math.round(I0.me.x * 10) / 10, Math.round(I0.me.y * 10) / 10, Math.round(I0.me.r * 573) / 10, Math.round(nf.E), I0.me.crystals, I0.me.stun ] : null,
          foe: I0 && nf ? [ DU.foe, Math.round(I0.foe.x * 10) / 10, Math.round(I0.foe.y * 10) / 10, Math.round(nf.fE), I0.foe.crystals, I0.foe.stun ] : null,
          shot: I0 && I0.aim ? [ Math.round(I0.aim.deg * 10) / 10, I0.aim.hit ? 1 : 0, Math.round(I0.aim.t * 1000), nf ? Math.round(nf.pHit * 100) : null ] : null, dist: nf ? Math.round(nf.dist) : null });
        if (DU.ring.length > 260) DU.ring.splice(0, DU.ring.length - 240);
        var gi = gameInput();
        if (gi && DU.I && DU.I.rcs && !!gi.glide !== !!out.glide) duTapCtrl(now);
      };
      function duActive() { return duelWord() != null; }
      A.duelActive = duActive;
      // (your mouse and keys no longer take the ship back: only its switch,
      // its side-panel toggle or its key stop it)
      function duBindMatch(e) {
        var kb = window.__aegisGetKeybinds && window.__aegisGetKeybinds(), b = kb && kb.duelpilot;
        if (!b || !b.on || !b.key) return false;
        return b.key.length === 1 ? e.key && e.key.toLowerCase() === b.key.toLowerCase() : e.key === b.key;
      }
      document.addEventListener("keydown", function(e) {
        if (e.repeat || !e.isTrusted || e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
        if (duBindMatch(e)) DU.toggle();
      }, true);
      // ---- switching it on: a clear warning, every time ----
      DU.set = function(on) {
        on = !!on;
        if (on === DU.on) return;
        if (on && !DU.warned) { duConfirm(); return; }
        DU.on = on; DU.B = null; DU.pauseUntil = 0;
        if (!on) { DU.ctl = null; DU.active = false; DU.fireOn = false; }
        duBanner(on);
        DU.changed && DU.changed();
      };
      DU.toggle = function() { DU.set(!DU.on); };
      DU.setReadout = function(v) { DU.readout = !!v; duSave(); DU.changed && DU.changed(); };
      // (in Studio's style: the \ panel's blue, Play, square, gold for warnings)
      var DU_BG = "linear-gradient(160deg,hsla(205,27%,18%,.94),hsla(205,30%,12%,.94))", DU_EDGE = "3px solid hsla(205,30%,45%,.55)", DU_MUTE = "hsl(205,35%,70%)", DU_GOLD = "hsl(48,100%,62%)";
      var DU_CSS = ".syn-pilot-ro{position:fixed;left:14px;top:252px;z-index:9991;pointer-events:none;width:300px;display:none;font-family:Play,Verdana,sans-serif;color:#fff;background:" + DU_BG + ";border-left:" + DU_EDGE + ";border-right:" + DU_EDGE + ";box-shadow:0 0 18px rgba(0,0,0,.6);text-shadow:0 0 6px hsla(200,100%,70%,.25)}" +
        ".syn-pilot-ro .in{padding:8px 11px 9px}" +
        ".syn-pilot-ro .hd{display:flex;align-items:center;justify-content:space-between;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:" + DU_MUTE + ";margin:-8px -11px 7px;padding:6px 11px;background:hsl(205,25%,21%);border-bottom:3px solid hsl(205,30%,45%)}" +
        ".syn-pilot-ro .tk{display:none}" +
        ".syn-pilot-ro .st{font-size:11px;letter-spacing:.1em;padding:1px 7px;border:1px solid hsla(205,30%,55%,.7);color:#fff;background:hsl(205,25%,24%);text-shadow:none}" +
        ".syn-pilot-ro .st.hot{background:hsl(205,30%,45%);border-color:hsl(205,30%,55%)}.syn-pilot-ro .st.warn{color:#1a1405;background:" + DU_GOLD + ";border-color:" + DU_GOLD + "}.syn-pilot-ro .st.dim{color:" + DU_MUTE + ";background:transparent}" +
        ".syn-pilot-ro .row{display:grid;grid-template-columns:62px 1fr;gap:6px;font-size:12px;line-height:1.5;color:#fff}" +
        ".syn-pilot-ro .k{color:" + DU_MUTE + ";letter-spacing:.1em;font-size:10px;padding-top:2px;text-transform:uppercase}" +
        ".syn-pilot-ro .bar{position:relative;height:4px;background:hsla(205,30%,45%,.3);margin:5px 0 2px}.syn-pilot-ro .bar i{position:absolute;left:0;top:0;bottom:0;background:hsl(200,80%,70%)}.syn-pilot-ro .bar b{position:absolute;top:-2px;width:2px;height:8px;background:" + DU_GOLD + "}" +
        ".syn-pilot-ro .why{margin-top:6px;padding-top:5px;border-top:1px solid hsla(205,30%,45%,.45);font-size:11px;color:" + DU_MUTE + ";line-height:1.45}" +
        "#syn-duel-warn{position:fixed;inset:0;z-index:2147483647;background:rgba(3,8,12,.6);display:flex;align-items:center;justify-content:center}" +
        "#syn-duel-warn .box{width:440px;max-width:calc(100vw - 32px);background:" + DU_BG + ";border-left:" + DU_EDGE + ";border-right:" + DU_EDGE + ";box-shadow:0 0 30px rgba(0,0,0,.7)}" +
        "#syn-duel-warn .in{padding:0 22px 16px;font-family:Play,Verdana,sans-serif;color:#fff;font-size:14px;line-height:1.55}" +
        "#syn-duel-warn h3{margin:0 -22px 12px;padding:10px 22px;font-size:20px;font-weight:normal;letter-spacing:.02em;background:hsl(205,25%,21%);border-bottom:5px solid hsl(205,30%,45%);color:" + DU_GOLD + "}#syn-duel-warn .bt{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}" +
        "#syn-duel-warn button{font-family:inherit;font-size:14px;padding:4px 14px;border:1px solid hsla(205,30%,55%,.7);background:hsl(205,25%,24%);color:#fff;cursor:pointer}#syn-duel-warn button:hover{background:hsl(205,28%,30%)}" +
        "#syn-duel-warn button.go{background:hsl(205,30%,45%);border-color:hsl(205,30%,55%)}" +
        "#syn-duel-ban{position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;font-family:Play,Verdana,sans-serif;font-size:14px;letter-spacing:.04em;padding:7px 16px;background:" + DU_BG + ";border:1px solid;color:#fff;transition:opacity .45s;display:none}";
      function duStyle() { if (document.getElementById("syn-duel-css")) return; var st = document.createElement("style"); st.id = "syn-duel-css"; st.textContent = DU_CSS; (document.head || document.documentElement).appendChild(st); }
      function duConfirm() {
        duStyle();
        if (document.getElementById("syn-duel-warn")) return;
        var kb = window.__aegisGetKeybinds && window.__aegisGetKeybinds().duelpilot, key = kb && kb.on && kb.key ? kb.key.toUpperCase() : null;
        var d = document.createElement("div");
        d.id = "syn-duel-warn";
        d.innerHTML = '<div class="box"><div class="in"><h3>DUEL PILOT PLAYS FOR YOU</h3>' +
          'While it is on it flies, aims and fires your Speedster by itself (its controls replace yours, as the Autopilot\'s do; RCS it switches with Ctrl taps, as you would). ' +
          'It keeps flying until you switch it off: ' + (key ? "press " + key + ", or " : "") + 'switch it off in the \\ panel (Combat > Duel Pilot) (your mouse and keys don\'t take over).' +
          '<div class="bt"><button class="no">CANCEL</button><button class="go">TURN ON</button></div></div></div>';
        document.body.appendChild(d);
        d.querySelector(".no").onclick = function() { d.remove(); DU.changed && DU.changed(); };
        d.querySelector(".go").onclick = function() { d.remove(); DU.warned = true; duSave(); DU.set(true); };
      }
      var banT = 0;
      function duBanner(on) {
        duStyle();
        var b = document.getElementById("syn-duel-ban");
        if (!b) { b = document.createElement("div"); b.id = "syn-duel-ban"; document.body.appendChild(b); }
        var kb = window.__aegisGetKeybinds && window.__aegisGetKeybinds().duelpilot, key = kb && kb.on && kb.key ? kb.key.toUpperCase() : null;
        b.textContent = on ? "▲ DUEL PILOT ON · IT PLAYS FOR YOU" + (key ? " · " + key + " = OFF" : " · \\ PANEL TO SWITCH OFF") : "DUEL PILOT OFF · THE SHIP IS YOURS";
        b.style.borderColor = b.style.color = on ? "hsl(48,100%,62%)" : "hsl(205,35%,70%)";
        b.style.opacity = "1"; b.style.display = "block";
        clearTimeout(banT);
        banT = setTimeout(function() { b.style.opacity = "0"; setTimeout(function() { b.style.display = "none"; }, 450); }, on ? 4000 : 1800);
      }
      // ---- the on-screen readout ----
      var ro = null, roAt = 0;
      function esc2(s) { return String(s).replace(/[&<>"]/g, function(c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
      function duReadout(now) {
        if (now - roAt < 120) return;
        roAt = now;
        var show = DU.on && DU.readout && inGame();
        if (!show) { if (ro) ro.style.display = "none"; return; }
        duStyle();
        if (!ro) { ro = document.createElement("div"); ro.id = "syn-duel-ro"; ro.className = "syn-pilot-ro"; ro.innerHTML = '<div class="in"></div>'; document.body.appendChild(ro); }
        ro.style.display = "block";
        // (beside the side panel when it is open, never under it)
        var hp = document.getElementById("aegis-hud"), hr = hp && getComputedStyle(hp).display !== "none" && getComputedStyle(hp).visibility !== "hidden" ? hp.getBoundingClientRect() : null;
        var lx = hr && hr.width > 20 && hr.left < 40 ? Math.round(hr.right + 10) : 14;
        if (ro.__lx !== lx) { ro.__lx = lx; ro.style.left = lx + "px"; }
        var o = DU.out, I = DU.I, h = '<div class="hd"><span><span class="tk"></span>DUEL PILOT</span>';
        if (!o || !DU.active || DU.paused || !o.info) {
          h += '<span class="st ' + (DU.paused ? "warn" : o && DU.active ? "hot" : "dim") + '">' + (DU.paused ? "PAUSED" : o && DU.active ? o.state : "IDLE") + "</span></div>" +
            '<div class="row"><span class="k">WHY</span><span>' + esc2(DU.why) + "</span></div>";
          if (DU.mine) h += '<div class="row"><span class="k">SHIP</span><span>' + esc2(DU.mine.name.toUpperCase()) + "</span></div>";
          ro.firstChild.innerHTML = h;
          return;
        }
        var inf = o.info, cls = o.state === "PRESS" || o.state === "KNOCKBACK" || o.state === "BUMP" || o.state === "BUMPSHOT" || o.state === "CLAIM" || o.state === "CUT" || o.state === "SPILL" ? "hot" : o.state === "RETREAT" || o.state === "DODGE" || o.state === "EVADE" || o.state === "BRACE" || o.state === "SPACE" ? "warn" : "";
        h += '<span class="st ' + cls + '">' + o.state + "</span></div>";
        var pf = window.__synPace && window.__synPace();
        if (pf && (pf.fps < 40 || pf.wps != null && pf.wps < 18)) h += '<div class="row"><span class="k">SLOW</span><span style="color:hsl(48,100%,62%)">game at ' + pf.fps + ' fps · ' + pf.wps + ' controls/s: keep this window visible, efficiency mode off</span></div>';
        var ef = Math.max(0, Math.min(1, inf.E / inf.cap)), ff = Math.max(0, Math.min(1, inf.fE / (I.foe.genMax || inf.cap))), cm = I.shot.cost / inf.cap;
        h += '<div class="row"><span class="k">VS</span><span>' + esc2(duName(DU.foe) || "#" + DU.foe) + (DU.pick ? "" : " · auto") + "</span></div>";
        var rv = function(t) { return esc2(String(t).replace(/\bNEW\b/, "REVAMP")); };
        h += '<div class="row"><span class="k">MATCH</span><span>' + rv(inf.myTag) + (inf.foeTag !== inf.myTag ? " vs " + rv(inf.foeTag) : " mirror") + " → " + inf.style + "</span></div>";
        h += '<div class="row"><span class="k">ENERGY</span><span>' + Math.round(inf.E) + " / " + Math.round(inf.cap) + ' · them ' + (inf.fEx ? "" : "~") + Math.round(inf.fE) + (inf.fEx ? "" : " est") +
          '<div class="bar"><i style="width:' + (ef * 100).toFixed(0) + '%"></i><b style="left:' + (cm * 100).toFixed(0) + '%"></b></div><div class="bar"><i style="width:' + (ff * 100).toFixed(0) + '%;background:hsl(0,80%,72%)"></i><b style="left:' + (Math.min(1, I.shot.cost / (I.foe.genMax || inf.cap)) * 100).toFixed(0) + '%"></b></div></span></div>';
        h += '<div class="row"><span class="k">GEMS</span><span>' + (inf.gemLead >= 0 ? "+" : "") + inf.gemLead + " (" + I.me.crystals + " v " + I.foe.crystals + ")" + (inf.pool ? " · pool " + inf.pool.n : "") + "</span></div>";
        h += '<div class="row"><span class="k">RANGE</span><span>' + Math.round(inf.dist) + " · hit " + Math.round(inf.pHit * 100) + "%" + (inf.imminent ? " · THEIR SHOT IS DUE" : "") + "</span></div>";
        h += '<div class="row"><span class="k">STUN</span><span>you ' + Math.round(inf.stun) + "t · them " + Math.round(inf.fstun) + "t</span></div>";
        h += '<div class="row"><span class="k">RCS</span><span>' + (I.rcs ? (inf.rcs ? "OFF (gliding)" : "ON") + (DU.B && DU.B.rcsWhy ? " · " + esc2(DU.B.rcsWhy.replace(/^RCS (on|off): /, "")) : "") : "no toggle in this mode") + "</span></div>";
        h += '<div class="why">' + o.why.slice(0, 4).map(esc2).join(" · ") + "</div>";
        ro.firstChild.innerHTML = h;
      }
      (function duLoop() { requestAnimationFrame(duLoop); duReadout(Date.now()); })();
      setInterval(function() { if (document.hidden) duReadout(Date.now()); }, 250);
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
          10: { name: "Chicken", S: [90, 100, 100, 90], hp: [10, 20, 50, 1000], dmg: [8, 10, 15, 30], rate: [1, 2, 3, 2], keep: [24, 26, 30, 44], pri: 0 },
          11: { name: "Crab", S: [80, 90, 100], front: 1, hp: [30, 60, 120], dmg: [8, 10, 15], rate: [5, 5, 5], keep: [28, 32, 36], pri: 8 },
          12: { name: "Fortress", S: [110, 130], hp: [1200, 2500], dmg: [15, 50], rate: [3, 2], keep: [44, 48], pri: -25 },
          13: { name: "Caterpillar", S: [100], hp: [50], dmg: [1], rate: [1], keep: [18], pri: -5 },
          14: { name: "Candlestick", S: [120, 130, 140], hp: [80, 80, 80], dmg: [20, 25, 25], front: 1, rate: [2, 3, 4], keep: [34, 36, 38], pri: 6 },
          15: { name: "Hirsute", S: [130, 110], front: 1, hp: [1500, 2500], dmg: [50, 80], rate: [2, 1.7], keep: [46, 50], pri: -25 },
          16: { name: "Piranha", S: [240, 275, 300, 300], hp: [40, 75, 120, 1750], dmg: [1, 1, 1, 1], rate: [.25, .5, .75, 1], keep: [36, 40, 42, 50], pri: 14, ram: [20, 35, 50, 90] },
          17: { name: "Pointu", S: [120, 130, 150], front: 1, hp: [80, 100, 150], dmg: [5, 6, 7], rate: [6, 7, 8], keep: [34, 36, 40], pri: 8 },
          18: { name: "Fork", S: [100, 120, 140], hp: [100, 200, 300], dmg: [60, 60, 60], front: 1, rate: [.8, 1.3, 2], keep: [34, 38, 42], pri: 4 },
          19: { name: "Saucer", S: [120, 120, 120], hp: [1000, 2500, 4000], dmg: [120, 150, 200], rate: [.3, .4, .5], keep: [44, 48, 50], pri: -20 },
          20: { name: "Boss", S: [100, 90], hp: [5000, 10000], dmg: [200, 300], rate: [1, 1.2], keep: [48, 52], pri: -40 }
        };
        var OTHER = { name: "Alien", hp: [500], dmg: [30], rate: [1], keep: [42], pri: 0 };
        function kind(code) { return AL[code] || OTHER; }
        function lv(a, n) { return a[Math.min(n || 0, a.length - 1)]; }
        // one tick of the game's ship physics. gl: RCS off, engine off: it keeps
        // its speed whichever way the nose points (run one way, shoot another)
        function phys(q, aim, up, gl) {
          if (!(q.stun > 0)) {
            var d = sd(aim, q.r);
            if (Math.abs(d) < 5 * q.turn) q.r += d * .2; else q.r += (d > 0 ? 1 : -1) * Math.min(Math.abs(d), q.turn);
            if (gl && !up) { q.x += q.vx; q.y += q.vy; return; }
            var tx = 0, ty = 0, f = up ? q.inr : Math.pow(q.inr, q.fric);
            if (up) { tx = q.top * Math.cos(q.r); ty = q.top * Math.sin(q.r); }
            q.vx = tx + (q.vx - tx) * f; q.vy = ty + (q.vy - ty) * f;
          } else q.stun--;
          q.x += q.vx; q.y += q.vy;
        }
        // n ticks at once, near enough (the lookahead's; the heading's end over
        // the hop is the mean of where it was and is)
        function hop(q, aim, up, n, gl) {
          var d = sd(aim, q.r), r0 = q.r;
          if (Math.abs(d) < 5 * q.turn) q.r += d * (1 - Math.pow(.8, n)); else q.r += (d > 0 ? 1 : -1) * Math.min(Math.abs(d), q.turn * n);
          if (gl && !up) { q.x += q.vx * n; q.y += q.vy * n; return; }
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
        var TU = { ttd: 2.5, burst: 2.2, give: 0.11, back: 1.02, keep: 1.48, thr: 0.08, bolt: 3.21, nose: 0.133, cone: 0.556, mine: 27.7, rocks: 43.8, early: 0, full: 0.841, kite: 0.218, gem: 0.875, pull: 0.00928, thrA: 0.229, rng: 33.2, bw: 0.0558, esc: 0.758, sure: 20, ram: 1.94, ramKeep: 2.91, ramNose: 3.07, stall: 4.39, fight: 17.7, sweep: 0.0308, sweepD: 131, worth: 1.39, cells: 0.682, first: 1, big: 3, grab: 0.0536, grabD: 80, grabK: 0.311, grabL: 1.98, crowd: 1.83, res: 60, front: 0.49, rockV: 1.25, seek: 0.185, calm: 0.15, run: 5, hold: 0.6, press: 0.3, herd: 10, ahead: 25, flock: 0.2, scoop: 0.8, turnB: 0.3, share: 35, focus: 30, cover: 32, flow: 1, lead: 22, near: 22, nearV: 9, small: 6, bump: 0.12, bumpR: 2.6, far: 1.4, shy: 1, rush: 1, spare: 0.7, edge: 4, mem: 1, bail: 0.6, bigNose: 0.15, deep: 2, shower: 1, showerV: 6, statN: 6, statT: 3, statF: 0.75, statRes: 20, lane: 2, tc: 1, out: -8, band: 1, inner: 16, edgeB: 12, boltB: 2, early1: [6, 5, 3], hug: 1, brave: 1.6, commit: 38, hotRam: 1.5, hugW: 0.03, hugHp: 0.7, hugGo: 0.7, gemF: 45, shove: 0.3, shoveHp: 0.3, gemHp: 0.3, gemA: 20, gemB: 0.35, gemW: 1.2, risk: 0.35, pile: 6, pileW: 0.6, pileMax: 30, open: 0.9, hugWait: 12, hugDrop: 34, early3: 2, riskN: 1, rockL: 0, salv: 1, salvA: 45, salvW: 2, salvG: 0, poor: 0.3, safeG: 1, safeM: 0.15, field: 0.01, fieldD: 20, young: 1, kiteA: 0.218, meet: 45, meetN: 28, teamR: 0.01, teamD: 0.01, teamT: 1, shareG: 10, teamW: 5, team: 0.5, teamA: 0.004, pad: 8, padC: 0.12, fall: 0.6 };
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
          // how far its shots get (they slow down as they go), or its dash
          a.reach = K.ram ? 45 : reach(lv(K.S || [100], a.lv));
        }
        // One that hits hard for the life we have (a boss, a purple Chicken): it
        // is fought from outside its own reach where our shots go further, else
        // from the edge of ours, and nothing is fetched from right beside it
        function heavy(a, life) { return a.big ? Math.min(1.5, .5 + a.dps * 2.5 / Math.max(40, life)) : 0; }
        function tick(B, I) {
          var me = I.me, half = I.half, S = I.gun.S, k = I.gun.k, i, j, c;
          me.half = half; B.n++;
          var hp = me.shield / Math.max(1, me.shieldMax), pool = me.shield + me.gems;   // (at no shield, gems take the hits)
          var aliens = I.aliens, near = 0, dps = 0, hot = 0, nearest = 1e9;
          for (i = 0; i < aliens.length; i++) {
            var a = aliens[i]; weigh(a);
            a.d = hy(wr(a.x - me.x, half), wr(a.y - me.y, half));
            if (a.d < nearest) nearest = a.d;
            if (a.d < 70) {
              near++; dps += a.dps;
              // (what can hit now: in reach, and for one that shoots forward, faced)
              var fo = a.K.front ? Math.abs(sd(Math.atan2(-wr(a.y - me.y, half), -wr(a.x - me.x, half)), a.r || 0)) : 0;
              hot += a.d > a.reach + 4 || a.big && a.K.front && TU.hug && a.d < TU.commit && (B.hug === a.id || !TU.open) ? 0 : a.dps * (fo > 1.2 ? .15 : 1) * (a.K.ram ? TU.hotRam : 1);
            }
          }
          // A big one is remembered while it's out of sight, through a death too:
          // the wave's list (I.far) says where every alien is, not what it is.
          var seenBig = {}, ghosts = [], inBig = false, glued = false, huggable = false, plain = false;
          if (TU.mem) {
            B.bigs = B.bigs || {};
            aliens.forEach(function(a) { if (a.big) { seenBig[a.id] = 1; B.bigs[a.id] = { id: a.id, x: a.x, y: a.y, rad: a.rad, reach: a.reach, dps: a.dps, sv: a.sv, big: true, at: I.now, wave: I.wave }; if (a.d < a.reach + me.rad - TU.inner) {
              // (one that only shoots forward: from behind it can't hit)
              var off0 = Math.abs(sd(Math.atan2(-wr(a.y - me.y, half), -wr(a.x - me.x, half)), a.r || 0));
              a.back = TU.hug && a.K.front && off0 > 1.7 && a.d < a.rad + me.rad + 14; if (a.back || TU.hug && a.K.front && a.d < TU.commit && (B.hug === a.id || !TU.open) && life > 30 && me.top > (a.sv || 0) * 1.1) glued = true; else inBig = true;
              if (TU.hug && a.K.front && me.top > (a.sv || 0) * 1.1) huggable = true; else plain = true; } } });
            for (var bk in B.bigs) {
              var G = B.bigs[bk]; if (seenBig[bk]) continue;
              if (G.wave !== I.wave || I.left === 0 || I.now - G.at > 90000) { delete B.bigs[bk]; continue; }
              var nf = null, nd = 1e9;
              I.far.forEach(function(f) { if (f.rock) return; var fd = hy(wr(f.x - G.x, half), wr(f.y - G.y, half)); if (fd < nd) { nd = fd; nf = f; } });
              if (nf && nd < 25) { G.x = nf.x; G.y = nf.y; G.at = I.now; } else if (I.far.length && I.now - G.at > 8000) { delete B.bigs[bk]; continue; }
              G.d = hy(wr(G.x - me.x, half), wr(G.y - me.y, half)); ghosts.push(G);
            }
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
          var net = B.loss - B.gain, ttd = net > .5 ? life / net : 99, burst = Math.min(TU.brave ? hot : dps, 150) * (TU.brave || TU.burst) + 12, gone = B.peak - me.gems;
          if (!(glued && !inBig && life > 25) && near && (inBig && hp < (huggable && !plain ? TU.risk : TU.bail) || ttd < TU.ttd || life < burst || bare && I.grow && !(I.now < B.brave) && net > 0 && gone > TU.give * me.gemCap)) {
            if (!B.away) { B.peak = me.gems; B.away = true; B.awayAt = I.now; B.awayHp = hp; }
          }
          // (running from something faster gets nowhere, with the energy bar
          // full: after `stall` s without the shield coming back, and with life to
          // spare, it turns on what follows it, gems lost or not, for `fight` s)
          if (B.away && I.now - B.awayAt > TU.stall * 1000) {
            if (hp < B.awayHp + .12 && nearest < 60 && life > burst * 1.3 && ttd > TU.ttd && !inBig) { B.away = false; B.brave = I.now + TU.fight * 1000; }
            else { B.awayAt = I.now; B.awayHp = hp; }
          }

          // (how much shield it wants back goes by what's about: nearly all of it
          // against a swarm, none against a few weak ones it has the life for)
          var want = TU.esc * Math.min(1, dps / Math.max(1, TU.calm * life));
          if (B.away && glued && !inBig && life > 60) B.away = false;
          if (B.away && !(inBig && hp < (huggable && !plain ? TU.hugHp : .9)) && (hp > TU.back || life > burst * 1.6 && ttd > TU.ttd * 2 && hp > want || hp > want && nearest > 75)) B.away = false;
          // ---- what to go for ----
          // (its path ahead, and with that the speed to aim off for)
          for (i = 0; i < aliens.length; i++) { a = aliens[i]; if (a.d > 95) continue; a.tk = alienTrack(a, me, 14, 5, false); a.vx = (a.tk[6].x - a.tk[0].x) / 30; a.vy = (a.tk[6].y - a.tk[0].y) / 30; }
          // Aliens by distance, ones that can't be killed in reasonable time
          // left for last; else a rock for its gems; else the wave's list.
          // Run and gun: it goes for what is ahead of it and on its own, and leaves
          // the herd behind. `co` is what an alien's company could take off
          // it a second, against what it has; `mvx/mvy` the way it's going.
          var mv = hy(me.vx, me.vy), mvx = mv > .15 * me.top ? me.vx / mv : Math.cos(me.r), mvy = mv > .15 * me.top ? me.vy / mv : Math.sin(me.r), hdx = 0, hdy = 0, hdw = 0;
          for (i = 0; i < aliens.length; i++) {
            a = aliens[i]; a.rx = wr(a.x - me.x, half); a.ry = wr(a.y - me.y, half); a.co = 0;
            if (a.d < 100) { hdx += a.rx * a.dps; hdy += a.ry * a.dps; hdw += a.dps; }
          }
          for (i = 0; i < aliens.length; i++) for (j = 0; j < aliens.length; j++) if (i !== j && aliens[i].d < 110) {
            var cd = hy(wr(aliens[j].x - aliens[i].x, half), wr(aliens[j].y - aliens[i].y, half)); if (cd < 60) aliens[i].co += aliens[j].dps * Math.exp(-cd / 22);
          }
          // The squad (I.mates: the other ships flown together): small targets,
          // rocks and pickups are shared out, one ship each; a big alien is
          // shot by all of them; and what is on a mate that's falling back is
          // taken off it.
          var mates = I.mates || [];
          // the squad's middle, from here (null alone), and how far off the nearest is
          var midX = 0, midY = 0, mateD = 1e9;
          for (i = 0; i < mates.length; i++) { var mdx = wr(mates[i].x - me.x, half), mdy = wr(mates[i].y - me.y, half); midX += mdx / (mates.length + 1); midY += mdy / (mates.length + 1); mateD = Math.min(mateD, hy(mdx, mdy)); }
          var midD = hy(midX, midY), eve = mates.length > 0 && TU.meet > 0 && I.wave >= TU.teamW - 1 && I.left === 0 && I.rocksLeft <= TU.meetN, grouped = mates.length > 0 && I.wave >= TU.teamW && TU.meet > 0;
          function shared(id, big) { var n = 0; for (var z = 0; z < mates.length; z++) if (mates[z].target === id) n++; return n * (big ? -TU.focus : grouped ? TU.shareG : TU.share); }
          function covered(a) { for (var z = 0; z < mates.length; z++) if (mates[z].away && !B.away && hy(wr(a.x - mates[z].x, half), wr(a.y - mates[z].y, half)) < 40) return TU.cover; return 0; }
          // (a mate gets there first and has room for it)
          function theirs(g, d, gem) { for (var z = 0; z < mates.length; z++) { var m = mates[z]; if ((gem ? m.full : !m.slots) || m.away) continue; if (hy(wr(g.x - m.x, half), wr(g.y - m.y, half)) < (gem && TU.pile ? d * .6 : d) - 2) return true; } return false; }
          function pickCost(a) { return TU.herd * Math.min(3, a.co / Math.max(30, life) * 3) + TU.ahead * (1 - (a.rx * mvx + a.ry * mvy) / Math.max(1, a.d)); }
          var tgt = null, best = 1e9, power = Math.max(8, me.regen);
          for (i = 0; i < aliens.length; i++) {
            a = aliens[i];
            var secs = a.hp / power, sc = a.d - a.K.pri + Math.min(60, secs * (me.tier >= 6 ? .5 : 1.5)) - (a.id === B.target ? 14 : 0) - (TU.open && a.id === B.hug && a.d < TU.commit ? 90 : 0) + pickCost(a) + shared(a.id, a.hp > 500) - covered(a) + (grouped && a.d > 25 ? TU.teamT * Math.max(0, hy(a.rx - midX, a.ry - midY) - 25) : 0);
            if (a.d > 110) continue;
            if (sc < best) { best = sc; tgt = a; }
          }
          var hard = tgt && tgt.big && me.tier < TU.big, rock = null, rb = 1e9, bigs = aliens.concat(ghosts).filter(function(a) { return a.big && a.d < 130; });
          // the clean-up after a wave's aliens: the next wave comes when few
          // rocks are left (15, in the recorded match), and they hold little: 0.1
          // gems a small one, 2 a big one. So the small ones go first (a big one
          // breaks into two), it shoots all the way, and it only turns off for gems close by
          var clean = !!TU.rush && I.wave > 0 && I.left === 0 && !aliens.length;
          function beside(g) { if (!TU.shy) return false; for (var z = 0; z < bigs.length; z++) if (hy(wr(g.x - bigs[z].x, half), wr(g.y - bigs[z].y, half)) < bigs[z].reach * (life > 60 ? TU.gemB : .8) * TU.shy && !(g.v > 12 && life > bigs[z].dps * 5)) return true; return false; }
          for (i = 0; i < I.rocks.length; i++) {
            var rk = I.rocks[i]; rk.d = hy(wr(rk.x - me.x, half), wr(rk.y - me.y, half));
            if (bigs.length && beside(rk)) continue;
            var rs = rk.d + rk.rad * (clean ? TU.small : 1.2) - (-1 - rk.id === B.target ? 10 : 0) + shared(-1 - rk.id, false) + (eve ? Math.max(0, hy(wr(rk.x - me.x, half) - midX, wr(rk.y - me.y, half) - midY) - 25) : 0);
            if (rk.d < 90 && rs < rb) { rb = rs; rock = rk; }
          }
          var goal = null, keep = 0, state, mining = false, sweep = null;
          if (B.away) state = "RECOVER";
          else if (tgt && !(rock && (hard || me.tier < TU.first && rb < tgt.d + (me.tier < 4 && me.gems < me.gemCap ? TU.rocks : 0) - TU.mine))) { state = "FIGHT"; keep = tgt.keep * (tgt.K.ram ? TU.ramKeep : TU.keep); if (TU.far && tgt.big) keep = TU.lane ? Math.min(reach(S) + tgt.rad * .5, tgt.reach + me.rad + TU.out) : Math.min(reach(S) + tgt.rad * .4, tgt.reach + me.rad) - TU.edge; }
          // (a wave's aliens come before the rocks: with none in sight it goes
          // to them, unless what's here is too big for this ship)
          else if (rock && !(I.left > 0 && !hard && me.tier >= TU.first && I.far.some(function(f) { return !f.rock; }))) { state = "MINE"; tgt = rock; keep = 16 + rock.rad; }
          else {
            tgt = null; state = "WAIT";
            // (a small ship goes for the rocks first, a big one for the aliens)
            var fb = 1e9;
            for (i = 0; i < I.far.length; i++) {
              var f = I.far[i], fd = hy(wr(f.x - me.x, half), wr(f.y - me.y, half)), fs = fd + ((f.rock ? me.tier >= TU.first : me.tier < TU.first) ? 1e4 : 0);
              // (each its own corner of the map, for rocks; to the aliens together)
              if (!f.rock && hp < .95) for (j = 0; j < ghosts.length; j++) if (hy(wr(f.x - ghosts[j].x, half), wr(f.y - ghosts[j].y, half)) < 12) fs += 2e4;
              if (f.rock && eve) fs += 2 * Math.max(0, hy(wr(f.x - me.x, half) - midX, wr(f.y - me.y, half) - midY) - 25);
            else if (f.rock) for (j = 0; j < mates.length; j++) if (hy(wr(f.x - mates[j].x, half), wr(f.y - mates[j].y, half)) < 45 || mates[j].goal && hy(wr(f.x - mates[j].goal.x, half), wr(f.y - mates[j].goal.y, half)) < 25) fs += 70;
              if (!f.rock && mates.length) { var mm = 1e9; mates.forEach(function(m) { mm = Math.min(mm, hy(wr(f.x - m.x, half), wr(f.y - m.y, half))); }); fs += TU.team * mm; }
              if (fs < fb) { fb = fs; goal = f; }
            }
            if (goal) state = goal.rock ? "TO ROCKS" : "TO ALIENS";
          }
          // The next wave comes once this one's aliens and rocks are gone: with
          // no alien left it clears the rocks across the map, whatever its
          // gems, and before the last one it waits for its shield.
          if (I.left === 0 && !aliens.length && !B.away && I.wave > 0) {
            var last = I.rocksLeft <= (TU.rush ? 16 : 1);
            if (last && hp < .9 && !(B.holdAt && I.now - B.holdAt > 40000)) { if (!B.holdAt) B.holdAt = I.now; state = "READY UP"; if (tgt === rock) tgt = null; keep = 0; goal = null; }
            else if (rock || goal) state = "CLEAR ROCKS";
          } else B.holdAt = 0;
          // From wave 5 the swarms take a lone ship apart in seconds: the squad
          // meets first, before going to the aliens and before the last rocks
          // that bring the next wave (not for longer than 25 s)
          if (mates.length && TU.meet > 0 && I.wave >= TU.teamW - (I.left === 0 ? 1 : 0) && !B.away && !aliens.length && midD > TU.meet * .6 && mateD > TU.meet * .6 && (state === "TO ALIENS" || I.left === 0 && I.rocksLeft <= TU.meetN && state !== "WAIT")) {
            if (B.meetAt == null) B.meetAt = I.now;
            if (I.now - B.meetAt < 25000) { state = "REGROUP"; goal = { x: me.x + midX, y: me.y + midY }; tgt = null; rock = null; keep = 0; }
          } else if (mateD < TU.meet * .6 || aliens.length) B.meetAt = null;
          // Wave 8 opens with two ramming bosses among a dense field of rocks:
          // broken up they fly everywhere, so it leaves them be until aliens
          // have come and gone.
          if (B.wave !== I.wave) { B.wave = I.wave; B.seen = false; }
          if (I.left > 0 || aliens.length) B.seen = true;
          // A shower (wave 4: big rocks falling at twice a ship's speed): no rock
          // is gone after, it keeps out of their way and shoots what comes at it
          var fast = 0; I.rocks.forEach(function(r) { if (hy(r.vx, r.vy) > .45 && r.rad > 2) fast++; });
          if (fast) B.fastAt = I.now;
          var shower = !!TU.shower && B.fastAt != null && I.now - B.fastAt < 3000;
          if (shower && !B.away && state !== "FIGHT" && !(I.left > 0)) {
            state = "DODGE"; goal = null; tgt = null; keep = 0;
            var tb0 = 1e9;
            I.rocks.forEach(function(r) {
              var rx = wr(r.x - me.x, half), ry = wr(r.y - me.y, half), vx = r.vx - me.vx, vy = r.vy - me.vy, vv = vx * vx + vy * vy, t = vv > 0 ? -(rx * vx + ry * vy) / vv : 0;
              if (t <= 0 || t > 150) return;
              var miss = hy(rx + vx * t, ry + vy * t) - r.rad - me.rad; if (miss < 6 && t + miss * 5 < tb0) { tb0 = t + miss * 5; tgt = r; }
            });
            rock = tgt;
          }
          if (I.wave === 8 && !B.seen && !B.away) { state = "READY UP"; tgt = null; keep = 0; goal = null; rock = null; }
          B.target = tgt ? (tgt === rock ? -1 - tgt.id : tgt.id) : null;
          // (falling back, the energy still refills: it shoots what it can from
          // there, the nearest alien, or a rock when none is close)
          if (B.away) {
            var na = aliens.length ? aliens.reduce(function(p, q) { return q.d + pickCost(q) < p.d + pickCost(p) ? q : p; }) : null;
            tgt = na && na.d < reach(S) + 5 ? na : rock || na;
            if (tgt === rock) keep = rock ? 16 + rock.rad : 0;
          }
          // A weapon drop is worth a detour, in a fight too, while there's a
          // slot for it, it can be reached before it's gone, and what is about
          // couldn't kill it on the way.
          var slots = (I.weapons || []).length < me.tier, grab = null, gb = 1e9;
          if (slots && (!near || life > burst * TU.grabL && ttd > 3)) I.picks.forEach(function(g) {
            // (a pod sits in its slot for good: only with room to spare)
            if (bigs.length && beside(g)) return;
            if (g.code >= 40 && g.code < 50 && me.tier - (I.weapons || []).length < 2) return;
            var d = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)); if (theirs(g, d, false)) return; var sc = d - (B.grab && hy(wr(g.x - B.grab.x, half), wr(g.y - B.grab.y, half)) < 3 ? 10 : 0);
            if (d < (B.away ? 30 : TU.grabD) && d / (me.top * 60) + .4 < 10 - (g.age || 0) && sc < gb) { gb = sc; grab = g; }
          });
          B.grab = grab ? { x: grab.x, y: grab.y } : null;
          // (a gem just flown over is as good as aboard: the server's word on it
          // takes a moment, and turning back for it meant circling the spot)
          B.had = (B.had || []).filter(function(g) { return I.now - g.at < 900; });
          I.gems.forEach(function(g) { if (hy(wr(g.x - me.x, half), wr(g.y - me.y, half)) < me.rad + .8 && !had(g)) B.had.push({ x: g.x, y: g.y, at: I.now }); });
          function had(g) { for (var z = 0; z < B.had.length; z++) if (hy(wr(g.x - B.had[z].x, half), wr(g.y - B.had[z].y, half)) < 1) return true; return false; }
          // (what lies about a gem, itself included: a boss's burst is worth a detour)
          function worth(g) { var w = 0; for (var z = 0; z < I.gems.length; z++) { var h = I.gems[z]; w += h.v * Math.exp(-hy(wr(h.x - g.x, half), wr(h.y - g.y, half)) / 12); } return w; }
          // falling back, a gem is only worth what it costs to stand there: how
          // much of the life left the aliens round it would take (those between count too)
          function peril(g) { var w = 0, gx = wr(g.x - me.x, half), gy = wr(g.y - me.y, half); for (var z = 0; z < aliens.length; z++) { var a = aliens[z]; if (a.d > 90) continue; var gg = gx * gx + gy * gy, f = gg > 0 ? Math.max(0, Math.min(1, (a.rx * gx + a.ry * gy) / gg)) : 0, ad = hy(a.rx - gx * f, a.ry - gy * f) - a.rad; w += (a.dps + 8) * Math.exp(-Math.max(0, ad) / 14); } return w / Math.max(25, life); }
          // how good a gem is to go for next: near, along the way it's flying, much lying there
          function rank(g, d) { var dx = wr(g.x - me.x - me.vx * 30, half), dy = wr(g.y - me.y - me.vy * 30, half); return (d + hy(dx, dy)) / 2 - (B.sweep && hy(wr(g.x - B.sweep.x, half), wr(g.y - B.sweep.y, half)) < 3 ? 8 : 0) - Math.min(TU.pileMax, worth(g) * TU.pileW) + (TU.young ? Math.max(0, 1 - (g.age == null ? 9 : g.age) - d / (me.top * 60)) * 20 : 0); }
          // Loose gems come before the next rock, and before going anywhere: one
          // it can still reach in time, with no alien worth minding close by.
          if (!grab && !B.away && state !== "FIGHT" && me.gems < me.gemCap) {
            var sb = 1e9;
            I.gems.forEach(function(g) {
              var d = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)); if (had(g) || theirs(g, d, true) || bigs.length && beside(g) || (clean || shower) && d > TU.near + TU.nearV * (TU.pile ? worth(g) : g.v) || state === "REGROUP" && d > 22) return; var sc = TU.pile ? rank(g, d) : d - g.v * .5 - (B.sweep && hy(wr(g.x - B.sweep.x, half), wr(g.y - B.sweep.y, half)) < 3 ? 8 : 0);
              if (d < TU.sweepD && d / (me.top * 60) + .4 < 10 - (g.age || 0) && sc < sb) { sb = sc; sweep = g; }
            });
          }
          // Gems are the next ship: they're fetched in a fight and while falling
          // back too, when close by. They last 10 s, shield comes back
          // (with the shield gone, fighting or falling back, they are its life:
          // it goes for them all the harder, those the aliens leave free)
          var fs1 = false, poor = TU.salv && (B.away || TU.poor && hp < TU.poor && near > 0);
          if (!sweep && !grab && !glued && me.gems < me.gemCap && (state === "FIGHT" || B.away && (TU.salv || hp > TU.gemHp)) && (life > 20 || poor)) {
            var gb1 = 1e9, lim = B.away ? TU.salv ? TU.salvA : TU.gemA : TU.gemF;
            I.gems.forEach(function(g) { var d = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)); if (d > lim + (TU.pile ? Math.min(45, worth(g)) : g.v) || had(g) || theirs(g, d, true) || beside(g)) return; var pr = poor && TU.safeG ? peril(g) : 0; if (pr > TU.safeM) return; var sc = TU.pile ? rank(g, d) + pr * 20 * TU.safeG : d - g.v * TU.gemW - (B.sweep && hy(wr(g.x - B.sweep.x, half), wr(g.y - B.sweep.y, half)) < 3 ? 8 : 0); if (sc < gb1) { gb1 = sc; sweep = g; } });
            fs1 = !!sweep;
          }
          // It runs round the gems knocked out of it, not away from them: what
          // follows it leaves them free, and they are its life
          var fx = 0, fy = 0, fw = 0;
          if (B.away && TU.salv && TU.field && me.gems < me.gemCap) I.gems.forEach(function(g) { var d = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)); if (d > 60 || (g.age || 0) > 9 || had(g) || beside(g)) return; fx += wr(g.x - me.x, half) * g.v; fy += wr(g.y - me.y, half) * g.v; fw += g.v; });
          if (fw >= 8) { fx /= fw; fy /= fw; } else fw = 0;
          B.sweep = sweep ? { x: sweep.x, y: sweep.y } : null;
          if (grab) { goal = grab; if (state !== "FIGHT") { if (!B.away) { tgt = null; keep = 0; } state = "PICKUP"; } }
          if (fs1) { goal = sweep; keep = 0; } else if (sweep) { if (!shower) state = "GEMS"; goal = sweep; if (!((clean || shower) && rock) || TU.pile && worth(sweep) >= TU.pile) { tgt = null; keep = 0; } }
          if (clean && TU.bump && tgt === rock && rock && rock.rad < TU.bumpR && hp > .6) keep = Math.max(8, keep * (.4 + .6 * me.gen / me.genMax));
          mining = !!rock && tgt === rock; B.goal = goal && goal !== grab && goal !== sweep ? { x: goal.x, y: goal.y } : null;
          // One that only shoots forward (Hirsute) is got behind, pushed and shot
          // there: touched from behind it doesn't turn round (the owner's way)
          var hug = TU.hug && tgt && tgt.big && tgt.K && tgt.K.front && !B.away && tgt.tk && (hp > TU.hugGo || glued) && me.top > (tgt.sv || 0) * 1.1 ? tgt : null;
          // (it turns faster than it can be flown round, and touched from the front
          // it goes on shooting: so it's gone for while it looks elsewhere, at a
          // mate say, or after a wait with a full shield)
          if (hug && TU.open && (B.hug !== hug.id || hug.d > TU.hugDrop)) {
            var bear = Math.atan2(-wr(hug.y - me.y, half), -wr(hug.x - me.x, half)), ho = Math.min(Math.abs(sd(bear, hug.r || 0)), hug.tr == null ? 9 : Math.abs(sd(bear, hug.tr)));
            if (hug.d > 90) B.hugAt = I.now; else if (B.hugAt == null) B.hugAt = I.now;
            if (!(ho > TU.open || hug.d < hug.rad + me.rad + 6 || hp > .9 && I.now - B.hugAt > TU.hugWait * 1000)) hug = null;
          }
          if (hug) { B.hug = hug.id; B.hugAt = null; } else if (!(tgt && tgt.id === B.hug && !B.away)) B.hug = null;
          var sol = tgt ? lead(me, tgt, S, k) : null, R = reach(S);
          // ---- loose gems and pickups in sight ----
          var full = me.gems >= me.gemCap, gems = [];
          if (!full) I.gems.forEach(function(g) { var d = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)); if (d < 60 && !had(g) && !(d > 12 && theirs(g, d, true))) gems.push({ x: g.x, y: g.y, v: Math.min(20, g.v), d: d }); });
          I.picks.forEach(function(g) { var d = hy(wr(g.x - me.x, half), wr(g.y - me.y, half)); if (d < 70) gems.push({ x: g.x, y: g.y, v: slots ? 25 : 4, d: d }); });
          gems.sort(function(p, q) { return p.d - q.d; }); gems = gems.slice(0, 10);
          // The one after it: a gem is flown over, not stopped on, with the speed
          // kept for the next (what's left to fly is counted from there on).
          var then = null, run = TU.flow && goal && (goal === grab || goal === sweep);
          if (run) { var tb = 1e9; gems.forEach(function(g) { var d = hy(wr(g.x - goal.x, half), wr(g.y - goal.y, half)); if (d > 2 && d - g.v * .5 < tb) { tb = d - g.v * .5; then = g; } }); }
          var gox = goal ? wr(goal.x - me.x, half) : 0, goy = goal ? wr(goal.y - me.y, half) : 0, thx = then ? wr(then.x - me.x, half) : 0, thy = then ? wr(then.y - me.y, half) : 0, leg = then ? hy(thx - gox, thy - goy) : 0;
          // ---- the choices ----
          var heads = [], N = 12;
          for (i = 0; i < N; i++) heads.push(i / N * 2 * PI);
          if (sol) heads.push(sol.a);
          if (gems[0]) heads.push(Math.atan2(wr(gems[0].y - me.y, half), wr(gems[0].x - me.x, half)));
          if (gems[1]) heads.push(Math.atan2(wr(gems[1].y - me.y, half), wr(gems[1].x - me.x, half)));
          if (goal) heads.push(Math.atan2(wr(goal.y - me.y, half), wr(goal.x - me.x, half)));
          // (against its drift: the nose straight at a gem close by goes round it)
          if (run && TU.lead) { heads.push(Math.atan2(goy - me.vy * TU.lead, gox - me.vx * TU.lead)); if (then) heads.push(Math.atan2(thy - me.vy * TU.lead, thx - me.vx * TU.lead)); }
          if (inBig) aliens.forEach(function(a) { if (a.big && a.d < a.reach) { var ba = Math.atan2(-a.ry, -a.rx); heads.push(ba, ba + .5, ba - .5); } });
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
          aliens.slice().sort(function(p, q) { return p.d - p.dps * .1 - q.d + q.dps * .1; }).slice(0, 8).forEach(function(a) { if (a.d < 80) ths.push({ hug: a === hug, p: a.tk, front: a.K.front ? TU.front : 0, rad: a.rad, w: Math.min(3, .4 + a.dps / Math.max(60, pool) * 6), ram: !!a.K.ram, hit: Math.min(3, .8 + a.rad * .12) }); });
          var nearBig = bigs.some(function(a) { return a.d < 90; });
          var bgs = bigs.filter(function(a) { return a !== hug; }).map(function(a) { return { p: a.tk || null, r: Math.min(a.reach + me.rad, reach(S) + a.rad * .4) - TU.edgeB, front: a.K && a.K.front && TU.hug ? 1 : 0, w: heavy(a, life) * TU.far * (inBig ? TU.deep : 1), sv: (a.sv || 0) * 60, w0: heavy(a, life), id: a.id, R: a.reach + me.rad, x: wr(a.x - me.x, half), y: wr(a.y - me.y, half) }; });
          // (rammers: the dash under way, and the one that could start now)
          var rams = [], ramIn = false;
          aliens.forEach(function(a) {
            if (!a.K.ram || a.d > (a.dash ? 95 : 55)) return;
            var tk = a.dash && a.tk || alienTrack(a, me, M, STEP, !a.dash);
            rams.push({ p: tk, rad: a.rad, w: a.dash ? TU.ram : TU.ram * .22 });
            if (a.dash) for (var z = 0; z < tk.length; z++) if (hy(tk[z].x - me.vx * z * STEP, tk[z].y - me.vy * z * STEP) < a.rad + me.rad + 4) ramIn = true;
          });
          // (a small rock is shoved aside, or broken, by the ship: little shield for
          // the time it saves, when nothing shoots and there is shield to spare)
          // (on the way to a gem any slow rock is rammed aside, aliens about or not;
          // not a falling one: those take about 58)
          var bump = !!TU.bump && !near && hp > .6, shove = TU.shove < 1 && !!sweep && hp > TU.shoveHp;
          for (i = 0; i < I.rocks.length; i++) { rk = I.rocks[i]; var rx = wr(rk.x - me.x, half), ry = wr(rk.y - me.y, half); if (hy(rx, ry) < 30 + rk.rad + (shower ? 180 : 70) * hy(rk.vx, rk.vy)) rks.push({ x: rx, y: ry, vx: rk.vx, vy: rk.vy, rad: rk.rad }); }
          // (the more what's about could take off it, the nearer the edge of its
          // gun range it fights from)
          if (TU.hold && tgt && !mining && state === "FIGHT") keep += Math.max(0, R * TU.hold - keep) * Math.min(1, dps / Math.max(1, TU.press * life));
          var tx0 = tgt ? wr(tgt.x - me.x, half) : 0, ty0 = tgt ? wr(tgt.y - me.y, half) : 0, off = sol ? sd(sol.a, Math.atan2(ty0, tx0)) : 0;
          var loaded = me.gen >= Math.min(I.gun.cost, me.genMax * .6), bc = 1e9, pick = null, least = 1e9;
          for (var h = 0; h < heads.length; h++) for (var u = 0; u < 4; u++) {
            // (0 = coast, with RCS off where the mode lets a player, 1 = engine, 2 = brake with RCS on: only
            // worth a look along the lines it would hold anyway)
            if (u === 2 && (h < N || !I.rcs)) continue;
            // (3 = run and gun: engine that way for a moment, then the nose round
            // onto the target while it drifts on, away from what follows)
            if (u === 3 && (h >= N || !sol || !TU.run || mining || !aliens.length)) continue;
            var on = u === 1 || u === 3, gl = u === 0 && I.rcs;
            var q = { x: 0, y: 0, vx: me.vx, vy: me.vy, r: me.r, stun: me.stun || 0, top: me.top, inr: me.inr, turn: me.turn, fric: me.fric };
            var cost = 0, dmg = 0, got = {}, hitB = {}, px = 0, py = 0, w = 1, over = 0;
            for (j = 1; j <= M; j++) {
              var hj = heads[h], oj = on, gj = gl;
              if (u === 3 && j > TU.run) { hj = Math.atan2(ty0 + tgt.vy * j * STEP - q.y, tx0 + tgt.vx * j * STEP - q.x) + off; oj = false; gj = I.rcs; }
              if (q.stun > 0) for (c = 0; c < STEP; c++) phys(q, hj, oj, gj); else hop(q, hj, oj, STEP, gj);
              w = 1 - j / M * .5;
              // shots: the closest they pass between two looks
              for (i = 0; i < bx.length; i++) {
                if (hitB[i]) continue;
                var P = bx[i].p; if (j >= P.length) continue;
                var ax = P[j - 1].x - px, ay = P[j - 1].y - py, ex = P[j].x - q.x - ax, ey = P[j].y - q.y - ay, ee = ex * ex + ey * ey, tt = ee > 0 ? Math.max(0, Math.min(1, -(ax * ex + ay * ey) / ee)) : 0;
                var gap = hy(ax + ex * tt, ay + ey * tt) - me.rad - bx[i].r;
                if (gap < 0) { hitB[i] = 1; if (j * STEP <= TU.sure && gap < -.25 * me.rad) dmg += bx[i].dmg; cost += w * (TU.bw + bx[i].dmg / Math.max(25, pool) * TU.bolt * (nearBig ? TU.boltB : 1)); }
                else if (gap < 1.2) cost += w * .05 * (1.2 - gap);
              }
              for (i = 0; i < ths.length; i++) {
                var T = ths[i], tp = T.p[j], hx = q.x - tp.x, hy2 = q.y - tp.y, dd = hy(hx, hy2) - T.rad - me.rad, tw = T.w;
                // (one that only shoots forward: its front is worse, its back better)
                if (T.front) { var fc = (hx * Math.cos(tp.r) + hy2 * Math.sin(tp.r)) / Math.max(1, hy(hx, hy2)); tw *= 1 + T.front * (fc > 0 ? fc * fc * .6 : fc * .6); }
                if (T.hug) { if (fc > .5) cost += w * tw * TU.thr * 2 * Math.exp(-dd / TU.rng); } else if (dd < 1.5) cost += w * T.hit * .6; else cost += w * tw * (B.away ? TU.thrA : TU.thr) * Math.exp(-dd / ((T.ram ? 1.45 : 1) * TU.rng));
              }
              for (i = 0; i < bgs.length; i++) { var bp = bgs[i].p ? bgs[i].p[j] : bgs[i], bd = hy(q.x - bp.x, q.y - bp.y); if (bd < bgs[i].r) cost += w * bgs[i].w * (1 - bd / bgs[i].r) * (bgs[i].front && bp.r != null && (q.x - bp.x) * Math.cos(bp.r) + (q.y - bp.y) * Math.sin(bp.r) < 0 ? .15 : 1); }
              for (i = 0; i < rams.length; i++) {
                if (hitB["r" + i]) continue;
                var A0 = rams[i].p[j - 1], A1 = rams[i].p[j], ox = A0.x - px, oy = A0.y - py, qx = A1.x - q.x - ox, qy = A1.y - q.y - oy, qq = qx * qx + qy * qy, tq = qq > 0 ? Math.max(0, Math.min(1, -(ox * qx + oy * qy) / qq)) : 0;
                var gp = hy(ox + qx * tq, oy + qy * tq) - rams[i].rad - me.rad;
                if (gp < 1) { hitB["r" + i] = 1; cost += w * rams[i].w; } else if (gp < 5) cost += w * rams[i].w * .06 * (5 - gp) / 4;
              }
              for (i = 0; i < rks.length; i++) {
                var K2 = rks[i], rd = hy(K2.x + K2.vx * j * STEP - q.x, K2.y + K2.vy * j * STEP - q.y) - K2.rad - me.rad;
                if (rd < 1.5) cost += (bump && K2.rad < TU.bumpR ? TU.bump : shove && K2.rad < 5 && hy(K2.vx, K2.vy) < .45 ? TU.shove : 1) * w * (.35 + TU.rockV * Math.min(2.5, hy(K2.vx - q.vx, K2.vy - q.vy) * K2.rad / 4)) * (shower ? TU.showerV : 1) * (1 + TU.rockL * Math.min(4, hy(K2.vx - q.vx, K2.vy - q.vy) * K2.rad * K2.rad * 5 / Math.max(15, life)));
                else if (shower && rd < TU.pad) cost += w * TU.padC * (TU.pad - rd);
              }
              if (tgt) {
                var fb2 = B.away || TU.turnB >= 1 || !tgt.K ? 1 : TU.turnB + (1 - TU.turnB) * Math.max(0, (tx0 * mvx + ty0 * mvy) / Math.max(1, hy(tx0, ty0)));
                var gx = tx0 + tgt.vx * j * STEP - q.x, gy = ty0 + tgt.vy * j * STEP - q.y, gd = hy(gx, gy);
                var out = (gd - keep) / keep; if (hug) { var hp0 = hug.tk[j], bk2 = hug.rad + me.rad - 1.5; cost += w * TU.hugW * Math.min(60, hy(hp0.x - Math.cos(hp0.r) * bk2 - q.x, hp0.y - Math.sin(hp0.r) * bk2 - q.y)); }
                else if ((!B.away || mining) && keep > 0) cost += (grab ? TU.grabK : B.away ? .5 : 1) * w * .05 * Math.min(4, out > 0 ? out * out * 1.6 + out * .4 : out * out * 1.4);
                // the nose on the shot while there's energy for it
                if (loaded && j <= 10 && gd < R + (tgt.big ? Math.max(6, tgt.rad * .6) : 6)) { var ne = Math.abs(sd(q.r, Math.atan2(gy, gx) + off));   var nw = (1 + TU.full * me.gen / me.genMax) * (B.away ? TU.kiteA : 1) * (tgt.K && tgt.K.ram ? TU.ramNose : 1) * fb2 * (inBig ? TU.bigNose : 1); if (ne < .12) cost -= TU.nose * nw; else if (ne < 1.5) cost -= TU.nose * .35 * (1.5 - ne) / 1.5 * nw; }
              }
              for (i = 0; i < gems.length; i++) if (!got[i] && hy(wr(gems[i].x - me.x, half) - q.x, wr(gems[i].y - me.y, half) - q.y) < me.rad + 2) { got[i] = 1; cost -= TU.gem * w * (.12 + .035 * gems[i].v) * (B.away ? 1 + TU.salvG * Math.max(0, 1 - life / (me.shieldMax + 40)) : 1); }
              if (run && !over) { var sx = q.x - px, sy = q.y - py, s2 = sx * sx + sy * sy, s1 = s2 > 0 ? Math.max(0, Math.min(1, ((gox - px) * sx + (goy - py) * sy) / s2)) : 0; if (hy(gox - px - sx * s1, goy - py - sy * s1) < me.rad + 1) over = j; }
              px = q.x; py = q.y;
            }
            // (a big one walks in on a ship that stands still, and getting under
            // way takes seconds: at the edge of its reach it has to be moving
            // away as fast as the big one comes, the nose on it or not)
            if (TU.lane) for (i = 0; i < bgs.length; i++) {
              var be = bgs[i].p ? bgs[i].p[M] : bgs[i], ox2 = q.x - be.x, oy2 = q.y - be.y, od = Math.max(1, hy(ox2, oy2)), cl = bgs[i].sv - 60 * (q.vx * ox2 + q.vy * oy2) / od, need = bgs[i].R + Math.min(0, TU.out) + Math.max(0, cl) * TU.tc;
              if (od < need) cost += TU.lane * bgs[i].w0 * Math.min(2, (need - od) / 15);
              // (and no further off than its own guns reach, when it's the target)
              else if (tgt && bgs[i].id === tgt.id && !B.away && !grab && !sweep) cost += TU.band * Math.min(2, Math.max(0, od - cl * TU.tc - bgs[i].R - TU.out) / 15);
            }
            // (a falling rock crosses the view in 2 s: one still on course for where
            // this ends up counts too, the sooner the more)
            if (shower && TU.fall) for (i = 0; i < rks.length; i++) {
              var F = rks[i], fvx = F.vx - q.vx, fvy = F.vy - q.vy, fv = fvx * fvx + fvy * fvy; if (hy(F.vx, F.vy) < .45) continue;
              var fx = F.x + F.vx * M * STEP - q.x, fy = F.y + F.vy * M * STEP - q.y, ft = -(fx * fvx + fy * fvy) / fv;
              if (ft > 0 && ft < 110) { var fm = hy(fx + fvx * ft, fy + fvy * ft) - F.rad - me.rad; if (fm < 5) cost += TU.fall * (1 - ft / 110) * Math.min(1, (5 - fm) / 5); }
            }
            // (off the herd as a whole, by how much it could take)
            if (TU.flock && hdw > 0) cost += TU.flock * Math.min(3, hdw / Math.max(30, life)) * Math.exp(-hy(hdx / hdw - q.x, hdy / hdw - q.y) / 40);
            // (not into a mate, nor right beside one: shots at one would hit both)
            for (i = 0; i < mates.length; i++) { var mx = wr(mates[i].x - me.x, half) + (mates[i].vx || 0) * 40 - q.x, my = wr(mates[i].y - me.y, half) + (mates[i].vy || 0) * 40 - q.y, md = hy(mx, my); if (md < 14) cost += .02 * (14 - md); }
            // (aliens about: near enough to the closest mate to help each other)
            if (mates.length && I.left > 0 && TU.teamA) { var mc = 1e9; for (i = 0; i < mates.length; i++) mc = Math.min(mc, hy(wr(mates[i].x - me.x, half) - q.x, wr(mates[i].y - me.y, half) - q.y)); if (mc > 40 && !(grouped && (B.away || TU.teamD))) cost += TU.teamA * Math.min(80, mc - 40); else if (grouped && mc > 25) cost += (B.away ? TU.teamR : TU.teamA + TU.teamD * Math.min(2, dps / Math.max(40, life))) * Math.min(90, mc - 25); }
            if (fw) cost += TU.field * Math.min(1.5, fw / Math.max(40, life)) * Math.max(0, hy(fx - q.x, fy - q.y) - TU.fieldD);
            // nearer the closest gems, or the place to go
            if (gems.length && (!tgt || mining || tgt.d > 26 || B.away)) for (i = 0; i < Math.min(3, gems.length); i++) if (!got[i]) cost += TU.pull * hy(wr(gems[i].x - me.x, half) - q.x, wr(gems[i].y - me.y, half) - q.y) / (i + 1) * (B.away ? TU.scoop : 1);
            if (run) {
              var gw = grab ? TU.grab : TU.sweep * (poor ? TU.salvW : 1), ex2 = q.x + q.vx * 12, ey2 = q.y + q.vy * 12;
              cost += gw * (!over ? hy(gox - q.x, goy - q.y) + leg : (then ? hy(thx - ex2, thy - ey2) : 0) + TU.flow * (over / M * 6 - 8 * Math.min(1, hy(q.vx, q.vy) / me.top)));
            } else if (goal) cost += (grab ? TU.grab : sweep ? TU.sweep : .02) * hy(gox - q.x, goy - q.y);
            if ((state === "WAIT" || state === "READY UP") && u !== 2) cost += .1;
            // (steady hands: no change of mind for nothing)
            if (B.aim != null) cost += .05 * Math.abs(sd(heads[h], B.aim)) / PI + (on !== B.up ? .03 : 0);
            if (dmg < least) least = dmg;
            if (cost < bc) { bc = cost; pick = { a: heads[h], up: on, gl: gl, hits: Object.keys(hitB).length }; }
          }
          // ---- the nose, and the trigger ----
          var aim = pick.a, fire = false, whom = null;
          if (sol && Math.abs(sd(aim, sol.a)) < .3) aim = sol.a;
          // it fires at whatever the nose is really on: the target, or any
          // alien in line (rocks only when they're the target)
          // (and any rock in line, in the clean-up or with energy to spare)
          var spare = TU.spare && state !== "REGROUP" && !(I.left > 0 && !shower && TU.gemF) && (clean || me.gen > me.genMax * TU.spare && !(tgt && tgt.K && tgt.d < R + 12));
          aliens.concat(spare ? I.rocks : mining || sweep && rock ? [rock] : []).forEach(function(o) {
            if (fire || o.d > R + o.rad) return;
            var s = lead(me, o, S, k);
            if (s.hit && Math.abs(sd(me.r, s.a)) < Math.atan2(o.rad * TU.cone + .4, s.d)) { fire = true; whom = o; }
          });
          if (ramIn) state = "SIDESTEP";
          B.aim = pick.a; B.up = pick.up; B.state = state;
          B.why = state === "FIGHT" ? tgt.K.name + " " + (1 + (tgt.lv || 0)) : state === "RECOVER" ? "shield " + Math.round(hp * 100) + "%, " + me.gems + " gems" : "";
          var doomed = least >= pool && least > 0, use = arm(B, I, { hp: hp, near: near, doomed: doomed, fighting: state === "FIGHT" && !!whom });
          return { risk: hp < TU.risk && near > 0, use: use ? { i: use.i, code: use.c, name: use.w.n } : null, aim: aim, up: pick.up, glide: pick.gl, fire: fire, state: state, why: B.why, dodging: pick.hits, target: B.target, near: near, life: Math.round(life), burst: Math.round(burst), ttd: Math.round(ttd * 10) / 10,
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
        // The owner's path (2026-12-24): Trident, Y-Defender, Pioneer, Howler,
        // H-Mercury, Aries. Off it, the first of its ships that can be got to
        var PATH = [202, 304, 405, 506, 607, 704];
        function onPath(types, from, to) {
          var end = PATH.indexOf(to);
          if (end >= 0) for (var i = 0; i <= end; i++) if (Math.floor(PATH[i] / 100) > Math.floor(from / 100)) { var n = nextShip(types, from, PATH[i]); if (n) return n; }
          // (no way there from this one, a Mercury say: any next ship beats none)
          return nextShip(types, from, to) || (from !== to && Math.floor(from / 100) < Math.floor(to / 100) ? nextShip(types, from, 604) || (types[from] && types[from].next || [])[0] || null : null);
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
        // What to buy now: { ship: 1 }, { stat: n } or null. The next ship at a
        // full bar, always. Before the last ship a few stats too, while the
        // next one is still far off: gems held back do little against a boss,
        // a point of speed helps out of its reach. In turn: ship speed, shot
        // speed, energy (20 duels with a Fortress: no deaths, 4 without). From
        // tier 5 more gems stay aboard: the swarms there hit harder.
        function spend(B, o) {
          if (o.next && o.gems >= o.cap) return { ship: 1 };
          var cost = 5 * o.tier, n = 0, i, s = nextStat(o.levels, o.tier);
          for (i = 0; i < 8; i++) n += o.levels[i] || 0;
          // (about to lose them to shots: a stat outlives a death, gems don't)
          if (o.next && !o.doomed && o.risk && TU.riskN && o.tier >= TU.statT && n < TU.statN * (o.tier < 4 ? .5 : 1.5) && o.gems >= cost && o.gems < o.cap * .85) {
            for (var z = 1; z <= o.tier; z++) for (i = 0; i < 4; i++) { var w = [0, 6, 3, 5][i]; if ((o.levels[w] || 0) < z) return { stat: w }; }
          }
          if (o.next && !o.doomed) {
            if (o.tier < TU.statT || o.wave < 2 || n >= (o.tier < 4 ? TU.early3 : TU.statN) || o.gems < cost + TU.statRes * (o.tier > 4 ? 3 : 1) || o.gems > TU.statF * o.cap) return null;
            var L = TU.early1, most = Math.min(Math.ceil(TU.statN / 2), o.tier);
            for (var k = 1; k <= most; k++) for (i = 0; i < L.length; i++) if ((o.levels[L[i]] || 0) < k) return { stat: L[i] };
            return null;
          }
          return s != null && o.gems >= cost + (o.doomed ? 0 : TU.res) ? { stat: s } : null;
        }
        return { spend: spend, create: create, tick: tick, phys: phys, lead: lead, kind: kind, lv: lv, nextShip: nextShip, onPath: onPath, PATH: PATH, nextStat: nextStat, AL: AL, WP: WP, TU: TU };
      })();
      /*}INVCORE*/
      // ---- Invasion Pilot ----
      // Plays Invasion for you, solo, up to the Aries (or the ship you pick):
      // mines and fights for gems, upgrades, buys stats, dodges, falls back to
      // recover, presses the game's own Continue button after a death. The
      // decisions are InvCore's (above); this part reads the game and presses
      // the keys. It never plays a run that could be ranked: with it on, the
      // game is joined without your ECP key (the public Invasion rankings are
      // an ECP perk), and in a run joined with one it stays off.
      var IV_KEY = "STUDIO_inv", IV = { on: false, active: false, why: "off", out: null, B: null, I: null, readout: true, ctl: null, wave: 0, left: 0, far: [], farAt: 0, runs: null, upAt: 0, statAt: 0, wpAt: 0, btnAt: 0, n: 0, ship: 704, warned: false, lastT: 0, keyed: false, next: null, levels: null };
      try { var ivs = JSON.parse(localStorage.getItem(IV_KEY) || "{}"); if (ivs.readout === false) IV.readout = false; if (ivs.warned) IV.warned = true; if (+ivs.ship > 100 && ivs.v === 2) IV.ship = +ivs.ship; } catch (e) {}
      IV.pressed = {};
      window.__synInv = IV;
      IV.core = InvCore;
      // the game's menu, once all of it is there (its display and the menu's
      // scene come last: starting a match takes them down)
      function ivMenu() {
        var g = getGS(), h = null;
        if (!g || document.readyState === "loading") return null;
        for (var k in g) { var v = g[k]; if (v && Array.isArray(v.game_modes) && v.game_modes.length && typeof v.startGame === "function") { h = v; break; } }
        return h && g.display && typeof g.display.kill === "function" && g[GN.scene] ? h : null;
      }
      function bgEvery(f, ms) { setInterval(f, ms); (window.__ycBg.jobs).push({ f: f, ms: ms, at: 0 }); }
      window.__ycBg.want = function() { return IV.on || !!(IV.squad && IV.squad.on); };
      function ivSave() { try { localStorage.setItem(IV_KEY, JSON.stringify({ readout: IV.readout, warned: IV.warned, ship: IV.ship, v: 2 })); } catch (e) {} }
      function ivMode() { var g = getGS(), w = window.__synWelcome; return g && g.mode && g.mode.id === "invasion" || !!(w && w.data && w.data.mode && w.data.mode.id === "invasion" && inGame()); }
      // the join request, on its way out: see above. (Kept: whether this run
      // was joined with a key.)
      window.__synInvJoin = function(d) {
        if (d.indexOf('"ojct:4"') === -1) return d;
        var j; try { j = JSON.parse(d); } catch (e) { return d; }
        if (!j || !j.data || !("mode" in j.data)) return d;
        // (a custom game's own mode isn't known yet: the game sends "survival")
        // (a wingman joins your lobby or none: the game would try another one
        // after a refusal)
        if (WG) {
          if (String(j.data.preferred) !== WG.sys) { var w1 = WG.squad && WG.squad.wings[WG.n - 1]; if (w1) { w1.st = "refused"; w1.why = w1.why || "the lobby is full or gone"; } return false; }
          j.data.player_name = WG.name; var w2 = WG.squad && WG.squad.wings[WG.n - 1]; if (w2) { w2.asked = true; WG.squad.say(WG.n, "asked the server"); }
        }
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
      // (the game reloads the page after a match: the recordings are kept in
      // this browser's own storage, the last 3, until you save them)
      function ivDb(fn) { try { var q = indexedDB.open("syn-invasion", 1); q.onupgradeneeded = function() { q.result.createObjectStore("m", { keyPath: "at" }); }; q.onsuccess = function() { try { fn(q.result.transaction("m", "readwrite").objectStore("m")); } catch (e) {} setTimeout(function() { try { q.result.close(); } catch (e) {} }, 5000); }; } catch (e) {} }
      function ivKeep() {
        var R = IV.recs[IV.recs.length - 1];
        if (!R || !R.t0 || R.n === R.kept || R.n < 2000) return;
        R.kept = R.n; if (ivMode()) R.rcs = duRcsMode(getGS());
        ivDb(function(st) { st.put({ at: R.at, n: R.n, rcs: R.rcs, half: _aegisMapHalf || 0, other: R.other, full: R.full, buf: R.buf.slice(0, R.n) }); var k = st.getAllKeys(); k.onsuccess = function() { k.result.sort(function(a, b) { return a - b; }).slice(0, -3).forEach(function(a) { st.delete(a); }); }; });
      }
      ivDb(function(st) { var q = st.getAll(); q.onsuccess = function() { IV.recs = q.result.filter(function(m) { return m && m.buf && m.n; }).concat(IV.recs).slice(-3); }; });
      setInterval(ivKeep, 20000);
      addEventListener("pagehide", ivKeep);
      // what the pilot thought (252): its state and numbers, on every change
      // of state and 4 times a second
      function ivThink(now) {
        var o = IV.out, I = IV.I, a = IV.active && o && I, k = a ? o.state : IV.why;
        if (!IV.recs.length || k === IV.thinkK && now - IV.thinkAt < 250) return;
        IV.thinkK = k; IV.thinkAt = now;
        var m = a ? { s: o.state, w: o.why, tg: o.target, near: o.near, life: o.life, burst: o.burst, ttd: o.ttd, sh: Math.round(I.me.shield), g: I.me.gems, e: Math.round(I.me.gen), c: IV.code, lv: (IV.levels || []).join(""), x: Math.round(I.me.x), y: Math.round(I.me.y), f: o.fire ? 1 : 0, u: o.use ? o.use.name : undefined, dm: o.doomed ? 1 : undefined, bar: I.weapons.map(function(w) { return w.code + "x" + w.ammo; }).join(" ") } : { off: IV.on ? IV.why : "pilot off" };
        var b = new TextEncoder().encode("\u0000" + JSON.stringify(m)); b[0] = 252; ivRecPut(b);
      }
      function ivRecNew() { if (window.__ycWing) return; IV.recs.push({ at: Date.now(), t0: performance.now(), buf: new Uint8Array(1 << 18), n: 0, other: {}, full: false }); if (IV.recs.length > 3) IV.recs.shift(); }
      function ivRecPut(b) {
        if (b[0] === 222 && b.length >= 4) (IV.gone = IV.gone || {})[b[2] | b[3] << 8] = Date.now();
        var R = IV.recs[IV.recs.length - 1];
        if (!R || !R.t0 || R.full || !b.length) return;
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
        if (b[0] === 150 && b[1] === (myId() & 255)) { IV.died = { wave: IV.wave, near: IV.I ? IV.I.aliens.length : 0, st: IV.active && IV.out ? IV.out.state : "", at: Date.now() }; setTimeout(ivKeep, 500); }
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
        ivKeep();
        var L = IV.recs.filter(function(R) { return R.n > 0; }), v = window.__studio && window.__studio.version;
        var sqL = SQ && SQ.log.length ? SQ.log.slice() : null; if (sqL) sqL.unshift({ at: Date.now(), n: 0, st: "saved", why: SQ.note });
        if (!L.length && !sqL) { hkToast("Nothing recorded yet: play an Invasion match first", "Invasion recorder"); return null; }
        var head = new TextEncoder().encode(JSON.stringify({ format: 1, client: v || "", half: L.length && L[L.length - 1].half || _aegisMapHalf || 0, squad: sqL || undefined, matches: L.map(function(R) { return { bytes: R.n, at: R.at, rcs: R.rcs, other: R.other, full: R.full }; }) }) + "\n");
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
        if (!W) { IV.why = "reading the game"; return null; }
        if (!ms || !ms.alive) { IV.why = "waiting to respawn"; if (IV.B) { var kept = IV.B.bigs; IV.B = InvCore.create(); IV.B.bigs = kept; } ivRespawn(now); return null; }
        var mc = duCtlById(W, mid) || W.me, sp = duSpec(mc, W.g);
        if (!sp) { IV.why = "reading your ship"; return null; }
        if (now - ms.ts > 1500) { IV.why = "no news from the server"; return null; }
        if (!IV.B) IV.B = InvCore.create();
        var H = lead(ms), q = duState(ms, sp, A.sentWord), pg = ping(), aliens = [], rocks = [], bolts = [], picks = [];
        (W.w.aliens || []).forEach(function(a) {
          if (!a || a.killed || typeof a.x !== "number") return;
          var p = ivAt(a, a[GN.vx] || 0, a[GN.vy] || 0, pg / 1000);
          aliens.push({ id: a.id, code: a.code, lv: a.level || 0, x: p.x, y: p.y, vx: a[GN.vx] || 0, vy: a[GN.vy] || 0, mvx: a[GN.vx] || 0, mvy: a[GN.vy] || 0, rad: ivAlienRad(a), r: a.r || 0, tr: a.target_r, dash: !!a.dashing, dv: a.dash_speed, sv: a.speed, inr: a[GN.inertia], hp: Math.max(1, (a.shield > 0 ? a.shield : 255) / 255 * (a.max_shield || 100)) });
        });
        // (the game drops and remakes an alien whose news was late: one that
        // was there a moment ago, and wasn't reported killed, still counts)
        var seen = {}, mem = IV.mem || {}; IV.mem = {};
        aliens.forEach(function(a) { seen[a.id] = 1; IV.mem[a.id] = { a: a, at: now }; });
        for (var mi in mem) if (!seen[mi] && now - mem[mi].at < 400 && !(IV.gone && IV.gone[mi] > mem[mi].at - 1000)) { var ma = mem[mi].a, mt = (now - mem[mi].at) * .06, mo = {}; for (var mk in ma) mo[mk] = ma[mk]; mo.x += (ma.mvx || 0) * mt; mo.y += (ma.mvy || 0) * mt; delete mo.tk; aliens.push(mo); IV.mem[mi] = mem[mi]; }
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
        IV.I = { now: now, rcs: duRcsMode(W.g), weapons: wps, grow: ms.code !== IV.ship, half: _aegisMapHalf || 1e9, me: { x: q.x, y: q.y, vx: q.vx, vy: q.vy, r: q.r, stun: q.stun, top: sp.top, inr: sp.inr, turn: sp.turn, fric: sp.fric || 1, rad: sp.rad,
            shield: ms.shield, shieldMax: sp.shieldMax, gen: gen, genMax: sp.genMax, regen: sp.regen, gems: ms.crystals || 0, gemCap: tier * tier * 20, tier: tier },
          gun: { S: S, k: A.k > 0 ? A.k : 1, cost: sp.cost }, aliens: aliens, rocks: rocks, gems: duGems(W, H), picks: picks, bolts: bolts, wave: IV.wave, left: IV.left, rocksLeft: IV.rocksLeft, far: now - IV.farAt < 6000 ? IV.far : [] };
        IV.I.mates = ivMates(now);
        var out = InvCore.tick(IV.B, IV.I);
        IV.active = true; IV.pressed = {}; IV.out = out; IV.why = out.state; IV.n++; IV.mine = sp; IV.tier = tier; IV.code = ms.code;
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
          next = InvCore.onPath(types, ms.code, IV.ship);
          // (should the match stop at tier 6, the gems go into stats)
          if (next && tier >= 6 && gems >= cap && g.mode.shipCanUpgrade && g.mode.shipCanUpgrade() === false) next = null;
        }
        IV.next = next;
        var P = upgradePanel(g, hudOf(g));
        var buy = InvCore.spend(IV.B, { next: next, gems: gems, cap: cap, tier: tier, levels: lv, wave: IV.wave, doomed: doomed, risk: IV.out && IV.out.risk });
        if (next && !(doomed && gems < cap) && !(buy && buy.stat != null)) {
          if (gems < cap || g.mode.shipCanUpgrade && g.mode.shipCanUpgrade() === false || !P) return;
          var b = P.buttons.filter(function(x) { return x && x.type && x.type.code === next && typeof x.buttonPressed === "function"; })[0];
          if (b) { b.buttonPressed(); hkToast(shipName(next), "Invasion Pilot"); IV.upAt = now + 2500; }
          return;
        }
        // (gems stand in for shield when it's gone: some always stay aboard)
        if (!doomed && !next && IV.out && IV.out.near && ms.shield < IV.mine.shieldMax * .3) return;
        var st = InvCore.nextStat(lv, tier), A2 = gameAct();
        if (buy && buy.stat != null) { st = buy.stat; if (A2 && typeof A2.snd.upgradeSpec === "function") A2.snd.upgradeSpec(st); else if (_aegisWS && _aegisWS.readyState === 1) _aegisWS.send(JSON.stringify({ name: "upgrade_spec", data: st })); return; }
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
        if (now - IV.lastT < 30 && now >= IV.lastT) return;
        IV.lastT = now;
        var out = null;
        try { out = ivTick(now); } catch (e) { IV.why = "error: " + (e && e.message || e); out = null; }
        try { ivThink(now); } catch (e) {}
        var P = window.__synPilot;
        if (!P || !P.inv) P = window.__synPilot = { inv: true, on: false, alive: false, ctl: null, aim: false, fight: null };
        IV.ctl = out ? (Math.round(out.aim * 180 / Math.PI) % 360 + 360) % 360 + (out.up ? 4096 : 0) + (out.fire ? 8192 : 0) + (out.glide && !out.up ? 16384 : 0) : null;
        P.on = P.alive = out != null; P.ctl = IV.ctl;
      };
      // ---- the squad: up to 3 wingmen in your lobby ----
      // Each is the real game in a small window on this page, joining your
      // lobby the game's own way under its own name, with the pilot flying it.
      // They share what each is after through window.__synSquad (InvCore's
      // `mates`). Unranked, in a public Invasion lobby,
      // with other players in it too (the user's wish, 2.8.5): only as many go
      // in as leave one of its 6 places free, and once in they stay. One
      // that's refused or out of lives isn't sent in again.
      var WG = window.__ycWing || null, SQ = WG ? WG.squad : window.__synSquad = { on: false, sys: null, note: "", m: {}, wings: [], log: [] };
      IV.squad = SQ;
      function sqPublish() {
        var now = Date.now(), id = myId(), ms = id != null ? _synStat[id] : null;
        if (id == null || !inGame()) return;
        var B = IV.active && IV.B || {}, I = IV.active && IV.I || null, fresh = ms && now - ms.ts < 1500;
        SQ.m[WG ? WG.n : 0] = { id: id, at: now, alive: !!(fresh && ms.alive), x: fresh ? ms.x : 0, y: fresh ? ms.y : 0, vx: fresh ? ms.vx : 0, vy: fresh ? ms.vy : 0, code: ms && ms.code,
          target: B.target != null ? B.target : null, goal: B.goal || null, away: !!B.away, full: !!(I && I.me.gems >= I.me.gemCap), slots: !!(I && I.weapons.length < I.me.tier), st: IV.active && IV.out ? IV.out.state : IV.why, hp: I ? I.me.shield / I.me.shieldMax : null };
      }
      function ivMates(now) {
        var L = [], me = WG ? WG.n : 0;
        if (SQ && (WG || SQ.on)) for (var k in SQ.m) if (+k !== me && SQ.m[k].alive && now - SQ.m[k].at < 1500) L.push(SQ.m[k]);
        return L;
      }
      if (SQ) bgEvery(function() { if (WG || SQ.on) try { sqPublish(); } catch (e) {} }, 60);
      if (WG) (function wingman() {
        // (this window: into the lobby by the menu's own Play, once)
        var W0 = SQ && SQ.wings[WG.n - 1], began = false, readyAt = 0, t0 = Date.now();
        if (!W0) return;
        function say(st, why) { if (W0.st === st && !why) return; W0.st = st; if (why) W0.why = why; SQ.say(WG.n, st, why); }
        IV.readout = false; IV.warned = true; IV.on = true;
        window.__ycWingIn = function(j) {
          if (j.name === "welcome") { if (String(j.data.systemid) !== WG.sys || !j.data.mode || j.data.mode.id !== "invasion") W0.no = true, say("refused", "the lobby is gone"); else { say("joining"); } }
          else if (j.name === "entered") { W0.in = true; say("flying"); }
          else if (j.name === "cannot_join") W0.no = true, say("refused", "the lobby is full");
          else if (j.name === "error") W0.no = true, say("refused", String(j.data).slice(0, 120));
        };
        // (the game's own error box: what it says, and whether the lobby was
        // ever asked. If not, its server list didn't have the lobby yet)
        var ev = setInterval(function() {
          var m = document.querySelector(".modal"), p = m && m.style.display === "block" && began && m.querySelector(".modalbody p");
          if (!p || W0.st === "refused") return;
          clearInterval(ev); if (W0.asked) W0.no = true; say(W0.asked ? "refused" : "notfound", String(p.textContent).slice(0, 120));
        }, 300);
        // (the game's menu, once it is all there: its own start of a match.
        // Pressing the Play button sooner would only send its form, and the
        // page would load again)
        var iv = setInterval(function() {
          if (began) return clearInterval(iv);
          if (Date.now() - t0 > 60000) { clearInterval(iv); say("refused", "the game didn't load"); return; }
          var h = ivMenu(); if (!h) return;
          if (!readyAt) { readyAt = Date.now(); return; }
          if (Date.now() - readyAt < 700) return;
          began = true; clearInterval(iv);
          var id = String((h.game_modes[0] || {}).id);
          if (id !== "join" && id !== "private") { say("notfound", "the game's menu didn't take the lobby's link (" + id + ")"); return; }
          h.selectedMode = 0; say("joining");
          try { h.startGame(); } catch (e) { say("notfound", "start: " + (e && e.message || e)); }
        }, 250);
      })();
      else (function lead() {
        var box = null, seen = 0;
        function others() {
          var now = Date.now(), mine = {}, n = 0, k; mine[myId()] = 1;
          for (k in SQ.m) mine[SQ.m[k].id] = 1;
          for (k in _aegisShips) if (!mine[k] && now - _aegisShips[k].ts < 5000) n++;
          for (k in _synStat) if (!mine[k] && !_aegisShips[k] && _synStat[k].alive && now - _synStat[k].ts < 5000) n++;
          return n;
        }
        function clear(note) {
          SQ.wings.forEach(function(w) { if (w.el) w.el.remove(); }); SQ.wings = [];
          for (var k in SQ.m) if (+k) delete SQ.m[k];
          if (box) { box.remove(); box = null; }
          if (note != null) SQ.note = note;
        }
        function drop(w) { if (w.el) w.el.remove(); w.el = null; delete SQ.m[w.n]; }
        // what the squad did, for the saved recording (no names)
        SQ.say = function(n, st, why) { SQ.log.push({ at: Date.now(), n: n, st: st, why: why || undefined }); if (SQ.log.length > 150) SQ.log.shift(); try { localStorage.setItem("STUDIO_squadlog", JSON.stringify(SQ.log)); } catch (e) {} };
        // (kept through the reload after a match)
        try { var old = JSON.parse(localStorage.getItem("STUDIO_squadlog") || "[]"); if (Array.isArray(old)) SQ.log = old; } catch (e) {}
        // the game's public server list: is this lobby on it, still open?
        // (a new one takes a moment to appear; it closes when the aliens come)
        function look() {
          var sys = SQ.sys;
          fetch("https://starblast.io/simstatus.json", { cache: "no-store" }).then(function(q) { return q.json(); }).then(function(L) {
            var y = null; L.forEach(function(v) { (v.systems || []).forEach(function(x) { if (String(x.id) === sys) y = x; }); });
            if (SQ.sys !== sys) return;
            var was = SQ.listed; SQ.listed = y ? y.open === false ? "closed" : "open" : "no"; if (y) SQ.there = +y.players || 0;
            if (was !== SQ.listed) SQ.say(0, "server list: " + SQ.listed, y ? "time " + y.time + ", players " + y.players : "");
          }, function() { if (SQ.listed == null) { SQ.listed = "no"; SQ.say(0, "server list: failed"); } });
        }
        // A lobby of your own, the way the game makes them: Play on Invasion goes
        // into an open lobby of your region (2 minutes from its start, up to 6
        // ships), and only with none open does the server make a new one. So it
        // waits until none is (4 s between looks, 8 minutes at most), then
        // presses Play. From a match, or a lobby's link, the page starts over
        // first, with what's kept in SKEY.
        var SKEY = "STUDIO_squadgo", hunt = 0;
        SQ.finding = false;
        function stopFind(msg) { clearTimeout(hunt); SQ.finding = false; if (msg) hkToast(msg, "Squad"); SQ.changed && SQ.changed(); }
        function own() {
          var h = ivMenu(), n = -1;
          if (!h) return false;
          h.game_modes.forEach(function(m, i) { if (m && m.id === "invasion") n = i; });
          if (n < 0) { stopFind("Invasion isn't on the game's menu"); return true; }
          stopFind(); h.selectedMode = n; SQ.say(0, "starting a lobby of your own");
          try { h.startGame(); } catch (e) { SQ.say(0, "start failed", String(e && e.message || e)); }
          return true;
        }
        SQ.findEmpty = function() {
          if (SQ.finding) return stopFind("Stopped waiting");
          if (!SQ.on) SQ.set(true);
          if (window.__synWelcome || location.hash.length > 1) {
            try { sessionStorage.setItem(SKEY, JSON.stringify({ at: Date.now(), pilot: !!IV.on })); } catch (e) {}
            window.onbeforeunload = null; location.href = location.origin + "/#"; location.reload(); return;
          }
          var until = Date.now() + 480000, told = false;
          SQ.finding = true; SQ.changed && SQ.changed();
          look2();
          function look2() {
            var here = null; try { here = localStorage.getItem("region") || localStorage.getItem("last_best_region"); } catch (e) {}
            fetch("https://starblast.io/simstatus.json", { cache: "no-store" }).then(function(q) { return q.json(); }).then(function(L) {
              if (!SQ.finding) return;
              if (!L.some(function(v) { return v.location === here; })) here = null;
              var open = L.some(function(v) { return (!here || v.location === here) && (v.systems || []).some(function(x) { return x.mode === "invasion" && !x.survival && x.open !== false && x.players < 6 && x.time < 120; }); });
              if (open || !own()) next(open);
            }).catch(function() { if (SQ.finding) next(); });
          }
          function next(open) {
            if (Date.now() > until) return stopFind("There was always another lobby open: try again later");
            if (open && !told) { told = true; hkToast("Someone else's lobby is open: yours starts when it closes (2 minutes at most, unless another opens)", "Squad"); }
            clearTimeout(hunt); hunt = setTimeout(function() { if (SQ.finding) look2(); }, open ? 4000 : 500);
          }
        };
        // (the squad stays on through the page starting over, in this tab)
        setTimeout(function() {
          var go = null;
          try { if (sessionStorage.getItem("STUDIO_squadon") === "1") { SQ.on = true; SQ.changed && SQ.changed(); } go = JSON.parse(sessionStorage.getItem(SKEY) || "null"); sessionStorage.removeItem(SKEY); } catch (e) {}
          if (!go || Date.now() - go.at > 60000) return;
          SQ.on = true; if (go.pilot && IV.warned) IV.on = true;
          SQ.changed && SQ.changed(); IV.changed && IV.changed();
          var t0 = Date.now(), iv = setInterval(function() {
            if (Date.now() - t0 > 45000 || window.__synWelcome) return clearInterval(iv);
            if (!ivMenu()) return;
            clearInterval(iv); setTimeout(SQ.findEmpty, 700);
          }, 250);
        }, 0);
        // the server your own game is on: ip:port
        function server() { var m = /^wss?:\/\/([\w.-]+?)(?:\.starblast\.io)?:(\d+)/.exec(String((window.__synWelcome || {}).url || "")); return m ? (/^\d+-\d+-\d+-\d+$/.test(m[1]) ? m[1].replace(/-/g, ".") : m[1]) + ":" + m[2] : null; }
        function spawn(n, straight) {
          var w = { n: n, straight: straight, asked: false, st: "loading", why: "", el: null, loads: 0, at: Date.now() }, d = document.createElement("div"), f = document.createElement("iframe");
          SQ.wings[n - 1] = w;
          d.className = "yc-wing"; d.innerHTML = '<div class="h"><b>WING ' + n + '</b><span></span></div>';
          f.name = "yc-wing:" + n + ":" + SQ.sys + ":" + "yiling"; f.setAttribute("tabindex", "-1"); f.setAttribute("aria-hidden", "true");
          // (loading again once it was in the match is the game going back to its
          // menu: out of lives. Before that it's only the page starting over)
          f.onload = function() {
            w.loads++;
            if (w.in) { w.st = "out"; w.why = "out of lives"; SQ.say(n, "out", w.why); drop(w); }
            else if (w.loads > 1) { SQ.say(n, "its page loaded again", "load " + w.loads); if (w.loads > 4) { w.st = "refused"; w.why = "its page keeps reloading"; } }
          };
          // (by the game's own links: a lobby by its number, or by its number and
          // server when the list doesn't have it)
          f.src = location.origin + "/#" + SQ.sys + (straight ? "@" + server() : ""); SQ.say(n, "sent in", straight ? "straight to the server" : "by the lobby's number");
          d.appendChild(f); box.appendChild(d); w.el = d;
        }
        SQ.set = function(on) {
          SQ.on = !!on; seen = 0;
          try { sessionStorage.setItem("STUDIO_squadon", on ? "1" : "0"); } catch (e) {}
          if (!on) clear("");
          SQ.changed && SQ.changed();
          hkToast(on ? "On: 3 wingmen join once you're in an Invasion lobby" : "Off: the wingmen have left", "Squad");
        };
        bgEvery(function() {
          if (!SQ.on) return;
          var w = window.__synWelcome, sys = w && w.data && w.data.systemid, now = Date.now(), g = getGS();
          if (!inGame() || !ivMode() || sys == null || myId() == null) { if (SQ.wings.length) clear(); SQ.sys = null; SQ.note = "they join once you're in an Invasion match"; return; }
          if (g && g.private_address != null) { SQ.note = "public Invasion lobbies only"; return; }
          if (IV.keyed) { if (SQ.wings.length) clear(); SQ.note = "this run counts for the rankings: rejoin with the pilot on"; return; }
          if (SQ.sys !== String(sys)) { clear(); SQ.sys = String(sys); SQ.done = SQ.shut = false; SQ.want = 3; SQ.there = 0; SQ.at = now; SQ.lookAt = 0; SQ.listed = null; SQ.note = "checking the lobby"; SQ.say(0, "in a lobby", "wave " + IV.wave); }
          var coming = SQ.wings.some(function(x) { return x.el && (x.st === "loading" || x.st === "joining" || x.st === "flying" && !SQ.m[x.n]); });
          var shut = SQ.listed === "closed" || IV.wave > 0 && IV.left > 0;
          if (!SQ.done && SQ.wings.length < 3 && !shut && SQ.listed !== "open" && now - SQ.lookAt > 1500) { SQ.lookAt = now; look(); }
          // (the game's list didn't have it: once more, straight to the server)
          SQ.wings.forEach(function(x) { if (x.el && x.st === "notfound") { x.el.remove(); if (!x.straight && server() && !shut) spawn(x.n, true); else { x.el = null; x.st = "refused"; } } });
          SQ.wings.forEach(function(x) { if (x.el && x.st === "loading" && now - x.at > 75000) { x.st = "refused"; x.why = "the client didn't start in its window (is Tampermonkey allowed in frames?)"; } if (x.el && x.st === "refused") { drop(x); if (x.no) SQ.done = true; } });
          if (!SQ.done && shut && SQ.wings.length < 3) { SQ.done = true; SQ.shut = true; SQ.say(0, "too late", "wave " + IV.wave + ", list " + SQ.listed); if (!SQ.wings.length) hkToast("This lobby has closed. Turn Squad on first, then join a new one", "Squad"); }
          if (!SQ.done && now - SQ.at > 1800 && (SQ.listed === "open" || SQ.listed === "no" && now - SQ.at > 12000 && server()) && SQ.wings.length < 3) {
            // (how many go in: 5 ships in all, so a place is left for a player)
            if (!SQ.wings.length) { var there = Math.max(others(), (SQ.there || 1) - 1); SQ.want = Math.max(0, Math.min(3, 4 - there)); SQ.say(0, there + " other players here", SQ.want + " wingmen go in"); }
            if (SQ.wings.length >= SQ.want) { SQ.done = true; if (!SQ.want) SQ.note = "this lobby is nearly full: the last place is left for a player"; return; }
            if (!box) { sqStyle(); box = document.createElement("div"); box.id = "yc-squad"; document.body.appendChild(box); }
            spawn(SQ.wings.length + 1, SQ.listed !== "open");
          }
          var up = SQ.wings.filter(function(x) { return x.el; }).length, bad = SQ.wings.filter(function(x) { return !x.el && x.why; })[0];
          if (SQ.shut && !SQ.wings.length) SQ.note = "this lobby has closed (it does when the aliens come): leave Squad on and join a new one";
          if (SQ.wings.length) SQ.note = up + " of " + SQ.want + " with you" + (SQ.want < 3 ? " (one place left for a player)" : "") + (bad ? " · wing " + bad.n + ": " + bad.why : "");
          // (your own ship out of lives: theirs fly on for as long as this page is open)
          if (up && g && g.gameover) SQ.note += " · they fly on until you leave this page";
          SQ.wings.forEach(function(x) {
            if (!x.el) return;
            var m = SQ.m[x.n], t = x.st !== "flying" ? x.st : m ? (m.alive ? (m.code ? shipName(m.code) + " · " : "") + String(m.st).toLowerCase() : "respawning") : "ready";
            x.el.querySelector("span").textContent = t;
          });
        }, 500);
        function sqStyle() {
          if (document.getElementById("yc-squad-css")) return;
          var s = document.createElement("style"); s.id = "yc-squad-css";
          s.textContent = "#yc-squad{position:fixed;left:50%;top:6px;transform:translateX(-50%);display:flex;gap:6px;z-index:60;pointer-events:none}#yc-squad .yc-wing{width:176px;height:115px;overflow:hidden;background:#000;border:1px solid rgba(90,255,150,.45);position:relative}#yc-squad .h{height:16px;line-height:16px;padding:0 6px;font:10px/16px monospace;color:#7dffb0;background:#04140b;display:flex;justify-content:space-between;white-space:nowrap}#yc-squad .h span{opacity:.8;overflow:hidden;text-overflow:ellipsis;margin-left:6px}#yc-squad iframe{width:528px;height:297px;border:0;transform:scale(.3334);transform-origin:0 0;pointer-events:none}";
          document.head.appendChild(s);
        }
      })();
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
      IV.setShip = function(c) { IV.ship = +c || 704; ivSave(); };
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
          if (IV.died && now - IV.died.at < 9e5) h += row("DIED", "wave " + IV.died.wave + ", " + IV.died.near + " aliens in sight" + (IV.died.st ? ", while " + IV.died.st.toLowerCase() : ""));
          h += row("SHIP", IV.mine.name + (IV.next ? " → " + shipName(IV.next) : IV.levels ? " · stats " + IV.levels.join("") : ""));
        }
        ivRo.firstChild.innerHTML = h;
      }
      (function ivLoop() { requestAnimationFrame(ivLoop); ivReadout(Date.now()); })();
      function pilotFight() { var P = window.__synPilot; A.forceLock = P && P.on && P.alive && P.aim && P.fight != null ? P.fight : null; }
      // Called by the socket hook with every control message the game sends.
      window.__synAimRewrite = function(d, ws) {
        var n = +d;
        if (!(n >= 0) || n !== Math.floor(n) || n >= 262144) return d;
        A.ws = ws; A.numeric = typeof d === "number";
        A.flags = n - n % 4096; A.userDeg = n % 4096 % 360; A.userFire = (A.flags & 8192) !== 0;
        pilotFight();
        update();
        var w = finalWord();
        if (w == null) { A.sentWord = null; return d; }
        A.sentWord = w; A.sentAt = performance.now();
        return A.numeric ? w : String(w);
      };
      function keyMatch(e) {
        var kb = window.__aegisGetKeybinds && window.__aegisGetKeybinds(), b = kb && kb.aimassist;
        if (!b || !b.on || !b.key) return false;
        return b.key.length === 1 ? e.key && e.key.toLowerCase() === b.key.toLowerCase() : e.key === b.key;
      }
      document.addEventListener("keydown", function(e) {
        if (e.repeat || !inGame() || e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
        if (keyMatch(e)) { A.keyHeld = true; A.snap = true; }
      }, true);
      document.addEventListener("keyup", function(e) { if (keyMatch(e)) A.keyHeld = false; }, true);
      window.addEventListener("blur", function() { A.keyHeld = false; });
      // Between the game's own messages (it only sends on change) keep the
      // heading on the moving solution and the trigger where it should be
      // (at most ~40 times a second, and at least every 0.4 s); hand the
      // controls back when done.
      function pump(ev) {
        // (switched off in the \ panel: the controls go back to the game's own)
        if (!ctlOn()) {
          if (A.sentWord != null) { var uw0 = A.flags != null && A.userDeg != null ? userWord() : statusWord(); if (uw0 != null) rawSend(uw0); }
          A.sentWord = null; A.flags = null; A.userDeg = null; A.keyHeld = false; A.lock = null; A.engaged = false; DG.plan = null; KB.plan = null;
          return;
        }
        if (DU.on) DU.frame(Date.now());
        if (IV.on) IV.frame(Date.now());
        var duel = duelWord() != null && pilotWord() == null || IV.on;
        var dodgeOn = C.dodge && (DG.plan || DG.inc.length || inGame()) || C.kb && (KB.plan || inGame());
        if (A.flags == null && !pilotWord() && !duel && !dodgeOn && A.sentWord == null) return;
        if (!inGame()) { A.keyHeld = false; A.lock = null; }
        pilotFight();
        if (A.flags != null) update();
        if (duel) { var nT = Date.now(); DG.inc = DG.inc.filter(function(L) { return nT - L.t0 < L.life + 60; }); DG.plan = null; KB.plan = null; }
        else {
          try { dodgeTick(ev); } catch (e) { DG.plan = null; }
          if (!DG.plan) { try { kbTick(); } catch (e) { KB.plan = null; } } else KB.plan = null;
        }
        var w = finalWord(), t = performance.now();
        if (w == null) {
          if (A.sentWord != null) { var uw = A.flags != null && A.userDeg != null ? userWord() : statusWord(); if (uw != null) rawSend(uw); }
          A.sentWord = null;
          return;
        }
        if (w !== A.sentWord && (ev || t - A.sentAt > 24) || t - A.sentAt > 400) {
          A.sentWord = w; A.sentAt = t;
          rawSend(w);
        }
      }
      A.pump = pump;
      setInterval(function() { pump(false); }, 16);
      window.__ycBg.jobs.push({ f: function() { pump(false); }, ms: 16, at: 0 });

      // ---- the game's own controls ----
      // The game keeps the ship's input (angle, up, glide, strafe...) on an
      // object of its own and predicts our ship from it: the autopilot writes
      // its word there so what you see matches what the server gets.
      var GI = { owner: null, key: null, tried: 0 };
      function gameInput() {
        var o = GI.owner, v = o && o[GI.key];
        if (v && "strafe_left" in v && "release_crystal" in v) return v;
        if (Date.now() - GI.tried < 2000) return null;
        GI.tried = Date.now(); GI.owner = null;
        var root = getGS();
        if (!root) return null;
        var seen = new Set(), q = [[root, 0]], n = 0;
        while (q.length && n < 20000) {
          var it = q.shift(), obj = it[0];
          for (var key in obj) {
            if (++n > 20000) break;
            var x;
            try { x = obj[key]; } catch (e) { continue; }
            if (!x || typeof x !== "object" || seen.has(x)) continue;
            seen.add(x);
            if (x.nodeType || x.isObject3D || ArrayBuffer.isView(x) || Array.isArray(x) && x.length > 64) continue;
            // the ship's controller (it sends the word): its input object, not
            // the status object that carries the same names from the server
            if ("previous_shoot" in x && "send" in x) {
              for (var k2 in x) {
                var v2;
                try { v2 = x[k2]; } catch (e) { continue; }
                if (k2 !== "status" && v2 && typeof v2 === "object" && "strafe_left" in v2 && "release_crystal" in v2 && "angle" in v2) { GI.owner = x; GI.key = k2; return v2; }
              }
            }
            if (it[1] < 5) q.push([x, it[1] + 1]);
          }
        }
        return null;
      }
      function writeInput(w) {
        var inp = gameInput();
        if (!inp) return;
        var ch = false;
        function put(k, v) { if (inp[k] !== v) { inp[k] = v; ch = true; } }
        if (w == null) { put("up", false); put("glide", false); put("strafe_left", false); put("strafe_right", false); }
        else { put("angle", w % 4096 % 360); put("up", (w & 4096) !== 0); put("glide", (w & 16384) !== 0); put("strafe_left", (w & 32768) !== 0); put("strafe_right", (w & 65536) !== 0); }
        if (ch && GI.owner) GI.owner.send = true;
      }
      // The game's mouse: where the real one is, and (Q held) a dragged one
      // that glides onto the target and rides on the shot.
      var drag = { on: false, x: innerWidth / 2, y: innerHeight / 2, real: { x: innerWidth / 2, y: innerHeight / 2 }, t: 0, el: null };
      A.drag = drag;
      A.gameInput = gameInput;
      window.addEventListener("mousemove", function(e) {
        if (!e.isTrusted) return;
        drag.real.x = e.clientX; drag.real.y = e.clientY;
        // while dragging (or the autopilot flies, or a dodge has the ship)
        // your own mouse does not reach the game
        if (drag.on || pilotWord() != null || duelWord() != null || DG.plan) e.stopImmediatePropagation();
      }, true);
      function gameEl() {
        if (drag.el && drag.el.isConnected) return drag.el;
        var best = null, ba = 0;
        document.querySelectorAll("canvas").forEach(function(c) {
          if (c.__syn || getComputedStyle(c).pointerEvents === "none") return;
          var r = c.getBoundingClientRect(), ar = r.width * r.height;
          if (ar > ba) { ba = ar; best = c; }
        });
        return drag.el = best;
      }
      function moveGameMouse(x, y) {
        var el = gameEl();
        if (el) el.dispatchEvent(new MouseEvent("mousemove", { clientX: x, clientY: y, bubbles: true, cancelable: true, view: window }));
      }
      var pilotWas = false, dodgeHeld = null, duelWas = false;
      // How fast the game is really running here: frames a second (the game
      // draws and sends from its frames) and control words a second. In a
      // recorded duel the pilot's words went out on a 100 ms beat for the
      // whole game (10 a second, normally ~30), its hits fell to 58% (86-88%
      // in other duels) and the enemy landed 87%: the browser was running
      // that window slowly (efficiency mode, a covered or minimised window).
      // Shown in the Duel Pilot readout, and in recordings ("perf" lines).
      var PF = { n: 0, at: 0, fps: 60 };
      window.__synPace = function() { return { fps: PF.fps, wps: window.__synCtlRate ? window.__synCtlRate() : null, ping: Math.round(ping()) }; };
      (function inputs() {
        requestAnimationFrame(inputs);
        PF.n++; var pfNow = performance.now(); if (pfNow - PF.at >= 1000) { PF.fps = Math.round(PF.n * 1000 / (pfNow - PF.at || 1000)); PF.n = 0; PF.at = pfNow; }
        var now = performance.now(), dt = Math.min(.1, (now - (drag.t || now)) / 1000);
        drag.t = now;
        // autopilot: its word into the game's own input
        var pw = pilotWord(), dwv = pw == null ? duelWord() : null;
        if (pw != null) { writeInput(finalWord()); pilotWas = true; }
        else if (pilotWas) { writeInput(null); pilotWas = false; }
        // (the Duel Pilot's word carries the game's own RCS state, so writing
        // it leaves RCS as it is; handing back clears thrust and strafe only)
        else if (dwv != null) { writeInput(finalWord()); duelWas = true; }
        else if (duelWas) {
          duelWas = false;
          var giD = gameInput();
          if (giD) { var chD = false; [ "up", "strafe_left", "strafe_right" ].forEach(function(k) { if (giD[k]) { giD[k] = false; chD = true; } }); if (chD && GI.owner) GI.owner.send = true; }
        }
        // Dodge Assist takes the ship the way the autopilot does: its word
        // goes into the game's own controls (the ship on your screen moves
        // with it) and your keys and mouse are set aside until the bolt has
        // passed; then what you had is put back
        else if (DG.plan || KB.plan) {
          if (!dodgeHeld) { var gi = gameInput(); dodgeHeld = gi ? { angle: gi.angle, up: gi.up, glide: gi.glide, strafe_left: gi.strafe_left, strafe_right: gi.strafe_right } : {}; }
          writeInput(finalWord());
        } else if (dodgeHeld) {
          var gi2 = gameInput();
          if (gi2) { var ch2 = false; for (var kk in dodgeHeld) if (gi2[kk] !== dodgeHeld[kk]) { gi2[kk] = dodgeHeld[kk]; ch2 = true; } if (ch2 && GI.owner) GI.owner.send = true; }
          dodgeHeld = null;
        }
        // Q drag
        var L = A.lastSolve, want = C.drag && C.qsnap && A.keyHeld && C.act !== "fire" && A.engaged && L && pw == null && dwv == null && inGame();
        if (want) {
          var cam = getActiveCamera(), gs = getGS(), me = own();
          var op = cam && me && worldToScreenPx(cam, me.x, me.y, gs), ip = cam && worldToScreenPx(cam, L.ix, L.iy, gs);
          // (3D mode: the game aims from the middle of its top-down view)
          if (op && window.__synCam3DOn && window.__synCam3DOn()) { var xf3 = getScreenXform(gs); op = xf3 ? { x: xf3.left + xf3.width / 2, y: xf3.top + xf3.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 }; }
          if (op && ip) {
            var R = Math.max(70, Math.hypot(ip.x - op.x, ip.y - op.y)), a = L.deg * Math.PI / 180;
            var gx = op.x + Math.cos(a) * R, gy = op.y - Math.sin(a) * R;
            if (!drag.on) { drag.on = true; drag.x = drag.real.x; drag.y = drag.real.y; }
            var f = 1 - Math.exp(-dt / .05);
            drag.x += (gx - drag.x) * f; drag.y += (gy - drag.y) * f;
            moveGameMouse(drag.x, drag.y);
          }
        } else if (drag.on) {
          drag.on = false;
          moveGameMouse(drag.real.x, drag.real.y);
        }
      })();

      // ---- the lock marker, in the Syndicate look ----
      var cv = document.createElement("canvas");
      cv.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:999989;display:none";
      cv.__syn = true;
      document.body.appendChild(cv);
      var ctx = cv.getContext("2d"), dpr = 1;
      function resize() { dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; }
      resize();
      addEventListener("resize", resize);
      var LIL = "198,193,255", HOT = "255,132,168", MONO = "'JetBrains Mono',monospace";
      function brackets(x, y, r, len, col, w) {
        ctx.strokeStyle = col; ctx.lineWidth = w || 1.6;
        for (var i = 0; i < 4; i++) {
          var sx = i & 1 ? 1 : -1, sy = i & 2 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(x + sx * r, y + sy * (r - len));
          ctx.lineTo(x + sx * r, y + sy * r);
          ctx.lineTo(x + sx * (r - len), y + sy * r);
          ctx.stroke();
        }
      }
      function diamond(x, y, r, fill, stroke) {
        ctx.beginPath();
        ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.2; ctx.stroke(); }
      }
      // a bevelled tag (the client's clipped-corner plates)
      function plate(x, y, w, h) {
        var b = 6;
        ctx.beginPath();
        ctx.moveTo(x + b, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - b); ctx.lineTo(x + w - b, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + b); ctx.closePath();
        ctx.fillStyle = "rgba(12,15,15,.78)"; ctx.fill();
        ctx.strokeStyle = "rgba(" + LIL + ",.35)"; ctx.lineWidth = 1; ctx.stroke();
      }
      function scr(cam, gs, x, y) { return worldToScreenPx(cam, x, y, gs); }
      (function loop() {
        requestAnimationFrame(loop);
        var now = Date.now(), show = C.marker && inGame() && (A.lock != null || A.cand != null) && (active() || now < A.graceUntil || A.forced);
        if (!show) { if (cv.style.display !== "none") cv.style.display = "none"; return; }
        var gs = getGS(), cam = getActiveCamera();
        if (!cam) return;
        cv.style.display = "block";
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, innerWidth, innerHeight);
        var tms = performance.now(), live = active();
        ctx.save();
        ctx.lineCap = "square";
        // acquiring: brackets close in as the confirm time runs, with a ring
        if (A.cand != null && _synStat[A.cand]) {
          var cs = _synStat[A.cand], cp = scr(cam, gs, cs.x, cs.y);
          if (cp) {
            var pr = C.confirm > 0 ? Math.min(1, (now - A.candSince) / C.confirm) : 1, rr = 30 - 10 * pr, ring = rr * 1.42 + 6;
            brackets(cp.x, cp.y, rr, 7, "rgba(" + LIL + "," + (.35 + .5 * pr) + ")", 1.3);
            ctx.strokeStyle = "rgba(" + LIL + ",.14)"; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(cp.x, cp.y, ring, 0, Math.PI * 2); ctx.stroke();
            ctx.strokeStyle = "rgba(" + LIL + ",.9)";
            ctx.beginPath(); ctx.arc(cp.x, cp.y, ring, -Math.PI / 2, -Math.PI / 2 + pr * Math.PI * 2); ctx.stroke();
            ctx.font = "700 8px " + MONO; ctx.fillStyle = "rgba(" + LIL + ",.8)"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
            ctx.fillText("LOCKING " + Math.round(pr * 100) + "%", cp.x, cp.y + ring + 10);
            ctx.textAlign = "left";
          }
        }
        var Ls = A.lock != null ? _synStat[A.lock] : null, sol = A.lastSolve;
        if (Ls) {
          var lp = scr(cam, gs, Ls.x, Ls.y);
          if (lp) {
            var firing = live && A.fire, onT = sol && sol.hit && sol.aligned, col = firing ? "255,255,255" : onT ? HOT : LIL;
            var rk = 20 + Math.sin(tms / 260) * 1.2;
            ctx.shadowColor = "rgba(" + col + ",.8)"; ctx.shadowBlur = firing ? 14 : 6;
            brackets(lp.x, lp.y, rk, 8, "rgba(" + col + ",.95)", 2);
            ctx.shadowBlur = 0;
            // ticks on the axes, slowly turning
            ctx.strokeStyle = "rgba(" + col + ",.45)"; ctx.lineWidth = 1;
            for (var q = 0; q < 4; q++) {
              var a = q * Math.PI / 2 + tms / 1400;
              ctx.beginPath(); ctx.moveTo(lp.x + Math.cos(a) * (rk + 5), lp.y + Math.sin(a) * (rk + 5)); ctx.lineTo(lp.x + Math.cos(a) * (rk + 10), lp.y + Math.sin(a) * (rk + 10)); ctx.stroke();
            }
            diamond(lp.x, lp.y, 2.2, "rgba(" + col + ",.9)");
            // the tag: state, name, range, and the charge for the big shot
            var nm = String(_aegisNames[A.lock] || "#" + A.lock).replace(/^\s+|\s+$/g, "").slice(0, 16).toUpperCase();
            var me = own(), dist = me ? Math.round(Math.hypot(wrap(Ls.x - me.x), wrap(Ls.y - me.y))) : 0;
            var state = !sol ? "LOCKED" : sol.target !== A.lock ? "OUT OF REACH · SWITCHED" : !sol.hit ? "OUT OF REACH" : firing ? "FIRING" : onT ? "ON TARGET" : "TRACKING";
            var tx = lp.x + rk + 14, ty = lp.y - rk - 6, nd = need(), en = energyAt(), big = C.autofire === "big" && nd > 0;
            ctx.font = "700 9px " + MONO;
            var w = Math.max(ctx.measureText(state).width, ctx.measureText(nm + "  " + dist).width + 4) + 22, h = big ? 44 : 34;
            if (tx + w > innerWidth - 8) tx = lp.x - rk - 14 - w;
            plate(tx, ty, w, h);
            ctx.fillStyle = "rgba(" + col + ",1)"; ctx.fillRect(tx + 7, ty + 9, 3, 3);
            ctx.fillStyle = "rgba(" + col + ",.95)"; ctx.textBaseline = "middle";
            ctx.fillText(state, tx + 15, ty + 11);
            ctx.font = "600 10px " + MONO; ctx.fillStyle = "#e2e2e2";
            ctx.fillText(nm, tx + 8, ty + 24);
            ctx.fillStyle = "rgba(" + LIL + ",.6)"; ctx.textAlign = "right";
            ctx.fillText(String(dist), tx + w - 7, ty + 24); ctx.textAlign = "left";
            if (big) {
              var f = en == null ? 0 : Math.max(0, Math.min(1, en / nd)), bw = w - 16;
              ctx.fillStyle = "rgba(" + LIL + ",.15)"; ctx.fillRect(tx + 8, ty + 34, bw, 3);
              ctx.fillStyle = f >= 1 ? "rgba(" + HOT + ",1)" : "rgba(" + LIL + ",.85)"; ctx.fillRect(tx + 8, ty + 34, bw * f, 3);
            }
            // leader line from the tag to the brackets
            ctx.strokeStyle = "rgba(" + LIL + ",.3)"; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(tx < lp.x ? tx + w : tx, ty + h / 2); ctx.lineTo(lp.x + (tx < lp.x ? -rk : rk), lp.y - rk + 4); ctx.stroke();
          }
        }
        // where the shot meets its ship (the lock, or the one shot meanwhile)
        if (sol) {
          var ss = _synStat[sol.target], sp = ss && scr(cam, gs, ss.x, ss.y), ip = scr(cam, gs, sol.ix, sol.iy);
          if (sol.target !== A.lock && sp) brackets(sp.x, sp.y, 13, 5, "rgba(" + HOT + ",.9)", 1.5);
          if (sp && ip) {
            var c2 = sol.hit ? HOT : LIL;
            ctx.setLineDash([2, 4]); ctx.strokeStyle = "rgba(" + c2 + ",.55)"; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(ip.x, ip.y); ctx.stroke(); ctx.setLineDash([]);
            diamond(ip.x, ip.y, 4.5, sol.hit ? "rgba(" + c2 + ",.25)" : null, "rgba(" + c2 + ",.95)");
            diamond(ip.x, ip.y, 1.4, "rgba(255,255,255,.9)");
          }
        }
        ctx.restore();
      })();
    })();
    (function radarZoomFeature() {
      var NATIVE = null, TARGET = 1;
      window.__AEGIS_RADAR_UNIFORM__ = {
        value: 4
      };
      // (2.6.2: the game now makes its radar as the page loads, before a
      // 100 ms check came round: the patch goes in the moment THREE is set,
      // through a setter on window.THREE chained to any already there)
      var patchedShader = false;
      // the radar dots' shader with its zoom as a value we set (null: not that shader)
      function zoomed(vs) {
        var sm = vs.match(/(\w+)\.xy\s*\*=\s*([\d.]+)\s*;/), V = sm && sm[1];
        if (!sm || vs.indexOf("clamp(" + V + ".xy") < 0) return null;
        return "uniform float uRadarZoom;\n" + vs.replace(new RegExp(V + "\\.xy\\s*\\*=\\s*[\\d.]+\\s*;"), V + ".xy *= uRadarZoom;").replace(new RegExp("clamp\\(" + V + "\\.xy,-\\.?\\d*\\.?\\d+,\\.?\\d*\\.?\\d+\\)"), "clamp(" + V + ".xy,-.999,.999)");
      }
      // (2.8.9: the client in too late, the game has its radar already, made
      // without the patch: the background went to the full map and the dots
      // didn't. So the radar in use is looked at too, and mended in place)
      function mend(g) {
        var h = g.display && g.display.screen && g.display.screen[GN.hud], rd = h && h[GN.radar], m = rd && rd[GN.dots] && rd[GN.dots].material;
        if (!m || !m.vertexShader || m.uniforms && m.uniforms.uRadarZoom) return;
        var z = zoomed(m.vertexShader);
        if (!z) return;
        m.uniforms.uRadarZoom = window.__AEGIS_RADAR_UNIFORM__; m.vertexShader = z; m.needsUpdate = true;
      }
      function patchShader() {
        if (patchedShader || !window.THREE || !window.THREE.ShaderMaterial) return false;
        if (window.THREE.ShaderMaterial.__aegisRadarZoom) { patchedShader = true; return true; }
        var Orig = window.THREE.ShaderMaterial;
        function Patched(params) {
          try {
            if (params && params.vertexShader) {
              var z = zoomed(params.vertexShader);
              if (z) {
                params.vertexShader = z;
                params.uniforms = params.uniforms || {};
                params.uniforms.uRadarZoom = window.__AEGIS_RADAR_UNIFORM__;
              }
            }
          } catch (e) {}
          return new Orig(params);
        }
        Patched.prototype = Orig.prototype;
        Object.setPrototypeOf(Patched, Orig);
        Patched.__aegisRadarZoom = true;
        window.THREE.ShaderMaterial = Patched;
        patchedShader = true;
        return true;
      }
      if (!patchShader()) {
        try {
          var td = Object.getOwnPropertyDescriptor(window, "THREE"), tv = td && "value" in td ? td.value : undefined;
          if (!td || td.configurable) Object.defineProperty(window, "THREE", { configurable: true, enumerable: true,
            get: function() { return td && td.get ? td.get.call(window) : tv; },
            set: function(v) { if (td && td.set) td.set.call(window, v); else tv = v; try { patchShader(); } catch (e) {} } });
        } catch (e) {}
        var iv = setInterval(function() { if (patchShader()) clearInterval(iv); }, 100);
      }
      function findRadarBackground(g) {
        try {
          var scr = g.display && g.display.screen;
          if (!scr) return null;
          var hud = scr[GN.hud] && typeof scr[GN.hud].showWeaponStore === "function" ? scr[GN.hud] : null;
          if (!hud) for (var k in scr) {
            try {
              var v = scr[k];
              if (v && typeof v.showWeaponStore === "function") {
                hud = v;
                break;
              }
            } catch (e) {}
          }
          return hud && hud[GN.radar] && hud[GN.radar].background;
        } catch (e) {
          return null;
        }
      }
      var _lastAppliedZoom = null;
      setInterval(function() {
        if (!inGame()) return;
        try {
          var g = getGS();
          if (!g || !g.mode) return;
          if (NATIVE === null) NATIVE = g.mode.radar_zoom || 4;
          var eff = featOn("radarzoom") ? TARGET : NATIVE;
          window.__AEGIS_RADAR_UNIFORM__.value = eff;
          g.mode.radar_zoom = eff;
          mend(g);
          if (eff !== _lastAppliedZoom) {
            var bg = findRadarBackground(g);
            if (bg && bg.texture) {
              bg.texture.repeat.set(1 / eff, 1 / eff);
              _lastAppliedZoom = eff;
            }
          }
        } catch (e) {}
      }, 500);
    })();
    (function fullMapRadarNames() {
      // Names on the radar, each with its tier (Radar Tier Tags), over the
      // game's own dots, or (Radar Ship Icons) each ship drawn as its own
      // silhouette (the game's ship icon, coloured ally / enemy / neutral)
      // in place of its dot. The icons cost the most (an extra masked,
      // shadowed element per ship moved every frame), so they are off by default.
      // (survival switches the radar to message 201 once it starts; both are read)
      var wrap = null, pool = {}, ipool = {}, iconUrls = {};
      function iconUrl(code) {
        if (!code) return null;
        if (iconUrls[code] !== undefined) return iconUrls[code];
        var url = null;
        try { var cv = window[GN.Ship] && window[GN.Ship].getShipIcon && window[GN.Ship].getShipIcon(code); url = cv && cv.toDataURL ? cv.toDataURL() : null; } catch (e) {}
        if (url) iconUrls[code] = url;
        return url;
      }
      function ensureWrap() {
        if (wrap) return wrap;
        wrap = document.createElement("div");
        wrap.id = "aegis-fmr-labels";
        wrap.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483000;";
        document.body.appendChild(wrap);
        return wrap;
      }
      function findRadarPanel(g) {
        try {
          var scr = g.display && g.display.screen;
          if (!scr) return null;
          var hud = scr[GN.hud] && typeof scr[GN.hud].showWeaponStore === "function" ? scr[GN.hud] : null;
          if (!hud) for (var k in scr) {
            try {
              var v = scr[k];
              if (v && typeof v.showWeaponStore === "function") {
                hud = v;
                break;
              }
            } catch (e) {}
          }
          return hud && hud[GN.radar];
        } catch (e) {
          return null;
        }
      }
      var _diagLogged = false;
      function getCanvasXform(g) {
        var canvas = document.querySelector("#canvaswrapper canvas");
        if (!canvas) return null;
        var dw = g.display && g.display.width, dh = g.display && g.display.height;
        if (!(dw > 0) || !(dh > 0)) return null;
        var rect = canvas.getBoundingClientRect();
        if (!(rect.width > 0) || !(rect.height > 0)) return null;
        return {
          left: rect.left,
          top: rect.top,
          sx: rect.width / dw,
          sy: rect.height / dh
        };
      }
      // The game's own ship dots are blanked (stations and your own marker
      // stay) and each ship is drawn instead as its icon, pointing the way it
      // travels, gliding smoothly to each new radar position the way the
      // game's dots do, its name above it.
      function hookDots(panel) {
        var R = panel && (panel[GN.dots] || null);
        if (!R) for (var k in panel) { var v = panel[k]; if (v && v[GN.shown] && v.type && typeof v[GN.update] === "function") { R = v; break; } }
        if (!R || R.__synDots) return;
        var orig = R[GN.update];
        R[GN.update] = function() {
          var out = orig.apply(this, arguments);
          try {
            if (featOn("radarzoom") && featOn("radarnames") && featOn("radaricons") && this.type && this[GN.shown]) {
              var n = this.max_pindex || this.size;
              for (var g = 1; g < n; g++) { var ty = this.type[g]; if (ty >= 1 && ty <= 3) this[GN.shown][g] = 0; }
              var at = this.geometry && this.geometry.getAttribute(GN.shown); if (at) at.needsUpdate = true;
            }
          } catch (e) {}
          return out;
        };
        R.__synDots = true;
      }
      var C = { t: 0, ok: false }, disp = {}, lastFrame = 0;
      function hideAll() {
        for (var k in pool) if (pool[k].style.display !== "none") pool[k].style.display = "none";
        for (var k2 in ipool) if (ipool[k2].style.display !== "none") ipool[k2].style.display = "none";
      }
      function angLerp(a, b, k) { var d = ((b - a) % 360 + 540) % 360 - 180; return a + d * k; }
      // Where the game draws each ship's dot right now, read from the radar's
      // own buffers: the game keeps each player's last radar position by id
      // (posmap) and moves its dot from the old position to the new one over
      // 60 ticks in the shader; the same sum here puts a name exactly on its
      // dot every frame (no catching up, no drift). Null when the buffers are
      // not as expected; the names then follow our own copy of the positions.
      var TIER_COL = [ "", "#c9d1d9", "#7ee787", "#56d4f5", "#7aa2ff", "#c08bff", "#ffa94d", "#ff5d73" ];
      function dotContacts(g, panel, zoom) {
        var P = panel && panel[GN.dots], U = P && P.material && P.material.uniforms, me = U && U.mypos && U.mypos.value, tu = U && U[GN.clock];
        if (!P || !P.posmap || !(P.iteration >= 0) || !me || !tu || !(isFinite(me.x) && isFinite(me.y) && isFinite(tu.value))) return null;
        var V = P.vertices, O = P.oldpos, T = P.type, TM = P.time, Z = P[GN.shown];
        if (!V || !O || !T || !TM || !Z) return null;
        var n = Math.min(512, T.length, TM.length, Z.length, V.length / 3, O.length / 2), byPos = {}, i, k;
        for (i = 1; i < n; i++) {
          var ty = T[i];
          if (!(ty === 1 || ty === 2 || ty === 3 || ty === 12) || V[i * 3 + 2] !== 0 || !(Z[i] > 0 || featOn("radaricons"))) continue;
          k = V[i * 3] + "," + V[i * 3 + 1];
          byPos[k] = byPos[k] === undefined ? i : -1;
        }
        var it = P.iteration - (g.mode && typeof g.mode.updateRadar === "function" ? 0 : 1), cnt = {}, id, r;
        for (id = 0; id < 256; id++) { r = P.posmap[id]; if (r && r.iteration === it) { k = r.x + "," + r.y; cnt[k] = (cnt[k] || 0) + 1; } }
        var out = [], sc = U[GN.psize] && U[GN.psize].value || 1;
        function wrap(v) { return ((v + 1) % 2 + 2) % 2 - 1; }
        for (id = 0; id < 256; id++) {
          r = P.posmap[id];
          if (!r || r.iteration !== it) continue;
          k = r.x + "," + r.y; i = byPos[k];
          if (i == null || i < 0 || cnt[k] !== 1) continue;
          var pr = Math.max(0, Math.min(1, (tu.value - TM[i]) / 60));
          var x = T[i] === 12 ? 0 : wrap(O[i * 2] * (1 - pr) + V[i * 3] * pr - me.x) * zoom;
          var y = T[i] === 12 ? 0 : wrap(O[i * 2 + 1] * (1 - pr) + V[i * 3 + 1] * pr - me.y) * zoom;
          out.push({ id: id, x: Math.max(-.95, Math.min(.95, x)), y: Math.max(-.95, Math.min(.95, y)), size: (Z[i] || 4) * sc });
        }
        return out;
      }
      function sideCol(id) {
        var mk = markOfId(id);
        if (mk) return MARK_COL[mk];
        if (C.team && typeof _aegisHueOf[id] === "number") return "hsl(" + Math.round(_aegisHueOf[id]) + ",100%,65%)";
        try {
          var side = _aegisNames[id] && window.__aegisSideForPlayer && window.__aegisSideForPlayer(_aegisNames[id]);
          if (side === "ally") return "#2ecc71"; if (side === "enemy") return "#e74c3c";
        } catch (e) {}
        return "#fff";
      }
      function placeName(container, id, sx, sy, col, code, tiers, gen) {
        var el = pool[id];
        if (!el) {
          el = document.createElement("div");
          // (the radar name as UMBRA draws it: 9px semi-bold, a dark outline)
          el.style.cssText = "position:absolute;left:0;top:0;will-change:transform;font:600 9px Arial,Helvetica,sans-serif;color:#fff;white-space:nowrap;line-height:10px;" + "text-shadow:-1px 0 #071016,1px 0 #071016,0 -1px #071016,0 1px #071016,-1px -1px #071016,1px 1px #071016,-1px 1px #071016,1px -1px #071016;";
          el._n = document.createElement("span");
          el._t = document.createElement("span");
          el._t.style.cssText = "display:none;margin-left:3px;padding:0 2px;font-size:8px;line-height:9px;border:1px solid;border-radius:2px;vertical-align:1px;text-shadow:none;background:rgba(7,16,22,.7);";
          el.appendChild(el._n); el.appendChild(el._t);
          container.appendChild(el);
          pool[id] = el;
        }
        if (el.style.display !== "block") el.style.display = "block";
        el.style.transform = "translate(" + sx.toFixed(1) + "px," + sy.toFixed(1) + "px) translate(-50%,-100%)";
        // (a GENESIS player: a gold star before the name, the name gold)
        var nm = (gen ? "\u2605 " : "") + (_aegisNames[id] || "#" + id);
        if (gen) col = "hsl(46,100%,66%)";
        if (el._aegisNm !== nm) { el._aegisNm = nm; el._n.textContent = nm; }
        // the tier is the hundreds of the ship's code (101 is T1, 704 is T7), each its own colour
        var tr = tiers && code ? Math.floor(code / 100) : 0, tt = tr >= 1 && tr <= 7 ? "T" + tr : "";
        if (el._aegisT !== tt) { el._aegisT = tt; el._t.textContent = tt; el._t.style.display = tt ? "inline-block" : "none"; if (tt) el._t.style.color = el._t.style.borderColor = TIER_COL[tr]; }
        if (el._aegisCol !== col) { el._aegisCol = col; el._n.style.color = col; }
      }
      function frame() {
        requestAnimationFrame(frame);
        var now = Date.now(), fdt = lastFrame ? Math.min(.1, (now - lastFrame) / 1000) : .016; lastFrame = now;
        // (GENESIS players' names show even with the names off: only theirs)
        var XO = window.__studioCrossover, all = featOn("radarzoom") && featOn("radarnames"), genOnly = !all && !!(XO && XO.any() || anyMarks());
        var on = (all || genOnly) && inGame();
        if (!on) { if (wrap) hideAll(); C.ok = false; return; }
        try {
          // the slow lookups, a few times a second
          if (now - C.t > 150) {
            C.t = now; C.ok = false;
            var g = getGS();
            if (!g || !g.mode) return;
            var panel = findRadarPanel(g);
            if (!panel || !(panel[GN.w] > 0) || !(panel[GN.h] > 0)) return;
            hookDots(panel);
            var xf = getCanvasXform(g);
            if (!xf) {
              if (!_diagLogged) { _diagLogged = true; console.log("[Syndicate] Full Map Radar names: canvas transform unavailable — canvas found:" + !!document.querySelector("#canvaswrapper canvas") + " display.width:" + (g.display && g.display.width)); }
              return;
            }
            var S = Math.min(panel[GN.w], panel[GN.h]);
            C.g = g; C.panel = panel; C.xf = xf; C.S = S; C.cx = panel.px + panel[GN.w] - S / 2; C.cy = panel[GN.y] + panel[GN.h] - S / 2 - .15 * S;
            C.eff = window.__AEGIS_RADAR_UNIFORM__ && window.__AEGIS_RADAR_UNIFORM__.value || 1;
            C.mapHalf = _aegisMapHalf > 0 ? _aegisMapHalf : 400;
            var wm = window.__synWelcome && window.__synWelcome.data && window.__synWelcome.data.mode;
            C.team = !!(wm && (wm.id === "team" || Array.isArray(wm.teams) && wm.teams.length > 1 || wm.friendly_colors > 0));
            C.ok = true;
          }
          if (!C.ok) return;
          var myS = getMyStatus(C.g);
          if (!myS) return;
          var mapHalf = C.mapHalf, eff = C.eff, xf = C.xf, S = C.S, container = ensureWrap(), seen = {}, ease = 1 - Math.exp(-fdt * 7);
          var icons = !genOnly && featOn("radaricons"), tiers = featOn("radartier");
          var dots = icons ? null : dotContacts(C.g, C.panel, eff);
          if (dots) {
            for (var di = 0; di < dots.length; di++) {
              var dc = dots[di], did = dc.id;
              if (String(did) === String(myS.id)) continue;
              var dgen = !!(XO && XO.isGenesis(did));
              if (genOnly && !dgen && !markOfId(did)) continue;
              seen[did] = true;
              requestName(did);
              var dsx = xf.left + (C.cx + dc.x * (S / 2)) * xf.sx, dsy = xf.top + (C.cy - dc.y * (S / 2)) * xf.sy;
              var dship = _aegisShips[did];
              placeName(container, did, dsx, dsy - Math.max(3, dc.size * xf.sy / 2 + 1), sideCol(did), dship && dship.code, tiers, dgen);
            }
          } else for (var id in _aegisShips) {
            if (String(id) === String(myS.id)) continue;
            var gen = !!(XO && XO.isGenesis(id));
            if (genOnly && !gen && !markOfId(id)) continue;
            var s = _aegisShips[id];
            if (now - s.ts > SHIP_TTL) continue;
            if (s.zeroSince != null && now - s.zeroSince > BOT_ZERO_TTL) continue;
            // where it is now: like the game's own dots, it glides to its latest
            // radar position and stops there (no running on ahead of the data)
            var ex = s.x, ey = s.y;
            var D = disp[id];
            if (!D || now - D.seen > 1500) D = disp[id] = { x: ex, y: ey, ang: null, seen: now };
            D.x += wrapDelta2(ex - D.x, mapHalf) * ease; D.y += wrapDelta2(ey - D.y, mapHalf) * ease; D.seen = now;
            var sp = Math.hypot(s.vx || 0, s.vy || 0);
            if (sp > 1.5) { var ta = Math.atan2(-(s.vy || 0), s.vx || 0) * 180 / Math.PI + 90; D.ang = D.ang == null ? ta : angLerp(D.ang, ta, 1 - Math.exp(-fdt * 6)); D.ang = (D.ang % 360 + 360) % 360; }
            var dx = wrapDelta2(D.x - myS.x, mapHalf), dy = wrapDelta2(D.y - myS.y, mapHalf);
            var zx = dx / mapHalf * eff, zy = dy / mapHalf * eff;
            if (zx < -1.02 || zx > 1.02 || zy < -1.02 || zy > 1.02) continue;
            var sx = xf.left + (C.cx + zx * (S / 2)) * xf.sx, sy = xf.top + (C.cy - zy * (S / 2)) * xf.sy;
            seen[id] = true;
            requestName(id);
            var col = sideCol(id);
            var url = icons ? iconUrl(s.code) : null, ic = ipool[id];
            if (url) {
              if (!ic) {
                // (the shadow sits on a wrapper: a filter on the masked box itself would be masked away)
                ic = document.createElement("div");
                ic.style.cssText = "position:absolute;left:0;top:0;width:15px;height:15px;margin:-7.5px 0 0 -7.5px;will-change:transform;filter:drop-shadow(0 0 1.5px #000) drop-shadow(0 0 1px #000);";
                ic._in = document.createElement("div");
                ic._in.style.cssText = "width:100%;height:100%;-webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:center;mask-position:center;background:#fff;";
                ic.appendChild(ic._in);
                container.appendChild(ic);
                ipool[id] = ic;
              }
              if (ic._u !== url) { ic._u = url; ic._in.style.webkitMaskImage = ic._in.style.maskImage = "url(" + url + ")"; }
              if (ic.style.display !== "block") ic.style.display = "block";
              ic.style.transform = "translate(" + sx.toFixed(1) + "px," + sy.toFixed(1) + "px) rotate(" + (D.ang || 0).toFixed(1) + "deg)";
              if (ic._col !== col) { ic._col = col; ic._in.style.background = col; }
            } else if (ic && ic.style.display !== "none") ic.style.display = "none";
            placeName(container, id, sx, sy - (url ? 9 : 3), col, s.code, tiers, gen);
          }
          for (var pid in pool) if (!seen[pid] && pool[pid].style.display !== "none") pool[pid].style.display = "none";
          for (var iid in ipool) if (!seen[iid] && ipool[iid].style.display !== "none") ipool[iid].style.display = "none";
        } catch (e) {}
      }
      requestAnimationFrame(frame);
      function wrapDelta2(d, mapHalf) {
        var size = mapHalf * 2;
        if (!(size > 0)) return d;
        d = (d % size + size) % size;
        if (d > size / 2) d -= size;
        return d;
      }
    })();
  }

  // ---- the \ panel's rows for these ----
  var AIM_CFG = "STUDIO_aim_cfg";
  function aimCfg() { try { return JSON.parse(LS(AIM_CFG) || "{}") || {}; } catch (e) { return {}; } }
  function ctlRateLabel() { return LS("STUDIO_fastctl_cap") === "1" ? "60 a second" : "30 a second"; }
  function aimShotsLabel() { return aimCfg().autofire === "all" ? "Any shot (no limit)" : "Biggest shot when ready"; }
  function aimKey() { return String(LS("STUDIO_aim_key") || "q").toUpperCase(); }
  // the Combat hotkeys section: each a key and a switch, the Auto-Strafe
  // interval, Full Equip loadouts, Auto Upgrade targets, and a warning when
  // switched-on keys clash
  var SEL_CSS = "font:inherit;font-size:13px;color:#fff;background:hsl(205,25%,24%);border:1px solid hsla(205,30%,55%,.7);padding:2px 4px;max-width:46%";
  function hkShipList() {
    var reg = typeReg(getGS()), out = [];
    if (reg) reg.types.forEach(function(T) { if (T && T.code) out.push({ code: T.code, tier: T.level || Math.floor(T.code / 100), name: T.name || "#" + T.code }); });
    if (!out.length) for (var c in HK_SHIPS) out.push({ code: +c, tier: Math.floor(c / 100), name: HK_SHIPS[c] });
    return out.sort(function(a, b) { return a.code - b.code; });
  }
  function hkEsc(t) { return String(t).replace(/[&<>"]/g, function(c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function hkRows(row, sec) {
    var h = sec("Combat hotkeys") + '<div class="option" style="display:block;opacity:.8;font-size:12px">Click a key to set it (Esc cancels, Backspace clears). Off and unset until you choose.</div><div class="option" data-hk-clash style="display:none;color:#ff9a8a;font-size:12px"></div>';
    HK_LIST.forEach(function(k) {
      var b = hkGet(k.id);
      h += '<div class="option">' + k.label + '<span style="display:flex;gap:8px;align-items:center"><button type="button" data-hk-key="' + k.id + '">' + hkKeyName(b.key) + '</button><label class="switch"><input type="checkbox" data-hk-on="' + k.id + '"' + (b.on ? ' checked="checked"' : "") + '><div class="slider"></div></label></span></div>';
    });
    h += '<div class="option">Auto-Strafe interval <span data-hk-sv>' + strafeMs() + ' ms</span><input type="range" min="200" max="3000" step="50" value="' + strafeMs() + '" data-hk-strafe style="flex:0 0 40%"></div>';
    var ships = hkShipList(), tiers = "";
    for (var t = 1; t <= 7; t++) tiers += '<option value="t' + t + '">Every tier ' + t + " ship</option>";
    h += '<div class="option">Full Equip loadout for<select data-fe-target style="' + SEL_CSS + '">' + tiers + ships.map(function(S) { return '<option value="s' + S.code + '">' + hkEsc(S.name) + " (T" + S.tier + ")</option>"; }).join("") + "</select></div>" +
      '<div class="option" style="display:block"><div data-fe-chips style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px"></div><select data-fe-add style="' + SEL_CSS + ';max-width:100%"><option value="">+ add a weapon</option>' + HK_WEAPONS.map(function(w) { return '<option value="' + w.code + '">' + w.label + " (" + w.price + ")</option>"; }).join("") + "</select></div>";
    h += row("Auto Upgrade at full gems (to the ships below)", 'data-ext="autoupgrade"', featOn("autoupgrade")) +
      '<div class="option" style="display:block;opacity:.8;font-size:12px">Pick one of the two ships the game offers after yours (its upgrade buttons); other picks are skipped.</div>';
    var au = hkJSON("STUDIO_autoupgrade");
    for (var u = 1; u <= 6; u++) {
      var opts = '<option value="">stay</option>' + ships.filter(function(S) { return S.tier === u + 1; }).map(function(S) { return '<option value="' + S.code + '"' + (+au[u] === S.code ? " selected" : "") + ">" + hkEsc(S.name) + "</option>"; }).join("");
      h += '<div class="option">From tier ' + u + ' to<select data-au="' + u + '" style="' + SEL_CSS + '">' + opts + "</select></div>";
    }
    return h;
  }
  // the Duel Pilot (Syndicate's): flies, aims and fires your ship in a 1v1
  // duel; on, its opponent (auto: the nearest enemy), its readout
  function duRows(row) {
    var D = window.__synDuel;
    if (!D) return "";
    return row("Duel Pilot (plays your duel for you; built for Speedster duels)", "data-du-on", D.on) +
      '<div class="option">Duel opponent<select data-du-pick style="' + SEL_CSS + '"></select></div>' +
      '<div class="option">Speedster<select data-du-kind style="' + SEL_CSS + '">' + [["AUTO", "Auto (the one you're in)"], ["NEW", "Revamp (A-Speedster)"], ["LEGACY", "Legacy"]].map(function(o) { return '<option value="' + o[0] + '"' + (duKindPick() === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></div>" +
      '<div class="option" style="display:block;font-size:12px;opacity:.85" data-du-ship></div>' +
      row("Duel Pilot readout on screen", "data-du-ro", D.readout);
  }
  // the Invasion Pilot: its switch, the ship it works up to, its readout
  function ivRows(row) {
    var V = window.__synInv;
    if (!V) return "";
    var ships = hkShipList().filter(function(x) { return x.tier >= 3; });
    return row("Invasion Pilot (plays Invasion for you, solo; unranked)", "data-iv-on", V.on) +
      '<div class="option">Invasion ship to work up to<select data-iv-ship style="' + SEL_CSS + '">' + ships.map(function(x) { return '<option value="' + x.code + '"' + (x.code === V.ship ? " selected" : "") + ">" + hkEsc(x.name) + " (T" + x.tier + ")</option>"; }).join("") + "</select></div>" +
      (V.squad && V.squad.set ? row("Squad: 3 wingmen in your lobby, flown by the pilot (works with you flying too)", "data-iv-sq", V.squad.on) + '<div class="option" style="display:block;font-size:12px;opacity:.85" data-iv-sqn></div><div class="option">Invasion in a new lobby, with all 3 wingmen<button type="button" data-iv-empty>Start my own lobby</button></div>' : "") +
      row("Invasion Pilot readout on screen", "data-iv-ro", V.readout) +
      '<div class="option">Invasion recording (your last 3 matches, for tuning the pilot; no names or chat)<button data-iv-rec style="' + SEL_CSS + '">Save file</button></div>';
  }
  function ivBind(P) {
    var V = window.__synInv, on = P.querySelector("[data-iv-on]"), sh = P.querySelector("[data-iv-ship]"), ro = P.querySelector("[data-iv-ro]");
    if (!V || !on) return;
    V.changed = function() { if (on.isConnected) on.checked = !!V.on; };
    on.addEventListener("change", function() { V.set(on.checked); on.checked = !!V.on; });
    if (sh) sh.addEventListener("change", function() { V.setShip(sh.value); });
    if (ro) ro.addEventListener("change", function() { V.setReadout(ro.checked); });
    var sq = P.querySelector("[data-iv-sq]"), sn = P.querySelector("[data-iv-sqn]"), se = P.querySelector("[data-iv-empty]");
    if (se) se.onclick = function() { V.squad.findEmpty(); };
    if (sq) {
      V.squad.changed = function() { if (sq.isConnected) { sq.checked = V.squad.on; if (se) se.textContent = V.squad.finding ? "Waiting... (stop)" : "Start my own lobby"; } }; V.squad.changed();
      sq.addEventListener("change", function() { V.squad.set(sq.checked); });
      (function note() { if (!sn.isConnected) return; sn.textContent = V.squad.on ? "Squad: " + (V.squad.note || "") : "They join you in any open public Invasion lobby, unranked, and leave one place free for other players. Runs 4 games at once: heavy on a weak PC."; setTimeout(note, 500); })();
    }
    var rc = P.querySelector("[data-iv-rec]");
    if (rc) rc.addEventListener("click", function() { V.saveRec(); });
  }
  function duKindPick() { var v = LS("AEGIS_duel_kind"); return v === "NEW" || v === "LEGACY" ? v : "AUTO"; }
  function duBind(P) {
    var D = window.__synDuel, on = P.querySelector("[data-du-on]"), pk = P.querySelector("[data-du-pick]"), ro = P.querySelector("[data-du-ro]");
    if (!D || !on) return;
    function fill() {
      if (!pk || !pk.isConnected) return;
      var list = D.players ? D.players() : [], cur = D.pick || "", h = '<option value="">Auto (nearest enemy)</option>', has = !cur;
      list.forEach(function(p) { if (p.name === cur) has = true; h += '<option value="' + hkEsc(p.name) + '"' + (p.name === cur ? " selected" : "") + ">" + hkEsc(p.name) + (p.live ? p.d != null ? " · " + p.d : "" : " · not in play") + "</option>"; });
      if (!has) h += '<option value="' + hkEsc(cur) + '" selected>' + hkEsc(cur) + " · not here</option>";
      if (document.activeElement !== pk) pk.innerHTML = h;
      // (the ship you're in, as the pilot sees it)
      var sh = P.querySelector("[data-du-ship]");
      if (sh) {
        var me = _synStat[window.__synMyShipId], k = me && D.kind ? D.kind(me.code) : null, pkd = duKindPick();
        sh.textContent = !me ? "Your ship: not in a match" : k ? "Your ship: " + D.kindName(me.code) + (pkd !== "AUTO" && pkd !== k ? " · it will press the mod's Legacy / Revamp switch to change to the " + (pkd === "NEW" ? "Revamp" : "Legacy") : "") : "Your ship: not a duel Speedster (" + shipName(me.code) + "): the pilot waits";
      }
    }
    fill();
    (function again() { if (!pk || !pk.isConnected) return; fill(); setTimeout(again, 1500); })();
    // (its switch follows it: the first time, it asks before it takes over)
    D.changed = function() { if (on.isConnected) on.checked = !!D.on; if (ro && ro.isConnected) ro.checked = !!D.readout; };
    on.addEventListener("change", function() { D.set(on.checked); on.checked = !!D.on; });
    if (pk) pk.addEventListener("change", function() { D.setPick(pk.value); });
    var kd = P.querySelector("[data-du-kind]");
    if (kd) kd.addEventListener("change", function() { try { if (kd.value === "AUTO") localStorage.removeItem("AEGIS_duel_kind"); else localStorage.setItem("AEGIS_duel_kind", kd.value); } catch (x) {} fill(); });
    if (ro) ro.addEventListener("change", function() { D.setReadout(ro.checked); });
  }
  function hkBind(P) {
    duBind(P);
    ivBind(P);
    function clash() {
      var el = P.querySelector("[data-hk-clash]"), seen = {}, dup = {};
      function add(k, who) { if (!k) return; k = k.length === 1 ? k.toLowerCase() : k; (seen[k] = seen[k] || []).push(who); if (seen[k].length > 1) dup[k] = 1; }
      HK_LIST.forEach(function(h) { var b = hkGet(h.id); if (b.on) add(b.key, h.label); });
      if (featOn("aim")) add(aimKey().toLowerCase(), "Aim Assist");
      if (featOn("bigradar")) add(String(LS("STUDIO_bigradar_key") || "e").toLowerCase(), "Big radar");
      add("\\", "this panel");
      var msg = Object.keys(dup).map(function(k) { return hkKeyName(k) + ": " + seen[k].join(", "); });
      P.querySelectorAll("[data-hk-key]").forEach(function(btn) { var b = hkGet(btn.getAttribute("data-hk-key")), k = b.key && (b.key.length === 1 ? b.key.toLowerCase() : b.key); btn.style.color = b.on && k && dup[k] ? "#ff8a80" : ""; });
      if (el) { el.style.display = msg.length ? "block" : "none"; el.textContent = msg.length ? "Same key twice: " + msg.join(" · ") : ""; }
    }
    P.addEventListener("change", function(e) {
      var t = e.target, id = t && t.getAttribute && t.getAttribute("data-hk-on");
      if (id) { hkSet(id, { on: !!t.checked }); clash(); }
    });
    P.querySelectorAll("[data-hk-key]").forEach(function(btn) {
      btn.addEventListener("click", function(e) {
        e.preventDefault();
        var id = btn.getAttribute("data-hk-key");
        btn.textContent = "press a key…";
        window.__studioHK.binding = true;
        function grab(ev) {
          window.removeEventListener("keydown", grab, true);
          window.__studioHK.binding = false;
          ev.preventDefault(); ev.stopImmediatePropagation();
          if (ev.key === "Backspace" || ev.key === "Delete") hkSet(id, { key: "" });
          else if (ev.key !== "Escape" && ev.key !== "\\" && !/^(Shift|Control|Alt|Meta)$/.test(ev.key)) {
            hkSet(id, { key: ev.key.length === 1 ? ev.key.toLowerCase() : ev.key });
            // (a key just set is meant to be used)
            if (!hkGet(id).on) { hkSet(id, { on: true }); var cb = P.querySelector('[data-hk-on="' + id + '"]'); if (cb) cb.checked = true; }
          }
          btn.textContent = hkKeyName(hkGet(id).key);
          clash();
        }
        window.addEventListener("keydown", grab, true);
      });
    });
    var sv = P.querySelector("[data-hk-strafe]"), svv = P.querySelector("[data-hk-sv]");
    if (sv) sv.addEventListener("input", function() { try { localStorage.setItem("STUDIO_strafe_ms", sv.value); } catch (x) {} if (svv) svv.textContent = sv.value + " ms"; });
    var ft = P.querySelector("[data-fe-target]"), fc = P.querySelector("[data-fe-chips]"), fa = P.querySelector("[data-fe-add]");
    function feShow() {
      if (!ft || !fc) return;
      var L = hkJSON("STUDIO_fullequip"), list = Array.isArray(L[ft.value]) ? L[ft.value] : [];
      var lim = ft.value.charAt(0) === "t" ? +ft.value.slice(1) : Math.floor(+ft.value.slice(1) / 100);
      fc.innerHTML = list.length ? "" : '<span style="opacity:.6;font-size:12px">' + (ft.value.charAt(0) === "s" ? "None: this ship uses its tier's loadout" : "Empty") + "</span>";
      list.forEach(function(c, i) {
        var b = document.createElement("button"); b.type = "button"; b.textContent = (HK_WBY[c] ? HK_WBY[c].label : "#" + c) + " ✕"; b.title = "Remove";
        b.addEventListener("click", function(e) { e.preventDefault(); var L2 = hkJSON("STUDIO_fullequip"); (L2[ft.value] || []).splice(i, 1); hkSave("STUDIO_fullequip", L2); feShow(); });
        fc.appendChild(b);
      });
      if (fa) fa.disabled = list.length >= lim;
      var cap = document.createElement("span"); cap.style.cssText = "opacity:.6;font-size:12px;align-self:center"; cap.textContent = list.length + " / " + lim + " slots"; fc.appendChild(cap);
    }
    if (ft) { ft.addEventListener("change", feShow); feShow(); }
    if (fa) fa.addEventListener("change", function() {
      var c = +fa.value; fa.value = "";
      if (!c || !ft) return;
      var L = hkJSON("STUDIO_fullequip"); (L[ft.value] = Array.isArray(L[ft.value]) ? L[ft.value] : []).push(c); hkSave("STUDIO_fullequip", L); feShow();
    });
    P.querySelectorAll("[data-au]").forEach(function(sel) {
      sel.addEventListener("change", function() { var A = hkJSON("STUDIO_autoupgrade"); if (sel.value) A[sel.getAttribute("data-au")] = +sel.value; else delete A[sel.getAttribute("data-au")]; hkSave("STUDIO_autoupgrade", A); });
    });
    clash();
  }
  window.__studioExt = {
    rows: function(row, sec) {
      var r = function(k, label) { return row(label, 'data-ext="' + k + '"', k === "dodge" ? aimCfg().dodge === true : featOn(k)); };
      return sec("Camera") +
        r("fov", "FOV zoom (mouse wheel · 0 resets)") +
        r("wide", "Extended FOV view (zoomed out: more of the map)") +
        sec("Visuals") +
        r("nostars", "Remove stars") +
        r("esp", "ESP lines to other ships") +
        r("espboxes", "ESP boxes round the ships") +
        '<div class="option">ESP shows<button type="button" data-ext-espmode>' + (espNear() ? "Near me" : "Everyone") + "</button></div>" +
        '<div class="option">Near distance <span data-ext-espdist-v>' + espDist() + '</span><input type="range" min="20" max="400" step="10" value="' + espDist() + '" data-ext-espdist style="flex:0 0 46%"></div>' +
        r("saturate", "Saturated ship colours") +
        r("highcontrast", "High contrast ships (full colour)") +
        r("teamhl", "Team highlight (allies green, enemies yellow)") +
        r("tagextra", "Ship tags: energy bar and lives left") +
        r("tagzoomscale", "Ship tags grow as you zoom out") +
        r("selftag", "Your own ship tag above your ship") +
        r("home", "The home screen in the client's look (with the Discord)") +
        r("noship", "No 3D ship on the home screen") +
        '<div class="option">Your ship\'s finish (only you see it)<select data-ext-finish style="' + SEL_CSS + '">' + [["", "The game's own"], ["matrix", "MATRIX (digital rain)"], ["grid", "NEON GRID (scan band)"], ["glitch", "GLITCH (corrupted)"]].map(function(o) { return '<option value="' + o[0] + '"' + ((LS("STUDIO_finish") || "") === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></div>" +
        '<div class="option">Home background picture<span style="display:flex;gap:6px;align-items:center"><input type="text" spellcheck="false" placeholder="paste an image link" data-ext-bgurl style="width:min(220px,26vw)"><button type="button" data-ext-bgfile>From PC</button><button type="button" data-ext-bgclear>Clear</button></span></div>' +
        '<div class="option" data-ext-bgnote style="display:block;font-size:12px;opacity:.75">' + (LS("STUDIO_home_bg") ? "A picture is set." : "None: a plain dark background.") + "</div>" +
        r("survtimer", "Survival timer") +
        r("lbicons", "Ship icons on the leaderboard") +
        r("lowpoly", "Low poly gems and asteroids (fewer triangles; new ones)") +
        sec("Gameplay") +
        r("fastrespawn", "Fast respawn") +
        r("lowlatency", "Low input lag, experimental (next game load; off if the HUD smears)") +
        r("fastctl", "Faster controls: steering sent more often than 10×/s (experimental)") +
        '<div class="option">Faster controls: up to<button type="button" data-ext-ctlrate>' + ctlRateLabel() + "</button></div>" +
        '<div class="option" style="display:block;font-size:12px;opacity:.75" data-ext-srv>' + srvLine() + "</div>" +
        r("teamlock", "Team lock bypass (join closed teams)") +
        r("lowername", "Lowercase name (sent as you type it)") +
        (window.__TAURI__ ? r("record", "Record matches (to Videos\\Starblast)") : "") +
        '<div class="option">Allies &amp; enemies ([ opens the list)<button type="button" data-ext-marks>Open</button></div>' +
  // <app-only> (left out of the Yiling web build: tools/build-yiling.js)
        sec("GENESIS crossover") +
        r("crossover", "See GENESIS players (gold star), they see you (blue stars)") +
        '<div class="option" style="display:block;font:11px/1.45 monospace;white-space:pre-wrap;word-break:break-all;opacity:.9" data-ext-xstat>…</div>' +
        '<div class="option">Crossover key<input type="password" autocomplete="off" spellcheck="false" placeholder="built in" value="' + (LS("STUDIO_crossover_key") ? "••••••••" : "") + '" data-ext-xkey style="flex:0 0 46%"></div>' +
  // </app-only>
        sec("Radar") +
        r("radarzoom", "Full map radar") +
        r("radarnames", "Player names (with full map radar)") +
        r("radaricons", "Ship icons in place of dots") +
        r("radartier", "Tier tags on names") +
        r("bigradar", "Big radar over the screen (E shows / hides)") +
        sec("Combat") +
        r("aim", "Aim Assist while holding its key") +
        r("aimfire", "Aim Assist while firing") +
        '<div class="option">Aim Assist key<button type="button" data-ext-key>' + aimKey() + "</button></div>" +
        '<div class="option">Aim Assist shoots<button type="button" data-ext-aimshots>' + aimShotsLabel() + "</button></div>" +
        r("dodge", "Dodge Assist (steers out of enemy shots)") +
        duRows(row) +
        ivRows(row) +
        hkRows(row, sec);
    },
    bind: function(P) {
      hkBind(P);
      P.addEventListener("change", function(e) {
        var t = e.target, k = t && t.getAttribute && t.getAttribute("data-ext");
        if (!k) return;
        if (k === "dodge") {
          var c = aimCfg(); c.dodge = !!t.checked;
          try { localStorage.setItem(AIM_CFG, JSON.stringify(c)); } catch (x) {}
          try { window.dispatchEvent(new Event("syn-aim-cfg")); } catch (x) {}
          return;
        }
        featSet(k, !!t.checked);
      });
      // the home background: a link, or a picture from this PC (made smaller,
      // to fit in the browser's storage), or none
      var bgu = P.querySelector("[data-ext-bgurl]"), bgf = P.querySelector("[data-ext-bgfile]"), bgc = P.querySelector("[data-ext-bgclear]"), bgn = P.querySelector("[data-ext-bgnote]");
      function bgSet(v, note) {
        try { if (v) localStorage.setItem("STUDIO_home_bg", v); else localStorage.removeItem("STUDIO_home_bg"); }
        catch (x) { if (bgn) bgn.textContent = "Too big to keep: try a smaller picture or a link."; return; }
        if (bgn) bgn.textContent = note;
        try { window.__studioHomeBg && window.__studioHomeBg(); } catch (x) {}
      }
      if (bgu) {
        var cur = LS("STUDIO_home_bg"); if (cur && !/^data:/.test(cur)) bgu.value = cur;
        ["keydown", "keyup", "keypress"].forEach(function(ev) { bgu.addEventListener(ev, function(e) { e.stopPropagation(); }); });
        bgu.addEventListener("change", function() {
          var v = bgu.value.trim();
          if (v && !/^https?:\/\//i.test(v)) { if (bgn) bgn.textContent = "That isn't a link (it should start with https://)."; return; }
          bgSet(v, v ? "Set: shown on the home screen." : "None: a plain dark background.");
        });
      }
      if (bgf) bgf.addEventListener("click", function(e) {
        e.preventDefault();
        var inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
        inp.onchange = function() {
          var f = inp.files && inp.files[0]; if (!f) return;
          var img = new Image(), url = URL.createObjectURL(f);
          img.onload = function() {
            var k = Math.min(1, 1920 / img.naturalWidth, 1200 / img.naturalHeight), cv = document.createElement("canvas");
            cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
            cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
            URL.revokeObjectURL(url);
            var data = cv.toDataURL("image/jpeg", .85);
            if (data.length > 4.5e6) data = cv.toDataURL("image/jpeg", .7);
            if (bgu) bgu.value = "";
            bgSet(data, "Set from your PC (" + f.name + ").");
          };
          img.onerror = function() { URL.revokeObjectURL(url); if (bgn) bgn.textContent = "That file isn't a picture the browser can open."; };
          img.src = url;
        };
        inp.click();
      });
      if (bgc) bgc.addEventListener("click", function(e) { e.preventDefault(); if (bgu) bgu.value = ""; bgSet("", "None: a plain dark background."); });
      var fin = P.querySelector("[data-ext-finish]");
      if (fin) fin.addEventListener("change", function() { try { if (fin.value) localStorage.setItem("STUDIO_finish", fin.value); else localStorage.removeItem("STUDIO_finish"); } catch (x) {} });
      var mkb = P.querySelector("[data-ext-marks]");
      if (mkb) mkb.addEventListener("click", function(e) { e.preventDefault(); if (window.__studioMarks && window.__studioMarks.open) window.__studioMarks.open(); });
  // <app-only> (left out of the Yiling web build: tools/build-yiling.js)
      var xs = P.querySelector("[data-ext-xstat]");
      if (xs) (function upd() {
        if (!xs.isConnected) return;
        var X = window.__studioCrossover, s = X && X.stats();
        if (s) xs.textContent = "status: " + s.status + (s.error ? "  (" + s.error + ")" : "") +
          "\nmatch: " + (s.match || "-") + "\nchannel: " + (s.channel || "-") +
          "\nme: ship " + s.me + "  server name: " + JSON.stringify(s.myServerName) + "  typed: " + JSON.stringify(s.myTypedName) +
          "\nannounced: " + (s.announced || "nothing yet") +
          "\non the channel (" + s.presences.length + "): " + (s.presences.length ? s.presences.map(function(p) { return (p.mine ? "[me] " : "") + p.c + " #" + p.s + " " + JSON.stringify(p.n) + (p.mine ? "" : " / game: " + JSON.stringify(p.gameName)); }).join("; ") : "nobody") +
          "\nGENESIS marked: " + (s.verified.length ? s.verified.join(", ") : "none");
        setTimeout(upd, 500);
      })();
      var xk = P.querySelector("[data-ext-xkey]");
      if (xk) {
        xk.addEventListener("focus", function() { if (xk.value === "••••••••") xk.value = ""; });
        xk.addEventListener("change", function() {
          var v = xk.value.trim();
          if (v === "••••••••") return;
          try { if (v) localStorage.setItem("STUDIO_crossover_key", v); else localStorage.removeItem("STUDIO_crossover_key"); } catch (x) {}
          xk.value = v ? "••••••••" : "";
        });
        // (typing in it isn't the game's keys)
        ["keydown", "keyup", "keypress"].forEach(function(ev) { xk.addEventListener(ev, function(e) { e.stopPropagation(); }); });
      }
  // </app-only>
      var em = P.querySelector("[data-ext-espmode]"), ed = P.querySelector("[data-ext-espdist]"), edv = P.querySelector("[data-ext-espdist-v]");
      if (em) em.addEventListener("click", function(e) {
        e.preventDefault();
        try { localStorage.setItem("STUDIO_esp_range", espNear() ? "all" : "near"); } catch (x) {}
        em.textContent = espNear() ? "Near me" : "Everyone";
      });
      if (ed) ed.addEventListener("input", function() {
        try { localStorage.setItem("STUDIO_esp_dist", ed.value); } catch (x) {}
        if (edv) edv.textContent = ed.value;
      });
      var cr = P.querySelector("[data-ext-ctlrate]");
      if (cr) cr.addEventListener("click", function(e) {
        e.preventDefault();
        try { localStorage.setItem("STUDIO_fastctl_cap", LS("STUDIO_fastctl_cap") === "1" ? "2" : "1"); } catch (x) {}
        cr.textContent = ctlRateLabel();
      });
      var sv = P.querySelector("[data-ext-srv]");
      if (sv) (function upd() { if (!sv.isConnected) return; sv.textContent = srvLine(); setTimeout(upd, 1000); })();
      // aim assist shooting: the biggest shot once it's ready (the bar pays
      // for the whole volley), or any shot with no limit
      var as = P.querySelector("[data-ext-aimshots]");
      if (as) as.addEventListener("click", function(e) {
        e.preventDefault();
        var c = aimCfg(); c.autofire = c.autofire === "all" ? "big" : "all";
        try { localStorage.setItem(AIM_CFG, JSON.stringify(c)); } catch (x) {}
        try { window.dispatchEvent(new Event("syn-aim-cfg")); } catch (x) {}
        as.textContent = aimShotsLabel();
      });
      var kb = P.querySelector("[data-ext-key]");
      if (!kb) return;
      kb.addEventListener("click", function(e) {
        e.preventDefault();
        kb.textContent = "press a key…";
        function grab(ev) {
          window.removeEventListener("keydown", grab, true);
          if (ev.key === "Escape" || ev.key === "\\") { kb.textContent = aimKey(); return; }
          ev.preventDefault(); ev.stopImmediatePropagation();
          if (ev.key && ev.key.length === 1 && ev.key !== " ") { try { localStorage.setItem("STUDIO_aim_key", ev.key.toLowerCase()); } catch (x) {} }
          kb.textContent = aimKey();
        }
        window.addEventListener("keydown", grab, true);
      });
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
