// Copies the Claude skill into the Claude plugin at plugins/granients, and keeps the plugin's version
// equal to this package's. The package's skill folder is the source; never edit the plugin's copy.
// `node plugin.mjs --check` changes nothing and fails if the plugin is out of date.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const here = (p) => new URL(p, import.meta.url).pathname;
const source = here('../skill/granients');
const plugin = here('../../../plugins/granients');
const target = join(plugin, 'skills/granients');
const manifest = join(plugin, '.claude-plugin/plugin.json');
const check = process.argv.includes('--check');

const junk = (name) => name === '.DS_Store' || name === 'Thumbs.db' || name === 'desktop.ini' || name === '__MACOSX';
/** Every file under `dir`, as paths relative to it, without system junk. */
const files = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true }).map(String).filter((p) => !p.split('/').some(junk) && statSync(join(dir, p)).isFile())
    : [];

const { version } = JSON.parse(readFileSync(here('../package.json'), 'utf8'));
const pluginJson = JSON.parse(readFileSync(manifest, 'utf8'));

if (check) {
  const problems = [];
  const want = files(source).sort();
  const have = files(target).sort();
  for (const f of want) {
    if (!have.includes(f)) problems.push(`missing ${f}`);
    else if (!readFileSync(join(source, f)).equals(readFileSync(join(target, f)))) problems.push(`differs ${f}`);
  }
  for (const f of have) if (!want.includes(f)) problems.push(`extra ${f}`);
  if (pluginJson.version !== version) problems.push(`plugin.json version ${pluginJson.version}, package ${version}`);
  const pins = readFileSync(join(plugin, 'README.md'), 'utf8').match(/granients@\d+\.\d+\.\d+/g) ?? [];
  if (pins.some((p) => p !== `granients@${version}`)) problems.push(`README.md names ${pins.join(', ')}, package ${version}`);
  if (problems.length) {
    console.error(`The Claude plugin is out of date. Run pnpm build:lib.\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log(`plugin: up to date (${want.length} skill files, version ${version})`);
} else {
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true, filter: (src) => !junk(src.split('/').pop()) });
  if (pluginJson.version !== version) {
    pluginJson.version = version;
    writeFileSync(manifest, `${JSON.stringify(pluginJson, null, 2)}\n`);
  }
  const readme = join(plugin, 'README.md');
  writeFileSync(readme, readFileSync(readme, 'utf8').replace(/granients@\d+\.\d+\.\d+/g, `granients@${version}`));
  console.log(`plugin: ${relative(process.cwd(), plugin)} (skill copied, version ${version})`);
}
