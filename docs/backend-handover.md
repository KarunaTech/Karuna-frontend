# Karuna Phase 1 - Backend handover (Java / Spring Boot)

Audience: the backend team. The frontend runs today against an in-browser mock backend. The mock is the
executable reference for the rules below: each rule names the mock handler file and function to read.
Implement the HTTP contract 1:1 and the frontend switches over with two env vars.

| File | What it is |
|---|---|
| `docs/api-contract.md` | Generated list of every endpoint (method, path, positions, request/response DTO, DTO field tables). Source: `src/api/endpoints.ts`. Regenerate with `npm run api-doc`. |
| `src/dto/*.ts` | The DTOs, with field comments. Each interface maps to one Java class/record. |
| `src/mock/handlers/*.ts` | Reference logic, one file per module. Handler keys are endpoint ids (`booking.confirm`). |
| `src/mock/ctx.ts` | Shared guards: `defineHandler` (position check from the registry), `requirePositionIn`, `requireHospital`, `refuse`. |

Every mock handler is one "load, check, mutate, save" step: if it throws, nothing is saved. The exception is
`refuse(...)` in `src/mock/ctx.ts`, which keeps the writes made so far (an audit row, a pruned hold) and then fails.
Treat each endpoint as one transaction, and commit audit rows even when the call is refused (section 6).

Paths below are relative to `src/mock/` unless they start with `src/`.

## 1. Switching the frontend to the real backend

Build-time variables (`NEXT_PUBLIC_*` is inlined into the bundle: rebuild after changing). See `.env.example`.

| Variable | Value | Effect |
|---|---|---|
| `NEXT_PUBLIC_API_MODE` | `mock` (default) or `http` | `http` sends every call with `fetch` to the backend. |
| `NEXT_PUBLIC_API_URL` | e.g. `https://api.karuna.example` (default `http://localhost:8080`) | Base URL **without** `/api/v1`. Requests go to `{NEXT_PUBLIC_API_URL}/api/v1{path}`. |
| `GITHUB_PAGES` | `true` only in the GitHub Pages workflow | Static export (`output: 'export'`) under the repo path (`PAGES_BASE_PATH`, default `/Karuna-frontend`), trailing slashes on. Pages addresses with an id are answered by the 404 page, which opens the right page. Workflow: `.github/workflows/pages.yml`. |

Code: `src/api/client.ts` (transport choice), `src/api/http.ts` (URL, headers, error mapping).

- All paths in `api-contract.md` are relative to `/api/v1`. Path params are URL-encoded.
- GET/DELETE `request` DTOs are sent as query string (arrays as repeated keys; undefined/null skipped). POST/PUT/PATCH send a JSON body.
- The browser is on another origin: enable **CORS** for the frontend origin; methods GET/POST/PUT/PATCH/DELETE; headers `Authorization`, `Content-Type`, `X-Device-Id`.
- Every endpoint returns JSON; commands with nothing to return send `OkDto {"ok":true}`.
- `admin.resetDemo` (`POST /admin/reset-demo`) is mock-only; the backend may answer 404. The "Reset demo data" button shows only in mock mode.

## 2. Request conventions

| Header | When | Meaning |
|---|---|---|
| `Authorization: Bearer <token>` | every call after login | `SessionDto.token` from `auth.staffLogin` / `auth.patientVerifyOtp`. Missing, invalid or ended -> `401 UNAUTHENTICATED`. |
| `X-Device-Id: <id>` | **every** call, including public ones | Stable per-browser id (frontend `karun_device_id`). The same value is sent as `StaffLoginRequest.deviceId`. |
| `Accept` / `Content-Type: application/json` | always / with a body | |

Paging: endpoints returning `PageResponse<T> {items,page,size,total}` take `page` (zero-based, default 0) and `size` (default 20, max 100). Reference: `paging.ts`.

### Device binding (staff only, rule 13)

Patients log in from any device. Staff (everyone but PATIENT, the platform admin included) are bound to registered devices.

- Device records are per hospital: `DeviceDto {id, hospitalId, label, status ACTIVE|BLOCKED|RETIRED, userIds, users[]}`. One browser id may be registered at several hospitals, so key by `(hospitalId, id)`.
- **Login** (`handlers/auth.ts` `staffLogin`, `checkDevice`): needs an ACTIVE record for that device id that lists the user in `userIds` and, for hospital staff, an active membership at that record's hospital. The platform admin needs the listing but no membership. `SessionDto.activeHospitalId` = that record's hospital (none for the platform admin).
- **Refusal** (`checkDevice`): any BLOCKED record for the id at any hospital -> `403 DEVICE_BLOCKED`, otherwise `403 DEVICE_NOT_REGISTERED`. The refusal is audited as `LOGIN_REFUSED` (userId, deviceId, hospital = user's first membership) and that audit row must survive the failed request. Wrong username/password -> `401 UNAUTHENTICATED`; deactivated user or no active membership -> `403 FORBIDDEN`.
- **Sessions are bound to the login device** (`ctx.ts` `makeCtx`): a staff token sent with a different `X-Device-Id`, or after the device was blocked/retired, the user was removed from it, or the user lost all active memberships, behaves as `401 UNAUTHENTICATED`.
- `devices.register` (PLATFORM_ADMIN; `handlers/devices.ts` `register`): every `userIds` entry must be staff of that hospital (or a platform admin; caveat: the mock's membership test counts deactivated memberships, see section 8); an id blocked anywhere -> `403 DEVICE_BLOCKED`; already ACTIVE at that hospital -> `422 VALIDATION`; a RETIRED record is re-activated.
- `devices.block` (PLATFORM_ADMIN; `block`): blocks the id at **every** hospital where it exists and ends all sessions on it. `devices.unblock` (`unblock`): BLOCKED records go back to ACTIVE (RETIRED stay RETIRED).
- `devices.setUsers` (PLATFORM_ADMIN + CLIENT_ADMIN; `setUsers`): replaces `userIds` of an existing device that is ACTIVE at the path hospital (else 404 / `403 FORBIDDEN`). A client admin may list only members of their hospital (same caveat: deactivated memberships still count); platform admins already on the device are kept; removed users lose their sessions on it. It never registers a new machine.
- `devices.requestChange` (CLIENT_ADMIN, on behalf of a staff `userId` who may have lost their device; `requestChange`): creates a PENDING request. A user who is not staff of the hospital -> `422 VALIDATION` (`fieldErrors.userId`); a user not listed on `oldDeviceId` there -> `404 NOT_FOUND`.
- `devices.reviewChange` (PLATFORM_ADMIN; `reviewChange`): APPROVE removes only that user from the old device (RETIRED when nobody is left), ends that user's sessions on it, and registers or activates the new device for them (new id blocked -> `403 DEVICE_BLOCKED`). REJECT only sets the status. Already reviewed -> `422 VALIDATION`.
- Lists: `devices.list` / `devices.listChangeRequests` (per hospital; PA or own-hospital CA); `devices.listAll` / `devices.listAllChangeRequests` (PA, all hospitals).

## 3. Error envelope and codes

Every non-2xx response is JSON `ApiErrorDto`:

```json
{ "status": 409, "code": "SLOT_TAKEN", "message": "This slot is no longer free", "fieldErrors": { "start": "..." } }
```

`fieldErrors` only for `VALIDATION`, keyed by request field (list items as `lines[0].qty`). The frontend branches on `code` only.

| Code | HTTP | Raised when (reference) |
|---|---|---|
| `UNAUTHENTICATED` | 401 | No/ended session; wrong password or OTP (`handlers/auth.ts`, `ctx.ts` `requireSession`). |
| `FORBIDDEN` | 403 | Signed in but position, desk, department or ownership does not allow it (`ctx.ts` `requirePositionIn`, `enforceEndpointPositions`, many handlers). |
| `TENANT_FORBIDDEN` | 403 | Staff reaches another hospital's data (`ctx.ts` `requireHospital`; rule 1). |
| `DEVICE_NOT_REGISTERED` | 403 | Staff login from an unregistered device. |
| `DEVICE_BLOCKED` | 403 | Login, register or change approval with a blocked device. |
| `NOT_FOUND` | 404 | Unknown id, or an entity hidden from the caller (non-approved doctor, patient not known at the hospital). |
| `SLOT_TAKEN` | 409 | Slot or token already booked or held (`handlers/booking.ts` `createHold`). |
| `HOLD_EXPIRED` | 409 | Confirm or reschedule with an expired hold (`booking.ts` `expireOrKeep`). |
| `DOCTOR_DOUBLE_BOOKED` | 409 | Same doctor busy at an overlapping time at any hospital (`booking.ts` `busyElsewhere`). |
| `VALIDATION` | 422 | Bad input or illegal state transition (`ctx.ts` `invalid`). |
| `PRESCRIPTION_REQUIRED` | 422 | Dispensing a `prescriptionRequired` medicine without a covering prescription line (`handlers/pharmacy.ts` `dispenseOverCounter`). |

`INTERNAL`, `NETWORK` and `NOT_IMPLEMENTED` are frontend-side codes (non-JSON error, fetch failure, missing mock handler). The backend never sends them; the shared `ErrorCode` union lists `NOT_IMPLEMENTED` only for the mock.

## 4. Data conventions

| Kind | Rule |
|---|---|
| Money | Integer **paisa** (`MoneyPaisa`), never floats or rupees. Percentages use `floor` (`booking.ts` `previewOf`). Formatting is frontend-only. |
| Instants | UTC ISO-8601 with `Z`, e.g. `2026-12-07T04:15:00.000Z` (`IsoInstant`): appointment `start`/`end`, `expiresAt`, `createdAt`, `at`. |
| Nepal dates | `YYYY-MM-DD` (AD) in Nepal time, **UTC+05:45**, no DST (`IsoDate`): availability dates, leave days, report ranges, batch `expiry`, desk day query. Instant -> NPT date: `nptDate()` in `src/lib/time.ts`. |
| Wall-clock times | `HH:mm` Nepal local in `WeeklyScheduleDto`; expand to instants with +05:45 (`schedule.ts` `sessionsOn`). |
| Bikram Sambat | **Frontend only.** The backend never receives or returns BS dates. |
| Ids | Opaque strings. |
| Clock | The mock reads time through `ctx.now()`; use an injectable `Clock` in Java so hold and cancellation rules are testable. |

## 5. Positions and tenancy

Positions: `PLATFORM_ADMIN`, `CLIENT_ADMIN`, `DEPT_HEAD`, `RECEPTIONIST`, `DOCTOR`, `PHARMACIST`, `PATIENT`.

- **Global vs per hospital.** `PLATFORM_ADMIN` is global (`UserDto.globalPositions`, no membership). Other staff positions live in per-hospital memberships `StaffMembershipDto {hospitalId, positions, deskIds, headOfDepartmentIds, doctorProfileId?}`; one user may have memberships at several hospitals with different positions. PATIENT is a separate account kind, global across hospitals (`PatientDto.id` = user id).
- **`active` is per membership.** `StaffDto.active` is per hospital: deactivating at hospital A does not affect B. A session lists only active memberships; a staff user with no active membership cannot sign in (platform admin unaffected). Refs: `handlers/hospital.ts` `updateStaff`, `ctx.ts` `membershipsOf`, `hasWorkplace`. `UpdateStaffRequest.name` is global.
- **DEPT_HEAD only comes from `hospital.appointHead`** (`handlers/hospital.ts` `appointHead`): the new head gets `DEPT_HEAD` and the department id in `headOfDepartmentIds`; the previous head loses both unless they head another department. The mock rejects `DEPT_HEAD` in `createStaff` and `updateStaff` positions (`403 FORBIDDEN`); `updateStaff` only lets it stay on someone who already holds it (`checkPositions`). The backend must do the same.
- **Endpoint position check** (`ctx.ts` `enforceEndpointPositions`): the registry `positions` list is an allow-list. A global position matches anywhere; otherwise the caller needs that position at the path hospital. A staff user with no membership at the path hospital gets `TENANT_FORBIDDEN`, otherwise `FORBIDDEN`. Handlers then apply finer rules (own desk, own department, own patient).
- **R8 entity-derived tenancy.** Endpoints addressed by an entity id have no hospital in the path: `appointments/{id}`, `invoices/{id}`, `stock-batches/{id}`, `medicine-orders/{id}`, `doctor-leaves/{id}`, `visits/{id}`, `lab-orders/{id}`, `departments/{id}/...`, `assignments/{id}/...`. Load the entity, take its `hospitalId`, check it against the caller's memberships (mock: `requirePositionIn(ctx, entity.hospitalId, ...)`). Endpoints that create, list or search hospital data nest under `/hospitals/{hospitalId}/...` (patients, patient history, leave creation, device change requests, invoice lists, pharmacy lists and receive, audit, reports). Mismatch -> `403 TENANT_FORBIDDEN`. `SessionDto.activeHospitalId` is **not** an authorization input (only the default hospital on audit rows); scope comes from path/entity against memberships.
- **Powers.** `devices.register`, `block`, `unblock`, `reviewChange` are PLATFORM_ADMIN only. `hospital.setDeskDepartments` is DEPT_HEAD only and only for departments they head (links to other departments stay; trying to change them -> `403 FORBIDDEN`). CLIENT_ADMIN creates desks with no department links.
- **Doctors.** Profiles are global (`DoctorProfileDto`); logins are per-hospital memberships carrying `doctorProfileId`. A doctor login is created only via `hospital.createStaff` with position `DOCTOR` + `doctorProfileId` (`CreateDoctorProfileRequest` has no credentials).

## 6. Rules and their reference implementation

Rule numbers are spec section 3.

| # | Rule | Reference logic | What to implement |
|---|---|---|---|
| 1 | Tenant isolation | `ctx.ts` `requireHospital`, `requirePositionIn`, `enforceEndpointPositions` | Section 5. PLATFORM_ADMIN passes tenant checks. |
| 2 | One patient, cross-hospital reads need consent, except for the patient's own doctor | `handlers/clinical.ts` `patientHistory`, `isTreatingDoctor`, `grantConsent`, `revokeConsent`, `myRecords` | Consent = `(patientId, grantedToHospitalId, active)`. Granting again returns the active one; only the owner may revoke (`403 FORBIDDEN` otherwise). A **treating doctor** (a non-cancelled appointment with the patient, at any hospital) reads the full record without consent; see "Consent-scoped history" below. |
| 3 | 5-minute hold, `SLOT_TAKEN`, `HOLD_EXPIRED` | `handlers/booking.ts` `createHold`, `liveHolds`, `isLive`, `expireOrKeep`, `confirm`, `reschedule`, `requireHoldAccess` | Hold lifetime = `hospital.settings.slotHoldMinutes` (fixed 5). A hold blocks others while `expiresAt > now`. A slot with a live non-cancelled appointment or a live hold -> `409 SLOT_TAKEN`. Confirming or rescheduling with an expired hold deletes it, **commits the deletion**, then `409 HOLD_EXPIRED`. Confirm deletes the hold. Hold/confirm/release: the hold's patient, or a desk serving the department. |
| 4 | No double booking of a doctor across hospitals | `booking.ts` `busyElsewhere` (from `createHold`, `reschedule`) | Compare with the same `doctorProfileId` on other assignments at any hospital: non-cancelled appointments and live holds with overlapping `[start,end)` -> `409 DOCTOR_DOUBLE_BOOKED`. Needs a cross-hospital lock or constraint, since each hospital's data is otherwise separate. |
| 5 | `SLOT` vs `TOKEN` | `booking.ts` `rawSlots`, `slotsOn`, `nextFree`, `checkWindow`; `schedule.ts` `sessionsOn` | SLOT: fixed `slotMinutes` slots; state `PAST` once `start <= now`. TOKEN: `tokenLimit` numbered tokens per session (`SlotDto.tokenNo`); a token session stays issuable until the session **end** (so walk-in tokens work while it runs). Availability window: today to +14 days (NPT); leave days return no slots. |
| 6 | Cancel/refund from hospital settings | `booking.ts` `previewOf`, `cancelPreview`, `cancel`; `handlers/billing.ts` `applyRefund`, `refundable`; `handlers/hospital.ts` `updateSettings` | Refundable when hours until `start` >= `cancelBeforeHours` and the computed refund is > 0 (`refundable = eligible && refundPaisa > 0`); refund = `floor(min(paidPaisa, consultationTotal) * refundPercent / 100)` where `consultationTotal` is the sum of the invoice's `CONSULTATION` lines, so medicine lines added later are never refunded (`cancelPreview` returns the same figure); the refund is spread over the invoice's SUCCESS payments (largest remainder first); the returned `RefundDto.amountPaisa` is the sum. Only a BOOKED, not-yet-started appointment can be cancelled (`422 VALIDATION`). New hospital defaults 4 h / 80 %. Cancelling an appointment whose invoice has `paidPaisa = 0` sets it `VOID` (see the invoice target row in this section). Patient is notified. |
| 7 | Paisa and UTC | all DTOs | Section 4. |
| 8 | Notes are versioned | `handlers/clinical.ts` `saveNote`, `noteVersions` | Every save inserts `version = max + 1`; `noteVersions` newest first; `getVisit` returns the latest. |
| 9 | `PRESCRIPTION_REQUIRED` | `handlers/pharmacy.ts` `dispenseOverCounter` | For each line whose medicine has `prescriptionRequired`, the medicine must be on the given `prescriptionId` (same hospital, and same patient if `patientId` is sent), else `422 PRESCRIPTION_REQUIRED`. Orders created from a doctor's prescription (`pharmacy.dispense`) are pre-covered. |
| 10 | Audit every write and sensitive read | `audit.ts` `audit`, called from all handlers | Row `{id, at, userId, hospitalId?, action, entity, entityId, patientId?, deviceId}`, same transaction as the change. Audited reads: `patients.search` (`SEARCH`), `patients.get` (`READ`), `clinical.patientHistory` and `clinical.myRecords` (`READ PatientHistory`), visit access: every `getVisit`, `noteVersions` and `startVisit` that returns an existing visit writes a `READ` row (`Visit` or `ClinicalNote`) carrying `patientId` and `hospitalId`, besides the writes (`clinical.ts` `auditVisit`). Refused logins too (`LOGIN_REFUSED`). Hospital view: rows with that `hospitalId`. Platform view: all rows. |
| 11 | Only APPROVED doctors are bookable | `booking.ts` `bookableOf`, `bookableAssignments`, `bookableOrThrow`, `searchDoctors`, `getDoctor` | **Bookable = doctor `APPROVED` at the assignment's hospital (`DoctorApprovalDto`) AND assignment `active` AND hospital `active`.** Otherwise `404 NOT_FOUND` on search/get/availability/hold. Approval never changes assignments. |
| 12 | Desk visibility | `handlers/hospital.ts` `visibleDepartmentIds`; `booking.ts` `deskAppointments`, `requireDesk`, `checkIn`, `setStatus`, `requireQueueStaff` | A receptionist sees the union of departments of the desks in their membership. `deskAppointments` lists only those, optionally narrowed to one of their own desks (another desk -> `403 FORBIDDEN`). **Any** desk serving the department may check in, hold, or cancel for it. |
| 13 | Device rule | Section 2; `handlers/auth.ts` `staffLogin`, `checkDevice` | |
| 14 | Doctor approval, per hospital | `handlers/doctor.ts` `createProfile`, `submit`, `review`, `hospitalDoctors`, `updateProfile`, `linkExisting`; `mock/approval.ts` | The profile (name, license number, qualifications, photo) is shared; **approval is per hospital** (`DoctorApprovalDto {doctorProfileId, hospitalId, status, reviewNote}`). Only the hospital's **CLIENT_ADMIN** adds doctors: `createProfile` and `linkExisting` make the doctor APPROVED at that hospital at once (no submit step). The client admin may APPROVE any non-approved doctor (PENDING after an identity edit elsewhere, DRAFT, REJECTED, or SUSPENDED = reinstate), REJECT a DRAFT or PENDING one (note required) and SUSPEND an APPROVED one (note required). Suspending at one hospital leaves the others untouched. Illegal transition -> `422 VALIDATION`. License number unique (`422 VALIDATION`). Any existing profile can be linked. A doctor login at a hospital needs the doctor APPROVED there. The platform admin cannot add or approve doctors, but can list every doctor (`doctor.listProfiles`), read one in full (`doctor.overview`: approvals and assignments at every hospital) and edit the profile (`doctor.updateProfile`; identity changes send every APPROVED hospital back to PENDING, as for heads). |

Further behaviour the backend must keep:

| Topic | Reference | Behaviour |
|---|---|---|
| Re-approval on identity edits | `handlers/doctor.ts` `updateProfile` | When name, license number, qualifications or photo change, **every hospital's APPROVED approval** goes back to `PENDING` (review note cleared), audit `UPDATE` + one `REAPPROVAL` per hospital. Fee, schedule, mode and leave changes (`upsertAssignment`, `addLeave`) go live at once. |
| Booking confirm | `booking.ts` `confirm` | Patients cannot use `CASH` (`403 FORBIDDEN`). Non-cash: SUCCESS payment and PAID invoice. Staff `CASH`: UNPAID invoice, no payment yet (collected via `billing.recordPayment`). `source` = ONLINE for patients, else request value (default WALK_IN). Creates appointment, invoice (CONSULTATION line = assignment fee), audit and SMS + WhatsApp notifications. |
| Standalone refund | `handlers/billing.ts` `refund`, `applyRefund`, `refundable` | `billing.refund` (CLIENT_ADMIN, RECEPTIONIST) refunds part or all of one payment of that invoice: amount is whole paisa > 0 and at most (payment amount minus refunds already made, capped by `invoice.paidPaisa`), reason required (`422 VALIDATION`). `paidPaisa` is reduced; invoice status becomes `PARTIALLY_REFUNDED`, or `REFUNDED` when `paidPaisa` reaches 0. Audited. |
| Reschedule | `booking.ts` `reschedule` | BOOKED only; the new slot goes through the same hold and double-booking checks; invoice and payment carry over; patient notified. |
| Patient search privacy | `handlers/patients.ts` `searchPatients`, `knownHere` | **Exact 10-digit phone** (no name) matches any patient globally: a walk-in may be new to this hospital. Any other query (name, partial phone) needs >= 3 characters (`422 VALIDATION`, key `q`) and returns **only patients known at this hospital** (appointment, visit, invoice or medicine order there). Always audited (`SEARCH`, with `hospitalId`). Positions RECEPTIONIST, DOCTOR, PHARMACIST. |
| `patients.get` scoping | `patients.ts` `getPatient` | Returns the patient only if known at the path hospital (same definition); else `404 NOT_FOUND` (never 403, to hide existence). Audited `READ`. |
| `patients.create` | `patients.ts` `createPatient` | RECEPTIONIST. Phone is 10 digits and unused (`422 VALIDATION`). Also creates the patient login identity with the same id. Audited. |
| `patients.me`, `patients.updateMe` | `patients.ts` `ownPatient`, `updateMe` | A PATIENT reads and edits own record. `updateMe` is a **full replace**: name is required, and an omitted `dob` or `gender` is deleted. Audited. A patient created by the first OTP login has the placeholder name `New patient` (`NEW_PATIENT_NAME`); the frontend shows a profile step until `updateMe` sets a real name. The mock also rewrites the denormalized `patientName` on the patient's appointments and medicine orders; **the backend should store only the patient id and resolve names at read time** instead of copying them. |
| Doctor access to history | `clinical.ts` `patientHistory`, `isTreatingDoctor` | Checked in this order, and the result's `access` says which applied: 1. `TREATING_DOCTOR`: the calling doctor (any of their doctor profiles) has an appointment with the patient that is not CANCELLED, at any hospital and in any other status (booked, checked in, completed, no-show). They get the patient's details and **every visit at every hospital, without consent**. 2. `CONSENT`: the patient has an active consent granted to H, so every hospital's visits are returned. 3. `HOSPITAL`: the patient is known at H (same definition as `patients.get`), so only H's visits are returned. Otherwise `404 NOT_FOUND`. Every call writes a READ audit row (patientId, hospitalId). |
| First-expiry-first dispensing | `pharmacy.ts` `planStock`, `commitDispense`, `isExpired`, `checkLines` | Per medicine take from batches with `qty > 0` and `expiry >= today (NPT)`, ordered by `expiry` then `batchNo`; **expired batches are skipped**. Not enough usable stock -> `422 VALIDATION`, nothing changed (all or nothing). Writes `DISPENSE` movements (negative delta), one MEDICINE invoice line per medicine at `pricePaisa`, order -> DISPENSED. Invoice target (`invoiceFor`): the prescription's appointment invoice, unless that appointment is CANCELLED or the invoice is `VOID`; otherwise (over-the-counter sale, or a dispense that cannot be traced to an appointment invoice) the patient's open UNPAID invoice **with no `appointmentId`** at that hospital, else a new one. A `VOID` invoice never receives lines (`addInvoiceLines` -> `422 VALIDATION`) and cannot be paid. Another hospital's medicine -> `403 TENANT_FORBIDDEN`. `adjustStock` never goes below 0. |
| Prescription | `clinical.ts` `savePrescription` | Only the visit's doctor (`403 FORBIDDEN` for anyone else). Allowed while the visit is open **and after it is closed**, until the pharmacy dispenses the order. Lines must use medicines of the visit's hospital. Saving creates the PENDING `MedicineOrderDto` for the pharmacy, or updates the same order while it is still PENDING; once DISPENSED -> `422 VALIDATION`. `VisitDetailDto.medicineOrderStatus` tells the UI whether it is still editable. |
| Visit lifecycle | `clinical.ts` `startVisit`, `closeVisit`, `openVisitFor` | Only the appointment's doctor at that hospital. Needs CHECKED_IN (idempotent if a visit exists); start -> IN_CONSULTATION; close -> COMPLETED. Every write after close -> `422 VALIDATION`, except `resultLab` (results arrive after the consultation) and `savePrescription` (until dispensed). |
| Head/department authorization | `handlers/doctor.ts` `requireHead`, `requireProfileOfHead`, `requireHeadOfDoctorIn` | DEPT_HEAD acts only on departments they head and on profiles assigned there. |
| Appointment status moves | `booking.ts` `setStatus`, `DESK_MOVES`, `DOCTOR_MOVES` | Desk: BOOKED -> CHECKED_IN or NO_SHOW; CHECKED_IN -> NO_SHOW. Own doctor: BOOKED -> NO_SHOW; CHECKED_IN -> IN_CONSULTATION or NO_SHOW; IN_CONSULTATION -> COMPLETED. Cancel only via `booking.cancel`. |
| Queue | `booking.ts` `queueState`, `callNext` | Today's checked-in patients ordered by token/start; `callNext` sets the first waiting one to IN_CONSULTATION. |
| Reports | `handlers/admin.ts` `report` | NPT date range; cancelled excluded; revenue per method = payments in range minus refunds in range; `noShowRate` = NO_SHOW / appointments already started. |
| Notifications | `notify.ts`, `booking.ts` `notifyPatient`, `handlers/auth.ts` `requestOtp` | Confirm, reschedule and cancel queue an SMS and a WhatsApp row (`NotificationDto`); OTP sends an SMS. Template wording is a placeholder. |

## 7. Contract changes made during implementation (beyond the original spec)

`docs/api-contract.md` and `src/dto` are authoritative; these differ from, or extend, the spec's DTO catalogue.

| Change | Where | Detail |
|---|---|---|
| `CreateStaffResultDto { staff, created }` | `hospital.createStaff` response | Position `DOCTOR` + a `doctorProfileId` whose profile already has a login **attaches a new membership to that existing user**: `created=false`, the request's username/password are ignored and never reset. Otherwise `created=true`. A second membership at the same hospital -> `422 VALIDATION`. The profile must be APPROVED and have an assignment (any state) at the hospital (`handlers/hospital.ts` `attachDoctor`, `doctorLinkError`). There is no separate add-membership endpoint. |
| `devices.setUsers` | `PUT /hospitals/{hospitalId}/devices/{deviceId}/users` body `{userIds}` | PLATFORM_ADMIN + CLIENT_ADMIN. Lets a hospital put its new staff on a device already registered for it. |
| `devices.unblock` | `POST /devices/{deviceId}/unblock` | PLATFORM_ADMIN. |
| `DeviceDto.users[]`, `DeviceChangeRequestDto` user names | device lists | User display names so tables need no extra lookups. |
| `devices.listAll`, `devices.listAllChangeRequests` | `GET /devices`, `GET /device-change-requests` | PLATFORM_ADMIN cross-hospital lists. |
| `admin.platformAuditLog` | `GET /audit-logs` | PLATFORM_ADMIN; includes rows without a hospital (e.g. refused logins). `ReportQuery` no longer has `hospitalId` (it is in the path). |
| `BookableAssignmentDto.nextAvailable` | `booking.searchDoctors`, `booking.getDoctor` | Each assignment carries its own earliest free time (next 14 days); `DoctorSearchResultDto.nextAvailable` is the earliest of them (`booking.ts` `withNext`, `nextFree`). Results are sorted by it. |
| `medicineName` (+ `strength`) on prescription lines | `PrescriptionLineSummaryDto`, patient records and history | The server fills the name from the medicine catalogue (`clinical.ts` `summarise`). |
| `PatientHistoryDto.sharedFromHospitalIds` | `clinical.patientHistory`, `clinical.myRecords` | Hospitals whose visits are included because of consent. Empty = no consent (only the asking hospital's visits). Mock: with an active consent it lists **every other hospital**; `myRecords` returns `[]`. See section 8. |
| `DispenseResultDto { order, invoice, allocations[] }` | `pharmacy.dispense`, `dispenseOverCounter` | `allocations = {batchId, batchNo, medicineId, expiry, qty}[]`, the batches used in first-expiry-first order. No before/after stock diff. |
| Platform admin on `hospital.listStaff` | positions `[PLATFORM_ADMIN, CLIENT_ADMIN, DEPT_HEAD]` | The device register form needs a hospital's staff. |
| `patients.*` nested under the hospital | `/hospitals/{hospitalId}/patients[/{patientId}]`, `.../history` | The path names the asking hospital (R8). Search privacy in section 6. |
| `patients.me`, `patients.updateMe` | `GET`/`PUT /me/patient` | Patient self-service. |
| `booking.queue`, `booking.callNext` | `/assignments/{assignmentId}/queue[/next]` | Live queue for desk and doctor. |
| Public directory | `/public/hospitals`, `/public/hospitals/{id}`, `/public/hospitals/{id}/departments`, `/public/doctors`, `/public/doctors/{id}`, `/public/assignments/{id}/availability` | No authentication. Active hospitals and APPROVED doctors only. |
| `SlotHoldDto` | `booking.createHold` | Carries `assignmentId`, `start`, `end` besides `id` and `expiresAt`. |
| `resultLab` after close | `clinical.resultLab` | Allowed after `closeVisit`. |
| `savePrescription` after close | `clinical.savePrescription`, `VisitDetailDto.medicineOrderStatus` | Allowed after `closeVisit` until the medicine order is DISPENSED. `getVisit` returns the order's status. |
| Treating-doctor access | `clinical.patientHistory`, `PatientHistoryDto.access` (`HistoryAccess`) | A doctor with a non-cancelled appointment with the patient reads the full record from every hospital without consent. `access` is `TREATING_DOCTOR`, `CONSENT` or `HOSPITAL`. |
| `InvoiceStatus` `VOID` | `InvoiceDto.status`, `billing.listInvoices` filter | Set when an appointment is cancelled while its invoice has `paidPaisa = 0`. A VOID invoice takes no new lines and cannot be paid; pharmacy never picks it. |
| Refund base | `booking.cancelPreview`, `booking.cancel` | Refund = `floor(min(paidPaisa, consultationTotal) * refundPercent / 100)`; medicine lines are not refunded. |
| `booking.reschedule` stays in the assignment | `booking.reschedule` | The held slot must belong to the appointment's own assignment (`422 VALIDATION` otherwise), so the invoice (fee and doctor) stays correct. To change doctor, cancel and book again. |
| `doctor.hospitalDoctors` | `GET /hospitals/{hospitalId}/doctors`, query `HospitalDoctorQuery {status?}` -> `HospitalDoctorDto[] {profile, approval, assignments}` | CLIENT_ADMIN of that hospital. PENDING first-come (last submit or re-approval), others by name. Replaces the platform `pendingQueue` and `listProfiles`; reinstating is `doctor.review` APPROVE from SUSPENDED. |
| Addresses, contacts, email | `AddressDto {country, state, city, street}`, `ContactPersonDto {name, phone, email}`; `mock/address.ts` | Hospitals: full address (all parts), `primaryContact` required, `secondaryContact` optional (when any part is given, name, phone and email are required), `adminEmail` required. Staff: `email` required, valid and unique among staff (case-insensitive), full `address` required on create; both editable with `hospital.updateStaff`. Patients: `address` optional, but complete when given. Field errors are keyed `address.city`, `primaryContact.email`, ... Patient search by city uses `HospitalDto.address.city`. |
| Position name | `CLIENT_ADMIN` | Formerly `HOSPITAL_ADMIN`; same powers, renamed. |
| Positions (formerly roles) | `Position`, `positions`, `globalPositions` | What used to be called roles is now positions in every DTO, endpoint list and screen. |
| Hospital type and editing | `HospitalType` = `GENERAL`, `SPECIALTY`, `SUPER_SPECIALTY`, `CLINIC`, `POLYCLINIC`, `NURSING_HOME`; `hospital.update` (`PUT /hospitals/{id}`, PLATFORM_ADMIN) | `type` is required on create. The platform admin edits name, type, address, phone, contacts and `active`; the code is fixed; omitting `secondaryContact` removes it. |
| Client admin vs department head | `CLIENT_ADMIN`: `doctor.createProfile`, `linkExisting`, `updateProfile`, `upsertAssignment`, `findByLicense`, `addLeave`, `removeLeave`, `hospital.setDeskDepartments` (full list) plus staff, departments and heads. `DEPT_HEAD`: read only (department doctors, appointments, desks, leave) and `admin.departmentOverview` (`GET /departments/{id}/overview?from&to`, at most 92 days: today and period counts by status, per day, per doctor, consultation revenue net of refunds, no-show rate). | Heads no longer change anything. A client admin's identity edit keeps their own hospital APPROVED and sends other hospitals back to PENDING; a platform admin edit sends all back. |
| Email login | `StaffLoginRequest {email, password, deviceId}` | Usernames are gone: staff sign in with their email (case-insensitive, unique among staff). `CreateStaffRequest` and `CreateHospitalRequest` have no username; `StaffDto` and `DeviceUserDto` show `email`. |
| `clinical.patientHistory` 404 | `GET /hospitals/{hospitalId}/patients/{patientId}/history` | `404 NOT_FOUND` unless the caller is a treating doctor, the patient is known at the hospital, or the patient has an active consent granted to it. |
| Names resolved at read time | `AppointmentDto.patientName`, `MedicineOrderDto.patientName` | Derived fields: the backend should join the current patient name when reading, not copy it at write time (the mock copies and rewrites on `updateMe`). |
| No `PARTIALLY_PAID` | `InvoiceDto.status` | `UNPAID` with `paidPaisa < totalPaisa` is the part-paid state; the UI shows the balance. |
| Extra DTOs | `OtpSentDto`, `BookingResultDto`, `CancelPreviewDto`, `InvoiceDetailDto`, `VisitDetailDto`, `QueueStateDto`, `DepartmentDoctorDto` (now with `approval`), `HospitalDoctorDto`, `DoctorApprovalDto`, `LabTestDto`, `CreateHospitalResultDto`, `SetDeviceUsersRequest` | See `api-contract.md`. `CreateHospitalResultDto.initialPassword` is returned once; the backend generates it. |

## 8. Phase 1 open decisions and known gaps

Decisions assumed in the spec (section 1): re-approval only on name, license number, qualifications or photo; receptionists may be on several desks; device lock is staff only; premium doctors are only the `tier` + `premiumUntil` fields.

Mock behaviour the backend team must confirm or change (all recorded in the build ledger or visible in the code):

| Topic | Mock behaviour | Decide |
|---|---|---|
| Per-hospital doctor approval | Each hospital's client admin approves a doctor for that hospital only; the shared profile identity is checked by whichever hospital reviews it, and an identity edit sends every hospital's approval back to PENDING. | Confirm that no central licence check is needed now that the platform admin no longer reviews doctors. |
| Treating-doctor access (product decision) | Any non-cancelled appointment, including a future booking or a no-show, makes the doctor a treating doctor for good: they read the full record from every hospital, without consent and with no time limit. Every read is audited. | Confirm this meets Nepal health-data rules. Decide whether access should end some time after the last appointment, and whether the patient should be told. |
| Patient OTP | The code is always `123456`. `patientRequestOtp` stores it (5 min) but `patientVerifyOtp` only compares to the constant: stored OTP and expiry are ignored. First login creates a patient named "New patient". | Real SMS provider, expiry, attempts, throttling. |
| Passwords | Demo password only; wrong passwords are not audited. | Hashing, lockout. |
| Billing list scope | `billing.listInvoices` is **hospital-wide** for CLIENT_ADMIN, RECEPTIONIST and PHARMACIST, not desk-scoped (`handlers/billing.ts` `listInvoices`). | Should a receptionist see only their desks' departments? |
| Payments | `billing.recordPayment` is full-balance in practice (UI sends the balance; the mock accepts any amount > 0 up to the balance). No `PARTIALLY_PAID` status. Gateway methods (ESEWA, KHALTI, FONEPAY) are simulated as instant SUCCESS with a random `providerRef`. | Real gateway flow; partial payments and a status for them. |
| Cancelled unpaid CASH booking | The invoice stays UNPAID (no VOID); `recordPayment` is blocked for a cancelled appointment. | Add a VOID status? |
| `callNext` | Moves the next waiting patient to IN_CONSULTATION but does **not** complete the previous one; the doctor UI closes the visit first. | Should it auto-complete? |
| Expired holds | Ignored but never pruned (removed only when someone tries to confirm that hold). | Scheduled cleanup. |
| Time checks | No time checks on check-in or NO_SHOW; rescheduling an already-started appointment is allowed. | Add windows? |
| `sharedFromHospitalIds` | A proxy for consent: lists every other hospital when consent is active, even those with no records; `myRecords` returns `[]`; with a single hospital the empty list is ambiguous. | Consider a `consentActive` boolean and listing only hospitals holding data. |
| Staff positions | Deactivating or re-roling the current head leaves `department.headUserId` stale; an admin can remove their own CLIENT_ADMIN position. | Keep head consistent. |
| Doctor profile edits | `updateProfile` is full replace (an omitted specialty or photo is wiped; wiping the photo triggers re-approval). A head who links a doctor from another hospital can edit the global identity, sending it to PENDING everywhere. `addLeave` accepts impossible dates such as `02-30`. | Who may edit a global profile; stricter date validation. |
| Hospital creation | `hospital.create` does not validate `slotHoldMinutes` (spec fixes 5; not updatable) or code characters. | Validate. |
| Stock | `adjustStock` with reason EXPIRE accepts a positive delta; an over-the-counter sale can reuse one prescription without a quantity cap; `pharmacy.dispense` of an order without `prescriptionId` skips the prescription-required check (orders from `savePrescription` always have one). | Enforce on the server. |
| Audit gaps | `myRecords` rows have an empty `hospitalId`; `LOGIN_REFUSED` hospital = the user's first membership; doctor review rows have no `hospitalId`. | Define the hospital for global actions. |
| Devices | Blocking a device also locks out the platform admin on it; a block marks RETIRED records BLOCKED; the same id ACTIVE at two hospitals keeps access after one hospital's approval; the platform admin is bound to a device like other staff. | Confirm. |
| Appointment lists | `doctorAppointments` grants a DEPT_HEAD view by headship without re-checking the position; the desk day view has a 100-row page cap. | |
| Inactive memberships | Doctor and department lookups go through session memberships, which are active only. The remaining direct `db.memberships` reads grant no access; only `department.headUserId` can point at a deactivated user, and that is cosmetic. | Keep `headUserId` consistent when a head is deactivated. |
| Session reach across hospitals | A staff session opened on hospital A's device reaches **all** of that user's active memberships, and `deviceUsable` does not re-check an active membership at the device's hospital after login. | **Open decision:** bind a session to the hospital of the device it was opened on, or re-check the membership at the device's hospital on each call. |
| Device user sets | The "is staff of this hospital" test used by `devices.register`, `requestChange` and `setUsers` counts deactivated memberships. | Count only active memberships. |
| Doctor login attach | `createStaff` / `attachDoctor` finds an existing login by a membership that still has the DOCTOR position. If that position was removed, it misses the login and would create a second login for the same profile. | Look up the login by `doctorProfileId` regardless of position. |
| Search next free time | `booking.searchDoctors`: `nextAvailable` ignores `query.date` (the date only filters doctors that work that day). | Should it be the first free time on or after the date? |
| Invoice status after added lines | `addInvoiceLines` (lab and medicine lines) recomputes the total and sets UNPAID if `paidPaisa < totalPaisa`; a REFUNDED or PARTIALLY_REFUNDED invoice that gets new lines therefore loses its refund status. | Keep refund history visible in status. |
| Lab result | `resultLab` allows one result per order (a second result -> `422 VALIDATION`); no correction flow. | Define amendments. |
| Demo only | Demo accounts, `admin.resetDemo`, the fixed OTP and the simulated latency are not part of the production contract. | |

## 9. Suggested order

1. Auth, devices, session binding, audit service, error envelope, CORS.
2. Hospital setup (`hospital.*`) and doctor profiles (`doctor.*`).
3. Public directory and booking (`booking.*`), holds, double-booking guard, billing.
4. Clinical, pharmacy, patients, admin (reports, audit, notifications).

The tests next to each handler (`src/mock/handlers/*.test.ts`) state the expected status and code for each rule case
and can serve as acceptance scenarios.
