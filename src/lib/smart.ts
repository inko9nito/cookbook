// Issue #69, steps 3–4: smart cookbooks, like Apple Music's smart playlists. A smart cookbook keeps no recipes of its
// own: it holds filters, and its recipes are the ones that match all of them, worked out on the phone as recipes change.
// The filters are rows like a shop's Filter screen (the user's direction): Type, Tags, Name, Total time, Rating, Cooked,
// Source, each "Any" until set. Shared by the app and the API (the server only checks and keeps them).

import { z } from 'zod';
import { titleCase, typeOf, type Recipe, type RecipeType } from './recipe';

const id = z.string().min(1).max(64);

export const Smart = z.object({
  /** the recipes of this type (its id); none: any type */
  type: id.nullable().default(null),
  /** the recipes with any of these tags (or all of them, `tagMode`); none: any tags */
  tags: z.array(z.string().min(1).max(60)).max(60).default([]),
  tagMode: z.enum(['any', 'all']).default('any'),
  /** words in the recipe's name */
  name: z.string().max(120).default(''),
  /** total time at most this many minutes (a recipe with no time given isn't counted) */
  maxMinutes: z.number().int().positive().max(100000).nullable().default(null),
  /** at least this many stars */
  minRating: z.number().int().min(1).max(5).nullable().default(null),
  /** made never, or at least this many times */
  made: z.union([z.literal('never'), z.number().int().min(1).max(1000)]).nullable().default(null),
  /** words in the source (the site's name or the link) */
  source: z.string().max(120).default(''),
  /** the type this cookbook was made for (step 4: "Soup" holds the soups), while its filters are still just that */
  forType: id.optional(),
});
export type Smart = z.infer<typeof Smart>;

export const emptySmart = (): Smart => Smart.parse({});

/** Whether any filter is set (a smart cookbook with none would hold every recipe). */
export const hasFilters = (s: Smart) =>
  !!s.type || s.tags.length > 0 || !!s.name.trim() || s.maxMinutes !== null || s.minRating !== null || s.made !== null || !!s.source.trim();

const lower = (t: string | undefined) => (t ?? '').toLowerCase();

/** Whether a recipe meets every filter that's set. A type deleted from the list is no type (as everywhere else). */
export function matches(r: Recipe, s: Smart, types: RecipeType[]): boolean {
  if (s.type && typeOf(r, types)?.id !== s.type) return false;
  if (s.tags.length) {
    const has = (t: string) => r.tags.some((x) => x.toLowerCase() === t.toLowerCase());
    if (s.tagMode === 'all' ? !s.tags.every(has) : !s.tags.some(has)) return false;
  }
  if (s.name.trim() && !lower(r.title).includes(s.name.trim().toLowerCase())) return false;
  if (s.maxMinutes !== null && (!r.minutes || r.minutes > s.maxMinutes)) return false;
  if (s.minRating !== null && r.rating < s.minRating) return false;
  if (s.made === 'never' && r.timesMade > 0) return false;
  if (typeof s.made === 'number' && r.timesMade < s.made) return false;
  if (s.source.trim() && !`${lower(r.source)} ${lower(r.sourceUrl)}`.includes(s.source.trim().toLowerCase())) return false;
  return true;
}

/** The recipes a smart cookbook holds, newest first; with no filter set, none. */
export function smartRecipes(s: Smart, recipes: Recipe[], types: RecipeType[]): Recipe[] {
  if (!hasFilters(s)) return [];
  return recipes.filter((r) => matches(r, s, types)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ── Each row's words: "Any" until set ──

export const minutesText = (m: number) => (m % 60 === 0 ? `${m / 60} hr` : m > 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`);

export const ROW_TEXT = {
  type: (s: Smart, types: RecipeType[]) => (s.type ? (types.find((t) => t.id === s.type)?.name ?? 'A deleted type') : ''),
  tags: (s: Smart) => (s.tags.length ? s.tags.map(titleCase).join(s.tagMode === 'all' ? ' and ' : ' or ') : ''),
  name: (s: Smart) => (s.name.trim() ? `“${s.name.trim()}”` : ''),
  time: (s: Smart) => (s.maxMinutes !== null ? `${minutesText(s.maxMinutes)} or less` : ''),
  rating: (s: Smart) => (s.minRating === null ? '' : s.minRating === 5 ? '5 stars' : `${s.minRating}+ stars`),
  made: (s: Smart) => (s.made === null ? '' : s.made === 'never' ? 'Never' : s.made === 1 ? 'At least once' : `${s.made}+ times`),
  source: (s: Smart) => (s.source.trim() ? `“${s.source.trim()}”` : ''),
};

/** The filters in words, for a cookbook's header: "Soup · Quick or Weeknight · 30 min or less". */
export function smartText(s: Smart, types: RecipeType[]): string {
  const parts = [
    ROW_TEXT.type(s, types),
    ROW_TEXT.tags(s) && `Tagged ${ROW_TEXT.tags(s)}`,
    ROW_TEXT.name(s) && `Named ${ROW_TEXT.name(s)}`,
    ROW_TEXT.time(s),
    ROW_TEXT.rating(s),
    ROW_TEXT.made(s) && (s.made === 'never' ? 'Never made' : `Made ${ROW_TEXT.made(s).toLowerCase()}`),
    ROW_TEXT.source(s) && `From ${ROW_TEXT.source(s)}`,
  ];
  return parts.filter(Boolean).join(' · ');
}

/** A type's own smart cookbook (step 4): its recipes are that type's. */
export const typeSmart = (typeId: string): Smart => ({ ...emptySmart(), type: typeId, forType: typeId });

/** Whether the filters are still just a type (the type it was made for stays marked only then). */
export const onlyType = (s: Smart): string | undefined => (s.type && !hasFilters({ ...s, type: null }) ? s.type : undefined);

/**
 * A name's words for comparing with a type's: lowercase, "&" read as "and", "and" itself and a plural "s" left out
 * ("Dressings & Sauces" → dressing, sauce). The same reading as …_types_from_cookbooks.sql.
 */
export const nameWords = (name: string): string[] =>
  name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .split(/[^a-z]+/)
    .filter((w) => w && w !== 'and')
    .map((w) => w.replace(/^(.{3,})s$/, '$1'));

/**
 * The type a cookbook is named for ("Soups" → Soup, "Dressings and sauces" → Sauces and dressings): every word of its
 * name is a word of the type's, and it isn't just "main". The first such type in the user's order.
 */
export function typeNamed(name: string, types: RecipeType[]): RecipeType | undefined {
  const words = nameWords(name);
  if (!words.length || words.every((w) => w === 'main')) return undefined;
  return types.find((t) => {
    const its = new Set(nameWords(t.name));
    return words.every((w) => its.has(w));
  });
}
