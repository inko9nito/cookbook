import { Star } from 'lucide-react';

/** A rating as five small stars, the ones given filled in dark; all five in Tomato (the chef's kiss, #38). */
export default function Stars({ rating, size }: { rating: number; size: number }) {
  return (
    <span className={`ck-stars${rating === 5 ? ' ck-stars-five' : ''}`} role="img" aria-label={`${rating} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} strokeWidth={0} className={n <= rating ? 'on' : ''} aria-hidden="true" />
      ))}
    </span>
  );
}
