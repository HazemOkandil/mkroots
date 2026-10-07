// QA-VERIFY helper for the "Access control and tools" reproducer. One cookie per user, 127.0.0.1:8099 only.
export const BASE = (process.env.QA_BASE || 'http://127.0.0.1:8099');
export const jar = {};
export const QA_PW = 'QaUser!2026b', DEMO_PW = 'demo1234', ADMIN_PW = 'QaAdmin!2026x';
export async function req(who, method, path, body, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (who && jar[who]) headers.cookie = (process.env.SESSION_COOKIE || 'dfsession') + '=' + jar[who];
  let payload;
  if (opts.raw !== undefined) payload = opts.raw;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
  const buf = Buffer.from(await res.arrayBuffer());
  const text = opts.binary ? `<${buf.length} bytes>` : buf.toString('utf8');
  const sc = res.headers.get('set-cookie');
  if (sc && who) { const m = new RegExp((process.env.SESSION_COOKIE || 'dfsession') + '=([^;]*)').exec(sc); if (m) jar[who] = m[1]; }
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, headers: res.headers, setCookie: sc };
}
export const login = (who, email, pw) => req(who, 'POST', '/api/login', { email, password: pw });
export const upload = (who, path, filename, content) => req(who, 'POST', path, undefined, { raw: Buffer.isBuffer(content) ? content : Buffer.from(content), headers: { 'x-file-name': encodeURIComponent(filename), 'content-type': 'application/octet-stream' } });
export const show = (label, r, extra = '') => console.log(`${label}: HTTP ${r.status} ${extra || (r.text || '').slice(0, 300)}`);
export const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 0xff, 0xd9]);
export async function loginAll(map) {
  for (const [who, [email, pw]] of Object.entries(map)) {
    const r = await login(who, email, pw);
    if (r.status !== 200) console.log(`LOGIN FAIL ${who} ${email}: ${r.status} ${r.text}`);
  }
}
