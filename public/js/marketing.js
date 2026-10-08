/* DentFlow marketing: the content pipeline, the marketing project page, the media library, trading devices, the podcast and photo requests. */
import { S, VIEWS, ACT, FORM, api, $, $$, modal, confirmModal, toast, reload, after, empty, isOversight, canMktUI } from './core.js';
import { esc, ago, fmtDate, fmtSize, icon } from './format.js';
import { goAttrs, projSearch } from './dept.js'; // import cycle with dept.js, accepted: neither module uses the other's exports at load time
import { pickFiles, makeThumb, xhrUpload, upShow, upHide } from './upload.js';

const regMedia = (list) => { S.media = S.media || {}; (list || []).forEach((m) => { S.media[m.id] = m; }); };
const mediaCell = (m) => { regMedia([m]); return m.kind === 'audio'
  ? `<div class="aud"><audio controls preload="none" src="/api/mkt/media/${m.id}/view"></audio><span class="tiny muted">${esc(m.title || m.original_name)}</span></div>`
  : `<button type="button" class="mthumb" data-act="media-open" data-id="${m.id}" title="${esc(m.title || m.original_name)}">${m.has_thumb ? `<img src="/api/mkt/media/${m.id}/thumb" loading="lazy" alt="">` : `<span class="mph">${m.kind === 'video' ? 'VIDEO' : 'PHOTO'}</span>`}${m.kind === 'video' ? '<i class="play">▶</i>' : ''}</button>`; };
const mediaGrid = (list) => (list && list.length ? `<div class="mgrid">${list.map(mediaCell).join('')}</div>` : '');
const SHOT_ST = { open: ['Waiting for photo', 'open'], submitted: ['Awaiting review', 'accepted'], approved: ['Approved', 'verified'], reshoot: ['Reshoot needed', 'declined'] };
const PHASE_HINT = { brief: 'Brief', in_progress: 'In progress', review: 'Review', delivered: 'Delivered' };
const uploadBtn = (s, primary, label) => `<button class="btn sm ${primary ? 'primary' : ''}" data-act="mkt-upload" data-line="turnkey" data-shot="${s.id}" data-accept="${s.kind === 'video' ? 'video/*' : 'image/*'}" data-multi="0">${label || (s.kind === 'video' ? 'Upload video' : 'Upload photo')}</button>`;
const mktHome = () => { const dp = S.allDepts.find((x) => x.modules.includes('marketing') && (isOversight() || x.id === S.me.department_id)); return dp ? `#/dept/${dp.id}/marketing` : '#/'; };

export async function marketingView(dep, sub) {
  const subs = [['pipeline', 'Project pipeline'], ['trading', 'Trading · devices'], ['podcast', 'Podcast']];
  const nav = `<div class="row wrap" style="margin-bottom:16px">${subs.map(([k, l]) => `<button class="btn sm ${sub === k ? 'primary' : ''}" data-act="mkt-sub" data-sub="${k}">${l}</button>`).join('')}</div>`;
  if (sub === 'trading') return nav + await tradingView();
  if (sub === 'podcast') return nav + await podcastView();
  const d = await api.get('/api/mkt/pipeline'); const t = d.totals;
  const card = (p) => `<div class="card pcard" style="--c:${esc(p.department_color)}" ${goAttrs('#/mkt/' + p.id, p.name + (p.doctor ? ' — ' + p.doctor : ''))} data-q="${esc((p.name + ' ' + (p.doctor || '')).toLowerCase())}">
    <div class="row between"><span class="phase ${p.phase}"><i></i>${PHASE_HINT[p.phase]}</span><span class="muted tiny">${esc(p.department_name)}</span></div>
    <h3>${esc(p.name)}</h3><div class="doctor">${esc(p.doctor)}</div>
    <div class="bars">${p.levels ? `<div class="barrow"><span style="width:74px">Site work</span><div class="progress"><i style="width:${p.progress || 0}%"></i></div><b>${p.progress || 0}%</b></div>` : ''}
      <div class="barrow"><span style="width:74px">Content</span><div class="progress"><i style="width:${p.shots_required ? Math.round(p.shots_done / p.shots_required * 100) : 0}%"></i></div><b>${p.shots_done}/${p.shots_required}</b></div></div>
    <div class="badges">${p.missed_before ? `<span class="badge2 red">${p.missed_before} before photo${p.missed_before > 1 ? 's' : ''} missed</span>` : ''}${p.to_review ? `<span class="badge2 waiting">${p.to_review} to review</span>` : ''}${p.open_shots ? `<span class="badge2">${p.open_shots} waiting</span>` : ''}
      <span class="badge2 ${p.permission === 'granted' ? 'positive' : p.permission === 'declined' ? 'red' : ''}">${p.permission === 'granted' ? 'Cleared to publish' : p.permission === 'declined' ? 'Not for publishing' : 'Permission pending'}</span></div>
    <div class="meta"><span>Photos <b>${p.photos}</b></span><span>Videos <b>${p.videos}</b></span></div></div>`;
  return nav + `<div class="stats"><div class="stat"><div class="n">${t.projects}</div><div class="l">Projects tracked</div></div><div class="stat"><div class="n waiting">${t.to_review}</div><div class="l">Waiting for your review</div></div>
    <div class="stat"><div class="n ${t.missed_before ? 'red' : ''}">${t.missed_before}</div><div class="l">Before photos missed</div></div><div class="stat"><div class="n">${t.permission_pending}</div><div class="l">Publishing permission pending</div></div><div class="stat"><div class="n">${fmtSize(t.media_bytes)}</div><div class="l">Library size on the server</div></div></div>
    ${d.projects.length ? `${projSearch('mkt', d.projects.length)}<div class="grid">${d.projects.map(card).join('')}</div>` : `<div class="panel">${empty('No projects yet', 'Every new project in Design, Site and Installation appears here automatically with its capture plan.')}</div>`}`;
}
async function viewMktProject(id) {
  const d = await api.get(`/api/mkt/projects/${id}`); const p = d.project; regMedia(d.shots.flatMap((x) => x.media)); regMedia(d.library);
  const shotRow = (s) => `<div class="shot"><div class="grow"><div class="row wrap"><span class="stage-chip ${s.stage}">${s.stage}</span><span class="ttl">${esc(s.title)}</span>${s.required ? '' : '<span class="tiny muted">optional</span>'}</div>
      <div class="muted small">${s.kind === 'video' ? 'Video' : 'Photo'} · from ${esc(s.department_name || 'anyone')}</div>${s.note ? `<div class="small" style="color:var(--text);margin-top:4px">${esc(s.note)}</div>` : ''}${s.review_note && s.status === 'reshoot' ? `<div class="small red" style="margin-top:4px">Reshoot: ${esc(s.review_note)}</div>` : ''}${mediaGrid(s.media)}</div>
      <div class="shot-side"><span class="status ${SHOT_ST[s.status][1]}">${SHOT_ST[s.status][0]}</span><div class="row wrap" style="justify-content:flex-end">${s.status === 'submitted' ? `<button class="btn sm primary" data-act="shot-approve" data-id="${s.id}">Approve</button><button class="btn sm" data-act="shot-reshoot" data-id="${s.id}">Reshoot</button>` : ''}${uploadBtn(s, false, s.media.length ? 'Add' : 'Upload')}<button class="btn sm ghost danger" data-act="shot-del" data-id="${s.id}" aria-label="Remove shot">${icon('x')}</button></div></div></div>`;
  const gen = d.shots.filter((x) => !x.level_id); const blocks = [];
  if (gen.length) blocks.push(`<div class="level-head"><h3>General</h3></div>${gen.map(shotRow).join('')}`);
  d.levels.forEach((l) => { const ss = d.shots.filter((x) => x.level_id === l.id); if (ss.length) blocks.push(`<div class="level-head"><h3>${esc(l.name)}</h3><span class="muted small">${l.progress}%${l.start_date ? ' · ' + fmtDate(l.start_date) : ''}${l.end_date ? ' – ' + fmtDate(l.end_date) : ''}</span></div><div class="progress" style="margin-bottom:2px"><i style="width:${l.progress}%"></i></div>${ss.map(shotRow).join('')}`); });
  const perm = d.permission; const DELIV = { verified: ['✓', 'positive'], submitted: ['…', ''], returned: ['↺', 'red'] };
  const html = `<div class="cols"><div>
    <div class="section-title"><h2>Capture plan</h2><button class="btn sm" data-act="shot-add" data-project="${p.id}">Add a shot</button></div>
    <div class="panel" style="padding:2px 18px">${blocks.join('') || empty('No shots planned', 'Add the photos and videos you want from this project.')}</div>
    <div class="section-title" style="margin-top:26px"><h2>Library</h2><button class="btn sm primary" data-act="mkt-upload" data-line="turnkey" data-project="${p.id}" data-accept="image/*,video/*" data-multi="1">Add photos or videos</button></div>
    <div class="panel"><div class="panel-body">${d.library.length ? mediaGrid(d.library) : '<span class="muted small">Anything uploaded to this project outside a planned shot lands here.</span>'}</div></div></div>
    <div class="stack">
      <div class="panel"><div class="panel-head"><h3>Publishing permission</h3></div><form class="panel-body" data-form="mkt-perm"><input type="hidden" name="project" value="${p.id}">
        <div class="seg">${[['pending', 'Pending'], ['granted', 'Granted'], ['declined', 'Declined']].map(([k, l]) => `<label class="${perm.permission === k ? 'on' : ''}"><input type="radio" name="permission" value="${k}" ${perm.permission === k ? 'checked' : ''}>${l}</label>`).join('')}</div>
        <input class="input" name="note" value="${esc(perm.note)}" placeholder="e.g. Dr agreed by WhatsApp on 12 Oct" style="margin-top:10px"><div class="form-error"></div><div class="form-actions" style="margin-top:10px"><button class="btn sm primary" type="submit">Save</button></div>
        <p class="hint">Get the doctor’s OK before publishing a clinic, and check with anyone recognisable on camera.</p></form></div>
      ${d.levels.length ? `<div class="panel"><div class="panel-head"><h3>Site progress</h3><span class="muted tiny">live, read-only</span></div><div class="panel-body stack">${d.levels.map((l) => `<div><div class="row between small"><span>${esc(l.name)}</span><b>${l.progress}%</b></div><div class="progress" style="margin-top:4px"><i style="width:${l.progress}%"></i></div></div>`).join('')}</div></div>` : ''}
      ${d.deliverables.length ? `<div class="panel"><div class="panel-head"><h3>${esc(p.department_name)} deliverables</h3><span class="muted tiny">status only</span></div><div class="panel-body stack small">${d.deliverables.map((x) => `<div class="row between"><span>${esc(x.name)}</span><span class="${(DELIV[x.status] || ['', 'muted'])[1]}">${x.status ? { verified: `Verified ${icon('check')}`, submitted: 'Submitted', returned: 'Returned' }[x.status] : 'Not started'}</span></div>`).join('')}</div></div>` : ''}
    </div></div>`;
  return { eyebrow: `Content · ${esc(p.department_name)}`, title: esc(p.name), sub: `${esc(p.doctor)} · ${PHASE_HINT[p.phase]}`, actions: `<div class="row"><a class="btn" href="${mktHome()}">${icon('arrow-left', { dir: true })}Pipeline</a></div>`, topClass: 'title-wide', html };
}
async function tradingView() {
  const { devices } = await api.get('/api/mkt/devices'); devices.forEach((x) => regMedia(x.media));
  const panel = (x) => { const { media, ...rest } = x; return `<div class="panel"><div class="panel-head"><div><h3>${esc(x.name)}</h3><div class="muted small">${[x.brand, x.model, x.category].filter(Boolean).map(esc).join(' · ')}</div></div>
      <div class="row wrap"><span class="badge2 ${x.in_stock ? 'positive' : ''}">${x.in_stock ? 'In stock' + (x.stock_note ? ' — ' + esc(x.stock_note) : '') : 'Out of stock'}</span>
      <select class="select" data-mkt-status="dev" data-id="${x.id}" style="width:auto">${['planned', 'shooting', 'live'].map((k) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${{ planned: 'Content planned', shooting: 'Shooting', live: 'Live' }[k]}</option>`).join('')}</select></div></div>
      <div class="panel-body">${x.notes ? `<p class="small" style="color:var(--text)">${esc(x.notes)}</p>` : ''}${mediaGrid(media)}<div class="row wrap" style="margin-top:12px"><button class="btn sm primary" data-act="mkt-upload" data-line="trading" data-device="${x.id}" data-accept="image/*,video/*" data-multi="1">Upload photos or videos</button>
      <button class="btn sm ghost" data-act="dev-edit" data-dev='${esc(JSON.stringify(rest))}'>Edit</button><button class="btn sm ghost danger" data-act="dev-del" data-id="${x.id}" data-name="${esc(x.name)}">Delete</button></div></div></div>`; };
  return `<div class="row between wrap" style="margin-bottom:14px"><p class="muted small" style="max-width:660px">The devices Marketing promotes. Stock is entered by hand for now; it will read from the real inventory once the ERP purchasing module is connected.</p><button class="btn primary" data-act="dev-add">Add device</button></div>
    ${devices.length ? `<div class="stack">${devices.map(panel).join('')}</div>` : `<div class="panel">${empty('No devices yet', 'Add the devices you market, then attach their photos and videos.')}</div>`}`;
}
async function podcastView() {
  const { episodes } = await api.get('/api/mkt/episodes'); episodes.forEach((x) => regMedia(x.media));
  const ES = { idea: 'Idea', scheduled: 'Scheduled', recorded: 'Recorded', editing: 'Editing', published: 'Published' };
  const row = (x) => { const { media, ...rest } = x; return `<div class="item"><div class="row between wrap"><div class="grow"><div class="row wrap"><span class="ttl">${esc(x.title)}</span></div><div class="muted small">${x.guest ? 'Guest: ' + esc(x.guest) : 'No guest yet'}${x.record_date ? ' · ' + fmtDate(x.record_date) : ''}</div>${x.notes ? `<div class="small" style="color:var(--text);margin-top:4px">${esc(x.notes)}</div>` : ''}${mediaGrid(media)}</div>
      <div class="row wrap"><select class="select" data-mkt-status="ep" data-id="${x.id}" style="width:auto">${Object.entries(ES).map(([k, l]) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="btn sm" data-act="mkt-upload" data-line="podcast" data-episode="${x.id}" data-accept="audio/*,video/*,image/*" data-multi="1">Upload</button><button class="btn sm ghost" data-act="ep-edit" data-ep='${esc(JSON.stringify(rest))}'>Edit</button><button class="btn sm ghost danger" data-act="ep-del" data-id="${x.id}" data-name="${esc(x.title)}" aria-label="Delete">${icon('trash')}</button></div></div></div>`; };
  return `<div class="row between wrap" style="margin-bottom:14px"><p class="muted small" style="max-width:660px">Podcast episodes live on their own, separate from projects and devices.</p><button class="btn primary" data-act="ep-add">New episode</button></div>
    <div class="panel list">${episodes.length ? episodes.map(row).join('') : empty('No episodes yet', 'Add an episode, then upload the recording, cover and clips.')}</div>`;
}
export async function shotsTabView(dep) {
  const { shots } = await api.get(`/api/mkt/my-shots?department=${dep.id}`);
  if (!shots.length) return `<div class="panel">${empty('No photo requests', 'When Marketing needs photos or videos of your projects they appear here, with a one-tap upload.')}</div>`;
  const row = (s) => `<div class="item"><div class="row between wrap"><div class="grow"><div class="row wrap"><span class="stage-chip ${s.stage}">${s.stage}</span><span class="ttl">${esc(s.title)}</span><span class="status ${SHOT_ST[s.status][1]}">${SHOT_ST[s.status][0]}</span></div>
      <div class="muted small"><a href="#/project/${s.project_id}/shots">${esc(s.project_name)}</a>${s.level_name ? ' · ' + esc(s.level_name) : ''}</div>${s.note && s.status === 'open' ? `<div class="small" style="color:var(--text);margin-top:4px">${esc(s.note)}</div>` : ''}${s.review_note && s.status === 'reshoot' ? `<div class="small red" style="margin-top:4px">Marketing: ${esc(s.review_note)}</div>` : ''}</div>
      ${['open', 'reshoot'].includes(s.status) ? uploadBtn(s, true) : s.status === 'submitted' ? uploadBtn(s, false, 'Add another') : ''}</div></div>`;
  const todo = shots.filter((s) => ['open', 'reshoot'].includes(s.status)), rest = shots.filter((s) => !['open', 'reshoot'].includes(s.status));
  return `${todo.length ? `<div class="section-title"><h2>To capture</h2><span class="muted">${todo.length}</span></div><div class="panel list" style="margin-bottom:22px">${todo.map(row).join('')}</div>` : `<div class="panel" style="margin-bottom:22px">${empty('All caught up', 'Nothing waiting for a photo.')}</div>`}
    ${rest.length ? `<div class="section-title"><h2>Sent to Marketing</h2><span class="muted">${rest.length}</span></div><div class="panel list">${rest.map(row).join('')}</div>` : ''}`;
}
// the Photos tab of a project drawer
export async function loadShots(pid) {
  const el = $('#shots-tab'); if (!el) return;
  try { const d = await api.get(`/api/projects/${pid}/shots`); regMedia(d.shots.flatMap((x) => x.media)); regMedia(d.library);
    const row = (s) => `<div class="shot"><div class="grow"><div class="row wrap"><span class="stage-chip ${s.stage}">${s.stage}</span><span class="ttl">${esc(s.title)}</span></div>${s.level_name ? `<div class="muted small">${esc(s.level_name)}</div>` : ''}${s.note && s.status === 'open' ? `<div class="small" style="color:var(--text);margin-top:4px">${esc(s.note)}</div>` : ''}${s.review_note && s.status === 'reshoot' ? `<div class="small red" style="margin-top:4px">Marketing: ${esc(s.review_note)}</div>` : ''}${mediaGrid(s.media)}</div>
      <div class="shot-side"><span class="status ${SHOT_ST[s.status][1]}">${SHOT_ST[s.status][0]}</span>${s.status !== 'approved' ? uploadBtn(s, ['open', 'reshoot'].includes(s.status), s.media.length ? 'Add another' : '') : ''}</div></div>`;
    el.innerHTML = `<p class="muted small" style="margin-bottom:14px">Photos and videos Marketing has asked for on this project. Take the <b>before</b> shot first — it cannot be retaken once the work starts.</p>
      <div class="panel" style="padding:2px 18px">${d.shots.length ? d.shots.map(row).join('') : empty('Nothing requested yet')}</div>
      <div class="section-title" style="margin-top:22px"><h2>Extra</h2><button class="btn sm" data-act="mkt-upload" data-line="turnkey" data-project="${pid}" data-accept="image/*,video/*" data-multi="1">Add photos or videos</button></div>
      <div class="panel"><div class="panel-body">${d.library.length ? mediaGrid(d.library) : '<span class="muted small">Anything else worth showing: the crew at work, a detail, the finished result.</span>'}</div></div>`;
  } catch (e) { el.innerHTML = empty('Could not load', esc(e.message)); }
}
async function mktUpload(el) {
  const d = el.dataset; const files = await pickFiles(d.accept || 'image/*,video/*', d.multi === '1'); if (!files.length) return;
  const big = files.find((f) => f.size > (S.mediaLimitMB || 1024) * 1048576);
  if (big) return toast(`${big.name} is ${(big.size / 1048576).toFixed(0)} MB — the limit is ${S.mediaLimitMB} MB. Export a smaller version.`, 'err');
  const params = { line: d.line }; ['project', 'shot', 'device', 'episode'].forEach((k) => { if (d[k]) params[k] = d[k]; });
  const show = upShow;
  let ok = 0;
  for (let i = 0; i < files.length; i++) { const f = files[i], label = `${i + 1} of ${files.length} · ${f.name}`; show(label, 0);
    try { const thumb = await makeThumb(f); const r = await xhrUpload('/api/mkt/upload?' + new URLSearchParams(params), f, (pct) => show(label + ` · ${pct}%`, pct));
      if (thumb) await fetch(`/api/mkt/media/${r.id}/thumb`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: thumb }); ok++; } catch (e) { toast(`${f.name}: ${e.message}`, 'err'); } }
  upHide(); if (ok) { toast(`${ok} file${ok > 1 ? 's' : ''} uploaded`); reload(); }
}

function devForm(x) { x = x || {}; return `<h2>${x.id ? 'Edit device' : 'Add device'}</h2><form data-form="dev"><input type="hidden" name="id" value="${x.id || ''}">
  <label class="field"><span>Device name</span><input class="input" name="name" value="${esc(x.name || '')}" placeholder="e.g. Medit i600 intraoral scanner" required></label>
  <div class="two"><label class="field"><span>Brand</span><input class="input" name="brand" value="${esc(x.brand || '')}"></label><label class="field"><span>Model</span><input class="input" name="model" value="${esc(x.model || '')}"></label></div>
  <div class="two"><label class="field"><span>Category</span><input class="input" name="category" value="${esc(x.category || '')}" placeholder="Scanner, chair, compressor…"></label><label class="field"><span>Content status</span><select class="select" name="status">${['planned', 'shooting', 'live'].map((k) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${{ planned: 'Content planned', shooting: 'Shooting', live: 'Live' }[k]}</option>`).join('')}</select></label></div>
  <div class="two"><label class="switch" style="align-self:end;margin-bottom:14px"><input type="checkbox" name="in_stock" ${x.in_stock ? 'checked' : ''}> In stock</label><label class="field"><span>Stock note</span><input class="input" name="stock_note" value="${esc(x.stock_note || '')}" placeholder="e.g. 3 units, next shipment Nov"></label></div>
  <label class="field"><span>Notes</span><textarea class="textarea" name="notes">${esc(x.notes || '')}</textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${x.id ? 'Save' : 'Add device'}</button></div></form>`; }
function epForm(x) { x = x || {}; return `<h2>${x.id ? 'Edit episode' : 'New episode'}</h2><form data-form="ep"><input type="hidden" name="id" value="${x.id || ''}">
  <label class="field"><span>Title</span><input class="input" name="title" value="${esc(x.title || '')}" required></label>
  <div class="two"><label class="field"><span>Guest</span><input class="input" name="guest" value="${esc(x.guest || '')}"></label><label class="field"><span>Recording date</span><input class="input" type="date" name="record_date" value="${x.record_date || ''}"></label></div>
  <label class="field"><span>Status</span><select class="select" name="status">${[['idea', 'Idea'], ['scheduled', 'Scheduled'], ['recorded', 'Recorded'], ['editing', 'Editing'], ['published', 'Published']].map(([k, l]) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <label class="field"><span>Notes</span><textarea class="textarea" name="notes">${esc(x.notes || '')}</textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${x.id ? 'Save' : 'Add episode'}</button></div></form>`; }

VIEWS.mkt = (a) => viewMktProject(Number(a));

Object.assign(ACT, {
  'mkt-sub': (el) => { S.mktSub = el.dataset.sub; reload(); },
  'mkt-upload': (el) => mktUpload(el),
  'media-open': (el) => { const m = (S.media || {})[el.dataset.id]; if (!m) return; const src = `/api/mkt/media/${m.id}/view`;
    const player = m.kind === 'video' ? `<video controls autoplay preload="metadata" src="${src}" class="lb"></video>` : `<img src="${src}" class="lb" alt="">`;
    modal(`<div class="lbbox">${player}</div><div class="row between wrap" style="margin-top:12px"><div><div>${esc(m.title || m.original_name)}</div><div class="muted small">${esc(m.uploaded_by_name)} · ${ago(m.created_at)} · ${fmtSize(m.size)}</div></div><div class="row"><a class="btn sm" href="/api/mkt/media/${m.id}/download">Download</a>${canMktUI() || m.uploaded_by === S.me.id ? `<button class="btn sm ghost danger" data-act="media-del" data-id="${m.id}">Delete</button>` : ''}<button class="btn sm" data-act="modal-close">Close</button></div></div>`, true); $('#modal-root .modal').classList.add('lbmodal'); },
  'media-del': (el) => confirmModal('Delete this file?', 'It is removed for everyone. If it was the only file for a requested shot, the shot goes back to waiting.', 'Delete', async () => { await api.del(`/api/mkt/media/${el.dataset.id}`); toast('File deleted'); reload(); }, true),
  'shot-approve': async (el) => { try { await api.post(`/api/mkt/shots/${el.dataset.id}/review`, { decision: 'approve' }); toast('Approved'); reload(); } catch (e) { toast(e.message, 'err'); } },
  'shot-reshoot': (el) => modal(`<h2>Ask for a reshoot</h2><p class="lead">The uploader and their department are told what to fix.</p><form data-form="shot-reshoot"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>What should change?</span><textarea class="textarea" name="note" placeholder="e.g. Too dark; shoot from the doorway so the whole wall is in frame" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Send request</button></div></form>`),
  'shot-del': (el) => confirmModal('Remove this shot?', 'Anything already uploaded for it moves to the project library.', 'Remove', async () => { await api.del(`/api/mkt/shots/${el.dataset.id}`); toast('Shot removed'); reload(); }, true),
  'shot-add': async (el) => { const d = await api.get(`/api/mkt/projects/${el.dataset.project}`); modal(`<h2>Add a shot</h2><p class="lead">Ask a department to capture something specific for ${esc(d.project.name)}.</p><form data-form="shot-add"><input type="hidden" name="project" value="${d.project.id}">
    <label class="field"><span>What do you need?</span><input class="input" name="title" placeholder="e.g. Reception desk from the entrance" required></label>
    <div class="two"><label class="field"><span>Type</span><select class="select" name="kind"><option value="photo">Photo</option><option value="video">Video</option></select></label><label class="field"><span>Moment</span><select class="select" name="stage">${['before', 'during', 'after', 'vests', 'design', 'other'].map((k) => `<option value="${k}" ${k === 'other' ? 'selected' : ''}>${{ before: 'Before', during: 'During', after: 'After', vests: 'Team in vests', design: 'Design', other: 'Other' }[k]}</option>`).join('')}</select></label></div>
    <label class="field"><span>Who captures it</span><select class="select" name="assigned_department_id"><option value="${d.project.department_id}">${esc(d.project.department_name)} (project team)</option>${d.departments.filter((x) => x.id !== d.project.department_id).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>
    <label class="field"><span>Notes for them</span><textarea class="textarea" name="note" placeholder="Angle, what to include, what to avoid"></textarea></label><label class="switch" style="margin-bottom:6px"><input type="checkbox" name="required" checked> Required (counts toward the content progress)</label>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Add shot</button></div></form>`); },
  'dev-add': () => modal(devForm(null)), 'dev-edit': (el) => modal(devForm(JSON.parse(el.dataset.dev))),
  'dev-del': (el) => confirmModal(`Delete ${esc(el.dataset.name)}?`, 'Its photos and videos are deleted with it.', 'Delete', async () => { await api.del(`/api/mkt/devices/${el.dataset.id}`); toast('Device deleted'); reload(); }, true),
  'ep-add': () => modal(epForm(null)), 'ep-edit': (el) => modal(epForm(JSON.parse(el.dataset.ep))),
  'ep-del': (el) => confirmModal(`Delete “${esc(el.dataset.name)}”?`, 'Its recordings and clips are deleted with it.', 'Delete', async () => { await api.del(`/api/mkt/episodes/${el.dataset.id}`); toast('Episode deleted'); reload(); }, true),
});
Object.assign(FORM, {
  'shot-add': async (f, d) => { await api.post(`/api/mkt/projects/${d.project}/shots`, { title: d.title, kind: d.kind, stage: d.stage, assigned_department_id: d.assigned_department_id, note: d.note, required: f.querySelector('[name=required]').checked ? 1 : 0 }); after('Shot added'); },
  'shot-reshoot': async (f, d) => { await api.post(`/api/mkt/shots/${d.id}/review`, { decision: 'reshoot', note: d.note }); after('Reshoot requested'); },
  'mkt-perm': async (f, d) => { await api.patch(`/api/mkt/projects/${d.project}/permission`, { permission: d.permission, note: d.note }); toast('Saved'); reload(); },
  dev: async (f, d) => { d.in_stock = f.querySelector('[name=in_stock]').checked ? 1 : 0; if (d.id) await api.patch(`/api/mkt/devices/${d.id}`, d); else await api.post('/api/mkt/devices', d); after(d.id ? 'Device saved' : 'Device added'); },
  ep: async (f, d) => { if (d.id) await api.patch(`/api/mkt/episodes/${d.id}`, d); else await api.post('/api/mkt/episodes', d); after(d.id ? 'Episode saved' : 'Episode added'); },
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.matches('[data-mkt-status]')) { (async () => { try { await api.patch(`/api/mkt/${t.dataset.mktStatus === 'dev' ? 'devices' : 'episodes'}/${t.dataset.id}`, { status: t.value }); toast('Status updated'); } catch (e) { toast(e.message, 'err'); reload(); } })(); }
  if (t.matches('.seg input')) { $$('.seg label').forEach((l) => l.classList.toggle('on', l.contains(t) && t.checked)); }
});
