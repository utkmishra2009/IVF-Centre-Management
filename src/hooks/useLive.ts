import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';

/**
 * Subscribes to an IndexedDB query and re-renders whenever any table it reads
 * changes — so a transaction in one module is reflected everywhere at once.
 */
export function useLive<T>(query: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: (v) => setValue(v),
      error: (e) => console.error('[useLive]', e),
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}
