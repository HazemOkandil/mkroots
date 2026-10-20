// Tiny HTTP client for tests: one cookie jar per Client, and helpers to sign in as the demo people.
export const DEMO = {
  ceo: 'ceo@dentflow.local', dlead: 'design.lead@dentflow.local', dmem: 'designer@dentflow.local',
  slead: 'site.lead@dentflow.local', smem: 'site.engineer@dentflow.local', ilead: 'installation@dentflow.local',
  sales: 'sales@dentflow.local', mkt: 'marketing@dentflow.local', acc: 'accounting@dentflow.local', rec: 'reception@dentflow.local',
};
// Installation 1.6 Task 3: the two Installation engineers. Task 5 seeds them (--inst-demo). Until then these two names must not be
// listed by Object.keys/values(DEMO), because the 1.2 suites sign in every listed person (passwords, compat-1-1, screens), so they are
// defined as properties that exist but are not enumerable. Task 5 makes them ordinary entries when the accounts exist.
Object.defineProperty(DEMO, 'ieng1', { value: 'tarek@dentflow.local', enumerable: false });
Object.defineProperty(DEMO, 'ieng2', { value: 'hossam@dentflow.local', enumerable: false });
export const DEMO_PW = 'demo1234';
// C1 (Task A6): signing is by typed name, so a test that signs sends the person's account name as signature_name (client.name).
export const NAMES = {
  admin: 'Coordinator', ceo: 'Chief Executive', dlead: 'Taher (Design lead)', dmem: 'Nour (Designer)', slead: 'Karim (Site lead)', smem: 'Omar (Site engineer)',
  ilead: 'Mona (Installation lead)', sales: 'Hana (Sales)', mkt: 'Salma (Marketing)', acc: 'Youssef (Accounting)', rec: 'Rania (Reception)',
  ieng1: 'Tarek (Installation)', ieng2: 'Hossam (Installation)',
};
export const ADMIN = { email: 'admin@dentflow.local', first: 'admin1234', pw: 'TestAdmin!2026x' };
const TEMP_PW = 'TempUser!2026a';
export const USER_PW = 'TestUser!2026b'; // the password newUser() ends with (a browser check signs in with it)

export class Client {
  constructor(base) { this.base = base; this.cookie = ''; this.name = ''; } // name: the account name, typed to sign (C1)

  // Remember the first name=value pair of a Set-Cookie header and send it back later, whatever the cookie is called.
  #remember(res) {
    const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
    for (const sc of list) {
      const pair = sc.split(';')[0].trim(); const i = pair.indexOf('=');
      if (i > 0) this.cookie = pair.slice(i + 1) === '' ? '' : pair; // an emptied cookie means signed out
    }
  }

  async req(method, path, body, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (this.cookie && headers.cookie === undefined) headers.cookie = this.cookie; // a cookie header given in opts is sent exactly as written
    let payload;
    if (opts.raw !== undefined) payload = opts.raw;
    else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(this.base + path, { method, headers, body: payload, redirect: 'manual' });
    this.#remember(res);
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text, headers: res.headers };
  }

  login(email, pw) { return this.req('POST', '/api/login', { email, password: pw }); }

  upload(path, filename, buf, headers = {}) {
    return this.req('POST', path, undefined, { raw: buf, headers: { 'x-file-name': encodeURIComponent(filename), 'content-type': 'application/octet-stream', ...headers } });
  }
}

// A signed-in client for one of the demo people, or for the admin (whose first sign-in forces a password change).
export async function as(demo, who) {
  const c = new Client(demo.base); c.name = NAMES[who] || '';
  if (who === 'admin') {
    let r = await c.login(ADMIN.email, ADMIN.first);
    if (r.status === 200) {
      r = await c.req('POST', '/api/me/password', { current: ADMIN.first, next: ADMIN.pw });
      if (r.status !== 200) throw new Error(`Admin password change failed: ${r.status} ${r.text}`);
    } else {
      r = await c.login(ADMIN.email, ADMIN.pw); // an earlier call already changed it
      if (r.status !== 200) throw new Error(`Admin sign-in failed: ${r.status} ${r.text}`);
    }
    return c;
  }
  if (!DEMO[who]) throw new Error(`Unknown demo person "${who}"`);
  const r = await c.login(DEMO[who], DEMO_PW);
  if (r.status !== 200) throw new Error(`Sign-in as ${who} failed: ${r.status} ${r.text}`);
  return c;
}

// Create a project the way a lead's form does (1.2 decision 16): departments that have Photo requests must be told Clinic fit-out or
// Lab / case job, so the default here is 'clinic' (the 1.1 behaviour). A body that sets job_type itself wins; Sales and others ignore it.
export function createProject(client, body) {
  return client.req('POST', '/api/projects', { job_type: 'clinic', ...body });
}

let counter = 0;
// Create a person through the admin API, then sign them in with their own chosen password.
export async function newUser(demo, admin, { role, department_id, email, name, phone } = {}) {
  const n = ++counter;
  email = email || `test.${Date.now().toString(36)}${n}@dentflow.local`;
  const body = { name: name || `Test User ${n}`, email, role, department_id, password: TEMP_PW };
  if (phone !== undefined) body.phone = phone;
  const made = await admin.req('POST', '/api/users', body);
  if (made.status !== 200) throw new Error(`Creating ${email} failed: ${made.status} ${made.text}`);
  const first = new Client(demo.base);
  let r = await first.login(email, TEMP_PW);
  if (r.status !== 200) throw new Error(`First sign-in for ${email} failed: ${r.status} ${r.text}`);
  r = await first.req('POST', '/api/me/password', { current: TEMP_PW, next: USER_PW });
  if (r.status !== 200) throw new Error(`Password change for ${email} failed: ${r.status} ${r.text}`);
  const client = new Client(demo.base); client.name = body.name;
  r = await client.login(email, USER_PW);
  if (r.status !== 200) throw new Error(`Second sign-in for ${email} failed: ${r.status} ${r.text}`);
  return { id: made.json.id, email, client };
}
