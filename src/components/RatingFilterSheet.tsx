import { useState, type ReactNode } from 'react';
import { Sheet, Toolbar, Link } from 'framework7-react';
import { NOT_RATED, RATINGS } from '../lib/ratings';
import Stars from './ui/Stars';
import { LittleChef } from './ui/Chef';
import { afterPaint } from './ui/afterPaint';
import { tileCount } from './TypeSheet';

const TILES = [...RATINGS, { stars: 0, name: NOT_RATED }];

type Props = {
  opened: boolean;
  /** the ratings shown (0 is not rated); none picked shows every recipe */
  picked: number[];
  /** how many recipes have each rating (0 is not rated), among those the other filters show */
  counts: Map<number, number>;
  onPick: (picked: number[]) => void;
  onClosed: () => void;
};

/**
 * Recipes' Rating filter (issue #38): tiles like the Type filter's beside it (the user's pick, over a list whose lines
 * and ticks were too busy): Any rating across the top (on while nothing is picked; tapping it unpicks the rest), then a
 * tile per rating, its chef, name, stars and how many recipes have it (as on the type tiles, the user asked), Not rated
 * last. The picked ones are ringed in Tomato. Several can be
 * picked (Favorite and Really good), and the recipes behind change with every tap, so it stays open until Done, a swipe
 * down or a tap outside.
 */
export default function RatingFilterSheet({ opened, picked: filter, counts, onPick, onClosed }: Props) {
  // the rings change in the tap itself, the recipes behind right after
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
  const tile = (key: string, on: boolean, name: string, onClick: () => void, picture?: { above: ReactNode; below: ReactNode; count: string }) => (
    <Link
      key={key}
      noLinkClass
      className={`ck-type-tile${picture ? '' : ' ck-rating-any'}${on ? ' ck-type-tile-on' : ''}`}
      onClick={onClick}
      aria-label={picture ? `${name}, ${picture.count}` : name}
      aria-pressed={on}
    >
      {picture?.above}
      <span className="ck-type-tile-name">{name}</span>
      {picture?.below}
      {picture && <span className="ck-type-tile-count">{picture.count}</span>}
    </Link>
  );
  return (
    <Sheet opened={opened} onSheetClosed={onClosed} swipeToClose backdrop closeByBackdropClick style={{ height: 'auto' }} className="ck-rating-sheet">
      <div className="ck-sheet-grabber" aria-hidden="true" />
      <Toolbar>
        <div className="left">
          <b>Rating</b>
        </div>
        <div className="right">
          <Link sheetClose>Done</Link>
        </div>
      </Toolbar>
      <div className="ck-type-tiles ck-rating-tiles">
        {tile('any', !picked.length, 'Any rating', () => choose([]))}
        {TILES.map((r) =>
          tile(String(r.stars), picked.includes(r.stars), r.name, () => toggle(r.stars), {
            above: r.stars > 0 && <LittleChef rating={r.stars} />,
            below: <Stars rating={r.stars} size={10} />,
            count: tileCount(counts.get(r.stars)),
          }),
        )}
      </div>
    </Sheet>
  );
}
