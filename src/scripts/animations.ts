// Анімації сайту. Елементи з [data-anim] сховані (global.css) і програються один раз, коли з'являються на екрані:
// title — хвиля по літерах, text — поява з блюром, count — лічильник, write — напис від руки,
// fade — плавна поява цілого блоку.
import { gsap, ScrollTrigger, SplitText } from './gsap';
import { initGalleryOrbit } from './gallery-orbit';
import { initDrift } from './drift';
import { initIllustrations } from './illustrations';
import { initTextureDissolve } from './texture-dissolve';

// Довгі абзаци анімуються по словах: сотні окремих літер з блюром гальмували б скрол
const MAX_CHARS = 160;
const MAX_CHARS_MOBILE = 60; // телефону важко малювати блюр на кожній літері

/** Розбиті літери втрачають кернінг — повертаємо його, щоб текст не стрибав на початку й у кінці */
function splitChars(targets: HTMLElement[]) {
  const before: number[] = [];
  targets.forEach((target) => {
    const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      for (let i = 0; i < node.length; i++) {
        if (!node.data[i].trim()) continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        before.push(range.getBoundingClientRect().left);
      }
    }
  });
  const split = SplitText.create(targets, { type: 'words,chars' });
  const chars = split.chars as HTMLElement[];
  if (chars.length === before.length) {
    const widths = chars.map((c) => c.getBoundingClientRect().width);
    chars.forEach((c, i) => {
      if (i === 0 || c.parentElement !== chars[i - 1].parentElement) return;
      const kern = before[i] - before[i - 1] - widths[i - 1];
      if (Math.abs(kern) > 0.05) c.style.marginLeft = `${kern}px`;
    });
  }
  return split;
}

function title(el: HTMLElement) {
  const lines = [...el.children] as HTMLElement[];
  const split = splitChars(lines.length ? lines : [el]);
  gsap.from(split.chars, {
    yPercent: -80,
    opacity: 0,
    filter: 'blur(0.3rem)',
    duration: 0.9,
    ease: 'power2.out',
    stagger: 0.025,
    onComplete: () => split.revert(),
  });
}

function text(el: HTMLElement) {
  // data-split="words" — по словах незалежно від довжини, як в абзацах
  const long = el.dataset.split === 'words' || (el.textContent?.length ?? 0) > (innerWidth < 768 ? MAX_CHARS_MOBILE : MAX_CHARS);
  const split = long ? SplitText.create(el, { type: 'words' }) : splitChars([el]);
  const units = long ? split.words : split.chars;
  gsap.from(units, {
    y: 9,
    opacity: 0,
    filter: 'blur(12px)',
    duration: 0.65,
    ease: 'power4.out',
    stagger: { amount: Math.min(units.length * (long ? 0.04 : 0.018), 1.6) },
    onComplete: () => split.revert(),
  });
}

/** Блок цілком: прозорість від 0 до 100% */
function fade(el: HTMLElement) {
  gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 1.2, ease: 'power1.inOut', clearProps: 'opacity' });
}

/** «4.95», «2k+»: рахуємо лише число, решта тексту лишається на місці */
function count(el: HTMLElement) {
  const final = el.textContent ?? '';
  const match = final.match(/\d+(?:\.(\d+))?/);
  if (!match) return;
  const decimals = match[1]?.length ?? 0;
  const state = { n: 0 };
  const render = () => (el.textContent = final.replace(match[0], state.n.toFixed(decimals)));
  render();
  gsap.to(state, {
    n: parseFloat(match[0]),
    duration: 2,
    ease: 'power2.out',
    onUpdate: render,
    onComplete: () => (el.textContent = final),
  });
}

function write(el: HTMLElement) {
  const strokes = gsap.utils.toArray<SVGPathElement>('[data-stroke]', el);
  const letters = gsap.utils.toArray<SVGGElement>('[data-letter]', el);
  el.classList.add('is-writing');
  gsap.set(strokes, { strokeDashoffset: 1, strokeWidth: 0 });
  gsap.set(letters, { visibility: 'hidden' });
  const tl = gsap.timeline({ onComplete: () => el.classList.remove('is-writing') });
  let at = 0;
  strokes.forEach((stroke, i) => {
    const letter = letters[Number(stroke.dataset.stroke)];
    // Швидкість пера приблизно стала: довгий штрих пишеться довше (довжина — в одиницях шрифту)
    const duration = gsap.utils.clamp(0.18, 0.45, stroke.getTotalLength() / 5200);
    const width = Number(stroke.getAttribute('stroke-width'));
    tl.set(letter, { visibility: 'visible' }, at);
    tl.to(stroke, { strokeDashoffset: 0, duration, ease: 'sine.inOut' }, at);
    // Перо поступово натискає: штрих виростає з точки, а не з'являється одразу на всю товщину
    tl.to(stroke, { strokeWidth: width, duration: duration * 0.6, ease: 'sine.out' }, at);
    // Наступний штрих починається, поки попередній ще дописується, — рух без зупинок
    at += duration * 0.45;
    // Дописаній літері маска вже не потрібна — менше перемальовувань
    if (strokes[i + 1]?.dataset.stroke !== stroke.dataset.stroke) {
      tl.call(() => letter.removeAttribute('mask'), undefined, tl.duration());
    }
  });
}

/** Круглі кнопки тягнуться за курсором; підпис усередині — трохи сильніше */
function initMagnetic() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  document.querySelectorAll<HTMLElement>('.primary-button, .arrow-button').forEach((button) => {
    const layers = [{ el: button, pull: 0.3 }];
    const label = button.querySelector<HTMLElement>('.primary-button__label');
    if (label) layers.push({ el: label, pull: 0.15 });

    button.addEventListener('pointermove', (e) => {
      if ((button as HTMLButtonElement).disabled) return;
      const rect = button.getBoundingClientRect();
      // Центр кнопки без її поточного зсуву
      const dx = e.clientX - (rect.left + rect.width / 2) + Number(gsap.getProperty(button, 'x'));
      const dy = e.clientY - (rect.top + rect.height / 2) + Number(gsap.getProperty(button, 'y'));
      layers.forEach(({ el, pull }) => gsap.to(el, { x: dx * pull, y: dy * pull, duration: 0.6, ease: 'power3.out', overwrite: 'auto' }));
    });
    button.addEventListener('pointerleave', () => {
      layers.forEach(({ el }) => gsap.to(el, { x: 0, y: 0, duration: 1, ease: 'elastic.out(1, 0.4)', overwrite: 'auto' }));
    });
  });
}

/** Фото в About: паралакс за курсором (кожне на своїй «глибині») + притягання, коли курсор поруч */
function initPhotoParallax() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const section = document.querySelector<HTMLElement>('[data-parallax]');
  if (!section) return;
  const DEPTHS = [22, -16, 28, -20]; // найбільший зсув, px
  const PULL = 0.3;
  const RADIUS = 320; // з якої відстані фото відчуває курсор, px

  const photos = gsap.utils.toArray<HTMLElement>('[data-parallax-item]', section).map((el, i) => ({
    el,
    depth: DEPTHS[i % DEPTHS.length],
    x: gsap.quickTo(el, 'x', { duration: 0.9, ease: 'power3.out' }),
    y: gsap.quickTo(el, 'y', { duration: 0.9, ease: 'power3.out' }),
  }));

  section.addEventListener('pointermove', (e) => {
    const area = section.getBoundingClientRect();
    const nx = (e.clientX - area.left) / area.width - 0.5;
    const ny = (e.clientY - area.top) / area.height - 0.5;
    photos.forEach(({ el, depth, x, y }) => {
      // Точка кріплення (left/top) — це центр фото; віднімаємо поточний зсув
      const rect = el.getBoundingClientRect();
      const dx = e.clientX - rect.left + Number(gsap.getProperty(el, 'x'));
      const dy = e.clientY - rect.top + Number(gsap.getProperty(el, 'y'));
      const pull = PULL * Math.max(0, 1 - Math.hypot(dx, dy) / RADIUS);
      x(nx * 2 * depth + dx * pull);
      y(ny * 2 * depth + dy * pull);
    });
  });
  section.addEventListener('pointerleave', () => photos.forEach(({ x, y }) => (x(0), y(0))));
}

/** Сліди в How it works з'являються один за одним разом зі скролом (стежка є лише на desktop) */
function initTrail() {
  gsap.matchMedia().add('(min-width: 1280px)', () => {
    const trail = document.querySelector<HTMLElement>('[data-trail]');
    if (!trail) return;
    gsap.from(trail.querySelectorAll('mask use'), {
      opacity: 0,
      duration: 1,
      ease: 'none',
      stagger: 0.7,
      scrollTrigger: { trigger: trail, start: 'top 85%', end: 'top 30%', scrub: 0.6 },
    });
  });
}

const play: Record<string, (el: HTMLElement) => void> = { title, text, fade, count, write };

export function initAnimations() {
  const root = document.documentElement;
  // Клас ставить скрипт у <head>; без нього (reduced motion) усе просто видно
  if (!root.classList.contains('js-anim')) return;
  root.dataset.animReady = '';
  const observer = new IntersectionObserver(
    (entries) => {
      const show = (el: HTMLElement) => {
        observer.unobserve(el);
        el.classList.add('is-in');
        play[el.dataset.anim ?? '']?.(el);
      };
      const shown = entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement);
      // Напис STEZHKA — одразу, решта текстів — наступним завданням: їхня підготовка його не затримує
      const first = shown.filter((el) => el.dataset.anim === 'write');
      first.forEach(show);
      const rest = shown.filter((el) => !first.includes(el));
      if (first.length) setTimeout(() => rest.forEach(show));
      else rest.forEach(show);
    },
    { rootMargin: '0px 0px -10% 0px' }
  );
  // Шрифти мають бути готові: від них залежать ширини літер
  document.fonts.ready.then(() => {
    document.querySelectorAll('[data-anim]').forEach((el) => observer.observe(el));
    // Решта — після тексту першого екрана й по черзі, щоб не блокувати телефон одним довгим завданням
    const tasks = [initDrift, initIllustrations, initMagnetic, initPhotoParallax, initTrail, initGalleryOrbit, initTextureDissolve, () => ScrollTrigger.refresh(), () => (root.dataset.settled = '')];
    const next = () => {
      tasks.shift()?.();
      if (tasks.length) setTimeout(next);
    };
    setTimeout(next);
  });
}
