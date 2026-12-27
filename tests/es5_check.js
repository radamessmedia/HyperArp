// Max's [js] and [jsui] run an old JavaScript (ES5): no let/const, arrow functions, template strings, etc.
// A script that uses them does not load at all. This parses every script as ES5.   node tests/es5_check.js dist
// Needs acorn: npm install --no-save acorn
const fs = require('fs'), acorn = require('acorn'); const DIST = process.argv[2] || 'dist'; let bad = 0;
for (const f of fs.readdirSync(DIST).filter(n => n.endsWith('.js'))) {
  const src = fs.readFileSync(DIST + '/' + f, 'utf8');
  try { acorn.parse(src, { ecmaVersion: 5 }); } catch (e) { bad++; console.log('FAIL', f, e.message); continue; }
  const m = src.match(/\.(includes|startsWith|endsWith|padStart|repeat|find|findIndex|assign|from|entries|values)\(/);   // ES6+ library calls
  if (m) { bad++; console.log('FAIL', f, 'uses ' + m[0]); } else console.log('PASS', f, 'is ES5');
}
process.exitCode = bad ? 1 : 0;
