// HyperArp icon button: one small square toggle with a drawn icon (the look of Simplest's padlocks).
// jsarguments: <kind>
//   swap     two arrows: on = the Steps module runs before the inversions
// It is the face of a hidden Live parameter in the patch (which stores the value and can be automated):
//   click      -> outputs the new value (0 / 1) to the parameter
//   number in  -> shows that value (from the parameter, e.g. when a set loads)

mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

inlets = 1;
outlets = 1;

var kind = jsarguments.length > 1 ? String(jsarguments[1]) : "swap";
var on = 0;
var hover = 0;

// ---- colours (lilac blue branding, as Simplest). Edit freely.
var C_BG     = [0.11, 0.115, 0.14, 1];
var C_BG_ON  = [0.62, 0.65, 0.96, 1];
var C_ICON   = [0.62, 0.65, 0.96, 0.75];
var C_ICON_ON = [0.08, 0.08, 0.10, 1];
var C_BORDER = [0.62, 0.65, 0.96, 0.45];

function rgba(c) { mgraphics.set_source_rgba(c[0], c[1], c[2], c[3]); }
function msg_int(v) { on = v ? 1 : 0; mgraphics.redraw(); }
function msg_float(v) { msg_int(Math.round(v)); }

function paint() {
	var w = mgraphics.size[0], h = mgraphics.size[1];
	rgba(on ? C_BG_ON : C_BG);
	mgraphics.rectangle_rounded(0.5, 0.5, w - 1, h - 1, 3, 3);
	mgraphics.fill();
	rgba(hover && !on ? C_BG_ON : C_BORDER);
	mgraphics.set_line_width(1);
	mgraphics.rectangle_rounded(0.5, 0.5, w - 1, h - 1, 3, 3);
	mgraphics.stroke();
	rgba(on ? C_ICON_ON : C_ICON);
	var cx = w / 2, cy = h / 2;
	// swap: an arrow to the right above an arrow to the left
	mgraphics.set_line_width(1.2);
	arrow(cx - 3.5, cy - 2, cx + 3.5, 1);
	arrow(cx + 3.5, cy + 2, cx - 3.5, -1);
}
function arrow(x0, y, x1, dir) {
	mgraphics.move_to(x0, y);
	mgraphics.line_to(x1, y);
	mgraphics.stroke();
	mgraphics.move_to(x1, y);
	mgraphics.line_to(x1 - dir * 2.2, y - 2);
	mgraphics.line_to(x1 - dir * 2.2, y + 2);
	mgraphics.close_path();
	mgraphics.fill();
}

function onclick() { on = on ? 0 : 1; outlet(0, on); mgraphics.redraw(); }
onclick.local = 1;
function onidle() { if (!hover) { hover = 1; mgraphics.redraw(); } }
onidle.local = 1;
function onidleout() { if (hover) { hover = 0; mgraphics.redraw(); } }
onidleout.local = 1;
