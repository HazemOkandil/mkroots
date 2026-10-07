// QA-VERIFY A23: does scryptSync in /api/login block the event loop? Target 127.0.0.1:8099 only.
import crypto from 'node:crypto';
const BASE = (process.env.QA_BASE || 'http://127.0.0.1:8099');
const jar = {};
async function req(who, method, path, body) {
  const headers = {}; if (who && jar[who]) headers.cookie = (process.env.SESSION_COOKIE || 'dfsession') + '=' + jar[who];
  let payload; if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const t0 = performance.now();
  const res = await fetch(BASE + path, { method, headers, body: payload });
  await res.text(); const ms = performance.now() - t0;
  const sc = res.headers.get('set-cookie'); if (sc && who) { const m = new RegExp((process.env.SESSION_COOKIE || 'dfsession') + '=([^;]*)').exec(sc); if (m && m[1]) jar[who] = m[1]; }
  return { status: res.status, ms: Math.round(ms), t0, t1: t0 + ms };
}
const stats = (a) => { const s = [...a].sort((x, y) => x - y); return `min ${s[0]} median ${s[Math.floor(s.length / 2)]} max ${s[s.length - 1]}`; };
const EMAIL = 'designer@dentflow.local', PW = 'demo1234';

// local cost of the exact call the server makes (same machine)
const salt = crypto.randomBytes(16).toString('hex'); const loc = [];
for (let i = 0; i < 10; i++) { const t = performance.now(); crypto.scryptSync('demo1234', salt, 64); loc.push(Math.round(performance.now() - t)); }
console.log('local scryptSync(pw, salt, 64) ms:', loc.join(','), '|', stats(loc));

// warm-up
for (let i = 0; i < 3; i++) await req(null, 'GET', '/api/branding');
const base = []; for (let i = 0; i < 20; i++) base.push((await req(null, 'GET', '/api/branding')).ms);
console.log('baseline GET /api/branding ms (idle):', stats(base));

const single = []; for (let i = 0; i < 5; i++) { const r = await req('s' + i, 'POST', '/api/login', { email: EMAIL, password: PW }); single.push(r.ms); if (r.status !== 200) console.log('login status', r.status); await req('s' + i, 'POST', '/api/logout'); }
console.log('single successful login ms:', single.join(','), '|', stats(single));

const unknown = []; for (let i = 0; i < 5; i++) unknown.push((await req(null, 'POST', '/api/login', { email: `qa-verify-nouser-${i}@dentflow.local`, password: 'x' })).ms);
console.log('login with NON-EXISTENT email (no scrypt) ms:', unknown.join(','), '|', stats(unknown));

for (const N of [10, 20]) for (let round = 0; round < 2; round++) {
  const t0 = performance.now();
  const logins = Array.from({ length: N }, (_, i) => req(`b${N}_${round}_${i}`, 'POST', '/api/login', { email: EMAIL, password: PW }));
  await new Promise((r) => setTimeout(r, 5));
  // probes fired every 100 ms while the burst runs
  const probes = []; for (let k = 0; k < 4; k++) { probes.push(req(null, 'GET', '/api/branding')); await new Promise((r) => setTimeout(r, 100)); }
  const L = await Promise.all(logins); const P = await Promise.all(probes);
  const total = Math.round(performance.now() - t0);
  console.log(`burst ${N} concurrent logins (round ${round + 1}): wall ${total} ms; login statuses ${[...new Set(L.map((x) => x.status))]}; login ms ${stats(L.map((x) => x.ms))}; probe GET /api/branding ms during burst: ${P.map((x) => x.ms).join(',')}`);
  for (let i = 0; i < N; i++) await req(`b${N}_${round}_${i}`, 'POST', '/api/logout');
}
