/* Hospital staff portal: login, appointments, walk-in registration, live queue, doctors, administration. */
(function () {
  'use strict';

  const { esc, fmtDate, relDate, fmtTime, fmtStamp, fmtDays, fmtSessions, DAY_SHORT, STATUS, statusBadge, sourceBadge, initials,
    toast, modal, confirmDialog, formData } = UI;
  const U = Store.util;

  const SKEY = 'medibook_session';
  const HKEY = 'medibook_hospital';
  const view = { date: U.today(), doctorId: '', status: '', q: '' };
  let me = null; // logged-in staff member
  let hid = null; // hospital being managed

  function currentUser() {
    const id = sessionStorage.getItem(SKEY);
    return (id && Store.staffById(id)) || null;
  }

  function currentHospitalId(u) {
    if (u.role !== 'admin') return u.hospitalId;
    let h = sessionStorage.getItem(HKEY);
    if (!h || !Store.hospital(h)) {
      h = (Store.hospitals({ includeInactive: true })[0] || {}).id || '';
      sessionStorage.setItem(HKEY, h);
    }
    return h;
  }

  const TABS = [
    ['appointments', 'clipboard', 'Appointments'],
    ['walkin', 'userPlus', 'Register patient'],
    ['queue', 'clock', 'Live queue'],
    ['doctors', 'stethoscope', 'Doctors & schedules'],
    ['admin', 'settings', 'Administration', 'admin'],
  ];

  function render(root, rest) {
    me = currentUser();
    if (!me) return renderLogin(root);
    hid = currentHospitalId(me);
    const tabs = TABS.filter((t) => !t[3] || t[3] === me.role);
    const tab = rest[0] || 'appointments';
    if (!tabs.some((t) => t[0] === tab)) return App.go('/staff/appointments');
    const hosp = Store.hospital(hid);
    const allHosp = Store.hospitals({ includeInactive: true });

    root.innerHTML = `<div class="staff-layout">
      <aside class="sidebar">
        <div class="sb-user"><div class="avatar sm">${esc(initials(me.name))}</div><div><b>${esc(me.name)}</b><small>${me.role === 'admin' ? 'Administrator' : 'Front desk'}</small></div></div>
        ${me.role === 'admin'
          ? `<label class="field sb-hosp"><span>Managing hospital</span><select class="input" id="hosp-switch">${allHosp.map((h) => `<option value="${h.id}" ${h.id === hid ? 'selected' : ''}>${esc(h.name)}${h.active === false ? ' (inactive)' : ''}</option>`).join('')}</select></label>`
          : `<div class="sb-hosp-name">${UI.icon('building')}${esc(hosp?.name)}</div>`}
        <nav class="sb-nav">${tabs.map(([k, i, l]) => `<a href="#/staff/${k}" class="${k === tab ? 'active' : ''}">${UI.icon(i)}${l}</a>`).join('')}</nav>
        <button class="btn btn-ghost btn-sm sb-logout" id="logout">Sign out</button>
      </aside>
      <div class="staff-main" id="staff-main"></div>
    </div>`;

    root.querySelector('#logout').onclick = () => {
      sessionStorage.removeItem(SKEY);
      sessionStorage.removeItem(HKEY);
      toast('Signed out.');
      App.go('/staff');
    };
    const sw = root.querySelector('#hosp-switch');
    if (sw) sw.onchange = () => {
      sessionStorage.setItem(HKEY, sw.value);
      view.doctorId = '';
      App.render();
    };

    const main = root.querySelector('#staff-main');
    if (!hosp && tab !== 'admin') {
      main.innerHTML = '<div class="empty">No hospital set up yet. Add one under Administration.</div>';
      return;
    }
    ({ appointments: tabAppointments, walkin: tabWalkin, queue: tabQueue, doctors: tabDoctors, admin: tabAdmin })[tab](main);
  }

  /* ---------------- login ---------------- */
  function renderLogin(root) {
    const demo = Store.staffList().slice(0, 4);
    root.innerHTML = `<section class="container login-wrap">
      <form class="panel login" id="login-form">
        <h2>Staff <em class="serif">sign in</em></h2>
        <p class="muted">For hospital front-desk staff and administrators.</p>
        <label class="field"><span>Username</span><input class="input" name="username" autocomplete="username" required></label>
        <label class="field"><span>Password</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
        <button class="btn btn-primary btn-block btn-lg" type="submit" data-roll>Sign in</button>
        <div class="demo-creds">
          <p class="small muted">Demo accounts — click to fill:</p>
          ${demo.map((u) => `<button type="button" class="demo-acc" data-u="${esc(u.username)}" data-p="${u.username === 'admin' ? 'admin123' : 'staff123'}">
            <b>${esc(u.username)}</b><span>${u.role === 'admin' ? 'All hospitals (admin)' : esc(Store.hospital(u.hospitalId)?.name || '')}</span></button>`).join('')}
        </div>
      </form>
    </section>`;
    const form = root.querySelector('#login-form');
    form.onclick = (e) => {
      const b = e.target.closest('.demo-acc');
      if (!b) return;
      form.username.value = b.dataset.u;
      form.password.value = b.dataset.p;
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      try {
        const u = Store.login(form.username.value, form.password.value);
        sessionStorage.setItem(SKEY, u.id);
        toast(`Welcome, ${u.name}.`, 'success');
        App.go('/staff/appointments');
      } catch (err) {
        toast(err.message, 'error');
      }
    };
  }

  /* ---------------- appointments tab ---------------- */
  function tabAppointments(main) {
    const docs = Store.doctors(hid, { includeInactive: true });
    if (view.doctorId && !docs.some((d) => d.id === view.doctorId)) view.doctorId = '';
    main.innerHTML = `
      <div class="page-head"><div><h2>Appointments</h2><p class="muted" id="ap-date-label"></p></div>
        <a class="btn btn-primary" href="#/staff/walkin">+ Register patient</a></div>
      <div class="toolbar">
        <div class="date-nav">
          <button class="btn btn-ghost btn-sm" data-shift="-1" aria-label="Previous day">‹</button>
          <input type="date" class="input" id="ap-date" value="${view.date}">
          <button class="btn btn-ghost btn-sm" data-shift="1" aria-label="Next day">›</button>
          <button class="btn btn-ghost btn-sm" id="ap-today">Today</button>
        </div>
        <select class="input" id="ap-doc"><option value="">All doctors</option>${docs.map((d) => `<option value="${d.id}" ${d.id === view.doctorId ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>
        <select class="input" id="ap-status"><option value="">All statuses</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === view.status ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
        <input type="search" class="input grow" id="ap-q" placeholder="Search name, phone or reference…" value="${esc(view.q)}">
      </div>
      <div id="ap-results"></div>`;

    const results = main.querySelector('#ap-results');
    const dateInput = main.querySelector('#ap-date');

    const draw = () => {
      main.querySelector('#ap-date-label').textContent = fmtDate(view.date);
      const all = Store.appointments((a) => a.hospitalId === hid && a.date === view.date);
      const q = view.q.trim().toLowerCase();
      const rows = all
        .filter((a) => (!view.doctorId || a.doctorId === view.doctorId) && (!view.status || a.status === view.status) &&
          (!q || [a.patient.name, a.patient.phone, a.ref].join(' ').toLowerCase().includes(q)))
        .sort((a, b) => a.time.localeCompare(b.time) || (Store.doctor(a.doctorId)?.name || '').localeCompare(Store.doctor(b.doctorId)?.name || ''));
      const n = (f) => all.filter(f).length;
      results.innerHTML = `
        <div class="stats">
          <div class="stat"><b>${n((a) => a.status !== 'cancelled')}</b><span>Total booked</span></div>
          <div class="stat s-amber"><b>${n((a) => a.status === 'checked-in')}</b><span>Waiting</span></div>
          <div class="stat s-purple"><b>${n((a) => a.status === 'in-consultation')}</b><span>With doctor</span></div>
          <div class="stat s-green"><b>${n((a) => a.status === 'completed')}</b><span>Completed</span></div>
          <div class="stat"><b>${n((a) => a.source !== 'online' && a.status !== 'cancelled')}</b><span>Walk-in / phone</span></div>
          <div class="stat s-gray"><b>${n((a) => a.status === 'cancelled' || a.status === 'no-show')}</b><span>Cancelled / no-show</span></div>
        </div>
        ${rows.length ? `<div class="table-wrap"><table class="table">
          <thead><tr><th>Time</th><th>Token</th><th>Patient</th><th>Doctor</th><th>Source</th><th>Status</th><th class="right">Actions</th></tr></thead>
          <tbody>${rows.map(rowHTML).join('')}</tbody></table></div>`
          : `<div class="empty">No appointments match for ${esc(relDate(view.date).toLowerCase())}.</div>`}`;
    };

    const rowHTML = (a) => {
      const d = Store.doctor(a.doctorId);
      const isToday = a.date === U.today();
      let primary = '';
      if (a.status === 'booked' && isToday) primary = `<button class="btn btn-sm btn-primary" data-act="checked-in" data-id="${a.id}">Check in</button>`;
      else if (a.status === 'checked-in') primary = `<button class="btn btn-sm btn-purple" data-act="in-consultation" data-id="${a.id}">Send to doctor</button>`;
      else if (a.status === 'in-consultation') primary = `<button class="btn btn-sm btn-green" data-act="completed" data-id="${a.id}">Complete</button>`;
      return `<tr class="${['cancelled', 'no-show'].includes(a.status) ? 'dim' : ''}">
        <td><b>${fmtTime(a.time)}</b></td>
        <td><span class="token">#${a.token}</span></td>
        <td><b>${esc(a.patient.name)}</b><br><small class="muted">${esc(a.patient.phone)}${a.patient.age ? ` · ${esc(a.patient.age)}y` : ''}${a.patient.gender ? ` · ${esc(a.patient.gender[0])}` : ''} · ${esc(a.ref)}</small></td>
        <td>${esc(d?.name)}<br><small class="muted">${esc(Store.department(a.departmentId)?.name)}</small></td>
        <td>${sourceBadge(a.source)}</td>
        <td>${statusBadge(a.status)}</td>
        <td class="right nowrap">${primary} <button class="btn btn-sm btn-ghost" data-view="${a.id}">Details</button></td>
      </tr>`;
    };

    const setDate = (d) => {
      view.date = d;
      dateInput.value = d;
      draw();
    };
    main.querySelectorAll('[data-shift]').forEach((b) => (b.onclick = () => setDate(U.addDays(view.date, +b.dataset.shift))));
    main.querySelector('#ap-today').onclick = () => setDate(U.today());
    dateInput.onchange = () => dateInput.value && setDate(dateInput.value);
    main.querySelector('#ap-doc').onchange = (e) => { view.doctorId = e.target.value; draw(); };
    main.querySelector('#ap-status').onchange = (e) => { view.status = e.target.value; draw(); };
    main.querySelector('#ap-q').oninput = (e) => { view.q = e.target.value; draw(); };

    results.onclick = (e) => {
      const act = e.target.closest('[data-act]');
      if (act) {
        try {
          Store.setStatus(act.dataset.id, act.dataset.act, me.name);
          draw();
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }
      const v = e.target.closest('[data-view]');
      if (v) detailsModal(v.dataset.view, draw);
    };

    draw();
    App.onExternalChange = draw;
  }

  function detailsModal(id, onDone) {
    const a = Store.appointment(id);
    if (!a) return;
    const d = Store.doctor(a.doctorId);
    const open = ['booked', 'checked-in'].includes(a.status);
    const actions = [{ label: 'Print slip', cls: 'btn-ghost', onClick: () => { UI.showSlip(Store.appointment(id)); return false; } }];
    if (open) actions.push({ label: 'Reschedule', cls: 'btn-secondary', onClick: () => rescheduleModal(id, onDone) });
    if (a.status === 'booked' && a.date <= U.today()) {
      actions.push({ label: 'Mark no-show', cls: 'btn-ghost', onClick: () => { Store.setStatus(id, 'no-show', me.name); onDone(); } });
    }
    if (open) {
      actions.push({
        label: 'Cancel appointment', cls: 'btn-danger',
        onClick: () => confirmDialog({
          title: 'Cancel this appointment?', message: `${a.patient.name} — ${fmtDate(a.date, 'short')} at ${fmtTime(a.time)}. The slot will be freed.`,
          confirmLabel: 'Cancel appointment', danger: true, withReason: true,
          onConfirm: (reason) => { Store.setStatus(id, 'cancelled', me.name, reason); toast('Appointment cancelled.', 'success'); onDone(); },
        }),
      });
    }
    modal({
      title: `Appointment ${a.ref}`,
      wide: true,
      body: `<div class="detail-grid">
          <div><h4>Patient</h4><p><b>${esc(a.patient.name)}</b><br>${esc(a.patient.phone)}${a.patient.email ? `<br>${esc(a.patient.email)}` : ''}<br>
            <span class="muted">${a.patient.age ? `${esc(a.patient.age)} years` : 'Age not given'}${a.patient.gender ? ` · ${esc(a.patient.gender)}` : ''}</span></p>
            ${a.reason ? `<h4>Reason for visit</h4><p>${esc(a.reason)}</p>` : ''}</div>
          <div><h4>Appointment</h4><p><b>${esc(d?.name)}</b> · ${esc(Store.department(a.departmentId)?.name)}<br>
            ${fmtDate(a.date)}<br>${fmtTime(a.time)} · Token <b>#${a.token}</b></p>
            <p>${statusBadge(a.status)} ${sourceBadge(a.source)}</p></div>
        </div>
        <h4>History</h4>
        <ul class="history">${a.history.slice().reverse().map((x) => `<li><span>${fmtStamp(x.at)}</span>${esc(x.action)} <small class="muted">by ${esc(x.by)}</small></li>`).join('')}</ul>`,
      actions,
    });
  }

  function rescheduleModal(id, onDone) {
    const a = Store.appointment(id);
    const docs = Store.doctors(hid);
    let picker;
    modal({
      title: `Reschedule — ${a.patient.name}`,
      wide: true,
      body: `<p class="muted small">Currently: ${esc(Store.doctor(a.doctorId)?.name)}, ${fmtDate(a.date, 'short')} at ${fmtTime(a.time)}</p>
        <label class="field"><span>Doctor</span><select class="input" id="rs-doc">${docs.map((d) => `<option value="${d.id}" ${d.id === a.doctorId ? 'selected' : ''}>${esc(d.name)} — ${esc(Store.department(d.departmentId)?.name)}</option>`).join('')}</select></label>
        <div id="rs-picker"></div>`,
      actions: [
        { label: 'Back', cls: 'btn-ghost' },
        {
          label: 'Save new time', cls: 'btn-primary',
          onClick: () => {
            const v = picker.get();
            if (!v.time) { toast('Choose a time slot first.', 'error'); return false; }
            try {
              Store.reschedule(id, v, me.name);
              toast(`Moved to ${fmtDate(v.date, 'short')} at ${fmtTime(v.time)}.`, 'success');
              onDone();
            } catch (err) {
              toast(err.message, 'error');
              picker.refresh();
              return false;
            }
          },
        },
      ],
      onMount: (el) => {
        picker = UI.slotPicker(el.querySelector('#rs-picker'), { doctorId: a.doctorId, date: a.date, ignoreApptId: a.id });
        el.querySelector('#rs-doc').onchange = (e) => picker.setDoctor(e.target.value);
      },
    });
  }

  /* ---------------- walk-in / phone registration ---------------- */
  function tabWalkin(main) {
    const depts = Store.departments(hid);
    main.innerHTML = `
      <div class="page-head"><div><h2>Register patient & allocate time</h2><p class="muted">For patients who walk in or call the hospital.</p></div></div>
      <form id="wi" class="grid-2" novalidate>
        <div class="panel">
          <h3>Patient</h3>
          <div class="seg" role="radiogroup" aria-label="Booking type">
            <label><input type="radio" name="source" value="walk-in" checked><span>Walk-in</span></label>
            <label><input type="radio" name="source" value="phone"><span>Phone call</span></label>
          </div>
          <div class="form-grid">
            <label class="field"><span>Mobile number *</span><input class="input" name="phone" type="tel" required maxlength="20" placeholder="Returning patients are filled in"></label>
            <label class="field"><span>Full name *</span><input class="input" name="name" required maxlength="80"></label>
            <label class="field"><span>Age</span><input class="input" name="age" type="number" min="0" max="120"></label>
            <label class="field"><span>Gender</span><select class="input" name="gender"><option value="">—</option><option>Female</option><option>Male</option><option>Other</option></select></label>
            <label class="field span-2"><span>Email</span><input class="input" name="email" type="email" maxlength="100"></label>
            <label class="field span-2"><span>Reason for visit</span><textarea class="input" name="reason" rows="2" maxlength="300"></textarea></label>
          </div>
        </div>
        <div class="panel">
          <h3>Doctor & time</h3>
          <div class="form-grid">
            <label class="field"><span>Department</span><select class="input" name="dept" id="wi-dept"><option value="">Any department</option>${depts.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label>
            <label class="field"><span>Doctor</span><select class="input" name="doctor" id="wi-doc"></select></label>
          </div>
          <div class="seg" role="radiogroup" aria-label="Allocation">
            <label><input type="radio" name="mode" value="auto" checked><span>Next free slot</span></label>
            <label><input type="radio" name="mode" value="manual"><span>Choose a slot</span></label>
          </div>
          <div id="wi-alloc"></div>
          <label class="check"><input type="checkbox" name="checkin" checked> Patient is here — check in now (today only)</label>
          <button class="btn btn-primary btn-block btn-lg" type="submit" data-roll>Register & allocate</button>
        </div>
      </form>`;

    const form = main.querySelector('#wi');
    const deptSel = form.querySelector('#wi-dept');
    const docSel = form.querySelector('#wi-doc');
    const alloc = form.querySelector('#wi-alloc');
    let picker = null;

    const fillDoctors = () => {
      const keep = docSel.value;
      const docs = Store.doctors(hid, { departmentId: deptSel.value });
      docSel.innerHTML = `<option value="">Any available doctor</option>${docs.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}`;
      if (docs.some((d) => d.id === keep)) docSel.value = keep;
    };

    const autoPick = () => (docSel.value ? Store.nextAvailable(docSel.value) : Store.earliestAvailable(hid, deptSel.value));

    const drawAlloc = () => {
      const mode = form.mode.value;
      picker = null;
      if (mode === 'manual') {
        if (!docSel.value) {
          alloc.innerHTML = '<div class="empty small">Pick a specific doctor to choose a slot manually.</div>';
          return;
        }
        alloc.innerHTML = '<div id="wi-picker"></div>';
        picker = UI.slotPicker(alloc.querySelector('#wi-picker'), { doctorId: docSel.value });
        return;
      }
      const p = autoPick();
      alloc.innerHTML = p
        ? `<div class="alloc-preview"><div class="token big">#${p.token}</div><div>
            <b>${esc(Store.doctor(p.doctorId).name)}</b> · ${esc(Store.department(Store.doctor(p.doctorId).departmentId)?.name)}<br>
            ${relDate(p.date)}, <b>${fmtTime(p.time)}</b>${p.date !== U.today() ? ' <span class="badge b-amber">No free slot left today</span>' : ''}</div></div>`
        : '<div class="empty small">No free slots in the next 14 days for this selection.</div>';
    };

    deptSel.onchange = () => { fillDoctors(); drawAlloc(); };
    docSel.onchange = drawAlloc;
    form.querySelectorAll('[name=mode]').forEach((r) => (r.onchange = drawAlloc));

    form.phone.onchange = () => {
      const p = Store.lastPatientByPhone(form.phone.value);
      if (p && !form.name.value) {
        form.name.value = p.name;
        form.age.value = p.age || '';
        form.gender.value = p.gender || '';
        form.email.value = p.email || '';
        toast(`Returning patient: ${p.name}`, 'success');
      }
    };

    form.onsubmit = (e) => {
      e.preventDefault();
      const f = formData(form);
      let slot;
      if (f.mode === 'manual') {
        slot = picker && picker.get();
        if (!slot || !slot.time) return toast('Choose a time slot.', 'error');
      } else {
        slot = autoPick();
        if (!slot) return toast('No free slots available for this selection.', 'error');
      }
      try {
        const a = Store.createAppointment({
          doctorId: slot.doctorId, date: slot.date, time: slot.time, source: f.source,
          status: f.checkin ? 'checked-in' : 'booked',
          patient: { name: f.name, phone: f.phone, age: f.age, gender: f.gender, email: f.email }, reason: f.reason,
        }, me.name);
        UI.showSlip(a, `Registered — token #${a.token}`);
        const source = f.source;
        form.reset();
        form.source.value = source;
        fillDoctors();
        drawAlloc();
      } catch (err) {
        toast(err.message, 'error');
        drawAlloc();
      }
    };

    fillDoctors();
    drawAlloc();
  }

  /* ---------------- live queue ---------------- */
  function tabQueue(main) {
    main.innerHTML = `<div class="page-head"><div><h2>Live queue</h2><p class="muted">${fmtDate(U.today())} · updates automatically</p></div></div><div id="q-board" class="queue-board"></div>`;
    const board = main.querySelector('#q-board');
    const draw = () => {
      const t = U.today();
      const docs = Store.doctors(hid).filter((d) => Store.workStatus(d.id, t).ok || Store.appointments((a) => a.doctorId === d.id && a.date === t).length);
      if (!docs.length) {
        board.innerHTML = '<div class="empty">No doctors are working today.</div>';
        return;
      }
      board.innerHTML = docs.map((d) => {
        const list = Store.appointments((a) => a.doctorId === d.id && a.date === t).sort((x, y) => x.time.localeCompare(y.time));
        const current = list.find((a) => a.status === 'in-consultation');
        const waiting = list.filter((a) => a.status === 'checked-in');
        const expected = list.filter((a) => a.status === 'booked');
        const done = list.filter((a) => a.status === 'completed').length;
        const ws = Store.workStatus(d.id, t);
        return `<div class="q-col">
          <div class="q-head"><div class="avatar sm">${esc(initials(d.name))}</div><div><b>${esc(d.name)}</b><small>${esc(Store.department(d.departmentId)?.name)}${ws.ok ? '' : ` · ${esc(ws.reason)}`}</small></div></div>
          <div class="q-now">${current
            ? `<small>Now with doctor</small><div class="q-now-row"><span class="token big">#${current.token}</span><div><b>${esc(current.patient.name)}</b><br><small>${fmtTime(current.time)}</small></div></div>
               <button class="btn btn-sm btn-green" data-complete="${current.id}">Mark complete</button>`
            : '<small>Now with doctor</small><p class="muted">Nobody</p>'}</div>
          <button class="btn btn-primary btn-block" data-next="${d.id}" ${waiting.length || current ? '' : 'disabled'}>Call next ${waiting[0] ? `(#${waiting[0].token})` : ''}</button>
          <h5>Waiting (${waiting.length})</h5>
          <ul class="q-list">${waiting.map((a) => `<li><span class="token">#${a.token}</span>${esc(a.patient.name)}<small>${fmtTime(a.time)}</small></li>`).join('') || '<li class="muted small">No one waiting</li>'}</ul>
          <h5>Not arrived yet (${expected.length})</h5>
          <ul class="q-list">${expected.map((a) => `<li><span class="token">#${a.token}</span>${esc(a.patient.name)}<small>${fmtTime(a.time)}</small><button class="btn btn-xs btn-ghost" data-arrive="${a.id}">Arrived</button></li>`).join('') || '<li class="muted small">—</li>'}</ul>
          <p class="q-foot muted small">✓ ${done} completed today</p>
        </div>`;
      }).join('');
    };
    board.onclick = (e) => {
      const t = e.target;
      try {
        if (t.closest('[data-next]')) {
          const next = Store.callNext(t.closest('[data-next]').dataset.next, me.name);
          toast(next ? `Calling token #${next.token}: ${next.patient.name}` : 'Consultation completed. Nobody else is waiting.', 'success');
        } else if (t.closest('[data-complete]')) {
          Store.setStatus(t.closest('[data-complete]').dataset.complete, 'completed', me.name);
        } else if (t.closest('[data-arrive]')) {
          Store.setStatus(t.closest('[data-arrive]').dataset.arrive, 'checked-in', me.name);
        } else return;
      } catch (err) {
        toast(err.message, 'error');
      }
      draw();
    };
    draw();
    App.onExternalChange = draw;
  }

  /* ---------------- doctors & schedules ---------------- */
  function tabDoctors(main) {
    const draw = () => {
      const depts = Store.departments(hid);
      const docs = Store.doctors(hid, { includeInactive: true });
      main.innerHTML = `
        <div class="page-head"><div><h2>Doctors & schedules</h2><p class="muted">${esc(Store.hospital(hid).name)}</p></div>
          <button class="btn btn-primary" id="add-doc" ${depts.length ? '' : 'disabled'}>+ Add doctor</button></div>
        <div class="panel">
          <h3>Departments</h3>
          <div class="chips">${depts.map((d) => `<span class="chip chip-x">${esc(d.name)} <small>(${docs.filter((x) => x.departmentId === d.id).length})</small><button type="button" data-del-dept="${d.id}" aria-label="Remove ${esc(d.name)}">✕</button></span>`).join('') || '<span class="muted">No departments yet.</span>'}</div>
          <form id="dept-form" class="inline-form"><input class="input" name="name" placeholder="New department name" maxlength="50"><button class="btn btn-secondary" type="submit">Add department</button></form>
        </div>
        ${docs.length ? `<div class="table-wrap"><table class="table">
          <thead><tr><th>Doctor</th><th>Department</th><th>Days</th><th>Hours</th><th>Slot</th><th>Upcoming leave</th><th>Status</th><th class="right">Actions</th></tr></thead>
          <tbody>${docs.map((d) => {
            const lv = Store.leaves(d.id).filter((l) => l.date >= U.today());
            return `<tr class="${d.active === false ? 'dim' : ''}">
              <td><b>${esc(d.name)}</b><br><small class="muted">${esc(d.qualification)}</small></td>
              <td>${esc(Store.department(d.departmentId)?.name)}</td>
              <td>${fmtDays(d.days)}</td>
              <td class="small">${fmtSessions(d.sessions)}</td>
              <td>${d.slotMinutes} min</td>
              <td class="small">${lv.slice(0, 2).map((l) => relDate(l.date)).join(', ') || '—'}${lv.length > 2 ? ` +${lv.length - 2}` : ''}</td>
              <td>${d.active === false ? '<span class="badge b-gray">Inactive</span>' : '<span class="badge b-green">Active</span>'}</td>
              <td class="right nowrap"><button class="btn btn-sm btn-ghost" data-edit="${d.id}">Edit</button> <button class="btn btn-sm btn-ghost" data-leave="${d.id}">Leave</button></td>
            </tr>`;
          }).join('')}</tbody></table></div>` : '<div class="empty">No doctors yet. Add a department, then add doctors.</div>'}`;

      main.querySelector('#add-doc').onclick = () => doctorModal(null, draw);
      main.querySelector('#dept-form').onsubmit = (e) => {
        e.preventDefault();
        try {
          Store.addDepartment(hid, e.target.name.value);
          toast('Department added.', 'success');
          draw();
        } catch (err) { toast(err.message, 'error'); }
      };
      main.onclick = (e) => {
        const ed = e.target.closest('[data-edit]');
        if (ed) return doctorModal(ed.dataset.edit, draw);
        const lv = e.target.closest('[data-leave]');
        if (lv) return leaveModal(lv.dataset.leave, draw);
        const dd = e.target.closest('[data-del-dept]');
        if (dd) {
          try { Store.removeDepartment(dd.dataset.delDept); toast('Department removed.'); draw(); } catch (err) { toast(err.message, 'error'); }
        }
      };
    };
    draw();
  }

  function doctorModal(id, onDone) {
    const d = id ? Store.doctor(id) : { name: '', qualification: '', departmentId: '', days: [1, 2, 3, 4, 5], sessions: [{ start: '09:00', end: '13:00' }], slotMinutes: 15, active: true };
    const depts = Store.departments(hid);
    modal({
      title: id ? `Edit ${d.name}` : 'Add doctor',
      wide: true,
      body: `<form id="doc-form" class="form-grid" novalidate>
        <label class="field"><span>Full name *</span><input class="input" name="name" value="${esc(d.name)}" placeholder="Dr. …" maxlength="80"></label>
        <label class="field"><span>Qualification</span><input class="input" name="qualification" value="${esc(d.qualification)}" maxlength="100"></label>
        <label class="field"><span>Department *</span><select class="input" name="departmentId">${depts.map((x) => `<option value="${x.id}" ${x.id === d.departmentId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Slot length</span><select class="input" name="slotMinutes">${[10, 15, 20, 30, 45, 60].map((m) => `<option value="${m}" ${m === d.slotMinutes ? 'selected' : ''}>${m} minutes</option>`).join('')}</select></label>
        <div class="field span-2"><span>Working days *</span><div class="day-picks">${[1, 2, 3, 4, 5, 6, 0].map((n) => `<label><input type="checkbox" name="days" value="${n}" ${d.days.includes(n) ? 'checked' : ''}><span>${DAY_SHORT[n]}</span></label>`).join('')}</div></div>
        <label class="field span-2"><span>Working hours * <small class="muted">(24-hour, separate sessions with commas)</small></span><input class="input" name="sessions" value="${esc(UI.sessionsToText(d.sessions))}" placeholder="09:00-13:00, 16:00-19:00"></label>
        <label class="check span-2"><input type="checkbox" name="active" ${d.active !== false ? 'checked' : ''}> Accepting appointments</label>
        ${id ? '<p class="small muted span-2">Changing hours does not move existing bookings. Check the appointments list for affected patients.</p>' : ''}
      </form>`,
      actions: [
        { label: 'Cancel', cls: 'btn-ghost' },
        {
          label: id ? 'Save changes' : 'Add doctor', cls: 'btn-primary',
          onClick: (el) => {
            const f = el.querySelector('#doc-form');
            try {
              Store.saveDoctor({
                id, hospitalId: hid, name: f.name.value, qualification: f.qualification.value, departmentId: f.departmentId.value,
                slotMinutes: f.slotMinutes.value, days: [...f.querySelectorAll('[name=days]:checked')].map((c) => +c.value),
                sessions: UI.parseSessions(f.sessions.value), active: f.active.checked,
              });
              toast(id ? 'Doctor updated.' : 'Doctor added.', 'success');
              onDone();
            } catch (err) {
              toast(err.message, 'error');
              return false;
            }
          },
        },
      ],
    });
  }

  function leaveModal(doctorId, onDone) {
    const d = Store.doctor(doctorId);
    const listHTML = () => {
      const lv = Store.leaves(doctorId).filter((l) => l.date >= U.today());
      return lv.length
        ? `<ul class="leave-list">${lv.map((l) => `<li><b>${fmtDate(l.date, 'short')}</b> ${esc(l.reason)}<button class="btn btn-xs btn-ghost" data-rm="${l.id}">Remove</button></li>`).join('')}</ul>`
        : '<p class="muted small">No upcoming leave.</p>';
    };
    modal({
      title: `Leave — ${d.name}`,
      body: `<form id="lv-form" class="inline-form">
          <input class="input" type="date" name="date" min="${U.today()}" required>
          <input class="input grow" name="reason" placeholder="Reason (optional)" maxlength="80">
          <button class="btn btn-secondary" type="submit">Add</button>
        </form>
        <p class="small muted">Patients cannot book on leave days. Existing bookings on that day are not cancelled automatically.</p>
        <div id="lv-list">${listHTML()}</div>`,
      actions: [{ label: 'Done', cls: 'btn-primary', onClick: () => onDone() }],
      onMount: (el) => {
        const refresh = () => (el.querySelector('#lv-list').innerHTML = listHTML());
        el.querySelector('#lv-form').onsubmit = (e) => {
          e.preventDefault();
          try {
            const affected = Store.addLeave(doctorId, e.target.date.value, e.target.reason.value);
            toast(affected ? `Leave added. ${affected} existing appointment(s) that day need rescheduling.` : 'Leave added.', affected ? 'error' : 'success');
            e.target.reset();
            refresh();
          } catch (err) { toast(err.message, 'error'); }
        };
        el.querySelector('#lv-list').onclick = (e) => {
          const b = e.target.closest('[data-rm]');
          if (!b) return;
          Store.removeLeave(b.dataset.rm);
          refresh();
        };
        el.querySelector('[data-close]').addEventListener('click', onDone);
      },
    });
  }

  /* ---------------- administration (admin only) ---------------- */
  function tabAdmin(main) {
    const draw = () => {
      const hs = Store.hospitals({ includeInactive: true });
      const staff = Store.staffList();
      main.innerHTML = `
        <div class="page-head"><div><h2>Administration</h2><p class="muted">Hospitals, staff accounts and data backup</p></div></div>
        <div class="panel">
          <div class="panel-head"><h3>Hospitals</h3><button class="btn btn-primary btn-sm" data-add-hosp>+ Add hospital</button></div>
          <div class="table-wrap"><table class="table"><thead><tr><th>Code</th><th>Name</th><th>City</th><th>Phone</th><th>Doctors</th><th>Status</th><th></th></tr></thead>
          <tbody>${hs.map((h) => `<tr class="${h.active === false ? 'dim' : ''}"><td><span class="token">${esc(h.code)}</span></td><td><b>${esc(h.name)}</b><br><small class="muted">${esc(h.address)}</small></td><td>${esc(h.city)}</td><td>${esc(h.phone)}</td>
            <td>${Store.doctors(h.id).length}</td><td>${h.active === false ? '<span class="badge b-gray">Inactive</span>' : '<span class="badge b-green">Active</span>'}</td>
            <td class="right"><button class="btn btn-sm btn-ghost" data-edit-hosp="${h.id}">Edit</button></td></tr>`).join('')}</tbody></table></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>Staff accounts</h3><button class="btn btn-primary btn-sm" data-add-staff>+ Add staff</button></div>
          <div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Hospital</th><th></th></tr></thead>
          <tbody>${staff.map((u) => `<tr><td>${esc(u.name)}</td><td><code>${esc(u.username)}</code></td><td>${u.role === 'admin' ? 'Administrator' : 'Front desk'}</td>
            <td>${u.role === 'admin' ? 'All' : esc(Store.hospital(u.hospitalId)?.name || '—')}</td>
            <td class="right">${u.id === me.id ? '<small class="muted">You</small>' : `<button class="btn btn-sm btn-danger-ghost" data-rm-staff="${u.id}">Remove</button>`}</td></tr>`).join('')}</tbody></table></div>
        </div>
        <div class="panel">
          <h3>Data & backup</h3>
          <p class="muted small">All data lives in this browser's local storage. Export a backup to move it to another computer or browser.</p>
          <div class="btn-row">
            <button class="btn btn-secondary" data-export>Export backup (.json)</button>
            <label class="btn btn-secondary">Import backup<input type="file" accept="application/json,.json" hidden data-import></label>
            <button class="btn btn-danger-ghost" data-reset>Reset to demo data</button>
          </div>
        </div>`;
    };

    main.onclick = (e) => {
      const t = e.target;
      if (t.closest('[data-add-hosp]')) return hospitalModal(null, () => { draw(); App.render(); });
      if (t.closest('[data-edit-hosp]')) return hospitalModal(t.closest('[data-edit-hosp]').dataset.editHosp, () => App.render());
      if (t.closest('[data-add-staff]')) return staffModal(draw);
      const rm = t.closest('[data-rm-staff]');
      if (rm) {
        const u = Store.staffById(rm.dataset.rmStaff);
        return confirmDialog({
          title: 'Remove staff account?', message: `${u.name} (${u.username}) will no longer be able to sign in.`, confirmLabel: 'Remove', danger: true,
          onConfirm: () => { Store.removeStaff(u.id, me.id); toast('Account removed.'); draw(); },
        });
      }
      if (t.closest('[data-export]')) {
        const blob = new Blob([Store.exportData()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `medibook-backup-${U.today()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        return;
      }
      if (t.closest('[data-reset]')) {
        return confirmDialog({
          title: 'Reset all data?', message: 'This replaces every hospital, doctor, appointment and staff account in this browser with fresh demo data. Export a backup first if you need it.',
          confirmLabel: 'Reset everything', danger: true,
          onConfirm: () => { Store.reset(); sessionStorage.clear(); toast('Demo data restored. Please sign in again.'); App.go('/staff'); },
        });
      }
    };
    main.onchange = (e) => {
      const inp = e.target.closest('[data-import]');
      if (!inp || !inp.files[0]) return;
      inp.files[0].text().then((txt) => {
        try {
          Store.importData(txt);
          toast('Backup imported.', 'success');
          if (!Store.staffById(me.id)) { sessionStorage.clear(); App.go('/staff'); } else App.render();
        } catch (err) {
          toast(err instanceof SyntaxError ? 'That file is not valid JSON.' : err.message, 'error');
        }
      });
    };
    draw();
  }

  function hospitalModal(id, onDone) {
    const h = id ? Store.hospital(id) : { name: '', code: '', city: '', address: '', phone: '', active: true };
    modal({
      title: id ? `Edit ${h.name}` : 'Add hospital',
      body: `<form id="h-form" class="form-grid" novalidate>
        <label class="field span-2"><span>Hospital name *</span><input class="input" name="name" value="${esc(h.name)}" maxlength="80"></label>
        <label class="field"><span>Short code * <small class="muted">(used in references)</small></span><input class="input" name="code" value="${esc(h.code)}" maxlength="5" style="text-transform:uppercase"></label>
        <label class="field"><span>City</span><input class="input" name="city" value="${esc(h.city)}" maxlength="50"></label>
        <label class="field span-2"><span>Address</span><input class="input" name="address" value="${esc(h.address)}" maxlength="120"></label>
        <label class="field"><span>Phone</span><input class="input" name="phone" value="${esc(h.phone)}" maxlength="30"></label>
        <label class="check"><input type="checkbox" name="active" ${h.active !== false ? 'checked' : ''}> Accepting bookings</label>
      </form>`,
      actions: [
        { label: 'Cancel', cls: 'btn-ghost' },
        {
          label: 'Save', cls: 'btn-primary',
          onClick: (el) => {
            const f = el.querySelector('#h-form');
            try {
              const saved = Store.saveHospital({ ...formData(f), id, active: f.active.checked });
              if (!id) sessionStorage.setItem(HKEY, saved.id);
              toast(id ? 'Hospital updated.' : 'Hospital added with a General Medicine department. Add doctors next.', 'success');
              onDone();
            } catch (err) {
              toast(err.message, 'error');
              return false;
            }
          },
        },
      ],
    });
  }

  function staffModal(onDone) {
    const hs = Store.hospitals({ includeInactive: true });
    modal({
      title: 'Add staff account',
      body: `<form id="s-form" class="form-grid" novalidate>
        <label class="field span-2"><span>Full name *</span><input class="input" name="name" maxlength="60"></label>
        <label class="field"><span>Username *</span><input class="input" name="username" maxlength="30" autocomplete="off"></label>
        <label class="field"><span>Password * <small class="muted">(min 6)</small></span><input class="input" name="password" type="password" autocomplete="new-password"></label>
        <label class="field"><span>Role</span><select class="input" name="role"><option value="staff">Front desk</option><option value="admin">Administrator</option></select></label>
        <label class="field"><span>Hospital</span><select class="input" name="hospitalId">${hs.map((h) => `<option value="${h.id}" ${h.id === hid ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}</select></label>
      </form>`,
      actions: [
        { label: 'Cancel', cls: 'btn-ghost' },
        {
          label: 'Create account', cls: 'btn-primary',
          onClick: (el) => {
            try {
              Store.saveStaff(formData(el.querySelector('#s-form')));
              toast('Staff account created.', 'success');
              onDone();
            } catch (err) {
              toast(err.message, 'error');
              return false;
            }
          },
        },
      ],
    });
  }

  window.Staff = { render, isLoggedIn: () => !!currentUser(), user: currentUser };
})();
