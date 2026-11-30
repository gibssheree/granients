import type { ReactNode } from 'react';
import licenseText from '../../../packages/granients/LICENSE?raw';
import { Link } from '../lib/router';
import { usePageMeta } from '../lib/hooks';
import { pageMeta } from '../lib/meta';
import { LEGAL_UPDATED, OWNER } from '../lib/owner';
import { CATEGORY_COUNT, NPM_URL, STYLE_COUNT } from '../lib/site';

/** A value from `OWNER`, or a marked gap until it is filled in. */
function Fill({ value, missing }: { value: string; missing: string }) {
  return value.trim() ? <>{value}</> : <mark className="legal-missing">[{missing}]</mark>;
}

const Operator = () => <Fill value={OWNER.name} missing="operator name" />;
const Email = () =>
  OWNER.email.trim() ? (
    <a href={`mailto:${OWNER.email}`}>{OWNER.email}</a>
  ) : (
    <mark className="legal-missing">[contact email]</mark>
  );

function LegalPage({ label, title, updated = true, children }: { label: string; title: string; updated?: boolean; children: ReactNode }) {
  return (
    <div className="wrap pt-[calc(var(--header)+clamp(48px,8vw,112px))] pb-32">
      <div className="mx-auto max-w-[42rem]">
        <p className="label mb-5">{label}</p>
        <h1 className="h2">{title}</h1>
        {updated && <p className="mt-5 text-[14px] text-ink-3">Last updated {LEGAL_UPDATED}</p>}
        <div className="prose-docs legal mt-12">{children}</div>
      </div>
    </div>
  );
}

const H = ({ children }: { children: ReactNode }) => <h2>{children}</h2>;

export function Privacy() {
  usePageMeta(pageMeta(STYLE_COUNT, CATEGORY_COUNT).privacy);
  return (
    <LegalPage label="Legal" title="Privacy policy">
      <p>
        This policy covers this website. The granients package has a short section of its own at the end.
      </p>

      <H>Who is responsible</H>
      <p>
        <Operator /> runs this site and is responsible for any personal data it processes. For anything about this policy, write to <Email />.
      </p>

      <H>What we collect</H>
      <p>
        Nothing that identifies you, as far as it is up to us. The site has no accounts, sign-up forms, analytics, advertising or tracking. It sets no cookies and stores nothing in your browser.
      </p>

      <H>Server logs</H>
      <p>
        When your browser requests a page, the server that delivers it{OWNER.host.trim() ? <>, run by {OWNER.host},</> : null} receives the details every web request carries: your IP address, the time, the page requested, your browser&rsquo;s user agent and the page you came from. They are used to deliver the site and keep it secure, are kept only for the hosting provider&rsquo;s usual log period, and are not used to build profiles. The legal basis is our legitimate interest in running a working, secure site (Article 6(1)(f) GDPR).
      </p>

      <H>No third parties</H>
      <p>
        Everything the site needs, fonts included, is served from this domain, so browsing it sends nothing to Google, social networks or anyone else. Links to npm, jsDelivr and other sites only take you there when you follow them, and those sites have their own privacy policies.
      </p>

      <H>Copying and downloads</H>
      <p>
        Copy buttons write text to your clipboard when you press them. The site never reads your clipboard. The Claude skill download is a file served from this site.
      </p>

      <H>The granients package</H>
      <p>
        The package runs in your visitors&rsquo; browsers. It makes no network requests of its own, has no telemetry and stores nothing. If you load it from a CDN such as jsDelivr, or install it from npm, those services receive the request under their own policies.
      </p>

      <H>Your rights</H>
      <p>
        Depending on where you live, you can ask what personal data we hold about you, have it corrected or deleted, object to how it is used, and complain to your data protection authority. The only personal data involved here is in the server logs. Write to <Email /> and we will reply within one month.
      </p>

      <H>Changes</H>
      <p>If this policy changes, the new version will appear on this page with a new date.</p>
    </LegalPage>
  );
}

export function Terms() {
  usePageMeta(pageMeta(STYLE_COUNT, CATEGORY_COUNT).terms);
  return (
    <LegalPage label="Legal" title="Terms of use">
      <p>
        These terms cover your use of this website, which is run by <Operator />. By using the site you accept them. The granients package is not covered by these terms but by its own <Link href="/license">license</Link>.
      </p>

      <H>The software</H>
      <p>
        The granients package, its source code and the Claude skill are released under the MIT License. That license sets out how you may use, copy, change and share them, including in commercial work.
      </p>

      <H>Using the site</H>
      <p>
        You may read the site, copy its code samples and download the skill for any lawful purpose. Do not try to break into or disrupt the site, and do not send it automated traffic that slows it down for others.
      </p>

      <H>Examples and images</H>
      <p>
        Every gradient image on the site is rendered by the package. The products and brands shown in the examples are made up.
      </p>

      <H>Trademarks</H>
      <p>
        Claude is a trademark of Anthropic. React, Vue, Svelte, Angular, Astro and the other names on this site belong to their owners. They are mentioned to say what the package works with; it does not mean any of them endorses or is affiliated with this project.
      </p>

      <H>No warranty</H>
      <p>
        The site and everything on it are provided as they are, without warranties of any kind. We work to keep the documentation correct and current, but cannot promise that it always is.
      </p>

      <H>Liability</H>
      <p>
        As far as the law allows, <Operator /> is not liable for indirect or consequential loss arising from your use of the site. Nothing in these terms limits liability that the law does not allow to be limited.
      </p>

      <H>Other sites</H>
      <p>Links to other sites are provided for convenience. We do not control those sites and are not responsible for them.</p>

      <H>Changes and law</H>
      <p>
        We may update these terms; the current version is always on this page, with its date. They are governed by the law of <Fill value={OWNER.law} missing="governing law" />.
      </p>

      <H>Contact</H>
      <p>
        Questions about these terms: <Email />.
      </p>
    </LegalPage>
  );
}

const CREDITS: [string, string][] = [
  ['React, Vite, Tailwind CSS, Three.js and Lenis', 'MIT License'],
  ['GSAP', 'GSAP Standard License'],
  ['Instrument Sans and Instrument Serif', 'SIL Open Font License 1.1'],
  ['IBM Plex Mono', 'SIL Open Font License 1.1'],
];

export function License() {
  usePageMeta(pageMeta(STYLE_COUNT, CATEGORY_COUNT).license);
  return (
    <LegalPage label="Legal" title="License" updated={false}>
      <p>
        The granients package is open source under the MIT License. You can use it in personal and commercial projects. Keep the notice below with copies of the code. The same text ships in the package on{' '}
        <a href={NPM_URL}>npm</a>.
      </p>
      <pre className="legal-license">{licenseText.trim()}</pre>

      <H>This website</H>
      <p>The site is built with these projects, under their own licenses:</p>
      <ul className="legal-credits">
        {CREDITS.map(([what, license]) => (
          <li key={what}>
            <span>{what}</span>
            <span>{license}</span>
          </li>
        ))}
      </ul>
    </LegalPage>
  );
}
