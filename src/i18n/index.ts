import { BRAND } from '@/lib/brand';
import { en } from './en';

export type MessageKey = keyof typeof en;

export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const msg = en[key] ?? key;
  const all: Record<string, string | number> = { brand: BRAND, ...vars };
  return msg.replace(/\{(\w+)\}/g, (_m: string, k: string) => (k in all ? String(all[k]) : _m));
}
