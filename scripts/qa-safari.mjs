#!/usr/bin/env node
/**
 * QA in Safari, driven through safaridriver (the WebDriver server built into macOS).
 *
 * One-time setup: run `sudo safaridriver --enable`, then in Safari turn on
 * Settings → Advanced → "Show features for web developers" and Develop → "Allow Remote Automation".
 *
 *   node scripts/qa-safari.mjs                    every category, one page at a time
 *   node scripts/qa-safari.mjs --pack retro,type  some categories
 *   node scripts/qa-safari.mjs --smoke            the app itself: a style from every category, then each export
 *
 * Needs the dev server (`pnpm dev`, port 5183). Safari opens its own automation window while this runs.
 * Look-alike checks are not repeated here: they do not depend on the browser, and `pnpm qa` covers them.
 * Results go to qa-out/safari*.json and contact sheets to qa-out/safari-<category>.jpg.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const outDir = join(root, 'qa-out');
const base = 'http://127.0.0.1:5183';
const PORT = 4445;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function reachable(url) {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(1500) })).ok;
  } catch {
    return false;
  }
}

if (!(await reachable(`${base}/qa.html`))) {
  console.error(`The dev server is not running at ${base}. Start it with \`pnpm dev\` and try again.`);
  process.exit(2);
}

/* ------------------------------------------------------------ WebDriver */

const driver = spawn('safaridriver', ['-p', String(PORT)], { stdio: ['ignore', 'ignore', 'pipe'] });
let driverError = '';
driver.stderr.on('data', (c) => (driverError += c));
driver.on('error', (e) => (driverError += e.message));
for (let i = 0; i < 50 && !(await reachable(`http://127.0.0.1:${PORT}/status`)); i++) await sleep(100);

async function wd(method, path, body) {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.value?.error) throw new Error(json.value?.message || json.value?.error || `HTTP ${res.status}`);
  return json.value;
}

let sid;
try {
  sid = (await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } })).sessionId;
} catch (e) {
  driver.kill();
  console.error(`Could not start Safari automation: ${e.message}${driverError ? `\n${driverError.trim()}` : ''}`);
  console.error('Check that `sudo safaridriver --enable` was run and Develop → Allow Remote Automation is on in Safari.');
  process.exit(2);
}

const session = (method, path, body) => wd(method, `/session/${sid}${path}`, body);
const exec = (script, scriptArgs = []) => session('POST', '/execute/sync', { script, args: scriptArgs });
const execAsync = (script, scriptArgs = []) => session('POST', '/execute/async', { script, args: scriptArgs });
const go = (url) => session('POST', '/url', { url });

async function finish(code) {
  try {
    await session('DELETE', '');
  } catch {
    /* already closed */
  }
  driver.kill();
  process.exit(code);
}

await session('POST', '/timeouts', { script: 15 * 60_000, pageLoad: 120_000 });
await session('POST', '/window/rect', { width: 1400, height: 1000 }).catch(() => {});
const version = await exec('return navigator.userAgent');
console.log(`Safari: ${version}`);
mkdirSync(outDir, { recursive: true });

/* ------------------------------------------------------------ QA pages */

/** Run one QA page and wait for its report. */
async function runPage(query, minutes = 15) {
  await go(`${base}/qa.html${query}`);
  const until = Date.now() + minutes * 60_000;
  while (Date.now() < until) {
    await sleep(2000);
    const json = await exec('return window.__qa ? JSON.stringify(window.__qa) : null').catch(() => null);
    if (json) {
      const sheet = await exec("const i = document.getElementById('qa-sheet'); return i ? i.src : null").catch(() => null);
      return { report: JSON.parse(json), sheet };
    }
  }
  const text = await exec('return document.body ? document.body.innerText.slice(0, 600) : ""').catch(() => '');
  throw new Error(`The QA page (${query}) did not finish. Page says: ${text}`);
}

async function runQa() {
  const spec = readFileSync(join(root, 'src/catalog/spec.ts'), 'utf8');
  const all = [...spec.matchAll(/key: '([a-z0-9-]+)'/g)].map((m) => m[1]);
  const packs = option('pack')?.split(',').filter(Boolean) ?? all;
  const results = { browser: version, general: null, packs: {} };
  let failures = 0;

  if (!option('pack')) {
    const { report } = await runPage('?pack=__general__');
    results.general = report.general;
    for (const g of report.general ?? []) {
      if (!g.ok) failures++;
      console.log(`  ${g.ok ? 'ok  ' : 'FAIL'} ${g.name}: ${g.detail}`);
    }
  }
  for (const key of packs) {
    process.stdout.write(`  ${key}… `);
    try {
      const { report, sheet } = await runPage(`?pack=${key}&shard`);
      const entries = report.entries ?? [];
      const failed = entries.filter((e) => !e.ok);
      failures += failed.length;
      results.packs[key] = { pass: entries.length - failed.length, total: entries.length, failed };
      console.log(`${entries.length - failed.length} of ${entries.length} pass`);
      for (const f of failed) for (const c of f.failed ?? []) console.log(`      ✗ ${f.id} — ${typeof c === 'string' ? c : `${c.name}: ${c.detail}`}`);
      if (sheet?.startsWith('data:image/jpeg;base64,')) writeFileSync(join(outDir, `safari-${key}.jpg`), Buffer.from(sheet.split(',')[1], 'base64'));
    } catch (e) {
      failures++;
      results.packs[key] = { error: e.message };
      console.log(`did not finish: ${e.message}`);
    }
  }
  writeFileSync(join(outDir, option('pack') ? `safari-${option('pack').replace(/[^a-z0-9]+/gi, '-')}.json` : 'safari.json'), JSON.stringify(results, null, 1));
  const total = Object.values(results.packs).reduce((n, p) => n + (p.total ?? 0), 0);
  const pass = Object.values(results.packs).reduce((n, p) => n + (p.pass ?? 0), 0);
  console.log(`Safari QA: ${pass} of ${total} entries pass${failures ? `; ${failures} problem${failures > 1 ? 's' : ''}` : ''}.`);
  return failures;
}

/* ------------------------------------------------------------- smoke test */

/**
 * The app itself, in the dev build (it exposes `window.__studio`): one style from every category is
 * applied and drawn, then every export is tried for real. The page's own modules are imported by the
 * URLs the app uses, so the test talks to the same store and renderer as the interface.
 */
const SMOKE = `
const done = arguments[arguments.length - 1];
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 100 && !(window.__studio && window.__studio.stage.engine); i++) await wait(100);
  const S = window.__studio;
  const out = { engine: !!(S && S.stage.engine), unavailable: S ? S.stage.unavailable : 'no __studio' };
  if (!out.engine) return out;
  const gl = S.stage.engine.ctx.gl;
  out.gl = { version: gl.getParameter(gl.VERSION), renderer: gl.getParameter(gl.RENDERER), colorBufferFloat: !!gl.getExtension('EXT_color_buffer_float'), halfFloat: !!gl.getExtension('EXT_color_buffer_half_float'), floatLinear: !!gl.getExtension('OES_texture_float_linear'), maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE) };
  const src = await (await fetch('/src/app/Library.tsx')).text();
  const url = (name) => { const m = src.match(new RegExp('"(/src/' + name + '\\\\.tsx?[^"]*)"')); return m ? m[1] : '/src/' + name + '.ts'; };
  const A = await import(url('state/actions'));
  const R = await import(url('registry'));
  const C = await import('/src/catalog/spec.ts');
  out.categories = {};
  for (const cat of C.CATEGORIES) {
    const item = R.LIBRARY.find((i) => i.category === cat.key && i.entry.role !== 'behaviour');
    if (!item) continue;
    const t0 = performance.now();
    S.stage.engine.errors.clear();
    try {
      if (item.entry.role === 'effect') { await A.applyEntry('gradients/mesh-gradient', 'replace'); }
      await A.applyEntry(item.entry, 'replace');
      await wait(150);
      const project = S.useStudio.getState().project;
      const px = S.stage.engine.readPixels(project, { width: 96, height: 60, time: 1.3 });
      let lit = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 24) lit++;
      out.categories[cat.key] = { entry: item.id, ms: Math.round(performance.now() - t0), litPct: Math.round(100 * lit / (px.length / 4)), errors: [...S.stage.engine.errors.values()].map((e) => e.slice(0, 160)) };
    } catch (e) {
      out.categories[cat.key] = { entry: item.id, error: String(e && e.message || e) };
    }
  }
  // Exports, over a simple animated composition.
  await A.applyEntry('gradients/mesh-gradient', 'replace');
  const project = S.useStudio.getState().project;
  const V = await import('/src/export/video.ts');
  const ST = await import('/src/export/still.ts');
  out.exports = {};
  const support = await V.probeMotion(320, 180, 30);
  out.exports.support = support;
  const resume = S.stage.hold();
  const base = { width: 320, height: 180, fps: 30, start: 0, length: 1, quality: 'high', transparent: false, crossfade: 0, dither: true, gifPalette: 'shared' };
  for (const format of ['mp4', 'webm', 'gif', 'frames']) {
    if ((format === 'mp4' && !support.mp4) || (format === 'webm' && !support.webm)) { out.exports[format] = 'not supported by this browser'; continue; }
    try {
      const blob = await V.exportMotion(S.stage.engine, project, { ...base, format, fps: format === 'gif' ? 25 : 30 }, support, 'safari-check');
      out.exports[format] = { type: blob.type, kb: Math.round(blob.size / 1024) };
    } catch (e) { out.exports[format] = 'failed: ' + String(e && e.message || e); }
  }
  resume();
  for (const format of ['png', 'jpeg', 'webp']) {
    try {
      if (format === 'webp' && !(await ST.canEncodeWebp())) { out.exports[format] = 'not supported by this browser'; continue; }
      const blob = await ST.renderStill(S.stage.engine, project, { width: 800, height: 450, format, quality: 0.9, transparent: false, time: 1 });
      const bmp = await createImageBitmap(blob);
      out.exports[format] = { type: blob.type, kb: Math.round(blob.size / 1024), size: [bmp.width, bmp.height] };
    } catch (e) { out.exports[format] = 'failed: ' + String(e && e.message || e); }
  }
  try {
    const vsrc = await (await fetch('/src/export/video.ts')).text();
    const MB = await import(vsrc.match(/"(\\/node_modules\\/\\.vite\\/deps\\/mediabunny\\.js[^"]*)"/)[1]);
    out.exports.audio = { aac: await MB.canEncodeAudio('aac'), opus: await MB.canEncodeAudio('opus') };
  } catch (e) { out.exports.audio = 'unknown: ' + String(e && e.message || e); }
  return out;
})().then(done, (e) => done({ error: String(e && e.stack || e) }));
`;

async function runSmoke() {
  await go(`${base}/`);
  await sleep(2500);
  const result = await execAsync(SMOKE);
  writeFileSync(join(outDir, 'safari-smoke.json'), JSON.stringify({ browser: version, ...result }, null, 1));
  console.log(JSON.stringify(result, null, 1));
  return result.error || !result.engine ? 1 : 0;
}

try {
  const code = args.includes('--smoke') ? await runSmoke() : await runQa();
  await finish(code ? 1 : 0);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  await finish(2);
}
