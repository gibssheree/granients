/**
 * Who runs the site. Fill these in before launch: the privacy policy and the terms name them, and
 * the build prints a warning while any of them is empty. No browser APIs here (the build reads it).
 */
export const OWNER = {
  /** The person or company responsible for the site, as it should appear in the legal pages. */
  name: 'Gilbert Sambow',
  /** An address for privacy and legal questions. */
  email: 'gilbertorlands28@gmail.com',
  /** Whose law governs the terms, e.g. 'England and Wales' or 'the Netherlands'. Optional: the terms leave the clause out when empty. */
  law: '',
  /** The company that hosts the site, e.g. 'Vercel Inc.' or 'Cloudflare, Inc.'. Optional. */
  host: 'Amazon Web Services, Inc.',
};

/** The date the legal pages last changed. Update it whenever their wording does. */
export const LEGAL_UPDATED = '30 November 2026';

/** The fields the legal pages cannot do without. */
export const missingOwnerFields = () => (['name', 'email'] as const).filter((k) => !OWNER[k].trim());
