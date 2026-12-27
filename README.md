# HyperArp: a Max for Live arpeggiator that plays chords of a scale through their inversions

![HyperArp layout preview](preview.png)

A Max MIDI Effect. Hold one key and HyperArp builds the chord that belongs on that note of the chosen scale,
then steps through its inversions in the order you pick (the styles of Live's Arpeggiator). Hold several keys
and it walks through each key's chord. Steps, Interval and Octave then repeat that arpeggio, shifted, into a longer chord sequence. Each chord can be strummed, and two velocity curves shape the notes
inside a chord and the steps of the pattern. Same look and build system as Simplest.

**Status: v0.6.** v0.1 to v0.5 have been loaded in Live. v0.6 (the pattern starts on the note) is tested the same way as before but not yet loaded in Live. The logic, the patch wiring and the single-file packaging are covered
by the tests below and the displays are rendered outside Max (`tests/preview.js`). See "First run" for what to check.

| Module | What's in it |
|---|---|
| **Pattern** (big display) | The arpeggio as a piano roll: one column per step, one bar per note. Strummed notes start later in their column, louder notes are brighter, the step being played is green. With no keys held it shows what the key note alone would play. **Print** (printer button, bottom right): makes a MIDI clip of exactly what is shown (strum, swing, velocities and note lengths included) on the device's track in the **Arrangement**, starting at the song position (the playhead, rounded down to a whole beat), and says where it went. If your Live cannot make Arrangement clips from a device, it uses the first empty Session slot and says so. |
| **Style / Key / Scale** (under the display) | **Style**: Up, Down, UpDown, DownUp, Up & Down, Down & Up, Converge, Diverge, Con & Diverge, Pinky Up, Pinky UpDown, Thumb Up, Thumb UpDown, Play Order, Chord Trigger, Random, Random Other, Random Once. **Key** and **Scale** (15 scales): keys outside the scale snap down to the nearest scale note. |
| **Arp knobs** | **Rate** (note values, or milliseconds with Sync off), **Gate** (1-200%), **Swing**. |
| **Inversion knobs** | **Invs**: how many inversions the pattern climbs through (0 = one position only). **Start**: the inversion it starts from (negative = downwards). **Repeat**: times each chord is played. |
| **Chord** | The chord builder: 21 cells = scale steps above the key you play. Click cells to add or remove notes; the bottom line spells the chord on the key note. **INT / SEMI** (top right) switches the cell labels between intervals (1 = the root, 3 = a third, 8 = the octave) and semitones above the root starting at 0 (other scales show the distances on the key note, e.g. Major = 0 2 4 5 7 9 11). Choosing the **Chromatic** scale switches to SEMI by itself (0, 1, 2, ...) and another scale switches back. Double-click empty space: back to a triad. |
| **Sequence knobs** (under the chord builder) | They do not change the chord: they arpeggiate the arpeggio. **Steps**: the finished arpeggio is played this many times (1 = once). **Interval**: each of those is shifted this far from the one before, in scale steps (semitones in the Chromatic scale; 0 = plain repeats). **Octave**: then the whole sequence is played again that many octaves up, one octave at a time (negative = down). Example in C major, one key, Invs 1, Steps 3, Interval 1: C, C/E, Dm, Dm/F, Em, Em/G. |
| **Swap button** (between Repeat and Steps) | Swaps the order of the inversion module and the sequence module. Off (default): inversions first, then the stepping repeats the finished arpeggio: C, C/E, Dm, Dm/F, Em, Em/G. On: the stepping first, then the inversions (and the Style and Repeat) run over all the stepped chords: C, Dm, Em, C/E, Dm/F, Em/G. Automate it as Steps First. |
| **Strum** | Display: when each note is hit within a step (drag left/right = Amount, up/down = Curve). Knobs: **Amount** (share of the step), **Curve** (even, speeding up or slowing down), **Dir** (Up, Down, Alt, Random), **Human** (random delay in ms). |
| **Voice** velocity | Velocity across the notes of a chord, lowest on the left. Drag the left half up/down for **Low**, the right half for **High**, Alt + drag for **Curve**. **Random** varies each note. |
| **Step velocity** | Velocity across the steps. **Start**, **End**, **Curve**, and **Cycle**: how many steps the curve spans before it repeats (Pattern = the whole pattern; 2 = an accent on every other step). |
| **Out** | **Hold**, **Retrig** (a new key restarts the pattern), **Sync / Free** (Rate in note values of Live's tempo, or in ms), **Vel** (how much the played velocity counts), **Chance** (steps left out at random). |

Every knob, menu and button is a Live parameter (automation, mapping, saved with the set). The chord builder's grid
and its INT / SEMI switch are saved with the set too. Hover over anything for a description in Live's Info View.

## Install
- **Single file:** `release/HyperArp.amxd` has the patch and all scripts inside it. Put it anywhere in your User
  Library and drag it onto a MIDI track, before an instrument.
- **Loose files (for editing):** `dist/`: `HyperArp.amxd` plus its `.js` files, which must stay in one folder.

## First run: what to check
1. The device loads with no errors in the Max Console (it prints `HyperArp brain 0.6 loaded`).
2. Hold a key, or play a clip into it: the first chord sounds on the note itself, with Live running or stopped.
3. Things I could not verify without Max, in order of likelihood to need a tweak:
   - the clock (`metro` with its `interval` set by message): it is a plain millisecond metro started on the first note, so the pattern follows the note you play, not Live's grid. Its step length follows Live's tempo;
   - `midiformat` passing controllers, pitch bend and aftertouch through unchanged;
   - Print: it uses the Live API from the script (`Track.create_midi_clip` for the Arrangement, then `add_new_notes`, with the older `set_notes` calls as a fallback). The calls are tested against a stand-in for Live, not Live itself. Every stage is written to the Max Console as `HyperArp print: ...`, so if nothing appears, the console shows how far it got;
   - Swing: every second step counted from the last pattern restart is delayed, not every off-beat of Live's grid.

## How it's built (all of it is editable)
- `src/hyperarp_brain.js`: scales, chords, inversions, styles, strum and velocity maths. It writes the pattern into a
  table: for every step, `pitch velocity delay-ms length-ms` per note.
- The patch plays that table in Max's timing thread: clock -> step counter -> `coll` -> `pipe` (strum and swing
  delays) -> `makenote` -> `midiout`. The script is never in the timing path; only a change of keys or knobs passes
  through it (so the very first chord after a key press can be a few milliseconds late when Live is busy).
- `src/hyperarp_view.js`, `_chord.js`, `_strum.js`, `_vel.js`, `_label.js`: the displays. Colours are at the top of each file.
- `build_hyperarp.py` regenerates `dist/` and `release/`: `python3 build_hyperarp.py`. Layout, parameter ranges and Info
  View texts are in it. The menus' entries (`STYLES`, `SCALE_NAMES`, `RATE_NAMES`, ...) must match the tables at the top of the brain.

## Tests (no Max needed)
`node tests/brain_test.js dist` (chords, inversions, every style, strum, velocity curves, hold, clock messages, saving),
`node tests/patch_sim.js dist` (runs the whole built patch with the real scripts on a virtual clock and checks the MIDI that comes out: timing, note-offs, knobs, displays, Print),
`node tests/layout_check.js dist` (patch cords, parameter names and defaults, overlaps, gaps),
`node tests/freeze_test.js` (the single file holds exactly the tested scripts),
`node tests/es5_check.js dist` (the scripts parse as the old JavaScript Max runs; needs `npm install --no-save acorn`),
`node tests/preview.js dist preview.png` (draws the device with the real display scripts; needs `npm install --no-save canvas`).

## Known limits / ideas for next steps
- Print puts the clip at the song position; a clip already there is overwritten for that stretch, as when you insert one by hand. A pattern rolled at random is printed as it is at that moment.
- Random styles, Chance, Random velocity and Human are rolled once per round of the pattern, not per step.
- No Groove menu, Offset, Repeats-count or velocity Decay/Target as in Live's Arpeggiator.
- In SEMI mode outside the Chromatic scale, the labels are exact for the key note; on other scale notes a cell can be a semitone off (a third is 3 or 4 semitones depending on the note).
- The scale is set on the device; it does not follow the Live set's scale (Live 12).
