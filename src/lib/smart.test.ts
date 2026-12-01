import { describe, expect, test } from 'vitest';
import { DEFAULT_TYPES, emptyRecipe, type Recipe } from './recipe';
import { isComplete, newRule, ruleText, rulesText, smartRecipes, typeNamed, typeOfRules, type Rule, type Smart } from './smart';
import { asKept, withSmartRecipes, type Cookbook } from './cookbook';

const r = (id: string, over: Partial<Recipe> = {}): Recipe => ({ ...emptyRecipe(), id, title: id, createdAt: `2026-11-0${id.length}T10:00:00.000Z`, ...over });
const rule = (field: Rule['field'], test: Rule['test'], value = ''): Rule => ({ id: `${field}-${test}-${value}`, field, test, value });
const ids = (smart: Smart, list: Recipe[]) => smartRecipes(smart, list, DEFAULT_TYPES).map((x) => x.id);

const soup = r('soup', { type: 'soup', tags: ['quick'], minutes: 25, rating: 5, timesMade: 3, source: 'NYT Cooking' });
const stew = r('stew2', { type: 'soup', tags: ['weekend'], minutes: 120, rating: 3, timesMade: 0 });
const cake = r('cake333', { type: 'dessert', tags: ['quick'], minutes: 0, rating: 0, timesMade: 1, sourceUrl: 'https://smittenkitchen.com/cake' });
const gone = r('gone4444', { type: 'deleted-type' });
const all = [soup, stew, cake, gone];

describe('smart cookbooks (issue #69)', () => {
  test('each field and test', () => {
    const one = (x: Rule) => ids({ match: 'all', rules: [x] }, all);
    expect(one(rule('type', 'is', 'soup'))).toEqual(['stew2', 'soup']);
    // a type deleted from the list is no type
    expect(one(rule('type', 'isNot', 'soup'))).toEqual(['gone4444', 'cake333']);
    expect(one(rule('tag', 'is', 'Quick'))).toEqual(['cake333', 'soup']);
    expect(one(rule('tag', 'isNot', 'quick'))).toEqual(['gone4444', 'stew2']);
    expect(one(rule('name', 'contains', 'ST'))).toEqual(['stew2']);
    expect(one(rule('name', 'notContains', 'o'))).toEqual(['cake333', 'stew2']);
    // no time given: no total time to compare
    expect(one(rule('time', 'atMost', '30'))).toEqual(['soup']);
    expect(one(rule('time', 'atLeast', '30'))).toEqual(['stew2']);
    expect(one(rule('rating', 'atLeast', '4'))).toEqual(['soup']);
    expect(one(rule('rating', 'atMost', '3'))).toEqual(['stew2']);
    expect(one(rule('made', 'atLeast', '1'))).toEqual(['cake333', 'soup']);
    expect(one(rule('made', 'never'))).toEqual(['gone4444', 'stew2']);
    expect(one(rule('source', 'contains', 'nyt'))).toEqual(['soup']);
    expect(one(rule('source', 'contains', 'smittenkitchen'))).toEqual(['cake333']);
  });

  test('all or any of the rules; rules not filled in are left out; none left: no recipes', () => {
    const rules = [rule('type', 'is', 'soup'), rule('tag', 'is', 'quick')];
    expect(ids({ match: 'all', rules }, all)).toEqual(['soup']);
    expect(ids({ match: 'any', rules }, all)).toEqual(['cake333', 'stew2', 'soup']);
    expect(ids({ match: 'all', rules: [...rules, rule('name', 'contains', ' ')] }, all)).toEqual(['soup']);
    expect(ids({ match: 'all', rules: [rule('time', 'atMost', 'soon')] }, all)).toEqual([]);
  });

  test('a rule is filled in once it has a value it can use', () => {
    expect(isComplete(rule('made', 'never'))).toBe(true);
    expect(isComplete(rule('time', 'atMost', '20'))).toBe(true);
    expect(isComplete(rule('time', 'atMost', '2.5'))).toBe(false);
    expect(isComplete(rule('rating', 'atLeast', '6'))).toBe(false);
    expect(isComplete(rule('tag', 'is', ''))).toBe(false);
    expect(isComplete(newRule('n', 'type', DEFAULT_TYPES))).toBe(true);
  });

  test('rules in words', () => {
    expect(ruleText(rule('type', 'is', 'soup'), DEFAULT_TYPES)).toBe('Type is Soup');
    expect(ruleText(rule('time', 'atMost', '30'), DEFAULT_TYPES)).toBe('Total time is at most 30 minutes');
    expect(ruleText(rule('rating', 'atLeast', '1'), DEFAULT_TYPES)).toBe('Rating is at least 1 star');
    expect(ruleText(rule('made', 'atLeast', '2'), DEFAULT_TYPES)).toBe('Times made at least 2 times');
    expect(ruleText(rule('made', 'never'), DEFAULT_TYPES)).toBe('Times made never');
    expect(ruleText(rule('name', 'notContains', 'pie'), DEFAULT_TYPES)).toBe('Name doesn’t contain “pie”');
    expect(ruleText(rule('tag', 'is', ''), DEFAULT_TYPES)).toBe('Tag is …');
    expect(rulesText({ match: 'any', rules: [rule('type', 'is', 'soup'), rule('tag', 'is', 'quick')] }, DEFAULT_TYPES)).toBe('Type is Soup or Tag is quick');
  });

  test('a type’s own rules', () => {
    expect(typeOfRules({ rules: [rule('type', 'is', 'soup')] })).toBe('soup');
    expect(typeOfRules({ rules: [rule('type', 'isNot', 'soup')] })).toBeUndefined();
    expect(typeOfRules({ rules: [rule('type', 'is', 'soup'), rule('tag', 'is', 'quick')] })).toBeUndefined();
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
    const c: Cookbook = { id: 'c', name: 'Soup', recipeIds: ['cake333'], sections: [], createdAt: '', smart: { match: 'all', rules: [rule('type', 'is', 'soup')] } };
    expect(withSmartRecipes(c, all, DEFAULT_TYPES)).toMatchObject({ recipeIds: ['stew2', 'soup'], sections: [] });
    expect(asKept(withSmartRecipes(c, all, DEFAULT_TYPES)).recipeIds).toEqual([]);
    const plain: Cookbook = { ...c, smart: undefined };
    expect(withSmartRecipes(plain, all, DEFAULT_TYPES)).toBe(plain);
  });
});
