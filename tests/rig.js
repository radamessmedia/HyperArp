// Test rig: loads the real brain with Max's API mocked, and collects everything it sends out.
const fs = require('fs');
module.exports = function rig(dist, opts) {
  opts = opts || {};
  const out = [], tasks = [];
  let seed = opts.seed || 1;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  function Task(fn, self) { const t = { fire: () => fn.call(self), schedule() { t.due = true; }, cancel() { t.due = false; } }; tasks.push(t); return t; }
  const api = { out, tasks, notified: 0 };
  // Live, as far as Print needs it: opts.live = { path: device path, slots: [has_clip 0/1, ...], songTime: beats,
  //   arrangement: false = a Live that cannot make Arrangement clips, noId: true = create_midi_clip hands back nothing,
  //   legacy: true = a Live without add_new_notes }
  const live = Object.assign({ path: 'live_set tracks 2 devices 0', slots: [1, 0, 0], songTime: 8.3 }, opts.live || {}); api.live = live; live.calls = []; live.clipNotes = []; live.arr = [];
  function LiveAPI(path) { this.unquotedpath = path === 'this_device' ? live.path : path; const self = this, P = () => self.unquotedpath, last = () => +P().split(' ').pop();
    const arrClip = () => /^id /.test(P()) ? live.arr.find(c => c.id === last()) : (/arrangement_clips/.test(P()) ? live.arr[last()] : null);
    this.id = /^id /.test(P()) ? (arrClip() ? last() : 0) : (/arrangement_clips/.test(P()) ? (arrClip() ? arrClip().id : 0) : (/ clip$/.test(P()) ? (live.slots[+P().split(' ').slice(-2)[0]] ? 5 : 0) : 1));
    this.getcount = k => k === 'arrangement_clips' ? live.arr.length : live.slots.length;
    this.get = k => k === 'current_song_time' ? [live.songTime] : (k === 'start_time' ? [arrClip().start] : [live.slots[last()]]);
    this.set = (k, v) => live.calls.push(['set', P(), k, v]);
    this.call = (name, ...a) => { live.calls.push([name, P(), ...a]);
      if (name === 'create_midi_clip') { if (live.arrangement === false) return undefined; live.arr.push({ id: 77 + live.arr.length, start: a[0], len: a[1] }); return live.noId ? undefined : ['id', 76 + live.arr.length]; }
      if (name === 'create_clip') live.slots[last()] = 1;
      if (name === 'add_new_notes' && !live.legacy) live.clipNotes.push(...a[0].notes);
      if (name === 'note') live.clipNotes.push({ pitch: a[0], start_time: +a[1], duration: +a[2], velocity: a[3] });
      if (name === 'get_notes_extended') return JSON.stringify({ notes: live.clipNotes }); }; }
  const ctx = { Task, LiveAPI, post() {}, outlet: (n, ...a) => out.push([n, ...[].concat(...a)]), notifyclients() { api.notified++; }, arrayfromargs: a => Array.from(a), __rnd: rnd };
  const src = fs.readFileSync(dist + '/hyperarp_brain.js', 'utf8');
  const exp = 'p,note,step,init,panic,toggle,resetchord,labelmode,printclip,getvalueof,setvalueof,anything,compile,chord,ordered,bend';
  api.brain = new Function(...Object.keys(ctx), 'var messagename = "";' + src + ';rnd = __rnd; return {' + exp + ', S: S, ST: ST, RATES: RATES, msg: function (n, v) { messagename = n; anything(v); }, state: function () { return { steps: steps, latched: latched, mask: mask, clockMode: clockMode }; } };')(...Object.values(ctx));
  // the step table as the [coll] in the patch would hold it after all the brain's messages
  api.table = () => { const t = {}; let n = 1; for (const m of out) { if (m[0] === 0) { if (m[1] === 'remove') delete t[m[2]]; else t[m[1]] = m.slice(2); } if (m[0] === 1) n = m[1]; } return { n, rows: t }; };
  api.last = o => { const m = out.filter(x => x[0] === o); return m[m.length - 1]; };
  return api;
};
