// Drives Microsoft Edge (headless) over the DevTools protocol with Node's built-in WebSocket. No packages.
// Every run uses its own throwaway --user-data-dir under the temp folder, never the owner's Edge profile.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const COMMAND_TIMEOUT_MS = Number(process.env.CDP_TIMEOUT_MS) || 30000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One WebSocket to the browser; each page is a "session" on it (flat protocol mode).
class Connection {
  constructor(ws) {
    this.ws = ws; this.nextId = 0; this.pending = new Map(); this.listeners = new Map(); this.closed = false;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      if (msg.id !== undefined) {
        const p = this.pending.get(msg.id); if (!p) return; this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}${msg.error.data ? ' (' + msg.error.data + ')' : ''}`)); else p.resolve(msg.result || {});
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.sessionId || '') || []) { try { fn(msg.method, msg.params || {}); } catch { /* a listener must never break the socket */ } }
      }
    });
    const closeAll = () => { this.closed = true; for (const p of this.pending.values()) p.reject(new Error(`${p.method}: the browser connection closed`)); this.pending.clear(); };
    ws.addEventListener('close', closeAll); ws.addEventListener('error', closeAll);
  }

  // Every command must be answered within timeoutMs (default 30 s, CDP_TIMEOUT_MS). A command Edge never answers (a stalled or
  // crashed page) fails with the method and the page's address in the message, instead of holding the test, and every later
  // one, forever.
  send(method, params = {}, sessionId, { timeoutMs = COMMAND_TIMEOUT_MS, where = '' } = {}) {
    if (this.closed) return Promise.reject(new Error(`${method}: the browser connection is closed`));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { if (!this.pending.has(id)) return; this.pending.delete(id); reject(new Error(`${method}: Edge did not answer within ${timeoutMs / 1000} s${where ? ' (page ' + where + ')' : ''}.`)); }, timeoutMs);
      const settle = (fn) => (v) => { clearTimeout(timer); fn(v); };
      this.pending.set(id, { resolve: settle(resolve), reject: settle(reject), method });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  on(sessionId, fn) { if (!this.listeners.has(sessionId)) this.listeners.set(sessionId, new Set()); this.listeners.get(sessionId).add(fn); }
  off(sessionId) { this.listeners.delete(sessionId); }
}

const KEYS = {
  Enter: { code: 'Enter', vk: 13, text: '\r' }, Escape: { code: 'Escape', vk: 27 }, Tab: { code: 'Tab', vk: 9 }, Backspace: { code: 'Backspace', vk: 8 }, Delete: { code: 'Delete', vk: 46 },
  ArrowLeft: { code: 'ArrowLeft', vk: 37 }, ArrowUp: { code: 'ArrowUp', vk: 38 }, ArrowRight: { code: 'ArrowRight', vk: 39 }, ArrowDown: { code: 'ArrowDown', vk: 40 },
  Home: { code: 'Home', vk: 36 }, End: { code: 'End', vk: 35 }, PageUp: { code: 'PageUp', vk: 33 }, PageDown: { code: 'PageDown', vk: 34 }, Space: { key: ' ', code: 'Space', vk: 32, text: ' ' },
};
const MODS = { alt: 1, ctrl: 2, control: 2, meta: 4, cmd: 4, shift: 8 };

class Page {
  constructor(browser, conn, targetId, sessionId, contextId, opts) {
    this.browser = browser; this.conn = conn; this.targetId = targetId; this.sessionId = sessionId; this.contextId = contextId;
    this.width = opts.width; this.height = opts.height; this.mobile = opts.mobile; this.touchOn = false;
    this.consoleErrors = []; this.requests = []; this.inflight = new Map(); this.closed = false;
    this.waiters = new Set();
    conn.on(sessionId, (method, params) => this.#event(method, params));
  }

  send(method, params = {}) { return this.conn.send(method, params, this.sessionId, { where: this.url || 'about:blank' }); }

  #event(method, p) {
    for (const w of [...this.waiters]) w(method, p);
    if (method === 'Page.frameNavigated' && p.frame && !p.frame.parentId) this.url = p.frame.url;
    else if (method === 'Page.navigatedWithinDocument') this.url = p.url;
    if (method === 'Network.requestWillBeSent') {
      if (p.request.url.startsWith('data:')) return;
      if (p.redirectResponse) { const prev = this.inflight.get(p.requestId); if (prev) prev.status = p.redirectResponse.status; }
      const rec = { url: p.request.url, method: p.request.method, status: 0, t: Date.now() };
      this.requests.push(rec); this.inflight.set(p.requestId, rec);
    } else if (method === 'Network.responseReceived') {
      const rec = this.inflight.get(p.requestId); if (rec) rec.status = p.response.status;
    } else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') {
      this.inflight.delete(p.requestId);
    } else if (method === 'Runtime.consoleAPICalled') {
      if (p.type === 'error' || p.type === 'assert') this.consoleErrors.push(p.args.map((a) => (a.value !== undefined ? String(a.value) : a.description || a.type)).join(' '));
    } else if (method === 'Runtime.exceptionThrown') {
      const d = p.exceptionDetails; this.consoleErrors.push('Uncaught: ' + ((d.exception && (d.exception.description || d.exception.value)) || d.text));
    } else if (method === 'Log.entryAdded') {
      if (p.entry.level === 'error' && p.entry.source !== 'javascript') this.consoleErrors.push(`${p.entry.text}${p.entry.url ? ' (' + p.entry.url + ')' : ''}`);
    }
  }

  // Resolve with the first event the matcher accepts; rejects after timeoutMs.
  #waitEvent(match, timeoutMs, what) {
    return new Promise((resolve, reject) => {
      const done = (fn, v) => { clearTimeout(timer); this.waiters.delete(w); fn(v); };
      const w = (method, params) => { if (match(method, params)) done(resolve, params); };
      const timer = setTimeout(() => done(reject, new Error(`Timed out after ${timeoutMs} ms waiting for ${what}.`)), timeoutMs);
      this.waiters.add(w);
    });
  }

  async init({ reducedMotion }) {
    await Promise.all(['Page', 'Runtime', 'Network', 'Log'].map((d) => this.send(d + '.enable')));
    await this.setViewport(this.width, this.height, this.mobile);
    if (reducedMotion) await this.emulateMedia({ reducedMotion: true });
  }

  async goto(url, timeoutMs = 20000) {
    const loaded = this.#waitEvent((m) => m === 'Page.loadEventFired' || m === 'Page.navigatedWithinDocument', timeoutMs, `${url} to load`);
    loaded.catch(() => {}); // a failed navigate below must not leave an unhandled rejection behind
    const r = await this.send('Page.navigate', { url });
    if (r.errorText) throw new Error(`Could not open ${url}: ${r.errorText}`);
    await loaded;
  }

  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) { const d = r.exceptionDetails; throw new Error(`eval failed: ${(d.exception && (d.exception.description || d.exception.value)) || d.text}\n  in: ${String(expr).slice(0, 200)}`); }
    return r.result.value;
  }

  async waitFor(expr, timeoutMs = 5000) {
    const end = Date.now() + timeoutMs; let last = '';
    for (;;) {
      try { if (await this.eval(expr)) return; last = ''; } catch (e) { last = e.message; }
      if (Date.now() > end) throw new Error(`Timed out after ${timeoutMs} ms waiting for: ${expr}${last ? '\n  last error: ' + last : ''}`);
      await sleep(50);
    }
  }

  // Wait until no request has been in flight for quietMs (the page has finished fetching).
  async settle({ quietMs = 250, timeoutMs = 8000 } = {}) {
    const end = Date.now() + timeoutMs; let quietSince = Date.now();
    for (;;) {
      if (this.inflight.size) quietSince = Date.now();
      if (Date.now() - quietSince >= quietMs) return;
      if (Date.now() > end) throw new Error(`The page was still loading after ${timeoutMs} ms (${[...this.inflight.values()].map((r) => r.url).join(', ')}).`);
      await sleep(25);
    }
  }

  // Centre of the element, once it is on screen, standing still and not covered by something else.
  async #pointOf(selector, timeoutMs = 5000) {
    const sel = JSON.stringify(selector), end = Date.now() + timeoutMs; let prev = null, why = 'not found';
    for (;;) {
      const r = await this.eval(`(() => { const e = document.querySelector(${sel}); if (!e) return { why: 'not found' };
        e.scrollIntoView({ block: 'center', inline: 'center' }); const b = e.getBoundingClientRect();
        if (!b.width || !b.height) return { why: 'has no size (hidden?)' };
        const x = b.x + b.width / 2, y = b.y + b.height / 2, top = document.elementFromPoint(x, y);
        if (!top) return { why: 'is outside the window' };
        if (!(e.contains(top) || top.contains(e))) return { why: 'is covered by <' + top.tagName.toLowerCase() + (top.className && typeof top.className === 'string' ? ' class="' + top.className + '"' : '') + '>' };
        return { x, y }; })()`);
      if (r.why) { why = r.why; prev = null; } else {
        if (prev && Math.abs(prev.x - r.x) < 1 && Math.abs(prev.y - r.y) < 1) return r;
        prev = r;
      }
      if (Date.now() > end) throw new Error(`Cannot click ${selector}: it ${why}.`);
      await sleep(50);
    }
  }

  #mouse(type, x, y, extra = {}) { return this.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra }); }

  async click(selector) {
    const { x, y } = await this.#pointOf(selector);
    await this.#mouse('mouseMoved', x, y); await this.#mouse('mousePressed', x, y, { buttons: 1, clickCount: 1 }); await this.#mouse('mouseReleased', x, y, { clickCount: 1 });
  }

  // Replaces whatever is in the field with `text`.
  async type(selector, text) {
    const sel = JSON.stringify(selector);
    await this.waitFor(`!!document.querySelector(${sel})`);
    await this.eval(`(() => { const e = document.querySelector(${sel}); e.focus(); if (typeof e.select === 'function') e.select(); else { const r = document.createRange(); r.selectNodeContents(e); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } })()`);
    if (text === '') await this.press('Backspace'); else await this.send('Input.insertText', { text: String(text) });
  }

  async press(key) {
    const parts = String(key).split('+'), name = parts.pop(); let modifiers = 0;
    for (const m of parts) { const bit = MODS[m.toLowerCase()]; if (!bit) throw new Error(`Unknown modifier "${m}" in key "${key}".`); modifiers |= bit; }
    const k = KEYS[name] || (name.length === 1 ? { key: name, code: /[a-z]/i.test(name) ? 'Key' + name.toUpperCase() : /\d/.test(name) ? 'Digit' + name : '', vk: name.toUpperCase().charCodeAt(0), text: name } : null);
    if (!k) throw new Error(`Unknown key "${name}".`);
    const base = { key: k.key || name, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk, modifiers };
    const text = modifiers & ~8 ? undefined : k.text; // Ctrl and Alt combinations type nothing
    await this.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...base, ...(text ? { text } : {}) });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  }

  async tapAt(x, y) {
    if (!this.touchOn) { await this.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); this.touchOn = true; }
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  async drag(x1, y1, x2, y2, steps = 10) {
    await this.#mouse('mouseMoved', x1, y1); await this.#mouse('mousePressed', x1, y1, { buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) await this.#mouse('mouseMoved', x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps, { buttons: 1 });
    await this.#mouse('mouseReleased', x2, y2, { clickCount: 1 });
  }

  async screenshot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    const buf = Buffer.from(r.data, 'base64');
    if (file) { fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true }); fs.writeFileSync(file, buf); }
    return buf;
  }

  async setViewport(width, height, mobile = this.mobile) {
    this.width = width; this.height = height; this.mobile = !!mobile;
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: this.mobile, screenWidth: width, screenHeight: height });
    if (this.mobile || this.touchOn) { await this.send('Emulation.setTouchEmulationEnabled', { enabled: this.mobile || this.touchOn, maxTouchPoints: 5 }); this.touchOn = this.mobile || this.touchOn; }
  }

  async emulateMedia({ reducedMotion } = {}) {
    const features = [];
    if (reducedMotion !== undefined) features.push({ name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' });
    await this.send('Emulation.setEmulatedMedia', { features });
  }

  async block(patterns) { await this.send('Network.setBlockedURLs', { urls: patterns }); }

  async close() {
    if (this.closed) return; this.closed = true;
    try { await this.conn.send('Target.closeTarget', { targetId: this.targetId }); } catch { /* the browser may already be gone */ }
    if (this.ownsContext !== false) try { await this.conn.send('Target.disposeBrowserContext', { browserContextId: this.contextId }); } catch { /* same */ }
    this.conn.off(this.sessionId);
  }
}

class Browser {
  constructor(child, conn, userDataDir, onExit) { this.child = child; this.conn = conn; this.userDataDir = userDataDir; this.onExit = onExit; this.closing = null; }

  async newPage({ width = 1440, height = 900, mobile = false, reducedMotion = false, sameContextAs = null } = {}) {
    // every page gets its own browser context, so cookies and local storage are never shared between pages; sameContextAs: a second tab
    // of that page's browser (shared cookies and local storage), whose close leaves the first page's context alone
    const browserContextId = sameContextAs ? sameContextAs.contextId : (await this.conn.send('Target.createBrowserContext')).browserContextId;
    const { targetId } = await this.conn.send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await this.conn.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, this.conn, targetId, sessionId, browserContextId, { width, height, mobile });
    page.ownsContext = !sameContextAs;
    await page.init({ reducedMotion });
    return page;
  }

  close() { return (this.closing ||= this.#close()); }

  async #close() {
    const exited = new Promise((r) => { if (this.child.exitCode !== null || this.child.signalCode !== null) r(); else this.child.once('close', () => r()); });
    try { await Promise.race([this.conn.send('Browser.close'), sleep(3000)]); } catch { /* closing drops the connection */ }
    try { this.conn.ws.close(); } catch { /* already closed */ }
    await Promise.race([exited, sleep(5000)]);
    if (this.child.exitCode === null && this.child.signalCode === null) killTree(this.child.pid);
    await Promise.race([exited, sleep(3000)]);
    process.removeListener('exit', this.onExit);
    this.release?.(); // the computer may sleep again
    for (let i = 0; i < 20; i++) { try { fs.rmSync(this.userDataDir, { recursive: true, force: true }); break; } catch { await sleep(250); } }
  }
}

function killTree(pid) { try { spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* already gone */ } }

// Keeps the computer awake while a browser check runs. A laptop left alone goes into Modern Standby (Task 36: at 20:33:53 the
// System log shows "The system is entering Modern Standby" and the whole-app sweep froze until 21:01, every DevTools command
// timing out; the same freeze explains the old smoke "107 s, then every later test failed"). A helper PowerShell asks Windows
// for ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED, the request a video player makes. It changes no setting and
// ends with the helper: when the browser closes, or when this test process exits. Closing the lid still sleeps the laptop.
function keepAwake() {
  if (process.platform !== 'win32') return () => {};
  const script = "Add-Type -Name Power -Namespace DentFlowTests -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);'; [void][DentFlowTests.Power]::SetThreadExecutionState([uint32]2147483651); [void][Console]::In.ReadLine()";
  let helper;
  try { helper = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true }); } catch { return () => {}; }
  helper.on('error', () => {});
  helper.unref(); helper.stdin.unref?.();
  const release = () => { try { helper.stdin.end('\n'); } catch { /* gone */ } if (helper.exitCode === null) killTree(helper.pid); process.removeListener('exit', release); };
  process.on('exit', release);
  return release;
}

export async function launchEdge({ edgePath = process.env.EDGE_PATH || DEFAULT_EDGE } = {}) {
  if (!fs.existsSync(edgePath)) throw new Error(`Microsoft Edge was not found at ${edgePath}. Set EDGE_PATH to msedge.exe.`);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-edge-'));
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update',
    '--disable-features=Translate,msEdgeSignin,msEdgeShopping', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--force-color-profile=srgb', '--font-render-hinting=none', '--lang=en-US', 'about:blank'];
  const child = spawn(edgePath, args, { stdio: 'ignore', windowsHide: true });
  const onExit = () => { if (child.exitCode === null) killTree(child.pid); }; // never leave Edge behind if the test run dies
  process.on('exit', onExit);
  let early = null; child.once('close', (code) => { early = code; });
  const cleanup = () => { process.removeListener('exit', onExit); try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch { /* best effort */ } };
  try {
    const portFile = path.join(userDataDir, 'DevToolsActivePort'); const end = Date.now() + 20000; let wsUrl = null;
    while (!wsUrl) {
      if (early !== null) throw new Error(`Edge exited with code ${early} before it was ready.`);
      if (Date.now() > end) throw new Error('Edge did not open its DevTools port within 20 s.');
      try { const [port, p] = fs.readFileSync(portFile, 'utf8').split(/\r?\n/); if (port && p) wsUrl = `ws://127.0.0.1:${port}${p}`; } catch { /* not written yet */ }
      if (!wsUrl) await sleep(100);
    }
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', () => reject(new Error('Could not connect to the Edge DevTools socket.')), { once: true }); });
    const browser = new Browser(child, new Connection(ws), userDataDir, onExit);
    browser.release = keepAwake();
    return browser;
  } catch (e) { killTree(child.pid); await sleep(300); cleanup(); throw e; }
}
