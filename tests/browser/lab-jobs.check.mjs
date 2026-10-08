// Task 27 browser checks (decision 16, spec 7.9): Clinic fit-out or Lab / case job when creating and editing a project.
// Every check asserts real DOM state and the requests the page sends.
// Run: node --test --test-concurrency=1 tests/browser/lab-jobs.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

const MSG = 'Choose Clinic fit-out or Lab / case job.';
let edge;
before(async () => { edge = await launchEdge(); });
after(async () => { await edge.close(); });

const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const REFUSED = /^Failed to load resource: the server responded with a status of 400 \(Bad Request\) \(http:\/\/127\.0\.0\.1:\d+\/api\/projects\)$/; // the refused Create is expected
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e) && !REFUSED.test(e));
const text = (page, sel) => page.eval(`(document.querySelector(${JSON.stringify(sel)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
const slowFetch = (page, pattern, ms = 300) => page.eval(`(() => { window.__calls = []; const f = window.fetch; window.fetch = async (u, o) => { const m = (o && o.method) || 'GET';
  if (m !== 'GET' && ${pattern}.test(String(u))) { window.__calls.push(m + ' ' + String(u) + ' ' + String((o && o.body) || '').slice(0, 200)); await new Promise((r) => setTimeout(r, ${ms})); } return f.call(window, u, o); }; })()`);
const twoClicks = (page, selector, gap = 30) => page.eval(`(async () => { const el = document.querySelector(${JSON.stringify(selector)}); el.click(); await new Promise((r) => setTimeout(r, ${gap})); el.click(); return true; })()`);
const radios = (page, scope) => page.eval(`[...document.querySelectorAll(${JSON.stringify(scope + ' input[type=radio][name=job_type]')})].map((r) => ({ value: r.value, checked: r.checked, label: r.closest('label').textContent.replace(/\\s+/g, ' ').trim() }))`);
const jobType = (d, id) => withDb(d.dataDir, (db) => db.prepare('SELECT job_type FROM projects WHERE id=?').get(id).job_type);

async function openNewProject(page, dept) {
  await page.eval(`location.hash = '#/dept/${dept}/projects'`);
  await page.waitFor(`!!document.querySelector('[data-act=new-project]')`);
  await page.click('[data-act=new-project]');
  await page.waitFor(`!!document.querySelector('#modal-root form[data-form=add-project] [name=name]')`);
  await new Promise((r) => setTimeout(r, 300)); // the dialog's pop-in
}

test('the new-project form in Design offers the two choices, none checked; Create without a choice shows the server message', { timeout: 120000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/'); await signIn(page, d, 'dlead');
    await openNewProject(page, 1);
    assert.deepEqual(await radios(page, '#modal-root'), [{ value: 'clinic', checked: false, label: 'Clinic fit-out' }, { value: 'lab', checked: false, label: 'Lab / case job' }], 'two radios, none checked');
    assert.equal(await page.eval(`document.querySelectorAll('#modal-root .btn.primary').length`), 1, 'one primary (gold) button');
    assert.equal(await page.eval(`document.querySelector('#modal-root [role=radiogroup]') !== null`), true, 'the pair is one labelled group');
    await page.type('#modal-root [name=name]', 'Lab form project');
    const before = page.requests.length;
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelector('#modal-root .form-error')?.textContent.trim() !== ''`);
    assert.equal(await text(page, '#modal-root .form-error'), MSG);
    assert.equal(page.requests.slice(before).filter((r) => r.method === 'POST').length, 1, 'one refused POST');
    assert.equal(await page.eval(`!!document.querySelector('#modal-root form[data-form=add-project]')`), true, 'the form stays open with what was typed');
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=name]').value`), 'Lab form project');
    // pick Lab and press Create twice quickly: exactly one POST, carrying job_type lab
    await page.click('#modal-root input[name=job_type][value=lab]');
    await slowFetch(page, '/\\/api\\/projects$/');
    await twoClicks(page, '#modal-root form [type=submit]');
    await page.waitFor(`window.__calls.length >= 1`);
    await page.waitFor(`/#\\/project\\/\\d+/.test(location.hash)`, 8000);
    await new Promise((r) => setTimeout(r, 600)); await page.settle();
    const calls = await page.eval('window.__calls');
    assert.equal(calls.length, 1, 'exactly one POST: ' + JSON.stringify(calls));
    assert.match(calls[0], /"job_type":"lab"/);
    const id = Number(await page.eval(`location.hash.match(/project\\/(\\d+)/)[1]`));
    assert.equal(jobType(d, id), 'lab');
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('the new-project form in Sales has no job-type choice', { timeout: 120000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/'); await signIn(page, d, 'admin');
    const sales = withDb(d.dataDir, (db) => db.prepare("SELECT id FROM departments WHERE key='sales'").get().id);
    await openNewProject(page, sales);
    assert.deepEqual(await radios(page, '#modal-root'), []);
    await page.type('#modal-root [name=name]', 'Sales no choice');
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`/#\\/project\\/\\d+/.test(location.hash)`, 8000);
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

test('the Marketing pipeline card of a lab project says Lab / case job; a clinic card does not', { timeout: 120000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dlead = await as(d, 'dlead');
    assert.equal((await createProject(dlead, { name: 'Pipeline lab case', doctor: 'Dr. Lab', department_id: 1, job_type: 'lab' })).status, 200);
    assert.equal((await createProject(dlead, { name: 'Pipeline clinic case', doctor: 'Dr. Clinic', department_id: 1 })).status, 200);
    const mktDept = withDb(d.dataDir, (db) => db.prepare("SELECT id FROM departments WHERE (','||modules||',') LIKE '%,marketing,%'").get().id);
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/'); await signIn(page, d, 'mkt');
    await page.eval(`location.hash = '#/dept/${mktDept}/marketing'`);
    await page.waitFor(`[...document.querySelectorAll('.pcard h3')].some((h) => h.textContent.trim() === 'Pipeline lab case')`);
    const card = (name) => page.eval(`(() => { const c = [...document.querySelectorAll('.pcard')].find((x) => x.querySelector('h3').textContent.trim() === ${JSON.stringify(name)}); return c ? c.textContent.replace(/\\s+/g, ' ') : null; })()`);
    assert.match(await card('Pipeline lab case'), /Lab \/ case job/);
    assert.doesNotMatch(await card('Pipeline clinic case'), /Lab \/ case job/);
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

test('Edit details offers the choice to the lead with the current one checked, and saving switches the job type', { timeout: 120000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dlead = await as(d, 'dlead');
    const made = await createProject(dlead, { name: 'Edit lab case', doctor: 'Dr. Edit', department_id: 1, job_type: 'lab' });
    assert.equal(made.status, 200, made.text);
    const id = made.json.id;
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/'); await signIn(page, d, 'dlead');
    await page.eval(`location.hash = '#/project/${id}/overview'`);
    await page.waitFor(`!!document.querySelector('[data-act=edit-project]')`);
    assert.match(await text(page, '.detail-box'), /Job type\s*Lab \/ case job/, 'the details show the job type');
    await page.click('[data-act=edit-project]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=edit-project]')`);
    assert.deepEqual(await radios(page, '#modal-root'), [{ value: 'clinic', checked: false, label: 'Clinic fit-out' }, { value: 'lab', checked: true, label: 'Lab / case job' }]);
    await page.click('#modal-root input[name=job_type][value=clinic]');
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root form[data-form=edit-project]')`, 8000);
    assert.equal(jobType(d, id), 'clinic');
    const titles = (await (await as(d, 'mkt')).req('GET', `/api/mkt/projects/${id}`)).json.shots.map((s) => s.title);
    assert.ok(titles.includes('As-is space before design work'), 'switching to clinic added the standard requests');
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('Edit details has no choice for a member (no Edit button) or for a Sales project', { timeout: 120000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const sales = withDb(d.dataDir, (db) => db.prepare("SELECT id FROM departments WHERE key='sales'").get().id);
    const sp = (await createProject(admin, { name: 'Sales edit case', department_id: sales })).json.id;
    const dp = (await createProject(admin, { name: 'Design edit case', department_id: 1 })).json.id;
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/'); await signIn(page, d, 'admin');
    await page.eval(`location.hash = '#/project/${sp}/overview'`);
    await page.waitFor(`!!document.querySelector('[data-act=edit-project]')`);
    assert.doesNotMatch(await text(page, '.detail-box'), /Job type/);
    await page.click('[data-act=edit-project]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=edit-project]')`);
    assert.deepEqual(await radios(page, '#modal-root'), []);
    await page.eval(`document.querySelector('[data-act=modal-close]').click()`);
    // a Design member does not see Edit at all
    const mem = await edge.newPage({ width: 1440, height: 900 });
    await mem.goto(d.base + '/'); await signIn(mem, d, 'dmem');
    await mem.eval(`location.hash = '#/project/${dp}/overview'`);
    await mem.waitFor(`!!document.querySelector('.drawer .detail-box')`);
    assert.equal(await mem.eval(`!!document.querySelector('[data-act=edit-project]')`), false);
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

test('the Delivered confirm drops the walkthrough-video sentence for a lab job and keeps it for a clinic', { timeout: 120000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dlead = await as(d, 'dlead');
    const lab = (await createProject(dlead, { name: 'Confirm lab case', department_id: 1, job_type: 'lab' })).json.id;
    const clinic = (await createProject(dlead, { name: 'Confirm clinic case', department_id: 1, job_type: 'clinic' })).json.id;
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/'); await signIn(page, d, 'dlead');
    const confirmText = async (id) => {
      await page.eval(`location.hash = '#/project/${id}/overview'`);
      await page.waitFor(`!!document.querySelector('.stepper .step[data-phase=delivered][data-act]')`);
      await page.click('.stepper .step[data-phase=delivered]');
      await page.waitFor(`!!document.querySelector('#modal-root #confirm-ok')`);
      const s = await text(page, '#modal-root .lead');
      await page.eval(`document.querySelector('#modal-root [data-act=modal-close]').click()`);
      await page.waitFor(`!document.querySelector('#modal-root #confirm-ok')`);
      return s;
    };
    const labText = await confirmText(lab);
    assert.match(labText, /Marketing is notified straight away\./);
    assert.doesNotMatch(labText, /walkthrough/i);
    assert.match(await confirmText(clinic), /a walkthrough video is requested for this project\./);
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});