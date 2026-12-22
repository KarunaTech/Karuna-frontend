import { BRAND } from '@/lib/brand';
import { en } from './en';

export type MessageKey = keyof typeof en;

export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const msg: string | undefined = en[key];
  // A key built from data (e.g. `hospitalType.${type}`) may be missing when the data is old or unexpected: show the key
  // rather than crashing the page.
  if (msg === undefined) {
    if (process.env.NODE_ENV !== 'production') console.warn(`Missing text key: ${String(key)}`);
    return String(key);
  }
  const all: Record<string, string | number> = { brand: BRAND, ...vars };
  return msg.replace(/\{(\w+)\}/g, (_m: string, k: string) => (k in all ? String(all[k]) : _m));
}
