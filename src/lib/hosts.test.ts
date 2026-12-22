import { describe, expect, it } from 'vitest';
import { adminHost, isAdminHost, isStaffPath, localCanonicalHost, publicHost } from './hosts';

describe('hosts', () => {
  it('tells staff pages from public ones by their first path segment', () => {
    for (const p of ['/login', '/hospital', '/hospital/staff', '/platform/partners', '/doctor/visit/1', '/reception', '/pharmacy/stock', '/department']) {
      expect(isStaffPath(p)).toBe(true);
    }
    for (const p of ['/', '/doctors', '/doctors/1', '/hospitals', '/hospitals/x', '/book', '/patient', '/patient/login', '/partner', '/loginx']) {
      expect(isStaffPath(p)).toBe(false);
    }
  });

  it('maps between the public site and the admin subdomain, keeping the port', () => {
    expect(isAdminHost('admin.localhost:3001')).toBe(true);
    expect(isAdminHost('localhost:3001')).toBe(false);
    expect(adminHost('localhost:3001')).toBe('admin.localhost:3001');
    expect(adminHost('www.karuna.com')).toBe('admin.karuna.com');
    expect(adminHost('admin.karuna.com')).toBe('admin.karuna.com');
    expect(publicHost('admin.localhost:3001')).toBe('localhost:3001');
    expect(publicHost('karuna.com')).toBe('karuna.com');
    expect(adminHost('karuna.localhost:3001')).toBe('admin.karuna.localhost:3001');
    expect(publicHost('admin.karuna.localhost:3001')).toBe('karuna.localhost:3001');
  });

  it('moves bare local names to karuna.localhost, where both sites share storage', () => {
    expect(localCanonicalHost('localhost:3001')).toBe('karuna.localhost:3001');
    expect(localCanonicalHost('127.0.0.1:3001')).toBe('karuna.localhost:3001');
    expect(localCanonicalHost('admin.localhost:3001')).toBe('admin.karuna.localhost:3001');
    expect(localCanonicalHost('karuna.localhost:3001')).toBeNull();
    expect(localCanonicalHost('admin.karuna.localhost:3001')).toBeNull();
    expect(localCanonicalHost('admin.karuna.com')).toBeNull();
  });
});
