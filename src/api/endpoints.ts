// Single source of truth for the HTTP API. The typed client (src/api), the mock backend and
// docs/api-contract.md (npm run api-doc) are all derived from this list.
// Keep this file free of runtime imports: scripts/api-doc.mjs transpiles and evaluates it on its own.
import type { Position } from '../dto/common';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** One endpoint of the Karuna API (paths are relative to `/api/v1`). */
export interface EndpointDef {
  /** `<module>.<operation>`; also the name of `api.<module>.<operation>` and of the mock handler. */
  id: string;
  method: HttpMethod;
  /** Path with `{camelCase}` placeholders, e.g. `/hospitals/{hospitalId}/departments`. */
  path: string;
  /** DTO name of the JSON body (POST/PUT/PATCH) or of the query parameters (GET/DELETE). */
  request?: string;
  /** DTO name of the response body; `X[]` for arrays, `PageResponse<X>` for pages. */
  response: string;
  /** Positions allowed to call it, or `'PUBLIC'` for no authentication. */
  positions: readonly Position[] | 'PUBLIC';
  summary: string;
}

const PA: Position = 'PLATFORM_ADMIN';
const CA: Position = 'CLIENT_ADMIN';
const DH: Position = 'DEPT_HEAD';
const RC: Position = 'RECEPTIONIST';
const DR: Position = 'DOCTOR';
const PH: Position = 'PHARMACIST';
const PT: Position = 'PATIENT';
/** Every position that works inside a hospital. */
const STAFF: readonly Position[] = [CA, DH, RC, DR, PH];
const ANY: readonly Position[] = [PA, ...STAFF, PT];

export const ENDPOINT_LIST = [
  // ---- auth ----
  { id: 'auth.staffLogin', method: 'POST', path: '/auth/staff/login', request: 'StaffLoginRequest', response: 'SessionDto', positions: 'PUBLIC',
    summary: 'Staff login with email, password and device id. Unregistered or blocked device → 403 DEVICE_NOT_REGISTERED / DEVICE_BLOCKED (audited). Wrong credentials → 401 UNAUTHENTICATED.' },
  { id: 'auth.patientRequestOtp', method: 'POST', path: '/auth/patient/otp', request: 'PatientOtpRequest', response: 'OtpSentDto', positions: 'PUBLIC',
    summary: 'Sends a one-time password by SMS to a patient phone.' },
  { id: 'auth.patientVerifyOtp', method: 'POST', path: '/auth/patient/otp/verify', request: 'PatientOtpVerifyRequest', response: 'SessionDto', positions: 'PUBLIC',
    summary: 'Verifies the OTP and logs the patient in; creates the patient account on first login. Patients may log in from any device.' },
  { id: 'auth.me', method: 'GET', path: '/auth/me', response: 'SessionDto', positions: ANY,
    summary: 'Returns the current session.' },
  { id: 'auth.logout', method: 'POST', path: '/auth/logout', response: 'OkDto', positions: ANY,
    summary: 'Ends the current session.' },

  // ---- devices ----
  { id: 'devices.list', method: 'GET', path: '/hospitals/{hospitalId}/devices', request: 'DeviceQuery', response: 'DeviceDto[]', positions: [PA, CA],
    summary: 'Lists the staff devices of a hospital (client admin: own hospital only).' },
  { id: 'devices.register', method: 'POST', path: '/hospitals/{hospitalId}/devices', request: 'RegisterDeviceRequest', response: 'DeviceDto', positions: [PA],
    summary: 'Platform admin registers a device so the listed staff can log in from it.' },
  { id: 'devices.block', method: 'POST', path: '/devices/{deviceId}/block', response: 'DeviceDto', positions: [PA],
    summary: 'Platform admin blocks a device; logins from it fail with 403 DEVICE_BLOCKED.' },
  { id: 'devices.unblock', method: 'POST', path: '/devices/{deviceId}/unblock', response: 'DeviceDto', positions: [PA],
    summary: 'Platform admin lifts a block: the device is ACTIVE again at every hospital where it was blocked.' },
  { id: 'devices.setUsers', method: 'PUT', path: '/hospitals/{hospitalId}/devices/{deviceId}/users', request: 'SetDeviceUsersRequest', response: 'DeviceDto', positions: [PA, CA],
    summary: 'Sets which staff of the hospital use a device. Client admin: only a device that is ACTIVE at their own hospital and only members of that hospital; adds no new machine.' },
  { id: 'devices.requestChange', method: 'POST', path: '/hospitals/{hospitalId}/device-change-requests', request: 'CreateDeviceChangeRequest', response: 'DeviceChangeRequestDto', positions: [CA],
    summary: 'Client admin asks, on behalf of a staff member (who may have lost their device), to move that member\'s login to a new device. Reviewed by the platform admin.' },
  { id: 'devices.listChangeRequests', method: 'GET', path: '/hospitals/{hospitalId}/device-change-requests', request: 'DeviceChangeQuery', response: 'DeviceChangeRequestDto[]', positions: [PA, CA],
    summary: 'Lists the device change requests of a hospital (client admin: own hospital only).' },
  { id: 'devices.listAll', method: 'GET', path: '/devices', request: 'DeviceQuery', response: 'DeviceDto[]', positions: [PA],
    summary: 'Platform admin lists the staff devices of every hospital.' },
  { id: 'devices.listAllChangeRequests', method: 'GET', path: '/device-change-requests', request: 'DeviceChangeQuery', response: 'DeviceChangeRequestDto[]', positions: [PA],
    summary: 'Platform admin lists the device change requests of every hospital (the review queue).' },
  { id: 'devices.reviewChange', method: 'POST', path: '/device-change-requests/{requestId}/review', request: 'ReviewDeviceChangeRequest', response: 'DeviceChangeRequestDto', positions: [PA],
    summary: 'Platform admin approves (registers the new device, retires the old) or rejects a device change.' },

  // ---- hospital ----
  { id: 'hospital.create', method: 'POST', path: '/hospitals', request: 'CreateHospitalRequest', response: 'CreateHospitalResultDto', positions: [PA],
    summary: 'Creates a hospital and its first CLIENT_ADMIN user (`admin`, with the same fields as a contact; or `adminName` + `adminEmail`). The hospital starts inactive until its primary contact\'s email is verified (hospital.verifyContact).' },
  { id: 'hospital.update', method: 'PUT', path: '/hospitals/{hospitalId}', request: 'UpdateHospitalRequest', response: 'HospitalDto', positions: [PA],
    summary: 'Platform admin edits a hospital: name, type, address, time zone, business phone and email, and contacts (the code is fixed; the subscription changes with hospital.changeSubscription). Changing a contact\'s email or mobile resets that verification. The active flag is not changed here: use hospital.activate / hospital.deactivate.' },
  { id: 'hospital.sendContactCode', method: 'POST', path: '/hospitals/{hospitalId}/contacts/codes', request: 'SendContactCodeRequest', response: 'ContactCodeSentDto', positions: [PA],
    summary: 'Sends a 6-digit code to the primary (default) or secondary contact by email (EMAIL) or SMS (MOBILE), valid 10 minutes; the channel becomes PENDING (audited). Already verified, or no secondary contact → 422 VALIDATION.' },
  { id: 'hospital.changeSubscription', method: 'PUT', path: '/hospitals/{hospitalId}/subscription', request: 'ChooseSubscriptionRequest', response: 'HospitalDto', positions: [PA],
    summary: 'Replaces the hospital\'s subscription: a paid period after its free trial, a renewal or another plan (audited). A free trial only for a hospital\'s first subscription; same checks as hospital.create → 422 VALIDATION under `subscription.*`.' },
  { id: 'hospital.activate', method: 'POST', path: '/hospitals/{hospitalId}/activate', response: 'HospitalDto', positions: [PA],
    summary: 'Switches an inactive hospital on (audited). One that has never been live needs a verified primary-contact email; already active → 422 VALIDATION on `active`.' },
  { id: 'hospital.deactivate', method: 'POST', path: '/hospitals/{hospitalId}/deactivate', request: 'ConfirmPasswordRequest', response: 'HospitalDto', positions: [PA],
    summary: 'Switches a hospital off after the caller re-enters their password (audited, with the optional reason): hidden from patients, no new bookings. Wrong password → 422 VALIDATION on `password`; already inactive → 422 on `active`.' },
  { id: 'hospital.verifyContact', method: 'POST', path: '/hospitals/{hospitalId}/contacts/verify', request: 'VerifyContactRequest', response: 'HospitalDto', positions: [PA],
    summary: 'Confirms a code; the channel becomes VERIFIED with time and verifying user (audited). Verifying the primary contact\'s email activates a hospital that has never been active; the secondary contact\'s is recorded only. Wrong code → 422 (5 tries), expired → 422.' },
  { id: 'hospital.list', method: 'GET', path: '/hospitals', response: 'HospitalDto[]', positions: [PA],
    summary: 'Lists all hospitals, active or not.' },
  { id: 'hospital.get', method: 'GET', path: '/hospitals/{hospitalId}', response: 'HospitalDto', positions: [PA, ...STAFF],
    summary: 'Gets a hospital. Staff: own hospitals only (403 TENANT_FORBIDDEN).' },
  { id: 'hospital.updateRegistrations', method: 'PUT', path: '/hospitals/{hospitalId}/registrations', request: 'UpdateRegistrationsRequest', response: 'HospitalDto', positions: [PA, CA],
    summary: 'The client admin enters the hospital\'s registration and licensing numbers (the address country\'s fields; required ones enforced after ownership and type exemptions), website and year established (audited). Missing or badly formatted → 422 VALIDATION under `registrations.<key>`.' },
  { id: 'hospital.updateSettings', method: 'PUT', path: '/hospitals/{hospitalId}/settings', request: 'UpdateHospitalSettingsRequest', response: 'HospitalDto', positions: [PA, CA],
    summary: 'Changes cancellation window and refund percent.' },
  { id: 'hospital.listDepartments', method: 'GET', path: '/hospitals/{hospitalId}/departments', response: 'DepartmentDto[]', positions: [PA, ...STAFF],
    summary: 'Lists the departments of a hospital.' },
  { id: 'hospital.createDepartment', method: 'POST', path: '/hospitals/{hospitalId}/departments', request: 'CreateDepartmentRequest', response: 'DepartmentDto', positions: [CA],
    summary: 'Creates a department.' },
  { id: 'hospital.appointHead', method: 'PUT', path: '/hospitals/{hospitalId}/departments/{departmentId}/head', request: 'AppointHeadRequest', response: 'DepartmentDto', positions: [CA],
    summary: 'Appoints or changes the department head; grants DEPT_HEAD to the new head and removes it from the old one if they head nothing else.' },
  { id: 'hospital.listDesks', method: 'GET', path: '/hospitals/{hospitalId}/desks', response: 'ReceptionDeskDto[]', positions: [PA, CA, DH, RC],
    summary: 'Lists reception desks with the departments they serve.' },
  { id: 'hospital.createDesk', method: 'POST', path: '/hospitals/{hospitalId}/desks', request: 'CreateDeskRequest', response: 'ReceptionDeskDto', positions: [CA],
    summary: 'Creates a reception desk with no department links (department heads add them).' },
  { id: 'hospital.updateDesk', method: 'PUT', path: '/hospitals/{hospitalId}/desks/{deskId}', request: 'UpdateDeskRequest', response: 'ReceptionDeskDto', positions: [CA],
    summary: 'Renames a reception desk.' },
  { id: 'hospital.setDeskDepartments', method: 'PUT', path: '/hospitals/{hospitalId}/desks/{deskId}/departments', request: 'SetDeskDepartmentsRequest', response: 'ReceptionDeskDto', positions: [CA],
    summary: 'Client admin sets which departments a desk serves (full list).' },
  { id: 'hospital.listStaff', method: 'GET', path: '/hospitals/{hospitalId}/staff', response: 'StaffDto[]', positions: [PA, CA, DH],
    summary: 'Lists the staff of a hospital.' },
  { id: 'hospital.createStaff', method: 'POST', path: '/hospitals/{hospitalId}/staff', request: 'CreateStaffRequest', response: 'CreateStaffResultDto', positions: [CA],
    summary: 'Creates a staff user with positions in this hospital; for a doctor whose profile already has a login it attaches that login instead (created=false).' },
  { id: 'hospital.updateStaff', method: 'PATCH', path: '/hospitals/{hospitalId}/staff/{userId}', request: 'UpdateStaffRequest', response: 'StaffDto', positions: [CA],
    summary: 'Changes a staff member\'s name, positions or active flag.' },
  { id: 'hospital.assignDesks', method: 'PUT', path: '/hospitals/{hospitalId}/staff/{userId}/desks', request: 'AssignDesksRequest', response: 'StaffDto', positions: [CA],
    summary: 'Sets the desks a receptionist works at (several allowed).' },

  // ---- doctor ----
  { id: 'doctor.listForDepartment', method: 'GET', path: '/departments/{departmentId}/doctors', response: 'DepartmentDoctorDto[]', positions: [CA, DH, RC],
    summary: 'Lists the doctors of a department with their assignment there.' },
  { id: 'doctor.createProfile', method: 'POST', path: '/departments/{departmentId}/doctors', request: 'CreateDoctorProfileRequest', response: 'DepartmentDoctorDto', positions: [CA],
    summary: 'Client admin creates a doctor profile and an inactive assignment in the department; the doctor is APPROVED at this hospital at once. Existing license number → 422 VALIDATION.' },
  { id: 'doctor.linkExisting', method: 'POST', path: '/departments/{departmentId}/doctors/link', request: 'LinkDoctorRequest', response: 'DepartmentDoctorDto', positions: [CA],
    summary: 'Client admin links an existing profile to the department with an inactive assignment; the doctor is APPROVED at this hospital unless it already has an approval here.' },
  { id: 'doctor.upsertAssignment', method: 'PUT', path: '/departments/{departmentId}/doctors/{doctorProfileId}/assignment', request: 'UpsertAssignmentRequest', response: 'DoctorAssignmentDto', positions: [CA],
    summary: 'Sets fee, booking mode, weekly schedule and active flag; changes go live at once.' },
  { id: 'doctor.getProfile', method: 'GET', path: '/doctor-profiles/{doctorProfileId}', response: 'DoctorProfileDto', positions: [...STAFF],
    summary: 'Gets a doctor profile.' },
  { id: 'doctor.findByLicense', method: 'GET', path: '/doctor-profiles/by-license/{licenseNumber}', response: 'DoctorProfileDto', positions: [CA],
    summary: 'Finds a profile by license number before linking; 404 NOT_FOUND if none.' },
  { id: 'doctor.listProfiles', method: 'GET', path: '/doctor-profiles', request: 'DoctorProfileQuery', response: 'PageResponse<DoctorOverviewDto>', positions: [PA],
    summary: 'Platform admin lists every doctor (any approval status) by name, with approvals and assignments; `q` matches name, license number or specialty.' },
  { id: 'doctor.overview', method: 'GET', path: '/doctor-profiles/{doctorProfileId}/overview', response: 'DoctorOverviewDto', positions: [PA],
    summary: 'Platform admin reads one doctor\'s complete profile: approvals and assignments at every hospital.' },
  { id: 'doctor.updateProfile', method: 'PUT', path: '/doctor-profiles/{doctorProfileId}', request: 'UpdateDoctorProfileRequest', response: 'DoctorProfileDto', positions: [CA, PA],
    summary: 'Edits a profile (client admin of a hospital the doctor works at, or the platform admin). Changing name, license number, qualifications or photo sends the other hospitals\' APPROVED approvals back to PENDING (all of them when the platform admin edits).' },
  { id: 'doctor.hospitalDoctors', method: 'GET', path: '/hospitals/{hospitalId}/doctors', request: 'HospitalDoctorQuery', response: 'HospitalDoctorDto[]', positions: [PA, CA],
    summary: 'Client admin (or the platform admin) lists the doctors assigned to this hospital with their approval here; PENDING ones oldest first, the rest by name.' },
  { id: 'doctor.review', method: 'POST', path: '/hospitals/{hospitalId}/doctor-profiles/{doctorProfileId}/review', request: 'ReviewDoctorRequest', response: 'DoctorApprovalDto', positions: [CA],
    summary: 'Client admin approves a doctor that is not approved yet (or reinstates a suspended one), rejects a draft or pending one, or suspends an approved one; this hospital only.' },
  { id: 'doctor.listAssignments', method: 'GET', path: '/doctor-profiles/{doctorProfileId}/assignments', response: 'DoctorAssignmentDto[]', positions: [CA, DH, DR],
    summary: 'All assignments of a doctor. A doctor sees all own hospitals; others see only their hospital.' },
  { id: 'doctor.listLeaves', method: 'GET', path: '/doctor-profiles/{doctorProfileId}/leaves', response: 'DoctorLeaveDto[]', positions: [PA, CA, DH, DR],
    summary: 'Leave days of a doctor.' },
  { id: 'doctor.addLeave', method: 'POST', path: '/hospitals/{hospitalId}/doctor-profiles/{doctorProfileId}/leaves', request: 'AddLeaveRequest', response: 'DoctorLeaveDto', positions: [CA],
    summary: 'Client admin adds a leave day at the hospital in the path; slots on that day become unavailable.' },
  { id: 'doctor.removeLeave', method: 'DELETE', path: '/doctor-leaves/{leaveId}', response: 'OkDto', positions: [CA],
    summary: 'Removes a leave day.' },

  // ---- booking: public directory ----
  { id: 'booking.listHospitals', method: 'GET', path: '/public/hospitals', response: 'HospitalDto[]', positions: 'PUBLIC',
    summary: 'Active hospitals for the patient website.' },
  { id: 'booking.getHospital', method: 'GET', path: '/public/hospitals/{hospitalId}', response: 'HospitalDto', positions: 'PUBLIC',
    summary: 'One active hospital for its public page.' },
  { id: 'booking.listDepartments', method: 'GET', path: '/public/hospitals/{hospitalId}/departments', response: 'DepartmentDto[]', positions: 'PUBLIC',
    summary: 'Departments of an active hospital.' },
  { id: 'booking.searchDoctors', method: 'GET', path: '/public/doctors', request: 'DoctorSearchQuery', response: 'DoctorSearchResultDto[]', positions: 'PUBLIC',
    summary: 'Searches APPROVED doctors with active assignments, sorted by next free time.' },
  { id: 'booking.getDoctor', method: 'GET', path: '/public/doctors/{doctorProfileId}', response: 'DoctorSearchResultDto', positions: 'PUBLIC',
    summary: 'One APPROVED doctor for the doctor page; others → 404 NOT_FOUND.' },
  { id: 'booking.availability', method: 'GET', path: '/public/assignments/{assignmentId}/availability', request: 'AvailabilityQuery', response: 'AvailabilityDto', positions: 'PUBLIC',
    summary: 'Slots or tokens of an assignment on a Nepal date within the next 14 days (leave days are empty).' },

  // ---- booking: holds and appointments ----
  { id: 'booking.createHold', method: 'POST', path: '/holds', request: 'CreateHoldRequest', response: 'SlotHoldDto', positions: [PT, RC],
    summary: 'Holds a slot for 5 minutes. Taken → 409 SLOT_TAKEN; doctor busy elsewhere → 409 DOCTOR_DOUBLE_BOOKED; non-approved doctor → 404 NOT_FOUND.' },
  { id: 'booking.releaseHold', method: 'DELETE', path: '/holds/{holdId}', response: 'OkDto', positions: [PT, RC],
    summary: 'Releases a hold early.' },
  { id: 'booking.confirm', method: 'POST', path: '/appointments', request: 'ConfirmBookingRequest', response: 'BookingResultDto', positions: [PT, RC],
    summary: 'Confirms a hold: creates the appointment, invoice and payment, queues SMS + WhatsApp. Expired hold → 409 HOLD_EXPIRED. CASH is staff only.' },
  { id: 'booking.getAppointment', method: 'GET', path: '/appointments/{appointmentId}', response: 'AppointmentDto', positions: [PT, CA, DH, RC, DR],
    summary: 'Gets an appointment (patients: own only).' },
  { id: 'booking.reschedule', method: 'POST', path: '/appointments/{appointmentId}/reschedule', request: 'RescheduleRequest', response: 'AppointmentDto', positions: [PT, RC],
    summary: 'Moves a BOOKED appointment to a newly held slot; payment carries over; notifies the patient.' },
  { id: 'booking.cancelPreview', method: 'GET', path: '/appointments/{appointmentId}/cancel-preview', response: 'CancelPreviewDto', positions: [PT, RC],
    summary: 'What cancelling now would refund under the hospital settings.' },
  { id: 'booking.cancel', method: 'POST', path: '/appointments/{appointmentId}/cancel', request: 'CancelRequest', response: 'CancelResultDto', positions: [PT, RC],
    summary: 'Cancels; refunds refundPercent of the paid amount if at least cancelBeforeHours before start; notifies the patient.' },
  { id: 'booking.checkIn', method: 'POST', path: '/appointments/{appointmentId}/check-in', response: 'AppointmentDto', positions: [RC],
    summary: 'Checks the patient in; allowed from any desk serving the department.' },
  { id: 'booking.setStatus', method: 'PUT', path: '/appointments/{appointmentId}/status', request: 'SetStatusRequest', response: 'AppointmentDto', positions: [RC, DR],
    summary: 'Sets the status, e.g. NO_SHOW.' },
  { id: 'booking.myAppointments', method: 'GET', path: '/me/appointments', request: 'MyAppointmentsQuery', response: 'PageResponse<AppointmentDto>', positions: [PT],
    summary: 'The patient\'s own appointments across hospitals.' },
  { id: 'booking.deskAppointments', method: 'GET', path: '/hospitals/{hospitalId}/desk-appointments', request: 'DeskAppointmentsQuery', response: 'PageResponse<AppointmentDto>', positions: [RC],
    summary: 'A day\'s appointments for the departments served by the receptionist\'s desks only.' },
  { id: 'booking.hospitalAppointments', method: 'GET', path: '/hospitals/{hospitalId}/appointments', request: 'HospitalAppointmentsQuery', response: 'PageResponse<AppointmentDto>', positions: [PA, CA],
    summary: 'Appointments of a whole hospital, newest first, by department, doctor, patient, status or period.' },
  { id: 'booking.departmentAppointments', method: 'GET', path: '/departments/{departmentId}/appointments', request: 'AppointmentQuery', response: 'PageResponse<AppointmentDto>', positions: [CA, DH],
    summary: 'Appointments of a department.' },
  { id: 'booking.doctorAppointments', method: 'GET', path: '/doctor-profiles/{doctorProfileId}/appointments', request: 'AppointmentQuery', response: 'PageResponse<AppointmentDto>', positions: [DR, DH],
    summary: 'A doctor\'s appointments; the doctor sees all own hospitals.' },
  { id: 'booking.queue', method: 'GET', path: '/assignments/{assignmentId}/queue', response: 'QueueStateDto', positions: [RC, DR],
    summary: 'Today\'s live queue of an assignment.' },
  { id: 'booking.callNext', method: 'POST', path: '/assignments/{assignmentId}/queue/next', response: 'QueueStateDto', positions: [RC, DR],
    summary: 'Calls the next checked-in patient (token / start order) and returns the queue.' },

  // ---- billing ----
  { id: 'billing.getInvoice', method: 'GET', path: '/invoices/{invoiceId}', response: 'InvoiceDetailDto', positions: [PA, PT, CA, RC, PH],
    summary: 'Invoice with payments and refunds (patients: own only).' },
  { id: 'billing.listInvoices', method: 'GET', path: '/hospitals/{hospitalId}/invoices', request: 'InvoiceQuery', response: 'PageResponse<InvoiceDto>', positions: [PA, CA, RC, PH],
    summary: 'Invoices of a hospital.' },
  { id: 'billing.recordPayment', method: 'POST', path: '/invoices/{invoiceId}/payments', request: 'RecordPaymentRequest', response: 'InvoiceDetailDto', positions: [RC, PH],
    summary: 'Records a desk or counter payment, usually CASH.' },
  { id: 'billing.refund', method: 'POST', path: '/invoices/{invoiceId}/refunds', request: 'RefundRequest', response: 'InvoiceDetailDto', positions: [CA, RC],
    summary: 'Refunds part or all of a payment.' },

  // ---- clinical ----
  { id: 'clinical.startVisit', method: 'POST', path: '/appointments/{appointmentId}/visit', response: 'VisitDto', positions: [DR],
    summary: 'Opens the visit for a checked-in appointment (→ IN_CONSULTATION); returns the open visit if one exists.' },
  { id: 'clinical.getVisit', method: 'GET', path: '/visits/{visitId}', response: 'VisitDetailDto', positions: [DR],
    summary: 'Everything the visit workspace shows.' },
  { id: 'clinical.recordVitals', method: 'PUT', path: '/visits/{visitId}/vitals', request: 'RecordVitalsRequest', response: 'VitalsDto', positions: [DR],
    summary: 'Records vitals.' },
  { id: 'clinical.saveNote', method: 'POST', path: '/visits/{visitId}/notes', request: 'SaveNoteRequest', response: 'ClinicalNoteDto', positions: [DR],
    summary: 'Saves the note as a new version; earlier versions are kept.' },
  { id: 'clinical.noteVersions', method: 'GET', path: '/visits/{visitId}/notes', response: 'ClinicalNoteDto[]', positions: [DR],
    summary: 'All note versions, newest first.' },
  { id: 'clinical.addDiagnosis', method: 'POST', path: '/visits/{visitId}/diagnoses', request: 'SaveDiagnosisRequest', response: 'DiagnosisDto', positions: [DR],
    summary: 'Adds a diagnosis.' },
  { id: 'clinical.savePrescription', method: 'PUT', path: '/visits/{visitId}/prescription', request: 'SavePrescriptionRequest', response: 'PrescriptionDto', positions: [DR],
    summary: 'Saves the prescription and creates or updates the PENDING medicine order for the hospital pharmacy. The visit\'s doctor may do this while the visit is open and after it is closed, until the order is DISPENSED (then VALIDATION).' },
  { id: 'clinical.orderLabs', method: 'POST', path: '/visits/{visitId}/lab-orders', request: 'OrderLabsRequest', response: 'LabOrderDto', positions: [DR],
    summary: 'Orders lab tests and adds LAB lines to the visit invoice.' },
  { id: 'clinical.resultLab', method: 'POST', path: '/lab-orders/{labOrderId}/result', request: 'ResultLabRequest', response: 'LabOrderDto', positions: [DR],
    summary: 'Enters the result of a lab order (→ RESULTED).' },
  { id: 'clinical.closeVisit', method: 'POST', path: '/visits/{visitId}/close', response: 'VisitDto', positions: [DR],
    summary: 'Closes the visit; the appointment becomes COMPLETED.' },
  { id: 'clinical.listLabTests', method: 'GET', path: '/hospitals/{hospitalId}/lab-tests', response: 'LabTestDto[]', positions: [PA, DR],
    summary: 'Lab tests the hospital offers, with prices.' },
  { id: 'clinical.patientHistory', method: 'GET', path: '/hospitals/{hospitalId}/patients/{patientId}/history', response: 'PatientHistoryDto', positions: [PA, DR],
    summary: 'A patient\'s history. A treating doctor (a non-cancelled appointment with the patient, at any hospital) gets every hospital\'s visits without consent; otherwise the asking hospital\'s visits, plus other hospitals only with an active consent granted to it. The platform admin gets that hospital\'s visits only. `access` says which rule applied. Audited.' },
  { id: 'clinical.myRecords', method: 'GET', path: '/me/records', response: 'PatientHistoryDto', positions: [PT],
    summary: 'The patient\'s own records across all hospitals.' },
  { id: 'clinical.listConsents', method: 'GET', path: '/me/consents', response: 'ConsentDto[]', positions: [PT],
    summary: 'The patient\'s consents.' },
  { id: 'clinical.grantConsent', method: 'POST', path: '/me/consents', request: 'GrantConsentRequest', response: 'ConsentDto', positions: [PT],
    summary: 'Lets a hospital read the patient\'s records from other hospitals.' },
  { id: 'clinical.revokeConsent', method: 'POST', path: '/me/consents/{consentId}/revoke', response: 'ConsentDto', positions: [PT],
    summary: 'Revokes a consent.' },

  // ---- pharmacy ----
  { id: 'pharmacy.listMedicines', method: 'GET', path: '/hospitals/{hospitalId}/medicines', response: 'MedicineDto[]', positions: [PA, PH, DR],
    summary: 'The hospital\'s medicine catalogue.' },
  { id: 'pharmacy.saveMedicine', method: 'POST', path: '/hospitals/{hospitalId}/medicines', request: 'SaveMedicineRequest', response: 'MedicineDto', positions: [PH],
    summary: 'Creates a medicine, or updates it when id is set.' },
  { id: 'pharmacy.listBatches', method: 'GET', path: '/hospitals/{hospitalId}/stock-batches', request: 'BatchQuery', response: 'StockBatchDto[]', positions: [PA, PH],
    summary: 'Stock batches, earliest expiry first.' },
  { id: 'pharmacy.receiveBatch', method: 'POST', path: '/hospitals/{hospitalId}/stock-batches', request: 'ReceiveBatchRequest', response: 'StockBatchDto', positions: [PH],
    summary: 'Receives a batch (RECEIVE movement).' },
  { id: 'pharmacy.adjustStock', method: 'POST', path: '/stock-batches/{batchId}/adjustments', request: 'AdjustStockRequest', response: 'StockBatchDto', positions: [PH],
    summary: 'Corrects stock or writes off expired units (ADJUST / EXPIRE movement); stock never goes below 0.' },
  { id: 'pharmacy.movements', method: 'GET', path: '/hospitals/{hospitalId}/stock-movements', request: 'MovementQuery', response: 'PageResponse<StockMovementDto>', positions: [PA, PH],
    summary: 'Stock movements, newest first.' },
  { id: 'pharmacy.orders', method: 'GET', path: '/hospitals/{hospitalId}/medicine-orders', request: 'MedicineOrderQuery', response: 'MedicineOrderDto[]', positions: [PA, PH],
    summary: 'Dispense queue (PENDING orders by default).' },
  { id: 'pharmacy.dispense', method: 'POST', path: '/medicine-orders/{orderId}/dispense', response: 'DispenseResultDto', positions: [PH],
    summary: 'Dispenses an order first-expiry-first-out and creates a MEDICINE invoice.' },
  { id: 'pharmacy.dispenseOverCounter', method: 'POST', path: '/hospitals/{hospitalId}/dispenses', request: 'DispenseOverCounterRequest', response: 'DispenseResultDto', positions: [PH],
    summary: 'Over-the-counter sale. A prescriptionRequired medicine without a covering prescription line → 422 PRESCRIPTION_REQUIRED.' },

  // ---- admin ----
  { id: 'admin.auditLog', method: 'GET', path: '/hospitals/{hospitalId}/audit-logs', request: 'AuditQuery', response: 'PageResponse<AuditLogDto>', positions: [PA, CA],
    summary: 'Audit log of one hospital, newest first (client admin: own hospital only).' },
  { id: 'admin.platformAuditLog', method: 'GET', path: '/audit-logs', request: 'PlatformAuditQuery', response: 'PageResponse<AuditLogDto>', positions: [PA],
    summary: 'Platform-wide audit log, newest first, including entries without a hospital (e.g. refused logins).' },
  { id: 'admin.notifications', method: 'GET', path: '/notifications', request: 'NotificationQuery', response: 'PageResponse<NotificationDto>', positions: [PA],
    summary: 'SMS / WhatsApp outbox, newest first.' },
  { id: 'admin.departmentOverview', method: 'GET', path: '/departments/{departmentId}/overview', request: 'ReportQuery', response: 'DepartmentOverviewDto', positions: [CA, DH],
    summary: 'What happens in a department: today\'s queue, the period per day and per doctor, revenue and no-show rate. Head of that department or the client admin.' },
  { id: 'admin.report', method: 'GET', path: '/hospitals/{hospitalId}/reports', request: 'ReportQuery', response: 'ReportDto', positions: [PA, CA],
    summary: 'Appointments by department and doctor, revenue by method and no-show rate for a period (client admin: own hospital only).' },
  { id: 'admin.resetDemo', method: 'POST', path: '/admin/reset-demo', response: 'OkDto', positions: [PA],
    summary: 'Re-seeds the demo data (mock backend only; the Java backend may return 404).' },

  // ---- patients ----
  { id: 'patients.search', method: 'GET', path: '/hospitals/{hospitalId}/patients', request: 'PatientSearchQuery', response: 'PageResponse<PatientDto>', positions: [PA, RC, DR, PH],
    summary: 'Staff look-up of patients by phone or name from a hospital (audited). Patient accounts are global; the path names the asking hospital. The platform admin gets only patients known at that hospital, and all of them when no phone or name is given.' },
  { id: 'patients.create', method: 'POST', path: '/hospitals/{hospitalId}/patients', request: 'CreatePatientRequest', response: 'PatientDto', positions: [RC],
    summary: 'Registers a patient at a hospital desk. Phone already registered → 422 VALIDATION.' },
  { id: 'patients.get', method: 'GET', path: '/hospitals/{hospitalId}/patients/{patientId}', response: 'PatientDto', positions: [PA, RC, DR, PH],
    summary: 'Gets a patient from a hospital (audited). Only patients with an appointment, visit, invoice or medicine order at that hospital are returned; anyone else is 404 NOT_FOUND.' },
  { id: 'patients.me', method: 'GET', path: '/me/patient', response: 'PatientDto', positions: [PT],
    summary: 'The logged-in patient\'s own details.' },
  { id: 'patients.updateMe', method: 'PUT', path: '/me/patient', request: 'UpdatePatientRequest', response: 'PatientDto', positions: [PT],
    summary: 'The patient edits name, date of birth and gender.' },

  // ---- partners (hospital / clinic onboarding) ----
  { id: 'partners.submit', method: 'POST', path: '/public/partner-requests', request: 'SubmitPartnerRequest', response: 'PartnerSubmittedDto', positions: 'PUBLIC',
    summary: 'A hospital or clinic asks to join: organization details, address (line 1, country, state, city), contacts and plan. Returns a reference. An open (not rejected) request with the same registration number → 422 VALIDATION.' },
  { id: 'partners.list', method: 'GET', path: '/partner-requests', request: 'PartnerRequestQuery', response: 'PartnerRequestDto[]', positions: [PA],
    summary: 'Platform admin review queue of onboarding requests, newest first.' },
  { id: 'partners.get', method: 'GET', path: '/partner-requests/{requestId}', response: 'PartnerRequestDto', positions: [PA],
    summary: 'One onboarding request.' },
  { id: 'partners.setStatus', method: 'POST', path: '/partner-requests/{requestId}/status', request: 'SetPartnerStatusRequest', response: 'PartnerRequestDto', positions: [PA],
    summary: 'Moves a new request to IN_REVIEW, or rejects an open one (note required). Closed requests → 422 VALIDATION.' },
  { id: 'partners.approve', method: 'POST', path: '/partner-requests/{requestId}/approve', request: 'ApprovePartnerRequest', response: 'ApprovePartnerResultDto', positions: [PA],
    summary: 'Approves an open request: creates the hospital from its details, completed by the approver (address, profile, contacts, time zone), plus the first CLIENT_ADMIN (same rules as hospital.create) and links it to the request.' },

  // ---- countries (registration rules per country) ----
  { id: 'countries.list', method: 'GET', path: '/public/countries', response: 'CountryConfigDto[]', positions: 'PUBLIC',
    summary: 'Country configurations: registration and licensing fields organizations fill in, and whether addresses need a state. `DEFAULT` applies to every country without its own entry. Public, so forms can show the right fields.' },
  { id: 'countries.save', method: 'PUT', path: '/countries/{code}', request: 'SaveCountryConfigRequest', response: 'CountryConfigDto', positions: [PA],
    summary: 'Creates or replaces a country configuration (audited). Invalid code, a name or alias used by another country, duplicate field keys or a bad pattern → 422 VALIDATION. Hospitals keep their values; fields a country no longer has are dropped on their next edit.' },
  { id: 'countries.remove', method: 'DELETE', path: '/countries/{code}', response: 'OkDto', positions: [PA],
    summary: 'Removes a country configuration; that country then uses `DEFAULT` (audited). `DEFAULT` cannot be removed → 422 VALIDATION.' },

  // ---- subscription plans ----
  { id: 'plans.list', method: 'GET', path: '/subscription-plans', response: 'SubscriptionPlanDto[]', positions: [PA],
    summary: 'Subscription plans: active first, then by monthly price. Each carries the lengths it can be chosen for and how many hospitals hold it.' },
  { id: 'plans.listPublic', method: 'GET', path: '/public/subscription-plans', response: 'PublicPlanDto[]', positions: 'PUBLIC',
    summary: 'Plans for the public partner pages: active ones with `showOnPartnerPage`, by monthly price (unpriced last). The partner page shows the first three.' },
  { id: 'plans.create', method: 'POST', path: '/subscription-plans', request: 'SaveSubscriptionPlanRequest', response: 'SubscriptionPlanDto', positions: [PA],
    summary: 'Creates a plan (audited). Missing or duplicate name, no length, or a length outside 1, 3, 6, 12, 24, 36 months → 422 VALIDATION.' },
  { id: 'plans.update', method: 'PUT', path: '/subscription-plans/{planId}', request: 'SaveSubscriptionPlanRequest', response: 'SubscriptionPlanDto', positions: [PA],
    summary: 'Replaces a plan\'s name, description, price and lengths (audited); its active flag stays. Hospitals keep the subscription they hold; the change applies to new choices.' },
  { id: 'plans.remove', method: 'DELETE', path: '/subscription-plans/{planId}', response: 'OkDto', positions: [PA],
    summary: 'Deletes a plan no hospital holds (audited); one in use → 422 VALIDATION (deactivate it instead).' },
  { id: 'plans.activate', method: 'POST', path: '/subscription-plans/{planId}/activate', response: 'SubscriptionPlanDto', positions: [PA],
    summary: 'Makes an inactive plan choosable again (audited). Already active → 422 VALIDATION.' },
  { id: 'plans.deactivate', method: 'POST', path: '/subscription-plans/{planId}/deactivate', request: 'ConfirmPasswordRequest', response: 'SubscriptionPlanDto', positions: [PA],
    summary: 'Stops a plan from being chosen after the caller re-enters their password (audited). Hospitals that hold it keep it. Wrong password → 422 VALIDATION on `password`.' },
] as const satisfies readonly EndpointDef[];

/** The registry keyed by endpoint id. */
export const ENDPOINTS: Record<string, EndpointDef> = Object.fromEntries(ENDPOINT_LIST.map((e) => [e.id, e]));
