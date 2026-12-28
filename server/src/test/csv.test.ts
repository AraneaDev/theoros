import { describe, it, expect, vi } from 'vitest';
import { rowsToCsv, sendCsv } from '../utils/csv.js';

describe('rowsToCsv', () => {
  it('produces header + body from simple rows', () => {
    const rows = [
      { name: 'Alice', age: 30 },
      { name: 'Bob', age: 25 },
    ];
    const columns = [
      { key: 'name', label: 'Name' },
      { key: 'age', label: 'Age' },
    ];
    const csv = rowsToCsv(rows, columns);
    expect(csv).toBe('Name,Age\nAlice,30\nBob,25');
  });

  it('handles empty rows array', () => {
    const columns = [
      { key: 'id', label: 'ID' },
      { key: 'value', label: 'Value' },
    ];
    const csv = rowsToCsv([], columns);
    expect(csv).toBe('ID,Value\n');
  });

  it('handles null and undefined values as empty strings', () => {
    const rows = [
      { a: null, b: undefined, c: 'ok' },
    ];
    const columns = [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'B' },
      { key: 'c', label: 'C' },
    ];
    const csv = rowsToCsv(rows as any, columns);
    expect(csv).toBe('A,B,C\n,,ok');
  });

  it('handles missing keys as undefined (empty string)', () => {
    const rows = [{ a: 1 }];
    const columns = [
      { key: 'a', label: 'A' },
      { key: 'missing', label: 'Missing' },
    ];
    const csv = rowsToCsv(rows, columns);
    expect(csv).toBe('A,Missing\n1,');
  });

  it('escapes values containing commas', () => {
    const rows = [{ v: 'hello, world' }];
    const columns = [{ key: 'v', label: 'Value' }];
    const csv = rowsToCsv(rows, columns);
    expect(csv).toBe('Value\n"hello, world"');
  });

  it('escapes values containing double quotes', () => {
    const rows = [{ v: 'say "hi"' }];
    const columns = [{ key: 'v', label: 'Value' }];
    const csv = rowsToCsv(rows, columns);
    expect(csv).toBe('Value\n"say ""hi"""');
  });

  it('escapes values containing newlines', () => {
    const rows = [{ v: 'line1\nline2' }];
    const columns = [{ key: 'v', label: 'Value' }];
    const csv = rowsToCsv(rows, columns);
    expect(csv).toBe('Value\n"line1\nline2"');
  });

  it('escapes values containing carriage returns', () => {
    const rows = [{ v: 'line1\rline2' }];
    const columns = [{ key: 'v', label: 'Value' }];
    const csv = rowsToCsv(rows, columns);
    expect(csv).toBe('Value\n"line1\rline2"');
  });

  it('escapes labels that contain special characters', () => {
    const rows = [{ v: 'ok' }];
    const columns = [{ key: 'v', label: 'Duration (seconds), total' }];
    const csv = rowsToCsv(rows, columns);
    expect(csv).toBe('"Duration (seconds), total"\nok');
  });

  it('handles numeric values correctly', () => {
    const rows = [{ n: 0 }, { n: -3.14 }, { n: 1000000 }];
    const columns = [{ key: 'n', label: 'Number' }];
    const csv = rowsToCsv(rows, columns);
    expect(csv).toBe('Number\n0\n-3.14\n1000000');
  });

  it('handles boolean values', () => {
    const rows = [{ b: true }, { b: false }];
    const columns = [{ key: 'b', label: 'Bool' }];
    const csv = rowsToCsv(rows, columns);
    expect(csv).toBe('Bool\ntrue\nfalse');
  });

  it('handles multiple rows with mixed special chars', () => {
    const rows = [
      { a: 'normal', b: 'has, comma' },
      { a: 'has "quotes"', b: null },
    ];
    const columns = [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'B' },
    ];
    const csv = rowsToCsv(rows as any, columns);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('A,B');
    expect(lines[1]).toBe('normal,"has, comma"');
    expect(lines[2]).toBe('"has ""quotes""",');
  });
});

describe('sendCsv', () => {
  it('sets Content-Type and Content-Disposition headers and sends CSV', () => {
    const mockReply = {
      header: vi.fn().mockReturnThis(),
      send: vi.fn(),
    };

    sendCsv(mockReply as any, 'A,B\n1,2', 'test.csv');

    expect(mockReply.header).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8');
    expect(mockReply.header).toHaveBeenCalledWith('Content-Disposition', 'attachment; filename="test.csv"');
    expect(mockReply.send).toHaveBeenCalledWith('A,B\n1,2');
  });

  it('uses the provided filename in the Content-Disposition header', () => {
    const mockReply = {
      header: vi.fn().mockReturnThis(),
      send: vi.fn(),
    };

    sendCsv(mockReply as any, '', 'sessions-abc123.csv');

    expect(mockReply.header).toHaveBeenCalledWith(
      'Content-Disposition',
      'attachment; filename="sessions-abc123.csv"'
    );
  });
});
