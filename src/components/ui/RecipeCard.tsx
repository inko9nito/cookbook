import { memo, useEffect, useRef } from 'react';
import { Link } from 'framework7-react';
import { ChefHat, Link2, Play } from 'lucide-react';
import { coverPhoto, isBookmark, isVideoLink, type Recipe } from '../../lib/recipe';
import { photoStyle } from './photo';
import Stars from './Stars';
import { ChefSticker, LittleChef } from './Chef';

/**
 * Recipe card (Prepear's grid): white card, photo on top, title (two lines max), the total time when it's set, and
 * stars once rated, with their small chef (#38). No source (#14 feedback: not needed on a card; the recipe page shows it).
 * Shown two to a row on the Recipes screen. No shadow: the white card on the grey page is enough.
 */
type Props = {
  recipe: Recipe;
  /** shown in this cookbook: its page can take it out (issue #184) */
  cookbookId?: string;
  /** a long press (Framework7's taphold; the tap that follows doesn't open the recipe): a menu for it, #184 */
  onHold?: (recipe: Recipe) => void;
};

function RecipeCard({ recipe, cookbookId, onHold }: Props) {
  // Framework7's Link hands its ref { el }, not the element
  const el = useRef<{ el: HTMLElement | null } | null>(null);
  const hold = useRef(() => {});
  hold.current = () => onHold?.(recipe);
  const holdable = !!onHold;
  useEffect(() => {
    const card = el.current?.el;
    if (!card || !holdable) return;
    const held = () => hold.current();
    card.addEventListener('taphold', held);
    return () => card.removeEventListener('taphold', held);
  }, [holdable]);
  // issue #153: a recipe that's only a link so far has a small badge on its photo: a link, or play for a video
  const video = isVideoLink(recipe.sourceUrl);
  const badge = isBookmark(recipe) ? (video ? Play : Link2) : null;
  return (
    <Link href={`/recipe/${recipe.id}/${cookbookId ? `?cookbook=${cookbookId}` : ''}`} noLinkClass className={`ck-card${holdable ? ' ck-card-holdable' : ''}`} ref={el as never}>
      {coverPhoto(recipe) ? (
        <span className="ck-card-photo ck-photo" style={photoStyle(coverPhoto(recipe))} aria-hidden="true" />
      ) : (
        <span className="ck-card-photo ck-photo ck-photo-empty" aria-hidden="true">
          <ChefHat size={28} strokeWidth={1.5} />
        </span>
      )}
      {badge && (
        <span className="ck-card-badge" role="img" aria-label={video ? 'Link to a video' : 'Just a link'}>
          {(() => {
            const Icon = badge;
            return <Icon size={14} strokeWidth={2.5} aria-hidden="true" fill={video ? 'currentColor' : 'none'} />;
          })()}
        </span>
      )}
      {/* issue #38: five stars earn the chef's kiss, on the photo's corner */}
      {recipe.rating === 5 && <ChefSticker onTile rating={5} className="ck-card-kiss" />}
      <span className="ck-card-body">
        <span className="ck-card-title">{recipe.title}</span>
        {recipe.minutes > 0 && <span className="ck-card-meta">{formatMinutes(recipe.minutes)}</span>}
        {/* the other ratings' chef is a small one after the stars, so the kiss is the only sticker in the list */}
        {recipe.rating > 0 && (
          <span className="ck-card-rating">
            <Stars rating={recipe.rating} size={10} />
            {recipe.rating < 5 && <LittleChef rating={recipe.rating} />}
          </span>
        )}
      </span>
    </Link>
  );
}

/** Drawn again only when its recipe changes: saving one recipe redrew every tile, a few hundred (issue #38). */
export default memo(RecipeCard);

export const formatMinutes = (m: number) =>
  m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
