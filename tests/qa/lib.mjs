// Shared QA helper: per-user cookies, timing, 500/slow tracking.
import fs from 'node:fs';
export const BASE = process.env.QA_BASE || 'http://127.0.0.1:8099';
export const COOKIE = process.env.SESSION_COOKIE || 'dfsession';
const DIR = new URL('.', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
export const jar = {};
export const issues = [];
const LOG = DIR + 'server-issues.jsonl';

export async function req(who, method, path, body, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (who && jar[who]) headers.cookie = COOKIE + '=' + jar[who];
  let payload;
  if (opts.raw !== undefined) { payload = opts.raw; }
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = typeof body === 'string' && opts.rawJson ? body : JSON.stringify(body); }
  const t0 = performance.now();
  let res, text;
  try {
    res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
    text = opts.binary ? null : await res.text();
    if (opts.binary) { const b = Buffer.from(await res.arrayBuffer()); text = `<${b.length} bytes>`; }
  } catch (e) {
    const rec = { who, method, path, err: String(e), body: trunc(body) };
    issues.push(rec); fs.appendFileSync(LOG, JSON.stringify({ kind: 'NETERR', ...rec }) + '\n');
    return { status: 0, err: String(e) };
  }
  const ms = Math.round(performance.now() - t0);
  const sc = res.headers.get('set-cookie');
  if (sc && who) { const m = new RegExp(COOKIE + '=([^;]*)').exec(sc); if (m) jar[who] = m[1]; }
  let json; try { json = JSON.parse(text); } catch { json = null; }
  if (res.status >= 500 || ms > 500) {
    const rec = { kind: res.status >= 500 ? '5xx' : 'SLOW', who, method, path, status: res.status, ms, body: trunc(body), resp: (text || '').slice(0, 200) };
    issues.push(rec); fs.appendFileSync(LOG, JSON.stringify(rec) + '\n');
  }
  return { status: res.status, json, text, ms, headers: res.headers };
}
function trunc(b) { const s = typeof b === 'string' ? b : JSON.stringify(b); return s && s.length > 300 ? s.slice(0, 300) + '…' : s; }

export async function login(who, email, password) {
  const r = await req(who, 'POST', '/api/login', { email, password });
  return r;
}
export const PW = 'demo1234';
export const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
// C1 (Task A6): signing is by typed name; the QA people sign with their account names (the demo names, unchanged by the QA run)
export const NAMES = { admin: 'Coordinator', ceo: 'Chief Executive', dlead: 'Taher (Design lead)', dmem: 'Nour (Designer)', slead: 'Karim (Site lead)', smem: 'Omar (Site engineer)', ilead: 'Mona (Installation lead)', sales: 'Hana (Sales)', mkt: 'Salma (Marketing)', acc: 'Youssef (Accounting)', rec: 'Rania (Reception)' };

// results table
export const results = [];
export function check(label, cond, detail = '') {
  results.push({ label, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? '  — ' + detail : ''}`);
  return cond;
}
export function expectStatus(label, r, ...codes) {
  return check(label, codes.includes(r.status), `got ${r.status}${r.json && r.json.error ? ' ' + r.json.error : ''}`);
}
export function save(name, obj) { fs.writeFileSync(DIR + name, JSON.stringify(obj, null, 1)); }
export function load(name) { try { return JSON.parse(fs.readFileSync(DIR + name, 'utf8')); } catch { return null; } }

export async function upload(who, path, filename, content) {
  return req(who, 'POST', path, undefined, { raw: Buffer.isBuffer(content) ? content : Buffer.from(content), headers: { 'x-file-name': encodeURIComponent(filename), 'content-type': 'application/octet-stream' } });
}
