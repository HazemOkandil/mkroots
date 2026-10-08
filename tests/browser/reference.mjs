// Photographs every screen of every demo role at every size, on a throwaway demo server.
//   node tests/browser/reference.mjs <outDir> [--who dlead,admin] [--sizes 1440x900,390x844] [--match <regex>] [--parallel <n>] [--root <checkout folder>] [--test-copy off]
// Writes <outDir>/<who>/<name>-<w>x<h>.png and <outDir>/index.json. The default <outDir> for the 1.1 reference set is
// tests/browser/out/reference-1.1 (git-ignored). --root points at another checkout (for example a 1.1 worktree).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startDemo } from '../helpers/demo-server.mjs';
import { shootAll, SIZES, ROLE_SCREENS } from './screens.mjs';

async function main(argv) {
  const args = {}; const rest = [];
  for (let i = 0; i < argv.length; i++) { if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[++i]; else rest.push(argv[i]); }
  if (!rest[0]) { console.error('Usage: node tests/browser/reference.mjs <outDir> [--who a,b] [--sizes 1440x900,...] [--match regex] [--parallel n] [--root folder]'); return 2; }
  const outDir = path.resolve(rest[0]);
  const sizes = args.sizes ? args.sizes.split(',').map((s) => s.split('x').map(Number)) : SIZES;
  const who = args.who ? args.who.split(',') : null;
  const match = args.match ? new RegExp(args.match) : null;
  fs.rmSync(outDir, { recursive: true, force: true }); // never mix new pictures with old ones
  // --test-copy off: no TEST COPY strip in the pictures (ruling F3), for before/after comparisons of the app's own look
  const demo = await startDemo({ ...(args.root ? { root: args.root } : {}), ...(args['test-copy'] === 'off' ? { testCopy: false } : {}) });
  let index;
  try { index = await shootAll(demo, outDir, { sizes, who, match, concurrency: Number(args.parallel || 1), log: (l) => console.log(l) }); }
  finally { await demo.stop(); }
  const roles = who || Object.keys(ROLE_SCREENS);
  const wanted = roles.reduce((n, r) => n + ROLE_SCREENS[r].filter((s) => !match || match.test(s.name)).length * sizes.length, 0);
  const missing = index.shots.filter((s) => !fs.existsSync(path.join(outDir, s.file)));
  const notReady = index.shots.filter((s) => !s.ready || s.problem || s.error);
  console.log(`\n${index.count} pictures listed in ${path.join(outDir, 'index.json')} (${wanted} expected).`);
  if (notReady.length) console.log(`${notReady.length} did not open cleanly: ${[...new Set(notReady.map((s) => `${s.who}/${s.name}`))].join(', ')}`);
  console.log(`Console errors across all screens: ${index.shots.reduce((n, s) => n + s.consoleErrors, 0)} (not required to be zero on 1.1).`);
  if (index.count !== wanted || missing.length) { console.error(`FAILED: expected ${wanted} pictures, listed ${index.count}, ${missing.length} files missing.`); return 1; }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error(e); process.exit(1); });
