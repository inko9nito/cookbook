// Issue #69, steps 3–4: smart cookbooks, like Apple Music's smart playlists. A smart cookbook keeps no recipes of its
// own: it holds rules, and its recipes are the ones that match them, worked out on the phone as recipes change.
// Shared by the app and the API (the server only checks and keeps the rules).

import { z } from 'zod';
import { typeOf, type Recipe, type RecipeType } from './recipe';

/** What a rule looks at. */
export const RULE_FIELDS = ['type', 'tag', 'name', 'time', 'rating', 'made', 'source'] as const;
export type RuleField = (typeof RULE_FIELDS)[number];

/** How it compares. Each field has its own (TESTS). */
export const RULE_TESTS = ['is', 'isNot', 'contains', 'notContains', 'atMost', 'atLeast', 'never'] as const;
export type RuleTest = (typeof RULE_TESTS)[number];

/** One rule: "Type is Soup", "Total time is at most 30 minutes", "Made never". */
export const Rule = z.object({
  id: z.string().min(1).max(64),
  field: z.enum(RULE_FIELDS),
  test: z.enum(RULE_TESTS),
  /** a type's id, a tag, words, or a number (minutes, stars, times); empty for "never" */
  value: z.string().max(120),
});
export type Rule = z.infer<typeof Rule>;

export const Smart = z.object({
  /** a recipe matches all of the rules (the default) or any of them */
  match: z.enum(['all', 'any']).default('all'),
  rules: z.array(Rule).min(1).max(20),
  /** the type this cookbook was made for ("Type is Soup", step 4), while its rules are still just that */
  type: z.string().min(1).max(64).optional(),
});
export type Smart = z.infer<typeof Smart>;

/** Each field's name, the tests it offers (the first is the default) and what its value is. */
export const FIELDS: Record<RuleField, { label: string; tests: RuleTest[]; value: 'type' | 'tag' | 'text' | 'number' | 'stars'; unit?: [string, string] }> = {
  type: { label: 'Type', tests: ['is', 'isNot'], value: 'type' },
  tag: { label: 'Tag', tests: ['is', 'isNot'], value: 'tag' },
  name: { label: 'Name', tests: ['contains', 'notContains'], value: 'text' },
  time: { label: 'Total time', tests: ['atMost', 'atLeast'], value: 'number', unit: ['minute', 'minutes'] },
  rating: { label: 'Rating', tests: ['atLeast', 'atMost'], value: 'stars' },
  made: { label: 'Times made', tests: ['atLeast', 'never'], value: 'number', unit: ['time', 'times'] },
  source: { label: 'Source', tests: ['contains', 'notContains'], value: 'text' },
};

export const TEST_LABELS: Record<RuleTest, string> = {
  is: 'is',
  isNot: 'is not',
  contains: 'contains',
  notContains: 'doesn’t contain',
  atMost: 'is at most',
  atLeast: 'is at least',
  never: 'never',
};

/** A test's words for a field: Times made reads "at least" / "never". */
export const testLabel = (field: RuleField, test: RuleTest) => (field === 'made' && test === 'atLeast' ? 'at least' : TEST_LABELS[test]);

/** A new rule for a field, with its first test and an empty value (a type rule starts on the first type). */
export const newRule = (id: string, field: RuleField = 'type', types: RecipeType[] = []): Rule => ({
  id,
  field,
  test: FIELDS[field].tests[0],
  value: field === 'type' ? (types[0]?.id ?? '') : field === 'rating' ? '4' : '',
});

/** The same rule on another field: its tests and value start again unless they still fit. */
export function withField(rule: Rule, field: RuleField, types: RecipeType[]): Rule {
  if (field === rule.field) return rule;
  return newRule(rule.id, field, types);
}

const num = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN);

/** Whether the rule says something: a value where it needs one (a whole number for minutes and times). */
export function isComplete(rule: Rule): boolean {
  if (rule.test === 'never') return true;
  const kind = FIELDS[rule.field].value;
  if (kind === 'number') return Number.isFinite(num(rule.value));
  if (kind === 'stars') return num(rule.value) >= 1 && num(rule.value) <= 5;
  return rule.value.trim().length > 0;
}

const lower = (s: string | undefined) => (s ?? '').toLowerCase();

/** Whether a recipe meets one rule. A type deleted from the list is no type (as everywhere else). */
export function meets(r: Recipe, rule: Rule, types: RecipeType[]): boolean {
  const v = rule.value.trim();
  switch (rule.field) {
    case 'type': {
      const is = typeOf(r, types)?.id === v;
      return rule.test === 'isNot' ? !is : is;
    }
    case 'tag': {
      const is = r.tags.some((t) => t.toLowerCase() === v.toLowerCase());
      return rule.test === 'isNot' ? !is : is;
    }
    case 'name':
    case 'source': {
      const text = rule.field === 'name' ? lower(r.title) : `${lower(r.source)} ${lower(r.sourceUrl)}`;
      const has = text.includes(v.toLowerCase());
      return rule.test === 'notContains' ? !has : has;
    }
    case 'time':
      // a recipe with no time given has no total time to compare
      if (!r.minutes) return false;
      return rule.test === 'atLeast' ? r.minutes >= num(v) : r.minutes <= num(v);
    case 'rating':
      return rule.test === 'atMost' ? r.rating > 0 && r.rating <= num(v) : r.rating >= num(v);
    case 'made':
      return rule.test === 'never' ? r.timesMade === 0 : r.timesMade >= num(v);
  }
}

/** The recipes a smart cookbook holds, newest first. Rules not filled in yet are left out; none left: no recipes. */
export function smartRecipes(smart: Smart, recipes: Recipe[], types: RecipeType[]): Recipe[] {
  const rules = smart.rules.filter(isComplete);
  if (!rules.length) return [];
  const test = (r: Recipe) => (smart.match === 'any' ? rules.some((x) => meets(r, x, types)) : rules.every((x) => meets(r, x, types)));
  return recipes.filter(test).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const plural = (n: number, [one, many]: [string, string]) => `${n} ${n === 1 ? one : many}`;

/** A rule in words: "Type is Soup", "Total time is at most 30 minutes", "Rating is at least 4 stars", "Times made never". */
export function ruleText(rule: Rule, types: RecipeType[]): string {
  const f = FIELDS[rule.field];
  const head = `${f.label} ${testLabel(rule.field, rule.test)}`;
  if (rule.test === 'never') return head;
  const v = rule.value.trim();
  if (!isComplete(rule)) return `${head} …`;
  if (f.value === 'type') return `${head} ${types.find((t) => t.id === v)?.name ?? 'a deleted type'}`;
  if (f.value === 'stars') return `${head} ${plural(num(v), ['star', 'stars'])}`;
  if (f.unit) return `${head} ${plural(num(v), f.unit)}`;
  return f.value === 'tag' ? `${head} ${v.toLowerCase()}` : `${head} “${v}”`;
}

/** The rules in words, for a cookbook's header: "Type is Soup", "Tag is quick and Rating is at least 4 stars". */
export const rulesText = (smart: Smart, types: RecipeType[]) =>
  smart.rules.filter(isComplete).map((r) => ruleText(r, types)).join(smart.match === 'any' ? ' or ' : ' and ');

/** The rules of a type's own smart cookbook (step 4): Type is that type. */
export const typeRules = (typeId: string, ruleId: string): Smart => ({ match: 'all', rules: [{ id: ruleId, field: 'type', test: 'is', value: typeId }], type: typeId });

/** The type a smart cookbook's rules are still exactly "Type is …" of, if any (kept as `type` when saved). */
export const typeOfRules = (smart: Pick<Smart, 'rules'>): string | undefined => {
  const [only, ...rest] = smart.rules;
  return only && !rest.length && only.field === 'type' && only.test === 'is' && only.value ? only.value : undefined;
};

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
