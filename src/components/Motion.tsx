/*
 * Gentle motion: scroll reveals for anything marked `.reveal`, plus staggered entrances for
 * card grids. Everything is skipped when the visitor has asked their OS for reduced motion.
 *
 * This works on the DOM (adds the `in` class) so pages can keep writing plain `className="reveal"`.
 * A MutationObserver picks up elements React adds later (search results, wizard steps…).
 */
import { useEffect, type RefObject } from 'react';

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const STAGGER = '.grid.cards > *, .steps-grid > *, .concerns-grid > :not(.is-extra)';

export function useMotion(root: RefObject<HTMLElement | null>, key: string) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduce = prefersReducedMotion();
    // Tracked per run: when the effect re-runs (e.g. a route change), everything not yet shown is observed again.
    const observed = new WeakSet<Element>();
    const io = reduce || !('IntersectionObserver' in window)
      ? null
      : new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          en.target.classList.add('in');
          io!.unobserve(en.target);
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    const apply = () => {
      // Stagger cards in grids so they arrive one after another.
      el.querySelectorAll<HTMLElement>(STAGGER).forEach((c, i) => {
        if (c.classList.contains('reveal')) return;
        c.classList.add('reveal');
        c.style.setProperty('--d', `${(i % 6) * 70}ms`);
      });
      el.querySelectorAll('.reveal:not(.in)').forEach((item) => {
        if (!io) {
          item.classList.add('in');
          return;
        }
        if (observed.has(item)) return;
        observed.add(item);
        io.observe(item);
      });
    };

    apply();
    let queued = false;
    const mo = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        apply();
      });
    });
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      io?.disconnect();
    };
  }, [root, key]);
}
