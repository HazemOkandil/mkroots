// Task 8: accounting server fixes (A2 amount limit, A3 real dates, A21 void rule, U15 role messages, U10 bilingual messages).
// Run: node --test tests/api/accounting.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

let d, admin, ceo, acc, rec, lead, accDept, pid, today;
let A1232, A3111, A12, A4111, A4112, sectorCc, projectCc;
const en = (r) => (r.json && r.json.error ? r.json.error.split(' — ').pop() : '');
const isBi = (r) => !!(r.json && /[؀-ۿ].* — [A-Za-z]/.test(r.json.error));
const entry = (v, extra = {}) => ({ date: today, memo: 'task8', lines: [{ account_id: A1232, debit: v }, { account_id: A3111, credit: v }], ...extra });
const lines = (...ls) => ({ date: today, memo: 'task8', lines: ls });
const ln = (account_id, debit, credit, cost_center_id) => ({ account_id, debit, credit, cost_center_id });

before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin'); ceo = await as(d, 'ceo'); acc = await as(d, 'acc'); rec = await as(d, 'rec');
  today = new Date().toISOString().slice(0, 10);
  const me = (await acc.req('GET', '/api/me')).json;
  assert.equal(me.user.role, 'member', 'the demo accounting user must not be a lead (the tests rely on it)');
  accDept = me.user.department_id;
  // the accounting lead of these tests is a new person, so the demo seed stays as it is
  lead = (await newUser(d, admin, { role: 'lead', department_id: accDept, name: 'Task8 Accounting Lead' })).client;
  const a = (await acc.req('GET', '/api/acc/accounts')).json;
  const id = (n) => a.accounts.find((x) => x.number === n).id;
  A1232 = id('1232'); A3111 = id('3111'); A12 = id('12'); A4111 = id('4111'); A4112 = id('4112');
  sectorCc = a.cost_centers.find((c) => c.kind === 'sector').id;
  pid = (await ceo.req('GET', '/api/fin/projects')).json.projects[0].id;
  projectCc = a.cost_centers.find((c) => c.project_id === pid).id;
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('A2: amounts above 1e12 refused, 1e12 accepted; budget guard', async () => {
  for (const v of [1e308, 1e12 + 1]) {
    const r = await acc.req('POST', '/api/acc/entries', entry(v)); assert.equal(r.status, 400); assert.equal(en(r), 'Amount is too large.'); assert.ok(isBi(r), r.json.error);
  }
  // a huge amount on one side only is refused too (it used to compare Infinity with Infinity)
  const one = await acc.req('POST', '/api/acc/entries', lines(ln(A1232, 1e308, 0), ln(A3111, 0, 1e308)));
  assert.equal(one.status, 400);
  assert.equal((await acc.req('POST', '/api/acc/entries', entry(1e12))).status, 200);
  const b = await ceo.req('PATCH', `/api/fin/projects/${pid}/budget`, { budget: 1e13 });
  assert.equal(b.status, 400); assert.equal(en(b), 'Enter the budget as a number (0 clears it).');
  assert.equal(en(await ceo.req('PATCH', `/api/fin/projects/${pid}/budget`, { budget: 1e308 })), 'Enter the budget as a number (0 clears it).');
  assert.equal((await ceo.req('PATCH', `/api/fin/projects/${pid}/budget`, { budget: 5000 })).status, 200); // decision 14: the CEO keeps the budget right
  assert.equal((await lead.req('PATCH', `/api/fin/projects/${pid}/budget`, { budget: 1e12 })).status, 200, 'exactly 1e12 is allowed');
  assert.equal((await lead.req('PATCH', `/api/fin/projects/${pid}/budget`, { budget: 0 })).status, 200, '0 clears the budget');
});

test('A3: impossible or out-of-range dates refused', async () => {
  for (const date of ['2026-02-30', '1999-12-31', '2101-01-01', '0000-01-01', '9999-12-31', '2026-13-45', '2026-2-3', '', 'not a date']) {
    const r = await acc.req('POST', '/api/acc/entries', { ...entry(10), date });
    assert.equal(r.status, 400, date); assert.equal(en(r), 'Enter a valid entry date.', date); assert.ok(isBi(r), r.json.error);
  }
  for (const date of ['2026-02-28', '2000-01-01', '2100-12-31', '2028-02-29']) assert.equal((await acc.req('POST', '/api/acc/entries', { ...entry(10), date })).status, 200, date);
  assert.equal(en(await acc.req('POST', '/api/acc/entries', { ...entry(10), date: '2027-02-29' })), 'Enter a valid entry date.', '2027 is not a leap year');
  // editing a draft is checked the same way
  const made = await acc.req('POST', '/api/acc/entries', entry(10)); assert.equal(made.status, 200);
  assert.equal(en(await acc.req('PATCH', `/api/acc/entries/${made.json.id}`, { ...entry(10), date: '2026-04-31' })), 'Enter a valid entry date.');
  assert.equal((await acc.req('PATCH', `/api/acc/entries/${made.json.id}`, { ...entry(10), date: '2026-04-30' })).status, 200);
});

test('A21: only posted entries can be voided', async () => {
  const draft = (await acc.req('POST', '/api/acc/entries', entry(25))).json.id;
  const posted = (await acc.req('POST', '/api/acc/entries', entry(26))).json.id;
  assert.equal((await lead.req('POST', `/api/acc/entries/${posted}/post`, {})).status, 200);
  const r = await lead.req('POST', `/api/acc/entries/${draft}/void`, { note: 'x' });
  assert.equal(r.status, 400); assert.equal(en(r), 'Only posted entries can be voided. Delete or return a draft instead.'); assert.ok(isBi(r), r.json.error);
  const still = (await acc.req('GET', '/api/acc/entries?status=draft')).json.entries.find((e) => e.id === draft);
  assert.ok(still, 'the refused void must leave the entry a draft');
  assert.equal((await lead.req('POST', `/api/acc/entries/${posted}/void`, { note: 'x' })).status, 200);
  const again = await lead.req('POST', `/api/acc/entries/${posted}/void`, { note: 'x' });
  assert.equal(again.status, 400); assert.equal(en(again), 'Already void.'); assert.ok(isBi(again), again.json.error);
  // a void entry is not a draft either
  assert.equal(en(await lead.req('POST', `/api/acc/entries/${posted}/void`, {})), 'Already void.');
  // the draft can still be deleted
  assert.equal((await acc.req('DELETE', `/api/acc/entries/${draft}`)).status, 200);
});

test('U15/U10: role messages name the CEO and every accounting error is bilingual', async () => {
  const draft2 = (await acc.req('POST', '/api/acc/entries', entry(30))).json.id;
  let r = await acc.req('POST', `/api/acc/entries/${draft2}/post`, {});
  assert.equal(r.status, 403); assert.equal(en(r), 'Only the accounting lead, the coordinator or the CEO can post an entry.'); assert.ok(isBi(r), r.json.error);
  r = await acc.req('POST', '/api/acc/accounts', { number: '5299', name: 'x' });
  assert.equal(r.status, 403); assert.equal(en(r), 'Only the accounting lead, the coordinator or the CEO can add accounts.');
  r = await acc.req('PATCH', `/api/fin/projects/${pid}/budget`, { budget: 100 });
  assert.equal(r.status, 403); assert.equal(en(r), 'Only the accounting lead, the coordinator or the CEO can set budgets.');
  // posting your own draft names who must verify it
  const own = (await lead.req('POST', '/api/acc/entries', entry(31))).json.id;
  r = await lead.req('POST', `/api/acc/entries/${own}/post`, {});
  assert.equal(r.status, 403); assert.equal(en(r), 'You cannot post an entry you wrote or edited. Another accounting lead, the coordinator or the CEO must verify it.'); assert.ok(isBi(r), r.json.error);
  // the CEO keeps the powers the messages name: budgets and verifying someone else's entry
  assert.equal((await ceo.req('PATCH', `/api/fin/projects/${pid}/budget`, { budget: 100 })).status, 200);
  assert.equal((await ceo.req('POST', `/api/acc/entries/${own}/post`, {})).status, 200);

  // one request per bad()/forbid() branch of the accounting routes
  const posted = (await acc.req('POST', '/api/acc/entries', entry(40))).json.id; await lead.req('POST', `/api/acc/entries/${posted}/post`, {});
  const leadDraft = (await lead.req('POST', '/api/acc/entries', entry(41))).json.id;
  const accDraft = (await acc.req('POST', '/api/acc/entries', entry(42))).json.id;
  const reqs = [
    () => rec.req('GET', '/api/acc/accounts'),                                                    // requireAcc
    () => rec.req('GET', `/api/projects/${pid}/finance`),                                         // project finance without Accounting
    () => lead.req('POST', '/api/acc/accounts', { number: '', name: '' }),                         // number and name required
    () => lead.req('POST', '/api/acc/accounts', { number: '3111', name: 'dup' }),                  // duplicate number
    () => acc.req('PATCH', `/api/acc/accounts/${A3111}`, { name: 'x' }),                        // member cannot edit accounts
    () => lead.req('PATCH', '/api/acc/accounts/999999', { name: 'x' }),                            // account not found
    () => lead.req('PATCH', `/api/acc/accounts/${A1232}`, { active: false }),                      // account has posted entries
    () => acc.req('POST', '/api/acc/entries', { ...entry(1), date: 'nope' }),                      // date
    () => acc.req('POST', '/api/acc/entries', lines(ln(A1232, 1, 0))),                             // one line
    () => acc.req('POST', '/api/acc/entries', lines(ln(null, 5, 0), ln(A3111, 0, 5))),             // no account
    () => acc.req('POST', '/api/acc/entries', lines(ln(A1232, -1, 0), ln(A3111, 0, 1))),           // negative
    () => acc.req('POST', '/api/acc/entries', lines(ln(A1232, 5, 5), ln(A3111, 0, 5))),            // both sides
    () => acc.req('POST', '/api/acc/entries', lines(ln(A1232, 5, 0), ln(A3111, 0, 5), { account_id: A3111, memo: 'half-filled' })), // a line with an account but no amount
    () => acc.req('POST', '/api/acc/entries', lines(ln(999999, 5, 0), ln(A3111, 0, 5))),           // unknown account
    () => acc.req('POST', '/api/acc/entries', lines(ln(A12, 5, 0), ln(A3111, 0, 5))),              // heading account
    () => acc.req('POST', '/api/acc/entries', lines(ln(A1232, 5, 0), ln(A3111, 0, 5, 999999))),    // unknown cost center
    () => acc.req('POST', '/api/acc/entries', lines(ln(A1232, 5, 0), ln(A4112, 0, 5))),            // account needs a cost center
    () => acc.req('POST', '/api/acc/entries', lines(ln(A1232, 5, 0), ln(A4111, 0, 5, projectCc))), // devices account with a project
    () => acc.req('POST', '/api/acc/entries', lines(ln(A1232, 5, 0), ln(A4112, 0, 5, sectorCc))),  // project account with a sector
    () => acc.req('POST', '/api/acc/entries', lines(ln(A1232, 5, 0), ln(A3111, 0, 4))),            // unbalanced
    () => acc.req('POST', '/api/acc/entries', entry(1e13)),                                        // too large
    () => acc.req('PATCH', '/api/acc/entries/999999', entry(1)),                                   // entry not found
    () => acc.req('PATCH', `/api/acc/entries/${posted}`, entry(1)),                                // posted cannot be edited
    () => acc.req('PATCH', `/api/acc/entries/${leadDraft}`, entry(1)),                             // not yours
    () => acc.req('POST', '/api/acc/entries/999999/post', {}),                                    // post: a member is refused first
    () => lead.req('POST', '/api/acc/entries/999999/post', {}),
    () => lead.req('POST', `/api/acc/entries/${posted}/post`, {}),                                 // already posted
    () => acc.req('POST', `/api/acc/entries/${accDraft}/return`, { note: 'x' }),                   // member cannot return
    () => lead.req('POST', `/api/acc/entries/${posted}/return`, { note: 'x' }),                    // only drafts can be returned
    () => lead.req('POST', `/api/acc/entries/${accDraft}/return`, {}),                             // return needs a note
    () => lead.req('POST', '/api/acc/entries/999999/return', { note: 'x' }),                       // return: not found
    () => acc.req('POST', `/api/acc/entries/${posted}/void`, { note: 'x' }),                       // member cannot void
    () => lead.req('POST', `/api/acc/entries/${posted}/void`, {}),                                 // void needs a reason
    () => lead.req('POST', `/api/acc/entries/${accDraft}/void`, { note: 'x' }),                    // void a draft
    () => lead.req('POST', '/api/acc/entries/999999/void', { note: 'x' }),                         // void: not found
    () => acc.req('DELETE', `/api/acc/entries/${posted}`),                                         // only drafts can be deleted
    () => acc.req('DELETE', `/api/acc/entries/${leadDraft}`),                                      // not yours
    () => acc.req('DELETE', '/api/acc/entries/999999'),                                            // delete: not found
    () => lead.req('PATCH', `/api/fin/projects/${pid}/budget`, { budget: -1 }),                    // budget: negative
    () => lead.req('PATCH', `/api/fin/projects/${pid}/budget`, { budget: 'abc' }),                 // budget: not a number
    () => rec.req('PATCH', `/api/fin/projects/${pid}/budget`, { budget: 1 }),                      // budget: not allowed
    () => rec.req('GET', '/api/fin/projects'),                                                     // finance board without Accounting
  ];
  let n = 0;
  for (const send of reqs) {
    const res = await send(); n++;
    assert.equal(res.status >= 400 && res.status < 500, true, `request ${n}: status ${res.status} ${res.text}`);
    assert.ok(isBi(res), `request ${n}: ${res.json && res.json.error}`);
  }
  // the "12 requests" of the brief are a floor, not a ceiling
  assert.ok(n >= 12);
});

test('Task 28: the ledger of a missing account answers bilingually; an inactive account or cost center is called inactive', async () => {
  const miss = await lead.req('GET', '/api/acc/accounts/999999/ledger');
  assert.equal(miss.status, 404); assert.equal(en(miss), 'Account not found.'); assert.ok(isBi(miss), miss.json.error);
  // an account that was switched off (never posted to, so it may be) is named and called inactive, not "does not exist"
  const made = await lead.req('POST', '/api/acc/accounts', { number: '5298', name: 'حساب موقوف للاختبار' });
  assert.equal(made.status, 200, made.text);
  assert.equal((await lead.req('PATCH', `/api/acc/accounts/${made.json.id}`, { active: false })).status, 200);
  let r = await acc.req('POST', '/api/acc/entries', lines(ln(made.json.id, 5, 0), ln(A3111, 0, 5)));
  assert.equal(r.status, 400); assert.equal(en(r), 'Account 5298 is inactive. Choose an active account.'); assert.ok(isBi(r), r.json.error);
  assert.match(r.json.error.split(' — ')[0], /5298/); assert.match(r.json.error.split(' — ')[0], /موقوف/);
  // an unknown account still does not exist
  assert.equal(en(await acc.req('POST', '/api/acc/entries', lines(ln(999999, 5, 0), ln(A3111, 0, 5)))), 'One of the accounts does not exist.');
  // a cost center that is no longer active
  withDb(d.dataDir, (db) => db.prepare('UPDATE acc_cost_centers SET active=0 WHERE id=?').run(projectCc));
  try {
    r = await acc.req('POST', '/api/acc/entries', lines(ln(A1232, 5, 0), ln(A4112, 0, 5, projectCc)));
    assert.equal(r.status, 400); assert.equal(en(r), 'That cost center is inactive. Choose another one.'); assert.ok(isBi(r), r.json.error);
    assert.match(r.json.error.split(' — ')[0], /موقوف/);
  } finally { withDb(d.dataDir, (db) => db.prepare('UPDATE acc_cost_centers SET active=1 WHERE id=?').run(projectCc)); }
  assert.equal(en(await acc.req('POST', '/api/acc/entries', lines(ln(A1232, 5, 0), ln(A3111, 0, 5, 999999)))), 'Cost center not found.', 'an unknown cost center is still "not found"');
});

test('old drafts that break the limits can never be posted (date, amount, balance)', async () => {
  const tbBefore = (await lead.req('GET', '/api/acc/reports/trial-balance')).json.totals;
  const make = async () => (await acc.req('POST', '/api/acc/entries', entry(50))).json.id;
  const cases = [
    ['impossible date', 'Enter a valid entry date.', (db, id) => db.prepare('UPDATE acc_entries SET date=? WHERE id=?').run('2026-02-30', id)],
    ['date out of range', 'Enter a valid entry date.', (db, id) => db.prepare('UPDATE acc_entries SET date=? WHERE id=?').run('0000-01-01', id)],
    ['absurd amount', 'Amount is too large.', (db, id) => db.prepare('UPDATE acc_lines SET debit=CASE WHEN debit>0 THEN 1e300 ELSE 0 END, credit=CASE WHEN credit>0 THEN 1e300 ELSE 0 END WHERE entry_id=?').run(id)],
    ['infinite amount', 'Amount is too large.', (db, id) => db.prepare('UPDATE acc_lines SET debit=CASE WHEN debit>0 THEN ? ELSE 0 END, credit=CASE WHEN credit>0 THEN ? ELSE 0 END WHERE entry_id=?').run(Infinity, Infinity, id)],
    ['unbalanced', 'Entry does not balance: debits 50 vs credits 49.', (db, id) => db.prepare('UPDATE acc_lines SET credit=49 WHERE entry_id=? AND credit>0').run(id)],
  ];
  const ids = [];
  for (const [what, msg, corrupt] of cases) {
    const id = await make(); ids.push(id);
    withDb(d.dataDir, (db) => corrupt(db, id));
    const r = await lead.req('POST', `/api/acc/entries/${id}/post`, {});
    assert.equal(r.status, 400, what); assert.equal(en(r), msg, what); assert.ok(isBi(r), r.json.error);
    const ceoTry = await ceo.req('POST', `/api/acc/entries/${id}/post`, {});
    assert.equal(ceoTry.status, 400, `${what} (CEO)`);
  }
  const row = (id) => withDb(d.dataDir, (db) => db.prepare('SELECT status, posted_by FROM acc_entries WHERE id=?').get(id));
  for (const id of ids) assert.deepEqual({ ...row(id) }, { status: 'draft', posted_by: null }, 'nothing was posted');
  assert.deepEqual((await lead.req('GET', '/api/acc/reports/trial-balance')).json.totals, tbBefore, 'the books did not move');
  for (const id of ids) assert.equal((await acc.req('DELETE', `/api/acc/entries/${id}`)).status, 200);
});
// Final review M8: "needs changes" and "posted" open the accounting journal, like "awaiting verification" (they used to open nothing).
test('the "needs changes" and "posted" notifications link to the accounting page', async () => {
  const link = `#/dept/${accDept}/accounting`;
  const id = (await acc.req('POST', '/api/acc/entries', { ...entry(15), memo: 'M8 links' })).json.id; assert.ok(id);
  const newest = async (c, re) => (await c.req('GET', '/api/notifications')).json.notifications.find((n) => re.test(n.title));
  const no = withDb(d.dataDir, (db) => db.prepare('SELECT entry_no FROM acc_entries WHERE id=?').get(id).entry_no);
  assert.equal((await newest(lead, new RegExp(`#${no} awaiting verification`))).link, link, 'the existing one, for comparison');
  assert.equal((await lead.req('POST', `/api/acc/entries/${id}/return`, { note: 'Fix the memo' })).status, 200);
  const back = await newest(acc, new RegExp(`#${no} needs changes`));
  assert.ok(back, 'the writer is told'); assert.equal(back.link, link, 'needs changes opens the journal'); assert.equal(back.can_open, true);
  assert.equal((await lead.req('POST', `/api/acc/entries/${id}/post`, {})).status, 200);
  const posted = await newest(acc, new RegExp(`#${no} posted`));
  assert.ok(posted, 'the writer is told'); assert.equal(posted.link, link, 'posted opens the journal');
  assert.equal((await newest(ceo, new RegExp(`#${no} posted`))).link, link, 'oversight gets the same link');
});
