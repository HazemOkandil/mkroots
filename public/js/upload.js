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
// every upload goes through XHR so the person sees a progress bar (files can be 200 MB)
api.upload = async function upload(file, params, url = '/api/upload?' + new URLSearchParams(params)) {
  checkSize(file);
  try { return await xhrUpload(url, file, (pct) => upShow(`${file.name} · ${pct}%`, pct)); } finally { upHide(); }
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
// The one place for this: Task 33's chunked upload calls it before each chunk.
export async function gateUpload() {
  const blocked = otherUserBlock(); if (blocked) throw blocked; // another person signed in in another tab: this page sends nothing
  const p = await probe();
  if (p.state === 'cloud') throw expiredError('cloud');
  if (p.state === 'signed-out') throw sessionEnded();
}
export async function xhrUpload(url, file, onProgress) {
  await gateUpload();
  return new Promise((resolve, reject) => { const x = new XMLHttpRequest(); x.open('POST', url); x.setRequestHeader('x-file-name', encodeURIComponent(file.name)); x.setRequestHeader('content-type', file.type || 'application/octet-stream'); x.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100)); };
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* not json */ }
      const ours = x.getResponseHeader('X-DentFlow') === '1';
      if ((x.status === 401 || x.status === 403) && !ours) return reject(expiredError('cloud')); // Access answered, not DentFlow
      if (x.status === 401) return reject(sessionEnded());
      x.status >= 200 && x.status < 300 ? resolve(d) : reject(new Error(d.error || `Upload failed (${x.status})`)); };
    // XHR follows redirects: Access's redirect to its sign-in site ends here as a network error, so the probe decides which it was
    x.onerror = async () => { if (await isCloudExpiry(null, new TypeError('upload failed'))) reject(expiredError('cloud')); else reject(new Error('Connection lost during the upload — check your signal and try again.')); };
    x.send(file); });
}

// the drop zone shows the chosen file, and accepts a file dropped on it
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.matches('.dropzone input')) { const z = t.closest('.dropzone'), f = t.files[0]; z.querySelector('.txt').innerHTML = f ? `<span class="picked">${esc(f.name)}</span> · ${fmtSize(f.size)}` : 'Drop a file here or click to choose'; }
});
['dragover', 'dragleave', 'drop'].forEach((t) => document.addEventListener(t, (ev) => { const z = ev.target.closest && ev.target.closest('.dropzone'); if (!z) return; ev.preventDefault(); z.classList.toggle('over', t === 'dragover'); if (t === 'drop' && ev.dataTransfer.files[0]) { const inp = z.querySelector('input'); inp.files = ev.dataTransfer.files; inp.dispatchEvent(new Event('change', { bubbles: true })); } }));
