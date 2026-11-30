// Renders the site's images with the package itself.
//
//   node website/scripts/render-server.mjs
//   open http://127.0.0.1:5192/?job=thumbs   (or job=stills, og, icons)
//
// The page draws each style with one controller and POSTs the snapshot back here;
// this server writes it into website/public. Local only, no dependencies.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, '..');
const pkg = resolve(site, '../packages/granients');
const PORT = Number(process.env.PORT ?? 5192);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

/** Resolve `rel` inside `root`, refusing anything that climbs out of it. */
function inside(root, rel) {
  const path = normalize(join(root, rel));
  return path.startsWith(root + '/') ? path : null;
}

async function body(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
  try {
    if (req.method === 'POST' && url.pathname === '/save') {
      const rel = url.searchParams.get('path') ?? '';
      if (!/^[a-z0-9/_-]+\.(webp|png|jpg|ico)$/.test(rel)) throw Object.assign(new Error(`bad path ${rel}`), { code: 400 });
      const out = inside(join(site, 'public'), rel);
      if (!out) throw Object.assign(new Error('outside public'), { code: 400 });
      const data = await body(req);
      await mkdir(dirname(out), { recursive: true });
      await writeFile(out, data);
      console.log(`saved ${rel} (${(data.length / 1024).toFixed(1)} kB)`);
      res.writeHead(204).end();
      return;
    }
    let file = null;
    if (url.pathname === '/') file = join(here, 'render.html');
    else if (url.pathname.startsWith('/pkg/')) file = inside(join(pkg, 'dist'), url.pathname.slice(5));
    else if (url.pathname.startsWith('/public/')) file = inside(join(site, 'public'), url.pathname.slice(8));
    else if (url.pathname === '/sheet') {
      // A contact sheet of rendered thumbnails, for checking them by eye.
      const { styles } = JSON.parse(await readFile(join(pkg, 'dist/styles.json'), 'utf8'));
      const only = url.searchParams.get('only');
      const cells = styles
        .filter((s) => !only || only.split(',').includes(s.category))
        .map((s) => `<figure><img src="/public/styles/${s.id.replace('/', '-')}.webp" loading="lazy"><figcaption>${s.id}</figcaption></figure>`)
        .join('');
      res.writeHead(200, { 'content-type': types['.html'] });
      res.end(`<!doctype html><style>body{margin:8px;background:#111;color:#999;font:10px ui-monospace}main{display:grid;grid-template-columns:repeat(${url.searchParams.get('cols') ?? 5},1fr);gap:6px}figure{margin:0}img{width:100%;display:block;aspect-ratio:16/10;background:#222}</style><main>${cells}</main>`);
      return;
    }
    if (!file) throw Object.assign(new Error('not found'), { code: 404 });
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  } catch (err) {
    const code = err.code === 'ENOENT' ? 404 : typeof err.code === 'number' ? err.code : 500;
    res.writeHead(code, { 'content-type': 'text/plain' }).end(String(err.message ?? err));
  }
});

server.listen(PORT, '127.0.0.1', () => console.log(`render server on http://127.0.0.1:${PORT}`));
