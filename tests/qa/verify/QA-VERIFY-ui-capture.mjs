// QA-VERIFY UI-layout reproducer: capture real GET responses for one QA user (existing jar.json session) so the
// browser tab can replay them through the app's own api.req (no password typed into the browser).
// usage: node QA-VERIFY-ui-capture.mjs <who> <outName> <path> [path...]
import fs from 'node:fs';
const BASE = (process.env.QA_BASE || 'http://127.0.0.1:8099');
const DIR = 'C:/Users/MK/AppData/Local/Temp/claude/D--Claude-code/e7247058-d37e-4461-8ff1-4c0f6e86cbed/scratchpad/qa-tests/';
const jar = JSON.parse(fs.readFileSync(DIR + 'jar.json', 'utf8'));
const [who, outName, ...paths] = process.argv.slice(2);
const map = {};
for (const p of paths) {
  const r = await fetch(BASE + p, { headers: { cookie: (process.env.SESSION_COOKIE || 'dfsession') + '=' + jar[who] } });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  if (p === '/api/notifications' && json && json.notifications) json.notifications = json.notifications.slice(0, 3); // keep the replay small
  map['GET ' + p] = { status: r.status, json };
  console.log(who, 'GET', p, r.status, text.length + ' chars');
}
const out = DIR + 'verify/QA-VERIFY-cap-' + outName + '.json';
fs.writeFileSync(out, JSON.stringify(map));
console.log('wrote', out, fs.statSync(out).size, 'bytes');
