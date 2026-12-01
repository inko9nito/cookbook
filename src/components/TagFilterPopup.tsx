import { useEffect, useState } from 'react';
import { Popup, Page, Navbar, NavLeft, NavTitle, NavRight, Link, Searchbar, List, ListItem, Block, BlockFooter, Segmented, Button } from 'framework7-react';
import { searchWords } from '../lib/search';
import { titleCase } from '../lib/recipe';

type Props = {
  opened: boolean;
  /** every tag in use, A–Z, with how many recipes have it */
  tags: { tag: string; count: number }[];
  picked: string[];
  mode: 'any' | 'all';
  onDone: (picked: string[], mode: 'any' | 'all') => void;
  onClosed: () => void;
};

/**
 * Issue #69: Recipes' Tags ▾, like GitHub's Filter by Label: a full-screen popup (it stacks like Add Recipes) with a
 * search field, Any tag / All tags, how many are ticked with Clear, and every tag with a check box and how many recipes
 * have it (the ticked ones first). Nothing changes until Done; Cancel, or swiping it away, leaves the filter as it was. With nothing ticked, no tag filter.
 */
export default function TagFilterPopup({ opened, tags, picked, mode, onDone, onClosed }: Props) {
  const [ticked, setTicked] = useState<string[]>(picked);
  const [match, setMatch] = useState(mode);
  const [query, setQuery] = useState('');
  // the tags ticked when it opened come first (a filter's tags are in sight, not below the fold); the order is set as it
  // opens, never on a tap, so a row doesn't move under the finger
  const [first, setFirst] = useState<string[]>(picked);
  // each time it opens, it starts from the filter as it is
  useEffect(() => {
    if (!opened) return;
    setTicked(picked);
    setMatch(mode);
    setFirst(picked);
  }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps

  const words = searchWords(query);
  const found = tags.filter(({ tag }) => words.every((w) => tag.toLowerCase().includes(w)));
  const shown = [...found.filter(({ tag }) => first.includes(tag)), ...found.filter(({ tag }) => !first.includes(tag))];
  const toggle = (tag: string, on: boolean) => setTicked((t) => (on ? [...t.filter((x) => x !== tag), tag] : t.filter((x) => x !== tag)));

  return (
    <Popup className="ck-link-popup ck-tags-popup" opened={opened} onPopupClosed={onClosed} push swipeToClose="to-bottom" swipeHandler=".navbar">
      <Page>
        <Navbar innerClassName="navbar-inner-centered-title">
          <NavLeft>
            <Link popupClose>Cancel</Link>
          </NavLeft>
          <NavTitle>Filter by Tag</NavTitle>
          <NavRight>
            <Link popupClose onClick={() => onDone(ticked, match)} className="ck-nav-primary">
              Done
            </Link>
          </NavRight>
        </Navbar>
        <div key="search" className="ck-link-search">
          <Searchbar
            customSearch
            backdrop={false}
            disableButton={false}
            placeholder="Search tags"
            onSearchbarSearch={(_sb, q) => setQuery(String(q ?? ''))}
            onSearchbarClear={() => setQuery('')}
          />
        </div>
        {/* several tags: recipes with any of them (the default) or with all of them */}
        <Block key="match" className="ck-tags-match">
          <Segmented strong>
            <Button active={match === 'any'} onClick={() => setMatch('any')}>
              Any tag
            </Button>
            <Button active={match === 'all'} onClick={() => setMatch('all')}>
              All tags
            </Button>
          </Segmented>
        </Block>
        {/* how many are selected, and Clear, above the list: quick to reach however long it is. Always there (Clear only
            hidden with none), so selecting the first tag doesn't push the list down */}
        <Block key="picked" className="ck-tags-picked">
          <span>{!ticked.length ? 'No tags selected' : ticked.length === 1 ? '1 tag selected' : `${ticked.length} tags selected`}</span>
          <Link onClick={() => setTicked([])} className={`ck-tags-clear-link${ticked.length ? '' : ' ck-hidden'}`} aria-hidden={!ticked.length}>
            Clear
          </Link>
        </Block>
        <List key="tags" strongIos insetIos dividersIos className="ck-tags-list">
          {shown.map(({ tag, count }) => (
            <ListItem
              key={tag}
              checkbox
              checked={ticked.includes(tag)}
              onChange={(e: { target: { checked: boolean } }) => toggle(tag, e.target.checked)}
              title={titleCase(tag)}
              after={String(count)}
            />
          ))}
        </List>
        {!shown.length && (
          <BlockFooter key="none" className="ck-not-found">
            {tags.length ? 'No tags found' : 'No tags yet. Add them in a recipe’s editor.'}
          </BlockFooter>
        )}
      </Page>
    </Popup>
  );
}
