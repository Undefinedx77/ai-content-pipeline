import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backoffDelay, withRetry } from '../../src/adapters/retry.js';
import { csvFileSink, jsonFileSink } from '../../src/adapters/sink/files.js';
import { parseCsvRecords } from '../../src/core/csv.js';
import { CALENDAR_COLUMNS, type CalendarRow } from '../../src/core/pipeline.js';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'acp-sink-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const row = (id: string, title: string) => ({ 'Brief ID': id, Title: title }) as unknown as CalendarRow;

describe('sinks are idempotent', () => {
  it('JSON sink upserts by id and keeps order', async () => {
    const sink = jsonFileSink<{ id: string; n: number }>(join(dir, 'o', 'c.json'), (r) => r.id);
    expect(await sink.write([{ id: 'a', n: 1 }, { id: 'b', n: 2 }])).toEqual({ inserted: 2, updated: 0, total: 2 });
    expect(await sink.write([{ id: 'b', n: 9 }])).toEqual({ inserted: 0, updated: 1, total: 2 });
    expect(JSON.parse(readFileSync(join(dir, 'o', 'c.json'), 'utf8'))).toEqual([{ id: 'a', n: 1 }, { id: 'b', n: 9 }]);
  });
  it('CSV sink upserts by Brief ID and neutralizes formulas', async () => {
    const path = join(dir, 'cal.csv');
    const sink = csvFileSink<CalendarRow>(path, CALENDAR_COLUMNS, 'Brief ID');
    await sink.write([row('b1', 'First'), row('b2', '=HYPERLINK("x")')]);
    expect(await sink.write([row('b1', 'First, again')])).toEqual({ inserted: 0, updated: 1, total: 2 });
    const rows = parseCsvRecords(readFileSync(path, 'utf8'));
    expect(rows.map((r) => r['Title'])).toEqual(['First, again', `'=HYPERLINK("x")`]);
  });
  it('concurrent writes lose no rows', async () => {
    const sink = jsonFileSink<{ id: string }>(join(dir, 'c.json'), (r) => r.id);
    await Promise.all(Array.from({ length: 20 }, (_, i) => sink.write([{ id: `r${i}` }])));
    expect(JSON.parse(readFileSync(join(dir, 'c.json'), 'utf8'))).toHaveLength(20);
  });
});

describe('retry', () => {
  it('full jitter stays within the capped exponential window', () => {
    expect([1, 2, 3, 4, 5].map((a) => backoffDelay(a, 100, 500, () => 0.999))).toEqual([99, 199, 399, 499, 499]);
    expect(backoffDelay(3, 100, 500, () => 0)).toBe(0);
  });
  it('stops when told to, and after the last attempt', async () => {
    let n = 0;
    await expect(withRetry(async () => Promise.reject(new Error(`fail ${++n}`)), { attempts: 5, baseMs: 1, maxMs: 1, sleep: async () => {}, shouldRetry: (_e, a) => a < 2 })).rejects.toThrow('fail 2');
    n = 0;
    await expect(withRetry(async () => Promise.reject(new Error(`fail ${++n}`)), { attempts: 3, baseMs: 1, maxMs: 1, sleep: async () => {}, shouldRetry: () => true })).rejects.toThrow('fail 3');
  });
  it('caps a server-requested delay at maxMs', async () => {
    const slept: number[] = [];
    let n = 0;
    const r = await withRetry(async () => (++n < 2 ? Promise.reject(new Error('x')) : 'ok'), { attempts: 3, baseMs: 1, maxMs: 50, sleep: async (ms) => void slept.push(ms), shouldRetry: () => 10_000 });
    expect([r, slept]).toEqual(['ok', [50]]);
  });
});
