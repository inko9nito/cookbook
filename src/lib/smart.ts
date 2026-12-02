// Issue #69, steps 3–4: smart cookbooks, like Apple Music's smart playlists. A smart cookbook keeps no recipes of its
// own: it holds rules, and its recipes are the ones that match them, worked out on the phone as recipes change. The
// rules are rows like a shop's Filter screen (the user's direction): Type, Tags, Name, Total time, Rating, Cooked,
// Source, each "Any" until set; Type, Tags, Name and Source take some things in and leave others out. Shared by the app and the API (the server only checks and keeps them).

import { z } from 'zod';
import { titleCase, typeOf, type Recipe, type RecipeType } from './recipe';

const id = z.string().min(1).max(64);

const ids = z.array(id).max(60).default([]);
const words = z.string().max(120).default('');

/**
 * A rule that can take some choices in and leave others out (the user: "it can have these words but not these"): the
 * ones in (any of them), the ones out (none of them).
 */
const SmartShape = z.object({
  /** a recipe goes in when it matches all the rules set (the default), or any of them */
  match: z.enum(['all', 'any']).default('all'),
  /** recipes of any of these types (ids), and none of `typesNot` */
  types: ids,
  typesNot: ids,
  /** recipes with any of these tags (or all of them, `tagMode`), and none of `tagsNot` */
  tags: z.array(z.string().min(1).max(60)).max(60).default([]),
  tagMode: z.enum(['any', 'all']).default('any'),
  tagsNot: z.array(z.string().min(1).max(60)).max(60).default([]),
  /** words the name has (all of them), and words it doesn't have (none of them) */
  name: words,
  nameNot: words,
  /** total time at most this many minutes (a recipe with no time given isn't counted) */
  maxMinutes: z.number().int().positive().max(100000).nullable().default(null),
  /** at least this many stars */
  minRating: z.number().int().min(1).max(5).nullable().default(null),
  /** made never, or at least this many times */
  made: z.union([z.literal('never'), z.number().int().min(1).max(1000)]).nullable().default(null),
  /** from any of these sources (the source as the recipe has it), and none of `sourcesNot` */
  sources: z.array(z.string().min(1).max(300)).max(60).default([]),
  sourcesNot: z.array(z.string().min(1).max(300)).max(60).default([]),
  /** the type this cookbook was made for (step 4: "Soup" holds the soups), while its rules are still just that */
  forType: id.optional(),
});

/**
 * Rules kept by the earlier shapes of this screen (only deploy previews have them; it changed twice before it shipped):
 * a list of rules ({ field, test, value }) with the type made for in `type`, or one type in `type` (with `typeNot`),
 * tags left out with `tagMode: 'none'`, and a source in `source`. Read as the rules they meant.
 */
function fromEarlier(v: unknown): unknown {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const o: Record<string, unknown> = { ...(v as Record<string, unknown>) };
  if (Array.isArray(o.rules)) {
    const rules = o.rules as { field?: string; test?: string; value?: string }[];
    const values = (field: string, test: string) => rules.filter((r) => r.field === field && r.test === test && r.value).map((r) => String(r.value));
    o.types = values('type', 'is');
    o.typesNot = values('type', 'isNot');
    o.tags = values('tag', 'is');
    o.tagsNot = values('tag', 'isNot');
    o.name = values('name', 'contains').join(' ');
    o.nameNot = values('name', 'notContains').join(' ');
    if (typeof o.type === 'string') o.forType = o.type;
    delete o.rules;
    delete o.type;
  } else if (typeof o.type === 'string' || o.type === null) {
    if (o.type) o[o.typeNot ? 'typesNot' : 'types'] = [o.type];
    delete o.type;
    delete o.typeNot;
  }
  if (o.tagMode === 'none') {
    o.tagsNot = o.tags;
    o.tags = [];
    o.tagMode = 'any';
  }
  if (typeof o.source === 'string') {
    if (o.source.trim()) o.sources = [o.source.trim()];
    delete o.source;
  }
  return o;
}

export const Smart = z.preprocess(fromEarlier, SmartShape);
export type Smart = z.infer<typeof SmartShape>;

export const emptySmart = (): Smart => Smart.parse({});

const wordsOf = (t: string) => t.toLowerCase().split(/\s+/).filter(Boolean);

/** Which rules are set, each one row. */
const RULES_SET = (s: Smart) => ({
  type: s.types.length > 0 || s.typesNot.length > 0,
  tags: s.tags.length > 0 || s.tagsNot.length > 0,
  name: wordsOf(s.name).length > 0 || wordsOf(s.nameNot).length > 0,
  time: s.maxMinutes !== null,
  rating: s.minRating !== null,
  made: s.made !== null,
  source: s.sources.length > 0 || s.sourcesNot.length > 0,
});

/** Whether any rule is set (a smart cookbook with none would hold every recipe). */
export const hasFilters = (s: Smart) => Object.values(RULES_SET(s)).some(Boolean);

/** How many rules are set (all or any only matters with two). */
export const filterCount = (s: Smart) => Object.values(RULES_SET(s)).filter(Boolean).length;

const lower = (t: string | undefined) => (t ?? '').toLowerCase();
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Whether a recipe meets the rules that are set: all of them, or any (`match`); each rule takes its choices in and
 * leaves the others out. A type deleted from the list is no type (as everywhere else).
 */
export function matches(r: Recipe, s: Smart, types: RecipeType[]): boolean {
  const set = RULES_SET(s);
  const has = (t: string) => r.tags.some((x) => same(x, t));
  const typeId = typeOf(r, types)?.id;
  const title = lower(r.title);
  const tests: boolean[] = [];
  if (set.type) tests.push((!s.types.length || (!!typeId && s.types.includes(typeId))) && !(typeId && s.typesNot.includes(typeId)));
  if (set.tags) tests.push((!s.tags.length || (s.tagMode === 'all' ? s.tags.every(has) : s.tags.some(has))) && !s.tagsNot.some(has));
  if (set.name) tests.push(wordsOf(s.name).every((w) => title.includes(w)) && !wordsOf(s.nameNot).some((w) => title.includes(w)));
  if (set.time) tests.push(!!r.minutes && r.minutes <= s.maxMinutes!);
  if (set.rating) tests.push(r.rating >= s.minRating!);
  if (set.made) tests.push(s.made === 'never' ? r.timesMade === 0 : r.timesMade >= (s.made as number));
  if (set.source) tests.push((!s.sources.length || s.sources.some((x) => same(x, r.source))) && !s.sourcesNot.some((x) => same(x, r.source)));
  return s.match === 'any' ? tests.some(Boolean) : tests.every(Boolean);
}

/** The recipes a smart cookbook holds, newest first; with no rule set, none. */
export function smartRecipes(s: Smart, recipes: Recipe[], types: RecipeType[]): Recipe[] {
  if (!hasFilters(s)) return [];
  return recipes.filter((r) => matches(r, s, types)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ── Each row's words: "Any" until set ──

export const minutesText = (m: number) => (m % 60 === 0 ? `${m / 60} hr` : m > 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`);

/** Ins and outs in words: "Soup or Salad, not Dessert", "Not Dessert". */
const inOut = (ins: string[], outs: string[], join = ' or ') =>
  [ins.join(join), outs.length ? `${ins.length ? 'not' : 'Not'} ${outs.join(' or ')}` : ''].filter(Boolean).join(', ');
const quoted = (t: string) => (t.trim() ? `“${t.trim()}”` : '');

export const ROW_TEXT = {
  type: (s: Smart, types: RecipeType[]) => {
    const nameOf = (id: string) => types.find((t) => t.id === id)?.name ?? 'a deleted type';
    return inOut(s.types.map(nameOf), s.typesNot.map(nameOf));
  },
  tags: (s: Smart) => inOut(s.tags.map(titleCase), s.tagsNot.map(titleCase), s.tagMode === 'all' ? ' and ' : ' or '),
  name: (s: Smart) => inOut(quoted(s.name) ? [quoted(s.name)] : [], quoted(s.nameNot) ? [quoted(s.nameNot)] : []),
  time: (s: Smart) => (s.maxMinutes !== null ? `${minutesText(s.maxMinutes)} or less` : ''),
  rating: (s: Smart) => (s.minRating === null ? '' : s.minRating === 5 ? '5 stars' : `${s.minRating}+ stars`),
  made: (s: Smart) => (s.made === null ? '' : s.made === 'never' ? 'Never' : s.made === 1 ? 'At least once' : `${s.made}+ times`),
  source: (s: Smart) => inOut(s.sources, s.sourcesNot),
};

/** The rules in words: "Soup · Tagged Quick or Weeknight, not Vegan · 30 min or less" (with Any rule: "… or …"). */
export function smartText(s: Smart, types: RecipeType[]): string {
  const set = RULES_SET(s);
  const lead = (yes: string, no: string, text: string, onlyOut: boolean) => (onlyOut ? `${no} ${text.replace(/^Not /, '')}` : `${yes} ${text}`);
  const parts = [
    set.type && ROW_TEXT.type(s, types),
    set.tags && lead('Tagged', 'Not tagged', ROW_TEXT.tags(s), !s.tags.length),
    set.name && lead('Named', 'Not named', ROW_TEXT.name(s), !wordsOf(s.name).length),
    set.time && ROW_TEXT.time(s),
    set.rating && ROW_TEXT.rating(s),
    set.made && (s.made === 'never' ? 'Never made' : `Made ${ROW_TEXT.made(s).toLowerCase()}`),
    set.source && lead('From', 'Not from', ROW_TEXT.source(s), !s.sources.length),
  ];
  return parts.filter(Boolean).join(s.match === 'any' ? ' or ' : ' · ');
}

/** A type's own smart cookbook (step 4): its recipes are that type's. */
export const typeSmart = (typeId: string): Smart => ({ ...emptySmart(), types: [typeId], forType: typeId });

/** Whether the filters are still just a type (the type it was made for stays marked only then). */
export const onlyType = (s: Smart): string | undefined =>
  s.types.length === 1 && !s.typesNot.length && !hasFilters({ ...s, types: [] }) ? s.types[0] : undefined;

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
