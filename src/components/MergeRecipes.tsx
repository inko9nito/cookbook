import { useEffect, useRef, useState } from 'react';
import { Popup, Page, Navbar, NavLeft, NavTitle, NavRight, Link, List, ListItem, BlockFooter, BlockTitle } from 'framework7-react';
import { ChefHat } from 'lucide-react';
import { useCookbooks, useGroceries, usePlanner, useStore } from '../data/store';
import { bestOf, differs, mergePlan, onlyIn, type Why } from '../lib/duplicates';
import { coverPhoto, type Recipe } from '../lib/recipe';
import { photoStyle } from './ui/photo';
import { say } from './ui/toast';

export const WHY: Record<Why, string> = { name: 'Same name', link: 'Same link', ingredients: 'Same ingredients' };

/** "Nov 2", or "Nov 2, 2025" from another year */
const added = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
};

/** "NYT Cooking · 12 ingredients · Made 3× · Added Nov 2": enough to tell them apart */
export function details(r: Recipe): string {
  const n = r.ingredients.filter((i) => i.kind !== 'header').length;
  return [
    r.source || (r.sourceUrl ? 'Link' : ''),
    `${n} ${n === 1 ? 'ingredient' : 'ingredients'}`,
    r.timesMade ? `Made ${r.timesMade}×` : '',
    r.createdAt ? `Added ${added(r.createdAt)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** What Merge does, under the card. */
export const mergeAbout = (others: number) =>
  others === 1
    ? 'Pick the one to keep. It gets the other one’s tags, times made and cookbooks, and what only the other one has goes into its notes. The other one is deleted.'
    : 'Pick the one to keep. It gets the others’ tags, times made and cookbooks, and what only they have goes into its notes. The others are deleted.';

/**
 * Issue #58: recipes that are the same recipe as one card, a radio on each for the one to keep (Settings → Duplicates
 * and a recipe's ⋯ → Merge With…).
 */
export function MergeRows({ name, recipes, keepId, onKeep }: { name: string; recipes: Recipe[]; keepId: string; onKeep: (id: string) => void }) {
  return (
    <List strongIos insetIos dividersIos className="ck-convert-list ck-picker-list ck-dup-list">
      {recipes.map((r) => {
        const cover = coverPhoto(r);
        return (
          <ListItem key={r.id} radio radioIcon="end" name={name} checked={r.id === keepId} onChange={() => onKeep(r.id)} title={r.title} footer={details(r)}>
            <span slot="media" className={`ck-picker-thumb ck-photo${cover ? '' : ' ck-photo-empty'}`} style={photoStyle(cover)} aria-hidden="true">
              {!cover && <ChefHat size={16} strokeWidth={1.5} />}
            </span>
          </ListItem>
        );
      })}
    </List>
  );
}

/**
 * Merging: the one kept gets what the others add, their cookbooks, plans, grocery rows and the recipes made from them
 * move to it, and the others are deleted (`mergePlan`). Says so in a toast with Undo, which puts every one back as it
 * was: the recipes first (the server only lets a cookbook, a day or the list point at a recipe that's there), then
 * what pointed at them, including grocery rows that went with the deleted ones.
 */
export function useMergeRecipes() {
  const { recipes, saveRecipe, saveRecipeAsync, deleteRecipe } = useStore();
  const { cookbooks, saveCookbook } = useCookbooks();
  const { planned, savePlanned } = usePlanner();
  const { items, changeGroceries } = useGroceries();
  return (keep: Recipe, others: Recipe[]) => {
    const plan = mergePlan(keep, others, { recipes, cookbooks, planned, groceries: items });
    const gone = new Set(plan.deleteIds);
    const changed = <T extends { id: string }>(list: T[], now: T[]) => list.filter((x) => now.some((y) => y.id === x.id));
    const before = {
      recipes: [keep, ...others, ...changed(recipes, plan.linking)],
      cookbooks: changed(cookbooks, plan.cookbooks),
      planned: changed(planned, plan.planned),
      groceries: items.filter((g) => (g.recipeId && gone.has(g.recipeId)) || plan.groceries.some((x) => x.id === g.id)),
    };
    saveRecipe(plan.recipe);
    plan.linking.forEach(saveRecipe);
    plan.cookbooks.forEach(saveCookbook);
    plan.planned.forEach(savePlanned);
    if (plan.groceries.length) changeGroceries(plan.groceries);
    plan.deleteIds.forEach(deleteRecipe);
    say(`Merged into “${keep.title}”`, {
      undo: async () => {
        await Promise.allSettled(before.recipes.map(saveRecipeAsync));
        before.cookbooks.forEach(saveCookbook);
        before.planned.forEach(savePlanned);
        if (before.groceries.length) changeGroceries(before.groceries);
      },
    });
  };
}

/**
 * The compare step: under the card, what each recipe has that the others don't (ingredient lines and steps, not minding
 * case, punctuation or order, and its notes), and what happens to it: kept with the one kept, into its notes from the
 * others. Nothing different: says so.
 */
export function MergeCompare({ recipes, keepId }: { recipes: Recipe[]; keepId: string }) {
  const found = recipes
    .map((r) => ({ r, d: onlyIn(r, recipes.filter((o) => o.id !== r.id)) }))
    .filter(({ d }) => differs(d));
  if (!found.length) return <BlockFooter className="ck-dup-same">Same ingredients, directions and notes.</BlockFooter>;
  return (
    <>
      {found.flatMap(({ r, d }) => [
        <BlockTitle key={`${r.id}:t`} className="ck-dup-only">
          Only in “{r.title}”<span className="ck-dup-fate">{r.id === keepId ? 'Kept' : 'Goes into the notes'}</span>
        </BlockTitle>,
        <List key={`${r.id}:l`} strongIos insetIos dividersIos className="ck-dup-diff">
          {d.ingredients.map((t, n) => (
            <ListItem key={`i${n}`} title={t} />
          ))}
          {d.steps.map((t) => (
            <ListItem key={`s${t.n}`} header={`Step ${t.n}`} title={t.text} />
          ))}
          {d.notes && <ListItem key="notes" header="Notes" title={d.notes} />}
        </List>,
      ])}
    </>
  );
}

type Props = {
  /** the recipes to merge (a recipe and the one picked to merge it with, or a group from Duplicates) */
  recipes: Recipe[] | null;
  /** the one picked to keep to start with (else the most complete) */
  keepId?: string;
  /** once it's closed: with the one to keep if Merge was tapped (the caller merges, after leaving a page that goes) */
  onClosed: (keep?: Recipe) => void;
};

/**
 * Issue #58: Merge, from Settings → Duplicates or a recipe's ⋯ → Merge With… once the other recipe is picked: a
 * full-screen popup (Cancel / Merge Recipes / Merge) with the recipes to pick the one to keep from, then the compare
 * step (what only each one has, and where it goes). Merge there is the confirmation.
 */
export function MergePopup({ recipes, keepId: startId, onClosed }: Props) {
  const chosen = useRef<Recipe | null>(null);
  const [keepId, setKeepId] = useState('');
  useEffect(() => {
    if (recipes?.length) setKeepId(recipes.some((r) => r.id === startId) ? startId! : bestOf(recipes).id);
  }, [recipes]); // eslint-disable-line react-hooks/exhaustive-deps
  const keep = recipes?.find((r) => r.id === keepId);

  return (
    <Popup className="ck-link-popup ck-merge-popup" opened={!!recipes} onPopupClosed={() => {
        const k = chosen.current;
        chosen.current = null;
        onClosed(k ?? undefined);
      }} push swipeToClose="to-bottom" swipeHandler=".navbar">
      <Page>
        <Navbar innerClassName="navbar-inner-centered-title">
          <NavLeft>
            <Link popupClose>Cancel</Link>
          </NavLeft>
          <NavTitle>Merge Recipes</NavTitle>
          <NavRight>
            <Link
              popupClose
              className="ck-nav-primary"
              onClick={() => {
                chosen.current = keep ?? null;
              }}
            >
              Merge
            </Link>
          </NavRight>
        </Navbar>
        {recipes && keep && [
          <BlockFooter key="about" className="ck-dup-about">
            {mergeAbout(recipes.length - 1)}
          </BlockFooter>,
          <MergeRows key="rows" name="merge-keep" recipes={recipes} keepId={keep.id} onKeep={setKeepId} />,
          <MergeCompare key="compare" recipes={recipes} keepId={keep.id} />,
        ]}
      </Page>
    </Popup>
  );
}
