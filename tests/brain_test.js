// Checks the brain (no Max needed): node tests/brain_test.js dist
const rig = require(__dirname + '/rig.js'); const DIST = process.argv[2] || 'dist';
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pitches = r => r.brain.state().steps.map(s => s.map(n => n.p).sort((a, b) => a - b));

{ const r = rig(DIST); const b = r.brain;
  ok(eq(b.chord(60, 0), [60, 64, 67]), 'C major triad on C3: ' + b.chord(60, 0));
  ok(eq(b.chord(60, 1), [64, 67, 72]) && eq(b.chord(60, 2), [67, 72, 76]) && eq(b.chord(60, 3), [72, 76, 79]), 'inversions 1-3 move the lowest note up an octave each time');
  ok(eq(b.chord(60, -1), [55, 60, 64]) && eq(b.chord(60, -2), [52, 55, 60]), 'negative inversions move the top note down');
  ok(eq(b.chord(62, 0), [62, 65, 69]) && eq(b.chord(71, 0), [71, 74, 77]), 'chords follow the scale: D minor on D, B diminished on B');
  ok(eq(b.chord(61, 0), [60, 64, 67]), 'a key outside the scale (C#) snaps down to C');
  b.p('key', 2); b.p('scale', 1);
  ok(eq(b.chord(62, 0), [62, 65, 69]) && eq(b.chord(64, 0), [64, 67, 70]), 'D minor scale: i = D F A, ii dim = E G Bb');
  b.p('key', 0); b.p('scale', 0); b.toggle(6);
  ok(eq(b.chord(60, 0), [60, 64, 67, 71]), 'grid 1 3 5 7 = seventh chord (C E G B)');
  b.toggle(8);
  ok(eq(b.chord(60, 0), [60, 64, 67, 71, 74]) && eq(b.chord(60, 1), [64, 67, 71, 74, 84]), 'ninth chord; its first inversion puts the root above the ninth');
  b.resetchord(); b.p('octave', 1);
  ok(eq(b.chord(60, 0), [72, 76, 79]), 'Octave +1');
  b.p('scale', 10);
  ok(eq(b.chord(60, 0), [72, 77, 82]), 'five-note scale (minor pentatonic): every other scale note = C F Bb'); }

{ const r = rig(DIST); const b = r.brain;       // Voices / Interval stack on top of the grid
  const grid = () => JSON.stringify(r.brain.state().mask);
  const g0 = grid();
  b.p('voices', 2); b.p('interval', 4);
  ok(eq(b.chord(60, 0), [60, 64, 67, 71, 74]) && grid() === g0, 'Voices 2, Interval 4: C triad + the same shape a fifth up (G B D) = C E G B D; the grid is untouched');
  b.p('interval', 2); ok(eq(b.chord(60, 0), [60, 64, 67, 71]), 'Interval 2: triad + triad a third up; shared notes count once (C E G B)');
  b.p('voices', 3); b.p('interval', 7); ok(eq(b.chord(60, 0), [60, 64, 67, 72, 76, 79, 84, 88, 91]), 'Voices 3, Interval 7: the triad in three octaves');
  b.p('voices', 1); ok(eq(b.chord(60, 0), [60, 64, 67]), 'Voices 1: just the grid, whatever Interval says');
  b.toggle(2); b.toggle(4); b.p('voices', 3); b.p('interval', 3);       // grid = root only
  ok(eq(b.chord(60, 0), [60, 65, 71]), 'grid = root only, Voices 3, Interval 3: quartal chord (C F B)');
  b.p('scale', 14); b.p('interval', 7); ok(eq(b.chord(60, 0), [60, 67, 74]), 'Chromatic scale: Interval counts semitones (0, 7, 14)');
  b.resetchord(); b.p('voices', 2); b.p('interval', 6); ok(eq(b.chord(60, 0), [60, 62, 64, 66, 68, 70]), 'Chromatic: grid cells 0 2 4 semitones + a copy a tritone up');
  const lastOf = n => r.out.filter(m => m[0] === 8 && m[1] === n).pop();
  ok(eq(lastOf('semis').slice(2, 9), [0, 1, 2, 3, 4, 5, 6]), 'Chromatic: the semitone labels are 0, 1, 2, ...');
  ok(eq(lastOf('ghost').slice(2), [0,0,0,0,0,0,1, 0,1,0,1,0,0,0, 0,0,0,0,0,0,0]), 'the display is told which cells the stacked copy lands on (6, 8, 10)');
  b.p('scale', 0); ok(eq(lastOf('semis').slice(2, 10), [0, 2, 4, 5, 7, 9, 11, 12]), 'Major: semitone labels 0 2 4 5 7 9 11 12');
  b.p('key', 2); b.p('scale', 1); ok(eq(lastOf('semis').slice(2, 9), [0, 2, 3, 5, 7, 8, 10]), 'D minor: semitone labels counted from the key note (0 2 3 5 7 8 10)');
  b.labelmode(1); ok(lastOf('mask')[2] === 1 && b.getvalueof()[1] === 1, 'SEMI switch: sent to the display and saved');
  b.p('voices', 6); b.p('interval', 1); for (let d = 0; d < 21; d++) if (!r.brain.state().mask[d]) b.toggle(d);
  ok(b.chord(60, 0).length <= 24, 'a chord is capped at 24 notes'); }

{ const r = rig(DIST); const b = r.brain; b.p('strum', 0);
  b.note(60, 100);
  ok(eq(pitches(r), [[60, 64, 67], [64, 67, 72], [67, 72, 76]]), 'one key, Up, Invs 2: root position, 1st, 2nd inversion');
  const t = r.table();
  ok(t.n === 3 && eq(t.rows[0], [60, 100, 0, 125, 64, 100, 0, 125, 67, 100, 0, 125]), 'table row = pitch velocity delay length per note; 1/8 at 120 BPM, Gate 50% = 125 ms');
  ok(r.out.some(m => m[0] === 4 && m[1] === 0), 'first key restarts the pattern');
  ok(eq(r.out.filter(m => m[0] === 3), [[3, 'interval', 250], [3, 1]]) && !r.out.some(m => m[0] === 2), 'Live stopped: the free clock runs at the tempo (250 ms)');
  b.msg('playing', 1);
  ok(eq(r.out.filter(m => m[0] === 2 || m[0] === 3).slice(-4), [[3, 0], [2, 'interval', '8n'], [2, 'quantize', '8n'], [2, 1]]), 'Live starts: switch to the transport-locked clock at 8n');
  b.p('rate', 9);
  ok(eq(r.out.filter(m => m[0] === 2).slice(-2), [[2, 'interval', '16n'], [2, 'quantize', '16n']]) && r.table().rows[0][3] === 62.5, 'Rate 1/16: clock retimed without a restart, notes 62.5 ms');
  b.msg('tempo', 60);
  ok(r.table().rows[0][3] === 125, 'tempo change rescales the note lengths');
  b.p('sync', 0);
  ok(eq(r.out.filter(m => m[0] === 2 || m[0] === 3).slice(-3), [[2, 0], [3, 'interval', 125], [3, 1]]) && r.out.some(m => m[0] === 7 && m[2] === 'show' && m[3] === 'RateFree'), 'Sync off: free clock at Rate Free ms, and the ms knob is shown');
  b.note(60, 0);
  ok(r.brain.state().clockMode === '' && eq(r.last(3), [3, 0]), 'key up: clock stops');
  const view = r.last(6 - 0); ok(r.out.filter(m => m[0] === 6 && m[1] === 'pat').pop()[2] === 0, 'no keys: the view gets a preview pattern (not active)'); }

{ const r = rig(DIST); const b = r.brain; b.p('strum', 0); b.p('invs', 3);
  const run = st => { b.p('style', st); return pitches(r).map(c => c[0]); };
  b.note(60, 100);
  const ST = b.ST;
  ok(eq(run(ST.UP), [60, 64, 67, 72]), 'Up: lowest notes ' + run(ST.UP));
  ok(eq(run(ST.DOWN), [72, 67, 64, 60]), 'Down');
  ok(eq(run(ST.UPDOWN), [60, 64, 67, 72, 67, 64]), 'UpDown (ends not repeated)');
  ok(eq(run(ST.DOWNUP), [72, 67, 64, 60, 64, 67]), 'DownUp');
  ok(eq(run(ST.UPANDDOWN), [60, 64, 67, 72, 72, 67, 64, 60]), 'Up & Down (ends repeated)');
  ok(eq(run(ST.CONVERGE), [60, 72, 64, 67]), 'Converge');
  ok(eq(run(ST.DIVERGE), [67, 64, 72, 60]), 'Diverge');
  ok(eq(run(ST.CONDIV), [60, 72, 64, 67, 64, 72]), 'Con & Diverge');
  ok(eq(run(ST.PINKYUP), [60, 72, 64, 72, 67, 72]), 'Pinky Up');
  ok(eq(run(ST.THUMBUP), [60, 64, 60, 67, 60, 72]), 'Thumb Up');
  ok(eq(run(ST.PINKYUPDOWN), [60, 72, 64, 72, 67, 72, 64, 72]), 'Pinky UpDown');
  ok(eq(run(ST.THUMBUPDOWN), [60, 64, 60, 67, 60, 72, 60, 67]), 'Thumb UpDown');
  const ro = run(ST.RANDOMONCE), ro2 = run(ST.RANDOMONCE);
  ok(eq(ro.slice().sort(), [60, 64, 67, 72]) && eq(ro, ro2), 'Random Once: every chord once, the same order each time (' + ro + ')');
  const rr = run(ST.RANDOM); ok(rr.length >= 8 && rr.every(x => [60, 64, 67, 72].includes(x)), 'Random: ' + rr.length + ' random picks');
  const before = JSON.stringify(pitches(r)); r.out.length = 0; b.step(0);
  ok(r.out.some(m => m[0] === 0), 'Random: the pattern is rolled again at the start of each round');
  b.p('style', ST.UP); r.out.length = 0; b.step(0); ok(r.out.length === 0, 'no random parts: nothing is recomputed at the round start');
  b.p('repeat', 2); ok(eq(pitches(r).map(c => c[0]), [60, 60, 64, 64, 67, 67, 72, 72]), 'Repeat 2');
  b.p('repeat', 1); b.p('start', -1); ok(eq(pitches(r).map(c => c[0]), [55, 60, 64, 67]), 'Start -1: begins one inversion below'); }

{ const r = rig(DIST); const b = r.brain; b.p('strum', 0); b.p('invs', 1);
  b.note(64, 90); b.note(60, 100); b.note(67, 80);
  ok(eq(pitches(r).map(c => c[0]), [60, 64, 67, 64, 67, 71]), 'three keys, Up: C Em G in root position, then all three in first inversion');
  ok(eq(r.brain.state().steps.map(s => s[0].v), [100, 90, 80, 100, 90, 80]), 'each chord takes the velocity of its key');
  b.p('style', b.ST.PLAYORDER); ok(eq(pitches(r).map(c => c[0]).slice(0, 3), [64, 60, 67]), 'Play Order follows the order played');
  b.p('style', b.ST.CHORDTRIGGER); ok(eq(pitches(r), [[60, 64, 67, 71, 74], [64, 67, 71, 72, 74, 76, 79]]) , 'Chord Trigger: all held chords together, one step per inversion');
  b.p('style', 0); b.note(61, 100); ok(pitches(r).length === 6, 'a key that snaps onto a held scale note adds no extra chord');
  b.note(61, 0); b.p('velsens', 0); ok(r.brain.state().steps.every(s => s.every(n => n.v === 100)), 'Vel 0%: every note at velocity 100'); }

{ const r = rig(DIST); const b = r.brain; b.p('invs', 0); b.p('strum', 50); b.note(60, 100);
  const d = () => r.brain.state().steps[0].map(n => [n.p, n.d]);
  ok(eq(d(), [[60, 0], [64, 62.5], [67, 125]]), 'Strum 50% Up: notes spread evenly over half the step (0, 62.5, 125 ms)');
  b.p('strumdir', 1); ok(eq(d(), [[67, 0], [64, 62.5], [60, 125]]), 'Down: top note first');
  b.p('strumdir', 2); b.p('invs', 1); ok(r.brain.state().steps[0][0].p === 60 && r.brain.state().steps[1][0].p === 72, 'Alt: up on the first step, down on the second');
  b.p('strumdir', 0); b.p('invs', 0); b.p('strumcurve', 100); const up = d()[1][1]; b.p('strumcurve', -100); const dn = d()[1][1];
  ok(up > 62.5 && dn < 62.5 && d()[2][1] === 125, 'Curve bends the middle note later (+) or earlier (-); the ends stay (' + up + ' / ' + dn + ' ms)');
  b.p('strumcurve', 0); b.p('human', 20); const h = d(); ok(h.every((x, i) => x[1] >= [0, 62.5, 125][i] && x[1] <= [0, 62.5, 125][i] + 20), 'Human adds 0-20 ms per note');
  b.p('human', 0); b.p('swing', 50); ok(eq(r.last(5), [5, 62.5]), 'Swing 50% = every second step 62.5 ms late (a quarter of a 250 ms step)'); }

{ const r = rig(DIST); const b = r.brain; b.p('strum', 0); b.p('invs', 0); b.note(60, 100);
  const v = () => r.brain.state().steps.map(s => s.map(n => n.v));
  b.p('vlow', 100); b.p('vhigh', 50); ok(eq(v(), [[100, 75, 50]]), 'voice curve 100 > 50: 100, 75, 50');
  b.p('vcurve', 100); const a = v()[0][1]; b.p('vcurve', -100); const c2 = v()[0][1]; ok(a < 75 && c2 > 75, 'voice Curve bends the middle note (' + a + ' / ' + c2 + ')');
  b.p('vcurve', 0); b.p('vhigh', 100); b.p('invs', 4); b.p('send', 20);
  ok(eq(v().map(s => s[0]), [100, 80, 60, 40, 20]), 'step curve 100 > 20 across 5 steps: ' + v().map(s => s[0]));
  b.p('scycle', 1); ok(eq(v().map(s => s[0]), [100, 20, 100, 20, 100]), 'Cycle 2: the curve repeats every two steps (accent pattern)');
  b.p('send', 100); b.p('vrandom', 50); const rv = v().map(s => s[0]); ok(rv.some(x => x !== 100) && rv.every(x => x >= 50 && x <= 127), 'Random 50%: velocities vary within range (' + rv + ')');
  b.p('vrandom', 0); b.p('chance', 50); const n = r.brain.state().steps.filter(s => s.length).length; ok(n > 0 && n < 5, 'Chance 50%: some steps are left out (' + n + ' of 5 play)');
  ok(Object.keys(r.table().rows).length === n, 'left-out steps are removed from the table'); b.p('chance', 100);
  b.p('gate', 200); ok(r.brain.state().steps[0][0].len === 500, 'Gate 200% = two steps long'); }

{ const r = rig(DIST); const b = r.brain;       // Hold
  b.p('hold', 1); b.note(60, 100); b.note(64, 100); b.note(60, 0); b.note(64, 0);
  ok(r.brain.state().latched.length === 2 && r.brain.state().clockMode === 'F', 'Hold: the pattern keeps playing after the keys are released');
  b.note(67, 100); ok(eq(r.brain.state().latched.map(x => x[0]), [67]), 'Hold: a new key replaces the held chord');
  b.note(69, 100); ok(r.brain.state().latched.length === 2, 'Hold: a key added while another is down joins it');
  b.note(67, 0); b.note(69, 0); b.p('hold', 0); ok(r.brain.state().latched.length === 0 && r.brain.state().clockMode === '', 'Hold off: everything stops');
  b.p('retrig', 1); b.note(60, 100); r.out.length = 0; b.note(64, 100); ok(r.out.some(m => m[0] === 4), 'Retrigger: a new key restarts the pattern');
  b.p('retrig', 0); r.out.length = 0; b.note(67, 100); ok(!r.out.some(m => m[0] === 4), 'Retrigger off: it does not'); }

{ const r = rig(DIST); const b = r.brain;       // chord builder + saving
  b.toggle(6); ok(eq(b.chord(60, 0), [60, 64, 67, 71]), 'chord builder: clicking cell 7 adds the seventh');
  b.toggle(0); b.toggle(2); b.toggle(4); b.toggle(6); ok(degs(r).length === 1, 'the last note cannot be removed');
  b.resetchord(); b.toggle(3); b.toggle(2);        // sus4: 1 4 5
  ok(eq(b.chord(60, 0), [60, 65, 67]), 'sus4 by hand: C F G');
  const saved = b.getvalueof(); ok(r.tasks.length === 1, 'a chord edit asks Live to save (once, shortly after)');
  // a saved set opens: whichever comes first (the knobs or the saved grid), the grid survives
  const r2 = rig(DIST); r2.brain.setvalueof(...saved); r2.brain.p('voices', 2); r2.brain.p('interval', 7);
  ok(eq(r2.brain.chord(60, 0), [60, 65, 67, 72, 77, 79]), 'reload, saved grid then knobs: sus4, stacked an octave up');
  const r3 = rig(DIST); r3.brain.p('voices', 2); r3.brain.p('interval', 7); r3.brain.setvalueof(...saved);
  ok(eq(r3.brain.chord(60, 0), [60, 65, 67, 72, 77, 79]), 'reload, knobs then saved grid: the same');
  r3.brain.p('voices', 4); ok(eq(JSON.stringify(r3.brain.state().mask), JSON.stringify(r.brain.state().mask)), 'turning Voices never changes the grid');
  const r4 = rig(DIST); r4.brain.setvalueof(1, 1, 3, 1, ...r.brain.state().mask); ok(eq(r4.brain.chord(60, 0), [60, 65, 67]), 'a hand-edited chord saved by v0.1 still loads'); }
function degs(r) { return r.brain.state().mask.filter(Boolean); }

{ const r = rig(DIST); const b = r.brain;       // limits
  b.p('invs', 8); b.p('repeat', 8); b.p('style', b.ST.UPANDDOWN); for (let n = 36; n < 96; n++) b.note(n, 100);
  const st = r.brain.state().steps; ok(st.length === 256, 'pattern length is capped at 256 steps');
  ok(st.every(s => s.every(n => n.p >= 0 && n.p <= 127 && n.v >= 1 && n.v <= 127 && n.d >= 0 && n.len >= 5)), 'every note has a valid pitch, velocity, delay and length');
  b.p('octave', 3); b.p('start', 4); ok(r.brain.state().steps.every(s => s.every(n => n.p <= 127)), 'notes above 127 are dropped, not wrapped');
  b.panic(); ok(r.brain.state().clockMode === '', 'panic stops the clock'); }
