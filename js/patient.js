/* Patient-facing screens: home, booking wizard, find / cancel my appointments. */
(function () {
  'use strict';

  const { esc, fmtDate, relDate, fmtTime, fmtDays, fmtSessions, statusBadge, initials, toast, formData, confirmDialog } = UI;

  // Booking wizard state survives re-renders.
  const bk = { step: 1, hospitalId: null, deptId: '', doctorId: null, date: null, time: null, last: null, concern: null };
  const resetBooking = () => Object.assign(bk, { step: 1, hospitalId: null, deptId: '', doctorId: null, date: null, time: null, last: null, concern: null });

  /* Common health concerns, each mapped to the department that treats it. */
  const CONCERNS = [
    { key: 'period', dept: 'Gynecology', title: 'Period doubts or pregnancy' },
    { key: 'skin', dept: 'Dermatology', title: 'Acne, pimples or skin issues' },
    { key: 'fever', dept: 'General Medicine', title: 'Cold, cough or fever' },
    { key: 'child', dept: 'Pediatrics', title: 'Child not feeling well' },
    { key: 'heart', dept: 'Cardiology', title: 'Chest pain or heart concerns' },
    { key: 'bone', dept: 'Orthopedics', title: 'Joint, bone or back pain' },
    { key: 'ent', dept: 'ENT', title: 'Ear, nose or throat problems' },
    { key: 'neuro', dept: 'Neurology', title: 'Headache, migraine or dizziness' },
    { key: 'eye', dept: 'Ophthalmology', title: 'Eye pain or blurry vision' },
  ];
  const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const deptByName = (hospitalId, name) => Store.departments(hospitalId).find((d) => sameName(d.name, name)) || null;
  /** Hospitals that have a department with this name and at least one active doctor in it. */
  const hospitalsFor = (deptName) =>
    Store.hospitals().filter((h) => {
      const d = deptByName(h.id, deptName);
      return d && Store.doctors(h.id, { departmentId: d.id }).length;
    });

  function hospitalCard(h, cta = 'Select') {
    const depts = Store.departments(h.id);
    const docs = Store.doctors(h.id);
    return `<button type="button" class="card card-click" data-hid="${h.id}">
      <div class="card-icon">${UI.icon('building')}</div>
      <h3>${esc(h.name)}</h3>
      <p class="muted icon-line">${UI.icon('pin')}${esc(h.address)}</p>
      <p class="muted small icon-line">${UI.icon('phone')}${esc(h.phone)}</p>
      <div class="chips">${depts.slice(0, 4).map((d) => `<span class="chip">${esc(d.name)}</span>`).join('')}${depts.length > 4 ? `<span class="chip">+${depts.length - 4}</span>` : ''}</div>
      <div class="card-foot"><span>${docs.length} doctors</span><span class="link">${esc(cta)} →</span></div>
    </button>`;
  }

  /* ---------------- home ---------------- */
  /**
   * Up to `max` doctors with their next free slot (real data), soonest first.
   * Different departments are picked first so patients see a varied choice.
   */
  function nextOpenSlots(docs, max = 7) {
    const all = docs.map((d) => Store.nextAvailable(d.id)).filter(Boolean)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const picked = [];
    const seen = new Set();
    all.forEach((n) => {
      const dep = Store.doctor(n.doctorId).departmentId;
      if (picked.length < max && !seen.has(dep)) { picked.push(n); seen.add(dep); }
    });
    all.forEach((n) => { if (picked.length < max && !picked.includes(n)) picked.push(n); });
    return picked.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }

  function slideHTML(n, i, total) {
    const d = Store.doctor(n.doctorId);
    return `<article class="visual-card vc-slide" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${total}: ${esc(d.name)}">
      <div class="vc-head">
        <span class="vc-label"><span class="live-dot"></span>Next available appointment</span>
        ${total > 1 ? `<span class="vc-count" aria-hidden="true"><b>${i + 1}</b> / ${total}</span>` : ''}
      </div>
      <div class="vc-doc"><div class="avatar">${esc(initials(d.name))}</div>
        <div><b>${esc(d.name)}</b><span>${esc(Store.department(d.departmentId)?.name)}</span><span class="muted">${esc(Store.hospital(d.hospitalId)?.name)}</span></div></div>
      <div class="vc-when"><div>${UI.icon('calendar')}<span>${relDate(n.date)}</span></div><div>${UI.icon('clock')}<span>${fmtTime(n.time)}</span></div><div>${UI.icon('ticket')}<span>Token #${n.token}</span></div></div>
      <button type="button" class="btn btn-primary btn-block" data-book="${i}" data-roll>Book this slot</button>
    </article>`;
  }

  function concernSection() {
    const list = CONCERNS.filter((c) => hospitalsFor(c.dept).length);
    if (!list.length) return '';
    const SHOWN = 6;
    return `<section class="container section concerns">
      <div class="concerns-head reveal">
        <div><span class="kicker">Book by symptom</span>
          <h2>Find the right specialist for <em class="serif">your concern</em></h2>
          <p class="muted">Choose what's bothering you and we'll show the hospitals and doctors who can help.</p></div>
        ${list.length > SHOWN ? '<button type="button" class="btn btn-outline" id="concerns-more" aria-expanded="false" aria-controls="concerns" data-roll>View all specialities</button>' : ''}
      </div>
      <div class="concerns-grid" id="concerns">
        ${list.map((c, i) => `<button type="button" class="concern${i >= SHOWN ? ' is-extra' : ''}" data-concern="${c.key}">
          <span class="concern-art">${Art(c.key)}</span>
          <span class="concern-title">${esc(c.title)}</span>
          <span class="concern-cta">Consult now ${UI.icon('arrow')}</span>
          <span class="sr-only"> — ${esc(c.dept)}</span>
        </button>`).join('')}
      </div>
    </section>`;
  }

  /* ---------------- find a doctor ---------------- */
  // Everyday words patients use, so "skin", "child" or "heart" find the right speciality.
  const SYNONYMS = {
    'General Medicine': 'fever cold cough flu general physician gp checkup infection diabetes sugar blood pressure bp',
    Pediatrics: 'child children kid kids baby babies infant paediatrics paediatrician pediatrician vaccination',
    Orthopedics: 'bone bones joint joints knee back spine fracture sprain orthopaedic orthopedic',
    Cardiology: 'heart chest cardiac cardiologist palpitations blood pressure bp',
    Gynecology: 'women woman pregnancy pregnant period periods obstetrics gynaecology gynaecologist gynecologist',
    Dermatology: 'skin acne pimple pimples rash hair allergy dermatologist eczema',
    ENT: 'ear ears nose throat sinus hearing tonsils',
    Neurology: 'brain headache migraine nerve nerves seizure dizziness stroke neurologist',
    Ophthalmology: 'eye eyes vision sight glasses cataract ophthalmologist',
  };
  const WHEN = [['', 'Any time'], ['0', 'Today'], ['1', 'By tomorrow'], ['2', 'Next 3 days'], ['6', 'This week']];
  const HOME_LIMIT = 3; // the home page previews the top matches; the Find doctors page lists them all
  const finder = { q: '', city: '', dept: '', when: '', sort: 'soon' };
  const hasFilters = () => !!(finder.q.trim() || finder.city || finder.dept || finder.when);
  const words = (t) => String(t).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

  function doctorIndex() {
    return Store.hospitals().flatMap((h) => Store.doctors(h.id).map((d) => {
      const dept = Store.department(d.departmentId)?.name || '';
      return {
        d, h, dept, next: Store.nextAvailable(d.id),
        words: words([d.name, d.qualification, dept, SYNONYMS[dept] || '', h.name, h.city, h.address].join(' ')),
      };
    }));
  }

  const STOP = new Set(['dr', 'doctor', 'doctors', 'the', 'a', 'an', 'for', 'in', 'at', 'near', 'and', 'with', 'my', 'of', 'specialist', 'hospital']);

  /** Returns { list, partial }. If no doctor matches every word, the closest matches are returned with partial = true. */
  function searchDoctors(sort = finder.sort) {
    const tokens = words(finder.q).filter((w) => !STOP.has(w));
    const t = Store.util.today();
    const cutoff = finder.when === '' ? null : Store.util.addDays(t, +finder.when);
    const pool = doctorIndex().filter((x) =>
      (!finder.city || x.h.city === finder.city) &&
      (!finder.dept || sameName(x.dept, finder.dept)) &&
      (!cutoff || (x.next && x.next.date <= cutoff)));
    pool.forEach((x) => (x.hits = tokens.filter((tok) => x.words.some((w) => w.startsWith(tok))).length));
    const best = Math.max(0, ...pool.map((x) => x.hits));
    const list = tokens.length ? pool.filter((x) => x.hits === best && best > 0) : pool;
    const key = (x) => (x.next ? x.next.date + x.next.time : '9999');
    list.sort((a, b) => (sort === 'name' ? 0 : key(a).localeCompare(key(b))) || a.d.name.localeCompare(b.d.name));
    return { list, partial: tokens.length > 1 && best > 0 && best < tokens.length };
  }

  /** mode 'home': slim search card under the landing section. mode 'page': the Find doctors page. */
  function finderSection(mode = 'home') {
    const hs = Store.hospitals();
    const cities = [...new Set(hs.map((h) => h.city).filter(Boolean))].sort();
    const depts = [...new Set(hs.flatMap((h) => Store.departments(h.id).map((d) => d.name)))].sort();
    // Most-staffed specialities make the quick picks.
    const popular = depts.map((n) => [n, hs.reduce((c, h) => { const d = deptByName(h.id, n); return c + (d ? Store.doctors(h.id, { departmentId: d.id }).length : 0); }, 0)])
      .sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n]) => n);
    const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
    const bar = `<form class="finder-bar" role="search" id="finder" autocomplete="off" aria-label="Find a doctor">
        <label class="fb-field fb-q"><span>Doctor, speciality or symptom</span>
          <span class="fb-input">${UI.icon('search')}<input type="search" id="f-q" value="${esc(finder.q)}" placeholder="e.g. Dr. Sharma, skin, child fever"></span></label>
        <label class="fb-field"><span>Location</span><select id="f-city">${opt('', 'All locations', finder.city)}${cities.map((c) => opt(c, c, finder.city)).join('')}</select></label>
        <label class="fb-field"><span>Speciality</span><select id="f-dept">${opt('', 'All specialities', finder.dept)}${depts.map((d) => opt(d, d, finder.dept)).join('')}</select></label>
        <label class="fb-field"><span>Availability</span><select id="f-when">${WHEN.map(([v, l]) => opt(v, l, finder.when)).join('')}</select></label>
        <button class="btn btn-primary btn-lg fb-go" type="submit">${UI.icon('search')}<span>Search</span></button>
      </form>`;
    const quick = `<div class="finder-quick"><span class="muted small">Popular:</span>
        ${popular.map((n) => `<button type="button" class="chip" data-qdept="${esc(n)}">${esc(n)}</button>`).join('')}
        <button type="button" class="chip" data-qtoday>${UI.icon('clock')}Available today</button>
      </div>`;
    if (mode === 'page') {
      return `<section class="container narrow-top finder finder-page">
        <div class="section-head"><div><span class="kicker">Find a doctor</span><h2>All <em class="serif">doctors</em></h2>
          <p class="muted">Search and filter every doctor across our partner hospitals, then book in one click.</p></div></div>
        <div class="finder-card">${bar}</div>
        ${quick}
        <div class="finder-meta"><p id="f-count" aria-live="polite"></p>
          <label class="finder-sort">Sort by <select id="f-sort">${opt('soon', 'Soonest available', finder.sort)}${opt('name', 'Name (A–Z)', finder.sort)}</select></label></div>
        <div id="f-results"></div>
      </section>`;
    }
    // Home: bar, quick picks and results all live in one card that expands after a search.
    return `<section class="container finder" id="find-doctor">
      <div class="finder-card" id="finder-card">
        <span class="finder-tab">${UI.icon('stethoscope')}Find a doctor</span>
        ${bar}
        ${quick}
        <div class="finder-expand" id="f-wrap" inert>
          <div class="fx-inner">
            <div class="fx-head">
              <p id="f-count" aria-live="polite"></p>
              <button type="button" class="fx-close" data-fclose aria-label="Close search results">${UI.icon('close')}<span>Close</span></button>
            </div>
            <div id="f-results"></div>
          </div>
        </div>
      </div>
    </section>`;
  }

  function doctorResult(x, i) {
    const { d, h, dept, next } = x;
    return `<article class="doc-result" style="--i:${i}">
      <div class="dr-top"><div class="avatar">${esc(initials(d.name))}</div>
        <div><h3>${esc(d.name)}</h3><p class="muted small">${esc(d.qualification)}</p><span class="chip">${esc(dept)}</span></div></div>
      <p class="icon-line small">${UI.icon('pin')}<span>${esc(h.name)} · ${esc(h.city)}</span></p>
      <p class="icon-line small">${UI.icon('calendar')}<span>${fmtDays(d.days)} · ${fmtSessions(d.sessions)}</span></p>
      <div class="dr-next ${next ? '' : 'none'}">${UI.icon('clock')}${next ? `Next free: <b>${relDate(next.date)}, ${fmtTime(next.time)}</b>` : 'No free slots in the next 2 weeks'}</div>
      <div class="dr-actions">
        <button type="button" class="btn btn-primary btn-sm" data-fbook="${d.id}" ${next ? '' : 'disabled'}>Book next slot</button>
        <button type="button" class="btn btn-ghost btn-sm" data-ftimes="${d.id}">See all times</button>
      </div>
    </article>`;
  }

  /** Home-page result: one compact row with the doctor's next free times as one-tap chips. */
  function doctorRow(x, i) {
    const { d, h, dept, next } = x;
    const times = next ? Store.slots(d.id, next.date).filter((sl) => sl.available).slice(0, 3) : [];
    return `<article class="doc-row" style="--i:${i}">
      <div class="avatar">${esc(initials(d.name))}</div>
      <div class="dr-main">
        <h3>${esc(d.name)}</h3>
        <p><span class="chip">${esc(dept)}</span><span class="muted small">${esc(d.qualification)}</span></p>
        <p class="icon-line small muted">${UI.icon('pin')}<span>${esc(h.name)} · ${esc(h.city)}</span></p>
      </div>
      <div class="dr-slots">
        ${next ? `<span class="dr-day">${UI.icon('calendar')}${relDate(next.date)}</span>
          <div class="time-pills">${times.map((sl, k) => `<button type="button" class="time-pill${k === 0 ? ' soonest' : ''}" data-pick="${d.id}|${next.date}|${sl.time}" aria-label="Book ${esc(d.name)} ${relDate(next.date)} at ${fmtTime(sl.time)}">${fmtTime(sl.time)}</button>`).join('')}</div>`
        : '<span class="dr-none">No free slots in the next 2 weeks</span>'}
      </div>
      <button type="button" class="dr-more" data-ftimes="${d.id}" aria-label="See all times for ${esc(d.name)}">${UI.icon('arrow')}</button>
    </article>`;
  }

  function bindFinder(root, mode = 'home') {
    const form = root.querySelector('#finder');
    if (!form) return;
    const page = mode === 'page';
    const results = root.querySelector('#f-results');
    const count = root.querySelector('#f-count');
    const wrap = root.querySelector('#f-wrap');
    const quick = root.querySelector('.finder-quick');
    let last = [];

    const f = (id) => form.querySelector(id);
    const card = root.querySelector('#finder-card');
    /** Expand or fold the home search card. */
    const setOpen = (open) => {
      if (!wrap) return;
      wrap.classList.toggle('open', open);
      wrap.toggleAttribute('inert', !open);
      card.classList.toggle('expanded', open);
    };
    // Chips mirror what is currently chosen in the form (not yet searched).
    const chipState = () => {
      quick.querySelectorAll('[data-qdept]').forEach((c) => c.classList.toggle('active', sameName(c.dataset.qdept, f('#f-dept').value)));
      quick.querySelector('[data-qtoday]').classList.toggle('active', f('#f-when').value === '0');
    };
    // Searching happens only here: copy the form into the applied search, then show results.
    const runSearch = () => {
      Object.assign(finder, { q: f('#f-q').value, city: f('#f-city').value, dept: f('#f-dept').value, when: f('#f-when').value });
      draw();
    };
    const draw = () => {
      chipState();
      const filtered = hasFilters();
      // Home page: the card stays closed until the patient actually searches.
      if (!page && !filtered) { setOpen(false); last = []; return; }
      setOpen(true);
      const found = searchDoctors(page ? finder.sort : 'soon'); // the home preview always shows the soonest first
      last = found.list;
      const total = doctorIndex().length;
      const q = finder.q.trim();
      const summary = found.partial
        ? `No doctor matches every word of “${esc(q)}”. Closest matches: <b>${last.length}</b>`
        : `<b>${last.length}</b> ${last.length === 1 ? 'doctor matches' : 'doctors match'}${q ? ` “${esc(q)}”` : ' your filters'}`;
      count.innerHTML = filtered
        ? `${summary} · <button type="button" class="link-btn" data-fclear>Clear search</button>`
        : `Showing all <b>${total}</b> doctors, soonest available first`;
      if (page) {
        results.innerHTML = last.length
          ? `<div class="finder-grid">${last.map(doctorResult).join('')}</div>`
          : `<div class="empty">No doctors match your search. Try another name, speciality or location.<br><br>
              <button type="button" class="btn btn-ghost btn-sm" data-fclear>Clear search</button></div>`;
      } else {
        const keep = last.length > HOME_LIMIT;
        results.innerHTML = `<div class="results-panel in-card">
          ${last.length
            ? `<p class="rp-hint">${UI.icon('clock')}Tap a time to book it, or the arrow to see every time.</p>
               <div class="rp-list">${last.slice(0, HOME_LIMIT).map(doctorRow).join('')}</div>`
            : `<div class="rp-empty">${UI.icon('search')}<div><b>No doctors match your search.</b><span>Try another name, speciality or location.</span></div></div>`}
          <button type="button" class="rp-foot" data-viewall="${keep ? 'keep' : 'clear'}">
            ${keep ? `View all ${last.length} matching doctors` : 'Browse all doctors'}${UI.icon('arrow')}</button>
        </div>`;
      }
      Motion.apply(results);
    };
    const sync = () => {
      form.querySelector('#f-q').value = finder.q;
      form.querySelector('#f-city').value = finder.city;
      form.querySelector('#f-dept').value = finder.dept;
      form.querySelector('#f-when').value = finder.when;
    };

    /** Smooth-scroll to el; if the browser didn't get there (e.g. a throttled tab), jump instead. */
    const bringIntoView = (el, block) => {
      el.scrollIntoView({ behavior: Motion.reduce ? 'auto' : 'smooth', block });
      setTimeout(() => {
        const t = el.getBoundingClientRect().top;
        if (t < 0 || t > window.innerHeight * 0.7) el.scrollIntoView({ block, behavior: 'instant' });
      }, 1000);
    };

    // Changing a field only updates the chips; nothing is searched until Search is pressed.
    ['#f-dept', '#f-when'].forEach((id) => (f(id).onchange = chipState));
    const sort = root.querySelector('#f-sort');
    if (sort) sort.onchange = (e) => { finder.sort = e.target.value; draw(); }; // re-orders the current results
    form.onsubmit = (e) => {
      e.preventDefault();
      runSearch();
      if (page) bringIntoView(count, 'center');
      else if (wrap.classList.contains('open')) bringIntoView(card, 'start');
    };
    // Compact search in the landing section (shown on phones): runs the same search and jumps to the results.
    const hero = root.querySelector('#hero-search');
    if (hero) hero.onsubmit = (e) => {
      e.preventDefault();
      f('#f-q').value = hero.querySelector('input').value;
      runSearch();
      bringIntoView(root.querySelector('.finder-card'), 'start');
    };
    quick.onclick = (e) => {
      // Quick picks fill in the form; the patient still presses Search.
      const c = e.target.closest('[data-qdept]');
      if (c) f('#f-dept').value = sameName(c.dataset.qdept, f('#f-dept').value) ? '' : c.dataset.qdept;
      else if (e.target.closest('[data-qtoday]')) f('#f-when').value = f('#f-when').value === '0' ? '' : '0';
      else return;
      chipState();
    };
    root.querySelector('.finder').addEventListener('click', (e) => {
      if (e.target.closest('[data-fclose]')) { // fold the card; the search stays in the bar for next time
        setOpen(false);
        f('#f-q').focus();
        return;
      }
      if (e.target.closest('[data-fclear]')) {
        Object.assign(finder, { q: '', city: '', dept: '', when: '' });
        sync();
        draw();
        return;
      }
      const va = e.target.closest('[data-viewall]');
      if (va) {
        if (va.dataset.viewall === 'clear') Object.assign(finder, { q: '', city: '', dept: '', when: '' });
        App.go('/doctors');
        return;
      }
      const pick = e.target.closest('[data-pick]');
      if (pick) {
        const [docId, date, time] = pick.dataset.pick.split('|');
        const d = Store.doctor(docId);
        resetBooking();
        Object.assign(bk, { hospitalId: d.hospitalId, deptId: d.departmentId, doctorId: d.id, date, time, step: 4 });
        App.go('/book');
        return;
      }
      const b = e.target.closest('[data-fbook],[data-ftimes]');
      if (!b) return;
      const x = last.find((r) => r.d.id === (b.dataset.fbook || b.dataset.ftimes));
      if (!x) return;
      resetBooking();
      Object.assign(bk, { hospitalId: x.h.id, deptId: x.d.departmentId, doctorId: x.d.id });
      if (b.dataset.fbook && x.next) Object.assign(bk, { date: x.next.date, time: x.next.time, step: 4 });
      else bk.step = 3;
      App.go('/book');
    });
    if (card) card.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && wrap.classList.contains('open')) { setOpen(false); f('#f-q').focus(); }
    });
    draw();
  }

  /* ---------------- find doctors page ---------------- */
  function renderDoctors(root) {
    root.innerHTML = finderSection('page');
    bindFinder(root, 'page');
  }

  /* ---------------- how it works ---------------- */
  const HIW_STEPS = [
    { icon: 'search', title: 'Find your doctor', text: 'Search by name, speciality, symptom or city and compare hospitals near you.' },
    { icon: 'calendar', title: 'Pick a time', text: "See each doctor's real availability for the next two weeks and choose a free slot." },
    { icon: 'ticket', title: 'Get your token', text: 'Your booking reference and token number arrive instantly, ready to show on the day.' },
    { icon: 'stethoscope', title: 'Arrive and be seen', text: 'Check in at the front desk and follow the live queue until the doctor calls you.' },
  ];

  function howItWorks() {
    return `<section class="hiw" aria-labelledby="hiw-title">
      <div class="container">
        <div class="hiw-top">
          <div class="reveal">
            <span class="kicker">How it works</span>
            <h2 id="hiw-title">From search <span class="nowrap">to <em class="serif">check&#8209;in</em></span></h2>
          </div>
          <div class="hiw-intro reveal">
            <p>Four simple steps, the same at every partner hospital. Book in minutes and arrive knowing exactly when you'll be seen.</p>
            <a class="btn btn-primary btn-lg hiw-btn" href="#/book">Book an appointment ${UI.icon('arrow')}</a>
          </div>
        </div>
        <div class="hiw-body">
          <div class="hiw-art reveal" aria-hidden="true">${Art('journey')}</div>
          <ol class="hiw-grid">
            ${HIW_STEPS.map((st, i) => `<li class="hiw-step reveal" style="--d:${i * 110}ms">
              <span class="hiw-icon">${UI.icon(st.icon)}</span>
              <h3><span class="hiw-no">0${i + 1}</span>${esc(st.title)}</h3>
              <p>${esc(st.text)}</p>
            </li>`).join('')}
          </ol>
        </div>
      </div>
    </section>`;
  }

  /* ---------------- hospitals page ---------------- */
  const hfind = { q: '', city: '', dept: '', sort: 'name' };

  function hospitalIndex() {
    const t = Store.util.today();
    return Store.hospitals().map((h) => {
      const depts = Store.departments(h.id).map((d) => d.name);
      const docs = Store.doctors(h.id);
      return {
        h, depts, docs,
        next: Store.earliestAvailable(h.id),
        openToday: docs.some((d) => Store.workStatus(d.id, t).ok),
        words: words([h.name, h.city, h.address, ...depts, ...depts.map((d) => SYNONYMS[d] || '')].join(' ')),
      };
    });
  }

  function searchHospitals() {
    const tokens = words(hfind.q).filter((w) => !STOP.has(w));
    const list = hospitalIndex().filter((x) =>
      (!hfind.city || x.h.city === hfind.city) &&
      (!hfind.dept || x.depts.some((d) => sameName(d, hfind.dept))) &&
      tokens.every((tok) => x.words.some((w) => w.startsWith(tok))));
    const key = (x) => (x.next ? x.next.date + x.next.time : '9999');
    return list.sort((a, b) =>
      hfind.sort === 'doctors' ? b.docs.length - a.docs.length || a.h.name.localeCompare(b.h.name)
        : hfind.sort === 'soon' ? key(a).localeCompare(key(b)) || a.h.name.localeCompare(b.h.name)
          : a.h.name.localeCompare(b.h.name));
  }

  function hospitalTile(x, i) {
    const { h, depts, docs, next, openToday } = x;
    return `<article class="hosp-tile" style="--i:${i}">
      <div class="ht-head">
        <div class="card-icon">${UI.icon('building')}</div>
        <div><h3>${esc(h.name)}</h3><span class="ht-city">${UI.icon('pin')}${esc(h.city)}</span></div>
        <span class="ht-open ${openToday ? '' : 'closed'}">${openToday ? 'Open today' : 'Closed today'}</span>
      </div>
      <p class="icon-line small muted">${UI.icon('pin')}<span>${esc(h.address)}</span></p>
      <p class="icon-line small muted">${UI.icon('phone')}<span>${esc(h.phone)}</span></p>
      <div class="chips">${depts.map((d) => `<span class="chip${hfind.dept && sameName(d, hfind.dept) ? ' hit' : ''}">${esc(d)}</span>`).join('')}</div>
      <div class="ht-stats">
        <div><b>${docs.length}</b><span>Doctors</span></div>
        <div><b>${depts.length}</b><span>Departments</span></div>
        <div class="ht-next">${next ? `<b>${relDate(next.date)}, ${fmtTime(next.time)}</b><span>Next free slot</span>` : '<b>—</b><span>No free slots soon</span>'}</div>
      </div>
      <div class="ht-actions">
        <button type="button" class="btn btn-primary btn-sm" data-hbook="${h.id}">Book here</button>
        <button type="button" class="btn btn-ghost btn-sm" data-hdocs="${h.id}">See doctors</button>
      </div>
    </article>`;
  }

  function renderHospitals(root) {
    const hs = Store.hospitals();
    const cities = [...new Set(hs.map((h) => h.city).filter(Boolean))].sort();
    const depts = [...new Set(hs.flatMap((h) => Store.departments(h.id).map((d) => d.name)))].sort();
    const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
    root.innerHTML = `<section class="container narrow-top hosp-page">
      <div class="section-head"><div><span class="kicker">Our network</span><h2>Find a <em class="serif">hospital</em></h2>
        <p class="muted">Search our partner hospitals by name, city, address or the care you need.</p></div></div>
      <div class="finder-card">
        <form class="finder-bar hosp-bar" role="search" id="hfinder" autocomplete="off" aria-label="Find a hospital">
          <label class="fb-field fb-q"><span>Hospital, city or treatment</span>
            <span class="fb-input">${UI.icon('search')}<input type="search" id="h-q2" value="${esc(hfind.q)}" placeholder="e.g. Riverside, children, heart"></span></label>
          <label class="fb-field"><span>Location</span><select id="h-city">${opt('', 'All locations', hfind.city)}${cities.map((c) => opt(c, c, hfind.city)).join('')}</select></label>
          <label class="fb-field"><span>Has department</span><select id="h-dept">${opt('', 'Any department', hfind.dept)}${depts.map((d) => opt(d, d, hfind.dept)).join('')}</select></label>
          <button class="btn btn-primary btn-lg fb-go" type="submit">${UI.icon('search')}<span>Search</span></button>
        </form>
      </div>
      <div class="finder-meta"><p id="h-count" aria-live="polite"></p>
        <label class="finder-sort">Sort by <select id="h-sort">${opt('name', 'Name (A–Z)', hfind.sort)}${opt('soon', 'Soonest free slot', hfind.sort)}${opt('doctors', 'Most doctors', hfind.sort)}</select></label></div>
      <div id="h-results"></div>
    </section>`;

    const form = root.querySelector('#hfinder');
    const results = root.querySelector('#h-results');
    const count = root.querySelector('#h-count');
    const draw = () => {
      const list = searchHospitals();
      const filtered = hfind.q.trim() || hfind.city || hfind.dept;
      count.innerHTML = filtered
        ? `<b>${list.length}</b> of ${hs.length} hospitals match${hfind.q.trim() ? ` “${esc(hfind.q.trim())}”` : ' your filters'} · <button type="button" class="link-btn" data-hclear>Clear search</button>`
        : `Showing all <b>${hs.length}</b> partner hospitals`;
      results.innerHTML = list.length
        ? `<div class="hosp-grid">${list.map(hospitalTile).join('')}</div>`
        : `<div class="empty">No hospitals match your search. Try another name, city or department.<br><br><button type="button" class="btn btn-ghost btn-sm" data-hclear>Clear search</button></div>`;
    };
    // Like the doctor search, results change only when Search is pressed.
    form.onsubmit = (e) => {
      e.preventDefault();
      Object.assign(hfind, { q: form.querySelector('#h-q2').value, city: form.querySelector('#h-city').value, dept: form.querySelector('#h-dept').value });
      draw();
    };
    root.querySelector('#h-sort').onchange = (e) => { hfind.sort = e.target.value; draw(); };
    root.querySelector('.hosp-page').addEventListener('click', (e) => {
      if (e.target.closest('[data-hclear]')) {
        Object.assign(hfind, { q: '', city: '', dept: '' });
        form.reset();
        form.querySelector('#h-q2').value = '';
        draw();
        return;
      }
      const b = e.target.closest('[data-hbook]');
      if (b) {
        resetBooking();
        Object.assign(bk, { hospitalId: b.dataset.hbook, deptId: (hfind.dept && deptByName(b.dataset.hbook, hfind.dept)?.id) || '', step: 2 });
        App.go('/book');
        return;
      }
      const d = e.target.closest('[data-hdocs]');
      if (d) {
        const h = Store.hospital(d.dataset.hdocs);
        Object.assign(finder, { q: h.name, city: '', dept: hfind.dept, when: '' });
        App.go('/doctors');
      }
    });
    draw();
  }

  function renderHome(root) {
    const hs = Store.hospitals();
    const docs = hs.flatMap((h) => Store.doctors(h.id));
    const deptCount = hs.reduce((n, h) => n + Store.departments(h.id).length, 0);
    const t = Store.util.today();
    const openToday = docs.reduce((n, d) => n + Store.slots(d.id, t).filter((s) => s.available).length, 0);
    const nexts = nextOpenSlots(docs);

    root.innerHTML = `
      <section class="hero">
        <svg class="ecg" viewBox="0 0 1200 160" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 100 H380 l18 -26 l16 52 l22 -96 l24 112 l18 -42 H760 l14 -18 l14 30 l12 -12 H1200" />
        </svg>
        <div class="container hero-inner">
          <div class="hero-copy">
            <span class="eyebrow reveal"><span class="live-dot"></span>Booking open at ${hs.length} hospitals</span>
            <h1 class="reveal">See the right doctor, <em class="serif">without the wait</em></h1>
            <p class="lead reveal">Book online at any of our partner hospitals in a few clicks, or walk in and our front desk will give you the next free slot.</p>
            <form class="hero-search reveal" role="search" id="hero-search" autocomplete="off">
              ${UI.icon('search')}<input type="search" aria-label="Search doctors" placeholder="Doctor, speciality or symptom">
              <button class="btn btn-primary btn-sm" type="submit">Search</button>
            </form>
            <ul class="ticks reveal">
              <li>${UI.icon('check')}Book in 2 minutes</li>
              <li>${UI.icon('check')}No queue at the desk</li>
              <li>${UI.icon('check')}Instant token number</li>
            </ul>
            <div class="hero-actions reveal">
              <a class="btn btn-primary btn-lg" href="#/book" data-roll>Book an appointment</a>
              <a class="btn btn-outline btn-lg" href="#/my-appointments">Find my booking</a>
            </div>
            <p class="emergency reveal">${UI.icon('alert')}<span><b>Medical emergency?</b> Don't book online — call your local emergency number or go to the nearest emergency department.</span></p>
          </div>

          <div class="hero-visual reveal">
            <div class="deck" id="next-appts">
              ${nexts.length ? `
                <div class="vc-viewport" tabindex="0" aria-roledescription="carousel"
                     aria-label="Next available appointments. Swipe, drag or use the left and right arrow keys to see other doctors.">
                  <div class="vc-track">${nexts.map((n, i) => slideHTML(n, i, nexts.length)).join('')}</div>
                </div>
              ` : '<div class="visual-card"><p class="muted">No free slots in the next two weeks.</p></div>'}
              <div class="hero-foot">
                <div class="float-card fc-2 stats-card" aria-label="Our network">
              <div><b data-count="${hs.length}">${hs.length}</b><span>Hospitals</span></div>
              <div><b data-count="${deptCount}">${deptCount}</b><span>Departments</span></div>
              <div><b data-count="${docs.length}">${docs.length}</b><span>Doctors</span></div>
            </div>
                ${nexts.length > 1 ? `<div class="vc-nav" title="Tip: drag or swipe the card">
                  <button type="button" class="vc-arrow" data-prev aria-label="Previous doctor">${UI.icon('arrow')}</button>
                  <div class="vc-dots" role="tablist" aria-label="Choose doctor">${nexts.map((n, i) => `<button type="button" role="tab" data-dot="${i}" aria-label="${esc(Store.doctor(n.doctorId).name)}"></button>`).join('')}</div>
                  <button type="button" class="vc-arrow" data-next aria-label="Next doctor">${UI.icon('arrow')}</button>
                </div>` : ''}
              </div>
            </div>
            <div class="float-card fc-1">${UI.icon('pulse')}<div><b data-count="${openToday}">${openToday}</b><span>slots open today</span></div></div>
          </div>
        </div>
      </section>

      ${finderSection()}

      ${concernSection()}

      <section class="section-cream">
        <div class="container section">
          <div class="section-title reveal"><span class="kicker">Our network</span><h2>Trusted hospitals, <em class="serif">close to home</em></h2></div>
          <div class="grid cards" id="home-hospitals">${hs.map((h) => hospitalCard(h, 'Book here')).join('') || '<div class="empty">No hospitals yet.</div>'}</div>
          <div class="finder-more"><a class="btn btn-outline" href="#/hospitals" data-roll>View all hospitals</a></div>
        </div>
      </section>

      ${howItWorks()}

      <section class="container section">
        <div class="cta-band reveal">
          <div><h2>Hospital staff?</h2><p>Register walk-in patients, allocate times and run the live queue for your hospital.</p></div>
          <a class="btn btn-light btn-lg" href="#/staff" data-roll>Staff sign in</a>
        </div>
      </section>`;

    root.querySelector('#home-hospitals').onclick = (e) => {
      const c = e.target.closest('[data-hid]');
      if (!c) return;
      resetBooking();
      bk.hospitalId = c.dataset.hid;
      bk.step = 2;
      App.go('/book');
    };
    const cg = root.querySelector('#concerns');
    if (cg) {
      cg.onclick = (e) => {
        const c = e.target.closest('[data-concern]');
        if (!c) return;
        resetBooking();
        bk.concern = CONCERNS.find((x) => x.key === c.dataset.concern);
        const hs = hospitalsFor(bk.concern.dept);
        if (hs.length === 1) { // only one choice: skip straight to its doctors
          bk.hospitalId = hs[0].id;
          bk.deptId = deptByName(hs[0].id, bk.concern.dept).id;
          bk.step = 2;
        }
        App.go('/book');
      };
      const more = root.querySelector('#concerns-more');
      if (more) more.onclick = () => {
        const open = cg.classList.toggle('show-all');
        more.querySelector('.roll') ? more.querySelectorAll('.roll > span').forEach((s) => (s.textContent = open ? 'Show fewer' : 'View all specialities'))
          : (more.textContent = open ? 'Show fewer' : 'View all specialities');
        more.setAttribute('aria-expanded', open);
      };
    }
    bindFinder(root);
    const na = root.querySelector('#next-appts');
    if (na && nexts.length) {
      UI.swiper(na, { count: nexts.length });
      na.addEventListener('click', (e) => {
        const b = e.target.closest('[data-book]');
        if (!b) return;
        const n = nexts[+b.dataset.book];
        const d = Store.doctor(n.doctorId);
        resetBooking();
        Object.assign(bk, { hospitalId: d.hospitalId, deptId: '', doctorId: d.id, date: n.date, time: n.time, step: 4 });
        App.go('/book');
      });
    }
  }

  /* ---------------- booking wizard ---------------- */
  const STEPS = ['Hospital', 'Doctor', 'Date & time', 'Your details', 'Confirmed'];

  function renderBook(root) {
    // Data may have changed in another tab; step back if a selection disappeared.
    if (bk.step > 1 && !Store.hospital(bk.hospitalId)) resetBooking();
    if (bk.step > 2 && !Store.doctor(bk.doctorId)) bk.step = 2;

    root.innerHTML = `<section class="container narrow-top">
      <ol class="stepper">${STEPS.map((s, i) => `<li class="${i + 1 < bk.step ? 'done' : ''} ${i + 1 === bk.step ? 'current' : ''}"><span>${i + 1 < bk.step ? '✓' : i + 1}</span><em>${s}</em></li>`).join('')}</ol>
      <div id="bk-body"></div>
    </section>`;
    const body = root.querySelector('#bk-body');
    [null, stepHospital, stepDoctor, stepSlot, stepDetails, stepDone][bk.step](body);
  }

  const go = (step) => {
    bk.step = step;
    App.render();
    window.scrollTo(0, 0);
  };

  function stepHospital(body) {
    const cn = bk.concern;
    body.innerHTML = `
      <div class="section-head"><h2>Choose a <em class="serif">hospital</em></h2>
        <input type="search" id="h-q" class="input search" placeholder="Search by hospital, city or department…" aria-label="Search hospitals"></div>
      ${cn ? `<div class="filter-banner"><span class="fb-art">${Art(cn.key)}</span>
        <div><b>${esc(cn.title)}</b><span>Showing hospitals with a <b>${esc(cn.dept)}</b> department</span></div>
        <button type="button" class="btn btn-ghost btn-sm" id="clear-concern">Show all hospitals</button></div>` : ''}
      <div id="h-list" class="grid cards"></div>`;
    const list = body.querySelector('#h-list');
    if (cn) body.querySelector('#clear-concern').onclick = () => { bk.concern = null; go(1); };
    const draw = (q) => {
      q = q.trim().toLowerCase();
      const hs = (cn ? hospitalsFor(cn.dept) : Store.hospitals()).filter((h) => {
        const hay = [h.name, h.city, h.address, ...Store.departments(h.id).map((d) => d.name)].join(' ').toLowerCase();
        return hay.includes(q);
      });
      list.innerHTML = hs.map((h) => hospitalCard(h)).join('') || '<div class="empty">No hospitals match your search.</div>';
    };
    body.querySelector('#h-q').oninput = (e) => draw(e.target.value);
    list.onclick = (e) => {
      const c = e.target.closest('[data-hid]');
      if (!c) return;
      bk.hospitalId = c.dataset.hid;
      bk.deptId = (cn && deptByName(bk.hospitalId, cn.dept)?.id) || '';
      bk.doctorId = null;
      go(2);
    };
    draw('');
  }

  function stepDoctor(body) {
    const h = Store.hospital(bk.hospitalId);
    const depts = Store.departments(h.id);
    body.innerHTML = `
      <div class="section-head">
        <div><button class="btn btn-ghost btn-sm" data-back>← Change hospital</button><h2>${esc(h.name)}</h2><p class="muted">Choose a department and doctor</p></div>
      </div>
      <div class="chips chips-filter" id="dept-chips">
        <button type="button" class="chip ${!bk.deptId ? 'active' : ''}" data-dept="">All departments</button>
        ${depts.map((d) => `<button type="button" class="chip ${bk.deptId === d.id ? 'active' : ''}" data-dept="${d.id}">${esc(d.name)}</button>`).join('')}
      </div>
      <div class="grid cards" id="doc-list"></div>`;

    const list = body.querySelector('#doc-list');
    const draw = () => {
      const docs = Store.doctors(h.id, { departmentId: bk.deptId });
      list.innerHTML = docs.map((d) => {
        const next = Store.nextAvailable(d.id);
        return `<button type="button" class="card card-click doc-card" data-doc="${d.id}" ${next ? '' : 'disabled'}>
          <div class="doc-top"><div class="avatar">${esc(initials(d.name))}</div>
            <div><h3>${esc(d.name)}</h3><p class="muted small">${esc(d.qualification)}</p><span class="chip">${esc(Store.department(d.departmentId)?.name)}</span></div></div>
          <p class="small"><b>Days:</b> ${fmtDays(d.days)}<br><b>Hours:</b> ${fmtSessions(d.sessions)}</p>
          <div class="card-foot">${next
            ? `<span class="ok">Next free: ${relDate(next.date)}, ${fmtTime(next.time)}</span><span class="link">Choose →</span>`
            : '<span class="warn">Fully booked for the next 2 weeks</span>'}</div>
        </button>`;
      }).join('') || '<div class="empty">No doctors in this department yet.</div>';
    };
    body.querySelector('[data-back]').onclick = () => go(1);
    body.querySelector('#dept-chips').onclick = (e) => {
      const c = e.target.closest('[data-dept]');
      if (!c) return;
      bk.deptId = c.dataset.dept;
      body.querySelectorAll('#dept-chips .chip').forEach((x) => x.classList.toggle('active', x === c));
      draw();
    };
    list.onclick = (e) => {
      const c = e.target.closest('[data-doc]');
      if (!c || c.disabled) return;
      bk.doctorId = c.dataset.doc;
      bk.date = null;
      bk.time = null;
      go(3);
    };
    draw();
  }

  function doctorSummary() {
    const d = Store.doctor(bk.doctorId);
    const h = Store.hospital(bk.hospitalId);
    return `<div class="summary">
      <div class="avatar">${esc(initials(d.name))}</div>
      <div><b>${esc(d.name)}</b><br><span class="muted small">${esc(Store.department(d.departmentId)?.name)} · ${esc(h.name)}</span></div>
      ${bk.date && bk.time && bk.step >= 4 ? `<div class="summary-when"><b>${fmtDate(bk.date, 'short')}</b><br>${fmtTime(bk.time)}</div>` : ''}
    </div>`;
  }

  function stepSlot(body) {
    body.innerHTML = `
      <div class="section-head"><div><button class="btn btn-ghost btn-sm" data-back>← Change doctor</button><h2>Pick a <em class="serif">date & time</em></h2></div></div>
      <div class="panel">${doctorSummary()}<div id="picker"></div></div>
      <div class="wizard-foot"><button class="btn btn-primary btn-lg" id="to-details" disabled data-roll>Continue</button></div>`;
    const btn = body.querySelector('#to-details');
    const picker = UI.slotPicker(body.querySelector('#picker'), {
      doctorId: bk.doctorId, date: bk.date, time: bk.time,
      onChange: (v) => {
        bk.date = v.date;
        bk.time = v.time;
        btn.disabled = !v.time;
      },
    });
    const v = picker.get();
    bk.date = v.date;
    bk.time = v.time;
    btn.disabled = !v.time;
    body.querySelector('[data-back]').onclick = () => go(2);
    btn.onclick = () => go(4);
    App.onExternalChange = () => picker.refresh();
  }

  function stepDetails(body) {
    body.innerHTML = `
      <div class="section-head"><div><button class="btn btn-ghost btn-sm" data-back>← Change time</button><h2>Your <em class="serif">details</em></h2></div></div>
      <div class="panel">${doctorSummary()}</div>
      <form class="panel" id="pt-form" novalidate>
        <div class="form-grid">
          <label class="field"><span>Full name *</span><input class="input" name="name" required maxlength="80" autocomplete="name"></label>
          <label class="field"><span>Mobile number *</span><input class="input" name="phone" type="tel" required maxlength="20" autocomplete="tel" placeholder="Used to find or cancel your booking"></label>
          <label class="field"><span>Age</span><input class="input" name="age" type="number" min="0" max="120"></label>
          <label class="field"><span>Gender</span><select class="input" name="gender"><option value="">Prefer not to say</option><option>Female</option><option>Male</option><option>Other</option></select></label>
          <label class="field span-2"><span>Email</span><input class="input" name="email" type="email" maxlength="100" autocomplete="email"></label>
          <label class="field span-2"><span>Reason for visit</span><textarea class="input" name="reason" rows="3" maxlength="300" placeholder="Briefly describe your symptoms or the purpose of the visit"></textarea></label>
        </div>
        <div class="wizard-foot"><button class="btn btn-primary btn-lg" type="submit" data-roll>Confirm booking</button></div>
      </form>`;
    body.querySelector('[data-back]').onclick = () => go(3);
    body.querySelector('#pt-form').onsubmit = (e) => {
      e.preventDefault();
      const f = formData(e.target);
      try {
        bk.last = Store.createAppointment({
          doctorId: bk.doctorId, date: bk.date, time: bk.time, source: 'online',
          patient: { name: f.name, phone: f.phone, age: f.age, gender: f.gender, email: f.email }, reason: f.reason,
        });
        go(5);
      } catch (err) {
        toast(err.message, 'error');
        if (/slot|passed|available/i.test(err.message)) go(3);
      }
    };
  }

  function stepDone(body) {
    const a = bk.last && Store.appointment(bk.last.id);
    if (!a) return go(1);
    body.innerHTML = `
      <div class="confirm-head"><div class="tick">✓</div><h2>Your appointment is <em class="serif">booked</em></h2>
      <p class="muted">Keep your booking reference. You'll need it with your phone number to view or cancel the booking.</p></div>
      <div class="panel slip-wrap">${UI.slipHTML(a)}</div>
      <div class="wizard-foot center">
        <button class="btn btn-ghost" id="print">Print / save as PDF</button>
        <a class="btn btn-ghost" href="#/my-appointments">View my bookings</a>
        <button class="btn btn-primary" id="again">Book another</button>
      </div>`;
    body.querySelector('#print').onclick = () => window.print();
    body.querySelector('#again').onclick = () => { resetBooking(); go(1); };
  }

  /* ---------------- my appointments ---------------- */
  const lookup = { phone: '', ref: '' };

  function renderMyAppointments(root) {
    root.innerHTML = `<section class="container narrow-top">
      <div class="section-head"><div><h2>My <em class="serif">appointments</em></h2><p class="muted">Enter the mobile number you booked with. Add your booking reference to see just one booking.</p></div></div>
      <form class="panel lookup" id="lk-form">
        <label class="field"><span>Mobile number *</span><input class="input" name="phone" type="tel" required value="${esc(lookup.phone)}"></label>
        <label class="field"><span>Booking reference</span><input class="input" name="ref" placeholder="e.g. RCH-AB12CD" value="${esc(lookup.ref)}"></label>
        <button class="btn btn-primary" type="submit">Find</button>
      </form>
      <div id="lk-results"></div>
    </section>`;
    const results = root.querySelector('#lk-results');
    root.querySelector('#lk-form').onsubmit = (e) => {
      e.preventDefault();
      const f = formData(e.target);
      lookup.phone = f.phone;
      lookup.ref = f.ref;
      drawResults(results);
    };
    if (lookup.phone) drawResults(results);
  }

  function drawResults(el) {
    if (Store.util.normPhone(lookup.phone).length < 7) {
      el.innerHTML = '<div class="empty">Please enter the mobile number you used when booking.</div>';
      return;
    }
    const list = Store.findByPhone(lookup.phone, lookup.ref);
    if (!list.length) {
      el.innerHTML = '<div class="empty">No appointments found for these details.</div>';
      return;
    }
    const t = Store.util.today();
    const upcoming = list.filter((a) => a.date >= t && ['booked', 'checked-in', 'in-consultation'].includes(a.status)).reverse();
    const past = list.filter((a) => !upcoming.includes(a));
    const card = (a) => {
      const h = Store.hospital(a.hospitalId);
      const d = Store.doctor(a.doctorId);
      return `<div class="appt-card">
        <div class="appt-when"><b>${relDate(a.date)}</b><span>${fmtTime(a.time)}</span><small>Token #${a.token}</small></div>
        <div class="appt-info"><b>${esc(d?.name)}</b> · ${esc(Store.department(a.departmentId)?.name)}<br>
          <span class="muted small">${esc(h?.name)} · Ref <b>${esc(a.ref)}</b> · ${esc(a.patient.name)}</span></div>
        <div class="appt-actions">${statusBadge(a.status)}
          <button class="btn btn-ghost btn-sm" data-slip="${a.id}">Slip</button>
          ${a.status === 'booked' ? `<button class="btn btn-danger-ghost btn-sm" data-cancel="${a.id}">Cancel</button>` : ''}
        </div>
      </div>`;
    };
    el.innerHTML = `
      <h3 class="list-title">Upcoming (${upcoming.length})</h3>
      ${upcoming.map(card).join('') || '<div class="empty small">No upcoming appointments.</div>'}
      ${past.length ? `<h3 class="list-title">Past & cancelled (${past.length})</h3>${past.map(card).join('')}` : ''}`;
    el.onclick = (e) => {
      const s = e.target.closest('[data-slip]');
      if (s) return UI.showSlip(Store.appointment(s.dataset.slip));
      const c = e.target.closest('[data-cancel]');
      if (c) {
        confirmDialog({
          title: 'Cancel appointment?',
          message: 'Your time slot will be released for other patients. This cannot be undone.',
          confirmLabel: 'Yes, cancel it',
          danger: true,
          onConfirm: () => {
            Store.cancelByPatient(c.dataset.cancel, lookup.phone);
            toast('Appointment cancelled.', 'success');
            drawResults(el);
          },
        });
      }
    };
  }

  window.Patient = { renderHome, renderBook, renderMyAppointments, renderDoctors, renderHospitals };
})();
