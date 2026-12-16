// Single source of truth for the HTTP API. The typed client (src/api), the mock backend and
// docs/api-contract.md (npm run api-doc) are all derived from this list.
// Keep this file free of runtime imports: scripts/api-doc.mjs transpiles and evaluates it on its own.
import type { Role } from '../dto/common';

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
  /** Roles allowed to call it, or `'PUBLIC'` for no authentication. */
  roles: readonly Role[] | 'PUBLIC';
  summary: string;
}

const PA: Role = 'PLATFORM_ADMIN';
const CA: Role = 'CLIENT_ADMIN';
const DH: Role = 'DEPT_HEAD';
const RC: Role = 'RECEPTIONIST';
const DR: Role = 'DOCTOR';
const PH: Role = 'PHARMACIST';
const PT: Role = 'PATIENT';
/** Every role that works inside a hospital. */
const STAFF: readonly Role[] = [CA, DH, RC, DR, PH];
const ANY: readonly Role[] = [PA, ...STAFF, PT];

export const ENDPOINT_LIST = [
  // ---- auth ----
  { id: 'auth.staffLogin', method: 'POST', path: '/auth/staff/login', request: 'StaffLoginRequest', response: 'SessionDto', roles: 'PUBLIC',
    summary: 'Staff login with username, password and device id. Unregistered or blocked device → 403 DEVICE_NOT_REGISTERED / DEVICE_BLOCKED (audited). Wrong credentials → 401 UNAUTHENTICATED.' },
  { id: 'auth.patientRequestOtp', method: 'POST', path: '/auth/patient/otp', request: 'PatientOtpRequest', response: 'OtpSentDto', roles: 'PUBLIC',
    summary: 'Sends a one-time password by SMS to a patient phone.' },
  { id: 'auth.patientVerifyOtp', method: 'POST', path: '/auth/patient/otp/verify', request: 'PatientOtpVerifyRequest', response: 'SessionDto', roles: 'PUBLIC',
    summary: 'Verifies the OTP and logs the patient in; creates the patient account on first login. Patients may log in from any device.' },
  { id: 'auth.me', method: 'GET', path: '/auth/me', response: 'SessionDto', roles: ANY,
    summary: 'Returns the current session.' },
  { id: 'auth.logout', method: 'POST', path: '/auth/logout', response: 'OkDto', roles: ANY,
    summary: 'Ends the current session.' },

  // ---- devices ----
  { id: 'devices.list', method: 'GET', path: '/hospitals/{hospitalId}/devices', request: 'DeviceQuery', response: 'DeviceDto[]', roles: [PA, CA],
    summary: 'Lists the staff devices of a hospital (client admin: own hospital only).' },
  { id: 'devices.register', method: 'POST', path: '/hospitals/{hospitalId}/devices', request: 'RegisterDeviceRequest', response: 'DeviceDto', roles: [PA],
    summary: 'Platform admin registers a device so the listed staff can log in from it.' },
  { id: 'devices.block', method: 'POST', path: '/devices/{deviceId}/block', response: 'DeviceDto', roles: [PA],
    summary: 'Platform admin blocks a device; logins from it fail with 403 DEVICE_BLOCKED.' },
  { id: 'devices.unblock', method: 'POST', path: '/devices/{deviceId}/unblock', response: 'DeviceDto', roles: [PA],
    summary: 'Platform admin lifts a block: the device is ACTIVE again at every hospital where it was blocked.' },
  { id: 'devices.setUsers', method: 'PUT', path: '/hospitals/{hospitalId}/devices/{deviceId}/users', request: 'SetDeviceUsersRequest', response: 'DeviceDto', roles: [PA, CA],
    summary: 'Sets which staff of the hospital use a device. Client admin: only a device that is ACTIVE at their own hospital and only members of that hospital; adds no new machine.' },
  { id: 'devices.requestChange', method: 'POST', path: '/hospitals/{hospitalId}/device-change-requests', request: 'CreateDeviceChangeRequest', response: 'DeviceChangeRequestDto', roles: [CA],
    summary: 'Client admin asks, on behalf of a staff member (who may have lost their device), to move that member\'s login to a new device. Reviewed by the platform admin.' },
  { id: 'devices.listChangeRequests', method: 'GET', path: '/hospitals/{hospitalId}/device-change-requests', request: 'DeviceChangeQuery', response: 'DeviceChangeRequestDto[]', roles: [PA, CA],
    summary: 'Lists the device change requests of a hospital (client admin: own hospital only).' },
  { id: 'devices.listAll', method: 'GET', path: '/devices', request: 'DeviceQuery', response: 'DeviceDto[]', roles: [PA],
    summary: 'Platform admin lists the staff devices of every hospital.' },
  { id: 'devices.listAllChangeRequests', method: 'GET', path: '/device-change-requests', request: 'DeviceChangeQuery', response: 'DeviceChangeRequestDto[]', roles: [PA],
    summary: 'Platform admin lists the device change requests of every hospital (the review queue).' },
  { id: 'devices.reviewChange', method: 'POST', path: '/device-change-requests/{requestId}/review', request: 'ReviewDeviceChangeRequest', response: 'DeviceChangeRequestDto', roles: [PA],
    summary: 'Platform admin approves (registers the new device, retires the old) or rejects a device change.' },

  // ---- hospital ----
  { id: 'hospital.create', method: 'POST', path: '/hospitals', request: 'CreateHospitalRequest', response: 'CreateHospitalResultDto', roles: [PA],
    summary: 'Creates a hospital and its first CLIENT_ADMIN user.' },
  { id: 'hospital.list', method: 'GET', path: '/hospitals', response: 'HospitalDto[]', roles: [PA],
    summary: 'Lists all hospitals, active or not.' },
  { id: 'hospital.get', method: 'GET', path: '/hospitals/{hospitalId}', response: 'HospitalDto', roles: [PA, ...STAFF],
    summary: 'Gets a hospital. Staff: own hospitals only (403 TENANT_FORBIDDEN).' },
  { id: 'hospital.updateSettings', method: 'PUT', path: '/hospitals/{hospitalId}/settings', request: 'UpdateHospitalSettingsRequest', response: 'HospitalDto', roles: [PA, CA],
    summary: 'Changes cancellation window and refund percent.' },
  { id: 'hospital.listDepartments', method: 'GET', path: '/hospitals/{hospitalId}/departments', response: 'DepartmentDto[]', roles: [PA, ...STAFF],
    summary: 'Lists the departments of a hospital.' },
  { id: 'hospital.createDepartment', method: 'POST', path: '/hospitals/{hospitalId}/departments', request: 'CreateDepartmentRequest', response: 'DepartmentDto', roles: [CA],
    summary: 'Creates a department.' },
  { id: 'hospital.appointHead', method: 'PUT', path: '/hospitals/{hospitalId}/departments/{departmentId}/head', request: 'AppointHeadRequest', response: 'DepartmentDto', roles: [CA],
    summary: 'Appoints or changes the department head; grants DEPT_HEAD to the new head and removes it from the old one if they head nothing else.' },
  { id: 'hospital.listDesks', method: 'GET', path: '/hospitals/{hospitalId}/desks', response: 'ReceptionDeskDto[]', roles: [CA, DH, RC],
    summary: 'Lists reception desks with the departments they serve.' },
  { id: 'hospital.createDesk', method: 'POST', path: '/hospitals/{hospitalId}/desks', request: 'CreateDeskRequest', response: 'ReceptionDeskDto', roles: [CA],
    summary: 'Creates a reception desk with no department links (department heads add them).' },
  { id: 'hospital.updateDesk', method: 'PUT', path: '/hospitals/{hospitalId}/desks/{deskId}', request: 'UpdateDeskRequest', response: 'ReceptionDeskDto', roles: [CA],
    summary: 'Renames a reception desk.' },
  { id: 'hospital.setDeskDepartments', method: 'PUT', path: '/hospitals/{hospitalId}/desks/{deskId}/departments', request: 'SetDeskDepartmentsRequest', response: 'ReceptionDeskDto', roles: [DH],
    summary: 'Department head sets which of their own departments the desk serves; links to departments they do not head stay unchanged, and trying to change them → 403 FORBIDDEN.' },
  { id: 'hospital.listStaff', method: 'GET', path: '/hospitals/{hospitalId}/staff', response: 'StaffDto[]', roles: [PA, CA, DH],
    summary: 'Lists the staff of a hospital.' },
  { id: 'hospital.createStaff', method: 'POST', path: '/hospitals/{hospitalId}/staff', request: 'CreateStaffRequest', response: 'CreateStaffResultDto', roles: [CA],
    summary: 'Creates a staff user with roles in this hospital; for a doctor whose profile already has a login it attaches that login instead (created=false).' },
  { id: 'hospital.updateStaff', method: 'PATCH', path: '/hospitals/{hospitalId}/staff/{userId}', request: 'UpdateStaffRequest', response: 'StaffDto', roles: [CA],
    summary: 'Changes a staff member\'s name, roles or active flag.' },
  { id: 'hospital.assignDesks', method: 'PUT', path: '/hospitals/{hospitalId}/staff/{userId}/desks', request: 'AssignDesksRequest', response: 'StaffDto', roles: [CA],
    summary: 'Sets the desks a receptionist works at (several allowed).' },

  // ---- doctor ----
  { id: 'doctor.listForDepartment', method: 'GET', path: '/departments/{departmentId}/doctors', response: 'DepartmentDoctorDto[]', roles: [CA, DH, RC],
    summary: 'Lists the doctors of a department with their assignment there.' },
  { id: 'doctor.createProfile', method: 'POST', path: '/departments/{departmentId}/doctors', request: 'CreateDoctorProfileRequest', response: 'DepartmentDoctorDto', roles: [DH],
    summary: 'Creates a doctor profile, a DRAFT approval at the department\'s hospital and an inactive assignment. Existing license number → 422 VALIDATION.' },
  { id: 'doctor.linkExisting', method: 'POST', path: '/departments/{departmentId}/doctors/link', request: 'LinkDoctorRequest', response: 'DepartmentDoctorDto', roles: [DH],
    summary: 'Links an existing profile to the department with an inactive assignment; adds a DRAFT approval if the doctor has none at this hospital yet.' },
  { id: 'doctor.upsertAssignment', method: 'PUT', path: '/departments/{departmentId}/doctors/{doctorProfileId}/assignment', request: 'UpsertAssignmentRequest', response: 'DoctorAssignmentDto', roles: [DH],
    summary: 'Sets fee, booking mode, weekly schedule and active flag; changes go live at once.' },
  { id: 'doctor.getProfile', method: 'GET', path: '/doctor-profiles/{doctorProfileId}', response: 'DoctorProfileDto', roles: [...STAFF],
    summary: 'Gets a doctor profile.' },
  { id: 'doctor.findByLicense', method: 'GET', path: '/doctor-profiles/by-license/{licenseNumber}', response: 'DoctorProfileDto', roles: [DH],
    summary: 'Finds a profile by license number before linking; 404 NOT_FOUND if none.' },
  { id: 'doctor.updateProfile', method: 'PUT', path: '/doctor-profiles/{doctorProfileId}', request: 'UpdateDoctorProfileRequest', response: 'DoctorProfileDto', roles: [DH],
    summary: 'Edits a profile; changing name, license number, qualifications or photo sends every hospital\'s APPROVED approval back to PENDING.' },
  { id: 'doctor.submit', method: 'POST', path: '/hospitals/{hospitalId}/doctor-profiles/{doctorProfileId}/submit', response: 'DoctorApprovalDto', roles: [DH],
    summary: 'Head of a department of this hospital submits a DRAFT or REJECTED doctor for the client admin\'s approval (→ PENDING at this hospital only).' },
  { id: 'doctor.hospitalDoctors', method: 'GET', path: '/hospitals/{hospitalId}/doctors', request: 'HospitalDoctorQuery', response: 'HospitalDoctorDto[]', roles: [CA],
    summary: 'Client admin lists the doctors assigned to this hospital with their approval here; PENDING ones oldest first, the rest by name.' },
  { id: 'doctor.review', method: 'POST', path: '/hospitals/{hospitalId}/doctor-profiles/{doctorProfileId}/review', request: 'ReviewDoctorRequest', response: 'DoctorApprovalDto', roles: [CA],
    summary: 'Client admin approves or rejects a PENDING doctor, suspends an APPROVED one or reinstates a SUSPENDED one, for this hospital only.' },
  { id: 'doctor.listAssignments', method: 'GET', path: '/doctor-profiles/{doctorProfileId}/assignments', response: 'DoctorAssignmentDto[]', roles: [CA, DH, DR],
    summary: 'All assignments of a doctor. A doctor sees all own hospitals; others see only their hospital.' },
  { id: 'doctor.listLeaves', method: 'GET', path: '/doctor-profiles/{doctorProfileId}/leaves', response: 'DoctorLeaveDto[]', roles: [CA, DH, DR],
    summary: 'Leave days of a doctor.' },
  { id: 'doctor.addLeave', method: 'POST', path: '/hospitals/{hospitalId}/doctor-profiles/{doctorProfileId}/leaves', request: 'AddLeaveRequest', response: 'DoctorLeaveDto', roles: [DH],
    summary: 'Adds a leave day at the hospital in the path (the head\'s hospital); slots on that day become unavailable.' },
  { id: 'doctor.removeLeave', method: 'DELETE', path: '/doctor-leaves/{leaveId}', response: 'OkDto', roles: [DH],
    summary: 'Removes a leave day.' },

  // ---- booking: public directory ----
  { id: 'booking.listHospitals', method: 'GET', path: '/public/hospitals', response: 'HospitalDto[]', roles: 'PUBLIC',
    summary: 'Active hospitals for the patient website.' },
  { id: 'booking.getHospital', method: 'GET', path: '/public/hospitals/{hospitalId}', response: 'HospitalDto', roles: 'PUBLIC',
    summary: 'One active hospital for its public page.' },
  { id: 'booking.listDepartments', method: 'GET', path: '/public/hospitals/{hospitalId}/departments', response: 'DepartmentDto[]', roles: 'PUBLIC',
    summary: 'Departments of an active hospital.' },
  { id: 'booking.searchDoctors', method: 'GET', path: '/public/doctors', request: 'DoctorSearchQuery', response: 'DoctorSearchResultDto[]', roles: 'PUBLIC',
    summary: 'Searches APPROVED doctors with active assignments, sorted by next free time.' },
  { id: 'booking.getDoctor', method: 'GET', path: '/public/doctors/{doctorProfileId}', response: 'DoctorSearchResultDto', roles: 'PUBLIC',
    summary: 'One APPROVED doctor for the doctor page; others → 404 NOT_FOUND.' },
  { id: 'booking.availability', method: 'GET', path: '/public/assignments/{assignmentId}/availability', request: 'AvailabilityQuery', response: 'AvailabilityDto', roles: 'PUBLIC',
    summary: 'Slots or tokens of an assignment on a Nepal date within the next 14 days (leave days are empty).' },

  // ---- booking: holds and appointments ----
  { id: 'booking.createHold', method: 'POST', path: '/holds', request: 'CreateHoldRequest', response: 'SlotHoldDto', roles: [PT, RC],
    summary: 'Holds a slot for 5 minutes. Taken → 409 SLOT_TAKEN; doctor busy elsewhere → 409 DOCTOR_DOUBLE_BOOKED; non-approved doctor → 404 NOT_FOUND.' },
  { id: 'booking.releaseHold', method: 'DELETE', path: '/holds/{holdId}', response: 'OkDto', roles: [PT, RC],
    summary: 'Releases a hold early.' },
  { id: 'booking.confirm', method: 'POST', path: '/appointments', request: 'ConfirmBookingRequest', response: 'BookingResultDto', roles: [PT, RC],
    summary: 'Confirms a hold: creates the appointment, invoice and payment, queues SMS + WhatsApp. Expired hold → 409 HOLD_EXPIRED. CASH is staff only.' },
  { id: 'booking.getAppointment', method: 'GET', path: '/appointments/{appointmentId}', response: 'AppointmentDto', roles: [PT, CA, DH, RC, DR],
    summary: 'Gets an appointment (patients: own only).' },
  { id: 'booking.reschedule', method: 'POST', path: '/appointments/{appointmentId}/reschedule', request: 'RescheduleRequest', response: 'AppointmentDto', roles: [PT, RC],
    summary: 'Moves a BOOKED appointment to a newly held slot; payment carries over; notifies the patient.' },
  { id: 'booking.cancelPreview', method: 'GET', path: '/appointments/{appointmentId}/cancel-preview', response: 'CancelPreviewDto', roles: [PT, RC],
    summary: 'What cancelling now would refund under the hospital settings.' },
  { id: 'booking.cancel', method: 'POST', path: '/appointments/{appointmentId}/cancel', request: 'CancelRequest', response: 'CancelResultDto', roles: [PT, RC],
    summary: 'Cancels; refunds refundPercent of the paid amount if at least cancelBeforeHours before start; notifies the patient.' },
  { id: 'booking.checkIn', method: 'POST', path: '/appointments/{appointmentId}/check-in', response: 'AppointmentDto', roles: [RC],
    summary: 'Checks the patient in; allowed from any desk serving the department.' },
  { id: 'booking.setStatus', method: 'PUT', path: '/appointments/{appointmentId}/status', request: 'SetStatusRequest', response: 'AppointmentDto', roles: [RC, DR],
    summary: 'Sets the status, e.g. NO_SHOW.' },
  { id: 'booking.myAppointments', method: 'GET', path: '/me/appointments', request: 'MyAppointmentsQuery', response: 'PageResponse<AppointmentDto>', roles: [PT],
    summary: 'The patient\'s own appointments across hospitals.' },
  { id: 'booking.deskAppointments', method: 'GET', path: '/hospitals/{hospitalId}/desk-appointments', request: 'DeskAppointmentsQuery', response: 'PageResponse<AppointmentDto>', roles: [RC],
    summary: 'A day\'s appointments for the departments served by the receptionist\'s desks only.' },
  { id: 'booking.departmentAppointments', method: 'GET', path: '/departments/{departmentId}/appointments', request: 'AppointmentQuery', response: 'PageResponse<AppointmentDto>', roles: [CA, DH],
    summary: 'Appointments of a department.' },
  { id: 'booking.doctorAppointments', method: 'GET', path: '/doctor-profiles/{doctorProfileId}/appointments', request: 'AppointmentQuery', response: 'PageResponse<AppointmentDto>', roles: [DR, DH],
    summary: 'A doctor\'s appointments; the doctor sees all own hospitals.' },
  { id: 'booking.queue', method: 'GET', path: '/assignments/{assignmentId}/queue', response: 'QueueStateDto', roles: [RC, DR],
    summary: 'Today\'s live queue of an assignment.' },
  { id: 'booking.callNext', method: 'POST', path: '/assignments/{assignmentId}/queue/next', response: 'QueueStateDto', roles: [RC, DR],
    summary: 'Calls the next checked-in patient (token / start order) and returns the queue.' },

  // ---- billing ----
  { id: 'billing.getInvoice', method: 'GET', path: '/invoices/{invoiceId}', response: 'InvoiceDetailDto', roles: [PT, CA, RC, PH],
    summary: 'Invoice with payments and refunds (patients: own only).' },
  { id: 'billing.listInvoices', method: 'GET', path: '/hospitals/{hospitalId}/invoices', request: 'InvoiceQuery', response: 'PageResponse<InvoiceDto>', roles: [CA, RC, PH],
    summary: 'Invoices of a hospital.' },
  { id: 'billing.recordPayment', method: 'POST', path: '/invoices/{invoiceId}/payments', request: 'RecordPaymentRequest', response: 'InvoiceDetailDto', roles: [RC, PH],
    summary: 'Records a desk or counter payment, usually CASH.' },
  { id: 'billing.refund', method: 'POST', path: '/invoices/{invoiceId}/refunds', request: 'RefundRequest', response: 'InvoiceDetailDto', roles: [CA, RC],
    summary: 'Refunds part or all of a payment.' },

  // ---- clinical ----
  { id: 'clinical.startVisit', method: 'POST', path: '/appointments/{appointmentId}/visit', response: 'VisitDto', roles: [DR],
    summary: 'Opens the visit for a checked-in appointment (→ IN_CONSULTATION); returns the open visit if one exists.' },
  { id: 'clinical.getVisit', method: 'GET', path: '/visits/{visitId}', response: 'VisitDetailDto', roles: [DR],
    summary: 'Everything the visit workspace shows.' },
  { id: 'clinical.recordVitals', method: 'PUT', path: '/visits/{visitId}/vitals', request: 'RecordVitalsRequest', response: 'VitalsDto', roles: [DR],
    summary: 'Records vitals.' },
  { id: 'clinical.saveNote', method: 'POST', path: '/visits/{visitId}/notes', request: 'SaveNoteRequest', response: 'ClinicalNoteDto', roles: [DR],
    summary: 'Saves the note as a new version; earlier versions are kept.' },
  { id: 'clinical.noteVersions', method: 'GET', path: '/visits/{visitId}/notes', response: 'ClinicalNoteDto[]', roles: [DR],
    summary: 'All note versions, newest first.' },
  { id: 'clinical.addDiagnosis', method: 'POST', path: '/visits/{visitId}/diagnoses', request: 'SaveDiagnosisRequest', response: 'DiagnosisDto', roles: [DR],
    summary: 'Adds a diagnosis.' },
  { id: 'clinical.savePrescription', method: 'PUT', path: '/visits/{visitId}/prescription', request: 'SavePrescriptionRequest', response: 'PrescriptionDto', roles: [DR],
    summary: 'Saves the prescription and creates or updates the PENDING medicine order for the hospital pharmacy. The visit\'s doctor may do this while the visit is open and after it is closed, until the order is DISPENSED (then VALIDATION).' },
  { id: 'clinical.orderLabs', method: 'POST', path: '/visits/{visitId}/lab-orders', request: 'OrderLabsRequest', response: 'LabOrderDto', roles: [DR],
    summary: 'Orders lab tests and adds LAB lines to the visit invoice.' },
  { id: 'clinical.resultLab', method: 'POST', path: '/lab-orders/{labOrderId}/result', request: 'ResultLabRequest', response: 'LabOrderDto', roles: [DR],
    summary: 'Enters the result of a lab order (→ RESULTED).' },
  { id: 'clinical.closeVisit', method: 'POST', path: '/visits/{visitId}/close', response: 'VisitDto', roles: [DR],
    summary: 'Closes the visit; the appointment becomes COMPLETED.' },
  { id: 'clinical.listLabTests', method: 'GET', path: '/hospitals/{hospitalId}/lab-tests', response: 'LabTestDto[]', roles: [DR],
    summary: 'Lab tests the hospital offers, with prices.' },
  { id: 'clinical.patientHistory', method: 'GET', path: '/hospitals/{hospitalId}/patients/{patientId}/history', response: 'PatientHistoryDto', roles: [DR],
    summary: 'A patient\'s history. A treating doctor (a non-cancelled appointment with the patient, at any hospital) gets every hospital\'s visits without consent; otherwise the asking hospital\'s visits, plus other hospitals only with an active consent granted to it. `access` says which rule applied. Audited.' },
  { id: 'clinical.myRecords', method: 'GET', path: '/me/records', response: 'PatientHistoryDto', roles: [PT],
    summary: 'The patient\'s own records across all hospitals.' },
  { id: 'clinical.listConsents', method: 'GET', path: '/me/consents', response: 'ConsentDto[]', roles: [PT],
    summary: 'The patient\'s consents.' },
  { id: 'clinical.grantConsent', method: 'POST', path: '/me/consents', request: 'GrantConsentRequest', response: 'ConsentDto', roles: [PT],
    summary: 'Lets a hospital read the patient\'s records from other hospitals.' },
  { id: 'clinical.revokeConsent', method: 'POST', path: '/me/consents/{consentId}/revoke', response: 'ConsentDto', roles: [PT],
    summary: 'Revokes a consent.' },

  // ---- pharmacy ----
  { id: 'pharmacy.listMedicines', method: 'GET', path: '/hospitals/{hospitalId}/medicines', response: 'MedicineDto[]', roles: [PH, DR],
    summary: 'The hospital\'s medicine catalogue.' },
  { id: 'pharmacy.saveMedicine', method: 'POST', path: '/hospitals/{hospitalId}/medicines', request: 'SaveMedicineRequest', response: 'MedicineDto', roles: [PH],
    summary: 'Creates a medicine, or updates it when id is set.' },
  { id: 'pharmacy.listBatches', method: 'GET', path: '/hospitals/{hospitalId}/stock-batches', request: 'BatchQuery', response: 'StockBatchDto[]', roles: [PH],
    summary: 'Stock batches, earliest expiry first.' },
  { id: 'pharmacy.receiveBatch', method: 'POST', path: '/hospitals/{hospitalId}/stock-batches', request: 'ReceiveBatchRequest', response: 'StockBatchDto', roles: [PH],
    summary: 'Receives a batch (RECEIVE movement).' },
  { id: 'pharmacy.adjustStock', method: 'POST', path: '/stock-batches/{batchId}/adjustments', request: 'AdjustStockRequest', response: 'StockBatchDto', roles: [PH],
    summary: 'Corrects stock or writes off expired units (ADJUST / EXPIRE movement); stock never goes below 0.' },
  { id: 'pharmacy.movements', method: 'GET', path: '/hospitals/{hospitalId}/stock-movements', request: 'MovementQuery', response: 'PageResponse<StockMovementDto>', roles: [PH],
    summary: 'Stock movements, newest first.' },
  { id: 'pharmacy.orders', method: 'GET', path: '/hospitals/{hospitalId}/medicine-orders', request: 'MedicineOrderQuery', response: 'MedicineOrderDto[]', roles: [PH],
    summary: 'Dispense queue (PENDING orders by default).' },
  { id: 'pharmacy.dispense', method: 'POST', path: '/medicine-orders/{orderId}/dispense', response: 'DispenseResultDto', roles: [PH],
    summary: 'Dispenses an order first-expiry-first-out and creates a MEDICINE invoice.' },
  { id: 'pharmacy.dispenseOverCounter', method: 'POST', path: '/hospitals/{hospitalId}/dispenses', request: 'DispenseOverCounterRequest', response: 'DispenseResultDto', roles: [PH],
    summary: 'Over-the-counter sale. A prescriptionRequired medicine without a covering prescription line → 422 PRESCRIPTION_REQUIRED.' },

  // ---- admin ----
  { id: 'admin.auditLog', method: 'GET', path: '/hospitals/{hospitalId}/audit-logs', request: 'AuditQuery', response: 'PageResponse<AuditLogDto>', roles: [PA, CA],
    summary: 'Audit log of one hospital, newest first (client admin: own hospital only).' },
  { id: 'admin.platformAuditLog', method: 'GET', path: '/audit-logs', request: 'PlatformAuditQuery', response: 'PageResponse<AuditLogDto>', roles: [PA],
    summary: 'Platform-wide audit log, newest first, including entries without a hospital (e.g. refused logins).' },
  { id: 'admin.notifications', method: 'GET', path: '/notifications', request: 'NotificationQuery', response: 'PageResponse<NotificationDto>', roles: [PA],
    summary: 'SMS / WhatsApp outbox, newest first.' },
  { id: 'admin.report', method: 'GET', path: '/hospitals/{hospitalId}/reports', request: 'ReportQuery', response: 'ReportDto', roles: [PA, CA],
    summary: 'Appointments by department and doctor, revenue by method and no-show rate for a period (client admin: own hospital only).' },
  { id: 'admin.resetDemo', method: 'POST', path: '/admin/reset-demo', response: 'OkDto', roles: [PA],
    summary: 'Re-seeds the demo data (mock backend only; the Java backend may return 404).' },

  // ---- patients ----
  { id: 'patients.search', method: 'GET', path: '/hospitals/{hospitalId}/patients', request: 'PatientSearchQuery', response: 'PageResponse<PatientDto>', roles: [RC, DR, PH],
    summary: 'Staff look-up of patients by phone or name from a hospital (audited). Patient accounts are global; the path names the asking hospital.' },
  { id: 'patients.create', method: 'POST', path: '/hospitals/{hospitalId}/patients', request: 'CreatePatientRequest', response: 'PatientDto', roles: [RC],
    summary: 'Registers a patient at a hospital desk. Phone already registered → 422 VALIDATION.' },
  { id: 'patients.get', method: 'GET', path: '/hospitals/{hospitalId}/patients/{patientId}', response: 'PatientDto', roles: [RC, DR, PH],
    summary: 'Gets a patient from a hospital (audited). Only patients with an appointment, visit, invoice or medicine order at that hospital are returned; anyone else is 404 NOT_FOUND.' },
  { id: 'patients.me', method: 'GET', path: '/me/patient', response: 'PatientDto', roles: [PT],
    summary: 'The logged-in patient\'s own details.' },
  { id: 'patients.updateMe', method: 'PUT', path: '/me/patient', request: 'UpdatePatientRequest', response: 'PatientDto', roles: [PT],
    summary: 'The patient edits name, date of birth and gender.' },
] as const satisfies readonly EndpointDef[];

/** The registry keyed by endpoint id. */
export const ENDPOINTS: Record<string, EndpointDef> = Object.fromEntries(ENDPOINT_LIST.map((e) => [e.id, e]));
