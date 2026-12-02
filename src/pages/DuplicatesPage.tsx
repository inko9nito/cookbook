import { useMemo, useState } from 'react';
import { Page, Navbar, List, ListItem, Block, BlockTitle, BlockFooter, Button, f7 } from 'framework7-react';
import { ChefHat, CopyCheck } from 'lucide-react';
import { useCookbooks, useGroceries, usePlanner, useStore } from '../data/store';
import { bestOf, duplicateGroups, mergePlan, pairKey, type DuplicateGroup, type Why } from '../lib/duplicates';
import { coverPhoto, type Recipe } from '../lib/recipe';
import { photoStyle } from '../components/ui/photo';
import { say } from '../components/ui/toast';

const WHY: Record<Why, string> = { name: 'Same name', link: 'Same link', ingredients: 'Same ingredients' };

/** "Nov 2", or "Nov 2, 2025" from another year */
const added = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
};

/** "NYT Cooking · 12 ingredients · Made 3× · Added Nov 2": enough to tell them apart */
function details(r: Recipe): string {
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

/**
 * Issue #58: Settings → Duplicates, recipes that look like the same recipe twice (the same name, the same link, or most
 * of the same ingredients), in groups, like iOS Photos' Duplicates. Each group is a card of its recipes with a radio:
 * the one to keep (the most complete to start with); **Merge** keeps it with what the others add (their tags, times made,
 * a photo or notes it lacks) and moves their cookbooks, plans and grocery rows onto it, then deletes the others.
 * **Keep Both** says they aren't the same (kept in settings, so they aren't shown again).
 */
export default function DuplicatesPage() {
  const { recipes, settings, saveRecipe, deleteRecipe, changeSettings } = useStore();
  const { cookbooks, saveCookbook } = useCookbooks();
  const { planned, savePlanned } = usePlanner();
  const { items, changeGroceries } = useGroceries();
  const groups = useMemo(() => duplicateGroups(recipes, settings.notDuplicates), [recipes, settings.notDuplicates]);
  // the one to keep in each group (by its key), when not the most complete
  const [kept, setKept] = useState<Record<string, string>>({});
  const keepOf = (g: DuplicateGroup) => g.recipes.find((r) => r.id === kept[g.key]) ?? bestOf(g.recipes);

  const merge = (g: DuplicateGroup) => {
    const keep = keepOf(g);
    const others = g.recipes.filter((r) => r.id !== keep.id);
    const text =
      others.length === 1
        ? `“${keep.title}” is kept, with the other one’s tags, times made and cookbooks; the other one is deleted.`
        : `“${keep.title}” is kept, with the others’ tags, times made and cookbooks; the other ${others.length} are deleted.`;
    f7.dialog.confirm(text, 'Merge Recipes', () => {
      const plan = mergePlan(keep, others, { recipes, cookbooks, planned, groceries: items });
      saveRecipe(plan.recipe);
      plan.linking.forEach(saveRecipe);
      plan.cookbooks.forEach(saveCookbook);
      plan.planned.forEach(savePlanned);
      if (plan.groceries.length) changeGroceries(plan.groceries);
      plan.deleteIds.forEach(deleteRecipe);
      say(`Merged into “${keep.title}”`);
    });
  };

  const keepAll = (g: DuplicateGroup) => {
    const pairs = g.recipes.flatMap((a, i) => g.recipes.slice(i + 1).map((b) => pairKey(a.id, b.id)));
    changeSettings({ notDuplicates: [...new Set([...settings.notDuplicates, ...pairs])] });
    say(g.recipes.length === 2 ? 'Kept both' : `Kept all ${g.recipes.length}`);
  };

  return (
    <Page name="duplicates">
      <Navbar title="Duplicates" backLink />
      {groups.length === 0 ? (
        <div key="none" className="ck-empty">
          <span className="ck-empty-icon" aria-hidden="true">
            <CopyCheck size={40} strokeWidth={1.75} />
          </span>
          <h2 className="ck-empty-title">No duplicates</h2>
          <p className="ck-empty-text">Every recipe is here once.</p>
        </div>
      ) : (
        <BlockFooter key="about" className="ck-dup-about">
          Pick the one to keep. Merge keeps it with the others’ tags, times made and cookbooks, and deletes the others.
        </BlockFooter>
      )}
      {groups.flatMap((g) => {
        const keep = keepOf(g);
        return [
          <BlockTitle key={`${g.key}:why`} className="ck-dup-why">
            {WHY[g.why]}
          </BlockTitle>,
          <List key={`${g.key}:list`} strongIos insetIos dividersIos className="ck-convert-list ck-picker-list ck-dup-list">
            {g.recipes.map((r) => {
              const cover = coverPhoto(r);
              return (
                <ListItem
                  key={r.id}
                  radio
                  radioIcon="end"
                  name={`dup-${g.key}`}
                  checked={r.id === keep.id}
                  onChange={() => setKept((k) => ({ ...k, [g.key]: r.id }))}
                  title={r.title}
                  footer={details(r)}
                >
                  <span slot="media" className={`ck-picker-thumb ck-photo${cover ? '' : ' ck-photo-empty'}`} style={photoStyle(cover)} aria-hidden="true">
                    {!cover && <ChefHat size={16} strokeWidth={1.5} />}
                  </span>
                </ListItem>
              );
            })}
          </List>,
          <Block key={`${g.key}:actions`} className="ck-dup-actions">
            <Button round fill className="ck-main" onClick={() => merge(g)}>
              Merge
            </Button>
            <Button round className="ck-soft" onClick={() => keepAll(g)}>
              {g.recipes.length === 2 ? 'Keep Both' : 'Keep All'}
            </Button>
          </Block>,
        ];
      })}
    </Page>
  );
}
