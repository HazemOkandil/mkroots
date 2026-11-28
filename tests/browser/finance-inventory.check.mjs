import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { launchEdge } from './cdp.mjs';
import { noHorizontalScroll, signIn } from './ui.mjs';

let demo, edge;
const Z = JSON.stringify;
const has = (selector) => `!!document.querySelector(${Z(selector)})`;
const shows = (value) => `document.querySelector('#app .content')?.textContent.includes(${Z(value)})`;
const clickAct = (page, act) => page.click(`[data-act="${act}"]`);
const submit = (page, form) => page.click(`[data-form="${form}"] [type=submit]`);
function fill(page, name, value) {
  return page.eval(`(() => {
    const input = document.querySelector('#modal-root [name="${name}"]');
    input.value = ${Z(value)};
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
}
async function waitForChange(page, value) {
  try {
    await page.waitFor(shows(value), 15000);
  } catch (error) {
    const formError = await page.eval("document.querySelector('#modal-root .form-error')?.textContent || ''");
    throw new Error(formError || error.message, { cause: error });
  }
}
before(async () => {
  demo = await startDemo();
  edge = await launchEdge();
});
after(async () => {
  try { await edge?.close(); } finally { await demo?.stop(); }
});

test('record income and process a purchase order through Finance and Inventory', { timeout: 60000 }, async () => {
  const page = await edge.newPage({ width: 1280, height: 900 });
  await page.goto(demo.base + '/');
  await signIn(page, demo, 'admin');
  await page.eval(`location.hash = '#/finance'`);
  await page.waitFor(has('[data-act=finance-income]'));
  await clickAct(page, 'finance-income');
  await fill(page, 'memo', 'Browser payment');
  await fill(page, 'amount', '19.25');
  await fill(page, 'account', '4191');
  await submit(page, 'finance-transaction');
  await waitForChange(page, 'Browser payment');

  await page.eval(`location.hash = '#/inventory'`);
  await page.waitFor(has('[data-act=stock-add]'));
  await clickAct(page, 'stock-add');
  await fill(page, 'sku', 'BROWSER-01');
  await fill(page, 'name', 'Polishing kit');
  await fill(page, 'unit', 'boxes');
  await fill(page, 'kind', 'material');
  await submit(page, 'stock-new');
  await waitForChange(page, 'Polishing kit');
  await clickAct(page, 'stock-order');
  await fill(page, 'supplier', 'Example Supplies');
  await fill(page, 'quantity', '2');
  await fill(page, 'amount', '120.00');
  await submit(page, 'stock-order-new');
  await waitForChange(page, 'Awaiting approval');
  await page.eval(`location.hash = '#/finance/orders'`);
  await page.waitFor(has('[data-act=stock-approve]'));
  await clickAct(page, 'stock-approve');
  await submit(page, 'stock-order-action');
  await waitForChange(page, 'Awaiting delivery');
  await page.eval(`location.hash = '#/inventory'`);
  await page.waitFor(has('[data-act=stock-receive]'));
  await clickAct(page, 'stock-receive');
  await page.click('#confirm-ok');
  await waitForChange(page, 'Awaiting payment');
  await page.eval(`location.hash = '#/finance/orders'`);
  await page.waitFor(has('[data-act=stock-pay]'));
  await clickAct(page, 'stock-pay');
  await submit(page, 'stock-order-action');
  await page.waitFor(`[...document.querySelectorAll('td .status')].some((status) => status.textContent === 'Paid')`);

  const phone = await edge.newPage({ width: 390, height: 844, mobile: true });
  await phone.goto(demo.base + '/');
  await signIn(phone, demo, 'acc');
  await phone.waitFor(shows('Company finances'));
  assert.match(await phone.eval('location.hash'), /\/finance$/);
  assert.ok(await noHorizontalScroll(phone), 'Finance fits the phone viewport');
  const mobileAdmin = await edge.newPage({ width: 390, height: 844, mobile: true });
  await mobileAdmin.goto(demo.base + '/');
  await signIn(mobileAdmin, demo, 'admin');
  await mobileAdmin.eval(`location.hash = '#/inventory'`);
  await mobileAdmin.waitFor(shows('Polishing kit'));
  assert.ok(await noHorizontalScroll(mobileAdmin), 'Inventory tables scroll inside the phone viewport');
});
