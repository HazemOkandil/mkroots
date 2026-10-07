// QA-VERIFY: remove leftover QA-VERIFY marketing media from a project library (A17 upload by Reception)
import { req, show, loginAll, DEMO_PW } from './QA-VERIFY-access-lib.mjs';
await loginAll({ mkt: ['marketing@dentflow.local', DEMO_PW] });
const pid = Number(process.argv[2] || 35);
const s = await req('mkt', 'GET', `/api/projects/${pid}/shots`);
const lib = ((s.json && s.json.library) || []).filter((m) => /^QA-VERIFY/.test(m.original_name) && /A17/.test(m.original_name));
console.log('leftover:', JSON.stringify(lib.map((m) => ({ id: m.id, name: m.original_name, by: m.uploaded_by_name }))));
for (const m of lib) show('DELETE media ' + m.id, await req('mkt', 'DELETE', `/api/mkt/media/${m.id}`));
