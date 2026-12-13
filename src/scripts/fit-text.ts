// Fit text: елемент [data-fit-target] розтягується на всю ширину свого [data-fit]-контейнера.
// Скрипт виставляє на контейнері --fit-scale; CSS множить на нього розміри шрифтів.
function fit(box: HTMLElement) {
  const target = box.querySelector<HTMLElement>('[data-fit-target]');
  if (!target) return;
  const current = parseFloat(getComputedStyle(box).getPropertyValue('--fit-scale')) || 1;
  const scale = (current * box.clientWidth) / target.offsetWidth;
  box.style.setProperty('--fit-scale', String(scale));
}

export function initFitText() {
  document.fonts.ready.then(() => {
    document.querySelectorAll<HTMLElement>('[data-fit]:not([data-fit-ready])').forEach((box) => {
      box.dataset.fitReady = '';
      fit(box);
      let lastWidth = box.clientWidth;
      // Реагуємо лише на зміну ширини; rAF прибирає помилку "ResizeObserver loop".
      new ResizeObserver(() => {
        if (box.clientWidth === lastWidth) return;
        lastWidth = box.clientWidth;
        requestAnimationFrame(() => fit(box));
      }).observe(box);
    });
  });
}
