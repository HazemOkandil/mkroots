import { ACT, FORM, S, UI, VIEWS, after, api, confirmModal, empty, go, hashQuery, modal } from './core.js';
import { esc, fmtMoney } from './format.js';

const TYPES = { device: 'Device', spare: 'Spare part', material: 'Material' };
const STATUS = { pending: 'Awaiting approval', approved: 'Awaiting delivery', received: 'Awaiting payment', paid: 'Paid', declined: 'Declined', cancelled: 'Cancelled' };
const STYLES = { pending: 'st-waiting', approved: 'st-progress', received: 'st-waiting', paid: 'st-done' };
const quantity = (value) => (value / 1000).toLocaleString('en-EG', { maximumFractionDigits: 3 });
const amount = (value, currency) => `${fmtMoney(value)} ${esc(currency)}`;
const orderAmount = (order) => (order.approved_cents ?? order.requested_cents) / 100;
const option = (value, title, selected = false) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(title)}</option>`;
const select = (name, label, options, required = true) => `<label class="field"><span>${label}</span><select class="select" name="${name}"${required ? ' required' : ''}>${options}</select></label>`;
const input = (name, label, attributes = 'required') => `<label class="field"><span>${label}</span><input class="input" name="${name}" ${attributes}></label>`;
const notes = (name, label, required = false) => `<label class="field"><span>${label}</span><textarea class="textarea" name="${name}" maxlength="300"${required ? ' required' : ''}></textarea></label>`;
const payment = () => select('payment', 'Payment account', option('cash', 'Cash') + option('bank', 'Bank'));
const hidden = (name, value) => `<input type="hidden" name="${name}" value="${esc(value)}">`;
const moneyInput = (name, label, value = '', required = true) => input(name, label,
  `type="number" inputmode="decimal" step="0.01" min="${required ? '0.01' : '0'}" value="${esc(value)}"${required ? ' required' : ''}`);
const qtyInput = (name, label, step = '0.001', value = '', required = true) => input(name, label,
  `type="number" inputmode="decimal" step="${step}" min="${required ? step : '0'}" value="${esc(value)}"${required ? ' required' : ''}`);
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
const button = (act, title, id, primary = false) => `<button type="button" class="btn ${primary ? 'primary' : 'sm'}" data-act="${act}"${id == null ? '' : ` data-id="${id}"`}>${title}</button>`;
const stat = (label, value, style = '') => `<div class="stat"><div class="n ${style}">${value}</div><div class="l">${label}</div></div>`;
const table = (headers, rows, noRows) => rows.length
  ? `<div class="panel tbl-wrap"><table class="tbl"><thead><tr>${headers.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
  : `<div class="panel">${empty(noRows)}</div>`;
const section = (title, body, actions = '') => `<section><div class="section-title spaced wrap"><h2>${title}</h2>${actions}</div>${body}</section>`;

function formDialog(title, handler, fields, submit, description = '') {
  modal(`<h2>${title}</h2>${description ? `<p class="lead">${description}</p>` : ''}<form data-form="${handler}">
    ${hidden('token', token())}${fields}<div class="form-error" role="alert"></div>
    <div class="form-actions"><button class="btn" data-act="modal-close" type="button">Cancel</button><button class="btn primary" type="submit">${submit}</button></div></form>`);
}

function ordersTable(orders, side) {
  return table(['Order', 'Item', 'Supplier', 'Quantity', 'Total', 'Status', 'Actions'], orders.map((o) => {
    let actions = '';
    if (side === 'finance' && o.status === 'pending') actions = button('stock-approve', 'Approve', o.id) + button('stock-decline', 'Decline', o.id);
    if (side === 'finance' && o.status === 'received') actions = button('stock-pay', 'Record payment', o.id);
    if (side === 'inventory' && o.status === 'approved') actions = button('stock-receive', 'Receive stock', o.id);
    if (side === 'inventory' && o.status === 'pending' && (o.created_by === S.me.id || S.inventoryDesk.can_manage)) actions = button('stock-cancel', 'Cancel order', o.id);
    return `<tr><td>#${o.id}<br><small class="muted" dir="auto">${esc(o.requested_by)} · ${esc(o.created_at.slice(0, 10))}</small></td>
      <td><bdi>${esc(o.item_name)}</bdi><br><small class="muted"><bdi>${esc(o.sku)}</bdi></small></td>
      <td><bdi>${esc(o.supplier)}</bdi>${o.reason ? `<br><small class="muted" dir="auto">${esc(o.reason)}</small>` : ''}</td>
      <td>${quantity(o.quantity)} ${esc(o.unit)}</td><td class="num">${amount(orderAmount(o), o.currency)}</td>
      <td><span class="status ${STYLES[o.status] || 'st-brief'}">${STATUS[o.status]}</span>${o.decision_note ? `<br><small class="muted" dir="auto">${esc(o.decision_note)}</small>` : ''}</td>
      <td><div class="row wrap">${actions || '—'}</div></td></tr>`;
  }), 'No purchase orders yet');
}

function financeSummary(d, from, to) {
  const fmt = (n) => amount(n, d.currency);
  const t = d.totals;
  const display = (n) => n ? fmt(n) : '—';
  const activity = table(['Date', 'Description', 'Income', 'Expense', 'Cash change', 'Actions'], d.activity.map((r) => {
    const canVoid = d.can_void && ['finance_quick', 'department_expense'].includes(r.source_type);
    return `<tr><td>${esc(r.date)}</td><td><bdi>${esc(r.memo || 'Journal entry')}</bdi><br><small class="muted">Journal #${r.entry_no}</small></td>
      <td class="num">${display(r.income)}</td><td class="num">${display(r.expense)}</td><td class="num">${display(r.cash_change)}</td>
      <td>${canVoid ? button('finance-void', 'Void entry', r.id) : '—'}</td></tr>`;
  }), 'No posted entries in this period');
  const categories = table(['Expense category', 'Total'], d.expense_categories.map((r) => `<tr><td><bdi>${esc(r.name || r.number)}</bdi></td><td class="num">${fmt(r.amount)}</td></tr>`), 'No expenses in this period');
  const expenses = table(['Date', 'Department expense', 'Amount', 'Actions'], d.unbooked.map((e) =>
    `<tr><td>${esc(e.spent_on)}</td><td><bdi>${esc(e.product)}</bdi><br><small class="muted" dir="auto">${[e.department, e.category, e.project_name, e.vendor, e.notes].filter(Boolean).map(esc).join(' · ')}</small></td>
    <td class="num">${amount(e.amount, e.currency)}</td><td>${button('finance-department-expense', 'Record expense', e.id)}</td></tr>`), 'No department expenses awaiting review');
  return `<form class="filters" data-form="finance-period">
      ${input('from', 'From', `type="date" value="${esc(from)}" max="${esc(d.today)}" required`)}
      ${input('to', 'Through', `type="date" value="${esc(to)}" max="${esc(d.today)}" required`)}
      <button type="submit" class="btn">Apply dates</button><span class="form-error" role="alert"></span></form>
    <div class="stats">
      ${stat('Income', fmt(t.income))}${stat('Expenses', fmt(t.expenses))}
      ${stat(t.profit < 0 ? 'Net loss' : 'Net profit', fmt(t.profit), t.profit < 0 ? 'red' : 'positive')}
      ${stat('Cash & bank through end date', fmt(t.cash))}${stat('Suppliers owed through end date', fmt(t.payable))}
      ${stat('Inventory value through end date', fmt(t.stock_value))}
    </div>
    ${section('Department expenses awaiting review', expenses)}
    ${section('Expenses by category', categories)}
    ${section('Recent ledger activity', activity, '<a class="btn sm" href="#/finance/journal">Open journal</a>')}`;
}

UI.financeDesk = async (sub) => {
  const query = new URLSearchParams(hashQuery());
  const params = new URLSearchParams({ from: query.get('from') || '', to: query.get('to') || '' });
  const d = await api.get('/api/finance/dashboard?' + params);
  S.financeDesk = d;
  const awaiting = d.orders.filter((o) => o.status === 'pending' || o.status === 'received').length;
  const orderTab = sub === 'orders';
  const links = `<nav class="tabs" aria-label="Finance">
    <a class="tab ${orderTab ? '' : 'active'}" href="#/finance"${orderTab ? '' : ' aria-current="page"'}>Dashboard</a>
    <a class="tab ${orderTab ? 'active' : ''}" href="#/finance/orders"${orderTab ? ' aria-current="page"' : ''}>Purchase orders${awaiting ? `<span class="count">${awaiting}</span>` : ''}</a>
    <a class="tab" href="#/finance/overview">Reports & budgets</a></nav>`;
  const entryButtons = `<div class="row wrap">${button('finance-income', 'Record income', null, true)}${button('finance-expense', 'Record expense')}</div>`;
  return { title: 'Finance', html: links + (orderTab ? section('Purchase orders from Inventory', ordersTable(d.orders, 'finance'))
    : section('Company finances', financeSummary(d, d.from, d.to), entryButtons)) };
};
FORM['finance-period'] = (form, data) => go('#/finance?' + new URLSearchParams({ from: data.from, to: data.to }));

function transactionDialog(kind) {
  const d = S.financeDesk;
  const categories = option('', 'Choose category') + Object.entries(d.categories[kind]).map(([id, name]) => option(id, name)).join('');
  const projects = option('', 'No project') + d.projects.map((p) => option(p.id, p.name)).join('');
  formDialog(kind === 'income' ? 'Record income' : 'Record expense', 'finance-transaction',
    hidden('kind', kind) + input('memo', 'Description', 'maxlength="200" required') + moneyInput('amount', `Amount (${esc(d.currency)})`)
    + input('date', 'Date', `type="date" max="${esc(d.today)}" value="${esc(d.today)}" required`) + select('account', 'Category', categories)
    + select('project_id', 'Project', projects, false) + payment(), 'Record entry');
}
ACT['finance-income'] = () => transactionDialog('income');
ACT['finance-expense'] = () => transactionDialog('expense');
FORM['finance-transaction'] = async (form, b) => {
  await api.post('/api/finance/transactions', b);
  return after('Entry recorded');
};
ACT['finance-department-expense'] = (el) => {
  const e = S.financeDesk.unbooked.find((p) => p.id === Number(el.dataset.id));
  formDialog('Record department expense', 'finance-book-expense', hidden('id', e.id) + payment(), 'Record expense',
    `<bdi>${esc(e.product)}</bdi> · ${amount(e.amount, e.currency)} · ${esc(e.spent_on)}. Confirm that this expense has been paid and is awaiting entry in the ledger.`);
};
FORM['finance-book-expense'] = async (form, b) => {
  await api.post(`/api/finance/department-expenses/${b.id}/record`, { payment: b.payment });
  return after('Department expense recorded');
};
ACT['finance-void'] = (el) => formDialog('Void entry', 'finance-void-entry',
  hidden('id', el.dataset.id) + notes('note', 'Reason', true), 'Void entry', 'The original entry stays in the journal. Its amounts will be removed from the dashboard totals.');
FORM['finance-void-entry'] = async (form, b) => {
  await api.post(`/api/acc/entries/${b.id}/void`, { note: b.note });
  return after('Entry voided');
};

UI.inventoryDesk = async () => {
  const query = new URLSearchParams(hashQuery());
  const find = query.get('find') || '', low = query.has('low'), itemId = Number(query.get('item'));
  const d = await api.get('/api/inventory' + (itemId ? '?item=' + itemId : ''));
  S.inventoryDesk = d;
  const items = d.items.filter((i) => (!low || i.quantity <= i.reorder_qty)
    && [i.name, i.sku, i.location, TYPES[i.kind]].some((value) => value.toLowerCase().includes(find.toLowerCase())));
  const inventory = table(['Item', 'Type', 'Location', 'On hand', 'Reorder at', 'Value', 'Actions'], items.map((i) =>
    `<tr><td><a href="#/inventory?item=${i.id}"><bdi>${esc(i.name)}</bdi></a><br><small class="muted" dir="auto">${esc(i.sku)}</small></td>
      <td>${TYPES[i.kind]}</td><td><bdi>${esc(i.location || '—')}</bdi></td>
      <td>${quantity(i.quantity)} ${esc(i.unit)}${i.quantity <= i.reorder_qty ? `<br><span class="status st-waiting">${i.quantity ? 'Low stock' : 'Out of stock'}</span>` : ''}</td>
      <td>${quantity(i.reorder_qty)}</td><td class="num">${amount(i.value_cents / 100, d.currency)}</td>
      <td><div class="row wrap">${button('stock-order', 'Order', i.id)}${i.quantity ? button('stock-issue', 'Issue', i.id) : ''}
      ${d.can_manage ? button('stock-edit', 'Edit', i.id) : ''}</div></td></tr>`), d.items.length ? 'No matching items' : 'Add your first device, spare part or material');
  const movement = table(['Date', 'Item', 'Action', 'Quantity', 'Reference', 'Recorded by'], d.moves.map((m) =>
    `<tr><td>${esc(m.created_at.slice(0, 10))}</td><td><bdi>${esc(m.name)}</bdi></td><td>${{ opening: 'Opening stock', received: 'Received', issued: 'Issued' }[m.kind]}</td>
      <td>${m.quantity > 0 ? '+' : ''}${quantity(m.quantity)} ${esc(m.unit)}</td><td><bdi>${esc(m.reference)}</bdi></td><td><bdi>${esc(m.recorded_by)}</bdi></td></tr>`), 'No recorded stock movements');
  const itemName = d.items.find((i) => i.id === itemId)?.name;
  const inventoryStats = `<div class="stats">${stat('Items', d.items.length)}
    ${stat('Low or out of stock', d.items.filter((i) => i.quantity <= i.reorder_qty).length)}
    ${stat('Stock value', amount(d.items.reduce((sum, i) => sum + i.value_cents, 0) / 100, d.currency))}</div>`;
  const filters = `<form class="filters" data-form="stock-filter" role="search">
      ${input('find', 'Search stock', `type="search" value="${esc(find)}" placeholder="Item, code or location"`)}
      <label class="check"><input type="checkbox" name="low"${low ? ' checked' : ''}> Low stock only</label>
      <button class="btn" type="submit">Filter</button></form>`;
  return { title: 'Inventory', html: inventoryStats + section('Stock on hand', filters + inventory, button('stock-add', 'Add item', null, true))
    + section(itemName ? `Stock movements · <bdi>${esc(itemName)}</bdi>` : 'Recent stock movements', movement,
      itemName ? '<a href="#/inventory" class="btn sm">Show all items</a>' : '')
    + section('Purchase orders', ordersTable(d.orders, 'inventory'), d.can_finance ? '<a href="#/finance/orders" class="btn sm">Open Finance orders</a>' : '') };
};
VIEWS.inventory = UI.inventoryDesk;
FORM['stock-filter'] = (form, data) => {
  const params = new URLSearchParams();
  if (data.find.trim()) params.set('find', data.find.trim());
  if (data.low) params.set('low', '1');
  return go('#/inventory' + (params.size ? '?' + params : ''));
};

ACT['stock-add'] = () => {
  const d = S.inventoryDesk;
  formDialog('Add stock item', 'stock-new', input('sku', 'Item code or SKU', 'maxlength="64" required')
    + input('name', 'Item name', 'maxlength="160" required') + select('kind', 'Type', Object.entries(TYPES).map(([k, v]) => option(k, v)).join(''))
    + input('unit', 'Unit', 'maxlength="32" placeholder="e.g. pieces, boxes, metres" required') + input('location', 'Location', 'maxlength="100"')
    + qtyInput('reorder_qty', 'Reorder at', '0.001', '0', false)
    + (d.can_manage ? qtyInput('opening_quantity', 'Opening quantity', '0.001', '', false)
      + moneyInput('opening_value', `Total opening value (${esc(d.currency)})`, '', false) : ''), 'Save item',
    d.can_manage ? 'Enter opening value only for stock that has not already been booked in the ledger.' : '');
};
FORM['stock-new'] = async (form, b) => {
  await api.post('/api/inventory/items', b);
  return after('Stock item added');
};
ACT['stock-edit'] = (el) => {
  const i = S.inventoryDesk.items.find((item) => item.id === Number(el.dataset.id));
  formDialog('Edit stock item', 'stock-update', hidden('id', i.id)
    + input('name', 'Item name', `maxlength="160" value="${esc(i.name)}" required`)
    + input('location', 'Location', `maxlength="100" value="${esc(i.location)}"`)
    + qtyInput('reorder_qty', 'Reorder at', i.kind === 'device' ? '1' : '0.001', i.reorder_qty / 1000, false), 'Save changes');
};
FORM['stock-update'] = async (form, b) => {
  await api.patch(`/api/inventory/items/${b.id}`, b);
  return after('Stock item updated');
};
ACT['stock-issue'] = (el) => {
  const i = S.inventoryDesk.items.find((item) => item.id === Number(el.dataset.id));
  formDialog('Issue stock', 'stock-issue-item', hidden('id', i.id) + qtyInput('quantity', 'Quantity', i.kind === 'device' ? '1' : '0.001')
    + input('reference', 'Job, recipient or reason', 'maxlength="160" required'), 'Issue stock',
    `<bdi>${esc(i.name)}</bdi> · ${quantity(i.quantity)} ${esc(i.unit)} available`);
};
FORM['stock-issue-item'] = async (form, b) => {
  await api.post(`/api/inventory/items/${b.id}/issue`, b);
  return after('Stock issued');
};
ACT['stock-order'] = (el) => {
  const d = S.inventoryDesk, i = d.items.find((item) => item.id === Number(el.dataset.id));
  formDialog('Send purchase order to Finance', 'stock-order-new', hidden('item_id', i.id)
    + input('supplier', 'Supplier', 'maxlength="160" required') + qtyInput('quantity', 'Quantity', i.kind === 'device' ? '1' : '0.001')
    + moneyInput('amount', `Estimated total (${esc(d.currency)})`) + notes('reason', 'Reason or supplier reference'), 'Send to Finance',
    `<bdi>${esc(i.name)}</bdi> · ${esc(i.unit)}`);
};
FORM['stock-order-new'] = async (form, b) => {
  await api.post('/api/inventory/orders', b);
  return after('Purchase order sent to Finance');
};

const orderPath = (id, action) => `/api/inventory/orders/${id}/${action}`;
ACT['stock-approve'] = (el) => {
  const o = S.financeDesk.orders.find((order) => order.id === Number(el.dataset.id));
  formDialog('Approve purchase order', 'stock-order-action', hidden('id', o.id) + hidden('action', 'approve')
    + moneyInput('amount', `Approved total (${esc(o.currency)})`, orderAmount(o)) + notes('note', 'Note to Inventory'), 'Approve order',
    `#${o.id} · ${quantity(o.quantity)} ${esc(o.unit)} · <bdi>${esc(o.item_name)}</bdi>`);
};
ACT['stock-decline'] = (el) => formDialog('Decline purchase order', 'stock-order-action',
  hidden('id', el.dataset.id) + hidden('action', 'decline') + notes('note', 'Reason for Inventory', true), 'Decline order');
ACT['stock-pay'] = (el) => {
  const d = S.financeDesk, o = d.orders.find((order) => order.id === Number(el.dataset.id));
  formDialog('Record supplier payment', 'stock-order-action', hidden('id', o.id) + hidden('action', 'pay') + payment()
    + input('date', 'Payment date', `type="date" value="${esc(d.today)}" max="${esc(d.today)}" required`), 'Record payment',
    `#${o.id} · <bdi>${esc(o.supplier)}</bdi> · ${amount(orderAmount(o), o.currency)}`);
};
FORM['stock-order-action'] = async (form, b) => {
  await api.post(orderPath(b.id, b.action), b);
  return after({ approve: 'Purchase order approved', decline: 'Purchase order declined', pay: 'Supplier payment recorded' }[b.action]);
};
ACT['stock-receive'] = (el) => {
  const o = S.inventoryDesk.orders.find((order) => order.id === Number(el.dataset.id));
  confirmModal('Receive stock', `Confirm receipt of ${quantity(o.quantity)} ${esc(o.unit)} of <bdi>${esc(o.item_name)}</bdi>. Finance will see the order awaiting payment.`,
    'Receive stock', () => api.post(orderPath(o.id, 'receive')));
};
ACT['stock-cancel'] = (el) => confirmModal('Cancel purchase order', 'This order will be removed from the approval queue.',
  'Cancel order', () => api.post(orderPath(el.dataset.id, 'cancel')), true, { cancel: 'Keep order' });
