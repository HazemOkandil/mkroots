// Runs the QA scripts in tests/qa (01..11, then tests/qa/verify) against a throwaway --demo server.
//   node tests/run-qa.mjs [--port 8099] [--write-baseline <file>] [--expect <file>]
// The scripts are copied to a temp work folder first, so the committed JSON state is never read or changed.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startDemo } from './helpers/demo-server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const QA_SRC = path.join(HERE, 'qa');
// D19: these three hard-code a session scratchpad path, so they cannot run here. access-lib is only a helper module.
const SKIP = new Set(['QA-VERIFY-ui-capture.mjs', 'QA-VERIFY-ui-probe.mjs', 'QA-VERIFY-fin-labels.mjs', 'QA-VERIFY-access-lib.mjs']);
const SCRIPT_TIMEOUT_MS = 5 * 60 * 1000;

function parseArgs(argv) {
  const o = { port: 8099, write: null, expect: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[++i]; };
    if (a === '--port') o.port = Number(next());
    else if (a === '--write-baseline') o.write = path.resolve(next());
    else if (a === '--expect') o.expect = path.resolve(next());
    else throw new Error(`Unknown option ${a}`);
  }
  if (!Number.isInteger(o.port) || o.port < 1 || o.port > 65535) throw new Error('--port must be a port number');
  return o;
}

function listScripts(workDir) {
  const numbered = fs.readdirSync(workDir).filter((f) => /^(0[1-9]|1[01])-.*\.mjs$/.test(f)).sort();
  const verify = fs.readdirSync(path.join(workDir, 'verify')).filter((f) => f.endsWith('.mjs') && !SKIP.has(f)).sort().map((f) => path.join('verify', f));
  return [...numbered, ...verify];
}

function runScript(workDir, rel, env) {
  return new Promise((resolve) => {
    const out = [];
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', rel], { cwd: workDir, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, SCRIPT_TIMEOUT_MS);
    for (const s of [child.stdout, child.stderr]) { s.setEncoding('utf8'); s.on('data', (d) => out.push(d)); }
    child.once('error', (e) => { out.push(String(e)); });
    child.once('close', (code) => { clearTimeout(timer); resolve({ code: timedOut ? -1 : code, timedOut, text: out.join('') }); });
  });
}

const routeOf = (rec) => `${rec.method} ${String(rec.path).split('?')[0]}`;

function readIssues(workDir) {
  const f = path.join(workDir, 'server-issues.jsonl');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, ''));

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const baseline = opts.expect ? readJson(opts.expect) : null;
  const cookie = process.env.SESSION_COOKIE || 'dfsession_qa'; // the QA scripts and the server must agree on the cookie name
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-qa-'));
  for (const f of fs.readdirSync(QA_SRC)) if (f.endsWith('.mjs')) fs.copyFileSync(path.join(QA_SRC, f), path.join(workDir, f));
  fs.cpSync(path.join(QA_SRC, 'verify'), path.join(workDir, 'verify'), { recursive: true });

  const demo = await startDemo({ port: opts.port, env: { SESSION_COOKIE: cookie } });
  const scriptEnv = { ...process.env, QA_BASE: demo.base };
  scriptEnv.SESSION_COOKIE = cookie;

  const scripts = listScripts(workDir);
  const fails = new Map(); // label -> { script, detail }
  let failedChecks = 0, scriptErrors = 0;
  let fullLog = '';
  try {
    for (const rel of scripts) {
      const r = await runScript(workDir, rel, scriptEnv);
      fullLog += `\n===== ${rel} (exit ${r.code}${r.timedOut ? ', timed out' : ''}) =====\n${r.text}`;
      let n = 0;
      for (const line of r.text.split(/\r?\n/)) {
        if (!line.startsWith('FAIL  ')) continue;
        n++; failedChecks++;
        const body = line.slice(6); const cut = body.indexOf('  — ');
        const label = (cut < 0 ? body : body.slice(0, cut)).trim();
        if (!fails.has(label)) fails.set(label, { script: rel, detail: cut < 0 ? '' : body.slice(cut + 4).trim() });
      }
      if (r.code !== 0) { scriptErrors++; console.log(`SCRIPT ERROR  ${rel} (exit ${r.code}${r.timedOut ? ', timed out' : ''})`); }
      console.log(`  ${rel}: ${n} failed check(s)`);
    }
  } finally { await demo.stop(); }

  const issues = readIssues(workDir).filter((i) => i.kind === '5xx' || i.kind === 'NETERR');
  const routes = new Map();
  for (const i of issues) routes.set(i.kind === 'NETERR' ? `NETERR ${routeOf(i)}` : routeOf(i), i.status || 0);
  const serverLines = demo.errors();
  const serverErrors = issues.length + serverLines.length;
  const unexplained = serverLines.filter((l) => /Unexpected error/.test(l));

  for (const [label, f] of fails) console.log(`FAIL  ${label}${f.detail ? '  — ' + f.detail : ''}   [${f.script}]`);
  for (const r of routes.keys()) console.log(`5XX   ${r}`);
  console.log(`QA SUMMARY scripts=${scripts.length} failed_checks=${failedChecks} script_errors=${scriptErrors} server_errors=${serverErrors}`);

  let exit = 0;
  if (opts.write) {
    const old = fs.existsSync(opts.write) ? readJson(opts.write) : { fails: {}, server_error_routes: {} };
    const out = { fails: {}, server_error_routes: {} };
    for (const label of fails.keys()) out.fails[label] = (old.fails || {})[label] ?? '';
    for (const r of routes.keys()) out.server_error_routes[r] = (old.server_error_routes || {})[r] ?? '';
    fs.writeFileSync(opts.write, JSON.stringify(out, null, 2) + '\n');
    console.log(`Baseline written to ${opts.write}`);
    if (scriptErrors) exit = 1;
  } else if (baseline) {
    const known = baseline.fails || {}, knownRoutes = baseline.server_error_routes || {};
    const newFails = [...fails.keys()].filter((l) => !(l in known));
    const newRoutes = [...routes.keys()].filter((r) => !(r in knownRoutes));
    const fixed = Object.keys(known).filter((l) => !fails.has(l)).map((l) => `${l}  (${known[l]})`)
      .concat(Object.keys(knownRoutes).filter((r) => !routes.has(r)).map((r) => `${r}  (${knownRoutes[r]})`));
    for (const f of fixed) console.log(`FIXED ${f}`);
    for (const l of newFails) console.log(`NEW FAILURE  ${l}`);
    for (const r of newRoutes) console.log(`NEW 5XX  ${r}`);
    for (const l of unexplained) console.log(`NEW SERVER ERROR  ${l}`);
    if (newFails.length || newRoutes.length || unexplained.length || scriptErrors) exit = 1;
    console.log(exit ? 'QA RESULT  worse than the baseline' : 'QA RESULT  no worse than the baseline');
  } else if (failedChecks || scriptErrors || serverErrors) exit = 1;

  if (exit || opts.write) { const f = path.join(workDir, 'qa-output.txt'); fs.writeFileSync(f, fullLog); console.log(`Full output kept in ${f}`); }
  else fs.rmSync(workDir, { recursive: true, force: true });
  return exit;
}

main().then((c) => process.exit(c), (e) => { console.error(e && e.stack || e); process.exit(2); });
