/* DentFlow accounting: Journal, Chart of accounts, Trial balance, P&L, the project Finance tab, and their Arabic/English labels.
   The language in use is S.accEn (false = Arabic, the default in DentFlow; Finance can switch it with accLang). */
import { S, ACT, FORM, api, $, $$, modal, confirmModal, toast, reload, after, empty, isOversight, modsOf } from './core.js';
import { esc, fmtMoney, accDate, localDate, icon, pickLang } from './format.js';

export const rtl = (html) => (S.accEn ? `<div class="ar-en">${html}</div>` : `<div dir="rtl" lang="ar" class="ar">${html}</div>`);
export const L = (ar, en) => (S.accEn ? en : ar); // ledger-screen strings added after the AR_EN table
const accById = (id) => ((S.acc && S.acc.accounts) || []).find((a) => a.id === Number(id)) || {};
const accName = (a) => (S.accEn && (a.name_en || a.account_name_en || accById(a.account_id).name_en)) || a.name || a.account_name || ''; // English mode shows name_en where the accountant gave one
// Text people typed (account, project, person and company names, memos) is shown as it was written. On an Arabic screen it may hold
// Latin words, so it is marked .latin-ok: everything else on an Arabic accounting screen is Arabic (spec §7.5).
export const typed = (html, tag = 'span') => `<${tag} class="latin-ok" dir="auto">${html}</${tag}>`;
// A cost center's name for the screen. The sector is named in both languages ("قطاع الأجهزة الطبية — Medical Devices"): it shows the part for
// the screen's language. A project's cost center is the project's own name and is shown whole. list: the cost centers the page has loaded.
// Before the cost centers are loaded, the sector is still known by the name DentFlow gives it at start-up (server.js), so it never shows both languages.
const SECTOR_SEED = 'قطاع الأجهزة الطبية — Medical Devices';
const isSector = (name, list) => (list && list.length ? list.some((c) => c.kind === 'sector' && c.name === name) : name === SECTOR_SEED);
export const ccText = (name, list = S.acc && S.acc.cost_centers) => (isSector(name, list) ? pickLang(name, !S.accEn) : name || '');
// the same as html for a line or a ledger row: the sector's name in the screen's language as plain text; a project's own name as typed data
export const ccHtml = (name, list = S.acc && S.acc.cost_centers) => (isSector(name, list) ? esc(ccText(name, list)) : typed(esc(name || '')));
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
const AR_MEMO = { memoPh: 'مثال: دفعة مقدمة — عقد عيادة النيل لطب الأسنان', numPh: 'مثال: 5215' };
// accLang('ar' | 'en'): the labels of every accounting screen follow it, and S.accEn records it (api.req reads it to pick the message language).
export function accLang(lang) { Object.assign(AR, lang === 'en' ? AR_EN : { ...AR_SAVED, ...AR_MEMO }); S.accEn = lang === 'en'; }
accLang('ar');

export const canAccPost = () => isOversight() || (S.me.role === 'lead' && modsOf(S.me.department_id).includes('accounting'));

function entryRow(e) {
  const st = { draft: [AR.awaiting, 'submitted'], posted: [AR.posted, 'verified'], void: [AR.voidStatus, 'declined'] }[e.status];
  const mine = e.created_by === S.me.id;
  return `<div class="item" data-entity="entry:${Number(e.id)}"><div class="row between wrap"><div class="grow"><div class="row wrap"><span class="muted small">#${e.entry_no}</span>${e.memo ? `<span class="ttl latin-ok" dir="auto">${esc(e.memo)}</span>` : `<span class="ttl">${AR.newEntry}</span>`}<span class="status ${st[1]}">${st[0]}</span></div>
    <div class="muted small">${accDate(e.date)} · <span class="num">${fmtMoney(e.total)}</span> · ${typed(esc(e.created_by_name), 'bdi')}${e.posted_by_name ? ` · ${AR.verifiedBy} ${typed(esc(e.posted_by_name), 'bdi')}` : ''}${e.return_note ? ` · <span class="red latin-ok" dir="auto">${esc(e.return_note)}</span>` : ''}</div>
    <div class="tbl-wrap"><table class="tbl lines"><tbody>${e.lines.map((l) => `<tr><td>${esc(l.number)} · ${typed(esc(accName(l)))}${l.cost_center_name ? `<span class="muted"> — ${ccHtml(l.cost_center_name)}</span>` : ''}${l.memo ? `<div class="tiny muted latin-ok" dir="auto">${esc(l.memo)}</div>` : ''}</td><td class="right num">${l.debit ? fmtMoney(l.debit) : ''}</td><td class="right num">${l.credit ? fmtMoney(l.credit) : ''}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="row">${e.status === 'draft' && canAccPost() && !mine && e.edited_by !== S.me.id ? `<button class="btn sm" data-act="entry-post" data-id="${e.id}">${AR.verifyPost}</button>` : ''}${e.status === 'draft' && canAccPost() && !mine ? `<button class="btn sm" data-act="entry-return" data-id="${e.id}">${AR.returnW}</button>` : ''}
      ${e.status === 'draft' && (mine || canAccPost()) ? `<button class="btn sm quiet" data-act="entry-edit" data-id="${e.id}">${AR.edit}</button><button class="btn sm quiet danger" data-act="entry-delete" data-id="${e.id}">${AR.deleteW}</button>` : ''}
      ${e.status === 'posted' && canAccPost() && !e.source_type.startsWith('inventory_') ? `<button class="btn sm quiet danger" data-act="entry-void" data-id="${e.id}">${AR.voidW}</button>` : ''}</div></div></div>`;
}
export async function accountingView(dep, sub) {
  const subs = [['journal', AR.journal], ['accounts', AR.accounts], ['trial', AR.trial], ['pnl', AR.pnl]];
  const nav = `<div class="tabs sub acc-nav" role="group" aria-label="${L('أقسام المحاسبة', 'Accounting')}">${subs.map(([k, l]) => `<button type="button" class="tab ${sub === k ? 'active' : ''}" data-act="acc-sub" data-sub="${k}"${sub === k ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${l}</button>`).join('')}</div>`;
  if (sub === 'journal') {
    if (!S.acc) try { S.acc = await api.get('/api/acc/accounts'); } catch { /* names fall back to Arabic, the sector to its full two-language name */ }
    const d = await api.get('/api/acc/entries'); const drafts = d.entries.filter((e) => e.status === 'draft'), rest = d.entries.filter((e) => e.status !== 'draft');
    return rtl(nav + `${drafts.length ? `<div class="section-title"><h2>${AR.awaitingSection}</h2><span class="muted">${drafts.length}</span></div><div class="panel list mb-24" data-opens>${drafts.map(entryRow).join('')}</div>` : ''}
      <div class="section-title"><h2>${AR.postedSection}</h2><span class="muted">${rest.length}</span></div><div class="panel list">${rest.length ? rest.map(entryRow).join('') : empty(AR.noEntries, AR.noEntriesSub)}</div>`);
  }
  const A = await api.get('/api/acc/accounts'); S.acc = A;
  if (sub === 'accounts') {
    const CC = { none: '', devices: AR.ccDevices, project: AR.ccProject, any: AR.ccAny };
    return rtl(nav + `<div class="row between mb-12"><p class="muted small">${AR.seededNote}</p>${canAccPost() ? `<button class="btn sm" data-act="new-account">${AR.addAccount}</button>` : ''}</div>
      <div class="panel tbl-wrap"><table class="tbl"><thead><tr><th>${AR.number}</th><th>${AR.account}</th><th>${AR.nature}</th><th>${AR.costCenter}</th><th></th></tr></thead><tbody>${A.accounts.map((a) => `<tr class="lvl-${esc(a.level)} ${a.active ? '' : 'inactive'}"><td>${esc(a.number)}</td><td class="indent">${S.accEn && a.name_en ? `${typed(esc(a.name_en))}<div class="tiny muted" dir="rtl" lang="ar">${esc(a.name)}</div>` : `${typed(esc(a.name))}${a.name_en ? `<div class="tiny muted">${typed(esc(a.name_en))}</div>` : ''}`}</td><td class="muted">${a.nature === 'debit' ? AR.debit : a.nature === 'credit' ? AR.credit : AR.debit + ' / ' + AR.credit}</td><td class="muted small">${CC[a.cc_type]}</td><td class="right">${a.level === 'detail' ? `<button class="btn sm quiet" data-act="acc-ledger" data-id="${a.id}">${AR.ledger}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`);
  }
  const ccSel = `<select class="select cc-pick" data-acc-cc aria-label="${AR.costCenter}"><option value="">${AR.wholeCompany}</option>${ccSorted(A.cost_centers).map((c) => `<option value="${c.id}"${c.kind === 'project' ? ' class="latin-ok"' : ''} ${String(S.accCC || '') === String(c.id) ? 'selected' : ''}>${esc(ccText(c.name))}</option>`).join('')}</select>`;
  // the period of the report: two dates with their words beside them (From / To), not only a screen-reader label
  const range = `<label class="filter-date"><span>${AR.from}</span><input class="input w-auto" type="date" data-acc-from value="${S.accFrom || ''}"></label><label class="filter-date"><span>${AR.to}</span><input class="input w-auto" type="date" data-acc-to value="${S.accTo || ''}"></label>`;
  const qs = `?cost_center=${S.accCC || ''}&from=${S.accFrom || ''}&to=${S.accTo || ''}`;
  if (sub === 'trial') {
    const t = await api.get('/api/acc/reports/trial-balance' + qs);
    // one cost center is only part of each entry (VAT, bank and cash lines carry none), so a filtered view never has to balance
    const ok = Math.abs(t.totals.debit - t.totals.credit) < 0.005, ccNote = S.accCC ? `<p class="note-box">${L('عرض مركز تكلفة واحد: السطور التي ليس لها مركز تكلفة (ضريبة القيمة المضافة، البنوك، الخزينة) مستبعدة، لذلك لا يلزم أن يتساوى المدين والدائن هنا.', 'Showing one cost center: lines without a cost center (VAT, bank, cash) are left out, so debits and credits are not expected to match here.')}</p>` : '';
    return rtl(nav + `<div class="filters">${ccSel}${range}</div>${ccNote}<div class="panel tbl-wrap"><table class="tbl"><thead><tr><th>${AR.number}</th><th>${AR.account}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th><th class="right">${AR.balance}</th></tr></thead><tbody>
      ${t.rows.filter((r) => r.debit || r.credit).map((r) => `<tr class="lvl-${esc(r.level)}"><td>${esc(r.number)}</td><td class="indent">${typed(esc(accName(r)))}</td><td class="right num">${fmtMoney(r.debit)}</td><td class="right num">${fmtMoney(r.credit)}</td><td class="right"><span class="num">${fmtMoney(Math.abs(r.balance))}</span> ${r.balance ? (r.balance > 0 ? AR.debit : AR.credit) : ''}</td></tr>`).join('') || `<tr><td colspan="5" class="muted">${AR.nothingRange}</td></tr>`}
      </tbody><tfoot><tr class="total"><td></td><td>${AR.totalDetail}</td><td class="right num">${fmtMoney(t.totals.debit)}</td><td class="right num">${fmtMoney(t.totals.credit)}</td><td class="right ${S.accCC ? 'muted' : ok ? 'positive' : 'red'}">${S.accCC ? '—' : ok ? AR.balanced : AR.outOfBalance}</td></tr></tfoot></table></div>`);
  }
  if (sub === 'pnl') {
    const r = await api.get('/api/acc/reports/pnl' + qs);
    const block = (title, rows) => `<div class="panel mb-16"><div class="panel-head"><h3>${title}</h3></div><div class="tbl-wrap"><table class="tbl"><tbody>${rows.filter((x) => x.amount).map((x) => `<tr><td>${esc(x.number)} · ${typed(esc(accName(x)))}</td><td class="right num">${fmtMoney(x.amount)}</td></tr>`).join('') || `<tr><td class="muted">${AR.nothingRange}</td><td></td></tr>`}</tbody></table></div></div>`;
    return rtl(nav + `<div class="filters">${ccSel}${range}</div><div class="stats"><div class="stat"><div class="n num">${fmtMoney(r.totals.revenue)}</div><div class="l">${AR.revenue}</div></div><div class="stat"><div class="n num">${fmtMoney(r.totals.expenses)}</div><div class="l">${AR.expenses}</div></div><div class="stat"><div class="n num ${r.totals.net < 0 ? 'red' : 'positive'}">${fmtMoney(r.totals.net)}</div><div class="l">${r.totals.net < 0 ? AR.netLoss : AR.netProfit}</div></div></div>${block(AR.revenue, r.revenue)}${block(AR.expenses, r.expenses)}`);
  }
  return rtl(nav);
}
// the Finance tab of a project drawer: it opens with this placeholder, in the accounting language (spec U10: no English
// words in Arabic accounting), marked data-loading until the answer or the error replaces it
export const finTabLoading = () => `<div id="fin-tab" data-loading>${rtl(empty(L('جارٍ التحميل…', 'Loading…')))}</div>`;
export async function loadFinance(pid) {
  const el = $('#fin-tab'); if (!el) return;
  try { await loadFinanceInto(el, pid); } finally { el.removeAttribute('data-loading'); }
}
async function loadFinanceInto(el, pid) {
  try { const [f, a] = await Promise.all([api.get(`/api/projects/${pid}/finance`), S.acc ? null : api.get('/api/acc/accounts').catch(() => null)]); if (a) S.acc = a; // the accounts name the sector in one language
    el.innerHTML = rtl(`<div class="kv"><div><div class="n num">${fmtMoney(f.revenue)}</div><div class="l">${AR.revenueBooked}</div></div><div><div class="n num">${fmtMoney(f.costs)}</div><div class="l">${AR.costsBooked}</div></div><div><div class="n num ${f.net < 0 ? 'red' : 'positive'}">${fmtMoney(f.net)}</div><div class="l">${AR.netProject}</div></div></div>
      <p class="muted small mb-16">${AR.costCenterNote(f.cost_center_id)}</p>
      ${f.rows.length ? `<div class="panel tbl-wrap"><table class="tbl"><thead><tr><th>${AR.account}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th></tr></thead><tbody>${f.rows.map((r) => `<tr><td>${esc(r.number)} · ${typed(esc(accName(r)))}</td><td class="right num">${r.debit ? fmtMoney(r.debit) : ''}</td><td class="right num">${r.credit ? fmtMoney(r.credit) : ''}</td></tr>`).join('')}</tbody></table></div>` : `<div class="panel">${empty(AR.nothingBooked, AR.nothingBookedSub)}</div>`}
      ${f.entries.length ? `<div class="section-title spaced"><h2>${AR.entriesTitle}</h2></div><div class="panel list">${f.entries.map(entryRow).join('')}</div>` : ''}`);
  } catch (e) { el.innerHTML = rtl(empty(L('تعذّر التحميل', 'Could not load'), esc(e.message))); }
}
function entryForm(e) {
  const A = S.acc; const opts = A.accounts.filter((a) => a.level === 'detail' && a.active).map((a) => `<option value="${a.id}" data-cc="${esc(a.cc_type)}" class="latin-ok">${esc(a.number)} · ${esc(accName(a))}</option>`).join('');
  const line = (l = {}) => `<tr class="jl"><td class="jl-acc"><select class="select" name="account" aria-label="${AR.account}">${'<option value="">' + AR.account + '…</option>' + opts}</select></td><td class="jl-cc">${ccPicker('cc', '', '')}</td><td><input class="input" name="lmemo" value="${esc(l.memo || '')}" maxlength="200" placeholder="${L('اختياري', 'optional')}" aria-label="${L('بيان السطر', 'Line note')}"></td><td><input class="input num" name="debit" type="number" step="0.01" min="0" value="${l.debit || ''}" placeholder="0.00" aria-label="${AR.debit}"></td><td><input class="input num" name="credit" type="number" step="0.01" min="0" value="${l.credit || ''}" placeholder="0.00" aria-label="${AR.credit}"></td><td><button type="button" class="btn sm quiet danger" data-act="jl-del" aria-label="${L('حذف السطر', 'Remove line')}">${icon('x')}</button></td></tr>`;
  const lines = (e ? e.lines : [{}, {}]).map(line).join('');
  return rtl(`<h2>${AR.entryTitle(e)}</h2><p class="lead">${AR.entryLead}</p>
    <form data-form="entry" data-id="${e ? e.id : ''}"><div class="two"><label class="field"><span>${AR.date}</span><input class="input" name="date" type="date" value="${e ? esc(e.date) : localDate()}" required></label><label class="field"><span>${AR.desc}</span><input class="input" name="memo" value="${e ? esc(e.memo) : ''}" placeholder="${AR.memoPh || ''}" required></label></div>
    <div class="jwrap"><table class="tbl jtable"><thead><tr><th>${AR.account}</th><th>${AR.costCenter}</th><th>${L('بيان السطر', 'Line note')}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th><th></th></tr></thead><tbody>${lines}</tbody><tfoot><tr><td colspan="3"><button type="button" class="btn sm" data-act="jl-add">${AR.addLine}</button></td><td class="right num" id="jl-dr">0.00</td><td class="right num" id="jl-cr">0.00</td><td></td></tr></tfoot></table></div>
    <p class="jl-balance" id="jl-ok" role="status" aria-live="polite"></p><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">${AR.cancel}</button><button class="btn primary" type="submit">${e ? AR.saveChanges : AR.submit}</button></div></form>`);
}
// cost-center choices follow the account's rule: devices → the Medical Devices sector, project → projects, any → both, none → no cost center
const CC_KINDS = { devices: ['sector'], project: ['project'], any: ['sector', 'project'], none: [] };
// the Medical Devices sector first, then the projects in the server's (name) order
export const ccSorted = (list) => [...(list || [])].sort((a, b) => (a.kind === 'sector' ? 0 : 1) - (b.kind === 'sector' ? 0 : 1));
let ccpSeq = 0;
// ccPicker(name, selected, type) -> html: a searchable cost-center picker (a combobox over a listbox). The visible box shows the name; the
// hidden input `name` carries the cost-center id the server expects. type is the account's rule: devices → the sector only (chosen by itself),
// project → projects, any / '' (no account yet) → the sector first, then projects, none → switched off. Typing filters by either language.
// savedName: the name of the center a saved line carries. When that center has since been switched off (it is no longer among the active
// centers), its name stays in the box, the box is marked invalid and the server's own words say why (CC_INACTIVE), until another is chosen.
export function ccPicker(name, selected, type, savedName) {
  const id = 'ccp-' + (++ccpSeq), none = type === 'none', kinds = type ? CC_KINDS[type] || [] : ['sector', 'project'];
  const all = ccSorted(S.acc && S.acc.cost_centers), list = all.filter((c) => kinds.includes(c.kind));
  let sel = list.some((c) => String(c.id) === String(selected ?? '')) ? String(selected) : '';
  const gone = !none && !sel && selected && savedName && !all.some((c) => String(c.id) === String(selected));
  if (!sel && !gone && type === 'devices' && list.length) sel = String(list[0].id);
  const blank = none || type === 'devices' ? null : type === 'project' ? L('— اختر مشروعاً —', '— choose a project —') : AR.noCC;
  const opts = [...(blank ? [{ v: '', t: blank, q: '' }] : []), ...list.map((c) => ({ v: String(c.id), t: ccText(c.name), q: c.name, kind: c.kind }))];
  const cur = opts.find((o) => o.v && o.v === sel), shown = gone ? ccText(savedName) : cur ? cur.t : '';
  return `<div class="ccp" data-type="${esc(type || '')}"${gone ? ` data-inactive="${esc(shown)}"` : ''}><input class="input ccp-in" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}" autocomplete="off" spellcheck="false" aria-label="${AR.costCenter}" placeholder="${none ? AR.noCC : blank || ''}" value="${esc(shown)}"${none ? ' disabled' : ''}${gone ? ` aria-invalid="true" aria-describedby="${id}-hint"` : ''}>`
    + (gone ? `<span class="ccp-hint" id="${id}-hint">${esc(CC_INACTIVE())}</span>` : '')
    + `<input type="hidden" name="${esc(name)}" value="${sel}"><ul class="ccp-list" id="${id}" role="listbox" aria-label="${AR.costCenter}" hidden>`
    + opts.map((o, i) => `<li role="option" id="${id}-${i}" class="ccp-opt${o.kind === 'project' ? ' latin-ok' : ''}" data-v="${o.v}" data-q="${esc(`${o.t} ${o.q}`.toLowerCase())}" data-full="${esc(o.q)}" aria-selected="${o.v === sel}"${o.kind === 'project' ? ' dir="auto"' : ''}>${esc(o.t)}</li>`).join('')
    + `<li class="ccp-empty" role="presentation" hidden>${L('لا يوجد تطابق', 'No match')}</li></ul><span class="sr-only ccp-status" role="status" aria-live="polite"></span></div>`;
}
// The names a typed text may equal exactly (trimmed, any case): the name on screen, the full name, and each language's part of a two-language name.
const ccpNames = (o) => { const full = o.dataset.full || ''; return [o.textContent, full, pickLang(full, true), pickLang(full, false)].map((s) => s.trim().toLowerCase()).filter(Boolean); };
const CC_FROM_LIST = () => L('اختر مركز تكلفة من القائمة.', 'Choose a cost center from the list.');
// the server's message for a switched-off center (server.js validateLines), word for word, shown in the screen's language
const CC_INACTIVE = () => pickLang('مركز التكلفة هذا موقوف. اختر مركز تكلفة آخر — That cost center is inactive. Choose another one.', !S.accEn);
const ccpParts = (p) => ({ inp: p.querySelector('.ccp-in'), val: p.querySelector('input[type=hidden]'), list: p.querySelector('.ccp-list') });
const ccpShown = (p) => [...p.querySelectorAll('.ccp-opt')].filter((o) => !o.hidden);
// the list floats over the dialog (position: fixed), under the box, or above it when there is no room below; as wide as the box, at least 280 px
function ccpPlace(p) {
  const { inp, list } = ccpParts(p), r = inp.getBoundingClientRect(), w = Math.min(Math.max(r.width, 280), innerWidth - 16);
  const left = Math.max(8, Math.min(innerWidth - w - 8, getComputedStyle(p).direction === 'rtl' ? r.right - w : r.left));
  const below = innerHeight - r.bottom - 12, above = r.top - 12, up = below < 160 && above > below, h = Math.max(96, Math.min(264, up ? above : below));
  const top = up ? r.top - 4 - Math.min(h, list.scrollHeight) : r.bottom + 4;
  list.style.setProperty('width', w + 'px'); list.style.setProperty('max-height', h + 'px'); list.style.setProperty('left', left + 'px'); list.style.setProperty('top', top + 'px');
  // while the dialog's opening animation (a transform) runs, the dialog, not the window, is the frame of a fixed list: correct by what was measured
  const at = list.getBoundingClientRect();
  if (Math.abs(at.left - left) > 0.5 || Math.abs(at.top - top) > 0.5) { list.style.setProperty('left', (2 * left - at.left) + 'px'); list.style.setProperty('top', (2 * top - at.top) + 'px'); }
}
function ccpActive(p, o) {
  const { inp } = ccpParts(p); p.querySelectorAll('.ccp-opt.active').forEach((x) => x.classList.remove('active'));
  if (!o) { inp.removeAttribute('aria-activedescendant'); return; }
  o.classList.add('active'); inp.setAttribute('aria-activedescendant', o.id); o.scrollIntoView({ block: 'nearest' });
}
function ccpOpen(p, filter) {
  const { inp, list } = ccpParts(p), f = String(filter || '').trim().toLowerCase();
  for (const o of p.querySelectorAll('.ccp-opt')) o.hidden = !!f && !(o.dataset.v && o.dataset.q.includes(f));
  const shown = ccpShown(p); p.querySelector('.ccp-empty').hidden = shown.length > 0;
  p.querySelector('.ccp-status').textContent = shown.length ? '' : L('لا يوجد تطابق', 'No match'); // read out by screen readers (a polite live region)
  list.hidden = false; inp.setAttribute('aria-expanded', 'true'); ccpPlace(p);
  ccpActive(p, f ? shown[0] : shown.find((o) => o.getAttribute('aria-selected') === 'true') || shown[0]);
}
function ccpClose(p, revert) {
  const { inp, val, list } = ccpParts(p); list.hidden = true; inp.setAttribute('aria-expanded', 'false'); ccpActive(p, null);
  if (revert) { const o = [...p.querySelectorAll('.ccp-opt')].find((x) => x.dataset.v && x.dataset.v === val.value); inp.value = o ? o.textContent : p.dataset.inactive || ''; }
}
function ccpPick(p, o) {
  const { inp, val } = ccpParts(p); val.value = o.dataset.v; inp.value = o.dataset.v ? o.textContent : ''; inp.removeAttribute('aria-invalid');
  if (p.dataset.inactive) { delete p.dataset.inactive; inp.removeAttribute('aria-describedby'); p.querySelector('.ccp-hint')?.remove(); } // a new choice replaces the switched-off center
  p.querySelectorAll('.ccp-opt').forEach((x) => x.setAttribute('aria-selected', String(x === o))); ccpClose(p, false);
}
// Settles what the box says against what it will send, so the two can never differ (money is booked to the id, not to the words on screen):
// - the text still names the chosen center: kept;
// - the text equals exactly one center's name (either language, any case): that center is chosen;
// - an empty box: "no cost center" (the server still asks for one where the account needs it); where the list holds only one center and no
//   "no cost center" choice (a devices account: the sector), that one center is chosen again;
// - anything else: nothing is chosen, the box is marked invalid and Submit is refused ("Choose a cost center from the list").
// A partial match is never picked by itself: a guess on a money entry is worse than asking.
function ccpResolve(p) {
  const { inp, val, list } = ccpParts(p); if (inp.disabled) return; if (!list.hidden) ccpClose(p, false);
  const text = inp.value.trim().toLowerCase(), opts = [...p.querySelectorAll('.ccp-opt')], chosen = opts.find((o) => o.dataset.v && o.dataset.v === val.value);
  if (!text) { const blank = opts.find((o) => !o.dataset.v); if (blank) ccpPick(p, blank); else if (opts.length === 1) ccpPick(p, opts[0]); else { val.value = ''; inp.value = ''; opts.forEach((x) => x.setAttribute('aria-selected', 'false')); inp.removeAttribute('aria-invalid'); } return; }
  if (chosen && ccpNames(chosen).includes(text)) { inp.value = chosen.textContent; inp.removeAttribute('aria-invalid'); return; }
  const exact = opts.filter((o) => o.dataset.v && ccpNames(o).includes(text));
  if (exact.length === 1) return ccpPick(p, exact[0]);
  val.value = ''; opts.forEach((x) => x.setAttribute('aria-selected', 'false')); inp.setAttribute('aria-invalid', 'true');
}
function jlCC(row, keep, keepName) { const a = row.querySelector('[name=account]'), td = row.querySelector('.jl-cc'); const type = a.value ? a.selectedOptions[0].dataset.cc : '';
  td.innerHTML = ccPicker('cc', keep ?? td.querySelector('[name=cc]').value, type, keepName); }
function jlRefresh() { const f = $('form[data-form=entry]'); if (!f) return; let dr = 0, cr = 0; $$('.jl', f).forEach((r) => { dr += Number(r.querySelector('[name=debit]').value) || 0; cr += Number(r.querySelector('[name=credit]').value) || 0; });
  $('#jl-dr').textContent = fmtMoney(dr); $('#jl-cr').textContent = fmtMoney(cr); const ok = $('#jl-ok'), even = dr && Math.abs(dr - cr) < 0.005;
  ok.textContent = even ? AR.balanced : dr || cr ? AR.offBy(fmtMoney(Math.abs(dr - cr))) : ''; ok.className = 'jl-balance ' + (even ? 'positive' : 'red'); }
function jlFill(form, e) { $$('.jl', form).forEach((r, i) => { const l = e.lines[i]; if (!l) return; r.querySelector('[name=account]').value = l.account_id; jlCC(r, l.cost_center_id || '', l.cost_center_name); }); jlRefresh(); }

Object.assign(ACT, {
  'acc-sub': (el) => { S.accSub = el.dataset.sub; reload(); },
  'new-entry': async () => { if (!S.acc) S.acc = await api.get('/api/acc/accounts'); modal(entryForm(null), true); $('#modal-root .modal').classList.add('acc'); jlRefresh(); },
  'new-account': () => modal(rtl(`<h2>${AR.addAccount}</h2><p class="lead">${AR.addAcctLead}</p><form data-form="add-account"><div class="two"><label class="field"><span>${AR.numberLbl}</span><input class="input" name="number" placeholder="${AR.numPh || ''}" required></label><label class="field"><span>${AR.natureLbl}</span><select class="select" name="nature"><option value="">${AR.sameAsGroup}</option><option value="debit">${AR.debit}</option><option value="credit">${AR.credit}</option><option value="both">${AR.debit} / ${AR.credit}</option></select></label></div><label class="field"><span>${AR.nameAr}</span><input class="input" name="name" required></label><label class="field"><span>${AR.nameEn}</span><input class="input" name="name_en"></label><label class="field"><span>${AR.ccRule}</span><select class="select" name="cc_type"><option value="none">${AR.ccNone}</option><option value="devices">${AR.ccDevices}</option><option value="project">${AR.ccProject}</option><option value="any">${AR.ccAny}</option></select></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">${AR.cancel}</button><button class="btn primary" type="submit">${AR.add}</button></div></form>`)),
  'acc-ledger-ar': async (el) => { const d = await api.get(`/api/acc/accounts/${el.dataset.id}/ledger`); modal(rtl(`<h2>${esc(d.account.number)} · ${typed(esc(accName(d.account)))}</h2><p class="lead">${AR.ledgerLead}</p><div class="panel tbl-wrap tall"><table class="tbl"><thead><tr><th>${AR.date}</th><th>${AR.entryCol}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th><th class="right">${AR.running}</th></tr></thead><tbody>${d.rows.map((r) => `<tr><td>${accDate(r.date)}</td><td>#${r.entry_no} ${typed(esc(r.entry_memo))}${r.cost_center_name ? `<div class="tiny muted">${ccHtml(r.cost_center_name)}</div>` : ''}</td><td class="right num">${r.debit ? fmtMoney(r.debit) : ''}</td><td class="right num">${r.credit ? fmtMoney(r.credit) : ''}</td><td class="right num">${fmtMoney(r.running)}</td></tr>`).join('') || `<tr><td colspan="5" class="muted">${AR.noMovements}</td></tr>`}</tbody></table></div><div class="form-actions"><button class="btn" data-act="modal-close">${AR.close}</button></div>`), true); },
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
  entry: async (f, d) => {
    // a cost-center box whose text is not a center from the list sends nothing: the entry waits until one is chosen
    // (a row with no account and no amounts is left out by the server, so whatever its box says does not stop the entry)
    const used = $$('.jl', f).filter((r) => r.querySelector('[name=account]').value || Number(r.querySelector('[name=debit]').value) || Number(r.querySelector('[name=credit]').value));
    used.forEach((r) => ccpResolve(r.querySelector('.ccp'))); const bad = used.map((r) => r.querySelector('.ccp-in[aria-invalid="true"]')).find(Boolean);
    if (bad) { const p = bad.closest('.ccp'); bad.focus(); throw new Error(p.dataset.inactive && !ccpParts(p).val.value && bad.value === p.dataset.inactive ? CC_INACTIVE() : CC_FROM_LIST()); }
    const lines = $$('.jl', f).map((r) => ({ account_id: r.querySelector('[name=account]').value, cost_center_id: r.querySelector('[name=cc]').value, memo: r.querySelector('[name=lmemo]').value.trim(), debit: r.querySelector('[name=debit]').value, credit: r.querySelector('[name=credit]').value }));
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
document.addEventListener('input', (ev) => { if (ev.target.matches('.ccp-in')) ccpOpen(ev.target.closest('.ccp'), ev.target.value); if (ev.target.closest('form[data-form=entry]')) jlRefresh(); });
// the cost-center picker from the keyboard: Down/Up move through the list (Down opens it), Enter picks the highlighted center, Escape closes
// the list (and not the dialog) and goes back to the chosen center; Tab just leaves (ccpResolve). Capture phase, so Escape and Enter never
// reach the dialog or the form.
document.addEventListener('keydown', (ev) => {
  const inp = ev.target; if (!(inp instanceof HTMLElement) || !inp.matches('.ccp-in')) return;
  const p = inp.closest('.ccp'), { list, val } = ccpParts(p), open = !list.hidden, shown = ccpShown(p), cur = p.querySelector('.ccp-opt.active'), i = shown.indexOf(cur);
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); if (!open) return ccpOpen(p, ''); if (shown.length) ccpActive(p, shown[(i + (ev.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length]); }
  else if (ev.key === 'Enter' && open) { ev.preventDefault(); ev.stopPropagation(); if (cur) ccpPick(p, cur); else ccpResolve(p); }
  else if (ev.key === 'Escape' && open) { ev.preventDefault(); ev.stopPropagation(); ccpClose(p, true); // back to the chosen center, text and id together
    if (p.dataset.inactive && !val.value) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid'); } // (or to the switched-off one, still to be replaced)
}, true);
// a press anywhere on the open list (an option, its scrollbar or its padding) keeps the focus in the box; only an option is picked
document.addEventListener('mousedown', (ev) => { const l = ev.target.closest && ev.target.closest('.ccp-list'); if (!l) return; ev.preventDefault(); const o = ev.target.closest('.ccp-opt'); if (o) ccpPick(l.closest('.ccp'), o); });
document.addEventListener('click', (ev) => { const inp = ev.target.closest && ev.target.closest('.ccp-in'); if (inp && !inp.disabled) { const p = inp.closest('.ccp'); if (ccpParts(p).list.hidden) ccpOpen(p, ''); } });
document.addEventListener('focusout', (ev) => { if (ev.target.matches && ev.target.matches('.ccp-in') && ev.target.isConnected) ccpResolve(ev.target.closest('.ccp')); });
// the open list follows its box when the dialog or the lines scroll, and when the window changes size
const ccpFollow = (ev) => { const l = document.querySelector('.ccp-list:not([hidden])'); if (l && !(ev && ev.target instanceof Node && l.contains(ev.target))) ccpPlace(l.closest('.ccp')); };
document.addEventListener('scroll', ccpFollow, true); window.addEventListener('resize', () => ccpFollow());
