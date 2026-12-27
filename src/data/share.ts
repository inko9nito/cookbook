// Issue #153: the private address Settings → Save from Safari makes for the Save to Cookbook shortcut. The server only
// keeps the key's hash, so this phone keeps the address, to copy again while making the shortcut (iOS may close the app
// between going to Shortcuts and back). It's kept with when it was made, which tells whether it's still the current one.

import type { ShareStatus } from '../lib/share';

const KEY = 'cookbook.shareAddress';

export function keepShareAddress(key: string, status: ShareStatus): string {
  const address = `${location.origin}/api/share/${key}`;
  try {
    if (status.on) localStorage.setItem(KEY, JSON.stringify({ address, createdAt: status.createdAt }));
  } catch {
    /* no storage: the address shows until the page closes */
  }
  return address;
}

/** The address this phone made, if the server still has that one. */
export function keptShareAddress(status: ShareStatus): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { address: string; createdAt: string } | null;
    return kept && status.on && kept.createdAt === status.createdAt ? kept.address : null;
  } catch {
    return null;
  }
}

export function forgetShareAddress() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* no storage */
  }
}
