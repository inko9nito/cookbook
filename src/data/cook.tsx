// Cook mode's state, for the whole app (issue #85). Cook mode used to live inside the recipe page, so leaving it to look
// at another recipe ended it. Now it lives here: the chevron tucks it away (everything kept, the timers still running and
// ringing), the Cooking button at the bottom of every screen (CookingFab) brings it back, and only Done cooking (or
// closing its last recipe) ends it. It's also kept on the phone as it changes (cookSession.ts), so it comes back after
// iOS reloads the app.
import { createContext, useContext, useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { f7 } from 'framework7-react';
import { useAuth } from './auth';
import { useStore } from './store';
import { forgetCook, loadCook, saveCook, type PaneScroll, type SavedCook } from './cookSession';
import { askForPush, pushError, pushOn, pushTarget, showBadge, usePush, warmUpPush } from './push';
import { tell } from '../components/ui/toast';
import { backend } from './api';
import { timerWords } from '../lib/push';
import { withPick } from '../components/UnitChoices';
import type { UnitPicks } from '../components/ui/ingredientLine';
import type { Recipe } from '../lib/recipe';

/** what's ticked in one recipe */
export type Ticks = { ing: Set<string>; steps: Set<string> };
/** a recipe's scale and unit picks in cook mode */
export type Amounts = { factor: number; picks: UnitPicks };
/** `key` (issue #169): the timer's push on the server, the same after a reload (`id` is only this run's) */
export type RunningTimer = { id: number; key: string; recipeId: string; label: string; step: number; endsAt: number };

const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

type Session = {
  /** the recipes open in cook mode, a tab each in the order along the bar (a new one at the end; #116: drag to move), and the one shown */
  open: string[];
  shown: string;
  /** cook mode is on screen (false: tucked away behind the Cooking button) */
  expanded: boolean;
  /** kept per recipe even after its tab is closed, so opening it again picks up where it was */
  ticks: Record<string, Ticks>;
  amounts: Record<string, Amounts>;
  timers: RunningTimer[];
};

const ONE: Amounts = { factor: 1, picks: {} };
const noTicks = (): Ticks => ({ ing: new Set(), steps: new Set() });

const fromSaved = (s: SavedCook): Session => ({
  open: s.open,
  shown: s.shown,
  expanded: s.expanded,
  ticks: Object.fromEntries(Object.entries(s.ticks).map(([id, t]) => [id, { ing: new Set(t.ing), steps: new Set(t.steps) }])),
  amounts: s.amounts,
  timers: s.timers.map((t, i) => ({ ...t, id: i + 1, key: t.key ?? newKey() })),
});
const toSaved = (s: Session, scroll: Record<string, PaneScroll>): Omit<SavedCook, 'savedAt'> => ({
  open: s.open,
  shown: s.shown,
  expanded: s.expanded,
  ticks: Object.fromEntries(Object.entries(s.ticks).map(([id, t]) => [id, { ing: [...t.ing], steps: [...t.steps] }])),
  amounts: s.amounts,
  timers: s.timers.map(({ id: _id, ...t }) => t),
  scroll,
});

type Cook = {
  session: Session | null;
  /** Start cooking on a recipe page: a new cook session, or this recipe's tab in the one going (added if needed) */
  start: (recipeId: string, amounts: Amounts) => void;
  /** show a recipe's tab, opening it (a linked ingredient's recipe, issue #11) */
  show: (recipeId: string) => void;
  /** close one recipe's tab; the last one ends cooking */
  closeRecipe: (recipeId: string) => void;
  /** issue #116: drag a tab to another place along the bar */
  moveRecipe: (recipeId: string, toIndex: number) => void;
  /** issue #116: ✓ ticks every ingredient and step before the recipe's tab goes */
  tickAll: (recipeId: string, ing: string[], steps: string[]) => void;
  /** issue #116, Undo after ✓: the recipe's tab back where it was, with what was ticked and its amounts, cook mode open */
  restore: (recipeId: string, at: number, ticks: Ticks, amounts: Amounts) => void;
  /** Done cooking: forget it all */
  end: () => void;
  minimize: () => void;
  expand: () => void;
  /** a recipe's amounts while it's open in cook mode (the recipe page shows the same), else undefined */
  amountsOf: (recipeId: string) => Amounts | undefined;
  setFactor: (recipeId: string, factor: number) => void;
  setPick: (recipeId: string, ingredientId: string, unit: string | null) => void;
  toggleTick: (recipeId: string, kind: keyof Ticks, id: string) => void;
  clearTicks: (recipeId: string) => void;
  startTimer: (recipeId: string, step: number, label: string, seconds: number) => void;
  stopTimer: (id: number) => void;
  stopAllTimers: () => void;
  timerName: (t: RunningTimer) => string;
  /** where each recipe's halves are scrolled to (kept without redrawing), and where they were before a reload */
  scroll: MutableRefObject<Record<string, PaneScroll>>;
  restoredScroll: Record<string, PaneScroll>;
};

const CookContext = createContext<Cook | null>(null);

export function useCook() {
  const cook = useContext(CookContext);
  if (!cook) throw new Error('useCook needs CookProvider');
  return cook;
}

/** The time now, ticking each second while `on` (a timer counting down on screen). */
export function useNow(on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

type WakeLock = { released: boolean; release: () => Promise<void> };

/** a timer's notification couldn't be set up, and the app has said so (once a session) */
let pushTold = false;

export function CookProvider({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const { recipes, loading, loadError } = useStore();
  const [saved] = useState(loadCook);
  const [session, setSession] = useState<Session | null>(() => (saved ? fromSaved(saved) : null));
  const scroll = useRef<Record<string, PaneScroll>>(saved?.scroll ?? {});
  const nextTimerId = useRef((session?.timers.length ?? 0) + 1);
  const audio = useRef<AudioContext | null>(null);
  const title = (id: string) => recipes.find((r: Recipe) => r.id === id)?.title ?? 'Recipe';

  const update = (fn: (s: Session) => Session) => setSession((s) => (s ? fn(s) : s));

  // ── kept on the phone as it changes, and with the scroll positions as the app goes to the background ──
  const latest = useRef(session);
  latest.current = session;
  useEffect(() => {
    if (session) saveCook(toSaved(session, scroll.current));
    else forgetCook();
  }, [session]);
  useEffect(() => {
    const keep = () => latest.current && saveCook(toSaved(latest.current, scroll.current));
    const onHidden = () => document.visibilityState === 'hidden' && keep();
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', keep);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', keep);
    };
  }, []);

  // brought back for recipes that were all deleted meanwhile (on another device): nothing left to cook
  useEffect(() => {
    if (!session || status !== 'signedIn' || loading || loadError) return;
    if (!session.open.some((id) => recipes.some((r) => r.id === id))) setSession(null);
  }, [session, status, loading, loadError, recipes]);

  // keep the screen on while cooking, tucked away or not (Screen Wake Lock). iPhone Safari only grants it in a tap, or once
  // a tap has got it since the page loaded. After iOS reloads the app mid-recipe, cook mode comes back without a tap and
  // the request is refused, so while there's no lock every tap asks again (issue #183: the screen kept turning off)
  const cooking = !!session;
  useEffect(() => {
    if (!cooking) return;
    const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<WakeLock> } }).wakeLock;
    if (!wl) return;
    let lock: WakeLock | null = null;
    let done = false;
    const request = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const got = await wl.request('screen');
        // cooking ended meanwhile, or another request got there first: one lock is enough
        if (done || (lock && !lock.released)) await got.release();
        else lock = got;
      } catch {
        /* refused (no tap yet, low battery): the next tap or coming back to the app asks again */
      }
    };
    request();
    document.addEventListener('visibilitychange', request);
    document.addEventListener('click', request, { capture: true });
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', request);
      document.removeEventListener('click', request, { capture: true });
      lock?.release().catch(() => {});
    };
  }, [cooking]);

  // ── timers: they ring wherever you are in the app ──
  // the sound is set up on a tap, so iPhone Safari allows it later
  const allowSound = () => {
    if (!audio.current) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audio.current = Ctx ? new Ctx() : null;
    }
    audio.current?.resume().catch(() => {});
  };
  // timers brought back after a reload: the first tap anywhere sets up their sound
  useEffect(() => {
    if (!saved?.timers.length) return;
    document.addEventListener('click', allowSound, { capture: true, once: true });
    return () => document.removeEventListener('click', allowSound, { capture: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const ring = () => {
    const ctx = audio.current;
    if (!ctx) return;
    [0, 0.35, 0.7].forEach((at) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.25, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.3);
    });
  };
  const several = (session?.open.length ?? 0) > 1;
  const timerName = (t: RunningTimer) => `${several ? `${title(t.recipeId)} · ` : ''}Step ${t.step}: ${t.label}`;

  // check once a second while a timer runs; ring and remove finished ones (one that ended while the app was away rings
  // as soon as it's back)
  const timers = session?.timers ?? [];
  useEffect(() => {
    if (!timers.length) return;
    const t = setInterval(() => {
      const n = Date.now();
      const finished = timers.filter((x) => x.endsAt <= n);
      if (!finished.length) return;
      update((s) => ({ ...s, timers: s.timers.filter((x) => x.endsAt > n) }));
      ring();
      f7.dialog.alert(finished.map((x) => `${timerName(x)} is up.`).join('\n'), 'Timer done');
    }, 1000);
    return () => clearInterval(t);
  }, [timers]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── issue #169: the app icon's badge, and each timer's push held on the server ──
  const push = usePush();
  const openCount = session?.open.length ?? 0;
  useEffect(() => showBadge(openCount), [openCount, push]);
  // what a timer's tap needs to subscribe this phone at once (iOS only allows it in the tap), fetched ahead
  useEffect(() => {
    if (status === 'signedIn') void warmUpPush();
  }, [status, push]);

  // the timers whose push the server holds (key → when it's up). Started on the server as a timer starts (again after a
  // reload: the same key just changes it), taken back when one is stopped, closed or cooking ends; a timer that's up
  // keeps its push, which is on its way
  const held = useRef(new Map<string, number>());
  useEffect(() => {
    const now = Date.now();
    const on = pushOn(push);
    for (const [key, endsAt] of held.current) {
      if (on && timers.some((t) => t.key === key)) continue;
      held.current.delete(key);
      if (endsAt > now) backend.cancelTimerPush(key).catch(() => {});
    }
    // the recipes' names go in the notification, so wait for them after a reload
    if (!on || loading) return;
    for (const t of timers) {
      if (held.current.has(t.key) || t.endsAt <= now) continue;
      held.current.set(t.key, t.endsAt);
      const words = timerWords(title(t.recipeId), t.step, t.label);
      (async () => {
        const target = await pushTarget();
        if (!target) throw new Error(pushError());
        if (held.current.has(t.key)) await backend.holdTimerPush({ id: t.key, endsAt: t.endsAt, ...words, target });
      })().catch((e: unknown) => {
        // no push this time: the timer still rings in the app. Say so (once a session), rather than leave the user
        // waiting for a notification that won't come
        held.current.delete(t.key);
        if (pushTold) return;
        pushTold = true;
        tell(`No notification for this timer: ${e instanceof Error ? e.message : String(e)}`, 6000);
      });
    }
  }, [timers, push, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // tapping a timer's notification while the app is running shows cook mode (public/push-sw.js)
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: string } | null)?.type === 'ck-show-cook') setSession((s) => (s && !s.expanded ? { ...s, expanded: true } : s));
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  const cook: Cook = {
    session,
    start: (recipeId, amounts) =>
      setSession((s) =>
        s
          ? {
              ...s,
              open: s.open.includes(recipeId) ? s.open : [...s.open, recipeId],
              shown: recipeId,
              expanded: true,
              amounts: s.amounts[recipeId] ? s.amounts : { ...s.amounts, [recipeId]: amounts },
            }
          : { open: [recipeId], shown: recipeId, expanded: true, ticks: {}, amounts: { [recipeId]: amounts }, timers: [] },
      ),
    show: (recipeId) =>
      update((s) => ({
        ...s,
        open: s.open.includes(recipeId) ? s.open : [...s.open, recipeId],
        shown: recipeId,
        amounts: s.amounts[recipeId] ? s.amounts : { ...s.amounts, [recipeId]: ONE },
      })),
    closeRecipe: (recipeId) =>
      setSession((s) => {
        if (!s) return s;
        const left = s.open.filter((x) => x !== recipeId);
        if (!left.length) return null;
        // the one before it is shown (or the next, for the first)
        const at = s.open.indexOf(recipeId);
        return { ...s, open: left, shown: s.shown === recipeId ? left[Math.max(0, at - 1)] : s.shown };
      }),
    moveRecipe: (recipeId, toIndex) =>
      update((s) => {
        const from = s.open.indexOf(recipeId);
        const to = Math.max(0, Math.min(s.open.length - 1, toIndex));
        if (from < 0 || from === to) return s;
        const open = s.open.filter((x) => x !== recipeId);
        open.splice(to, 0, recipeId);
        return { ...s, open };
      }),
    tickAll: (recipeId, ing, steps) => update((s) => ({ ...s, ticks: { ...s.ticks, [recipeId]: { ing: new Set(ing), steps: new Set(steps) } } })),
    restore: (recipeId, at, ticks, amounts) =>
      setSession((s) => {
        const base: Session = s ?? { open: [], shown: recipeId, expanded: true, ticks: {}, amounts: {}, timers: [] };
        const open = base.open.filter((x) => x !== recipeId);
        open.splice(Math.min(at, open.length), 0, recipeId);
        return { ...base, open, shown: recipeId, expanded: true, ticks: { ...base.ticks, [recipeId]: ticks }, amounts: { ...base.amounts, [recipeId]: amounts } };
      }),
    end: () => setSession(null),
    minimize: () => update((s) => (s.expanded ? { ...s, expanded: false } : s)),
    expand: () => update((s) => (s.expanded ? s : { ...s, expanded: true })),
    amountsOf: (recipeId) => (session?.open.includes(recipeId) ? (session.amounts[recipeId] ?? ONE) : undefined),
    setFactor: (recipeId, factor) => update((s) => ({ ...s, amounts: { ...s.amounts, [recipeId]: { ...(s.amounts[recipeId] ?? ONE), factor } } })),
    setPick: (recipeId, ingredientId, unit) =>
      update((s) => {
        const cur = s.amounts[recipeId] ?? ONE;
        return { ...s, amounts: { ...s.amounts, [recipeId]: { ...cur, picks: withPick(cur.picks, ingredientId, unit) } } };
      }),
    toggleTick: (recipeId, kind, id) =>
      update((s) => {
        const cur = s.ticks[recipeId] ?? noTicks();
        const next = new Set(cur[kind]);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return { ...s, ticks: { ...s.ticks, [recipeId]: { ...cur, [kind]: next } } };
      }),
    clearTicks: (recipeId) => update((s) => ({ ...s, ticks: { ...s.ticks, [recipeId]: noTicks() } })),
    startTimer: (recipeId, step, label, seconds) => {
      allowSound();
      // issue #169: the first timer asks iOS whether the app may send notifications (only a tap can)
      askForPush();
      const id = nextTimerId.current++;
      update((s) => ({ ...s, timers: [...s.timers, { id, key: newKey(), recipeId, label, step, endsAt: Date.now() + seconds * 1000 }] }));
    },
    stopTimer: (id) => update((s) => ({ ...s, timers: s.timers.filter((x) => x.id !== id) })),
    stopAllTimers: () => update((s) => ({ ...s, timers: [] })),
    timerName,
    scroll,
    restoredScroll: saved?.scroll ?? {},
  };

  return <CookContext.Provider value={cook}>{children}</CookContext.Provider>;
}
