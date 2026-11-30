import { f7 } from 'framework7-react';

// Lucide's "check", as markup: Framework7 builds the toast from an HTML string
const CHECK = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
// Lucide's "chevron-right": a toast you can tap to open what it's about (issue #175)
const CHEVRON = '<svg class="ck-toast-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

type Options = {
  /** an Undo button at the end of the pill (Framework7's toast button); the toast stays a little longer to reach it */
  undo?: () => void;
  /** tapping the toast opens what it's about (issue #175: a new recipe, which a filter may be hiding from the list) */
  open?: () => void;
};

/**
 * A short Framework7 toast, styled as a small dark pill (cookbook.css). `say` is for something done that doesn't show
 * where you are (a recipe added to a cookbook, the Planner or the grocery list, something deleted, a new recipe saved)
 * and has a Tomato check; changes you can see at once (a rename, a colour, a cover, Organize, a ticked row) don't need
 * one. `tell` is the same pill without the check, for a refusal or a problem. A new toast replaces the one showing
 * (Framework7 closes it).
 */
export function say(text: string, options: Options = {}) {
  const more = options.open ? CHEVRON : '';
  show(`<span class="ck-toast">${CHECK}<span>${esc(text)}</span>${more}</span>`, options.undo ? 4000 : options.open ? 3000 : 2000, options.undo, options.open);
}

export function tell(text: string, closeTimeout = 3000) {
  show(`<span class="ck-toast"><span>${esc(text)}</span></span>`, closeTimeout);
}

function show(text: string, closeTimeout: number, undo?: () => void, open?: () => void) {
  if (!f7.toast) return;
  const toast = f7.toast.create({
    text,
    closeTimeout,
    position: 'bottom',
    destroyOnClose: true,
    cssClass: open ? 'ck-toast-opens' : '',
    ...(undo ? { closeButton: true, closeButtonText: 'Undo', on: { closeButtonClick: undo } } : {}),
  });
  if (open) {
    const el = toast.el as HTMLElement;
    el.setAttribute('role', 'button');
    el.addEventListener('click', () => {
      toast.close();
      open();
    });
  }
  toast.open();
}
