/** The current time. Tests and the browser smoke run set `globalThis.__karunNow` to move it (same hook as the mock). */
export function now(): Date {
  return (globalThis as { __karunNow?: () => Date }).__karunNow?.() ?? new Date();
}
