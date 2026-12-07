/*
 * Hero carousel of the next free appointments.
 * Mouse drag, touch swipe, trackpad swipe, arrow keys, dots and arrows. Vertical page
 * scrolling keeps working on touch screens.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '@/i18n';
import { now } from '@/lib/clock';
import type { DoctorHit } from '@/lib/directory';
import { formatNpr } from '@/lib/money';
import { relDay } from '@/lib/patient';
import { nptDate, nptTime, nptToday } from '@/lib/time';
import Icon from '../Icon';
import { Avatar, Roll } from '../ui';

export type NextPick = DoctorHit & { nextAvailable: string };

interface Props {
  nexts: NextPick[];
  onBook: (n: NextPick) => void;
  /** Rendered between the viewport and the navigation (the network stats card). */
  footer: ReactNode;
}

export default function NextSlotsDeck({ nexts, onBook, footer }: Props) {
  const count = nexts.length;
  const [index, setIndex] = useState(0);
  const vp = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const animate = useRef(false); // first placement happens without a transition

  const gap = () => (track.current ? parseFloat(getComputedStyle(track.current).columnGap) || 0 : 0);
  const offset = (i: number, px = 0) => `translateX(calc(${-i} * (100% + ${gap()}px) + ${px}px))`;
  const slides = () => (track.current ? ([...track.current.children] as HTMLElement[]) : []);

  const go = useCallback((n: number) => {
    animate.current = true;
    setIndex(Math.max(0, Math.min(count - 1, n)));
  }, [count]);

  // Keep the index valid if the list shrinks (e.g. a slot got booked in another tab).
  useEffect(() => {
    if (index > count - 1) setIndex(Math.max(0, count - 1));
  }, [count, index]);

  useLayoutEffect(() => {
    const t = track.current;
    if (!t) return;
    t.style.transition = animate.current ? '' : 'none';
    t.style.transform = offset(index);
    slides().forEach((s) => (s.style.transform = ''));
  });

  // Pointer drag (mouse + touch + pen). Capture starts only after a real drag, so a plain
  // click on "Book this slot" still works; the click that ends a drag is swallowed.
  useEffect(() => {
    const v = vp.current;
    const t = track.current;
    if (!v || !t) return;
    let startX = 0, startY = 0, dx = 0, down = false, dragging = false, swallow = false, width = 1, t0 = 0;
    const cur = () => Number(v.dataset.index || 0);

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      down = true; dragging = false; dx = 0;
      startX = e.clientX; startY = e.clientY; width = v.clientWidth || 1; t0 = performance.now();
    };
    const onMove = (e: PointerEvent) => {
      if (!down) return;
      const mx = e.clientX - startX;
      if (!dragging) {
        if (Math.abs(mx) < 6 || Math.abs(mx) < Math.abs(e.clientY - startY)) return;
        dragging = true;
        try { v.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
        v.classList.add('dragging');
        t.style.transition = 'none';
      }
      dx = mx;
      const i = cur();
      const atEdge = (i === 0 && dx > 0) || (i === count - 1 && dx < 0);
      const shown = atEdge ? dx * 0.3 : dx; // rubber-band at the ends
      t.style.transform = offset(i, shown);
      // the held card tilts a little with the drag, like a physical card
      const held = t.children[i] as HTMLElement | undefined;
      if (held) held.style.transform = `rotate(${Math.max(-6, Math.min(6, shown * 0.025))}deg)`;
    };
    const end = () => {
      if (!down) return;
      down = false;
      if (!dragging) return;
      dragging = false;
      v.classList.remove('dragging');
      swallow = true;
      setTimeout(() => (swallow = false), 0);
      const fast = Math.abs(dx) / Math.max(1, performance.now() - t0) > 0.5; // quick flick
      const far = Math.abs(dx) > width * 0.2;
      const i = cur();
      animate.current = true;
      t.style.transition = '';
      const target = far || (fast && Math.abs(dx) > 30) ? i + (dx < 0 ? 1 : -1) : i;
      setIndex(Math.max(0, Math.min(count - 1, target)));
      // Same index: React won't re-render, so snap back here.
      t.style.transform = offset(Math.max(0, Math.min(count - 1, target)));
      ([...t.children] as HTMLElement[]).forEach((s) => (s.style.transform = ''));
    };
    const onClick = (e: MouseEvent) => {
      if (swallow) { e.preventDefault(); e.stopPropagation(); }
    };
    const onDragStart = (e: DragEvent) => e.preventDefault();

    // Two-finger trackpad swipe (horizontal wheel).
    let wheelLock = false, wheelSum = 0;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // vertical scroll: leave the page alone
      e.preventDefault();
      if (wheelLock) return;
      wheelSum += e.deltaX;
      if (Math.abs(wheelSum) > 40) {
        animate.current = true;
        const target = cur() + (wheelSum > 0 ? 1 : -1);
        setIndex(Math.max(0, Math.min(count - 1, target)));
        wheelSum = 0; wheelLock = true;
        setTimeout(() => (wheelLock = false), 550);
      }
    };

    v.addEventListener('pointerdown', onDown);
    v.addEventListener('pointermove', onMove);
    v.addEventListener('pointerup', end);
    v.addEventListener('pointercancel', end);
    v.addEventListener('lostpointercapture', end);
    v.addEventListener('click', onClick, true);
    v.addEventListener('dragstart', onDragStart);
    v.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      v.removeEventListener('pointerdown', onDown);
      v.removeEventListener('pointermove', onMove);
      v.removeEventListener('pointerup', end);
      v.removeEventListener('pointercancel', end);
      v.removeEventListener('lostpointercapture', end);
      v.removeEventListener('click', onClick, true);
      v.removeEventListener('dragstart', onDragStart);
      v.removeEventListener('wheel', onWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
    else if (e.key === 'Home') { e.preventDefault(); go(0); }
    else if (e.key === 'End') { e.preventDefault(); go(count - 1); }
  };

  return (
    <div className="deck" id="next-appts">
      {count ? (
        <div className="vc-viewport" tabIndex={0} ref={vp} data-index={index} onKeyDown={onKey}
          aria-roledescription="carousel"
          aria-label={t('deck.label')}>
          <div className="vc-track" ref={track}>
            {nexts.map((n, i) => (
              <Slide key={`${n.assignment.id}-${n.nextAvailable}`} n={n} i={i} total={count} active={i === index} onBook={() => onBook(n)} />
            ))}
          </div>
        </div>
      ) : (
        <div className="visual-card"><p className="muted">{t('deck.none')}</p></div>
      )}
      <div className="hero-foot">
        {footer}
        {count > 1 && (
          <div className="vc-nav" title={t('deck.tip')}>
            <button type="button" className="vc-arrow" data-prev aria-label={t('deck.prev')} disabled={index === 0} onClick={() => go(index - 1)}><Icon name="arrow" /></button>
            <div className="vc-dots" role="tablist" aria-label={t('deck.choose')}>
              {nexts.map((n, i) => (
                <button key={i} type="button" role="tab" aria-selected={i === index} aria-label={n.profile.name} onClick={() => go(i)} />
              ))}
            </div>
            <button type="button" className="vc-arrow" data-next aria-label={t('deck.next')} disabled={index === count - 1} onClick={() => go(index + 1)}><Icon name="arrow" /></button>
          </div>
        )}
      </div>
    </div>
  );
}

function Slide({ n, i, total, active, onBook }: { n: NextPick; i: number; total: number; active: boolean; onBook: () => void }) {
  const date = nptDate(n.nextAvailable);
  return (
    <article className={`visual-card vc-slide${active ? ' is-active' : ''}`} role="group" aria-roledescription="slide"
      aria-label={t('deck.slide', { i: i + 1, total, name: n.profile.name })} inert={!active} aria-hidden={!active}>
      <div className="vc-head">
        <span className="vc-label"><span className="live-dot" />{t('deck.nextAvailable')}</span>
        {total > 1 && <span className="vc-count" aria-hidden="true"><b>{i + 1}</b> / {total}</span>}
      </div>
      <div className="vc-doc">
        <Avatar name={n.profile.name} />
        <div><b>{n.profile.name}</b><span>{n.deptName}</span><span className="muted">{n.hospital?.name}</span></div>
      </div>
      <div className="vc-when">
        <div><Icon name="calendar" /><span>{relDay(date, nptToday(now()))}</span></div>
        <div><Icon name="clock" /><span>{nptTime(n.nextAvailable)}</span></div>
        <div><Icon name="ticket" /><span>{formatNpr(n.assignment.feePaisa)}</span></div>
      </div>
      <button type="button" className="btn btn-primary btn-block" onClick={onBook}><Roll>{t('deck.book')}</Roll></button>
    </article>
  );
}
