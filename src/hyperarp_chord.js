// HyperArp chord builder: which scale steps above the root are in the chord.
//
//   21 cells = scale steps above the key you play. Bottom row first, then the two rows above it.
//   click a cell          put that note in the chord / take it out
//   INT / SEMI (top right) how the cells are labelled:
//                           INT  = intervals: 1 = the root, 3 = a third, 8 = the octave
//                           SEMI = semitones above the root, starting at 0 (in the Chromatic scale: 0, 1, 2, ...;
//                                  in other scales the distances as they are on the key note: Major = 0 2 4 5 7 ...)
//   double-click empty space   back to a plain triad
// Faint cells are the notes added by the Voices / Interval knobs (copies of your chord, shifted). They are not
// yours to click off: they follow the knobs. The line at the bottom spells the whole chord on the key note.
//
// in:  mask <label mode> <21 x 0/1>   ghost <21 x 0/1>   semis <21 numbers>   names <note names...>
//      stack <voices> <interval> <notes in the chord>
// out: toggle <cell 0-20>     resetchord     labelmode <0/1>

mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

inlets = 1;
outlets = 1;

var COLS = 7, ROWS = 3;
var mask = [], ghost = [], semis = [], names = [], voices = 1, interval = 2, total = 3, labelMode = 0;
for (var m = 0; m < COLS * ROWS; m++) { mask.push(m === 0 || m === 2 || m === 4 ? 1 : 0); ghost.push(0); semis.push(m); }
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
var C_GHOST  = [0.30, 0.32, 0.58, 1];      // a note added by the Voices / Interval knobs
var C_TXT_GH = [0.88, 0.90, 1.00, 0.9];

function rgba(c) { mgraphics.set_source_rgba(c[0], c[1], c[2], c[3]); }

function anything() {
	var a = arrayfromargs(arguments);
	if (messagename === "mask") { labelMode = a[0] ? 1 : 0; mask = a.slice(1); }
	else if (messagename === "ghost") { ghost = a; }
	else if (messagename === "semis") { semis = a; }
	else if (messagename === "names") { names = a; }
	else if (messagename === "stack") { voices = a[0]; interval = a[1]; total = a[2]; }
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
// INT / SEMI switch (top right), same look as the tag
function modeRect(w) { return [w - 34, 0, 34, 14]; }
function inRect(x, y, r) { return x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]; }

function paint() {
	var w = mgraphics.size[0], h = mgraphics.size[1];
	rgba(C_PLOT);
	mgraphics.rectangle(0, 0, w, h);
	mgraphics.fill();
	mgraphics.select_font_face("Arial Bold");
	mgraphics.set_font_size(9);
	for (var d = 0; d < COLS * ROWS; d++) {
		var r = cellRect(d, w), on = mask[d], gh = !on && ghost[d];
		rgba(on ? C_ON : (gh ? C_GHOST : (d === hover ? C_OFF_H : C_OFF)));
		mgraphics.rectangle_rounded(r[0], r[1], r[2], r[3], 3, 3);
		mgraphics.fill();
		rgba(on ? C_TXT_ON : (gh ? C_TXT_GH : C_TXT));
		var t = String(labelMode ? semis[d] : d + 1), tw = mgraphics.text_measure(t)[0];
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
	// how many copies are stacked (only when the knobs add something)
	if (voices > 1) {
		mgraphics.select_font_face("Arial");
		mgraphics.set_font_size(8.5);
		rgba(C_TEXT);
		mgraphics.move_to(45, 10.5);
		mgraphics.show_text("x" + voices + "  +" + interval);
	}
	// INT / SEMI switch
	var mr = modeRect(w), ml = labelMode ? "SEMI" : "INT";
	rgba(C_BTN);
	mgraphics.rectangle(mr[0], mr[1], mr[2], mr[3]);
	mgraphics.fill();
	mgraphics.select_font_face("Arial Bold");
	mgraphics.set_font_size(9);
	rgba(C_BTN_TXT);
	mgraphics.move_to(Math.round(mr[0] + (mr[2] - mgraphics.text_measure(ml)[0]) / 2), Math.round((14 + 9 * 0.7) / 2));
	mgraphics.show_text(ml);
}

// Only "onclick" toggles (Max calls it for every press, the second press of a double-click included);
// "ondblclick" on empty space resets the chord to a triad.
function onclick(x, y) {
	if (inRect(x, y, modeRect(mgraphics.size[0]))) { labelMode = labelMode ? 0 : 1; outlet(0, "labelmode", labelMode); mgraphics.redraw(); return; }
	var d = cellAt(x, y, mgraphics.size[0]);
	if (d >= 0) outlet(0, "toggle", d);
}
onclick.local = 1;
function ondblclick(x, y) {
	if (cellAt(x, y, mgraphics.size[0]) < 0 && !inRect(x, y, modeRect(mgraphics.size[0]))) outlet(0, "resetchord");
}
ondblclick.local = 1;
function onidle(x, y) {
	var d = cellAt(x, y, mgraphics.size[0]);
	if (d !== hover) { hover = d; mgraphics.redraw(); }
}
onidle.local = 1;
function onidleout() { if (hover !== -1) { hover = -1; mgraphics.redraw(); } }
onidleout.local = 1;
