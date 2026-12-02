// Issue #58: merging recipes item by item (the user's direction: "I don't necessarily want to override one wholesale with
// the other"). Starting from one recipe, every difference is a choice: which name, photo, servings and times, source and
// notes; for an ingredient or a step that both have in different words (¼ tsp nutmeg / ⅛ tsp nutmeg), which one, in
// its place; and whether to bring over a line only one of them has.

import { formatIngredient } from './ingredients';
import { newId, type Ingredient, type Photo, type Recipe, type Step } from './recipe';

const fold = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Words as compared: no case, accents or punctuation (a dot between digits stays: 1.5). */
const words = (t: string) =>
  fold(t)
    .replace(/[^\p{L}\p{N}/.]+/gu, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const lineText = (i: Ingredient) => i.raw ?? formatIngredient(i);
const one = (w: string) => (w.length > 3 && /ies$/.test(w) ? w.replace(/ies$/, 'y') : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w);
/** What an ingredient is, whatever its amount: its name's words, each made singular ("Eggs" and "egg" are one). */
const ingredientName = (i: Ingredient) => words(i.name || lineText(i)).replace(/[/.\d]+/g, ' ').split(' ').filter(Boolean).map(one).join(' ');
const stepWords = (t: string) => new Set(words(t).split(' ').filter((w) => w.length > 2));
/**
 * Two steps are the same step in other words when half of all their words are shared, or most of the shorter one's
 * ("Bake 40 minutes" / "Bake for 45 minutes until set").
 */
const alike = (a: string, b: string) => {
  const [x, y] = [stepWords(a), stepWords(b)];
  if (!x.size || !y.size) return false;
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / (x.size + y.size - shared) >= 0.5 || (shared >= 2 && shared / Math.min(x.size, y.size) >= 0.6);
};
/** A step as compared for being the same: "the", "a" and "an" don't count. */
const stepText = (t: string) => t.replace(/\b(the|a|an)\b/gi, ' ');

export type Option<T> = { from: string; value: T };
/**
 * A line of the merged recipe's ingredients or directions, in order: the same in every recipe (nothing to pick), the same
 * thing in other words (`pick`: one of its options, the first being the starting recipe's), or only in some (`extra`: in
 * or not). A group header is always `same`.
 */
export type Line<T> = { key: string; kind: 'same' | 'pick' | 'extra'; options: Option<T>[]; label: string };
export type ServingsAndTimes = Pick<Recipe, 'servings' | 'servingSize' | 'prepMinutes' | 'cookMinutes' | 'minutes'>;
export type SourceOf = Pick<Recipe, 'source' | 'sourceUrl'>;

/** Everything there is to pick: a field is offered only when the recipes differ in it (else it's an empty list). */
export type MergeChoices = {
  baseId: string;
  /** pick one */
  title: Option<string>[];
  servings: Option<ServingsAndTimes>[];
  source: Option<SourceOf>[];
  /** any of them (all a recipe's photos, all its notes) */
  photos: Option<Photo[]>[];
  notes: Option<string>[];
  ingredients: Line<Ingredient>[];
  steps: Line<Step>[];
};
/** What's picked: a field or a `pick` line → the recipe its option is from; a photo set, notes or `extra` line → in or not. */
export type Picks = Record<string, string | boolean>;

/** The distinct values of a field across the recipes, the starting one's first; nothing when there's one or none. */
function field<T>(recipes: Recipe[], value: (r: Recipe) => T | null, key: (v: T) => string): Option<T>[] {
  const seen = new Set<string>();
  const out: Option<T>[] = [];
  for (const r of recipes) {
    const v = value(r);
    if (v === null) continue;
    const k = key(v);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ from: r.id, value: v });
  }
  return out.length > 1 ? out : [];
}

/**
 * Lines lined up: the starting recipe's in its order; each other recipe's line is the same as one of them (as written,
 * without case or punctuation), the same thing in other words (`similar`), or only in it, placed after the line before
 * it. Group headers aren't compared: the starting recipe's stay, the others' aren't offered.
 */
function align<T extends { id: string; kind?: 'header' }>(
  base: Recipe,
  others: Recipe[],
  items: (r: Recipe) => T[],
  text: (v: T) => string,
  similar: (a: T, b: T) => boolean,
  label: (v: T, n: number) => string,
): Line<T>[] {
  let n = 0;
  const lines: (Line<T> & { matched: number })[] = items(base).map((v) => {
    const header = v.kind === 'header';
    if (!header) n++;
    return { key: `${base.id}:${v.id}`, kind: 'same', options: [{ from: base.id, value: v }], label: label(v, n), matched: header ? others.length : 0 };
  });
  for (const o of others) {
    // the starting recipe's lines this one already matched, and where its next line only it has goes
    const used = new Set<Line<T>>();
    let at = 0;
    const free = (test: (b: T) => boolean) =>
      lines.findIndex((l) => !used.has(l) && l.options[0].from === base.id && l.options[0].value.kind !== 'header' && test(l.options[0].value));
    for (const v of items(o)) {
      if (v.kind === 'header' || !words(text(v))) continue;
      let j = free((b) => words(text(b)) === words(text(v)));
      if (j < 0 && (j = free((b) => similar(b, v))) >= 0) {
        const l = lines[j];
        if (!l.options.some((x) => words(text(x.value)) === words(text(v)))) l.options.push({ from: o.id, value: v });
      }
      if (j >= 0) {
        lines[j].matched++;
        used.add(lines[j]);
        at = j + 1;
      } else {
        lines.splice(at++, 0, { key: `${o.id}:${v.id}`, kind: 'extra', options: [{ from: o.id, value: v }], label: label(v, 0), matched: others.length });
      }
    }
  }
  return lines.map(({ matched, ...l }) => ({
    ...l,
    kind: l.kind === 'extra' ? 'extra' : l.options.length > 1 ? 'pick' : matched < others.length ? 'extra' : 'same',
  }));
}

export function mergeChoices(base: Recipe, others: Recipe[]): MergeChoices {
  const all = [base, ...others];
  const notes = (r: Recipe) => r.notes.trim() || null;
  return {
    baseId: base.id,
    title: field(all, (r) => r.title.trim() || null, (v) => v),
    servings: field(
      all,
      (r) => ({ servings: r.servings, servingSize: r.servingSize, prepMinutes: r.prepMinutes, cookMinutes: r.cookMinutes, minutes: r.minutes }),
      (v) => JSON.stringify(v),
    ),
    source: field(all, (r) => (r.source.trim() || r.sourceUrl?.trim() ? { source: r.source, sourceUrl: r.sourceUrl } : null), (v) => `${words(v.source)}|${v.sourceUrl ?? ''}`),
    photos: field(all, (r) => (r.photos.length ? r.photos : null), (v) => v.map((p) => p.src).join('|')),
    notes: field(all, notes, words),
    ingredients: align(
      base,
      others,
      (r) => r.ingredients,
      lineText,
      (a, b) => !!ingredientName(a) && ingredientName(a) === ingredientName(b),
      (v) => v.name || lineText(v),
    ),
    steps: align(
      base,
      others,
      (r) => r.steps,
      (s) => stepText(s.text),
      (a, b) => alike(a.text, b.text),
      (_s, n) => (n ? `Step ${n}` : ''),
    ),
  };
}

/** Is there anything to pick? */
export const anyChoice = (c: MergeChoices) =>
  !!(c.title.length || c.servings.length || c.source.length || c.photos.length || c.notes.length) ||
  [...c.ingredients, ...c.steps].some((l) => l.kind !== 'same');

/**
 * What's picked to start with: the starting recipe as it is (its version of each line, its lines only it has), plus
 * what it lacks: a photo, source or notes when it has none, and the others' lines in a part (ingredients, directions)
 * it has nothing in.
 */
export function defaultPicks(c: MergeChoices): Picks {
  const picks: Picks = {};
  const firstOr = <T,>(opts: Option<T>[]) => (opts.some((o) => o.from === c.baseId) ? c.baseId : opts[0]?.from);
  for (const f of ['title', 'servings', 'source'] as const) if (c[f].length) picks[f] = firstOr<unknown>(c[f])!;
  for (const f of ['photos', 'notes'] as const) {
    const pick = firstOr<unknown>(c[f]);
    c[f].forEach((o) => (picks[`${f}:${o.from}`] = o.from === pick));
  }
  for (const lines of [c.ingredients, c.steps]) {
    const baseHasSome = lines.some((l) => l.options[0].from === c.baseId && l.options[0].value.kind !== 'header');
    for (const l of lines) {
      if (l.kind === 'pick') picks[l.key] = l.options[0].from;
      if (l.kind === 'extra') picks[l.key] = l.options[0].from === c.baseId || !baseHasSome;
    }
  }
  return picks;
}

/** The merged recipe's own content (the starting recipe with what's picked); ids made unique where lines met. */
export function pickedRecipe(base: Recipe, others: Recipe[], c: MergeChoices, picks: Picks): Recipe {
  const all = [base, ...others];
  const one = <T,>(f: 'title' | 'servings' | 'source', opts: Option<T>[]) => opts.find((o) => o.from === picks[f])?.value;
  const some = <T,>(f: 'photos' | 'notes', opts: Option<T>[]) => opts.filter((o) => picks[`${f}:${o.from}`]).map((o) => o.value);
  const lines = <T extends { id: string }>(ls: Line<T>[]) => {
    const ids = new Set<string>();
    return ls.flatMap((l) => {
      const v = l.kind === 'pick' ? (l.options.find((o) => o.from === picks[l.key]) ?? l.options[0]).value : l.kind === 'extra' && !picks[l.key] ? null : l.options[0].value;
      if (!v) return [];
      const unique = ids.has(v.id) ? { ...v, id: newId() } : v;
      ids.add(unique.id);
      return [unique];
    });
  };
  // a field nobody differs in: the starting recipe's, or the first one that has it
  const firstWith = <T,>(value: (r: Recipe) => T, has: (v: T) => boolean) => all.map(value).find(has) ?? value(base);
  return {
    ...base,
    title: c.title.length ? one('title', c.title)! : base.title,
    ...(c.servings.length ? one('servings', c.servings) : {}),
    ...(c.source.length ? one('source', c.source) : firstWith((r): SourceOf => ({ source: r.source, sourceUrl: r.sourceUrl }), (v) => !!(v.source || v.sourceUrl))),
    photos: c.photos.length ? some('photos', c.photos).flat().slice(0, 30) : firstWith((r) => r.photos, (v) => v.length > 0),
    notes: c.notes.length ? some('notes', c.notes).join('\n\n').slice(0, 20000) : firstWith((r) => r.notes.trim(), Boolean),
    ingredients: lines(c.ingredients).slice(0, 400),
    steps: lines(c.steps).slice(0, 200),
  };
}
