// HyperArp brain: turns held notes into chords of the chosen scale, works out the arpeggio (which chord,
// which inversion, in which order), and writes it out as a table of steps. The patch plays that table from
// Max's timing thread, so the timing does not depend on this script.
//
// For every step the table ([coll]) holds:  pitch velocity delay-ms length-ms  (x number of notes).
// Everything here can be edited: the scales, the styles and the curves are plain tables and functions.

var VERSION = "0.5";
post("HyperArp brain", VERSION, "loaded\n");

inlets = 1;
outlets = 12;
// outlets: 0 step table (coll)   1 number of steps   2 tempo-synced clock   3 free clock (ms)
//          4 restart the pattern (0)   5 swing delay in ms   6 pattern view   7 thispatcher (show / hide)
//          8 chord view   9 strum view   10 voice velocity view   11 step velocity view

// ---------------------------------------------------------------- tables (edit freely)
var KEYS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
// Keep in step with SCALE_NAMES in build_hyperarp.py (the Scale menu).
var SCALES = [
	[0, 2, 4, 5, 7, 9, 11],      // Major
	[0, 2, 3, 5, 7, 8, 10],      // Minor
	[0, 2, 3, 5, 7, 9, 10],      // Dorian
	[0, 1, 3, 5, 7, 8, 10],      // Phrygian
	[0, 2, 4, 6, 7, 9, 11],      // Lydian
	[0, 2, 4, 5, 7, 9, 10],      // Mixolydian
	[0, 1, 3, 5, 6, 8, 10],      // Locrian
	[0, 2, 3, 5, 7, 8, 11],      // Harmonic Minor
	[0, 2, 3, 5, 7, 9, 11],      // Melodic Minor
	[0, 2, 4, 7, 9],             // Major Pentatonic
	[0, 3, 5, 7, 10],            // Minor Pentatonic
	[0, 3, 5, 6, 7, 10],         // Blues
	[0, 2, 4, 6, 8, 10],         // Whole Tone
	[0, 2, 3, 5, 6, 8, 9, 11],   // Diminished
	[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]   // Chromatic
];
// Synced rates: the name Max's metro understands, and the length in quarter notes. Keep in step with
// RATE_NAMES in build_hyperarp.py (the Rate knob).
var RATES = [["1n", 4], ["2n", 2], ["2nt", 4 / 3], ["4n", 1], ["4nt", 2 / 3], ["8nd", 0.75], ["8n", 0.5],
             ["8nt", 1 / 3], ["16nd", 0.375], ["16n", 0.25], ["16nt", 1 / 6], ["32n", 0.125], ["32nt", 1 / 12],
             ["64n", 0.0625]];
var CYCLES = [0, 2, 3, 4, 6, 8, 12, 16];     // Step velocity "Cycle": 0 = the whole pattern
var NDEG = 21;                               // chord builder: scale steps 1-21 above the root (3 rows of 7)
var MAXSTEPS = 256;
var MAXNOTES = 24;                           // notes in one step
var ST = { UP: 0, DOWN: 1, UPDOWN: 2, DOWNUP: 3, UPANDDOWN: 4, DOWNANDUP: 5, CONVERGE: 6, DIVERGE: 7, CONDIV: 8,
           PINKYUP: 9, PINKYUPDOWN: 10, THUMBUP: 11, THUMBUPDOWN: 12, PLAYORDER: 13, CHORDTRIGGER: 14,
           RANDOM: 15, RANDOMOTHER: 16, RANDOMONCE: 17 };

// ---------------------------------------------------------------- state (the knobs; defaults = the knobs' defaults)
var S = {
	style: 0, key: 0, scale: 0,
	rate: 6, ratefree: 125, sync: 1, gate: 50, swing: 0,
	invs: 2, start: 0, repeat: 1,
	seqsteps: 1, interval: 2, octave: 0, stepsfirst: 0,
	strum: 20, strumcurve: 0, strumdir: 0, human: 0,
	vlow: 100, vhigh: 100, vcurve: 0, vrandom: 0,
	sstart: 100, send: 100, scurve: 0, scycle: 0,
	hold: 0, retrig: 0, velsens: 100, chance: 100
};
var mask = [];                   // the chord builder's grid: mask[d] = 1: scale step d (0 = the root) is in the chord
var labelMode = 0;               // what the grid's cells are labelled with: 0 = intervals (1 = the root), 1 = semitones (0 = the root)
var CHROMATIC = 14;              // the Chromatic scale's place in SCALES: choosing it switches the labels to semitones
var modeBefore = 0;              // the label mode to go back to when another scale is chosen
var loadedInChromatic = false;   // a set saved in Chromatic was just loaded and the Scale menu has not caught up yet
var tempo = 120, playing = 0;
var phys = {};                   // keys physically down: pitch -> velocity
var physCount = 0;
var latched = [];                // the notes the arpeggio is built from, in the order played: [pitch, velocity]
var steps = [];                  // the pattern being played
var clockMode = "";              // "" stopped, "S" synced to Live's transport, "F" free (ms)
var clockArg = null;
var onceOrder = null;            // Random Once: the shuffled order, kept until the number of chords changes
var rnd = Math.random;           // (tests replace this)

resetMask();

// ---------------------------------------------------------------- chord builder
// The grid is the chord. The three knobs under it do not change the chord: they turn the finished arpeggio into a
// longer sequence by playing it again, shifted (see "sequence" in compile):
//   Steps    = how many times the arpeggio is played (1 = once, as it is)
//   Interval = how far each of those is shifted from the one before, in scale steps (= semitones in the Chromatic scale)
//   Octave   = then the whole thing is played again that many octaves up (or down)
// The swap button between the two modules (stepsfirst) puts this stepping BEFORE the inversions: see compile.
function resetMask() {           // a plain triad: scale steps 1, 3, 5
	mask = [];
	for (var d = 0; d < NDEG; d++) mask.push(d === 0 || d === 2 || d === 4 ? 1 : 0);
}
function degrees() {
	var out = [];
	for (var d = 0; d < NDEG; d++) if (mask[d]) out.push(d);
	return out;
}
// click on a cell of the chord builder (d = 0-20)
function toggle(d) {
	d = Math.round(d);
	if (d < 0 || d >= NDEG) return;
	mask[d] = mask[d] ? 0 : 1;
	if (!degrees().length) mask[d] = 1;      // a chord needs at least one note
	saveSoon();
	refresh(false);
}
// double-click on the chord builder: back to a plain triad
function resetchord() { resetMask(); saveSoon(); refresh(false); }
// the INT / SEMI switch on the chord builder: how the cells are labelled
function labelmode(v) { labelMode = v ? 1 : 0; modeBefore = S.scale === CHROMATIC ? modeBefore : labelMode; saveSoon(); views(latched.length > 0); }

// ---------------------------------------------------------------- scale maths
function scale() { return SCALES[Math.max(0, Math.min(SCALES.length - 1, S.scale))]; }
// MIDI pitch -> scale step counted from the key note in octave -2 (notes outside the scale snap down)
function pitchToDeg(p) {
	var sc = scale(), rel = p - S.key, oct = Math.floor(rel / 12), pc = rel - oct * 12, idx = 0;
	for (var i = 0; i < sc.length; i++) if (sc[i] <= pc) idx = i;
	return oct * sc.length + idx;
}
function degToPitch(d) {
	var sc = scale(), oct = Math.floor(d / sc.length), idx = d - oct * sc.length;
	return S.key + oct * 12 + sc[idx];
}
// the chord on a root, in a given inversion: pitches, low to high
function chord(rootPitch, inv) {
	var base = pitchToDeg(rootPitch), degs = degrees(), ps = [], i;
	for (i = 0; i < degs.length; i++) ps.push(degToPitch(base + degs[i]));
	ps.sort(numSort);
	var k, guard;
	for (k = 0; k < inv; k++) {              // up: the lowest note jumps above the highest
		var lo = ps.shift(), top = ps.length ? ps[ps.length - 1] : lo;
		guard = 0;
		do { lo += 12; } while (lo <= top && ++guard < 12);
		ps.push(lo);
	}
	for (k = 0; k > inv; k--) {              // down: the highest note drops below the lowest
		var hi = ps.pop(), bot = ps.length ? ps[0] : hi;
		guard = 0;
		do { hi -= 12; } while (hi >= bot && ++guard < 12);
		ps.unshift(hi);
	}
	var out = [];
	for (i = 0; i < ps.length; i++) if (ps[i] >= 0 && ps[i] <= 127 && out.indexOf(ps[i]) < 0) out.push(ps[i]);
	return out;
}
function numSort(a, b) { return a - b; }
// a chord moved by k scale steps and oct octaves (notes that leave the MIDI range are dropped)
function shifted(notes, k, oct) {
	var out = [];
	for (var i = 0; i < notes.length; i++) {
		var q = (k ? degToPitch(pitchToDeg(notes[i]) + k) : notes[i]) + 12 * oct;
		if (q >= 0 && q <= 127 && out.indexOf(q) < 0) out.push(q);
	}
	return out;
}

// ---------------------------------------------------------------- styles (the order the chords are played in)
function upDown(L) { var o = L.slice(); for (var i = L.length - 2; i >= 1; i--) o.push(L[i]); return o; }
function converge(L) {
	var o = [], a = 0, b = L.length - 1;
	while (a <= b) { o.push(L[a]); if (b !== a) o.push(L[b]); a++; b--; }
	return o;
}
function shuffle(L) {
	var o = L.slice();
	for (var i = o.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = o[i]; o[i] = o[j]; o[j] = t; }
	return o;
}
function ordered(L, style) {
	var n = L.length, o = [], i, R = L.slice().reverse();
	if (n <= 1) return L.slice();
	switch (style) {
	case ST.DOWN: return R;
	case ST.UPDOWN: return upDown(L);
	case ST.DOWNUP: return upDown(R);
	case ST.UPANDDOWN: return L.concat(R);
	case ST.DOWNANDUP: return R.concat(L);
	case ST.CONVERGE: return converge(L);
	case ST.DIVERGE: return converge(L).reverse();
	case ST.CONDIV: return upDown(converge(L));
	case ST.PINKYUP: for (i = 0; i < n - 1; i++) o.push(L[i], L[n - 1]); return o;
	case ST.PINKYUPDOWN: var lowUD = upDown(L.slice(0, n - 1)); for (i = 0; i < lowUD.length; i++) o.push(lowUD[i], L[n - 1]); return o;
	case ST.THUMBUP: for (i = 1; i < n; i++) o.push(L[0], L[i]); return o;
	case ST.THUMBUPDOWN: var hiUD = upDown(L.slice(1)); for (i = 0; i < hiUD.length; i++) o.push(L[0], hiUD[i]); return o;
	case ST.RANDOM: var len = Math.max(8, Math.min(64, n * 4)); for (i = 0; i < len; i++) o.push(L[Math.floor(rnd() * n)]); return o;
	case ST.RANDOMOTHER: return shuffle(L);
	case ST.RANDOMONCE:
		if (!onceOrder || onceOrder.length !== n) { onceOrder = []; for (i = 0; i < n; i++) onceOrder.push(i); onceOrder = shuffle(onceOrder); }
		for (i = 0; i < n; i++) o.push(L[onceOrder[i]]);
		return o;
	}
	return L.slice();            // Up, Play Order, Chord Trigger
}

// ---------------------------------------------------------------- curves
// 0-1 -> 0-1, bent by c (-100..100). 0 = straight line; + = most of the change happens early; - = late.
function bend(x, c) { return Math.pow(Math.max(0, Math.min(1, x)), Math.pow(4, -c / 100)); }
function level(a, b, c, x) { return (a + (b - a) * bend(x, c)) / 100; }
function stepMs() { return S.sync ? 60000 / Math.max(20, tempo) * RATES[S.rate][1] : S.ratefree; }

// ---------------------------------------------------------------- the pattern
// roots: [[pitch, velocity], ...] in the order played. Returns the steps: each a list of
// {p: pitch, v: velocity, d: delay in ms after the step's start, len: length in ms}
function compile(roots) {
	var sm = stepMs(), i, k, r;
	// one chord root per scale note (two keys that snap to the same scale note count once)
	var seen = {}, rs = [];
	for (i = 0; i < roots.length; i++) {
		var dg = pitchToDeg(roots[i][0]);
		if (seen[dg]) continue;
		seen[dg] = 1;
		rs.push(roots[i]);
	}
	if (S.style !== ST.PLAYORDER) rs.sort(function (a, b) { return a[0] - b[0]; });
	// The stepping (Steps, Interval, Octave) as a list of shifts: [scale steps, octaves]
	var shifts = [], od = S.octave < 0 ? -1 : 1, o, sq;
	for (o = 0; o <= Math.abs(S.octave); o++)
		for (sq = 0; sq < S.seqsteps; sq++) shifts.push([sq * S.interval, o * od]);
	// Normally the stepping comes last (below): the finished arpeggio is repeated, shifted. With the swap button
	// on it comes first: every shift acts like one more held key, and the inversions then run over all of them.
	var pre = S.stepsfirst ? shifts : [[0, 0]];
	// every chord in every inversion: first all of them in the starting inversion, then the next one up
	var items = [];
	for (k = 0; k <= S.invs; k++) {
		for (sq = 0; sq < pre.length; sq++) {
			var pass = [];
			for (r = 0; r < rs.length; r++) {
				var rootP = pre[sq][0] || pre[sq][1] ? degToPitch(pitchToDeg(rs[r][0]) + pre[sq][0]) + 12 * pre[sq][1] : rs[r][0];
				pass.push({ notes: chord(rootP, S.start + k), vel: rs[r][1] });
			}
			if (S.style === ST.CHORDTRIGGER) {       // all held chords together
				var all = [], vsum = 0;
				for (r = 0; r < pass.length; r++) {
					vsum += pass[r].vel;
					for (i = 0; i < pass[r].notes.length; i++) if (all.indexOf(pass[r].notes[i]) < 0) all.push(pass[r].notes[i]);
				}
				all.sort(numSort);
				if (pass.length) items.push({ notes: all.slice(0, MAXNOTES), vel: vsum / pass.length });
			} else items = items.concat(pass);
		}
	}
	var seq = ordered(items, S.style), out = [];
	for (i = 0; i < seq.length && out.length < MAXSTEPS; i++)
		for (k = 0; k < S.repeat && out.length < MAXSTEPS; k++) out.push(seq[i]);
	// stepping last (swap button off): the arpeggio so far is played once per shift
	if (!S.stepsfirst && shifts.length > 1) {
		var arp = out;
		out = [];
		for (sq = 0; sq < shifts.length; sq++)
			for (i = 0; i < arp.length && out.length < MAXSTEPS; i++)
				out.push({ notes: shifted(arp[i].notes, shifts[sq][0], shifts[sq][1]), vel: arp[i].vel });
	}
	var M = out.length, cyc = CYCLES[S.scycle] || M, res = [];
	for (i = 0; i < M; i++) {
		var ns = out[i].notes, n = ns.length, st = [];
		if (S.chance < 100 && rnd() * 100 >= S.chance) { res.push(st); continue; }     // this step is skipped
		// strum: the order the notes are hit in
		var ord = [];
		for (k = 0; k < n; k++) ord.push(k);
		if (S.strumdir === 1 || (S.strumdir === 2 && i % 2 === 1)) ord.reverse();
		else if (S.strumdir === 3) ord = shuffle(ord);
		var base = 100 + (out[i].vel - 100) * S.velsens / 100;                          // how hard the key was played
		var sl = level(S.sstart, S.send, S.scurve, cyc > 1 ? (i % cyc) / (cyc - 1) : 0);
		for (var q = 0; q < n; q++) {
			var j = ord[q];                                                             // j = 0 is the lowest note
			var d = sm * S.strum / 100 * (n > 1 ? bend(q / (n - 1), S.strumcurve) : 0);
			if (S.human > 0) d += rnd() * S.human;
			var v = base * sl * level(S.vlow, S.vhigh, S.vcurve, n > 1 ? j / (n - 1) : 0);
			if (S.vrandom > 0) v *= 1 + (rnd() * 2 - 1) * S.vrandom / 100;
			st.push({ p: ns[j], v: Math.max(1, Math.min(127, Math.round(v))), d: Math.round(d * 10) / 10,
			          len: Math.max(5, Math.round(sm * S.gate / 100 * 10) / 10) });
		}
		res.push(st);
	}
	return res;
}
function hasRandom() {
	return S.style === ST.RANDOM || S.style === ST.RANDOMOTHER || S.chance < 100 || S.vrandom > 0 || S.human > 0 || S.strumdir === 3;
}

// Recompute everything and send it out. restart = true: also start the pattern from its first step.
function refresh(restart) {
	var active = latched.length > 0;
	// with no keys held, the view shows what one key (the key note) would play
	steps = compile(active ? latched : [[60 + S.key, 100]]);
	if (active) {
		var M = Math.max(1, steps.length);
		for (var i = 0; i < M; i++) {
			var st = steps[i] || [], row = [i];
			for (var k = 0; k < st.length; k++) row.push(st[k].p, st[k].v, st[k].d, st[k].len);
			if (st.length) outlet(0, row); else outlet(0, "remove", i);
		}
		outlet(1, M);
	}
	outlet(5, stepMs() * S.swing / 100 * 0.5);
	if (restart) outlet(4, 0);
	clock();
	views(active);
}

// ---------------------------------------------------------------- clock
// Synced and Live is playing: a metro locked to Live's transport grid. Otherwise: a metro in milliseconds
// (Live's own Arpeggiator also keeps running while the transport is stopped).
function clock() {
	var want = latched.length ? ((S.sync && playing) ? "S" : "F") : "";
	var arg = want === "S" ? RATES[S.rate][0] : (want === "F" ? Math.max(5, stepMs()) : null);
	if (want !== clockMode) {
		if (clockMode === "S") outlet(2, 0);
		if (clockMode === "F") outlet(3, 0);
		clockMode = want; clockArg = null;
		if (want === "S") { outlet(2, "interval", arg); outlet(2, "quantize", arg); outlet(2, 1); }
		if (want === "F") { outlet(3, "interval", arg); outlet(3, 1); }
		clockArg = arg;
	} else if (want && arg !== clockArg) {
		if (want === "S") { outlet(2, "interval", arg); outlet(2, "quantize", arg); }
		else outlet(3, "interval", arg);
		clockArg = arg;
	}
}

// ---------------------------------------------------------------- displays
function views(active) {
	var sm = stepMs(), pat = ["pat", active ? 1 : 0, steps.length], cnt = 0;
	for (var i = 0; i < steps.length && cnt < 500; i++)
		for (var k = 0; k < steps[i].length && cnt < 500; k++, cnt++)
			pat.push(i, steps[i][k].p, steps[i][k].v, Math.round(steps[i][k].d / sm * 1000) / 1000, Math.round(steps[i][k].len / sm * 1000) / 1000);
	outlet(6, pat);
	outlet(6, "info", KEYS[S.key], S.scale, steps.length);
	// chord builder: the grid, the cell labels in semitones, the chord spelled out
	var degs = degrees(), names = ["names"], base = pitchToDeg(60 + S.key), root = degToPitch(base);
	var semis = ["semis"];
	for (var c = 0; c < NDEG; c++) semis.push(degToPitch(base + c) - root);
	for (var d = 0; d < degs.length; d++) names.push(KEYS[((degToPitch(base + degs[d]) % 12) + 12) % 12]);
	outlet(8, ["mask", labelMode].concat(mask));
	outlet(8, semis);
	outlet(8, names);
	var nv = Math.max(1, degs.length);
	outlet(9, "strum", S.strum, S.strumcurve, S.strumdir, S.human, nv);
	outlet(10, "vel", S.vlow, S.vhigh, S.vcurve, S.vrandom, nv);
	outlet(11, "vel", S.sstart, S.send, S.scurve, 0, Math.max(1, CYCLES[S.scycle] || steps.length));
}

// ---------------------------------------------------------------- messages from the patch
// a knob, menu or button: "p <name> <value>"
function p(name, v) {
	name = String(name);
	if (!S.hasOwnProperty(name)) return;
	v = Number(v);
	if (isNaN(v)) return;
	if (name === "rate") v = Math.max(0, Math.min(RATES.length - 1, Math.round(v)));
	if (S[name] === v) return;
	if (name === "scale") {                              // Chromatic: label the grid in semitones (0 = the root);
		if (v === CHROMATIC) {                           // any other scale: back to what it was
			if (!loadedInChromatic) { modeBefore = labelMode; labelMode = 1; }   // (a loaded set already holds both)
			loadedInChromatic = false;
		}
		else if (S.scale === CHROMATIC) labelMode = modeBefore;
	}
	S[name] = v;
	if (name === "sync") {                               // show the knob that is in use
		outlet(7, "script", "hide", v ? "RateFree" : "RateSync");
		outlet(7, "script", "show", v ? "RateSync" : "RateFree");
	}
	if (name === "hold" && !v) {                         // Hold off: let go of everything that is not held down
		var keep = [];
		for (var i = 0; i < latched.length; i++) if (phys.hasOwnProperty(latched[i][0])) keep.push(latched[i]);
		latched = keep;
	}
	refresh(false);
}
// "note <pitch> <velocity>" from the MIDI input (velocity 0 = key up)
function note(pitch, vel) {
	var i, was = latched.length;
	if (vel > 0) {
		if (S.hold && physCount === 0) latched = [];     // Hold: the first key of a new chord replaces the old one
		if (!phys.hasOwnProperty(pitch)) physCount++;
		phys[pitch] = vel;
		for (i = 0; i < latched.length; i++) if (latched[i][0] === pitch) break;
		if (i === latched.length) latched.push([pitch, vel]); else latched[i][1] = vel;
		refresh(was === 0 || S.retrig === 1);
	} else {
		if (phys.hasOwnProperty(pitch)) { delete phys[pitch]; physCount--; }
		if (!S.hold) {
			for (i = latched.length - 1; i >= 0; i--) if (latched[i][0] === pitch) latched.splice(i, 1);
			refresh(false);
		}
	}
}
// the step being played (from the patch). At the start of each round the random parts are rolled again.
function step(i) { if (i === 0 && latched.length && hasRandom()) refresh(false); }
function tempo_(v) { if (v > 0 && v !== tempo) { tempo = v; refresh(false); } }
function anything() {
	var a = arrayfromargs(arguments);
	if (messagename === "tempo") tempo_(a[0]);
	else if (messagename === "playing") { playing = a[0] ? 1 : 0; clock(); }
}
// the device has loaded: put everything on the displays
function init() {
	outlet(7, "script", "hide", S.sync ? "RateFree" : "RateSync");
	outlet(7, "script", "show", S.sync ? "RateSync" : "RateFree");
	refresh(false);
}
// ---------------------------------------------------------------- print: the pattern in the view becomes a MIDI clip
// Makes a MIDI clip on this device's track in the ARRANGEMENT, starting at the song position (the playhead, rounded
// down to a whole beat), and writes the pattern into it exactly as shown in the view (strum, swing, velocities and
// note lengths included; with no keys held, the preview pattern). Every stage is reported in the Max Console.
// If this Live cannot make Arrangement clips from a device, the clip goes to the first empty Session slot instead.
function say(t) { outlet(6, "say", t); post("HyperArp print: " + t + "\n"); }
// a number out of whatever the Live API hands back (a number, a one-item list, or text)
function num(v) {
	if (v instanceof Array) v = v[0];
	var n = Number(v);
	return isNaN(n) ? parseFloat(String(v)) : n;
}
function apiOk(a) { return a && num(a.id) !== 0 && !isNaN(num(a.id)); }
function printclip() {
	if (!steps.length) { say("Nothing to print"); return; }
	try {
		var dev = new LiveAPI("this_device"), m = String(dev.unquotedpath).match(/^live_set tracks \d+/);
		post("HyperArp print: device at " + dev.unquotedpath + "\n");
		if (!m) { say("Print needs the device on a MIDI track"); return; }
		var track = new LiveAPI(m[0]);
		var sm = stepMs(), sb = S.sync ? RATES[S.rate][1] : sm * tempo / 60000;      // one step in beats
		var len = Math.max(0.0625, steps.length * sb), notes = [];
		for (var st = 0; st < steps.length; st++) {
			var sw = st % 2 === 1 ? sm * S.swing / 100 * 0.5 : 0;                    // as the patch delays every second step
			for (var k = 0; k < steps[st].length; k++) {
				var nt = steps[st][k], t0 = (st * sm + nt.d + sw) / sm * sb;
				if (t0 >= len) continue;
				notes.push({ pitch: nt.p, start_time: t0, duration: Math.max(0.01, nt.len / sm * sb), velocity: nt.v });
			}
		}
		// 1. the Arrangement, at the song position
		var at = Math.max(0, Math.floor(num(new LiveAPI("live_set").get("current_song_time")) + 1e-6));
		if (isNaN(at)) at = 0;
		var clip = null, where = "";
		var made = track.call("create_midi_clip", at, len);
		post("HyperArp print: create_midi_clip at beat " + at + ", " + len + " beats ->", made, "\n");
		if (made instanceof Array && made.length > 1) clip = new LiveAPI("id " + made[made.length - 1]);
		if (!apiOk(clip)) {                              // no id came back: look for the new clip on the track
			clip = null;
			var na = track.getcount("arrangement_clips");
			for (var c = 0; c < na; c++) {
				var cand = new LiveAPI(m[0] + " arrangement_clips " + c);
				if (apiOk(cand) && Math.abs(num(cand.get("start_time")) - at) < 0.001 && countNotes(cand, len) <= 0) { clip = cand; break; }
			}
		}
		if (clip) where = "the Arrangement at beat " + (at + 1);
		// 2. this Live has no Arrangement clips for devices: the first empty Session slot
		if (!clip) {
			var n = track.getcount("clip_slots"), slotPath = null, slot = null, i;
			for (i = 0; i < n; i++) {
				slot = new LiveAPI(m[0] + " clip_slots " + i);
				if (num(slot.get("has_clip")) === 0) { slotPath = m[0] + " clip_slots " + i; break; }
			}
			if (!slotPath) { say("No Arrangement clip possible in this Live, and no empty clip slot"); return; }
			slot.call("create_clip", len);
			clip = new LiveAPI(slotPath + " clip");
			if (!apiOk(clip)) { say("Could not make a clip (see the Max Console)"); return; }
			where = "Session slot " + (i + 1) + " (no Arrangement clips in this Live)";
		}
		clip.call("add_new_notes", { notes: notes });        // Live 11 and later
		if (countNotes(clip, len) === 0) {                   // nothing arrived: the older way (Live 10)
			clip.call("set_notes");
			clip.call("notes", notes.length);
			for (var q = 0; q < notes.length; q++)
				clip.call("note", notes[q].pitch, notes[q].start_time.toFixed(4), notes[q].duration.toFixed(4), notes[q].velocity, 0);
			clip.call("done");
		}
		clip.set("name", "HyperArp " + KEYS[S.key]);
		say("Printed " + notes.length + " notes to " + where);
	} catch (e) {
		say("Print failed: " + e);
	}
}
// how many notes the clip holds, or -1 if that cannot be told
function countNotes(clip, len) {
	try {
		var r = clip.call("get_notes_extended", 0, 128, 0, len + 4);
		var d = JSON.parse(String(r instanceof Array ? r.join("") : r));
		return d && d.notes ? d.notes.length : -1;
	} catch (e) { return -1; }
}

// stop everything (all keys up), e.g. for a panic button
function panic() { phys = {}; physCount = 0; latched = []; refresh(false); }

// ---------------------------------------------------------------- saved with the Live set ([pattr @bindto brain])
// Only the chord builder's grid and its label switch need this: every knob is a Live parameter, saved by Live itself.
var saveTask = null;
function saveNow() { notifyclients(); }
function saveSoon() {
	if (!saveTask) saveTask = new Task(saveNow, this);
	saveTask.cancel();
	saveTask.schedule(250);
}
function getvalueof() { return [2, labelMode].concat(mask, [modeBefore, S.scale === CHROMATIC ? 1 : 0]); }
function setvalueof() {
	var a = arrayfromargs(arguments), off;
	if (a[0] === 2 && a.length >= 2 + NDEG) { labelMode = a[1] ? 1 : 0; modeBefore = a[2 + NDEG] ? 1 : 0; loadedInChromatic = !!a[3 + NDEG] && S.scale !== CHROMATIC; off = 2; }
	else if (a[0] === 1 && a[1] && a.length >= 4 + NDEG) off = 4;      // v0.1: a hand-edited chord
	else return;
	for (var d = 0; d < NDEG; d++) mask[d] = a[off + d] ? 1 : 0;
	if (!degrees().length) mask[0] = 1;
	refresh(false);
}
