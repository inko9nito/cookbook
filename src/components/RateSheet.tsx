import { useState } from 'react';
import { Sheet, Toolbar, List, ListItem } from 'framework7-react';
import { Check } from 'lucide-react';
import { RATINGS } from '../lib/ratings';
import Stars from './ui/Stars';
import ChefsKiss from './ui/ChefsKiss';
import { inlineIcon } from './ui/icons';
import { afterPaint } from './ui/afterPaint';

/** How long the new pick shows before the sheet closes, so you see it land. */
const SHOWN_FOR = 280;

type Props = {
  opened: boolean;
  /** 0 is unrated */
  rating: number;
  onRate: (rating: number) => void;
  onClosed: () => void;
};

/**
 * Issue #38: rating a recipe, in a bottom sheet (the user's direction, over a menu) with what each rating means. Like
 * the type sheet: a grabber and a title; tapping a row highlights it at once,
 * rates the recipe and closes the sheet. Only the rating
 * given is tinted (with its ✓): Favorite always was, which read as picked.
 * On a rated recipe the last row is Clear rating (the user's direction: alone in the corner, Clear read as Done).
 */
export default function RateSheet({ opened, rating, onRate, onClosed }: Props) {
  // settled as the sheet opens, so the row doesn't come or go (and the sheet jump) while it closes on a new rating
  const [was, setWas] = useState({ opened, rated: rating > 0 });
  // the pick shows in the tap itself, before the recipe is saved and everything showing it is drawn again
  const [picked, setPicked] = useState<number | null>(null);
  if (was.opened !== opened) {
    setWas({ opened, rated: opened ? rating > 0 : was.rated });
    if (opened) setPicked(null);
  }
  const shown = picked ?? rating;
  const pick = (stars: number) => {
    if (picked !== null) return;
    setPicked(stars);
    if (stars !== rating) afterPaint(() => onRate(stars));
    setTimeout(onClosed, SHOWN_FOR);
  };
  return (
    <Sheet opened={opened} onSheetClosed={onClosed} swipeToClose backdrop closeByBackdropClick style={{ height: 'auto' }} className="ck-rate-sheet">
      <div className="ck-sheet-grabber" aria-hidden="true" />
      <Toolbar>
        <div className="left">
          <b>Rate this recipe</b>
        </div>
      </Toolbar>
      {/* no PageContent: six rows need no scrolling (as UnitSheet) */}
      <div className="ck-rate-sheet-body">
        <List dividers className="ck-rate-list">
          {RATINGS.map((r) => (
            <ListItem key={r.stars} className={r.stars === shown ? 'ck-rate-on' : ''} link noChevron title={r.name} footer={r.means} onClick={() => pick(r.stars)}>
              <span slot="media">
                <Stars rating={r.stars} size={18} />
              </span>
              <span slot="after">
                {r.stars === 5 && <ChefsKiss className="ck-rate-kiss" />}
                <span className="ck-rate-check">{r.stars === shown && <Check {...inlineIcon} role="img" aria-label="Your rating" />}</span>
              </span>
            </ListItem>
          ))}
          {was.rated && (
            <ListItem key="clear" className="ck-rate-clear" link noChevron title="Clear rating" onClick={() => pick(0)}>
              <span slot="media">
                <Stars rating={0} size={18} />
              </span>
            </ListItem>
          )}
        </List>
      </div>
    </Sheet>
  );
}
