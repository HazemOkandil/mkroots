// The pure helpers in public/js/format.js (no DOM, so they run in Node). Run: node --test tests/unit/format.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accDate, stripBidi, pickLang, progressLine, progressBar, esc, urgencyMeter, phaseLabel, fmtMoney, clockText, fmtTime, fmtDate, fmtDayTime, countdown, ago, LOGIN_EVENT, WRONG_PASSWORD_EVENTS, ACTION } from '../../public/js/format.js';

test('accDate', () => { assert.equal(accDate('2026-10-06'), '<bdi dir="ltr">06/10/2026</bdi>'); assert.equal(accDate(''), ''); });
test('stripBidi', () => assert.equal(stripBidi('22\u200F/7\u200E'), '22/7'));
test('pickLang', () => { const m = 'المبلغ كبير جدًا — Amount is too large.'; assert.equal(pickLang(m, true), 'المبلغ كبير جدًا'); assert.equal(pickLang(m, false), 'Amount is too large.'); assert.equal(pickLang('Plain — English', true), 'Plain — English'); });
test('progressLine', () => {
  assert.equal(progressLine({ templates: 4, verifiedTemplates: 3, waiting: 1, extraVerified: 1 }), '3 of 4 checklist items verified · 1 waiting for verification · 1 extra verified');
  assert.equal(progressLine({ templates: 4, verifiedTemplates: 3, waiting: 0, extraVerified: 0 }), '3 of 4 checklist items verified');
  assert.equal(progressLine({ templates: 0, verifiedSubmissions: 5, waiting: 0 }), '5 verified submissions');
  assert.equal(progressLine({ templates: 0, verifiedSubmissions: 1, waiting: 2 }), '1 verified submission · 2 waiting for verification');
});

test('clockText', () => {
  assert.deepEqual(clockText(new Date(2026, 9, 6, 21, 5, 7)), { date: 'Tuesday, 6 October 2026', time: '09:05:07 PM' });
  assert.equal(clockText(new Date(2026, 9, 7, 0, 0, 0)).time, '12:00:00 AM'); assert.equal(clockText(new Date(2026, 9, 7, 12, 0, 0)).time, '12:00:00 PM');
  assert.equal(clockText(new Date(2026, 9, 7, 9, 0, 3)).time, '09:00:03 AM');
});

test('fmtTime: 12-hour hh:mm AM/PM, Western digits, whatever the browser language', () => {
  assert.equal(fmtTime(new Date(2026, 9, 7, 0, 5, 9)), '12:05 AM');
  assert.equal(fmtTime(new Date(2026, 9, 7, 12, 0, 0)), '12:00 PM');
  assert.equal(fmtTime(new Date(2026, 9, 6, 21, 5, 7)), '09:05 PM');
  assert.equal(fmtTime(new Date(2026, 9, 6, 21, 5, 7).toISOString()), '09:05 PM', 'an ISO string is read in local time');
});

// I1 (final review): dates are built by hand like the clock, so an Arabic phone shows the same "6 Oct 2026" as everyone else
// (Western digits, English month names). The browser's language is simulated by making every toLocale… and Intl.DateTimeFormat
// call that names no language (or the default one) use Arabic (Egypt): the helpers must not change.
function asArabicBrowser(fn) {
  const D = Date.prototype, saved = { d: D.toLocaleDateString, s: D.toLocaleString, t: D.toLocaleTimeString, I: Intl.DateTimeFormat };
  const ar = (l) => (l === undefined || l === null || (Array.isArray(l) && !l.length) ? 'ar-EG' : l);
  D.toLocaleDateString = function (l, o) { return saved.d.call(this, ar(l), o); };
  D.toLocaleString = function (l, o) { return saved.s.call(this, ar(l), o); };
  D.toLocaleTimeString = function (l, o) { return saved.t.call(this, ar(l), o); };
  Intl.DateTimeFormat = function (l, o) { return new saved.I(ar(l), o); };
  try { assert.equal(new Date(2026, 9, 6).toLocaleDateString(undefined, { day: 'numeric' }), '٦', 'the simulated browser really is Arabic'); fn(); }
  finally { Object.assign(D, { toLocaleDateString: saved.d, toLocaleString: saved.s, toLocaleTimeString: saved.t }); Intl.DateTimeFormat = saved.I; }
}
const WESTERN = /^[\x20-\x7E]*$/; // plain ASCII: Western digits, English letters, no bidi marks

test('fmtDate: "6 Oct 2026", Western digits and English month names, whatever the browser language (I1)', () => {
  const check = () => {
    assert.equal(fmtDate('2026-10-06'), '6 Oct 2026', 'a YYYY-MM-DD date is that local day');
    assert.equal(fmtDate('2026-01-31'), '31 Jan 2026'); assert.equal(fmtDate('2026-05-01'), '1 May 2026'); assert.equal(fmtDate('2025-12-09'), '9 Dec 2025');
    assert.equal(fmtDate(new Date(2026, 9, 6, 23, 59).toISOString()), '6 Oct 2026', 'an ISO time stamp is read in local time');
    assert.equal(fmtDate(''), ''); assert.equal(fmtDate(null), ''); assert.equal(fmtDate(undefined), '');
    assert.equal(fmtDate('not-a-date'), '', 'something that is not a date shows nothing, never "Invalid Date" or NaN');
    for (const m of [0, 3, 6, 9, 11]) assert.match(fmtDate(new Date(2026, m, 15).toISOString()), WESTERN);
  };
  check(); asArabicBrowser(check);
});

test('fmtDayTime (Login activity "When"): "6 Oct 09:05 PM" in every browser language; ago() falls back to fmtDate (I1)', () => {
  const check = () => {
    assert.equal(fmtDayTime(new Date(2026, 9, 6, 21, 5, 7).toISOString()), '6 Oct 09:05 PM');
    assert.equal(fmtDayTime(new Date(2026, 0, 2, 0, 30).toISOString()), '2 Jan 12:30 AM');
    assert.equal(fmtDayTime(''), ''); assert.equal(fmtDayTime('nope'), '');
    const old = new Date(Date.now() - 30 * 86400000).toISOString();
    assert.equal(ago(old), fmtDate(old)); assert.match(ago(old), /^\d{1,2} [A-Z][a-z]{2} \d{4}$/);
  };
  check(); asArabicBrowser(check);
});

// the other helpers that moved with them keep their 1.1 output
test('esc, phaseLabel and fmtMoney keep their 1.1 output; urgencyMeter adds the level as a word (Task 26, spec 7.3)', () => {
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(esc(null), '');
  // 1.1 printed only the meter; 1.2 prints the same meter followed by <span class="urgency-word">High</span>
  assert.equal(urgencyMeter(3), '<span class="urgency" data-u="3" title="High"><i></i><i></i><i></i><i></i><i></i></span><span class="urgency-word">High</span>');
  assert.match(urgencyMeter(1), /<span class="urgency-word">Low<\/span>$/); assert.match(urgencyMeter(5), /<span class="urgency-word">Critical<\/span>$/);
  assert.match(urgencyMeter(undefined), /title=""><i><\/i>.*<span class="urgency-word"><\/span>$/, 'an unknown level prints no word, never "undefined"');
  assert.equal(phaseLabel('in_progress'), 'In progress');
  assert.equal(phaseLabel('unknown'), 'unknown');
  assert.equal(fmtMoney(1234.5), (1234.5).toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
});

test('progressBar: a labelled progressbar whose value is clamped to 0-100 and whose label is escaped', () => {
  assert.equal(progressBar(60, 'MEP rough-in progress'), '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="60" aria-label="MEP rough-in progress"><i style="width:60%"></i></div>');
  assert.match(progressBar(140, 'x'), /aria-valuenow="100"[^>]*><i style="width:100%">/); assert.match(progressBar(-5, 'x'), /aria-valuenow="0"/); assert.match(progressBar('abc', 'x'), /aria-valuenow="0"/);
  assert.match(progressBar(10, '"><b>', 'mb-4'), /^<div class="progress mb-4" .*aria-label="&quot;&gt;&lt;b&gt;"/);
});

test('Login activity labels (Task 29, spec 17.6): a wrong current password in My account is named, and counts as a wrong password', () => {
  assert.equal(LOGIN_EVENT.pw_change_failed, 'wrong current password (My account)');
  assert.equal(LOGIN_EVENT.failed, 'Wrong password');
  assert.deepEqual(WRONG_PASSWORD_EVENTS, ['failed', 'pw_change_failed', 'blocked_email']); // C5: refused company-email sign-ins are kept by the same filter
  assert.equal(LOGIN_EVENT.blocked_email, 'Refused: not a company email');
});
// one countdown for every date counted from today: the devices board's warranty and service, and Sales' follow-up
test('countdown: "3 days ago" in red, "today" and the warning window in amber, "in 40 days" plain, nothing without a day', () => {
  assert.equal(countdown(-3), '<span class="red">3 days ago</span>');
  assert.equal(countdown(-1), '<span class="red">1 day ago</span>');
  assert.equal(countdown(0), '<span class="waiting">today</span>');
  assert.equal(countdown(1), 'in 1 day');
  assert.equal(countdown(7, 7), '<span class="waiting">in 7 days</span>', 'the last day of the warning window is still amber');
  assert.equal(countdown(8, 7), 'in 8 days');
  assert.equal(countdown(95, 60), 'in 95 days');
  assert.equal(countdown(null), ''); assert.equal(countdown(undefined), '', 'a device with no warranty, a lead with no follow-up');
});

// C8 (Task A5): the one "Seen by" line for requests, problems, submissions and papers (Task A8 reuses it for Papers).
test('seenLine: names newest first in <bdi>, escaped, the newest open as ago(), "+N more" / "Show times" opening everyone with their own time', async () => {
  const { seenLine } = await import('../../public/js/format.js');
  const at = (minAgo) => new Date(Date.now() - minAgo * 60e3).toISOString();
  assert.equal(seenLine({}), '', 'no list: nothing (the person may not see it)');
  assert.equal(seenLine({ seen_by: [] }), '', 'nobody yet: nothing');
  assert.equal(seenLine(null), '');
  const strip = (h) => h.replace(/<[^>]+>/g, '');
  // one name: its time is on the line, nothing to open
  const single = seenLine({ seen_by: [{ name: 'Nour', at: at(125) }] }, 'request:7');
  assert.match(single, /^<div class="[^"]*\bseen-line\b[^"]*" data-seen="request:7">Seen by <bdi[^>]*>Nour<\/bdi> · 2 h ago<\/div>$/, single);
  // two names: both named, the newest time; "Show times" opens everyone's own time (fix round M4)
  const two = seenLine({ seen_by: [{ name: 'Nour', at: at(125) }, { name: 'Karim', at: at(300) }] }, 'problem:3');
  assert.match(two, /^<div class="[^"]*\bseen-line\b[^"]*" data-seen="problem:3">Seen by <span class="seen-sum"><bdi[^>]*>Nour<\/bdi>, <bdi[^>]*>Karim<\/bdi> · 2 h ago<\/span> /, two);
  assert.match(two, /<button type="button" class="seen-more" data-act="seen-more" data-label="Show times" aria-expanded="false">Show times<\/button>/);
  assert.match(two, /<ul class="seen-list" hidden><li><bdi[^>]*>Nour<\/bdi> · 2 h ago<\/li><li><bdi[^>]*>Karim<\/bdi> · 5 h ago<\/li><\/ul><\/div>$/);
  // five: two named and "+3 more"; open, everyone with their own time
  const people = ['Nour', 'Karim', 'Ali', 'Sara', 'Mo'].map((name, i) => ({ name, at: at(i + 1) }));
  const five = seenLine({ seen_by: people }, 'submission:9');
  assert.match(five, /<span class="seen-sum"><bdi[^>]*>Nour<\/bdi>, <bdi[^>]*>Karim<\/bdi> · 1 min ago<\/span>/);
  assert.match(five, /<button type="button" class="seen-more" data-act="seen-more" data-label="\+3 more" aria-expanded="false">\+3 more<\/button>/);
  assert.match(strip(five.match(/<ul class="seen-list" hidden>.*<\/ul>/)[0]), /^Nour · 1 min agoKarim · 2 min agoAli · 3 min agoSara · 4 min agoMo · 5 min ago$/);
  const opened = seenLine({ seen_by: people }, 'submission:9', true); // drawn open again after a redraw (fix round M3)
  assert.match(opened, /<span class="seen-sum" hidden>/); assert.match(opened, /aria-expanded="true">Show fewer<\/button><ul class="seen-list">/);
  assert.match(seenLine({ seen_by: people.slice(0, 2) }, 'x:1', true), /aria-expanded="true">Hide times<\/button>/);
  const evil = seenLine({ seen_by: [{ name: '<img src=x onerror=alert(1)>', at: at(0) }] }, 'request:"><x');
  assert.ok(!evil.includes('<img') && !evil.includes('"><x'), evil); assert.match(evil, /&lt;img src=x onerror=alert\(1\)&gt;/); assert.match(evil, /just now/);
  // each name's own time on hover: fmtDate + fmtTime, Western digits only
  const one = seenLine({ seen_by: [{ name: 'نور', at: '2026-10-06T19:05:00.000Z' }] });
  assert.match(one, /<bdi title="[^"]*\d{2}:\d{2} (AM|PM)">نور<\/bdi>/); assert.doesNotMatch(one, /[٠-٩]/);
});
test('"Checklist items" everywhere (U4): the activity feed no longer says "submission task"', () => {
  assert.equal(ACTION.task_defined, 'added checklist item');
  assert.equal(ACTION.task_removed, 'removed checklist item');
  for (const v of Object.values(ACTION)) assert.doesNotMatch(v, /submission task/i);
});
