import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Sheet } from 'framework7-react';
import { Ban, Star } from 'lucide-react';
import { NOT_RATED, RATINGS } from '../lib/ratings';
import { ChefSticker } from './ui/Chef';
import { afterPaint } from './ui/afterPaint';

/** How long the new rating shows before the sheet closes, so you see it land; five stars, and the chef's kiss, longer. */
const SHOWN_FOR = 600;
const KISS_SHOWN_FOR = 1000;
/** How long after the star before it each one pops, in ms. */
const NEXT_POP = 55;

type Props = {
  opened: boolean;
  /** 0 is unrated */
  rating: number;
  onRate: (rating: number) => void;
  onClosed: () => void;
};

/**
 * Issue #38: rating a recipe on a scale of five big stars, in a small bottom sheet. Slide along them or tap one: the
 * line above (over the finger, not under it) says what the rating means as it changes, and lifting the finger saves it
 * and closes the sheet, so there's no Done. Left of the first star is no rating (the user couldn't find how to clear
 * one when it was a tap on the star it had). The chef is a sticker on the sheet's top right edge, as on
 * the recipe's photo: beside the stars, the user kept wanting to tap him. He comes with the first star and changes his
 * face with them, blowing a kiss at five; with no rating there's no chef (the user found one confusing). The user picked this over a list of the ratings, and had the title, Done, a
 * Clear rating button and the grey bar behind the stars taken out: "too tall and too busy".
 *
 * The slide is our own (approved by the user; Framework7 has no rating): pointer events that only pick a number.
 */
export default function RateSheet({ opened, rating, onRate, onClosed }: Props) {
  // what the stars show: the finger's pick, before it's saved, else the recipe's rating
  const [picked, setPicked] = useState<number | null>(null);
  // how many stars were lit before the last change: only the ones after it pop
  const [lit, setLit] = useState(rating);
  // the chef pops in when a star is picked where there was none
  const [chefCame, setChefCame] = useState(false);
  const [wasOpened, setWasOpened] = useState(opened);
  if (wasOpened !== opened) {
    setWasOpened(opened);
    if (opened) {
      setPicked(null);
      setLit(rating);
      setChefCame(false);
    }
  }
  const shown = picked ?? rating;
  const show = (stars: number) => {
    if (stars === shown) return;
    setLit(Math.min(shown, stars));
    setPicked(stars);
    setChefCame(stars > 0 && stars < 5 && (chefCame || shown === 0));
  };

  const finger = useRef<number | null>(null);
  // set once the rating is given, until the sheet has closed: a tap's click comes after its finger is lifted
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  // the rating given, until it's saved. Saving redraws everything that shows the recipe, and held the stars up mid-pop
  // on the phone, so it waits for them; closing the sheet any sooner saves it there and then
  const unsaved = useRef<(() => void) | null>(null);
  const row = useRef<HTMLDivElement>(null);
  const saveNow = () => {
    const save = unsaved.current;
    unsaved.current = null;
    save?.();
  };
  useEffect(() => () => {
    if (closing.current) clearTimeout(closing.current);
    saveNow();
  }, []);
  const closed = () => {
    saveNow();
    if (closing.current) clearTimeout(closing.current);
    closing.current = null;
    finger.current = null;
    onClosed();
  };
  const rate = (stars: number) => {
    if (closing.current) return;
    show(stars);
    if (stars !== rating) {
      unsaved.current = () => onRate(stars);
      afterPaint(() => {
        const pops = row.current?.getAnimations({ subtree: true }) ?? [];
        void Promise.allSettled(pops.map((a) => a.finished)).then(saveNow);
      });
    }
    closing.current = setTimeout(() => {
      saveNow();
      onClosed();
    }, stars === 5 ? KISS_SHOWN_FOR : SHOWN_FOR);
  };

  const under = (e: PointerEvent<HTMLDivElement>) => {
    // no rating is narrower than a star, so by where each begins
    const starts = [...e.currentTarget.children].map((c) => c.getBoundingClientRect().left);
    return Math.max(0, starts.filter((x) => e.clientX >= x).length - 1);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (closing.current || finger.current !== null || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    finger.current = e.pointerId;
    show(under(e));
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (finger.current === e.pointerId) show(under(e));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (finger.current !== e.pointerId) return;
    finger.current = null;
    rate(under(e));
  };
  // iOS took the touch over (a call, its own gesture): nothing is rated
  const cancel = (e: PointerEvent<HTMLDivElement>) => {
    if (finger.current !== e.pointerId) return;
    finger.current = null;
    show(rating);
  };

  const now = RATINGS.find((r) => r.stars === shown);
  return (
    // only the line of words and the grabber swipe the sheet down, so a slide along the stars never drags it
    <Sheet opened={opened} onSheetClosed={closed} swipeToClose swipeHandler=".ck-star-top" backdrop closeByBackdropClick style={{ height: 'auto' }} className="ck-star-sheet">
      <div className="ck-star-top">
        <div className="ck-sheet-grabber" aria-hidden="true" />
        <p className="ck-star-words" aria-live="polite">
          <b>{now?.name ?? (picked === 0 ? NOT_RATED : 'How was it?')}</b>
          {now && <span>{now.means}</span>}
        </p>
      </div>
      <div className="ck-star-row" ref={row}>
        <div
          className={`ck-star-scale${shown === 5 ? ' ck-star-scale-five' : ''}`}
          role="group"
          aria-label="Rate this recipe"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={cancel}
        >
          <button type="button" className={`ck-star-none${picked === 0 ? ' ck-star-none-on' : ''}`} aria-label="No rating" aria-pressed={shown === 0} onClick={(e) => e.detail === 0 && rate(0)}>
            <Ban strokeWidth={2.2} aria-hidden="true" />
          </button>
          {[1, 2, 3, 4, 5].map((n) => {
            const on = n <= shown;
            const pop = on && n > lit;
            return (
              <button
                key={n}
                type="button"
                className={`${on ? 'on' : ''}${pop ? ' ck-star-pop' : ''}`}
                style={pop ? { animationDelay: `${(n - lit - 1) * NEXT_POP}ms` } : undefined}
                aria-label={`${n} ${n === 1 ? 'star' : 'stars'}, ${RATINGS[5 - n].name}`}
                aria-pressed={n === shown}
                // the finger's own taps are handled above; this is VoiceOver's and a keyboard's
                onClick={(e) => e.detail === 0 && rate(n)}
              >
                <Star strokeWidth={0} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>
      {/* made anew at five, so the kiss pops in */}
      {shown > 0 && <ChefSticker key={shown === 5 ? 'kiss' : 'chef'} rating={shown} className={`ck-star-chef${chefCame || (shown === 5 && lit < 5) ? ' ck-star-chef-pop' : ''}`} />}
    </Sheet>
  );
}
