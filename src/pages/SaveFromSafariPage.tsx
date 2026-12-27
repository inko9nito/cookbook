import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Link2 } from 'lucide-react';
import { Page, Navbar, List, ListItem, ListButton, Block, BlockTitle, f7 } from 'framework7-react';
import { inlineIcon } from '../components/ui/icons';
import { say, tell } from '../components/ui/toast';
import { backend } from '../data/api';
import { forgetShareAddress, keepShareAddress, keptShareAddress } from '../data/share';
import { SHARE_SCRIPT, type ShareStatus } from '../lib/share';

/*
  Settings → Save from Safari (issue #153). A home-screen web app can't be in the iOS share sheet, but an Apple Shortcut
  can: the user makes one here, once, which sends the page they're reading to a private address of their cookbook
  (netlify/lib/share.ts), where the recipe is saved without opening the app. Apple only lets a shortcut be made on the
  phone, so this page has the two things to paste into it and the steps.
*/

const SHARE = ['share'];

const copy = async (text: string, what: string) => {
  try {
    await navigator.clipboard.writeText(text);
    say(`${what} copied`);
  } catch {
    f7.dialog.alert('This browser wouldn’t let the app copy. Try again from Safari.', 'Couldn’t copy');
  }
};

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function SaveFromSafariPage() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: SHARE, queryFn: backend.getShare, staleTime: 0, refetchOnWindowFocus: 'always' });
  const status = query.data;
  const [made, setMade] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const address = status?.on ? (made ?? keptShareAddress(status)) : null;

  const run = async (work: () => Promise<ShareStatus>) => {
    setBusy(true);
    try {
      const next = await work();
      await qc.cancelQueries({ queryKey: SHARE });
      qc.setQueryData(SHARE, next);
    } catch (e) {
      tell(e instanceof Error && e.message ? e.message : 'That didn’t work. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const make = () =>
    run(async () => {
      const { key, status: next } = await backend.makeShare();
      setMade(keepShareAddress(key, next));
      return next;
    });
  const confirm = (title: string, text: string, action: string, then: () => void) =>
    f7.dialog.create({ title, text, buttons: [{ text: 'Cancel' }, { text: action, strong: true, onClick: then }] }).open();
  const replace = () => confirm('Make a new address?', 'The one in your shortcut stops working until you paste the new one there.', 'Make New', make);
  const turnOff = () =>
    confirm('Turn off?', 'The shortcut can’t save recipes any more. The recipes it saved stay.', 'Turn Off', () =>
      run(async () => {
        await backend.stopShare();
        forgetShareAddress();
        setMade(null);
        return { on: false };
      }),
    );

  return (
    <Page name="save-from-safari">
      <Navbar key="navbar" title="Save from Safari" backLink />
      <Block key="intro" className="ck-import-intro">
        <p>Save a recipe while you’re reading it: tap Share in Safari, then Save to Cookbook. It needs a shortcut, which you make once on your iPhone.</p>
      </Block>

      <BlockTitle key="step1-title">Step 1 · Your private address</BlockTitle>
      <List key="step1" strongIos insetIos dividersIos className="ck-share-address">
        {!status?.on && (
          <ListItem key="make" link="#" noChevron title="Make a private address" onClick={make} disabled={!status || busy} className="ck-copy-row ck-share-make">
            <Link2 slot="after" {...inlineIcon} className="ck-icon ck-copy" aria-hidden="true" />
          </ListItem>
        )}
        {address && (
          <ListItem key="copy" link="#" noChevron title="Copy the address" onClick={() => copy(address, 'Address')} className="ck-copy-row ck-share-copy">
            <Copy slot="after" {...inlineIcon} className="ck-icon ck-copy" aria-hidden="true" />
          </ListItem>
        )}
        {status?.on && !address && (
          <ListItem key="replace" link="#" noChevron title="Make a new address" onClick={replace} disabled={busy} className="ck-copy-row ck-share-replace">
            <Link2 slot="after" {...inlineIcon} className="ck-icon ck-copy" aria-hidden="true" />
          </ListItem>
        )}
        {status?.on && <ListItem key="used" title="Last used" after={status.lastUsedAt ? when(status.lastUsedAt) : 'Not yet'} className="ck-share-used" />}
      </List>
      <Block key="step1-note" className="ck-note">
        <p>
          {query.isError && !status
            ? 'Couldn’t check your address. Check your connection and open this page again.'
            : status?.on && !address
              ? 'Your address was made on another device, or before you signed out here, so it can’t be shown again.'
              : 'Your shortcut sends pages here. Keep it to yourself: anyone who has it can add recipes to your cookbook, but can’t see or delete them.'}
        </p>
      </Block>

      <BlockTitle key="step2-title">Step 2 · Make the shortcut</BlockTitle>
      <List key="step2" strongIos insetIos dividersIos>
        <ListItem link="#" noChevron title="Copy the script" onClick={() => copy(SHARE_SCRIPT, 'Script')} className="ck-copy-row ck-share-script">
          <Copy slot="after" {...inlineIcon} className="ck-icon ck-copy" aria-hidden="true" />
        </ListItem>
      </List>
      <Block key="step2-steps" strong inset className="ck-import-steps">
        <ol>
          <li>In the iPhone’s Settings, open <strong>Apps → Shortcuts → Advanced</strong>. Turn on <strong>Allow Running Scripts</strong>, and <strong>Allow Sharing Large Amounts of Data</strong> if it’s there.</li>
          <li>In the Shortcuts app, tap + and name the new shortcut “Save to Cookbook”.</li>
          <li>Open its details (ⓘ) and turn on <strong>Show in Share Sheet</strong>. In the Receive row that appears, turn off everything except <strong>Safari webpages</strong>.</li>
          <li>Add the action <strong>Run JavaScript on Webpage</strong>. It should say <strong>Shortcut Input</strong>. Replace its example script with the one copied here.</li>
          <li>Add <strong>Get Contents of URL</strong> and paste your address as the URL. Tap <strong>Show More</strong>: set Method to <strong>POST</strong> and Request Body to <strong>JSON</strong>, then add a new <strong>Text</strong> field. Type <strong>page</strong> as its key, and pick <strong>JavaScript Result</strong> as its text.</li>
          <li>Add <strong>Show Notification</strong> and replace its text with <strong>Contents of URL</strong>.</li>
        </ol>
      </Block>

      <BlockTitle key="step3-title">Step 3 · Save a recipe</BlockTitle>
      <Block key="step3" strong inset className="ck-import-steps">
        <ol>
          <li>On a recipe’s page in Safari, tap Share, then Save to Cookbook. When iOS asks to let it use the page, tap Allow.</li>
          <li>A notification says what was saved. It’s at the top of Recipes, newest first.</li>
        </ol>
        <p className="ck-note">A page with no recipe the app can read is saved as a link, to fill in later.</p>
      </Block>

      {status?.on && (
        <List key="off" strongIos insetIos className="ck-share-off">
          <ListButton color="red" onClick={turnOff}>
            Turn Off
          </ListButton>
        </List>
      )}
    </Page>
  );
}
