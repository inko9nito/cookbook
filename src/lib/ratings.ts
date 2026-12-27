/** What each rating means, best first (issue #38): whether the recipe is worth making again. 0 is unrated. */
export const RATINGS = [
  { stars: 5, name: 'Favorite', means: 'One of my very best' },
  { stars: 4, name: 'Really good', means: 'I’d gladly make it again' },
  { stars: 3, name: 'Good', means: 'Worth another try, with changes' },
  { stars: 2, name: 'Just OK', means: 'I probably won’t make it again' },
  { stars: 1, name: 'Not for me', means: 'I won’t make it again' },
];
export const NOT_RATED = 'Not rated';

export const ratingName = (stars: number) => RATINGS.find((r) => r.stars === stars)?.name ?? NOT_RATED;

/** The ratings Recipes shows, in a word or two: one by name, a run down from five as "4+ stars", others by how many. */
export function ratingsText(picked: number[]): string {
  if (!picked.length) return '';
  if (picked.length === 1) return ratingName(picked[0]);
  const low = Math.min(...picked);
  return low > 0 && picked.length === 6 - low ? `${low}+ stars` : `${picked.length} ratings`;
}
