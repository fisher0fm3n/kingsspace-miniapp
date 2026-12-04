"use client";

import { useEffect, useRef, useState } from "react";
import { Sheet } from "@/components/watch/WatchModals";
import { kingsChatPostText, kingsChatShareLink } from "@/lib/kingschatShare";
import { LinkIcon, ShareIcon } from "@/components/Icons";

/**
 * The share menu: KingsChat first, then copying the link, then the device's
 * own share sheet where the browser has one.
 *
 * KingsChat's share link must be a link the viewer taps - opened from
 * script it can land on KingsChat's login page instead - so it is a plain
 * <a>, and the sheet closes a moment after the tap rather than during it,
 * which could cancel the navigation.
 */
export function ShareSheet({
  title,
  url,
  imageUrl,
  videoUrl,
  heading = "Share",
  lead,
  onClose,
}: {
  /** What is shared: the video's or clip's title. */
  title: string;
  /** Its public KingsSpace link. */
  url: string;
  /** Picture for the KingsChat post, such as the thumbnail. */
  imageUrl?: string | null;
  /** The video file for the KingsChat post; used instead of the picture. */
  videoUrl?: string | null;
  heading?: string;
  /** The words before the link in the post, e.g. "Watch on KingsSpace". */
  lead?: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kingsChatLink = kingsChatShareLink({
    text: kingsChatPostText(title, url, lead),
    imageUrl,
    videoUrl,
  });
  const canShareNatively = typeof navigator !== "undefined" && typeof navigator.share === "function";

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  const closeSoon = () => {
    closeTimer.current = setTimeout(onClose, 400);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt("Copy this link", url);
    }
  };

  const shareNatively = () => {
    navigator.share({ title, url }).catch(() => {});
    onClose();
  };

  const rowClass = "flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-card active:bg-card";

  return (
    <Sheet title={heading} onClose={onClose}>
      <div className="flex flex-col">
        <a href={kingsChatLink} onClick={closeSoon} className={rowClass}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white">
            <img src="/kingschat-logo.png" alt="" className="h-7 w-7 object-contain" />
          </span>
          <span className="flex flex-col">
            <span className="font-semibold">Share on KingsChat</span>
            <span className="text-sm text-subtext">Post it to your KingsChat timeline</span>
          </span>
        </a>

        <button type="button" onClick={copy} className={rowClass}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card">
            <LinkIcon size={20} />
          </span>
          <span className="flex flex-col">
            <span className="font-semibold">{copied ? "Link copied" : "Copy link"}</span>
            <span className="text-sm text-subtext break-all">{url}</span>
          </span>
        </button>

        {canShareNatively ? (
          <button type="button" onClick={shareNatively} className={rowClass}>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card">
              <ShareIcon size={20} />
            </span>
            <span className="flex flex-col">
              <span className="font-semibold">More options</span>
              <span className="text-sm text-subtext">Send with another app</span>
            </span>
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}
