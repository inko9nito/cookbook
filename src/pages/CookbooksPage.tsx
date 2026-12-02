import { useState } from 'react';
import { Page, Navbar, NavTitle, NavRight, Link, Block, Button, List, ListItem, f7 } from 'framework7-react';
import { BookHeart, BookPlus, LayoutGrid, List as ListIcon, Plus, Sparkles } from 'lucide-react';
import Menu from '../components/ui/Menu';
import SmartCookbookPopup, { promptSmartName } from '../components/SmartCookbookPopup';
import { navIcon } from '../components/ui/icons';
import { showTabbar } from '../components/ui/tabbar';
import CookbookTile, { CookbookThumb, SmartMark, WithLastWord } from '../components/ui/CookbookTile';
import { CookbookGridSkeleton, CookbookListSkeleton, CountSkeleton } from '../components/ui/Skeletons';
import { useCookbooks, useStore } from '../data/store';
import { byName, colorOf, cookbookRecipeIds, emptyCookbook, existing, platePhotos, type Cookbook } from '../lib/cookbook';
import { newId } from '../lib/recipe';
import CookingFab from '../components/CookingFab';
import EmptyState from '../components/ui/EmptyState';

type Props = { f7router?: { navigate: (url: string) => void } };

/** Ask for a name and make an empty cookbook (Framework7's prompt dialog). */
export function promptNewCookbook(onMade: (id: string) => void, save: ReturnType<typeof useCookbooks>['saveCookbook']) {
  f7.dialog.prompt('Name it after what’s in it, like “Grilling” or “Holidays”.', 'New Cookbook', (name: string) => {
    if (!name.trim()) return;
    const c = emptyCookbook(name, newId);
    save(c);
    onMade(c.id);
  });
}

/**
 * The Cookbooks tab (issue #25): every cookbook A–Z, as cards two to a row (its soft colour, three recipes as plates,
 * the name and counts), or as a list (each row a small square in its colour with its first plate). The button next to + switches between them, remembered like the
 * recipe sort. + makes a new cookbook. With none yet, the empty state (issue #118), its button the same as +.
 */
export default function CookbooksPage({ f7router }: Props) {
  const { recipes, loading: recipesLoading, settings, setCookbookView } = useStore();
  const asList = settings.cookbookView === 'list';
  const { cookbooks, loading: booksLoading, loadError, reload, saveCookbook } = useCookbooks();
  // issue #35: a cookbook's card counts its recipes, so the page waits for both (placeholders meanwhile, not "0 recipes")
  const loading = (booksLoading || recipesLoading) && !loadError;
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const sorted = [...cookbooks].sort(byName);
  // no cookbooks (issue #118): only the title and + stay; the count and the tiles/list switch go until there's one
  const empty = !loading && !loadError && sorted.length === 0;
  // issue #69: + offers a cookbook you fill or a smart one that fills itself from filters
  const [addOpen, setAddOpen] = useState(false);
  // a new smart cookbook's name, asked first; its filters screen is open while it's set
  const [smartName, setSmartName] = useState<string | null>(null);
  const add = () => setAddOpen(true);
  const addPlain = () => promptNewCookbook((id) => f7router?.navigate(`/cookbook/${id}/`), saveCookbook);
  const about = (c: Cookbook) => {
    const ids = cookbookRecipeIds(c);
    const n = existing(ids, byId).length;
    const meta = [`${n} ${n === 1 ? 'recipe' : 'recipes'}`, c.sections.length ? `${c.sections.length} ${c.sections.length === 1 ? 'section' : 'sections'}` : ''];
    return { meta: meta.filter(Boolean).join(' · '), photos: platePhotos(c, byId) };
  };

  return (
    <Page name="cookbooks" onPageAfterIn={showTabbar}>
      {/* issue #85: back to tucked-away cook mode; part of the page, so it slides with it */}
      <CookingFab slot="fixed" />
      <Navbar key="navbar" className="ck-navbar-root">
        <NavTitle>Cookbooks</NavTitle>
        <NavRight>
          <Link iconOnly onClick={add} aria-label="New cookbook" className="ck-nav-primary">
            <Plus {...navIcon} />
          </Link>
          {/* shows the other view: the list icon while tiles show, the grid icon while the list shows */}
          {!empty && (
            <Link iconOnly onClick={() => setCookbookView(asList ? 'grid' : 'list')} aria-label={asList ? 'Show as tiles' : 'Show as a list'} className="ck-view-switch">
              {asList ? <LayoutGrid {...navIcon} /> : <ListIcon {...navIcon} />}
            </Link>
          )}
        </NavRight>
      </Navbar>
      {/* the + menu and the smart cookbook screen come first: Framework7 moves an open menu or popup out of the page, and
          React then can't put the grid in before it when the cookbooks arrive while it's open (it crashed, slow network) */}
      <Menu
        key="add-menu"
        opened={addOpen}
        onClosed={() => setAddOpen(false)}
        groups={[
          [
            { label: 'New Cookbook', icon: BookPlus, onClick: addPlain },
            { label: 'New Smart Cookbook', icon: Sparkles, onClick: () => promptSmartName(setSmartName) },
          ],
        ]}
      />
      <SmartCookbookPopup
        key="smart"
        opened={smartName !== null}
        name={smartName ?? ''}
        onDone={(c) => {
          saveCookbook(c);
          setSmartName(null);
          f7router?.navigate(`/cookbook/${c.id}/`);
        }}
        onClosed={() => setSmartName(null)}
      />

      {/* keys: Page leaves out the blocks that aren't shown and lists the rest by position (see RecipesPage) */}
      {(loading || sorted.length > 0) && (
        <Block key="count" className="ck-count">
          {loading ? <CountSkeleton text="6 cookbooks" /> : <span className="ck-note">{sorted.length === 1 ? '1 cookbook' : `${sorted.length} cookbooks`}</span>}
        </Block>
      )}
      {loading && !asList && <CookbookGridSkeleton key="grid-loading" />}
      {loading && asList && <CookbookListSkeleton key="list-loading" />}
      {loadError && (
        <Block key="error" className="ck-list-state">
          <p className="ck-note">Couldn’t load your cookbooks. {loadError}</p>
          <Button round className="ck-soft ck-inline-button" onClick={() => reload()}>
            Try again
          </Button>
        </Block>
      )}
      {empty && (
        <EmptyState
          key="empty"
          icon={BookHeart}
          title="No cookbooks yet"
          text="Gather your recipes into cookbooks."
          action={{ label: 'New cookbook', onClick: add }}
        />
      )}
      {!loading && !asList && sorted.length > 0 && (
        <Block key="grid" className="ck-card-grid ck-book-grid">
          <div className="grid grid-cols-2 grid-gap">
            {sorted.map((c) => {
              const { meta, photos } = about(c);
              return <CookbookTile key={c.id} href={`/cookbook/${c.id}/`} name={c.name} meta={meta} color={colorOf(c)} photos={photos} smart={!!c.smart} />;
            })}
          </div>
        </Block>
      )}
      {!loading && asList && sorted.length > 0 && (
        <List key="list" strongIos insetIos dividersIos className="ck-book-list">
          {sorted.map((c) => {
            const { meta, photos } = about(c);
            return (
              <ListItem key={c.id} link={`/cookbook/${c.id}/`} footer={meta}>
                <span slot="title">
                  <WithLastWord text={c.name}>{c.smart && <SmartMark smart />}</WithLastWord>
                </span>
                <span slot="media">
                  <CookbookThumb color={colorOf(c)} photo={photos[0]} />
                </span>
              </ListItem>
            );
          })}
        </List>
      )}
    </Page>
  );
}
