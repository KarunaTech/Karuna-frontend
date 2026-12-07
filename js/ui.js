/* Shared UI helpers: escaping, formatting, toasts, modals, slot picker, printable slip. */
(function () {
  'use strict';

  const { parseISO, t2m, today, addDays } = Store.util;

  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function fmtDate(iso, style = 'long') {
    const d = parseISO(iso);
    if (style === 'short') return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function relDate(iso) {
    if (iso === today()) return 'Today';
    if (iso === addDays(today(), 1)) return 'Tomorrow';
    if (iso === addDays(today(), -1)) return 'Yesterday';
    return fmtDate(iso, 'short');
  }

  function fmtTime(t) {
    const [h, m] = t.split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  }

  const fmtStamp = (ms) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  const fmtDays = (days) => {
    const s = [...days].sort();
    if (s.length === 7) return 'Every day';
    if (s.join() === '1,2,3,4,5') return 'Mon – Fri';
    if (s.join() === '1,2,3,4,5,6') return 'Mon – Sat';
    return s.map((d) => DAY_SHORT[d]).join(', ');
  };
  const fmtSessions = (sessions) => sessions.map((x) => `${fmtTime(x.start)} – ${fmtTime(x.end)}`).join(', ');

  const STATUS = {
    booked: { label: 'Booked', cls: 'b-blue' },
    'checked-in': { label: 'Waiting', cls: 'b-amber' },
    'in-consultation': { label: 'With doctor', cls: 'b-purple' },
    completed: { label: 'Completed', cls: 'b-green' },
    cancelled: { label: 'Cancelled', cls: 'b-gray' },
    'no-show': { label: 'No-show', cls: 'b-red' },
  };
  const statusBadge = (s) => `<span class="badge ${STATUS[s].cls}">${STATUS[s].label}</span>`;
  const SOURCE = { online: 'Online', 'walk-in': 'Walk-in', phone: 'Phone' };
  const sourceBadge = (s) => `<span class="badge b-outline">${SOURCE[s] || s}</span>`;

  const initials = (name) =>
    name.replace(/^Dr\.?\s*/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

  /* ---------------- toast ---------------- */
  function toast(msg, type = 'info') {
    const root = document.getElementById('toast-root');
    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    t.setAttribute('role', type === 'error' ? 'alert' : 'status');
    t.textContent = msg;
    root.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => t.remove(), 300);
    }, type === 'error' ? 4500 : 3000);
  }

  /* ---------------- modal ----------------
   * actions: [{label, cls, onClick(modalEl)}]; returning false from onClick keeps the modal open. */
  function modal({ title, body, actions = [], wide = false, onMount }) {
    const root = document.getElementById('modal-root');
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="modal-head"><h3>${esc(title)}</h3><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>
        <div class="modal-body">${body}</div>
        ${actions.length ? `<div class="modal-foot">${actions.map((a, i) => `<button type="button" class="btn ${a.cls || 'btn-ghost'}" data-idx="${i}">${esc(a.label)}</button>`).join('')}</div>` : ''}
      </div>`;
    const onKey = (e) => {
      if (e.key === 'Escape' && root.lastElementChild === wrap) close();
    };
    function close() {
      wrap.remove();
      document.removeEventListener('keydown', onKey);
    }
    wrap.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) return close();
      const b = e.target.closest('.modal-foot [data-idx]');
      if (!b) return;
      const a = actions[+b.dataset.idx];
      if (a.onClick && a.onClick(wrap) === false) return;
      close();
    });
    document.addEventListener('keydown', onKey);
    root.appendChild(wrap);
    if (onMount) onMount(wrap, close);
    const first = wrap.querySelector('.modal-body input, .modal-body select, .modal-body textarea');
    (first || wrap.querySelector('[data-close]')).focus();
    return close;
  }

  function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, withReason = false, onConfirm }) {
    modal({
      title,
      body: `<p>${esc(message)}</p>${withReason ? '<label class="field"><span>Reason (optional)</span><input class="input" id="cf-reason" maxlength="120"></label>' : ''}`,
      actions: [
        { label: 'Go back', cls: 'btn-ghost' },
        {
          label: confirmLabel,
          cls: danger ? 'btn-danger' : 'btn-primary',
          onClick: (el) => {
            try {
              onConfirm(withReason ? el.querySelector('#cf-reason').value.trim() : undefined);
            } catch (err) {
              toast(err.message, 'error');
              return false;
            }
          },
        },
      ],
    });
  }

  const formData = (form) => Object.fromEntries(new FormData(form).entries());

  /* ---------------- slot picker ----------------
   * Renders a 14-day date strip + slot grid for one doctor inside `container`.
   * opts: { doctorId, date, time, ignoreApptId, onChange({doctorId,date,time}) } */
  function slotPicker(container, opts) {
    const st = { doctorId: opts.doctorId || '', date: opts.date || null, time: opts.time || null };
    const days = Store.constants.SEARCH_DAYS;

    function dayInfo(date) {
      const ws = Store.workStatus(st.doctorId, date);
      if (!ws.ok) return { ok: false, label: ws.reason };
      const free = Store.slots(st.doctorId, date, { ignoreApptId: opts.ignoreApptId }).filter((s) => s.available).length;
      return free ? { ok: true, label: `${free} free` } : { ok: false, label: 'Full' };
    }

    function render() {
      if (!st.doctorId) {
        container.innerHTML = '<p class="muted">Select a doctor to see available times.</p>';
        return;
      }
      const dates = Array.from({ length: days }, (_, i) => addDays(today(), i));
      const infos = dates.map((d) => [d, dayInfo(d)]);
      const cur = infos.find(([d]) => d === st.date);
      if (!cur || !cur[1].ok) {
        const first = infos.find(([, i]) => i.ok);
        st.date = first ? first[0] : null;
        st.time = null;
      }
      const slots = st.date ? Store.slots(st.doctorId, st.date, { ignoreApptId: opts.ignoreApptId }) : [];
      if (st.time && !slots.some((s) => s.time === st.time && s.available)) st.time = null;

      container.innerHTML = `
        <div class="date-strip" role="listbox" aria-label="Choose a date">
          ${infos.map(([d, i]) => {
            const dt = parseISO(d);
            return `<button type="button" class="date-chip ${d === st.date ? 'active' : ''}" data-date="${d}" ${i.ok ? '' : 'disabled'} aria-selected="${d === st.date}">
              <span class="dow">${d === today() ? 'Today' : DAY_SHORT[dt.getDay()]}</span>
              <span class="dom">${dt.getDate()}</span>
              <span class="mon">${dt.toLocaleDateString(undefined, { month: 'short' })}</span>
              <span class="free">${esc(i.label)}</span>
            </button>`;
          }).join('')}
        </div>
        ${st.date
          ? `<p class="picker-date">${fmtDate(st.date)}</p>${slotGrid(slots, st.time)}`
          : `<div class="empty">No free slots in the next ${days} days. Please try another doctor.</div>`}
        <div class="slot-legend"><span><i class="lg lg-free"></i>Available</span><span><i class="lg lg-sel"></i>Selected</span><span><i class="lg lg-taken"></i>Booked</span><span><i class="lg lg-past"></i>Passed</span></div>`;
    }

    container.onclick = (e) => {
      const d = e.target.closest('[data-date]');
      if (d && !d.disabled) {
        st.date = d.dataset.date;
        st.time = null;
        render();
        opts.onChange && opts.onChange({ ...st });
        return;
      }
      const s = e.target.closest('[data-time]');
      if (s && !s.disabled) {
        st.time = s.dataset.time;
        render();
        opts.onChange && opts.onChange({ ...st });
      }
    };

    render();
    return {
      get: () => ({ ...st }),
      setDoctor(id) {
        st.doctorId = id;
        st.time = null;
        render();
        opts.onChange && opts.onChange({ ...st });
      },
      refresh: render,
    };
  }

  function slotGrid(slots, selected) {
    if (!slots.length) return '<div class="empty">No slots on this day.</div>';
    const groups = [
      ['Morning', (m) => m < 720],
      ['Afternoon', (m) => m >= 720 && m < 1020],
      ['Evening', (m) => m >= 1020],
    ];
    return groups
      .map(([label, f]) => {
        const g = slots.filter((s) => f(t2m(s.time)));
        if (!g.length) return '';
        return `<div class="slot-group">
          <h4>${label} <small>${g.filter((s) => s.available).length} of ${g.length} free</small></h4>
          <div class="slots">${g.map((s) => {
            const cls = s.time === selected ? 'selected' : s.available ? '' : s.appt ? 'taken' : 'past';
            return `<button type="button" class="slot ${cls}" data-time="${s.time}" ${s.available ? '' : 'disabled'} title="Token #${s.token}">${fmtTime(s.time)}</button>`;
          }).join('')}</div>
        </div>`;
      })
      .join('');
  }

  /* ---------------- appointment slip (printable) ---------------- */
  function slipHTML(a) {
    const h = Store.hospital(a.hospitalId) || {};
    const d = Store.doctor(a.doctorId) || {};
    const dept = Store.department(a.departmentId) || {};
    return `<div class="slip print-area">
      <div class="slip-head">
        <div><strong>${esc(h.name)}</strong><br><small>${esc(h.address)} · ${esc(h.phone)}</small></div>
        <div class="slip-token"><small>Token</small><b>${a.token}</b></div>
      </div>
      <div class="slip-ref">Booking reference <b>${esc(a.ref)}</b></div>
      <dl class="slip-grid">
        <dt>Patient</dt><dd>${esc(a.patient.name)}${a.patient.age ? `, ${esc(a.patient.age)} yrs` : ''}${a.patient.gender ? ` · ${esc(a.patient.gender)}` : ''}</dd>
        <dt>Phone</dt><dd>${esc(a.patient.phone)}</dd>
        <dt>Doctor</dt><dd>${esc(d.name)}<br><small>${esc(dept.name)}</small></dd>
        <dt>Date</dt><dd>${fmtDate(a.date)}</dd>
        <dt>Time</dt><dd>${fmtTime(a.time)}</dd>
        <dt>Status</dt><dd>${statusBadge(a.status)} ${sourceBadge(a.source)}</dd>
      </dl>
      <p class="slip-note">Please arrive 15 minutes before your time and show this reference at the front desk.</p>
    </div>`;
  }

  function showSlip(a, title = 'Appointment slip') {
    modal({
      title,
      body: slipHTML(a),
      actions: [
        { label: 'Close', cls: 'btn-ghost' },
        { label: 'Print', cls: 'btn-primary', onClick: () => { window.print(); return false; } },
      ],
    });
  }

  /* ---------------- swiper ----------------
   * Turns `root` (.vc-viewport > .vc-track > .vc-slide…, optional [data-prev]/[data-next]/[data-dot])
   * into a carousel: mouse drag, touch swipe, trackpad swipe, arrow keys, dots and arrows.
   * Vertical page scrolling keeps working on touch screens. */
  function swiper(root, { count, onChange }) {
    const vp = root.querySelector('.vc-viewport');
    const track = root.querySelector('.vc-track');
    const slides = [...track.children];
    const dots = [...root.querySelectorAll('[data-dot]')];
    const prev = root.querySelector('[data-prev]');
    const next = root.querySelector('[data-next]');
    let index = 0;
    const gap = () => parseFloat(getComputedStyle(track).columnGap) || 0;
    const offset = (i, px = 0) => `translateX(calc(${-i} * (100% + ${gap()}px) + ${px}px))`;

    function go(n, animate = true) {
      index = Math.max(0, Math.min(count - 1, n));
      track.style.transition = animate ? '' : 'none';
      track.style.transform = offset(index);
      slides.forEach((s, i) => {
        const on = i === index;
        s.classList.toggle('is-active', on);
        s.style.transform = '';
        s.toggleAttribute('inert', !on); // hidden slides can't be tabbed into
        s.setAttribute('aria-hidden', String(!on));
      });
      dots.forEach((d, i) => d.setAttribute('aria-selected', String(i === index)));
      if (prev) prev.disabled = index === 0;
      if (next) next.disabled = index === count - 1;
      onChange && onChange(index);
    }

    // Pointer drag (mouse + touch + pen). Capture starts only after a real drag, so a plain
    // click on "Book this slot" still works; the click that ends a drag is swallowed.
    let startX = 0, startY = 0, dx = 0, down = false, dragging = false, swallow = false, width = 1, t0 = 0;
    vp.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      down = true; dragging = false; dx = 0;
      startX = e.clientX; startY = e.clientY; width = vp.clientWidth || 1; t0 = performance.now();
    });
    vp.addEventListener('pointermove', (e) => {
      if (!down) return;
      const mx = e.clientX - startX;
      if (!dragging) {
        if (Math.abs(mx) < 6 || Math.abs(mx) < Math.abs(e.clientY - startY)) return;
        dragging = true;
        try { vp.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
        vp.classList.add('dragging');
        track.style.transition = 'none';
      }
      dx = mx;
      const atEdge = (index === 0 && dx > 0) || (index === count - 1 && dx < 0);
      const shown = atEdge ? dx * 0.3 : dx; // rubber-band at the ends
      track.style.transform = offset(index, shown);
      // the held card tilts a little with the drag, like a physical card
      slides[index].style.transform = `rotate(${Math.max(-6, Math.min(6, shown * 0.025))}deg)`;
    });
    const end = () => {
      if (!down) return;
      down = false;
      if (!dragging) return;
      dragging = false;
      vp.classList.remove('dragging');
      swallow = true;
      setTimeout(() => (swallow = false), 0);
      const fast = Math.abs(dx) / Math.max(1, performance.now() - t0) > 0.5; // quick flick
      const far = Math.abs(dx) > width * 0.2;
      go(far || (fast && Math.abs(dx) > 30) ? index + (dx < 0 ? 1 : -1) : index);
    };
    vp.addEventListener('pointerup', end);
    vp.addEventListener('pointercancel', end);
    vp.addEventListener('lostpointercapture', end);
    vp.addEventListener('click', (e) => { if (swallow) { e.preventDefault(); e.stopPropagation(); } }, true);
    vp.addEventListener('dragstart', (e) => e.preventDefault());

    // Two-finger trackpad swipe (horizontal wheel).
    let wheelLock = false, wheelSum = 0;
    vp.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // vertical scroll: leave the page alone
      e.preventDefault();
      if (wheelLock) return;
      wheelSum += e.deltaX;
      if (Math.abs(wheelSum) > 40) {
        go(index + (wheelSum > 0 ? 1 : -1));
        wheelSum = 0; wheelLock = true;
        setTimeout(() => (wheelLock = false), 550);
      }
    }, { passive: false });

    vp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
      else if (e.key === 'Home') { e.preventDefault(); go(0); }
      else if (e.key === 'End') { e.preventDefault(); go(count - 1); }
    });
    if (prev) prev.onclick = () => go(index - 1);
    if (next) next.onclick = () => go(index + 1);
    dots.forEach((d) => (d.onclick = () => go(+d.dataset.dot)));

    go(0, false);
    return { go, get index() { return index; } };
  }

  /** Parse "09:00-13:00, 16:00-19:00" into [{start,end}] */
  function parseSessions(text) {
    const parts = String(text || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!parts.length) throw new Error('Enter at least one session, e.g. 09:00-13:00');
    const out = parts.map((p) => {
      const m = p.match(/^(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/);
      if (!m) throw new Error(`"${p}" is not a valid session. Use HH:MM-HH:MM (24-hour).`);
      const start = `${m[1].padStart(2, '0')}:${m[2]}`;
      const end = `${m[3].padStart(2, '0')}:${m[4]}`;
      if (+m[1] > 23 || +m[3] > 24 || +m[2] > 59 || +m[4] > 59) throw new Error(`"${p}" has an invalid time.`);
      if (t2m(end) <= t2m(start)) throw new Error(`Session "${p}" must end after it starts.`);
      return { start, end };
    });
    out.sort((a, b) => a.start.localeCompare(b.start));
    for (let i = 1; i < out.length; i++) {
      if (t2m(out[i].start) < t2m(out[i - 1].end)) throw new Error('Sessions overlap.');
    }
    return out;
  }
  const sessionsToText = (sessions) => sessions.map((s) => `${s.start}-${s.end}`).join(', ');

  /* ---------------- line icons (24×24, stroke = currentColor) ---------------- */
  const ICONS = {
    check: '<polyline points="20 6 9 17 4 12"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    arrow: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
    swipe: '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M12 10.5a1.5 1.5 0 0 1 3 0V12"/><path d="M15 11.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L3.6 15a1.5 1.5 0 0 1 2.5-1.7L9 16V11"/><path d="M3 5h4M17 5h4M5 3 3 5l2 2M19 3l2 2-2 2"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    ticket: '<path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z"/><line x1="13" y1="5" x2="13" y2="19" stroke-dasharray="2 2"/>',
    pulse: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>',
    building: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 7v6M9 10h6"/><path d="M10 21v-4h4v4"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
    pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    clipboard: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>',
    userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/>',
    stethoscope: '<path d="M5 3v6a5 5 0 0 0 10 0V3"/><path d="M10 14v2a5 5 0 0 0 10 0v-2"/><circle cx="20" cy="12" r="2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  };
  const icon = (name) =>
    `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  window.UI = {
    icon,
    esc, fmtDate, relDate, fmtTime, fmtStamp, fmtDays, fmtSessions, DAY_SHORT, STATUS, statusBadge, sourceBadge, initials,
    toast, modal, confirmDialog, formData, slotPicker, swiper, slipHTML, showSlip, parseSessions, sessionsToText,
  };
})();
