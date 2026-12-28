import { describe, expect, test } from 'vitest';
import { pendingChanges, upsert } from './pending';

type T = { id: string; v: number };

describe('changes under way', () => {
  test('a list read from the server keeps what was just made, changed or deleted', async () => {
    const p = pendingChanges<T>();
    p.start('new', { id: 'new', v: 1 });
    p.start('a', { id: 'a', v: 9 });
    p.start('b', null);
    // the server's list, read before those saves landed
    expect(await p.read(async () => [{ id: 'a', v: 1 }, { id: 'b', v: 1 }, { id: 'c', v: 1 }])).toEqual([
      { id: 'a', v: 9 },
      { id: 'c', v: 1 },
      { id: 'new', v: 1 },
    ]);
  });

  test('the newest save counts, and it lasts until every save for that item has finished', async () => {
    const p = pendingChanges<T>();
    p.start('a', { id: 'a', v: 1 });
    p.start('a', { id: 'a', v: 2 });
    expect(p.count('a')).toBe(2);
    p.end('a', { id: 'a', v: 1 });
    expect(p.count('a')).toBe(1);
    expect(await p.read(async () => [{ id: 'a', v: 0 }])).toEqual([{ id: 'a', v: 2 }]);
    p.end('a', { id: 'a', v: 2 });
    expect(p.count('a')).toBe(0);
    expect(await p.read(async () => [{ id: 'a', v: 0 }])).toEqual([{ id: 'a', v: 0 }]);
  });

  test('a change that finishes while a list is being read isn’t undone by it (#38)', async () => {
    const p = pendingChanges<T>();
    p.start('gone', null);
    let arrive = (_: T[]) => {};
    const list = p.read(() => new Promise((done) => (arrive = done)));
    p.start('a', { id: 'a', v: 5 });
    p.end('a', { id: 'a', v: 5 });
    p.end('gone', null);
    p.start('failed', { id: 'failed', v: 5 });
    p.end('failed', undefined);
    // the server made this list before the saves
    arrive([{ id: 'a', v: 0 }, { id: 'gone', v: 0 }, { id: 'failed', v: 0 }]);
    expect(await list).toEqual([{ id: 'a', v: 5 }, { id: 'failed', v: 0 }]);
    // the next read is the server's again
    expect(await p.read(async () => [{ id: 'a', v: 7 }])).toEqual([{ id: 'a', v: 7 }]);
  });

  test('upsert replaces in place or adds at the end', () => {
    expect(upsert([{ id: 'a', v: 1 }, { id: 'b', v: 1 }], { id: 'a', v: 2 })).toEqual([{ id: 'a', v: 2 }, { id: 'b', v: 1 }]);
    expect(upsert([{ id: 'a', v: 1 }], { id: 'c', v: 1 })).toEqual([{ id: 'a', v: 1 }, { id: 'c', v: 1 }]);
  });
});
