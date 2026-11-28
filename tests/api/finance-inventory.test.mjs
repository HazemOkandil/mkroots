import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser } from '../helpers/client.mjs';

let demo, admin, finance, inventory, design;
const ok = (r) => { assert.equal(r.status, 200, r.text); return r.json; };
const dashboard = async () => ok(await finance.req('GET', '/api/finance/dashboard?from=2000-01-01'));
const itemState = async (id) => ok(await inventory.req('GET', '/api/inventory')).items.find((i) => i.id === id);
const action = (user, id, name, data = {}) => user.req('POST', `/api/inventory/orders/${id}/${name}`, data);

before(async () => {
  demo = await startDemo();
  [admin, finance, design] = await Promise.all([as(demo, 'admin'), as(demo, 'acc'), as(demo, 'dmem')]);
  const department = ok(await admin.req('GET', '/api/me')).departments.find((d) => d.name === 'Inventory');
  inventory = (await newUser(demo, admin, { role: 'lead', department_id: department.id })).client;
});
after(async () => {
  await demo.stop();
  assert.deepEqual(demo.errors(), []);
});

test('all departments are present and Finance and Inventory permissions are independent', async () => {
  const departments = ok(await admin.req('GET', '/api/me')).departments;
  assert.deepEqual(departments.map((d) => d.name), [
    'Design', 'Site Engineers', 'Installation Engineers', 'Marketing', 'Sales', 'Finance', 'Admin & Reception', 'Inventory',
  ]);
  assert.equal(ok(await finance.req('GET', '/api/me')).user.department_id, departments.find((d) => d.name === 'Finance').id);
  assert.equal((await design.req('GET', '/api/finance/dashboard')).status, 403);
  assert.equal((await design.req('GET', '/api/inventory')).status, 403);
  assert.equal((await inventory.req('GET', '/api/finance/dashboard')).status, 403);
  assert.equal((await finance.req('GET', '/api/inventory')).status, 403);
});

test('receiving records a payable, paying reduces cash once, and issuing records cost at the moving average', async () => {
  const base = (await dashboard()).totals;
  const item = ok(await inventory.req('POST', '/api/inventory/items', {
    sku: 'FIN-MAT-01', name: 'Primer', kind: 'material', unit: 'litres', reorder_qty: '1',
    opening_quantity: '0.25', opening_value: '0.99', token: 'stock-opening-primer',
  })).id;
  assert.equal((await itemState(item)).quantity, 250);
  const payload = { item_id: item, quantity: '0.75', supplier: 'Example supplier', amount: '4.00', token: 'order-primer-2026' };
  const order = ok(await inventory.req('POST', '/api/inventory/orders', payload)).id;
  assert.equal(ok(await inventory.req('POST', '/api/inventory/orders', payload)).id, order);
  assert.equal((await dashboard()).orders.filter((r) => r.id === order).length, 1);
  const alerts = ok(await finance.req('GET', '/api/notifications')).notifications;
  assert.equal(alerts.filter((n) => n.title === `Purchase order #${order} needs approval` && n.link === '#/finance/orders').length, 1);
  assert.equal((await action(inventory, order, 'approve')).status, 403);
  assert.equal((await action(finance, order, 'pay', { payment: 'bank' })).status, 400);
  assert.equal((await action(inventory, order, 'receive')).status, 400);
  ok(await action(finance, order, 'approve', { amount: '4.02' }));
  assert.equal((await action(finance, order, 'receive')).status, 403);
  ok(await action(inventory, order, 'receive'));
  ok(await action(inventory, order, 'receive'));
  assert.equal((await itemState(item)).quantity, 1000);
  assert.equal((await itemState(item)).value_cents, 501);
  const received = (await dashboard()).totals;
  assert.equal(received.expenses, base.expenses);
  assert.equal(received.cash, base.cash);
  assert.equal(Math.round((received.stock_value - base.stock_value) * 100), 501);
  assert.equal(Math.round((received.payable - base.payable) * 100), 402);
  assert.equal((await action(inventory, order, 'pay', { payment: 'bank' })).status, 403);
  ok(await action(finance, order, 'pay', { payment: 'bank' }));
  ok(await action(finance, order, 'pay', { payment: 'bank' }));
  ok(await action(inventory, order, 'receive'));
  const paid = (await dashboard()).totals;
  assert.equal(paid.payable, base.payable);
  assert.equal(Math.round((paid.cash - base.cash) * 100), -402);
  assert.equal(paid.expenses, base.expenses);
  const issue = { quantity: '0.5', reference: 'Clinic site', token: 'issue-primer-first' };
  const request = () => inventory.req('POST', `/api/inventory/items/${item}/issue`, issue);
  const issues = await Promise.all([request(), request()]);
  assert.equal(ok(issues[0]).id, ok(issues[1]).id);
  assert.equal((await itemState(item)).value_cents, 250);
  assert.equal((await inventory.req('POST', `/api/inventory/items/${item}/issue`, { quantity: '0.501', reference: 'Too many' })).status, 400);
  ok(await inventory.req('POST', `/api/inventory/items/${item}/issue`, { quantity: '0.5', reference: 'Clinic site' }));
  assert.equal((await itemState(item)).quantity, 0);
  assert.equal((await itemState(item)).value_cents, 0);
  const done = await dashboard();
  assert.equal(Math.round((done.totals.expenses - base.expenses) * 100), 501);
  assert.equal(Math.round((done.totals.profit - base.profit) * 100), -501);
  assert.equal(done.totals.cash, paid.cash);
  assert.equal(done.totals.stock_value, base.stock_value);
  const stockEntry = done.activity.find((r) => r.source_type === 'inventory_issued');
  assert.equal((await admin.req('POST', `/api/acc/entries/${stockEntry.id}/void`, { note: 'Would skew stock' })).status, 400);
});

test('quick entries and booked department expenses update the same ledger and totals', async () => {
  const base = (await dashboard()).totals;
  const income = { kind: 'income', account: '4191', memo: 'Walk-in income', amount: '105.20', payment: 'cash', token: 'income-walk-in-test' };
  const a = ok(await finance.req('POST', '/api/finance/transactions', income));
  assert.equal(ok(await finance.req('POST', '/api/finance/transactions', income)).id, a.id);
  assert.equal((await finance.req('POST', '/api/finance/transactions', { ...income, token: 'invalid-precision-token', amount: '0.005' })).status, 400);
  const e = ok(await design.req('POST', '/api/expenses', { product: 'Project trip', category: 'Transport', amount: 25.15 })).id;
  assert.ok((await dashboard()).unbooked.some((r) => r.id === e));
  const path = `/api/finance/department-expenses/${e}/record`;
  const one = ok(await finance.req('POST', path, { payment: 'bank' }));
  assert.equal(ok(await finance.req('POST', path, { payment: 'cash' })).id, one.id);
  assert.equal((await design.req('DELETE', `/api/expenses/${e}`)).status, 400);
  const d = await dashboard();
  assert.ok(!d.unbooked.some((r) => r.id === e));
  assert.equal(Math.round((d.totals.income - base.income) * 100), 10520);
  assert.equal(Math.round((d.totals.expenses - base.expenses) * 100), 2515);
  assert.equal(Math.round((d.totals.profit - base.profit) * 100), 8005);
  assert.equal(Math.round((d.totals.cash - base.cash) * 100), 8005);
  const report = ok(await finance.req('GET', '/api/acc/reports/pnl'));
  assert.equal(d.totals.profit, report.totals.net);
  ok(await admin.req('POST', `/api/acc/entries/${one.id}/void`, { note: 'Incorrect cash source' }));
  assert.ok((await dashboard()).unbooked.some((r) => r.id === e));
});
