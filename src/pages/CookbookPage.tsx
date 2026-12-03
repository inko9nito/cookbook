import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Page, Navbar, NavRight, Subnavbar, Link, Searchbar, Block, BlockFooter, Button,
  f7,
} from 'framework7-react';
import { ArrowUpDown, Ellipsis, Plus, ListOrdered, FolderPlus, Pencil, ImageIcon, Trash2, Sparkles, ListFilter, BookMinus, Tags } from 'lucide-react';
import Menu from '../components/ui/Menu';
import { navIcon } from '../components/ui/icons';
import { showTabbar } from '../components/ui/tabbar';
import { useAtTop } from '../components/ui/atTop';
import { say } from '../components/ui/toast';
import RecipeCard from '../components/ui/RecipeCard';
import { CountSkeleton, RecipeGridSkeleton } from '../components/ui/Skeletons';
import RecipePickerPopup from '../components/RecipePickerPopup';
import EditCoverPopup from '../components/EditCoverPopup';
import { CookbookPlates, WithLastWord } from '../components/ui/CookbookTile';
import OrganizePopup from '../components/OrganizePopup';
import SmartCookbookPopup from '../components/SmartCookbookPopup';
import TypeTagsPopup from '../components/TypeTagsPopup';
import { typeNamed, smartText, typeSmart } from '../lib/smart';
import { useCookbooks, useStore } from '../data/store';
import { changeNote, colorOf, platePhotos, cookbookRecipeIds, coversOf, existing, recipeIdsOf, uncategorizedIds, withoutRecipe, withRecipeIds, type BookColor, type Cookbook } from '../lib/cookbook';
import { CookbookSort, newId, SORT_LABELS, sortRecipes, typeOf, type Recipe } from '../lib/recipe';
import { searchByTitle, searchWords } from '../lib/search';
import CookingFab from '../components/CookingFab';

type Props = {
  f7route?: { params: Record<string, string> };
  f7router?: { back: () => void; navigate: (url: string, options?: { reloadCurrent?: boolean }) => void };
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// how many recipes a section's shelf shows; See all opens the rest
const SHELF = 12;
// Uncategorized has a shelf and a page like a section's, at /cookbook/:id/section/uncategorized/
const UNCATEGORIZED = 'uncategorized';
const aToZ = (a: Recipe, b: Recipe) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });

/**
 * A cookbook, or one of its sections (issue #25): /cookbook/:id/ and /cookbook/:id/section/:sectionId/.
 * A cookbook with sections shows each as a shelf of its recipes (scrolling sideways, See all opens the section), and
 * its Uncategorized recipes as one more shelf; without sections, just its recipes as a grid.
 * A section shows its cookbook's name above its own, then its recipes. The search covers every recipe shown from here
 * (a cookbook's sections too). Sort (issue #95) orders the recipes everywhere in the cookbook, its sections too, and is
 * remembered for each cookbook; Manual, the default, is the cookbook's own order (Organize). + adds recipes; ⋯ holds Organize, New Section, Rename, Edit Cover (the three photos
 * on the cookbook's plates and its card's soft colour, issue #80) and Delete.
 */
export default function CookbookPage({ f7route, f7router }: Props) {
  const { recipes, cookbookSort, setCookbookSort, settings, changeSettings, saveRecipe } = useStore();
  const { cookbooks, loading, saveCookbook, deleteCookbook } = useCookbooks();
  const [query, setQuery] = useState('');
  // issue #90 (the cookbook's header), set by its scroll listener below: `docked` once the header's search bar has
  // scrolled up to the bar (which then shows its own, Framework7's docked subnavbar), `titled` once the name is under
  // the bar, `solid` once the plates and colour have faded
  const [docked, setDocked] = useState(false);
  const [titled, setTitled] = useState(false);
  const [solid, setSolid] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);
  const headerSearchRef = useRef<HTMLDivElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [choosingCover, setChoosingCover] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [editingFilters, setEditingFilters] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  // issue #184: the recipe tile held down (its menu takes it out of the cookbook)
  const [held, setHeld] = useState<Recipe | null>(null);
  const [tagging, setTagging] = useState<Recipe | null>(null);

  const book = cookbooks.find((c) => c.id === f7route?.params.id);
  const sectionId = f7route?.params.sectionId ?? null;
  const uncategorized = sectionId === UNCATEGORIZED;
  // the place this page shows: a section, Uncategorized (null), or the whole cookbook (null, with no section)
  const placeId = uncategorized ? null : sectionId;
  const section =
    book && sectionId
      ? uncategorized
        ? { id: UNCATEGORIZED, name: 'Uncategorized', coverRecipeId: null, recipeIds: uncategorizedIds(book) }
        : book.sections.find((s) => s.id === sectionId)
      : undefined;
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const hasHeader = !!book && !sectionId;
  // issue #99: the docked search bar's line and shadow show only once the page has scrolled (as on Recipes)
  const { atTop, onPageInit } = useAtTop();

  // issue #90 (the user's mockup): the header scrolls with the page, and as it does
  // - its plates and colour fade out from the first pixel (`--ck-hero-p`, 0 at the top to 1 once the plates have gone
  //   under the bar); the bar stays fully see-through until they've gone, then takes the page colour (`solid`), which
  //   is what's under it by then; its buttons are the usual bar buttons throughout;
  // - the title comes into the bar once the header's name has gone all the way under it, as in iOS (never in both
  //   places), and the count under the name hides at that moment (`titled`);
  // - once the header's search bar reaches the bar, the bar's docked one takes over exactly there and the header's is
  //   hidden (`docked`), so there's only ever one; from then on the title row hides on scrolling down and comes back on
  //   scrolling up with Framework7's own navbar.hide()/show() (its hideNavbarOnScroll would start after 44px, taking the
  //   buttons away with the header still on screen).
  // The user approved this one listener (Nov 2026) because Framework7 has no header that scrolls away like this.
  useEffect(() => {
    const header = headerRef.current;
    const search = headerSearchRef.current;
    const content = header?.closest<HTMLElement>('.page-content');
    const pageEl = header?.closest<HTMLElement>('.page');
    const navbar = pageEl?.querySelector<HTMLElement>(':scope > .navbar');
    const plates = header?.querySelector<HTMLElement>('.ck-plates');
    const name = header?.querySelector<HTMLElement>('.ck-book-hero-title');
    if (!header || !search || !content || !pageEl || !navbar || !plates || !name) return;
    let previous = content.scrollTop;
    const check = () => {
      const now = content.scrollTop;
      // where the bar ends when it's showing (its height ignores the slide when Framework7 hides it)
      const barBottom = pageEl.getBoundingClientRect().top + navbar.offsetHeight;
      // how far the page scrolls before the plates are under the bar
      const fade = Math.max(1, plates.getBoundingClientRect().bottom + now - barBottom);
      const progress = Math.min(1, Math.max(0, now / fade));
      pageEl.style.setProperty('--ck-hero-p', String(progress));
      setSolid(progress >= 1);
      // as iOS does it: the title is in the bar only once the name has gone all the way under it, never both at once
      setTitled(name.getBoundingClientRect().bottom <= barBottom + 1);
      const isDocked = search.getBoundingClientRect().top <= barBottom;
      setDocked(isDocked);
      if (isDocked && now > previous) f7.navbar.hide(navbar, true);
      else if (now < previous || !isDocked) f7.navbar.show(navbar, true);
      previous = now;
    };
    check();
    content.addEventListener('scroll', check, { passive: true });
    return () => content.removeEventListener('scroll', check);
  }, [hasHeader]);

  // Not there (yet, or any more). Same page and the same header (key "navbar") as below, so if the cookbook turns up a
  // moment later, React keeps the header Framework7 set up instead of building a new one. Still loading (issue #35):
  // grey placeholders in the page's shape, the count and the recipe tiles.
  if (!book || (sectionId && !section)) {
    return (
      // as on Recipes: the title row slides away while scrolling down and comes back on scrolling up; the search bar stays
    <Page name="cookbook" className={`ck-cookbook-page${atTop ? ' ck-at-top' : ''}`} hideNavbarOnScroll onPageInit={onPageInit} onPageAfterIn={showTabbar}>
      {/* issue #85: back to tucked-away cook mode; part of the page, so it slides with it */}
      <CookingFab slot="fixed" />
        <Navbar key="navbar" backLink title={loading ? '' : 'Not found'} />
        {loading ? (
          [
            <Block key="count" className="ck-count">
              <CountSkeleton text="12 recipes · 3 sections" />
            </Block>,
            <RecipeGridSkeleton key="grid-loading" />,
          ]
        ) : (
          <Block key="missing" className="ck-list-state">
            <p className="ck-note">{sectionId ? 'This section isn’t here any more.' : 'This cookbook isn’t here any more.'}</p>
          </Block>
        )}
      </Page>
    );
  }
  // issue #69: a smart cookbook fills itself from its rules: no adding, sections or Organize, and no manual order
  const smart = book.smart;
  const types = settings.recipeTypes;
  // something for Organize to order: recipes, or sections to move, rename or delete (issue #155)
  const canOrganize = !smart && (cookbookRecipeIds(book).some((id) => byId.has(id)) || book.sections.length > 0);

  const save = (c: Cookbook) => saveCookbook(c);
  // issue #184: out of the whole cookbook (it stays in Recipes), with Undo
  const takeOut = (r: Recipe) => {
    saveCookbook(withoutRecipe(book, r.id));
    say(`Removed “${r.title}” from “${book.name}”`, { undo: () => saveCookbook(book) });
  };
  // issue #95: the cookbook's sort, for every shelf, section and search in it (Manual: the order Organize sets)
  // a smart cookbook's own order is newest first, so Manual isn't offered and it reads as Newest first
  const sort = smart && cookbookSort(book.id) === 'manual' ? 'newest' : cookbookSort(book.id);
  const sorted = (ids: string[]) => sortRecipes(existing(ids, byId), sort);
  // what this page holds: the cookbook's Uncategorized recipes, or the section's
  const placeIds = recipeIdsOf(book, placeId);
  const here = sorted(placeIds);
  // the search covers everything shown from here: a cookbook's sections too
  const searchable = section ? here : sorted(cookbookRecipeIds(book));
  // the count says how they're sorted, as on Recipes, once it isn't the cookbook's own order
  const sortNote = sort === 'manual' || (smart && cookbookSort(book.id) === 'manual') ? '' : ` · ${SORT_LABELS[sort]}`;
  const words = searchWords(query);
  const found = searchByTitle(searchable, words);
  const name = section ? section.name : book.name;

  // where else in this cookbook a recipe is, for Add Recipes ("In Meat", "Uncategorized")
  const elsewhere = (r: Recipe) => {
    const places = [
      ...(placeId !== null && uncategorizedIds(book).includes(r.id) ? ['Uncategorized'] : []),
      ...book.sections.filter((s) => s.id !== placeId && s.recipeIds.includes(r.id)).map((s) => s.name),
    ];
    return places.length ? places.map((p) => (p === 'Uncategorized' ? p : `In ${p}`)).join(' · ') : undefined;
  };

  const rename = () =>
    f7.dialog.prompt(
      '',
      section ? 'Rename Section' : 'Rename Cookbook',
      (value: string) => {
        if (!value.trim()) return;
        save(section ? { ...book, sections: book.sections.map((s) => (s.id === section.id ? { ...s, name: value.trim() } : s)) } : { ...book, name: value.trim() });
      },
      () => undefined,
      name,
    );

  const newSection = () =>
    f7.dialog.prompt('Like “Meat”, “Seafood” or “Sides”.', 'New Section', (value: string) => {
      if (!value.trim()) return;
      const s = { id: newId(), name: value.trim(), coverRecipeId: null, recipeIds: [] };
      save({ ...book, sections: [...book.sections, s] });
      f7router?.navigate(`/cookbook/${book.id}/section/${s.id}/`);
    });

  const remove = () => {
    if (section) {
      // the recipes in no other section go to Uncategorized (the rest stay where they also are)
      const others = book.sections.filter((s) => s.id !== section.id);
      const has = section.recipeIds.filter((id) => byId.has(id));
      const moving = has.filter((id) => !others.some((s) => s.recipeIds.includes(id))).length;
      f7.dialog.confirm(
        moving ? `Its ${count(moving, 'recipe')} move to Uncategorized.` : has.length ? 'Its recipes stay in their other sections.' : 'It has no recipes.',
        `Delete “${section.name}”?`,
        () => {
          save({ ...book, recipeIds: [...new Set([...book.recipeIds, ...section.recipeIds])], sections: others });
          f7router?.back();
          say(`Deleted “${section.name}”`);
        },
      );
    } else {
      f7.dialog.confirm('Its recipes stay in Recipes.', `Delete “${book.name}”?`, () => {
        deleteCookbook(book.id);
        f7router?.back();
        say(`Deleted “${book.name}”`);
      });
    }
  };

  // issue #69, step 4: a hand-made cookbook named for a type ("Soups") offers, once, to become that type's smart cookbook
  const namedFor = !smart && !section ? typeNamed(book.name, types) : undefined;
  const typeBook = namedFor ? cookbooks.find((c) => c.smart?.forType === namedFor.id && c.id !== book.id) : undefined;
  const offerSmart = !!namedFor && !settings.keptCookbooks.includes(book.id);
  const keepAsIs = () => changeSettings({ keptCookbooks: [...settings.keptCookbooks.filter((id) => cookbooks.some((c) => c.id === id)), book.id] });
  const makeSmart = () => {
    if (!namedFor) return;
    const inIt = existing(cookbookRecipeIds(book), byId);
    const untyped = inIt.filter((r) => !typeOf(r, types));
    const others = inIt.filter((r) => typeOf(r, types) && typeOf(r, types)!.id !== namedFor.id).length;
    const typed = untyped.length ? `Its ${count(untyped.length, 'recipe')} without a type become ${namedFor.name}. ` : '';
    const leaving = others ? `${count(others, 'recipe')} with another type won’t be in it. ` : '';
    const giveType = () => untyped.forEach((r) => saveRecipe({ ...r, type: namedFor.id }));
    if (typeBook) {
      f7.dialog.confirm(
        `${typed}${leaving}“${book.name}” is then deleted${book.sections.length ? ', with its sections' : ''}; its recipes stay in Recipes.`,
        `Move to “${typeBook.name}”?`,
        () => {
          giveType();
          deleteCookbook(book.id);
          f7router?.navigate(`/cookbook/${typeBook.id}/`, { reloadCurrent: true });
          say(`Deleted “${book.name}”`);
        },
      );
    } else {
      f7.dialog.confirm(
        `It fills itself with every ${namedFor.name} recipe. ${typed}${leaving}${book.sections.length ? 'Its sections go. ' : ''}`.trim(),
        'Make It Smart?',
        () => {
          giveType();
          save({ ...book, recipeIds: [], sections: [], smart: typeSmart(namedFor.id) });
          if (!settings.typeCookbooks.includes(namedFor.id)) changeSettings({ typeCookbooks: [...settings.typeCookbooks, namedFor.id] });
          say(`“${book.name}” is smart now`);
        },
      );
    }
  };

  // Edit Cover (issue #80): the cookbook's plates (middle first, '' for one filled in automatically) and its colour
  const saveCover = ({ coverRecipeIds, color }: { coverRecipeIds: string[]; color: BookColor }) => {
    setChoosingCover(false);
    if (coverRecipeIds.join() === coversOf(book).join() && color === colorOf(book)) return;
    save({ ...book, coverRecipeIds, coverRecipeId: coverRecipeIds[0] || null, color });
  };

  const searching = words.length > 0;
  // a section with recipes, or a cookbook with recipes or sections: otherwise the page says it's empty
  const hasAny = section ? here.length > 0 : searchable.length > 0 || book.sections.length > 0;

  // issue #90: a cookbook's page opens with its card's look, a header in its colour with its plates and its name large
  // (from the user's Spotify reference); a section's page keeps the plain bar
  const hero = !section;
  // the search bar: the bar's own (docked), and on a cookbook's page the header's too, showing the same search
  const searchbar = (
    <Searchbar
      customSearch
      backdrop={false}
      disableButton={false}
      value={query}
      placeholder={section ? 'Search this section' : 'Search this cookbook'}
      onSearchbarSearch={(_sb, q) => setQuery(String(q ?? ''))}
      onSearchbarClear={() => setQuery('')}
    />
  );
  const tint = hero ? ({ '--ck-tint': `var(--ck-book-${colorOf(book)})` } as CSSProperties) : undefined;

  return (
    // as on Recipes: the title row slides away while scrolling down and comes back on scrolling up; the search bar stays.
    // With the header (issue #90), the bar has no background over the header, and no title or search bar of its own until
    // the header's search bar reaches it; the title row's hiding is done by the header's scroll listener (above).
    <Page name="cookbook" className={`ck-cookbook-page${hero ? ' ck-book-hero-page' : ''}${atTop ? ' ck-at-top' : ''}`} style={tint} hideNavbarOnScroll={!hero} onPageInit={onPageInit} onPageAfterIn={showTabbar}>
      {/* issue #85: back to tucked-away cook mode; part of the page, so it slides with it */}
      <CookingFab slot="fixed" />
      <Navbar
        key="navbar"
        backLink
        title={name}
        subtitle={section ? book.name : undefined}
        className={hero ? `ck-hero-bar${docked ? ' ck-hero-docked' : ''}${titled ? ' ck-hero-titled' : ''}${solid ? ' ck-hero-solid' : ''}` : undefined}
      >
        <NavRight>
          {!smart && (
            <Link iconOnly onClick={() => setAdding(true)} aria-label="Add recipes" className="ck-nav-primary">
              <Plus {...navIcon} />
            </Link>
          )}
          {/* issue #95: sorting, as on Recipes */}
          <Link iconOnly onClick={() => setSortOpen(true)} aria-label="Sort recipes">
            <ArrowUpDown {...navIcon} />
          </Link>
          {/* Uncategorized's ⋯ only organizes: no ⋯ while there's nothing to organize */}
          {(!uncategorized || canOrganize) && (
            <Link iconOnly onClick={() => setMoreOpen(true)} aria-label="More actions">
              <Ellipsis {...navIcon} />
            </Link>
          )}
        </NavRight>
        {/* issue #63: the search bar stays under the title while the shelves scroll (Framework7's subnavbar, as on
            Recipes). It's always there, even with nothing to search yet, so the page keeps its shape. */}
        <Subnavbar className="ck-docked-bar ck-search-bar">{searchbar}</Subnavbar>
      </Navbar>

      {/* issue #90: the header, from the user's Spotify reference and their mockup: the cookbook's colour fading into the
          page, its plates big, its name and counts, then its search bar; it all scrolls away with the page, and the
          search bar hands over to the bar's own once it gets there */}
      {hero && (
        <div key="header" className="ck-book-hero" ref={headerRef}>
          <CookbookPlates photos={platePhotos(book, byId)} />
          <h1 className="ck-book-hero-title">
            <WithLastWord text={name}>
              {/* issue #69: a smart cookbook's sparkle, right after its name (as Apple marks a smart playlist with an icon,
                  not a word); tapping it says what it is and what fills it, with Edit Rules */}
              {smart && (
                <Link iconOnly className="ck-smart-about" onClick={() => setAboutOpen(true)} aria-label="Smart cookbook: what fills it">
                  <Sparkles size={22} strokeWidth={2} aria-hidden="true" />
                </Link>
              )}
            </WithLastWord>
          </h1>
          <p className={`ck-book-hero-meta${titled ? ' ck-book-hero-meta-gone' : ''}`}>
            {count(searchable.length, 'recipe')}
            {book.sections.length > 0 && ` · ${count(book.sections.length, 'section')}`}
            {sortNote}
          </p>
        </div>
      )}
      {hero && (
        <div key="header-search" className={`ck-hero-search${docked ? ' ck-hero-search-handed-over' : ''}`} ref={headerSearchRef} aria-hidden={docked || undefined}>
          {searchbar}
        </div>
      )}

      {offerSmart && namedFor && (
        <Block key="make-smart" className="ck-make-smart">
          <div className="ck-sec-empty ck-make-smart-card">
            <p>{typeBook ? `Your ${namedFor.name} smart cookbook already gathers these. Move them there?` : `Let it fill itself with every ${namedFor.name} recipe?`}</p>
            <div className="ck-make-smart-buttons">
              <Button round small fill className="ck-main" onClick={makeSmart}>
                <Sparkles size={16} strokeWidth={2} aria-hidden="true" />
                {typeBook ? 'Move them' : 'Make it smart'}
              </Button>
              <Button round small className="ck-soft" onClick={keepAsIs}>
                {typeBook ? 'Keep both' : 'Keep as it is'}
              </Button>
            </div>
          </div>
        </Block>
      )}

      {/* keys: Page leaves out the blocks that aren't shown and lists the rest by position (see RecipesPage). The
          header already counts a cookbook's recipes, so its count line shows only while searching. */}
      {hasAny && (!hero || searching) && (
        <Block key="count" className="ck-count">
          <span className="ck-note">
            {searching ? `${found.length} of ${count(searchable.length, 'recipe')}` : count(searchable.length, 'recipe')}
            {!section && !searching && book.sections.length > 0 && ` · ${count(book.sections.length, 'section')}`}
            {sortNote}
          </span>
        </Block>
      )}

      {!hasAny && (
        <Block key="empty" className="ck-list-state">
          <p className="ck-note">{smart ? 'No recipes match its rules yet.' : section ? 'No recipes in this section yet.' : 'No recipes in this cookbook yet.'}</p>
          <Button round fill className="ck-main ck-inline-button" onClick={() => (smart ? setEditingFilters(true) : setAdding(true))}>
            {smart ? 'Edit rules' : 'Add recipes'}
          </Button>
        </Block>
      )}

      {searching && found.length === 0 && (
        <BlockFooter key="not-found" className="ck-not-found">
          No recipes found
        </BlockFooter>
      )}

      {/* each section is a shelf: its name and count (both open it), See all, and its first recipes in a row that scrolls
          sideways (issue #25 redesign: cookbooks are plates, sections shelves, recipes square tiles). Uncategorized is
          the last shelf, when it has recipes. */}
      {!searching &&
        !section &&
        book.sections.length > 0 &&
        [...book.sections, ...(here.length ? [{ id: UNCATEGORIZED, name: 'Uncategorized', recipeIds: uncategorizedIds(book) }] : [])].map((s) => {
          const inShelf = sorted(s.recipeIds);
          const href = `/cookbook/${book.id}/section/${s.id}/`;
          return (
            <div key={`shelf-${s.id}`} className="ck-shelf">
              <div className="ck-shelf-head">
                <Link href={href} noLinkClass className="ck-shelf-title">
                  {s.name} <span className="ck-shelf-count">{inShelf.length}</span>
                </Link>
                <Link href={href} className="ck-shelf-all">
                  See all
                </Link>
              </div>
              {inShelf.length ? (
                <div className="ck-shelf-row">
                  {inShelf.slice(0, SHELF).map((r) => (
                    <RecipeCard key={r.id} recipe={r} cookbookId={smart ? undefined : book.id} onHold={() => setHeld(r)} />
                  ))}
                </div>
              ) : (
                <p className="ck-note ck-shelf-empty">No recipes yet.</p>
              )}
            </div>
          );
        })}
      {/* a grid: search results, a section's (or Uncategorized's) recipes, or a cookbook without sections */}
      {(searching || section || !book.sections.length) && (
        <Block key="grid" className="ck-card-grid">
          <div className="grid grid-cols-2 grid-gap">
            {(searching ? found : here).map((r) => (
              <RecipeCard key={r.id} recipe={r} cookbookId={smart ? undefined : book.id} onHold={() => setHeld(r)} />
            ))}
          </div>
        </Block>
      )}

      <Menu
        key="more-menu"
        opened={moreOpen}
        onClosed={() => setMoreOpen(false)}
        groups={[
          // the user's order and words (#39); Add Recipes is the bar's +
          [
            !!smart && { label: 'Edit Rules', icon: ListFilter, onClick: () => setEditingFilters(true) },
            !uncategorized && { label: 'Rename', icon: Pencil, onClick: rename },
            !section && { label: 'Edit Cover', icon: ImageIcon, onClick: () => setChoosingCover(true) },
          ],
          [
            canOrganize && { label: 'Organize', icon: ListOrdered, onClick: () => setOrganizing(true) },
            !section && !smart && { label: 'Add Section', icon: FolderPlus, onClick: newSection },
          ],
          [!uncategorized && { label: 'Delete', icon: Trash2, danger: true, onClick: remove }],
        ]}
      />

      {/* issue #184: a recipe tile held down, as iOS opens a menu on a long press */}
      <Menu
        key="held-menu"
        opened={!!held}
        onClosed={() => setHeld(null)}
        groups={[
          // issue #189: its type and tags, without opening it
          [held && { label: 'Type and Tags', icon: Tags, onClick: () => setTagging(held) }],
          // not from a smart cookbook: it fills itself
          [held && !smart && { label: 'Remove from Cookbook', icon: BookMinus, danger: true, onClick: () => takeOut(held) }],
        ]}
      />
      <TypeTagsPopup key="type-tags" recipe={tagging} onClosed={() => setTagging(null)} />
      <Menu
        key="about-menu"
        opened={aboutOpen}
        onClosed={() => setAboutOpen(false)}
        title={smart ? `Smart cookbook. It fills itself with every recipe that matches its rules: ${smartText(smart, types)}.` : undefined}
        groups={[[{ label: 'Edit Rules', icon: ListFilter, onClick: () => setEditingFilters(true) }]]}
      />
      <Menu
        key="sort-menu"
        opened={sortOpen}
        onClosed={() => setSortOpen(false)}
        groups={[
          CookbookSort.options.filter((k) => !smart || k !== 'manual').map((k) => ({
            label: k === 'manual' ? 'Manual (as organized)' : SORT_LABELS[k],
            checked: k === sort,
            onClick: () => setCookbookSort(book.id, k),
          })),
        ]}
      />

      <RecipePickerPopup
        key="add"
        mode="several"
        opened={adding}
        title="Add Recipes"
        recipes={[...recipes].sort(aToZ)}
        selected={placeIds.filter((id) => byId.has(id))}
        footer={elsewhere}
        onDone={(ids) => {
          // ids no longer a recipe (deleted elsewhere) drop out here too
          const note = changeNote(placeIds.filter((id) => byId.has(id)), ids.filter((id) => byId.has(id)));
          save(withRecipeIds(book, placeId, ids));
          if (note) say(note);
          setAdding(false);
        }}
        onClosed={() => setAdding(false)}
      />
      <SmartCookbookPopup
        key="filters"
        opened={editingFilters}
        cookbook={book}
        onDone={(c) => {
          save(c);
          setEditingFilters(false);
        }}
        onClosed={() => setEditingFilters(false)}
      />
      <EditCoverPopup key="cover" opened={choosingCover} cookbook={book} byId={byId} onDone={saveCover} onClosed={() => setChoosingCover(false)} />
      <OrganizePopup
        key="organize"
        opened={organizing}
        cookbook={book}
        recipes={byId}
        onDone={(c) => {
          save(c);
          setOrganizing(false);
        }}
        onClosed={() => setOrganizing(false)}
      />
    </Page>
  );
}
