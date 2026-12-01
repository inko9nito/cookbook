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
 * search field, Any tag / All tags, and every tag with a check box and how many recipes have it. Nothing changes until
 * Done; Cancel, or swiping it away, leaves the filter as it was. With nothing ticked, no tag filter.
 */
export default function TagFilterPopup({ opened, tags, picked, mode, onDone, onClosed }: Props) {
  const [ticked, setTicked] = useState<string[]>(picked);
  const [match, setMatch] = useState(mode);
  const [query, setQuery] = useState('');
  // each time it opens, it starts from the filter as it is
  useEffect(() => {
    if (!opened) return;
    setTicked(picked);
    setMatch(mode);
  }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps

  const words = searchWords(query);
  const shown = tags.filter(({ tag }) => words.every((w) => tag.toLowerCase().includes(w)));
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
        {ticked.length > 0 && (
          <List key="clear" strongIos insetIos className="ck-tags-clear">
            <ListItem link="#" noChevron title="Clear tags" onClick={() => setTicked([])} className="ck-clear-row" />
          </List>
        )}
      </Page>
    </Popup>
  );
}
