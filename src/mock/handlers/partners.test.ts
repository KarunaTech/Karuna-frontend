import { beforeEach, describe, expect, it } from 'vitest';
import { api, setAuthToken } from '../../api/client';
import type { SubmitPartnerRequest } from '../../dto';
import { loadDb } from '../db';
import { errorOf, loginAs, setupMock } from '../testing';

beforeEach(setupMock);

const valid = (over: Partial<SubmitPartnerRequest> = {}): SubmitPartnerRequest => ({
  organizationName: 'Annapurna Heart Centre',
  type: 'SPECIALTY',
  registrationNumber: 'GDK-HS-2080-0001',
  phone: '061-555111',
  address: { country: 'Nepal', state: 'Gandaki Province', district: 'Kaski', city: 'Pokhara', street: 'New Road, Ward 8' },
  primaryContact: { name: 'Sita Gurung', phone: '9856000001', email: 'sita@annapurnaheart.example.com' },
  plan: 'STANDARD',
  consent: true,
  ...over,
});

describe('partners.submit (public)', () => {
  it('accepts a request without a login and returns a new reference', async () => {
    const res = await api.partners.submit(valid({ panNumber: '123456789', website: 'www.annapurnaheart.example.com', bedCount: 20, doctorCount: 8 }));
    expect(res.status).toBe('SUBMITTED');
    expect(res.reference).toBe('ONB-1005');
    const db = loadDb();
    const row = db.partnerRequests.find((r) => r.reference === res.reference)!;
    expect(row).toMatchObject({ organizationName: 'Annapurna Heart Centre', bedCount: 20, doctorCount: 8, panNumber: '123456789' });
    expect(db.notifications.some((n) => n.template === 'PARTNER_RECEIVED' && n.to === '9856000001' && !!n.body?.includes(res.reference))).toBe(true);
    expect(db.auditLogs.some((a) => a.action === 'SUBMIT' && a.entityId === row.id)).toBe(true);
  });

  it('names every missing or invalid field', async () => {
    const e = await errorOf(() => api.partners.submit({
      ...valid(),
      organizationName: ' ',
      registrationNumber: '',
      panNumber: '12',
      website: 'not a site',
      bedCount: -1,
      facilityCount: 0,
      primaryContact: { name: 'A', phone: 'x', email: 'bad' },
      plan: 'GOLD' as never,
      consent: false,
    }));
    expect(e.code).toBe('VALIDATION');
    expect(Object.keys(e.fieldErrors ?? {}).sort()).toEqual([
      'bedCount', 'consent', 'facilityCount', 'organizationName', 'panNumber', 'plan',
      'primaryContact.email', 'primaryContact.phone', 'registrationNumber', 'website',
    ]);
  });

  it('stores "Not sure yet" when no plan is given', async () => {
    const res = await api.partners.submit(valid({ plan: undefined }));
    expect(loadDb().partnerRequests.find((r) => r.reference === res.reference)?.plan).toBe('UNDECIDED');
  });

  it('checks a secondary contact only when one is given', async () => {
    const blank = { name: '', phone: '', email: '' };
    await expect(api.partners.submit(valid({ secondaryContact: blank }))).resolves.toBeTruthy();
    const e = await errorOf(() => api.partners.submit(valid({ registrationNumber: 'OTHER-1', secondaryContact: { ...blank, name: 'Hari' } })));
    expect(Object.keys(e.fieldErrors ?? {})).toEqual(expect.arrayContaining(['secondaryContact.phone', 'secondaryContact.email']));
  });

  it('checks the tax ID by country: a 9-digit PAN in Nepal, a looser format elsewhere', async () => {
    expect((await errorOf(() => api.partners.submit(valid({ panNumber: 'GB123456789' })))).fieldErrors?.panNumber).toContain('9 digits');
    const abroad = { country: 'India', state: 'Bihar', district: 'Darbhanga', city: 'Darbhanga', street: 'Station Road', postalCode: '846004' };
    await expect(api.partners.submit(valid({ registrationNumber: 'BR-2024-77', panNumber: 'AAACA1234B', address: abroad, facilityCount: 3 }))).resolves.toMatchObject({ status: 'SUBMITTED' });
    expect((await errorOf(() => api.partners.submit(valid({ registrationNumber: 'BR-2024-78', panNumber: 'x', address: abroad })))).fieldErrors?.panNumber).toBeTruthy();
  });

  it('asks only line 1, country, state and city of the address; the approver completes the rest', async () => {
    const full = { ...valid().address, line2: 'Block B', postalCode: '33700' };
    const res = await api.partners.submit(valid({ address: full }));
    // line 2, district and postal code are not asked and not kept
    expect(loadDb().partnerRequests.find((r) => r.reference === res.reference)?.address)
      .toEqual({ street: 'New Road, Ward 8', city: 'Pokhara', state: 'Gandaki Province', country: 'Nepal' });
    // state and city are required for every country, with or without its own rules
    const e = await errorOf(() => api.partners.submit(valid({ registrationNumber: 'NP-3', address: { ...valid().address, state: '', city: '' } })));
    expect(Object.keys(e.fieldErrors ?? {}).sort()).toEqual(['address.city', 'address.state']);
    const ke = await errorOf(() => api.partners.submit(valid({ registrationNumber: 'KE-1', address: { street: 'Ngong Road', city: 'Nairobi', state: '', country: 'Kenya' } })));
    expect(Object.keys(ke.fieldErrors ?? {})).toEqual(['address.state']);
    await expect(api.partners.submit(valid({ registrationNumber: 'KE-1', address: { street: 'Ngong Road', city: 'Nairobi', state: 'Nairobi County', country: 'Kenya' } }))).resolves.toBeTruthy();
    // the organization's phone and email are no longer asked
    const noPhone = await api.partners.submit(valid({ registrationNumber: 'NP-4', phone: undefined, email: undefined }));
    expect(loadDb().partnerRequests.find((r) => r.reference === noPhone.reference)?.phone).toBeUndefined();

    // approving: Nepal needs a district, which the approver adds
    await loginAs('platform');
    const id = loadDb().partnerRequests.find((r) => r.reference === res.reference)!.id;
    const body = {
      code: 'AHC', adminName: 'Kiran', adminEmail: 'k@ahc.example.com', ownershipType: 'PRIVATE' as const,
      registrations: { companyRegistration: '1/2/3', panNumber: '123456789', healthInstitutionLicense: 'L-1', licensingAuthority: 'Provincial Ministry of Health' },
      primaryContact: { firstName: 'Kiran', lastName: 'Gurung', designation: 'Owner', email: 'k@ahc.example.com', mobile: '9856031247' },
    };
    expect(Object.keys((await errorOf(() => api.partners.approve({ requestId: id }, body))).fieldErrors ?? {})).toEqual(['address.district']);
    const ok = await api.partners.approve({ requestId: id }, { ...body, address: { ...full, district: 'Kaski' } });
    expect(ok.hospital.address).toEqual({ ...full, district: 'Kaski' });

    // with no phone on the request, the approver gives the business phone
    const id2 = loadDb().partnerRequests.find((r) => r.reference === noPhone.reference)!.id;
    const body2 = { ...body, code: 'AH2', adminEmail: 'k2@ahc.example.com', address: { ...full, district: 'Kaski' } };
    expect(Object.keys((await errorOf(() => api.partners.approve({ requestId: id2 }, body2))).fieldErrors ?? {})).toEqual(['phone']);
    expect((await api.partners.approve({ requestId: id2 }, { ...body2, phone: '061-520000' })).hospital.phone).toBe('061-520000');
  });

  it('refuses a start date in the past', async () => {
    const e = await errorOf(() => api.partners.submit(valid({ preferredStartDate: '2000-01-01' })));
    expect(e.fieldErrors?.preferredStartDate).toBeTruthy();
  });

  it('refuses a second open request for the same registration number, but allows one after a rejection', async () => {
    await api.partners.submit(valid());
    const e = await errorOf(() => api.partners.submit(valid({ registrationNumber: ' gdk-hs-2080-0001 ' })));
    expect(e.fieldErrors?.registrationNumber).toContain('ONB-1005');
    // ONB-1001 in the seed was rejected: the same organization may apply again.
    await expect(api.partners.submit(valid({ registrationNumber: 'KTM-PC-2077-118' }))).resolves.toMatchObject({ status: 'SUBMITTED' });
  });
});

describe('partners review (platform admin)', () => {
  it('only the platform admin can see the queue', async () => {
    expect((await errorOf(() => api.partners.list())).code).toBe('UNAUTHENTICATED');
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.partners.list())).code).toBe('FORBIDDEN');
  });

  it('lists the seeded requests newest first and filters by status', async () => {
    await loginAs('platform');
    const all = await api.partners.list();
    expect(all.map((r) => r.reference)).toEqual(['ONB-1004', 'ONB-1003', 'ONB-1002', 'ONB-1001']);
    expect(all.find((r) => r.reference === 'ONB-1002')?.reviewedByName).toBeTruthy();
    expect((await api.partners.list({ status: 'SUBMITTED' })).map((r) => r.reference)).toEqual(['ONB-1004', 'ONB-1003']);
  });

  it('moves a new request to review, then rejects it with a reason', async () => {
    await loginAs('platform');
    const r = await api.partners.setStatus({ requestId: 'onb-1004' }, { status: 'IN_REVIEW', note: 'Called the CEO' });
    expect(r).toMatchObject({ status: 'IN_REVIEW', reviewNote: 'Called the CEO' });
    expect((await errorOf(() => api.partners.setStatus({ requestId: 'onb-1004' }, { status: 'IN_REVIEW' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.partners.setStatus({ requestId: 'onb-1004' }, { status: 'REJECTED' }))).fieldErrors?.note).toBeTruthy();
    const rejected = await api.partners.setStatus({ requestId: 'onb-1004' }, { status: 'REJECTED', note: 'Not licensed yet' });
    expect(rejected.status).toBe('REJECTED');
    expect(loadDb().notifications.some((n) => n.template === 'PARTNER_REJECTED' && n.to === '9804811920')).toBe(true);
    expect((await errorOf(() => api.partners.setStatus({ requestId: 'onb-1004' }, { status: 'REJECTED', note: 'again' }))).code).toBe('VALIDATION');
  });

  it('approves a request: creates the hospital from its details and a client admin who can sign in', async () => {
    await loginAs('platform');
    const res = await api.partners.approve({ requestId: 'onb-1003' }, { code: 'pew', adminName: 'Kiran Gurung', adminEmail: 'kiran.gurung@phewaeye.example.com', ownershipType: 'PRIVATE', registrations: { companyRegistration: '77310/068/069', healthInstitutionLicense: 'GDK-HS-2076-0087', panNumber: '301245786', licensingAuthority: 'Provincial Ministry of Health' },
      primaryContact: { firstName: 'Kiran', lastName: 'Gurung', designation: 'Medical director', email: 'kiran.gurung@phewaeye.example.com', mobile: '9856031247' },
      secondaryContact: { firstName: 'Asha', lastName: 'Paudel', designation: 'Hospital administrator', email: 'asha.paudel@phewaeye.example.com', mobile: '9846120558' } });
    expect(res.hospital).toMatchObject({ code: 'PEW', name: 'Phewa Eye Hospital', type: 'SPECIALTY', phone: '061-463020', active: false });
    expect(res.hospital.address.city).toBe('Pokhara');
    expect(res.hospital.primaryContact).toMatchObject({ firstName: 'Kiran', lastName: 'Gurung', designation: 'Medical director', dialCode: '+977', mobile: '9856031247', verification: { email: { status: 'UNVERIFIED' } } });
    expect(res.hospital.secondaryContact).toMatchObject({ firstName: 'Asha', lastName: 'Paudel', dialCode: '+977', verification: { email: { status: 'UNVERIFIED' } } });
    // time zone from Nepal's settings; the request's email becomes the business email
    expect(res.hospital).toMatchObject({ timeZone: 'Asia/Kathmandu', businessEmail: 'contact@phewaeye.example.com', address: { district: 'Kaski' } });
    expect(res.request).toMatchObject({ status: 'APPROVED', hospitalId: res.hospital.id });
    expect(res.admin.positions).toEqual(['CLIENT_ADMIN']);
    // the request's license number and tax id carry over to the new hospital
    expect(res.hospital).toMatchObject({ legalName: 'Phewa Eye Hospital', ownershipType: 'PRIVATE', registrations: { companyRegistration: '77310/068/069', healthInstitutionLicense: 'GDK-HS-2076-0087', panNumber: '301245786' } });
    expect(res.initialPassword).toHaveLength(10);
    expect((await api.hospital.list()).some((h) => h.id === res.hospital.id)).toBe(true);
    expect((await errorOf(() => api.partners.approve({ requestId: 'onb-1003' }, { code: 'PK2', adminName: 'x', adminEmail: 'x@example.com', ownershipType: 'PRIVATE', registrations: {} }))).code).toBe('VALIDATION');
    // An approved organization cannot apply again.
    setAuthToken(null);
    const again = await errorOf(() => api.partners.submit(valid({ registrationNumber: 'GDK-HS-2076-0087' })));
    expect(again.fieldErrors?.registrationNumber).toContain('already a partner');
  });

  it('keeps the request open when the hospital cannot be created', async () => {
    await loginAs('platform');
    const e = await errorOf(() => api.partners.approve({ requestId: 'onb-1003' }, { code: 'KTM', adminName: '', adminEmail: 'platform@karuna.test', ownershipType: undefined as never }));
    // ownership is always asked; registrations are left to the client admin; the applicant's contact carries over
    // but has no designation
    expect(Object.keys(e.fieldErrors ?? {}).sort()).toEqual([
      'adminEmail', 'adminName', 'code', 'ownershipType', 'primaryContact.designation', 'secondaryContact.designation',
    ]);
    const f = await errorOf(() => api.partners.approve({ requestId: 'onb-1003' }, { code: 'PEW', adminName: 'K', adminEmail: 'k@example.com', ownershipType: 'PRIVATE' }));
    expect(Object.keys(f.fieldErrors ?? {}).sort()).toEqual(['primaryContact.designation', 'secondaryContact.designation']);
    expect((await api.partners.get({ requestId: 'onb-1003' })).status).toBe('SUBMITTED');
  });

  it('cannot approve a rejected request; unknown ids are 404', async () => {
    await loginAs('platform');
    expect((await errorOf(() => api.partners.approve({ requestId: 'onb-1001' }, { code: 'QCP', adminName: 'S', adminEmail: 's@example.com', ownershipType: 'PRIVATE' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.partners.get({ requestId: 'nope' }))).code).toBe('NOT_FOUND');
  });
});
