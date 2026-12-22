// Generates docs/api-contract.md from the endpoint registry (src/api/endpoints.ts) and the DTOs (src/dto/*.ts).
// Run with `npm run api-doc`. Plain Node ESM; uses the TypeScript compiler API to read the sources.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
const at = (rel) => `${root}${rel}`;

const MODULES = [
  ['auth', 'Auth'],
  ['devices', 'Devices'],
  ['hospital', 'Hospital setup'],
  ['doctor', 'Doctors'],
  ['booking', 'Booking'],
  ['billing', 'Billing'],
  ['clinical', 'Clinical records'],
  ['pharmacy', 'Pharmacy'],
  ['admin', 'Platform admin'],
  ['patients', 'Patients'],
  ['partners', 'Partner onboarding'],
  ['countries', 'Country configuration'],
  ['plans', 'Subscription plans'],
];

const DTO_FILES = [
  ['common', 'Common'],
  ['auth', 'Auth and devices'],
  ['hospital', 'Hospital setup'],
  ['doctor', 'Doctors'],
  ['booking', 'Booking'],
  ['billing', 'Billing'],
  ['clinical', 'Clinical records and patients'],
  ['pharmacy', 'Pharmacy'],
  ['admin', 'Platform admin'],
  ['partner', 'Partner onboarding'],
  ['country', 'Country configuration'],
  ['subscription', 'Subscription plans'],
];

const ERROR_CODES = [
  ['400 / 422', 'VALIDATION', 'Invalid request; `fieldErrors` names the fields.'],
  ['401', 'UNAUTHENTICATED', 'Missing, expired or wrong token / credentials / OTP.'],
  ['403', 'FORBIDDEN', 'Position not allowed for this endpoint or entity.'],
  ['403', 'TENANT_FORBIDDEN', 'Staff call touches another hospital\'s data.'],
  ['403', 'DEVICE_NOT_REGISTERED', 'Staff login from a device not registered for the hospital.'],
  ['403', 'DEVICE_BLOCKED', 'Staff login from a blocked device.'],
  ['404', 'NOT_FOUND', 'Entity does not exist or is not visible to the caller.'],
  ['409', 'SLOT_TAKEN', 'Slot already held or booked.'],
  ['409', 'HOLD_EXPIRED', 'Confirming a hold after its 5 minutes.'],
  ['409', 'DOCTOR_DOUBLE_BOOKED', 'Doctor already booked at an overlapping time (any hospital).'],
  ['422', 'PRESCRIPTION_REQUIRED', 'Dispensing a prescription-only medicine without a prescription line.'],
];

/** Loads the registry by transpiling endpoints.ts (it has only type imports) and importing it from a data URL. */
async function loadEndpoints() {
  const source = readFileSync(at('src/api/endpoints.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const mod = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  return mod.ENDPOINT_LIST;
}

const oneLine = (s) => s.replace(/\s+/g, ' ').trim();
const cell = (s) => oneLine(s).replace(/\|/g, '\\|');
const isExported = (node) => node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;

function jsDocText(node) {
  const docs = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc);
  return oneLine(docs.map((d) => ts.getTextOfJSDocComment(d.comment) ?? '').join(' '));
}

/** Reads exported interfaces and type aliases from one DTO file. */
function readDtoFile(name) {
  const path = at(`src/dto/${name}.ts`);
  const src = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const interfaces = [];
  const aliases = [];
  src.forEachChild((node) => {
    if (!isExported(node)) return;
    if (ts.isInterfaceDeclaration(node)) {
      const typeParams = node.typeParameters ? `<${node.typeParameters.map((p) => p.getText(src)).join(', ')}>` : '';
      const fields = node.members.filter(ts.isPropertySignature).map((m) => ({
        name: m.name.getText(src),
        type: m.type ? oneLine(m.type.getText(src)) : 'unknown',
        optional: Boolean(m.questionToken),
        doc: jsDocText(m),
      }));
      interfaces.push({ name: node.name.text, typeParams, doc: jsDocText(node), fields });
    } else if (ts.isTypeAliasDeclaration(node)) {
      // Drop the leading `|` of a multi-line union.
      const type = oneLine(node.type.getText(src)).replace(/^\|\s*/, '');
      aliases.push({ name: node.name.text, type, doc: jsDocText(node) });
    }
  });
  return { interfaces, aliases };
}

const dtos = DTO_FILES.map(([file, title]) => ({ file, title, ...readDtoFile(file) }));
const known = new Set(dtos.flatMap((d) => [...d.interfaces, ...d.aliases].map((x) => x.name)));
const anchor = (name) => name.toLowerCase();

/** Turns `PageResponse<AppointmentDto>` / `DepartmentDto[]` into linked markdown. */
function linkType(text) {
  return text
    .split(/([A-Za-z_][A-Za-z0-9_]*)/)
    .map((part) => (known.has(part) ? `[${part}](#${anchor(part)})` : part.replace(/</g, '&lt;').replace(/>/g, '&gt;')))
    .join('')
    .replace(/\|/g, '\\|');
}

function positionsText(positions) {
  return positions === 'PUBLIC' ? 'PUBLIC' : positions.join(', ');
}

const endpoints = await loadEndpoints();
const out = [];
const push = (...lines) => out.push(...lines);

push(
  '# Karuna API contract (v1)',
  '',
  '> Generated by `npm run api-doc` from `src/api/endpoints.ts` and `src/dto/*.ts`. Do not edit by hand.',
  '',
  '## Conventions',
  '',
  '- **Base path:** every path below is relative to `/api/v1` (e.g. `GET /api/v1/hospitals/{hospitalId}/departments`).',
  '- **Auth:** `Authorization: Bearer <token>` with the `token` from `SessionDto` (staff login or patient OTP). `PUBLIC` endpoints need no token; paths under `/public/**` are all public.',
  '- **Staff device:** every staff request also sends `X-Device-Id: <deviceId>`; the device must be registered and `ACTIVE` for the hospital, else `403 DEVICE_NOT_REGISTERED` / `403 DEVICE_BLOCKED`. Patients may use any device.',
  '- **Tenant scope:** (1) Endpoints addressed by a hospital-owned entity (`/appointments/{appointmentId}`, `/invoices/{invoiceId}`, `/stock-batches/{batchId}`, `/medicine-orders/{orderId}`, `/doctor-leaves/{leaveId}`, `/visits/{visitId}`, `/lab-orders/{labOrderId}`, `/devices/{deviceId}`, `/device-change-requests/{requestId}`, `/departments/{departmentId}/…`, `/assignments/{assignmentId}/…`) take the hospital from that entity, and the server checks it against the caller\'s memberships. (2) Endpoints that create, list or search hospital-scoped data without such an entity are nested under `/hospitals/{hospitalId}/…`: patients, patient history, leave creation, devices and device change requests, desks, staff, invoice lists, pharmacy lists and receiving, lab tests, audit and reports. The server checks the path hospital against the caller\'s memberships. (3) Doctor profiles are global (`/doctor-profiles/{doctorProfileId}/…`); their assignment, leave and appointment lists return only rows from hospitals the caller belongs to, or all of a doctor\'s own hospitals when the doctor asks. (4) Patient-own endpoints (`/me/…`) and `/public/**` are not hospital-scoped. A staff call on data of a hospital the caller is not a member of → `403 TENANT_FORBIDDEN`.',
  '- **Positions:** the positions column lists who may call the endpoint; others get `403 FORBIDDEN`.',
  '- **Request DTO:** for `POST`/`PUT`/`PATCH` it is the JSON body; for `GET`/`DELETE` its fields are query parameters (e.g. `?page=0&size=20`). Path placeholders are strings.',
  '- **Money:** integers in **paisa** (`MoneyPaisa`, 1 NPR = 100 paisa); never floats or rupees.',
  '- **Time:** instants are **UTC ISO-8601** strings (`IsoInstant`); `IsoDate` is `YYYY-MM-DD` (Nepal local date unless stated); schedule times are Nepal local `HH:mm` (UTC+05:45).',
  '- **Pages:** list endpoints returning `PageResponse<T>` take `page` (zero-based) and `size`.',
  '- **Audit:** every read or write of patient data writes an `AuditLogDto`.',
  '- **Errors:** every non-2xx response has an [`ApiErrorDto`](#apierrordto) body `{status, code, message, fieldErrors?}`:',
  '',
  '| Status | Code | Meaning |',
  '|---|---|---|',
  ...ERROR_CODES.map(([status, code, meaning]) => `| ${status} | \`${code}\` | ${cell(meaning)} |`),
  '',
  '## Endpoints',
  '',
);

const listed = new Set();
for (const [mod, title] of MODULES) {
  const list = endpoints.filter((e) => e.id.split('.')[0] === mod);
  if (list.length === 0) continue;
  push(`### ${title} (\`${mod}\`)`, '', '| Id | Method | Path | Positions | Request | Response | Summary |', '|---|---|---|---|---|---|---|');
  for (const e of list) {
    listed.add(e.id);
    push(
      `| \`${e.id}\` | ${e.method} | \`${e.path}\` | ${positionsText(e.positions)} | ${e.request ? linkType(e.request) : '—'} | ${linkType(e.response)} | ${cell(e.summary)} |`,
    );
  }
  push('');
}
const unlisted = endpoints.filter((e) => !listed.has(e.id)).map((e) => e.id);
if (unlisted.length > 0) throw new Error(`Endpoints in no module section: ${unlisted.join(', ')}`);

push('## DTOs', '');
for (const { file, title, interfaces, aliases } of dtos) {
  push(`### ${title} (\`src/dto/${file}.ts\`)`, '');
  if (aliases.length > 0) {
    push('| Type | Definition | Description |', '|---|---|---|');
    for (const a of aliases) push(`| <a id="${anchor(a.name)}"></a>\`${a.name}\` | \`${cell(a.type)}\` | ${cell(a.doc)} |`);
    push('');
  }
  for (const i of interfaces) {
    push(`#### ${i.name}`, '');
    if (i.typeParams) push(`Generic: \`${i.name}${i.typeParams}\``, '');
    if (i.doc) push(i.doc, '');
    push('| Field | Type | Required | Description |', '|---|---|---|---|');
    for (const f of i.fields) push(`| \`${f.name}\` | ${linkType(f.type)} | ${f.optional ? 'optional' : 'required'} | ${cell(f.doc)} |`);
    push('');
  }
}

writeFileSync(at('docs/api-contract.md'), `${out.join('\n').trimEnd()}\n`, 'utf8');
console.log(`docs/api-contract.md: ${endpoints.length} endpoints, ${dtos.reduce((n, d) => n + d.interfaces.length, 0)} DTOs`);
