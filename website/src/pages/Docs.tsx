import { useEffect, useState, type ReactNode } from 'react';
import { CodeBlock, CodeTabs } from '../components/CodeBlock';
import { CATEGORY_COUNT, CDN, INSTALL, SKILL_ZIP, STYLE_COUNT, VERSION } from '../lib/site';
import { Link } from '../lib/router';
import { usePageMeta } from '../lib/hooks';
import { pageMeta } from '../lib/meta';
import { Chevron } from '../components/icons';

const SECTIONS = [
  ['getting-started', 'Getting started'],
  ['options', 'Options'],
  ['element', 'The element'],
  ['react', 'React'],
  ['javascript', 'JavaScript'],
  ['catalogue', 'The catalogue'],
  ['snapshot', 'Snapshots'],
  ['performance', 'Performance'],
  ['browsers', 'Browser support'],
  ['claude-skill', 'Claude skill'],
  ['cli', 'Command line'],
] as const;
const SECTION_IDS = SECTIONS.map(([id]) => id);

export function Docs() {
  usePageMeta(pageMeta(STYLE_COUNT, CATEGORY_COUNT).docs);
  const current = useScrollSpy(SECTION_IDS);

  return (
    <div className="wrap pt-[calc(var(--header)+clamp(48px,8vw,112px))] pb-32">
      <header className="grid-12 gap-y-6">
        <div className="col-span-12 md:col-span-8 lg:col-span-7 lg:col-start-4">
          <p className="label mb-5">Docs · version {VERSION}</p>
          <h1 className="display !text-[clamp(3rem,7vw,6.5rem)]">Docs.</h1>
          <p className="lede muted mt-6">Everything in one page. Types ship with the package.</p>
        </div>
      </header>

      <div className="grid-12 mt-14 gap-y-10 md:mt-20">
        <aside className="col-span-12 lg:col-span-3">
          <Toc current={current} />
        </aside>

        <article className="prose-docs col-span-12 min-w-0 lg:col-span-7">
          <Section id="getting-started" title="Getting started">
            <P>Install it from npm:</P>
            <CodeBlock lang="bash" code={INSTALL} title="Terminal" />
            <P>Or use the CDN, with no build step:</P>
            <CodeBlock lang="html" title="index.html" code={`<script type="module" src="${CDN}"></script>`} />
            <P>Give it a height. Children sit on top.</P>
            <CodeTabs
              label="First gradient"
              tabs={[
                {
                  key: 'html',
                  label: 'HTML',
                  lang: 'html',
                  code: `<generative-gradient preset="gradients/aurora-gradient" colors="#0b1026,#2b59ff,#19f5a0" style="height: 70vh">
  <h1>Your headline</h1>
</generative-gradient>`,
                },
                {
                  key: 'react',
                  label: 'React',
                  lang: 'tsx',
                  code: `import { Gradient } from 'granients/react';

<Gradient preset="gradients/aurora-gradient" colors={['#0b1026', '#2b59ff', '#19f5a0']} style={{ height: '70vh' }}>
  <h1>Your headline</h1>
</Gradient>`,
                },
                {
                  key: 'js',
                  label: 'JavaScript',
                  lang: 'js',
                  code: `import { createGradient } from 'granients';

createGradient(document.querySelector('#hero'), { preset: 'gradients/aurora-gradient' });`,
                },
              ]}
            />
            <P>
              Each style has an id, such as <code>liquid/lava-lamp</code>. Browse all {STYLE_COUNT} in the <Link href="/styles">catalogue</Link>.
            </P>
            <Table
              head={['Import', 'Gives']}
              rows={[
                [<code>granients</code>, <><code>createGradient()</code>, <code>isSupported()</code>, <code>DEFAULT_PRESET</code></>],
                [<code>granients/element</code>, <>Registers <code>{'<generative-gradient>'}</code> (a side effect) and exports <code>GenerativeGradientElement</code></>],
                [<code>granients/react</code>, <><code>{'<Gradient>'}</code>, a client component for React 18 or later</>],
                [<code>granients/styles</code>, <><code>styles</code>, <code>categories</code>, <code>findStyles()</code>, <code>getStyle()</code></>],
                [<code>granients/styles.json</code>, 'The same catalogue as JSON'],
              ]}
            />
          </Section>

          <Section id="options" title="Options">
            <P>All optional. Props in React, properties in JavaScript, kebab-case attributes on the element.</P>
            <Table
              head={['Option', 'Attribute', 'Default', 'Notes']}
              mono={[0, 1]}
              rows={[
                ['preset', 'preset', <code>gradients/mesh-gradient</code>, 'Style id. An effect id here is drawn over the default gradient.'],
                ['colors', 'colors="#a,#b"', 'the style’s own', 'Hex, #rrggbb or #rgb. Repeated or trimmed to the number of colours the style uses.'],
                ['effects', 'effects="a,b"', 'none', 'Ids of effect styles drawn on top, in order.'],
                ['speed', 'speed', '1', '0.5 is half speed. 0 holds still.'],
                ['paused', 'paused', 'false', 'Start paused.'],
                ['seed', 'seed', 'the style’s own', 'Another random arrangement of the same style.'],
                ['time', 'time', 'a good moment', 'Seconds. The first frame, and the frame held when paused or when motion is reduced.'],
                ['duration', 'duration', '10', 'Loop length in seconds.'],
                ['background', 'background', <>the style’s own, or <code>#0b0b0d</code></>, 'Hex colour behind the style.'],
                ['transparent', 'transparent', 'false', 'Leave the background transparent, so the page shows through gaps.'],
                ['quality', 'quality', '1.5', 'Highest device-pixel ratio. Canvases bigger than about 2.6 megapixels render smaller and scale up.'],
                ['fps', 'fps', '60', 'Frame-rate cap.'],
                ['interactive', 'interactive="false"', 'true', 'Styles that react follow the pointer. When the pointer is idle they move on their own.'],
                ['reducedMotion', 'reduced-motion', <code>respect</code>, <><code>respect</code> holds a still frame when the system asks for reduced motion; <code>ignore</code> plays anyway.</>],
                ['gpu', 'gpu', <code>low-power</code>, <>Or <code>high-performance</code>.</>],
                ['params', 'params (JSON)', 'none', 'Advanced: per-style settings by name. Unknown names are ignored and values are clamped to their range.'],
                ['onError', '—', <code>console.warn</code>, <>Called with a message when a style cannot be drawn. The element fires <code>gradient-error</code> instead.</>],
              ]}
            />
          </Section>

          <Section id="element" title="The element">
            <P>
              Import <code>granients/element</code> once, or use the CDN tag. Then <code>{'<generative-gradient>'}</code> works anywhere HTML does.
            </P>
            <CodeBlock
              lang="html"
              title="HTML"
              code={`<generative-gradient
  preset="liquid/lava-lamp"
  colors="#ff3d00,#ffb300"
  effects="textures/film-grain"
  speed="0.6"
  style="height: 60vh; display: grid; place-items: center"
>
  <h1>Your headline</h1>
</generative-gradient>`}
            />
            <H3>Properties and methods</H3>
            <Table
              head={['Member', 'Type', '']}
              mono={[0, 1]}
              rows={[
                ['options', 'GradientOptions', 'Options as an object, merged over the attributes.'],
                ['colors, effects', 'string[]', 'Set arrays as properties instead of comma-separated attributes.'],
                ['params', 'Record<string, ParamValue>', 'Per-style settings as an object.'],
                ['ready', 'Promise<void>', 'Resolves once the style has loaded and can draw.'],
                ['controller', 'GradientController | null', <>The underlying controller (see <a href="#javascript">JavaScript</a>).</>],
                ['play(), pause()', '() => void', 'Start and stop the motion.'],
                ['snapshot(options?)', 'Promise<Blob>', <>A still image. See <a href="#snapshot">Snapshots</a>.</>],
              ]}
            />
            <H3>Styling and events</H3>
            <P>
              Style it like a <code>{'<div>'}</code>. It is <code>position: relative</code> with a <code>min-height</code> of 150px, and lays out its own children. The canvas sits in <code>::part(stage)</code>, hidden from screen readers.
            </P>
            <P>
              If a style can’t be drawn, it fires a bubbling <code>gradient-error</code> event:
            </P>
            <CodeBlock
              lang="js"
              title="JavaScript"
              code={`document.addEventListener('gradient-error', (event) => {
  console.log(event.detail.message);
});`}
            />
            <P>
              In Vue, tell the compiler it is a custom element. In Angular, add <code>CUSTOM_ELEMENTS_SCHEMA</code> to the component that uses it.
            </P>
            <CodeBlock
              lang="js"
              title="vite.config.js (Vue)"
              code={`vue({
  template: {
    compilerOptions: { isCustomElement: (tag) => tag === 'generative-gradient' },
  },
})`}
            />
          </Section>

          <Section id="react" title="React">
            <P>
              <code>{'<Gradient>'}</code> is a <code>{'<div>'}</code> with a live style. It takes every option as a prop, plus any <code>{'<div>'}</code> attribute. It is a client component, so it works in the Next.js app router.
            </P>
            <CodeBlock
              lang="tsx"
              title="Hero.tsx"
              code={`import { useRef } from 'react';
import { Gradient, type GradientHandle } from 'granients/react';

export function Hero() {
  const ref = useRef<GradientHandle>(null);

  return (
    <Gradient
      ref={ref}
      preset="gradients/mesh-gradient"
      colors={['#ff5f6d', '#ffc371', '#3ad1c9']}
      speed={0.6}
      className="h-[70vh] grid place-items-center"
    >
      <h1>Your headline</h1>
      <button onClick={() => ref.current?.pause()}>Pause</button>
    </Gradient>
  );
}`}
            />
            <P>
              The ref has <code>play()</code>, <code>pause()</code>, <code>snapshot()</code> and <code>controller</code>. Props update in place.
            </P>
          </Section>

          <Section id="javascript" title="JavaScript">
            <P>
              <code>createGradient(target, options)</code> returns a controller. Pass a <code>{'<canvas>'}</code> to draw into it, or any element to fill it from behind its children.
            </P>
            <CodeBlock
              lang="js"
              title="main.js"
              code={`import { createGradient, isSupported } from 'granients';

const gradient = createGradient(document.querySelector('#hero'), {
  preset: 'gradients/fluid-gradient',
  colors: ['#0f2027', '#2c5364', '#7de2d1'],
});

await gradient.ready;          // the style's code has loaded
await gradient.update({ speed: 0.4 });
gradient.pause();
gradient.destroy();            // frees the WebGL context

isSupported();                 // false without WebGL2`}
            />
            <H3>GradientController</H3>
            <Table
              head={['Member', 'Type', '']}
              mono={[0, 1]}
              rows={[
                ['ready', 'Promise<void>', 'Resolves once the style’s code has loaded and the first frame can be drawn. Rejects for an unknown id.'],
                ['supported', 'boolean', 'False without WebGL2; a CSS gradient in the style’s colours is shown instead.'],
                ['playing', 'boolean', 'Whether it is moving.'],
                ['time', 'number', 'Seconds into the loop.'],
                ['update(options)', 'Promise<void>', 'Change any options. Unchanged options keep their values.'],
                ['play(), pause()', 'void', 'Start and stop the motion.'],
                ['snapshot(options?)', 'Promise<Blob>', 'Render a still image at any size.'],
                ['destroy()', 'void', 'Stop drawing and free the graphics memory.'],
              ]}
            />
            <P>
              <code>DEFAULT_PRESET</code> is <code>gradients/mesh-gradient</code>.
            </P>
          </Section>

          <Section id="catalogue" title="The catalogue">
            <P>The catalogue as data, for pickers and search. It loads no drawing code.</P>
            <CodeBlock
              lang="ts"
              title="TypeScript"
              code={`import { styles, categories, findStyles, getStyle } from 'granients/styles';

findStyles('aurora');                 // every word must match id, name, category or description
getStyle('liquid/lava-lamp')?.colors; // ['#…', …]
categories.map((c) => c.title);       // 16 categories`}
            />
            <Table
              head={['StyleInfo', 'Type', '']}
              mono={[0, 1]}
              rows={[
                ['id', 'string', <>Pass this as <code>preset</code>, or in <code>effects</code> for effect styles.</>],
                ['name', 'string', ''],
                ['category, categoryTitle', 'string', <>Key such as <code>gradients</code>, and its title.</>],
                ['kind', "'picture' | 'scene' | 'effect'", 'A picture draws on its own. A scene is a complete composition with several layers. An effect goes on top of another style.'],
                ['animated', 'boolean', 'False for still styles.'],
                ['interactive', 'boolean', 'Reacts to the pointer.'],
                ['description', 'string', ''],
                ['colors', 'string[]', 'The style’s own colours.'],
              ]}
            />
          </Section>

          <Section id="snapshot" title="Snapshots">
            <P>
              <code>snapshot()</code> renders a still at any size, as a <code>Blob</code>. Every image on this site was made this way.
            </P>
            <CodeBlock
              lang="js"
              title="JavaScript"
              code={`const blob = await gradient.snapshot({ width: 2400, type: 'image/png' });

const link = document.createElement('a');
link.href = URL.createObjectURL(blob);
link.download = 'gradient.png';
link.click();`}
            />
            <Table
              head={['Option', 'Default', '']}
              mono={[0]}
              rows={[
                ['width, height', 'the size on screen', 'Pixels. Give one side to keep the shape on screen.'],
                ['time', 'the moment on screen', 'Seconds.'],
                ['type', <code>image/png</code>, <>Or <code>image/jpeg</code>, <code>image/webp</code>.</>],
                ['quality', '—', 'From 0 to 1, for JPEG and WebP.'],
              ]}
            />
            <P>Up to the GPU’s limit, usually 8192 or 16384 px. The element and the React ref have it too.</P>
          </Section>

          <Section id="performance" title="Performance">
            <P>It draws only when visible, caps at 60 fps, limits pixel density and asks for the low-power GPU.</P>
            <ul>
              <li>
                Keep it to one to four live gradients per page: each uses a WebGL context, and browsers allow about 16. For grids, use <code>snapshot()</code> stills, as the <Link href="/styles">styles page</Link> does.
              </li>
              <li>
                Full-screen? Set <code>quality</code> to 1, or <code>fps</code> to 30.
              </li>
              <li>3D, fluid and raymarched styles are heavier. Use them once per page.</li>
              <li>The core is about 115 kB gzipped. Categories load on first use; 3D styles add Three.js (about 210 kB).</li>
              <li>Safe with server rendering: nothing runs until it mounts.</li>
            </ul>
          </Section>

          <Section id="browsers" title="Browser support">
            <P>WebGL2: Chrome and Edge 56+, Firefox 51+, Safari 15+ and current mobile browsers. Elsewhere it shows a CSS gradient in the style’s colours.</P>
            <P>
              Reduced motion shows a still frame. The canvas is hidden from screen readers. For readable text on top, use softer colours or a scrim such as <code>background: rgb(0 0 0 / .35)</code>.
            </P>
          </Section>

          <Section id="claude-skill" title="Claude skill">
            <P>Teaches Claude to pick a style, match your colours and write the code.</P>
            <CodeBlock
              lang="bash"
              title="Terminal"
              code={`npx granients skill            # this project (.claude/skills)
npx granients skill --global   # every project (~/.claude/skills)`}
            />
            <P>
              For claude.ai, upload <a href={SKILL_ZIP} download>granients-skill.zip</a> in Settings → Capabilities → Skills.
            </P>
          </Section>

          <Section id="cli" title="Command line">
            <P>Find styles and print code from the terminal.</P>
            <CodeBlock
              lang="bash"
              title="Terminal"
              code={`npx granients list aurora               # search
npx granients list --category liquid --long
npx granients list --kind effect
npx granients categories
npx granients show gradients/grainy-gradient
npx granients snippet retro/synthwave --react --colors "#ff2a6d,#05d9e8"
npx granients skill --global`}
            />
            <Table
              head={['Command', '']}
              mono={[0]}
              rows={[
                ['list [words]', <>Find styles. <code>--category key</code>, <code>--kind picture|scene|effect</code>, <code>--long</code> for descriptions, <code>--json</code> for data.</>],
                ['categories', 'The 16 categories.'],
                ['show <id>', 'One style’s description and colours.'],
                ['snippet <id>', <>Ready-to-paste code, a CDN tag by default. <code>--react</code> or <code>--npm</code>, <code>--colors "#a,#b"</code>, <code>--effects id,id</code>.</>],
                ['skill', <>Install the Claude skill. <code>--global</code>, <code>--dir path</code>, <code>--force</code>.</>],
              ]}
            />
          </Section>
        </article>
      </div>
    </div>
  );
}

function Toc({ current }: { current: string }) {
  const links = SECTIONS.map(([id, label]) => (
    <li key={id}>
      <a
        href={`#${id}`}
        aria-current={current === id ? 'location' : undefined}
        className={`block border-l py-1.5 pl-4 text-[14.5px] transition-colors ${current === id ? 'border-ink font-medium text-ink' : 'border-[var(--line)] text-ink-3 hover:text-ink'}`}
      >
        {label}
      </a>
    </li>
  ));
  return (
    <>
      <details className="group rounded-xl border border-[var(--line)] lg:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
          On this page <Chevron className="transition-transform group-open:rotate-180" />
        </summary>
        <nav aria-label="On this page" className="px-4 pb-4">
          <ul>{links}</ul>
        </nav>
      </details>
      <nav aria-label="On this page" className="sticky top-[calc(var(--header)+32px)] hidden lg:block">
        <p className="label mb-4">On this page</p>
        <ul>{links}</ul>
      </nav>
    </>
  );
}

function useScrollSpy(ids: readonly string[]) {
  const [current, setCurrent] = useState(ids[0]);
  useEffect(() => {
    // The current section is the last one whose top has passed a line a little below the header.
    let raf = 0;
    const check = () => {
      raf = 0;
      const line = 200;
      let next = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) next = id;
      }
      // At the very bottom, the last section is current even if it is short.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) next = ids[ids.length - 1];
      setCurrent(next);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    // Again once a deep link has scrolled the page into place.
    const later = [400, 1200].map((ms) => window.setTimeout(check, ms));
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      later.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [ids]);
  return current;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-[calc(var(--header)+24px)] border-t border-[var(--line)] pt-10 pb-16 first:border-t-0 first:pt-0 [&>*+*]:mt-5">
      <h2 id={`${id}-h`} className="text-[clamp(1.75rem,3vw,2.25rem)] leading-tight font-medium tracking-[-0.035em]">
        <a href={`#${id}`} className="plain group inline-flex items-baseline gap-3">
          {title}
          <span aria-hidden="true" className="text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            #
          </span>
        </a>
      </h2>
      {children}
    </section>
  );
}

const P = ({ children }: { children: ReactNode }) => <p className="text-[16.5px] leading-[1.7]">{children}</p>;
const H3 = ({ children }: { children: ReactNode }) => <h3 className="h3 !mt-10">{children}</h3>;

function Table({ head, rows, mono = [] }: { head: string[]; rows: ReactNode[][]; mono?: number[] }) {
  return (
    <div className="-mx-[var(--gutter)] overflow-x-auto px-[var(--gutter)] sm:mx-0 sm:px-0">
      <table className="w-full min-w-[560px] border-collapse text-left text-[14.5px]">
        <thead>
          <tr className="border-b border-[var(--line-strong)]">
            {head.map((h, i) => (
              <th key={i} scope="col" className="py-2.5 pr-5 font-medium text-ink-3">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-[var(--line)] align-top">
              {r.map((cell, j) => (
                <td key={j} className={`py-3 pr-5 ${j === r.length - 1 ? 'text-ink-2' : ''} ${mono.includes(j) ? 'font-mono text-[13px] whitespace-nowrap text-ink' : ''}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
