/* Roots 1.7: Sales' CRM (sales_crm). Three lists that share one department: Accounts (the clinic and its doctor), Leads (the pipeline, with
   a stage, a value and a follow-up date) and Devices (the devices a lead registers for that clinic). Any member of the department adds and
   edits; removing what someone else added is the lead's (the server decides, and this page only leaves out what the person cannot use). */
import { S, ACT, FORM, api, modal, confirmModal, toast, reload, after, empty } from './core.js';
import { esc, fmtDate, icon } from './format.js';

const STAGE = {
  new: ['New', 'open'], contacted: ['Contacted', 'run'], quoted: ['Quoted', 'waiting'],
  won: ['Won', 'verified'], lost: ['Lost', 'declined'],
};
const SOURCE = { walk_in: 'Walk-in', call: 'Call', referral: 'Referral', social: 'Social media', website: 'Website', exhibition: 'Exhibition', other: 'Other' };
const DSTATE = { registered: ['Registered', ''], quoted: ['Quoted', 'waiting'], won: ['Won', 'verified'], delivered: ['Delivered', 'verified'] };
const money = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
// The days from today to a follow-up, read the way the devices board reads a warranty: "in 4 days", "today", "3 days ago" once it has passed.
const countdown = (days) => (days == null ? '' : days < 0 ? `<span class="red">${Math.abs(days)} days ago</span>` : days === 0 ? '<span class="waiting">today</span>'
  : days <= 7 ? `<span class="waiting">in ${days} days</span>` : `in ${days} days`);
const find = (kind, id) => (((S.sales || {})[kind] || []).find((x) => x.id === Number(id)));
const options = (list, value, blank) => (blank !== undefined ? `<option value="">${esc(blank)}</option>` : '')
  + list.map(([k, l]) => `<option value="${esc(k)}" ${String(value) === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('');

// ---------------------------------------------------------------- the three lists
function leadsPanel(d) {
  const row = (l) => {
    const [label, cls] = STAGE[l.stage] || ['', ''];
    return `<div class="item"><div class="row between wrap"><div class="grow">
      <div class="row wrap gap-8"><span class="ttl" dir="auto">${esc(l.contact)}</span><span class="status ${cls}">${label}</span></div>
      <div class="muted small">${l.account_name ? `<bdi>${esc(l.account_name)}</bdi> · ` : ''}${SOURCE[l.source] || esc(l.source)}${l.value ? ` · ${money(l.value)}` : ''}${l.next_follow_up ? ` · follow up ${fmtDate(l.next_follow_up)} ${countdown(l.follow_up_days)}` : ''}${l.owner_name ? ` · <bdi>${esc(l.owner_name)}</bdi>` : ''}${l.phone ? ` · <span dir="ltr">${esc(l.phone)}</span>` : ''}</div>
      ${l.notes ? `<div class="small text-main mt-4" dir="auto">${esc(l.notes)}</div>` : ''}</div>
      <div class="row wrap end"><select class="select w-auto" data-act="sales-stage" data-id="${l.id}" aria-label="Stage of ${esc(l.contact)}">${options(Object.entries(STAGE).map(([k, v]) => [k, v[0]]), l.stage)}</select>
        <button class="btn sm quiet" data-act="sales-lead-edit" data-id="${l.id}">Edit</button>
        <button class="btn sm quiet danger" data-act="sales-del" data-kind="leads" data-id="${l.id}" data-name="${esc(l.contact)}" aria-label="Remove ${esc(l.contact)}">${icon('trash')}</button></div></div></div>`;
  };
  const open = d.leads.filter((l) => !['won', 'lost'].includes(l.stage)), shut = d.leads.filter((l) => ['won', 'lost'].includes(l.stage));
  return `<div class="row between wrap mb-16"><p class="muted small measure">Every lead that comes in, with the clinic it belongs to and the value it is worth. Move a lead along with its stage.</p>
      <button class="btn primary" data-act="sales-lead-add">${icon('plus')} Add lead</button></div>
    <div class="section-title"><h2>In the pipeline</h2><span class="muted">${open.length}</span></div>
    <div class="panel list">${open.length ? open.map(row).join('') : empty('No open leads', 'Add the first lead you get: the clinic, the person, where it came from and what it is worth.')}</div>
    ${shut.length ? `<div class="section-title spaced"><h2>Won and lost</h2><span class="muted">${shut.length}</span></div><div class="panel list">${shut.map(row).join('')}</div>` : ''}`;
}
function accountsPanel(d) {
  const row = (a) => `<div class="item"><div class="row between wrap"><div class="grow">
      <div class="row wrap gap-8"><span class="ttl" dir="auto">${esc(a.name)}</span>${a.doctor ? `<span class="muted small" dir="auto">${esc(a.doctor)}</span>` : ''}</div>
      <div class="muted small">${a.phone ? `<span dir="ltr">${esc(a.phone)}</span>` : 'No phone'}${a.area ? ` · ${esc(a.area)}` : ''} · ${a.lead_count} lead${a.lead_count === 1 ? '' : 's'} · ${a.device_count} device${a.device_count === 1 ? '' : 's'}</div>
      ${a.email ? `<div class="muted small" dir="ltr">${esc(a.email)}</div>` : ''}${a.address ? `<div class="small text-main mt-4" dir="auto">${esc(a.address)}</div>` : ''}
      ${a.notes ? `<div class="small text-main mt-4" dir="auto">${esc(a.notes)}</div>` : ''}</div>
      <div class="row wrap end"><button class="btn sm quiet" data-act="sales-acc-edit" data-id="${a.id}">Edit</button>
        <button class="btn sm quiet danger" data-act="sales-del" data-kind="accounts" data-id="${a.id}" data-name="${esc(a.name)}" aria-label="Remove ${esc(a.name)}">${icon('trash')}</button></div></div></div>`;
  return `<div class="row between wrap mb-16"><p class="muted small measure">The clinics Sales works with: the doctor, the phone and the address. A lead or a device points at the account it belongs to.</p>
      <button class="btn primary" data-act="sales-acc-add">${icon('plus')} Add account</button></div>
    <div class="panel list">${d.accounts.length ? d.accounts.map(row).join('') : empty('No accounts yet', 'Add the clinic first, then its leads and the devices they ask about.')}</div>`;
}
function devicesPanel(d) {
  const row = (x) => {
    const [label, cls] = DSTATE[x.status] || ['', ''];
    return `<div class="item"><div class="row between wrap"><div class="grow">
      <div class="row wrap gap-8"><span class="ttl" dir="auto">${esc(x.name)}</span><span class="status ${cls}">${label}</span>${x.qty > 1 ? `<span class="badge2">×${x.qty}</span>` : ''}</div>
      <div class="muted small">${[x.brand, x.model].filter(Boolean).map(esc).join(' ') ? `${esc([x.brand, x.model].filter(Boolean).join(' '))} · ` : ''}${x.account_name ? `<bdi>${esc(x.account_name)}</bdi>` : 'No account'}${x.lead_contact ? ` · lead <bdi>${esc(x.lead_contact)}</bdi>` : ''}${x.price ? ` · ${money(x.price)}` : ''}${x.serial ? ` · serial ${esc(x.serial)}` : ''}</div>
      ${x.notes ? `<div class="small text-main mt-4" dir="auto">${esc(x.notes)}</div>` : ''}</div>
      <div class="row wrap end"><select class="select w-auto" data-act="sales-dev-state" data-id="${x.id}" aria-label="Status of ${esc(x.name)}">${options(Object.entries(DSTATE).map(([k, v]) => [k, v[0]]), x.status)}</select>
        <button class="btn sm quiet" data-act="sales-dev-edit" data-id="${x.id}">Edit</button>
        <button class="btn sm quiet danger" data-act="sales-del" data-kind="devices" data-id="${x.id}" data-name="${esc(x.name)}" aria-label="Remove ${esc(x.name)}">${icon('trash')}</button></div></div></div>`;
  };
  return `<div class="row between wrap mb-16"><p class="muted small measure">The devices a lead registers for a clinic, with the price quoted and where the deal stands. Installation keeps the device's own record once it is installed.</p>
      <button class="btn primary" data-act="sales-dev-add">${icon('plus')} Add device</button></div>
    <div class="panel list">${d.devices.length ? d.devices.map(row).join('') : empty('No devices yet', 'Register the devices a lead is asking about, against their account.')}</div>`;
}

export async function salesView(dep) {
  const d = await api.get(`/api/sales/crm?department=${dep.id}`); S.sales = d;
  const tabs = [['leads', 'Leads'], ['accounts', 'Accounts'], ['devices', 'Devices']];
  const tab = tabs.some(([k]) => k === S.salesTab) ? S.salesTab : 'leads';
  const nav = `<div class="tabs sub" role="group" aria-label="Sales CRM">${tabs.map(([k, l]) => `<button type="button" class="tab ${tab === k ? 'active' : ''}" data-act="sales-sub" data-sub="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</div>`;
  const t = d.totals;
  const stats = `<div class="stats"><div class="stat"><div class="n">${t.open}</div><div class="l">Open leads</div></div>
    <div class="stat"><div class="n">${money(t.pipeline)}</div><div class="l">Worth in the pipeline</div></div>
    <div class="stat"><div class="n">${t.won}</div><div class="l">Leads won</div></div>
    <div class="stat"><div class="n">${t.accounts}</div><div class="l">Accounts</div></div>
    <div class="stat"><div class="n">${t.devices}</div><div class="l">Devices registered</div></div></div>`;
  return stats + nav + (tab === 'accounts' ? accountsPanel(d) : tab === 'devices' ? devicesPanel(d) : leadsPanel(d));
}

// ---------------------------------------------------------------- the forms
const leadForm = (l = {}) => `<h2>${l.id ? 'Edit lead' : 'Add a lead'}</h2><p class="lead">The person who rang or came in, the clinic it is for, and what it is worth.</p>
  <form data-form="sales-lead"><input type="hidden" name="id" value="${l.id || ''}">
  <label class="field"><span>Lead (the person)</span><input class="input" name="contact" value="${esc(l.contact || '')}" maxlength="200" required></label>
  <div class="two"><label class="field"><span>Phone</span><input class="input" name="phone" value="${esc(l.phone || '')}" maxlength="40" inputmode="tel" dir="ltr"></label>
    <label class="field"><span>Account (clinic)</span><select class="select" name="account_id">${options(((S.sales || {}).accounts || []).map((a) => [a.id, a.name]), l.account_id, 'No account yet')}</select></label></div>
  <div class="two"><label class="field"><span>Where it came from</span><select class="select" name="source">${options(Object.entries(SOURCE), l.source || 'walk_in')}</select></label>
    <label class="field"><span>Stage</span><select class="select" name="stage">${options(Object.entries(STAGE).map(([k, v]) => [k, v[0]]), l.stage || 'new')}</select></label></div>
  <div class="two"><label class="field"><span>Value</span><input class="input" name="value" value="${l.value ? esc(l.value) : ''}" inputmode="decimal" placeholder="0"></label>
    <label class="field"><span>Follow up on</span><input class="input" type="date" name="next_follow_up" value="${l.next_follow_up || ''}"></label></div>
  <div class="two"><label class="field"><span>Owner</span><select class="select" name="owner_id">${options(((S.sales || {}).members || []).map((m) => [m.id, m.name]), l.owner_id, 'Nobody yet')}</select></label><span></span></div>
  <label class="field"><span>Notes</span><textarea class="textarea" name="notes" dir="auto">${esc(l.notes || '')}</textarea></label>
  <div class="form-error" role="alert"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${l.id ? 'Save' : 'Add lead'}</button></div></form>`;
const accountForm = (a = {}) => `<h2>${a.id ? 'Edit account' : 'Add an account'}</h2><p class="lead">The clinic Sales deals with, and the doctor there.</p>
  <form data-form="sales-account"><input type="hidden" name="id" value="${a.id || ''}">
  <label class="field"><span>Clinic name</span><input class="input" name="name" value="${esc(a.name || '')}" maxlength="200" required></label>
  <div class="two"><label class="field"><span>Doctor</span><input class="input" name="doctor" value="${esc(a.doctor || '')}" maxlength="200" dir="auto"></label>
    <label class="field"><span>Area</span><input class="input" name="area" value="${esc(a.area || '')}" maxlength="120"></label></div>
  <div class="two"><label class="field"><span>Phone</span><input class="input" name="phone" value="${esc(a.phone || '')}" maxlength="40" inputmode="tel" dir="ltr"></label>
    <label class="field"><span>Second phone</span><input class="input" name="phone2" value="${esc(a.phone2 || '')}" maxlength="40" inputmode="tel" dir="ltr"></label></div>
  <label class="field"><span>Email</span><input class="input" name="email" value="${esc(a.email || '')}" maxlength="200" inputmode="email" dir="ltr"></label>
  <label class="field"><span>Address</span><input class="input" name="address" value="${esc(a.address || '')}" maxlength="500" dir="auto"></label>
  <label class="field"><span>Notes</span><textarea class="textarea" name="notes" dir="auto">${esc(a.notes || '')}</textarea></label>
  <div class="form-error" role="alert"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${a.id ? 'Save' : 'Add account'}</button></div></form>`;
const deviceForm = (x = {}) => `<h2>${x.id ? 'Edit device' : 'Register a device'}</h2><p class="lead">What the lead is asking for, for which clinic, and the price quoted.</p>
  <form data-form="sales-device"><input type="hidden" name="id" value="${x.id || ''}">
  <label class="field"><span>Device</span><input class="input" name="name" value="${esc(x.name || '')}" maxlength="200" placeholder="e.g. Panoramic X-ray" required></label>
  <div class="two"><label class="field"><span>Brand</span><input class="input" name="brand" value="${esc(x.brand || '')}" maxlength="120"></label>
    <label class="field"><span>Model</span><input class="input" name="model" value="${esc(x.model || '')}" maxlength="120"></label></div>
  <div class="two"><label class="field"><span>Category</span><input class="input" name="category" value="${esc(x.category || '')}" maxlength="80" placeholder="Chair, scanner, X-ray…"></label>
    <label class="field"><span>Serial (if known)</span><input class="input" name="serial" value="${esc(x.serial || '')}" maxlength="120" dir="ltr"></label></div>
  <div class="two"><label class="field"><span>Account (clinic)</span><select class="select" name="account_id">${options(((S.sales || {}).accounts || []).map((a) => [a.id, a.name]), x.account_id, 'No account yet')}</select></label>
    <label class="field"><span>Lead</span><select class="select" name="lead_id">${options(((S.sales || {}).leads || []).map((l) => [l.id, l.contact]), x.lead_id, 'Not for one lead')}</select></label></div>
  <div class="two"><label class="field"><span>Quantity</span><input class="input" name="qty" value="${x.qty || 1}" inputmode="numeric"></label>
    <label class="field"><span>Price quoted</span><input class="input" name="price" value="${x.price ? esc(x.price) : ''}" inputmode="decimal" placeholder="0"></label></div>
  <label class="field"><span>Where it stands</span><select class="select" name="status">${options(Object.entries(DSTATE).map(([k, v]) => [k, v[0]]), x.status || 'registered')}</select></label>
  <label class="field"><span>Notes</span><textarea class="textarea" name="notes" dir="auto">${esc(x.notes || '')}</textarea></label>
  <div class="form-error" role="alert"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${x.id ? 'Save' : 'Register'}</button></div></form>`;

Object.assign(ACT, {
  'sales-sub': (el) => { S.salesTab = el.dataset.sub; reload(); },
  'sales-lead-add': () => modal(leadForm()),
  'sales-lead-edit': (el) => modal(leadForm(find('leads', el.dataset.id) || {})),
  'sales-acc-add': () => modal(accountForm()),
  'sales-acc-edit': (el) => modal(accountForm(find('accounts', el.dataset.id) || {})),
  'sales-dev-add': () => modal(deviceForm()),
  'sales-dev-edit': (el) => modal(deviceForm(find('devices', el.dataset.id) || {})),
  'sales-stage': async (el) => { try { await api.patch(`/api/sales/leads/${el.dataset.id}`, { stage: el.value }); after('Stage updated'); } catch (e) { toast(e.message, 'err'); reload(); } },
  'sales-dev-state': async (el) => { try { await api.patch(`/api/sales/devices/${el.dataset.id}`, { status: el.value }); after('Status updated'); } catch (e) { toast(e.message, 'err'); reload(); } },
  'sales-del': (el) => confirmModal(`Remove ${esc(el.dataset.name)}?`, el.dataset.kind === 'accounts'
    ? 'Its leads and devices stay, without an account.'
    : 'It is removed for the whole department.', 'Remove', async () => {
    try { await api.del(`/api/sales/${el.dataset.kind}/${el.dataset.id}`); after('Removed'); } catch (e) { toast(e.message, 'err'); reload(); }
  }, true),
});
Object.assign(FORM, {
  'sales-lead': async (f, d) => { if (d.id) await api.patch(`/api/sales/leads/${d.id}`, d); else await api.post('/api/sales/leads', d); after(d.id ? 'Lead saved' : 'Lead added'); },
  'sales-account': async (f, d) => { if (d.id) await api.patch(`/api/sales/accounts/${d.id}`, d); else await api.post('/api/sales/accounts', d); after(d.id ? 'Account saved' : 'Account added'); },
  'sales-device': async (f, d) => { if (d.id) await api.patch(`/api/sales/devices/${d.id}`, d); else await api.post('/api/sales/devices', d); after(d.id ? 'Device saved' : 'Device registered'); },
});
