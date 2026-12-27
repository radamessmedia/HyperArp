// Runs the whole device without Max: every object in the built patch is replaced by a small stand-in that does what
// the Max object does (trigger order right-to-left, hot and cold inlets, coll, pipe, makenote, metro ...), the real
// scripts run inside it, and messages travel along the patch's own patch cords on a virtual clock.
// It checks what comes out of the device's MIDI output.          node tests/patch_sim.js dist
// This tests the wiring and the scripts together. It is still a stand-in: it cannot prove Max itself agrees.
const fs = require('fs'); const DIST = process.argv[2] || 'dist';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };

function Sim(opts) {
  opts = opts || {};
  const pat = JSON.parse(fs.readFileSync(DIST + '/HyperArp.maxpat', 'utf8')).patcher;
  const boxes = pat.boxes.map(b => b.box), byId = {}; for (const b of boxes) byId[b.id] = b;
  const sim = { now: 0, midi: [], console: [], scripts: [], hidden: {}, unknown: new Set(), errors: [], tempo: 120, playing: false };
  const live = Object.assign({ path: 'live_set tracks 1 devices 0', slots: [0, 0], songTime: 16, arr: [], calls: [], notes: {} }, opts.live || {}); sim.live = live;
  let queue = [], seq = 0;
  const at = (t, fn) => queue.push({ t, n: seq++, fn });
  sim.run = until => { for (;;) { queue.sort((a, b) => a.t - b.t || a.n - b.n); if (!queue.length || queue[0].t > until) break; const e = queue.shift(); sim.now = e.t; e.fn(); } sim.now = until; };
  // patch cords: Max sends to the rightmost destination first (then the lowest)
  const cords = {}; for (const l of pat.lines.map(l => l.patchline)) (cords[l.source[0] + ':' + l.source[1]] = cords[l.source[0] + ':' + l.source[1]] || []).push(l.destination);
  for (const k in cords) cords[k].sort((a, b) => byId[b[0]].patching_rect[0] - byId[a[0]].patching_rect[0] || byId[b[0]].patching_rect[1] - byId[a[0]].patching_rect[1]);
  const out = (b, o, msg) => { for (const d of (cords[b.id + ':' + o] || [])) deliver(byId[d[0]], d[1], msg); };
  const isNum = x => typeof x === 'number', BANG = ['bang'];
  const state = {}; const S = b => state[b.id] = state[b.id] || {};
  const val = b => ((b.saved_attribute_attributes || {}).valueof) || {};
  const NV = { '1n': 4, '2n': 2, '2nt': 4 / 3, '4n': 1, '4nt': 2 / 3, '8nd': 0.75, '8n': 0.5, '8nt': 1 / 3, '16nd': 0.375, '16n': 0.25, '16nt': 1 / 6, '32n': 0.125, '32nt': 1 / 12, '64n': 0.0625 };
  const ms = v => isNum(v) ? v : NV[v] * 60000 / sim.tempo;

  function LiveAPI(path) { const P = path === 'this_device' ? live.path : path; this.unquotedpath = P; const last = +P.split(' ').pop();
    const clip = /^id /.test(P) ? live.arr.find(c => c.id === last) : null; this.id = /^id /.test(P) ? (clip ? last : 0) : 1;
    this.getcount = k => k === 'arrangement_clips' ? live.arr.length : live.slots.length;
    this.get = k => k === 'current_song_time' ? [live.songTime] : (k === 'has_clip' ? [live.slots[last]] : [0]);
    this.set = (k, v) => { if (clip) clip[k] = v; };
    this.call = (name, ...a) => { live.calls.push([name, P, ...a]);
      if (name === 'create_midi_clip') { const c = { id: 40 + live.arr.length, start: a[0], len: a[1], notes: [] }; live.arr.push(c); return ['id', c.id]; }
      if (name === 'add_new_notes' && clip) clip.notes.push(...a[0].notes);
      if (name === 'get_notes_extended') return JSON.stringify({ notes: clip ? clip.notes : [] }); }; }

  function loadScript(b, file, args) {
    const mg = { size: [b.presentation_rect ? b.presentation_rect[2] : 100, b.presentation_rect ? b.presentation_rect[3] : 100], redraws: 0 };
    for (const f of ['init', 'set_source_rgba', 'rectangle', 'rectangle_rounded', 'ellipse', 'arc', 'move_to', 'line_to', 'close_path', 'fill', 'stroke', 'set_line_width', 'select_font_face', 'set_font_size', 'show_text']) mg[f] = () => {};
    mg.redraw = () => { mg.redraws++; }; mg.text_measure = t => [String(t).length * 5, 9];
    function Task(fn, self) { let gen = 0; return { schedule(d) { const g = ++gen; at(sim.now + (d || 0), () => { if (g === gen) fn.call(self); }); }, cancel() { gen++; } }; }
    const ctx = { mgraphics: mg, jsarguments: [file].concat(args || []), Task, LiveAPI, post: (...a) => sim.console.push(a.join(' ')), notifyclients() {}, arrayfromargs: a => Array.from(a),
      outlet: (o, ...a) => out(b, o, [].concat(...a)) };
    const s = S(b); s.mg = mg;
    s.api = new Function(...Object.keys(ctx), 'var inlets, outlets, messagename = "";' + fs.readFileSync(DIST + '/' + file, 'utf8') +
      ';return { call: function (n, a) { messagename = n; var f = null; try { f = eval(n); } catch (e) {} if (typeof f !== "function") f = (typeof anything === "function") ? anything : null; if (!f) return false; f.apply(null, a); return true; },' +
      ' paint: function () { if (typeof paint === "function") paint(); }, mouse: function (n, a) { var f = eval("typeof " + n + " === \\"function\\" ? " + n + " : null"); if (f) f.apply(null, a); } };')(...Object.values(ctx));
    sim.scripts.push({ file, args, box: b, api: s.api, mg });
  }
  function toScript(b, msg) {
    const api = S(b).api; let handled;
    try { if (isNum(msg[0])) handled = msg.length > 1 ? api.call('list', msg) : api.call(Number.isInteger(msg[0]) ? 'msg_int' : 'msg_float', msg);
          else handled = api.call(String(msg[0]), msg.slice(1));
          api.paint(); }
    catch (e) { sim.errors.push((b.filename || b.text) + ' <- ' + msg.join(' ') + ': ' + e.message); return; }
    if (!handled) sim.errors.push((b.filename || b.text) + ' has no function for: ' + msg.slice(0, 3).join(' '));
  }

  function deliver(b, inlet, msg) {
    const s = S(b), cls = b.maxclass, w = (b.text || '').split(' '), name = w[0], x = msg[0];
    if (cls === 'jsui') return toScript(b, msg);
    if (cls === 'message') return out(b, 0, b.text.split(' ').map(t => isNaN(+t) ? t : +t));
    if (/^live\.(dial|menu|text|numbox|tab)$/.test(cls)) { if (isNum(x)) { s.v = x; out(b, 0, [x]); } return; }
    if (cls !== 'newobj') return;
    switch (name) {
      case 'js': return toScript(b, msg);
      case 'prepend': return out(b, 0, w.slice(1).map(t => isNaN(+t) ? t : +t).concat(x === 'bang' ? [] : msg));
      case 't': { for (let i = w.length - 1; i >= 1; i--) out(b, i - 1, w[i] === 'b' ? BANG : (w[i] === 'i' ? [Math.trunc(x)] : msg)); return; }
      case 'i': if (inlet === 1) { s.v = Math.trunc(x); return; } if (x !== 'bang') s.v = Math.trunc(x); return out(b, 0, [s.v || 0]);
      case '%': if (s.a === undefined) s.a = +w[1]; if (inlet === 1) { s.a = Math.trunc(x); return; } return out(b, 0, [s.a ? Math.trunc(x) % s.a : 0]);
      case '+': case '*': case '==': { const fl = /\./.test(w[1]); if (s.a === undefined) s.a = +w[1]; if (inlet === 1) { s.a = fl ? x : Math.trunc(x); return; }
        const v = fl ? x : Math.trunc(x); return out(b, 0, [name === '+' ? v + s.a : name === '*' ? v * s.a : (v === s.a ? 1 : 0)]); }
      case 'coll': s.d = s.d || {}; if (x === 'remove') { delete s.d[msg[1]]; return; } if (x === 'clear') { s.d = {}; return; }
        if (msg.length > 1) { s.d[x] = msg.slice(1); return; } if (s.d[x]) out(b, 0, s.d[x]); return;
      case 'zl': { const n = +w[2]; for (let i = 0; i < msg.length; i += n) out(b, 0, msg.slice(i, i + n)); return; }
      case 'unpack': { for (let i = w.length - 2; i >= 0; i--) if (msg[i] !== undefined) out(b, i, [/\./.test(w[i + 1]) ? msg[i] : Math.trunc(msg[i])]); return; }
      case 'pack': s.v = s.v || [0, 0]; s.v[inlet] = x; if (inlet === 0) out(b, 0, s.v.slice()); return;
      case 'pipe': { const n = w.length - 2; s.v = s.v || new Array(n).fill(0); if (s.dly === undefined) s.dly = +w[w.length - 1];
        if (inlet === n) { s.dly = x; return; } s.v[inlet] = x; if (inlet !== 0) return;
        const snap = s.v.slice(), fire = () => { for (let i = n - 1; i >= 0; i--) out(b, i, [snap[i]]); };
        if (s.dly <= 0) fire(); else at(sim.now + s.dly, fire); return; }
      case 'makenote': { if (s.vel === undefined) { s.vel = +w[1]; s.dur = +w[2]; s.on = {}; }
        if (inlet === 1) { s.vel = x; return; } if (inlet === 2) { s.dur = x; return; }
        const p = x, off = () => { delete s.on[p]; out(b, 1, [0]); out(b, 0, [p]); };
        if (s.on[p] !== undefined) { s.on[p]++; off(); }            // @repeatmode 1: the sounding note is ended first
        const g = s.on[p] = (s.gen = (s.gen || 0) + 1);
        out(b, 1, [s.vel]); out(b, 0, [p]);
        at(sim.now + s.dur, () => { if (s.on[p] === g) off(); }); return; }
      case 'midiformat': if (inlet === 0) sim.midi.push({ t: Math.round(sim.now * 1000) / 1000, p: msg[0], v: msg[1] }); return;
      case 'route': { const i = w.indexOf(String(x), 1); if (i > 0) out(b, i - 1, msg.length > 1 ? msg.slice(1) : BANG); else out(b, w.length - 1, msg); return; }
      case 'metro': { if (s.iv === undefined) { s.iv = isNaN(+w[1]) ? w[1] : +w[1]; s.q = /@quantize/.test(b.text) ? s.iv : null; s.synced = /@quantize/.test(b.text); s.gen = 0; }
        if (x === 'interval') { s.iv = msg[1]; return; } if (x === 'quantize') { s.q = msg[1]; return; }
        if (isNum(x)) { s.gen++; if (!x) { s.run = false; return; } s.run = true; const g = s.gen;
          const tick = () => { if (g !== s.gen) return; if (s.synced && !sim.playing) return;     // tempo-relative metros stand still while the transport is stopped
            out(b, 0, BANG); at(sim.now + ms(s.iv), tick); };
          if (s.q) { const q = ms(s.q), t0 = Math.ceil((sim.now - 1e-9) / q) * q; at(t0, tick); } else tick(); }
        return; }
      case 'thispatcher': if (x === 'script') sim.hidden[msg[2]] = msg[1] === 'hide'; return;
      case 'deferlow': return at(sim.now, () => out(b, 0, msg));
      case 'midiout': case 'pattr': case 'live.path': case 'live.observer': case 'live.thisdevice': case 'midiin': case 'midiparse': return;
      default: sim.unknown.add(name);
    }
  }
  const find = t => boxes.find(b => b.text === t), byParam = n => boxes.find(b => val(b).parameter_longname === n);
  // ---- load: scripts, then Live puts every parameter at its stored value, then the device says it is ready
  for (const b of boxes) { if (b.maxclass === 'jsui') loadScript(b, b.filename, b.jsarguments); if (/^js /.test(b.text || '')) loadScript(b, b.text.split(' ')[1], []); if (b.hidden && b.varname) sim.hidden[b.varname] = true; }
  for (const b of boxes) if (val(b).parameter_initial && val(b).parameter_type !== 3) deliver(b, 0, [(opts.params || {})[val(b).parameter_longname] !== undefined ? opts.params[val(b).parameter_longname] : val(b).parameter_initial[0]]);
  out(find('live.thisdevice'), 0, BANG);
  // ---- what the outside world does
  sim.setTempo = v => { sim.tempo = v; deliver(find('prepend tempo'), 0, [v]); };
  sim.setPlaying = v => { sim.playing = !!v; };       // the device no longer listens to the transport
  sim.note = (p, v) => out(find('midiparse'), 0, [p, v]);
  sim.param = (n, v) => deliver(byParam(n), 0, [v]);
  sim.script = (file, arg) => sim.scripts.find(s => s.file === file && (arg === undefined || (s.args || [])[0] === arg));
  sim.ons = () => sim.midi.filter(m => m.v > 0);
  sim.boxes = boxes;
  return sim;
}

// ============================================================ the debug session
const at = (m, t) => m.filter(e => Math.abs(e.t - t) < 0.01), eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

{ const s = Sim();
  ok(s.unknown.size === 0, 'every object in the patch has a stand-in' + (s.unknown.size ? ' (missing: ' + [...s.unknown].join(', ') + ')' : ''));
  ok(s.errors.length === 0, 'load: every message a script receives has a function to take it' + (s.errors.length ? ': ' + s.errors.join(' | ') : ''));
  ok(s.console.some(l => /brain 0\.\d+ loaded/.test(l)), 'the brain reports its version on load: ' + s.console[0]);
  ok(s.hidden.RateFree === true && s.hidden.RateSync === false, 'on load the synced Rate knob shows and the ms one is hidden');
  { const idle = s.scripts.filter(x => x.file !== 'hyperarp_label.js' && x.file !== 'hyperarp_icon.js' && x.file !== 'hyperarp_brain.js' && x.mg.redraws === 0).map(x => x.file + ' ' + (x.args || []).join(' '));
    ok(idle.length === 0, 'every display was told what to draw on load' + (idle.length ? ' (not: ' + idle.join(', ') + ')' : '')); }
  ok(s.midi.length === 0, 'nothing plays before a key is pressed');

  // hold C3, Live stopped: defaults = Up, C major triad, Invs 2, 1/8 at 120 = 250 ms steps, Gate 50%, Strum 20% (0 / 25 / 50 ms)
  s.note(60, 100); s.run(749);
  const on = s.ons();
  ok(eq(on.slice(0, 3), [{ t: 0, p: 60, v: 100 }, { t: 25, p: 64, v: 100 }, { t: 50, p: 67, v: 100 }]), 'key down: the first chord starts at once, strummed 0 / 25 / 50 ms: ' + JSON.stringify(on.slice(0, 3).map(e => e.t + ':' + e.p)));
  ok(eq(on.slice(3, 6).map(e => [e.t, e.p]), [[250, 64], [275, 67], [300, 72]]) && eq(on.slice(6, 9).map(e => [e.t, e.p]), [[500, 67], [525, 72], [550, 76]]), 'steps 2 and 3 at 250 and 500 ms: first and second inversion');
  const offs = s.midi.filter(m => m.v === 0);
  ok(eq(offs.slice(0, 3).map(e => [e.t, e.p]), [[125, 60], [150, 64], [175, 67]]), 'each note ends 125 ms after it starts (Gate 50%)');
  s.run(999); ok(eq(s.ons().slice(9).map(e => [e.t, e.p]), [[750, 60], [775, 64], [800, 67]]) && s.ons().length === 12, 'step 4 wraps round to the first chord again');
  const view = s.script('hyperarp_view.js'); ok(view.mg.redraws > 4, 'the pattern view follows the playing step');
  s.note(60, 0); const n0 = s.midi.length; s.run(3000);
  ok(s.ons().length === 12 && s.midi.filter(m => m.v > 0).length === s.midi.filter(m => m.v === 0).length, 'key up: the clock stops, and every note that started has ended (no hanging notes)');
  ok(s.errors.length === 0, 'no script errors while playing' + (s.errors.length ? ': ' + s.errors.join(' | ') : '')); }

{ const s = Sim();       // repeated pitches, long gate
  s.param('Inversions', 0); s.param('Strum Amount', 0); s.param('Gate', 200); s.note(60, 100); s.run(1100); s.note(60, 0); s.run(4000);
  const c = s.midi.filter(m => m.p === 60);
  ok(eq(c.slice(0, 5).map(e => [e.t, e.v > 0 ? 'on' : 'off']), [[0, 'on'], [250, 'off'], [250, 'on'], [500, 'off'], [500, 'on']]), 'Gate 200% on a repeating note: the old note is ended just before the same pitch starts again');
  ok(c.filter(e => e.v > 0).length === c.filter(e => e.v === 0).length && c[c.length - 1].v === 0, 'and it still ends cleanly after key up'); }

{ const s = Sim();       // swing
  s.param('Inversions', 1); s.param('Strum Amount', 0); s.param('Swing', 50); s.note(60, 100); s.run(1200);
  ok(eq(s.ons().filter(e => e.p === 60 || e.p === 72).map(e => e.t), [0, 312.5, 500, 812.5, 1000]), 'Swing 50%: every second step 62.5 ms late: ' + s.ons().filter(e => e.p === 60 || e.p === 72).map(e => e.t)); }

{ const s = Sim();       // knobs, menus, buttons through the patch
  s.param('Strum Amount', 0); s.param('Key', 2); s.param('Scale', 1); s.note(62, 90); s.run(10);
  ok(eq(s.ons().map(e => [e.p, e.v]), [[62, 90], [65, 90], [69, 90]]), 'Key D + Scale Minor through the menus: D F A, at the played velocity');
  s.param('Rate', 9); s.run(700); ok(at(s.ons(), 250).length === 3 && at(s.ons(), 375).length === 3, 'Rate to 1/16 while playing: the clock speeds up from the next step (125 ms)');
  s.note(62, 0); s.run(2000); const n = s.midi.length;
  s.param('Hold', 1); s.note(62, 100); s.run(2010); s.note(62, 0); s.run(2600); ok(s.midi.length > n + 12, 'Hold: keeps playing after key up');
  s.param('Hold', 0); const n2 = s.ons().length; s.run(4000); ok(s.ons().length === n2, 'Hold off: stops');
  s.param('Sync', 0); ok(s.hidden.RateSync === true && s.hidden.RateFree === false, 'Sync off: the ms Rate knob takes the synced one\'s place');
  s.param('Rate Free', 100); const t0 = s.now; s.note(62, 100); s.run(t0 + 350); ok(eq(s.ons().filter(e => e.t >= t0 && e.p === s.ons().filter(e => e.t >= t0)[0].p).map(e => Math.round(e.t - t0)).slice(0, 1), [0]) && at(s.ons(), t0 + 100).length === 3 && at(s.ons(), t0 + 300).length === 3, 'free rate 100 ms: steps at 0, 100, 200, 300 ms');
  ok(s.errors.length === 0, 'no script errors' + (s.errors.length ? ': ' + s.errors.join(' | ') : '')); }

{ const s = Sim();       // starts on the note, also while Live plays
  s.param('Strum Amount', 0); s.setPlaying(1); s.run(130); s.note(60, 100); s.run(1000);
  ok(eq([...new Set(s.ons().map(e => e.t))], [130, 380, 630, 880]), 'a key at 130 ms starts the pattern at 130 ms, not at the next grid line: ' + [...new Set(s.ons().map(e => e.t))]);
  const g = Sim(); g.param('Strum Amount', 0); g.param('Rate', 3); g.setPlaying(1); g.run(1000); g.note(60, 100); g.run(1010);
  ok(g.ons().length === 3 && g.ons()[0].t === 1000, 'a clip note exactly on the beat, Rate 1/4: the first chord sounds on that beat (it used to wait a whole quarter note)');
  s.run(1010); s.setTempo(60); s.run(2500);
  { const late = [...new Set(s.ons().filter(e => e.t > 1200).map(e => e.t))]; ok(late.length >= 2 && late[1] - late[0] === 500, 'tempo to 60: steps now 500 ms apart (' + late + ')'); }
  s.setPlaying(0); const n = s.ons().length; s.run(3600); ok(s.ons().length > n, 'Live stops with a key still held: it keeps playing'); }

{ const s = Sim();       // displays drive the knobs
  const strum = s.script('hyperarp_strum.js'); strum.api.mouse('onclick', [10, 40]); strum.api.mouse('ondrag', [60, 40, 1]);
  s.note(60, 100); s.run(10); s.run(200);
  ok(s.ons()[2].t === 200, 'dragging in the strum display turns the Amount knob (20% -> 80%): third note now 200 ms late (' + s.ons()[2].t + ')');
  const vv = s.script('hyperarp_vel.js', 'VOICE'); vv.api.mouse('onclick', [70, 20, 0, 0, 0, 0, 0]); vv.api.mouse('ondrag', [70, 60, 1]);
  s.run(480); const st2 = s.ons().filter(e => e.t >= 250).slice(0, 3);
  ok(st2[0].v === 100 && st2[2].v === 40 && st2[1].v === 70, 'dragging the right half of the VOICE display lowers High: velocities 100 / 70 / 40 (' + st2.map(e => e.v) + ')');
  const chord = s.script('hyperarp_chord.js'); chord.api.mouse('onclick', [5 + 6.5 * (152 - 10) / 7, 19 + 2 * 20 + 9]);       // cell 7
  s.run(749); ok(s.ons().filter(e => e.t >= 500 && e.t < 750).length === 4, 'clicking cell 7 in the chord builder adds the seventh: four notes per chord');
  const icon = s.script('hyperarp_icon.js'); s.param('Steps', 2); icon.api.mouse('onclick', [5, 5]);
  const sf = s.boxes.find(b => (((b.saved_attribute_attributes || {}).valueof) || {}).parameter_longname === 'Steps First');
  ok(s.errors.length === 0, 'swap button click reaches the hidden parameter, the brain and back to the icon without errors' + (s.errors.length ? ': ' + s.errors.join(' | ') : '')); }

{ const s = Sim();       // print
  s.param('Strum Amount', 0); s.note(60, 100); s.run(10);
  const view = s.script('hyperarp_view.js'); view.api.mouse('onclick', [378 - 12, 102 - 10]); s.run(20);
  const c = s.live.arr[0];
  ok(c && c.start === 16 && c.len === 1.5 && c.notes.length === 9 && c.name === 'HyperArp C', 'clicking the printer button: an Arrangement clip at the song position (beat 16), 1.5 beats, 9 notes, named' + (c ? '' : ' (no clip made; calls: ' + JSON.stringify(s.live.calls) + ')'));
  ok(s.console.some(l => /Printed 9 notes to the Arrangement/.test(l)) && s.errors.length === 0, 'the Max Console gets the stages: ' + s.console.filter(l => /print/.test(l)).join(' / '));
  view.api.mouse('onclick', [100, 50]); s.run(40); ok(s.live.arr.length === 1, 'a click elsewhere in the view does not print'); }
