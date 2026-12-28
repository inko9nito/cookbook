import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Popup, Page, View, Navbar, NavLeft, NavTitle, NavRight, Link, List, ListItem, ListInput, ListButton, Block, BlockFooter,
  Searchbar, Segmented, Button, BlockHeader, BlockTitle, f7,
} from 'framework7-react';
import { Ban, Check, ChefHat } from 'lucide-react';
import { photoStyle } from './ui/photo';
import { LittleChef } from './ui/Chef';
import { typeIcon } from './ui/typeIcons';
import { useStore } from '../data/store';
import { emptyCookbook, recipeCount, type Cookbook } from '../lib/cookbook';
import { coverPhoto, newId, titleCase, type Recipe, type RecipeType } from '../lib/recipe';
import { searchWords } from '../lib/search';
import { emptySmart, filterCount, hasFilters, matches, minutesText, onlyType, ROW_TEXT, smartRecipes, type Smart } from '../lib/smart';

type Props = {
  opened: boolean;
  /** the smart cookbook whose filters these are; none: a new one */
  cookbook?: Cookbook | null;
  /** a new one's name, asked first (`promptSmartName()`): the name isn't on this screen (Rename changes it) */
  name?: string;
  onDone: (c: Cookbook) => void;
  onClosed: () => void;
};

/** New Smart Cookbook asks for its name first, as New Cookbook does; then the filters screen opens. */
export function promptSmartName(onName: (name: string) => void) {
  f7.dialog.prompt('Name it after what it gathers, like “Quick dinners”.', 'New Smart Cookbook', (name: string) => {
    if (name.trim()) onName(name.trim().slice(0, 120));
  });
}

// ── The screen's state, shared by its pages (a Framework7 View inside the popup, as Shop this week) ──

type Field = 'type' | 'tags' | 'name' | 'time' | 'rating' | 'made' | 'source';
type FiltersState = {
  title: string;
  smart: Smart;
  set: (patch: Partial<Smart>) => void;
  clear: () => void;
  ready: boolean;
  done: () => void;
  recipes: Recipe[];
  types: RecipeType[];
};
const FiltersContext = createContext<FiltersState | null>(null);
const useFilters = () => useContext(FiltersContext)!;

/** Each filter: its row's name and what the row says is set ("" for Any). */
const FIELDS: { field: Field; label: string; text: (s: Smart, types: RecipeType[]) => string }[] = [
  { field: 'type', label: 'Type', text: (s, t) => ROW_TEXT.type(s, t) },
  { field: 'tags', label: 'Tags', text: (s) => ROW_TEXT.tags(s) },
  { field: 'name', label: 'Name', text: (s) => ROW_TEXT.name(s) },
  { field: 'time', label: 'Total time', text: (s) => ROW_TEXT.time(s) },
  { field: 'rating', label: 'Rating', text: (s) => ROW_TEXT.rating(s) },
  { field: 'made', label: 'Cooked', text: (s) => ROW_TEXT.made(s) },
  { field: 'source', label: 'Source', text: (s) => ROW_TEXT.source(s) },
];
const labelOf = (f: Field) => FIELDS.find((x) => x.field === f)!.label;

/** What each filter's page clears back to (its Any). */
const ANY: Record<Field, Partial<Smart>> = {
  type: { types: [], typesNot: [] },
  tags: { tags: [], tagsNot: [], tagMode: 'any' },
  name: { name: '', nameNot: '' },
  time: { maxMinutes: null },
  rating: { minRating: null },
  made: { made: null },
  source: { sources: [], sourcesNot: [] },
};

/** The first page: one row per rule, "Any" until set; All / Any rule; Clear All; the recipes that match, live. */
function FiltersStep({ f7router }: { f7router?: { navigate: (url: string) => void } }) {
  const s = useFilters();
  const matching = smartRecipes(s.smart, s.recipes, s.types);
  const any = hasFilters(s.smart);
  const n = matching.length;
  return (
    <Page name="smart-filters">
      <Navbar innerClassName="navbar-inner-centered-title">
        <NavLeft>
          <Link popupClose>Cancel</Link>
        </NavLeft>
        <NavTitle>{s.title}</NavTitle>
        <NavRight>
          <Link className={`ck-nav-primary${s.ready ? '' : ' disabled'}`} onClick={s.done}>
            Done
          </Link>
        </NavRight>
      </Navbar>
      {/* all the rules set (the default) or any of them: only once there are two */}
      {filterCount(s.smart) > 1 && (
        <Block key="match" className="ck-tags-match ck-smart-match">
          <span className="ck-smart-match-label">Match</span>
          <Segmented strong>
            <Button active={s.smart.match === 'all'} onClick={() => s.set({ match: 'all' })}>
              All rules
            </Button>
            <Button active={s.smart.match === 'any'} onClick={() => s.set({ match: 'any' })}>
              Any rule
            </Button>
          </Segmented>
        </Block>
      )}
      <List key="rows" strongIos insetIos dividersIos className="ck-smart-rows">
        {FIELDS.map(({ field, label, text }) => {
          const set = text(s.smart, s.types);
          return <ListItem key={field} link="#" title={label} after={set || 'Any'} className={set ? 'ck-smart-row-set' : undefined} onClick={() => f7router?.navigate(`/smart/${field}/`)} />;
        })}
      </List>
      {any && (
        <List key="clear" strongIos insetIos className="ck-smart-clear">
          <ListButton onClick={s.clear}>Clear All</ListButton>
        </List>
      )}
      {/* the recipes it will hold, live, as photo tiles (the user: show them, don't just count them) */}
      <BlockFooter key="count" className="ck-smart-count">
        {!any ? 'Set a rule to say which recipes go in it.' : n ? `${recipeCount(n)} now` : 'No recipes match yet. It fills itself as recipes change.'}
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
    </Page>
  );
}

/** In (✓, any of these), out (⊘, none of these), or neither: a tap moves a choice to the next. */
type InOut = 'in' | 'out' | null;
const nextOf = (state: InOut): InOut => (state === null ? 'in' : state === 'in' ? 'out' : null);

/**
 * A choice on a rule's page: its name (an icon before it for a type), how many recipes it matches, ✓ when it's in, ⊘
 * when it's left out; a rating's chef (#38) comes after its name. A function, not a component: Framework7's List only lays out its own ListItems as rows.
 */
function choice({ key, label, chef, count, state, icon: Icon, iconSpace, any, onClick }: { key: string; label: string; chef?: number; count: number; state: InOut; icon?: ReturnType<typeof typeIcon>; iconSpace?: boolean; any?: boolean; onClick: () => void }) {
  return (
    <ListItem key={key} link="#" noChevron title={chef ? undefined : label} after={String(count)} className={`ck-choice${state ? ` ck-choice-is-${state}` : ''}${any ? ' ck-choice-any' : ''}`} onClick={onClick}>
      {chef && (
        <span slot="title" className="ck-choice-rating">
          {label}
          <LittleChef rating={chef} />
        </span>
      )}
      <span slot="media" className="ck-choice-media">
        {state === 'in' ? (
          <Check size={18} strokeWidth={2.25} className="ck-choice-check" role="img" aria-label="In" />
        ) : state === 'out' ? (
          <Ban size={18} strokeWidth={2} className="ck-choice-out" role="img" aria-label="Left out" />
        ) : (
          <span className="ck-choice-space" />
        )}
        {Icon ? <Icon size={18} strokeWidth={1.75} className="ck-icon" aria-hidden="true" /> : iconSpace && <span className="ck-choice-space" />}
      </span>
    </ListItem>
  );
}

/** The choices that can be in or out: the types, the tags in use, the sources in use. */
const IN_OUT = {
  type: { ins: 'types', outs: 'typesNot' },
  tags: { ins: 'tags', outs: 'tagsNot' },
  source: { ins: 'sources', outs: 'sourcesNot' },
} as const;

/**
 * A rule's page, slid in from its row (the user's direction, from their recording of a shop's Filter screen): the
 * rule's name with a back arrow and Done at the right (where Done always is: the user picked three types and reached
 * there to confirm; Any there cleared them), then its choices as one list, Any first (✓ while nothing's picked; tapping
 * it clears the rule), each with how many recipes it matches: every rule the same way. Type, Tags and Source take some in and leave
 * some out (the user: "it can have these words but not these"): a tap puts a choice in (✓), the next leaves it out
 * (⊘), the next clears it, and a line above the list says so. Tags adds Match Any / All and a search field, Source a
 * search field; Name is words typed, the ones it has and the ones it doesn't.
 */
function FilterStep({ f7route, f7router }: { f7route?: { params: { field: Field } }; f7router?: { back: () => void } }) {
  const s = useFilters();
  const field = f7route?.params.field ?? 'type';
  const [query, setQuery] = useState('');
  const count = (patch: Partial<Smart>) => s.recipes.filter((r) => matches(r, { ...emptySmart(), ...patch }, s.types)).length;
  const isAny = !FIELDS.find((x) => x.field === field)!.text(s.smart, s.types);
  // the first choice: the rule cleared (every recipe), ✓ while it is; a thick band under it, as between a menu's groups,
  // so it reads apart from the choices that narrow it (the user's pick of three mock-ups)
  // (on Type, where the choices have icons, its name lines up with theirs)
  const anyRow = choice({ key: '(any)', label: 'Any', count: s.recipes.length, state: isAny ? 'in' : null, iconSpace: field === 'type', any: true, onClick: () => s.set(ANY[field]) });
  // how to leave one out, above the choices (the user: at the top of the list, where it's read before tapping)
  const hint = (
    <BlockHeader key="hint" className="ck-choices-hint">
      Tap once to take it in, again to leave it out.
    </BlockHeader>
  );

  let body: ReactNode = null;
  if (field === 'type' || field === 'tags' || field === 'source') {
    const { ins, outs } = IN_OUT[field];
    const inList = s.smart[ins] as string[];
    const outList = s.smart[outs] as string[];
    const stateOf = (v: string): InOut => (inList.includes(v) ? 'in' : outList.includes(v) ? 'out' : null);
    const tap = (v: string) => {
      const next = nextOf(stateOf(v));
      s.set({ [ins]: [...inList.filter((x) => x !== v), ...(next === 'in' ? [v] : [])], [outs]: [...outList.filter((x) => x !== v), ...(next === 'out' ? [v] : [])] });
    };
    // a type's choices are the user's types in their order; tags and sources are the ones in use, A–Z, the picked
    // ones first so they're in sight
    let rows: { value: string; label: string; n: number; icon?: ReturnType<typeof typeIcon> }[];
    if (field === 'type') {
      rows = s.types.map((t) => ({ value: t.id, label: t.name, n: count({ types: [t.id] }), icon: typeIcon(t) }));
    } else {
      const counts = new Map<string, number>();
      for (const r of s.recipes) {
        const values = field === 'tags' ? r.tags : r.source.trim() ? [r.source.trim()] : [];
        for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      const words = searchWords(query);
      const found = [...counts].sort(([a], [b]) => a.localeCompare(b)).filter(([v]) => words.every((w) => v.toLowerCase().includes(w)));
      const picked = (v: string) => inList.includes(v) || outList.includes(v);
      rows = [...found.filter(([v]) => picked(v)), ...found.filter(([v]) => !picked(v))].map(([v, n]) => ({ value: v, label: field === 'tags' ? titleCase(v) : v, n }));
    }
    body = [
      field !== 'type' && (
        <div key="search" className="ck-link-search">
          <Searchbar
            customSearch
            backdrop={false}
            disableButton={false}
            placeholder={field === 'tags' ? 'Search tags' : 'Search sources'}
            onSearchbarSearch={(_sb, q) => setQuery(String(q ?? ''))}
            onSearchbarClear={() => setQuery('')}
          />
        </div>
      ),
      // several tags taken in: a recipe needs any of them (the default) or all of them
      field === 'tags' && (
        <Block key="mode" className="ck-tags-match ck-smart-match">
          <span className="ck-smart-match-label">Match</span>
          <Segmented strong>
            <Button active={s.smart.tagMode === 'any'} onClick={() => s.set({ tagMode: 'any' })}>
              Any
            </Button>
            <Button active={s.smart.tagMode === 'all'} onClick={() => s.set({ tagMode: 'all' })}>
              All
            </Button>
          </Segmented>
        </Block>
      ),
      rows.length > 0 && hint,
      <List key="choices" strongIos insetIos dividersIos className="ck-choices">
        {!query && anyRow}
        {rows.map((row) => choice({ key: row.value, label: row.label, count: row.n, state: stateOf(row.value), icon: row.icon, onClick: () => tap(row.value) }))}
      </List>,
      !rows.length && (
        <BlockFooter key="none" className="ck-not-found">
          {query ? 'Nothing found' : field === 'tags' ? 'No tags yet. Add them in a recipe’s editor.' : 'No sources yet.'}
        </BlockFooter>
      ),
    ];
  } else if (field === 'name') {
    body = [
      // two fields, each its own box with its label above it (the user's direction)
      <BlockTitle key="has-label" className="ck-smart-words-label">
        Has these words
      </BlockTitle>,
      <List key="has" strongIos insetIos className="ck-smart-words">
        <ListInput
          type="text"
          placeholder="Like “chicken”"
          value={s.smart.name}
          maxlength={120}
          clearButton
          inputId="ck-smart-name-has"
          onInput={(e: { target: { value: string } }) => s.set({ name: e.target.value })}
        />
      </List>,
      <BlockTitle key="not-label" className="ck-smart-words-label">
        Doesn’t have these words
      </BlockTitle>,
      <List key="not" strongIos insetIos className="ck-smart-words">
        <ListInput
          type="text"
          placeholder="Like “curry”"
          value={s.smart.nameNot}
          maxlength={120}
          clearButton
          inputId="ck-smart-name-not"
          onInput={(e: { target: { value: string } }) => s.set({ nameNot: e.target.value })}
        />
      </List>,
      <BlockFooter key="about">
        {hasFilters({ ...emptySmart(), name: s.smart.name, nameNot: s.smart.nameNot })
          ? `${recipeCount(count({ name: s.smart.name, nameNot: s.smart.nameNot }))} with names like that.`
          : 'A recipe goes in when its name has all the first words and none of the others.'}
      </BlockFooter>,
    ];
  } else {
    const choices: { label: string; chef?: number; patch: Partial<Smart>; on: boolean }[] =
      field === 'time'
        ? [15, 30, 45, 60, 120].map((m) => ({ label: `${minutesText(m)} or less`, patch: { maxMinutes: m }, on: s.smart.maxMinutes === m }))
        : field === 'rating'
          ? [2, 3, 4, 5].map((x) => ({ label: x === 5 ? '5 stars' : `${x}+ stars`, chef: x, patch: { minRating: x }, on: s.smart.minRating === x }))
          : (['never', 1, 3, 5] as const).map((m) => ({ label: ROW_TEXT.made({ ...emptySmart(), made: m }), patch: { made: m }, on: s.smart.made === m }));
    body = (
      <List key="choices" strongIos insetIos dividersIos className="ck-choices">
        {anyRow}
        {choices.map((c) => choice({ key: c.label, label: c.label, chef: c.chef, count: count(c.patch), state: c.on ? 'in' : null, onClick: () => s.set(c.on ? ANY[field] : c.patch) }))}
      </List>
    );
  }

  return (
    <Page name={`smart-filter-${field}`}>
      <Navbar innerClassName="navbar-inner-centered-title">
        <NavLeft backLink="Back" />
        <NavTitle>{labelOf(field)}</NavTitle>
        <NavRight>
          {/* the choices count as they're tapped; Done goes back with them, as the back arrow does */}
          <Link className="ck-nav-primary" onClick={() => f7router?.back()}>
            Done
          </Link>
        </NavRight>
      </Navbar>
      {body}
    </Page>
  );
}

const smartRoutes = [
  { path: '/smart/', component: FiltersStep },
  { path: '/smart/:field/', component: FilterStep },
];

/**
 * Issue #69: a smart cookbook's rules (the user's word), laid out like a shop's Filter screen (the user's direction, from their screenshots and
 * a recording): a full-screen popup (Cancel / Done; it stacks like Add Recipes) whose first page has one row per thing
 * it can filter by, its name on the left and what's set on the right ("Any" until then); tapping a row slides in that
 * filter's page (a Framework7 View inside the popup, as Shop this week's second step), every filter's the same way. A
 * recipe goes in when it matches every row that's set, or any (All rules / Any rule, once two are set); under the
 * rows, the recipes that do, live, as photo tiles. No name field (Rename does that; a new one's name is asked first).
 * Done saves once a row is set. New Smart Cookbook and Edit Rules both open it.
 */
export default function SmartCookbookPopup({ opened, cookbook, name, onDone, onClosed }: Props) {
  const { recipes, settings } = useStore();
  const types = settings.recipeTypes;
  const popup = useRef<{ el: HTMLElement | null }>({ el: null });
  const [smart, setSmart] = useState<Smart>(emptySmart());
  const [round, setRound] = useState(0);
  // the pages' View is there only while the popup is (Framework7 moves an open popup to the app's root): closed, it
  // would put a second current page inside the page it's opened from
  const [live, setLive] = useState(false);
  // each time it opens, it starts from the cookbook as it is, on its first page
  useEffect(() => {
    if (!opened) return;
    setLive(true);
    setSmart(cookbook?.smart ?? emptySmart());
    setRound((n) => n + 1);
  }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = hasFilters(smart);
  const done = () => {
    if (!ready) return;
    const kept: Smart = { ...smart, name: smart.name.trim(), nameNot: smart.nameNot.trim() };
    const forType = onlyType(kept);
    if (forType && cookbook?.smart?.forType === forType) kept.forType = forType;
    else delete kept.forType;
    onDone({ ...(cookbook ?? emptyCookbook(name || 'Smart cookbook', newId)), smart: kept });
    if (popup.current.el) f7.popup.close(popup.current.el);
  };
  const value: FiltersState = {
    title: cookbook ? 'Edit Rules' : 'Choose Rules',
    smart,
    set: (patch) => setSmart((s) => ({ ...s, ...patch })),
    clear: () => setSmart(emptySmart()),
    ready,
    done,
    recipes,
    types,
  };

  return (
    <Popup
      ref={popup as never}
      className="ck-link-popup ck-smart-popup"
      opened={opened}
      onPopupClosed={() => {
        setLive(false);
        onClosed();
      }}
      push
      swipeToClose="to-bottom"
      swipeHandler=".navbar"
    >
      <FiltersContext.Provider value={value}>
        {(live || opened) && <View key={round} url="/smart/" routes={smartRoutes} iosSwipeBack={false} className="ck-smart-view" />}
      </FiltersContext.Provider>
    </Popup>
  );
}
