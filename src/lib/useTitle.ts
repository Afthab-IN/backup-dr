import { useEffect } from 'react';

/** Sets the document title for the current view. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Backup + DR Readiness`;
  }, [title]);
}
