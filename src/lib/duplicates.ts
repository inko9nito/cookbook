// Issue #58: finding recipes that are the same recipe twice, and merging them into one. Settings → Duplicates lists them
// in groups; the user picks the one to keep, and Merge moves everything that pointed at the others onto it.

import { formatIngredient } from './ingredients';
import { sameLink } from './read-recipe';
import { uncategorizedIds, coversOf, type Cookbook } from './cookbook';
import type { GroceryItem } from './groceries';
import type { Planned } from './planner';
import type { Ingredient, Recipe } from './recipe';

const fold = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** A name as compared: no accents, case, punctuation or a trailing "copy" / "(2)" ("Pho (copy)" is "pho"). */
export const nameKey = (title: string) =>
  fold(title)
    .replace(/\(\s*(copy|\d+)\s*\)\s*$|\s+(copy|\d+)\s*$/, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** An ingredient line as compared (its words as written, without case, accents or punctuation). */
const lineKey = (i: Ingredient) => fold(i.raw ?? formatIngredient(i)).replace(/[^\p{L}\p{N}/.]+/gu, ' ').trim();
// each recipe's name and lines worked out once (comparing every pair of a few hundred recipes)
const known = new WeakMap<Recipe, { name: string; lines: Set<string> }>();
const factsOf = (r: Recipe) => {
  let f = known.get(r);
  if (!f) {
    f = { name: nameKey(r.title), lines: new Set(r.ingredients.filter((i) => i.kind !== 'header').map(lineKey).filter(Boolean)) };
    known.set(r, f);
  }
  return f;
};

/** Why two recipes look like the same one, or nothing. */
export type Why = 'name' | 'link' | 'ingredients';
export function sameRecipe(a: Recipe, b: Recipe): Why | null {
  if (a.sourceUrl?.trim() && b.sourceUrl?.trim() && sameLink(a.sourceUrl, b.sourceUrl)) return 'link';
  if (a.prepearIds?.some((p) => b.prepearIds?.includes(p))) return 'link';
  const [fa, fb] = [factsOf(a), factsOf(b)];
  if (fa.name && fa.name === fb.name) return 'name';
  // most of the lines of the shorter list in the longer one, with at least four lines
  const [la, lb] = [fa.lines, fb.lines];
  const [few, many] = la.size <= lb.size ? [la, lb] : [lb, la];
  if (few.size >= 4 && [...few].filter((l) => many.has(l)).length >= Math.ceil(few.size * 0.8)) return 'ingredients';
  return null;
}

/** A pair as kept in settings `notDuplicates`. */
export const pairKey = (a: string, b: string) => [a, b].sort().join('|');

export type DuplicateGroup = { key: string; why: Why; recipes: Recipe[] };

/**
 * The recipes that look like the same recipe, in groups (two recipes alike, and a third like either, are one group),
 * leaving out pairs the user said aren't. Each group's recipes oldest first; groups by their first recipe's name.
 */
export function duplicateGroups(recipes: Recipe[], notDuplicates: string[] = []): DuplicateGroup[] {
  const not = new Set(notDuplicates);
  const parent = new Map(recipes.map((r) => [r.id, r.id]));
  const root = (id: string): string => (parent.get(id) === id ? id : root(parent.get(id)!));
  const why = new Map<string, Why>();
  // only compare where they could match: by name, by link, or both with ingredients (a library of a few hundred)
  for (let i = 0; i < recipes.length; i++) {
    for (let j = i + 1; j < recipes.length; j++) {
      const [a, b] = [recipes[i], recipes[j]];
      if (not.has(pairKey(a.id, b.id))) continue;
      const w = sameRecipe(a, b);
      if (!w) continue;
      const [ra, rb] = [root(a.id), root(b.id)];
      if (ra !== rb) parent.set(rb, ra);
      const r = root(a.id);
      // the strongest reason in the group: a link, then a name, then ingredients
      const order: Why[] = ['link', 'name', 'ingredients'];
      const was = why.get(r) ?? why.get(ra) ?? why.get(rb);
      why.set(r, was && order.indexOf(was) < order.indexOf(w) ? was : w);
    }
  }
  const groups = new Map<string, Recipe[]>();
  for (const r of recipes) {
    const k = root(r.id);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.entries()]
    .filter(([, rs]) => rs.length > 1)
    .map(([k, rs]) => {
      const sorted = [...rs].sort((x, y) => x.createdAt.localeCompare(y.createdAt));
      return { key: sorted.map((r) => r.id).join('|'), why: why.get(k) ?? 'name', recipes: sorted };
    })
    .sort((x, y) => x.recipes[0].title.localeCompare(y.recipes[0].title));
}

/** How complete a recipe is: the one to keep by default is the most complete (then the most cooked, then the oldest). */
const fullness = (r: Recipe) =>
  r.ingredients.length + r.steps.length + (r.photos.length ? 5 : 0) + (r.notes.trim() ? 2 : 0) + (r.sourceUrl ? 1 : 0) + (r.type ? 1 : 0);
export const bestOf = (rs: Recipe[]): Recipe =>
  [...rs].sort((a, b) => fullness(b) - fullness(a) || b.timesMade - a.timesMade || a.createdAt.localeCompare(b.createdAt))[0];

/** A step as compared, like an ingredient line. */
const stepKey = (text: string) => fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const notesKey = (notes: string) => stepKey(notes);

/**
 * What a recipe has that the others don't (the compare step before merging, and what goes into the kept one's notes):
 * its ingredient lines and steps that aren't in any of them, compared as written but without case, punctuation or
 * order, and its notes when theirs aren't the same. Group headers aren't compared. A step is numbered as in its recipe.
 */
export type Only = { ingredients: string[]; steps: { n: number; text: string }[]; notes: string };
export function onlyIn(r: Recipe, others: Recipe[]): Only {
  const lines = new Set(others.flatMap((o) => o.ingredients.filter((i) => i.kind !== 'header').map(lineKey)));
  const steps = new Set(others.flatMap((o) => o.steps.filter((t) => t.kind !== 'header').map((t) => stepKey(t.text))));
  const notes = new Set(others.map((o) => notesKey(o.notes)));
  return {
    ingredients: r.ingredients.filter((i) => i.kind !== 'header' && lineKey(i) && !lines.has(lineKey(i))).map((i) => i.raw ?? formatIngredient(i)),
    steps: r.steps
      .filter((t) => t.kind !== 'header')
      .map((t, n) => ({ n: n + 1, text: t.text.trim() }))
      .filter((t) => t.text && !steps.has(stepKey(t.text))),
    notes: r.notes.trim() && !notes.has(notesKey(r.notes)) ? r.notes.trim() : '',
  };
}
export const differs = (d: Only) => d.ingredients.length + d.steps.length > 0 || !!d.notes;

/**
 * The kept recipe's notes with what each other one has that it doesn't, so nothing is lost silently: another's notes
 * alone (the kept one has none) come as they are; ingredient lines or steps it doesn't have come under "From “Name”".
 */
function mergedNotes(keep: Recipe, others: Recipe[]): string {
  const parts = [keep.notes.trim()];
  others.forEach((o, i) => {
    const d = onlyIn(o, [keep, ...others.slice(0, i)]);
    if (!d.ingredients.length && !d.steps.length) {
      if (d.notes) parts.push(parts.some(Boolean) ? `From “${o.title}”:\n${d.notes}` : d.notes);
      return;
    }
    parts.push(
      [
        `From “${o.title}” (merged):`,
        ...(d.ingredients.length ? ['Ingredients', ...d.ingredients.map((t) => `• ${t}`)] : []),
        ...(d.steps.length ? ['Directions', ...d.steps.map((t) => `${t.n}. ${t.text}`)] : []),
        ...(d.notes ? ['Notes', d.notes] : []),
      ].join('\n'),
    );
  });
  return parts.filter(Boolean).join('\n\n').slice(0, 20000);
}

/**
 * The kept recipe with what the others add: their tags, a type, photos, source and link where it has none, what only
 * they have in its notes, the times made added up, the best rating, the earliest date added, the latest made, and
 * Prepear's ids (so importing again still skips them).
 */
export function mergedRecipe(keep: Recipe, others: Recipe[]): Recipe {
  const all = [keep, ...others];
  const first = <T,>(f: (r: Recipe) => T | undefined | null | '') => all.map(f).find((v) => !!v) || undefined;
  const made = all.map((r) => r.lastMadeAt).filter((d): d is string => !!d).sort();
  const prepear = [...new Set(all.flatMap((r) => r.prepearIds ?? []))].slice(0, 10);
  return {
    ...keep,
    tags: [...new Set(all.flatMap((r) => r.tags))].slice(0, 60),
    type: keep.type ?? first((r) => r.type),
    photos: keep.photos.length ? keep.photos : (first((r) => (r.photos.length ? r.photos : null)) ?? []),
    notes: mergedNotes(keep, others),
    source: keep.source || (first((r) => r.source) ?? ''),
    sourceUrl: keep.sourceUrl || first((r) => r.sourceUrl),
    timesMade: all.reduce((n, r) => n + r.timesMade, 0),
    rating: Math.max(...all.map((r) => r.rating)),
    createdAt: all.map((r) => r.createdAt).sort()[0],
    lastMadeAt: made.length ? made[made.length - 1] : keep.lastMadeAt,
    ...(prepear.length ? { prepearIds: prepear } : {}),
  };
}

/** A cookbook with the others' places taken by the kept recipe (once in each place), or itself when they aren't in it. */
export function cookbookMerged(c: Cookbook, keepId: string, otherIds: string[]): Cookbook {
  const gone = new Set(otherIds);
  const swap = (ids: string[]) => [...new Set(ids.map((id) => (gone.has(id) ? keepId : id)))];
  const touches = (ids: string[]) => ids.some((id) => gone.has(id));
  const covers = coversOf(c);
  if (!touches(c.recipeIds) && !c.sections.some((s) => touches(s.recipeIds)) && !touches(covers)) return c;
  // a recipe in a section isn't Uncategorized too (issue #171)
  const merged = {
    ...c,
    recipeIds: swap(c.recipeIds),
    sections: c.sections.map((s) => (touches(s.recipeIds) ? { ...s, recipeIds: swap(s.recipeIds) } : s)),
    ...(touches(covers) ? { coverRecipeIds: covers.map((id) => (gone.has(id) ? (covers.includes(keepId) ? '' : keepId) : id)) } : {}),
    ...(c.coverRecipeId && gone.has(c.coverRecipeId) ? { coverRecipeId: keepId } : {}),
  };
  return { ...merged, recipeIds: uncategorizedIds(merged) };
}

/** Everything a merge changes besides the recipes themselves. */
export type MergePlan = {
  recipe: Recipe;
  deleteIds: string[];
  cookbooks: Cookbook[];
  planned: Planned[];
  /** grocery rows moved onto the kept recipe's ingredient with the same line */
  groceries: GroceryItem[];
  /** other recipes whose ingredients were made from one of the others (issue #11) */
  linking: Recipe[];
};

export function mergePlan(keep: Recipe, others: Recipe[], all: { recipes: Recipe[]; cookbooks: Cookbook[]; planned: Planned[]; groceries: GroceryItem[] }): MergePlan {
  const ids = others.map((r) => r.id);
  const gone = new Set(ids);
  const keepLine = new Map(keep.ingredients.filter((i) => i.kind !== 'header').map((i) => [lineKey(i), i.id]));
  const otherLine = new Map(others.flatMap((r) => r.ingredients.map((i) => [`${r.id}:${i.id}`, lineKey(i)] as const)));
  return {
    recipe: mergedRecipe(keep, others),
    deleteIds: ids,
    cookbooks: all.cookbooks.filter((c) => !c.smart).flatMap((c) => {
      const m = cookbookMerged(c, keep.id, ids);
      return m === c ? [] : [m];
    }),
    planned: all.planned.filter((p) => p.recipeId && gone.has(p.recipeId)).map((p) => ({ ...p, recipeId: keep.id })),
    groceries: all.groceries.flatMap((g) => {
      if (!g.recipeId || !gone.has(g.recipeId)) return [];
      const to = keepLine.get(otherLine.get(`${g.recipeId}:${g.ingredientId}`) ?? '');
      return to ? [{ ...g, recipeId: keep.id, ingredientId: to }] : [];
    }),
    linking: all.recipes
      .filter((r) => !gone.has(r.id) && r.id !== keep.id && r.ingredients.some((i) => i.recipeId && gone.has(i.recipeId)))
      .map((r) => ({ ...r, ingredients: r.ingredients.map((i) => (i.recipeId && gone.has(i.recipeId) ? { ...i, recipeId: keep.id } : i)) })),
  };
}
