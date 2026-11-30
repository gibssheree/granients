// Writes the style catalogue (generated/styles.json) and the Claude skill's style reference
// (skill/granients/references/styles.md) from the studio's own library, so they never drift.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const here = (p) => new URL(p, import.meta.url).pathname;
const repo = here('../../../');

const server = await createServer({
  configFile: false,
  root: repo,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  resolve: { alias: { '@': `${repo}src` } },
  optimizeDeps: { noDiscovery: true, include: [] },
});

try {
  const registry = await server.ssrLoadModule('/src/registry.ts');
  const spec = await server.ssrLoadModule('/src/catalog/spec.ts');
  await registry.loadAllRenderers();

  const KIND = { generator: 'picture', direction: 'scene', effect: 'effect' };
  // Shader sources include the shared preamble, which declares the pointer uniforms; count uses beyond that.
  const pointerUses = (text) => (text.match(/\bu_pointer\w*|\bpointer\b|signals\??\.(click|drag)/g) ?? []).length;
  const baseline = pointerUses(registry.getGenerator('gradient.classic')?.source ?? '');
  // Descriptions are written for the studio; drop what only applies there (exporting, dragging handles).
  const studioOnly = /\bexports? (as|animated)\b|\bon the canvas\b|editable code|edit the code|change the code|is editable|yours to change|^Drag the\b/i;
  const clean = (text) => {
    const out = text
      .replace(/,? as two layers you can edit separately/g, '')
      .split(/(?<=\.)\s+/)
      .filter((sentence) => !studioOnly.test(sentence))
      .join(' ')
      .replace(/,? (?:that|which) exports? as \w+/g, '')
      .replace(/ you can drag/g, '')
      .replace(/\b([Aa])n editable (?=[^aeiou])/g, '$1 ')
      .replace(/\b([Aa]n?) editable /g, '$1 ')
      .trim();
    return out || text;
  };
  const styles = [];
  for (const item of registry.LIBRARY) {
    const { entry } = item;
    const kind = KIND[entry.role];
    if (!kind) continue; // behaviours change another layer; they are not styles of their own
    const first = entry.layers[0];
    const gen = first && registry.getGenerator(first.generator);
    const colors = first?.palette ?? gen?.palette?.default ?? [];
    const interactive = entry.layers.some((l) => {
      const g = registry.getGenerator(l.generator);
      return pointerUses(g?.source ?? '') > baseline || /pointer|click|drag/.test(JSON.stringify(l.motion ?? {}));
    }) || /\bthe pointer\b/i.test(entry.description);
    styles.push({
      id: entry.id,
      name: item.name,
      category: item.category,
      categoryTitle: spec.CATEGORY_BY_KEY.get(item.category)?.title ?? item.category,
      kind,
      animated: !!entry.animated,
      interactive,
      description: clean(entry.description),
      colors: [...colors],
    });
  }
  const categories = spec.CATEGORIES.map((c) => ({ key: c.key, title: c.title, count: styles.filter((s) => s.category === c.key).length })).filter((c) => c.count > 0);

  mkdirSync(here('../generated'), { recursive: true });
  writeFileSync(here('../generated/styles.json'), JSON.stringify({ styles, categories }, null, 1));

  // The skill's reference: grouped by category, one line per style, easy to grep.
  const lines = [
    '# Style catalogue',
    '',
    `${styles.length} styles. Pass the id as \`preset\` (pictures and scenes) or in \`effects\` (effects). Colours are each style's own palette; any style takes \`colors\` to recolour it.`,
    '',
    'Kinds: **picture** draws on its own; **scene** is a full art direction with several layers; **effect** goes on top of a picture (`effects`).',
    'Flags: `still` = does not move; `pointer` = reacts to the pointer.',
    '',
  ];
  for (const cat of categories) {
    lines.push(`## ${cat.title} (\`${cat.key}\`, ${cat.count})`, '');
    for (const s of styles.filter((x) => x.category === cat.key)) {
      const flags = [s.kind !== 'picture' ? s.kind : null, s.animated ? null : 'still', s.interactive ? 'pointer' : null].filter(Boolean);
      lines.push(`- \`${s.id}\` **${s.name}**${flags.length ? ` _(${flags.join(', ')})_` : ''}: ${s.description}${s.colors.length ? ` Colours: ${s.colors.join(' ')}` : ''}`);
    }
    lines.push('');
  }
  mkdirSync(here('../skill/granients/references'), { recursive: true });
  writeFileSync(here('../skill/granients/references/styles.md'), lines.join('\n'));
  // Pin the CDN version in the skill to this package's version, and check every style id it names exists.
  const { version } = JSON.parse(readFileSync(here('../package.json'), 'utf8'));
  const known = new Set(styles.map((s) => s.id));
  const unknown = [];
  for (const file of ['../skill/granients/SKILL.md', '../skill/granients/references/api.md', '../README.md']) {
    if (!existsSync(here(file))) continue;
    const text = readFileSync(here(file), 'utf8').replace(/granients@\d+\.\d+\.\d+/g, `granients@${version}`);
    writeFileSync(here(file), text);
    for (const m of text.matchAll(/[`"'=]((?:[a-z]+)\/[a-z0-9-]+)[`"',]/g)) {
      const [cat] = m[1].split('/');
      if (categories.some((c) => c.key === cat) && !known.has(m[1])) unknown.push(`${file.replace('../', '')}: ${m[1]}`);
    }
  }
  if (unknown.length) throw new Error(`Unknown style ids:\n${unknown.join('\n')}`);
  console.log(`styles: ${styles.length} (${categories.length} categories), version ${version}`);
} finally {
  await server.close();
}
