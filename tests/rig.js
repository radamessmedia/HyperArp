// Test rig: loads the real brain with Max's API mocked, and collects everything it sends out.
const fs = require('fs');
module.exports = function rig(dist, opts) {
  opts = opts || {};
  const out = [], tasks = [];
  let seed = opts.seed || 1;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  function Task(fn, self) { const t = { fire: () => fn.call(self), schedule() { t.due = true; }, cancel() { t.due = false; } }; tasks.push(t); return t; }
  const api = { out, tasks, notified: 0 };
  const ctx = { Task, post() {}, outlet: (n, ...a) => out.push([n, ...[].concat(...a)]), notifyclients() { api.notified++; }, arrayfromargs: a => Array.from(a), __rnd: rnd };
  const src = fs.readFileSync(dist + '/hyperarp_brain.js', 'utf8');
  const exp = 'p,note,step,init,panic,toggle,resetchord,getvalueof,setvalueof,anything,compile,chord,ordered,bend';
  api.brain = new Function(...Object.keys(ctx), 'var messagename = "";' + src + ';rnd = __rnd; return {' + exp + ', S: S, ST: ST, RATES: RATES, msg: function (n, v) { messagename = n; anything(v); }, state: function () { return { steps: steps, latched: latched, mask: mask, custom: custom, clockMode: clockMode }; } };')(...Object.values(ctx));
  // the step table as the [coll] in the patch would hold it after all the brain's messages
  api.table = () => { const t = {}; let n = 1; for (const m of out) { if (m[0] === 0) { if (m[1] === 'remove') delete t[m[2]]; else t[m[1]] = m.slice(2); } if (m[0] === 1) n = m[1]; } return { n, rows: t }; };
  api.last = o => { const m = out.filter(x => x[0] === o); return m[m.length - 1]; };
  return api;
};
