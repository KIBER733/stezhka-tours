// Journeys: на tablet і desktop картки складаються в стос — кожна прилипає вгорі (CSS sticky),
// наступна наїжджає знизу, а накрита зменшується. На mobile картки гортаються вбік.
// Картка приїздить із фото попередньої; щойно піднімається на своє місце, воно згоряє й відкриває її власне (burn.ts).
import { gsap, ScrollTrigger } from './gsap';
import { burn } from './burn';

/** Фото, що згоряють: cover кладе чуже фото поверх, ignite його підпалює, clear прибирає без вогню */
function createPhotos(cards: HTMLElement[]) {
  const frames = cards.map((card) => card.querySelector<HTMLElement>('.card__face--front .card__photo')!);
  const covers: (HTMLElement | undefined)[] = [];
  const burning = new Set<number>();

  const clear = (i: number) => {
    if (burning.has(i)) return;
    covers[i]?.remove();
    covers[i] = undefined;
  };
  const cover = (i: number, source: number) => {
    const photo = frames[source]?.querySelector('img');
    if (!frames[i] || !photo || burning.has(i)) return;
    clear(i);
    const layer = document.createElement('div');
    layer.className = 'card__cover';
    layer.setAttribute('aria-hidden', 'true');
    const copy = photo.cloneNode() as HTMLImageElement;
    copy.alt = '';
    copy.loading = 'eager';
    layer.append(copy);
    frames[i].append(layer);
    covers[i] = layer;
  };
  const ignite = (i: number, host: HTMLElement, duration: number) => {
    const layer = covers[i];
    if (!layer || burning.has(i)) return;
    burning.add(i);
    const spot = { x: layer.offsetWidth * gsap.utils.random(0.3, 0.7), y: layer.offsetHeight * gsap.utils.random(0.3, 0.7) };
    burn(layer, host, spot, duration, () => {
      burning.delete(i);
      clear(i);
    });
  };
  return { frames, cover, clear, ignite };
}

export function initJourneysCarousel() {
  const stage = document.querySelector<HTMLElement>('[data-journeys-stage]');
  const list = stage?.querySelector<HTMLElement>('[data-journeys-cards]');
  if (!stage || !list) return;

  const cards = gsap.utils.toArray<HTMLElement>('[data-journeys-card]', list);
  const bullets = gsap.utils.toArray<HTMLElement>('[data-journeys-bullet]', stage);
  const prev = stage.querySelector<HTMLButtonElement>('[data-journeys-prev]');
  const next = stage.querySelector<HTMLButtonElement>('[data-journeys-next]');
  const controls = prev?.parentElement;
  const steps = cards.length - 1;
  if (steps < 1) return;

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const photos = createPhotos(cards);
  const mm = gsap.matchMedia();

  // Mobile: картки гортаються вбік; стрілки — на одну картку, булети стежать за скролом
  mm.add('(max-width: 767px)', () => {
    let current = -1;
    const step = () => cards[0].offsetWidth + (parseFloat(getComputedStyle(list).columnGap) || 0);
    const update = () => {
      const index = gsap.utils.clamp(0, steps, Math.round(list.scrollLeft / step()));
      if (index === current) return;
      current = index;
      bullets.forEach((b, i) => b.classList.toggle('is-active', i === index));
      if (prev) prev.disabled = index === 0;
      if (next) next.disabled = index === steps;
      if (still) return;
      photos.ignite(index, photos.frames[index], 1.1);
      // Сусідні картки чекають із фото поточної
      [index - 1, index + 1].forEach((i) => photos.cover(i, index));
    };
    const onPrev = () => list.scrollBy({ left: -step(), behavior: 'smooth' });
    const onNext = () => list.scrollBy({ left: step(), behavior: 'smooth' });
    list.addEventListener('scroll', update, { passive: true });
    prev?.addEventListener('click', onPrev);
    next?.addEventListener('click', onNext);
    update();

    return () => {
      list.removeEventListener('scroll', update);
      prev?.removeEventListener('click', onPrev);
      next?.removeEventListener('click', onNext);
      if (prev) prev.disabled = false;
      if (next) next.disabled = false;
      cards.forEach((_, i) => photos.clear(i));
    };
  });

  mm.add('(min-width: 768px) and (prefers-reduced-motion: no-preference)', () => {
    list.classList.add('is-stacked');
    controls?.classList.add('is-active');

    const scaleStep = parseFloat(getComputedStyle(list).getPropertyValue('--stack-scale-step')) || 0.04;
    const pinTop = (i: number) => parseFloat(getComputedStyle(cards[i]).top);
    let current = -1;

    const setActive = (index: number) => {
      if (index === current) return;
      current = index;
      bullets.forEach((b, i) => b.classList.toggle('is-active', i === index));
      if (prev) prev.disabled = index === 0;
      if (next) next.disabled = index === steps;
    };
    setActive(0);
    const tweens: gsap.core.Tween[] = [];
    const progress = (i: number) => tweens[i]?.scrollTrigger?.progress ?? 0;
    const sync = () => {
      // Активна — остання картка, що вже накрила попередню більш ніж наполовину
      setActive(tweens.filter((_, i) => progress(i) > 0.5).length);
      cards.forEach((card, i) => {
        if (i === 0 || progress(i - 1) < 0.6) return;
        // Картку вже накрила наступна — вогню однаково не видно
        if (progress(i) > 0.5) photos.clear(i);
        else photos.ignite(i, card, 1.5);
      });
    };

    // Картка зникла внизу екрана — наступного разу знову приїде з фото попередньої
    const reset = new IntersectionObserver((entries) =>
      entries.forEach(({ target, isIntersecting, boundingClientRect }) => {
        const i = cards.indexOf(target as HTMLElement);
        if (!isIntersecting && boundingClientRect.top > 0) photos.cover(i, i - 1);
      })
    );
    cards.slice(1).forEach((card) => reset.observe(card));

    // Усі картки однакової висоти, щоб верхня повністю накривала попередні
    const measure = () => {
      stage.style.removeProperty('--stack-card-height');
      cards.forEach((card) => (card.style.minHeight = '0'));
      const height = Math.max(...cards.map((card) => card.offsetHeight));
      cards.forEach((card) => card.style.removeProperty('min-height'));
      stage.style.setProperty('--stack-card-height', `${height}px`);
    };
    measure();
    ScrollTrigger.addEventListener('refreshInit', measure);

    // Картка зменшується, поки наступна піднімається від її нижнього краю до свого місця в стосі
    cards.slice(0, -1).forEach((card, i) => {
      const tween = gsap.to(card.firstElementChild, {
        scale: 1 - scaleStep * (steps - i),
        ease: 'none',
        scrollTrigger: {
          trigger: cards[i + 1],
          start: () => `top ${pinTop(i) + card.offsetHeight}px`,
          end: () => `top ${pinTop(i + 1)}px`,
          scrub: true,
          invalidateOnRefresh: true,
          onUpdate: sync,
        },
      });
      tweens.push(tween);
    });

    const goTo = (index: number) => {
      const i = gsap.utils.clamp(0, steps, index);
      const top = i === 0 ? tweens[0].scrollTrigger!.start : tweens[i - 1].scrollTrigger!.end;
      window.scrollTo({ top, behavior: 'smooth' });
    };
    const onPrev = () => goTo(current - 1);
    const onNext = () => goTo(current + 1);
    prev?.addEventListener('click', onPrev);
    next?.addEventListener('click', onNext);

    return () => {
      ScrollTrigger.removeEventListener('refreshInit', measure);
      reset.disconnect();
      cards.forEach((_, i) => photos.clear(i));
      stage.style.removeProperty('--stack-card-height');
      prev?.removeEventListener('click', onPrev);
      next?.removeEventListener('click', onNext);
      list.classList.remove('is-stacked');
      controls?.classList.remove('is-active');
    };
  });
}
