import { useLayoutEffect, useState } from 'react';

// Keep layout controls usable even when browser storage is blocked or full.
export function useLayoutPreference<T extends boolean | number>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(fallback);

  useLayoutEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
      if (typeof saved === typeof fallback) setValue(saved);
    } catch { /* Use the default layout. */ }
  }, [key, fallback]);

  function save(next: T) {
    setValue(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch { /* Keep the in-memory preference. */ }
  }

  return [value, save] as const;
}
