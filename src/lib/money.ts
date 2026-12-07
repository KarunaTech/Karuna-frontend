/** Money is integer paisa end to end; only formatNpr() turns it into text. */
export function formatNpr(paisa: number): string {
  const neg = paisa < 0;
  const abs = Math.abs(Math.round(paisa));
  const rupees = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const ps = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}NPR ${rupees}.${ps}`;
}

export function toPaisa(rupees: string | number): number {
  if (typeof rupees === 'number' && !Number.isFinite(rupees)) throw new Error(`Invalid amount: ${rupees}`);
  let str = typeof rupees === 'number' ? String(rupees) : rupees;
  if (typeof rupees === 'number' && /e/i.test(str)) str = rupees.toFixed(10);
  str = str.trim().replace(/,/g, '');
  const m = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(str);
  if (!m || (!m[2] && !m[3])) throw new Error(`Invalid amount: ${rupees}`);
  const frac = m[3] ?? '';
  let paisa = Number(m[2] || '0') * 100 + Number((frac + '00').slice(0, 2));
  if (frac.length > 2 && frac.charCodeAt(2) >= 53) paisa += 1; // round half up on the third digit
  return m[1] === '-' && paisa !== 0 ? -paisa : paisa;
}
