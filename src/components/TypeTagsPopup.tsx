import { useEffect, useMemo, useState } from 'react';
import { Popup, Page, Navbar, NavLeft, NavTitle, NavRight, Link, Block, BlockTitle } from 'framework7-react';
import { useStore } from '../data/store';
import { typeOf, type Recipe } from '../lib/recipe';
import { typeIcon } from './ui/typeIcons';
import { inlineIcon } from './ui/icons';
import TagChips, { cleanTag } from './ui/TagChips';
import { say } from './ui/toast';

type Props = { recipe: Recipe | null; onClosed: () => void };

/**
 * Type and Tags (issue #189: changing them took opening the editor and scrolling down twice): one screen with both, from
 * a recipe's ⋯ or by holding its tile. A full-screen popup like Add to Cookbook (Cancel / Type and Tags / Done): the
 * types as chips with their icons, one picked (tap it again for none; the user's choice over the Type sheet's tiles), then
 * the tags as the editor's chips. Nothing changes until Done,
 * which saves the recipe and says so.
 */
export default function TypeTagsPopup({ recipe, onClosed }: Props) {
  const { recipes, settings, saveRecipe } = useStore();
  const [type, setType] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!recipe) return;
    setType(typeOf(recipe, settings.recipeTypes)?.id ?? null);
    setTags(recipe.tags);
    setRound((n) => n + 1);
  }, [recipe?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const allTags = useMemo(() => [...new Set(recipes.flatMap((r) => r.tags))], [recipes]);

  const done = () => {
    // the recipe as it is now (it may have changed since the popup opened), with a tag still being typed added
    const now = recipes.find((r) => r.id === recipe?.id);
    if (!now) return;
    const typing = cleanTag((document.querySelector('.ck-typetags-popup .ck-tag-add input') as HTMLInputElement | null)?.value ?? '');
    const kept = typing && !tags.includes(typing) ? [...tags, typing] : tags;
    const was = typeOf(now, settings.recipeTypes)?.id ?? null;
    if (type === was && JSON.stringify([...kept].sort()) === JSON.stringify([...now.tags].sort())) return;
    saveRecipe({ ...now, type: type ?? undefined, tags: kept });
    say(`Saved “${now.title}”`);
  };

  return (
    <Popup className="ck-link-popup ck-typetags-popup" opened={!!recipe} onPopupClosed={onClosed} push swipeToClose="to-bottom" swipeHandler=".navbar">
      <Page key={round}>
        <Navbar innerClassName="navbar-inner-centered-title">
          <NavLeft>
            <Link popupClose>Cancel</Link>
          </NavLeft>
          <NavTitle>Type and Tags</NavTitle>
          <NavRight>
            <Link popupClose onClick={done} className="ck-nav-primary">
              Done
            </Link>
          </NavRight>
        </Navbar>
        {/* only while it's open: not the chips on every page that has it */}
        {recipe && [
          <BlockTitle key="type-title" medium>
            Type
          </BlockTitle>,
          <Block key="types">
            <div className="ck-chips ck-type-chips" role="radiogroup" aria-label="Type">
              {settings.recipeTypes.map((t) => {
                const Icon = typeIcon(t);
                const on = type === t.id;
                return (
                  <Link
                    key={t.id}
                    noLinkClass
                    {...{ role: 'radio', 'aria-checked': on }}
                    className={`chip ck-chip ck-type-chip${on ? ' ck-chip-on' : ''}`}
                    onClick={() => setType(on ? null : t.id)}
                  >
                    <Icon {...inlineIcon} aria-hidden="true" />
                    <span className="chip-label">{t.name}</span>
                  </Link>
                );
              })}
            </div>
          </Block>,
          <BlockTitle key="tags-title" medium>
            Tags
          </BlockTitle>,
          <Block key="tags">
            <TagChips all={allTags} tags={tags} onChange={setTags} />
          </Block>,
        ]}
      </Page>
    </Popup>
  );
}
