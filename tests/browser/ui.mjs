// Page helpers shared by the browser checks. They rely only on markup that is the same in 1.1 and 1.2:
// form[data-form=login] with [name=email] and [name=password], [data-act=logout], and the .shell wrapper.
import { as, ADMIN, DEMO, INST_DEMO, DEMO_PW } from '../helpers/client.mjs';

const FORM = 'form[data-form=login]';

// The first-sign-in password change is made once per server, even when several pages ask at the same moment.
const changed = new Map();
const adminReady = (demo) => { if (!changed.has(demo.base)) changed.set(demo.base, as(demo, 'admin').catch((e) => { changed.delete(demo.base); throw e; })); return changed.get(demo.base); };

// Sign in as one of the demo people or as 'admin'. The demo admin must change the first password before the app
// shell opens (F23), so for 'admin' the change is made through the API first and the browser uses the new password.
export async function signIn(page, demo, who, { timeoutMs = 10000 } = {}) {
  let email, password;
  if (who === 'admin') { await adminReady(demo); email = ADMIN.email; password = ADMIN.pw; }
  else if (DEMO[who]) { email = DEMO[who]; password = DEMO_PW; }
  else if (INST_DEMO[who]) { email = INST_DEMO[who]; password = DEMO_PW; } // Installation 1.6: Tarek and Hossam (--inst-demo servers only)
  else throw new Error(`Unknown demo person "${who}"`);
  await page.waitFor(`!!document.querySelector('${FORM}')`, timeoutMs);
  await page.type(`${FORM} [name=email]`, email);
  await page.type(`${FORM} [name=password]`, password);
  await page.click(`${FORM} [type=submit]`);
  const done = '!!document.querySelector(".shell")';
  const failed = `(document.querySelector('${FORM} .form-error')?.textContent || '').trim()`;
  const end = Date.now() + timeoutMs;
  for (;;) {
    if (await page.eval(done)) return;
    const err = await page.eval(failed).catch(() => '');
    if (err) throw new Error(`Sign-in as ${who} failed: ${err}`);
    if (Date.now() > end) throw new Error(`Sign-in as ${who} did not reach the app shell within ${timeoutMs} ms.`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

// Sign out through the visible button. On a phone the menu may have to be opened first.
export async function signOut(page, { timeoutMs = 10000 } = {}) {
  const visible = `(() => { const b = document.querySelector('[data-act=logout]'); if (!b) return false; const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; })()`;
  if (!(await page.eval(visible))) {
    const opener = await page.eval(`(() => { const o = document.querySelector('[data-act=rail-open],[data-act=menu-open]'); if (!o) return ''; o.setAttribute('data-signout-opener', ''); return '[data-signout-opener]'; })()`);
    if (opener) { await page.click(opener); await page.waitFor(visible, 3000).catch(() => {}); }
  }
  await page.click('[data-act=logout]');
  await page.waitFor(`!!document.querySelector('${FORM}')`, timeoutMs);
}

// True when the page does not scroll sideways: the content fits the visible width (documentElement.scrollWidth <=
// documentElement.clientWidth, which leaves out a vertical scrollbar, so a few pixels hidden under it count too), and the
// window is still the size that was asked for (a phone must not silently zoom out to fit wide content).
export async function noHorizontalScroll(page) {
  return page.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth && innerWidth <= ${Number(page.width)}`);
}
