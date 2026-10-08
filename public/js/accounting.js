/* DentFlow accounting: Journal, Chart of accounts, Trial balance, P&L, the project Finance tab, and their Arabic/English labels.
   The language in use is S.accEn (false = Arabic, the default in DentFlow; Finance can switch it with accLang). */
import { S, ACT, FORM, api, $, $$, modal, confirmModal, toast, reload, after, empty, isOversight, modsOf } from './core.js';
import { esc, fmtMoney, accDate, localDate, icon } from './format.js';

export const rtl = (html) => (S.accEn ? `<div class="ar-en">${html}</div>` : `<div dir="rtl" lang="ar" class="ar">${html}</div>`);
export const L = (ar, en) => (S.accEn ? en : ar); // ledger-screen strings added after the AR_EN table
const accById = (id) => ((S.acc && S.acc.accounts) || []).find((a) => a.id === Number(id)) || {};
const accName = (a) => (S.accEn && (a.name_en || a.account_name_en || accById(a.account_id).name_en)) || a.name || a.account_name || ''; // English mode shows name_en where the accountant gave one
export const AR = {
  journal: 'دفتر اليومية', accounts: 'شجرة الحسابات', trial: 'ميزان المراجعة', pnl: 'قائمة الدخل',
  newEntry: 'قيد جديد', addAccount: 'إضافة حساب', ledger: 'كشف الحساب', edit: 'تعديل', deleteW: 'حذف', cancel: 'إلغاء', close: 'إغلاق',
  verifyPost: 'ترحيل واعتماد', returnW: 'إرجاع', voidW: 'إلغاء القيد', addLine: 'إضافة سطر', submit: 'إرسال للمراجعة', saveChanges: 'حفظ التغييرات', save: 'حفظ',
  date: 'التاريخ', desc: 'البيان', account: 'الحساب', costCenter: 'مركز التكلفة', debit: 'مدين', credit: 'دائن', balance: 'الرصيد',
  awaiting: 'في انتظار المراجعة', posted: 'مرحّل', voidStatus: 'ملغي', wholeCompany: 'الشركة بالكامل', from: 'من', to: 'إلى',
  totalDetail: 'الإجمالي (الحسابات التفصيلية)', balanced: 'متوازن', outOfBalance: 'غير متوازن', revenue: 'الإيرادات', expenses: 'المصروفات وتكلفة المبيعات',
  net: 'صافي', netProfit: 'صافي الربح', netLoss: 'صافي الخسارة', noCC: '— بدون مركز تكلفة —', verifiedBy: 'تم الترحيل بواسطة', by: 'بواسطة',
  awaitingSection: 'في انتظار المراجعة', postedSection: 'القيود المرحّلة', noEntries: 'لا توجد قيود بعد', noEntriesSub: 'كل دفعة أو فاتورة أو تكلفة تبدأ كقيد هنا. يعتمدها المسؤول قبل أن تُحتسب.',
  seededNote: 'شجرة الحسابات كما وردت من المحاسب. لا يمكن الترحيل إلا على الحسابات التفصيلية.', number: 'الرقم', nature: 'الطبيعة',
  entryTitle: (e) => e ? `تعديل القيد رقم ${e.entry_no}` : 'قيد يومية جديد', entryLead: 'المدين يجب أن يساوي الدائن. الحسابات المرتبطة بقطاع أو مشروع تحتاج مركز تكلفة. يعتمد القيد مسؤول قبل احتسابه.',
  offBy: (n) => `غير متوازن بمقدار ${n}`, nothingRange: 'لا توجد حركة في هذا المدى.', nothingBooked: 'لم يُسجَّل شيء على هذا المشروع بعد', nothingBookedSub: 'أي قيد يومية يحدد هذا المشروع كمركز تكلفة يظهر هنا.',
  revenueBooked: 'الإيرادات المسجلة', costsBooked: 'التكاليف المسجلة', netProject: 'صافي هذا المشروع', entriesTitle: 'القيود', costCenterNote: (id) => `هذا المشروع هو مركز التكلفة رقم ${id}. لا يُحتسب إلا القيود المرحّلة.`,
  ledgerLead: 'الحركة المرحّلة، من الأقدم إلى الأحدث.', entryCol: 'القيد', running: 'الرصيد الجاري', noMovements: 'لا توجد حركة.',
  addAcctLead: 'الرقم يحدد موضعه: رقم واحد = رئيسي، رقمان أو ثلاثة = فرعي، أربعة فأكثر = تفصيلي (قابل للترحيل).', numberLbl: 'الرقم', natureLbl: 'الطبيعة', sameAsGroup: 'نفس طبيعة المجموعة',
  nameAr: 'الاسم (عربي)', nameEn: 'الاسم (إنجليزي، اختياري)', ccRule: 'ربط مركز التكلفة', ccNone: 'بدون', ccDevices: 'قطاع الأجهزة الطبية', ccProject: 'لكل مشروع', ccAny: 'قطاع أو مشروع', add: 'إضافة',
  returnTitle: 'إرجاع هذا القيد', whatChange: 'ما الذي يحتاج إلى تعديل؟', voidTitle: 'إلغاء قيد مرحّل', voidLead: 'يبقى في السجل بحالة ملغي ولا يُحتسب في التقارير.', reason: 'السبب',
  postConfirmTitle: 'ترحيل واعتماد هذا القيد؟', postConfirmLead: 'بعد الترحيل يُحتسب في كل التقارير ولا يمكن إلا إلغاؤه، لا تعديله.',
  deleteDraftTitle: 'حذف هذا القيد؟', deleteDraftLead: 'لم يُرحَّل، فلا شيء آخر يتأثر.',
};
// English labels for the ledger screens (journal, chart of accounts, trial balance, P&L). Arabic stays the default in DentFlow itself.
const AR_SAVED = { ...AR };
export const AR_EN = { journal: 'Journal', accounts: 'Chart of accounts', trial: 'Trial balance', pnl: 'Profit & loss', newEntry: 'New entry', addAccount: 'Add account', ledger: 'Ledger', edit: 'Edit', deleteW: 'Delete', cancel: 'Cancel', close: 'Close',
  verifyPost: 'Verify & post', returnW: 'Return', voidW: 'Void', addLine: 'Add line', submit: 'Submit for verification', saveChanges: 'Save changes', save: 'Save', date: 'Date', desc: 'Description', account: 'Account', costCenter: 'Cost center',
  debit: 'Debit', credit: 'Credit', balance: 'Balance', awaiting: 'Awaiting verification', posted: 'Posted', voidStatus: 'Void', wholeCompany: 'Whole company', from: 'From', to: 'To', totalDetail: 'Total (detail accounts)', balanced: 'Balanced', outOfBalance: 'OUT OF BALANCE',
  revenue: 'Revenue', expenses: 'Expenses & cost of sales', net: 'Net', netProfit: 'Net profit', netLoss: 'Net loss', noCC: '— no cost center —', verifiedBy: 'verified by', by: 'by', awaitingSection: 'Awaiting verification', postedSection: 'Posted entries',
  noEntries: 'No entries yet', noEntriesSub: 'Every deposit, invoice, cost and payment starts as a journal entry here. A lead verifies it before it counts.', seededNote: 'The accountant\u2019s chart of accounts. Entries can only be posted to detail accounts.', number: 'No.', nature: 'Nature',
  entryTitle: (e) => (e ? `Edit entry #${e.entry_no}` : 'New journal entry'), entryLead: 'Debits must equal credits. Accounts marked for a sector or project need a cost center. A lead verifies before it counts.', offBy: (n) => `Off by ${n}`,
  nothingRange: 'Nothing posted in this range.', nothingBooked: 'Nothing booked to this project yet', nothingBookedSub: 'Journal entries that name this project as their cost center appear here.', revenueBooked: 'Revenue booked', costsBooked: 'Costs booked',
  netProject: 'Net for this project', entriesTitle: 'Entries', costCenterNote: (id) => `This project is cost center #${id}. Only posted (verified) entries count.`, ledgerLead: 'Posted movements, oldest first.', entryCol: 'Entry', running: 'Running', noMovements: 'No movements.',
  addAcctLead: 'The number decides where it sits: 1 digit = main, 2–3 = sub, 4+ = detail (postable).', numberLbl: 'Number', natureLbl: 'Nature', sameAsGroup: 'Same as its group', nameAr: 'Name (Arabic)', nameEn: 'Name (English, optional)', ccRule: 'Cost center rule',
  ccNone: 'None', ccDevices: 'Medical Devices sector', ccProject: 'Per project', ccAny: 'Sector or project', add: 'Add', returnTitle: 'Return this entry', whatChange: 'What needs to change?', voidTitle: 'Void this posted entry',
  voidLead: 'It stays in the record marked void and stops counting in reports.', reason: 'Reason', postConfirmTitle: 'Verify and post this entry?', postConfirmLead: 'Once posted it counts in every report and can only be voided, not edited.',
  deleteDraftTitle: 'Delete this draft?', deleteDraftLead: 'It was never posted, so nothing else changes.', memoPh: 'e.g. Deposit — Nile Dental Center contract', numPh: 'e.g. 5215' };
const AR_MEMO = { memoPh: 'مثال: دفعة مقدمة — عقد Nile Dental Center', numPh: 'مثال: 5215' };
// accLang('ar' | 'en'): the labels of every accounting screen follow it, and S.accEn records it (api.req reads it to pick the message language).
export function accLang(lang) { Object.assign(AR, lang === 'en' ? AR_EN : { ...AR_SAVED, ...AR_MEMO }); S.accEn = lang === 'en'; }
accLang('ar');

export const canAccPost = () => isOversight() || (S.me.role === 'lead' && modsOf(S.me.department_id).includes('accounting'));

function entryRow(e) {
  const st = { draft: [AR.awaiting, 'open'], posted: [AR.posted, 'verified'], void: [AR.voidStatus, 'declined'] }[e.status];
  const mine = e.created_by === S.me.id;
  return `<div class="item"><div class="row between wrap"><div class="grow"><div class="row wrap"><span class="muted small">#${e.entry_no}</span><span class="ttl">${esc(e.memo) || AR.newEntry}</span><span class="status ${st[1]}">${st[0]}</span></div>
    <div class="muted small">${accDate(e.date)} · ${fmtMoney(e.total)} · ${esc(e.created_by_name)}${e.posted_by_name ? ` · ${AR.verifiedBy} ${esc(e.posted_by_name)}` : ''}${e.return_note ? ` · <span class="red">${esc(e.return_note)}</span>` : ''}</div>
    <table class="tbl lines"><tbody>${e.lines.map((l) => `<tr><td>${esc(l.number)} · ${esc(accName(l))}${l.cost_center_name ? `<span class="muted"> — ${esc(l.cost_center_name)}</span>` : ''}${l.memo ? `<div class="tiny muted">${esc(l.memo)}</div>` : ''}</td><td class="right num">${l.debit ? fmtMoney(l.debit) : ''}</td><td class="right num">${l.credit ? fmtMoney(l.credit) : ''}</td></tr>`).join('')}</tbody></table></div>
    <div class="row">${e.status === 'draft' && canAccPost() && !mine && e.edited_by !== S.me.id ? `<button class="btn sm primary" data-act="entry-post" data-id="${e.id}">${AR.verifyPost}</button>` : ''}${e.status === 'draft' && canAccPost() && !mine ? `<button class="btn sm" data-act="entry-return" data-id="${e.id}">${AR.returnW}</button>` : ''}
      ${e.status === 'draft' && (mine || canAccPost()) ? `<button class="btn sm ghost" data-act="entry-edit" data-id="${e.id}">${AR.edit}</button><button class="btn sm ghost danger" data-act="entry-delete" data-id="${e.id}">${AR.deleteW}</button>` : ''}
      ${e.status === 'posted' && canAccPost() ? `<button class="btn sm ghost danger" data-act="entry-void" data-id="${e.id}">${AR.voidW}</button>` : ''}</div></div></div>`;
}
export async function accountingView(dep, sub) {
  const subs = [['journal', AR.journal], ['accounts', AR.accounts], ['trial', AR.trial], ['pnl', AR.pnl]];
  const nav = `<div class="row wrap acc-nav" style="margin-bottom:16px">${subs.map(([k, l]) => `<button class="btn sm ${sub === k ? 'primary' : ''}" data-act="acc-sub" data-sub="${k}">${l}</button>`).join('')}</div>`;
  if (sub === 'journal') {
    if (S.accEn && !S.acc) try { S.acc = await api.get('/api/acc/accounts'); } catch { /* names fall back to Arabic */ }
    const d = await api.get('/api/acc/entries'); const drafts = d.entries.filter((e) => e.status === 'draft'), rest = d.entries.filter((e) => e.status !== 'draft');
    return rtl(nav + `${drafts.length ? `<div class="section-title"><h2>${AR.awaitingSection}</h2><span class="muted">${drafts.length}</span></div><div class="panel list" style="margin-bottom:22px">${drafts.map(entryRow).join('')}</div>` : ''}
      <div class="section-title"><h2>${AR.postedSection}</h2><span class="muted">${rest.length}</span></div><div class="panel list">${rest.length ? rest.map(entryRow).join('') : empty(AR.noEntries, AR.noEntriesSub)}</div>`);
  }
  const A = await api.get('/api/acc/accounts'); S.acc = A;
  if (sub === 'accounts') {
    const CC = { none: '', devices: AR.ccDevices, project: AR.ccProject, any: AR.ccAny };
    return rtl(nav + `<div class="row between" style="margin-bottom:12px"><p class="muted small">${AR.seededNote}</p>${canAccPost() ? `<button class="btn sm" data-act="new-account">${AR.addAccount}</button>` : ''}</div>
      <div class="panel" style="overflow-x:auto"><table class="tbl"><thead><tr><th>${AR.number}</th><th>${AR.account}</th><th>${AR.nature}</th><th>${AR.costCenter}</th><th></th></tr></thead><tbody>${A.accounts.map((a) => `<tr class="lvl-${esc(a.level)} ${a.active ? '' : 'inactive'}"><td>${esc(a.number)}</td><td style="padding-inline-start:${a.level === 'main' ? 12 : a.level === 'sub' ? 28 : 46}px">${S.accEn && a.name_en ? `${esc(a.name_en)}<div class="tiny muted" dir="rtl" lang="ar">${esc(a.name)}</div>` : `${esc(a.name)}${a.name_en ? `<div class="tiny muted">${esc(a.name_en)}</div>` : ''}`}</td><td class="muted">${a.nature === 'debit' ? AR.debit : a.nature === 'credit' ? AR.credit : AR.debit + ' / ' + AR.credit}</td><td class="muted small">${CC[a.cc_type]}</td><td class="right">${a.level === 'detail' ? `<button class="btn sm ghost" data-act="acc-ledger" data-id="${a.id}">${AR.ledger}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`);
  }
  const ccSel = `<select class="select" data-acc-cc style="min-width:260px"><option value="">${AR.wholeCompany}</option>${A.cost_centers.map((c) => `<option value="${c.id}" ${String(S.accCC || '') === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`;
  const range = `<input class="input" type="date" data-acc-from value="${S.accFrom || ''}" style="width:auto"><input class="input" type="date" data-acc-to value="${S.accTo || ''}" style="width:auto">`;
  const qs = `?cost_center=${S.accCC || ''}&from=${S.accFrom || ''}&to=${S.accTo || ''}`;
  if (sub === 'trial') {
    const t = await api.get('/api/acc/reports/trial-balance' + qs);
    // one cost center is only part of each entry (VAT, bank and cash lines carry none), so a filtered view never has to balance
    const ok = Math.abs(t.totals.debit - t.totals.credit) < 0.005, ccNote = S.accCC ? `<p class="note-box">${L('عرض مركز تكلفة واحد: السطور التي ليس لها مركز تكلفة (ضريبة القيمة المضافة، البنوك، الخزينة) مستبعدة، لذلك لا يلزم أن يتساوى المدين والدائن هنا.', 'Showing one cost center: lines without a cost center (VAT, bank, cash) are left out, so debits and credits are not expected to match here.')}</p>` : '';
    return rtl(nav + `<div class="filters">${ccSel}${range}</div>${ccNote}<div class="panel" style="overflow-x:auto"><table class="tbl"><thead><tr><th>${AR.number}</th><th>${AR.account}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th><th class="right">${AR.balance}</th></tr></thead><tbody>
      ${t.rows.filter((r) => r.debit || r.credit).map((r) => `<tr class="lvl-${esc(r.level)}"><td>${esc(r.number)}</td><td style="padding-inline-start:${r.level === 'main' ? 12 : r.level === 'sub' ? 28 : 46}px">${esc(accName(r))}</td><td class="right num">${fmtMoney(r.debit)}</td><td class="right num">${fmtMoney(r.credit)}</td><td class="right"><span class="num">${fmtMoney(Math.abs(r.balance))}</span> ${r.balance ? (r.balance > 0 ? AR.debit : AR.credit) : ''}</td></tr>`).join('') || `<tr><td colspan="5" class="muted">${AR.nothingRange}</td></tr>`}
      </tbody><tfoot><tr class="total"><td></td><td>${AR.totalDetail}</td><td class="right num">${fmtMoney(t.totals.debit)}</td><td class="right num">${fmtMoney(t.totals.credit)}</td><td class="right ${S.accCC ? 'muted' : ok ? 'positive' : 'red'}">${S.accCC ? '—' : ok ? AR.balanced : AR.outOfBalance}</td></tr></tfoot></table></div>`);
  }
  if (sub === 'pnl') {
    const r = await api.get('/api/acc/reports/pnl' + qs);
    const block = (title, rows) => `<div class="panel" style="margin-bottom:16px"><div class="panel-head"><h3>${title}</h3></div><table class="tbl"><tbody>${rows.filter((x) => x.amount).map((x) => `<tr><td>${esc(x.number)} · ${esc(accName(x))}</td><td class="right num">${fmtMoney(x.amount)}</td></tr>`).join('') || `<tr><td class="muted">${AR.nothingRange}</td><td></td></tr>`}</tbody></table></div>`;
    return rtl(nav + `<div class="filters">${ccSel}${range}</div><div class="stats"><div class="stat"><div class="n num">${fmtMoney(r.totals.revenue)}</div><div class="l">${AR.revenue}</div></div><div class="stat"><div class="n num">${fmtMoney(r.totals.expenses)}</div><div class="l">${AR.expenses}</div></div><div class="stat"><div class="n num ${r.totals.net < 0 ? 'red' : 'positive'}">${fmtMoney(r.totals.net)}</div><div class="l">${r.totals.net < 0 ? AR.netLoss : AR.netProfit}</div></div></div>${block(AR.revenue, r.revenue)}${block(AR.expenses, r.expenses)}`);
  }
  return rtl(nav);
}
// the Finance tab of a project drawer
export async function loadFinance(pid) {
  const el = $('#fin-tab'); if (!el) return;
  try { const f = await api.get(`/api/projects/${pid}/finance`);
    el.innerHTML = rtl(`<div class="kv"><div><div class="n num">${fmtMoney(f.revenue)}</div><div class="l">${AR.revenueBooked}</div></div><div><div class="n num">${fmtMoney(f.costs)}</div><div class="l">${AR.costsBooked}</div></div><div><div class="n num ${f.net < 0 ? 'red' : 'positive'}">${fmtMoney(f.net)}</div><div class="l">${AR.netProject}</div></div></div>
      <p class="muted small" style="margin-bottom:14px">${AR.costCenterNote(f.cost_center_id)}</p>
      ${f.rows.length ? `<div class="panel" style="overflow-x:auto"><table class="tbl"><thead><tr><th>${AR.account}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th></tr></thead><tbody>${f.rows.map((r) => `<tr><td>${esc(r.number)} · ${esc(accName(r))}</td><td class="right num">${r.debit ? fmtMoney(r.debit) : ''}</td><td class="right num">${r.credit ? fmtMoney(r.credit) : ''}</td></tr>`).join('')}</tbody></table></div>` : `<div class="panel">${empty(AR.nothingBooked, AR.nothingBookedSub)}</div>`}
      ${f.entries.length ? `<div class="section-title" style="margin-top:22px"><h2>${AR.entriesTitle}</h2></div><div class="panel list">${f.entries.map(entryRow).join('')}</div>` : ''}`);
  } catch (e) { el.innerHTML = empty('Could not load', esc(e.message)); }
}
function entryForm(e) {
  const A = S.acc; const opts = A.accounts.filter((a) => a.level === 'detail' && a.active).map((a) => `<option value="${a.id}" data-cc="${esc(a.cc_type)}">${esc(a.number)} · ${esc(accName(a))}</option>`).join('');
  const line = (l = {}) => `<tr class="jl"><td><select class="select" name="account" aria-label="${AR.account}">${'<option value="">' + AR.account + '…</option>' + opts}</select></td><td><select class="select" name="cc" aria-label="${AR.costCenter}">${ccOptions('')}</select></td><td><input class="input" name="lmemo" value="${esc(l.memo || '')}" maxlength="200" placeholder="${L('اختياري', 'optional')}" aria-label="${L('بيان السطر', 'Line note')}"></td><td><input class="input num" name="debit" type="number" step="0.01" min="0" value="${l.debit || ''}" placeholder="0.00" aria-label="${AR.debit}"></td><td><input class="input num" name="credit" type="number" step="0.01" min="0" value="${l.credit || ''}" placeholder="0.00" aria-label="${AR.credit}"></td><td><button type="button" class="btn sm ghost danger" data-act="jl-del" aria-label="${L('حذف السطر', 'Remove line')}">${icon('x')}</button></td></tr>`;
  const lines = (e ? e.lines : [{}, {}]).map(line).join('');
  return rtl(`<h2>${AR.entryTitle(e)}</h2><p class="lead">${AR.entryLead}</p>
    <form data-form="entry" data-id="${e ? e.id : ''}"><div class="two"><label class="field"><span>${AR.date}</span><input class="input" name="date" type="date" value="${e ? esc(e.date) : localDate()}" required></label><label class="field"><span>${AR.desc}</span><input class="input" name="memo" value="${e ? esc(e.memo) : ''}" placeholder="${AR.memoPh || ''}" required></label></div>
    <div class="jwrap"><table class="tbl jtable"><thead><tr><th>${AR.account}</th><th>${AR.costCenter}</th><th>${L('بيان السطر', 'Line note')}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th><th></th></tr></thead><tbody>${lines}</tbody><tfoot><tr><td colspan="3"><button type="button" class="btn sm" data-act="jl-add">${AR.addLine}</button></td><td class="right num" id="jl-dr">0.00</td><td class="right num" id="jl-cr">0.00</td><td id="jl-ok"></td></tr></tfoot></table></div>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">${AR.cancel}</button><button class="btn primary" type="submit">${e ? AR.saveChanges : AR.submit}</button></div></form>`);
}
// cost-center choices follow the account's rule: devices → the Medical Devices sector, project → projects, any → both, none → no cost center
const CC_KINDS = { devices: ['sector'], project: ['project'], any: ['sector', 'project'], none: [] };
const ccOptions = (type, sel) => { const kinds = type ? CC_KINDS[type] || [] : ['sector', 'project']; const list = S.acc.cost_centers.filter((c) => kinds.includes(c.kind));
  return (type === 'devices' ? '' : type === 'project' ? `<option value="">${L('— اختر مشروعاً —', '— choose a project —')}</option>` : `<option value="">${AR.noCC}</option>`) + list.map((c) => `<option value="${c.id}" ${String(sel) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join(''); };
function jlCC(row, keep) { const a = row.querySelector('[name=account]'), cc = row.querySelector('[name=cc]'); const type = a.value ? a.selectedOptions[0].dataset.cc : ''; const cur = keep ?? cc.value;
  cc.innerHTML = type === 'none' ? `<option value="">${AR.noCC}</option>` : ccOptions(type, cur); cc.disabled = type === 'none'; }
function jlRefresh() { const f = $('form[data-form=entry]'); if (!f) return; let dr = 0, cr = 0; $$('.jl', f).forEach((r) => { dr += Number(r.querySelector('[name=debit]').value) || 0; cr += Number(r.querySelector('[name=credit]').value) || 0; });
  $('#jl-dr').textContent = fmtMoney(dr); $('#jl-cr').textContent = fmtMoney(cr); const ok = $('#jl-ok'); ok.textContent = dr && Math.abs(dr - cr) < 0.005 ? AR.balanced : dr || cr ? AR.offBy(fmtMoney(Math.abs(dr - cr))) : ''; ok.className = dr && Math.abs(dr - cr) < 0.005 ? 'positive small' : 'red small'; }
function jlFill(form, e) { $$('.jl', form).forEach((r, i) => { const l = e.lines[i]; if (!l) return; r.querySelector('[name=account]').value = l.account_id; jlCC(r, l.cost_center_id || ''); }); jlRefresh(); }

Object.assign(ACT, {
  'acc-sub': (el) => { S.accSub = el.dataset.sub; reload(); },
  'new-entry': async () => { if (!S.acc) S.acc = await api.get('/api/acc/accounts'); modal(entryForm(null), true); $('#modal-root .modal').classList.add('acc'); jlRefresh(); },
  'new-account': () => modal(rtl(`<h2>${AR.addAccount}</h2><p class="lead">${AR.addAcctLead}</p><form data-form="add-account"><div class="two"><label class="field"><span>${AR.numberLbl}</span><input class="input" name="number" placeholder="${AR.numPh || ''}" required></label><label class="field"><span>${AR.natureLbl}</span><select class="select" name="nature"><option value="">${AR.sameAsGroup}</option><option value="debit">${AR.debit}</option><option value="credit">${AR.credit}</option><option value="both">${AR.debit} / ${AR.credit}</option></select></label></div><label class="field"><span>${AR.nameAr}</span><input class="input" name="name" required></label><label class="field"><span>${AR.nameEn}</span><input class="input" name="name_en"></label><label class="field"><span>${AR.ccRule}</span><select class="select" name="cc_type"><option value="none">${AR.ccNone}</option><option value="devices">${AR.ccDevices}</option><option value="project">${AR.ccProject}</option><option value="any">${AR.ccAny}</option></select></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">${AR.cancel}</button><button class="btn primary" type="submit">${AR.add}</button></div></form>`)),
  'acc-ledger-ar': async (el) => { const d = await api.get(`/api/acc/accounts/${el.dataset.id}/ledger`); modal(rtl(`<h2>${esc(d.account.number)} · ${esc(accName(d.account))}</h2><p class="lead">${AR.ledgerLead}</p><div class="panel" style="overflow-x:auto;max-height:60vh;overflow-y:auto"><table class="tbl"><thead><tr><th>${AR.date}</th><th>${AR.entryCol}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th><th class="right">${AR.running}</th></tr></thead><tbody>${d.rows.map((r) => `<tr><td>${accDate(r.date)}</td><td>#${r.entry_no} ${esc(r.entry_memo)}${r.cost_center_name ? `<div class="tiny muted">${esc(r.cost_center_name)}</div>` : ''}</td><td class="right num">${r.debit ? fmtMoney(r.debit) : ''}</td><td class="right num">${r.credit ? fmtMoney(r.credit) : ''}</td><td class="right num">${fmtMoney(r.running)}</td></tr>`).join('') || `<tr><td colspan="5" class="muted">${AR.noMovements}</td></tr>`}</tbody></table></div><div class="form-actions"><button class="btn" data-act="modal-close">${AR.close}</button></div>`), true); },
  'entry-return-ar': (el) => modal(rtl(`<h2>${AR.returnTitle}</h2><form data-form="entry-return"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>${AR.whatChange}</span><textarea class="textarea" name="note" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">${AR.cancel}</button><button class="btn primary" type="submit">${AR.returnW}</button></div></form>`)),
  'entry-void-ar': (el) => modal(rtl(`<h2>${AR.voidTitle}</h2><p class="lead">${AR.voidLead}</p><form data-form="entry-void"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>${AR.reason}</span><textarea class="textarea" name="note" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">${AR.cancel}</button><button class="btn danger" type="submit">${AR.voidW}</button></div></form>`)),
  'entry-edit': async (el) => { if (!S.acc) S.acc = await api.get('/api/acc/accounts'); const { entries } = await api.get('/api/acc/entries?status=draft'); const e = entries.find((x) => x.id === Number(el.dataset.id)); if (!e) return toast(L('القيد غير موجود', 'Entry not found'), 'err'); modal(entryForm(e), true); $('#modal-root .modal').classList.add('acc'); jlFill($('form[data-form=entry]'), e); },
  'jl-add': (el) => { const tb = el.closest('table').querySelector('tbody'); const row = tb.lastElementChild.cloneNode(true); row.querySelectorAll('input').forEach((i) => (i.value = '')); row.querySelector('[name=account]').value = ''; jlCC(row, ''); tb.appendChild(row); row.querySelector('[name=account]').focus(); },
  'jl-del': (el) => { const tb = el.closest('tbody'); if (tb.children.length > 2) el.closest('tr').remove(); jlRefresh(); },
  'entry-post': (el) => confirmModal(AR.postConfirmTitle, AR.postConfirmLead, AR.verifyPost, async () => { await api.post(`/api/acc/entries/${el.dataset.id}/post`); toast(L('تم ترحيل القيد', 'Entry posted')); reload(); }, false, { cancel: AR.cancel, wrap: rtl }),
  'entry-return': (el) => ACT['entry-return-ar'](el),
  'entry-void': (el) => ACT['entry-void-ar'](el),
  'entry-delete': (el) => confirmModal(AR.deleteDraftTitle, AR.deleteDraftLead, AR.deleteW, async () => { await api.del(`/api/acc/entries/${el.dataset.id}`); toast(L('تم حذف المسودة', 'Draft deleted')); reload(); }, true, { cancel: AR.cancel, wrap: rtl }),
  'acc-ledger': async (el) => ACT['acc-ledger-ar'](el),
});
Object.assign(FORM, {
  entry: async (f, d) => { const lines = $$('.jl', f).map((r) => ({ account_id: r.querySelector('[name=account]').value, cost_center_id: r.querySelector('[name=cc]').value, memo: r.querySelector('[name=lmemo]').value.trim(), debit: r.querySelector('[name=debit]').value, credit: r.querySelector('[name=credit]').value }));
    const body = { date: d.date, memo: d.memo, lines }; const id = f.dataset.id;
    if (id) await api.patch(`/api/acc/entries/${id}`, body); else await api.post('/api/acc/entries', body);
    after(id ? L('تم تحديث القيد', 'Entry updated') : L('تم إرسال القيد للمراجعة', 'Entry submitted for verification')); },
  'entry-return': async (f, d) => { await api.post(`/api/acc/entries/${d.id}/return`, { note: d.note }); after(L('تم إرجاع القيد', 'Entry returned')); },
  'entry-void': async (f, d) => { await api.post(`/api/acc/entries/${d.id}/void`, { note: d.note }); after(L('تم إلغاء القيد', 'Entry voided')); },
  'add-account': async (f, d) => { await api.post('/api/acc/accounts', d); S.acc = null; after(L('تمت إضافة الحساب', 'Account added')); },
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.matches('form[data-form=entry] select[name=account]')) jlCC(t.closest('.jl'));
  if (t.matches('[data-acc-cc]')) { S.accCC = t.value; reload(); }
  if (t.matches('[data-acc-from]')) { S.accFrom = t.value; reload(); }
  if (t.matches('[data-acc-to]')) { S.accTo = t.value; reload(); }
});
document.addEventListener('input', (ev) => { if (ev.target.closest('form[data-form=entry]')) jlRefresh(); });
