import { useState } from 'react';
import { Sheet, Toolbar, Link, List, ListItem } from 'framework7-react';
import { Check } from 'lucide-react';
import { NOT_RATED, RATINGS } from '../lib/ratings';
import Stars from './ui/Stars';
import { inlineIcon } from './ui/icons';
import { afterPaint } from './ui/afterPaint';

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
 * Recipes' Rating filter (issue #38): Any first (ticked while nothing is picked; tapping it
 * unticks the rest), then the rating sheet's rows, Not rated last, each with how many recipes it has. Several
 * can be ticked (Favorite and Really good), and the recipes behind change with every tap. Only
 * Done is in the bar (as a smart cookbook's filters: Clear beside it was one button too many); it,
 * swiping down or a tap outside closes it.
 */
export default function RatingFilterSheet({ opened, picked: filter, counts, onPick, onClosed }: Props) {
  // the ticks change in the tap itself, the recipes behind right after
  const [picked, setPicked] = useState(filter);
  const [wasOpened, setWasOpened] = useState(opened);
  if (wasOpened !== opened) {
    setWasOpened(opened);
    if (opened) setPicked(filter);
  }
  const choose = (next: number[]) => {
    setPicked(next);
    afterPaint(() => onPick(next));
  };
  const toggle = (n: number) => choose(picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n]);
  const after = (count: number, on: boolean) => (
    <span slot="after">
      <span className="ck-rate-count">{count}</span>
      <span className="ck-rate-check">{on && <Check {...inlineIcon} role="img" aria-label="Picked" />}</span>
    </span>
  );
  return (
    <Sheet opened={opened} onSheetClosed={onClosed} swipeToClose backdrop closeByBackdropClick style={{ height: 'auto' }} className="ck-rate-sheet ck-rate-filter">
      <div className="ck-sheet-grabber" aria-hidden="true" />
      <Toolbar>
        <div className="left">
          <b>Rating</b>
        </div>
        <div className="right">
          <Link sheetClose>Done</Link>
        </div>
      </Toolbar>
      <div className="ck-rate-sheet-body">
        <List dividers className="ck-rate-list">
          <ListItem link noChevron title="Any" onClick={() => choose([])}>
            {after([...counts.values()].reduce((sum, n) => sum + n, 0), !picked.length)}
          </ListItem>
          {ROWS.map((r) => (
            <ListItem key={r.stars} link noChevron title={r.name} onClick={() => toggle(r.stars)}>
              <span slot="media">
                <Stars rating={r.stars} size={18} />
              </span>
              {after(counts.get(r.stars) ?? 0, picked.includes(r.stars))}
            </ListItem>
          ))}
        </List>
      </div>
    </Sheet>
  );
}
