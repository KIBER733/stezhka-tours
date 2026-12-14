// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  // GitHub Pages: https://kiber733.github.io/stezhka-tours/
  // Для власного домену: site — 'https://stezhka-tours.ua', рядок base прибрати
  site: 'https://kiber733.github.io',
  // Локально (npm run dev) сайт живе в корені: дев-сервер не додає base до шрифтів і текстур у CSS
  base: process.argv.includes('dev') ? '/' : '/stezhka-tours',
  // Стилі прямо в HTML: сторінка малюється без очікування окремих CSS-файлів
  build: { inlineStylesheets: 'always' },
});
