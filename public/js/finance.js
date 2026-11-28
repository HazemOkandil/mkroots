/* MK Roots Finance: the finance board. It runs inside DentFlow (same sign-in, same database), reads the posted ledger and uses
   DentFlow's own look (flat panels, status badges, .progress, tables in .tbl-wrap; spec §5, §7.5).
   It registers VIEWS.finance and HOOKS.leaveFinance (DentFlow's own accounting screens go back to Arabic when you leave Finance). */
import { S, UI, VIEWS, HOOKS, ACT, FORM, api, $, $$, modal, reload, after, empty, isOversight, homeParts } from './core.js';
import { esc, fmtMoney, stripBidi, icon, accDate, APP_NAME } from './format.js';
import { accountingView, accLang, rtl, canAccPost, ccText, ccHtml, ccSorted } from './accounting.js';

// The app's name stays in Latin letters on the Arabic screens, marked .latin-ok like other Latin names (C12). T.back and
// T.boardSub are written into the page as markup.
const APP_LATIN = `<span class="latin-ok" dir="ltr">${APP_NAME}</span>`;

const FIN = { range: '12w', scope: '', chart: 'bar', data: null, ccs: null, focus: null, seq: 0 };
const FIN_T = {
  en: { brandSub: 'Finance', nav_overview: 'Overview', nav_projects: 'Project board', nav_journal: 'Journal', nav_accounts: 'Chart of accounts', nav_trial: 'Trial balance', nav_pnl: 'Profit & loss',
    back: `Back to ${APP_NAME}`, lang: 'Language', newEntry: 'New entry', queue: 'awaiting verification', open: 'Open', loading: 'Loading…', loadFail: 'Could not load',
    overviewSub: 'Live from the posted ledger', netResult: 'Net result', profit: 'Profit', loss: 'Loss', income: 'Total income', expenses: 'Total expenses', cashBank: 'Cash & bank', vsPrev: 'vs previous period', vsStart: 'vs start of period', wholeNote: 'whole company',
    r7d: 'Last 7 days', r4w: 'Last 4 weeks', r12w: 'Last 12 weeks', r12m: 'Last 12 months', whole: 'Whole company', period: 'Period', costCenter: 'Cost center', jumpPick: 'Choose a project…', chartType: 'Chart type', bars: 'Bars', line: 'Line', lgIncome: 'Income', lgExpenses: 'Expenses', net: 'Net',
    accounts: 'Your accounts', accNo: 'No.', accName: 'Account', accBal: 'Balance', bank: 'Bank', cash: 'Cash box', recv: 'Customers owe you', pay: 'You owe suppliers', asOf: 'As of', companyWide: 'company-wide', jump: 'Jump to a project',
    budgets: 'Project budgets', used: 'used', of: 'of', noBudgets: 'No budgets set yet', setBudgets: 'Set budgets on the project board to track spend against site progress.', toBoard: 'Open project board', workDone: 'work done',
    revMix: 'Where income comes from', expMix: 'Where money goes', nothing: 'Nothing posted in this period', other: 'Other', margin: 'Gross margin', marginNote: 'Income minus cost of sales',
    needs: 'Needs attention', allClear: 'All clear — nothing needs you right now', recent: 'Recent entries', noEntries: 'No posted entries yet', openJournal: 'Open journal',
    aVerify: (n) => `${n} ${n === 1 ? 'entry' : 'entries'} awaiting verification`, aReturned: (n) => `${n} returned for changes`, aBudget: (a) => `${a.name} has used ${a.pct}% of its budget`,
    aBurn: (a) => `${a.name}: ${a.used}% of budget spent, work ${a.progress}% done`, aVat: (a, f) => `VAT payable ${f(a.amount)}`, aNoRev: (a) => `${a.name} has costs but nothing invoiced yet`, aImb: () => 'Trial balance is out of balance',
    boardTitle: 'Project board', boardSub: `Every ${APP_NAME} project is a cost center — set a budget and watch spend against site progress`, tBudget: 'Budget', tRevenue: 'Revenue', tCosts: 'Costs', tMargin: 'Margin', tDeposits: 'Deposits held', tOwed: 'Owed by client',
    setBudget: 'Set budget', editBudget: 'Edit budget', budgetLead: 'The amount you expect to spend on this project. Costs booked are compared with it and with the site progress.', save: 'Save', cancel: 'Cancel', sector: 'Medical Devices sector', noProjects: 'No projects yet',
    costAhead: 'Costs are ahead of site progress', onTrack: 'On track', over: 'Over budget', noBudget: 'No budget', phase: { brief: 'Brief', in_progress: 'In progress', review: 'Review', delivered: 'Delivered' }, totalBudget: 'Total budgets' },
  ar: { brandSub: 'المالية', nav_overview: 'نظرة عامة', nav_projects: 'لوحة المشروعات', nav_journal: 'دفتر اليومية', nav_accounts: 'شجرة الحسابات', nav_trial: 'ميزان المراجعة', nav_pnl: 'قائمة الدخل',
    back: `العودة إلى ${APP_LATIN}`, lang: 'اللغة', newEntry: 'قيد جديد', queue: 'في انتظار المراجعة', open: 'فتح', loading: 'جارٍ التحميل…', loadFail: 'تعذّر التحميل',
    overviewSub: 'مباشرة من القيود المرحّلة', netResult: 'صافي النتيجة', profit: 'ربح', loss: 'خسارة', income: 'إجمالي الإيرادات', expenses: 'إجمالي المصروفات', cashBank: 'النقدية والبنوك', vsPrev: 'مقارنة بالفترة السابقة', vsStart: 'مقارنة ببداية الفترة', wholeNote: 'الشركة بالكامل',
    r7d: 'آخر 7 أيام', r4w: 'آخر 4 أسابيع', r12w: 'آخر 12 أسبوعاً', r12m: 'آخر 12 شهراً', whole: 'الشركة بالكامل', period: 'الفترة', costCenter: 'مركز التكلفة', jumpPick: 'اختر مشروعاً…', chartType: 'نوع الرسم', bars: 'أعمدة', line: 'خط', lgIncome: 'الإيرادات', lgExpenses: 'المصروفات', net: 'الصافي',
    accounts: 'حساباتك', accNo: 'الرقم', accName: 'الحساب', accBal: 'الرصيد', bank: 'البنوك', cash: 'الخزينة', recv: 'مستحق من العملاء', pay: 'مستحق للموردين', asOf: 'حتى', companyWide: 'على مستوى الشركة', jump: 'انتقل إلى مشروع',
    budgets: 'موازنات المشروعات', used: 'مستخدم', of: 'من', noBudgets: 'لم تُحدَّد موازنات بعد', setBudgets: 'حدّد الموازنات من لوحة المشروعات لمتابعة المصروف مقابل تقدّم العمل بالموقع.', toBoard: 'فتح لوحة المشروعات', workDone: 'الإنجاز',
    revMix: 'مصدر الإيرادات', expMix: 'أين تذهب الأموال', nothing: 'لا توجد حركة في هذه الفترة', other: 'أخرى', margin: 'هامش الربح الإجمالي', marginNote: 'الإيرادات ناقص تكلفة المبيعات',
    needs: 'يحتاج انتباهك', allClear: 'كل شيء سليم — لا شيء يحتاجك الآن', recent: 'آخر القيود', noEntries: 'لا توجد قيود مرحّلة بعد', openJournal: 'فتح دفتر اليومية',
    aVerify: (n) => `${n} قيد في انتظار المراجعة`, aReturned: (n) => `${n} قيد أُعيد للتعديل`, aBudget: (a) => `${a.name} استهلك ${a.pct}% من موازنته`,
    aBurn: (a) => `${a.name}: صُرف ${a.used}% من الموازنة والإنجاز ${a.progress}%`, aVat: (a, f) => `ضريبة قيمة مضافة مستحقة ${f(a.amount)}`, aNoRev: (a) => `${a.name} عليه تكاليف ولم تُصدر له فواتير بعد`, aImb: () => 'ميزان المراجعة غير متوازن',
    boardTitle: 'لوحة المشروعات', boardSub: `كل مشروع في ${APP_LATIN} هو مركز تكلفة — حدّد موازنة وتابع المصروف مقابل تقدّم العمل`, tBudget: 'الموازنة', tRevenue: 'الإيرادات', tCosts: 'التكاليف', tMargin: 'الهامش', tDeposits: 'دفعات مقدمة', tOwed: 'مستحق على العميل',
    setBudget: 'تحديد الموازنة', editBudget: 'تعديل الموازنة', budgetLead: 'المبلغ الذي تتوقع إنفاقه على هذا المشروع. تُقارَن به التكاليف المسجلة وتقدّم العمل بالموقع.', save: 'حفظ', cancel: 'إلغاء', sector: 'قطاع الأجهزة الطبية', noProjects: 'لا توجد مشروعات بعد',
    costAhead: 'التكاليف تسبق تقدّم العمل', onTrack: 'ضمن المسار', over: 'تجاوز الموازنة', noBudget: 'بلا موازنة', phase: { brief: 'التمهيد', in_progress: 'قيد التنفيذ', review: 'المراجعة', delivered: 'تم التسليم' }, totalBudget: 'إجمالي الموازنات' },
};
// Finance keeps one setting in the browser (the language). A browser that refuses storage (a locked-down profile, blocked
// site data) must never stop the board from opening, so every access is guarded.
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* not remembered; the board still works */ } },
};
const finLang = () => { const v = store.get('df_fin_lang'); return v === 'ar' || v === 'en' ? v : S.me && !isOversight() ? 'ar' : 'en'; };
// Finance has one look since 1.2. A theme picked in 1.1 is still stored in some browsers: forget it, so it can never come back.
const finTheme = () => { try { localStorage.removeItem('df_fin_theme'); } catch { /* storage refused: nothing to clear */ } return 'gold'; };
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
const finBucketLabel = (b, n) => (b.kind === 'day' ? finDate(b.from, { weekday: 'short' }) : b.kind === 'month' ? finDate(b.from, { month: 'short' }) : n > 6 ? stripBidi(finDate(b.from, { day: 'numeric', month: 'numeric' })) : finDate(b.from));
const finInitials = (n) => ([...(String(n).match(/[\p{L}\p{N}]+/gu) || ['?'])].slice(0, 2).map((w) => [...w][0]).join('') || '?').toUpperCase();
// a change against the previous period, as a signed percentage: green when it is good news, red when it is not.
// .num makes it a left-to-right island, so Arabic shows "+171.2%" and not "171.2%+".
const finDelta = (pct, goodUp) => { if (pct == null) return ''; const up = pct >= 0, good = up === goodUp; return `<span class="fdelta num ${good ? 'good' : 'bad'}">${up ? '+' : '−'}${Math.abs(pct).toFixed(1)}%</span> `; };
// budget use: 90% and over is a warning (amber), 100% and over a problem (red)
const finBudCls = (used) => (used != null && used >= 100 ? 'over' : used != null && used >= 90 ? 'hot' : '');
// "483,600 of 780,000" and "work done 44%": each number is its own left-to-right island, so Arabic keeps the words in order
const finOf = (a, b, T) => `<span><span class="num">${finInt(a)}</span> ${T.of} <span class="num">${finInt(b)}</span></span>`;
const finDone = (pct, T) => `<span>${T.workDone} <span class="num">${pct}%</span></span>`;
const PHASE_BADGE = { brief: 'st-brief', in_progress: 'st-progress', review: 'st-waiting', delivered: 'st-done' };
const finSkeleton = () => `<div class="fgrid no-enter"><div class="fp fhero fsk"></div><div class="fp faccts fsk"></div><div class="fp fbud fsk"></div><div class="fp fmix fsk"></div><div class="fp fgauge fsk"></div></div>`;

// ---------- shell
async function viewFinance(sub) {
  if (!sub || sub === 'orders') {
    HOOKS.leaveFinance?.();
    return UI.financeDesk(sub);
  }
  const lang = finLang(), T = FIN_T[lang]; document.documentElement.dataset.fin = finTheme(); accLang(lang);
  const legacy = ['journal', 'accounts', 'trial', 'pnl']; let body, job = null, title = T['nav_' + sub] || T.nav_overview, subline = '';
  if (sub === 'projects') { body = `<div id="fin-body">${finSkeleton()}</div>`; job = finLoadBoard; subline = T.boardSub; }
  else if (legacy.includes(sub)) { S.accSub = sub; body = `<div class="fin-legacy">${await accountingView({}, sub)}</div>`; }
  else { sub = 'overview'; body = `<div id="fin-body">${finSkeleton()}</div>`; job = finLoadOverview; title = T.nav_overview; subline = T.overviewSub; }
  const nav = ['overview', 'projects', 'journal', 'accounts', 'trial', 'pnl'];
  // each language is named in its own words ("English" stays English on the Arabic screen), so it is marked as such
  const langBtn = (v, label) => `<button type="button" data-act="fin-lang" data-v="${v}" lang="${v}" class="${lang === v ? 'on' : ''}${v === 'en' ? ' latin-ok' : ''}" aria-pressed="${lang === v}">${label}</button>`;
  const html = `<div class="fin" dir="${lang === 'ar' ? 'rtl' : 'ltr'}" lang="${lang}">
    <aside class="fin-side"><a class="brand fin-brand" href="#/finance"><img src="${S.branding.logo || '/mk-monogram.svg'}" alt=""><span class="fin-brand-t"><b class="latin-ok" dir="auto">${esc(S.branding.name)}</b><small>${T.brandSub}</small></span></a>
      <nav class="fin-nav" aria-label="${T.brandSub}">${nav.map((k) => `<a class="nav ${sub === k ? 'active' : ''}" href="#/finance/${k}"${sub === k ? ' aria-current="page"' : ''}><span>${T['nav_' + k]}</span></a>`).join('')}</nav>
      <a class="fin-queue hide" id="fin-queue" href="#/finance/journal"><b id="fin-queue-n">0</b><span>${T.queue}</span></a>
      <div class="fin-foot"><div class="fin-toggle" role="group" aria-label="${T.lang}">${langBtn('ar', 'العربية')}${langBtn('en', 'English')}</div>
        <a class="btn quiet fin-back" href="${'#/' + homeParts().join('/')}">${icon('arrow-left', { dir: true })}<span>${T.back}</span></a></div></aside>
    <main class="fin-main"><header class="fin-top"><div class="fin-title"><h1>${title}</h1>${subline ? `<p class="fin-sub">${subline}</p>` : ''}</div><div class="fin-top-r"><button type="button" class="btn primary" data-act="new-entry">${icon('plus')}<span>${T.newEntry}</span></button><span class="fin-user latin-ok" title="${esc(S.me.name)}">${esc(finInitials(S.me.name))}</span></div></header>${body}</main></div>`;
  return { fullPage: true, html, after: () => { if (job) job(); } };
}
ACT['fin-lang'] = (el) => { store.set('df_fin_lang', el.dataset.v); reload(); };
ACT['fin-chart'] = (el) => {
  FIN.chart = el.dataset.t; const c = $('.fchart'); if (!c) return; c.dataset.type = FIN.chart; const hero = c.closest('.fhero'); if (hero) hero.dataset.chart = FIN.chart;
  $$('[data-act=fin-chart]').forEach((b) => { b.classList.toggle('on', b === el); b.setAttribute('aria-pressed', String(b === el)); });
  if (FIN.chart === 'line') finDrawLines(); else { c.classList.remove('play'); void c.offsetWidth; c.classList.add('play'); }
};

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
  } catch (e) { if (my !== FIN.seq) return; const el = $('#fin-body'); if (el) el.innerHTML = `<div class="fp">${empty(finT().loadFail, esc(e.message))}</div>`; }
}
// one chart column for a screen reader: its period, then income, expenses and net in the page's language ("6 Oct – 12 Oct: Income 1,200.00, …")
const finPeriodName = (b) => stripBidi(b.kind === 'week' ? `${finDate(b.from)} – ${finDate(b.to, { day: 'numeric', month: 'short', year: 'numeric' })}` : b.kind === 'month' ? finDate(b.from, { month: 'long', year: 'numeric' }) : finDate(b.from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
const finColLabel = (b) => { const T = finT(), sep = finLang() === 'ar' ? '، ' : ', ';
  return `${finPeriodName(b)}: ${[[T.lgIncome, b.income], [T.lgExpenses, b.expenses], [T.net, b.net]].map(([w, v]) => `${w} ${fmtMoney(v)}`).join(sep)}`; };
function finChartHtml(d, type) {
  const s = d.series, n = s.length, { max, ticks } = finScale(Math.max(0, ...s.map((x) => Math.max(x.income, x.expenses))));
  return `<div class="fchart play" data-type="${type}" data-max="${max}"><div class="fyaxis">${ticks.map((v) => `<span style="bottom:${v / max * 100}%">${finCompact(v)}</span>`).join('')}</div>
    <div class="fplot">${[0, .25, .5, .75, 1].map((f) => `<i class="fgl" style="bottom:${f * 100}%"></i>`).join('')}
      <div class="fcols" style="--n:${n}">${s.map((b, i) => `<div class="fcol" data-i="${i}" tabindex="0" role="img" aria-label="${esc(finColLabel(b))}"><i class="fb inc" style="--h:${Math.max(0, b.income) / max * 100}%"></i><i class="fb exp" style="--h:${Math.max(0, b.expenses) / max * 100}%"></i></div>`).join('')}</div>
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
  const scopeOpts = `<option value="">${T.whole}</option>` + ccSorted(FIN.ccs).map((c) => `<option value="${c.id}"${c.kind === 'project' ? ' class="latin-ok"' : ''} ${String(FIN.scope) === String(c.id) ? 'selected' : ''}>${esc(ccText(c.name, FIN.ccs))}</option>`).join('');
  // Cash & bank is a company-wide balance compared with the start of the period, so it says so (and ignores the project/sector filter).
  const stat = (label, val, delta, note = T.vsPrev) => `<div class="fstat"><div class="fstat-l">${label}</div><div class="fstat-v"><small>${esc(cur)}</small><span class="num">${f(val)}</span></div><div class="fstat-s">${delta}${esc(note)}</div></div>`;
  const accts = [['1232', b.bank, T.bank], ['1231', b.cash, T.cash], ['1221 · 1222', b.receivables, T.recv], ['2111 · 2112', b.payables, T.pay]];
  const nm = (x) => (x.other ? T.other : finLang() === 'en' && x.name_en ? x.name_en : x.name), seg = (list) => list.length ? `<div class="fseg-bar">${list.map((x, i) => `<i class="c${i + 1}" style="width:${x.pct}%" title="${esc(nm(x))} ${x.pct}%"></i>`).join('')}</div><div class="flegend">${list.map((x, i) => `<div><i class="c${i + 1}"></i><span>${esc(nm(x))}</span><b class="num">${x.pct}%</b></div>`).join('')}</div>` : `<div class="fempty">${T.nothing}</div>`;
  const att = (a) => { const txt = a.type === 'verify' ? T.aVerify(a.n) : a.type === 'returned' ? T.aReturned(a.n) : a.type === 'budget' ? T.aBudget(a) : a.type === 'burn' ? T.aBurn(a) : a.type === 'vat' ? T.aVat(a, f) : a.type === 'norevenue' ? T.aNoRev(a) : T.aImb(); const bad = ['budget', 'imbalance', 'returned'].includes(a.type);
    return `<a class="fatt-row ${bad ? 'bad' : ''}" href="#/finance/${a.to}" ${a.id ? `data-fin-focus="${a.id}"` : ''}><i></i><span>${esc(txt)}</span>${icon('chevron-right', { dir: true })}</a>`; };
  const bud = (x) => { const used = Math.min(100, x.used_pct || 0), cls = finBudCls(x.used_pct); return `<a class="fbrow" href="#/finance/projects" data-fin-focus="${x.id}"><div class="fbrow-top"><b>${esc(x.name)}</b><span class="${cls}">${x.used_pct}% ${T.used}</span></div>
      <div class="progress ${cls}"><i style="width:${used}%"></i></div>
      <div class="fbrow-bot">${finOf(x.costs, x.budget, T)}${x.progress != null ? finDone(x.progress, T) : ''}</div></a>`; };
  const margin = t.margin == null ? null : Number(t.margin);
  const html = `<div class="fgrid ${enter ? '' : 'no-enter'}">
    <section class="fp fhero" data-chart="${FIN.chart}"><div class="fhero-top"><div><div class="flabel">${T.netResult} <span class="badge ${t.net >= 0 ? 'st-done' : 'st-problem'}">${t.net >= 0 ? T.profit : T.loss}</span></div>
      <div class="fbig"><small>${esc(cur)}</small><span class="num">${f(t.net)}</span></div><div class="fsmall">${esc(finDate(d.from))} – ${esc(finDate(d.to, { day: 'numeric', month: 'short', year: 'numeric' }))}</div></div>
      <div class="fctl"><select class="select fsel" data-fin-range aria-label="${T.period}">${rangeOpts.map((r) => `<option value="${r}" ${FIN.range === r ? 'selected' : ''}>${T['r' + r]}</option>`).join('')}</select><select class="select fsel" data-fin-scope aria-label="${T.costCenter}">${scopeOpts}</select>
        <div class="fseg" role="group" aria-label="${T.chartType}">${[['bar', T.bars], ['line', T.line]].map(([k, l]) => `<button type="button" data-act="fin-chart" data-t="${k}" class="${FIN.chart === k ? 'on' : ''}" aria-pressed="${FIN.chart === k}">${l}</button>`).join('')}</div></div></div>
      <div class="fhero-body"><div class="fchart-wrap"><div class="flegend-top"><span><i class="lg inc"></i>${T.lgIncome}</span><span><i class="lg exp"></i>${T.lgExpenses}</span></div>${finChartHtml(d, FIN.chart)}</div>
        <div class="fstats">${stat(T.income, t.income, finDelta(dInc, true))}${stat(T.expenses, t.expenses, finDelta(dExp, false))}${stat(T.cashBank, d.cash.now, finDelta(dCash, true), T.vsStart + (FIN.scope ? ' · ' + T.wholeNote : ''))}</div></div></section>
    <section class="fp faccts"><div class="fp-head"><h3>${T.accounts}</h3><span class="fsmall">${T.asOf} ${esc(finDate(b.as_of))} · ${T.companyWide} · ${esc(cur)}</span></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>${T.accNo}</th><th>${T.accName}</th><th class="right">${T.accBal}</th></tr></thead>
        <tbody>${accts.map(([num, val, name]) => `<tr><td class="num">${num}</td><td>${name}</td><td class="right num">${f(val)}</td></tr>`).join('')}</tbody></table></div>
      ${d.projects.length ? `<div class="fjump"><label class="flabel" for="fin-jump">${T.jump}</label><select class="select fsel" id="fin-jump" data-fin-jump aria-label="${T.jump}"><option value="">${T.jumpPick}</option>${d.projects.map((p) => `<option value="${p.id}" class="latin-ok">${esc(p.name)}</option>`).join('')}</select></div>` : ''}</section>
    <section class="fp fbud"><div class="fp-head"><h3>${T.budgets}</h3><a class="flink" href="#/finance/projects">${T.toBoard}</a></div>${d.budgets.length ? `<div class="fbrows">${d.budgets.slice(0, 4).map(bud).join('')}</div>` : `<div class="fempty"><b>${T.noBudgets}</b><p>${T.setBudgets}</p></div>`}</section>
    <section class="fp fmix"><div class="flabel">${T.revMix}</div>${seg(d.mix.revenue)}<div class="flabel mt-24">${T.expMix}</div>${seg(d.mix.expenses)}</section>
    <section class="fp fgauge"><div class="flabel">${T.margin}</div><div class="fbig"><span class="num">${margin == null ? '—' : margin.toFixed(1) + '%'}</span></div>
      <div class="progress"><i style="width:${margin == null ? 0 : Math.max(0, Math.min(100, margin))}%"></i></div><p class="fsmall">${T.marginNote}</p></section>
    <section class="fp fatt"><div class="fp-head"><h3>${T.needs}</h3></div>${d.attention.length ? d.attention.slice(0, 6).map(att).join('') : `<div class="fempty ok">${icon('check')}<span>${T.allClear}</span></div>`}</section>
    <section class="fp frec"><div class="fp-head"><h3>${T.recent}</h3><a class="flink" href="#/finance/journal">${T.openJournal}</a></div>${d.recent.length ? d.recent.slice(0, 5).map((r) => `<a class="frow" href="#/finance/journal"><i class="fdot"></i><div><b class="latin-ok" dir="auto">${esc(r.memo || '—')}</b><small>${accDate(r.date)}${r.cost_center ? ` · ${ccHtml(r.cost_center, FIN.ccs)}` : ''} · #${r.entry_no}</small></div><span class="famt num">${fmtMoney(r.total)}</span></a>`).join('') : `<div class="fempty">${T.noEntries}</div>`}</section></div>`;
  $('#fin-body').innerHTML = html;
  const q = $('#fin-queue'); if (q) { q.classList.toggle('hide', !d.drafts); $('#fin-queue-n').textContent = d.drafts; }
  finAfterPaint();
}
function finAfterPaint() {
  const root = $('#fin-body'); if (!root) return;
  if (FIN.chart === 'line') finDrawLines(); finThinAxis();
  $$('.fcol', root).forEach((c) => { const show = () => finTip(c); c.addEventListener('mouseenter', show); c.addEventListener('focus', show); c.addEventListener('mouseleave', finHideTip); c.addEventListener('blur', finHideTip); });
  const ch = $('.fchart', root); if (ch) { let t; ch.addEventListener('mouseleave', finHideTip); ch.addEventListener('pointerleave', finHideTip); ch.addEventListener('pointercancel', finHideTip);
    ch.addEventListener('touchend', () => { clearTimeout(t); t = setTimeout(() => { finHideTip(); if (ch.contains(document.activeElement)) document.activeElement.blur(); }, 1600); }, { passive: true }); }
}
function finTip(col) {
  const T = finT(), d = FIN.data, i = Number(col.dataset.i), b = d.series[i], tip = $('.ftip'), plot = $('.fplot'); if (!b) return;
  tip.innerHTML = `<div class="tt">${esc(b.kind === 'week' ? `${finDate(b.from)} – ${finDate(b.to)}` : finBucketLabel(b, 1))}</div><div class="tr"><i class="lg inc"></i><span>${T.lgIncome}</span><b class="num">${fmtMoney(b.income)}</b></div><div class="tr"><i class="lg exp"></i><span>${T.lgExpenses}</span><b class="num">${fmtMoney(b.expenses)}</b></div><div class="tr net ${b.net >= 0 ? 'pos' : 'neg'}"><i></i><span>${T.net}</span><b class="num">${fmtMoney(b.net)}</b></div>`;
  const w = plot.clientWidth, x = (i + .5) * w / d.series.length, tw = 190; tip.style.left = Math.max(tw / 2, Math.min(w - tw / 2, x)) + 'px'; tip.style.top = Math.max(0, plot.clientHeight * (1 - Math.max(b.income, b.expenses) / Number($('.fchart').dataset.max)) - 8) + 'px'; tip.classList.add('on');
}
function finSmooth(pts) { if (pts.length < 2) return ''; let d = `M${pts[0][0]},${pts[0][1]}`; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2; d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`; } return d; }
// The line view: income and expenses as two plain lines with their points (no fill, no glow); it fades in over the bars.
function finDrawLines() {
  const c = $('.fchart'), svg = c && $('.fsvg', c), d = FIN.data; if (!svg || !d) return; const plot = $('.fplot', c), w = plot.clientWidth, h = plot.clientHeight, n = d.series.length, max = Number(c.dataset.max); if (!w || !h) return;
  const pt = (v, i) => [(i + .5) * w / n, h - Math.max(0, v) / max * h], A = d.series.map((b, i) => pt(b.income, i)), E = d.series.map((b, i) => pt(b.expenses, i));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.innerHTML = `<path class="ln exp" d="${finSmooth(E)}"/><path class="ln inc" d="${finSmooth(A)}"/>${A.map((p) => `<circle class="dot inc" cx="${p[0]}" cy="${p[1]}" r="4"/>`).join('')}${E.map((p) => `<circle class="dot exp" cx="${p[0]}" cy="${p[1]}" r="3"/>`).join('')}`;
}
window.addEventListener('resize', (() => { let t; return () => { finHideTip(); clearTimeout(t); t = setTimeout(() => { if (!$('.fchart')) return; finThinAxis(); if (FIN.chart === 'line') finDrawLines(); }, 150); }; })());
window.addEventListener('scroll', finHideTip, { passive: true, capture: true });
document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.matches('[data-fin-range]')) { finHideTip(); FIN.range = t.value; await finLoadOverview(false); }
  if (t.matches('[data-fin-scope]')) { finHideTip(); FIN.scope = t.value; await finLoadOverview(false); }
  if (t.matches('[data-fin-jump]') && t.value) { FIN.focus = Number(t.value); location.hash = '#/finance/projects'; } // the board opens on that project's card
});
document.addEventListener('click', (ev) => { const a = ev.target.closest('[data-fin-focus]'); if (a) FIN.focus = Number(a.dataset.finFocus); });

// ---------- project board: every DentFlow project as a cost center, spend against site progress
async function finLoadBoard() {
  const T = finT(), my = ++FIN.seq; if (!$('#fin-body')) return;
  try {
    const d = await api.get('/api/fin/projects'), cur = d.currency, f = finInt, canSet = canAccPost();
    const el = $('#fin-body'); if (my !== FIN.seq || !el) return;
    const card = (p) => { const used = p.used_pct, cls = finBudCls(used), ahead = used != null && p.progress != null && used - p.progress >= 25;
      const flags = [cls === 'over' ? `<span class="badge st-problem">${T.over}</span>` : '', ahead ? `<span class="badge st-waiting">${T.costAhead}</span>` : ''].join('');
      return `<article class="fp fpc" id="fpc-${p.id}" data-id="${p.id}"><div class="fpc-head"><div class="fpc-name"><h3>${esc(p.name)}</h3><p>${esc(p.doctor || '')}</p></div><span class="badge ${PHASE_BADGE[p.phase] || 'st-brief'}">${T.phase[p.phase] || esc(p.phase)}</span></div>
        <div class="fpc-bars"><div class="fbrow-top"><span>${T.tBudget}</span><span class="${cls}">${p.budget > 0 ? `${used}% ${T.used}` : T.noBudget}</span></div><div class="progress ${cls}"><i style="width:${Math.min(100, used || 0)}%"></i></div>
          <div class="fbrow-bot">${p.budget > 0 ? finOf(p.costs, p.budget, T) : '<span></span>'}${p.progress != null ? finDone(p.progress, T) : ''}</div>${flags ? `<div class="fpc-flags">${flags}</div>` : ''}</div>
        <div class="fpc-nums"><div><small>${T.tRevenue}</small><b class="num">${f(p.revenue)}</b></div><div><small>${T.tCosts}</small><b class="num">${f(p.costs)}</b></div><div><small>${T.tMargin}</small><b class="num ${p.net < 0 ? 'neg' : ''}">${p.margin == null ? '—' : p.margin + '%'}</b></div><div><small>${T.tDeposits}</small><b class="num">${f(p.deposits)}</b></div><div><small>${T.tOwed}</small><b class="num">${f(p.receivable)}</b></div></div>
        ${canSet ? `<button type="button" class="btn sm" data-act="fin-budget" data-id="${p.id}" data-name="${esc(p.name)}" data-v="${p.budget}">${p.budget > 0 ? T.editBudget : T.setBudget}</button>` : ''}</article>`; };
    const stat = (l, v) => `<div class="fp fstat"><div class="fstat-l">${l}</div><div class="fstat-v"><small>${esc(cur)}</small><span class="num">${f(v)}</span></div></div>`;
    el.innerHTML = `<div class="fgrid"><div class="fboard-top">${stat(T.totalBudget, d.totals.budget)}${stat(T.tRevenue, d.totals.revenue)}${stat(T.tCosts, d.totals.costs)}${stat(T.sector + ' · ' + T.tRevenue, d.sector.revenue)}</div></div>
      <div class="fboard">${d.projects.length ? d.projects.map(card).join('') : `<div class="fp">${empty(T.noProjects)}</div>`}</div>`;
    finAfterPaint();
    if (FIN.focus) { const c = $('#fpc-' + FIN.focus); FIN.focus = null; if (c) { c.scrollIntoView({ block: 'center', behavior: 'smooth' }); c.classList.add('pulse'); setTimeout(() => c.classList.remove('pulse'), 2400); } }
  } catch (e) { const el = $('#fin-body'); if (my === FIN.seq && el) el.innerHTML = `<div class="fp">${empty(T.loadFail, esc(e.message))}</div>`; }
}
ACT['fin-budget'] = (el) => { const T = finT(), h = `<h2>${T.setBudget}</h2><p class="lead">${esc(el.dataset.name)} — ${T.budgetLead}</p><form data-form="fin-budget"><input type="hidden" name="id" value="${esc(el.dataset.id)}">
  <label class="field"><span>${T.tBudget}</span><input class="input num" name="budget" type="number" min="0" step="any" inputmode="decimal" value="${Number(el.dataset.v) || ''}" placeholder="0" autofocus required></label><div class="form-error"></div>
  <div class="form-actions"><button class="btn" type="button" data-act="modal-close">${T.cancel}</button><button class="btn primary" type="submit">${T.save}</button></div></form>`; modal(finLang() === 'ar' ? rtl(h) : h); };
FORM['fin-budget'] = async (f, d) => { await api.patch(`/api/fin/projects/${d.id}/budget`, { budget: d.budget }); after(finT().save + ' ✓'); };

VIEWS.finance = viewFinance;
HOOKS.leaveFinance = () => { delete document.documentElement.dataset.fin; accLang('ar'); };
