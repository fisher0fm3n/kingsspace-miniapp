import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * false on the server and during hydration, true afterwards.
 *
 * Pages render inside the root loading.tsx Suspense boundary, which React
 * hydrates after the layout's effects have run. QueryProvider restores the
 * persisted feed cache (home, collections, live-stations…) in such an effect,
 * so without this a page's first client render already has cached data while
 * the server HTML shows the loading state — a hydration mismatch that makes
 * React throw away the server HTML and re-render the page. Pages that read
 * persisted queries treat `!hydrated` as loading for that one render.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
