// HyperArp velocity curve display. Used twice:
//   VOICE  velocity across the notes of a chord (left bar = lowest note, right bar = highest)
//   STEP   velocity across the steps of the pattern (or of the Cycle length)
//
//   drag up / down in the left half     the level at the start (Low / Start)
//   drag up / down in the right half    the level at the end (High / End)
//   Alt + drag up / down                bend the curve          Alt + double-click: straighten it
//
// jsarguments: the tag text, then the names of the two ends (for the readout).
// in:  vel <start %> <end %> <curve> <random %> <number of bars>      step <n> (STEP only: the step being played)
// out: start <v>   end <v>   curve <v>          (to the knobs, which are the Live parameters)

mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

inlets = 1;
outlets = 1;

var TAG = jsarguments.length > 1 ? String(jsarguments[1]) : "VEL";
var NAME_A = jsarguments.length > 2 ? String(jsarguments[2]) : "Start";
var NAME_B = jsarguments.length > 3 ? String(jsarguments[3]) : "End";
var a = 100, b = 100, curve = 0, random = 0, n = 3;
var cur = -1, drag = null, hoverHalf = -1;
var idle = new Task(function () { cur = -1; mgraphics.redraw(); }, this);

// ---- colours (lilac blue branding, as Simplest). Edit freely.
var C_PLOT   = [0.105, 0.108, 0.135, 1];
var C_CURVE  = [0.66, 0.69, 1.00, 1];
var C_BAR    = [0.30, 0.32, 0.58, 0.75];
var C_RAND   = [0.62, 0.65, 0.96, 0.22];   // the range the Random knob adds
var C_PLAY   = [0.22, 1.00, 0.08, 0.9];    // the step being played: neon green accent
var C_DOT    = [1.00, 1.00, 1.00, 0.9];
var C_HILITE = [1, 1, 1, 0.07];
var C_TEXT   = [0.80, 0.82, 1.00, 0.85];
var C_BTN    = [0.24, 0.25, 0.35, 1];
var C_BTN_TXT = [0.88, 0.90, 1.00, 1];

function rgba(c) { mgraphics.set_source_rgba(c[0], c[1], c[2], c[3]); }
function bend(x, c) { return Math.pow(Math.max(0, Math.min(1, x)), Math.pow(4, -c / 100)); }   // as in the brain
function lvl(x) { return (a + (b - a) * bend(x, curve)) / 100; }

function vel(s, e, c, r, nn) {
	a = s; b = e; curve = c; random = r; n = Math.max(1, Math.round(nn));
	mgraphics.redraw();
}
function step(i) {
	cur = i;
	idle.cancel();
	idle.schedule(2500);
	mgraphics.redraw();
}

function plot(w, h) { return [6, 20, w - 12, h - 20 - 6]; }

function paint() {
	var w = mgraphics.size[0], h = mgraphics.size[1], r = plot(w, h), i;
	rgba(C_PLOT);
	mgraphics.rectangle(0, 0, w, h);
	mgraphics.fill();
	if (hoverHalf >= 0 || drag) {              // the half a drag would edit
		var half = drag ? drag.half : hoverHalf;
		rgba(C_HILITE);
		if (half === 2) mgraphics.rectangle(0, 0, w, h); else mgraphics.rectangle(half ? w / 2 : 0, 0, w / 2, h);
		mgraphics.fill();
	}
	var shown = Math.min(n, 32), bw = r[2] / shown, gap = bw > 5 ? 2 : (bw > 2.5 ? 1 : 0);
	for (i = 0; i < shown; i++) {
		var x = shown > 1 ? i / (shown - 1) : 0, v = lvl(x), bx = r[0] + i * bw, bh = Math.max(1, v * r[3]);
		if (random > 0) {
			var hiV = Math.min(1, v * (1 + random / 100));
			rgba(C_RAND);
			mgraphics.rectangle(bx, r[1] + r[3] - hiV * r[3], bw - gap, hiV * r[3]);
			mgraphics.fill();
		}
		rgba(cur >= 0 && (cur % n) === i ? C_PLAY : C_BAR);
		mgraphics.rectangle(bx, r[1] + r[3] - bh, bw - gap, bh);
		mgraphics.fill();
	}
	// the curve itself, from the middle of the first bar to the middle of the last
	var xa = r[0] + (bw - gap) / 2, xb = shown > 1 ? r[0] + (shown - 1) * bw + (bw - gap) / 2 : xa;
	rgba(C_CURVE);
	mgraphics.set_line_width(1.5);
	for (i = 0; i <= 40; i++) {
		var t = i / 40, px = xa + (xb - xa) * t, py = r[1] + r[3] - lvl(t) * r[3];
		if (i === 0) mgraphics.move_to(px, py); else mgraphics.line_to(px, py);
	}
	mgraphics.stroke();
	rgba(C_DOT);
	var ends = [[xa, r[1] + r[3] - lvl(0) * r[3]], [xb, r[1] + r[3] - lvl(1) * r[3]]];
	for (i = 0; i < (shown > 1 ? 2 : 1); i++) { mgraphics.ellipse(ends[i][0] - 2.5, ends[i][1] - 2.5, 5, 5); mgraphics.fill(); }
	// readout (top right)
	mgraphics.select_font_face("Arial");
	mgraphics.set_font_size(8.5);
	rgba(C_TEXT);
	var ro = Math.round(a) + " > " + Math.round(b) + "%";
	if (drag) ro = drag.half === 2 ? "Curve " + (curve > 0 ? "+" : "") + Math.round(curve) : (drag.half ? NAME_B + " " + Math.round(b) : NAME_A + " " + Math.round(a)) + "%";
	mgraphics.move_to(w - mgraphics.text_measure(ro)[0] - 4, 10.5);
	mgraphics.show_text(ro);
	// tag (top left)
	mgraphics.select_font_face("Arial Bold");
	mgraphics.set_font_size(9);
	var tw = mgraphics.text_measure(TAG)[0], bwid = Math.round(tw + 12);
	rgba(C_BTN);
	mgraphics.rectangle(0, 0, bwid, 14);
	mgraphics.fill();
	rgba(C_BTN_TXT);
	mgraphics.move_to(Math.round((bwid - tw) / 2), Math.round((14 + 9 * 0.7) / 2));
	mgraphics.show_text(TAG);
}

function onclick(x, y, button, cmd, shift, capslock, option) {
	var w = mgraphics.size[0];
	drag = { y: y, half: option ? 2 : (x >= w / 2 ? 1 : 0), a: a, b: b, curve: curve };
	mgraphics.redraw();
}
onclick.local = 1;
function ondrag(x, y, button) {
	if (!drag) return;
	var dy = drag.y - y, v;
	if (drag.half === 2) {
		v = Math.round(Math.max(-100, Math.min(100, drag.curve + dy * 2)));
		if (v !== curve) { curve = v; outlet(0, "curve", v); }
	} else if (drag.half === 1) {
		v = Math.round(Math.max(0, Math.min(100, drag.b + dy * 1.5)));
		if (v !== b) { b = v; outlet(0, "end", v); }
	} else {
		v = Math.round(Math.max(0, Math.min(100, drag.a + dy * 1.5)));
		if (v !== a) { a = v; outlet(0, "start", v); }
	}
	if (!button) drag = null;
	mgraphics.redraw();
}
ondrag.local = 1;
function ondblclick(x, y, button, cmd, shift, capslock, option) {
	if (option) { curve = 0; outlet(0, "curve", 0); mgraphics.redraw(); }
}
ondblclick.local = 1;
function onidle(x, y, button, cmd, shift, capslock, option) {
	var hh = option ? 2 : (x >= mgraphics.size[0] / 2 ? 1 : 0);
	if (hh !== hoverHalf) { hoverHalf = hh; mgraphics.redraw(); }
}
onidle.local = 1;
function onidleout() { if (hoverHalf !== -1) { hoverHalf = -1; mgraphics.redraw(); } }
onidleout.local = 1;
