// HyperArp chord builder: which scale steps above the root are in the chord.
//
//   21 cells = scale steps 1-21 (1 = the root, 3 = a third, 8 = the octave, ...). Bottom row 1-7, then 8-14, 15-21.
//   click a cell          put that note in the chord / take it out
//   double-click          back to the chord the Voices and Interval knobs make
// The line at the bottom spells the chord on the key note.
//
// in:  mask <custom> <21 x 0/1>     names <note names...>     stack <voices> <interval>
// out: toggle <cell 0-20>           resetchord

mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

inlets = 1;
outlets = 1;

var COLS = 7, ROWS = 3;
var mask = [], custom = 0, names = [], voices = 3, interval = 1;
for (var m = 0; m < COLS * ROWS; m++) mask.push(m === 0 || m === 2 || m === 4 ? 1 : 0);
var hover = -1;

// ---- colours (lilac blue branding, as Simplest). Edit freely.
var C_PLOT   = [0.105, 0.108, 0.135, 1];
var C_OFF    = [0.17, 0.175, 0.21, 1];
var C_OFF_H  = [0.24, 0.25, 0.35, 1];      // cell under the mouse
var C_ON     = [0.62, 0.65, 0.96, 1];
var C_TXT    = [0.80, 0.82, 1.00, 0.55];
var C_TXT_ON = [0.08, 0.08, 0.10, 1];
var C_TEXT   = [0.80, 0.82, 1.00, 0.85];
var C_BTN    = [0.24, 0.25, 0.35, 1];
var C_BTN_TXT = [0.88, 0.90, 1.00, 1];
var C_CUSTOM = [1.00, 0.85, 0.45, 0.9];    // "Custom" tag: the same yellow as Simplest's hand-set notes

function rgba(c) { mgraphics.set_source_rgba(c[0], c[1], c[2], c[3]); }

function anything() {
	var a = arrayfromargs(arguments);
	if (messagename === "mask") { custom = a[0] ? 1 : 0; mask = a.slice(1); }
	else if (messagename === "names") { names = a; }
	else if (messagename === "stack") { voices = a[0]; interval = a[1]; }
	mgraphics.redraw();
}

var GX = 5, GY = 19, GH = 20;                     // grid: left edge, top edge, row height
function cellRect(d, w) {
	var cw = (w - 2 * GX) / COLS, col = d % COLS, row = Math.floor(d / COLS);
	return [GX + col * cw, GY + (ROWS - 1 - row) * GH, cw - 2, GH - 2];
}
function cellAt(x, y, w) {
	for (var d = 0; d < COLS * ROWS; d++) {
		var r = cellRect(d, w);
		if (x >= r[0] - 1 && x <= r[0] + r[2] + 1 && y >= r[1] - 1 && y <= r[1] + r[3] + 1) return d;
	}
	return -1;
}
// what the Voices / Interval knobs make, in words
function chordName() {
	if (custom) return "Custom";
	if (interval === 1) return ["Note", "Third", "Triad", "7th", "9th", "11th"][Math.max(0, Math.min(5, voices - 1))];
	return voices + " x " + ["2nds", "3rds", "4ths", "5ths"][Math.max(0, Math.min(3, interval))];
}

function paint() {
	var w = mgraphics.size[0], h = mgraphics.size[1];
	rgba(C_PLOT);
	mgraphics.rectangle(0, 0, w, h);
	mgraphics.fill();
	mgraphics.select_font_face("Arial Bold");
	mgraphics.set_font_size(9);
	for (var d = 0; d < COLS * ROWS; d++) {
		var r = cellRect(d, w), on = mask[d];
		rgba(on ? C_ON : (d === hover ? C_OFF_H : C_OFF));
		mgraphics.rectangle_rounded(r[0], r[1], r[2], r[3], 3, 3);
		mgraphics.fill();
		rgba(on ? C_TXT_ON : C_TXT);
		var t = String(d + 1), tw = mgraphics.text_measure(t)[0];
		mgraphics.move_to(Math.round(r[0] + (r[2] - tw) / 2), Math.round(r[1] + (r[3] + 9 * 0.7) / 2));
		mgraphics.show_text(t);
	}
	// the chord spelled out on the key note
	rgba(C_TEXT);
	var s = names.join("  ");
	mgraphics.select_font_face("Arial");
	mgraphics.set_font_size(9);
	while (s.length > 4 && mgraphics.text_measure(s)[0] > w - 10) s = s.substring(0, s.length - 4) + "..";
	mgraphics.move_to(Math.round((w - mgraphics.text_measure(s)[0]) / 2), h - 8);
	mgraphics.show_text(s);
	// tag (top left) and the chord's name (top right)
	rgba(C_BTN);
	mgraphics.rectangle(0, 0, 40, 14);
	mgraphics.fill();
	mgraphics.select_font_face("Arial Bold");
	mgraphics.set_font_size(9);
	rgba(C_BTN_TXT);
	var tg = "CHORD", tgw = mgraphics.text_measure(tg)[0];
	mgraphics.move_to(Math.round((40 - tgw) / 2), Math.round((14 + 9 * 0.7) / 2));
	mgraphics.show_text(tg);
	mgraphics.select_font_face("Arial");
	mgraphics.set_font_size(8.5);
	rgba(custom ? C_CUSTOM : C_TEXT);
	var cn = chordName();
	mgraphics.move_to(w - mgraphics.text_measure(cn)[0] - 4, 10.5);
	mgraphics.show_text(cn);
}

// Only "onclick" toggles (Max calls it for every press, the second press of a double-click included);
// "ondblclick" on empty space resets the chord.
function onclick(x, y) {
	var d = cellAt(x, y, mgraphics.size[0]);
	if (d >= 0) outlet(0, "toggle", d);
}
onclick.local = 1;
function ondblclick(x, y) {
	if (cellAt(x, y, mgraphics.size[0]) < 0) outlet(0, "resetchord");
}
ondblclick.local = 1;
function onidle(x, y) {
	var d = cellAt(x, y, mgraphics.size[0]);
	if (d !== hover) { hover = d; mgraphics.redraw(); }
}
onidle.local = 1;
function onidleout() { if (hover !== -1) { hover = -1; mgraphics.redraw(); } }
onidleout.local = 1;
