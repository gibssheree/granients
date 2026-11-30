// Zips the Claude skill for upload to claude.ai (Settings → Capabilities → Skills).
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const here = (p) => new URL(p, import.meta.url).pathname;
const out = here('../granients-skill.zip');
rmSync(out, { force: true });
execFileSync('zip', ['-rq', '-X', out, 'granients', '-x', '*.DS_Store'], { cwd: here('../skill') });
console.log(`skill zip: ${out}`);
