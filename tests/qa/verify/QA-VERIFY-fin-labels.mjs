// QA-VERIFY: evaluate the exact finance.js label helpers + app.js fmtDate with real overview buckets from the QA server.
import fs from 'node:fs';
const src = fs.readFileSync('C:/Users/MK/AppData/Local/Temp/claude/D--Claude-code/e7247058-d37e-4461-8ff1-4c0f6e86cbed/scratchpad/qa/public/finance.js', 'utf8');
const appSrc = fs.readFileSync('C:/Users/MK/AppData/Local/Temp/claude/D--Claude-code/e7247058-d37e-4461-8ff1-4c0f6e86cbed/scratchpad/qa/public/app.js', 'utf8');
const grab = (s, name) => s.split('\n').find((l) => l.startsWith(`const ${name} =`));
let LANG = 'ar';
const code = [grab(src, 'finDate'), grab(src, 'finBucketLabel')].join('\n');
const finLoc = () => (LANG === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
const { finDate, finBucketLabel } = new Function('finLoc', code + '\nreturn { finDate, finBucketLabel };')(finLoc);
const fmtDate = new Function(grab(appSrc, 'fmtDate') + '\nreturn fmtDate;')();
const cps = (s) => [...s].map((c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join(' ');
// real buckets from server
const BASE = (process.env.QA_BASE || 'http://127.0.0.1:8099'); let ck = '';
const lr = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'qa-api.acclead@dentflow.local', password: 'QaUser!2026b' }) });
ck = new RegExp((process.env.SESSION_COOKIE || 'dfsession') + '=([^;]*)').exec(lr.headers.get('set-cookie'))[1];
for (const range of ['12w', '4w', '7d', '12m']) {
  const ov = await (await fetch(BASE + '/api/fin/overview?range=' + range, { headers: { cookie: (process.env.SESSION_COOKIE || 'dfsession') + '=' + ck } })).json();
  const n = ov.series.length;
  console.log(`\nrange ${range} (n=${n})`);
  for (const b of ov.series.slice(0, 4)) { const lab = finBucketLabel(b, n); console.log(`  ${b.from} -> ${JSON.stringify(lab)}  [${cps(lab)}]  hasRLM=${lab.includes('\u200f')}`); }
}
console.log('\nNode default locale:', Intl.DateTimeFormat().resolvedOptions().locale);
console.log("app.js fmtDate('2026-10-06') =", JSON.stringify(fmtDate('2026-10-06')), '  (toLocaleDateString(undefined,...) -> runtime default locale)');
