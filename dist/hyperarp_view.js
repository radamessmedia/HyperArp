// HyperArp pattern view: the arpeggio as a piano roll. One column per step, one bar per note; strummed notes
// start later in their column, louder notes are brighter. The step being played lights up.
// With no keys held it shows (dimmed) what the key note alone would play.
//
//   printer button (bottom right)   make a MIDI clip of what is shown, on this track in the Arrangement, at the song position
//
// in:  pat <active> <steps> (step pitch velocity delay length) x n     delay / length as fractions of a step
//      step <n>            the step being played
//      info <key> <scale number> <steps>
//      say <text>          a short note shown for a few seconds (the result of Print)
// out: printclip

mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

inlets = 1;
outlets = 1;

// Keep in step with SCALE_NAMES in build_hyperarp.py
var SCALE_NAMES = ["Major", "Minor", "Dorian", "Phrygian", "Lydian", "Mixolydian", "Locrian", "Harmonic Minor",
                   "Melodic Minor", "Major Pentatonic", "Minor Pentatonic", "Blues", "Whole Tone", "Diminished", "Chromatic"];
var NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
function noteName(n) { return NOTE_NAMES[n % 12] + (Math.floor(n / 12) - 2); }   // Live: 60 = C3

var notes = [];          // [step, pitch, velocity, delay, length]
var nsteps = 0, active = 0, cur = -1;
var infoText = "", note = "", hoverBtn = 0, flash = 0;
var noteOff = new Task(function () { note = ""; flash = 0; mgraphics.redraw(); }, this);
var idle = new Task(function () { cur = -1; mgraphics.redraw(); }, this);   // no step for a while: playhead off

// ---- colours (lilac blue branding, as Simplest). Edit freely.
var C_BG     = [0.105, 0.108, 0.135, 1];
var C_GRID   = [0.62, 0.65, 0.96, 0.10];
var C_ROW    = [0.62, 0.65, 0.96, 0.05];   // every other step column
var C_NOTE   = [0.66, 0.69, 1.00, 1];      // note bars
var C_TAIL   = [0.30, 0.32, 0.58, 1];      // the held part of a note
var C_SCAN   = [0.80, 0.82, 1.00, 0.16];   // the step being played
var C_PLAY   = [0.22, 1.00, 0.08, 1];      // its notes: neon green accent
var C_TEXT   = [0.80, 0.82, 1.00, 0.75];
var C_BTN    = [0.24, 0.25, 0.35, 1];
var C_BTN_TXT = [0.88, 0.90, 1.00, 1];

function rgba(c, a) { mgraphics.set_source_rgba(c[0], c[1], c[2], a === undefined ? c[3] : c[3] * a); }

function pat() {
	var a = arrayfromargs(arguments);
	active = a[0] ? 1 : 0;
	nsteps = Math.max(0, Math.round(a[1]));
	notes = [];
	for (var i = 2; i + 4 < a.length; i += 5) notes.push([a[i], a[i + 1], a[i + 2], a[i + 3], a[i + 4]]);
	if (!active) cur = -1;
	mgraphics.redraw();
}
function step(n) {
	cur = n;
	idle.cancel();
	idle.schedule(2500);
	mgraphics.redraw();
}
function info(key, sc, n) {
	infoText = key + " " + (SCALE_NAMES[sc] || "") + "  |  " + n + (n === 1 ? " step" : " steps");
	mgraphics.redraw();
}

function say() {
	note = arrayfromargs(arguments).join(" ");
	noteOff.cancel();
	noteOff.schedule(3500);
	mgraphics.redraw();
}
function btnRect(w, h) { return [w - 22, h - 17, 19, 14]; }       // the print button
function inRect(x, y, r) { return x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]; }

function paint() {
	var w = mgraphics.size[0], h = mgraphics.size[1], i;
	rgba(C_BG);
	mgraphics.rectangle(0, 0, w, h);
	mgraphics.fill();
	var top = 16, bot = 6, ph = h - top - bot;
	if (nsteps < 1 || !notes.length) { label(w); button(w, h); return; }
	var lo = 127, hi = 0;
	for (i = 0; i < notes.length; i++) { lo = Math.min(lo, notes[i][1]); hi = Math.max(hi, notes[i][1]); }
	var span = Math.max(12, hi - lo + 1);                 // at least an octave tall, so one note is not a wall
	var mid = (hi + lo) / 2, lo2 = mid - span / 2;
	var rowH = ph / span, barH = Math.max(2, Math.min(6, rowH - 1));
	var sw = w / nsteps;
	var dim = active ? 1 : 0.45;
	// columns
	for (i = 0; i < nsteps; i++) {
		if (i % 2 === 1) { rgba(C_ROW); mgraphics.rectangle(i * sw, 0, sw, h); mgraphics.fill(); }
	}
	if (cur >= 0 && cur < nsteps) { rgba(C_SCAN); mgraphics.rectangle(cur * sw, 0, sw, h); mgraphics.fill(); }
	if (sw >= 4) {
		rgba(C_GRID);
		for (i = 1; i < nsteps; i++) { mgraphics.rectangle(Math.round(i * sw) - 0.5, 0, 1, h); mgraphics.fill(); }
	}
	// lowest / highest note names (left edge)
	mgraphics.select_font_face("Arial");
	mgraphics.set_font_size(8.5);
	rgba(C_TEXT, 0.7);
	mgraphics.move_to(3, h - 3);
	mgraphics.show_text(noteName(lo));
	mgraphics.move_to(3, top + 8);
	mgraphics.show_text(noteName(hi));
	// notes
	for (i = 0; i < notes.length; i++) {
		var n = notes[i], x = (n[0] + Math.min(0.95, n[3])) * sw;
		var y = top + ph - (n[1] - lo2 + 0.5) * rowH - barH / 2;
		var len = Math.max(2, Math.min(n[4], nsteps - n[0] - n[3]) * sw - 1);
		var bright = 0.5 + 0.5 * n[2] / 127, on = n[0] === cur;
		rgba(on ? C_PLAY : C_TAIL, (on ? 0.6 : 1) * dim * bright);
		mgraphics.rectangle(x, y, len, barH);
		mgraphics.fill();
		rgba(on ? C_PLAY : C_NOTE, dim * bright);          // the note's start: a brighter head
		mgraphics.rectangle(x, y, Math.min(len, Math.max(2, sw * 0.12)), barH);
		mgraphics.fill();
	}
	label(w);
	button(w, h);
}

// the print button (bottom right): a small printer; and the note that says what Print did
function button(w, h) {
	var r = btnRect(w, h), x = r[0], y = r[1];
	if (hoverBtn || flash) mgraphics.set_source_rgba(0.62, 0.65, 0.96, 1); else rgba(C_BTN);
	mgraphics.rectangle(x, y, r[2], r[3]);
	mgraphics.fill();
	if (hoverBtn || flash) mgraphics.set_source_rgba(0.08, 0.08, 0.10, 1); else rgba(C_BTN_TXT);
	mgraphics.rectangle(x + 6, y + 2, 7, 3);          // the sheet going in
	mgraphics.fill();
	mgraphics.rectangle(x + 3, y + 5, 13, 5);         // the printer's body
	mgraphics.fill();
	mgraphics.rectangle(x + 6, y + 9, 7, 3.5);        // the sheet coming out
	mgraphics.fill();
	if (hoverBtn || flash) mgraphics.set_source_rgba(0.62, 0.65, 0.96, 1); else rgba(C_BTN);
	mgraphics.rectangle(x + 7, y + 10, 5, 1);         // a line of print on it
	mgraphics.fill();
	if (note) {
		mgraphics.select_font_face("Arial");
		mgraphics.set_font_size(8.5);
		var tw = mgraphics.text_measure(note)[0];
		rgba(C_BTN);
		mgraphics.rectangle(x - tw - 12, y, tw + 10, r[3]);
		mgraphics.fill();
		rgba(C_BTN_TXT);
		mgraphics.move_to(x - tw - 7, y + 10);
		mgraphics.show_text(note);
	}
}

function onclick(x, y) {
	if (!inRect(x, y, btnRect(mgraphics.size[0], mgraphics.size[1]))) return;
	flash = 1;
	noteOff.cancel();
	noteOff.schedule(400);
	outlet(0, "printclip");
	mgraphics.redraw();
}
onclick.local = 1;
function onidle(x, y) {
	var hb = inRect(x, y, btnRect(mgraphics.size[0], mgraphics.size[1])) ? 1 : 0;
	if (hb !== hoverBtn) { hoverBtn = hb; mgraphics.redraw(); }
}
onidle.local = 1;
function onidleout() { if (hoverBtn) { hoverBtn = 0; mgraphics.redraw(); } }
onidleout.local = 1;

// the device's name tag (top left, same look as Simplest's DIST / FM switch) and the key, scale and length (top right)
function label(w) {
	rgba(C_BTN);
	mgraphics.rectangle(0, 0, 56, 14);
	mgraphics.fill();
	mgraphics.select_font_face("Arial Bold");
	mgraphics.set_font_size(9);
	rgba(C_BTN_TXT);
	var t = "HYPERARP", tw = mgraphics.text_measure(t)[0];
	mgraphics.move_to(Math.round((56 - tw) / 2), Math.round((14 + 9 * 0.7) / 2));
	mgraphics.show_text(t);
	mgraphics.select_font_face("Arial");
	mgraphics.set_font_size(8.5);
	rgba(C_TEXT);
	var it = infoText + (active ? "" : "  (preview)");
	mgraphics.move_to(w - mgraphics.text_measure(it)[0] - 4, 10.5);
	mgraphics.show_text(it);
}
