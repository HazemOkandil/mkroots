'use strict';
/* MK Roots Finance — the animated finance board. It runs inside DentFlow (same login, same database)
   and reads the posted ledger. Uses helpers from app.js: S, api, esc, fmtMoney, toast, modal, ACT, FORM, accountingView, after. */
const FIN = { range: '12w', scope: '', chart: 'bar', card: 0, data: null, prevNet: 0, ccs: null, focus: null, seq: 0 };
const FIN_T = {
  en: { brandSub: 'Finance', nav_overview: 'Overview', nav_projects: 'Project board', nav_journal: 'Journal', nav_accounts: 'Chart of accounts', nav_trial: 'Trial balance', nav_pnl: 'Profit & loss',
    back: 'Back to DentFlow', theme: 'Theme', gold: 'Gold', neon: 'Neon', newEntry: 'New entry', queue: 'awaiting verification', open: 'Open', loading: 'Loading…',
    overviewSub: 'Live from the posted ledger', netResult: 'Net result', profit: 'Profit', loss: 'Loss', income: 'Total income', expenses: 'Total expenses', cashBank: 'Cash & bank', vsPrev: 'vs previous period', vsStart: 'vs start of period', wholeNote: 'whole company',
    r7d: 'Last 7 days', r4w: 'Last 4 weeks', r12w: 'Last 12 weeks', r12m: 'Last 12 months', whole: 'Whole company', bars: 'Bars', line: 'Line', lgIncome: 'Income', lgExpenses: 'Expenses', net: 'Net',
    accounts: 'Your accounts', bank: 'Bank', cash: 'Cash box', recv: 'Customers owe you', pay: 'You owe suppliers', asOf: 'As of', companyWide: 'company-wide', holder: 'MK Roots',
    qaEntry: 'New entry', qaVerify: 'Verify', qaTrial: 'Trial', qaPnl: 'P&L', qaAcc: 'Accounts', jump: 'Jump to a project',
    budgets: 'Project budgets', used: 'used', of: 'of', noBudgets: 'No budgets set yet', setBudgets: 'Set budgets on the project board to track spend against site progress.', toBoard: 'Open project board', workDone: 'work done',
    revMix: 'Where income comes from', expMix: 'Where money goes', nothing: 'Nothing posted in this period', other: 'Other', margin: 'Gross margin', marginNote: 'Income minus cost of sales', ledgerAct: 'Ledger activity', last12: 'last 12 weeks', less: 'Less', more: 'More', entriesWord: 'entries',
    needs: 'Needs attention', allClear: 'All clear — nothing needs you right now', recent: 'Recent entries', noEntries: 'No posted entries yet', openJournal: 'Open journal',
    aVerify: (n) => `${n} ${n === 1 ? 'entry' : 'entries'} awaiting verification`, aReturned: (n) => `${n} returned for changes`, aBudget: (a) => `${a.name} has used ${a.pct}% of its budget`,
    aBurn: (a) => `${a.name}: ${a.used}% of budget spent, work ${a.progress}% done`, aVat: (a, f) => `VAT payable ${f(a.amount)}`, aNoRev: (a) => `${a.name} has costs but nothing invoiced yet`, aImb: () => 'Trial balance is out of balance',
    boardTitle: 'Project board', boardSub: 'Every DentFlow project is a cost center — set a budget and watch spend against site progress', tBudget: 'Budget', tRevenue: 'Revenue', tCosts: 'Costs', tMargin: 'Margin', tDeposits: 'Deposits held', tOwed: 'Owed by client',
    setBudget: 'Set budget', editBudget: 'Edit budget', budgetLead: 'The amount you expect to spend on this project. Costs booked are compared with it and with the site progress.', save: 'Save', cancel: 'Cancel', sector: 'Medical Devices sector', noProjects: 'No projects yet',
    costAhead: 'Costs are ahead of site progress', onTrack: 'On track', over: 'Over budget', noBudget: 'No budget', phase: { brief: 'Brief', in_progress: 'In progress', review: 'Review', delivered: 'Delivered' }, totalBudget: 'Total budgets' },
  ar: { brandSub: 'المالية', nav_overview: 'نظرة عامة', nav_projects: 'لوحة المشروعات', nav_journal: 'دفتر اليومية', nav_accounts: 'شجرة الحسابات', nav_trial: 'ميزان المراجعة', nav_pnl: 'قائمة الدخل',
    back: 'العودة إلى DentFlow', theme: 'المظهر', gold: 'ذهبي', neon: 'نيون', newEntry: 'قيد جديد', queue: 'في انتظار المراجعة', open: 'فتح', loading: 'جارٍ التحميل…',
    overviewSub: 'مباشرة من القيود المرحّلة', netResult: 'صافي النتيجة', profit: 'ربح', loss: 'خسارة', income: 'إجمالي الإيرادات', expenses: 'إجمالي المصروفات', cashBank: 'النقدية والبنوك', vsPrev: 'مقارنة بالفترة السابقة', vsStart: 'مقارنة ببداية الفترة', wholeNote: 'الشركة بالكامل',
    r7d: 'آخر 7 أيام', r4w: 'آخر 4 أسابيع', r12w: 'آخر 12 أسبوعاً', r12m: 'آخر 12 شهراً', whole: 'الشركة بالكامل', bars: 'أعمدة', line: 'خط', lgIncome: 'الإيرادات', lgExpenses: 'المصروفات', net: 'الصافي',
    accounts: 'حساباتك', bank: 'البنوك', cash: 'الخزينة', recv: 'مستحق من العملاء', pay: 'مستحق للموردين', asOf: 'حتى', companyWide: 'على مستوى الشركة', holder: 'إم كيه روتس',
    qaEntry: 'قيد جديد', qaVerify: 'مراجعة', qaTrial: 'الميزان', qaPnl: 'الدخل', qaAcc: 'الحسابات', jump: 'انتقل إلى مشروع',
    budgets: 'موازنات المشروعات', used: 'مستخدم', of: 'من', noBudgets: 'لم تُحدَّد موازنات بعد', setBudgets: 'حدّد الموازنات من لوحة المشروعات لمتابعة المصروف مقابل تقدّم العمل بالموقع.', toBoard: 'فتح لوحة المشروعات', workDone: 'الإنجاز',
    revMix: 'مصدر الإيرادات', expMix: 'أين تذهب الأموال', nothing: 'لا توجد حركة في هذه الفترة', other: 'أخرى', margin: 'هامش الربح الإجمالي', marginNote: 'الإيرادات ناقص تكلفة المبيعات', ledgerAct: 'نشاط القيود', last12: 'آخر 12 أسبوعاً', less: 'أقل', more: 'أكثر', entriesWord: 'قيود',
    needs: 'يحتاج انتباهك', allClear: 'كل شيء سليم — لا شيء يحتاجك الآن', recent: 'آخر القيود', noEntries: 'لا توجد قيود مرحّلة بعد', openJournal: 'فتح دفتر اليومية',
    aVerify: (n) => `${n} قيد في انتظار المراجعة`, aReturned: (n) => `${n} قيد أُعيد للتعديل`, aBudget: (a) => `${a.name} استهلك ${a.pct}% من موازنته`,
    aBurn: (a) => `${a.name}: صُرف ${a.used}% من الموازنة والإنجاز ${a.progress}%`, aVat: (a, f) => `ضريبة قيمة مضافة مستحقة ${f(a.amount)}`, aNoRev: (a) => `${a.name} عليه تكاليف ولم تُصدر له فواتير بعد`, aImb: () => 'ميزان المراجعة غير متوازن',
    boardTitle: 'لوحة المشروعات', boardSub: 'كل مشروع في DentFlow هو مركز تكلفة — حدّد موازنة وتابع المصروف مقابل تقدّم العمل', tBudget: 'الموازنة', tRevenue: 'الإيرادات', tCosts: 'التكاليف', tMargin: 'الهامش', tDeposits: 'دفعات مقدمة', tOwed: 'مستحق على العميل',
    setBudget: 'تحديد الموازنة', editBudget: 'تعديل الموازنة', budgetLead: 'المبلغ الذي تتوقع إنفاقه على هذا المشروع. تُقارَن به التكاليف المسجلة وتقدّم العمل بالموقع.', save: 'حفظ', cancel: 'إلغاء', sector: 'قطاع الأجهزة الطبية', noProjects: 'لا توجد مشروعات بعد',
    costAhead: 'التكاليف تسبق تقدّم العمل', onTrack: 'ضمن المسار', over: 'تجاوز الموازنة', noBudget: 'بلا موازنة', phase: { brief: 'التمهيد', in_progress: 'قيد التنفيذ', review: 'المراجعة', delivered: 'تم التسليم' }, totalBudget: 'إجمالي الموازنات' },
};
// English labels for the ledger screens (journal, chart of accounts, trial balance, P&L). Arabic stays the default in DentFlow itself.
const AR_SAVED = { ...AR };
const AR_EN = { journal: 'Journal', accounts: 'Chart of accounts', trial: 'Trial balance', pnl: 'Profit & loss', newEntry: 'New entry', addAccount: 'Add account', ledger: 'Ledger', edit: 'Edit', deleteW: 'Delete', cancel: 'Cancel', close: 'Close',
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
function finApplyAccLang(lang) { Object.assign(AR, lang === 'en' ? AR_EN : { ...AR_SAVED, ...AR_MEMO }); S.accEn = lang === 'en'; }
finApplyAccLang('ar');

const finLang = () => localStorage.getItem('df_fin_lang') || (S.me && !isOversight() ? 'ar' : 'en');
const finTheme = () => localStorage.getItem('df_fin_theme') || 'gold';
const finT = () => FIN_T[finLang()];
const finInt = (n) => Math.round(Number(n) || 0).toLocaleString('en-EG');
const finCompact = (n) => { const a = Math.abs(n); const f = (v) => v.toFixed(a >= 1e7 || (a >= 1e4 && a < 1e6) ? 0 : 1).replace(/\.0$/, ''); return a >= 1e6 ? f(n / 1e6) + 'M' : a >= 1e3 ? f(n / 1e3) + 'K' : String(Math.round(n)); };
const finPct = (cur, prev) => (prev ? ((cur - prev) / Math.abs(prev)) * 100 : null);
// y-axis: four equal whole-number steps (1, 2, 2.5, 5 × 10ⁿ). Nothing posted → a single 0 line instead of 0,1,1,2,2.
const finScale = (v) => {
  if (!(v > 0)) return { max: 1, ticks: [0] };
  const raw = (v * 1.08) / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  const step = Math.max(1, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 && p >= 10 ? 2.5 : f <= 5 ? 5 : 10) * p);
  return { max: step * 4, ticks: [0, 1, 2, 3, 4].map((k) => k * step) };
};
const finLoc = () => (finLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
const finDate = (s, o) => new Date(s + 'T00:00:00').toLocaleDateString(finLoc(), o || { day: 'numeric', month: 'short' });
// stripBidi(s) -> s without the left-to-right and right-to-left marks (U+200E, U+200F). Arabic day/month dates carry an RLM that scrambles 22/7 inside the left-to-right axis (U6).
const stripBidi = (s) => String(s ?? '').replace(/[\u200E\u200F]/g, '');
const finBucketLabel = (b, n) => (b.kind === 'day' ? finDate(b.from, { weekday: 'short' }) : b.kind === 'month' ? finDate(b.from, { month: 'short' }) : n > 6 ? stripBidi(finDate(b.from, { day: 'numeric', month: 'numeric' })) : finDate(b.from));
const finInitials = (n) => ([...(String(n).match(/[\p{L}\p{N}]+/gu) || ['?'])].slice(0, 2).map((w) => [...w][0]).join('') || '?').toUpperCase();
const ICO = { ov: '<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>', pj: '<path d="M3 7h6l2 2h10v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  jr: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>', ac: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  tb: '<path d="M12 4v16M6 8h12"/><path d="M6 8l-3 6a3 3 0 0 0 6 0zM18 8l-3 6a3 3 0 0 0 6 0z"/>', pl: '<path d="M5 20V10M11 20V4M17 20v-7M3 20h18"/>', up: '<path d="M7 17L17 7M9 7h8v8"/>', dn: '<path d="M7 7l10 10M17 9v8H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', ck: '<path d="M5 12l5 5L20 7"/>', bar: '<path d="M6 20V11M12 20V5M18 20v-6"/>', ln: '<path d="M3 17l6-6 4 4 8-9"/>', arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>' };
const ico = (k) => `<svg class="fico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[k]}</svg>`;
const finDelta = (pct, goodUp) => { if (pct == null) return ''; const up = pct >= 0, good = up === goodUp; return `<span class="fdelta ${good ? 'good' : 'bad'}">${ico(up ? 'up' : 'dn')}${Math.abs(pct).toFixed(1)}%</span>`; };
const finSkeleton = () => `<div class="fgrid no-enter"><div class="fp fhero fsk"></div><div class="fp fcards fsk"></div><div class="fp fbud fsk"></div><div class="fp fmix fsk"></div><div class="fp fgauge fsk"></div></div>`;

// ---------- shell
async function viewFinance(sub) {
  const lang = finLang(), T = FIN_T[lang]; document.documentElement.dataset.fin = finTheme(); finApplyAccLang(lang);
  const legacy = ['journal', 'accounts', 'trial', 'pnl']; let body, job = null, title = T['nav_' + sub] || T.nav_overview, subline = '';
  if (sub === 'projects') { body = `<div id="fin-body">${finSkeleton()}</div>`; job = finLoadBoard; subline = T.boardSub; }
  else if (legacy.includes(sub)) { S.accSub = sub; body = `<div class="fin-legacy">${await accountingView({}, sub)}</div>`; }
  else { sub = 'overview'; body = `<div id="fin-body">${finSkeleton()}</div>`; job = finLoadOverview; title = T.nav_overview; subline = T.overviewSub; }
  const nav = [['overview', 'ov'], ['projects', 'pj'], ['journal', 'jr'], ['accounts', 'ac'], ['trial', 'tb'], ['pnl', 'pl']];
  const html = `<div class="fin" dir="${lang === 'ar' ? 'rtl' : 'ltr'}" lang="${lang}">
    <aside class="fin-side"><a class="fin-brand" href="#/finance"><img src="${S.branding.logo || 'logo.png'}" alt=""><span><b>${esc(S.branding.name)}</b><small>${T.brandSub}</small></span></a>
      <nav class="fin-nav">${nav.map(([k, i]) => `<a class="fin-link ${sub === k ? 'on' : ''}" href="#/finance/${k}">${ico(i)}<span>${T['nav_' + k]}</span></a>`).join('')}</nav>
      <a class="fin-queue hide" id="fin-queue" href="#/finance/journal"><b id="fin-queue-n">0</b><span>${T.queue}</span>${ico('arrow')}</a>
      <div class="fin-foot"><div class="fin-toggle" role="group" aria-label="${T.theme}"><button data-act="fin-theme" data-v="gold" class="${finTheme() === 'gold' ? 'on' : ''}">${T.gold}</button><button data-act="fin-theme" data-v="neon" class="${finTheme() === 'neon' ? 'on' : ''}">${T.neon}</button></div>
        <div class="fin-toggle"><button data-act="fin-lang" data-v="ar" class="${lang === 'ar' ? 'on' : ''}">العربية</button><button data-act="fin-lang" data-v="en" class="${lang === 'en' ? 'on' : ''}">English</button></div>
        <a class="fin-back" href="${'#/' + homeParts().join('/')}">${ico('arrow')}<span>${T.back}</span></a></div></aside>
    <main class="fin-main"><header class="fin-top"><div><h1>${title}</h1>${subline ? `<p class="fin-sub">${subline}</p>` : ''}</div><div class="fin-top-r"><button class="fbtn primary" data-act="new-entry">${ico('plus')}<span>${T.newEntry}</span></button><span class="fin-user" title="${esc(S.me.name)}">${esc(finInitials(S.me.name))}</span></div></header>${body}</main></div>`;
  return { fullPage: true, html, after: () => { if (job) job(); } };
}
ACT['fin-lang'] = (el) => { localStorage.setItem('df_fin_lang', el.dataset.v); reload(); };
ACT['fin-theme'] = (el) => { localStorage.setItem('df_fin_theme', el.dataset.v); document.documentElement.dataset.fin = el.dataset.v; $$('[data-act=fin-theme]').forEach((b) => b.classList.toggle('on', b === el)); if ($('.fchart')) finDrawLines(false); };
ACT['fin-card'] = (el) => { const n = 4; FIN.card = (FIN.card + Number(el.dataset.d || 1) + n) % n; finDeal(); };
ACT['fin-chart'] = (el) => { FIN.chart = el.dataset.t; const c = $('.fchart'); if (!c) return; c.dataset.type = FIN.chart; $$('[data-act=fin-chart]').forEach((b) => b.classList.toggle('on', b === el)); if (FIN.chart === 'line') finDrawLines(true); else { c.classList.remove('play'); void c.offsetWidth; c.classList.add('play'); } };

// ---------- overview
// Every load (overview or board) takes a ticket; a slower, older response never paints over a newer one.
async function finLoadOverview(enter = true) {
  const my = ++FIN.seq;
  try {
    // The project/sector list is fetched afresh each time Finance is opened (enter), and reused for range/scope changes.
    const [d, a] = await Promise.all([api.get(`/api/fin/overview?range=${encodeURIComponent(FIN.range)}&cost_center=${encodeURIComponent(FIN.scope)}`), enter || !FIN.ccs ? api.get('/api/acc/accounts') : null]);
    if (my !== FIN.seq || !$('#fin-body')) return;
    if (a) FIN.ccs = a.cost_centers || [];
    if (FIN.scope && !FIN.ccs.some((c) => String(c.id) === String(FIN.scope))) { FIN.scope = ''; return finLoadOverview(enter); }
    finPaint(d, enter);
  } catch (e) { if (my !== FIN.seq) return; const el = $('#fin-body'); if (el) el.innerHTML = `<div class="fp">${empty('Could not load', esc(e.message))}</div>`; }
}
function finChartHtml(d, type) {
  const s = d.series, n = s.length, { max, ticks } = finScale(Math.max(0, ...s.map((x) => Math.max(x.income, x.expenses))));
  return `<div class="fchart play" data-type="${type}" data-max="${max}"><div class="fyaxis">${ticks.map((v) => `<span style="bottom:${v / max * 100}%">${finCompact(v)}</span>`).join('')}</div>
    <div class="fplot">${[0, .25, .5, .75, 1].map((f) => `<i class="fgl" style="bottom:${f * 100}%"></i>`).join('')}
      <div class="fcols" style="--n:${n}">${s.map((b, i) => `<div class="fcol" data-i="${i}" tabindex="0"><i class="fb inc" style="--h:${Math.max(0, b.income) / max * 100}%;--d:${i * 55}ms"></i><i class="fb exp" style="--h:${Math.max(0, b.expenses) / max * 100}%;--d:${i * 55 + 140}ms"></i></div>`).join('')}</div>
      <svg class="fsvg" aria-hidden="true"></svg><div class="ftip"></div></div>
    <div class="fxaxis" style="--n:${n}">${s.map((b) => `<span><i>${esc(finBucketLabel(b, n))}</i></span>`).join('')}</div></div>`;
}
// x-axis: show every k-th label, counting back from the newest bar so the current period is always labelled, with k chosen so labels never touch.
function finThinAxis() {
  const ax = $('.fxaxis'); if (!ax) return; const spans = $$('span', ax), n = spans.length; if (!n || !ax.clientWidth) return;
  spans.forEach((s) => s.classList.remove('off', 'edge-s', 'edge-e'));
  const per = ax.clientWidth / n, widest = Math.max(...spans.map((s) => s.firstElementChild.offsetWidth)) + 10, k = Math.max(1, Math.ceil(widest / per));
  spans.forEach((s, i) => { if ((n - 1 - i) % k) s.classList.add('off'); });
  // a label wider than its bar would spill past the chart's edge: pin the outermost ones inside instead of centring them
  spans.forEach((s, i) => { if (s.classList.contains('off')) return; const spill = (s.firstElementChild.offsetWidth - per) / 2; if (spill <= 0) return;
    if (i * per < spill) s.classList.add('edge-s'); else if ((n - 1 - i) * per < spill) s.classList.add('edge-e'); });
  // final check from the newest backwards: drop any label that would still touch the one after it (the newest always stays)
  let next = null; for (let i = n - 1; i >= 0; i--) { const s = spans[i]; if (s.classList.contains('off')) continue; const r = s.firstElementChild.getBoundingClientRect();
    if (next && r.right + 6 > next.left) { s.classList.add('off'); continue; } next = r; }
}
function finHideTip() { $$('.ftip.on').forEach((t) => t.classList.remove('on')); }
function finPaint(d, enter) {
  const T = finT(), cur = d.currency, t = d.totals, b = d.balances, f = (v) => finInt(v); FIN.data = d;
  const dInc = finPct(t.income, t.prev_income), dExp = finPct(t.expenses, t.prev_expenses), dCash = finPct(d.cash.now, d.cash.start), rangeOpts = ['7d', '4w', '12w', '12m'];
  const scopeOpts = `<option value="">${T.whole}</option>` + (FIN.ccs || []).map((c) => `<option value="${c.id}" ${String(FIN.scope) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  // Cash & bank is a company-wide balance compared with the start of the period, so it says so (and ignores the project/sector filter).
  const stat = (label, val, delta, note = T.vsPrev) => `<div class="fstat"><div class="fstat-l">${label}</div><div class="fstat-v"><small>${esc(cur)}</small><span data-fc="${val}">0</span></div>${delta}<div class="fstat-s">${esc(note)}</div></div>`;
  const cards = [['bank', '1232', b.bank, T.bank], ['cash', '1231', b.cash, T.cash], ['recv', '1221 · 1222', b.receivables, T.recv], ['pay', '2111 · 2112', b.payables, T.pay]];
  const nm = (x) => (x.other ? T.other : finLang() === 'en' && x.name_en ? x.name_en : x.name), seg = (list) => list.length ? `<div class="fseg-bar">${list.map((x, i) => `<i class="c${i + 1}" style="--w:${x.pct}%;--d:${i * 90}ms" title="${esc(nm(x))} ${x.pct}%"></i>`).join('')}</div><div class="flegend">${list.map((x, i) => `<div><i class="c${i + 1}"></i><span>${esc(nm(x))}</span><b>${x.pct}%</b></div>`).join('')}</div>` : `<div class="fempty">${T.nothing}</div>`;
  const maxHeat = Math.max(1, ...d.heat.map((h) => h.count)), cell = (h, i) => { const r = h.count / maxHeat; return `<i class="fh i${h.count ? (r < .25 ? 1 : r < .5 ? 2 : r < .75 ? 3 : 4) : 0}" style="--d:${Math.floor(i / 7) * 22 + (i % 7) * 14}ms" title="${esc(finDate(h.date, { day: 'numeric', month: 'short' }))} — ${h.count} ${T.entriesWord}"></i>`; };
  const att = (a) => { const txt = a.type === 'verify' ? T.aVerify(a.n) : a.type === 'returned' ? T.aReturned(a.n) : a.type === 'budget' ? T.aBudget(a) : a.type === 'burn' ? T.aBurn(a) : a.type === 'vat' ? T.aVat(a, f) : a.type === 'norevenue' ? T.aNoRev(a) : T.aImb(); const bad = ['budget', 'imbalance', 'returned'].includes(a.type);
    return `<a class="fatt-row ${bad ? 'bad' : ''}" href="#/finance/${a.to}" ${a.id ? `data-fin-focus="${a.id}"` : ''}><i></i><span>${esc(txt)}</span>${ico('arrow')}</a>`; };
  const bud = (x) => { const used = Math.min(100, x.used_pct || 0), cls = x.used_pct >= 100 ? 'over' : x.used_pct >= 90 ? 'hot' : ''; return `<a class="fbrow" href="#/finance/projects" data-fin-focus="${x.id}"><div class="fbrow-top"><b>${esc(x.name)}</b><span class="${cls}">${x.used_pct}% ${T.used}</span></div>
      <div class="fpbar"><i class="${cls}" style="--w:${used}%"></i>${x.progress != null ? `<u style="--w:${x.progress}%" title="${T.workDone} ${x.progress}%"></u>` : ''}</div>
      <div class="fbrow-bot"><span>${f(x.costs)} ${T.of} ${f(x.budget)}</span>${x.progress != null ? `<span>${T.workDone} ${x.progress}%</span>` : ''}</div></a>`; };
  const html = `<div class="fgrid ${enter ? '' : 'no-enter'}">
    <section class="fp fhero fin-in" style="--i:0"><div class="fhero-top"><div><div class="flabel">${T.netResult} <span class="fchip ${t.net >= 0 ? 'pos' : 'neg'}">${t.net >= 0 ? T.profit : T.loss}</span></div>
      <div class="fbig"><small>${esc(cur)}</small><span data-fc="${t.net}" data-ff="${FIN.prevNet}">0</span></div><div class="fsmall">${esc(finDate(d.from))} – ${esc(finDate(d.to, { day: 'numeric', month: 'short', year: 'numeric' }))}</div></div>
      <div class="fctl"><select class="fsel" data-fin-range aria-label="range">${rangeOpts.map((r) => `<option value="${r}" ${FIN.range === r ? 'selected' : ''}>${T['r' + r]}</option>`).join('')}</select><select class="fsel" data-fin-scope aria-label="scope">${scopeOpts}</select>
        <div class="fseg"><button data-act="fin-chart" data-t="bar" class="${FIN.chart === 'bar' ? 'on' : ''}" title="${T.bars}">${ico('bar')}</button><button data-act="fin-chart" data-t="line" class="${FIN.chart === 'line' ? 'on' : ''}" title="${T.line}">${ico('ln')}</button></div></div></div>
      <div class="fhero-body"><div class="fchart-wrap"><div class="flegend-top"><span><i class="lg inc"></i>${T.lgIncome}</span><span><i class="lg exp"></i>${T.lgExpenses}</span></div>${finChartHtml(d, FIN.chart)}</div>
        <div class="fstats">${stat(T.income, t.income, finDelta(dInc, true))}${stat(T.expenses, t.expenses, finDelta(dExp, false))}${stat(T.cashBank, d.cash.now, finDelta(dCash, true), T.vsStart + (FIN.scope ? ' · ' + T.wholeNote : ''))}</div></div></section>
    <section class="fp fcards fin-in" style="--i:1"><div class="fp-head"><h3>${T.accounts}</h3><div class="fdeck-nav"><button data-act="fin-card" data-d="-1" aria-label="prev">‹</button><button data-act="fin-card" data-d="1" aria-label="next">›</button></div></div>
      <div class="fdeck">${cards.map(([k, num, val, title], i) => `<div class="fcard c${i}" data-i="${i}" data-act="fin-card" data-d="1"><div class="fcard-top"><span>${title}</span><span class="fcard-mk">MK</span></div><div class="fcard-num">···· ···· ${num}</div>
        <div class="fcard-amt"><small>${esc(cur)}</small><span data-fc="${val}">0</span></div><div class="fcard-bot"><span>${T.holder}</span><span>${T.asOf} ${esc(finDate(b.as_of))} · ${T.companyWide}</span></div></div>`).join('')}</div>
      <div class="fqa"><button data-act="new-entry">${ico('plus')}<span>${T.qaEntry}</span></button><a href="#/finance/journal">${ico('ck')}<span>${T.qaVerify}</span>${d.drafts ? `<em>${d.drafts}</em>` : ''}</a><a href="#/finance/trial">${ico('tb')}<span>${T.qaTrial}</span></a><a href="#/finance/pnl">${ico('pl')}<span>${T.qaPnl}</span></a><a href="#/finance/accounts">${ico('ac')}<span>${T.qaAcc}</span></a></div>
      <div class="fjump"><div class="flabel">${T.jump}</div><div class="favs">${d.projects.map((p, i) => `<a class="fav" href="#/finance/projects" data-fin-focus="${p.id}" title="${esc(p.name)}" style="--c:${esc(p.department_color)};--d:${i * 60}ms">${esc(finInitials(p.name))}</a>`).join('')}</div></div></section>
    <section class="fp fbud fin-in" style="--i:2"><div class="fp-head"><h3>${T.budgets}</h3><a class="flink" href="#/finance/projects">${T.toBoard}</a></div>${d.budgets.length ? `<div class="fbrows">${d.budgets.slice(0, 4).map(bud).join('')}</div>` : `<div class="fempty"><b>${T.noBudgets}</b><p>${T.setBudgets}</p></div>`}</section>
    <section class="fp fmix fin-in" style="--i:3"><div class="flabel">${T.revMix}</div>${seg(d.mix.revenue)}<div class="flabel" style="margin-top:20px">${T.expMix}</div>${seg(d.mix.expenses)}</section>
    <section class="fp fgauge fin-in" style="--i:4"><div class="fgauge-row"><div class="fring" data-v="${t.margin == null ? 0 : Math.max(0, Math.min(100, t.margin))}"><svg viewBox="0 0 120 120"><circle class="rt" cx="60" cy="60" r="46"/><circle class="rv" cx="60" cy="60" r="46"/></svg><div><span data-fc="${t.margin || 0}" data-fk="pct">0</span></div></div>
      <div><div class="flabel">${T.margin}</div><p class="fsmall">${T.marginNote}</p></div></div><div class="flabel" style="margin-top:18px">${T.ledgerAct} <small>· ${T.last12}</small></div><div class="fheat">${d.heat.map(cell).join('')}</div><div class="fheat-key"><span>${T.less}</span><i class="fh i0"></i><i class="fh i1"></i><i class="fh i2"></i><i class="fh i3"></i><i class="fh i4"></i><span>${T.more}</span></div></section>
    <section class="fp fatt fin-in" style="--i:5"><div class="fp-head"><h3>${T.needs}</h3></div>${d.attention.length ? d.attention.slice(0, 6).map(att).join('') : `<div class="fempty ok">${ico('ck')}<span>${T.allClear}</span></div>`}</section>
    <section class="fp frec fin-in" style="--i:6"><div class="fp-head"><h3>${T.recent}</h3><a class="flink" href="#/finance/journal">${T.openJournal}</a></div>${d.recent.length ? d.recent.slice(0, 5).map((r, i) => `<a class="frow" href="#/finance/journal" style="--d:${i * 50}ms"><i class="fdot"></i><div><b>${esc(r.memo || '—')}</b><small>${esc(finDate(r.date, { day: 'numeric', month: 'short', year: 'numeric' }))}${r.cost_center ? ' · ' + esc(r.cost_center) : ''} · #${r.entry_no}</small></div><span class="famt">${fmtMoney(r.total)}</span></a>`).join('') : `<div class="fempty">${T.noEntries}</div>`}</section></div>`;
  $('#fin-body').innerHTML = html; FIN.prevNet = t.net;
  const q = $('#fin-queue'); if (q) { q.classList.toggle('hide', !d.drafts); $('#fin-queue-n').textContent = d.drafts; }
  finAfterPaint();
}
function finAfterPaint() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, root = $('#fin-body'); if (!root) return;
  $$('[data-fc]', root).forEach((el) => { const to = Number(el.dataset.fc), from = el.dataset.ff !== undefined ? Number(el.dataset.ff) : 0, pct = el.dataset.fk === 'pct', show = (v) => (el.textContent = pct ? v.toFixed(1) + '%' : finInt(v));
    if (reduce || from === to) return show(to); const t0 = performance.now(), dur = 1000; (function tick(now) { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); show(from + (to - from) * e); if (p < 1) requestAnimationFrame(tick); })(t0); });
  requestAnimationFrame(() => requestAnimationFrame(() => { $$('.fseg-bar i, .fpbar i, .fpbar u', root).forEach((i) => i.classList.add('go')); const r = $('.fring', root); if (r) { r.style.setProperty('--vv', r.dataset.v); r.classList.add('go'); } }));
  finDeal(); if (FIN.chart === 'line') finDrawLines(true); finThinAxis();
  $$('.fcol', root).forEach((c) => { const show = () => finTip(c); c.addEventListener('mouseenter', show); c.addEventListener('focus', show); c.addEventListener('mouseleave', finHideTip); c.addEventListener('blur', finHideTip); });
  const ch = $('.fchart', root); if (ch) { let t; ch.addEventListener('mouseleave', finHideTip); ch.addEventListener('pointerleave', finHideTip); ch.addEventListener('pointercancel', finHideTip);
    ch.addEventListener('touchend', () => { clearTimeout(t); t = setTimeout(() => { finHideTip(); if (ch.contains(document.activeElement)) document.activeElement.blur(); }, 1600); }, { passive: true }); }
}
function finDeal() { const n = 4; $$('.fcard').forEach((c) => { const o = (Number(c.dataset.i) - FIN.card + n) % n; c.style.setProperty('--o', o); c.classList.toggle('front', o === 0); }); }
function finTip(col) {
  const T = finT(), d = FIN.data, i = Number(col.dataset.i), b = d.series[i], tip = $('.ftip'), plot = $('.fplot'); if (!b) return;
  tip.innerHTML = `<div class="tt">${esc(b.kind === 'week' ? `${finDate(b.from)} – ${finDate(b.to)}` : finBucketLabel(b, 1))}</div><div class="tr"><i class="lg inc"></i><span>${T.lgIncome}</span><b>${fmtMoney(b.income)}</b></div><div class="tr"><i class="lg exp"></i><span>${T.lgExpenses}</span><b>${fmtMoney(b.expenses)}</b></div><div class="tr net ${b.net >= 0 ? 'pos' : 'neg'}"><i></i><span>${T.net}</span><b>${fmtMoney(b.net)}</b></div>`;
  const w = plot.clientWidth, x = (i + .5) * w / d.series.length, tw = 190; tip.style.left = Math.max(tw / 2, Math.min(w - tw / 2, x)) + 'px'; tip.style.top = Math.max(0, plot.clientHeight * (1 - Math.max(b.income, b.expenses) / Number($('.fchart').dataset.max)) - 8) + 'px'; tip.classList.add('on');
}
function finSmooth(pts) { if (pts.length < 2) return ''; let d = `M${pts[0][0]},${pts[0][1]}`; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2; d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`; } return d; }
function finDrawLines(animate) {
  const c = $('.fchart'), svg = c && $('.fsvg', c), d = FIN.data; if (!svg || !d) return; const plot = $('.fplot', c), w = plot.clientWidth, h = plot.clientHeight, n = d.series.length, max = Number(c.dataset.max); if (!w || !h) return;
  const pt = (v, i) => [(i + .5) * w / n, h - Math.max(0, v) / max * h], A = d.series.map((b, i) => pt(b.income, i)), E = d.series.map((b, i) => pt(b.expenses, i)), pa = finSmooth(A), pe = finSmooth(E);
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.innerHTML = `<defs><linearGradient id="fga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--gold)" stop-opacity=".28"/><stop offset="1" stop-color="var(--gold)" stop-opacity="0"/></linearGradient></defs>
    <path class="area" d="${pa} L${A[A.length - 1][0]},${h} L${A[0][0]},${h} Z" fill="url(#fga)"/><path class="ln exp" d="${pe}"/><path class="ln inc" d="${pa}"/>${A.map((p, i) => `<circle class="dot inc" cx="${p[0]}" cy="${p[1]}" r="4.5" style="--d:${500 + i * 45}ms"/>`).join('')}${E.map((p, i) => `<circle class="dot exp" cx="${p[0]}" cy="${p[1]}" r="3.5" style="--d:${560 + i * 45}ms"/>`).join('')}`;
  $$('.ln', svg).forEach((p) => { const L = p.getTotalLength(); p.style.strokeDasharray = L; p.style.strokeDashoffset = animate ? L : 0; if (animate) { p.getBoundingClientRect(); requestAnimationFrame(() => { p.style.transition = 'stroke-dashoffset 1.2s var(--ease)'; p.style.strokeDashoffset = 0; }); } });
  svg.classList.toggle('draw', !!animate);
}
addEventListener('resize', (() => { let t; return () => { finHideTip(); clearTimeout(t); t = setTimeout(() => { if (!$('.fchart')) return; finThinAxis(); if (FIN.chart === 'line') finDrawLines(false); }, 150); }; })());
addEventListener('scroll', finHideTip, { passive: true, capture: true });
document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.matches('[data-fin-range]')) { finHideTip(); FIN.range = t.value; await finLoadOverview(false); }
  if (t.matches('[data-fin-scope]')) { finHideTip(); FIN.scope = t.value; await finLoadOverview(false); }
});
document.addEventListener('click', (ev) => { const a = ev.target.closest('[data-fin-focus]'); if (a) FIN.focus = Number(a.dataset.finFocus); });

// ---------- project board: every DentFlow project as a cost center, spend against site progress
async function finLoadBoard() {
  const T = finT(), my = ++FIN.seq; if (!$('#fin-body')) return;
  try {
    const d = await api.get('/api/fin/projects'), cur = d.currency, f = finInt, canSet = canAccPost();
    const el = $('#fin-body'); if (my !== FIN.seq || !el) return;
    const card = (p, i) => { const used = p.used_pct, over = used != null && used >= 100, hot = used != null && used >= 90, cls = over ? 'over' : hot ? 'hot' : '', ahead = used != null && p.progress != null && used - p.progress >= 25;
      return `<article class="fp fpc fin-in" id="fpc-${p.id}" data-id="${p.id}" style="--i:${Math.min(i, 9)}"><div class="fpc-head"><div><h3>${esc(p.name)}</h3><p>${esc(p.doctor || '')}</p></div><span class="fphase"><i style="background:${esc(p.department_color)}"></i>${T.phase[p.phase]}</span></div>
        <div class="fpc-bars"><div class="fbrow-top"><span>${T.tBudget}</span><span class="${cls}">${p.budget > 0 ? `${used}% ${T.used}` : T.noBudget}</span></div><div class="fpbar"><i class="${cls}" style="--w:${Math.min(100, used || 0)}%"></i>${p.progress != null ? `<u style="--w:${p.progress}%"></u>` : ''}</div>
          <div class="fbrow-bot"><span>${p.budget > 0 ? `${f(p.costs)} ${T.of} ${f(p.budget)}` : ''}</span>${p.progress != null ? `<span>${T.workDone} ${p.progress}%</span>` : ''}</div>${ahead ? `<div class="fwarn">${T.costAhead}</div>` : ''}</div>
        <div class="fpc-nums"><div><small>${T.tRevenue}</small><b>${f(p.revenue)}</b></div><div><small>${T.tCosts}</small><b>${f(p.costs)}</b></div><div><small>${T.tMargin}</small><b class="${p.net < 0 ? 'neg' : ''}">${p.margin == null ? '—' : p.margin + '%'}</b></div><div><small>${T.tDeposits}</small><b>${f(p.deposits)}</b></div><div><small>${T.tOwed}</small><b>${f(p.receivable)}</b></div></div>
        ${canSet ? `<button class="fbtn ghost sm" data-act="fin-budget" data-id="${p.id}" data-name="${esc(p.name)}" data-v="${p.budget}">${p.budget > 0 ? T.editBudget : T.setBudget}</button>` : ''}</article>`; };
    const stat = (l, v) => `<div class="fp fstat fin-in"><div class="fstat-l">${l}</div><div class="fstat-v"><small>${esc(cur)}</small><span data-fc="${v}">0</span></div></div>`;
    el.innerHTML = `<div class="fgrid"><div class="fboard-top">${stat(T.totalBudget, d.totals.budget)}${stat(T.tRevenue, d.totals.revenue)}${stat(T.tCosts, d.totals.costs)}${stat(T.sector + ' · ' + T.tRevenue, d.sector.revenue)}</div></div>
      <div class="fboard">${d.projects.length ? d.projects.map(card).join('') : `<div class="fp">${empty(T.noProjects)}</div>`}</div>`;
    finAfterPaint();
    if (FIN.focus) { const c = $('#fpc-' + FIN.focus); FIN.focus = null; if (c) { c.scrollIntoView({ block: 'center', behavior: 'smooth' }); c.classList.add('pulse'); setTimeout(() => c.classList.remove('pulse'), 2400); } }
  } catch (e) { const el = $('#fin-body'); if (my === FIN.seq && el) el.innerHTML = `<div class="fp">${empty('Could not load', esc(e.message))}</div>`; }
}
ACT['fin-budget'] = (el) => { const T = finT(), h = `<h2>${T.setBudget}</h2><p class="lead">${esc(el.dataset.name)} — ${T.budgetLead}</p><form data-form="fin-budget"><input type="hidden" name="id" value="${esc(el.dataset.id)}">
  <label class="field"><span>${T.tBudget}</span><input class="input num" name="budget" type="number" min="0" step="any" inputmode="decimal" value="${Number(el.dataset.v) || ''}" placeholder="0" autofocus required></label><div class="form-error"></div>
  <div class="form-actions"><button class="btn" type="button" data-act="modal-close">${T.cancel}</button><button class="btn primary" type="submit">${T.save}</button></div></form>`; modal(finLang() === 'ar' ? rtl(h) : h); };
FORM['fin-budget'] = async (f, d) => { await api.patch(`/api/fin/projects/${d.id}/budget`, { budget: d.budget }); after(finT().save + ' ✓'); };
