# MediBook — Hospital Appointment Booking (front-end only)

A multi-hospital appointment system built with plain HTML, CSS and JavaScript.
No database, no server code, no build step. All data is saved in the browser's `localStorage`.

## Run it

Either open `index.html` directly in a browser, or serve the folder (recommended):

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173.

## Features

**Patients** (no login)
- Book in 4 steps: hospital → department/doctor → date & time slot → details
- Find a doctor: search from the home page by name, speciality, symptom (e.g. "skin", "heart doctor in riverside"), hospital or city, with location, speciality and availability filters. The home page previews the top 3 matches; **Find doctors** (`#/doctors`, also in the top menu) lists every doctor with the same search, sorting by soonest or name, and one-click booking
- **Hospitals** page (`#/hospitals`, in the top menu): search partner hospitals by name, city, address or treatment (e.g. "children", "heart"), filter by location and department, sort by name, soonest free slot or number of doctors, then book or see that hospital's doctors
- Home page "Next available appointment" card: swipe through up to 7 doctors' next free slots (mouse drag, touch, trackpad, arrow keys or dots) and book any of them in one click
- Or start from a health concern (e.g. "Cold, cough or fever", "Child not feeling well"): only hospitals with the matching department are shown, and that department is pre-selected
- Get a booking reference and token number, with a printable slip
- "My appointments": find bookings by mobile number (and optional reference), cancel upcoming ones

**Front-desk staff** (one account per hospital, sees only that hospital)
- Appointments list by day: filter by doctor, status and search; check in, send to doctor, complete, no-show, cancel, reschedule
- Register walk-in or phone patients: auto-allocate the next free slot (any doctor or a chosen one) or pick a slot by hand; returning patients are filled in from their phone number
- Live queue per doctor: now serving, waiting, not arrived yet, plus "Call next"
- Doctors & schedules: departments, working days, sessions (e.g. `09:00-13:00, 16:00-19:00`), slot length, leave days

**Administrator**
- Switch between all hospitals
- Add/edit hospitals and create or remove staff accounts
- Export/import a JSON backup, or reset to demo data

## Demo accounts

| Username     | Password  | Access                       |
|--------------|-----------|------------------------------|
| `admin`      | `admin123`| All hospitals + administration |
| `rch.staff`  | `staff123`| Riverside City Hospital      |
| `gvm.staff`  | `staff123`| Green Valley Medical Center  |
| `sch.staff`  | `staff123`| Sunrise Community Hospital   |

## Theme & font

Inspired by bridgement.com and adapted for healthcare:

- **Colours:** deep navy (`#00006e`, `#010844`) for trust, clinical cyan (`#00c3f0`) for accents, warm cream
  (`#faf7f2`) for caring sections. Main buttons are calm blue (`#3458d8`). Raspberry (`#d20c54`) is used only
  for cancel/delete actions and the emergency notice, so red never appears on everyday actions.
- **Type:** a clean sans-serif for text, with italic serif accent words in headings
  (e.g. "See the right doctor, *without the wait*").
- **Motion:** smooth ease-out transitions, a heartbeat line that draws across the hero, scroll-in reveals, count-up
  numbers, floating info cards and rolling button labels. All motion is switched off for people who choose
  "reduce motion" on their device.

The original fonts, **Suisse Intl** and **Domaine Display**, are paid fonts and are not bundled. If they are
installed on the computer they are used automatically. Otherwise the free look-alikes **Inter** and
**DM Serif Display** load from Google Fonts. Colours are CSS variables at the top of `css/styles.css`.

## Important limitation

Because there is no backend, **data lives only in the browser where it was entered**.
Tabs in the same browser stay in sync (and two tabs cannot double-book a slot), but a patient
booking on their phone will not appear at the hospital's computer. Use Export/Import to move data,
or connect `js/store.js` to a real API/database for production. Staff passwords are stored in plain
text, so treat this as a demo/prototype only.

## Project structure

```
index.html        page shell
css/styles.css    all styles (responsive, print-friendly slip)
js/store.js       data layer: seed data, localStorage, slot & booking rules
js/ui.js          shared helpers: modals, toasts, slot picker, slip, icons
js/motion.js      scroll reveals, count-up numbers, rolling button labels
js/art.js         illustrations for the health-concern cards
js/patient.js     home, booking wizard, my appointments
js/staff.js       staff login, appointments, walk-in, queue, doctors, admin
js/app.js         hash router
```
