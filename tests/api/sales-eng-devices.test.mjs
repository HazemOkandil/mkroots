// 1.7 — Sales' CRM and the Installation engineers' devices dashboard.
//  - Accounts, leads (pipeline stage and value) and the devices a lead registers; the totals follow the stages.
//  - Only the department (and the coordinator) reaches them; removing someone else's row is the lead's.
//  - The dashboard writes the register's own device rows: one clinic found by name or phone, warranty end and next service worked out,
//    a service moves the next date on.
// Run: node --test tests/api/sales-eng-devices.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';

let d, admin, sales, ilead, dmem;

before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin'); sales = await as(d, 'sales'); ilead = await as(d, 'ilead'); dmem = await as(d, 'dmem');
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('Sales: an account, a lead and the device it registers, with the totals following the stage', async () => {
  const crm = await sales.req('GET', '/api/sales/crm');
  assert.equal(crm.status, 200, crm.text);
  assert.ok(Array.isArray(crm.json.accounts) && Array.isArray(crm.json.leads) && Array.isArray(crm.json.devices));
  assert.ok(crm.json.members.some((m) => m.name), 'the lead form is offered the department’s people');

  const acc = await admin.req('POST', '/api/sales/accounts', { name: 'Test Dental Center', doctor: 'Dr Amr', phone: '01000000000', area: 'Maadi' });
  assert.equal(acc.status, 200, acc.text);
  const lead = await admin.req('POST', '/api/sales/leads', { contact: 'Dr Amr', account_id: acc.json.id, source: 'call', stage: 'quoted', value: 250000, next_follow_up: '2027-01-15' });
  assert.equal(lead.status, 200, lead.text);
  const dev = await admin.req('POST', '/api/sales/devices', { name: 'Panoramic X-ray', brand: 'Planmeca', model: 'ProMax', account_id: acc.json.id, lead_id: lead.json.id, price: 200000 });
  assert.equal(dev.status, 200, dev.text);

  const list = (await sales.req('GET', '/api/sales/crm')).json;
  const a = list.accounts.find((x) => x.id === acc.json.id);
  assert.deepEqual([a.lead_count, a.device_count], [1, 1], 'the account counts its lead and its device');
  const dv = list.devices.find((x) => x.id === dev.json.id);
  assert.equal(dv.account_name, 'Test Dental Center');
  assert.equal(dv.lead_contact, 'Dr Amr', 'a device on a lead shows the lead');
  assert.deepEqual([list.totals.open, list.totals.pipeline, list.totals.won], [1, 250000, 0], 'an open lead is worth its value');

  assert.equal((await sales.req('PATCH', `/api/sales/leads/${lead.json.id}`, { stage: 'won' })).status, 200);
  const won = (await sales.req('GET', '/api/sales/crm')).json.totals;
  assert.deepEqual([won.open, won.pipeline, won.won], [0, 0, 1], 'a won lead leaves the pipeline');

  // a follow-up reads in days from today (negative once the day has passed), the server's own local day
  const day = (n) => { const t = new Date(); t.setDate(t.getDate() + n);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  const f1 = await admin.req('POST', '/api/sales/leads', { contact: 'Follow up today', next_follow_up: day(0) });
  const f2 = await admin.req('POST', '/api/sales/leads', { contact: 'Follow up missed', next_follow_up: day(-3) });
  assert.deepEqual([f1.status, f2.status], [200, 200], f1.text + f2.text);
  const days = (await sales.req('GET', '/api/sales/crm')).json.leads;
  assert.deepEqual([days.find((l) => l.id === f1.json.id).follow_up_days, days.find((l) => l.id === f2.json.id).follow_up_days], [0, -3],
    'today is 0 days, a passed follow-up is negative');
  assert.equal((await admin.req('POST', '/api/sales/leads', { contact: 'No follow up' })).status, 200);
  assert.equal((await sales.req('GET', '/api/sales/crm')).json.leads.find((l) => l.contact === 'No follow up').follow_up_days, null,
    'a lead with no follow-up day has no countdown');
});

test('Sales: another department cannot read it, and a member cannot remove what someone else added', async () => {
  assert.deepEqual([(await dmem.req('GET', '/api/sales/crm')).status, (await dmem.req('GET', '/api/sales/crm')).json.error],
    [403, 'This tool is not switched on for your department.'], 'Design has no CRM');
  assert.equal((await dmem.req('GET', '/api/sales/crm?department=5')).status, 403, 'and it cannot read the Sales department by asking for it');
  const lead = await admin.req('POST', '/api/sales/leads', { contact: 'Walk-in' });
  assert.equal(lead.status, 200, lead.text);
  assert.equal((await sales.req('DELETE', `/api/sales/leads/${lead.json.id}`)).status, 403, 'the coordinator added it; a member cannot remove it');
  assert.equal((await admin.req('DELETE', `/api/sales/leads/${lead.json.id}`)).status, 200);
  // the server checks the values it is sent
  assert.equal((await admin.req('POST', '/api/sales/leads', { contact: '' })).status, 400);
  assert.equal((await admin.req('POST', '/api/sales/leads', { contact: 'X', stage: 'later' })).status, 400);
  assert.equal((await admin.req('POST', '/api/sales/devices', { name: 'X', account_id: 999999 })).status, 400);
});

test('Installation: the dashboard adds a device, keeps one clinic, works out warranty and service, and logs a service', async () => {
  const board = await ilead.req('GET', '/api/eng/devices');
  assert.equal(board.status, 200, board.text);
  assert.ok(board.json.categories.some((c) => c.key === 'chair_unit'), 'the categories come from the register');
  assert.ok(board.json.rooms.includes('Operatory 2'));

  const r = await ilead.req('POST', '/api/eng/devices', { clinic_name: 'Eng Test Clinic', doctor: 'Dr Hala', phone: '01111111111', category: 'chair_unit',
    brand: 'Sirona', model: 'C8', room: 'Operatory 2', install_date: '2026-09-01', warranty_months: 24, service_months: 6, notes: 'Installed with the fit-out' });
  assert.equal(r.status, 200, r.text);
  let list = (await ilead.req('GET', '/api/eng/devices')).json;
  const x = list.devices.find((y) => y.id === r.json.id);
  assert.equal(x.clinic_name, 'Eng Test Clinic');
  assert.equal(x.doctor, 'Dr Hala');
  assert.deepEqual([x.warranty_start, x.warranty_end], ['2026-09-01', '2028-08-31'], 'twenty-four months from the install date, ending the day before its anniversary');
  assert.ok(x.history.some((h) => h.action === 'added'), 'the device carries its first history line');
  assert.equal(x.next_service_date, '2027-03-01', 'six months after the install date');
  assert.equal(x.category_label, 'Dental chair unit');

  // a second device for the same clinic (found by its name) does not make a second clinic
  const r2 = await ilead.req('POST', '/api/eng/devices', { clinic_name: 'Eng Test Clinic', category: 'compressor', brand: 'Air Techniques', model: 'A170', room: 'Plant room', serial: 'ENG-1' });
  assert.equal(r2.status, 200, r2.text);
  assert.equal(r2.json.clinic_id, r.json.clinic_id, 'one clinic for one name');

  const s = await ilead.req('POST', `/api/eng/devices/${r.json.id}/service`, { date: '2026-10-05', note: 'Routine service' });
  assert.equal(s.status, 200, s.text);
  assert.equal(s.json.next_service_date, '2027-04-05', 'six months after the service');
  list = (await ilead.req('GET', '/api/eng/devices')).json;
  const serviced = list.devices.find((y) => y.id === r.json.id);
  assert.deepEqual([serviced.last_service_date, serviced.next_service_date], ['2026-10-05', '2027-04-05']);
  assert.ok(serviced.history.some((h) => h.action === 'serviced'), 'the service is in the device history');
  // a service is dated when it happened: a future day is refused (it would also block every later edit of the device, the register refuses it)
  assert.equal((await ilead.req('POST', `/api/eng/devices/${r.json.id}/service`, { date: '2099-01-01' })).status, 400);

  assert.equal(list.devices.filter((y) => y.clinic_id === r.json.clinic_id).length, 2, 'both devices of the one clinic are on the board');

  // month-end dates never spill into the next month, and the board reads exactly what the register would: 31 January + 1 month is 28 February,
  // and a warranty of one month ends the day before that (27 February)
  const me = await ilead.req('POST', '/api/eng/devices', { clinic_name: 'Month End Clinic', category: 'compressor', brand: 'Kaeser', model: 'SX',
    room: 'Plant room', install_date: '2026-01-31', warranty_months: 1, service_months: 1 });
  assert.equal(me.status, 200, me.text);
  list = (await ilead.req('GET', '/api/eng/devices')).json;
  const m = list.devices.find((y) => y.id === me.json.id);
  assert.deepEqual([m.warranty_start, m.warranty_end], ['2026-01-31', '2026-02-27'], 'one month of warranty from 31 January ends on 27 February');
  assert.equal(m.next_service_date, '2026-02-28', 'the next service stops at the shorter month\u2019s last day, not 3 March');
  assert.equal((await ilead.req('POST', `/api/eng/devices/${me.json.id}/service`, { date: '2026-01-31' })).json.next_service_date,
    '2026-02-28', 'a service logged on 31 January moves the next one to 28 February');
  assert.deepEqual([(await dmem.req('GET', '/api/eng/devices')).status, (await dmem.req('GET', '/api/eng/devices')).json.error],
    [403, 'This tool is not switched on for your department.']);
});
