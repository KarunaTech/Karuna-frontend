/* Hash router + navigation. */
(function () {
  'use strict';

  const routes = {
    '': Patient.renderHome,
    book: Patient.renderBook,
    'my-appointments': Patient.renderMyAppointments,
    doctors: Patient.renderDoctors,
    hospitals: Patient.renderHospitals,
    staff: Staff.render,
  };

  function renderNav(route) {
    const u = Staff.user();
    const link = (href, label, active) => `<a href="#${href}" class="${active ? 'active' : ''}">${label}</a>`;
    // Signed-in staff only see the staff portal; patient links return after sign-out.
    document.querySelector('.brand').setAttribute('href', u ? '#/staff' : '#/');
    document.getElementById('nav').innerHTML = u
      ? link('/staff', `Staff portal · ${UI.esc(u.name)}`, true)
      : [
        link('/doctors', 'Find doctors', route === 'doctors'),
        link('/hospitals', 'Hospitals', route === 'hospitals'),
        link('/book', 'Book appointment', route === 'book'),
        link('/my-appointments', 'My appointments', route === 'my-appointments'),
        link('/staff', 'Staff login', route === 'staff'),
      ].join('');
  }

  function render() {
    const [route, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
    // Patient pages are not available while a staff member is signed in.
    if (route !== 'staff' && Staff.user()) return App.go('/staff/appointments');
    const view = routes[route] || routes[''];
    App.onExternalChange = null; // views opt in to live refresh
    renderNav(route);
    const app = document.getElementById('app');
    view(app, rest);
    Motion.apply(app);
  }

  window.App = {
    render,
    onExternalChange: null,
    go(path) {
      if (location.hash === `#${path}`) render();
      else location.hash = path;
    },
  };

  window.addEventListener('hashchange', () => {
    document.getElementById('modal-root').innerHTML = ''; // dialogs belong to the page we left
    render();
    window.scrollTo(0, 0);
  });

  // Another tab changed the data (e.g. a patient booked while staff dashboard is open).
  Store.subscribe(() => App.onExternalChange && App.onExternalChange());
  // Slots "pass" as the clock moves; refresh live views every minute.
  setInterval(() => App.onExternalChange && App.onExternalChange(), 60 * 1000);

  document.getElementById('year').textContent = new Date().getFullYear();
  render();
})();
