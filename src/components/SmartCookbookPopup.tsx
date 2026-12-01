import { useEffect, useState } from 'react';
import { Popup, Page, Navbar, NavLeft, NavTitle, NavRight, Link, List, ListItem, ListInput, ListButton, BlockFooter, f7 } from 'framework7-react';
import Menu, { type MenuItem } from './ui/Menu';
import TypeSheet from './TypeSheet';
import TagFilterPopup from './TagFilterPopup';
import { useStore } from '../data/store';
import { emptyCookbook, recipeCount, type Cookbook } from '../lib/cookbook';
import { newId } from '../lib/recipe';
import { emptySmart, hasFilters, minutesText, onlyType, ROW_TEXT, smartRecipes, type Smart } from '../lib/smart';

type Props = {
  opened: boolean;
  /** the smart cookbook whose filters these are; none: a new one */
  cookbook?: Cookbook | null;
  onDone: (c: Cookbook) => void;
  onClosed: () => void;
};

type Picking = 'type' | 'tags' | 'time' | 'rating' | 'made' | null;

const TIMES = [15, 30, 45, 60, 120];
const RATINGS = [2, 3, 4, 5];
const MADE: Smart['made'][] = ['never', 1, 3, 5];

/**
 * Issue #69: a smart cookbook's filters, as rows like a shop's Filter screen (the user's direction, from their
 * screenshots): a full-screen popup (Cancel / Done; it stacks like Add Recipes) with the name, then one row for each
 * thing it can filter by, its name on the left and what's set on the right ("Any" until then): Type (the type sheet),
 * Tags (Filter by Tag, any or all of them), Name and Source (words, asked in a prompt), Total time, Rating and Cooked
 * (menus). A recipe goes in when it matches every row that's set; under the rows, how many do, live. Done saves once
 * there's a name and a row is set. New Smart Cookbook and Edit Filters both open it.
 */
export default function SmartCookbookPopup({ opened, cookbook, onDone, onClosed }: Props) {
  const { recipes, settings } = useStore();
  const types = settings.recipeTypes;
  const [name, setName] = useState('');
  const [smart, setSmart] = useState<Smart>(emptySmart());
  const [picking, setPicking] = useState<Picking>(null);
  // each time it opens, it starts from the cookbook as it is
  useEffect(() => {
    if (!opened) return;
    setName(cookbook?.name ?? '');
    setSmart(cookbook?.smart ?? emptySmart());
    setPicking(null);
  }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<Smart>) => setSmart((s) => ({ ...s, ...patch }));
  const any = hasFilters(smart);
  const ready = !!name.trim() && any;
  const n = smartRecipes(smart, recipes, types).length;
  // every tag in use, A–Z, with how many recipes have it (Filter by Tag's rows)
  const tagCounts = new Map<string, number>();
  for (const r of recipes) for (const t of r.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const tags = [...tagCounts].sort(([a], [b]) => a.localeCompare(b)).map(([tag, count]) => ({ tag, count }));

  const done = () => {
    if (!ready) return;
    const kept: Smart = { ...smart, name: smart.name.trim(), source: smart.source.trim() };
    const forType = onlyType(kept);
    if (forType && cookbook?.smart?.forType === forType) kept.forType = forType;
    else delete kept.forType;
    onDone({ ...(cookbook ?? emptyCookbook(name, newId)), name: name.trim(), smart: kept });
  };

  const words = (title: string, text: string, field: 'name' | 'source') =>
    f7.dialog.prompt(text, title, (value: string) => set({ [field]: value.trim().slice(0, 120) }), () => undefined, smart[field]);

  const menu: MenuItem[] =
    picking === 'time'
      ? [{ label: 'Any', checked: smart.maxMinutes === null, onClick: () => set({ maxMinutes: null }) }, ...TIMES.map((m) => ({ label: `${minutesText(m)} or less`, checked: smart.maxMinutes === m, onClick: () => set({ maxMinutes: m }) }))]
      : picking === 'rating'
        ? [{ label: 'Any', checked: smart.minRating === null, onClick: () => set({ minRating: null }) }, ...RATINGS.map((x) => ({ label: x === 5 ? '5 stars' : `${x}+ stars`, checked: smart.minRating === x, onClick: () => set({ minRating: x }) }))]
        : picking === 'made'
          ? [{ label: 'Any', checked: smart.made === null, onClick: () => set({ made: null }) }, ...MADE.map((m) => ({ label: ROW_TEXT.made({ ...smart, made: m }), checked: smart.made === m, onClick: () => set({ made: m }) }))]
          : [];

  const row = (title: string, text: string, onClick: () => void) => (
    <ListItem key={title} link="#" title={title} after={text || 'Any'} className={text ? 'ck-smart-row-set' : undefined} onClick={onClick} />
  );

  return (
    <Popup className="ck-link-popup ck-smart-popup" opened={opened} onPopupClosed={onClosed} push swipeToClose="to-bottom" swipeHandler=".navbar">
      <Page>
        <Navbar innerClassName="navbar-inner-centered-title">
          <NavLeft>
            <Link popupClose>Cancel</Link>
          </NavLeft>
          <NavTitle>{cookbook ? 'Edit Filters' : 'New Smart Cookbook'}</NavTitle>
          <NavRight>
            <Link popupClose={ready} onClick={done} className={`ck-nav-primary${ready ? '' : ' disabled'}`}>
              Done
            </Link>
          </NavRight>
        </Navbar>
        <List key="name" strongIos insetIos className="ck-smart-name">
          <ListInput type="text" placeholder="Name, like “Quick dinners”" value={name} maxlength={120} clearButton onInput={(e: { target: { value: string } }) => setName(e.target.value)} />
        </List>
        <List key="rows" strongIos insetIos dividersIos className="ck-smart-rows">
          {row('Type', ROW_TEXT.type(smart, types), () => setPicking('type'))}
          {row('Tags', ROW_TEXT.tags(smart), () => setPicking('tags'))}
          {row('Name', ROW_TEXT.name(smart), () => words('Name Contains', 'Recipes with these words in their name.', 'name'))}
          {row('Total time', ROW_TEXT.time(smart), () => setPicking('time'))}
          {row('Rating', ROW_TEXT.rating(smart), () => setPicking('rating'))}
          {row('Cooked', ROW_TEXT.made(smart), () => setPicking('made'))}
          {row('Source', ROW_TEXT.source(smart), () => words('Source Contains', 'A site or a name, like “NYT”.', 'source'))}
        </List>
        {any && (
          <List key="clear" strongIos insetIos className="ck-smart-clear">
            <ListButton onClick={() => setSmart(emptySmart())}>Clear All</ListButton>
          </List>
        )}
        <BlockFooter key="count" className="ck-smart-count">
          {any ? `${n ? recipeCount(n) : 'No recipes'} ${n === 1 ? 'matches' : 'match'}. It fills itself as recipes change.` : 'Set a filter to say which recipes go in it.'}
        </BlockFooter>

        <Menu key="menu" opened={menu.length > 0} onClosed={() => setPicking((p) => (p === 'type' || p === 'tags' ? p : null))} groups={[menu]} />
        <TypeSheet
          key="type-sheet"
          opened={picking === 'type'}
          title="Type"
          types={types}
          picked={smart.type}
          clearLabel="Any"
          onPick={(id) => set({ type: id })}
          onClosed={() => setPicking(null)}
        />
        <TagFilterPopup
          key="tags"
          opened={picking === 'tags'}
          tags={tags}
          picked={smart.tags}
          mode={smart.tagMode}
          onDone={(picked, mode) => set({ tags: picked, tagMode: mode })}
          onClosed={() => setPicking(null)}
        />
      </Page>
    </Popup>
  );
}
