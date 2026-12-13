// Галерея на desktop: фото кружляють навколо заголовка нахиленою орбітою.
// Передні (нижня половина) більші й проходять поверх заголовка, задні — менші й за ним.
import { gsap, ScrollTrigger } from './gsap';

const RADIUS_X = 0.42; // частка ширини секції
const RADIUS_Y = 440; // px: заголовок лишається вільним
const TILT = (-12 * Math.PI) / 180;
const DURATION = 45; // секунд на повне коло
const DEPTH = 0.12; // наскільки передні більші, а задні менші
const TITLE_LAYER = 50; // z-index заголовка (gallery.astro)

export function initGalleryOrbit() {
  const section = document.querySelector<HTMLElement>('[data-orbit]');
  if (!section) return;
  const cards = gsap.utils.toArray<HTMLElement>('[data-orbit-item]', section);

  gsap.matchMedia().add('(min-width: 1280px)', () => {
    // Порядок на орбіті — як у колажі з макета: за кутом навколо центру
    const cx = section.clientWidth / 2;
    const cy = section.clientHeight / 2;
    const ordered = cards
      .map((el) => ({ el, angle: Math.atan2(el.offsetTop + el.offsetHeight / 2 - cy, el.offsetLeft - cx) }))
      .sort((a, b) => a.angle - b.angle);
    const start = ordered[0].angle;

    section.classList.add('is-orbiting');

    const state = { turn: 0 };
    const render = () => {
      const rx = section.clientWidth * RADIUS_X;
      ordered.forEach(({ el }, i) => {
        const angle = start + (i / ordered.length + state.turn) * Math.PI * 2;
        const x = rx * Math.cos(angle);
        const y = RADIUS_Y * Math.sin(angle);
        const depth = Math.sin(angle);
        const tx = x * Math.cos(TILT) - y * Math.sin(TILT);
        const ty = x * Math.sin(TILT) + y * Math.cos(TILT);
        // Напряму в style: gsap.set щокадру накопичував би твіни в контексті matchMedia
        el.style.transform = `translate(-50%, -50%) translate(${tx}px, ${ty}px) scale(${1 + DEPTH * depth})`;
        el.style.zIndex = String(Math.round(TITLE_LAYER + depth * (TITLE_LAYER - 1)));
      });
    };
    render();

    const orbit = gsap.to(state, { turn: 1, duration: DURATION, ease: 'none', repeat: -1, paused: true, onUpdate: render });
    // Поза екраном орбіта стоїть
    const trigger = ScrollTrigger.create({
      trigger: section,
      start: 'top bottom',
      end: 'bottom top',
      onToggle: ({ isActive }) => orbit.paused(!isActive),
    });
    orbit.paused(!trigger.isActive);

    // Наведення на фото плавно зупиняє рух, щоб роздивитися його й прочитати підпис
    const slow = () => gsap.to(orbit, { timeScale: 0, duration: 0.6, overwrite: true });
    const resume = () => gsap.to(orbit, { timeScale: 1, duration: 1, overwrite: true });
    cards.forEach((card) => {
      card.addEventListener('pointerenter', slow);
      card.addEventListener('pointerleave', resume);
    });

    return () => {
      cards.forEach((card) => {
        card.removeEventListener('pointerenter', slow);
        card.removeEventListener('pointerleave', resume);
      });
      section.classList.remove('is-orbiting');
      cards.forEach((card) => card.removeAttribute('style'));
    };
  });
}
