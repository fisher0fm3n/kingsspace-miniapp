"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * A thin bar across the top that starts the moment an in-app link is tapped
 * and clears when the new route renders.
 *
 * Opening a dynamic route (a video, channel, playlist…) needs a server round
 * trip before the App Router changes anything on screen. On a slow connection
 * that is seconds of a tap appearing to do nothing. The route-level
 * loading.tsx covers taps whose prefetch already landed; this covers the rest.
 */
export function NavProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const timers = useRef<number[]>([]);

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setVisible(false);
  };

  // The new route rendered.
  useEffect(clear, [pathname, searchParams]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // Capture phase: runs before Next's <Link> handler calls preventDefault.
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return;
      const target = e.target as Element | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      // A button inside a link card (e.g. a category chip) handles its own
      // click and usually stops the navigation.
      const button = target?.closest?.("button, [role=button]");
      if (button && anchor.contains(button)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      )
        return; // same page (or a #hash jump)

      clear();
      // Wait a beat so instant (prefetched) navigations don't flash a bar.
      timers.current.push(window.setTimeout(() => setVisible(true), 120));
      // Never leave it running if the navigation was cancelled or failed.
      timers.current.push(window.setTimeout(clear, 20_000));
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", clear);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", clear);
      timers.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  if (!visible) return null;
  return (
    <div
      role="progressbar"
      aria-label="Loading"
      className="nav-progress fixed left-1/2 top-0 z-[200] h-[3px] w-full max-w-[480px] -translate-x-1/2 overflow-hidden"
    >
      <span className="nav-progress-bar block h-full w-2/5 bg-primary" />
    </div>
  );
}
