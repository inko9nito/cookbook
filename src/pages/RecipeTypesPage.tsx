import { useState } from 'react';
import { Page, Navbar, NavRight, Link, List, ListItem, ListButton, BlockFooter, SwipeoutActions, SwipeoutButton, f7 } from 'framework7-react';
import { useStore } from '../data/store';
import { newId, type RecipeType } from '../lib/recipe';
import { say, tell } from '../components/ui/toast';

const move = <T,>(list: T[], from: number, to: number) => {
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
};

/**
 * Issue #69: the recipe types (Soup, Dessert…), the user's own list in the app's settings: each recipe has at most one,
 * and Recipes filters by them. Tap one to rename it; Edit (as in iOS) shows the handles to drag them into another order (the
 * order of Recipes' Type menu and the editor's); swipe to delete (its recipes then have no type; Undo puts it back, since recipes keep the type's id), Add a Type.
 */
export default function RecipeTypesPage() {
  const { settings, changeSettings, recipes } = useStore();
  const [editing, setEditing] = useState(false);
  const types = settings.recipeTypes;
  const counts = new Map<string, number>();
  for (const r of recipes) if (r.type) counts.set(r.type, (counts.get(r.type) ?? 0) + 1);
  const save = (recipeTypes: RecipeType[]) => changeSettings({ recipeTypes });
  const taken = (name: string, except?: string) => types.some((t) => t.id !== except && t.name.toLowerCase() === name.toLowerCase());

  const add = () =>
    f7.dialog.prompt('A kind of dish, like Breakfast or Pasta.', 'New Type', (text: string) => {
      const name = text.trim().slice(0, 60);
      if (!name) return;
      if (taken(name)) return tell('That type is already here', 2000);
      save([...types, { id: newId(), name }]);
      say(`Added “${name}”`);
    });

  const rename = (t: RecipeType) =>
    f7.dialog.prompt('Its recipes keep it.', 'Rename Type', (text: string) => {
      const name = text.trim().slice(0, 60);
      if (!name || name === t.name) return;
      if (taken(name, t.id)) return tell('That type is already here', 2000);
      save(types.map((x) => (x.id === t.id ? { ...x, name } : x)));
    }, undefined, t.name);

  // #46: a type deleted can be put back (its recipes still have its id, so they get it back too)
  const remove = (t: RecipeType) => {
    const before = types;
    save(types.filter((x) => x.id !== t.id));
    say(`Deleted “${t.name}”`, { undo: () => save(before) });
  };

  const count = (id: string) => {
    const n = counts.get(id) ?? 0;
    return `${n} ${n === 1 ? 'recipe' : 'recipes'}`;
  };

  return (
    <Page name="recipe-types">
      <Navbar title="Recipe Types" backLink>
        <NavRight>
          <Link onClick={() => setEditing((e) => !e)} className={editing ? 'ck-nav-primary' : ''}>
            {editing ? 'Done' : 'Edit'}
          </Link>
        </NavRight>
      </Navbar>
      <List
        strongIos
        insetIos
        dividersIos
        sortable
        sortableEnabled={editing}
        className="ck-types-list"
        onSortableSort={(data: { from: number; to: number }) => save(move(types, data.from, data.to))}
      >
        {types.map((t) => (
          <ListItem
            key={t.id}
            link={editing ? undefined : '#'}
            swipeout={!editing}
            title={t.name}
            after={count(t.id)}
            onClick={editing ? undefined : () => rename(t)}
            onSwipeoutDeleted={() => remove(t)}
          >
            <SwipeoutActions right>
              <SwipeoutButton delete>Delete</SwipeoutButton>
            </SwipeoutActions>
          </ListItem>
        ))}
      </List>
      <List strongIos insetIos className="ck-types-add">
        <ListButton onClick={add}>Add a Type</ListButton>
      </List>
      <BlockFooter>Every recipe can have one type, and Recipes filters by them. Tap one to rename it, swipe to delete it, or tap Edit to change the order.</BlockFooter>
    </Page>
  );
}
