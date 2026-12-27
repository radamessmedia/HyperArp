// Re-reads release/HyperArp.amxd (the single-file device) and checks that the patch and every script inside it
// are byte for byte the ones in dist/.     node tests/freeze_test.js
const fs = require('fs'); const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) process.exitCode = 1; };
const f = fs.readFileSync('release/HyperArp.amxd');
ok(f.slice(0, 4).toString() === 'ampf' && f.slice(8, 12).toString() === 'mmmm', 'header: a Max MIDI Effect (mmmm)');
ok(f.readUInt32LE(20) === 7, 'marked as frozen');
const p0 = 32, len = f.readUInt32LE(28); ok(p0 + len === f.length && f.slice(p0, p0 + 4).toString() === 'mx@c', 'ptch block spans the rest of the file');
const dl = p0 + Number(f.readBigUInt64BE(p0 + 8)); ok(f.slice(dl, dl + 4).toString() === 'dlst', 'directory found where the header says');
let q = dl + 8; const files = {};
while (q < f.length) { const sz = f.readUInt32BE(q + 4); let r = q + 8; const e = {};
  while (r < q + sz) { const tag = f.slice(r, r + 4).toString(), s = f.readUInt32BE(r + 4), d = f.slice(r + 8, r + s); e[tag] = tag === 'fnam' ? d.toString().replace(/\0+$/, '') : (tag === 'type' ? d.toString() : d.readUInt32BE(0)); r += s; }
  files[e.fnam] = f.slice(p0 + e.of32, p0 + e.of32 + e.sz32); q += sz; }
const want = fs.readdirSync('dist').filter(n => n.endsWith('.js'));
ok(want.every(n => files[n] && files[n].equals(fs.readFileSync('dist/' + n))) && Object.keys(files).length === want.length + 1, 'all ' + want.length + ' scripts are inside, identical to dist/');
const inner = JSON.parse(files['HyperArp.amxd'].toString()), loose = JSON.parse(fs.readFileSync('dist/HyperArp.maxpat', 'utf8'));
ok(JSON.stringify(inner) === JSON.stringify(loose), 'the patch inside is the one in dist/');
const d = fs.readFileSync('dist/HyperArp.amxd'); ok(d.slice(8, 12).toString() === 'mmmm' && d.readUInt32LE(20) === 0 && JSON.stringify(JSON.parse(d.slice(32).toString().replace(/\0+$/, ''))) === JSON.stringify(loose), 'dist/HyperArp.amxd: MIDI effect, not frozen, same patch');
