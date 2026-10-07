import { req, jar, load, check } from './lib.mjs';
Object.assign(jar, load('jar.json'));
const n = (await req('mkt', 'GET', '/api/notifications')).json.notifications.map((x) => x.title);
console.log(n.filter((t) => /AFTER|BEFORE|Level added|Work started/.test(t)));
const s = (await req('slead', 'GET', '/api/notifications')).json.notifications.map((x) => x.title);
console.log(s.filter((t) => /AFTER|BEFORE/.test(t)));
// shot leak details
const P = load('qa-projects.json');
const r = await req('mkt', 'GET', `/api/projects/${P.acc}/shots`); console.log('mkt -> accounting project shots:', r.status, r.text.slice(0, 300));
const r2 = await req('mkt', 'GET', `/api/projects/${P.sales}/shots`); console.log('mkt -> sales project shots:', r2.status, r2.text.slice(0, 300));
