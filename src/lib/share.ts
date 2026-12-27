// Issue #153: Save to Cookbook from Safari's share sheet, through an Apple Shortcut the user makes once
// (Settings → Save from Safari). Shared by the app and the API.

/** Whether the account has a private address for the shortcut, since when, and when a page last came in through it. */
export type ShareStatus = { on: false } | { on: true; createdAt: string; lastUsedAt: string | null };

/**
 * What the shortcut's Run JavaScript on Webpage action runs on the recipe's page: hands back its address and its HTML as
 * text, for netlify/lib/share.ts. Code, styles and drawings are left out (only the recipe data for search engines is
 * kept), so a heavy page stays well under the 6 MB a function can be sent. Works on a copy: the page isn't changed.
 */
export const SHARE_SCRIPT = `var page = document.documentElement.cloneNode(true);
page.querySelectorAll('script:not([type*="ld+json"]), style, svg, noscript, iframe, template').forEach(function (e) { e.remove(); });
completion(JSON.stringify({ url: location.href.split('#')[0], html: page.outerHTML.slice(0, 2000000) }));`;
