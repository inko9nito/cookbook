import { Sheet, Toolbar, Link, PageContent, Segmented, Button } from 'framework7-react';
import { NO_TYPE, type RecipeType } from '../lib/recipe';
import { NoTypeIcon, typeIcon } from './ui/typeIcons';

type Props = {
  opened: boolean;
  title: string;
  types: RecipeType[];
  /** the picked type's id, NO_TYPE, or null for none picked */
  picked: string | null;
  /** how many recipes each type has (by id; NO_TYPE for those without), shown under its name */
  counts?: Map<string, number>;
  /** a No type tile at the end (Recipes' filter) */
  noTypeTile?: boolean;
  /** the words at the top right that take the pick away ("Show all", "Remove"), shown while something is picked */
  clearLabel: string;
  onPick: (id: string | null) => void;
  /** issue #69, a smart cookbook's Type: recipes of the type picked, or of any other ("Is not"), chosen before a tile */
  not?: boolean;
  onNot?: (not: boolean) => void;
  onClosed: () => void;
};

/**
 * Issue #69: picking a recipe type, as tiles in a sheet (the user's direction, from their banking app's More sheet): a
 * Framework7 sheet that swipes down, its title at the top left and a way to take the pick away at the right, then a
 * grid of soft tiles, each type's icon over its name (and how many recipes, when counted). Tapping a tile picks it and
 * closes the sheet; the picked one is ringed in Tomato. Recipes' Type ▾ and the editor's Type row both open it.
 */
export default function TypeSheet({ opened, title, types, picked, counts, noTypeTile, clearLabel, onPick, not, onNot, onClosed }: Props) {
  const tiles = [
    ...types.map((t) => ({ id: t.id, name: t.name, Icon: typeIcon(t) })),
    ...(noTypeTile ? [{ id: NO_TYPE, name: 'No type', Icon: NoTypeIcon }] : []),
  ];
  return (
    <Sheet
      opened={opened}
      onSheetClosed={onClosed}
      swipeToClose
      backdrop
      closeByBackdropClick
      style={{ height: 'auto', maxHeight: '85vh' }}
      className="ck-type-sheet"
    >
      {/* a grabber says it swipes down to close, as iOS sheets do (Framework7's swipeToClose does the swipe) */}
      <div className="ck-sheet-grabber" aria-hidden="true" />
      <Toolbar>
        <div className="left">
          <b>{title}</b>
        </div>
        <div className="right">
          {picked && (
            <Link sheetClose onClick={() => onPick(null)}>
              {clearLabel}
            </Link>
          )}
        </div>
      </Toolbar>
      <PageContent>
        {onNot && (
          <div className="ck-type-not">
            <Segmented strong>
              <Button active={!not} onClick={() => onNot(false)}>
                Is
              </Button>
              <Button active={!!not} onClick={() => onNot(true)}>
                Is not
              </Button>
            </Segmented>
          </div>
        )}
        <div className="ck-type-tiles">
          {tiles.map(({ id, name, Icon }) => {
            const n = counts?.get(id);
            return (
              <Link
                key={id}
                noLinkClass
                sheetClose
                className={`ck-type-tile${picked === id ? ' ck-type-tile-on' : ''}`}
                onClick={() => onPick(id)}
                aria-pressed={picked === id}
              >
                <Icon size={24} strokeWidth={1.75} className="ck-icon" aria-hidden="true" />
                <span className="ck-type-tile-name">{name}</span>
                {counts && <span className="ck-type-tile-count">{n ? `${n} ${n === 1 ? 'recipe' : 'recipes'}` : 'None yet'}</span>}
              </Link>
            );
          })}
        </div>
      </PageContent>
    </Sheet>
  );
}
