#!/usr/bin/env node
// granients command line: browse styles, print ready-to-paste code, install the Claude skill.
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const catalogue = () => JSON.parse(readFileSync(join(root, 'dist', 'styles.json'), 'utf8'));

const [command = 'help', ...rest] = process.argv.slice(2);
const flags = new Map();
const words = [];
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (a.startsWith('--')) {
    const [k, v] = a.slice(2).split('=');
    const next = rest[i + 1];
    if (v !== undefined) flags.set(k, v);
    else if (next !== undefined && !next.startsWith('--') && ['category', 'colors', 'dir', 'kind', 'effects'].includes(k)) flags.set(k, rest[++i]);
    else flags.set(k, true);
  } else words.push(a);
}

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const dim = (s) => (tty ? `\x1b[2m${s}\x1b[0m` : s);
const bold = (s) => (tty ? `\x1b[1m${s}\x1b[0m` : s);
const die = (message) => {
  console.error(message);
  process.exit(1);
};

function find(query) {
  const { styles } = catalogue();
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return styles.filter((s) => {
    if (flags.has('category') && s.category !== flags.get('category')) return false;
    if (flags.has('kind') && s.kind !== flags.get('kind')) return false;
    const text = `${s.id} ${s.name} ${s.categoryTitle} ${s.kind} ${s.description}`.toLowerCase();
    return terms.every((t) => text.includes(t));
  });
}

function list() {
  const found = find(words.join(' '));
  if (flags.has('json')) return console.log(JSON.stringify(found, null, 2));
  if (!found.length) return console.log('No styles match. Try fewer words, or `granients categories`.');
  let category = '';
  for (const s of found) {
    if (s.categoryTitle !== category) {
      category = s.categoryTitle;
      console.log(`\n${bold(category)}`);
    }
    const tags = [s.kind !== 'picture' ? s.kind : '', s.animated ? '' : 'still', s.interactive ? 'pointer' : ''].filter(Boolean).join(', ');
    console.log(`  ${s.id.padEnd(40)} ${s.name}${tags ? dim(` (${tags})`) : ''}`);
    if (flags.has('long')) console.log(dim(`    ${s.description}`));
  }
  console.log(dim(`\n${found.length} style${found.length === 1 ? '' : 's'}. Add --long for descriptions, --json for data.`));
}

function categories() {
  const { categories } = catalogue();
  for (const c of categories) console.log(`  ${c.key.padEnd(14)} ${c.title} ${dim(`(${c.count})`)}`);
}

function show() {
  const id = words[0];
  const s = catalogue().styles.find((x) => x.id === id);
  if (!s) die(`Unknown style "${id}". Run \`granients list\` to see them.`);
  console.log(`${bold(s.name)}  ${dim(s.id)}\n${s.categoryTitle}, ${s.kind}${s.animated ? ', animated' : ', still'}${s.interactive ? ', follows the pointer' : ''}\n\n${s.description}\n\nColours: ${s.colors.join(' ') || 'its own'}`);
}

function snippet() {
  const id = words[0] ?? 'gradients/mesh-gradient';
  const s = catalogue().styles.find((x) => x.id === id);
  if (!s) die(`Unknown style "${id}". Run \`granients list\` to see them.`);
  const isEffect = s.kind === 'effect';
  const preset = isEffect ? 'gradients/mesh-gradient' : id;
  const effects = [...(isEffect ? [id] : []), ...String(flags.get('effects') ?? '').split(',').filter(Boolean)];
  const colors = flags.has('colors') ? String(flags.get('colors')).split(',').filter(Boolean) : null;
  const attrs = [`preset="${preset}"`, colors ? `colors="${colors.join(',')}"` : '', effects.length ? `effects="${effects.join(',')}"` : ''].filter(Boolean).join(' ');
  const props = [`preset="${preset}"`, colors ? `colors={${JSON.stringify(colors)}}` : '', effects.length ? `effects={${JSON.stringify(effects)}}` : ''].filter(Boolean).join(' ');
  const version = pkg.version;

  if (flags.has('react')) {
    console.log(`// npm install granients
import { Gradient } from 'granients/react';

export function Hero() {
  return (
    <Gradient ${props} style={{ height: 480 }}>
      <h1>Your headline</h1>
    </Gradient>
  );
}`);
  } else if (flags.has('npm')) {
    console.log(`<!-- npm install granients, then in your entry file: import 'granients/element'; -->
<generative-gradient ${attrs} style="height: 480px">
  <h1>Your headline</h1>
</generative-gradient>`);
  } else {
    console.log(`<script type="module" src="https://cdn.jsdelivr.net/npm/granients@${version}/dist/element.js"></script>

<generative-gradient ${attrs} style="height: 480px">
  <h1>Your headline</h1>
</generative-gradient>`);
  }
}

function skill() {
  const source = join(root, 'skill', 'granients');
  const base = flags.has('dir') ? resolve(String(flags.get('dir'))) : flags.has('global') ? join(homedir(), '.claude', 'skills') : join(process.cwd(), '.claude', 'skills');
  const target = join(base, 'granients');
  if (existsSync(target) && !flags.has('force')) die(`${target} already exists. Add --force to replace it.`);
  if (existsSync(target)) rmSync(target, { recursive: true });
  cpSync(source, target, { recursive: true });
  console.log(`Installed the granients skill to ${target}`);
  console.log(dim(flags.has('global') ? 'Claude Code will use it in every project.' : 'Claude Code will use it in this project. Use --global for every project.'));
}

function help() {
  console.log(`${bold('granients')} ${pkg.version}: ${catalogue().styles.length} animated gradient and generative styles for the web.

  ${bold('list')} [words] [--category key] [--kind picture|scene|effect] [--long] [--json]
      Find styles. Example: granients list aurora
  ${bold('categories')}
      The 16 categories.
  ${bold('show')} <id>
      One style's description and colours.
  ${bold('snippet')} <id> [--react | --npm] [--colors "#a,#b,#c"] [--effects id,id]
      Ready-to-paste code (a CDN script tag by default).
  ${bold('skill')} [--global | --dir path] [--force]
      Install the Claude skill into .claude/skills (this project), or ~/.claude/skills with --global.
`);
}

const commands = { list, ls: list, search: list, categories, show, snippet, skill, help, '--help': help, '-h': help, '--version': () => console.log(pkg.version), '-v': () => console.log(pkg.version) };
(commands[command] ?? (() => die(`Unknown command "${command}". Run \`granients help\`.`)))();
