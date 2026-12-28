import { Star } from 'lucide-react';

/** A rating as five small stars, the ones given filled in dark; all five in Tomato (the chef's kiss, #38). `landing` pops
 *  them in one by one, for a rating just given. */
export default function Stars({ rating, size, landing }: { rating: number; size: number; landing?: boolean }) {
  return (
    <span className={`ck-stars${rating === 5 ? ' ck-stars-five' : ''}${landing ? ' ck-stars-landing' : ''}`} role="img" aria-label={`${rating} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} strokeWidth={0} className={n <= rating ? 'on' : ''} style={landing ? { animationDelay: `${100 + n * 70}ms` } : undefined} aria-hidden="true" />
      ))}
    </span>
  );
}
