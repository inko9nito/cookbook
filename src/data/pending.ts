// Changes on their way to the server (issue #25). A list reloaded from the server can come back before them: opening a
// page reloads data that has gone stale, and a save can take seconds (a recipe's photos upload first). Read as is, that
// list would drop a cookbook or recipe just made, or undo a change, until the next reload; a page showing it would
// flip to "not found" and back. So every list read from the server has the changes still under way laid over it, and
// those that finished while it was being read too (#38): the server can have made the list before the save and sent it
// after, so a rating given just after opening a recipe was gone from its tile until the next reload.

type Item = { id: string };

/** Replace the item with the same id, or add it at the end. */
export const upsert = <T extends Item>(list: T[], item: T): T[] =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];

export type Pending<T extends Item> = {
  /** a save (the item as saved) or a delete (null) has started */
  start: (id: string, item: T | null) => void;
  /** it has finished: the item as the server has it now, null when it's deleted, undefined when it failed */
  end: (id: string, now: T | null | undefined) => void;
  /** how many for that id are under way */
  count: (id: string) => number;
  /** a list read from the server, with the changes under way, or finished since the read began, laid over it: saved
   *  ones replaced or added, deleted ones left out */
  read: (load: () => Promise<T[]>) => Promise<T[]>;
};

export function pendingChanges<T extends Item>(): Pending<T> {
  const under = new Map<string, { item: T | null; count: number }>();
  // for each read under way, what has finished since it began
  const reads = new Set<Map<string, T | null>>();
  const lay = (list: T[], id: string, item: T | null) => (item ? upsert(list, item) : list.filter((x) => x.id !== id));
  return {
    start: (id, item) => under.set(id, { item, count: (under.get(id)?.count ?? 0) + 1 }),
    end: (id, now) => {
      if (now !== undefined) for (const finished of reads) finished.set(id, now);
      const p = under.get(id);
      if (p && p.count > 1) p.count -= 1;
      else under.delete(id);
    },
    count: (id) => under.get(id)?.count ?? 0,
    read: async (load) => {
      const finished = new Map<string, T | null>();
      reads.add(finished);
      try {
        let list = await load();
        for (const [id, item] of finished) list = lay(list, id, item);
        for (const [id, { item }] of under) list = lay(list, id, item);
        return list;
      } finally {
        reads.delete(finished);
      }
    },
  };
}
