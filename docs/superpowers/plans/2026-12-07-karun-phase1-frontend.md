# Karun Phase 1 Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Karun demo into the full Karun Phase 1 frontend (all seven roles) that runs today on an in-browser mock backend and talks to the future Spring Boot API through typed DTOs.

**Architecture:** Pages call typed module APIs (`api.booking.createHold(...)`) built on one endpoint registry. A transport either sends HTTP to `/api/v1` or routes the same request to mock handlers that keep state in localStorage and enforce every backend rule. TanStack Query caches server state in screens; the existing design system (`globals.css`) and shared components stay.

**Tech Stack:** Next.js 16 (pages router), React 19, TypeScript 5, TanStack Query 5, Vitest 3, `nepali-date-converter` (BS dates), playwright-core with the installed Chrome for smoke tests.

**Spec:** `docs/superpowers/specs/2026-12-07-karun-frontend-design.md` — the DTO catalogue (§4), rules (§3) and screens (§5) there are binding; this plan does not repeat them.

## Global Constraints

- Work on branch `feat/karun-phase1`; commit after each task.
- Brand text is `Karun` and comes only from `BRAND` in `src/lib/brand.ts` (created in Task 1); identifiers, storage keys (`karun_*`) and docs use "Karun" — never "MediBook" or "MedBook" (except when quoting the source docx); keep every class in `src/styles/globals.css`; new screens reuse existing classes (`panel`, `table`, `btn`, `badge`, `field`, `stats`, `staff-layout`, `sidebar`) before adding CSS.
- Money is integer paisa end to end; only `formatNpr()` turns it into text.
- Instants are UTC ISO strings; only `formatNpt*()` / `formatBs*()` turn them into text; Nepal offset is +05:45.
- All visible text in new or changed screens goes through `t(key)` from `src/i18n`.
- Pages never import `src/mock/*`; they use `src/api` only.
- Every API error is an `ApiError` with `status` and `code` from spec §3 (`SLOT_TAKEN`, `HOLD_EXPIRED`, `DOCTOR_DOUBLE_BOOKED`, `TENANT_FORBIDDEN`, `PRESCRIPTION_REQUIRED`, `DEVICE_NOT_REGISTERED`, `DEVICE_BLOCKED`, `VALIDATION`, `NOT_FOUND`, `UNAUTHENTICATED`, `FORBIDDEN`).
- Mock data for this browser: seed on first run, `version` key `karun_db_v1`; "Reset demo data" in platform admin reseeds.
- `npm run typecheck`, `npm test` and `npm run build` pass at the end of every task.

## Review Focus

1. **A hold expires while the patient is on the payment screen** → confirm fails with `HOLD_EXPIRED`, the UI says so and returns to slot choice; the slot is free for others. Test in Task 6 (`confirm after 5 min returns HOLD_EXPIRED and frees slot`).
2. **Same doctor, two hospitals, overlapping sessions** → second booking refused with `DOCTOR_DOUBLE_BOOKED`, and the overlapping slot shows as not free. Test in Task 6.
3. **Receptionist on a desk that does not serve the department** → appointment not listed and check-in refused (`FORBIDDEN`). Test in Task 5 (`desk visibility`) and Task 6 (`check-in from non-serving desk`).
4. **Dates around BS month/year boundaries and the 05:45 offset** (e.g. 2026-12-07T18:20Z is 2026-12-08 00:05 NPT) → day lists and "today" use Nepal date, not browser date. Test in Task 1.
5. **Approved profile edited by the head** → name/NMC/qualification/photo change moves it back to `PENDING` and it disappears from patient search; fee change does not. Test in Task 5.

---

### Task 1: Tooling, formatters and i18n

**Files:**
- Modify: `package.json` (scripts `test`, `test:watch`, `smoke`; deps `@tanstack/react-query`, `nepali-date-converter`; dev deps `vitest`, `playwright-core`), `src/lib/format.ts` (keep only helpers still used; move date/money to new files)
- Create: `src/lib/brand.ts` (`export const BRAND = 'Karun'`; replace every "MediBook" in the existing code, page title and storage keys with it / `karun_*`), `vitest.config.ts`, `src/lib/money.ts`, `src/lib/time.ts`, `src/i18n/index.ts`, `src/i18n/en.ts`
- Test: `src/lib/money.test.ts`, `src/lib/time.test.ts`, `src/i18n/i18n.test.ts`

**Interfaces:**
- Produces: `formatNpr(paisa: number): string` (`150000` → `"NPR 1,500.00"`), `toPaisa(rupees: string | number): number` (rounds to whole paisa, throws on NaN); `NPT_OFFSET_MIN = 345`; `nptDate(instant: string): string` (Nepal `YYYY-MM-DD`), `nptTime(instant: string): string` (`"h:mm AM"`), `nptToday(now?: Date): string`, `instantFromNpt(date: string, hhmm: string): string`, `formatBs(date: string): string` (`"2083 Mangsir 22"`), `formatDateBoth(date: string): string` (`"2083 Mangsir 22 (7 Dec 2026)"`); `t(key: MessageKey, vars?: Record<string, string | number>): string`, `type MessageKey = keyof typeof en`.

- [ ] **Step 1: Write failing tests**
  - `money.test.ts`: `formatNpr(150000) === 'NPR 1,500.00'`; `formatNpr(5) === 'NPR 0.05'`; `toPaisa('12.345') === 1235`; `toPaisa('abc')` throws.
  - `time.test.ts`: `nptDate('2026-12-07T18:20:00Z') === '2026-12-08'`; `nptTime('2026-12-07T18:20:00Z') === '12:05 AM'`; `instantFromNpt('2026-12-08','09:00') === '2026-12-08T03:15:00.000Z'`; `formatBs('2026-12-07') === '2083 Mangsir 22'`; `formatBs('2027-04-14')` is day 1 of Baisakh 2084 (assert starts with `'2084 Baisakh 1'`).
  - `i18n.test.ts`: `t('common.save') === 'Save'`; `t('booking.holdExpiresIn', { min: 4 })` contains `'4'`.
- [ ] **Step 2:** `npm test` → FAIL (modules missing).
- [ ] **Step 3:** Implement. `time.ts` does offset math on UTC values (never the browser timezone); `formatBs` wraps `nepali-date-converter` (if its output differs from the BS assertions above, check against a published 2083 calendar and fix the test only if the package is right). `en.ts` is a flat `as const` object grouped by prefix (`common.`, `nav.`, `booking.`, …); later tasks add keys.
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `chore: add vitest, NPR/NPT/BS formatters and i18n`.

### Task 2: DTOs, endpoint registry and API contract doc

**Files:**
- Create: `src/dto/common.ts`, `src/dto/auth.ts`, `src/dto/hospital.ts`, `src/dto/doctor.ts`, `src/dto/booking.ts`, `src/dto/billing.ts`, `src/dto/clinical.ts`, `src/dto/pharmacy.ts`, `src/dto/admin.ts`, `src/dto/index.ts`, `src/api/endpoints.ts`, `scripts/api-doc.mjs`, `docs/api-contract.md` (generated)
- Test: `src/api/endpoints.test.ts`

**Interfaces:**
- Produces: every DTO and union named in spec §4, exported from `src/dto`; `type Role` union of the seven roles. `interface EndpointDef { id: string; method: 'GET'|'POST'|'PUT'|'PATCH'|'DELETE'; path: string /* '/hospitals/{hospitalId}/departments' */; request?: string /* DTO name */; response: string; roles: Role[] | 'PUBLIC'; summary: string }`; `ENDPOINTS: Record<string, EndpointDef>` keyed by id like `'booking.createHold'`. Ids are `<module>.<operation>` and are the names used by `api.<module>.<operation>` in Task 3. Script `npm run api-doc` writes `docs/api-contract.md` grouped by module: method, path, roles, request DTO, response DTO, and the DTO field tables (read from `src/dto/*.ts` with the TypeScript compiler API).

- [ ] **Step 1: Write failing tests** — `endpoints.test.ts`: (a) every `request`/`response` name (stripping `PageResponse<…>` and `[]`) is an exported interface in `src/dto` (parse files with the TS compiler API); (b) no two endpoints share `method + path`; (c) every path starts with `/` and placeholders match `{camelCase}`; (d) every id matches `/^[a-z]+\.[a-zA-Z]+$/`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Write DTOs exactly per spec §4 and the registry covering every operation the screens in spec §5 need (list them while writing; Tasks 4–9 may add endpoints, keeping these tests green). Write `scripts/api-doc.mjs`, run it, commit the output.
- [ ] **Step 4:** `npm test && npm run typecheck && npm run api-doc` → PASS, `docs/api-contract.md` lists every endpoint.
- [ ] **Step 5:** Commit `feat: add DTOs, endpoint registry and API contract`.

### Task 3: API client with HTTP and mock transports

**Files:**
- Create: `src/api/errors.ts`, `src/api/transport.ts`, `src/api/http.ts`, `src/api/client.ts`, `src/api/index.ts`, `src/mock/router.ts`
- Test: `src/api/http.test.ts`, `src/api/client.test.ts`

**Interfaces:**
- Consumes: `ENDPOINTS`, DTOs (Task 2).
- Produces: `class ApiError extends Error { status: number; code: string; fieldErrors?: Record<string,string> }`; `interface ApiRequest { endpoint: EndpointDef; params: Record<string,string>; query?: Record<string,unknown>; body?: unknown }`; `type Transport = (req: ApiRequest) => Promise<unknown>`; `httpTransport(baseUrl: string, getToken: () => string | null, getDeviceId: () => string): Transport` (sends `Authorization: Bearer`, `X-Device-Id`, maps non-2xx JSON `ApiErrorDto` to `ApiError`); `mockTransport: Transport` (looks up `handlers[endpoint.id]`, fails with `ApiError(501,'NOT_IMPLEMENTED')` if missing, simulates 150 ms latency, deep-clones results); `api` object with one typed function per endpoint, e.g. `api.booking.createHold(body: CreateHoldRequest): Promise<SlotHoldDto>`, path params passed as a first object argument when the path has placeholders (`api.hospital.listDepartments({ hospitalId })`); transport chosen by `process.env.NEXT_PUBLIC_API_MODE` (`'mock'` default). `registerHandlers(map: Partial<Record<string, Handler>>)` with `type Handler = (ctx: MockCtx, req: ApiRequest) => unknown`.

- [ ] **Step 1: Write failing tests** — `http.test.ts` (stub `fetch`): builds `/api/v1/hospitals/h1/departments`; sends both headers; a 409 `{code:'SLOT_TAKEN'}` rejects with `ApiError` `status 409 code 'SLOT_TAKEN'`; query object becomes `?page=0&size=20`. `client.test.ts`: with a registered fake handler, `api.hospital.getHospital({hospitalId:'h1'})` resolves its value; mutating the result does not change the next call's result; unregistered id rejects `NOT_IMPLEMENTED`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement. Build `api` from `ENDPOINTS` with a typed map (`ApiMap` declared alongside the registry so each function gets its DTO types; keep it in `src/api/client.ts`).
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: add typed API client with http and mock transports`.

### Task 4: Mock database, seed, auth and devices

**Files:**
- Create: `src/mock/db.ts`, `src/mock/seed.ts`, `src/mock/ctx.ts`, `src/mock/audit.ts`, `src/mock/handlers/auth.ts`, `src/mock/handlers/devices.ts`, `src/mock/index.ts` (registers all handler files)
- Test: `src/mock/db.test.ts`, `src/mock/handlers/auth.test.ts`

**Interfaces:**
- Produces: `interface MockDb` (one array per entity in spec §4 plus `users` with password, `sessions`, `holds`, `otps`); `loadDb(): MockDb`, `saveDb(db)`, `resetDb()`, `withDb<T>(fn: (db) => T): T` (re-read, run, save — keeps two tabs consistent); `MockCtx { db: MockDb; session: SessionDto | null; now: () => Date; deviceId: string }` and guards `requireRole(ctx, ...roles)`, `requireHospital(ctx, hospitalId)` (throws `TENANT_FORBIDDEN`), `audit(ctx, action, entity, entityId, patientId?)`; `getDeviceId()` (random id kept in localStorage `karun_device_id`); handlers `auth.staffLogin`, `auth.patientRequestOtp`, `auth.patientVerifyOtp` (mock OTP is always `123456`), `auth.me`, `auth.logout`, `devices.list`, `devices.register`, `devices.block`, `devices.requestChange`, `devices.reviewChange`.
- Seed (Nepal): 3 hospitals (Kathmandu, Lalitpur, Pokhara), 3–4 departments each with a head, 2 desks per hospital with overlapping department links, receptionists on 1–2 desks, ≥12 approved doctors (one doctor assigned at two hospitals), 1 pending + 1 rejected profile, 1 pharmacist per hospital, 25 medicines with batches (some `prescriptionRequired`, one batch already expired), a lab test price list per hospital (`labTests: {hospitalId,name,pricePaisa}[]`), 6 patients with past visits, settings `cancelBeforeHours 4`, `refundPercent 80`. Demo accounts (password `demo123`): `platform`, `<code>.admin`, `<code>.head.<dept>`, `<code>.desk1`, `<code>.pharma`, `dr.<surname>`; this browser's device is registered for all seeded staff at first seed.

- [ ] **Step 1: Write failing tests** — `db.test.ts`: seed has an approved doctor with assignments in two hospitals; every department has `headUserId` of a user with `DEPT_HEAD` membership in that hospital; `withDb` sees writes made by a previous `withDb`. `auth.test.ts`: correct password + registered device → `SessionDto` with memberships; wrong password → `UNAUTHENTICATED`; unregistered device → `DEVICE_NOT_REGISTERED` and an audit row `LOGIN_REFUSED`; blocked device → `DEVICE_BLOCKED`; patient OTP `123456` logs in from any device; approving a change request retires the old device and registers the new one.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: add mock database, Nepal seed, auth and device lock`.

### Task 5: Hospital setup, department heads and doctor profiles (mock)

**Files:**
- Create: `src/mock/handlers/hospital.ts`, `src/mock/handlers/doctor.ts`, `src/mock/schedule.ts`
- Test: `src/mock/handlers/hospital.test.ts`, `src/mock/handlers/doctor.test.ts`

**Interfaces:**
- Consumes: Task 4 ctx/guards.
- Produces handlers: platform `hospital.create` (creates hospital + `HOSPITAL_ADMIN` user), `hospital.list`, `hospital.get`, `hospital.updateSettings`; admin `hospital.createDepartment`, `hospital.appointHead`, `hospital.createDesk`, `hospital.createStaff`, `hospital.assignDesks`; head `hospital.setDeskDepartments` (head may add/remove only their own departments on a desk); `doctor.createProfile`, `doctor.findByNmc`, `doctor.linkExisting`, `doctor.updateProfile`, `doctor.submit`, `doctor.review` (platform), `doctor.upsertAssignment`, `doctor.addLeave`, `doctor.removeLeave`, `doctor.listForDepartment`, `doctor.pendingQueue`. Helper `visibleDepartmentIds(db, userId, hospitalId): string[]` (union of department links of the user's desks) and `sessionsOn(assignment, nptDate): {start: string; end: string; slotMinutes?: number; tokenLimit?: number}[]` in `schedule.ts`.

- [ ] **Step 1: Write failing tests**
  - Admin cannot create a doctor or edit desk links (`FORBIDDEN`); head of Cardiology cannot link a desk to Pediatrics (`FORBIDDEN`); admin of hospital A reading hospital B departments → `TENANT_FORBIDDEN`.
  - `desk visibility`: receptionist on desks {D1: Cardio+ENT} and {D2: Peds} sees exactly those three departments.
  - Profile flow: create → `DRAFT`; submit → `PENDING`; reject requires note (`VALIDATION` without); reject → resubmit → `PENDING`; approve → `APPROVED`.
  - Re-approval: changing `nmcNumber` on an approved profile → `PENDING`; changing `feePaisa` on its assignment leaves `APPROVED`.
  - `linkExisting` with an approved NMC number creates an assignment, not a second profile; linking a non-approved profile → `VALIDATION`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: mock hospital setup, department heads and doctor approval`.

### Task 6: Search, availability, holds, booking, payments and notifications (mock)

**Files:**
- Create: `src/mock/handlers/booking.ts`, `src/mock/handlers/billing.ts`, `src/mock/notify.ts`
- Test: `src/mock/handlers/booking.test.ts`, `src/mock/handlers/billing.test.ts`

**Interfaces:**
- Consumes: Task 5 `sessionsOn`, `visibleDepartmentIds`.
- Produces handlers: `booking.searchDoctors` (approved only; filters text/hospital/department/city/date; sorted by next free; ignores tier), `booking.availability({assignmentId, date})` over the next 14 Nepal days, `booking.createHold`, `booking.releaseHold`, `booking.confirm` (creates appointment + invoice with consultation line + payment; `CASH` only allowed for staff and leaves invoice `UNPAID` until `billing.recordPayment`), `booking.reschedule`, `booking.cancel` (refund = `refundPercent` of paid if cancelled ≥ `cancelBeforeHours` before start, else 0), `booking.myAppointments` (patient), `booking.deskAppointments({hospitalId, date, deskId?})` (receptionist: only visible departments), `booking.departmentAppointments` (head), `booking.checkIn`, `booking.setStatus`, `booking.callNext`; `billing.getInvoice`, `billing.recordPayment`, `billing.refund`, `billing.listInvoices`. `queueNotification(db, channel, to, template, vars)` used on confirm, reschedule, cancel (both SMS and WhatsApp).

- [ ] **Step 1: Write failing tests** (use an injectable `ctx.now`)
  - Hold then second hold on same slot → `SLOT_TAKEN`; `confirm after 5 min returns HOLD_EXPIRED and frees slot` (availability shows `FREE` again).
  - Doctor at two hospitals: booking 10:00 at A, then hold for overlapping 10:00 at B → `DOCTOR_DOUBLE_BOOKED`; availability at B shows that slot `BOOKED`.
  - `TOKEN` mode: tokens 1..`tokenLimit`, next hold gets the next number, full session → `SLOT_TAKEN`.
  - Pending/suspended doctor not in search and `createHold` → `NOT_FOUND`.
  - Cancel 5 h before with paid 50000 → refund 40000; 3 h before → no refund; invoice status updates.
  - `check-in from non-serving desk` → `FORBIDDEN`; from any serving desk → `CHECKED_IN`.
  - Confirm queues 2 notifications (`SMS`, `WHATSAPP`) with status `QUEUED`.
  - Billing: invoice total = sum of lines; refund larger than paid → `VALIDATION`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: mock booking with holds, payments, refunds and notifications`.

### Task 7: Clinical records and consent (mock)

**Files:**
- Create: `src/mock/handlers/clinical.ts`
- Test: `src/mock/handlers/clinical.test.ts`

**Interfaces:**
- Produces handlers: `clinical.startVisit({appointmentId})` (sets appointment `IN_CONSULTATION`), `clinical.getVisit`, `clinical.recordVitals`, `clinical.saveNote` (always appends a version), `clinical.noteVersions`, `clinical.addDiagnosis`, `clinical.savePrescription` (also creates a `MedicineOrderDto` `PENDING` for the hospital pharmacy), `clinical.orderLabs` (adds `LAB` invoice lines at the hospital's lab price list in seed), `clinical.resultLab`, `clinical.closeVisit` (appointment `COMPLETED`), `clinical.patientHistory({patientId})`, `clinical.myRecords` (patient), `clinical.grantConsent`, `clinical.revokeConsent`, `clinical.listConsents`.

- [ ] **Step 1: Write failing tests** — saving a note twice yields versions 1 and 2 and `noteVersions` returns both unchanged; only the visit's doctor may write (`FORBIDDEN` otherwise); history at hospital B excludes hospital A visits until the patient grants consent to B, then includes them, and excludes them again after revoke; every `patientHistory` call writes an audit row with `patientId`; prescription save creates a pending medicine order.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: mock clinical records, versioned notes and consent`.

### Task 8: Pharmacy, reports and audit (mock)

**Files:**
- Create: `src/mock/handlers/pharmacy.ts`, `src/mock/handlers/admin.ts`
- Test: `src/mock/handlers/pharmacy.test.ts`, `src/mock/handlers/admin.test.ts`

**Interfaces:**
- Produces handlers: `pharmacy.listMedicines`, `pharmacy.saveMedicine`, `pharmacy.listBatches`, `pharmacy.receiveBatch`, `pharmacy.adjustStock`, `pharmacy.movements`, `pharmacy.orders` (pending queue), `pharmacy.dispense({orderId})` and `pharmacy.dispenseOverCounter({patientId?, lines})`; `admin.auditLog` (platform: all; hospital admin: own hospital), `admin.notifications`, `admin.report(ReportQuery)`, `admin.resetDemo` (platform).
- Dispense takes stock first-expiry-first, skipping expired batches, writes one `DISPENSE` movement per batch used, adds `MEDICINE` lines to the patient's open invoice (or a new one), marks order `DISPENSED`.

- [ ] **Step 1: Write failing tests** — over-the-counter sale of a `prescriptionRequired` medicine → `PRESCRIPTION_REQUIRED`; dispensing 15 from batches (10 expiring sooner, 20 later, 5 expired) leaves 0/15/5 and two movements; insufficient stock → `VALIDATION` with nothing changed; report counts appointments per department and sums revenue per method in paisa for the date range only; hospital admin's audit log contains no rows of another hospital.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: mock pharmacy, reports and audit`.

### Task 9: App shell — session, role routing, query provider, logins

**Files:**
- Create: `src/lib/session.tsx` (replaces `session.ts`), `src/lib/query.ts`, `src/components/PortalLayout.tsx`, `src/components/RequireRole.tsx`, `src/components/ErrorText.tsx`, `src/pages/login.tsx` (staff), `src/pages/patient/login.tsx`, `scripts/smoke.mjs`
- Modify: `src/pages/_app.tsx`, `src/components/Layout.tsx` (brand `Karun`, nav by role, BS date in footer), `src/components/SlotPicker.tsx` (takes `AvailabilityDto[]`), `src/components/Slip.tsx` (takes `AppointmentDto` + lookups), `src/lib/format.ts`
- Delete: `src/lib/store.ts`, `src/lib/state.ts`, `src/lib/search.ts`, `src/lib/hooks.ts`, `src/lib/types.ts`, `src/components/staff/*`, `src/pages/staff/*` (replaced in later tasks; until then patient pages import nothing from them)

**Interfaces:**
- Produces: `SessionProvider`, `useSession(): { session: SessionDto | null; membership: StaffMembershipDto | null; roles: Role[]; hospitalId: string | null; login(req): Promise<void>; loginPatient(phone, otp): Promise<void>; logout(): void; switchHospital(id: string): void }` (token in sessionStorage for staff, localStorage for patients); `<RequireRole roles={Role[]}>` (redirects to the right login); `<PortalLayout title nav={{href,label,icon}[]}>` (the existing `staff-layout` + `sidebar` markup); `ROLE_HOME: Record<Role,string>` (`/platform`, `/hospital`, `/department`, `/reception`, `/doctor`, `/pharmacy`, `/patient`); `errorMessage(e: unknown): string` mapping each `ApiError.code` to a `t('errors.<code>')` text. `npm run smoke` builds nothing; it drives `http://localhost:3000` (or `SMOKE_URL`) with playwright-core `channel: 'chrome'` and fails on any page error.
- After login a staff user with several roles gets a role picker; a staff user lands on `ROLE_HOME[firstRole]`.

- [ ] **Step 1:** Write `scripts/smoke.mjs` with the first scenario: staff login as `ktm.desk1` → lands on `/reception`; login from a fresh browser context whose device is unregistered shows `t('errors.DEVICE_NOT_REGISTERED')`; patient login with OTP `123456` lands on `/patient`.
- [ ] **Step 2:** `npm run dev` in background, `npm run smoke` → FAIL.
- [ ] **Step 3:** Implement. Unregistered device in the mock: the smoke test clears `karun_device_id` in a new context; the seed registered only the first browser's id.
- [ ] **Step 4:** `npm run typecheck && npm test && npm run build && npm run smoke` → PASS.
- [ ] **Step 5:** Commit `feat: session, role routing and logins`.

### Task 10: Patient website

**Files:**
- Modify: `src/pages/index.tsx`, `src/pages/doctors.tsx`, `src/pages/hospitals.tsx`, `src/pages/book.tsx`, `src/components/patient/*`
- Create: `src/pages/doctors/[id].tsx`, `src/pages/hospitals/[id].tsx`, `src/pages/patient/index.tsx` (my appointments), `src/pages/patient/records.tsx`, `src/pages/patient/consents.tsx`, `src/components/patient/HoldCountdown.tsx`, `src/components/patient/PaymentStep.tsx`
- Delete: `src/pages/my-appointments.tsx` (redirect `/my-appointments` → `/patient` in `next.config.mjs`)

**Interfaces:**
- Consumes: `api.booking.*`, `api.billing.getInvoice`, `api.clinical.myRecords|grantConsent|revokeConsent|listConsents`, `useSession`.
- Booking flow: hospital → department → doctor (approved only) → date/slot or token → patient login if not logged in (state kept) → `createHold` → details + payment method (`ESEWA|KHALTI|FONEPAY`; cash not offered online) with `HoldCountdown` (5:00 from `expiresAt`) → `confirm` → slip with ref, token, BS + AD date, NPT time, fee. Expiry or `HOLD_EXPIRED` → message and back to slot step. Fees shown via `formatNpr`.
- My appointments: upcoming/past; reschedule (slot picker for same assignment); cancel shows refund preview from hospital settings before confirming.

- [ ] **Step 1:** Add smoke scenarios: search "heart" shows only approved doctors; full booking with eSewa lands on slip with `NPR`; cancel shows refund preview; records page shows a seeded past visit; let a hold expire by mocking time (`window.__karunNow` hook read by `ctx.now` in mock mode) and see the expiry message.
- [ ] **Step 2:** `npm run smoke` → FAIL.
- [ ] **Step 3:** Implement, keeping the existing home layout (hero, carousel, finder, concerns, how-it-works).
- [ ] **Step 4:** typecheck, test, build, smoke → PASS; check home, booking and slip screenshots at 1360 px and 390 px.
- [ ] **Step 5:** Commit `feat: patient website on the Karun API`.

### Task 11: Platform admin and hospital admin portals

**Files:**
- Create: `src/pages/platform/index.tsx` (hospitals), `src/pages/platform/doctors.tsx` (approval queue), `src/pages/platform/devices.tsx`, `src/pages/platform/audit.tsx`, `src/pages/platform/notifications.tsx`, `src/pages/hospital/index.tsx` (departments & heads), `src/pages/hospital/desks.tsx`, `src/pages/hospital/staff.tsx`, `src/pages/hospital/settings.tsx`, `src/pages/hospital/reports.tsx`, `src/pages/hospital/devices.tsx`, `src/components/admin/*` (dialogs)

**Interfaces:**
- Consumes: `api.hospital.*`, `api.doctor.pendingQueue|review`, `api.devices.*`, `api.admin.*`.
- Approval queue shows NMC number, qualifications, photo, hospital and department; Reject requires a note. Hospital admin's desk screen edits desk name and receptionists only — department links are read-only there with "set by department head".

- [ ] **Step 1:** Smoke scenarios: platform approves the seeded pending profile and it appears in patient search; platform blocks a device and that staff login then fails; hospital admin appoints a new head and that user's login lands on `/department`; settings change of `refundPercent` changes the patient cancel preview.
- [ ] **Step 2:** `npm run smoke` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** typecheck, test, build, smoke → PASS.
- [ ] **Step 5:** Commit `feat: platform admin and hospital admin portals`.

### Task 12: Department head and reception portals

**Files:**
- Create: `src/pages/department/index.tsx` (doctors), `src/pages/department/desks.tsx`, `src/pages/department/appointments.tsx`, `src/pages/reception/index.tsx` (today), `src/pages/reception/book.tsx` (walk-in/phone), `src/pages/reception/queue.tsx`, `src/pages/reception/billing.tsx`, `src/components/department/*`, `src/components/reception/*`
- Modify: `src/components/SlotPicker.tsx` if needed for staff booking

**Interfaces:**
- Consumes: `api.doctor.*`, `api.hospital.setDeskDepartments`, `api.booking.deskAppointments|departmentAppointments|checkIn|setStatus|callNext|confirm`, `api.billing.*`.
- Head with several departments gets a department switcher. Doctor dialog: "Find by NMC number" first (link if approved), else new profile; schedule editor per weekday with sessions, slot minutes or token limit; status badge and review note shown; Submit button for `DRAFT`/`REJECTED`.
- Reception: desk picker (desks of the user), list filtered to visible departments, check-in, walk-in booking with cash (records payment) or online methods, print slip/invoice, live queue per doctor.

- [ ] **Step 1:** Smoke scenarios: head creates a doctor, submits, platform approves, doctor appears to patients; head unlinks ENT from desk 1 and the desk-1 receptionist no longer sees ENT appointments; receptionist books a walk-in with cash and the invoice shows `PAID`; check-in then call next moves the patient to "with doctor".
- [ ] **Step 2:** `npm run smoke` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** typecheck, test, build, smoke → PASS.
- [ ] **Step 5:** Commit `feat: department head and reception portals`.

### Task 13: Doctor and pharmacy portals

**Files:**
- Create: `src/pages/doctor/index.tsx` (schedule across hospitals), `src/pages/doctor/visit/[appointmentId].tsx`, `src/pages/doctor/patients/[patientId].tsx`, `src/pages/pharmacy/index.tsx` (dispense queue), `src/pages/pharmacy/medicines.tsx`, `src/pages/pharmacy/stock.tsx`, `src/components/clinical/*`, `src/components/pharmacy/*`

**Interfaces:**
- Consumes: `api.booking.*` (doctor's list), `api.clinical.*`, `api.pharmacy.*`.
- Visit workspace: vitals form, note editor with version list (read-only previous versions), diagnosis, prescription builder (medicine search from the hospital list, `Rx` badge on prescription-only items), lab orders, close visit. History page shows other hospitals' visits only with consent, otherwise a "No consent" notice.

- [ ] **Step 1:** Smoke scenarios: doctor starts a checked-in visit, saves a note twice (two versions listed), prescribes, closes; pharmacist sees the order, dispenses, stock drops and invoice gains medicine lines; pharmacist over-the-counter sale of an Rx medicine shows `t('errors.PRESCRIPTION_REQUIRED')`.
- [ ] **Step 2:** `npm run smoke` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** typecheck, test, build, smoke → PASS.
- [ ] **Step 5:** Commit `feat: doctor workspace and pharmacy portal`.

### Task 14: Backend handover

**Files:**
- Create: `docs/backend-handover.md`, `.env.example`
- Modify: `docs/api-contract.md` (regenerate)

- [ ] **Step 1:** Run `npm run api-doc`; confirm every endpoint id used under `src/pages` and `src/components` exists in the registry (grep `api\.\w+\.\w+` against `ENDPOINTS`) and every registry endpoint has a mock handler (add this check to `endpoints.test.ts`).
- [ ] **Step 2:** Write `docs/backend-handover.md`: how to switch to `NEXT_PUBLIC_API_MODE=http`, auth header and `X-Device-Id`, error format and codes (spec §3), paisa/UTC conventions, the rule list mapped to the mock handler that implements each (so the Java team can read the reference logic), and the Phase 1 open decisions we assumed.
- [ ] **Step 3:** `npm test && npm run typecheck && npm run build && npm run smoke` → PASS.
- [ ] **Step 4:** Commit `docs: API contract and backend handover`.
