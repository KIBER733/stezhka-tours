// Мови сайту: англійська — в корені, українська — під /ua.
// Тексти: src/content/*.json (en). У src/content/ua/*.json — лише переклади,
// решта (зображення, посилання, ціни) береться з англійського файлу.
export type Locale = 'en' | 'ua';

const files = import.meta.glob<any>('/src/content/**/*.json', { eager: true, import: 'default' });

export const getLocale = (url: URL): Locale => (/^\/ua(\/|$)/.test(url.pathname) ? 'ua' : 'en');

/** Адреса цієї ж сторінки іншою мовою */
export function pathFor(locale: Locale, url: URL) {
  const path = url.pathname.replace(/^\/ua(?=\/|$)/, '').replace(/^\/404(\.html)?\/?$/, '/') || '/';
  return locale === 'ua' ? `/ua${path}` : path;
}

/** Повна адреса сторінки вказаною мовою для canonical, hreflang і sitemap; завжди зі слешем у кінці, як у збірці */
export const canonicalFor = (locale: Locale, url: URL, base: URL) =>
  new URL(pathFor(locale, url).replace(/\/?$/, '/'), base).href;

/** Накладає переклад на базу; внутрішні посилання веде на /ua */
function translate(base: any, ua: any, key = ''): any {
  if (Array.isArray(base)) {
    // Списки рядків замінюються цілком, списки об'єктів — поелементно
    return typeof base[0] === 'object' ? base.map((item, i) => translate(item, ua?.[i])) : (ua ?? base);
  }
  if (base && typeof base === 'object') {
    return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, translate(v, ua?.[k], k)]));
  }
  if (key === 'href' && typeof base === 'string' && base.startsWith('/')) return `/ua${base}`;
  return ua ?? base;
}

/** Тексти файлу мовою поточної сторінки: getContent('hero', Astro.url) */
export function getContent(name: string, url: URL) {
  const base = files[`/src/content/${name}.json`];
  return getLocale(url) === 'ua' ? translate(base, files[`/src/content/ua/${name}.json`]) : base;
}
