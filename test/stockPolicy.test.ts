import { describe, expect, it } from 'vitest';
import { canRestock, canRevokeLog, REVOKABLE_LOG_TYPES } from '@/lib/stockPolicy';
import { StockLogType } from '@/types';

describe('canRestock (补货资格判定)', () => {
  it.each([
    { expiryDate: null, paoDays: null, expected: true },
    { expiryDate: undefined, paoDays: undefined, expected: true },
    { expiryDate: '2027-01-01', paoDays: null, expected: false },
    { expiryDate: null, paoDays: 30, expected: false },
    { expiryDate: '2027-01-01', paoDays: 30, expected: false },
  ])(
    'expiryDate=$expiryDate, paoDays=$paoDays -> $expected',
    ({ expiryDate, paoDays, expected }) => {
      expect(canRestock({ expiryDate, paoDays })).toBe(expected);
    }
  );
});

describe('canRevokeLog (流水可撤销判定)', () => {
  const cases: Array<{ type: StockLogType; expected: boolean }> = [
    { type: 'CONSUME', expected: true },
    { type: 'DISCARD', expected: true },
    { type: 'RESTOCK', expected: true },
    { type: 'INBOUND', expected: false },
    { type: 'TRANSFER', expected: false },
    { type: 'ADJUST', expected: false },
  ];

  it.each(cases)('$type -> $expected', ({ type, expected }) => {
    expect(canRevokeLog({ type })).toBe(expected);
  });

  it('REVOKABLE_LOG_TYPES 包含 CONSUME / DISCARD / RESTOCK', () => {
    expect(REVOKABLE_LOG_TYPES).toEqual(['CONSUME', 'DISCARD', 'RESTOCK']);
  });
});
