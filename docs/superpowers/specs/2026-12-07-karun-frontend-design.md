# Karun Phase 1 — Frontend Design

Source: `MedBook_v3.docx` (Phase 1 plan) + decisions agreed on 2026-12-07.
Goal: the complete Phase 1 frontend, running today against an in-browser mock backend, with typed DTOs and an
API contract the Java team can implement 1:1 later.

## 1. Decisions

| Topic | Decision |
|---|---|
| Scope | Booking, hospital setup, platform admin, devices, clinical records, pharmacy, billing, reports, audit, notifications. |
| Backend link | TypeScript DTOs mirror Spring Boot request/response classes. One typed API client per module. `NEXT_PUBLIC_API_MODE=mock` (default) runs an in-browser mock backend in localStorage; `http` calls `NEXT_PUBLIC_API_URL` + `/api/v1/...`. |
| API contract | `docs/api-contract.md` is generated from one endpoint registry (`src/api/endpoints.ts`) so the doc and the client cannot drift. |
| Department head | **New role `DEPT_HEAD`.** The head replaces the hospital admin for everything inside their department: adds doctors (new profile or link an existing approved one), submits profiles for Karun approval, sets fee, schedule, booking mode and leave, and chooses which reception desks serve the department. The hospital admin creates departments, appoints/changes the head, creates desks and staff, and assigns receptionists to desks. The head may also be one of the department's doctors (a user can hold both roles). |
| Nepal display | Dates shown in Bikram Sambat with AD alongside; times shown in Nepal time (UTC+05:45); stored as UTC ISO instants. Money in NPR, stored and sent as integer paisa. All UI text goes through `t(key)` with an English catalogue so Nepali can be added later. |
| Look | Keep the current Karun design system (`globals.css`), renamed to **Karun**. |
| Open decisions in the doc (assumed) | Re-approval: changing name, NMC number, qualifications or photo sends the profile back to `PENDING`; fee/schedule changes go live at once. Receptionists can be on several desks: yes. Device lock: staff only; patients log in from any device. Premium: only the `tier` + `premiumUntil` fields now; no paid placement UI. |

## 2. Roles

`PLATFORM_ADMIN`, `HOSPITAL_ADMIN`, `DEPT_HEAD`, `RECEPTIONIST`, `DOCTOR`, `PHARMACIST`, `PATIENT`.
A staff user has one or more roles **per hospital** (`StaffMembershipDto`). A doctor can be linked to many hospitals and departments through `DoctorAssignmentDto`.

## 3. Rules the mock backend must enforce (the Java backend will enforce the same)

1. Tenant isolation: every staff call is scoped to the session's hospital; reading another hospital's data → `403 TENANT_FORBIDDEN`.
2. One patient account across hospitals; another hospital can read a patient's records only with an active `ConsentDto`.
3. A slot can be held by one patient for **5 minutes** (`SlotHoldDto.expiresAt`); confirming after expiry → `409 HOLD_EXPIRED`; a second hold/booking on the same slot → `409 SLOT_TAKEN`.
4. The same doctor can never be booked at overlapping times, even across hospitals → `409 DOCTOR_DOUBLE_BOOKED`.
5. Booking mode per assignment: `SLOT` (fixed times) or `TOKEN` (queue number within a session).
6. Cancellation/refund rules are hospital settings: `cancelBeforeHours`, `refundPercent`.
7. Money: integers in paisa only. Times: UTC ISO strings.
8. Clinical notes are never overwritten; an edit creates a new `version`.
9. A medicine with `prescriptionRequired=true` cannot be dispensed without a prescription line → `422 PRESCRIPTION_REQUIRED`.
10. Every read or write of patient data writes an `AuditLogDto`.
11. Only `APPROVED` doctor profiles appear in patient search and can be booked.
12. A receptionist sees only appointments for departments served by their desks; any desk serving the department can check the patient in.
13. Staff login is refused from an unregistered or blocked device → `403 DEVICE_NOT_REGISTERED` / `403 DEVICE_BLOCKED`, and the refusal is audited.
14. Doctor profile status flow: `DRAFT → PENDING → APPROVED | REJECTED(reason)`; `REJECTED → PENDING` on resubmit; `APPROVED → SUSPENDED` by platform admin.

## 4. DTO catalogue (names are the contract; fields listed are the required ones)

Common: `PageRequest {page,size,sort?}`, `PageResponse<T> {items,page,size,total}`, `ApiErrorDto {status,code,message,fieldErrors?}`, `MoneyPaisa = number`, `IsoInstant = string`, `IsoDate = string`.

- **Auth/devices**: `StaffLoginRequest {username,password,deviceId}`, `PatientOtpRequest {phone}`, `PatientOtpVerifyRequest {phone,otp}`, `SessionDto {token,user:UserDto,memberships:StaffMembershipDto[],activeHospitalId?}`, `UserDto {id,name,phone?,email?,kind:'STAFF'|'PATIENT'}`, `StaffMembershipDto {hospitalId,roles:Role[],deskIds:string[],headOfDepartmentIds:string[],doctorProfileId?}`, `DeviceDto {id,hospitalId,label,status:'ACTIVE'|'BLOCKED'|'RETIRED',registeredAt,userIds}`, `RegisterDeviceRequest`, `DeviceChangeRequestDto {id,hospitalId,userId,oldDeviceId,newDeviceLabel,reason,status:'PENDING'|'APPROVED'|'REJECTED'}`.
- **Hospital setup**: `HospitalDto {id,code,name,city,address,phone,active,settings:HospitalSettingsDto}`, `HospitalSettingsDto {cancelBeforeHours,refundPercent,slotHoldMinutes(=5)}`, `CreateHospitalRequest {...,adminName,adminUsername}`, `DepartmentDto {id,hospitalId,name,headUserId?}`, `ReceptionDeskDto {id,hospitalId,name,departmentIds}`, `StaffDto {id,hospitalId,name,username,roles,deskIds,active}`.
- **Doctors**: `DoctorProfileDto {id,name,photoUrl?,nmcNumber,qualifications,status,reviewNote?,tier:'STANDARD'|'PREMIUM',premiumUntil?}`, `DoctorAssignmentDto {id,doctorProfileId,hospitalId,departmentId,feePaisa,mode:'SLOT'|'TOKEN',schedule:WeeklyScheduleDto,active}`, `WeeklyScheduleDto {days:{weekday,sessions:{start,end,slotMinutes?,tokenLimit?}[]}[]}` (times in Nepal local "HH:mm"), `DoctorLeaveDto {id,doctorProfileId,date,reason}`, `ReviewDoctorRequest {decision:'APPROVE'|'REJECT'|'SUSPEND',note?}`.
- **Booking**: `DoctorSearchQuery`, `DoctorSearchResultDto {profile,assignments,nextAvailable?}`, `AvailabilityDto {assignmentId,date,slots:SlotDto[]}`, `SlotDto {start:IsoInstant,end,tokenNo?,state:'FREE'|'HELD'|'BOOKED'|'PAST'}`, `CreateHoldRequest {assignmentId,start,patientId}`, `SlotHoldDto {id,expiresAt}`, `ConfirmBookingRequest {holdId,payment:PaymentIntentRequest}`, `AppointmentDto {id,ref,hospitalId,departmentId,doctorProfileId,assignmentId,patientId,start,end,tokenNo?,status:'BOOKED'|'CHECKED_IN'|'IN_CONSULTATION'|'COMPLETED'|'CANCELLED'|'NO_SHOW',source:'ONLINE'|'WALK_IN'|'PHONE',invoiceId}`, `RescheduleRequest`, `CancelRequest {reason?}` → `CancelResultDto {appointment,refund?:RefundDto}`, `NotificationDto {id,channel:'SMS'|'WHATSAPP',to,template,status:'QUEUED'|'SENT'|'FAILED',createdAt}`.
- **Billing**: `InvoiceDto {id,hospitalId,patientId,lines:InvoiceLineDto[],totalPaisa,paidPaisa,status:'UNPAID'|'PAID'|'PARTIALLY_REFUNDED'|'REFUNDED'}`, `InvoiceLineDto {kind:'CONSULTATION'|'LAB'|'MEDICINE',refId,description,qty,unitPaisa,amountPaisa}`, `PaymentIntentRequest {method:'ESEWA'|'KHALTI'|'FONEPAY'|'CASH'}`, `PaymentDto {id,invoiceId,method,amountPaisa,status:'SUCCESS'|'FAILED',providerRef?}`, `RefundDto {id,paymentId,amountPaisa,reason}`.
- **Clinical**: `PatientDto {id,name,phone,dob?,gender?}`, `VisitDto {id,appointmentId,patientId,doctorProfileId,hospitalId,startedAt,closedAt?}`, `VitalsDto {visitId,bpSys?,bpDia?,pulse?,tempC?,weightKg?,spo2?,recordedAt}`, `ClinicalNoteDto {id,visitId,version,text,authorId,createdAt}`, `DiagnosisDto {id,visitId,code?,text}`, `PrescriptionDto {id,visitId,lines:{medicineId,dose,frequency,days,qty}[]}`, `LabOrderDto {id,visitId,tests:string[],status:'ORDERED'|'RESULTED',resultText?}`, `ConsentDto {id,patientId,grantedToHospitalId,active,createdAt}`, `PatientHistoryDto {patient,visits:VisitSummaryDto[]}`.
- **Pharmacy**: `MedicineDto {id,hospitalId,name,form,strength,prescriptionRequired,pricePaisa}`, `StockBatchDto {id,medicineId,batchNo,expiry,qty}`, `StockMovementDto {id,batchId,delta,reason:'RECEIVE'|'DISPENSE'|'ADJUST'|'EXPIRE',at,byUserId}`, `MedicineOrderDto {id,prescriptionId?,patientId,lines:{medicineId,qty}[],status:'PENDING'|'DISPENSED',invoiceId?}`.
- **Admin**: `AuditLogDto {id,at,userId,hospitalId?,action,entity,entityId,patientId?,deviceId?}`, `ReportQuery {hospitalId,from,to}`, `ReportDto {appointmentsByDepartment,appointmentsByDoctor,revenueByMethodPaisa,noShowRate}`.

## 5. Screens per role

- **Patient (website)**: home & search (approved doctors only), hospital and doctor pages, booking with 5-minute hold countdown and payment method, my appointments (reschedule/cancel with refund preview), my records, consents, OTP login.
- **Platform admin**: hospitals (+ create admin), doctor approval queue, devices & change requests (approve/block), audit log, notification outbox.
- **Hospital admin**: departments & heads, reception desks, staff & desk assignment, settings (cancel/refund), reports, device change requests.
- **Dept head**: department doctors (new/link/submit/edit/leave), fee/schedule/mode, desks serving the department, department appointments.
- **Receptionist**: desk picker, today's list for served departments, check-in, walk-in/phone booking, cash payment, invoice print, live queue.
- **Doctor**: schedule across hospitals, visit workspace (vitals, versioned notes, diagnosis, prescription, lab orders), patient history.
- **Pharmacist**: dispense queue, medicines, stock batches & movements.
