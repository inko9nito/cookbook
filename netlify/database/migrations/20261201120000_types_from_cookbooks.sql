-- Issue #69: some recipes are in a cookbook (or a section) named for a type rather than tagged with it, like
-- "Dressings and sauces". Once, a recipe with no type gets the type its cookbook or section is named for: the name's
-- words (lowercase, "&" read as "and", "and" itself and a plural "s" left out) must all be words of the type's name
-- and not just "main". In two such places, the first type in the starting order wins. Recipes that already have a
-- type keep it; the cookbooks stay as they are (turning them into smart cookbooks is a later step of #69).
WITH place(owner_id, recipe_id, name) AS (
  SELECT c.owner_id, cr.recipe_id, c.name
  FROM cookbook_recipes cr JOIN cookbooks c ON c.id = cr.cookbook_id
  UNION ALL
  SELECT c.owner_id, cr.recipe_id, s.name
  FROM cookbook_recipes cr JOIN cookbook_sections s ON s.id = cr.section_id JOIN cookbooks c ON c.id = cr.cookbook_id
),
named AS (
  SELECT p.owner_id, p.recipe_id,
    ARRAY(
      SELECT regexp_replace(w, '^(.{3,})s$', '\1')
      FROM regexp_split_to_table(regexp_replace(lower(replace(p.name, '&', ' and ')), '[^a-z]+', ' ', 'g'), ' ') AS w
      WHERE w <> '' AND w <> 'and'
    ) AS words
  FROM place p
),
kind(type_id, rank, words) AS (
  VALUES
    ('meat', 1, ARRAY['meat', 'poultry']),
    ('seafood', 2, ARRAY['seafood']),
    ('vegetarian', 3, ARRAY['vegetarian', 'main']),
    ('soup', 4, ARRAY['soup']),
    ('salad', 5, ARRAY['salad']),
    ('sides', 6, ARRAY['side']),
    ('snacks', 7, ARRAY['snack', 'bite']),
    ('sauces', 8, ARRAY['sauce', 'dressing']),
    ('bread', 9, ARRAY['bread']),
    ('dessert', 10, ARRAY['dessert']),
    ('drinks', 11, ARRAY['drink'])
),
picked AS (
  SELECT DISTINCT ON (n.owner_id, n.recipe_id) n.owner_id, n.recipe_id, k.type_id
  FROM named n JOIN kind k ON cardinality(n.words) > 0 AND n.words <@ k.words AND n.words <> ARRAY['main']
  ORDER BY n.owner_id, n.recipe_id, k.rank
)
UPDATE recipes r
SET recipe_type = p.type_id
FROM picked p
WHERE r.owner_id = p.owner_id AND r.id = p.recipe_id AND r.recipe_type IS NULL;
