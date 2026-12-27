import RecipesPage from './pages/RecipesPage';
import RecipePage from './pages/RecipePage';
import RecipeEditPage from './pages/RecipeEditPage';
import CookbooksPage from './pages/CookbooksPage';
import CookbookPage from './pages/CookbookPage';
import PlanPage from './pages/PlanPage';
import GroceriesPage from './pages/GroceriesPage';
import GroceryStoresPage from './pages/GroceryStoresPage';
import RecipeTypesPage from './pages/RecipeTypesPage';
import SmartCookbooksPage from './pages/SmartCookbooksPage';
import DuplicatesPage from './pages/DuplicatesPage';
import SettingsPage from './pages/SettingsPage';
import StyleGuidePage from './pages/StyleGuidePage';
import PrepearImportPage from './pages/PrepearImportPage';
import SaveFromSafariPage from './pages/SaveFromSafariPage';
import FontPage from './pages/FontPage';

const routes = [
  { path: '/', component: RecipesPage },
  { path: '/recipe/new/', component: RecipeEditPage },
  { path: '/recipe/:id/edit/', component: RecipeEditPage },
  { path: '/recipe/:id/', component: RecipePage },
  { path: '/cookbooks/', component: CookbooksPage },
  { path: '/cookbook/:id/', component: CookbookPage },
  { path: '/cookbook/:id/section/:sectionId/', component: CookbookPage },
  { path: '/plan/', component: PlanPage },
  { path: '/groceries/', component: GroceriesPage },
  { path: '/groceries/stores/', component: GroceryStoresPage },
  { path: '/settings/', component: SettingsPage },
  { path: '/settings/style-guide/', component: StyleGuidePage },
  { path: '/settings/prepear/', component: PrepearImportPage },
  { path: '/settings/safari/', component: SaveFromSafariPage },
  { path: '/settings/font/', component: FontPage },
  { path: '/settings/types/', component: RecipeTypesPage },
  { path: '/settings/smart/', component: SmartCookbooksPage },
  { path: '/settings/duplicates/', component: DuplicatesPage },
];

export default routes;
