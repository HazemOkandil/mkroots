/* DentFlow uploads: api.upload, the XHR uploader with its progress panel, the drop zone, picking files and making previews. */
import { S, api, $, toast, expiredError, sessionEnded, otherUserBlock } from './core.js';
import { probe, isCloudExpiry } from './access.js';
import { esc, fmtSize } from './format.js';

export const dropzone = (label = 'Drop a file here or click to choose', required = false) => `<label class="dropzone"><input type="file" name="file" ${required ? 'required' : ''}><span class="txt">${label}</span></label>`;
export const upShow = (t, pct) => { let p = $('#upload-panel'); if (!p) { p = document.createElement('div'); p.id = 'upload-panel'; p.setAttribute('role', 'status'); document.body.appendChild(p); } p.innerHTML = `<div class="up-t">${esc(t)}</div><div class="up-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>`; };
export const upHide = () => { const p = $('#upload-panel'); if (p) p.remove(); };
// The size check before sending (17.18): a file over the server's limit is refused here with a toast, instead of after a long upload.
// limitMB: the papers/documents/submissions limit by default (Marketing media keep their own check against S.mediaLimitMB, which names
// the file in a batch). The thrown error is marked as already shown, so the form or button does not show it a second time.
export function checkSize(file, limitMB = S.uploadLimitMB || 200) {
  if (file && file.size > limitMB * 1048576) { const msg = `This file is larger than ${limitMB} MB.`; toast(msg, 'err'); throw Object.assign(new Error(msg), { toasted: true }); }
}
// every upload goes through XHR so the person sees a progress bar (files can be 200 MB). Papers, documents and submissions go through
// uploadFile (pieces over 50 MiB); a call with its own url (the logo) is one request.
api.upload = async function upload(file, params, url) {
  checkSize(file);
  const show = (pct, note) => upShow(`${file.name} · ${note || pct + '%'}`, pct);
  try { return await (url ? xhrUpload(url, file, show) : uploadFile(file, 'file', params, show)); } finally { upHide(); }
};
export async function withFile(form, params) { const f = form.querySelector('input[type=file]'); const file = f && f.files[0]; if (!file) return null; return api.upload(file, params); }

// browser-side helpers: pick files, make a small preview before uploading, upload with a progress bar
export const pickFiles = (accept, multiple) => new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept || ''; i.multiple = !!multiple; i.onchange = () => res([...i.files]); i.addEventListener('cancel', () => res([])); i.click(); }); // cancelling the dialog resolves with no files, so a button waiting on it (runAct's busy guard) is released
export async function makeThumb(file) {
  try {
    const draw = (src, w, h) => { const sc = Math.min(1, 520 / Math.max(w, h)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc)); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.78)); };
    if (file.type.startsWith('image/')) { const bmp = await createImageBitmap(file); return await draw(bmp, bmp.width, bmp.height); }
    if (file.type.startsWith('video/')) { const url = URL.createObjectURL(file); try { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
      await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = rej; setTimeout(rej, 8000); }); v.currentTime = Math.min(1.5, (v.duration || 1) / 3); await new Promise((res) => { v.onseeked = res; setTimeout(res, 3000); }); return await draw(v, v.videoWidth, v.videoHeight); } finally { URL.revokeObjectURL(url); } }
  } catch { /* no preview for this file; the upload still goes ahead */ }
  return null;
}
// Before anything is sent (17.19): one small probe of /api/me, so a large file is never pushed into an expired cloud sign-in or an ended
// session. Throws the already-shown error then; with no answer at all (offline) the upload goes ahead and fails the usual way.
// The one place for this: the upload in pieces calls it before it starts, and asks the same probe after any piece that got no answer.
export async function gateUpload() {
  const blocked = otherUserBlock(); if (blocked) throw blocked; // another person signed in in another tab: this page sends nothing
  const p = await probe();
  if (p.state === 'cloud') throw expiredError('cloud');
  if (p.state === 'signed-out') throw sessionEnded();
}
const LOST = 'Connection lost during the upload — check your signal and try again.';
// One XHR with upload progress (onSent(bytesSent)). Resolves { status, ours, data } for any answer (ours: DentFlow answered, X-DentFlow),
// rejects with a TypeError when no answer came at all (XHR follows redirects, so Access's redirect to its sign-in site ends here too).
function xhrSend(method, url, body, headers, onSent) {
  return new Promise((resolve, reject) => { const x = new XMLHttpRequest(); x.open(method, url);
    for (const [k, v] of Object.entries({ 'X-Requested-With': 'XMLHttpRequest', ...headers })) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => { if (e.lengthComputable && onSent) onSent(e.loaded, e.total); };
    x.onload = () => { let data = {}; try { data = JSON.parse(x.responseText) || {}; } catch { /* not json */ } resolve({ status: x.status, ours: x.getResponseHeader('X-DentFlow') === '1', data }); };
    x.onerror = () => reject(new TypeError('upload failed'));
    x.send(body); });
}
// The one request of a file up to PIECE (and of the logo).
export async function xhrUpload(url, file, onProgress) {
  await gateUpload();
  let r;
  try { r = await xhrSend('POST', url, file, { 'x-file-name': encodeURIComponent(file.name), 'content-type': file.type || 'application/octet-stream' }, (sent, total) => onProgress(Math.round(sent / total * 100))); }
  catch (e) { if (await isCloudExpiry(null, e)) throw expiredError('cloud'); throw new Error(LOST); } // the probe decides which it was
  if ((r.status === 401 || r.status === 403) && !r.ours) throw expiredError('cloud'); // Access answered, not DentFlow
  if (r.status === 401) throw sessionEnded();
  if (r.status >= 200 && r.status < 300) return r.data;
  throw new Error(r.data.error || `Upload failed (${r.status})`);
}

// ---- big files in pieces (decision 18, spec 17.18 "Pieces")
// A file over PIECE goes up as pieces of PIECE through /api/uploads, so no request is over Cloudflare's 100 MB limit (Stage 2), and a
// dropped connection costs at most one piece. The same value as PIECE in server.js.
export const PIECE = 52428800;
const BACKOFF_MS = [1000, 2000, 4000]; // up to 3 retries in a row that make no progress (a retry that moved the upload on starts the count again)
const PAUSED = 'Paused, resuming…';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// uploadFile(file, 'file' | 'media', params, onProgress(pct, note?)): the route's own params (kind/project/department/title for 'file',
// line/project/shot/device/episode/title for 'media'). Up to PIECE: the single request of /api/upload or /api/mkt/upload. Larger: pieces,
// with one progress figure for the whole file. Resolves with the same JSON either way.
export async function uploadFile(file, target, params, onProgress) {
  const q = new URLSearchParams(params || {});
  if (file.size <= PIECE) return xhrUpload((target === 'media' ? '/api/mkt/upload?' : '/api/upload?') + q, file, onProgress);
  return pieceUpload(file, target, Object.fromEntries(q), onProgress); // the params as text, exactly what the direct route would read
}
// Installation 1.6 Task 8: a phone photo always goes up through the pieces route (one piece for any photo), so a weak signal pauses and
// resumes it from what the server has, with the same retries, instead of starting again. target: a photo store's ('inst_photo').
export const uploadPhoto = (file, target, params, onProgress) => pieceUpload(file, target, params, onProgress);
// Uploads that failed for good are cancelled on the server; one that could not be told (offline) is cancelled at the next big upload, so
// it never holds one of the 3 places for a day. Remembered per browser; storage that throws only loses that convenience.
const DEAD_KEY = 'df_dead_uploads';
const deadList = () => { try { const v = JSON.parse(localStorage.getItem(DEAD_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => /^[0-9a-f]{32}$/.test(x)) : []; } catch { return []; } };
const setDead = (list) => { try { if (list.length) localStorage.setItem(DEAD_KEY, JSON.stringify(list.slice(-10))); else localStorage.removeItem(DEAD_KEY); } catch { /* no storage */ } };
async function cancelUpload(id) {
  try { const r = await fetch(`/api/uploads/${id}`, { method: 'DELETE', redirect: 'manual', headers: { 'X-Requested-With': 'XMLHttpRequest' } }); if (r.headers.get('X-DentFlow') === '1' && (r.ok || r.status === 404)) return true; } catch { /* offline */ }
  return false;
}
async function cancelDead() { const left = []; for (const id of deadList()) if (!(await cancelUpload(id))) left.push(id); setDead(left); }
async function giveUp(id) { if (!(await cancelUpload(id))) setDead([...deadList(), id]); }
// The sign-in banner shows (access.js; S.uploading keeps it from reloading the page): the upload waits, without using a retry, until the
// person has signed in again (the banner goes), then carries on from what the server has. No banner (the sign-in page came back): stop.
async function pauseForSignIn(err) {
  if (!S.expired) throw err;
  while (S.expired) await sleep(1000);
  const blocked = otherUserBlock(); if (blocked) throw blocked;
  if (!S.me) throw err;
}
// What a failed step means: { pause } (the sign-in ran out), 'busy' (the server is still taking an earlier piece of this upload),
// 'retry' (no answer, an out-of-step piece, a server or proxy error), or it throws the server's own message (refused: too big, archived,
// no access, gone).
async function pieceFailure(r, step) {
  if (!r) { // no answer: the probe tells an expired cloud sign-in or an ended session from a dropped connection (the same probe as gateUpload)
    const p = await probe();
    if (p.state === 'cloud') return { pause: expiredError('cloud') };
    if (p.state === 'signed-out') return { pause: sessionEnded() };
    return 'retry';
  }
  if (!r.ours) return r.status === 401 || r.status === 403 ? { pause: expiredError('cloud') } : 'retry'; // only a 401/403 from in front is the sign-in wall (isCloudExpiry); a proxy's 502 is a passing error
  if (r.status === 401) return { pause: sessionEnded() };
  if (r.status === 409 && r.data.busy) return 'busy';
  if (r.status >= 500 || r.status === 408 || (r.status === 409 && step === 'put')) return 'retry';
  throw Object.assign(new Error(r.data.error || `Upload failed (${r.status})`), { status: r.status });
}
// A piece the server is still taking (409 busy) is waited for without using a retry: the server cuts off a piece that has sent nothing
// for 60 s, so the place frees itself. Waits grow 1, 2, 4, 8 s, then 8 s each, for at most 2 minutes per piece.
const BUSY_WAIT_MS = [1000, 2000, 4000, 8000], BUSY_LIMIT_MS = 120000;
async function pieceUpload(file, target, params, onProgress) {
  await gateUpload();
  await cancelDead();
  const { id } = await api.post('/api/uploads', { target, name: file.name, size: file.size, params });
  const base = `/api/uploads/${id}`;
  let received = 0, known = true, tries = 0, shown = 0, busyWaits = 0, busyMs = 0;
  const show = (bytes, note) => { shown = Math.max(shown, Math.floor(bytes / file.size * 100)); onProgress(shown, note); };
  S.uploading = (S.uploading || 0) + 1;
  try {
    for (;;) {
      const step = !known ? 'ask' : received < file.size ? 'put' : 'complete';
      let r = null;
      try {
        if (step === 'ask') r = await xhrSend('GET', base, null, {});
        else if (step === 'put') { const at = received; r = await xhrSend('PUT', `${base}?offset=${at}`, file.slice(at, Math.min(file.size, at + PIECE)), { 'content-type': 'application/octet-stream' }, (sent) => show(at + sent)); }
        else r = await xhrSend('POST', `${base}/complete`, '{}', { 'content-type': 'application/json' });
      } catch { r = null; }
      if (r && r.ours && r.status >= 200 && r.status < 300) {
        if (step === 'complete') { show(file.size); return r.data; }
        const was = received; received = Number(r.data.received) || 0; known = true;
        if (step === 'put') { tries = 0; busyWaits = 0; busyMs = 0; }
        else if (step === 'ask' && received > was) tries = 0; // a cut-off piece that still moved the upload on (weak signal): only tries that get nowhere count
        show(received); continue; // (after a complete whose answer was lost, GET says everything arrived and complete answers again)
      }
      let how = await pieceFailure(r, step);
      if (how === 'busy') {
        if (busyMs < BUSY_LIMIT_MS) { const ms = BUSY_WAIT_MS[Math.min(busyWaits++, BUSY_WAIT_MS.length - 1)]; busyMs += ms; show(received, PAUSED); await sleep(ms); known = false; continue; }
        how = 'retry'; // still busy after 2 minutes: count it as a failed try
      }
      if (how === 'retry') {
        if (tries >= BACKOFF_MS.length) throw new Error(LOST);
        show(received, PAUSED); // a network drop: wait, then carry on from what the server has (GET received)
        await sleep(BACKOFF_MS[tries++]);
      } else { show(received, PAUSED); await pauseForSignIn(how.pause); }
      known = false;
    }
  } catch (e) { giveUp(id); throw e; }
  finally { S.uploading -= 1; }
}

// the drop zone shows the chosen file, and accepts a file dropped on it
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.matches('.dropzone input')) { const z = t.closest('.dropzone'), f = t.files[0]; z.querySelector('.txt').innerHTML = f ? `<span class="picked">${esc(f.name)}</span> · ${fmtSize(f.size)}` : 'Drop a file here or click to choose'; }
});
['dragover', 'dragleave', 'drop'].forEach((t) => document.addEventListener(t, (ev) => { const z = ev.target.closest && ev.target.closest('.dropzone'); if (!z) return; ev.preventDefault(); z.classList.toggle('over', t === 'dragover'); if (t === 'drop' && ev.dataTransfer.files[0]) { const inp = z.querySelector('input'); inp.files = ev.dataTransfer.files; inp.dispatchEvent(new Event('change', { bubbles: true })); } }));
