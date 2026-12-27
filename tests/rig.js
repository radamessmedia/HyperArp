// Test rig: loads the real brain with Max's API mocked, and collects everything it sends out.
const fs = require('fs');
module.exports = function rig(dist, opts) {
  opts = opts || {};
  const out = [], tasks = [];
  let seed = opts.seed || 1;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  function Task(fn, self) { const t = { fire: () => fn.call(self), schedule() { t.due = true; }, cancel() { t.due = false; } }; tasks.push(t); return t; }
  const api = { out, tasks, notified: 0 };
  // Live, as far as Print needs it: opts.live = { path: device path, slots: [has_clip 0/1, ...], legacy: true = a Live without add_new_notes }
  const live = opts.live || { path: 'live_set tracks 2 devices 0', slots: [1, 0, 0] }; api.live = live; live.calls = []; live.clipNotes = [];
  function LiveAPI(path) { this.unquotedpath = path === 'this_device' ? live.path : path; const self = this;
    this.getcount = () => live.slots.length;
    this.get = k => [live.slots[+self.unquotedpath.split(' ').pop()]];
    this.set = (k, v) => live.calls.push(['set', self.unquotedpath, k, v]);
    this.call = (name, ...a) => { live.calls.push([name, self.unquotedpath, ...a]);
      if (name === 'create_clip') live.slots[+self.unquotedpath.split(' ').pop()] = 1;
      if (name === 'add_new_notes' && !live.legacy) live.clipNotes.push(...a[0].notes);
      if (name === 'note') live.clipNotes.push({ pitch: a[0], start_time: +a[1], duration: +a[2], velocity: a[3] });
      if (name === 'get_notes_extended') return JSON.stringify({ notes: live.clipNotes }); }; }
  const ctx = { Task, LiveAPI, post() {}, outlet: (n, ...a) => out.push([n, ...[].concat(...a)]), notifyclients() { api.notified++; }, arrayfromargs: a => Array.from(a), __rnd: rnd };
  const src = fs.readFileSync(dist + '/hyperarp_brain.js', 'utf8');
  const exp = 'p,note,step,init,panic,toggle,resetchord,labelmode,print,getvalueof,setvalueof,anything,compile,chord,ordered,bend';
  api.brain = new Function(...Object.keys(ctx), 'var messagename = "";' + src + ';rnd = __rnd; return {' + exp + ', S: S, ST: ST, RATES: RATES, msg: function (n, v) { messagename = n; anything(v); }, state: function () { return { steps: steps, latched: latched, mask: mask, clockMode: clockMode }; } };')(...Object.values(ctx));
  // the step table as the [coll] in the patch would hold it after all the brain's messages
  api.table = () => { const t = {}; let n = 1; for (const m of out) { if (m[0] === 0) { if (m[1] === 'remove') delete t[m[2]]; else t[m[1]] = m.slice(2); } if (m[0] === 1) n = m[1]; } return { n, rows: t }; };
  api.last = o => { const m = out.filter(x => x[0] === o); return m[m.length - 1]; };
  return api;
};
