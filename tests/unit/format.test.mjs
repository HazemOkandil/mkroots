// The pure helpers in public/js/format.js (no DOM, so they run in Node). Run: node --test tests/unit/format.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accDate, stripBidi, pickLang, progressLine, progressBar, esc, urgencyMeter, phaseLabel, fmtMoney, clockText, fmtTime, LOGIN_EVENT, WRONG_PASSWORD_EVENTS, ACTION } from '../../public/js/format.js';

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
  assert.deepEqual(WRONG_PASSWORD_EVENTS, ['failed', 'pw_change_failed']);
});
test('"Checklist items" everywhere (U4): the activity feed no longer says "submission task"', () => {
  assert.equal(ACTION.task_defined, 'added checklist item');
  assert.equal(ACTION.task_removed, 'removed checklist item');
  for (const v of Object.values(ACTION)) assert.doesNotMatch(v, /submission task/i);
});
