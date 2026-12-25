/*
  A Preact hook that re-runs a database query whenever the data it reads changes.
  Save a fill-up on one screen and every screen showing fuel data updates by itself.
*/
import { liveQuery } from 'dexie';
import { useEffect, useState } from 'preact/hooks';

export function useLive<T>(query: () => Promise<T>, deps: unknown[], initial: T): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: setValue,
      error: (err) => console.error('Database query failed', err),
    });
    return () => subscription.unsubscribe();
  }, deps);
  return value;
}
