import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { DEVICE_KEY } from '../lib/device';
import { MOCK_DB_KEY } from './reset';

it('public/mock-store.html shares the current demo data keys with the staff site', () => {
  const html = readFileSync('public/mock-store.html', 'utf8');
  expect(html).toContain(`'${MOCK_DB_KEY}'`);
  expect(html).toContain(`'${DEVICE_KEY}'`);
});
