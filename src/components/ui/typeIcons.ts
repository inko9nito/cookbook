import {
  CakeSlice, CircleSlash, Croissant, CupSoda, Droplets, Drumstick, Fish, Leaf, Popcorn, Salad, Soup,
  UtensilsCrossed, Wheat, type LucideIcon,
} from 'lucide-react';
import type { RecipeType } from '../../lib/recipe';

/** Issue #69: each starting type's icon on its tile (Lucide), by the type's id; a type the user added gets the plate. */
const ICONS: Record<string, LucideIcon> = {
  meat: Drumstick,
  seafood: Fish,
  vegetarian: Leaf,
  soup: Soup,
  salad: Salad,
  // issue #180: grains for sides (rice, potatoes, pasta): a carrot read as vegetables only
  sides: Wheat,
  snacks: Popcorn,
  sauces: Droplets,
  bread: Croissant,
  dessert: CakeSlice,
  drinks: CupSoda,
};

export const typeIcon = (t: Pick<RecipeType, 'id'>): LucideIcon => ICONS[t.id] ?? UtensilsCrossed;

/** The No type tile's icon. */
export const NoTypeIcon = CircleSlash;
