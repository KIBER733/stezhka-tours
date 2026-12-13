import type { APIRoute } from 'astro';
import { withBase } from '../utils/i18n';

export const GET: APIRoute = ({ site, url }) =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${new URL(withBase('/sitemap.xml'), site ?? url).href}\n`);
