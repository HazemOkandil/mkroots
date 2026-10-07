// QA-VERIFY: what error text the Arabic accounting screens receive from the server (app.js shows data.error verbatim).
const BASE = (process.env.QA_BASE || 'http://127.0.0.1:8099'); let ck = '';
const r0 = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'accounting@dentflow.local', password: 'demo1234' }) });
ck = new RegExp((process.env.SESSION_COOKIE || 'dfsession') + '=([^;]*)').exec(r0.headers.get('set-cookie'))[1];
const call = async (m, p, b) => { const r = await fetch(BASE + p, { method: m, headers: { cookie: (process.env.SESSION_COOKIE || 'dfsession') + '=' + ck, 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); return [r.status, await r.text()]; };
const A = JSON.parse((await call('GET', '/api/acc/accounts'))[1]); const id = Object.fromEntries(A.accounts.map((a) => [a.number, a.id]));
const L = (n, d, c, cc) => ({ account_id: id[n], debit: d, credit: c, cost_center_id: cc });
const cases = {
  unbalanced: { date: '2026-10-06', memo: 'QA-VERIFY msg', lines: [L('1232', 100, 0), L('3111', 0, 90)] },
  heading: { date: '2026-10-06', memo: 'QA-VERIFY msg', lines: [L('12', 100, 0), L('3111', 0, 100)] },
  noCC: { date: '2026-10-06', memo: 'QA-VERIFY msg', lines: [L('1232', 100, 0), L('4112', 0, 100)] },
  noDate: { date: '', memo: 'QA-VERIFY msg', lines: [L('1232', 1, 0), L('3111', 0, 1)] },
};
for (const [k, b] of Object.entries(cases)) { const [s, t] = await call('POST', '/api/acc/entries', b); console.log(k, s, t); if (s === 200) { const j = JSON.parse(t); await call('DELETE', '/api/acc/entries/' + j.id); } }
console.log('member post attempt', ...(await call('POST', '/api/acc/entries/999999/post')));
