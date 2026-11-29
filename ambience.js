/* Pirates Lore background sounds.
   Every place in the game has its own sound bed: steady loops (wind, waves, a crowd)
   plus little sounds that come and go (gulls, a laugh, a clock, a hammer).
   All of it is made in code, so there are no sound files to download.
   Use: var amb = PLAmbience.create(audioContext, destinationNode);
        amb.setPlace("tavern"); amb.setMods({ night: true }); amb.duck("text being spoken");
        amb.setOn(false) while paused; amb.cycle() steps the volume Off, Low, Medium, High. */
(function () {
  "use strict";
  var LEVELS = [0, 1.1, 2.1, 3.4], NAMES = ["off", "low", "medium", "high"];
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function store(v) { try { if (v === undefined) return localStorage.getItem("pl-amb"); localStorage.setItem("pl-amb", v); } catch (e) { return null; } }

  function create(ac, dest) {
    var noiseBuf = (function () {
      var b = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), d = b.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return b;
    })();
    var saved = parseInt(store(), 10);
    var level = isNaN(saved) ? 2 : Math.max(0, Math.min(3, saved));
    var on = true, duckUntil = 0, mods = { night: false, storm: false, coast: 0 };
    var bus = ac.createGain(); bus.gain.value = 0; bus.connect(dest);       // volume, on/off and ducking
    var places = {}, current = null, timer = null;

    function busTarget() { return on ? LEVELS[level] * (ac.currentTime < duckUntil ? 0.4 : 1) : 0; }
    function applyBus(tc) { bus.gain.setTargetAtTime(busTarget(), ac.currentTime, tc || 0.25); }

    // ---------- Building blocks ----------
    function panNode(to, pan) {
      if (ac.createStereoPanner) { var p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0)); p.connect(to); return p; }
      return to;
    }
    function env(to, t, vol, att, dur, rel) {
      var g = ac.createGain(); g.connect(to);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + att);
      g.gain.setValueAtTime(Math.max(0.0002, vol), t + att + Math.max(0, dur));
      g.gain.exponentialRampToValueAtTime(0.0001, t + att + Math.max(0, dur) + rel);
      return g;
    }
    // Filtered noise burst
    function nz(to, t, o) {
      var s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      var f = ac.createBiquadFilter(); f.type = o.type || "bandpass"; f.Q.value = o.q || 1;
      f.frequency.setValueAtTime(o.f, t); if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + (o.att || 0.01) + (o.dur || 0) + (o.rel || 0.1));
      var g = env(panNode(to, o.pan), t, o.vol, o.att || 0.005, o.dur || 0, o.rel || 0.1);
      s.connect(f); f.connect(g);
      var off = Math.random() * 3.5; s.start(t, off); s.stop(t + (o.att || 0.01) + (o.dur || 0) + (o.rel || 0.1) + 0.05);
    }
    // Tone with optional pitch glide and vibrato
    function tn(to, t, o) {
      var os = ac.createOscillator(); os.type = o.wave || "sine";
      os.frequency.setValueAtTime(o.f, t);
      var total = (o.att || 0.01) + (o.dur || 0) + (o.rel || 0.1);
      if (o.f2) os.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || total));
      if (o.f3) os.frequency.exponentialRampToValueAtTime(o.f3, t + total);
      if (o.vib) { var l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = o.vib; lg.gain.value = o.vibDepth || o.f * 0.02; l.connect(lg); lg.connect(os.frequency); l.start(t); l.stop(t + total + 0.05); }
      var dst = panNode(to, o.pan), node = os;
      if (o.lp) { var f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = o.lp; os.connect(f); node = f; }
      var g = env(dst, t, o.vol, o.att || 0.01, o.dur || 0, o.rel || 0.1);
      node.connect(g); os.start(t); os.stop(t + total + 0.05);
    }
    // A voice-like syllable: buzzy tone through two vowel filters
    function syl(to, t, o) {
      var os = ac.createOscillator(); os.type = "sawtooth";
      os.frequency.setValueAtTime(o.f0, t); os.frequency.exponentialRampToValueAtTime(o.f0 * (o.bend || 0.85), t + o.dur + 0.08);
      var total = (o.att || 0.02) + o.dur + (o.rel || 0.08);
      var g = env(panNode(to, o.pan), t, o.vol, o.att || 0.02, o.dur, o.rel || 0.08);
      [o.f1 || 700, o.f2 || 1200].forEach(function (fr, i) {
        var f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = fr; f.Q.value = 6;
        var fg = ac.createGain(); fg.gain.value = i ? 0.6 : 1;
        os.connect(f); f.connect(fg); fg.connect(g);
      });
      os.start(t); os.stop(t + total + 0.05);
    }
    var VOWELS = [[730, 1090], [530, 1840], [270, 2290], [570, 840], [440, 1020], [660, 1720], [300, 870]];

    // ---------- Steady loops ----------
    function loopNode(spec, to) {
      var s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      var f = ac.createBiquadFilter(); f.type = spec.type || "lowpass"; f.frequency.value = spec.f; f.Q.value = spec.q || 0.7;
      var g = ac.createGain(); g.gain.value = spec.vol;
      s.connect(f); f.connect(g); g.connect(panNode(to, spec.pan || 0));
      var extra = [];
      if (spec.lfo) {
        var l = ac.createOscillator(), lg = ac.createGain();
        l.frequency.value = spec.lfo; lg.gain.value = spec.vol * (spec.depth || 0.5);
        l.connect(lg); lg.connect(g.gain); l.start(); extra.push(l);
      }
      s.start(0, Math.random() * 3.5);
      return { stop: function () { try { s.stop(); } catch (e) {} extra.forEach(function (x) { try { x.stop(); } catch (e) {} }); } };
    }

    // ---------- Sounds that come and go ----------
    var EV = {
      gull: function (to, t, p) { var n = Math.floor(rnd(2, 4)), b = rnd(1300, 1700); for (var i = 0; i < n; i++) tn(to, t + i * rnd(0.32, 0.45), { wave: "triangle", f: b, f2: b * 1.45, f3: b * 0.9, glide: 0.12, att: 0.03, dur: 0.12, rel: 0.12, vol: 0.05, pan: p, vib: 28, vibDepth: 60 }); },
      lap: function (to, t, p) { nz(to, t, { type: "lowpass", f: rnd(350, 600), f2: 200, att: rnd(0.15, 0.3), dur: 0.1, rel: rnd(0.4, 0.8), vol: rnd(0.08, 0.14), pan: p }); },
      creak: function (to, t, p) { var f = rnd(70, 130); tn(to, t, { wave: "sawtooth", f: f, f2: f * rnd(0.7, 1.4), att: 0.08, dur: rnd(0.2, 0.5), rel: 0.15, vol: 0.035, pan: p, lp: 700, vib: rnd(12, 25), vibDepth: f * 0.15 }); },
      clink: function (to, t, p) { var b = rnd(2300, 3300); [1, 1.47, 2.09].forEach(function (m, i) { tn(to, t, { f: b * m, att: 0.002, dur: 0, rel: 0.35 - i * 0.08, vol: 0.03 / (i + 1), pan: p }); }); if (Math.random() < 0.5) EV.clink1(to, t + rnd(0.08, 0.18), p); },
      clink1: function (to, t, p) { var b = rnd(2300, 3300); tn(to, t, { f: b, att: 0.002, dur: 0, rel: 0.25, vol: 0.022, pan: p }); },
      coins: function (to, t, p) { var n = Math.floor(rnd(4, 9)); for (var i = 0; i < n; i++) { var b = rnd(3000, 4600); tn(to, t + i * rnd(0.05, 0.12), { f: b, att: 0.001, dur: 0, rel: 0.18, vol: 0.025, pan: p }); tn(to, t + i * 0.09, { f: b * 1.6, att: 0.001, dur: 0, rel: 0.1, vol: 0.01, pan: p }); } },
      tick: function (to, t, p) { nz(to, t, { type: "bandpass", f: 3200, q: 4, att: 0.001, dur: 0, rel: 0.02, vol: 0.03, pan: p }); nz(to, t + 1.0, { type: "bandpass", f: 2100, q: 4, att: 0.001, dur: 0, rel: 0.025, vol: 0.03, pan: p }); },
      quill: function (to, t, p) { var n = Math.floor(rnd(3, 7)); for (var i = 0; i < n; i++) nz(to, t + i * rnd(0.12, 0.22), { type: "bandpass", f: rnd(4500, 7000), q: 2, att: 0.02, dur: rnd(0.03, 0.09), rel: 0.03, vol: 0.025, pan: p }); },
      crackle: function (to, t, p) { var n = Math.floor(rnd(2, 7)); for (var i = 0; i < n; i++) nz(to, t + rnd(0, 0.5), { type: "highpass", f: rnd(1500, 4000), att: 0.0005, dur: 0, rel: rnd(0.005, 0.02), vol: rnd(0.03, 0.09), pan: p + rnd(-0.1, 0.1) }); },
      pop: function (to, t, p) { nz(to, t, { type: "bandpass", f: rnd(500, 1200), q: 1.5, att: 0.001, dur: 0, rel: 0.06, vol: 0.09, pan: p }); },
      babble: function (to, t, p) { // a few syllables of someone talking at another table
        var f0 = pick([105, 120, 140, 170, 210, 230]), n = Math.floor(rnd(2, 6)), tt = t;
        for (var i = 0; i < n; i++) { var v = pick(VOWELS), d = rnd(0.08, 0.18); syl(to, tt, { f0: f0 * rnd(0.9, 1.15), f1: v[0], f2: v[1], dur: d, vol: rnd(0.012, 0.025), pan: p, bend: rnd(0.85, 1.05) }); tt += d + rnd(0.05, 0.12); }
      },
      laugh: function (to, t, p) { var f0 = pick([130, 160, 200, 240]), n = Math.floor(rnd(4, 7)); for (var i = 0; i < n; i++) syl(to, t + i * rnd(0.15, 0.19), { f0: f0 * (1.1 - i * 0.03), f1: 750, f2: 1250, att: 0.01, dur: 0.07, rel: 0.06, vol: 0.05 * (1 - i * 0.1), pan: p, bend: 0.8 }); },
      shout: function (to, t, p) { var v = pick(VOWELS), f0 = pick([130, 150, 180]); syl(to, t, { f0: f0, f1: v[0], f2: v[1], att: 0.03, dur: rnd(0.2, 0.4), rel: 0.15, vol: 0.04, pan: p, bend: 0.75 }); },
      parrot: function (to, t, p) { for (var i = 0; i < 2; i++) { var b = rnd(900, 1300); tn(to, t + i * 0.28, { wave: "sawtooth", f: b, f2: b * 1.9, f3: b * 1.1, glide: 0.08, att: 0.01, dur: 0.1, rel: 0.06, vol: 0.02, pan: p, lp: 3500 }); } },
      step: function (to, t, p, n, gap) { n = n || 4; gap = gap || rnd(0.45, 0.6); for (var i = 0; i < n; i++) nz(to, t + i * gap, { type: "lowpass", f: rnd(250, 450), att: 0.003, dur: 0.02, rel: 0.07, vol: 0.12, pan: p }); },
      march: function (to, t, p) { EV.step(to, t, p, 8, 0.32); EV.step(to, t + 0.06, p + 0.1, 8, 0.32); },
      hammer: function (to, t, p) { var n = Math.floor(rnd(3, 6)); for (var i = 0; i < n; i++) { var tt = t + i * rnd(0.4, 0.55); nz(to, tt, { type: "bandpass", f: 2200, q: 2, att: 0.001, dur: 0, rel: 0.05, vol: 0.08, pan: p }); tn(to, tt, { f: 190, f2: 120, att: 0.001, dur: 0, rel: 0.12, vol: 0.08, pan: p }); } },
      saw: function (to, t, p) { var n = Math.floor(rnd(5, 9)); for (var i = 0; i < n; i++) nz(to, t + i * 0.32, { type: "bandpass", f: i % 2 ? 2400 : 1900, q: 2, att: 0.08, dur: 0.1, rel: 0.08, vol: 0.035, pan: p }); },
      bell: function (to, t, p) { for (var k = 0; k < 3; k++) [1, 2, 2.4, 3, 4.2].forEach(function (m, i) { tn(to, t + k * 2.2, { f: 392 * m, att: 0.005, dur: 0, rel: 2.4 - i * 0.35, vol: 0.02 / (i + 1), pan: p }); }); },
      cart: function (to, t, p) { nz(to, t, { type: "lowpass", f: 160, att: 0.8, dur: 2, rel: 1.2, vol: 0.09, pan: p }); for (var i = 0; i < 4; i++) EV.creak(to, t + 0.5 + i * rnd(0.5, 0.8), p); },
      crate: function (to, t, p) { nz(to, t, { type: "lowpass", f: 300, att: 0.002, dur: 0.03, rel: 0.15, vol: 0.16, pan: p }); nz(to, t + 0.01, { type: "bandpass", f: 900, att: 0.002, dur: 0, rel: 0.08, vol: 0.05, pan: p }); },
      dog: function (to, t, p) { var n = Math.floor(rnd(2, 4)); for (var i = 0; i < n; i++) syl(to, t + i * rnd(0.3, 0.45), { f0: rnd(320, 420), f1: 900, f2: 1500, att: 0.01, dur: 0.07, rel: 0.08, vol: 0.02, pan: p, bend: 0.7 }); },
      cricket: function (to, t, p) { var f = rnd(4200, 5000), n = Math.floor(rnd(3, 6)); for (var k = 0; k < 2; k++) for (var i = 0; i < n; i++) tn(to, t + k * 0.5 + i * 0.045, { f: f, att: 0.004, dur: 0.012, rel: 0.01, vol: 0.012, pan: p }); },
      nightbird: function (to, t, p) { var b = rnd(1800, 2400); tn(to, t, { f: b, f2: b * 1.25, f3: b * 1.05, att: 0.05, dur: 0.25, rel: 0.15, vol: 0.025, pan: p }); tn(to, t + 0.6, { f: b * 1.1, f2: b * 0.85, att: 0.05, dur: 0.2, rel: 0.15, vol: 0.02, pan: p }); },
      songbird: function (to, t, p) { var b = rnd(2500, 3800), n = Math.floor(rnd(3, 7)); for (var i = 0; i < n; i++) tn(to, t + i * rnd(0.09, 0.15), { f: b * rnd(0.85, 1.25), f2: b * rnd(0.9, 1.3), att: 0.01, dur: 0.04, rel: 0.04, vol: 0.016, pan: p }); },
      jungle: function (to, t, p) { if (Math.random() < 0.5) { var b = rnd(700, 1100); for (var i = 0; i < 3; i++) tn(to, t + i * 0.35, { wave: "triangle", f: b, f2: b * 1.6, att: 0.02, dur: 0.12, rel: 0.1, vol: 0.03, pan: p }); } else EV.songbird(to, t, p); },
      horse: function (to, t, p) { tn(to, t, { wave: "sawtooth", f: 700, f2: 1100, f3: 500, att: 0.05, dur: 0.6, rel: 0.3, vol: 0.02, pan: p, lp: 2200, vib: 11, vibDepth: 70 }); },
      flapburst: function (to, t, p) { for (var i = 0; i < 6; i++) nz(to, t + i * 0.11, { type: "bandpass", f: 1400, q: 1, att: 0.01, dur: 0.03, rel: 0.05, vol: 0.04, pan: p }); },
      boom: function (to, t, p) { tn(to, t, { f: 60, f2: 35, att: 0.01, dur: 0.1, rel: 1.4, vol: 0.12, pan: p }); nz(to, t, { type: "lowpass", f: 400, f2: 120, att: 0.005, dur: 0.1, rel: 1.2, vol: 0.12, pan: p }); },
      musket: function (to, t, p) { var n = Math.floor(rnd(1, 4)); for (var i = 0; i < n; i++) nz(to, t + rnd(0, 0.6), { type: "bandpass", f: 900, q: 0.8, att: 0.001, dur: 0, rel: 0.15, vol: 0.04, pan: p + rnd(-0.2, 0.2) }); },
      battlecry: function (to, t, p) { for (var i = 0; i < 6; i++) EV.shout(to, t + rnd(0, 0.5), p + rnd(-0.3, 0.3)); },
      orders: function (to, t, p) { var f0 = pick([110, 125]); syl(to, t, { f0: f0, f1: 650, f2: 1100, att: 0.02, dur: 0.18, rel: 0.05, vol: 0.05, pan: p, bend: 1.1 }); syl(to, t + 0.28, { f0: f0 * 1.1, f1: 500, f2: 900, att: 0.02, dur: 0.35, rel: 0.12, vol: 0.05, pan: p, bend: 0.75 }); },
      dig: function (to, t, p) { for (var i = 0; i < 3; i++) { nz(to, t + i * 1.1, { type: "bandpass", f: 1500, q: 0.8, att: 0.01, dur: 0.12, rel: 0.1, vol: 0.06, pan: p }); nz(to, t + i * 1.1 + 0.35, { type: "lowpass", f: 500, att: 0.01, dur: 0.15, rel: 0.2, vol: 0.06, pan: p }); } },
      drip: function (to, t, p) { tn(to, t, { f: rnd(1400, 2400), f2: rnd(2600, 3400), glide: 0.03, att: 0.002, dur: 0, rel: 0.06, vol: 0.02, pan: p }); },
      fiddle: function (to, t, p) { // a short jig phrase on a fiddle in the corner
        var D = 293.66, tunes = [[0, 4, 7, 12, 7, 4, 5, 9, 12, 9, 7, 4, 2, 4, 0, 0], [7, 9, 11, 12, 11, 9, 7, 4, 5, 7, 4, 2, 0, 2, 4, 0], [12, 11, 9, 7, 9, 7, 4, 2, 4, 5, 7, 9, 7, 4, 2, 0]];
        var tune = pick(tunes), beat = 0.17;
        tune.forEach(function (st, i) { var f = D * Math.pow(2, st / 12), long = i % 3 === 2; tn(to, t + i * beat, { wave: "sawtooth", f: f, att: 0.02, dur: (long ? 1.6 : 0.8) * beat - 0.04, rel: 0.06, vol: 0.018, pan: p, lp: 2600, vib: 5.5, vibDepth: f * 0.006 }); });
      }
    };

    // ---------- The places ----------
    // loops: steady sound beds. ev: [sound, min seconds, max seconds, pan range, condition]
    var day = function (m) { return !m.night; }, night = function (m) { return m.night; };
    var coast = function (m) { return m.coast > 0.25 && !m.night && !m.storm; };
    var storm = function (m) { return m.storm; };
    var PLACES = {
      title: { loops: [{ f: 450, vol: 0.07, lfo: 0.11, depth: 0.6 }], ev: [["gull", 5, 12, [-0.7, 0.7]], ["lap", 1.5, 3.5, [-0.4, 0.4]]] },
      sea: { loops: [], ev: [["creak", 3, 7, [-0.5, 0.5]], ["gull", 6, 14, [-0.8, 0.8], coast], ["drip", 0.15, 0.4, [-0.8, 0.8], storm], ["creak", 1.5, 3, [-0.6, 0.6], storm], ["flapburst", 4, 9, [-0.3, 0.3], storm]],
             stormLoops: [{ type: "highpass", f: 2800, vol: 0.06 }, { type: "lowpass", f: 300, vol: 0.06, lfo: 0.2, depth: 0.5 }] },
      harbor: { loops: [{ f: 450, vol: 0.06, lfo: 0.15, depth: 0.5, pan: 0.3 }, { type: "bandpass", f: 500, q: 0.8, vol: 0.012, lfo: 0.4, depth: 0.4, pan: -0.3 }],
                ev: [["gull", 4, 10, [-0.8, 0.8], day], ["lap", 1.2, 3, [0, 0.7]], ["shout", 4, 9, [-0.7, 0.2], day], ["babble", 1.2, 3, [-0.8, 0.4], day], ["cart", 14, 26, [-0.8, 0.8], day], ["crate", 5, 11, [-0.6, 0.3], day], ["bell", 45, 80, [-0.2, 0.2], day], ["creak", 3, 7, [0.2, 0.8]], ["cricket", 1, 2.5, [-0.8, 0.8], night], ["dog", 20, 40, [-0.8, 0.8], night]] },
      sneak: { loops: [{ type: "lowpass", f: 700, vol: 0.025, lfo: 0.13, depth: 0.6 }],
               ev: [["cricket", 0.5, 1.6, [-0.9, 0.9]], ["dog", 10, 22, [-0.9, 0.9]], ["step", 9, 18, [-0.5, 0.5]], ["march", 22, 40, [-0.9, 0.9]], ["nightbird", 8, 16, [-0.8, 0.8]]] },
      tavern: { loops: [{ type: "bandpass", f: 450, q: 0.7, vol: 0.035, lfo: 0.3, depth: 0.35 }, { type: "lowpass", f: 180, vol: 0.06, pan: 0.6 }],
                ev: [["babble", 0.25, 0.8, [-0.9, 0.9]], ["laugh", 4, 10, [-0.8, 0.8]], ["clink", 1.5, 4, [-0.8, 0.8]], ["crackle", 0.3, 1.2, [0.5, 0.8]], ["pop", 3, 8, [0.5, 0.8]], ["fiddle", 9, 16, [-0.6, -0.4]], ["parrot", 18, 35, [-0.5, -0.2]], ["crate", 10, 20, [-0.5, 0.5]]] },
      governor: { loops: [{ type: "lowpass", f: 220, vol: 0.02 }],
                  ev: [["tick", 2, 2, [0.4, 0.4]], ["quill", 4, 9, [-0.1, 0.1]], ["step", 14, 28, [0.4, 0.8]], ["lap", 6, 12, [-0.8, -0.6]], ["gull", 20, 40, [-0.9, -0.7], day]] },
      daughter: { loops: [{ type: "lowpass", f: 600, vol: 0.03, lfo: 0.09, depth: 0.6 }, { type: "lowpass", f: 380, vol: 0.035, lfo: 0.12, depth: 0.5, pan: 0.2 }],
                  ev: [["cricket", 0.4, 1.2, [-0.9, 0.9], night], ["nightbird", 6, 12, [-0.8, 0.8], night], ["songbird", 3, 8, [-0.8, 0.8], day], ["cricket", 1.5, 3, [-0.9, 0.9], day]] },
      merchant: { loops: [{ type: "bandpass", f: 500, q: 0.8, vol: 0.015, lfo: 0.35, depth: 0.4 }],
                  ev: [["coins", 5, 11, [-0.2, 0.3]], ["crate", 4, 9, [-0.7, -0.2]], ["babble", 2, 5, [-0.7, 0.7]], ["step", 9, 18, [-0.7, 0.7]], ["gull", 14, 28, [-0.8, 0.8], day]] },
      shipwright: { loops: [{ f: 420, vol: 0.06, lfo: 0.13, depth: 0.6 }],
                    ev: [["hammer", 3, 7, [-0.6, 0.2]], ["saw", 8, 15, [0.1, 0.6]], ["gull", 5, 11, [-0.8, 0.8], day], ["shout", 7, 14, [-0.7, 0.7], day], ["creak", 6, 12, [-0.3, 0.3]], ["crate", 7, 14, [-0.6, 0.6]]] },
      bank: { loops: [{ type: "lowpass", f: 200, vol: 0.018 }],
              ev: [["tick", 2, 2, [-0.5, -0.5]], ["coins", 3, 7, [0, 0.3]], ["quill", 6, 12, [0.1, 0.3]], ["babble", 5, 10, [-0.6, 0.6]]] },
      gates: { loops: [{ type: "bandpass", f: 700, q: 0.6, vol: 0.04, lfo: 0.2, depth: 0.6 }, { type: "bandpass", f: 1600, q: 1, vol: 0.012, lfo: 7.5, depth: 0.7, pan: 0.2 }],
               ev: [["march", 10, 20, [-0.6, 0.6]], ["orders", 7, 15, [-0.5, 0.5]], ["horse", 20, 40, [-0.8, 0.8]], ["songbird", 8, 16, [-0.9, 0.9], day], ["cricket", 1, 2.5, [-0.9, 0.9], night]] },
      cabin: { loops: [{ type: "lowpass", f: 260, vol: 0.06, lfo: 0.1, depth: 0.7 }],
               ev: [["creak", 2, 5, [-0.7, 0.7]], ["creak", 4, 8, [0.2, 0.6]], ["lap", 3, 6, [-0.9, 0.9]], ["drip", 0.2, 0.5, [-0.8, 0.8], storm]] },
      seabattle: { loops: [{ type: "bandpass", f: 900, q: 0.6, vol: 0.03, lfo: 0.25, depth: 0.5 }],
                   ev: [["orders", 3, 7, [-0.5, 0.5]], ["shout", 1.5, 4, [-0.7, 0.7]], ["creak", 2, 4, [-0.6, 0.6]], ["flapburst", 5, 10, [-0.3, 0.3]]] },
      fort: { loops: [{ type: "bandpass", f: 650, q: 0.9, vol: 0.05, lfo: 0.12, depth: 0.6, pan: 0.4 }],
              ev: [["orders", 3, 7, [-0.5, 0.5]], ["shout", 2, 5, [-0.7, 0.7]], ["creak", 2, 5, [-0.6, 0.6]], ["gull", 10, 20, [-0.8, 0.8], day]] },
      land: { loops: [{ type: "bandpass", f: 800, q: 0.5, vol: 0.035, lfo: 0.15, depth: 0.6 }],
              ev: [["battlecry", 5, 10, [-0.8, 0.8]], ["horse", 12, 24, [0.4, 0.9]], ["musket", 4, 9, [0.3, 0.9]], ["orders", 6, 12, [-0.6, -0.2]], ["songbird", 10, 20, [-0.9, 0.9], day]] },
      trek: { loops: [{ type: "bandpass", f: 3200, q: 2, vol: 0.006, lfo: 0.5, depth: 0.5 }, { type: "lowpass", f: 600, vol: 0.025, lfo: 0.1, depth: 0.6 }],
              ev: [["jungle", 2, 5, [-0.9, 0.9], day], ["songbird", 3, 7, [-0.9, 0.9], day], ["step", 4, 8, [-0.2, 0.2]], ["cricket", 0.5, 1.5, [-0.9, 0.9], night], ["nightbird", 7, 14, [-0.8, 0.8], night]] },
      dig: { loops: [{ type: "lowpass", f: 600, vol: 0.025, lfo: 0.1, depth: 0.6 }], ev: [["dig", 3.5, 5, [-0.1, 0.1]], ["jungle", 3, 7, [-0.9, 0.9], day], ["cricket", 1, 2, [-0.9, 0.9], night]] },
      duel_deck: { loops: [{ f: 420, vol: 0.05, lfo: 0.12, depth: 0.6 }, { type: "bandpass", f: 450, q: 0.8, vol: 0.012, lfo: 0.3, depth: 0.4 }],
                   ev: [["creak", 2.5, 6, [-0.7, 0.7]], ["babble", 1, 2.5, [-0.9, 0.9]], ["lap", 2, 4, [-0.9, 0.9]]] },
      duel_tavern: { loops: [{ type: "bandpass", f: 450, q: 0.7, vol: 0.03, lfo: 0.3, depth: 0.35 }, { type: "lowpass", f: 180, vol: 0.05, pan: 0.6 }],
                     ev: [["babble", 0.4, 1.1, [-0.9, 0.9]], ["crackle", 0.3, 1.2, [0.5, 0.8]], ["clink", 4, 9, [-0.8, 0.8]], ["parrot", 15, 30, [-0.5, -0.2]]] },
      duel_town: { loops: [{ type: "bandpass", f: 700, q: 0.6, vol: 0.035, lfo: 0.2, depth: 0.6 }, { type: "bandpass", f: 450, q: 0.8, vol: 0.012, lfo: 0.3, depth: 0.4 }],
                   ev: [["babble", 0.8, 2, [-0.9, 0.9]], ["dog", 15, 30, [-0.9, 0.9]], ["songbird", 6, 12, [-0.9, 0.9], day]] }
    };

    // ---------- Running the places ----------
    function placeObj(name) {
      if (!places[name]) {
        var g = ac.createGain(); g.gain.value = 0; g.connect(bus);
        places[name] = { gain: g, loops: [], stormLoops: [], next: {}, live: false, stopAt: 0 };
      }
      return places[name];
    }
    function startLoops(name) {
      var P = placeObj(name), def = PLACES[name];
      if (P.live) return; P.live = true;
      P.loops = (def.loops || []).map(function (s) { return loopNode(s, P.gain); });
    }
    function stopLoops(name) {
      var P = places[name]; if (!P || !P.live) return;
      P.loops.concat(P.stormLoops).forEach(function (l) { l.stop(); }); P.loops = []; P.stormLoops = []; P.live = false;
    }
    function setPlace(name) {
      if (!PLACES[name]) name = null;
      if (name === current) return;
      var now = ac.currentTime;
      if (current && places[current]) { var old = places[current]; old.gain.gain.setTargetAtTime(0, now, 0.5); old.stopAt = now + 3.5; }
      current = name;
      if (!name) return;
      startLoops(name);
      var P = places[name]; P.stopAt = 0;
      P.gain.gain.setTargetAtTime(1, now, 0.6);
      // stagger the first sounds so a new place doesn't start with everything at once
      P.next = {};
      PLACES[name].ev.forEach(function (e, i) { P.next[i] = now + rnd(0.3, Math.min(e[1], 4) + 0.5); });
    }
    function tick(at) {
      var now = at === undefined ? ac.currentTime : at;
      Object.keys(places).forEach(function (n) { var P = places[n]; if (n !== current && P.live && P.stopAt && now > P.stopAt) stopLoops(n); });
      if (!current || !on || LEVELS[level] === 0) return;
      var P = places[current], def = PLACES[current];
      // storm layer at sea and in the cabin
      if (def.stormLoops) {
        if (mods.storm && !P.stormLoops.length) P.stormLoops = def.stormLoops.map(function (s) { return loopNode(s, P.gain); });
        if (!mods.storm && P.stormLoops.length) { P.stormLoops.forEach(function (l) { l.stop(); }); P.stormLoops = []; }
      }
      def.ev.forEach(function (e, i) {
        if (now < P.next[i]) return;
        P.next[i] = now + rnd(e[1], e[2]);
        if (e[4] && !e[4](mods)) return;
        try { EV[e[0]](P.gain, now + 0.05, rnd(e[3][0], e[3][1])); } catch (err) {}
      });
    }
    timer = setInterval(tick, 150);
    applyBus(0.5);

    return {
      setPlace: setPlace,
      place: function () { return current; },
      setMods: function (m) { for (var k in m) mods[k] = m[k]; },
      setOn: function (v) { if (on === !!v) return; on = !!v; applyBus(0.3); },
      duckFor: function (secs) {
        duckUntil = Math.max(duckUntil, ac.currentTime + secs);
        applyBus(0.12);
        setTimeout(function () { applyBus(0.7); }, secs * 1000 + 30);
      },
      duck: function (text) {
        var secs = Math.max(1.2, Math.min(9, String(text || "").length * 0.06));
        duckUntil = Math.max(duckUntil, ac.currentTime + secs);
        applyBus(0.12);
        setTimeout(function () { applyBus(0.7); }, secs * 1000 + 30);
      },
      react: function (kind) { // crowd reactions in the duel
        if (!current || !on || LEVELS[level] === 0) return;
        var to = places[current].gain, t = ac.currentTime + 0.05;
        if (kind === "gasp") for (var i = 0; i < 5; i++) syl(to, t + rnd(0, 0.15), { f0: rnd(140, 260), f1: 570, f2: 840, att: 0.04, dur: rnd(0.15, 0.3), rel: 0.15, vol: 0.02, pan: rnd(-0.8, 0.8), bend: 0.8 });
        if (kind === "jeer") for (var j = 0; j < 4; j++) EV.shout(to, t + rnd(0, 0.4), rnd(-0.8, 0.8));
      },
      level: function () { return level; },
      levelName: function () { return NAMES[level]; },
      setLevel: function (i) { level = Math.max(0, Math.min(3, i)); store(String(level)); applyBus(0.2); return NAMES[level]; },
      cycle: function () { level = (level + 1) % 4; store(String(level)); applyBus(0.2); return NAMES[level]; },
      PLACES: PLACES,
      _tick: tick
    };
  }
  window.PLAmbience = { create: create, LEVEL_NAMES: NAMES };
})();
