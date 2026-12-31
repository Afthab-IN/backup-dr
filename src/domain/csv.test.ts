import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv';

describe('CSV export', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
  });

  it('neutralises spreadsheet formulas', () => {
    for (const bad of ['=SUM(A1)', '+1', '-1+1', '@cmd', '\tx'])
      expect(csvCell(bad).replace(/^"/, '')).toMatch(/^'/);
  });

  it('writes empty cells for missing values and keeps numbers', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(42)).toBe('42');
  });

  it('builds a header and rows', () => {
    const out = toCsv(
      ['A', 'B'],
      [
        [1, 'x'],
        [2, null],
      ],
    );
    expect(out.split(/\r?\n/).filter(Boolean)).toEqual(['A,B', '1,x', '2,']);
  });
});
