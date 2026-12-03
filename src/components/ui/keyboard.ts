import { f7 } from 'framework7-react';

const FIELD = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="button"]), textarea, [contenteditable="true"]';
// fields of the page itself, not of a sheet or popup opened from it
const OWN = (el: Element | null, content: HTMLElement): el is HTMLElement =>
  el instanceof HTMLElement && el.matches(FIELD) && content.contains(el) && !el.closest('.sheet-modal, .popup, .popover, .dialog');
// Framework7's own room under a page's content (0 by default)
const ROOM = '--f7-page-content-extra-padding-bottom';

/**
 * Issue #179: iOS raises the keyboard for a field low on the screen by sliding the whole screen up, title bar and all,
 * so the editor's Cancel and Save went off the top while typing in its name (under the photo). Here the page's own
 * content scrolls instead, so the bar stays put:
 * - focusing a field gives the content room for the keyboard under it (Framework7's extra bottom padding), and
 *   Framework7's `input.scrollIntoView` (what it does on Android) brings a field that's lower than the top half of
 *   the screen up into it before the keyboard comes, so iOS has nothing to slide;
 * - if iOS slides the screen anyway (a taller keyboard), the screen is put back and the content scrolled by as much,
 *   leaving the field where iOS showed it.
 * Only scrolling: nothing moves by itself. Returns what takes it off again.
 */
export function keepBarOnScreen(page: HTMLElement): () => void {
  const content = page.querySelector<HTMLElement>(':scope > .page-content');
  const vv = window.visualViewport;
  if (!content) return () => {};
  const typing = () => OWN(document.activeElement, content);
  // the keyboard's height once it's up; before that, the most it takes with its bar on an iPhone held upright
  const keyboard = () => Math.max(vv ? window.innerHeight - vv.height : 0, window.innerHeight * 0.45);
  const room = () => {
    if (typing()) page.style.setProperty(ROOM, `${Math.round(keyboard())}px`);
    else page.style.removeProperty(ROOM);
  };
  const putBack = () => {
    room();
    const slid = window.scrollY;
    if (slid > 0 && typing()) {
      window.scrollTo(0, 0);
      content.scrollTop += slid;
    }
  };
  const onFocus = (e: FocusEvent) => {
    const el = e.target as Element | null;
    if (!OWN(el, content)) return;
    room();
    // centred in what's left above the keyboard, only if it's not there already
    f7.input.scrollIntoView(el, 0, true);
  };
  // the room goes once no field is focused (moving from one field to the next keeps it)
  let leaving: number | undefined;
  const onBlur = () => {
    window.clearTimeout(leaving);
    leaving = window.setTimeout(room, 100);
  };
  content.addEventListener('focusin', onFocus);
  content.addEventListener('focusout', onBlur);
  vv?.addEventListener('resize', putBack);
  vv?.addEventListener('scroll', putBack);
  return () => {
    window.clearTimeout(leaving);
    content.removeEventListener('focusin', onFocus);
    content.removeEventListener('focusout', onBlur);
    vv?.removeEventListener('resize', putBack);
    vv?.removeEventListener('scroll', putBack);
    page.style.removeProperty(ROOM);
  };
}
