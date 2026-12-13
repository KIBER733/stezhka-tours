// Паралакс за скролом. Елемент із [data-drift] рухається трохи швидше (число > 0) або повільніше (< 0) за сторінку:
//   число   — частка відстані до центру екрана; у центрі елемент стоїть точно за макетом
//   "frame" — фото всередині рамки з overflow: hidden (запас дає scale у стилях картки)
//   "pin"   — заголовок галереї: повільно пливе, поки повз нього їдуть фото
// Пишемо в CSS-властивість translate: вона додається до transform, який рухають GSAP та орбіта.
import { gsap } from './gsap';

const SMOOTH = 9; // більше — рух щільніше тримається скролу
const MOBILE = 0.7; // на вузьких екранах зсуви менші
const FRAME = 0.07; // частка висоти рамки; запас — (scale 1.16 − 1) / 2
const PIN = 36; // px

interface Item {
  el: HTMLElement;
  mode: string;
  speed: number;
  y: number;
  fresh: boolean;
}

export function initDrift() {
  const visible = new Set<Item>();
  const items = new Map<Element, Item>();
  const observer = new IntersectionObserver(
    (entries) =>
      entries.forEach(({ target, isIntersecting }) => {
        const item = items.get(target)!;
        if (isIntersecting) visible.add(item);
        else {
          visible.delete(item);
          item.fresh = true; // наступного разу стане на місце одразу, без доїзду
        }
      }),
    { rootMargin: '20% 0px' }
  );
  document.querySelectorAll<HTMLElement>('[data-drift]').forEach((el) => {
    const mode = el.dataset.drift!;
    items.set(el, { el, mode, speed: Number(mode) || 0, y: 0, fresh: true });
    observer.observe(el);
  });

  const target = ({ el, mode, speed, y }: Item, vh: number, factor: number) => {
    if (mode === 'frame') {
      const rect = el.parentElement!.getBoundingClientRect();
      const way = (rect.top + rect.height / 2 - vh / 2) / (vh / 2);
      return -gsap.utils.clamp(-1, 1, way) * rect.height * FRAME;
    }
    if (mode === 'pin') {
      const rect = el.parentElement!.getBoundingClientRect();
      const progress = gsap.utils.clamp(0, 1, (vh - rect.top) / (vh + rect.height));
      return (progress * 2 - 1) * PIN * factor;
    }
    const rect = el.getBoundingClientRect();
    const center = rect.top - y + rect.height / 2;
    // Перший екран: поки сторінку не прокрутили, усе стоїть на своїх місцях
    const onPage = center + window.scrollY;
    const rest = onPage < vh * 1.2 ? onPage : vh / 2;
    return (center - rest) * speed * factor;
  };

  gsap.ticker.add((_time, delta) => {
    if (!visible.size) return;
    const vh = document.documentElement.clientHeight;
    const factor = window.innerWidth < 768 ? MOBILE : 1;
    const ease = 1 - Math.exp((-SMOOTH * delta) / 1000);
    // Спершу всі читання, потім усі записи
    const moves = [...visible].map((item) => ({ item, to: target(item, vh, factor) }));
    moves.forEach(({ item, to }) => {
      const next = item.fresh || Math.abs(to - item.y) < 0.1 ? to : item.y + (to - item.y) * ease;
      if (next === item.y && !item.fresh) return;
      item.y = next;
      item.fresh = false;
      const translate = `0 ${next.toFixed(2)}px`;
      item.el.style.translate = translate;
      // Полотно ілюстрації лежить поверх картинки — рухається разом із нею
      const canvas = item.el.nextElementSibling as HTMLElement | null;
      if (canvas?.classList.contains('illustration')) canvas.style.translate = translate;
    });
  });
}
