import { useEffect, useMemo, useRef, useState } from 'react';
import { Popup, Page, Navbar, NavLeft, NavTitle, NavRight, Link, List, ListItem, BlockFooter, BlockTitle } from 'framework7-react';
import { ChefHat } from 'lucide-react';
import { useCookbooks, useGroceries, usePlanner, useStore } from '../data/store';
import { bestOf, mergePlan, nameKey, type Why } from '../lib/duplicates';
import { anyChoice, defaultPicks, mergeChoices, pickedRecipe, type Line, type MergeChoices, type Picks, type ServingsAndTimes } from '../lib/merge';
import { coverPhoto, titleCase, type Recipe } from '../lib/recipe';
import { formatIngredient } from '../lib/ingredients';
import { formatMinutes } from './ui/RecipeCard';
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

/** What Merge does, at the top of Merge Recipes. */
export const mergeAbout = 'Start from one, then pick what to take from the other. Tags, times made, ratings, cookbooks and plans of both are kept.';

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
  return (keep: Recipe, others: Recipe[], content: Recipe = keep) => {
    const plan = mergePlan(keep, others, { recipes, cookbooks, planned, groceries: items }, content);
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
    say(`Merged into “${plan.recipe.title}”`, {
      undo: async () => {
        await Promise.allSettled(before.recipes.map(saveRecipeAsync));
        before.cookbooks.forEach(saveCookbook);
        before.planned.forEach(savePlanned);
        if (before.groceries.length) changeGroceries(before.groceries);
      },
    });
  };
}

/** "4 servings · Prep 15m · Cook 1h" */
const servingsText = (v: ServingsAndTimes) =>
  [
    `${v.servings} ${v.servings === 1 ? 'serving' : 'servings'}${v.servingSize ? ` (${v.servingSize})` : ''}`,
    v.prepMinutes ? `Prep ${formatMinutes(v.prepMinutes)}` : '',
    v.cookMinutes ? `Cook ${formatMinutes(v.cookMinutes)}` : '',
    !v.prepMinutes && !v.cookMinutes && v.minutes ? `Total ${formatMinutes(v.minutes)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * The choices, under the card: each part that differs as a white inset list. A thing both have in other words (a name,
 * a photo, "¼ tsp nutmeg" / "⅛ tsp nutmeg", a step) is a divider with its name and a radio per version, each saying whose
 * it is; one taken instead of the other replaces it in its place. A line only one has is a checkbox ("Only in …"). Photos
 * and notes are checkboxes too: both can come.
 */
function MergeChoicesView({ recipes, choices: c, picks, onPick }: { recipes: Recipe[]; choices: MergeChoices; picks: Picks; onPick: (key: string, v: string | boolean) => void }) {
  // whose it is: its name, or, for names alike, when it was added
  const whose = (id: string) => {
    const r = recipes.find((x) => x.id === id)!;
    const twin = recipes.some((x) => x.id !== id && nameKey(x.title) === nameKey(r.title));
    return twin ? `${r.title}, added ${details(r).split('Added ')[1] ?? ''}`.replace(/, added $/, '') : r.title;
  };
  const radio = (key: string, from: string, title: string, media?: React.ReactNode, saysWhose = true) => (
    <ListItem key={`${key}:${from}`} radio radioIcon="end" name={`merge-${key}`} checked={picks[key] === from} onChange={() => onPick(key, from)} title={title} footer={saysWhose ? whose(from) : undefined}>
      {media}
    </ListItem>
  );
  const check = (key: string, title: string, footer?: string, media?: React.ReactNode) => (
    <ListItem key={key} checkbox {...({ checkboxIcon: 'end' } as object)} checked={!!picks[key]} onChange={(e: { target: { checked: boolean } }) => onPick(key, e.target.checked)} title={title} footer={footer}>
      {media}
    </ListItem>
  );
  const thumb = (src?: string) => (
    <span slot="media" className={`ck-picker-thumb ck-photo${src ? '' : ' ck-photo-empty'}`} style={photoStyle(src)} aria-hidden="true">
      {!src && <ChefHat size={16} strokeWidth={1.5} />}
    </span>
  );
  // a group: its small header, then its rows as a card
  type Group = { key: string; head: string; rows: React.ReactNode[] };
  const lines = <T,>(ls: Line<T>[], text: (v: T) => string, label: (l: Line<T>) => string): Group[] => {
    const groups: Group[] = [];
    for (const l of ls) {
      if (l.kind === 'pick') groups.push({ key: l.key, head: label(l), rows: l.options.map((o) => radio(l.key, o.from, text(o.value))) });
      if (l.kind !== 'extra') continue;
      // lines only one has, next to each other and from the same one: one group
      const head = `Only in “${whose(l.options[0].from)}”`;
      const last = groups[groups.length - 1];
      const row = check(l.key, text(l.options[0].value));
      // (a group header between them doesn't part them)
      const before = ls.slice(0, ls.indexOf(l)).reverse().find((x) => (x.options[0].value as { kind?: string }).kind !== 'header');
      if (last && last.head === head && last.key.startsWith('extra:') && before?.kind === 'extra') last.rows.push(row);
      else groups.push({ key: `extra:${l.key}`, head, rows: [row] });
    }
    return groups;
  };
  const same = (ls: Line<unknown>[]) => ls.filter((l) => l.kind === 'same' && (l.options[0].value as { kind?: string }).kind !== 'header').length;
  const ingredient = (i: Recipe['ingredients'][number]) => i.raw ?? formatIngredient(i);
  const detailGroups: Group[] = [
    ...(c.title.length ? [{ key: 'title', head: 'Name', rows: c.title.map((o) => radio('title', o.from, o.value, undefined, false)) }] : []),
    ...(c.photos.length ? [{ key: 'photos', head: 'Photos', rows: c.photos.map((o) => check(`photos:${o.from}`, o.value.length === 1 ? '1 photo' : `${o.value.length} photos`, whose(o.from), thumb(o.value[0]?.src))) }] : []),
    ...(c.servings.length ? [{ key: 'servings', head: 'Servings and times', rows: c.servings.map((o) => radio('servings', o.from, servingsText(o.value))) }] : []),
    ...(c.source.length ? [{ key: 'source', head: 'Source', rows: c.source.map((o) => radio('source', o.from, o.value.source || o.value.sourceUrl || '')) }] : []),
    ...(c.notes.length ? [{ key: 'notes', head: 'Notes', rows: c.notes.map((o) => check(`notes:${o.from}`, o.value, whose(o.from))) }] : []),
  ];
  const part = (key: string, title: React.ReactNode, groups: Group[]) =>
    groups.length
      ? [
          <BlockTitle key={`${key}-t`} medium className="ck-merge-part">
            {title}
          </BlockTitle>,
          ...groups.flatMap((g) => [
            <BlockTitle key={`${g.key}:h`} className="ck-merge-head">
              {g.head}
            </BlockTitle>,
            <List key={`${g.key}:l`} strongIos insetIos dividersIos className="ck-merge-list">
              {g.rows}
            </List>,
          ]),
        ]
      : [];
  // "11 others the same", after a part's title
  const sameNote = (n: number, what: string) => (n ? <span className="ck-merge-same">{`${n} ${what} the same`}</span> : null);
  return (
    <>
      {part('details', 'Details', detailGroups)}
      {part('ing', <>Ingredients{sameNote(same(c.ingredients as Line<unknown>[]), 'others')}</>, lines(c.ingredients, ingredient, (l) => titleCase(l.label)))}
      {part('steps', <>Directions{sameNote(same(c.steps as Line<unknown>[]), 'other steps')}</>, lines(c.steps, (s) => s.text, (l) => l.label || 'Step'))}
    </>
  );
}

type Props = {
  /** the recipes to merge (a recipe and the one picked to merge it with, or a group from Duplicates) */
  recipes: Recipe[] | null;
  /** the one to start from to begin with (else the most complete) */
  keepId?: string;
  /** once it's closed: if Merge was tapped, the one started from (kept, under its id) and the content as picked (the
   * caller merges, after leaving a page that goes) */
  onClosed: (keep?: Recipe, content?: Recipe) => void;
};

/**
 * Issue #58: Merge, from Settings → Duplicates or a recipe's ⋯ → Merge With… once the other recipe is picked: a
 * full-screen popup (Cancel / Merge Recipes / Merge). The recipe to start from (the most complete to begin with), then
 * every difference as a choice (the user's direction: not one recipe over the other wholesale). Picking another one to
 * start from starts the choices over. Merge there is the confirmation.
 */
export function MergePopup({ recipes, keepId: startId, onClosed }: Props) {
  const chosen = useRef<{ keep: Recipe; content: Recipe } | null>(null);
  const [keepId, setKeepId] = useState('');
  useEffect(() => {
    if (recipes?.length) setKeepId(recipes.some((r) => r.id === startId) ? startId! : bestOf(recipes).id);
  }, [recipes]); // eslint-disable-line react-hooks/exhaustive-deps
  const keep = recipes?.find((r) => r.id === keepId);
  const others = useMemo(() => (recipes ?? []).filter((r) => r.id !== keepId), [recipes, keepId]);
  const choices = useMemo(() => (keep ? mergeChoices(keep, others) : null), [keep, others]);
  const [picks, setPicks] = useState<Picks>({});
  useEffect(() => setPicks(choices ? defaultPicks(choices) : {}), [choices]);

  return (
    <Popup
      className="ck-link-popup ck-merge-popup"
      opened={!!recipes}
      onPopupClosed={() => {
        const k = chosen.current;
        chosen.current = null;
        onClosed(k?.keep, k?.content);
      }}
      push
      swipeToClose="to-bottom"
      swipeHandler=".navbar"
    >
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
                if (keep && choices) chosen.current = { keep, content: pickedRecipe(keep, others, choices, picks) };
              }}
            >
              Merge
            </Link>
          </NavRight>
        </Navbar>
        {recipes && keep && choices && [
          <BlockFooter key="about" className="ck-dup-about">
            {mergeAbout}
          </BlockFooter>,
          <BlockTitle key="start-t">Start from</BlockTitle>,
          <MergeRows key="rows" name="merge-keep" recipes={recipes} keepId={keep.id} onKeep={setKeepId} />,
          anyChoice(choices) ? (
            <MergeChoicesView key="choices" recipes={recipes} choices={choices} picks={picks} onPick={(key, v) => setPicks((p) => ({ ...p, [key]: v }))} />
          ) : (
            <BlockFooter key="same" className="ck-dup-same">
              Nothing else differs: the same ingredients, directions, photos and notes.
            </BlockFooter>
          ),
        ]}
      </Page>
    </Popup>
  );
}
