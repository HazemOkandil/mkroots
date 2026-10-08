// The pure helpers in public/js/format.js (no DOM, so they run in Node). Run: node --test tests/unit/format.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accDate, stripBidi, pickLang, progressLine, esc, urgencyMeter, phaseLabel, fmtMoney, clockText, fmtTime } from '../../public/js/format.js';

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
test('esc, urgencyMeter, phaseLabel and fmtMoney keep their 1.1 output', () => {
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(esc(null), '');
  assert.equal(urgencyMeter(3), '<span class="urgency" data-u="3" title="High"><i></i><i></i><i></i><i></i><i></i></span>');
  assert.equal(phaseLabel('in_progress'), 'In progress');
  assert.equal(phaseLabel('unknown'), 'unknown');
  assert.equal(fmtMoney(1234.5), (1234.5).toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
});
