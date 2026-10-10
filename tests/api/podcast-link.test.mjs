// Acceptance round 1, C9 (Task A7): a podcast episode can carry the link where it can be heard (mkt_episodes.link, nullable).
// Only http and https, at most 500 characters, and an empty value clears it. Whoever may edit episodes (Marketing, the coordinator and
// the CEO) may set it; a member of any other department gets 403 and nothing changes.
// Run: node --test tests/api/podcast-link.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, Client } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const URL1 = 'https://podcasts.example.com/mk-roots/episode-1';
const URL2 = 'http://example.org/listen?ep=2&lang=en';
let d, admin, ceo, mkt, dmem, dlead, slead, acc;
before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin'); ceo = await as(d, 'ceo'); mkt = await as(d, 'mkt'); dmem = await as(d, 'dmem'); dlead = await as(d, 'dlead'); slead = await as(d, 'slead'); acc = await as(d, 'acc');
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

const list = async (c = mkt) => { const r = await c.req('GET', '/api/mkt/episodes'); assert.equal(r.status, 200, r.text); return r.json.episodes; };
const one = async (id) => (await list(admin)).find((e) => e.id === id);
const make = async (body = {}, c = mkt) => { const r = await c.req('POST', '/api/mkt/episodes', { title: 'Episode ' + Math.random().toString(36).slice(2, 7), ...body }); assert.equal(r.status, 200, r.text); return r.json.id; };

test('the column is nullable, added once, and nothing else about the table changed', () => {
  const cols = withDb(d.dataDir, (db) => db.prepare(`PRAGMA table_info(mkt_episodes)`).all());
  const link = cols.find((c) => c.name === 'link');
  assert.ok(link, 'mkt_episodes.link exists'); assert.equal(link.type, 'TEXT'); assert.equal(link.notnull, 0); assert.equal(link.dflt_value, null);
  assert.deepEqual(cols.map((c) => c.name).slice(0, 8), ['id', 'title', 'guest', 'status', 'record_date', 'notes', 'created_by', 'created_at']);
});

test('an episode starts without a link, and Marketing can add one when creating it', async () => {
  const a = await make();
  assert.ok(!(await one(a)).link, 'no link yet');
  const b = await make({ link: URL1 });
  assert.equal((await one(b)).link, URL1);
  assert.equal((await one(await make({ link: `  ${URL2}  ` }))).link, URL2, 'spaces around it are dropped');
  assert.ok(!(await one(await make({ link: '   ' }))).link, 'blank is no link');
});

test('Marketing, the coordinator and the CEO can set, change and clear it; an empty value clears it; a PATCH without it leaves it alone', async () => {
  const id = await make();
  for (const [who, c, url] of [['marketing', mkt, URL1], ['coordinator', admin, URL2], ['ceo', ceo, URL1]]) {
    assert.equal((await c.req('PATCH', `/api/mkt/episodes/${id}`, { link: url })).status, 200, who);
    assert.equal((await one(id)).link, url, `${who} set it`);
  }
  // the status drop-down sends only the status: the link stays
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { status: 'published' })).status, 200);
  const e = await one(id); assert.equal(e.link, URL1); assert.equal(e.status, 'published');
  // a full form save keeps it too
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { title: 'Renamed', guest: 'Dr. Guest', status: 'published', link: URL1, notes: 'n', record_date: '' })).status, 200);
  assert.equal((await one(id)).link, URL1);
  // empty string and null clear it
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: '' })).status, 200);
  assert.ok(!(await one(id)).link, 'cleared with an empty value');
  assert.equal(withDb(d.dataDir, (db) => db.prepare(`SELECT link FROM mkt_episodes WHERE id=?`).get(id).link), null, 'stored as NULL, not as an empty text');
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: URL2 })).status, 200);
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: null })).status, 200);
  assert.ok(!(await one(id)).link, 'cleared with null');
});

test('only http and https: every other scheme, and anything that is not a web address, is 400 and changes nothing', async () => {
  const id = await make({ link: URL1 });
  const bad = ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)', 'file:///C:/Windows/win.ini',
    'ftp://example.com/ep.mp3', 'mailto:someone@example.com', 'blob:https://example.com/abc', '//example.com/listen', 'example.com/listen', 'www.example.com', 'not a link', 'https://', 'http://exa mple.com',
    '/api/mkt/media/1/view', 'javascript://example.com/%0aalert(1)'];
  for (const link of bad) {
    const r = await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link });
    assert.equal(r.status, 400, `PATCH ${JSON.stringify(link)} gives ${r.status} ${r.text}`);
    assert.match(r.json.error, /http|web address/i, 'plain words');
    assert.equal((await one(id)).link, URL1, `${JSON.stringify(link)}: the saved link is unchanged`);
    const before = (await list(admin)).length;
    const p = await mkt.req('POST', '/api/mkt/episodes', { title: 'Should not exist', link });
    assert.equal(p.status, 400, `POST ${JSON.stringify(link)}`);
    assert.equal((await list(admin)).length, before, 'no episode was created');
  }
  for (const link of [123, true, {}, [], { href: URL1 }, [URL1]]) { // not text at all
    assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link })).status, 400, `PATCH ${JSON.stringify(link)}`);
  }
  assert.equal((await one(id)).link, URL1);
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: 'HTTPS://Example.COM/Listen' })).status, 200, 'the scheme is not case sensitive');
  assert.equal((await one(id)).link, 'https://example.com/Listen');
});

test('at most 500 characters: 500 is fine, 501 is 400; a failed save changes nothing else either', async () => {
  const id = await make({ title: 'Long link episode', link: URL1 });
  const stem = 'https://example.com/'; const at = (n) => stem + 'a'.repeat(n - stem.length);
  assert.equal(at(500).length, 500);
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: at(500) })).status, 200);
  assert.equal((await one(id)).link, at(500));
  const r = await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { title: 'Changed title', link: at(501) });
  assert.equal(r.status, 400, r.text); assert.match(r.json.error, /500/);
  const e = await one(id); assert.equal(e.link, at(500)); assert.equal(e.title, 'Long link episode', 'the title was not saved either');
  assert.equal((await mkt.req('POST', '/api/mkt/episodes', { title: 'Too long', link: at(501) })).status, 400);
  assert.equal((await mkt.req('POST', '/api/mkt/episodes', { title: 'Way too long', link: at(5000) })).status, 400);
});

test('a member of another department is 403 on every way in, and the link stays as it was', async () => {
  const id = await make({ link: URL1 });
  for (const [who, c] of [['Design member', dmem], ['Design lead', dlead], ['Site lead', slead], ['Accounting', acc]]) {
    assert.equal((await c.req('PATCH', `/api/mkt/episodes/${id}`, { link: URL2 })).status, 403, `${who} cannot change it`);
    assert.equal((await c.req('PATCH', `/api/mkt/episodes/${id}`, { link: '' })).status, 403, `${who} cannot clear it`);
    assert.equal((await c.req('POST', '/api/mkt/episodes', { title: 'Nope', link: URL2 })).status, 403, `${who} cannot add one`);
    assert.equal((await c.req('GET', '/api/mkt/episodes')).status, 403, `${who} cannot read the list`);
    assert.equal((await c.req('PATCH', `/api/mkt/episodes/${id}`, { link: 'javascript:alert(1)' })).status, 403, `${who}: 403 comes before the web-address check`);
  }
  assert.equal((await one(id)).link, URL1);
  assert.equal((await new Client(d.base).req('PATCH', `/api/mkt/episodes/${id}`, { link: URL2 })).status, 401, 'signed out');
  assert.equal((await one(id)).link, URL1);
});

test('an episode that already exists without a link (made before this change) still lists and still edits', async () => {
  const id = withDb(d.dataDir, (db) => Number(db.prepare(`INSERT INTO mkt_episodes (title,guest,status,notes,created_at) VALUES ('Old episode','','idea','',?)`).run(new Date().toISOString()).lastInsertRowid));
  const e = await one(id); assert.ok(e && !e.link);
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { notes: 'edited' })).status, 200);
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: URL1 })).status, 200);
  assert.equal((await one(id)).link, URL1);
});

test('M1: the 500 limit is on what was typed; encoding may grow the stored form up to 2000; an Arabic path right at each limit', async () => {
  const stem = 'https://example.com/'; const ar = (n) => 'ب'.repeat(n); // each Arabic letter is 6 characters once encoded
  const id = await make({ title: 'Arabic link episode', link: URL1 });
  // typed 120 characters (a 100-letter Arabic path): stored 620 characters, accepted (this used to be refused as "too long")
  const typed = stem + ar(100);
  assert.equal(typed.length, 120);
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: typed })).status, 200);
  let stored = (await one(id)).link;
  assert.equal(stored.length, 620); assert.equal(decodeURI(stored), typed, 'the stored form is the normalised (encoded) address');
  // at the stored limit: 330 letters = 2000 characters stored, accepted; 331 = 2006, refused with a plain message that does not talk about 500
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: stem + ar(330) })).status, 200);
  stored = (await one(id)).link; assert.equal(stored.length, 2000);
  const over = await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: stem + ar(331) });
  assert.equal(over.status, 400, over.text); assert.equal(over.json.error, 'This link is too long.');
  assert.equal((await one(id)).link, stored, 'a refused save changes nothing');
  assert.equal((await mkt.req('POST', '/api/mkt/episodes', { title: 'Too long once encoded', link: stem + ar(331) })).status, 400);
  // at the typed limit: 500 typed characters of Arabic encode far past 2000, so that is the plain message too; 501 typed is the 500 message
  const full = await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: stem + ar(480) });
  assert.equal(full.status, 400); assert.equal(full.json.error, 'This link is too long.');
  const typedOver = await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: stem + ar(481) });
  assert.equal(typedOver.status, 400); assert.match(typedOver.json.error, /500 characters at most/);
  // 500 typed characters that stay short once encoded (plain ASCII) are still fine
  assert.equal((await mkt.req('PATCH', `/api/mkt/episodes/${id}`, { link: stem + 'a'.repeat(480) })).status, 200);
});