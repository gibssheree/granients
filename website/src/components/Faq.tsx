import { SectionHead } from './Chrome';
import { faqs } from '../lib/faq';
import { CATEGORY_COUNT, STYLE_COUNT } from '../lib/site';

/**
 * Plain answers to what people ask about Granients. Native <details>, so every answer is in the page
 * (for search engines and screen readers) and opens without any script.
 */
export function Faq() {
  const items = faqs(STYLE_COUNT, CATEGORY_COUNT);
  return (
    <section aria-labelledby="faq-title" className="section">
      <div className="wrap grid-12 gap-y-12">
        <SectionHead id="faq-title" className="col-span-12 lg:col-span-4" label="Questions" title="Good to know.">
          What Granients is, how to use it, and what it costs (nothing).
        </SectionHead>
        <div className="col-span-12 lg:col-span-7 lg:col-start-6">
          {items.map((f, i) => (
            <details key={f.q} className="faq-item group" open={i === 0}>
              <summary className="faq-q">
                <h3 className="text-[clamp(1.1rem,1.6vw,1.3rem)] font-medium tracking-[-0.015em]">{f.q}</h3>
                <span className="faq-mark" aria-hidden="true" />
              </summary>
              <p className="muted max-w-[62ch] pb-7 text-[16px] leading-relaxed">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
