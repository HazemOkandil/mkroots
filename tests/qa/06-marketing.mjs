import { req, jar, load, save, check, expectStatus, upload } from './lib.mjs';
Object.assign(jar, load('jar.json'));
const P = load('qa-projects.json'); const W = load('wf.json');
const has = async (u, frag) => (await req(u, 'GET', '/api/notifications')).json.notifications.some((x) => x.title.includes(frag));
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 0xff, 0xd9]);
// pipeline fields
const pl = (await req('mkt', 'GET', '/api/mkt/pipeline')).json;
const keys = Object.keys(pl.projects[0]).sort(); console.log('pipeline keys:', keys.join(','));
check('pipeline excludes sales/accounting/marketing/reception projects', !pl.projects.some((p) => [P.sales, P.acc, P.mkt, P.rec].includes(p.id)));
check('pipeline does not include details text', !keys.includes('details'));
const mp = (await req('mkt', 'GET', `/api/mkt/projects/${W.pid}`)).json; console.log('mkt project keys:', Object.keys(mp).join(','), '| project:', Object.keys(mp.project).join(','));
console.log('deliverables', JSON.stringify(mp.deliverables));
// shot workflow on QA design WF project
let r = await req('mkt', 'POST', `/api/mkt/projects/${W.pid}/shots`, { title: 'QA-API chair close-up', stage: 'after', kind: 'photo', assigned_department_id: 1, required: true, note: 'n' });
expectStatus('marketing member adds shot assigned to Design', r, 200); const shot = r.json.id;
expectStatus('duplicate shot title -> 400', await req('mkt', 'POST', `/api/mkt/projects/${W.pid}/shots`, { title: 'QA-API chair close-up', assigned_department_id: 1 }), 400);
check('design member notified of shot', await has('dmem', 'Marketing asks for: QA-API chair close-up'));
expectStatus('design member cannot add shots', await req('dmem', 'POST', `/api/mkt/projects/${W.pid}/shots`, { title: 'QA-API x' }), 403);
expectStatus('mkt shot on Sales project -> 404', await req('mkt', 'POST', `/api/mkt/projects/${P.sales}/shots`, { title: 'QA-API x' }), 404);
const my = (await req('dmem', 'GET', '/api/mkt/my-shots')).json.shots; check('shot in design my-shots', my.some((s) => s.id === shot));
expectStatus('site member cannot upload to design shot', await upload('smem', `/api/mkt/upload?line=turnkey&shot=${shot}`, 'QA-API a.jpg', JPG), 403);
expectStatus('video to photo shot -> 400', await upload('dmem', `/api/mkt/upload?line=turnkey&shot=${shot}`, 'QA-API a.mp4', JPG), 400);
expectStatus('non-media extension -> 400', await upload('dmem', `/api/mkt/upload?line=turnkey&shot=${shot}`, 'QA-API a.pdf', JPG), 400);
r = await upload('dmem', `/api/mkt/upload?line=turnkey&shot=${shot}&title=QA-API%20photo`, 'QA-API a.jpg', JPG); expectStatus('design member uploads photo to shot', r, 200); const m1 = r.json.id;
check('marketing notified of upload', await has('mkt', 'uploaded: QA-API chair close-up'));
expectStatus('reshoot without note -> 400', await req('mkt', 'POST', `/api/mkt/shots/${shot}/review`, { decision: 'reshoot' }), 400);
expectStatus('design lead cannot review shots', await req('dlead', 'POST', `/api/mkt/shots/${shot}/review`, { decision: 'approve' }), 403);
expectStatus('marketing asks reshoot', await req('mkt', 'POST', `/api/mkt/shots/${shot}/review`, { decision: 'reshoot', note: 'QA-API darker please' }), 200);
check('uploader notified of reshoot', await has('dmem', 'Reshoot needed: QA-API chair close-up'));
expectStatus('review a non-submitted shot -> 400', await req('mkt', 'POST', `/api/mkt/shots/${shot}/review`, { decision: 'approve' }), 400);
r = await upload('dmem', `/api/mkt/upload?line=turnkey&shot=${shot}`, 'QA-API b.jpg', JPG); const m2 = r.json.id;
expectStatus('marketing approves', await req('mkt', 'POST', `/api/mkt/shots/${shot}/review`, { decision: 'approve' }), 200);
check('uploader notified of approval', await has('dmem', 'Approved: QA-API chair close-up'));
expectStatus('design member views own media', await req('dmem', 'GET', `/api/mkt/media/${m1}/view`, undefined, { binary: true }), 200);
expectStatus('sales cannot view design media', await req('sales', 'GET', `/api/mkt/media/${m1}/view`, undefined, { binary: true }), 403);
const rg = await req('mkt', 'GET', `/api/mkt/media/${m1}/view`, undefined, { binary: true, headers: { range: 'bytes=2-5' } }); check('range request 206', rg.status === 206 && rg.headers.get('content-range') === `bytes 2-5/${JPG.length}`, `${rg.status} ${rg.headers.get('content-range')}`);
const rg2 = await req('mkt', 'GET', `/api/mkt/media/${m1}/view`, undefined, { binary: true, headers: { range: 'bytes=999-' } }); check('unsatisfiable range 416', rg2.status === 416, String(rg2.status));
expectStatus('thumb must be JPEG', await req('dmem', 'POST', `/api/mkt/media/${m1}/thumb`, undefined, { raw: Buffer.from('nope') }), 400);
expectStatus('uploader sets thumb', await req('dmem', 'POST', `/api/mkt/media/${m1}/thumb`, undefined, { raw: JPG }), 200);
expectStatus('thumb served', await req('dmem', 'GET', `/api/mkt/media/${m1}/thumb`, undefined, { binary: true }), 200);
expectStatus('other design member cannot delete my media', await req('desmem2', 'DELETE', `/api/mkt/media/${m2}`), 403);
// permission
expectStatus('marketing sets publish permission', await req('mkt', 'PATCH', `/api/mkt/projects/${W.pid}/permission`, { permission: 'granted', note: 'QA-API ok' }), 200);
expectStatus('bad permission value -> 400', await req('mkt', 'PATCH', `/api/mkt/projects/${W.pid}/permission`, { permission: 'maybe' }), 400);
expectStatus('design lead cannot set permission', await req('dlead', 'PATCH', `/api/mkt/projects/${W.pid}/permission`, { permission: 'granted' }), 403);
// phase delivered -> walkthrough
expectStatus('design lead sets phase delivered (members cannot, decision 13)', await req('dlead','PATCH', `/api/projects/${W.pid}`, { phase: 'delivered' }), 200);
check('marketing notified Delivered + walkthrough', await has('mkt', 'Delivered: QA-API Design WF'));
expectStatus('unknown phase -> 400', await req('dmem', 'PATCH', `/api/projects/${W.pid}`, { phase: 'done' }), 400);
// devices
r = await req('mkt', 'POST', '/api/mkt/devices', { name: 'QA-API Chair X1', brand: 'QA', model: 'X1', in_stock: 3, status: 'live' }); expectStatus('marketing adds device', r, 200); const dev = r.json.id;
expectStatus('device without name -> 400', await req('mkt', 'POST', '/api/mkt/devices', { brand: 'x' }), 400);
expectStatus('sales cannot add device', await req('sales', 'POST', '/api/mkt/devices', { name: 'QA-API x' }), 403);
expectStatus('patch device', await req('mktlead', 'PATCH', `/api/mkt/devices/${dev}`, { status: 'bogus', in_stock: 0 }), 200);
const dv = (await req('mkt', 'GET', '/api/mkt/devices')).json.devices.find((d) => d.id === dev); check('bogus status ignored, stock 0', dv.status === 'live' && dv.in_stock === 0, JSON.stringify({ s: dv.status, st: dv.in_stock }));
r = await upload('mkt', `/api/mkt/upload?line=trading&device=${dev}`, 'QA-API dev.jpg', JPG); expectStatus('device photo upload', r, 200); const dm = r.json.id;
expectStatus('trading upload w/o device -> 400', await upload('mkt', `/api/mkt/upload?line=trading`, 'QA-API dev.jpg', JPG), 400);
expectStatus('design member cannot view device media', await req('dmem', 'GET', `/api/mkt/media/${dm}/view`, undefined, { binary: true }), 403);
// episodes
r = await req('mkt', 'POST', '/api/mkt/episodes', { title: 'QA-API Ep 1', guest: 'Dr QA', status: 'scheduled', record_date: '2026-11-01' }); expectStatus('add episode', r, 200); const ep = r.json.id;
r = await upload('mkt', `/api/mkt/upload?line=podcast&episode=${ep}`, 'QA-API ep.mp3', Buffer.from('ID3 qa audio')); expectStatus('episode audio upload', r, 200);
expectStatus('garbage record_date -> 400 (A18)', await req('mkt', 'PATCH', `/api/mkt/episodes/${ep}`, { status: 'published', record_date: 'garbage-date' }), 400);
expectStatus('patch episode published', await req('mkt', 'PATCH', `/api/mkt/episodes/${ep}`, { status: 'published' }), 200);
const e1 = (await req('mkt', 'GET', '/api/mkt/episodes')).json.episodes.find((x) => x.id === ep); check('episode record_date validated', /^\d{4}-\d{2}-\d{2}$/.test(e1.record_date || ''), `stored "${e1.record_date}"`);
expectStatus('audio to turnkey -> 400', await upload('dmem', `/api/mkt/upload?line=turnkey&project=${W.pid}`, 'QA-API a.mp3', JPG), 400);
expectStatus('delete episode (cascades media)', await req('mkt', 'DELETE', `/api/mkt/episodes/${ep}`), 200);
expectStatus('delete device', await req('mkt', 'DELETE', `/api/mkt/devices/${dev}`), 200);
expectStatus('device media gone', await req('mkt', 'GET', `/api/mkt/media/${dm}/view`), 404);
// shot delete
r = await req('mkt', 'POST', `/api/mkt/projects/${W.pid}/shots`, { title: 'QA-API to delete', assigned_department_id: 7 }); console.log('   shot assigned to Reception (no shots tool):', r.status);
if (r.status === 200) { const rs = await req('rec', 'GET', '/api/mkt/my-shots'); console.log('   reception my-shots:', rs.status, rs.json && rs.json.error); await req('mkt', 'DELETE', `/api/mkt/shots/${r.json.id}`); }
save('mkt.json', { shot, m1, m2 });
