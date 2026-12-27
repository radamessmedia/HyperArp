#!/usr/bin/env python3
"""Builds the HyperArp Max for Live MIDI effect from the files in src/.

Outputs:
  dist/HyperArp.amxd       the device with its scripts next to it (the build to open in Max and edit)
  dist/HyperArp.maxpat     the same patch as a plain Max patcher (fallback)
  dist/hyperarp_*.js       the scripts
  release/HyperArp.amxd    single file with the scripts inside it (the one to put in the User Library)

Edit the .js files in src/ or the layout below and re-run:  python3 build_hyperarp.py
The builder and the look (colours, knob style, module grid) are the ones from Simplest.
"""
import json, os, shutil, struct, time

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "src")
DIST = os.path.join(HERE, "dist")
APPV = {"major": 8, "minor": 6, "revision": 5, "architecture": "x64", "modernui": 1}


class Patch:
    def __init__(self):
        self.boxes, self.lines, self.params = [], [], {}
        self.n = 0

    def add(self, maxclass, rect, text=None, ins=1, outs=1, otypes=None, pres=None, **attrs):
        self.n += 1
        oid = "obj-%d" % self.n
        b = {"id": oid, "maxclass": maxclass, "numinlets": ins, "numoutlets": outs,
             "patching_rect": [float(v) for v in rect]}
        if otypes is not None:
            b["outlettype"] = otypes
        elif outs:
            b["outlettype"] = [""] * outs
        if text is not None:
            b["text"] = text
        if pres is not None:
            b["presentation"] = 1
            b["presentation_rect"] = [float(v) for v in pres]
        b.update(attrs)
        self.boxes.append({"box": b})
        return oid

    def obj(self, text, x, y, ins=1, outs=1, otypes=None, w=None, **kw):
        w = w or max(40, 7 * len(text) + 12)
        return self.add("newobj", [x, y, w, 22], text=text, ins=ins, outs=outs, otypes=otypes, **kw)

    def msg(self, text, x, y, **kw):
        return self.add("message", [x, y, max(40, 7 * len(text) + 12), 22], text=text, ins=2, outs=1, **kw)

    def comment(self, text, rect, pres=None, **kw):
        return self.add("comment", rect, text=text, ins=1, outs=0, pres=pres, **kw)

    def connect(self, a, ao, b, bi):
        self.lines.append({"patchline": {"source": [a, ao], "destination": [b, bi]}})

    def live(self, maxclass, rect, pres, longname, shortname, ins, outs, otypes,
             ptype=0, mn=0.0, mx=127.0, unit=1, initial=None, invisible=0, enum=None,
             exponent=None, units=None, extra=None, info=None):
        va = {"parameter_longname": longname, "parameter_shortname": shortname,
              "parameter_type": ptype, "parameter_invisible": invisible,
              "parameter_unitstyle": unit}
        if ptype in (0, 1):
            va["parameter_mmin"] = float(mn)
            va["parameter_mmax"] = float(mx)
        if enum:
            va["parameter_enum"] = enum
            va["parameter_mmax"] = float(len(enum) - 1)
        if initial is not None:
            va["parameter_initial_enable"] = 1
            va["parameter_initial"] = [initial]
        else:
            va["parameter_initial_enable"] = 0
        if exponent:
            va["parameter_exponent"] = float(exponent)
        if units:
            va["parameter_units"] = units
        attrs = {"parameter_enable": 1, "varname": longname,
                 "saved_attribute_attributes": {"valueof": va}}
        if info:   # shown in Live's Info View when the mouse is over the control
            attrs["annotation"] = info
            attrs["annotation_name"] = info_name(longname, shortname)
        if extra:
            attrs.update(extra)
        oid = self.add(maxclass, rect, ins=ins, outs=outs, otypes=otypes, pres=pres, **attrs)
        self.params[oid] = [longname, shortname, 0]
        return oid


def info_name(longname, shortname):
    """Title for Live's Info View."""
    return shortname


def patcher_json(p, rect, extra=None):
    d = {"fileversion": 1, "appversion": APPV, "classnamespace": "box",
         "rect": rect, "bglocked": 0, "openinpresentation": 0,
         "default_fontsize": 10.0, "default_fontface": 0, "default_fontname": "Arial",
         "gridonopen": 1, "gridsize": [15.0, 15.0], "gridsnaponopen": 1,
         "objectsnaponopen": 1, "statusbarvisible": 2, "toolbarvisible": 1,
         "boxanimatetime": 200, "enablehscroll": 1, "enablevscroll": 1,
         "description": "", "digest": "", "tags": "", "style": "",
         "subpatcher_template": "", "assistshowspatchername": 0,
         "boxes": p.boxes, "lines": p.lines}
    if extra:
        d.update(extra)
    return d




# --------------------------------------------------------------------- look (the same as Simplest)
LILAC = [0.62, 0.65, 0.96, 1.0]
KNOBNAME = [0.80, 0.82, 1.0, 0.85]   # knob names (above the knobs): bold lilac
KNOBVAL = [1.0, 1.0, 1.0, 1.0]       # the value under each knob: white
NEEDLE = [1.0, 1.0, 1.0, 1.0]        # knob pointer: white
ACCENT = [0.0, 0.85, 1.0, 1.0]       # knob value arc: cyan
PANEL_BG = [0.205, 0.21, 0.24, 1.0]
GRAIN_BG = [0.16, 0.165, 0.19, 1.0]  # the darker shade of PANEL_BG


def fill(color):
    """Panel colour for every Max version: the old bgcolor plus the newer bgfillcolor."""
    return {"bgcolor": color, "mode": 0,
            "bgfillcolor": {"type": "color", "color": color, "color1": color, "color2": color,
                            "angle": 270.0, "proportion": 0.39, "autogradient": 0.0}}
DEVICE_W = 980.0
#
# Layout (presentation coordinates [x, y, w, h] on the 169 px tall device). The modules tile the device edge
# to edge with no gaps or lines, on the same grid as Simplest:
#   PATTERN view 0-378 x 0-102; under it Style / Key / Scale 0-94, ARP knobs 94-236, INVERSION knobs 236-378 |
#   CHORD builder 378-530 (sequence knobs Steps / Interval / Octave under it) | STRUM 530-702 (top) / VOICE velocity 530-702 (bottom) | STEP velocity 702-922 | OUT 922-980
#
VIEW = [0, 0, 378, 102]
ROW_Y = 102                      # top of the bottom strip
KNOB_Y = ROW_Y + (169 - ROW_Y - 48) // 2     # every bottom-row knob: same height, centred in the strip
MENU_W = 94                      # Style / Key / Scale menus (left corner of the strip under the view)
COLW = (378 - MENU_W) / 6.0      # the rest of the strip: 6 equal knob columns (3 arp + 3 inversion)
INV_X = int(round(MENU_W + 3 * COLW))        # where the inversion knobs start (236)
CHORD_X, CHORD_W = 384, 140      # Chord module content area (6 px margin each side)
LABEL_H = 13                     # a knob = a name label in the top LABEL_H pixels + the knob (own name hidden) below
KNOB_Y2 = KNOB_Y + LABEL_H
KNOB_H = 48 - LABEL_H


def col(i, w=44):
    """x of a w-wide control centred in knob column i (0-5) under the pattern view."""
    return int(round(MENU_W + (i + 0.5) * COLW - w / 2.0))


def spread(widths, x0=CHORD_X, width=CHORD_W):
    """x positions for items laid out across [x0, x0+width] with equal gaps (first/last touch the edges)."""
    gap = (width - sum(widths)) / max(1, len(widths) - 1)
    xs, x = [], x0
    for w in widths:
        xs.append(round(x, 1))
        x += w + gap
    return xs


# The menus and enum knobs. Keep in step with the tables at the top of src/hyperarp_brain.js.
STYLES = ["Up", "Down", "UpDown", "DownUp", "Up & Down", "Down & Up", "Converge", "Diverge", "Con & Diverge",
          "Pinky Up", "Pinky UpDown", "Thumb Up", "Thumb UpDown", "Play Order", "Chord Trigger",
          "Random", "Random Other", "Random Once"]
KEY_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
SCALE_NAMES = ["Major", "Minor", "Dorian", "Phrygian", "Lydian", "Mixolydian", "Locrian", "Harmonic Minor",
               "Melodic Minor", "Major Pentatonic", "Minor Pentatonic", "Blues", "Whole Tone", "Diminished", "Chromatic"]
RATE_NAMES = ["1/1", "1/2", "1/2T", "1/4", "1/4T", "1/8D", "1/8", "1/8T", "1/16D", "1/16", "1/16T", "1/32", "1/32T", "1/64"]
STRUM_DIRS = ["Up", "Down", "Alt", "Random"]
CYCLE_NAMES = ["Pattern", "2", "3", "4", "6", "8", "12", "16"]

# Info View texts (Live shows these when the mouse is over a control). Edit freely.
INFO = {
    "Style": "The order the chords are played in. With one key held, the pattern walks through the chord's inversions; "
             "with several keys, each key's chord in the first inversion, then all of them in the next one. "
             "Chord Trigger plays all held chords together. Play Order follows the order you pressed the keys.",
    "Key": "The key note of the scale.",
    "Scale": "The scale the chords are built from. Keys outside the scale snap down to the nearest scale note.",
    "Rate": "How long a step is, in note values of the Live set's tempo (T = triplet, D = dotted).",
    "Rate Free": "How long a step is, in milliseconds (Sync off).",
    "Gate": "Note length as a share of the step. Above 100% the notes overlap the next step.",
    "Swing": "Delays every second step. 66% is close to a triplet shuffle.",
    "Inversions": "How many inversions the pattern climbs through after the starting one. 0 = the chord in one position only.",
    "Start Inversion": "The inversion the pattern starts from. Negative = downwards (the top note drops below the others).",
    "Repeats": "How many times each chord is played before the pattern moves on.",
    "Steps": "Turns the arpeggio into a longer sequence: it is played this many times, each time shifted by the "
             "Interval knob from the time before. 1 = once, as it is. The chord in the grid is not changed.",
    "Step Interval": "How far each repeat of the arpeggio (Steps) is shifted, in scale steps: semitones in the Chromatic "
                     "scale, notes of the scale otherwise (2 = a third up, 7 = an octave in a 7-note scale). 0 = no shift.",
    "Octave": "After that, the whole sequence is played again this many octaves up, one octave at a time "
              "(negative = down). 0 = no extra octaves.",
    "Steps First": "Off: the inversions run first and Steps repeats the finished arpeggio, shifted. On: the stepping runs "
                   "first and the inversions run over all the stepped chords.",
    "Strum Amount": "How much of the step the strum takes: 0% = all notes together, 100% = the last note lands on the next step.",
    "Strum Curve": "The strum's timing. 0 = even. Positive = slow start, then faster. Negative = fast start, then slower.",
    "Strum Direction": "Up = lowest note first, Down = highest first, Alt = up on one step and down on the next, Random.",
    "Strum Human": "Adds a random delay of up to this many milliseconds to every note.",
    "Voice Vel Low": "Velocity of the chord's lowest note, as a share of the played velocity.",
    "Voice Vel High": "Velocity of the chord's highest note. The notes in between follow the curve.",
    "Voice Vel Curve": "Bends the velocity curve across the chord's notes.",
    "Voice Vel Random": "Random velocity change per note, up to this much louder or softer.",
    "Step Vel Start": "Velocity at the first step of the cycle, as a share of the played velocity.",
    "Step Vel End": "Velocity at the last step of the cycle. The steps in between follow the curve.",
    "Step Vel Curve": "Bends the velocity curve across the steps.",
    "Step Vel Cycle": "How many steps the step curve spans before it starts again. Pattern = the whole pattern.",
    "Hold": "Keeps the pattern playing after you let go of the keys. New keys replace it; keys added while others are held join it.",
    "Retrigger": "On: every new key restarts the pattern from its first step.",
    "Sync": "On: the Rate knob is in note values and the steps lock to Live's grid while Live is playing. Off: Rate is in milliseconds.",
    "Velocity": "How much the played velocity counts. 0% = every chord starts from velocity 100, 100% = as played.",
    "Chance": "The chance that a step is played. Below 100% steps are left out at random.",
}
JSUI_INFO = {
    "label": ("", ""),
    "view": ("Pattern", "The arpeggio as a piano roll: one column per step, one bar per note. Strummed notes start later in "
                        "their column, louder notes are brighter, the step being played is green. With no keys held it "
                        "shows what the key note alone would play. Printer button (bottom right): makes a MIDI clip "
                        "of what is shown on this track in the Arrangement, at the song position (playhead)."),
    "swap": ("Steps First", "Swaps the order of the two modules either side of it. Off: inversions first, then Steps / Interval "
                            "/ Octave repeat the finished arpeggio (C, C/E, then Dm, Dm/F ...). On: the stepping first, then "
                            "the inversions over all of it (C, Dm, Em, then C/E, Dm/F, Em/G). Automate it as Steps First."),
    "chord": ("Chord Builder", "The cells are scale steps above the key you play. Click a cell to add or remove that note. "
                               "INT / SEMI (top right) switches the labels: INT = intervals (1 = the root, 3 = a third), "
                               "SEMI = semitones above the root, starting at 0 (chosen by itself in the Chromatic scale). "
                               "Double-click empty space: back to a triad. The bottom line spells the chord on the key "
                               "note. The knobs below repeat the finished arpeggio, shifted; they do not change the chord."),
    "strum": ("Strum", "When each note of the chord is hit within a step. Drag left/right: Amount. Drag up/down: Curve "
                       "(double-click = even)."),
    "vvel": ("Voice Velocity", "Velocity across the notes of a chord, lowest note on the left. Drag up/down in the left half: "
                               "Low. In the right half: High. Alt + drag: bend the curve (Alt + double-click = straight)."),
    "svel": ("Step Velocity", "Velocity across the steps of the pattern (or of the Cycle length). Drag up/down in the left "
                              "half: Start. In the right half: End. Alt + drag: bend the curve (Alt + double-click = straight)."),
}


def build_device():
    p = Patch()
    c = p.connect
    tint = {"activedialcolor": ACCENT, "activeneedlecolor": NEEDLE, "textcolor": KNOBVAL}
    tabtint = {"activebgoncolor": LILAC}

    def L(maxclass, pres, ln, sn, ins, outs, otypes, **kw):
        return p.live(maxclass, [pres[0] + 1000, pres[1] + 1000, pres[2], pres[3]], pres, ln, sn, ins, outs,
                      otypes, info=INFO.get(ln), **kw)

    def dial(px, py, ln, sn, dw=44, dh=48, **kw):
        ex = dict(tint); ex.update(kw.pop("extra", {}) or {})
        return L("live.dial", [px, py, dw, dh], ln, sn, 1, 2, ["", "float"], extra=ex, **kw)

    def menu(pres, ln, sn, enum, **kw):
        return L("live.menu", pres, ln, sn, 1, 3, ["", "", "float"], ptype=2, enum=enum, unit=10, **kw)

    def text(pres, ln, sn, label, mode, texton=None, style=None, **kw):
        ex = {"mode": mode, "text": label, "texton": texton or label}
        ex.update(tabtint)
        ex.update(style or {})
        return L("live.text", pres, ln, sn, 1, 2, ["", ""], ptype=2, enum=["off", "on"], unit=10, extra=ex, **kw)

    def jsui(fname, pres, key, args=None, outs=1):
        name, txt = JSUI_INFO[key]
        attrs = {"filename": fname, "parameter_enable": 0, "annotation": txt, "annotation_name": name, "border": 0}
        if args:
            attrs["jsarguments"] = args
        return p.add("jsui", [pres[0] + 1400, pres[1] + 300, pres[2], pres[3]], ins=1, outs=outs,
                     otypes=[""] * outs, pres=pres, **attrs)

    def label(text_, x, y, w):
        jsui("hyperarp_label.js", [x, y, w, LABEL_H], "label", [text_], outs=0)
        p.boxes[-1]["box"]["ignoreclick"] = 1

    def knob(x, name, ln, sn, w=44, y=KNOB_Y, **kw):
        """A knob in the bottom-row style: bold lilac name on top, the knob (own name hidden) below."""
        label(name, x, y, w)
        return dial(x, y + LABEL_H, ln, sn, dw=w, dh=KNOB_H, extra={"showname": 0}, **kw)

    def small(x, y, name, ln, sn, **kw):
        """A knob of the 2 x 2 groups (Strum, Voice velocity): name above, no number (the display shows the values)."""
        p.comment(name, [x, 900 + y - 12, 40, 12], pres=[x, y - 12, 40, 12], fontsize=9.0,
                  textjustification=1, textcolor=KNOBNAME, ignoreclick=1)
        return dial(x, y, ln, sn, dw=40, dh=26, extra={"showname": 0, "shownumber": 0}, **kw)

    # ---- background tiles (they never overlap each other; the displays draw their own backgrounds)
    for rect, color in (([0, ROW_Y, INV_X, 169 - ROW_Y], PANEL_BG),            # Style / Key / Scale + arp knobs
                        ([INV_X, ROW_Y, 378 - INV_X, 169 - ROW_Y], GRAIN_BG),  # inversion knobs: darker shade
                        ([378, ROW_Y, 152, 169 - ROW_Y], PANEL_BG),            # sequence knobs
                        ([616, 0, 86, 84], GRAIN_BG),                          # strum knobs
                        ([616, 84, 86, 85], GRAIN_BG),                         # voice velocity knobs
                        ([702, ROW_Y, 220, 169 - ROW_Y], PANEL_BG),            # step velocity knobs
                        ([922, 0, DEVICE_W - 922, 169], GRAIN_BG)):            # OUT
        p.add("panel", rect, ins=1, outs=0, otypes=[], pres=rect, background=1,
              ignoreclick=1, rounded=0, border=0, **fill(color))

    # ---- brain + what is saved with the set (the hand-edited chord; every knob is saved by Live itself)
    brain = p.add("newobj", [20, 300, 200, 22], text="js hyperarp_brain.js", ins=1, outs=12,
                  otypes=[""] * 12, varname="brain")
    pattr = p.add("newobj", [240, 300, 200, 22], text="pattr chorddata @bindto brain", ins=1, outs=3,
                  otypes=["", "", ""], parameter_enable=1, varname="chorddata",
                  saved_attribute_attributes={"valueof": {
                      "parameter_longname": "chorddata", "parameter_shortname": "chorddata",
                      "parameter_type": 3, "parameter_invisible": 1,
                      "parameter_initial_enable": 0}})
    p.params[pattr] = ["chorddata", "chorddata", 0]
    tp = p.obj("thispatcher", 480, 300, ins=1, outs=2, otypes=["", ""])
    c(brain, 7, tp, 0)          # shows the Rate knob that is in use (synced / free)

    # ---- init: Live's tempo and transport state, then draw the displays
    td = p.obj("live.thisdevice", 20, 20, ins=1, outs=3, otypes=["bang", "int", "int"])
    tb2 = p.obj("t b b", 20, 55, outs=2, otypes=["bang", "bang"])
    m_path = p.msg("path live_set", 140, 90)
    lpath = p.obj("live.path", 140, 125, ins=1, outs=3, otypes=["", "", ""])
    otempo = p.obj("live.observer tempo", 140, 160, ins=2, outs=2, otypes=["", ""])
    oplay = p.obj("live.observer is_playing", 300, 160, ins=2, outs=2, otypes=["", ""])
    ptempo = p.obj("prepend tempo", 140, 195)
    pplay = p.obj("prepend playing", 300, 195)
    m_init = p.msg("init", 20, 90)
    c(td, 0, tb2, 0); c(tb2, 1, m_path, 0); c(tb2, 0, m_init, 0)
    c(m_path, 0, lpath, 0); c(lpath, 0, otempo, 1); c(lpath, 0, oplay, 1)
    c(otempo, 0, ptempo, 0); c(oplay, 0, pplay, 0)
    c(ptempo, 0, brain, 0); c(pplay, 0, brain, 0); c(m_init, 0, brain, 0)

    # ---- MIDI in: notes go to the brain (they are not passed on); everything else passes straight through
    mi = p.obj("midiin", 20, 420, ins=1, outs=1, otypes=["int"])
    mp = p.obj("midiparse", 20, 455, ins=1, outs=8, otypes=[""] * 7 + ["int"])
    pnote = p.obj("prepend note", 20, 490)
    mf = p.obj("midiformat", 20, 900, ins=7, outs=2, otypes=["int", ""], w=160)
    mo = p.obj("midiout", 20, 940, ins=1, outs=0)
    c(mi, 0, mp, 0); c(mp, 0, pnote, 0); c(pnote, 0, brain, 0)
    for k in (1, 2, 3, 4, 5, 6):            # poly pressure, controllers, program, aftertouch, pitch bend, channel
        c(mp, k, mf, k)
    c(mf, 0, mo, 0)

    # ---- the player. It runs in Max's timing thread; the brain only fills in the table of steps.
    # clocks: one locked to Live's transport (while Live plays, Sync on), one in milliseconds (otherwise)
    msync = p.obj("metro 8n @quantize 8n", 420, 420, ins=2, outs=1, otypes=["bang"])
    mfree = p.obj("metro 125", 600, 420, ins=2, outs=1, otypes=["bang"])
    c(brain, 2, msync, 0); c(brain, 3, mfree, 0)
    tick = p.obj("t b b", 420, 460, outs=2, otypes=["bang", "bang"])
    c(msync, 0, tick, 0); c(mfree, 0, tick, 0)
    # swing: every second step gets an extra delay (the right outlet of [t b b] fires first)
    par = p.obj("i", 600, 500, ins=2, outs=1, otypes=["int"])
    pt = p.obj("t i i", 600, 535, outs=2, otypes=["int", "int"])
    pflip = p.obj("== 0", 680, 570, ins=2, outs=1, otypes=["int"])
    swmul = p.obj("* 0.", 600, 570, ins=2, outs=1, otypes=["float"])
    c(tick, 1, par, 0); c(par, 0, pt, 0); c(pt, 1, pflip, 0); c(pflip, 0, par, 1); c(pt, 0, swmul, 0)
    c(brain, 5, swmul, 1)
    # step counter: 0, 1, ... steps-1, round and round
    idx = p.obj("i", 420, 500, ins=2, outs=1, otypes=["int"])
    mod = p.obj("% 1", 420, 535, ins=2, outs=1, otypes=["int"])
    ti = p.obj("t i i", 420, 570, outs=2, otypes=["int", "int"])
    inc = p.obj("+ 1", 500, 605, ins=2, outs=1, otypes=["int"])
    c(tick, 0, idx, 0); c(idx, 0, mod, 0); c(mod, 0, ti, 0); c(ti, 1, inc, 0); c(inc, 0, idx, 1)
    c(brain, 1, mod, 1)                     # number of steps
    c(brain, 4, idx, 1); c(brain, 4, par, 1)   # restart the pattern
    # the table: step -> pitch velocity delay length (x notes)
    table = p.obj("coll", 420, 640, ins=1, outs=4, otypes=["", "", "", "bang"])
    c(brain, 0, table, 0); c(ti, 0, table, 0)
    it = p.obj("zl iter 4", 420, 675, ins=2, outs=2, otypes=["", ""])
    un = p.obj("unpack 0 0 0. 0.", 420, 710, outs=4, otypes=["int", "int", "float", "float"])
    swadd = p.obj("+ 0.", 560, 745, ins=2, outs=1, otypes=["float"])
    pipe = p.obj("pipe 0 0 0. 0", 420, 785, ins=4, outs=3, otypes=["int", "int", "float"])
    mk = p.obj("makenote 100 250 @repeatmode 1", 420, 820, ins=3, outs=2, otypes=["int", "int"])
    pk = p.obj("pack 0 0", 420, 860, ins=2, outs=1)
    c(table, 0, it, 0); c(it, 0, un, 0)
    c(un, 3, pipe, 2); c(un, 2, swadd, 0); c(swmul, 0, swadd, 1); c(swadd, 0, pipe, 3)
    c(un, 1, pipe, 1); c(un, 0, pipe, 0)
    c(pipe, 2, mk, 2); c(pipe, 1, mk, 1); c(pipe, 0, mk, 0)
    c(mk, 1, pk, 1); c(mk, 0, pk, 0); c(pk, 0, mf, 0)
    pstep = p.obj("prepend step", 700, 640)
    c(ti, 0, pstep, 0); c(pstep, 0, brain, 0)

    # ---- displays
    view = jsui("hyperarp_view.js", VIEW, "view")
    c(brain, 6, view, 0); c(pstep, 0, view, 0)
    # the view's print button. [deferlow]: the Live API may only make a clip from the low-priority thread.
    dl = p.obj("deferlow", 700, 300)
    c(view, 0, dl, 0); c(dl, 0, brain, 0)
    chordv = jsui("hyperarp_chord.js", [378, 0, 152, ROW_Y], "chord")
    c(brain, 8, chordv, 0); c(chordv, 0, brain, 0)
    strumv = jsui("hyperarp_strum.js", [530, 0, 86, 84], "strum")
    c(brain, 9, strumv, 0)
    vvel = jsui("hyperarp_vel.js", [530, 84, 86, 85], "vvel", ["VOICE", "Low", "High"])
    c(brain, 10, vvel, 0)
    svel = jsui("hyperarp_vel.js", [702, 0, 220, ROW_Y], "svel", ["STEP VELOCITY", "Start", "End"])
    c(brain, 11, svel, 0); c(pstep, 0, svel, 0)

    ctl = []          # (brain name, object)

    # ---- under the pattern view: Style / Key / Scale menus, arp knobs, inversion knobs
    MW = MENU_W - 8
    ctl += [("style", menu([4, 106, MW, 15], "Style", "Style", STYLES, initial=0)),
            ("key", menu([4, 127, MW, 15], "Key", "Key", KEY_NAMES, initial=0)),
            ("scale", menu([4, 148, MW, 15], "Scale", "Scale", SCALE_NAMES, initial=0))]
    # Rate: two knobs in one spot. The brain shows the one in use (Sync on: note values; off: milliseconds).
    label("Rate", col(0), KNOB_Y, 44)
    rs = dial(col(0), KNOB_Y2, "Rate", "Rate", dh=KNOB_H, extra={"showname": 0}, ptype=2, enum=RATE_NAMES, unit=10, initial=6)
    p.boxes[-1]["box"]["varname"] = "RateSync"
    rf = dial(col(0), KNOB_Y2, "Rate Free", "Rate", dh=KNOB_H, extra={"showname": 0}, mn=10, mx=1000, unit=2, exponent=2, initial=125.0)
    p.boxes[-1]["box"].update({"varname": "RateFree", "hidden": 1})
    ctl += [("rate", rs), ("ratefree", rf),
            ("gate", knob(col(1), "Gate", "Gate", "Gate", mn=1, mx=200, unit=5, initial=50.0)),
            ("swing", knob(col(2), "Swing", "Swing", "Swing", mn=0, mx=100, unit=5, initial=0.0)),
            ("invs", knob(col(3), "Invs", "Inversions", "Invs", ptype=1, mn=0, mx=8, unit=0, initial=2)),
            ("start", knob(col(4), "Start", "Start Inversion", "Start", ptype=1, mn=-4, mx=4, unit=0, initial=0)),
            ("repeat", knob(col(5, 36), "Repeat", "Repeats", "Repeat", w=36, ptype=1, mn=1, mx=8, unit=0, initial=1))]
    # Swap button, on the line between the inversion module and the sequence module (Repeat and Steps have
    # narrower boxes, same centres, so it overlaps nothing). A hidden live.text is the parameter; the icon is its face.
    sfirst = p.live("live.text", [2600, 300, 44, 15], None, "Steps First", "Steps 1st", 1, 2, ["", ""], ptype=2,
                    enum=["off", "on"], unit=10, initial=0, info=INFO["Steps First"], extra={"mode": 1, "text": "Steps 1st", "texton": "Steps 1st"})
    swap = jsui("hyperarp_icon.js", [372, KNOB_Y + 18, 12, 12], "swap", ["swap"])
    c(swap, 0, sfirst, 0); c(sfirst, 0, swap, 0)
    ctl += [("stepsfirst", sfirst)]

    # ---- sequence knobs (under the chord builder): they repeat the finished arpeggio, shifted
    cx = spread([44, 44, 44])
    ctl += [("seqsteps", knob(cx[0] + 4, "Steps", "Steps", "Steps", w=36, ptype=1, mn=1, mx=8, unit=0, initial=1)),
            ("interval", knob(cx[1], "Interval", "Step Interval", "Interval", ptype=1, mn=0, mx=12, unit=9, units="+%d", initial=2)),
            ("octave", knob(cx[2], "Octave", "Octave", "Octave", ptype=1, mn=-3, mx=3, unit=0, initial=0))]

    # ---- strum knobs (right half of the module; the display on the left shows the values)
    s_amt = small(618, 13, "Amount", "Strum Amount", "Amount", mn=0, mx=100, unit=5, initial=20.0)
    s_cur = small(660, 13, "Curve", "Strum Curve", "Curve", mn=-100, mx=100, unit=9, units="%.0f", initial=0.0)
    ctl += [("strum", s_amt), ("strumcurve", s_cur),
            ("strumdir", small(618, 53, "Dir", "Strum Direction", "Dir", ptype=2, enum=STRUM_DIRS, unit=10, initial=0)),
            ("human", small(660, 53, "Human", "Strum Human", "Human", mn=0, mx=50, unit=2, initial=0.0))]
    # ---- voice velocity knobs
    v_lo = small(618, 97, "Low", "Voice Vel Low", "Low", mn=0, mx=100, unit=5, initial=100.0)
    v_hi = small(660, 97, "High", "Voice Vel High", "High", mn=0, mx=100, unit=5, initial=100.0)
    v_cu = small(618, 137, "Curve", "Voice Vel Curve", "Curve", mn=-100, mx=100, unit=9, units="%.0f", initial=0.0)
    ctl += [("vlow", v_lo), ("vhigh", v_hi), ("vcurve", v_cu),
            ("vrandom", small(660, 137, "Random", "Voice Vel Random", "Random", mn=0, mx=100, unit=5, initial=0.0))]
    # ---- step velocity knobs
    ex = spread([42] * 4, x0=706, width=212)
    e_st = knob(ex[0], "Start", "Step Vel Start", "Start", w=42, mn=0, mx=100, unit=5, initial=100.0)
    e_en = knob(ex[1], "End", "Step Vel End", "End", w=42, mn=0, mx=100, unit=5, initial=100.0)
    e_cu = knob(ex[2], "Curve", "Step Vel Curve", "Curve", w=42, mn=-100, mx=100, unit=9, units="%.0f", initial=0.0)
    ctl += [("sstart", e_st), ("send", e_en), ("scurve", e_cu),
            ("scycle", knob(ex[3], "Cycle", "Step Vel Cycle", "Cycle", w=42, ptype=2, enum=CYCLE_NAMES, unit=10, initial=0))]

    # dragging in a display turns the knobs (the knobs are the Live parameters; they tell the brain)
    for k, (disp, sels, targets) in enumerate(((strumv, "amount curve", (s_amt, s_cur)),
                                               (vvel, "start end curve", (v_lo, v_hi, v_cu)),
                                               (svel, "start end curve", (e_st, e_en, e_cu)))):
        rt = p.obj("route " + sels, 900 + 220 * k, 420, outs=len(targets) + 1)
        c(disp, 0, rt, 0)
        for j, t in enumerate(targets):
            c(rt, j, t, 0)

    # ---- OUT: Hold / Retrig / Sync buttons (the look of Simplest's Mono / Last Played / Global), Vel, Chance.
    # Chance sits at KNOB_Y, level with every other knob of the bottom row; Vel is centred between it and the buttons.
    OUT_X, OUT_W, OBH = 921, int(DEVICE_W) - 922 + 2, 17
    DARK = [0.08, 0.08, 0.10, 1.0]
    OFFBG = [0.11, 0.115, 0.14, 1.0]
    LILTXT = [0.80, 0.82, 1.00, 0.85]
    seglook = {"fontname": "Arial Bold", "fontsize": 9.0, "rounded": 0.0,
               "activebgcolor": OFFBG, "bgcolor": OFFBG, "activebgoncolor": LILAC, "bgoncolor": LILAC,
               "activetextcolor": LILTXT, "textcolor": LILTXT, "activetextoncolor": DARK, "textoffcolor": LILTXT,
               "bordercolor": DARK, "focusbordercolor": DARK}
    ctl += [("hold", text([OUT_X, -1, OUT_W, OBH + 2], "Hold", "Hold", "Hold", 1, initial=0, style=seglook)),
            ("retrig", text([OUT_X, OBH, OUT_W, OBH + 1], "Retrigger", "Retrig", "Retrig", 1, initial=0, style=seglook)),
            ("sync", text([OUT_X, 2 * OBH, OUT_W, OBH + 1], "Sync", "Sync", "Free", 1, texton="Sync", initial=1, style=seglook)),
            ("velsens", knob(929, "Vel", "Velocity", "Vel", y=58, mn=0, mx=100, unit=5, initial=100.0)),
            ("chance", knob(929, "Chance", "Chance", "Chance", y=KNOB_Y, mn=0, mx=100, unit=5, initial=100.0))]

    for k, (name, oid) in enumerate(ctl):
        pp = p.obj("prepend p " + name, 20 + 130 * (k % 12), 1000 + 40 * (k // 12), w=120)
        c(oid, 0, pp, 0); c(pp, 0, brain, 0)

    params = dict(p.params)
    params["parameterbanks"] = {}
    params["inherited_shortname"] = 1
    extra = {"openinpresentation": 1, "devicewidth": DEVICE_W, "openrect": [0.0, 0.0, 0.0, 169.0],
             "parameters": params, "dependency_cache": [], "autosave": 0,
             "latency": 0, "is_mpe": 0, "platform_compatibility": 0,
             "minimum_live_version": "", "minimum_max_version": "",
             "default_fontname": "Arial Bold"}
    return {"patcher": patcher_json(p, [60.0, 80.0, 1400.0, 1000.0], extra)}


MIDI_EFFECT = b"mmmm"            # device type: Max MIDI Effect (Simplest, an instrument, uses b"iiii")


def write_amxd(path, patch, devtype=b"iiii"):
    data = json.dumps(patch, indent=1).encode("utf-8") + b"\n\x00"
    with open(path, "wb") as f:
        f.write(b"ampf" + struct.pack("<I", 4) + devtype)
        f.write(b"meta" + struct.pack("<I", 4) + struct.pack("<I", 0))
        f.write(b"ptch" + struct.pack("<I", len(data)) + data)


# ---------------------------------------------------------------------------------------------------------
# Single-file ("frozen") device: what Max's Freeze button produces. The .amxd carries the patcher AND every
# file it needs (the scripts and the voice patch), so it works on its own, with nothing next to it.
#
#   ampf <LE32 4> <device type>   meta <LE32 4> <LE32 7>      (7 = frozen; the plain build writes 0)
#   ptch <LE32 length> then one block, all numbers big-endian:
#     'mx@c' <BE32 16> <BE64 offset of 'dlst' from the 'm' of mx@c>
#     the files' bytes, one after another, the device's own patcher first (at offset 16)
#     'dlst' <BE32 size>  one 'dire' <BE32 size> per file, each made of fields <tag> <BE32 size> <data>:
#        type (JSON | TEXT)   fnam (name, NUL-ended, padded to 4)   sz32 (size)   of32 (offset in the block)
#        vers (0)   flag (0x11 for the device's patcher, 0 for the rest)   mdat (seconds since 1904)
#   Every size counts its own 8-byte header.
# The layout is the one documented and used by other open-source builders that were checked against files
# frozen by Max itself; tests/freeze_test.js re-reads the result and compares every embedded file.
def frozen_bytes(name, patch_json, deps, devtype=b"iiii", mdat=None):
    be32 = lambda n: struct.pack(">I", n)
    field = lambda tag, data: tag + be32(8 + len(data)) + data
    stamp = int(time.time()) + 2082844800 if mdat is None else mdat
    files = [(name, b"JSON", patch_json, 0x11)] + [(n, (b"TEXT" if n.endswith(".js") else b"JSON"), d, 0) for n, d in deps]
    region, dires = b"", b""
    for fname, ftype, data, flag in files:
        raw = fname.encode("ascii")
        raw += b"\x00" * (4 - len(raw) % 4)                    # NUL-ended, padded to a multiple of 4
        st = stamp[fname] if isinstance(stamp, dict) else stamp
        entry = (field(b"type", ftype) + field(b"fnam", raw) + field(b"sz32", be32(len(data)))
                 + field(b"of32", be32(16 + len(region))) + field(b"vers", be32(0)) + field(b"flag", be32(flag))
                 + field(b"mdat", be32(st)))
        dires += b"dire" + be32(8 + len(entry)) + entry
        region += data
    block = b"mx@c" + be32(16) + struct.pack(">Q", 16 + len(region)) + region + b"dlst" + be32(8 + len(dires)) + dires
    return (b"ampf" + struct.pack("<I", 4) + devtype + b"meta" + struct.pack("<I", 4) + struct.pack("<I", 7)
            + b"ptch" + struct.pack("<I", len(block)) + block)


if __name__ == "__main__":
    os.makedirs(DIST, exist_ok=True)
    dev = build_device()
    write_amxd(os.path.join(DIST, "HyperArp.amxd"), dev, MIDI_EFFECT)
    json.dump(dev, open(os.path.join(DIST, "HyperArp.maxpat"), "w"), indent=1)
    for f in sorted(os.listdir(SRC)):          # every script in src/ goes into dist/
        if f.endswith(".js"):
            shutil.copy(os.path.join(SRC, f), os.path.join(DIST, f))
    # the single-file device: release/HyperArp.amxd, with every script inside it
    REL = os.path.join(HERE, "release")
    os.makedirs(REL, exist_ok=True)
    deps = [(f, open(os.path.join(DIST, f), "rb").read()) for f in sorted(os.listdir(DIST)) if f.endswith(".js")]
    pj = json.dumps(dev, indent=1).encode("utf-8") + b"\n"
    open(os.path.join(REL, "HyperArp.amxd"), "wb").write(frozen_bytes("HyperArp.amxd", pj, deps, MIDI_EFFECT))
    print("built ->", DIST)
