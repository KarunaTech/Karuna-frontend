import type { ReactNode } from 'react';

/** A label and value pair; an empty value shows a dash. */
export default function Row({ label, children }: { label: string; children: ReactNode }) {
  return <><dt>{label}</dt><dd>{children === undefined || children === null || children === '' ? <span className="muted">—</span> : children}</dd></>;
}
