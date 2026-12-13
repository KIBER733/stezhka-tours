// Карта сайту: кожна сторінка обома мовами. Нову сторінку додати в PAGES
import type { APIRoute } from 'astro';
import { canonicalFor, withBase } from '../utils/i18n';

const PAGES = ['/', '/privacy-policy/'];

export const GET: APIRoute = ({ site, url }) => {
  const base = site ?? url;
  const entries = PAGES.flatMap((path) => {
    const [en, ua] = (['en', 'ua'] as const).map((locale) => canonicalFor(locale, new URL(withBase(path), base), base));
    const links = [['en', en], ['uk', ua], ['x-default', en]]
      .map(([lang, href]) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${href}" />`)
      .join('\n');
    return [en, ua].map((loc) => `  <url>\n    <loc>${loc}</loc>\n${links}\n  </url>`);
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
