import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { ENDPOINT_LIST, ENDPOINTS } from './endpoints';

const DTO_DIR = fileURLToPath(new URL('../dto', import.meta.url));

/** Names of every exported interface in src/dto/*.ts, read with the TypeScript compiler API. */
function exportedInterfaces(): Set<string> {
  const names = new Set<string>();
  for (const file of readdirSync(DTO_DIR).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))) {
    const src = ts.createSourceFile(file, readFileSync(join(DTO_DIR, file), 'utf8'), ts.ScriptTarget.Latest, true);
    src.forEachChild((node) => {
      if (
        ts.isInterfaceDeclaration(node) &&
        node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      ) {
        names.add(node.name.text);
      }
    });
  }
  return names;
}

/** `PageResponse<AppointmentDto>` → `AppointmentDto`, `DepartmentDto[]` → `DepartmentDto`. */
function baseName(name: string): string {
  const page = /^PageResponse<(.+)>$/.exec(name);
  const inner = page ? page[1] : name;
  return inner.endsWith('[]') ? inner.slice(0, -2) : inner;
}

const EXPECTED_IDS: Record<string, string[]> = {
  auth: ['staffLogin', 'patientRequestOtp', 'patientVerifyOtp', 'me', 'logout'],
  devices: ['list', 'register', 'block', 'unblock', 'setUsers', 'requestChange', 'reviewChange', 'listChangeRequests'],
  hospital: [
    'create', 'list', 'get', 'updateSettings', 'listDepartments', 'createDepartment', 'appointHead',
    'listDesks', 'createDesk', 'updateDesk', 'setDeskDepartments', 'listStaff', 'createStaff', 'assignDesks',
    'sendContactCode', 'verifyContact',
  ],
  doctor: [
    'createProfile', 'getProfile', 'findByLicense', 'linkExisting', 'updateProfile', 'review', 'listProfiles', 'overview',
    'hospitalDoctors', 'review', 'listForDepartment', 'upsertAssignment', 'listAssignments', 'addLeave', 'removeLeave',
    'listLeaves',
  ],
  booking: [
    'searchDoctors', 'availability', 'createHold', 'releaseHold', 'confirm', 'reschedule', 'cancel',
    'cancelPreview', 'myAppointments', 'deskAppointments', 'departmentAppointments', 'doctorAppointments',
    'getAppointment', 'checkIn', 'setStatus', 'callNext',
  ],
  billing: ['getInvoice', 'listInvoices', 'recordPayment', 'refund'],
  clinical: [
    'startVisit', 'getVisit', 'recordVitals', 'saveNote', 'noteVersions', 'addDiagnosis', 'savePrescription',
    'orderLabs', 'resultLab', 'closeVisit', 'patientHistory', 'myRecords', 'grantConsent', 'revokeConsent',
    'listConsents', 'listLabTests',
  ],
  pharmacy: [
    'listMedicines', 'saveMedicine', 'listBatches', 'receiveBatch', 'adjustStock', 'movements', 'orders',
    'dispense', 'dispenseOverCounter',
  ],
  admin: ['auditLog', 'notifications', 'report', 'resetDemo'],
  patients: ['search', 'create', 'get'],
  partners: ['submit', 'list', 'get', 'setStatus', 'approve'],
  countries: ['list', 'save', 'remove'],
};

const defs = Object.entries(ENDPOINTS);

describe('endpoint registry', () => {
  it('contains every operation later tasks use', () => {
    const missing = Object.entries(EXPECTED_IDS)
      .flatMap(([mod, ops]) => ops.map((op) => `${mod}.${op}`))
      .filter((id) => !(id in ENDPOINTS));
    expect(missing).toEqual([]);
  });

  it('keys each endpoint by its own, unique id', () => {
    for (const [key, def] of defs) expect(def.id).toBe(key);
    expect(defs.length).toBe(ENDPOINT_LIST.length);
  });

  it('uses ids of the form <module>.<operation>', () => {
    const bad = defs.map(([id]) => id).filter((id) => !/^[a-z]+\.[a-zA-Z]+$/.test(id));
    expect(bad).toEqual([]);
  });

  it('references only DTOs exported as interfaces from src/dto', () => {
    const known = exportedInterfaces();
    const unknown = defs.flatMap(([id, def]) =>
      [def.request, def.response]
        .filter((n): n is string => n !== undefined)
        .filter((n) => !known.has(baseName(n)))
        .map((n) => `${id}: ${n}`),
    );
    expect(unknown).toEqual([]);
  });

  it('never repeats method + path', () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const [id, def] of defs) {
      const key = `${def.method} ${def.path}`;
      const prev = seen.get(key);
      if (prev) dupes.push(`${key} (${prev}, ${id})`);
      else seen.set(key, id);
    }
    expect(dupes).toEqual([]);
  });

  it('uses absolute paths with {camelCase} placeholders', () => {
    const bad = defs
      .filter(([, def]) => {
        if (!def.path.startsWith('/')) return true;
        const placeholders = def.path.match(/\{[^}]*\}/g) ?? [];
        if (placeholders.some((p) => !/^\{[a-z][a-zA-Z0-9]*\}$/.test(p))) return true;
        const stripped = def.path.replace(/\{[a-z][a-zA-Z0-9]*\}/g, '');
        return /[{}]/.test(stripped) || !/^[a-z0-9/-]+$/.test(stripped);
      })
      .map(([id, def]) => `${id}: ${def.path}`);
    expect(bad).toEqual([]);
  });

  it('gives every endpoint positions and a summary', () => {
    for (const [, def] of defs) {
      expect(def.summary.length).toBeGreaterThan(0);
      if (def.positions !== 'PUBLIC') expect(def.positions.length).toBeGreaterThan(0);
    }
  });
});

describe('typed client', () => {
  it('has exactly one api function per registry endpoint', async () => {
    const { api } = await import('./client');
    const built = Object.entries(api).flatMap(([mod, ops]) => Object.keys(ops).map((op) => `${mod}.${op}`));
    expect(built.sort()).toEqual(Object.keys(ENDPOINTS).sort());
    for (const id of Object.keys(ENDPOINTS)) {
      const [mod, op] = id.split('.');
      expect(typeof (api as unknown as Record<string, Record<string, unknown>>)[mod][op]).toBe('function');
    }
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

/** Endpoints that are in the registry but deliberately have no mock handler ("contract only, no reference implementation"). */
const CONTRACT_ONLY: string[] = [];

describe('registry coverage', () => {
  it('every api.<module>.<op> used under src/pages and src/components exists in ENDPOINTS', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const used = new Map<string, string>();
    for (const dir of ['pages', 'components']) {
      for (const file of sourceFiles(join(root, dir))) {
        const text = readFileSync(file, 'utf8');
        for (const m of text.matchAll(/\bapi\.([a-z]+)\.([a-zA-Z]+)\b/g)) used.set(`${m[1]}.${m[2]}`, file);
      }
    }
    expect(used.size).toBeGreaterThan(20);
    const unknown = [...used].filter(([id]) => !(id in ENDPOINTS)).map(([id, f]) => `${id} (${f})`);
    expect(unknown).toEqual([]);
  });

  it('every registry endpoint has a mock handler (or is listed as contract only)', async () => {
    const mods = await Promise.all([
      import('../mock/handlers/admin'), import('../mock/handlers/auth'), import('../mock/handlers/billing'),
      import('../mock/handlers/booking'), import('../mock/handlers/clinical'), import('../mock/handlers/devices'),
      import('../mock/handlers/doctor'), import('../mock/handlers/hospital'), import('../mock/handlers/patients'),
      import('../mock/handlers/pharmacy'), import('../mock/handlers/partners'), import('../mock/handlers/countries'), import('../mock/handlers/plans'),
    ]);
    const handled = new Set(mods.flatMap((m) => Object.values(m).flatMap((v) => (v && typeof v === 'object' ? Object.keys(v) : []))));
    const missing = Object.keys(ENDPOINTS).filter((id) => !handled.has(id) && !CONTRACT_ONLY.includes(id));
    expect(missing).toEqual([]);
    expect(CONTRACT_ONLY.filter((id) => handled.has(id))).toEqual([]);
  });
});
