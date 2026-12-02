import { describe, expect, test } from 'vitest';
import { emptyRecipe, type Ingredient, type Recipe } from './recipe';
import { anyChoice, defaultPicks, mergeChoices, pickedRecipe } from './merge';

const ing = (id: string, raw: string, name = raw.replace(/^[\d/ ]+(tsp|tbsp|cups?)?\s*/, '')): Ingredient => ({ id, raw, amount: '', unit: '', name, note: '' }) as Ingredient;
const r = (id: string, over: Partial<Recipe> = {}): Recipe => ({ ...emptyRecipe(), id, title: id, createdAt: '2026-11-01T10:00:00.000Z', ...over });
const photo = (src: string) => ({ id: src, src });

describe('merging item by item (issue #58)', () => {
  const mine = r('mine', {
    title: 'Corn pudding',
    photos: [photo('/a.jpg')],
    ingredients: [ing('m1', '2 eggs'), ing('m2', '1/4 tsp nutmeg'), ing('m3', '1 cup milk')],
    steps: [{ id: 's1', text: 'Whisk the eggs and milk.' }, { id: 's2', text: 'Bake 40 minutes.' }],
  });
  const hers = r('hers', {
    title: 'Grandma’s corn pudding',
    photos: [photo('/b.jpg')],
    ingredients: [ing('h1', '2 Eggs'), ing('h2', '1/8 tsp nutmeg'), ing('h3', '1 tbsp sugar'), ing('h4', '1 cup milk')],
    steps: [{ id: 't1', text: 'whisk the eggs and the milk' }, { id: 't2', text: 'Bake for 45 minutes until set.' }, { id: 't3', text: 'Rest 10 minutes.' }],
    notes: 'From Grandma',
  });
  const c = mergeChoices(mine, [hers]);

  test('lines up the same thing in other words, and what only one has, in place', () => {
    expect(c.ingredients.map((l) => [l.kind, l.options.map((o) => o.value.raw)])).toEqual([
      ['same', ['2 eggs']],
      ['pick', ['1/4 tsp nutmeg', '1/8 tsp nutmeg']],
      ['extra', ['1 tbsp sugar']],
      ['same', ['1 cup milk']],
    ]);
    expect(c.steps.map((l) => [l.kind, l.label, l.options.length])).toEqual([
      ['same', 'Step 1', 1],
      ['pick', 'Step 2', 2],
      ['extra', '', 1],
    ]);
    expect(c.title.map((o) => o.value)).toEqual(['Corn pudding', 'Grandma’s corn pudding']);
    expect(c.photos.map((o) => o.from)).toEqual(['mine', 'hers']);
    expect(c.notes).toEqual([]); // only one has notes: nothing to pick, they come along
    expect(anyChoice(c)).toBe(true);
  });

  test('starts as the starting recipe, with what it lacks', () => {
    const picked = pickedRecipe(mine, [hers], c, defaultPicks(c));
    expect(picked.ingredients.map((i) => i.raw)).toEqual(['2 eggs', '1/4 tsp nutmeg', '1 cup milk']);
    expect(picked.photos.map((p) => p.src)).toEqual(['/a.jpg']);
    expect(picked.notes).toBe('From Grandma');
    expect(picked.title).toBe('Corn pudding');
  });

  test('the ⅛ tsp in place of the ¼ tsp, and the other photo (the user’s example)', () => {
    const picks = { ...defaultPicks(c), [c.ingredients[1].key]: 'hers', 'photos:mine': false, 'photos:hers': true, [c.ingredients[2].key]: true };
    const picked = pickedRecipe(mine, [hers], c, picks);
    expect(picked.ingredients.map((i) => i.raw)).toEqual(['2 eggs', '1/8 tsp nutmeg', '1 tbsp sugar', '1 cup milk']);
    expect(picked.photos.map((p) => p.src)).toEqual(['/b.jpg']);
    expect(picked.id).toBe('mine');
  });

  test('a starting recipe with no ingredients takes the other’s; ids stay unique', () => {
    const empty = r('e', { steps: mine.steps });
    const cc = mergeChoices(empty, [mine]);
    expect(pickedRecipe(empty, [mine], cc, defaultPicks(cc)).ingredients.map((i) => i.raw)).toEqual(['2 eggs', '1/4 tsp nutmeg', '1 cup milk']);
    // a copy with the same ids: both versions of a line can't share one id
    const copy = { ...mine, id: 'copy', ingredients: [ing('m1', '3 eggs'), ...mine.ingredients.slice(1)] };
    const c2 = mergeChoices(mine, [copy]);
    const both = pickedRecipe(mine, [copy], c2, { ...defaultPicks(c2), [c2.ingredients[0].key]: 'copy' });
    expect(both.ingredients.map((i) => i.raw)).toEqual(['3 eggs', '1/4 tsp nutmeg', '1 cup milk']);
    expect(new Set(both.ingredients.map((i) => i.id)).size).toBe(3);
  });

  test('nothing different: nothing to pick', () => {
    expect(anyChoice(mergeChoices(mine, [{ ...mine, id: 'twin' }]))).toBe(false);
  });
});
