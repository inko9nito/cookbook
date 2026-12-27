import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Context } from '@netlify/functions';
import { NetlifyDB } from '@netlify/database-dev';
import { getDatabase } from '@netlify/database';
import { listRecipes, saveRecipe } from './recipes';
import { makeShareKey, removeShareKey, saveShared, sharedPage, shareKeyOwner, shareStatus } from './share';
import { emptyRecipe, isBookmark } from '../../src/lib/recipe';
import share from '../functions/share.mjs';

// Runs the real migrations on a local Postgres, then the same queries the API function uses.
let local: NetlifyDB;
let db: ReturnType<typeof getDatabase>;
// the function itself (which asks for the site's database) gets the local one
vi.mock('@netlify/database', async (original) => {
  const real = await original<typeof import('@netlify/database')>();
  return { ...real, getDatabase: (options?: Parameters<typeof real.getDatabase>[0]) => (options ? real.getDatabase(options) : db) };
});

beforeAll(async () => {
  local = new NetlifyDB();
  const connectionString = await local.start();
  await local.applyMigrations('./netlify/database/migrations');
  db = getDatabase({ connectionString });
}, 60_000);

afterAll(async () => {
  await db?.pool.end();
  await local?.stop();
});

beforeEach(async () => {
  await db.sql`DELETE FROM recipes`;
  await db.sql`DELETE FROM share_keys`;
});

describe('the private address', () => {
  test('a new key opens its own cookbook, and is only known when it’s made', async () => {
    expect(await shareStatus(db.sql, '')).toEqual({ on: false });
    const { key, status } = await makeShareKey(db.sql, '');
    expect(status).toMatchObject({ on: true, lastUsedAt: null });
    const kept = await db.sql<{ key_hash: string }>`SELECT key_hash FROM share_keys`;
    expect(kept[0].key_hash).not.toContain(key);
    expect(await shareKeyOwner(db.sql, key)).toBe('');
    expect(await shareStatus(db.sql, '')).toMatchObject({ on: true, lastUsedAt: expect.any(String) });
  });

  test('replaced or turned off, a key stops working; a wrong one never does', async () => {
    const { key: old } = await makeShareKey(db.sql, '');
    const { key } = await makeShareKey(db.sql, '');
    const { key: theirs } = await makeShareKey(db.sql, 'someone');
    expect(await shareKeyOwner(db.sql, old)).toBeNull();
    expect(await shareKeyOwner(db.sql, key)).toBe('');
    await removeShareKey(db.sql, '');
    expect(await shareKeyOwner(db.sql, key)).toBeNull();
    expect(await shareKeyOwner(db.sql, theirs)).toBe('someone');
    for (const wrong of ['', 'x', 'A'.repeat(43), "' OR 1=1 --"]) expect(await shareKeyOwner(db.sql, wrong)).toBeNull();
  });
});

test('the page in what the shortcut sends', () => {
  const page = { url: 'https://example.com/pie', html: '<p>Pie</p>' };
  expect(sharedPage(JSON.stringify(page))).toEqual(page);
  // as a text field in Shortcuts' JSON body: the script's JSON as text
  expect(sharedPage(JSON.stringify({ page: JSON.stringify(page) }))).toEqual(page);
  expect(sharedPage(JSON.stringify({ page }))).toEqual(page);
  expect(sharedPage(JSON.stringify({ 'Page ': JSON.stringify(page) }))).toEqual(page);
  // only a link
  expect(sharedPage('https://example.com/pie')).toEqual({ url: 'https://example.com/pie' });
  expect(sharedPage(JSON.stringify({ page: 'https://example.com/pie' }))).toEqual({ url: 'https://example.com/pie' });
  for (const nothing of ['', '{}', 'null', '[1]', JSON.stringify({ page: '' }), 'no link here']) expect(sharedPage(nothing)).toBeNull();
});

describe('saving a shared page', () => {
  const url = 'https://example.com/lemon-chicken/';
  const recipeLd = {
    '@type': 'Recipe',
    name: 'Lemon Chicken',
    image: 'https://example.com/chicken.jpg',
    recipeYield: '4',
    prepTime: 'PT10M',
    cookTime: 'PT30M',
    recipeIngredient: ['1 lemon', '2 chicken breasts'],
    recipeInstructions: ['Heat the oven.', 'Roast the chicken.'],
  };
  const html = (ld: object = recipeLd) =>
    `<html><head><title>Lemon Chicken | Example</title><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><p>A story.</p></body></html>`;
  const story = `<html><head><title>Best Pie | Example</title></head><body>${'<p>Stir the pot.</p>'.repeat(60)}</body></html>`;
  // the web the server can reach: the photo only; the site itself refuses the server
  const asked: string[] = [];
  const web = (async (u: string | URL) => {
    asked.push(String(u));
    if (String(u) === 'https://example.com/chicken.jpg') return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } });
    return new Response('no', { status: 403 });
  }) as typeof fetch;
  const stored: [number[], string][] = [];
  const store = async (body: ArrayBuffer, type: string) => {
    stored.push([[...new Uint8Array(body)], type]);
    return '/api/photos/new.jpg';
  };
  const share = (page: { url: string; html?: string }, owner = '') => saveShared(db.sql, owner, page, store, web);
  beforeEach(() => {
    asked.length = 0;
    stored.length = 0;
  });

  test('the recipe in the page is saved with its photo, without asking the site for the page', async () => {
    expect(await share({ url, html: html() })).toBe('Saved “Lemon Chicken”');
    const [r, ...rest] = await listRecipes(db.sql, '');
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ title: 'Lemon Chicken', sourceUrl: url, source: 'example.com', servings: 4, prepMinutes: 10, cookMinutes: 30, minutes: 40, photos: [{ src: '/api/photos/new.jpg' }] });
    expect(r.ingredients.map((i) => i.raw)).toEqual(['1 lemon', '2 chicken breasts']);
    expect(r.steps.map((s) => s.text)).toEqual(['Heat the oven.', 'Roast the chicken.']);
    expect(asked).toEqual(['https://example.com/chicken.jpg']);
    expect(stored).toEqual([[[1, 2, 3], 'image/jpeg']]);
  });

  test('the same page again isn’t added twice; another account’s copy doesn’t count', async () => {
    await share({ url, html: html() });
    expect(await share({ url: `${url}?utm_source=x`, html: html() })).toBe('Already in your recipes: “Lemon Chicken”');
    expect(await listRecipes(db.sql, '')).toHaveLength(1);
    expect(await share({ url, html: html() }, 'someone')).toBe('Saved “Lemon Chicken”');
  });

  test('a page without a recipe the rules can read is kept as a link', async () => {
    expect(await share({ url: 'https://example.com/pie', html: story })).toBe('Saved “Best Pie” as a link. No recipe could be read on the page.');
    const [r] = await listRecipes(db.sql, '');
    expect(r).toMatchObject({ title: 'Best Pie', source: 'example.com', sourceUrl: 'https://example.com/pie' });
    expect(isBookmark(r)).toBe(true);
  });

  test('a link on its own is fetched; a refusal is a bookmark, filled in once the page comes from Safari', async () => {
    expect(await share({ url })).toBe('Saved “Lemon chicken” as a link. No recipe could be read on the page.');
    expect(await share({ url })).toBe('Already in your recipes: “Lemon chicken”');
    const [link] = await listRecipes(db.sql, '');
    await saveRecipe(db.sql, '', { ...link, title: 'Gran’s chicken', tags: ['sunday'] });
    expect(await share({ url, html: html() })).toBe('Filled in “Gran’s chicken”');
    const all = await listRecipes(db.sql, '');
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: link.id, title: 'Gran’s chicken', tags: ['sunday'], minutes: 40 });
    expect(all[0].ingredients).toHaveLength(2);
  });

  test('a recipe that doesn’t fit is kept as a link; a photo that can’t be kept is left out', async () => {
    const long = { ...recipeLd, recipeInstructions: ['x'.repeat(5000)] };
    expect(await share({ url, html: html(long) })).toBe('Saved “Lemon Chicken” as a link. No recipe could be read on the page.');
    const failing = async () => { throw new Error('store is down'); };
    expect(await saveShared(db.sql, 'someone', { url, html: html() }, failing, web)).toBe('Saved “Lemon Chicken”');
    expect((await listRecipes(db.sql, 'someone'))[0].photos).toEqual([]);
  });

  test('refused: an address that isn’t a public web page', async () => {
    for (const bad of ['http://localhost/x', 'file:///etc/passwd', 'about:blank']) await expect(share({ url: bad, html: html() })).rejects.toMatchObject({ status: 400 });
    await saveRecipe(db.sql, '', { ...emptyRecipe(), id: 'other', title: 'No link' });
    expect(await listRecipes(db.sql, '')).toHaveLength(1);
  });
});

describe('POST /api/share/<key>, as the shortcut calls it', () => {
  const post = (key: string, body: string) =>
    share(new Request(`https://cookbk.netlify.app/api/share/${key}`, { method: 'POST', body }), { params: { key } } as unknown as Context);

  test('the page is saved with no sign-in but the key, and the answer is plain words', async () => {
    const { key } = await makeShareKey(db.sql, '');
    const html = `<title>Toast</title><script type="application/ld+json">{"@type":"Recipe","name":"Toast","recipeIngredient":["1 slice bread"]}</script>`;
    const res = await post(key, JSON.stringify({ page: JSON.stringify({ url: 'https://example.com/toast', html }) }));
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect([res.status, await res.text()]).toEqual([200, 'Saved “Toast”']);
    expect((await listRecipes(db.sql, '')).map((r) => r.title)).toEqual(['Toast']);
  });

  test('a wrong key, no page, or a private address: says so and saves nothing', async () => {
    const { key } = await makeShareKey(db.sql, '');
    const wrong = await post('B'.repeat(43), 'https://example.com/toast');
    expect(wrong.status).toBe(401);
    expect(await wrong.text()).toContain('doesn’t work any more');
    expect((await post(key, '{}')).status).toBe(400);
    expect((await post(key, 'http://localhost/x')).status).toBe(400);
    expect(await listRecipes(db.sql, '')).toEqual([]);
  });

  test('making or turning off an address needs a sign-in, not a key', async () => {
    for (const method of ['GET', 'POST', 'DELETE']) {
      const res = await share(new Request('https://cookbk.netlify.app/api/share', { method }), { params: {} } as unknown as Context);
      expect(res.status).toBe(401);
    }
  });
});
