// Typed API client. The same call goes to the Spring Boot API ('http') or the in-browser mock ('mock').
import { getDeviceId } from '../lib/device';
import { ENDPOINTS } from './endpoints';
import { httpTransport } from './http';
import { usesSharedStore, withSharedStore } from './sharedStore';
import type { Transport } from './transport';
import type {
  DepartmentOverviewDto,
  PageResponse,
  AddLeaveRequest,
  AdjustStockRequest,
  AppointHeadRequest,
  AppointmentDto,
  AppointmentQuery,
  HospitalAppointmentsQuery,
  AssignDesksRequest,
  AuditLogDto,
  AuditQuery,
  AvailabilityDto,
  AvailabilityQuery,
  BatchQuery,
  BookingResultDto,
  CancelPreviewDto,
  CancelRequest,
  CancelResultDto,
  ClinicalNoteDto,
  ConfirmBookingRequest,
  ConsentDto,
  CreateDepartmentRequest,
  CreateDeskRequest,
  CreateDeviceChangeRequest,
  CreateDoctorProfileRequest,
  CreateHoldRequest,
  CreateHospitalRequest,
  CreateHospitalResultDto,
  CreatePatientRequest,
  CreateStaffRequest,
  CreateStaffResultDto,
  DepartmentDoctorDto,
  DepartmentDto,
  DeskAppointmentsQuery,
  DeviceChangeQuery,
  DeviceChangeRequestDto,
  DeviceDto,
  DeviceQuery,
  DiagnosisDto,
  DispenseOverCounterRequest,
  DispenseResultDto,
  DoctorAssignmentDto,
  DoctorLeaveDto,
  DoctorProfileDto,
  DoctorApprovalDto,
  DoctorOverviewDto,
  DoctorProfileQuery,
  HospitalDoctorDto,
  HospitalDoctorQuery,
  DoctorSearchQuery,
  DoctorSearchResultDto,
  GrantConsentRequest,
  HospitalDto,
  InvoiceDetailDto,
  InvoiceDto,
  InvoiceQuery,
  LabOrderDto,
  LabTestDto,
  LinkDoctorRequest,
  MedicineDto,
  MedicineOrderDto,
  MedicineOrderQuery,
  MovementQuery,
  MyAppointmentsQuery,
  NotificationDto,
  NotificationQuery,
  OkDto,
  OrderLabsRequest,
  OtpSentDto,
  PatientDto,
  PatientHistoryDto,
  PatientOtpRequest,
  PatientOtpVerifyRequest,
  PatientSearchQuery,
  PlatformAuditQuery,
  PrescriptionDto,
  QueueStateDto,
  ReceiveBatchRequest,
  ReceptionDeskDto,
  RecordPaymentRequest,
  RecordVitalsRequest,
  RefundRequest,
  RegisterDeviceRequest,
  ReportDto,
  ReportQuery,
  RescheduleRequest,
  ResultLabRequest,
  ReviewDeviceChangeRequest,
  ReviewDoctorRequest,
  SaveDiagnosisRequest,
  SaveMedicineRequest,
  SaveNoteRequest,
  SavePrescriptionRequest,
  SessionDto,
  SetDeviceUsersRequest,
  SetDeskDepartmentsRequest,
  SetStatusRequest,
  SlotHoldDto,
  StaffDto,
  StaffLoginRequest,
  StockBatchDto,
  StockMovementDto,
  UpdateDeskRequest,
  UpdateDoctorProfileRequest,
  UpdateHospitalRequest,
  UpdateHospitalSettingsRequest,
  UpdatePatientRequest,
  UpdateStaffRequest,
  UpsertAssignmentRequest,
  VisitDetailDto,
  VisitDto,
  VitalsDto,
  ApprovePartnerRequest,
  ContactCodeSentDto,
  SendContactCodeRequest,
  VerifyContactRequest,
  CountryConfigDto,
  SaveCountryConfigRequest,
  PublicPlanDto,
  SaveSubscriptionPlanRequest,
  ConfirmPasswordRequest,
  ChooseSubscriptionRequest,
  UpdateRegistrationsRequest,
  SubscriptionPlanDto,
  ApprovePartnerResultDto,
  PartnerRequestDto,
  PartnerRequestQuery,
  PartnerSubmittedDto,
  SetPartnerStatusRequest,
  SubmitPartnerRequest,
} from '../dto';

/** Typed surface of `api`: one function per registry endpoint (id `<module>.<operation>`). */
export interface ApiMap {
  auth: {
    staffLogin(body: StaffLoginRequest): Promise<SessionDto>;
    patientRequestOtp(body: PatientOtpRequest): Promise<OtpSentDto>;
    patientVerifyOtp(body: PatientOtpVerifyRequest): Promise<SessionDto>;
    me(): Promise<SessionDto>;
    logout(): Promise<OkDto>;
  };
  devices: {
    list(params: { hospitalId: string }, query?: DeviceQuery): Promise<DeviceDto[]>;
    register(params: { hospitalId: string }, body: RegisterDeviceRequest): Promise<DeviceDto>;
    block(params: { deviceId: string }): Promise<DeviceDto>;
    unblock(params: { deviceId: string }): Promise<DeviceDto>;
    setUsers(params: { hospitalId: string; deviceId: string }, body: SetDeviceUsersRequest): Promise<DeviceDto>;
    requestChange(params: { hospitalId: string }, body: CreateDeviceChangeRequest): Promise<DeviceChangeRequestDto>;
    listChangeRequests(params: { hospitalId: string }, query?: DeviceChangeQuery): Promise<DeviceChangeRequestDto[]>;
    listAll(query?: DeviceQuery): Promise<DeviceDto[]>;
    listAllChangeRequests(query?: DeviceChangeQuery): Promise<DeviceChangeRequestDto[]>;
    reviewChange(params: { requestId: string }, body: ReviewDeviceChangeRequest): Promise<DeviceChangeRequestDto>;
  };
  hospital: {
    create(body: CreateHospitalRequest): Promise<CreateHospitalResultDto>;
    update(params: { hospitalId: string }, body: UpdateHospitalRequest): Promise<HospitalDto>;
    sendContactCode(params: { hospitalId: string }, body: SendContactCodeRequest): Promise<ContactCodeSentDto>;
    verifyContact(params: { hospitalId: string }, body: VerifyContactRequest): Promise<HospitalDto>;
    activate(params: { hospitalId: string }): Promise<HospitalDto>;
    changeSubscription(params: { hospitalId: string }, body: ChooseSubscriptionRequest): Promise<HospitalDto>;
    updateRegistrations(params: { hospitalId: string }, body: UpdateRegistrationsRequest): Promise<HospitalDto>;
    deactivate(params: { hospitalId: string }, body: ConfirmPasswordRequest): Promise<HospitalDto>;
    list(): Promise<HospitalDto[]>;
    get(params: { hospitalId: string }): Promise<HospitalDto>;
    updateSettings(params: { hospitalId: string }, body: UpdateHospitalSettingsRequest): Promise<HospitalDto>;
    listDepartments(params: { hospitalId: string }): Promise<DepartmentDto[]>;
    createDepartment(params: { hospitalId: string }, body: CreateDepartmentRequest): Promise<DepartmentDto>;
    appointHead(params: { hospitalId: string; departmentId: string }, body: AppointHeadRequest): Promise<DepartmentDto>;
    listDesks(params: { hospitalId: string }): Promise<ReceptionDeskDto[]>;
    createDesk(params: { hospitalId: string }, body: CreateDeskRequest): Promise<ReceptionDeskDto>;
    updateDesk(params: { hospitalId: string; deskId: string }, body: UpdateDeskRequest): Promise<ReceptionDeskDto>;
    setDeskDepartments(params: { hospitalId: string; deskId: string }, body: SetDeskDepartmentsRequest): Promise<ReceptionDeskDto>;
    listStaff(params: { hospitalId: string }): Promise<StaffDto[]>;
    createStaff(params: { hospitalId: string }, body: CreateStaffRequest): Promise<CreateStaffResultDto>;
    updateStaff(params: { hospitalId: string; userId: string }, body: UpdateStaffRequest): Promise<StaffDto>;
    assignDesks(params: { hospitalId: string; userId: string }, body: AssignDesksRequest): Promise<StaffDto>;
  };
  doctor: {
    listForDepartment(params: { departmentId: string }): Promise<DepartmentDoctorDto[]>;
    createProfile(params: { departmentId: string }, body: CreateDoctorProfileRequest): Promise<DepartmentDoctorDto>;
    linkExisting(params: { departmentId: string }, body: LinkDoctorRequest): Promise<DepartmentDoctorDto>;
    upsertAssignment(params: { departmentId: string; doctorProfileId: string }, body: UpsertAssignmentRequest): Promise<DoctorAssignmentDto>;
    getProfile(params: { doctorProfileId: string }): Promise<DoctorProfileDto>;
    findByLicense(params: { licenseNumber: string }): Promise<DoctorProfileDto>;
    listProfiles(query?: DoctorProfileQuery): Promise<PageResponse<DoctorOverviewDto>>;
    overview(params: { doctorProfileId: string }): Promise<DoctorOverviewDto>;
    updateProfile(params: { doctorProfileId: string }, body: UpdateDoctorProfileRequest): Promise<DoctorProfileDto>;
    hospitalDoctors(params: { hospitalId: string }, query?: HospitalDoctorQuery): Promise<HospitalDoctorDto[]>;
    review(params: { hospitalId: string; doctorProfileId: string }, body: ReviewDoctorRequest): Promise<DoctorApprovalDto>;
    listAssignments(params: { doctorProfileId: string }): Promise<DoctorAssignmentDto[]>;
    listLeaves(params: { doctorProfileId: string }): Promise<DoctorLeaveDto[]>;
    addLeave(params: { hospitalId: string; doctorProfileId: string }, body: AddLeaveRequest): Promise<DoctorLeaveDto>;
    removeLeave(params: { leaveId: string }): Promise<OkDto>;
  };
  booking: {
    listHospitals(): Promise<HospitalDto[]>;
    getHospital(params: { hospitalId: string }): Promise<HospitalDto>;
    listDepartments(params: { hospitalId: string }): Promise<DepartmentDto[]>;
    searchDoctors(query?: DoctorSearchQuery): Promise<DoctorSearchResultDto[]>;
    getDoctor(params: { doctorProfileId: string }): Promise<DoctorSearchResultDto>;
    availability(params: { assignmentId: string }, query?: AvailabilityQuery): Promise<AvailabilityDto>;
    createHold(body: CreateHoldRequest): Promise<SlotHoldDto>;
    releaseHold(params: { holdId: string }): Promise<OkDto>;
    confirm(body: ConfirmBookingRequest): Promise<BookingResultDto>;
    getAppointment(params: { appointmentId: string }): Promise<AppointmentDto>;
    reschedule(params: { appointmentId: string }, body: RescheduleRequest): Promise<AppointmentDto>;
    cancelPreview(params: { appointmentId: string }): Promise<CancelPreviewDto>;
    cancel(params: { appointmentId: string }, body: CancelRequest): Promise<CancelResultDto>;
    checkIn(params: { appointmentId: string }): Promise<AppointmentDto>;
    setStatus(params: { appointmentId: string }, body: SetStatusRequest): Promise<AppointmentDto>;
    myAppointments(query?: MyAppointmentsQuery): Promise<PageResponse<AppointmentDto>>;
    deskAppointments(params: { hospitalId: string }, query?: DeskAppointmentsQuery): Promise<PageResponse<AppointmentDto>>;
    hospitalAppointments(params: { hospitalId: string }, query?: HospitalAppointmentsQuery): Promise<PageResponse<AppointmentDto>>;
    departmentAppointments(params: { departmentId: string }, query?: AppointmentQuery): Promise<PageResponse<AppointmentDto>>;
    doctorAppointments(params: { doctorProfileId: string }, query?: AppointmentQuery): Promise<PageResponse<AppointmentDto>>;
    queue(params: { assignmentId: string }): Promise<QueueStateDto>;
    callNext(params: { assignmentId: string }): Promise<QueueStateDto>;
  };
  billing: {
    getInvoice(params: { invoiceId: string }): Promise<InvoiceDetailDto>;
    listInvoices(params: { hospitalId: string }, query?: InvoiceQuery): Promise<PageResponse<InvoiceDto>>;
    recordPayment(params: { invoiceId: string }, body: RecordPaymentRequest): Promise<InvoiceDetailDto>;
    refund(params: { invoiceId: string }, body: RefundRequest): Promise<InvoiceDetailDto>;
  };
  clinical: {
    startVisit(params: { appointmentId: string }): Promise<VisitDto>;
    getVisit(params: { visitId: string }): Promise<VisitDetailDto>;
    recordVitals(params: { visitId: string }, body: RecordVitalsRequest): Promise<VitalsDto>;
    saveNote(params: { visitId: string }, body: SaveNoteRequest): Promise<ClinicalNoteDto>;
    noteVersions(params: { visitId: string }): Promise<ClinicalNoteDto[]>;
    addDiagnosis(params: { visitId: string }, body: SaveDiagnosisRequest): Promise<DiagnosisDto>;
    savePrescription(params: { visitId: string }, body: SavePrescriptionRequest): Promise<PrescriptionDto>;
    orderLabs(params: { visitId: string }, body: OrderLabsRequest): Promise<LabOrderDto>;
    resultLab(params: { labOrderId: string }, body: ResultLabRequest): Promise<LabOrderDto>;
    closeVisit(params: { visitId: string }): Promise<VisitDto>;
    listLabTests(params: { hospitalId: string }): Promise<LabTestDto[]>;
    patientHistory(params: { hospitalId: string; patientId: string }): Promise<PatientHistoryDto>;
    myRecords(): Promise<PatientHistoryDto>;
    listConsents(): Promise<ConsentDto[]>;
    grantConsent(body: GrantConsentRequest): Promise<ConsentDto>;
    revokeConsent(params: { consentId: string }): Promise<ConsentDto>;
  };
  pharmacy: {
    listMedicines(params: { hospitalId: string }): Promise<MedicineDto[]>;
    saveMedicine(params: { hospitalId: string }, body: SaveMedicineRequest): Promise<MedicineDto>;
    listBatches(params: { hospitalId: string }, query?: BatchQuery): Promise<StockBatchDto[]>;
    receiveBatch(params: { hospitalId: string }, body: ReceiveBatchRequest): Promise<StockBatchDto>;
    adjustStock(params: { batchId: string }, body: AdjustStockRequest): Promise<StockBatchDto>;
    movements(params: { hospitalId: string }, query?: MovementQuery): Promise<PageResponse<StockMovementDto>>;
    orders(params: { hospitalId: string }, query?: MedicineOrderQuery): Promise<MedicineOrderDto[]>;
    dispense(params: { orderId: string }): Promise<DispenseResultDto>;
    dispenseOverCounter(params: { hospitalId: string }, body: DispenseOverCounterRequest): Promise<DispenseResultDto>;
  };
  admin: {
    auditLog(params: { hospitalId: string }, query?: AuditQuery): Promise<PageResponse<AuditLogDto>>;
    platformAuditLog(query?: PlatformAuditQuery): Promise<PageResponse<AuditLogDto>>;
    notifications(query?: NotificationQuery): Promise<PageResponse<NotificationDto>>;
    report(params: { hospitalId: string }, query?: ReportQuery): Promise<ReportDto>;
    departmentOverview(params: { departmentId: string }, query?: ReportQuery): Promise<DepartmentOverviewDto>;
    resetDemo(): Promise<OkDto>;
  };
  patients: {
    search(params: { hospitalId: string }, query?: PatientSearchQuery): Promise<PageResponse<PatientDto>>;
    create(params: { hospitalId: string }, body: CreatePatientRequest): Promise<PatientDto>;
    get(params: { hospitalId: string; patientId: string }): Promise<PatientDto>;
    me(): Promise<PatientDto>;
    updateMe(body: UpdatePatientRequest): Promise<PatientDto>;
  };
  partners: {
    submit(body: SubmitPartnerRequest): Promise<PartnerSubmittedDto>;
    list(query?: PartnerRequestQuery): Promise<PartnerRequestDto[]>;
    get(params: { requestId: string }): Promise<PartnerRequestDto>;
    setStatus(params: { requestId: string }, body: SetPartnerStatusRequest): Promise<PartnerRequestDto>;
    approve(params: { requestId: string }, body: ApprovePartnerRequest): Promise<ApprovePartnerResultDto>;
  };
  countries: {
    list(): Promise<CountryConfigDto[]>;
    save(params: { code: string }, body: SaveCountryConfigRequest): Promise<CountryConfigDto>;
    remove(params: { code: string }): Promise<OkDto>;
  };
  plans: {
    list(): Promise<SubscriptionPlanDto[]>;
    listPublic(): Promise<PublicPlanDto[]>;
    create(body: SaveSubscriptionPlanRequest): Promise<SubscriptionPlanDto>;
    update(params: { planId: string }, body: SaveSubscriptionPlanRequest): Promise<SubscriptionPlanDto>;
    remove(params: { planId: string }): Promise<OkDto>;
    activate(params: { planId: string }): Promise<SubscriptionPlanDto>;
    deactivate(params: { planId: string }, body: ConfirmPasswordRequest): Promise<SubscriptionPlanDto>;
  };
}


let authToken: string | null = null;
let deviceIdProvider: () => string = getDeviceId;

/** Keeps the session token in memory; persistence is the auth provider's job. */
export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

/** Replaces the device id source (default: `getDeviceId`, this browser's id); tests use it. */
export function setDeviceIdProvider(fn: () => string): void {
  deviceIdProvider = fn;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';

let mockLoaded: Promise<Transport> | undefined;

/** Mock mode (the default) loads the in-browser backend on the first request; an `http` build never contains it. */
function defaultTransport(): Transport {
  if (process.env.NEXT_PUBLIC_API_MODE === 'http') return httpTransport(API_URL, getAuthToken, () => deviceIdProvider());
  return async (req) => {
    mockLoaded ??= import('../mock').then((m) => m.mockTransport);
    const mock = await mockLoaded;
    if (!usesSharedStore()) return mock(req);
    // Staff site: work on the public site's demo data, with the device id it knows.
    return withSharedStore(() => mock({ ...req, deviceId: deviceIdProvider() }));
  };
}

/** Builds the typed `api` object: one function per registry endpoint, calling `transport`. */
export function createApi(transport: Transport): ApiMap {
  const out: Record<string, Record<string, unknown>> = {};
  for (const endpoint of Object.values(ENDPOINTS)) {
    const [mod, op] = endpoint.id.split('.');
    const hasParams = /\{\w+\}/.test(endpoint.path);
    const isRead = endpoint.method === 'GET' || endpoint.method === 'DELETE';
    (out[mod] ??= {})[op] = (...args: unknown[]) => {
      const params = (hasParams ? args[0] : {}) as Record<string, string>;
      const rest = hasParams ? args[1] : args[0];
      return transport({
        endpoint,
        params,
        query: isRead ? (rest as Record<string, unknown> | undefined) : undefined,
        body: isRead ? undefined : rest,
        token: authToken,
        deviceId: deviceIdProvider(),
      });
    };
  }
  return out as unknown as ApiMap;
}

export const api: ApiMap = createApi(defaultTransport());
