// HyperArp strum display: when each note of the chord is hit within a step (one bar per note, lowest at the bottom).
//
//   drag left / right     Amount (how much of the step the strum takes)
//   drag up / down        Curve (+ = slow start, then faster; - = fast start, then slower)
//   double-click          Curve back to 0
//
// in:  strum <amount %> <curve> <direction> <human ms> <number of notes>
// out: amount <v>    curve <v>          (to the knobs, which are the Live parameters)

mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

inlets = 1;
outlets = 1;

var DIRS = ["Up", "Down", "Alt", "Random"];
var amount = 20, curve = 0, dir = 0, human = 0, n = 3;
var drag = null;

// ---- colours (lilac blue branding, as Simplest). Edit freely.
var C_PLOT   = [0.105, 0.108, 0.135, 1];
var C_CURVE  = [0.66, 0.69, 1.00, 1];
var C_FILL   = [0.30, 0.32, 0.58, 0.75];
var C_LINE   = [0.62, 0.65, 0.96, 0.35];
var C_TEXT   = [0.80, 0.82, 1.00, 0.85];
var C_BTN    = [0.24, 0.25, 0.35, 1];
var C_BTN_TXT = [0.88, 0.90, 1.00, 1];

function rgba(c) { mgraphics.set_source_rgba(c[0], c[1], c[2], c[3]); }
function bend(x, c) { return Math.pow(Math.max(0, Math.min(1, x)), Math.pow(4, -c / 100)); }   // as in the brain

function strum(a, c, d, hu, nn) {
	amount = a; curve = c; dir = Math.max(0, Math.min(3, Math.round(d))); human = hu; n = Math.max(1, Math.round(nn));
	mgraphics.redraw();
}

function paint() {
	var w = mgraphics.size[0], h = mgraphics.size[1];
	rgba(C_PLOT);
	mgraphics.rectangle(0, 0, w, h);
	mgraphics.fill();
	var x0 = 6, x1 = w - 6, top = 20, bot = h - 16, ph = bot - top;
	var rows = Math.max(n, 2), rh = ph / rows, bh = Math.max(2, Math.min(7, rh - 2));
	var pts = [];
	for (var q = 0; q < n; q++) {
		// q = the order the notes are hit in; "Down" starts from the top note (Alt and Random are drawn as Up)
		var j = dir === 1 ? n - 1 - q : q;
		var t = amount / 100 * (n > 1 ? bend(q / (n - 1), curve) : 0);
		var x = x0 + t * (x1 - x0 - 6), y = bot - (j + 0.5) * rh - bh / 2;
		rgba(C_FILL);
		mgraphics.rectangle(x, y, x1 - x, bh);
		mgraphics.fill();
		rgba(C_CURVE);
		mgraphics.rectangle(x, y, 3, bh);
		mgraphics.fill();
		pts.push([x + 1.5, y + bh / 2]);
	}
	if (pts.length > 1) {                      // the line through the note starts
		rgba(C_LINE);
		mgraphics.set_line_width(1);
		mgraphics.move_to(pts[0][0], pts[0][1]);
		for (var k = 1; k < pts.length; k++) mgraphics.line_to(pts[k][0], pts[k][1]);
		mgraphics.stroke();
	}
	// values: amount (top right), direction (bottom right), curve while dragging (bottom left)
	mgraphics.select_font_face("Arial");
	mgraphics.set_font_size(8.5);
	rgba(C_TEXT);
	var av = Math.round(amount) + "%";
	mgraphics.move_to(w - mgraphics.text_measure(av)[0] - 4, 10.5);
	mgraphics.show_text(av);
	var dn = DIRS[dir];
	mgraphics.move_to(w - mgraphics.text_measure(dn)[0] - 4, h - 5);
	mgraphics.show_text(dn);
	if (drag || curve !== 0) {
		var cv = "Curve " + (curve > 0 ? "+" : "") + Math.round(curve);
		mgraphics.move_to(4, h - 5);
		mgraphics.show_text(cv);
	}
	rgba(C_BTN);
	mgraphics.rectangle(0, 0, 40, 14);
	mgraphics.fill();
	mgraphics.select_font_face("Arial Bold");
	mgraphics.set_font_size(9);
	rgba(C_BTN_TXT);
	var tg = "STRUM", tw = mgraphics.text_measure(tg)[0];
	mgraphics.move_to(Math.round((40 - tw) / 2), Math.round((14 + 9 * 0.7) / 2));
	mgraphics.show_text(tg);
}

function onclick(x, y) { drag = { x: x, y: y, amount: amount, curve: curve }; mgraphics.redraw(); }
onclick.local = 1;
function ondrag(x, y, button) {
	if (!drag) return;
	var na = Math.max(0, Math.min(100, drag.amount + (x - drag.x) * 1.2));
	var nc = Math.max(-100, Math.min(100, drag.curve - (y - drag.y) * 2));
	if (Math.round(na) !== Math.round(amount)) { amount = Math.round(na); outlet(0, "amount", amount); }
	if (Math.round(nc) !== Math.round(curve)) { curve = Math.round(nc); outlet(0, "curve", curve); }
	if (!button) drag = null;
	mgraphics.redraw();
}
ondrag.local = 1;
function ondblclick() { curve = 0; outlet(0, "curve", 0); mgraphics.redraw(); }
ondblclick.local = 1;
