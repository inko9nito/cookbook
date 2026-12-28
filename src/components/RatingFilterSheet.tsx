import { Sheet, Toolbar, Link, List, ListItem } from 'framework7-react';
import { Check } from 'lucide-react';
import { NOT_RATED, RATINGS } from '../lib/ratings';
import Stars from './ui/Stars';
import { inlineIcon } from './ui/icons';

const ROWS = [...RATINGS, { stars: 0, name: NOT_RATED }];

type Props = {
  opened: boolean;
  /** the ratings shown (0 is not rated); none picked shows every recipe */
  picked: number[];
  /** how many recipes have each rating, among those the other filters show */
  counts: Map<number, number>;
  onPick: (picked: number[]) => void;
  onClosed: () => void;
};

/**
 * Recipes' Rating filter (issue #38): the rating sheet's rows, Not rated last, each with how many recipes it has. Several
 * can be ticked (Favorite and Really good), and the recipes behind change with every tap; Clear unticks them, and Done,
 * swiping down or a tap outside closes it.
 */
export default function RatingFilterSheet({ opened, picked, counts, onPick, onClosed }: Props) {
  const toggle = (n: number) => onPick(picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n]);
  return (
    <Sheet opened={opened} onSheetClosed={onClosed} swipeToClose backdrop closeByBackdropClick style={{ height: 'auto' }} className="ck-rate-sheet ck-rate-filter">
      <div className="ck-sheet-grabber" aria-hidden="true" />
      <Toolbar>
        <div className="left">
          <b>Rating</b>
        </div>
        <div className="right">
          {picked.length > 0 && <Link onClick={() => onPick([])}>Clear</Link>}
          <Link sheetClose>Done</Link>
        </div>
      </Toolbar>
      <div className="ck-rate-sheet-body">
        <List dividers className="ck-rate-list">
          {ROWS.map((r) => (
            <ListItem key={r.stars} link noChevron title={r.name} onClick={() => toggle(r.stars)}>
              <span slot="media">
                <Stars rating={r.stars} size={18} />
              </span>
              <span slot="after">
                <span className="ck-rate-count">{counts.get(r.stars) ?? 0}</span>
                <span className="ck-rate-check">{picked.includes(r.stars) && <Check {...inlineIcon} role="img" aria-label="Picked" />}</span>
              </span>
            </ListItem>
          ))}
        </List>
      </div>
    </Sheet>
  );
}
