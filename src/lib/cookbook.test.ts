import { describe, expect, test } from 'vitest';
import { addToNote, BOOK_COLORS, changeNote, colorOf, cookbookRecipeIds, coverOf, coverPhotos, coversFromSpots, coversOf, fromOrganizeRows, platePhotos, platesOf, spotsOf, organizeRows, placeName, placesOfRecipe, tidy, toggleIn, uncategorizedIds, withoutRecipe, withoutSectionRow, withRecipeIds, type Cookbook, type OrganizeRow } from './cookbook';
import { emptyRecipe, type Recipe } from './recipe';

const book: Cookbook = {
  id: 'b',
  name: 'Everything else',
  coverRecipeId: null,
  recipeIds: ['a', 'b'],
  sections: [
    { id: 'm', name: 'Meat', recipeIds: ['c', 'e'] },
    { id: 's', name: 'Seafood', recipeIds: ['d'] },
  ],
  createdAt: '2026-11-16T10:00:00.000Z',
};

const recipe = (id: string, photo?: string): Recipe => ({ ...emptyRecipe(), id, photos: photo ? [{ id: 'p', src: photo }] : [] });

describe('cookbooks', () => {
  test('every recipe once, Uncategorized first', () => {
    expect(cookbookRecipeIds(book)).toEqual(['a', 'b', 'c', 'e', 'd']);
  });

  test('the cover is the chosen recipe’s photo, else the first recipe with one', () => {
    const byId = new Map([recipe('a'), recipe('b', '/b.jpg'), recipe('c', '/c.jpg')].map((r) => [r.id, r]));
    expect(coverOf('c', ['a', 'b', 'c'], byId)).toBe('/c.jpg');
    expect(coverOf('a', ['a', 'b', 'c'], byId)).toBe('/b.jpg');
    expect(coverOf(null, ['gone', 'a'], byId)).toBeUndefined();
  });

  test('a collage takes up to three different photos, the cover recipe’s first', () => {
    const byId = new Map([recipe('a'), recipe('b', '/b.jpg'), recipe('c', '/c.jpg'), recipe('d', '/b.jpg'), recipe('e', '/e.jpg'), recipe('f', '/f.jpg')].map((r) => [r.id, r]));
    expect(coverPhotos(['e'], ['a', 'b', 'c', 'd', 'e', 'f'], byId)).toEqual(['/e.jpg', '/b.jpg', '/c.jpg']);
    // three chosen covers, in the order picked
    expect(coverPhotos(['f', 'c', 'e'], ['a', 'b', 'c', 'd', 'e', 'f'], byId)).toEqual(['/f.jpg', '/c.jpg', '/e.jpg']);
    expect(coverPhotos([], ['a', 'b', 'd'], byId)).toEqual(['/b.jpg']);
    expect(coverPhotos([], [], byId)).toEqual([]);
  });

  // issue #80: the cover editor numbers the plates left to right (1 left, 2 the big middle one, 3 right); covers are kept
  // middle first, '' for a plate filled in automatically
  describe('cover plates', () => {
    const photos = new Map([recipe('a', '/a.jpg'), recipe('b', '/b.jpg'), recipe('c', '/c.jpg'), recipe('d', '/d.jpg'), recipe('n')].map((r) => [r.id, r]));
    const four: Cookbook = { ...book, recipeIds: ['a', 'b', 'n'], sections: [{ id: 'm', name: 'Meat', recipeIds: ['c', 'd'] }] };
    const ids = (plates: { id: string | null; chosen: boolean }[]) => plates.map((p) => `${p.id ?? '-'}${p.chosen ? '!' : ''}`).join(' ');

    test('the chosen plates, left to right', () => {
      expect(spotsOf(four, photos)).toEqual([null, null, null]);
      // an older copy's single cover is the middle plate
      expect(spotsOf({ ...four, coverRecipeId: 'd' }, photos)).toEqual([null, 'd', null]);
      expect(spotsOf({ ...four, coverRecipeIds: ['c', 'd', 'a'] }, photos)).toEqual(['d', 'c', 'a']);
      expect(spotsOf({ ...four, coverRecipeIds: ['', 'd'] }, photos)).toEqual(['d', null, null]);
      // a recipe without a photo, or gone, is no choice
      expect(spotsOf({ ...four, coverRecipeIds: ['n', 'gone', 'a'] }, photos)).toEqual([null, null, 'a']);
    });

    test('kept middle first, an automatic plate as an empty entry', () => {
      expect(coversFromSpots(['d', 'c', 'a'])).toEqual(['c', 'd', 'a']);
      expect(coversFromSpots(['d', null, null])).toEqual(['', 'd']);
      expect(coversFromSpots([null, 'c', null])).toEqual(['c']);
      expect(coversFromSpots([null, null, null])).toEqual([]);
    });

    test('automatic plates take the next photos not already on the cover', () => {
      // nothing chosen: the cookbook's first three photos, the first in the middle
      expect(ids(platesOf([null, null, null], four, photos))).toBe('b a c');
      expect(ids(platesOf(['d', null, null], four, photos))).toBe('d! a b');
      expect(ids(platesOf([null, 'c', 'a'], four, photos))).toBe('b c! a!');
      // too few photos: a plate stays empty, but never the middle one while a side plate has a photo
      const two: Cookbook = { ...four, recipeIds: ['a', 'b'], sections: [] };
      expect(ids(platesOf([null, null, 'b'], two, photos))).toBe('- a b!');
      expect(ids(platesOf(['b', null, null], { ...two, recipeIds: ['b'] }, photos))).toBe('- b! -');
      expect(ids(platesOf([null, null, null], { ...four, recipeIds: ['n'], sections: [] }, photos))).toBe('- - -');
    });

    test('the photos for a cookbook’s card, middle first', () => {
      expect(platePhotos({ ...four, coverRecipeIds: ['', 'd'] }, photos)).toEqual(['/a.jpg', '/d.jpg', '/b.jpg']);
      expect(platePhotos({ ...four, recipeIds: ['a'], sections: [] }, photos)).toEqual(['/a.jpg', '', '']);
    });
  });

  test('the chosen covers: the list, else the one older copies have', () => {
    expect(coversOf({ coverRecipeId: 'a', coverRecipeIds: ['b', 'c'] })).toEqual(['b', 'c']);
    expect(coversOf({ coverRecipeId: 'a' })).toEqual(['a']);
    expect(coversOf({ coverRecipeId: null, coverRecipeIds: [] })).toEqual([]);
  });

  test('a card’s colour: the one chosen, else the same random one every time', () => {
    expect(colorOf({ id: 'x', color: 'sage' })).toBe('sage');
    expect(colorOf({ id: 'abc' })).toBe(colorOf({ id: 'abc' }));
    expect(BOOK_COLORS).toContain(colorOf({ id: 'abc' }));
    // different cookbooks get different colours, not all the same one
    expect(new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => colorOf({ id }))).size).toBeGreaterThan(2);
  });

  test('toggling adds at the end, or takes out', () => {
    expect(toggleIn(book, 'm', 'b', true).sections[0].recipeIds).toEqual(['c', 'e', 'b']);
    expect(toggleIn(book, null, 'a', false).recipeIds).toEqual(['b']);
    expect(toggleIn(book, 's', 'c', true).sections.map((s) => s.recipeIds)).toEqual([['c', 'e'], ['d', 'c']]);
  });

  // issue #171: a recipe put in a section still showed in Uncategorized
  describe('Uncategorized is the recipes in no section', () => {
    // as Prepear's export (and cookbooks saved before the fix) can have it: "a" in Uncategorized and Meat
    const both: Cookbook = { ...book, recipeIds: ['a', 'b', 'a'], sections: [{ id: 'm', name: 'Meat', recipeIds: ['c', 'a'] }, book.sections[1]] };

    test('one also in a section isn’t Uncategorized, wherever Uncategorized is read', () => {
      expect(uncategorizedIds(both)).toEqual(['b']);
      expect(cookbookRecipeIds(both)).toEqual(['b', 'c', 'a', 'd']);
      expect(organizeRows(both).map((r) => r.key)).toEqual(['h:', ':b', 'h:m', 'm:c', 'm:a', 'h:s', 's:d']);
      expect(placesOfRecipe([both], 'a').map((p) => p.label)).toEqual(['Everything else · Meat']);
      expect(placesOfRecipe([both], 'b').map((p) => p.label)).toEqual(['Everything else']);
    });

    test('saving keeps it out of Uncategorized', () => {
      expect(tidy(both).recipeIds).toEqual(['b']);
      expect(tidy(both).sections).toEqual(both.sections);
      expect(tidy(book)).toBe(book);
    });

    test('put in a section, it leaves Uncategorized', () => {
      const out = toggleIn(book, 'm', 'a', true);
      expect(out.recipeIds).toEqual(['b']);
      expect(out.sections[0].recipeIds).toEqual(['c', 'e', 'a']);
      expect(withRecipeIds(book, 's', ['d', 'a', 'b']).recipeIds).toEqual([]);
    });

    test('put in Uncategorized, it leaves the sections', () => {
      const out = toggleIn(book, null, 'c', true);
      expect(out.recipeIds).toEqual(['a', 'b', 'c']);
      expect(out.sections[0].recipeIds).toEqual(['e']);
      // taking one out of Uncategorized leaves the sections alone
      expect(toggleIn(book, null, 'a', false).sections).toEqual(book.sections);
    });

    test('dragged under a section in Organize, it leaves Uncategorized', () => {
      const rows = organizeRows(both);
      // "b" dragged under Meat: Uncategorized is left empty
      const moved = [rows[0], rows[2], rows[1], rows[3], rows[4], rows[5], rows[6]];
      const out = fromOrganizeRows(both, moved);
      expect(out.recipeIds).toEqual([]);
      expect(out.sections[0].recipeIds).toEqual(['b', 'c', 'a']);
    });
  });

  // issue #155: swiping a section away in Organize
  describe('deleting a section in Organize', () => {
    test('its recipes join the end of Uncategorized, and the section goes', () => {
      const rows = withoutSectionRow(organizeRows(book), 'm');
      expect(rows.map((r) => r.key)).toEqual(['h:', ':a', ':b', ':c', ':e', 'h:s', 's:d']);
      const out = fromOrganizeRows(book, rows);
      expect(out.recipeIds).toEqual(['a', 'b', 'c', 'e']);
      expect(out.sections.map((s) => s.id)).toEqual(['s']);
    });

    test('a recipe still in another section stays only there', () => {
      const shared: Cookbook = { ...book, sections: [book.sections[0], { ...book.sections[1], recipeIds: ['d', 'c'] }] };
      const out = fromOrganizeRows(shared, withoutSectionRow(organizeRows(shared), 'm'));
      expect(out.recipeIds).toEqual(['a', 'b', 'e']);
      expect(out.sections).toEqual([{ ...shared.sections[1] }]);
    });

    test('the last section: everything is Uncategorized', () => {
      const one: Cookbook = { ...book, sections: [book.sections[0]] };
      const out = fromOrganizeRows(one, withoutSectionRow(organizeRows(one), 'm'));
      expect(out.recipeIds).toEqual(['a', 'b', 'c', 'e']);
      expect(out.sections).toEqual([]);
    });
  });

  test('Organize rows turn back into the same cookbook', () => {
    expect(fromOrganizeRows(book, organizeRows(book))).toEqual(book);
  });

  test('dragging a recipe under another heading moves it to that section; moving a heading moves the section', () => {
    const rows = organizeRows(book);
    const keys = (r: OrganizeRow[]) => r.map((x) => x.key);
    expect(keys(rows)).toEqual(['h:', ':a', ':b', 'h:m', 'm:c', 'm:e', 'h:s', 's:d']);
    // drag "b" (Uncategorized) under Seafood, then Seafood's heading above Meat's
    const moved = [rows[0], rows[1], rows[6], rows[7], rows[2], rows[3], rows[4], rows[5]];
    expect(fromOrganizeRows(book, moved)).toEqual({
      ...book,
      recipeIds: ['a'],
      sections: [
        { id: 's', name: 'Seafood', recipeIds: ['d', 'b'] },
        { id: 'm', name: 'Meat', recipeIds: ['c', 'e'] },
      ],
    });
  });

  test('a recipe dragged where it already is is kept once; recipes above every heading are Uncategorized', () => {
    // "x" in both sections: Seafood's "x" dropped into Meat, and "c" dragged above the Uncategorized heading
    const twice: Cookbook = { ...book, sections: [{ id: 'm', name: 'Meat', recipeIds: ['c', 'x'] }, { id: 's', name: 'Seafood', recipeIds: ['d', 'x'] }] };
    const rows = organizeRows(twice);
    expect(rows.map((r) => r.key)).toEqual(['h:', ':a', ':b', 'h:m', 'm:c', 'm:x', 'h:s', 's:d', 's:x']);
    const moved = [rows[4], rows[0], rows[1], rows[2], rows[3], rows[5], rows[8], rows[6], rows[7]];
    const out = fromOrganizeRows(twice, moved);
    expect(out.recipeIds).toEqual(['c', 'a', 'b']);
    expect(out.sections.map((s) => s.recipeIds)).toEqual([['x'], ['d']]);
  });
});

describe('toast wording', () => {
  test('Add Recipes says what changed, or nothing', () => {
    expect(changeNote(['a'], ['a', 'b', 'c'])).toBe('Added 2 recipes');
    expect(changeNote(['a', 'b'], ['b'])).toBe('Took out 1 recipe');
    expect(changeNote(['a', 'b'], ['b', 'c'])).toBe('Added 1 recipe · Took out 1');
    expect(changeNote(['a', 'b'], ['b', 'a'])).toBeUndefined();
  });

  test('a place is the cookbook, or a section in it', () => {
    expect(placeName({ ...book, sections: [] }, null)).toBe(book.name);
    const withSection = { ...book, sections: [{ id: 's', name: 'Meat', coverRecipeId: null, recipeIds: [] }] };
    expect(placeName(withSection, 's')).toBe(`Meat in ${book.name}`);
    expect(placeName(withSection, null)).toBe(`Uncategorized in ${book.name}`);
  });

  test('Add to Cookbook says where the recipe went and where it left', () => {
    const a: Cookbook = { ...book, id: 'a', name: 'Grilling', recipeIds: [], sections: [] };
    const b: Cookbook = { ...book, id: 'b', name: 'Dinners', recipeIds: ['r'], sections: [{ id: 'm', name: 'Meat', coverRecipeId: null, recipeIds: [] }] };
    const c: Cookbook = { ...book, id: 'c', name: 'Soups', recipeIds: [], sections: [] };
    const d: Cookbook = { ...book, id: 'd', name: 'Sides', recipeIds: [], sections: [] };
    expect(addToNote('r', [a, b], [])).toBeUndefined();
    expect(addToNote('r', [a, b], [{ ...a, recipeIds: ['r'] }])).toBe('Added to Grilling');
    expect(addToNote('r', [a, b], [{ ...b, recipeIds: [], sections: [{ ...b.sections[0], recipeIds: ['r'] }] }])).toBe('Added to Meat in Dinners · Taken out of Uncategorized in Dinners');
    // a new cookbook isn't in "before"
    expect(addToNote('r', [a, b, c, d], [{ ...a, recipeIds: ['r'] }, { ...c, recipeIds: ['r'] }, { ...d, recipeIds: ['r'] }, { ...c, id: 'new', name: 'Brunch', recipeIds: ['r'] }])).toBe('Added to Grilling, Soups and 2 more');
  });
});

describe('where a recipe is (issue #41)', () => {
  test('cookbooks A–Z; in each, Uncategorized first, then sections in order', () => {
    const dinners: Cookbook = { ...book, id: 'd', name: 'dinners', recipeIds: ['r'], sections: [
      { id: 'm', name: 'Meat', coverRecipeId: null, recipeIds: ['r'] },
      { id: 'f', name: 'Fish', coverRecipeId: null, recipeIds: [] },
      { id: 'o', name: 'Other', coverRecipeId: null, recipeIds: ['x', 'r'] },
    ] };
    const bread: Cookbook = { ...book, id: 'b', name: 'Bread', recipeIds: ['r'], sections: [] };
    const none: Cookbook = { ...book, id: 'n', name: 'Apples', recipeIds: ['x'], sections: [] };
    expect(placesOfRecipe([dinners, none, bread], 'r').map((p) => [p.label, p.href])).toEqual([
      ['Bread', '/cookbook/b/'],
      // in Uncategorized too, as a cookbook from Prepear can have it, but it's in sections, so not Uncategorized (#171)
      ['dinners · Meat', '/cookbook/d/section/m/'],
      ['dinners · Other', '/cookbook/d/section/o/'],
    ]);
    expect(placesOfRecipe([none], 'r')).toEqual([]);
  });

  test('taking a recipe out of a cookbook (issue #184)', () => {
    const c: Cookbook = { ...book, recipeIds: ['a', 'b', 'c'], sections: [{ id: 'm', name: 'Meat', recipeIds: ['c', 'e'] }, { id: 's', name: 'Seafood', recipeIds: ['c'] }], coverRecipeIds: ['c', 'a'], coverRecipeId: 'c' };
    const out = withoutRecipe(c, 'c');
    expect(cookbookRecipeIds(out)).toEqual(['a', 'b', 'e']);
    expect(out.sections.map((s) => s.recipeIds)).toEqual([['e'], []]);
    // its cover plate fills itself again
    expect(out.coverRecipeIds).toEqual(['', 'a']);
    expect(out.coverRecipeId).toBeNull();
    expect(withoutRecipe(c, 'a').coverRecipeIds).toEqual(['c']);
    // not in it: nothing changes
    expect(withoutRecipe(book, 'zz')).toEqual(book);
  });
});
