import { describe, expect, test } from 'vitest';
import { DEFAULT_TYPES, emptyRecipe, type Recipe } from './recipe';
import { emptySmart, filterCount, hasFilters, onlyType, smartRecipes, smartText, typeNamed, typeSmart, type Smart } from './smart';
import { asKept, withSmartRecipes, type Cookbook } from './cookbook';

const r = (id: string, over: Partial<Recipe> = {}): Recipe => ({ ...emptyRecipe(), id, title: id, createdAt: `2026-11-0${id.length}T10:00:00.000Z`, ...over });
const s = (over: Partial<Smart>): Smart => ({ ...emptySmart(), ...over });
const ids = (smart: Smart, list: Recipe[]) => smartRecipes(smart, list, DEFAULT_TYPES).map((x) => x.id);

const soup = r('soup', { type: 'soup', tags: ['quick', 'weeknight'], minutes: 25, rating: 5, timesMade: 3, source: 'NYT Cooking' });
const stew = r('stew2', { type: 'soup', tags: ['weekend'], minutes: 120, rating: 3, timesMade: 0 });
const cake = r('cake333', { type: 'dessert', tags: ['quick'], minutes: 0, rating: 0, timesMade: 1, sourceUrl: 'https://smittenkitchen.com/cake' });
const gone = r('gone4444', { type: 'deleted-type' });
const all = [soup, stew, cake, gone];

describe('smart cookbooks (issue #69)', () => {
  test('each filter', () => {
    expect(ids(s({ type: 'soup' }), all)).toEqual(['stew2', 'soup']);
    // a type deleted from the list is no type
    expect(ids(s({ type: 'deleted-type' }), all)).toEqual([]);
    expect(ids(s({ tags: ['Quick'] }), all)).toEqual(['cake333', 'soup']);
    expect(ids(s({ tags: ['quick', 'weekend'] }), all)).toEqual(['cake333', 'stew2', 'soup']);
    expect(ids(s({ tags: ['quick', 'weeknight'], tagMode: 'all' }), all)).toEqual(['soup']);
    expect(ids(s({ name: ' ST ' }), all)).toEqual(['stew2']);
    // no time given: not counted
    expect(ids(s({ maxMinutes: 30 }), all)).toEqual(['soup']);
    expect(ids(s({ minRating: 3 }), all)).toEqual(['stew2', 'soup']);
    expect(ids(s({ made: 'never' }), all)).toEqual(['gone4444', 'stew2']);
    expect(ids(s({ made: 3 }), all)).toEqual(['soup']);
    expect(ids(s({ source: 'nyt' }), all)).toEqual(['soup']);
    expect(ids(s({ source: 'smittenkitchen' }), all)).toEqual(['cake333']);
  });

  test('not a type, none of the tags', () => {
    expect(ids(s({ type: 'soup', typeNot: true }), all)).toEqual(['gone4444', 'cake333']);
    expect(ids(s({ tags: ['quick'], tagMode: 'none' }), all)).toEqual(['gone4444', 'stew2']);
    expect(smartText(s({ type: 'dessert', typeNot: true, tags: ['quick'], tagMode: 'none' }), DEFAULT_TYPES)).toBe('Not Dessert · Not tagged Quick');
    expect(onlyType(s({ type: 'soup', typeNot: true }))).toBeUndefined();
  });

  test('any of the filters', () => {
    expect(ids(s({ match: 'any', type: 'dessert', made: 3 }), all)).toEqual(['cake333', 'soup']);
    expect(smartText(s({ match: 'any', type: 'dessert', made: 3 }), DEFAULT_TYPES)).toBe('Dessert or Made 3+ times');
    expect(filterCount(s({ match: 'any', type: 'dessert', made: 3 }))).toBe(2);
  });

  test('every filter set must match; none set: no recipes', () => {
    expect(ids(s({ type: 'soup', tags: ['quick'] }), all)).toEqual(['soup']);
    expect(ids(s({ type: 'soup', made: 'never' }), all)).toEqual(['stew2']);
    expect(hasFilters(emptySmart())).toBe(false);
    expect(hasFilters(s({ name: '  ' }))).toBe(false);
    expect(ids(emptySmart(), all)).toEqual([]);
  });

  test('the filters in words', () => {
    expect(smartText(typeSmart('soup'), DEFAULT_TYPES)).toBe('Soup');
    expect(smartText(s({ type: 'soup', tags: ['quick', 'weeknight'], maxMinutes: 30, minRating: 4 }), DEFAULT_TYPES)).toBe('Soup · Tagged Quick or Weeknight · 30 min or less · 4+ stars');
    expect(smartText(s({ tags: ['a', 'b'], tagMode: 'all', made: 'never', maxMinutes: 90 }), DEFAULT_TYPES)).toBe('Tagged A and B · 1 hr 30 min or less · Never made');
    expect(smartText(s({ made: 1, name: 'pie', source: 'nyt', minRating: 5, maxMinutes: 120 }), DEFAULT_TYPES)).toBe('Named “pie” · 2 hr or less · 5 stars · Made at least once · From “nyt”');
  });

  test('a type’s own cookbook', () => {
    expect(onlyType(typeSmart('soup'))).toBe('soup');
    expect(onlyType(s({ type: 'soup', minRating: 4 }))).toBeUndefined();
    expect(onlyType(s({ tags: ['quick'] }))).toBeUndefined();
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
