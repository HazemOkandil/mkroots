// Guide text that must match what the app really does. Run: node --test tests/unit/readme-text.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (rel) => fs.readFileSync(fileURLToPath(new URL('../../' + rel, import.meta.url)), 'utf8');

test('A22: activity feed line', () => assert.ok(read('README.md').includes("- **Activity feed** (coordinator; also the CEO if you tick *Also let the CEO see them* in Setup → Access). Who did what, when. Tick *Document access only* to see just who opened or downloaded which document.")));
