import { useState } from 'react';
import { Page, Navbar, List, ListItem, ListButton, BlockFooter, SwipeoutActions, SwipeoutButton } from 'framework7-react';
import { useCookbooks, useStore } from '../data/store';
import { byName, recipeCount, type Cookbook } from '../lib/cookbook';
import { smartText } from '../lib/smart';
import SmartCookbookPopup from '../components/SmartCookbookPopup';
import { say } from '../components/ui/toast';

/**
 * Issue #69: Settings → Smart Cookbooks, every smart cookbook in one place (the user asked for a settings section, like
 * Apple Music's smart playlists): each one's name, its filters in words and how many recipes match. Tap one to edit its
 * filters (the same screen as a smart cookbook's Edit Filters), swipe to delete it (Undo puts it back), Add a Smart
 * Cookbook. They show on the Cookbooks tab like any other.
 */
export default function SmartCookbooksPage() {
  const { settings } = useStore();
  const { cookbooks, saveCookbook, deleteCookbook } = useCookbooks();
  // the one being edited, or 'new'
  const [editing, setEditing] = useState<Cookbook | 'new' | null>(null);
  const smart = cookbooks.filter((c) => c.smart).sort(byName);

  const remove = (c: Cookbook) => {
    deleteCookbook(c.id);
    say(`Deleted “${c.name}”`, { undo: () => saveCookbook(c) });
  };

  return (
    <Page name="smart-cookbooks">
      <Navbar title="Smart Cookbooks" backLink />
      {smart.length > 0 && (
        <List key="list" strongIos insetIos dividersIos className="ck-smart-list">
          {smart.map((c) => (
            <ListItem
              key={c.id}
              link="#"
              swipeout
              title={c.name}
              footer={smartText(c.smart!, settings.recipeTypes)}
              after={recipeCount(c.recipeIds.length)}
              onClick={() => setEditing(c)}
              onSwipeoutDeleted={() => remove(c)}
            >
              <SwipeoutActions right>
                <SwipeoutButton delete>Delete</SwipeoutButton>
              </SwipeoutActions>
            </ListItem>
          ))}
        </List>
      )}
      <List key="add" strongIos insetIos className="ck-types-add">
        <ListButton onClick={() => setEditing('new')}>Add a Smart Cookbook</ListButton>
      </List>
      <BlockFooter key="about">
        A smart cookbook fills itself with the recipes that match its filters, as they change. Each type gets one as soon as a recipe has it.
      </BlockFooter>
      <SmartCookbookPopup
        key="filters"
        opened={!!editing}
        cookbook={editing === 'new' ? null : editing}
        onDone={(c) => {
          saveCookbook(c);
          if (editing === 'new') say(`Added “${c.name}”`);
          setEditing(null);
        }}
        onClosed={() => setEditing(null)}
      />
    </Page>
  );
}
