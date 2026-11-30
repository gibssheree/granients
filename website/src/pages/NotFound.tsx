import { Link } from '../lib/router';
import { usePageMeta } from '../lib/hooks';
import { pageMeta } from '../lib/meta';
import { CATEGORY_COUNT, STYLE_COUNT } from '../lib/site';

export function NotFound() {
  usePageMeta(pageMeta(STYLE_COUNT, CATEGORY_COUNT).notFound);
  return (
    <div className="wrap pt-[calc(var(--header)+96px)] pb-40">
      <p className="label mb-5">404</p>
      <h1 className="h2">No page here.</h1>
      <p className="lede muted mt-6">
        Try the{' '}
        <Link href="/styles" className="underline underline-offset-4">
          styles
        </Link>{' '}
        or the{' '}
        <Link href="/docs" className="underline underline-offset-4">
          docs
        </Link>
        .
      </p>
    </div>
  );
}
