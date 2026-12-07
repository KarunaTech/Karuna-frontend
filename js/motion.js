/*
 * Gentle motion: scroll reveals, count-up numbers and rolling button labels.
 * Everything is skipped when the visitor has asked their OS for reduced motion.
 */
(function () {
  'use strict';

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const easeOutExpo = (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));
  let observer = null;

  function countUp(scope) {
    scope.querySelectorAll('[data-count]').forEach((n) => {
      if (n.dataset.counted) return;
      n.dataset.counted = '1';
      const to = Number(n.dataset.count);
      if (reduce || !to) return;
      const start = performance.now();
      const dur = 1400;
      const step = (now) => {
        const p = Math.min(1, (now - start) / dur);
        n.textContent = Math.round(to * easeOutExpo(p));
        if (p < 1) requestAnimationFrame(step);
      };
      n.textContent = '0';
      requestAnimationFrame(step);
    });
  }

  /** Wrap a button's label twice so CSS can roll the second copy into view on hover. */
  function rollLabels(root) {
    root.querySelectorAll('[data-roll]:not([data-rolled])').forEach((b) => {
      const text = b.textContent.trim();
      b.dataset.rolled = '1';
      b.innerHTML = `<span class="roll"><span>${UI.esc(text)}</span><span aria-hidden="true">${UI.esc(text)}</span></span>`;
    });
  }

  function apply(root) {
    rollLabels(root);
    // Stagger cards in grids so they arrive one after another.
    root.querySelectorAll('.grid.cards > *, .steps-grid > *, .concerns-grid > :not(.is-extra)').forEach((c, i) => {
      c.classList.add('reveal');
      c.style.setProperty('--d', `${(i % 6) * 70}ms`);
    });
    const items = root.querySelectorAll('.reveal:not(.in)');
    if (reduce || !('IntersectionObserver' in window)) {
      items.forEach((el) => {
        el.classList.add('in');
        countUp(el);
      });
      return;
    }
    observer = observer || new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        countUp(en.target);
        observer.unobserve(en.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    items.forEach((el) => observer.observe(el));
  }

  window.Motion = { apply, reduce };
})();
