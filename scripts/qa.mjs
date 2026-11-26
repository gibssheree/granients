#!/usr/bin/env node
/**
 * Headless QA: runs /qa.html in an installed Chrome and reports the result.
 *
 *   pnpm qa                          every built entry
 *   pnpm qa --pack liquid            one category (comma-separate several)
 *   pnpm qa --entry liquid/metaballs one entry, saving three large frames to look at
 *
 * Saves contact sheets to qa-out/<scope or category>.jpg and the full report to qa-out/<scope>.json.
 * A full run checks each category in its own headless browser, two at a time (QA_PARALLEL=n to change).
 * Uses the dev server on port 5183 if it is running, otherwise starts a temporary one.
 * Exits with code 1 if any check fails.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const pack = option('pack');
const entry = option('entry');
const outDir = resolve(root, option('out') ?? 'qa-out');
const scope = entry ? entry.replace(/[^a-z0-9]+/gi, '-') : pack ? pack.replace(/[^a-z0-9]+/gi, '-') : 'all';

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  ].filter(Boolean);
  for (const path of candidates) if (existsSync(path)) return path;
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
    const found = spawnSync('which', [name], { encoding: 'utf8' });
    if (found.status === 0 && found.stdout.trim()) return found.stdout.trim();
  }
  return null;
}

async function reachable(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

function dumpDom(chrome, url, profile) {
  return new Promise((done, fail) => {
    const child = spawn(
      chrome,
      [
        '--headless=new',
        `--user-data-dir=${profile}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--hide-scrollbars',
        '--window-size=1400,1000',
        '--virtual-time-budget=600000',
        '--dump-dom',
        url,
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] },
    );
    const chunks = [];
    child.stdout.on('data', (c) => chunks.push(c));
    child.on('error', fail);
    child.on('close', () => done(Buffer.concat(chunks).toString('utf8')));
    setTimeout(() => {
      child.kill();
      fail(new Error('Chrome did not finish within 5 minutes.'));
    }, 300_000).unref();
  });
}

const chrome = findChrome();
if (!chrome) {
  console.error('No Chrome, Chromium, Edge or Brave was found. Set CHROME_PATH to a Chromium-based browser, or open /qa.html in any browser.');
  process.exit(2);
}

let base = 'http://127.0.0.1:5183';
let server = null;
if (!(await reachable(`${base}/qa.html`))) {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', server: { port: 5199, strictPort: false, host: '127.0.0.1' } });
  await server.listen();
  base = `http://127.0.0.1:${server.config.server.port}`;
}

/** Run one QA page in a fresh headless Chrome and return its report and contact sheet. */
async function runPage(query) {
  const profile = mkdtempSync(join(tmpdir(), 'generative-studio-qa-'));
  let html = '';
  try {
    html = await dumpDom(chrome, `${base}/qa.html${query}`, profile);
  } finally {
    rmSync(profile, { recursive: true, force: true });
  }
  const json = /<script type="application\/json" id="qa-json">([\s\S]*?)<\/script>/.exec(html);
  if (!json) {
    const overlay = /<vite-error-overlay|Failed to resolve import|SyntaxError/.test(html);
    throw new Error(overlay ? 'The page did not load: a source file has a syntax or import error. Run `pnpm typecheck` and check the dev server output.' : `The QA page (${query || 'all'}) did not finish. Open /qa.html${query} in a browser to see why.`);
  }
  const sheet = /<img id="qa-sheet" src="data:image\/jpeg;base64,([^"]+)"/.exec(html);
  return { report: JSON.parse(json[1]), sheet: sheet ? Buffer.from(sheet[1], 'base64') : null };
}

/** The same rule as `looksAlike` in src/qa/main.ts: brightness layout correlation plus average colour. */
function looksAlike(a, b) {
  const colour = Math.hypot(a.avg[0] - b.avg[0], a.avg[1] - b.avg[1], a.avg[2] - b.avg[2]);
  if (colour >= 14) return false;
  const n = a.lum.length;
  const ma = a.lum.reduce((s, v) => s + v, 0) / n;
  const mb = b.lum.reduce((s, v) => s + v, 0) / n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    cov += (a.lum[i] - ma) * (b.lum[i] - mb);
    va += (a.lum[i] - ma) ** 2;
    vb += (b.lum[i] - mb) ** 2;
  }
  const flatA = Math.sqrt(va / n) < 0.75;
  const flatB = Math.sqrt(vb / n) < 0.75;
  if (flatA || flatB) return flatA && flatB && colour < 8;
  return cov / Math.sqrt(va * vb) > 0.93;
}

/** Pairs of entries that look the same. Effects are compared only with effects, by what they change. */
function lookAlikes(entries) {
  const out = [];
  for (let a = 0; a < entries.length; a++) {
    for (let b = a + 1; b < entries.length; b++) {
      const sa = entries[a].signature;
      const sb = entries[b].signature;
      if (!sa || !sb || (sa.effect === null) !== (sb.effect === null)) continue;
      const sameStrength = sa.effect === null || Math.abs(sa.effect - sb.effect) / Math.max(sa.effect, sb.effect, 1e-6) < 0.15;
      if (sameStrength && looksAlike(sa, sb)) out.push(`${entries[a].name} ≈ ${entries[b].name}`);
    }
  }
  return out;
}

let report;
const sheets = [];
mkdirSync(outDir, { recursive: true });
try {
  if (entry || pack) {
    const result = await runPage(entry ? `?entry=${encodeURIComponent(entry)}` : `?pack=${encodeURIComponent(pack)}`);
    report = result.report;
    if (result.sheet) sheets.push([join(outDir, `${scope}.jpg`), result.sheet]);
  } else {
    // The whole library is too much for one page: check each category in its own browser,
    // a few at a time, then run the library-wide checks once and compare every entry with every other.
    const spec = readFileSync(join(root, 'src/catalog/spec.ts'), 'utf8');
    const keys = [...spec.matchAll(/key: '([a-z0-9-]+)'/g)].map((m) => m[1]).filter((k) => existsSync(join(root, 'src/packs', k)));
    const jobs = [{ key: null, query: '?pack=__general__' }, ...keys.map((k) => ({ key: k, query: `?pack=${k}&shard` }))];
    const results = new Array(jobs.length);
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const i = next++;
        results[i] = await runPage(jobs[i].query);
        process.stdout.write(`  checked ${jobs[i].key ?? 'catalogue and compositor'}\n`);
      }
    };
    // Two browsers at a time keeps the machine cool; set QA_PARALLEL to change it.
    const parallel = Math.max(1, Math.min(4, Number(process.env.QA_PARALLEL) || 2));
    await Promise.all(Array.from({ length: parallel }, worker));
    const entries = results.flatMap((r) => r.report.entries);
    const alike = lookAlikes(entries);
    const general = [...results[0].report.general, { name: 'entries look different', ok: alike.length === 0, detail: alike.join('; ') || 'no two entries share a brightness pattern and average colour' }];
    report = {
      done: true,
      ok: general.every((c) => c.ok) && entries.every((e) => e.ok),
      scope: 'all',
      coverage: results[0].report.coverage,
      general,
      entries,
    };
    jobs.forEach((job, i) => {
      if (job.key && results[i].sheet) sheets.push([join(outDir, `${job.key}.jpg`), results[i].sheet]);
    });
  }
} catch (e) {
  await server?.close();
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(2);
}
await server?.close();

writeFileSync(join(outDir, `${scope}.json`), JSON.stringify(report, null, 2));
for (const [path, data] of sheets) writeFileSync(path, data);

if (report.error) {
  console.error(`QA could not run: ${report.error}`);
  process.exit(2);
}

const failedGeneral = report.general.filter((c) => !c.ok);
const failedEntries = report.entries.filter((e) => !e.ok);
console.log(`QA ${report.scope}: ${report.entries.length - failedEntries.length} of ${report.entries.length} entries pass. Coverage ${report.coverage.built} of ${report.coverage.total}.`);
for (const c of failedGeneral) console.log(`  ✗ ${c.name}: ${c.detail}`);
for (const e of failedEntries) {
  console.log(`  ✗ ${e.id}`);
  for (const f of e.failed) console.log(`      ${f}`);
}
// Headless Chrome runs on virtual time, so timings are only meaningful when /qa.html is opened in a browser window.
console.log('  timings: open /qa.html in a browser window to measure speed (headless runs use virtual time)');
if (sheets.length === 1) console.log(`  ${entry ? 'frames' : 'contact sheet'}: ${sheets[0][0]}`);
else if (sheets.length > 1) console.log(`  contact sheets: ${outDir}/<category>.jpg (${sheets.length} files)`);
process.exit(report.ok ? 0 : 1);
