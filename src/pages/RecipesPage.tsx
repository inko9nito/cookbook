import { useRef, useState } from 'react';
import {
  Page, Navbar, NavTitle, NavRight, Subnavbar, Link, Searchbar,
  Block, BlockFooter, Button,
} from 'framework7-react';
import { ArrowUpDown, Plus, Soup, Link2, Camera, PenLine, ChevronDown, Star, Tags } from 'lucide-react';
import Menu from '../components/ui/Menu';
import { useAccount, useStore } from '../data/store';
import { NO_TYPE, SORT_LABELS, SortKey, sortRecipes, typeOf } from '../lib/recipe';
import TagFilterPopup from '../components/TagFilterPopup';
import TypeSheet from '../components/TypeSheet';
import RatingFilterSheet from '../components/RatingFilterSheet';
import { ratingsText } from '../lib/ratings';
import { NoTypeIcon, typeIcon } from '../components/ui/typeIcons';
import { inlineIcon, navIcon } from '../components/ui/icons';
import { showTabbar } from '../components/ui/tabbar';
import { useAtTop } from '../components/ui/atTop';
import RecipeCard from '../components/ui/RecipeCard';
import TypeTagsPopup from '../components/TypeTagsPopup';
import type { Recipe } from '../lib/recipe';
import { FilterButtonsSkeleton, RecipeGridSkeleton } from '../components/ui/Skeletons';
import { searchByTitle, searchWords } from '../lib/search';
import { MAX_READ_IMAGES } from '../lib/read-recipe';
import CookingFab from '../components/CookingFab';
import EmptyState from '../components/ui/EmptyState';
import FromLinkPopup, { openFromLink } from '../components/FromLinkPopup';

const label = (t: string) => t[0].toUpperCase() + t.slice(1);

type Props = { f7router?: { navigate: (url: string, options?: { props?: Record<string, unknown> }) => void } };

export default function RecipesPage({ f7router }: Props) {
  const { recipes, loading, loadError, reload, sort, setSort, settings, setFilter, changeSettings } = useStore();
  const [typeOpen, setTypeOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  // issue #17: + asks how: from a link (#15), from photos or screenshots (picked here, read in the editor), or type it in
  const [newOpen, setNewOpen] = useState(false);
  // issue #189: the tile held down, and the recipe whose type and tags are being changed
  const [held, setHeld] = useState<Recipe | null>(null);
  const [tagging, setTagging] = useState<Recipe | null>(null);
  // issue #146: reading recipes uses Claude, which only the admin's cookbook has; anyone else's + goes straight to typing
  const { admin } = useAccount();
  const startNew = () => (admin ? setNewOpen(true) : f7router?.navigate('/recipe/new/'));
  const scanRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  // issue #99: the search bar's line and shadow show only once the recipes have scrolled
  const { atTop, onPageInit } = useAtTop();

  // issue #15: + → From a link opens its own screen (FromLinkPopup): paste the copied link there, or type one in
  const readLink = (url: string) => f7router?.navigate('/recipe/new/', { props: { scanUrl: url } });

  // Issue #69: filtered like GitHub's issues, by its type (one at a time) and its tags (several, any or all of them).
  // R2: the filter is remembered; tags no recipe has any more, and a type that was deleted, drop out of it.
  const types = settings.recipeTypes;
  const tagCounts = new Map<string, number>();
  for (const r of recipes) for (const t of r.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const tags = settings.filterTags.filter((t) => tagCounts.has(t));
  const matchAny = settings.filterMode === 'any';
  const filterType = settings.filterType === NO_TYPE || types.some((t) => t.id === settings.filterType) ? settings.filterType : null;
  const typeName = filterType === NO_TYPE ? 'No type' : types.find((t) => t.id === filterType)?.name;
  const ofType = (r: (typeof recipes)[number]) => !filterType || (filterType === NO_TYPE ? !typeOf(r, types) : typeOf(r, types)?.id === filterType);
  const hasTags = (r: (typeof recipes)[number]) => !tags.length || (matchAny ? tags.some((t) => r.tags.includes(t)) : tags.every((t) => r.tags.includes(t)));
  // the Tags button: one tag by name, several by how many ("Dinner and Quick" read as one tag)
  const tagsName = tags.length === 1 ? label(tags[0]) : tags.length ? `${tags.length} tags` : '';
  const setType = (filterType: string | null) => changeSettings({ filterType });
  const pickedType = types.find((t) => t.id === filterType);
  const TypeIcon = filterType === NO_TYPE ? NoTypeIcon : pickedType ? typeIcon(pickedType) : null;

  // issue #38: and by rating, any of the ones ticked (settings kept on the phone from before have none)
  const ratings = settings.filterRatings ?? [];
  const isRated = (r: (typeof recipes)[number]) => !ratings.length || ratings.includes(r.rating);
  const ratingsName = ratingsText(ratings);

  const shown = sortRecipes(recipes.filter((r) => ofType(r) && hasTags(r) && isRated(r)), sort);
  // Filter by Tag counts the recipes of the type and ratings shown (with Soup picked, Dessert isn't "9"), and leaves out tags none of
  // them has, except ones already ticked
  const typeCounts = new Map<string, number>();
  for (const r of recipes) if (ofType(r) && isRated(r)) for (const t of r.tags) typeCounts.set(t, (typeCounts.get(t) ?? 0) + 1);
  const tagChoices = [...new Set([...typeCounts.keys(), ...tags])].sort().map((tag) => ({ tag, count: typeCounts.get(tag) ?? 0 }));
  // and the Type sheet counts the recipes of each type among those the tags and ratings show
  const typeCountsShown = new Map<string, number>();
  for (const r of recipes) {
    if (!hasTags(r) || !isRated(r)) continue;
    const id = typeOf(r, types)?.id ?? NO_TYPE;
    typeCountsShown.set(id, (typeCountsShown.get(id) ?? 0) + 1);
  }
  // and the Rating sheet those of each rating, among those the type and tags show
  const ratingCounts = new Map<number, number>();
  for (const r of recipes) if (ofType(r) && hasTags(r)) ratingCounts.set(r.rating, (ratingCounts.get(r.rating) ?? 0) + 1);
  // search: titles with every word typed, among the recipes the chips show
  const words = searchWords(query);
  const found = searchByTitle(shown, words);
  // no recipes at all (issue #118): only the title and + stay; search, chips, the count and sort go until there's one
  const empty = !loading && !loadError && !recipes.length;

  return (
    // the title row slides away while scrolling down and comes back on scrolling up; the search bar and chips under it
    // stay (Framework7's hideNavbarOnScroll moves the navbar up by its own height, leaving the subnavbar showing)
    <Page
      name="recipes"
      className={`ck-recipes-page${loadError ? ' ck-no-chips' : ''}${atTop ? ' ck-at-top' : ''}`}
      hideNavbarOnScroll
      withSubnavbar={!empty}
      onPageInit={onPageInit}
      onPageAfterIn={showTabbar}
    >
      {/* issue #85: back to tucked-away cook mode; part of the page, so it slides with it */}
      <CookingFab slot="fixed" />
      <Navbar key="navbar" className="ck-navbar-root">
        <NavTitle>Recipes</NavTitle>
        <NavRight>
          {/* issue #27: the plus is the screen's main action, a filled Tomato button */}
          <Link iconOnly onClick={startNew} aria-label="New recipe" className="ck-nav-primary">
            <Plus {...navIcon} />
          </Link>
          {!empty && (
            <Link iconOnly onClick={() => setSortOpen(true)} aria-label="Sort recipes">
              <ArrowUpDown {...navIcon} />
            </Link>
          )}
        </NavRight>
        {/* issue #63: the search bar and the tag chips stay under the title while the recipes scroll (Framework7's
            subnavbar, like the Planner's week strip), so searching or filtering never needs a scroll back up.
            customSearch: it only says what's typed, and the page filters (so the count can say "6 of 240", and chips
            tapped mid-search filter too). No backdrop: the user wants no overlay while searching. */}
        {!empty && (
          <Subnavbar className="ck-docked-bar ck-search-bar">
            <Searchbar
              customSearch
              backdrop={false}
              disableButton={false}
              placeholder="Search recipes"
              onSearchbarSearch={(_sb, q) => setQuery(String(q ?? ''))}
              onSearchbarClear={() => setQuery('')}
            />
            {/* issue #35: until the recipes arrive, grey placeholders stand in for the filter buttons; if they can't be
                loaded, there are none. No count line: the type tiles and the tags count their recipes (the user's call) */}
            {!loadError && (
              <div className="ck-chips ck-chips-scroll">
                {loading ? (
                  <FilterButtonsSkeleton />
                ) : (
                  <>
                    {/* issue #69: GitHub's filter buttons: each opens its choices, and says what's picked (filled when on) */}
                    <Link noLinkClass className={`chip ck-chip ck-filter-button ${filterType ? 'ck-chip-on' : ''}`} onClick={() => setTypeOpen(true)} aria-label={`Type: ${typeName ?? 'all types'}`}>
                      {/* the picked type's icon, as on its tile */}
                      {TypeIcon && <TypeIcon {...inlineIcon} aria-hidden="true" />}
                      <span className="chip-label">{typeName ?? 'Type'}</span>
                      <ChevronDown {...inlineIcon} aria-hidden="true" />
                    </Link>
                    <Link noLinkClass className={`chip ck-chip ck-filter-button ${tags.length ? 'ck-chip-on' : ''}`} onClick={() => setTagsOpen(true)} aria-label={`Tags: ${tagsName || 'any'}`}>
                      <span className="chip-label">{tagsName || 'Tags'}</span>
                      <ChevronDown {...inlineIcon} aria-hidden="true" />
                    </Link>
                    <Link noLinkClass className={`chip ck-chip ck-filter-button ${ratings.length ? 'ck-chip-on' : ''}`} onClick={() => setRatingOpen(true)} aria-label={`Rating: ${ratingsName || 'any'}`}>
                      {ratings.length > 0 && <Star {...inlineIcon} aria-hidden="true" />}
                      <span className="chip-label">{ratingsName || 'Rating'}</span>
                      <ChevronDown {...inlineIcon} aria-hidden="true" />
                    </Link>
                  </>
                )}
              </div>
            )}
          </Subnavbar>
        )}
      </Navbar>

      {/* Every block here has a key: Page drops the ones that aren't shown (loading, error) and lists the rest by
          position, so without keys React rebuilds the blocks below whenever loading ends. Until the recipes arrive, the
          count and the tiles are grey placeholders (issue #35, no "0 recipes"); if they can't be loaded, only the error
          shows. */}
      {empty && (
        <EmptyState
          key="empty"
          icon={Soup}
          title="No recipes yet"
          text={admin ? 'Add one from a link or a photo.' : 'Add your first one.'}
          action={{ label: 'New recipe', onClick: startNew }}
        />
      )}
      {loading && <RecipeGridSkeleton key="loading" />}
      {loadError && (
        <Block key="error" className="ck-list-state">
          <p className="ck-note">Couldn’t load your recipes. {loadError}</p>
          <Button round className="ck-soft ck-inline-button" onClick={() => reload()}>
            Try again
          </Button>
        </Block>
      )}
      {(words.length > 0 || ratings.length > 0) && !found.length && !loading && !loadError && !empty && (
        <BlockFooter key="not-found" className="ck-not-found">
          No recipes found
        </BlockFooter>
      )}
      {/* Prepear's grid: two cards per row */}
      <Block key="grid" className="ck-card-grid">
        <div className="grid grid-cols-2 grid-gap">
          {found.map((r) => (
            <RecipeCard key={r.id} recipe={r} onHold={setHeld} />
          ))}
        </div>
      </Block>

      {/* issue #189: hold a recipe's tile for its type and tags, without opening it */}
      <Menu key="held-menu" opened={!!held} onClosed={() => setHeld(null)} groups={[[{ label: 'Type and Tags', icon: Tags, onClick: () => setTagging(held) }]]} />
      <TypeTagsPopup key="type-tags" recipe={tagging} onClosed={() => setTagging(null)} />

      <Menu
        key="new-menu"
        opened={newOpen}
        onClosed={() => setNewOpen(false)}
        groups={[
          [
            // opened in the tap itself, so its field can be focused (iOS only raises the keyboard then)
            { label: 'From a link', icon: Link2, onClick: openFromLink },
            // the picker has to open in the tap itself (iOS only lets a tap open it)
            { label: 'From photos or screenshots', icon: Camera, onClick: () => scanRef.current?.click() },
            { label: 'Type it in', icon: PenLine, onClick: () => f7router?.navigate('/recipe/new/') },
          ],
        ]}
      />
      {/* iOS offers the photo library, the camera (a cookbook page) and files */}
      <FromLinkPopup key="from-link" onImport={readLink} onOpenRecipe={(id) => f7router?.navigate(`/recipe/${id}/`)} />
      <input
        key="scan-input"
        ref={scanRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])].slice(0, MAX_READ_IMAGES);
          e.target.value = ''; // picking the same photo again still fires
          if (files.length) f7router?.navigate('/recipe/new/', { props: { scanFiles: files } });
        }}
      />

      <Menu
        key="sort-menu"
        opened={sortOpen}
        onClosed={() => setSortOpen(false)}
        groups={[
          SortKey.options.map((k) => ({ label: SORT_LABELS[k], checked: k === sort, onClick: () => setSort(k) })),
        ]}
      />
      {/* issue #69: Type ▾ (tiles in a sheet, one at a time) and Tags ▾ (several, any or all) */}
      <TypeSheet
        key="type-sheet"
        opened={typeOpen}
        title="Recipe type"
        types={types}
        picked={filterType}
        counts={typeCountsShown}
        noTypeTile
        clearLabel="Show all"
        onPick={setType}
        onClosed={() => setTypeOpen(false)}
      />
      <RatingFilterSheet
        key="rating-sheet"
        opened={ratingOpen}
        picked={ratings}
        counts={ratingCounts}
        onPick={(filterRatings) => changeSettings({ filterRatings })}
        onClosed={() => setRatingOpen(false)}
      />
      <TagFilterPopup
        key="tags-popup"
        opened={tagsOpen}
        tags={tagChoices}
        picked={tags}
        mode={settings.filterMode}
        onDone={(picked, mode) => setFilter(picked, mode)}
        onClosed={() => setTagsOpen(false)}
      />
    </Page>
  );
}
