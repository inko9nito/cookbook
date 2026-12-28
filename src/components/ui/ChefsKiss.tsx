/**
 * The chef's kiss (issue #38): the sticker a five-star recipe gets, on its tile, its page and the rating sheet. A chef's
 * hat winking and blowing a kiss, with a white die-cut edge so it stands out on any photo. Drawn for the app (the user
 * picked it, the one picture that isn't a Lucide icon); its size and place come from the className, its colours from
 * cookbook.css. Tilted in the drawing itself. The stars say the rating, so it's hidden from VoiceOver.
 */
const HAT = 'M27 86V56C10 54 10 30 28 31 32 12 60 10 67 27 87 23 92 52 73 56V86Q50 93 27 86Z';
const HEART = 'M0 6C-10-1-6-9 0-4 6-9 10-1 0 6Z';
const HEART_AT = 'translate(82 69) scale(1.35)';

export default function ChefsKiss({ className }: { className: string }) {
  return (
    <svg className={`ck-kiss ${className}`} viewBox="0 0 100 100" aria-hidden="true">
      <g transform="rotate(9 50 50)">
        {/* a hairline so the white edge shows on the page and the sheet too, then the edge, then the hat and its heart */}
        {['ck-kiss-rim', 'ck-kiss-edge'].map((c) => (
          <g key={c} className={c}>
            <path d={HAT} />
            <path d={HEART} transform={HEART_AT} />
          </g>
        ))}
        <path className="ck-kiss-hat" d={HAT} />
        <path className="ck-kiss-fold" d="M40 33q-3 7 1 13M61 32q4 7 0 13" />
        <path className="ck-kiss-band" d="M27 77q23 7 46 0" />
        <ellipse className="ck-kiss-cheek" cx="34" cy="64" rx="4.4" ry="2.8" />
        <ellipse className="ck-kiss-cheek" cx="67" cy="64" rx="4.4" ry="2.8" />
        {/* the wink, the kiss, and the open eye with its glint */}
        <path className="ck-kiss-line" d="M34 59q5-6 10 0M50 61q6 0 3.5 3.5q5 3-3 4.5" />
        <circle className="ck-kiss-eye" cx="61" cy="56" r="3.4" />
        <circle className="ck-kiss-glint" cx="62" cy="54.9" r="1" />
        <path className="ck-kiss-heart" d={HEART} transform={HEART_AT} />
      </g>
    </svg>
  );
}
