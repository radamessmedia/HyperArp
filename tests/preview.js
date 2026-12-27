// Draws the device as it will look in Live, without Max: the real display scripts paint onto a canvas through a
// small stand-in for Max's mgraphics, fed by the real brain. Knobs, menus and buttons are drawn as look-alikes
// from the patch's own rectangles and colours.      node tests/preview.js dist preview.png
// Needs canvas: npm install --no-save canvas
const fs = require('fs'), { createCanvas } = require('canvas'), rig = require(__dirname + '/rig.js');
const DIST = process.argv[2] || 'dist', OUT = process.argv[3] || 'preview.png', Z = 2;
const pat = JSON.parse(fs.readFileSync(DIST + '/HyperArp.maxpat', 'utf8')).patcher, boxes = pat.boxes.map(b => b.box);
const W = pat.devicewidth, H = 169, cv = createCanvas(W * Z, H * Z), g = cv.getContext('2d');
g.scale(Z, Z); g.fillStyle = '#2a2a2a'; g.fillRect(0, 0, W, H);
const css = c => 'rgba(' + c.slice(0, 3).map(v => Math.round(v * 255)).join(',') + ',' + (c[3] === undefined ? 1 : c[3]) + ')';

// the brain plays something: A minor, a triad and its first inversion, as a sequence (3 steps a third apart, then an octave up), strummed, with velocity curves
const r = rig(DIST), b = r.brain;
const set = { key: 9, scale: 1, seqsteps: 3, interval: 2, octave: 1, invs: 1, style: 2, strum: 45, strumcurve: 35, vlow: 100, vhigh: 55, sstart: 100, send: 35, scurve: -40, gate: 80 };
for (const k in set) b.p(k, set[k]);
b.init(); b.note(57, 110);
const msgs = o => { const seen = {}; for (const m of r.out) if (m[0] === o) seen[m[1]] = m.slice(1); return Object.values(seen); };
const OUTLET = { 'hyperarp_view.js': 6, 'hyperarp_chord.js': 8, 'hyperarp_strum.js': 9 };

function runJsui(box, x, y, w, h) {
  const st = { font: 'Arial', size: 10, bold: false };
  const f = () => { g.font = (st.bold ? 'bold ' : '') + st.size + 'px Arial'; };
  const mg = { size: [w, h], init() {}, redraw() {},
    set_source_rgba(r_, g_, b_, a) { g.fillStyle = g.strokeStyle = css([r_, g_, b_, a]); },
    rectangle(x_, y_, w_, h_) { g.rect(x_, y_, w_, h_); },
    rectangle_rounded(x_, y_, w_, h_, ow, oh) { g.roundRect(x_, y_, w_, h_, ow / 2); },
    ellipse(x_, y_, w_, h_) { g.ellipse(x_ + w_ / 2, y_ + h_ / 2, w_ / 2, h_ / 2, 0, 0, 2 * Math.PI); },
    arc(xc, yc, rad, a0, a1) { g.arc(xc, yc, rad, a0, a1); },
    move_to(x_, y_) { g.moveTo(x_, y_); mg.pen = [x_, y_]; }, line_to(x_, y_) { g.lineTo(x_, y_); }, close_path() { g.closePath(); },
    fill() { g.fill(); g.beginPath(); }, stroke() { g.stroke(); g.beginPath(); },
    set_line_width(v) { g.lineWidth = v; },
    select_font_face(n) { st.bold = /Bold/.test(n); }, set_font_size(s) { st.size = s; },
    text_measure(t) { f(); return [g.measureText(String(t)).width, st.size]; },
    show_text(t) { f(); g.fillText(String(t), mg.pen[0], mg.pen[1]); g.beginPath(); } };
  const ctx = { mgraphics: mg, jsarguments: [box.filename].concat(box.jsarguments || []), Task: function () { return { schedule() {}, cancel() {} }; },
    outlet() {}, post() {}, arrayfromargs: a => Array.from(a) };
  const fns = new Function(...Object.keys(ctx), 'var inlets, outlets, messagename = "";' + fs.readFileSync(DIST + '/' + box.filename, 'utf8') +
    ';return { paint: paint, call: function (n, a) { messagename = n; var f = (typeof eval("typeof " + n + " === \\"function\\" ? " + n + " : null") === "function") ? eval(n) : (typeof anything === "function" ? anything : null); if (f) f.apply(null, a); } };')(...Object.values(ctx));
  const o = box.filename === 'hyperarp_vel.js' ? ((box.jsarguments || [])[0] === 'VOICE' ? 10 : 11) : OUTLET[box.filename];
  if (o !== undefined) for (const m of msgs(o)) fns.call(m[0], m.slice(1));
  if (box.filename === 'hyperarp_view.js' || o === 11) fns.call('step', [2]);          // as if step 3 were playing
  g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.beginPath(); fns.paint(); g.restore();
}

const val = bx => ((bx.saved_attribute_attributes || {}).valueof) || {};
const shown = { style: 2, key: 9, scale: 1 };
const fmt = (bx) => { const v = val(bx), name = (boxes.find(p => /^prepend p /.test(p.text || '') && pat.lines.some(l => l.patchline.source[0] === bx.id && l.patchline.destination[0] === p.id)) || { text: '  ' }).text.split(' ')[2];
  const x = name in set ? set[name] : (v.parameter_initial || [0])[0];
  if (v.parameter_enum) return [v.parameter_enum[x], x / (v.parameter_enum.length - 1)];
  const frac = (x - v.parameter_mmin) / (v.parameter_mmax - v.parameter_mmin), u = v.parameter_unitstyle;
  return [u === 5 ? Math.round(x) + ' %' : u === 2 ? Math.round(x) + ' ms' : String(Math.round(x)), frac]; };
for (const pass of ['panel', 'rest']) for (const bx of boxes) {
  if (!bx.presentation || bx.hidden) continue;
  const [x, y, w, h] = bx.presentation_rect;
  if ((bx.maxclass === 'panel') !== (pass === 'panel')) continue;
  g.beginPath();
  if (bx.maxclass === 'panel') { g.fillStyle = css(bx.bgcolor); g.fillRect(x, y, w, h); }
  else if (bx.maxclass === 'jsui') runJsui(bx, x, y, w, h);
  else if (bx.maxclass === 'comment') { g.fillStyle = css(bx.textcolor); g.font = 'bold ' + bx.fontsize + 'px Arial'; const t = bx.text; g.fillText(t, x + (w - g.measureText(t).width) / 2, y + 9.5); }
  else if (bx.maxclass === 'live.dial') { const [t, fr] = fmt(bx), num = bx.shownumber !== 0, rad = Math.min(w, h - (num ? 12 : 0)) / 2 - 3, cx = x + w / 2, cy = y + rad + 3, a0 = Math.PI * 0.75, a1 = a0 + Math.PI * 1.5 * Math.max(0, Math.min(1, fr));
    g.lineWidth = 2; g.strokeStyle = '#555a66'; g.arc(cx, cy, rad, a0, Math.PI * 2.25); g.stroke(); g.beginPath();
    g.strokeStyle = css(bx.activedialcolor); g.arc(cx, cy, rad, a0, a1); g.stroke(); g.beginPath();
    g.strokeStyle = css(bx.activeneedlecolor); g.lineWidth = 1.5; g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a1) * rad, cy + Math.sin(a1) * rad); g.stroke(); g.beginPath();
    if (num) { g.fillStyle = css(bx.textcolor); g.font = '9.5px Arial'; g.fillText(t, cx - g.measureText(t).width / 2, y + h - 2); } }
  else if (bx.maxclass === 'live.menu') { const [t] = fmt(bx); g.fillStyle = '#1b1c22'; g.fillRect(x, y, w, h); g.strokeStyle = '#0c0c0e'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); g.fillStyle = '#d6d6d6'; g.font = '9.5px Arial'; g.fillText(t, x + 4, y + 11); g.fillText('\u25BE', x + w - 10, y + 11); }
  else if (bx.maxclass === 'live.text') { const on = (val(bx).parameter_initial || [0])[0]; g.fillStyle = css(on ? bx.bgoncolor : bx.bgcolor); g.fillRect(x, y, w, h); g.strokeStyle = css(bx.bordercolor); g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    g.fillStyle = css(on ? bx.activetextoncolor : bx.textcolor); g.font = 'bold 9px Arial'; const t = on ? bx.texton : bx.text; g.fillText(t, x + (w - g.measureText(t).width) / 2, y + h / 2 + 3.2); }
}
fs.writeFileSync(OUT, cv.toBuffer('image/png')); console.log('wrote', OUT);
