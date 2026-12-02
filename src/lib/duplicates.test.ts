import { describe, expect, test } from 'vitest';
import { emptyRecipe, type Ingredient, type Recipe } from './recipe';
import { bestOf, cookbookMerged, duplicateGroups, mergePlan, mergedRecipe, nameKey, onlyIn, pairKey, sameRecipe } from './duplicates';
import type { Cookbook } from './cookbook';

const ing = (id: string, raw: string): Ingredient => ({ id, raw, amount: '', unit: '', name: raw, note: '' }) as Ingredient;
const r = (id: string, over: Partial<Recipe> = {}): Recipe => ({ ...emptyRecipe(), id, title: id, createdAt: `2026-11-0${id.length}T10:00:00.000Z`, ...over });
const lines = (...raw: string[]) => raw.map((t, n) => ing(`i${n}`, t));

describe('duplicates (issue #58)', () => {
  test('names as compared', () => {
    expect(nameKey('Chicken Soup')).toBe(nameKey('chicken soup!'));
    expect(nameKey('Pho (copy)')).toBe('pho');
    expect(nameKey('Pho 2')).toBe('pho');
    expect(nameKey('Crème brûlée')).toBe('creme brulee');
    expect(nameKey('Mac & Cheese')).toBe(nameKey('Mac and cheese'));
  });

  test('what makes two recipes the same', () => {
    expect(sameRecipe(r('a', { title: 'Pho' }), r('b', { title: 'pho' }))).toBe('name');
    expect(sameRecipe(r('a', { title: 'Pho', sourceUrl: 'https://www.x.com/pho/?utm_source=ig' }), r('b', { title: 'Beef noodle soup', sourceUrl: 'https://x.com/pho' }))).toBe('link');
    expect(sameRecipe(r('a', { prepearIds: ['p1'] }), r('b', { prepearIds: ['p2', 'p1'] }))).toBe('link');
    const four = lines('1 cup rice', '2 eggs', '1 tbsp soy sauce', '1 scallion, sliced');
    expect(sameRecipe(r('a', { title: 'Fried rice', ingredients: four }), r('b', { title: 'Egg fried rice', ingredients: [...four, ing('x', 'salt')] }))).toBe('ingredients');
    // three lines alike is too few to say
    expect(sameRecipe(r('a', { title: 'A', ingredients: four.slice(0, 3) }), r('b', { title: 'B', ingredients: four.slice(0, 3) }))).toBeNull();
    expect(sameRecipe(r('a', { title: 'Pho' }), r('b', { title: 'Ramen' }))).toBeNull();
  });

  test('groups, and pairs said not to be', () => {
    const list = [r('a', { title: 'Pho' }), r('bb', { title: 'PHO' }), r('ccc', { title: 'Ramen' }), r('dddd', { title: 'pho (copy)' })];
    const groups = duplicateGroups(list);
    expect(groups.map((g) => g.recipes.map((x) => x.id))).toEqual([['a', 'bb', 'dddd']]);
    expect(groups[0].why).toBe('name');
    // Keep Both on all three pairs: gone; on one pair: the other two still match it, so one group
    const all = [pairKey('a', 'bb'), pairKey('a', 'dddd'), pairKey('bb', 'dddd')];
    expect(duplicateGroups(list, all)).toEqual([]);
    expect(duplicateGroups(list, [pairKey('bb', 'a')])[0].recipes.map((x) => x.id)).toEqual(['a', 'bb', 'dddd']);
  });

  test('the one kept and what the others add', () => {
    const full = r('a', { title: 'Pho', ingredients: lines('1', '2', '3', '4', '5'), timesMade: 1, rating: 3, tags: ['soup'] });
    const bare = r('bb', { title: 'Pho', timesMade: 2, rating: 5, tags: ['weeknight'], type: 'soup', notes: 'Add lime', prepearIds: ['p9'], lastMadeAt: '2026-11-20' });
    expect(bestOf([bare, full]).id).toBe('a');
    const m = mergedRecipe(full, [bare]);
    expect(m).toMatchObject({ id: 'a', timesMade: 3, rating: 5, type: 'soup', notes: 'Add lime', prepearIds: ['p9'], lastMadeAt: '2026-11-20' });
    expect(m.tags.sort()).toEqual(['soup', 'weeknight']);
    expect(m.ingredients).toHaveLength(5);
  });

  test('cookbooks, plans, the list and linked ingredients move to the one kept', () => {
    const keep = r('k', { ingredients: [ing('k1', '2 eggs')] });
    const dup = r('d', { ingredients: [ing('d1', '2 Eggs'), ing('d2', 'salt')] });
    const c: Cookbook = { id: 'c', name: 'C', recipeIds: ['d', 'x'], sections: [{ id: 's', name: 'S', recipeIds: ['k', 'd'] }], createdAt: '', coverRecipeIds: ['d'] };
    // in Uncategorized and a section: it goes where the duplicate was, once in each place
    const merged = cookbookMerged(c, 'k', ['d']);
    expect(merged.sections[0].recipeIds).toEqual(['k']);
    expect(merged.recipeIds).toEqual(['x']);
    expect(merged.coverRecipeIds).toEqual(['k']);
    const other: Cookbook = { id: 'o', name: 'O', recipeIds: ['x'], sections: [], createdAt: '' };
    expect(cookbookMerged(other, 'k', ['d'])).toBe(other);
    const user = r('u', { ingredients: [{ ...ing('u1', '1 batch'), recipeId: 'd' }] });
    const plan = mergePlan(keep, [dup], {
      recipes: [keep, dup, user],
      cookbooks: [c, other],
      planned: [{ id: 'p', day: '2026-12-01', recipeId: 'd', createdAt: '' }, { id: 'q', day: '2026-12-01', note: 'hi', createdAt: '' }],
      groceries: [
        { id: 'g1', recipeId: 'd', ingredientId: 'd1', checked: false, createdAt: '' },
        { id: 'g2', recipeId: 'd', ingredientId: 'd2', checked: false, createdAt: '' },
      ] as never,
    });
    expect(plan.deleteIds).toEqual(['d']);
    expect(plan.cookbooks.map((x) => x.id)).toEqual(['c']);
    expect(plan.planned).toEqual([{ id: 'p', day: '2026-12-01', recipeId: 'k', createdAt: '' }]);
    // a row for a line the kept recipe has moves to it; one it doesn't have goes with the duplicate
    expect(plan.groceries.map((g) => [g.id, g.recipeId, g.ingredientId])).toEqual([['g1', 'k', 'k1']]);
    expect(plan.linking.map((x) => x.ingredients[0].recipeId)).toEqual(['k']);
  });

  test('the compare step: what only one has, not minding case, punctuation or order', () => {
    const step = (id: string, text: string) => ({ id, text });
    const a = r('a', {
      ingredients: lines('2 eggs', '1 cup milk', '1 tsp salt'),
      steps: [step('s1', 'Whisk the eggs.'), step('s2', 'Bake 40 minutes.')],
      notes: 'Good cold',
    });
    const b = r('b', {
      ingredients: lines('1 Cup Milk', '2 eggs', '2 tsp salt', '1 tsp nutmeg'),
      steps: [step('t1', 'Bake 40 minutes'), step('t2', 'whisk the eggs'), step('t3', 'Rest 10 minutes.')],
      notes: 'good cold!',
    });
    expect(onlyIn(a, [b])).toEqual({ ingredients: ['1 tsp salt'], steps: [], notes: '' });
    expect(onlyIn(b, [a])).toEqual({ ingredients: ['2 tsp salt', '1 tsp nutmeg'], steps: [{ n: 3, text: 'Rest 10 minutes.' }], notes: '' });
  });

  test('nothing is lost: what only the others have goes into the kept one’s notes', () => {
    const keep = r('k', { title: 'Corn pudding', ingredients: lines('2 eggs', '1 can corn'), notes: 'Mine' });
    const dup = r('d', { title: 'Grandma’s', ingredients: lines('2 eggs', '1 can corn', '1 tsp nutmeg'), steps: [{ id: 's', text: 'Bake.' }], notes: 'Hers' });
    expect(mergedRecipe(keep, [dup]).notes).toBe('Mine\n\nFrom “Grandma’s” (merged):\nIngredients\n• 1 tsp nutmeg\nDirections\n1. Bake.\nNotes\nHers');
    // only notes: added under the other's name, or as they are when the kept one has none
    const notesOnly = r('n', { title: 'Copy', ingredients: lines('2 eggs', '1 can corn'), notes: 'Hers' });
    expect(mergedRecipe(keep, [notesOnly]).notes).toBe('Mine\n\nFrom “Copy”:\nHers');
    expect(mergedRecipe({ ...keep, notes: '' }, [notesOnly]).notes).toBe('Hers');
    // the same everywhere: the notes as they were
    expect(mergedRecipe(keep, [{ ...keep, id: 'x', notes: 'mine' }]).notes).toBe('Mine');
  });
});
