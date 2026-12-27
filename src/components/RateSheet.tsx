import { Sheet, Toolbar, Link, List, ListItem } from 'framework7-react';
import { Check } from 'lucide-react';
import Stars from './ui/Stars';
import ChefsKiss from './ui/ChefsKiss';
import { inlineIcon } from './ui/icons';

/** What each rating means, best first: whether the recipe is worth making again. */
const RATINGS = [
  { stars: 5, name: 'Chef’s kiss', means: 'Perfect as it is' },
  { stars: 4, name: 'Really good', means: 'I’d gladly make it again' },
  { stars: 3, name: 'Good', means: 'Worth another try, with changes' },
  { stars: 2, name: 'Just OK', means: 'I probably won’t make it again' },
  { stars: 1, name: 'Not for me', means: 'I won’t make it again' },
];

type Props = {
  opened: boolean;
  /** 0 is unrated */
  rating: number;
  onRate: (rating: number) => void;
  onClosed: () => void;
};

/**
 * Issue #38: rating a recipe, in a bottom sheet (the user's direction, over a menu) with what each rating means. Like
 * the type sheet: a grabber, a title, Clear while it's rated; tapping a row rates it and closes the sheet.
 */
export default function RateSheet({ opened, rating, onRate, onClosed }: Props) {
  return (
    <Sheet opened={opened} onSheetClosed={onClosed} swipeToClose backdrop closeByBackdropClick style={{ height: 'auto' }} className="ck-rate-sheet">
      <div className="ck-sheet-grabber" aria-hidden="true" />
      <Toolbar>
        <div className="left">
          <b>Rate this recipe</b>
        </div>
        <div className="right">
          {rating > 0 && (
            <Link sheetClose onClick={() => onRate(0)}>
              Clear
            </Link>
          )}
        </div>
      </Toolbar>
      {/* no PageContent: five rows need no scrolling (as UnitSheet) */}
      <div className="ck-rate-sheet-body">
        <List dividers className="ck-rate-list">
          {RATINGS.map((r) => (
            <ListItem key={r.stars} className={r.stars === 5 ? 'ck-rate-five' : ''} link noChevron sheetClose title={r.name} footer={r.means} onClick={() => r.stars !== rating && onRate(r.stars)}>
              <span slot="media">
                <Stars rating={r.stars} size={18} />
              </span>
              <span slot="after">
                {r.stars === 5 && <ChefsKiss className="ck-rate-kiss" />}
                <span className="ck-rate-check">{r.stars === rating && <Check {...inlineIcon} role="img" aria-label="Your rating" />}</span>
              </span>
            </ListItem>
          ))}
        </List>
      </div>
    </Sheet>
  );
}
