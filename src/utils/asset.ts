// Повертає імпортоване зображення з src/assets за шляхом із контент-файлу ("hero/flag.svg").
const images = import.meta.glob<{ default: ImageMetadata }>('/src/assets/**/*.{svg,png,jpg,jpeg,webp,avif}', {
  eager: true,
});

export function asset(path: string): ImageMetadata {
  const img = images[`/src/assets/${path}`];
  if (!img) throw new Error(`Asset not found: src/assets/${path}`);
  return img.default;
}
