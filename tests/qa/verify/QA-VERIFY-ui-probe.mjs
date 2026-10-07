// QA-VERIFY UI-layout reproducer: probe existing QA sessions (jar.json) and find data for U2/U3/U7/U8. 127.0.0.1:8099 only.
import fs from 'node:fs';
const BASE = (process.env.QA_BASE || 'http://127.0.0.1:8099');
const DIR = 'C:/Users/MK/AppData/Local/Temp/claude/D--Claude-code/e7247058-d37e-4461-8ff1-4c0f6e86cbed/scratchpad/qa-tests/';
const jar = JSON.parse(fs.readFileSync(DIR + 'jar.json', 'utf8'));
async function get(who, path) {
  const r = await fetch(BASE + path, { headers: { cookie: (process.env.SESSION_COOKIE || 'dfsession') + '=' + jar[who] } });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, json: j };
}
for (const who of ['admin', 'ceo', 'mkt', 'mktlead', 'rec', 'reclead', 'throwaway', 'lockout']) {
  const r = await get(who, '/api/me');
  console.log('me', who, r.status, r.json && r.json.user ? `${r.json.user.email} role=${r.json.user.role} dept=${r.json.user.department_id} mcp=${r.json.user.must_change_password}` : JSON.stringify(r.json));
}
const me = (await get('admin', '/api/me')).json;
if (me) console.log('depts', me.all_departments.map((d) => `${d.id}:${d.name}[${d.modules.join(',')}]`).join(' | '));
const pl = await get('mkt', '/api/mkt/pipeline');
console.log('pipeline', pl.status, pl.json && pl.json.projects.map((p) => `${p.id}:${p.name}`).join(' | '));
if (pl.json) for (const p of pl.json.projects) {
  const d = await get('mkt', `/api/mkt/projects/${p.id}`);
  if (d.json) console.log(' mktproj', p.id, JSON.stringify(d.json.project.name), 'len', d.json.project.name.length, 'shots', d.json.shots.map((s) => `${s.id}:${s.status}:${s.media.length}`).join(','));
}
const dv = await get('mkt', '/api/mkt/devices');
console.log('devices', dv.status, dv.json && dv.json.devices.map((x) => `${x.id}:${x.name.slice(0, 60)}(${x.name.length})`).join(' | '));
