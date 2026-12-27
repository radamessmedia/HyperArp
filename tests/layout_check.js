// Checks the built patch itself (no Max needed): every patch cord joins real inlets/outlets, no two Live
// parameters share a name, the brain's outlets go where its comments say, every knob reaches the brain under a
// name the brain knows, the menus match the brain's tables, nothing shown/hidden by name is missing, and no two
// controls that are visible at the same time overlap or leave the device.     node tests/layout_check.js dist
const fs = require('fs'); const DIST = process.argv[2] || 'dist';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const pat = JSON.parse(fs.readFileSync(DIST + '/HyperArp.maxpat', 'utf8')).patcher;
const boxes = pat.boxes.map(b => b.box), byId = {}; for (const b of boxes) byId[b.id] = b;
const L = pat.lines.map(l => l.patchline);
const bad = L.filter(l => { const s = byId[l.source[0]], d = byId[l.destination[0]]; return !s || !d || l.source[1] >= (s.numoutlets || 0) || l.destination[1] >= (d.numinlets || 0); });
ok(bad.length === 0, 'patch cords: ' + L.length + ', all join existing inlets and outlets' + (bad.length ? ' (bad: ' + JSON.stringify(bad.slice(0, 3)) + ')' : ''));
const val = b => ((b.saved_attribute_attributes || {}).valueof) || {};
const longs = boxes.map(b => val(b).parameter_longname).filter(Boolean); const dup = longs.filter((n, i) => longs.indexOf(n) !== i);
ok(dup.length === 0, longs.length + ' Live parameters, no duplicate names' + (dup.length ? ' (' + dup.join(', ') + ')' : ''));
ok(Object.keys(pat.parameters).filter(k => k.startsWith('obj-')).length === longs.length, 'every parameter is listed in the patcher\'s parameter table');

const brainSrc = fs.readFileSync(DIST + '/hyperarp_brain.js', 'utf8');
const brain = boxes.find(b => /^js hyperarp_brain/.test(b.text || ''));
const dest = o => L.filter(l => l.source[0] === brain.id && l.source[1] === o).map(l => { const d = byId[l.destination[0]]; return (d.text || d.filename || d.maxclass).split(' ')[0] + ':' + l.destination[1]; }).sort().join(' ');
const want = { 0: 'coll:0', 1: '%:1', 2: 'metro:0', 3: 'metro:0', 4: 'i:1 i:1', 5: '*:1', 6: 'hyperarp_view.js:0', 7: 'thispatcher:0', 8: 'hyperarp_chord.js:0', 9: 'hyperarp_strum.js:0', 10: 'hyperarp_vel.js:0', 11: 'hyperarp_vel.js:0' };
const wrong = Object.keys(want).filter(o => dest(+o) !== want[o]);
ok(wrong.length === 0 && brain.numoutlets === 12 && +brainSrc.match(/outlets = (\d+)/)[1] === 12, 'the brain\'s 12 outlets go where the script expects' + (wrong.length ? ' (wrong: ' + wrong.map(o => o + ' -> ' + dest(+o)).join('; ') + ')' : ''));

// state names the brain knows
const S = new Function(brainSrc.match(/var S = \{[\s\S]*?\};/)[0] + 'return S;')();
const preps = boxes.filter(b => /^prepend p /.test(b.text || ''));
const names = preps.map(b => b.text.split(' ')[2]);
ok(names.every(n => n in S) && Object.keys(S).every(n => names.includes(n)), names.length + ' controls reach the brain, each under a name it knows, and every brain setting has a control' + (names.filter(n => !(n in S)).concat(Object.keys(S).filter(n => !names.includes(n))).join(', ')));
// each control's default = the brain's default (so a fresh device and its displays agree before anything is touched)
const mism = [];
for (const pp of preps) { const src = L.find(l => l.destination[0] === pp.id); const v = val(byId[src.source[0]]); const n = pp.text.split(' ')[2];
  if (!v.parameter_initial_enable || v.parameter_initial[0] !== S[n]) mism.push(n + ' (knob ' + JSON.stringify(v.parameter_initial) + ', brain ' + S[n] + ')'); }
ok(mism.length === 0, 'every control\'s default is the brain\'s default' + (mism.length ? ': ' + mism.join(', ') : ''));
// menus and enum knobs match the brain's tables
const en = n => (val(boxes.find(b => val(b).parameter_longname === n)).parameter_enum || []).length;
const cnt = re => new Function(brainSrc.match(re)[0] + 'return x;'.replace('x', brainSrc.match(re)[1]))().length;
ok(en('Scale') === cnt(/var (SCALES) = \[[\s\S]*?\n\];/) && en('Rate') === cnt(/var (RATES) = \[[\s\S]*?\]\];/) && en('Step Vel Cycle') === cnt(/var (CYCLES) = \[.*?\];/) && en('Key') === 12 && en('Style') === Object.keys(new Function(brainSrc.match(/var ST = \{[\s\S]*?\};/)[0] + 'return ST;')()).length,
  'Scale, Rate, Cycle, Key and Style menus have as many entries as the brain\'s tables (' + [en('Scale'), en('Rate'), en('Step Vel Cycle'), en('Key'), en('Style')].join(', ') + ')');
const viewSrc = fs.readFileSync(DIST + '/hyperarp_view.js', 'utf8');
ok(JSON.stringify(new Function(viewSrc.match(/var SCALE_NAMES = \[[\s\S]*?\];/)[0] + 'return SCALE_NAMES;')()) === JSON.stringify(val(boxes.find(b => val(b).parameter_longname === 'Scale')).parameter_enum), 'the view\'s scale names are the Scale menu\'s');

const vars = new Set(boxes.map(b => b.varname).filter(Boolean));
const used = [...brainSrc.matchAll(/"(Rate\w+)"/g)].map(m => m[1]);
ok(used.length > 0 && used.every(n => vars.has(n)), 'everything the brain shows or hides by name exists in the patch (' + [...new Set(used)].join(', ') + ')');
const js = boxes.filter(b => b.maxclass === 'jsui').map(b => b.filename).concat(['hyperarp_brain.js']);
ok(js.every(f => fs.existsSync(DIST + '/' + f)), 'every script the patch names is in ' + DIST);
{ const view = boxes.find(b => b.filename === 'hyperarp_view.js'), dl = boxes.find(b => b.text === 'deferlow'), to = (a, b) => L.some(l => l.source[0] === a.id && l.destination[0] === b.id);
  ok(view && dl && to(view, dl) && to(dl, brain), 'Print: view -> deferlow -> brain');
  const sw = boxes.find(b => b.filename === 'hyperarp_icon.js'), sp = boxes.find(b => val(b).parameter_longname === 'Steps First'), rp = boxes.find(b => val(b).parameter_longname === 'Repeats').presentation_rect, st = boxes.find(b => val(b).parameter_longname === 'Steps').presentation_rect, r = sw.presentation_rect;
  ok(to(sw, sp) && to(sp, sw) && !sp.presentation && val(sp).parameter_initial[0] === 0, 'swap button: icon <-> hidden Steps First parameter, off by default');
  ok(r[0] >= rp[0] + rp[2] && r[0] + r[2] <= st[0] && Math.abs(r[0] + r[2] / 2 - 378) < 0.01 && r[1] > rp[1] && r[1] + r[3] < rp[1] + rp[3], 'swap button sits between the Repeat and Steps knobs, centred on the line between the two modules, level with the knobs'); }

const vis = boxes.filter(b => b.presentation && b.presentation_rect && !b.hidden && !b.background && b.maxclass !== 'panel' && !b.ignoreclick);
const hit = []; for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) { const a = vis[i].presentation_rect, c = vis[j].presentation_rect;
  const w = Math.min(a[0] + a[2], c[0] + c[2]) - Math.max(a[0], c[0]), h = Math.min(a[1] + a[3], c[1] + c[3]) - Math.max(a[1], c[1]);
  if (w > 1.01 && h > 1.01) hit.push([vis[i], vis[j], w, h]); }       // a 1 px shared border is deliberate (gapless buttons)
const nm = b => b.varname || val(b).parameter_longname || (b.filename ? b.filename + ' ' + (b.jsarguments || []).join(' ') : b.maxclass);
ok(hit.length === 0, vis.length + ' clickable controls visible on load, none overlapping' + (hit.length ? ': ' + hit.slice(0, 6).map(h => nm(h[0]) + ' x ' + nm(h[1]) + ' (' + h[2] + 'x' + h[3] + ')').join('; ') : ''));
const all = boxes.filter(b => b.presentation && b.presentation_rect);
const off = all.filter(b => { const r = b.presentation_rect; return r[0] < -1.01 || r[1] < -1.01 || r[0] + r[2] > pat.devicewidth + 1.01 || r[1] + r[3] > 170.01; });
ok(off.length === 0, 'everything sits inside the ' + pat.devicewidth + ' x 169 device' + (off.length ? ': ' + off.map(nm).join(', ') : ''));
// tiles: panels + displays cover the whole device with no gaps (no bare Live background showing through)
{ const W = pat.devicewidth, cover = new Uint8Array(W * 169);
  for (const b of all) if (b.maxclass === 'panel' || (b.maxclass === 'jsui' && b.presentation_rect[3] > 20)) { const r = b.presentation_rect;
    for (let y = Math.max(0, r[1]); y < Math.min(169, r[1] + r[3]); y++) for (let x = Math.max(0, r[0]); x < Math.min(W, r[0] + r[2]); x++) cover[y * W + x]++; }
  let gaps = 0, doubles = 0; for (const v of cover) { if (!v) gaps++; if (v > 1) doubles++; }
  ok(gaps === 0 && doubles === 0, 'background tiles and displays cover the device exactly once (gaps: ' + gaps + ' px, overlaps: ' + doubles + ' px)'); }
{ const pr = n => boxes.find(b => val(b).parameter_longname === n).presentation_rect, row = ['Gate', 'Swing', 'Inversions', 'Repeats', 'Steps', 'Octave', 'Step Vel Start', 'Step Vel Cycle'];
  ok(row.every(n => pr(n)[1] === pr('Chance')[1] && pr(n)[3] === pr('Chance')[3]), 'Chance is level with every knob of the bottom row (y ' + pr('Chance')[1] + ')');
  const v = pr('Velocity'), btn = pr('Sync'); ok(v[1] - 13 >= btn[1] + btn[3] && v[1] + v[3] <= pr('Chance')[1] - 13, 'Vel fits between the three buttons and Chance without touching either');
  const chordSrc = fs.readFileSync(DIST + '/hyperarp_chord.js', 'utf8'); ok(/var GAP = [1-3];/.test(chordSrc) && /w - 34 - GAP/.test(chordSrc), 'the INT switch stops short of the module edge: a thin line separates it from the STRUM tag'); }
