import { useEffect, useState } from 'react';
import { Popup, Page, Navbar, NavLeft, NavTitle, NavRight, Link, List, ListItem, ListButton, Block, BlockFooter, Segmented, Button, f7 } from 'framework7-react';
import { ChefHat } from 'lucide-react';
import { photoStyle } from './ui/photo';
import Menu, { type MenuItem } from './ui/Menu';
import TypeSheet from './TypeSheet';
import TagFilterPopup from './TagFilterPopup';
import { useStore } from '../data/store';
import { emptyCookbook, recipeCount, type Cookbook } from '../lib/cookbook';
import { coverPhoto, newId } from '../lib/recipe';
import { emptySmart, filterCount, hasFilters, minutesText, onlyType, ROW_TEXT, smartRecipes, type Smart } from '../lib/smart';

type Props = {
  opened: boolean;
  /** the smart cookbook whose filters these are; none: a new one */
  cookbook?: Cookbook | null;
  /** a new one's name, asked first (`promptSmartName()`): the name isn't on this screen (Rename changes it) */
  name?: string;
  onDone: (c: Cookbook) => void;
  onClosed: () => void;
};

type Picking = 'type' | 'tags' | 'time' | 'rating' | 'made' | null;

const TIMES = [15, 30, 45, 60, 120];
const RATINGS = [2, 3, 4, 5];
const MADE: Smart['made'][] = ['never', 1, 3, 5];

/** New Smart Cookbook asks for its name first, as New Cookbook does; then the filters screen opens. */
export function promptSmartName(onName: (name: string) => void) {
  f7.dialog.prompt('Name it after what it gathers, like “Quick dinners”.', 'New Smart Cookbook', (name: string) => {
    if (name.trim()) onName(name.trim().slice(0, 120));
  });
}

/**
 * Issue #69: a smart cookbook's filters, as rows like a shop's Filter screen (the user's direction, from their
 * screenshots): a full-screen popup (Cancel / Done; it stacks like Add Recipes) with one row for each thing it can
 * filter by, its name on the left and what's set on the right ("Any" until then): Type (the type sheet, is or is not),
 * Tags (Filter by Tag: any, all or none of them), Name and Source (words, asked in a prompt), Total time, Rating and
 * Cooked (menus). A recipe goes in when it matches every row that's set, or any (All filters / Any filter, above the rows
 * once two are set); under the rows, the recipes that do, live, as photo tiles. No
 * name field (the user: Rename does that; a new one's name is asked first). Done saves once a row is set. New Smart
 * Cookbook and Edit Filters both open it.
 */
export default function SmartCookbookPopup({ opened, cookbook, name, onDone, onClosed }: Props) {
  const { recipes, settings } = useStore();
  const types = settings.recipeTypes;
  const [smart, setSmart] = useState<Smart>(emptySmart());
  const [picking, setPicking] = useState<Picking>(null);
  // each time it opens, it starts from the cookbook as it is
  useEffect(() => {
    if (!opened) return;
    setSmart(cookbook?.smart ?? emptySmart());
    setPicking(null);
  }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch: Partial<Smart>) => setSmart((s) => ({ ...s, ...patch }));
  const any = hasFilters(smart);
  const ready = any;
  const matching = smartRecipes(smart, recipes, types);
  const n = matching.length;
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
    onDone({ ...(cookbook ?? emptyCookbook(name || 'Smart cookbook', newId)), smart: kept });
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
          <NavTitle>{cookbook ? 'Edit Filters' : 'Choose Filters'}</NavTitle>
          <NavRight>
            <Link popupClose={ready} onClick={done} className={`ck-nav-primary${ready ? '' : ' disabled'}`}>
              Done
            </Link>
          </NavRight>
        </Navbar>
        {/* all the filters set (the default) or any of them: only once there are two */}
        {filterCount(smart) > 1 && (
          <Block key="match" className="ck-tags-match ck-smart-match">
            <Segmented strong>
              <Button active={smart.match === 'all'} onClick={() => set({ match: 'all' })}>
                All filters
              </Button>
              <Button active={smart.match === 'any'} onClick={() => set({ match: 'any' })}>
                Any filter
              </Button>
            </Segmented>
          </Block>
        )}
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
        {/* the recipes it will hold, live, as photo tiles (the user: show them, don't just count them) */}
        <BlockFooter key="count" className="ck-smart-count">
          {!any ? 'Set a filter to say which recipes go in it.' : n ? `${recipeCount(n)} now` : 'No recipes match yet. It fills itself as recipes change.'}
        </BlockFooter>
        {any && n > 0 && (
          <Block key="matching" className="ck-smart-preview">
            {matching.map((r) => (
              <span key={r.id} className="ck-smart-tile">
                {coverPhoto(r) ? (
                  <span className="ck-smart-tile-photo ck-photo" style={photoStyle(coverPhoto(r))} aria-hidden="true" />
                ) : (
                  <span className="ck-smart-tile-photo ck-photo ck-photo-empty" aria-hidden="true">
                    <ChefHat size={20} strokeWidth={1.5} />
                  </span>
                )}
                <span className="ck-smart-tile-title">{r.title}</span>
              </span>
            ))}
          </Block>
        )}

        <Menu key="menu" opened={menu.length > 0} onClosed={() => setPicking((p) => (p === 'type' || p === 'tags' ? p : null))} groups={[menu]} />
        <TypeSheet
          key="type-sheet"
          opened={picking === 'type'}
          title="Type"
          types={types}
          picked={smart.type}
          clearLabel="Any"
          not={smart.typeNot}
          onNot={(typeNot) => set({ typeNot })}
          onPick={(id) => set(id ? { type: id } : { type: null, typeNot: false })}
          onClosed={() => setPicking(null)}
        />
        <TagFilterPopup
          key="tags"
          opened={picking === 'tags'}
          tags={tags}
          picked={smart.tags}
          mode={smart.tagMode}
          withNone
          onDone={(picked, mode) => set({ tags: picked, tagMode: mode })}
          onClosed={() => setPicking(null)}
        />
      </Page>
    </Popup>
  );
}
