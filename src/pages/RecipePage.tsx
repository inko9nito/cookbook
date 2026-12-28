import { useEffect, useRef, useState } from 'react';
import {
  Page, Navbar, NavRight, Link, Block, List, ListItem, Button, Toolbar,
  f7,
} from 'framework7-react';
import {
  BookOpen, CalendarDays, CookingPot, Ellipsis, Plus, ChevronDown, ChevronRight, ExternalLink,
  Pencil, Tags, BookPlus, BookMinus, CalendarPlus, ShoppingCart, Share, Copy, Merge, Trash2, PenLine, RefreshCw, Play,
} from 'lucide-react';
import Menu from '../components/ui/Menu';
import Stars from '../components/ui/Stars';
import { ChefSticker } from '../components/ui/Chef';
import RateSheet from '../components/RateSheet';
import { ratingName } from '../lib/ratings';
import ScaleSheet from '../components/ScaleSheet';
import RecipePhotos from '../components/RecipePhotos';
import AddToCookbookPopup from '../components/AddToCookbookPopup';
import TypeTagsPopup from '../components/TypeTagsPopup';
import RecipePickerPopup from '../components/RecipePickerPopup';
import { MergePopup, WHY, details, useMergeRecipes } from '../components/MergeRecipes';
import { sameRecipe } from '../lib/duplicates';
import { AddRecipePopup } from '../components/AddGroceriesPopup';
import { useAccount, useCookbooks, usePlanner, useStore } from '../data/store';
import { showInPlanner } from '../data/plannerNav';
import { busyDays, mealName, MEALS, mediumDate, plan, today, upcomingDaysOf, type Day, type Meal } from '../lib/planner';
import { pickDay } from '../components/ui/pickDay';
import { colorOf, cookbookRecipeIds, placesOfRecipe, withoutRecipe, type Cookbook } from '../lib/cookbook';
import { titleCase, linkedRecipe, newId, usedIn, isBookmark, isVideoLink, typeOf, type Ingredient, type Recipe } from '../lib/recipe';
import { friendly } from '../lib/ingredients';
import { footerText, type UnitPicks } from '../components/ui/ingredientLine';
import { ConvertibleAmount, toggleTarget, withPick, type ConvertTarget } from '../components/UnitChoices';
import UnitSheet from '../components/UnitSheet';
import { formatMinutes } from '../components/ui/RecipeCard';
import { navIcon, inlineIcon } from '../components/ui/icons';
import { hideTabbar } from '../components/ui/tabbar';
import { typeIcon } from '../components/ui/typeIcons';
import { useCook } from '../data/cook';
import { say, tell } from '../components/ui/toast';

/** Splits the ingredient list at group rows: [{ label, items }]. Rows before the first group get no label. */
function groupIngredients(list: Ingredient[]) {
  const groups: { id: string; label?: string; items: Ingredient[] }[] = [];
  for (const i of list) {
    if (i.kind === 'header') groups.push({ id: i.id, label: i.name, items: [] });
    else {
      if (!groups.length) groups.push({ id: 'ungrouped', items: [] });
      groups[groups.length - 1].items.push(i);
    }
  }
  return groups.filter((g) => g.items.length || g.label);
}


/** Issue #11: an ingredient made from another recipe ("tahini sauce") opens that recipe, pushed like any page. */
function IngredientName({ ing, linked }: { ing: Ingredient; linked?: { id: string; title: string } }) {
  if (!linked) return <>{ing.name}</>;
  return (
    <Link href={`/recipe/${linked.id}/`} className="ck-ing-linked" aria-label={`${ing.name}, open the ${linked.title} recipe`}>
      {ing.name}
      <ChevronRight {...inlineIcon} aria-hidden="true" />
    </Link>
  );
}

/**
 * A section with nothing in it yet (issue #82: a recipe without directions showed a bare heading over a gap): a soft
 * card saying so, with a button that opens the editor at that section.
 */
function EmptySection({ text, action, onAdd }: { text: string; action: string; onAdd: () => void }) {
  return (
    <div className="ck-sec-empty">
      <p>{text}</p>
      <Button round small className="ck-soft" onClick={onAdd}>
        <Plus {...inlineIcon} aria-hidden="true" />
        {action}
      </Button>
    </div>
  );
}

/** The delete question; a recipe used as an ingredient elsewhere (issue #11) says where, and that those lines stay. */
const deleteText = (title: string, users: string[]) =>
  users.length
    ? `Delete “${title}”? It’s an ingredient in ${users.map((t) => `“${t}”`).join(', ')}. That line stays, without the link.`
    : `Delete “${title}”?`;

type Router = {
  back: (url?: string, options?: { force?: boolean }) => void;
  navigate: (url: string, options?: { props?: Record<string, unknown>; reloadCurrent?: boolean; animate?: boolean }) => void;
  history: string[];
  view: { el: HTMLElement };
};
type Props = { f7route?: { params: Record<string, string>; query?: Record<string, string> }; f7router?: Router };

/** The source's web address as a short name ("seriouseats.com"), for a source with an address and no name. */
const siteOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/**
 * Recipe page (Airbnb listing layout, solid top bar like Prepear), reading like a plain recipe: photo, title, info, ingredients,
 * directions, notes, then where it belongs (labels, cookbooks; meal plans with #26) and its source (issue #41). App controls stay out of the content: back and ••• (edit, cookbook, plan, groceries,
 * share, duplicate, delete) on top; the servings button next to Ingredients opens Adjust amounts; the footer holds Start cooking.
 * The tab bar is hidden here.
 */
export default function RecipePage({ f7route, f7router }: Props) {
  const { recipes, saveRecipe, deleteRecipe, settings, changeSettings } = useStore();
  const { cookbooks, saveCookbook } = useCookbooks();
  const { planned, savePlanned } = usePlanner();
  const recipe = recipes.find((r) => r.id === f7route?.params.id);
  const cook = useCook();
  // issue #67: opened from the Planner, it starts at the servings it was planned with (?servings=6)
  const [ownFactor, setOwnFactor] = useState(() => {
    const planned = Number(f7route?.query?.servings);
    return recipe && planned > 0 ? planned / recipe.servings : 1;
  });
  const [scaleOpen, setScaleOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  // issue #38: while the rating sheet is open the page keeps the rating it had; once it closes, a new one lands: its
  // stars pop in one by one, then the chef on the photo
  const [ratedBefore, setRatedBefore] = useState<number | null>(null);
  const given = useRef<number | null>(null);
  const [landing, setLanding] = useState(false);
  useEffect(() => {
    if (!landing) return;
    const done = setTimeout(() => setLanding(false), 1500); // so it never plays again when the page is shown again
    return () => clearTimeout(done);
  }, [landing]);
  // called as the sheet starts to close, and again once it has
  const closeRate = () => {
    setRateOpen(false);
    setRatedBefore(null);
    if (given.current) setLanding(true);
    given.current = null;
  };
  const [mealFor, setMealFor] = useState<Day | null>(null);
  const [addingToCookbook, setAddingToCookbook] = useState(false);
  const [editingTags, setEditingTags] = useState(false);
  // issue #58: Merge With…: picking the other recipe, then the two to merge
  const [pickingMerge, setPickingMerge] = useState(false);
  // its list only while it's open or closing (not every recipe on every recipe page)
  const [mergeListed, setMergeListed] = useState(false);
  const [mergeWith, setMergeWith] = useState<string | null>(null);
  const [mergePair, setMergePair] = useState<Recipe[] | null>(null);
  const mergeRecipes = useMergeRecipes();
  const [addingToList, setAddingToList] = useState(false);
  const [fillOpen, setFillOpen] = useState(false);
  const { admin } = useAccount();
  // issue #6: the tapped amount (its popover is open), and units picked for some ingredients until the recipe is
  // closed; cook mode shows and changes the same picks
  const [converting, setConverting] = useState<ConvertTarget | null>(null);
  const [ownPicks, setOwnPicks] = useState<UnitPicks>({});
  // issue #85: while the recipe is open in cook mode (on screen or tucked away), the page shows and changes cook mode's
  // amounts, so both read the same
  const cooked = recipe ? cook.amountsOf(recipe.id) : undefined;
  // other recipes open in cook mode, while this one isn't
  const othersCooking = cooked ? 0 : (cook.session?.open.filter((id) => recipes.some((r) => r.id === id)).length ?? 0);
  const factor = cooked?.factor ?? ownFactor;
  const picks = cooked?.picks ?? ownPicks;
  const setFactor = (f: number) => (cooked && recipe ? cook.setFactor(recipe.id, f) : setOwnFactor(f));
  const pickUnit = (id: string, unit: string | null) => (cooked && recipe ? cook.setPick(recipe.id, id, unit) : setOwnPicks((p) => withPick(p, id, unit)));

  if (!recipe) {
    return (
      <Page>
        <Navbar title="Recipe" backLink />
        <Block>This recipe was deleted.</Block>
      </Page>
    );
  }

  const soon = (what: string) => tell(`${what} comes in a later phase`, 1500);
  const places = placesOfRecipe(cookbooks, recipe.id);
  // issue #184: opened from a cookbook it's in (?cookbook=<id>), its ⋯ can take it out of that cookbook. A smart cookbook
  // fills itself, so not from one of those.
  const fromBook = cookbooks.find((c) => c.id === f7route?.query?.cookbook && !c.smart && cookbookRecipeIds(c).includes(recipe.id));
  const removeFromBook = (c: Cookbook) => {
    saveCookbook(withoutRecipe(c, recipe.id));
    say(`Removed from “${c.name}”`, { undo: () => saveCookbook(c) });
  };
  // issue #62: the days it's planned for, from today on
  const planDays = upcomingDaysOf(planned, recipe.id, today());
  // Add to Planner: a day, then which meal (Framework7 action sheets). The servings shown now go with it (issue #67), so
  // it opens at them from the Planner.
  const addToPlanner = () =>
    pickDay({
      title: 'Plan for which day?',
      busy: busyDays(planned.filter((p) => p.recipeId === recipe.id)),
      // then which meal (a choice menu, opened in the middle of the screen: the calendar sheet it came from is gone)
      onPick: (day) => setMealFor(day),
    });
  const addPlanned = (day: Day, meal?: Meal) => {
    const servings = scaled ? Math.round(recipe.servings * factor * 100) / 100 : undefined;
    savePlanned(plan(recipe.id, day, newId, { meal, servings }));
    const what = [mediumDate(day), meal && mealName(meal), servings && `${friendly(servings)} servings`].filter(Boolean).join(' · ');
    say(`Added to ${what}`);
  };
  // a Planned chip opens the Planner on that day: back to the Planner in the Plan tab, or over to it
  const showDay = (day: Day) => {
    showInPlanner(day);
    if (f7router?.view.el.id === 'view-plan') f7router.back(f7router.history[0], { force: true });
    else f7.tab.show('#view-plan');
  };
  // a label (or its type, #69) opens Recipes showing just that: back to the list in the Recipes tab, or over to it
  const showRecipes = (filter: { filterTags: string[]; filterType: string | null }) => {
    changeSettings({ ...filter, filterRatings: [] });
    if (f7router?.view.el.id === 'view-recipes') f7router.back(f7router.history[0], { force: true });
    else f7.tab.show('#view-recipes');
  };
  const showLabel = (tag: string) => showRecipes({ filterTags: [tag], filterType: null });
  const recipeType = typeOf(recipe, settings.recipeTypes);
  // Merge With…: the recipes that look like this one first, then the rest A–Z
  const mergeChoices = (() => {
    if (!mergeListed) return [];
    const others = recipes.filter((r) => r.id !== recipe.id).sort((a, b) => a.title.localeCompare(b.title));
    const alike = others.filter((r) => sameRecipe(recipe, r));
    return [...alike, ...others.filter((r) => !alike.includes(r))];
  })();
  const scaled = Math.abs(factor - 1) > 0.001;
  const servingsLabel = `${friendly(recipe.servings * factor)} servings`;
  let stepNo = 0;
  const stepCount = recipe.steps.filter((s) => s.kind !== 'header').length;
  // issue #153: a recipe that's only a link so far (a bookmark): no empty Ingredients and Directions, but "Just a link
  // for now" with Fill it in, and the footer opens the page (cook mode for a bookmark is a later step of #153)
  const bookmark = isBookmark(recipe);
  const video = isVideoLink(recipe.sourceUrl);
  const rating = ratedBefore ?? recipe.rating;

  return (
    <Page name="recipe" className="ck-recipe-page" hideNavbarOnScroll onPageBeforeIn={hideTabbar}>
      {/* App controls stay out of the content: back and ••• float over the photo with no bar behind them (issue #7; they
          slide away while scrolling down and come back on scroll up, like Prepear), Start cooking in the footer. Issue
          #87: Framework7's transparent navbar, so the bar fades in once the page scrolls and the recipe doesn't run
          under the clock and the buttons. No title in it: the recipe's name is on the page (never in both, as iOS). */}
      <Navbar backLink transparent className="ck-float-bar">
        <NavRight>
          <Link iconOnly onClick={() => setMoreOpen(true)} aria-label="More actions">
            <Ellipsis {...navIcon} />
          </Link>
        </NavRight>
      </Navbar>

      <Toolbar bottom className="ck-cta">
        {/* issue #85: while other recipes are cooking, a dark round cooking-pot button (how many are cooking) goes back to cook
            mode beside "Add to cooking", which adds this one as a tab (the floating Cooking pill hides on recipe pages) */}
        {othersCooking > 0 && (
          <Link className="ck-cta-back" onClick={() => cook.expand()} aria-label={`Back to cook mode, ${othersCooking} ${othersCooking === 1 ? 'recipe' : 'recipes'} cooking`}>
            <CookingPot {...navIcon} />
            <span>{othersCooking}</span>
          </Link>
        )}
        {/* Start cooking opens cook mode on this recipe; once it's there, this brings cook mode back. A bookmark's opens
            its page or video instead (issue #153) */}
        {bookmark && !cooked ? (
          <Button fill large external href={recipe.sourceUrl} target="_blank" className="ck-cta-button">
            {video ? <Play {...navIcon} /> : <ExternalLink {...navIcon} />}
            {video ? 'Watch video' : 'Open page'}
          </Button>
        ) : (
          <Button fill large className="ck-cta-button" onClick={() => cook.start(recipe.id, { factor, picks })}>
            {othersCooking > 0 && <Plus {...navIcon} />}
            {cooked ? 'Resume cooking' : othersCooking > 0 ? 'Add to cooking' : 'Start cooking'}
          </Button>
        )}
      </Toolbar>

      <RecipePhotos photos={recipe.photos} title={recipe.title} />

      <div className="ck-panel">
        {/* issue #38: the rating's chef, a sticker over the photo's bottom edge */}
        {rating > 0 && <ChefSticker rating={rating} className={`ck-recipe-chef${landing ? ' ck-chef-landing' : ''}`} />}
        <div className="ck-panel-head">
          <h1 className="ck-recipe-title">{recipe.title}</h1>
        </div>

        <div className="ck-stats">
          <div>
            {/* no time set: a dash (#14 feedback: "0m" read as instant) */}
            <b>{recipe.minutes > 0 ? formatMinutes(recipe.minutes).replace(' hr ', 'h ').replace(' min', 'm').replace(' hr', 'h') : '–'}</b>
            <span>Total time</span>
          </div>
          <div>
            <b>{recipe.timesMade}×</b>
            <span>Made it</span>
          </div>
          <div>
            {/* issue #38: tap to rate; empty stars and How was it? until then. No chef here: he's on the photo,
                just above, which is why the rating is on the right */}
            <Link
              noLinkClass
              className="ck-rate-button"
              onClick={() => {
                setRatedBefore(recipe.rating);
                setRateOpen(true);
              }}
              aria-label={rating ? `Rated ${rating} of 5 stars, ${ratingName(rating)}. Change the rating` : 'Not rated. How was it?'}
            >
              <Stars rating={rating} size={15} landing={landing} />
              <span>{rating ? ratingName(rating) : 'How was it?'}</span>
            </Link>
          </div>
        </div>

        {bookmark && (
          <div className="ck-sec-empty ck-bookmark-note">
            <p>Just a link for now.</p>
            <Button round small className="ck-soft" onClick={() => setFillOpen(true)}>
              <PenLine {...inlineIcon} aria-hidden="true" />
              Fill it in
            </Button>
          </div>
        )}
        {!bookmark && (
          <div className="ck-sec">
            <h2>Ingredients</h2>
            {/* the one place servings show: tap to adjust amounts */}
            <Link className="ck-scale-button" onClick={() => setScaleOpen(true)} aria-label={`${scaled ? `×${friendly(factor)} · ` : ''}${servingsLabel}, adjust amounts`}>
              <span>{scaled ? `×${friendly(factor)} · ${servingsLabel}` : servingsLabel}</span>
              <ChevronDown {...inlineIcon} />
            </Link>
          </div>
        )}
        {!bookmark && !recipe.ingredients.some((i) => i.kind !== 'header') && (
          <EmptySection text="No ingredients yet." action="Add ingredients" onAdd={() => f7router?.navigate(`/recipe/${recipe.id}/edit/?at=ingredients`)} />
        )}
      </div>

      {/* each group: a plain label that scrolls with the content (not F7's sticky group title), then its rows */}
      {groupIngredients(recipe.ingredients).map((g) => (
        <div key={g.id} className="ck-ing-group">
          {g.label && <div className="ck-group-label">{g.label}</div>}
          <List dividers className="ck-plain-list ck-ing-list">
            {g.items.map((i) => (
              <ListItem key={i.id} className={converting?.ing.id === i.id ? 'ck-ing-on' : ''}>
                <span slot="media" className="ck-bullet" aria-hidden="true" />
                <span slot="title">
                  {/* issue #6: an amount in a measuring unit is underlined; tap it to pick another unit */}
                  <ConvertibleAmount ing={i} factor={factor} picks={picks} onOpen={(t) => setConverting((cur) => toggleTarget(cur, t))} />{' '}
                  <IngredientName ing={i} linked={linkedRecipe(i, recipes)} />
                </span>
                {/* the note, and "not scaled" for an amount that isn't a number (R5) */}
                {footerText(i, factor) && <span slot="footer">{footerText(i, factor)}</span>}
              </ListItem>
            ))}
          </List>
        </div>
      ))}

      <div className="ck-panel ck-panel-rest">
        {!bookmark && (
          <div className="ck-sec">
            <h2>Directions</h2>
          </div>
        )}
        {/* issue #82: no directions yet says so, with a way to add them, instead of a gap under the heading */}
        {!bookmark && stepCount === 0 && (
          <EmptySection text="No directions yet." action="Add directions" onAdd={() => f7router?.navigate(`/recipe/${recipe.id}/edit/?at=directions`)} />
        )}
        {recipe.steps.length > 0 && (
          <div className="ck-steps">
            {recipe.steps.map((s) => {
              if (s.kind === 'header') {
                stepNo = 0;
                return (
                  <div key={s.id} className="ck-group-label">
                    {s.text}
                  </div>
                );
              }
              stepNo += 1;
              return (
                <div key={s.id} className="ck-step">
                  <span className="ck-step-no">{stepNo}</span>
                  <span className="ck-step-text">{s.text}</span>
                </div>
              );
            })}
          </div>
        )}

        {recipe.notes && (
          <>
            <div className="ck-sec">
              <h2>Notes</h2>
            </div>
            <div className="ck-notes">{recipe.notes}</div>
          </>
        )}

        {/* issue #41: where it belongs, as chips that open it. Labels open Recipes filtered by that label; each cookbook
            (or section) it's in is a chip in the cookbook's colour; the days it's planned for (#62) open the Planner there.
            Meal plans (#26) will follow, with a clipboard icon. */}
        {/* issue #69: its type, a chip that opens Recipes showing that type */}
        {recipeType && (
          <>
            <div className="ck-sec">
              <h2>Type</h2>
            </div>
            <div className="ck-chips ck-belongs">
              <Link noLinkClass className="chip ck-chip ck-type-chip" onClick={() => showRecipes({ filterTags: [], filterType: recipeType.id })}>
                {(() => {
                  const Icon = typeIcon(recipeType);
                  return <Icon {...inlineIcon} aria-hidden="true" />;
                })()}
                <span className="chip-label">{recipeType.name}</span>
              </Link>
            </div>
          </>
        )}
        {recipe.tags.length > 0 && (
          <>
            <div className="ck-sec">
              <h2>Labels</h2>
            </div>
            <div className="ck-chips ck-belongs">
              {recipe.tags.map((t) => (
                <Link key={t} noLinkClass className="chip ck-chip" onClick={() => showLabel(t)}>
                  <span className="chip-label">{titleCase(t)}</span>
                </Link>
              ))}
            </div>
          </>
        )}
        {places.length > 0 && (
          <>
            <div className="ck-sec">
              <h2>Cookbooks</h2>
            </div>
            <div className="ck-chips ck-belongs">
              {places.map((p) => (
                <Link key={p.key} href={p.href} noLinkClass className={`chip ck-chip ck-book-chip ck-tint-${colorOf(p.cookbook)}`}>
                  <BookOpen {...inlineIcon} aria-hidden="true" />
                  <span className="chip-label">{p.label}</span>
                </Link>
              ))}
            </div>
          </>
        )}
        {planDays.length > 0 && (
          <>
            <div className="ck-sec">
              <h2>Planned</h2>
            </div>
            <div className="ck-chips ck-belongs">
              {planDays.map((d) => (
                <Link key={d} noLinkClass className="chip ck-chip ck-plan-chip" onClick={() => showDay(d)}>
                  <CalendarDays {...inlineIcon} aria-hidden="true" />
                  <span className="chip-label">{d === today() ? 'Today' : mediumDate(d)}</span>
                </Link>
              ))}
            </div>
          </>
        )}
        {(recipe.source || recipe.sourceUrl) && (
          <>
            <div className="ck-sec">
              <h2>Source</h2>
            </div>
            {recipe.sourceUrl ? (
              <Link href={recipe.sourceUrl} external target="_blank" className="ck-source ck-source-link">
                {recipe.source || siteOf(recipe.sourceUrl)}
                <ExternalLink {...inlineIcon} aria-hidden="true" />
              </Link>
            ) : (
              <p className="ck-source">{recipe.source}</p>
            )}
          </>
        )}
      </div>


      <UnitSheet slot="fixed" target={converting} factor={factor} picks={picks} onPick={pickUnit} onClosed={() => setConverting(null)} />
      <ScaleSheet opened={scaleOpen} recipe={recipe} factor={factor} onFactor={setFactor} onClose={() => setScaleOpen(false)} />

      <AddToCookbookPopup opened={addingToCookbook} recipe={recipe} onClosed={() => setAddingToCookbook(false)} />
      <TypeTagsPopup key="type-tags" recipe={editingTags ? recipe : null} onClosed={() => setEditingTags(false)} />
      {/* issue #58: Merge With…: the other recipe (the ones that look like the same recipe first), then which to keep */}
      <RecipePickerPopup
        key="merge-pick"
        mode="one"
        opened={pickingMerge}
        title="Merge With"
        recipes={mergeChoices}
        footer={(r) => {
          const why = sameRecipe(recipe, r);
          return why ? `${WHY[why]} · ${details(r)}` : details(r);
        }}
        onPick={(id) => {
          setMergeWith(id);
          setPickingMerge(false);
        }}
        onClosed={() => {
          setPickingMerge(false);
          setMergeListed(false);
          const other = recipes.find((r) => r.id === mergeWith);
          setMergeWith(null);
          if (other) setMergePair([recipe, other]);
        }}
      />
      <MergePopup
        key="merge"
        recipes={mergePair}
        onClosed={(keep, content) => {
          const pair = mergePair;
          setMergePair(null);
          if (!keep || !pair) return;
          // this page's recipe goes if the other one is kept: over to that one first
          if (keep.id !== recipe.id) {
            const book = f7route?.query?.cookbook;
            f7router?.navigate(`/recipe/${keep.id}/${book ? `?cookbook=${book}` : ''}`, { reloadCurrent: true, animate: false });
          }
          mergeRecipes(
            keep,
            pair.filter((r) => r.id !== keep.id),
            content,
          );
        }}
      />
      {/* issue #64: its ingredients onto the grocery list, at the servings shown */}
      <AddRecipePopup recipe={addingToList ? recipe : null} servings={Math.round(recipe.servings * factor * 100) / 100} onClosed={() => setAddingToList(false)} />

      {/* issue #38: the rating, from its stars at the top of the page */}
      <RateSheet key="rate" opened={rateOpen} rating={recipe.rating} onRate={(stars) => {
          given.current = stars;
          saveRecipe({ ...recipe, rating: stars });
        }} onClosed={closeRate} />

      {/* issue #153: Fill it in, on a bookmark: read the page again (reading links is the admin's, #146), or type it in */}
      <Menu
        key="fill-menu"
        opened={fillOpen}
        onClosed={() => setFillOpen(false)}
        groups={[
          [
            ...(admin && recipe.sourceUrl
              ? [{ label: 'Try the page again', icon: RefreshCw, onClick: () => f7router?.navigate(`/recipe/${recipe.id}/edit/`, { props: { scanUrl: recipe.sourceUrl } }) }]
              : []),
            { label: 'Type it in', icon: PenLine, onClick: () => f7router?.navigate(`/recipe/${recipe.id}/edit/?at=ingredients`) },
          ],
        ]}
      />
      <Menu
        opened={!!mealFor}
        onClosed={() => setMealFor(null)}
        centered
        title={mealFor ? `${mediumDate(mealFor)}: which meal?` : ''}
        groups={[[...MEALS, null].map((m) => ({ label: m ? mealName(m) : 'Any time', onClick: () => mealFor && addPlanned(mealFor, m ?? undefined) }))]}
      />
      <Menu
        opened={moreOpen}
        onClosed={() => setMoreOpen(false)}
        groups={[
          [
            { label: 'Edit', icon: Pencil, onClick: () => f7router?.navigate(`/recipe/${recipe.id}/edit/`) },
            // issue #189: without the editor, from the top of the page
            { label: 'Type and Tags', icon: Tags, onClick: () => setEditingTags(true) },
          ],
          [
            { label: 'Add to Cookbook', icon: BookPlus, onClick: () => setAddingToCookbook(true) },
            { label: 'Add to Planner', icon: CalendarPlus, onClick: addToPlanner },
            // a bookmark has nothing to buy (issue #153)
            ...(bookmark ? [] : [{ label: 'Add to Grocery List', icon: ShoppingCart, onClick: () => setAddingToList(true) }]),
          ],
          [
            { label: 'Duplicate', icon: Copy, onClick: () => soon('Duplicating') },
            // issue #58: a duplicate is usually noticed on its page
            {
              label: 'Merge With…',
              icon: Merge,
              onClick: () => {
                setMergeListed(true);
                setPickingMerge(true);
              },
            },
            { label: 'Share', icon: Share, onClick: () => soon('Sharing') },
          ],
          [
            // with Delete, as iOS Photos puts Remove from Album: it takes the recipe out of something (it stays in Recipes)
            fromBook && { label: 'Remove from Cookbook', icon: BookMinus, danger: true, onClick: () => removeFromBook(fromBook) },
            {
              label: 'Delete',
              icon: Trash2,
              danger: true,
              onClick: () =>
                f7.dialog.confirm(deleteText(recipe.title, usedIn(recipe.id, recipes).map((r) => r.title)), 'Delete Recipe', () => {
                  deleteRecipe(recipe.id);
                  f7router?.back();
                  say(`Deleted “${recipe.title}”`);
                }),
            },
          ],
        ]}
      />
    </Page>
  );
}
