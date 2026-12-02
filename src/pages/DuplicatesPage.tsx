import { useMemo, useState } from 'react';
import { Page, Navbar, Block, BlockTitle, BlockFooter, Button } from 'framework7-react';
import { CopyCheck } from 'lucide-react';
import { useStore } from '../data/store';
import { bestOf, duplicateGroups, pairKey, type DuplicateGroup } from '../lib/duplicates';
import { MergePopup, MergeRows, WHY, useMergeRecipes } from '../components/MergeRecipes';
import { say } from '../components/ui/toast';

/**
 * Issue #58: Settings → Duplicates, recipes that look like the same recipe twice (the same name, the same link, or most
 * of the same ingredients), in groups, like iOS Photos' Duplicates. Each group is a card of its recipes with a radio:
 * the one to keep (the most complete to start with); **Merge** keeps it with what the others add (their tags, times made,
 * a photo or notes it lacks) and moves their cookbooks, plans and grocery rows onto it, then deletes the others.
 * **Keep Both** says they aren't the same (kept in settings, so they aren't shown again).
 */
export default function DuplicatesPage() {
  const { recipes, settings, changeSettings } = useStore();
  const mergeRecipes = useMergeRecipes();
  const groups = useMemo(() => duplicateGroups(recipes, settings.notDuplicates), [recipes, settings.notDuplicates]);
  // the one to keep in each group (by its key), when not the most complete
  const [kept, setKept] = useState<Record<string, string>>({});
  const keepOf = (g: DuplicateGroup) => g.recipes.find((r) => r.id === kept[g.key]) ?? bestOf(g.recipes);

  // Merge opens the compare step (the same popup as a recipe's Merge With…), whose Merge merges
  const [merging, setMerging] = useState<DuplicateGroup | null>(null);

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
          Merge lets you pick, thing by thing, what to keep from each.
        </BlockFooter>
      )}
      {groups.flatMap((g) => {
        const keep = keepOf(g);
        return [
          <BlockTitle key={`${g.key}:why`} className="ck-dup-why">
            {WHY[g.why]}
          </BlockTitle>,
          <MergeRows key={`${g.key}:list`} name={`dup-${g.key}`} recipes={g.recipes} keepId={keep.id} onKeep={(id) => setKept((k) => ({ ...k, [g.key]: id }))} />,
          <Block key={`${g.key}:actions`} className="ck-dup-actions">
            <Button round fill className="ck-main" onClick={() => setMerging(g)}>
              Merge
            </Button>
            <Button round className="ck-soft" onClick={() => keepAll(g)}>
              {g.recipes.length === 2 ? 'Keep Both' : 'Keep All'}
            </Button>
          </Block>,
        ];
      })}
      <MergePopup
        key="merge"
        recipes={merging?.recipes ?? null}
        keepId={merging ? keepOf(merging).id : undefined}
        onClosed={(keep, content) => {
          const g = merging;
          setMerging(null);
          if (keep && g)
            mergeRecipes(
              keep,
              g.recipes.filter((r) => r.id !== keep.id),
              content,
            );
        }}
      />
    </Page>
  );
}
