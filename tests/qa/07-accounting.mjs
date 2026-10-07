import { req, jar, load, save, check, expectStatus } from './lib.mjs';
Object.assign(jar, load('jar.json'));
const P = load('qa-projects.json'); const W = load('wf.json');
const has = async (u, frag) => (await req(u, 'GET', '/api/notifications')).json.notifications.some((x) => x.title.includes(frag));
const A = (await req('acc', 'GET', '/api/acc/accounts')).json; const acct = Object.fromEntries(A.accounts.map((a) => [a.number, a.id]));
const sector = A.cost_centers.find((c) => c.kind === 'sector').id; const ccP = A.cost_centers.find((c) => c.project_id === W.pid);
check('QA project has a cost center', !!ccP); const cc = ccP && ccP.id;
const today = new Date().toISOString().slice(0, 10);
const E = (lines, memo = 'QA-API entry', date = today) => ({ date, memo, lines });
const L = (n, d, c, ccid) => ({ account_id: acct[n], debit: d, credit: c, cost_center_id: ccid });

// validation
expectStatus('unbalanced -> 400', await req('acc', 'POST', '/api/acc/entries', E([L('1232', 100, 0), L('3111', 0, 90)])), 400);
expectStatus('heading account -> 400', await req('acc', 'POST', '/api/acc/entries', E([L('12', 100, 0), L('3111', 0, 100)])), 400);
expectStatus('project account w/o cost center -> 400', await req('acc', 'POST', '/api/acc/entries', E([L('1232', 100, 0), L('4112', 0, 100)])), 400);
expectStatus('project account with sector cc -> 400', await req('acc', 'POST', '/api/acc/entries', E([L('1232', 100, 0), L('4112', 0, 100, sector)])), 400);
expectStatus('devices account with project cc -> 400', await req('acc', 'POST', '/api/acc/entries', E([L('1232', 100, 0), L('4111', 0, 100, cc)])), 400);
expectStatus("'any' account with project cc ok", await req('acc', 'POST', '/api/acc/entries', E([L('1232', 1, 0), L('2113', 0, 1, cc)], 'QA-API any-cc')), 200);
expectStatus("'any' account with sector cc ok", await req('acc', 'POST', '/api/acc/entries', E([L('1232', 1, 0), L('2113', 0, 1, sector)], 'QA-API any-sector')), 200);
expectStatus('negative -> 400', await req('acc', 'POST', '/api/acc/entries', E([L('1232', -100, 0), L('3111', -100, 0)])), 400);
expectStatus('debit+credit same line -> 400', await req('acc', 'POST', '/api/acc/entries', E([L('1232', 100, 100), L('3111', 0, 0)])), 400);
expectStatus('single line -> 400', await req('acc', 'POST', '/api/acc/entries', E([L('1232', 100, 0)])), 400);
expectStatus('no date -> 400', await req('acc', 'POST', '/api/acc/entries', E([L('1232', 1, 0), L('3111', 0, 1)], 'x', '')), 400);
let r = await req('acc', 'POST', '/api/acc/entries', E([L('1232', 1, 0), L('3111', 0, 1)], 'QA-API impossible date', '2026-13-45')); check('impossible date 2026-13-45 rejected', r.status === 400, `got ${r.status} ${r.text}`); const badDate = r.json && r.json.id;
r = await req('acc', 'POST', '/api/acc/entries', E([null, null])); check('lines [null,null] -> 4xx not 5xx', r.status >= 400 && r.status < 500, `got ${r.status} ${r.text}`);
r = await req('acc', 'POST', '/api/acc/entries', E([L('1232', 1e307, 0), L('3111', 0, 1e307)], 'QA-API huge')); check('absurd amount 1e307 rejected', r.status === 400, `got ${r.status} ${r.text}`); const huge = r.json && r.json.id;
if (huge) { const e = (await req('acc', 'GET', '/api/acc/entries?status=draft')).json.entries.find((x) => x.id === huge); console.log('   huge draft total in API:', e && e.total, 'line debit:', e && e.lines[0].debit); }
expectStatus('sales member cannot create entry', await req('sales', 'POST', '/api/acc/entries', E([L('1232', 1, 0), L('3111', 0, 1)])), 403);
r = await req('acc', 'POST', '/api/acc/entries', E([L('1232', 0.1, 0), L('1231', 0.2, 0), L('3111', 0, 0.3)], 'QA-API float')); expectStatus('0.1+0.2 = 0.3 balances', r, 200); const fl = r.json && r.json.id;

// separation of duties
r = await req('acc', 'POST', '/api/acc/entries', E([L('1222', 5000, 0, cc), L('4112', 0, 5000, cc)], 'QA-API revenue design WF')); expectStatus('acc member drafts revenue entry', r, 200); const e1 = r.json.id;
check('accounting lead notified of draft', await has('acclead', 'awaiting verification'));
expectStatus('acc member cannot post', await req('acc', 'POST', `/api/acc/entries/${e1}/post`), 403);
expectStatus('acc lead edits member draft', await req('acclead', 'PATCH', `/api/acc/entries/${e1}`, E([L('1222', 6000, 0, cc), L('4112', 0, 6000, cc)], 'QA-API revenue design WF (edited)')), 200);
expectStatus('editor (acc lead) cannot post', await req('acclead', 'POST', `/api/acc/entries/${e1}/post`), 403);
expectStatus('acc lead2 posts', await req('acclead2', 'POST', `/api/acc/entries/${e1}/post`), 200);
check('creator notified of posting', await has('acc', 'posted'));
expectStatus('edit posted -> 400', await req('acc', 'PATCH', `/api/acc/entries/${e1}`, E([L('1232', 1, 0), L('3111', 0, 1)])), 400);
expectStatus('delete posted -> 400', await req('acclead2', 'DELETE', `/api/acc/entries/${e1}`), 400);
expectStatus('post twice -> 400', await req('admin', 'POST', `/api/acc/entries/${e1}/post`), 400);
r = await req('acclead', 'POST', '/api/acc/entries', E([L('5112', 2000, 0, cc), L('2111', 0, 2000)], 'QA-API cost design WF')); const e2 = r.json.id;
expectStatus('lead cannot post own', await req('acclead', 'POST', `/api/acc/entries/${e2}/post`), 403);
expectStatus('acc member cannot edit lead draft', await req('acc', 'PATCH', `/api/acc/entries/${e2}`, E([L('5112', 1, 0, cc), L('2111', 0, 1)])), 403);
expectStatus('return without note -> 400', await req('acclead2', 'POST', `/api/acc/entries/${e2}/return`, {}), 400);
expectStatus('lead2 returns with note', await req('acclead2', 'POST', `/api/acc/entries/${e2}/return`, { note: 'QA-API attach invoice' }), 200);
check('creator notified of return', await has('acclead', 'needs changes'));
expectStatus('admin posts lead draft', await req('admin', 'POST', `/api/acc/entries/${e2}/post`), 200);
r = await req('admin', 'POST', '/api/acc/entries', E([L('1232', 3, 0), L('3111', 0, 3)], 'QA-API admin own')); const e3 = r.json.id;
expectStatus('admin cannot post own', await req('admin', 'POST', `/api/acc/entries/${e3}/post`), 403);
// race: two leads post the same draft at once
r = await req('acc', 'POST', '/api/acc/entries', E([L('1232', 7, 0), L('3111', 0, 7)], 'QA-API race')); const e4 = r.json.id;
const [p1, p2] = await Promise.all([req('acclead', 'POST', `/api/acc/entries/${e4}/post`), req('acclead2', 'POST', `/api/acc/entries/${e4}/post`)]);
check('parallel post: exactly one 200', [p1.status, p2.status].filter((s) => s === 200).length === 1, `${p1.status}/${p2.status}`);
// void
expectStatus('void without reason -> 400', await req('acclead', 'POST', `/api/acc/entries/${e4}/void`, {}), 400);
expectStatus('acc member cannot void', await req('acc', 'POST', `/api/acc/entries/${e4}/void`, { note: 'x' }), 403);
expectStatus('lead voids posted', await req('acclead', 'POST', `/api/acc/entries/${e4}/void`, { note: 'QA-API dup' }), 200);
expectStatus('void again -> 400', await req('acclead', 'POST', `/api/acc/entries/${e4}/void`, { note: 'x' }), 400);
r = await req('acclead', 'POST', `/api/acc/entries/${e3}/void`, { note: 'QA-API void a draft' }); console.log('   void a DRAFT:', r.status);
// race: double-submit create
const [c1, c2] = await Promise.all([1, 2].map(() => req('acc', 'POST', '/api/acc/entries', E([L('1232', 9, 0), L('3111', 0, 9)], 'QA-API double'))));
check('double-submit create -> distinct entry numbers', c1.json.entry_no !== c2.json.entry_no, `${c1.json.entry_no}/${c2.json.entry_no}`);

// reports
const tb = (await req('acc', 'GET', '/api/acc/reports/trial-balance')).json; check('trial balance debits = credits', tb.totals.debit === tb.totals.credit, JSON.stringify(tb.totals));
const posted = (await req('acc', 'GET', '/api/acc/entries?status=posted')).json.entries; const sumPosted = Math.round(posted.reduce((s, e) => s + e.lines.reduce((a, l) => a + l.debit, 0), 0) * 100) / 100;
console.log(`   posted entries returned: ${posted.length}; sum of debits ${sumPosted} vs TB ${tb.totals.debit}`);
check('TB debit total = sum of posted entry debits', Math.abs(sumPosted - tb.totals.debit) < 0.01, `${sumPosted} vs ${tb.totals.debit}`);
const fin = (await req('acc', 'GET', `/api/projects/${W.pid}/finance`)).json; check('project finance: revenue 6000, costs 2000, net 4000', fin.revenue === 6000 && fin.costs === 2000 && fin.net === 4000, JSON.stringify({ rev: fin.revenue, costs: fin.costs, net: fin.net }));
const fp = (await req('acc', 'GET', '/api/fin/projects')).json.projects.find((x) => x.id === W.pid); check('finance board project row matches', fp && fp.revenue === 6000 && fp.costs === 2000 && fp.receivable === 6000, JSON.stringify(fp && { rev: fp.revenue, costs: fp.costs, recv: fp.receivable, dep: fp.deposits }));
for (const range of ['7d', '4w', '12w', '12m']) {
  const ov = (await req('acc', 'GET', `/api/fin/overview?range=${range}`)).json; const pnl = (await req('acc', 'GET', `/api/acc/reports/pnl?from=${ov.from}&to=${ov.to}`)).json;
  check(`fin overview ${range} = P&L same period`, ov.totals.income === pnl.totals.revenue && ov.totals.expenses === pnl.totals.expenses && ov.totals.net === pnl.totals.net, `board ${ov.totals.income}/${ov.totals.expenses}/${ov.totals.net} vs P&L ${pnl.totals.revenue}/${pnl.totals.expenses}/${pnl.totals.net} (${ov.from}..${ov.to})`);
  const ser = ov.series.reduce((a, b) => ({ i: a.i + b.income, e: a.e + b.expenses }), { i: 0, e: 0 }); check(`fin ${range} series sums to totals`, Math.abs(ser.i - ov.totals.income) < 0.05 && Math.abs(ser.e - ov.totals.expenses) < 0.05, `${ser.i.toFixed(2)}/${ser.e.toFixed(2)}`);
}
const pnlCC = (await req('acc', 'GET', `/api/acc/reports/pnl?cost_center=${cc}`)).json; check('P&L filtered to project cc = project finance', pnlCC.totals.revenue === 6000 && pnlCC.totals.expenses === 2000, JSON.stringify(pnlCC.totals));
const ovCC = (await req('acc', 'GET', `/api/fin/overview?range=12m&cost_center=${cc}`)).json; check('board scoped to project = 6000/2000', ovCC.totals.income === 6000 && ovCC.totals.expenses === 2000, JSON.stringify(ovCC.totals));
const led = (await req('acc', 'GET', `/api/acc/accounts/${acct['4112']}/ledger`)).json; const lastRun = led.rows.at(-1).running; const tbRow = tb.rows.find((x) => x.number === '4112');
check('ledger running balance = TB balance (4112)', lastRun === tbRow.balance, `${lastRun} vs ${tbRow.balance}`);

// budgets
expectStatus('acc member cannot set budget', await req('acc', 'PATCH', `/api/fin/projects/${W.pid}/budget`, { budget: 100 }), 403);
expectStatus('negative budget -> 400', await req('acclead', 'PATCH', `/api/fin/projects/${W.pid}/budget`, { budget: -5 }), 400);
expectStatus('text budget -> 400', await req('acclead', 'PATCH', `/api/fin/projects/${W.pid}/budget`, { budget: 'abc' }), 400);
expectStatus('acc lead sets budget 10000', await req('acclead', 'PATCH', `/api/fin/projects/${W.pid}/budget`, { budget: 10000 }), 200);
let fp2 = (await req('acc', 'GET', '/api/fin/projects')).json.projects.find((x) => x.id === W.pid); check('budget used_pct 20', fp2.used_pct === 20, String(fp2.used_pct));
r = await req('acclead', 'PATCH', `/api/fin/projects/${W.pid}/budget`, { budget: 1e308 }); const fpj = (await req('acc', 'GET', '/api/fin/projects')).json;
check('budget 1e308 rejected or stored finitely', r.status === 400 || (fpj.projects.find((x) => x.id === W.pid).budget !== null), `PATCH ${r.status}; board budget=${fpj.projects.find((x) => x.id === W.pid).budget}, totals.budget=${fpj.totals.budget}`);
await req('acclead', 'PATCH', `/api/fin/projects/${W.pid}/budget`, { budget: 10000 });
// accounts
r = await req('acclead', 'POST', '/api/acc/accounts', { number: '5299', name: 'QA-API misc expense', nature: 'debit' }); expectStatus('acc lead adds account 5299', r, 200); const na = r.json && r.json.id;
expectStatus('acc member cannot add account', await req('acc', 'POST', '/api/acc/accounts', { number: '5298', name: 'QA-API x' }), 403);
expectStatus('duplicate account -> 400', await req('acclead', 'POST', '/api/acc/accounts', { number: '5299', name: 'QA-API x' }), 400);
expectStatus('deactivate account with posted entries -> 400', await req('acclead', 'PATCH', `/api/acc/accounts/${acct['4112']}`, { active: false }), 400);
if (na) { expectStatus('deactivate unused account', await req('acclead', 'PATCH', `/api/acc/accounts/${na}`, { active: false }), 200);
  expectStatus('post to inactive account -> 400', await req('acc', 'POST', '/api/acc/entries', E([{ account_id: na, debit: 1 }, L('1232', 0, 1)])), 400); }
// cleanup drafts I created
for (const id of [badDate, huge, fl, c1.json.id, c2.json.id].filter(Boolean)) await req('acc', 'DELETE', `/api/acc/entries/${id}`);
save('acc.json', { e1, e2, e3, e4, cc });
