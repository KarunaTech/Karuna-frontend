import { describe, expect, it } from 'vitest';
import { formatNpr, toPaisa } from './money';

describe('money', () => {
  it('formats paisa as NPR', () => {
    expect(formatNpr(150000)).toBe('NPR 1,500.00');
    expect(formatNpr(5)).toBe('NPR 0.05');
    expect(formatNpr(123456789)).toBe('NPR 1,234,567.89');
  });
  it('converts rupees to whole paisa', () => {
    expect(toPaisa('12.345')).toBe(1235);
    expect(toPaisa(10)).toBe(1000);
  });
  it('rounds exactly', () => {
    expect(toPaisa('1.005')).toBe(101);
    expect(toPaisa(1.005)).toBe(101);
    expect(toPaisa('-2.5')).toBe(-250);
    expect(toPaisa('0.004')).toBe(0);
  });
  it('throws on NaN or empty', () => {
    expect(() => toPaisa('')).toThrow();
    expect(() => toPaisa(NaN)).toThrow();
  });
  it('throws on NaN string', () => {
    expect(() => toPaisa('abc')).toThrow();
  });
});
