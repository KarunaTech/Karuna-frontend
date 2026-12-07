/** Money is integer paisa end to end; only formatNpr() turns it into text. */
export function formatNpr(paisa: number): string {
  const neg = paisa < 0;
  const abs = Math.abs(Math.round(paisa));
  const rupees = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const ps = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}NPR ${rupees}.${ps}`;
}

export function toPaisa(rupees: string | number): number {
  const n = typeof rupees === 'number' ? rupees : Number(String(rupees).trim().replace(/,/g, ''));
  if (typeof rupees === 'string' && rupees.trim() === '') throw new Error('Invalid amount');
  if (!Number.isFinite(n)) throw new Error(`Invalid amount: ${rupees}`);
  return Math.round(n * 100 + Number.EPSILON * Math.sign(n));
}
