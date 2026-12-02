import { useEffect, useRef, useState } from 'react';
import { Popup, Page, Navbar, NavLeft, NavTitle, NavRight, Link, List, ListItem, BlockFooter } from 'framework7-react';
import { ChefHat } from 'lucide-react';
import { useCookbooks, useGroceries, usePlanner, useStore } from '../data/store';
import { bestOf, mergePlan, type Why } from '../lib/duplicates';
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
    ? 'Pick the one to keep. Merge keeps it with the other one’s tags, times made and cookbooks, and deletes the other.'
    : 'Pick the one to keep. Merge keeps it with the others’ tags, times made and cookbooks, and deletes the others.';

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
 * move to it, and the others are deleted (`mergePlan`). Says so in a toast.
 */
export function useMergeRecipes() {
  const { recipes, saveRecipe, deleteRecipe } = useStore();
  const { cookbooks, saveCookbook } = useCookbooks();
  const { planned, savePlanned } = usePlanner();
  const { items, changeGroceries } = useGroceries();
  return (keep: Recipe, others: Recipe[]) => {
    const plan = mergePlan(keep, others, { recipes, cookbooks, planned, groceries: items });
    saveRecipe(plan.recipe);
    plan.linking.forEach(saveRecipe);
    plan.cookbooks.forEach(saveCookbook);
    plan.planned.forEach(savePlanned);
    if (plan.groceries.length) changeGroceries(plan.groceries);
    plan.deleteIds.forEach(deleteRecipe);
    say(`Merged into “${keep.title}”`);
  };
}

type Props = {
  /** the recipe the merge started from and the one picked to merge it with */
  recipes: Recipe[] | null;
  /** once it's closed: with the one to keep if Merge was tapped (the caller merges, after leaving a page that goes) */
  onClosed: (keep?: Recipe) => void;
};

/**
 * Issue #58: a recipe's ⋯ → Merge With…, once the other recipe is picked. The same card as Settings → Duplicates in a
 * full-screen popup (Cancel / Merge Recipes / Merge): the most complete picked to keep to start with.
 */
export function MergePopup({ recipes, onClosed }: Props) {
  const chosen = useRef<Recipe | null>(null);
  const [keepId, setKeepId] = useState('');
  useEffect(() => {
    if (recipes?.length) setKeepId(bestOf(recipes).id);
  }, [recipes]);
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
        ]}
      </Page>
    </Popup>
  );
}
