-- Issue #69, steps 3–4: a smart cookbook keeps rules instead of recipes (the shape `Smart` in src/lib/smart.ts: match
-- all/any and the rules, and the type it was made for). Its recipes are worked out on the phone from the rules; it has
-- no rows in cookbook_recipes or cookbook_sections. NULL: an ordinary cookbook.
ALTER TABLE cookbooks ADD COLUMN smart jsonb;

-- The course words still left as tags (on recipes that had two, like "dessert" beside "appetizer") go too, now that
-- types hold them (the user's decision, 2026-12-01). The same words as TAGS_TO_TYPES in src/lib/recipe.ts.
UPDATE recipes
SET tags = ARRAY(
  SELECT t FROM unnest(tags) AS t
  WHERE lower(t) NOT IN ('soup', 'soups', 'salad', 'salads', 'side', 'sides', 'side dish', 'side dishes', 'snack', 'snacks',
    'appetizer', 'appetizers', 'sauce', 'sauces', 'dressing', 'dressings', 'dessert', 'desserts', 'drink', 'drinks')
)
WHERE tags && ARRAY['soup', 'soups', 'salad', 'salads', 'side', 'sides', 'side dish', 'side dishes', 'snack', 'snacks',
    'appetizer', 'appetizers', 'sauce', 'sauces', 'dressing', 'dressings', 'dessert', 'desserts', 'drink', 'drinks'];
