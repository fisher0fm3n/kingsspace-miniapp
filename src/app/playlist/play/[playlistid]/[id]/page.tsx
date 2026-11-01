"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getPlaylist, getVideo } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  buildQualityList,
  getPreferredQuality,
  resolveInitialQuality,
} from "@/lib/quality";
import { channelThumb, clean, timeAgo, videoThumb, videoTitle, videoUrl } from "@/lib/utils";
import { publicViewCountLabel } from "@/lib/views";
import { HlsVideo } from "@/components/HlsVideo";
import { Img } from "@/components/Img";
import { Spinner } from "@/components/Skeletons";
import { AutoplayIcon, BackIcon, PlayIcon } from "@/components/Icons";

/** The playlist record sits under `playlist`, with the videos beside it. */
function playlistTitle(data: any) {
  return clean(data?.playlist?.playlist_title || data?.title);
}

/** Shared with the watch page, so the choice follows the viewer around. */
const AUTOPLAY_KEY = "kingsspace.watch.autoplay";

/*
 * Plays a playlist in order: the current video on top, the playlist below
 * with the current one marked, and the next one starting when this ends.
 * Likes, comments and sharing stay on the video's own page, one tap away.
 */
export default function PlaylistPlayerPage({
  params,
}: {
  params: Promise<{ playlistid: string; id: string }>;
}) {
  const { playlistid, id } = use(params);
  const router = useRouter();
  const { token } = useAuth();
  const queueRef = useRef<HTMLDivElement>(null);

  const [autoplay, setAutoplay] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem(AUTOPLAY_KEY);
    if (stored != null) setAutoplay(stored === "true");
  }, []);

  const toggleAutoplay = () =>
    setAutoplay((value) => {
      const next = !value;
      try {
        localStorage.setItem(AUTOPLAY_KEY, String(next));
      } catch {
        /* storage blocked - the choice just won't persist */
      }
      return next;
    });

  const playlist = useQuery({
    queryKey: ["playlist", playlistid, token],
    queryFn: () => getPlaylist(playlistid, token || null),
  });

  const video = useQuery({
    queryKey: ["video", id, token],
    queryFn: () => getVideo(id, token || null),
  });

  const videos: any[] = useMemo(
    () => (Array.isArray(playlist.data?.videos) ? playlist.data.videos : []),
    [playlist.data],
  );
  const index = videos.findIndex((v) => String(v.id) === String(id));
  const previous = index > 0 ? videos[index - 1] : null;
  const next = index >= 0 && index < videos.length - 1 ? videos[index + 1] : null;

  const details = video.data?.video;
  const src = useMemo(() => {
    if (!details) return "";
    const qualities = buildQualityList(details, videoUrl(details));
    return resolveInitialQuality(qualities, getPreferredQuality())?.url || videoUrl(details);
  }, [details]);

  const go = (target: any) =>
    router.replace(`/playlist/play/${playlistid}/${target.id}`);

  // Keep the current item centred in the queue as the playlist advances.
  // Scrolls only the queue: scrollIntoView would move the page as well.
  useEffect(() => {
    const box = queueRef.current;
    const current = box?.querySelector<HTMLElement>("[data-current]");
    if (!box || !current) return;
    box.scrollTop = current.offsetTop - box.clientHeight / 2 + current.clientHeight / 2;
  }, [index, videos.length]);

  const title = details ? videoTitle(details) : "";
  const channelId = details?.channel_id;

  return (
    <div className="pb-8">
      {/* Player */}
      <div className="sticky top-0 z-20 aspect-video w-full bg-black">
        {video.isLoading ? (
          <div className="flex h-full items-center justify-center">
            <Spinner />
          </div>
        ) : src ? (
          <HlsVideo
            key={id}
            src={src}
            poster={clean(details?.thumbnail)}
            controls
            playsInline
            onEnded={() => {
              if (autoplay && next) go(next);
            }}
            className="h-full w-full bg-black"
          />
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-subtext">
            {(video.error as Error)?.message || "This video can't be played."}
          </div>
        )}
        <button
          onClick={() => router.back()}
          aria-label="Back"
          className="absolute left-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white"
        >
          <BackIcon size={20} />
        </button>
      </div>

      {/* The video */}
      {details && (
        <div className="px-4 pt-3">
          <h1 className="text-base font-bold leading-snug">{title}</h1>
          <p className="mt-1 text-xs text-subtext">
            {[publicViewCountLabel(details.numOfViews), timeAgo(details.uploadtime)]
              .filter(Boolean)
              .join(" · ")}
          </p>

          <div className="mt-3 flex items-center gap-3">
            <Link
              href={channelId ? `/channel/${channelId}` : "#"}
              className="flex min-w-0 flex-1 items-center gap-2.5"
            >
              <Img
                src={channelThumb(details)}
                alt=""
                className="h-9 w-9 shrink-0 rounded-full bg-card object-cover"
              />
              <span className="truncate text-sm font-semibold">{clean(details.channel)}</span>
            </Link>
            <Link
              href={`/watch/${id}`}
              className="shrink-0 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-semibold"
            >
              Comments & more
            </Link>
          </div>
        </div>
      )}

      {/* The playlist */}
      <section className="mx-4 mt-4 overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0 flex-1">
            <Link href={`/playlist/${playlistid}`} className="block truncate font-bold">
              {playlistTitle(playlist.data) || "Playlist"}
            </Link>
            <p className="text-xs text-subtext">
              {index >= 0 ? `${index + 1} / ${videos.length}` : `${videos.length} videos`}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleAutoplay}
            aria-pressed={autoplay}
            className="flex shrink-0 items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold"
          >
            <AutoplayIcon size={15} />
            <span style={{ color: autoplay ? "var(--primary)" : undefined }}>
              Autoplay {autoplay ? "on" : "off"}
            </span>
          </button>
        </div>

        <div className="flex gap-2 border-b border-border px-4 py-2.5">
          <button
            type="button"
            disabled={!previous}
            onClick={() => previous && go(previous)}
            className="flex-1 rounded-lg border border-border py-2 text-sm font-semibold disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={!next}
            onClick={() => next && go(next)}
            className="flex-1 rounded-lg bg-primary py-2 text-sm font-bold text-white disabled:opacity-40"
          >
            Next
          </button>
        </div>

        {playlist.isLoading ? (
          <div className="flex justify-center p-6">
            <Spinner />
          </div>
        ) : (
          <div ref={queueRef} className="relative max-h-[50vh] overflow-y-auto py-1">
            {videos.map((v, i) => {
              const current = i === index;
              return (
                <button
                  key={`${v.id}-${i}`}
                  type="button"
                  data-current={current ? "" : undefined}
                  onClick={() => !current && go(v)}
                  className={`flex w-full items-center gap-3 px-3 py-2 text-left ${
                    current ? "bg-background" : "active:bg-background"
                  }`}
                >
                  <span className="w-5 shrink-0 text-center text-xs text-subtext">
                    {current ? <PlayIcon size={12} /> : i + 1}
                  </span>
                  <div className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-background">
                    <Img backdrop src={videoThumb(v)} alt="" className="h-full w-full" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`line-clamp-2 text-sm ${current ? "font-bold text-primary" : "font-medium"}`}
                    >
                      {videoTitle(v)}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-subtext">{clean(v.channel)}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
