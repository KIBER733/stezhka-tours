// Мови сайту: англійська — в корені, українська — під /ua.
// Тексти: src/content/*.json (en). У src/content/ua/*.json — лише переклади,
// решта (зображення, посилання, ціни) береться з англійського файлу.
export type Locale = 'en' | 'ua';

const files = import.meta.glob<any>('/src/content/**/*.json', { eager: true, import: 'default' });

// Папка, у якій живе сайт (`base` в astro.config): '' у корені домену або '/stezhka-tours'
const root = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Шлях від кореня сайту → шлях з урахуванням base: '/favicon.png' → '/stezhka-tours/favicon.png' */
export const withBase = (path: string) => root + path;

/** Навпаки: шлях сторінки без base */
const pagePath = (url: URL) =>
  url.pathname === root || url.pathname.startsWith(`${root}/`) ? url.pathname.slice(root.length) || '/' : url.pathname;

export const getLocale = (url: URL): Locale => (/^\/ua(\/|$)/.test(pagePath(url)) ? 'ua' : 'en');

/** Адреса цієї ж сторінки іншою мовою */
export function pathFor(locale: Locale, url: URL) {
  const path = pagePath(url).replace(/^\/ua(?=\/|$)/, '').replace(/^\/404(\.html)?\/?$/, '/') || '/';
  return withBase(locale === 'ua' ? `/ua${path}` : path);
}

/** Повна адреса сторінки вказаною мовою для canonical, hreflang і sitemap; завжди зі слешем у кінці, як у збірці */
export const canonicalFor = (locale: Locale, url: URL, base: URL) =>
  new URL(pathFor(locale, url).replace(/\/?$/, '/'), base).href;

/** Накладає переклад на базу; внутрішні посилання веде на сторінки тієї ж мови */
function translate(base: any, ua: any, locale: Locale, key = ''): any {
  if (Array.isArray(base)) {
    // Списки рядків замінюються цілком, списки об'єктів — поелементно
    return typeof base[0] === 'object' ? base.map((item, i) => translate(item, ua?.[i], locale)) : (ua ?? base);
  }
  if (base && typeof base === 'object') {
    return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, translate(v, ua?.[k], locale, k)]));
  }
  if (key === 'href' && typeof base === 'string' && base.startsWith('/')) return withBase(locale === 'ua' ? `/ua${base}` : base);
  return ua ?? base;
}

/** Тексти файлу мовою поточної сторінки: getContent('hero', Astro.url) */
export function getContent(name: string, url: URL) {
  const locale = getLocale(url);
  const ua = locale === 'ua' ? files[`/src/content/ua/${name}.json`] : undefined;
  return translate(files[`/src/content/${name}.json`], ua, locale);
}
