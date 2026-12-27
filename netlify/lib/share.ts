// Issue #153: Save to Cookbook from Safari's share sheet. A home-screen web app can't be in the iOS share sheet, but an
// Apple Shortcut can: it posts the page the person is reading to a private address (/api/share/<key>), and the recipe
// is saved here without opening the app. The key can only add recipes to its owner's cookbook (or fill in one that's
// only a link so far). Nothing here uses Claude: a page without a recipe in it for search engines is kept as a bookmark.

import { createHash, randomBytes } from 'node:crypto';
import type { getDatabase } from '@netlify/database';
import { ZodError, z } from 'zod';
import { NO_RECIPE, linkIn, sameLink, withReading } from '../../src/lib/read-recipe';
import { emptyRecipe, isBookmark, newId, type Recipe } from '../../src/lib/recipe';
import type { ShareStatus } from '../../src/lib/share';
import { listRecipes, saveRecipe } from './recipes';
import { ReadError, readHtml, readLink } from './read-recipe';
import { isPublicUrl } from './web-recipe';

type Sql = ReturnType<typeof getDatabase>['sql'];

// ── the key ──

const hashOf = (key: string) => createHash('sha256').update(key).digest('hex');
const iso = (d: Date | string) => new Date(d).toISOString();
type KeyRow = { created_at: Date | string; last_used_at: Date | string | null };
const statusOf = (row: KeyRow | undefined): ShareStatus =>
  row ? { on: true, createdAt: iso(row.created_at), lastUsedAt: row.last_used_at ? iso(row.last_used_at) : null } : { on: false };

export async function shareStatus(sql: Sql, owner: string): Promise<ShareStatus> {
  const [row] = await sql<KeyRow>`SELECT created_at, last_used_at FROM share_keys WHERE owner_id = ${owner}`;
  return statusOf(row);
}

/** A new key for this account, in place of the one it had (which stops working). The only time the key is known. */
export async function makeShareKey(sql: Sql, owner: string): Promise<{ key: string; status: ShareStatus }> {
  const key = randomBytes(32).toString('base64url');
  const [row] = await sql<KeyRow>`
    INSERT INTO share_keys (owner_id, key_hash) VALUES (${owner}, ${hashOf(key)})
    ON CONFLICT (owner_id) DO UPDATE SET key_hash = EXCLUDED.key_hash, created_at = now(), last_used_at = NULL
    RETURNING created_at, last_used_at`;
  return { key, status: statusOf(row) };
}

export async function removeShareKey(sql: Sql, owner: string): Promise<void> {
  await sql`DELETE FROM share_keys WHERE owner_id = ${owner}`;
}

/** Whose key this is (noting it was used), or null for one that's wrong, replaced or turned off. */
export async function shareKeyOwner(sql: Sql, key: string): Promise<string | null> {
  if (!/^[\w-]{43}$/.test(key)) return null;
  const [row] = await sql<{ owner_id: string }>`UPDATE share_keys SET last_used_at = now() WHERE key_hash = ${hashOf(key)} RETURNING owner_id`;
  return row ? row.owner_id : null;
}

// ── what the shortcut sends ──

/** The page's address and, from Safari, the page itself as the person sees it. */
const Shared = z.object({ url: z.string().min(1).max(2000), html: z.string().max(5_000_000).optional() });
export type Shared = z.infer<typeof Shared>;

/**
 * The page in a request's body: { url, html }, on its own or as a field called "page" (as Shortcuts sends it, where
 * it's that JSON as text). A bare link, or text with one in it, is a page to fetch. Null when there's no link.
 */
export function sharedPage(body: string): Shared | null {
  let value: unknown = body;
  // JSON in a field in JSON: at most a few layers
  for (let i = 0; i < 4; i++) {
    const page = Shared.safeParse(value);
    if (page.success) return page.data;
    if (typeof value === 'string') {
      const text: string = value;
      try {
        value = JSON.parse(text);
      } catch {
        const url = text.length <= 5000 ? linkIn(text) : null;
        return url ? { url } : null;
      }
    } else {
      // the field's name is typed by hand in the shortcut, and the iPhone's keyboard likes to start it with a capital
      const field = Object.entries(value ?? {}).find(([name]) => name.trim().toLowerCase() === 'page');
      if (!field) return null;
      value = field[1];
    }
  }
  return null;
}

// ── saving it ──

/** Keeps a photo (its bytes) in the photo store and returns its address. */
export type StorePhoto = (body: ArrayBuffer, type: string) => Promise<string>;

async function photosFrom(dataUrl: string | undefined, store: StorePhoto): Promise<Recipe['photos']> {
  const m = dataUrl?.match(/^data:(image\/[\w+.-]+);base64,/);
  if (!dataUrl || !m) return [];
  try {
    const bytes = Uint8Array.from(Buffer.from(dataUrl.slice(m[0].length), 'base64'));
    return [{ id: newId(), src: await store(bytes.buffer, m[1]) }];
  } catch (e) {
    console.error('the shared recipe’s photo couldn’t be kept', e); // the recipe still comes in
    return [];
  }
}

/**
 * Save the recipe on a shared page, and say what happened, in words for the shortcut's notification. A page already in
 * the cookbook isn't added twice, but a bookmark of it is filled in once its recipe can be read. The photo is kept as
 * the site has it (shown square, like any photo; cropped in the editor). Throws a ReadError for a link that goes nowhere.
 */
export async function saveShared(sql: Sql, owner: string, shared: Shared, store: StorePhoto, fetchImpl: typeof fetch = fetch): Promise<string> {
  if (!isPublicUrl(shared.url)) throw new ReadError(400, 'That isn’t a web page Cookbook can save.');
  const recipes = await listRecipes(sql, owner);
  const saved = (url: string) => recipes.find((r) => r.sourceUrl && sameLink(r.sourceUrl, url));
  const already = (r: Recipe) => `Already in your recipes: “${r.title}”`;
  const first = saved(shared.url);
  if (first && !isBookmark(first)) return already(first);

  const read = shared.html ? await readHtml(shared.html, shared.url, fetchImpl) : await readLink(shared.url, fetchImpl);
  const { url, recipe, photo, page } =
    'done' in read ? read.done : { url: read.page.page.url, recipe: NO_RECIPE, photo: read.page.page.photo, page: read.page.page.info };
  // a link can redirect to a page that's already here
  const before = first ?? saved(url);
  if (before && (!recipe.found || !isBookmark(before))) return already(before);

  const start: Recipe = before ?? { ...emptyRecipe(), sourceUrl: url };
  const photos = start.photos.length ? start.photos : await photosFrom(photo, store);
  if (recipe.found) {
    const filled = withReading(start, recipe, recipes.filter((r) => r.id !== start.id));
    const full: Recipe = { ...filled, title: filled.title.trim() || 'Untitled recipe', minutes: filled.prepMinutes + filled.cookMinutes, photos };
    try {
      await saveRecipe(sql, owner, full);
      return before ? `Filled in “${full.title}”` : `Saved “${full.title}”`;
    } catch (e) {
      // the site's recipe doesn't fit (a line far too long): keep the link rather than lose it
      if (!(e instanceof ZodError)) throw e;
      if (before) return already(before);
    }
  }
  const title = (page?.title || recipe.title || 'Untitled recipe').slice(0, 300);
  await saveRecipe(sql, owner, { ...start, title, source: (page?.site || recipe.source).slice(0, 300), photos });
  return `Saved “${title}” as a link. No recipe could be read on the page.`;
}
