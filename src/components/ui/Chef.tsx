import type { ReactNode } from 'react';

/**
 * The ratings' chef (issue #38): a chef's hat with a face, one expression per rating, blowing a kiss at five. Drawn for
 * the app (the user picked it, the one picture that isn't a Lucide icon), in two sizes that are one character: the big
 * sticker, and a small one redrawn from it with fewer, thicker lines, so its face still reads beside 10px stars. Both
 * lean the same 9°, in the drawing itself; colours come from cookbook.css. The stars say the rating, so the chef is
 * hidden from VoiceOver.
 */
const HAT = 'M27 86V56C10 54 10 30 28 31 32 12 60 10 67 27 87 23 92 52 73 56V86Q50 93 27 86Z';
// the thicker line makes the small hat's straight part look wider, so it's drawn a little slimmer
const SMALL_HAT = 'M28 87V56.5C10 54.5 10 30 28 31 32 12 60 10 67 27 87 23 92 52.5 72 56.5V87Q50 93.5 28 87Z';
const HEART = 'M0 6C-10-1-6-9 0-4 6-9 10-1 0 6Z';
const HEART_AT = 'translate(82 69) scale(1.35)';
const TILT = 'rotate(9 50 50)';

/** The expression, by rating (0 is unrated); the same face at both sizes, but for the eyes and the kiss's room. */
function Face({ rating, small }: { rating: number; small?: boolean }) {
  const eye = (x: number) => (
    <>
      <circle className="ck-chef-eye" cx={x} cy="57" r={small ? 4.1 : 3.4} />
      {!small && <circle className="ck-chef-glint" cx={x + 1} cy="55.9" r="1" />}
    </>
  );
  const line = (d: string) => <path className="ck-chef-line" d={d} />;
  const faces: ReactNode[] = [
    <>{eye(39)}{eye(61)}{line('M45 67h10')}</>,
    line('M35 53l7 3.5-7 3.5M65 53l-7 3.5 7 3.5M43 70.5q7-7 14 0'),
    line('M34.5 57h8.5M57 57h8.5M44 67.5h12'),
    <>{eye(39)}{eye(61)}{line('M42 65q8 7.5 16 0')}</>,
    <>{line('M34 59q5-7 10 0M56 59q5-7 10 0')}<path className="ck-chef-line ck-chef-laugh" d="M41.5 64.5h17q-1 8.5-8.5 8.5t-8.5-8.5z" /></>,
    small ? <>{line('M34 59q5-7 10 0M46.5 64q6 0 3.5 4q5 3.2-3 5')}{eye(63)}</> : <>{line('M34 59q5-6 10 0M50 61q6 0 3.5 3.5q5 3-3 4.5')}{eye(61)}</>,
  ];
  return faces[rating];
}

/**
 * The big sticker, with a thick white die-cut edge and a shadow; its size and place come from the className. On a tile
 * the shadow is drawn, three wider see-through copies of the edge: a CSS filter would be a drawing layer on every one.
 */
export function ChefSticker({ rating, className, onTile }: { rating: number; className: string; onTile?: boolean }) {
  const kiss = rating === 5;
  return (
    <svg className={`ck-chef ${kiss ? 'ck-chef-kiss ' : ''}${className}`} viewBox="0 0 100 100" aria-hidden="true">
      {/* under the edge, a hairline so it shows on the page and the sheets too */}
      {[...(onTile ? ['ck-chef-shade3', 'ck-chef-shade2', 'ck-chef-shade1'] : []), 'ck-chef-rim', 'ck-chef-edge'].map((c) => (
        <g key={c} className={c} transform={c.startsWith('ck-chef-shade') ? 'translate(0 3)' : undefined}>
          <g transform={TILT}>
            <path d={HAT} />
            {kiss && <path d={HEART} transform={HEART_AT} />}
          </g>
        </g>
      ))}
      <g transform={TILT}>
        <path className="ck-chef-hat" d={HAT} />
        <path className="ck-chef-fold" d="M40 33q-3 7 1 13M61 32q4 7 0 13" />
        <path className="ck-chef-band" d="M27 77q23 7 46 0" />
        {kiss && (
          <>
            <ellipse className="ck-chef-cheek" cx="34" cy="64" rx="4.4" ry="2.8" />
            <ellipse className="ck-chef-cheek" cx="67" cy="64" rx="4.4" ry="2.8" />
          </>
        )}
        <Face rating={rating} />
        {kiss && <path className="ck-chef-heart" d={HEART} transform={HEART_AT} />}
      </g>
    </svg>
  );
}

/** The small one, in a soft grey line: right after the stars or the words, always on their right. */
export function LittleChef({ rating }: { rating: number }) {
  const kiss = rating === 5;
  return (
    <svg className={`ck-chef ck-chef-small${kiss ? ' ck-chef-kiss' : ''}`} viewBox="4 6 92 92" aria-hidden="true">
      <g transform={TILT}>
        <path className="ck-chef-hat" d={SMALL_HAT} />
        <path className="ck-chef-band" d="M30.5 80q19.5 6 39 0" />
        <Face rating={rating} small />
        {kiss && <path className="ck-chef-heart" d={HEART} transform="translate(79 72) scale(1.9)" />}
      </g>
    </svg>
  );
}
