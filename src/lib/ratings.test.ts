import { describe, expect, test } from 'vitest';
import { ratingsText } from './ratings';

describe('the rating filter in words (issue #38)', () => {
  test('one by name, a run down from five as N+ stars, others counted', () => {
    expect(ratingsText([])).toBe('');
    expect(ratingsText([5])).toBe('Favorite');
    expect(ratingsText([0])).toBe('Not rated');
    expect(ratingsText([4, 5])).toBe('4+ stars');
    expect(ratingsText([5, 3, 4])).toBe('3+ stars');
    expect(ratingsText([5, 3])).toBe('2 ratings');
    expect(ratingsText([5, 0])).toBe('2 ratings');
    expect(ratingsText([5, 4, 3, 2, 1, 0])).toBe('6 ratings');
  });
});
