/* Photos on phones (Installation spec 10.3; Site's name for the module). A photo field offers the phone's camera ("Take photo", which opens
   the camera itself) or a photo taken earlier ("From gallery", marked as such). Before sending, each photo is read for the time it was taken
   (the camera's EXIF time), then shrunk on the phone to a JPEG of at most 1600 px with a 320 px thumbnail: drawing it again leaves every
   location and camera field behind (the server removes them too). It goes up through the pieces route of upload.js, so a weak signal pauses
   and resumes it with one progress bar, then its thumbnail follows. No live camera stream, no GPS. Task 17 adds the offline outbox. */
import { ACT } from './core.js';
import { esc } from './format.js';
import { uploadPhoto, upShow, upHide } from './upload.js';

export const STEP_LABEL = { before: 'Before', after: 'After', check: 'Check point', nameplate: 'Nameplate', intake: 'From the call', note: 'Note' };
const LONG_EDGE = 1600, QUALITY = 0.72, THUMB_EDGE = 320, THUMB_QUALITY = 0.7;
const fields = new WeakMap(); // a photo field -> { step, max, items: [{ file, source, url, id }] }

// The camera's own time (EXIF DateTimeOriginal, else DateTime) from the first 128 KB of a JPEG, as "YYYY:MM:DD HH:MM:SS"; '' when there is none.
export async function exifTime(file) {
  try {
    const b = new DataView(await file.slice(0, 131072).arrayBuffer());
    if (b.byteLength < 4 || b.getUint16(0) !== 0xffd8) return '';
    for (let i = 2; i + 4 <= b.byteLength;) {
      if (b.getUint8(i) !== 0xff) return '';
      const m = b.getUint8(i + 1), len = b.getUint16(i + 2);
      if (m === 0xda) return '';
      if (m === 0xe1 && i + 10 <= b.byteLength && b.getUint32(i + 4) === 0x45786966) return tiffTime(b, i + 10, Math.min(b.byteLength, i + 2 + len));
      i += 2 + len;
    }
  } catch { /* not readable: no time */ }
  return '';
}
function tiffTime(b, t, end) {
  const le = b.getUint16(t) === 0x4949, u16 = (o) => b.getUint16(t + o, le), u32 = (o) => b.getUint32(t + o, le);
  const ascii = (o, n) => { let s = ''; for (let k = 0; k < n && t + o + k < end; k++) { const c = b.getUint8(t + o + k); if (!c) break; s += String.fromCharCode(c); } return s; };
  const find = (ifd, tag) => { if (t + ifd + 2 > end) return null; const n = u16(ifd); for (let k = 0; k < n; k++) { const e = ifd + 2 + k * 12; if (t + e + 12 > end) return null; if (u16(e) === tag) return e; } return null; };
  const ifd0 = u32(4), ptr = find(ifd0, 0x8769);
  const orig = ptr != null ? find(u32(ptr + 8), 0x9003) : null, any = orig != null ? orig : find(ifd0, 0x0132);
  const s = any != null ? ascii(u32(any + 8), 19) : '';
  return /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? s : '';
}
const toBlob = (canvas, q) => new Promise((r) => canvas.toBlob(r, 'image/jpeg', q));
function draw(bmp, edge) {
  const sc = Math.min(1, edge / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * sc)); c.height = Math.max(1, Math.round(bmp.height * sc));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}
// shrink(file) -> { data: File, thumb: Blob | null, w, h, compressed, exif_taken_at }. A photo the browser cannot open (a HEIC on a laptop)
// goes as it is (compressed 0); the server still removes its location data.
export async function shrink(file) {
  const exif_taken_at = await exifTime(file);
  let bmp = null;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { try { bmp = await createImageBitmap(file); } catch { bmp = null; } }
  if (!bmp) return { data: file, thumb: null, w: null, h: null, compressed: 0, exif_taken_at };
  const big = await toBlob(draw(bmp, LONG_EDGE), QUALITY), small = await toBlob(draw(bmp, THUMB_EDGE), THUMB_QUALITY);
  const w = Math.min(bmp.width, Math.round(bmp.width * Math.min(1, LONG_EDGE / Math.max(bmp.width, bmp.height)))), h = Math.round(w * bmp.height / bmp.width);
  if (bmp.close) bmp.close();
  if (!big) return { data: file, thumb: null, w: null, h: null, compressed: 0, exif_taken_at };
  const name = (file.name || 'photo').replace(/\.[^.]*$/, '') + '.jpg';
  return { data: new File([big], name, { type: 'image/jpeg' }), thumb: small, w, h, compressed: 1, exif_taken_at };
}

// ---- the field. photoField(step, { max, label }) is put inside a form; its photos are sent by sendPhotos(form, clinicId) on submit.
let seq = 0;
export function photoField(step, { max = 4, label = 'Photos', hint = '' } = {}) {
  const id = `pf${++seq}`;
  return `<div class="photo-field" data-photo-step="${esc(step)}" data-photo-max="${Number(max)}" id="${id}">
    <div class="photo-field-head"><span class="photo-field-label">${esc(label)}</span><span class="small muted" data-photo-count>0 of ${Number(max)}</span></div>
    ${hint ? `<p class="small muted">${esc(hint)}</p>` : ''}
    <div class="photo-list" data-photo-list></div>
    <div class="row wrap photo-pick">
      <label class="btn sm">Take photo<input class="photo-input" type="file" accept="image/*" capture="environment" data-photo-source="camera"></label>
      <label class="btn sm quiet">From gallery<input class="photo-input" type="file" accept="image/*,.heic,.heif" multiple data-photo-source="gallery"></label>
    </div></div>`;
}
const stateOf = (el) => { let s = fields.get(el); if (!s) { s = { step: el.dataset.photoStep, max: Number(el.dataset.photoMax) || 4, items: [] }; fields.set(el, s); } return s; };
function paint(el) {
  const s = stateOf(el);
  el.querySelector('[data-photo-list]').innerHTML = s.items.map((it, i) => `<figure class="photo-item">
      <img src="${esc(it.url)}" alt="${esc(`${STEP_LABEL[s.step] || 'Photo'} ${i + 1}`)}">
      <figcaption class="row wrap"><span class="badge st-brief">${esc(STEP_LABEL[s.step] || s.step)}</span>${it.source === 'gallery' ? '<span class="badge st-waiting">From gallery</span>' : ''}${it.id ? '<span class="badge st-done">Sent</span>' : ''}</figcaption>
      <button class="btn sm quiet" type="button" data-act="photo-drop" data-i="${i}" aria-label="Remove photo ${i + 1}"${s.busy ? ' disabled' : ''}>Remove</button></figure>`).join('');
  el.querySelector('[data-photo-count]').textContent = `${s.items.length} of ${s.max}`;
  // while the field's photos are being sent (review M-6) nothing can be added or removed, so the list being sent never shifts
  for (const inp of el.querySelectorAll('.photo-input')) inp.disabled = !!s.busy || s.items.length >= s.max;
}
// An Idempotency-Key that lives as long as the form (review M-6): a form sent again after a lost answer is answered the same way by the
// server (one note, one device), never written twice. A version-4 uuid from getRandomValues, which also works on the laptop's plain http address.
export function formKey(form) {
  if (!form.dataset.idem) {
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    form.dataset.idem = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  return { 'Idempotency-Key': form.dataset.idem };
}
document.addEventListener('change', (ev) => {
  const inp = ev.target; if (!(inp instanceof HTMLInputElement) || !inp.matches('.photo-field .photo-input')) return;
  const el = inp.closest('.photo-field'), s = stateOf(el);
  for (const file of [...inp.files].slice(0, Math.max(0, s.max - s.items.length))) s.items.push({ file, source: inp.dataset.photoSource === 'gallery' ? 'gallery' : 'camera', url: URL.createObjectURL(file), id: 0 });
  inp.value = '';
  paint(el);
});
ACT['photo-drop'] = (b) => {
  const el = b.closest('.photo-field'); if (!el) return;
  const s = stateOf(el); if (s.busy) return;
  const it = s.items.splice(Number(b.dataset.i), 1)[0];
  if (it) URL.revokeObjectURL(it.url);
  paint(el);
};
// Sends the field's photos not sent yet (one at a time, one progress bar) and returns every photo id of the field, in order. A photo already
// sent keeps its id, so a form sent again after an error (a duplicate serial, no signal) does not send its photos twice.
export async function sendPhotos(form, clinicId, { target = 'inst_photo', path = 'inst' } = {}) {
  const out = [], els = [...form.querySelectorAll('.photo-field')];
  for (const el of els) { stateOf(el).busy = true; paint(el); } // review M-6: the field is locked until the sending ends
  try {
    for (const el of els) {
      const s = stateOf(el);
      for (const [i, it] of [...s.items].entries()) {
        if (!it.id) await sendOne(el, s, it, i, clinicId, target, path);
        out.push(it.id);
      }
    }
  } finally { for (const el of els) { stateOf(el).busy = false; paint(el); } }
  return out;
}
// The ids of the photos already sent from the fields inside `root` that were picked from the phone's gallery (the sign-off summary counts them)
export function galleryIds(root) {
  const out = [];
  for (const el of root.querySelectorAll('.photo-field')) for (const it of stateOf(el).items) if (it.id && it.source === 'gallery') out.push(it.id);
  return out;
}
async function sendOne(el, s, it, i, clinicId, target, path) {
  const show = (pct, note) => upShow(`Photo ${i + 1} of ${s.items.length} · ${note || pct + '%'}`, pct);
  show(0, 'Preparing…');
  try {
    const p = await shrink(it.file);
    const params = { clinic: String(clinicId), step: s.step, source: it.source, taken_at: new Date(it.file.lastModified || Date.now()).toISOString(),
      ...(p.exif_taken_at ? { exif_taken_at: p.exif_taken_at } : {}), ...(p.w ? { w: String(p.w), h: String(p.h) } : {}), compressed: String(p.compressed) };
    const r = await uploadPhoto(p.data, target, params, show);
    it.id = r.id;
    // a missing thumbnail only shows "No preview"; the answer is read to its end so the request is finished
    if (p.thumb) await fetch(`/api/${path}/photos/${r.id}/thumb`, { method: 'POST', body: p.thumb, headers: { 'content-type': 'image/jpeg', 'X-Requested-With': 'XMLHttpRequest' } }).then((x) => x.text()).catch(() => {});
  } finally { upHide(); }
  paint(el);
}
// A photo already in Roots, as a small tile: its thumbnail opens the full photo; a removed one says who removed it and why.
export function photoTile(p, { path = 'inst', remove = false } = {}) {
  const tags = `<span class="badge st-brief">${esc(STEP_LABEL[p.step] || p.step)}</span>${p.source === 'gallery' ? '<span class="badge st-waiting">From gallery</span>' : ''}`;
  if (p.removed) return `<figure class="photo-item photo-removed"><div class="photo-gone small">${esc(`Photo removed${p.removed.by_name ? ` by ${p.removed.by_name}` : ''}: ${p.removed.reason}`)}</div><figcaption class="row wrap">${tags}</figcaption></figure>`;
  const img = p.thumb ? `<img src="/api/${path}/photos/${Number(p.id)}/thumb" alt="${esc(STEP_LABEL[p.step] || 'Photo')}" loading="lazy">` : '<span class="photo-gone small">No preview</span>';
  return `<figure class="photo-item"><a href="/api/${path}/photos/${Number(p.id)}/view" target="_blank" rel="noopener">${img}</a>
    <figcaption class="row wrap">${tags}${p.by_name ? `<span class="small muted"><bdi>${esc(p.by_name)}</bdi></span>` : ''}</figcaption>
    ${remove ? `<button class="btn sm quiet danger" type="button" data-act="inst-photo-remove" data-id="${Number(p.id)}">Remove</button>` : ''}</figure>`;
}
