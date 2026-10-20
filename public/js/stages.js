/* Roots stages: "Set up stages" on a project's Levels tab (the Site 1.3 subset built for Installation 1.6, Site spec 5.3). The coordinator or
   CEO picks a template and a start date, Roots suggests each stage's dates (working days only), names and dates can be changed, and Save
   stages sends them all in one PUT /api/projects/:id/stages. The button itself is drawn by projects.js (Levels tab, no levels yet). */
import { S, ACT, FORM, api, modal, after } from './core.js';
import { esc } from './format.js';

const FORM_SEL = 'form[data-form=stagesSetup]';
const rowHtml = (s, i) => `<tr data-stage-row data-item="${Number(s.template_item_id) || ''}">
  <td><input class="input stage-name" name="stage_name" value="${esc(s.name)}" maxlength="120" required dir="auto" aria-label="Stage ${i + 1} name"></td>
  <td><input class="input stage-date" name="stage_start" type="date" value="${esc(s.start_date || '')}" aria-label="Stage ${i + 1} start date"></td>
  <td><input class="input stage-date" name="stage_end" type="date" value="${esc(s.end_date || '')}" aria-label="Stage ${i + 1} end date"></td></tr>`;
const tableHtml = (stages) => `<div class="tbl-wrap mt-12"><table class="tbl stage-table"><thead><tr><th>Stage</th><th>Start</th><th>End</th></tr></thead>
  <tbody>${stages.map(rowHtml).join('')}</tbody></table></div>`;

// Fills the suggested stages for the chosen template and start date. Only the newest answer is drawn (a quick second change wins).
// Returns true when stages are shown. Review M6: until the newest preview has arrived, Save stages is off (lock), so the rows of an older
// choice are never sent; data-drawn names the preview the rows on screen belong to. Save itself calls it with lock false (the submit
// handler already holds the button).
async function preview(f, lock = true) {
  const tid = f.querySelector('[name=template_id]').value, sd = f.querySelector('[name=start_date]').value, box = f.querySelector('.stages-preview');
  const save = f.querySelector('[type=submit]');
  const seq = (f.dataset.seq = String(Number(f.dataset.seq || 0) + 1));
  if (!tid || !sd) { box.innerHTML = ''; f.dataset.drawn = seq; if (lock && save) save.disabled = false; return false; }
  if (lock && save) save.disabled = true;
  try {
    const r = await api.post(`/api/projects/${f.dataset.project}/stages/preview`, { template_id: Number(tid), start_date: sd });
    if (seq !== f.dataset.seq || !f.isConnected) return false;
    box.innerHTML = r.stages.length ? tableHtml(r.stages) : '';
    f.dataset.drawn = seq;
    return r.stages.length > 0;
  } catch (e) {
    if (seq === f.dataset.seq) { box.innerHTML = ''; f.dataset.drawn = seq; } // a refused preview leaves no older rows behind
    throw e;
  } finally { if (lock && save && seq === f.dataset.seq) save.disabled = false; }
}
const showError = (f, e) => { const er = f.querySelector('.form-error'); if (er) er.textContent = (e && e.message) || 'Something went wrong.'; };

// choosing a template or a start date shows the suggested stages straight away
document.addEventListener('change', (ev) => {
  const t = ev.target, f = t && t.closest && t.closest(FORM_SEL);
  if (!f || !t.matches('[name=template_id], [name=start_date]')) return;
  const er = f.querySelector('.form-error'); if (er) er.textContent = '';
  preview(f).catch((e) => showError(f, e));
});

Object.assign(ACT, {
  stagesSetup: async () => {
    const p = S.proj && S.proj.project; if (!p) return;
    const { templates } = await api.get(`/api/stage-templates?department=${p.department_id}`);
    if (!templates.length) {
      modal(`<h2>Set up stages</h2><p class="lead">There are no stage templates for <bdi>${esc(p.department_name)}</bdi> yet. Use Add level to add the stages one by one.</p><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Close</button></div>`);
      return;
    }
    modal(`<h2>Set up stages</h2><p class="lead">Choose a template and a start date. Roots suggests the dates, one stage after the other, on working days only. Change any name or date, then save.</p>
      <form data-form="stagesSetup" data-project="${p.id}" data-known="${(S.proj.levels || []).map((l) => l.id).join(',')}">
        <div class="two"><label class="field"><span>Template</span><select class="select" name="template_id" required><option value="">Choose a template</option>${templates.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Start date</span><input class="input" name="start_date" type="date" required></label></div>
        <button class="btn sm quiet" type="button" data-act="stagesPreview">Show stages</button>
        <div class="stages-preview"></div>
        <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save stages</button></div>
      </form>`, true);
  },
  stagesPreview: async (el) => { const f = el.closest(FORM_SEL); if (!f) return; const er = f.querySelector('.form-error'); if (er) er.textContent = '';
    if (!(await preview(f))) throw new Error('Choose a template and a start date.'); },
});
Object.assign(FORM, {
  stagesSetup: async (f) => {
    if (!f.querySelector('[data-stage-row]') && !(await preview(f, false))) throw new Error('Choose a template and a start date.');
    if (f.dataset.drawn !== f.dataset.seq) throw new Error('The stages are still loading. Try again in a moment.');
    // review I-1: the level ids this dialog saw; the server refuses the save if the project's stages changed meanwhile
    const known_ids = (f.dataset.known || '').split(',').filter(Boolean).map(Number);
    const stages = [...f.querySelectorAll('[data-stage-row]')].map((r) => ({
      name: r.querySelector('[name=stage_name]').value, start_date: r.querySelector('[name=stage_start]').value, end_date: r.querySelector('[name=stage_end]').value,
      template_item_id: Number(r.dataset.item) || null }));
    await api.req('PUT', `/api/projects/${f.dataset.project}/stages`, { stages, known_ids });
    after('Stages saved');
  },
});
