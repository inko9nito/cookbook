-- Issue #69: every recipe has at most one type (Soup, Dessert…), its own field instead of a tag. The type's id is one
-- of the user's types, kept in settings (recipeTypes); the list to start with is DEFAULT_TYPES in src/lib/recipe.ts.
ALTER TABLE recipes ADD COLUMN recipe_type text;

-- The course tags already on recipes become their type, once: the first that matches, in this order (TAGS_TO_TYPES in
-- src/lib/recipe.ts), and that type's words leave the tags. Breakfast, lunch and dinner stay tags.
WITH course(words, type_id, rank) AS (
  VALUES
    (ARRAY['soup', 'soups'], 'soup', 1),
    (ARRAY['salad', 'salads'], 'salad', 2),
    (ARRAY['side', 'sides', 'side dish', 'side dishes'], 'sides', 3),
    (ARRAY['snack', 'snacks', 'appetizer', 'appetizers'], 'snacks', 4),
    (ARRAY['sauce', 'sauces', 'dressing', 'dressings'], 'sauces', 5),
    (ARRAY['dessert', 'desserts'], 'dessert', 6),
    (ARRAY['drink', 'drinks'], 'drinks', 7)
),
picked AS (
  SELECT DISTINCT ON (r.owner_id, r.id) r.owner_id, r.id, c.type_id, c.words
  FROM recipes r JOIN course c ON r.tags && c.words
  ORDER BY r.owner_id, r.id, c.rank
)
UPDATE recipes r
SET recipe_type = p.type_id,
    tags = ARRAY(SELECT t FROM unnest(r.tags) AS t WHERE NOT (t = ANY (p.words)))
FROM picked p
WHERE r.owner_id = p.owner_id AND r.id = p.id;
