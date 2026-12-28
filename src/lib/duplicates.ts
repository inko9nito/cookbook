// Issue #58: finding recipes that are the same recipe twice, and merging them into one. Settings → Duplicates lists them
// in groups; the user picks the one to keep, and Merge moves everything that pointed at the others onto it.

import { formatIngredient } from './ingredients';
import { linkKey } from './read-recipe';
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
// each recipe's link, name and lines worked out once: taking links apart for every pair held up every save (comparing every pair of a few hundred recipes)
const known = new WeakMap<Recipe, { link: string; name: string; lines: Set<string> }>();
const factsOf = (r: Recipe) => {
  let f = known.get(r);
  if (!f) {
    f = { link: r.sourceUrl?.trim() ? linkKey(r.sourceUrl) : '', name: nameKey(r.title), lines: new Set(r.ingredients.filter((i) => i.kind !== 'header').map(lineKey).filter(Boolean)) };
    known.set(r, f);
  }
  return f;
};

/** What an ingredient is, whatever its amount (for moving grocery rows). */
const nameOf = (i: Ingredient) => fold(i.name || '').replace(/[^\p{L}]+/gu, ' ').trim();

/** Why two recipes look like the same one, or nothing. */
export type Why = 'name' | 'link' | 'ingredients';
export function sameRecipe(a: Recipe, b: Recipe): Why | null {
  const [fa, fb] = [factsOf(a), factsOf(b)];
  if (fa.link && fa.link === fb.link) return 'link';
  if (a.prepearIds?.some((p) => b.prepearIds?.includes(p))) return 'link';
  if (fa.name && fa.name === fb.name) return 'name';
  // most of the lines of the shorter list in the longer one, with at least four lines
  const [la, lb] = [fa.lines, fb.lines];
  const [few, many] = la.size <= lb.size ? [la, lb] : [lb, la];
  if (few.size < 4) return null;
  let missing = few.size - Math.ceil(few.size * 0.8); // how many it can lack; most pairs run out at once
  for (const l of few) if (!many.has(l) && --missing < 0) return null;
  return 'ingredients';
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
      const w = sameRecipe(a, b);
      if (!w || not.has(pairKey(a.id, b.id))) continue;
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

/**
 * The merged recipe: its content as picked (`pickedRecipe()`, `src/lib/merge.ts`: name, photos, servings and times,
 * source, notes, ingredients, directions), under the kept one's id, with what's combined from all of them without
 * asking: every tag, a type, the times made added up, the best rating, the earliest date added, the latest made, and
 * Prepear's ids (so importing again still skips them).
 */
export function mergedRecipe(keep: Recipe, others: Recipe[], content: Recipe): Recipe {
  const all = [keep, ...others];
  const made = all.map((r) => r.lastMadeAt).filter((d): d is string => !!d).sort();
  const prepear = [...new Set(all.flatMap((r) => r.prepearIds ?? []))].slice(0, 10);
  return {
    ...content,
    id: keep.id,
    tags: [...new Set(all.flatMap((r) => r.tags))].slice(0, 60),
    type: keep.type ?? all.map((r) => r.type).find(Boolean),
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

export function mergePlan(
  keep: Recipe,
  others: Recipe[],
  all: { recipes: Recipe[]; cookbooks: Cookbook[]; planned: Planned[]; groceries: GroceryItem[] },
  /** the content as picked (defaults: the kept recipe as it is) */
  content: Recipe = keep,
): MergePlan {
  const ids = others.map((r) => r.id);
  const gone = new Set(ids);
  const recipe = mergedRecipe(keep, others, content);
  // a grocery row for one of the others' lines moves to the merged recipe's line: the same line brought over, else the
  // line written the same, else the same ingredient in other words (¼ tsp nutmeg for ⅛ tsp nutmeg)
  const lines = recipe.ingredients.filter((i) => i.kind !== 'header');
  const byKey = new Map(lines.map((i) => [lineKey(i), i.id]));
  const byName = new Map(lines.map((i) => [nameOf(i), i.id]));
  const otherLine = new Map(others.flatMap((r) => r.ingredients.map((i) => [`${r.id}:${i.id}`, i] as const)));
  const lineFor = (g: GroceryItem) => {
    const was = otherLine.get(`${g.recipeId}:${g.ingredientId}`);
    if (!was) return undefined;
    if (lines.some((i) => i === was)) return was.id;
    return byKey.get(lineKey(was)) ?? (nameOf(was) ? byName.get(nameOf(was)) : undefined);
  };
  return {
    recipe,
    deleteIds: ids,
    cookbooks: all.cookbooks.filter((c) => !c.smart).flatMap((c) => {
      const m = cookbookMerged(c, keep.id, ids);
      return m === c ? [] : [m];
    }),
    planned: all.planned.filter((p) => p.recipeId && gone.has(p.recipeId)).map((p) => ({ ...p, recipeId: keep.id })),
    groceries: all.groceries.flatMap((g) => {
      if (!g.recipeId || !gone.has(g.recipeId)) return [];
      const to = lineFor(g);
      return to ? [{ ...g, recipeId: keep.id, ingredientId: to }] : [];
    }),
    linking: all.recipes
      .filter((r) => !gone.has(r.id) && r.id !== keep.id && r.ingredients.some((i) => i.recipeId && gone.has(i.recipeId)))
      .map((r) => ({ ...r, ingredients: r.ingredients.map((i) => (i.recipeId && gone.has(i.recipeId) ? { ...i, recipeId: keep.id } : i)) })),
  };
}
