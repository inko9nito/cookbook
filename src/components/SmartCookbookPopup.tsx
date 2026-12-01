import { useEffect, useState } from 'react';
import {
  Popup, Page, Navbar, NavLeft, NavTitle, NavRight, Link, List, ListItem, ListInput, ListButton, Block, BlockFooter, Segmented, Button,
  SwipeoutActions, SwipeoutButton,
} from 'framework7-react';
import { ChevronDown } from 'lucide-react';
import Menu, { type MenuItem } from './ui/Menu';
import TypeSheet from './TypeSheet';
import TagFilterPopup from './TagFilterPopup';
import { inlineIcon } from './ui/icons';
import { typeIcon } from './ui/typeIcons';
import { useStore } from '../data/store';
import { emptyCookbook, recipeCount, type Cookbook } from '../lib/cookbook';
import { newId, titleCase } from '../lib/recipe';
import { FIELDS, RULE_FIELDS, isComplete, newRule, smartRecipes, testLabel, typeOfRules, withField, type Rule, type Smart } from '../lib/smart';

type Props = {
  opened: boolean;
  /** the smart cookbook whose rules these are; none: a new one */
  cookbook?: Cookbook | null;
  onDone: (c: Cookbook) => void;
  onClosed: () => void;
};

/** which of a rule's menus or pickers is open */
type Picking = { ruleId: string; what: 'field' | 'test' | 'stars' | 'type' | 'tag' } | null;

/**
 * Issue #69: a smart cookbook's rules, like Apple Music's smart playlists: a full-screen popup (Cancel / Done; it stacks
 * like Add Recipes) with the name, Match all rules / any rule (once there are two), the rules as rows, + Add Rule, and
 * how many recipes match, live. Each rule reads as a sentence of buttons: what it looks at ▾, how ▾, and the value (a
 * type from the type sheet, a tag from the tag list, stars from a menu, or typed words or a number). Swipe a rule to
 * delete it. Done saves once there's a name and every rule is filled in. New Smart Cookbook and Edit Rules both open it.
 */
export default function SmartCookbookPopup({ opened, cookbook, onDone, onClosed }: Props) {
  const { recipes, settings } = useStore();
  const types = settings.recipeTypes;
  const [name, setName] = useState('');
  const [match, setMatch] = useState<Smart['match']>('all');
  const [rules, setRules] = useState<Rule[]>([]);
  const [picking, setPicking] = useState<Picking>(null);
  // each time it opens, it starts from the cookbook as it is (a new one: a Type rule to start from)
  useEffect(() => {
    if (!opened) return;
    setName(cookbook?.name ?? '');
    setMatch(cookbook?.smart?.match ?? 'all');
    setRules(cookbook?.smart?.rules ?? [newRule(newId(), 'type', types)]);
    setPicking(null);
  }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (id: string, patch: Partial<Rule>) => setRules((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const picked = picking ? rules.find((r) => r.id === picking.ruleId) : undefined;
  const ready = !!name.trim() && rules.length > 0 && rules.every(isComplete);
  const n = rules.length && rules.every(isComplete) ? smartRecipes({ match, rules }, recipes, types).length : 0;
  // every tag in use, A–Z, with how many recipes have it (the tag list's rows)
  const tagCounts = new Map<string, number>();
  for (const r of recipes) for (const t of r.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const tags = [...tagCounts].sort(([a], [b]) => a.localeCompare(b)).map(([tag, count]) => ({ tag, count }));

  const done = () => {
    if (!ready) return;
    const kept = rules.map((r) => ({ ...r, value: r.test === 'never' ? '' : r.value.trim() }));
    const smart: Smart = { match, rules: kept, ...(typeOfRules({ rules: kept }) ? { type: typeOfRules({ rules: kept }) } : {}) };
    onDone({ ...(cookbook ?? emptyCookbook(name, newId)), name: name.trim(), smart });
  };

  const valueOf = (r: Rule) => {
    const kind = FIELDS[r.field].value;
    if (r.test === 'never') return null;
    if (kind === 'type') {
      const t = types.find((x) => x.id === r.value);
      const Icon = t ? typeIcon(t) : null;
      return (
        <Link noLinkClass className="chip ck-chip ck-filter-button ck-rule-value" onClick={() => setPicking({ ruleId: r.id, what: 'type' })}>
          {Icon && <Icon {...inlineIcon} aria-hidden="true" />}
          <span className="chip-label">{t?.name ?? 'Pick a type'}</span>
          <ChevronDown {...inlineIcon} aria-hidden="true" />
        </Link>
      );
    }
    if (kind === 'tag')
      return (
        <Link noLinkClass className="chip ck-chip ck-filter-button ck-rule-value" onClick={() => setPicking({ ruleId: r.id, what: 'tag' })}>
          <span className="chip-label">{r.value ? titleCase(r.value) : 'Pick a tag'}</span>
          <ChevronDown {...inlineIcon} aria-hidden="true" />
        </Link>
      );
    if (kind === 'stars')
      return (
        <Link noLinkClass className="chip ck-chip ck-filter-button ck-rule-value" onClick={() => setPicking({ ruleId: r.id, what: 'stars' })}>
          <span className="chip-label">{`${r.value} ${r.value === '1' ? 'star' : 'stars'}`}</span>
          <ChevronDown {...inlineIcon} aria-hidden="true" />
        </Link>
      );
    const unit = FIELDS[r.field].unit;
    return (
      <span className="ck-rule-typed">
        <input
          className="ck-rule-input"
          type="text"
          inputMode={kind === 'number' ? 'numeric' : 'text'}
          enterKeyHint="done"
          value={r.value}
          placeholder={kind === 'number' ? '0' : 'Words'}
          aria-label={FIELDS[r.field].label}
          size={kind === 'number' ? 3 : 10}
          onChange={(e) => change(r.id, { value: kind === 'number' ? e.target.value.replace(/\D/g, '').slice(0, 5) : e.target.value.slice(0, 120) })}
        />
        {unit && <span className="ck-rule-unit">{r.value === '1' ? unit[0] : unit[1]}</span>}
      </span>
    );
  };

  const menu: MenuItem[] =
    !picked || !picking
      ? []
      : picking.what === 'field'
        ? RULE_FIELDS.map((f) => ({ label: FIELDS[f].label, checked: picked.field === f, onClick: () => change(picked.id, withField(picked, f, types)) }))
        : picking.what === 'test'
          ? FIELDS[picked.field].tests.map((t) => ({ label: testLabel(picked.field, t), checked: picked.test === t, onClick: () => change(picked.id, { test: t }) }))
          : picking.what === 'stars'
            ? ['1', '2', '3', '4', '5'].map((s) => ({ label: `${s} ${s === '1' ? 'star' : 'stars'}`, checked: picked.value === s, onClick: () => change(picked.id, { value: s }) }))
            : [];

  return (
    <Popup className="ck-link-popup ck-smart-popup" opened={opened} onPopupClosed={onClosed} push swipeToClose="to-bottom" swipeHandler=".navbar">
      <Page>
        <Navbar innerClassName="navbar-inner-centered-title">
          <NavLeft>
            <Link popupClose>Cancel</Link>
          </NavLeft>
          <NavTitle>{cookbook ? 'Edit Rules' : 'New Smart Cookbook'}</NavTitle>
          <NavRight>
            <Link popupClose={ready} onClick={done} className={`ck-nav-primary${ready ? '' : ' disabled'}`}>
              Done
            </Link>
          </NavRight>
        </Navbar>
        <List key="name" strongIos insetIos className="ck-smart-name">
          <ListInput type="text" placeholder="Name, like “Quick dinners”" value={name} maxlength={120} clearButton onInput={(e: { target: { value: string } }) => setName(e.target.value)} />
        </List>
        {/* all of the rules (the default) or any of them; it only matters once there are two */}
        {rules.length > 1 && (
          <Block key="match" className="ck-tags-match ck-smart-match">
            <Segmented strong>
              <Button active={match === 'all'} onClick={() => setMatch('all')}>
                All rules
              </Button>
              <Button active={match === 'any'} onClick={() => setMatch('any')}>
                Any rule
              </Button>
            </Segmented>
          </Block>
        )}
        <List key="rules" strongIos insetIos dividersIos className="ck-rules-list">
          {rules.map((r) => (
            <ListItem key={r.id} swipeout onSwipeoutDeleted={() => setRules((rs) => rs.filter((x) => x.id !== r.id))}>
              <div slot="inner" className="ck-rule">
                <Link noLinkClass className="chip ck-chip ck-filter-button" onClick={() => setPicking({ ruleId: r.id, what: 'field' })}>
                  <span className="chip-label">{FIELDS[r.field].label}</span>
                  <ChevronDown {...inlineIcon} aria-hidden="true" />
                </Link>
                {FIELDS[r.field].tests.length > 1 ? (
                  <Link noLinkClass className="chip ck-chip ck-filter-button ck-rule-test" onClick={() => setPicking({ ruleId: r.id, what: 'test' })}>
                    <span className="chip-label">{testLabel(r.field, r.test)}</span>
                    <ChevronDown {...inlineIcon} aria-hidden="true" />
                  </Link>
                ) : (
                  <span className="ck-rule-word">{testLabel(r.field, r.test)}</span>
                )}
                {valueOf(r)}
              </div>
              <SwipeoutActions right>
                <SwipeoutButton delete>Delete</SwipeoutButton>
              </SwipeoutActions>
            </ListItem>
          ))}
        </List>
        <List key="add" strongIos insetIos className="ck-rules-add">
          <ListButton onClick={() => setRules((rs) => [...rs, newRule(newId(), 'tag', types)])}>Add Rule</ListButton>
        </List>
        <BlockFooter key="count" className="ck-smart-count">
          {!rules.length
            ? 'Add a rule to say which recipes go in it.'
            : !rules.every(isComplete)
              ? 'Fill in every rule.'
              : n
                ? `${recipeCount(n)} ${n === 1 ? 'matches' : 'match'}. It fills itself as recipes change.`
                : 'No recipes match yet. It fills itself as recipes change.'}
        </BlockFooter>

        <Menu key="rule-menu" opened={menu.length > 0} onClosed={() => setPicking((p) => (p && (p.what === 'type' || p.what === 'tag') ? p : null))} groups={[menu]} />
        <TypeSheet
          key="type-sheet"
          opened={picking?.what === 'type'}
          title="Type"
          types={types}
          picked={picked?.field === 'type' ? picked.value || null : null}
          onPick={(id) => picked && id && change(picked.id, { value: id })}
          onClosed={() => setPicking(null)}
        />
        <TagFilterPopup
          key="tag-pick"
          opened={picking?.what === 'tag'}
          tags={tags}
          picked={picked?.field === 'tag' && picked.value ? [picked.value] : []}
          mode="any"
          onPick={(tag) => {
            if (picked) change(picked.id, { value: tag });
            setPicking(null);
          }}
          onDone={() => undefined}
          onClosed={() => setPicking(null)}
        />
      </Page>
    </Popup>
  );
}
