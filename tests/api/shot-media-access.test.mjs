// Task 26 fix round 1 (I1): GET /api/mkt/my-shots lists a shot's files only when the caller could open them (the rule the media routes use).
// A shot can be assigned to a department other than its project's own; the colleague's or Marketing's upload on another department's project is not
// listed (no file name, size or uploader), while the member's own upload and uploads on their own department's project are.
// Run: node --test tests/api/shot-media-access.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const SITE = 2;
let d;
before(async () => { d = await startDemo(); });
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('my-shots hides media the caller cannot open and keeps their own and their department\'s', async () => {
  const admin = await as(d, 'admin'), mkt = await as(d, 'mkt'), smem = await as(d, 'smem'), slead = await as(d, 'slead');
  const design = (await createProject(admin, { name: 'Shot media design project', department_id: 1 })).json.id;
  assert.ok(design);
  // a Design project's shot, asked of Site
  const cross = (await mkt.req('POST', `/api/mkt/projects/${design}/shots`, { title: 'Cross shot', assigned_department_id: SITE })).json.id;
  assert.ok(cross);
  const colleague = await slead.upload(`/api/mkt/upload?line=turnkey&project=${design}&shot=${cross}`, 'colleague-secret.jpg', JPG); assert.equal(colleague.status, 200, colleague.text);
  const market = await mkt.upload(`/api/mkt/upload?line=turnkey&project=${design}&shot=${cross}`, 'marketing-secret.jpg', JPG); assert.equal(market.status, 200, market.text);
  const shotOf = async (c, id) => (await c.req('GET', `/api/mkt/my-shots?department=${SITE}`)).json.shots.find((s) => s.id === id);

  let s = await shotOf(smem, cross);
  assert.ok(s, 'the member still sees the shot they were asked for');
  assert.deepEqual(s.media, [], 'but not the files of people on another department\'s project');
  assert.ok(!JSON.stringify(s).includes('secret'), 'no file name leaks');
  assert.equal((await smem.req('GET', `/api/mkt/media/${colleague.json.id}/thumb`)).status, 403, 'and the server agrees they cannot open it');
  // the site lead uploaded one: the lead sees their own, not Marketing's
  assert.deepEqual((await shotOf(slead, cross)).media.map((m) => m.id), [colleague.json.id]);

  // the member's own upload on that shot is listed
  const own = await smem.upload(`/api/mkt/upload?line=turnkey&project=${design}&shot=${cross}`, 'mine.jpg', JPG); assert.equal(own.status, 200, own.text);
  s = await shotOf(smem, cross);
  assert.deepEqual(s.media.map((m) => [m.id, m.original_name]), [[own.json.id, 'mine.jpg']]);

  // on the member's own department's project, a colleague's upload is listed
  const nile = (await admin.req('GET', '/api/overview')).json.projects.find((p) => p.name.startsWith('Nile Dental')).id;
  const nileShot = (await smem.req('GET', `/api/mkt/my-shots?department=${SITE}`)).json.shots.find((x) => x.project_id === nile && x.kind === 'photo');
  assert.ok(nileShot);
  const up = await slead.upload(`/api/mkt/upload?line=turnkey&project=${nile}&shot=${nileShot.id}`, 'site-colleague.jpg', JPG); assert.equal(up.status, 200, up.text);
  s = await shotOf(smem, nileShot.id);
  assert.deepEqual(s.media.map((m) => m.original_name), ['site-colleague.jpg']);
});
