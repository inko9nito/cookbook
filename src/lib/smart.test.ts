import { describe, expect, test } from 'vitest';
import { DEFAULT_TYPES, emptyRecipe, type Recipe } from './recipe';
import { Smart, emptySmart, filterCount, hasFilters, onlyType, ROW_TEXT, smartRecipes, smartText, typeNamed, typeSmart } from './smart';
import { asKept, withSmartRecipes, type Cookbook } from './cookbook';

const r = (id: string, over: Partial<Recipe> = {}): Recipe => ({ ...emptyRecipe(), id, title: id, createdAt: `2026-11-0${id.length}T10:00:00.000Z`, ...over });
const s = (over: Partial<Smart>): Smart => ({ ...emptySmart(), ...over });
const ids = (smart: Smart, list: Recipe[]) => smartRecipes(smart, list, DEFAULT_TYPES).map((x) => x.id);

const soup = r('soup', { title: 'Chicken soup', type: 'soup', tags: ['quick', 'weeknight'], minutes: 25, rating: 5, timesMade: 3, source: 'NYT Cooking' });
const stew = r('stew2', { title: 'Chicken curry stew', type: 'soup', tags: ['weekend'], minutes: 120, rating: 3, timesMade: 0 });
const cake = r('cake333', { title: 'Lemon cake', type: 'dessert', tags: ['quick'], minutes: 0, rating: 0, timesMade: 1, source: 'Smitten Kitchen' });
const gone = r('gone4444', { title: 'Mystery', type: 'deleted-type' });
const all = [soup, stew, cake, gone];

describe('smart cookbooks (issue #69)', () => {
  test('each rule', () => {
    expect(ids(s({ types: ['soup'] }), all)).toEqual(['stew2', 'soup']);
    expect(ids(s({ types: ['soup', 'dessert'] }), all)).toEqual(['cake333', 'stew2', 'soup']);
    // a type deleted from the list is no type
    expect(ids(s({ types: ['deleted-type'] }), all)).toEqual([]);
    expect(ids(s({ tags: ['Quick'] }), all)).toEqual(['cake333', 'soup']);
    expect(ids(s({ tags: ['quick', 'weekend'] }), all)).toEqual(['cake333', 'stew2', 'soup']);
    expect(ids(s({ tags: ['quick', 'weeknight'], tagMode: 'all' }), all)).toEqual(['soup']);
    expect(ids(s({ name: ' chicken ' }), all)).toEqual(['stew2', 'soup']);
    // no time given: not counted
    expect(ids(s({ maxMinutes: 30 }), all)).toEqual(['soup']);
    expect(ids(s({ minRating: 3 }), all)).toEqual(['stew2', 'soup']);
    expect(ids(s({ made: 'never' }), all)).toEqual(['gone4444', 'stew2']);
    expect(ids(s({ made: 3 }), all)).toEqual(['soup']);
    expect(ids(s({ sources: ['nyt cooking'] }), all)).toEqual(['soup']);
  });

  test('some in, some out', () => {
    // the user: "it can have these words but not these words"
    expect(ids(s({ name: 'chicken', nameNot: 'curry' }), all)).toEqual(['soup']);
    expect(ids(s({ nameNot: 'chicken lemon' }), all)).toEqual(['gone4444']);
    expect(ids(s({ typesNot: ['dessert'] }), all)).toEqual(['gone4444', 'stew2', 'soup']);
    expect(ids(s({ types: ['soup'], typesNot: ['soup'] }), all)).toEqual([]);
    expect(ids(s({ tags: ['quick'], tagsNot: ['weeknight'] }), all)).toEqual(['cake333']);
    expect(ids(s({ tagsNot: ['quick'] }), all)).toEqual(['gone4444', 'stew2']);
    expect(ids(s({ sourcesNot: ['NYT Cooking'] }), all)).toEqual(['gone4444', 'cake333', 'stew2']);
  });

  test('all of the rules, or any', () => {
    expect(ids(s({ types: ['soup'], tags: ['quick'] }), all)).toEqual(['soup']);
    expect(ids(s({ match: 'any', types: ['dessert'], made: 3 }), all)).toEqual(['cake333', 'soup']);
    expect(filterCount(s({ types: ['dessert'], typesNot: ['soup'], made: 3 }))).toBe(2);
    expect(hasFilters(emptySmart())).toBe(false);
    expect(hasFilters(s({ name: '  ' }))).toBe(false);
    expect(ids(emptySmart(), all)).toEqual([]);
  });

  test('rules in words', () => {
    expect(ROW_TEXT.type(s({ types: ['soup', 'salad'], typesNot: ['dessert'] }), DEFAULT_TYPES)).toBe('Soup or Salad, not Dessert');
    expect(ROW_TEXT.type(s({ typesNot: ['dessert'] }), DEFAULT_TYPES)).toBe('Not Dessert');
    expect(ROW_TEXT.tags(s({ tags: ['a', 'b'], tagMode: 'all', tagsNot: ['c'] }))).toBe('A and B, not C');
    expect(ROW_TEXT.name(s({ name: 'chicken', nameNot: 'curry' }))).toBe('“chicken”, not “curry”');
    expect(smartText(typeSmart('soup'), DEFAULT_TYPES)).toBe('Soup');
    expect(smartText(s({ types: ['soup'], tags: ['quick', 'weeknight'], maxMinutes: 30, minRating: 4 }), DEFAULT_TYPES)).toBe('Soup · Tagged Quick or Weeknight · 30 min or less · 4+ stars');
    expect(smartText(s({ tagsNot: ['vegan'], nameNot: 'curry', made: 'never', maxMinutes: 90 }), DEFAULT_TYPES)).toBe('Not tagged Vegan · Not named “curry” · 1 hr 30 min or less · Never made');
    expect(smartText(s({ match: 'any', name: 'pie', sources: ['NYT'], made: 1 }), DEFAULT_TYPES)).toBe('Named “pie” or Made at least once or From NYT');
  });

  test('rules kept by the earlier shapes are read as they meant (deploy previews)', () => {
    expect(Smart.parse({ match: 'all', rules: [{ id: 'r', field: 'type', test: 'is', value: 'bread' }], type: 'bread' })).toMatchObject({ types: ['bread'], forType: 'bread' });
    expect(Smart.parse({ type: 'bread', forType: 'bread' })).toMatchObject({ types: ['bread'], forType: 'bread' });
    expect(Smart.parse({ type: 'dessert', typeNot: true, tags: ['quick'], tagMode: 'none', source: 'NYT' })).toMatchObject({ typesNot: ['dessert'], tagsNot: ['quick'], tags: [], sources: ['NYT'] });
    expect(Smart.parse(typeSmart('soup'))).toEqual(typeSmart('soup'));
  });

  test('a type’s own cookbook', () => {
    expect(onlyType(typeSmart('soup'))).toBe('soup');
    expect(onlyType(s({ types: ['soup'], minRating: 4 }))).toBeUndefined();
    expect(onlyType(s({ types: ['soup'], typesNot: ['dessert'] }))).toBeUndefined();
    expect(onlyType(s({ types: ['soup', 'salad'] }))).toBeUndefined();
  });

  test('a cookbook named for a type', () => {
    const named = (n: string) => typeNamed(n, DEFAULT_TYPES)?.id;
    expect(named('Soups')).toBe('soup');
    expect(named('Dressings & Sauces')).toBe('sauces');
    expect(named('Meat')).toBe('meat');
    expect(named('Mains')).toBeUndefined();
    expect(named('Weeknight soups')).toBeUndefined();
    expect(named('Desserts')).toBe('dessert');
  });

  test('a smart cookbook shows the recipes that match and is kept without them', () => {
    const c: Cookbook = { id: 'c', name: 'Soup', recipeIds: ['cake333'], sections: [], createdAt: '', smart: typeSmart('soup') };
    expect(withSmartRecipes(c, all, DEFAULT_TYPES)).toMatchObject({ recipeIds: ['stew2', 'soup'], sections: [] });
    expect(asKept(withSmartRecipes(c, all, DEFAULT_TYPES)).recipeIds).toEqual([]);
    const plain: Cookbook = { ...c, smart: undefined };
    expect(withSmartRecipes(plain, all, DEFAULT_TYPES)).toBe(plain);
  });
});
