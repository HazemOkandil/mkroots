// sign-pad.js: the one signature drawing (Site 1.3 17.1 / 17.10, Installation spec 11.3 change 10). The 1.2 typed signature (projects.js)
// and later sign-offs all draw here; there is no second signature module. The colours are parameters (pre-flight ruling F2): each caller
// reads them from its own preview, so this module reads nothing from the page.
import { hasArabic } from './format.js';

// The signature as a PNG data URL: the name in the handwriting font and the stamp line, on a transparent 600x200 canvas at 2x (1200x400).
// The same stored format and size limit as the 1.1 drawn signature, so validSig and a rollback to 1.1 are unchanged. It is drawn only once
// the handwriting font has loaded, so the image never shows a fallback font.
export const SIG_W = 600, SIG_H = 200, SIG_MAX = 200000; // SIG_MAX: validSig in server.js
const PLEX = '"IBM Plex Sans", "IBM Plex Sans Arabic", sans-serif';
// right to left when the first letter is Arabic (the same rule as dir="auto" for these names)
const rtlFirst = (s) => { const m = /[A-Za-zÀ-ɏ؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/.exec(s); return !!m && hasArabic(m[0]); };

// name: the cleaned typed name; stamp: the line under it; ink and muted: CSS colours for the name and for the line and stamp.
export async function drawSignature(name, stamp, { ink, muted }) {
  const ar = hasArabic(name), want = ar ? 'Aref Ruqaa' : 'Dancing Script';
  const hand = ar ? '"Aref Ruqaa", "Dancing Script"' : '"Dancing Script", "Aref Ruqaa"';
  // fonts.load() fetches every family of its list that could draw the text, so each handwriting is asked for on its own: the name's own one,
  // and Dancing Script for an Arabic name only when it has letters Aref Ruqaa does not claim (M4: an Arabic name needs one file)
  const rest = ar ? [...name].filter((c) => !hasArabic(c) && !/[\s()]/.test(c)).join('') : '';
  const loads = [document.fonts.load(`56px "${want}"`, name), document.fonts.load(`16px ${PLEX}`, stamp)];
  if (rest) loads.push(document.fonts.load('56px "Dancing Script"', rest));
  let faces = [];
  try { faces = (await Promise.all(loads)).flat(); } catch { faces = []; }
  // both the handwriting (the name) and IBM Plex (the stamp line, fix round 1 M8) must really be loaded: never a fallback font in the PNG
  const loaded = (re) => faces.some((f) => re.test(f.family.replace(/["']/g, '')) && f.status === 'loaded');
  if (!loaded(new RegExp(`^${want}$`)) || !loaded(/^IBM Plex Sans( Arabic)?$/)) throw new Error('The signature could not be drawn because its font did not load. Check the connection and try again.');
  const draw = (k) => {
    const c = document.createElement('canvas'); c.width = SIG_W * k; c.height = SIG_H * k;
    const g = c.getContext('2d'); g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    let size = 64; g.font = `${size}px ${hand}`;
    while (size > 28 && g.measureText(name).width > SIG_W - 48) { size -= 4; g.font = `${size}px ${hand}`; } // a long name gets smaller; fillText squeezes the rest
    g.direction = rtlFirst(name) ? 'rtl' : 'ltr'; g.fillStyle = ink; g.fillText(name, SIG_W / 2, 114, SIG_W - 48);
    g.strokeStyle = muted; g.lineWidth = 1; g.beginPath(); g.moveTo(24, 140.5); g.lineTo(SIG_W - 24, 140.5); g.stroke();
    g.font = `16px ${PLEX}`; g.direction = rtlFirst(stamp) ? 'rtl' : 'ltr'; g.fillStyle = muted; g.fillText(stamp, SIG_W / 2, 172, SIG_W - 48);
    return c.toDataURL('image/png');
  };
  let url = draw(2); if (url.length > SIG_MAX) url = draw(1);
  if (url.length > SIG_MAX) throw new Error('The signature could not be drawn. Try a shorter spelling of your name, or ask the coordinator.');
  return url;
}
