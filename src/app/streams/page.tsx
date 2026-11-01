"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { listCreatorStreams } from "@/lib/creatorStreams";
import { clean } from "@/lib/utils";
import { PageHeader } from "@/components/PageHeader";
import { Spinner } from "@/components/Skeletons";
import { EmptyState } from "@/components/EmptyState";
import { Img } from "@/components/Img";
import { EyeIcon, TvIcon } from "@/components/Icons";

/** Who is live comes and goes; the list refreshes itself this often. */
const REFRESH_MS = 20000;

/*
 * Creators broadcasting from the mobile app right now. Live TV stations have
 * their own strip on Home; this is people.
 */
export default function StreamsPage() {
  const streams = useQuery({
    queryKey: ["creator-streams"],
    queryFn: ({ signal }) => listCreatorStreams(signal),
    refetchInterval: REFRESH_MS,
  });

  const list = streams.data ?? [];

  return (
    <div className="pb-8">
      <PageHeader title="Live now" />

      {streams.isLoading ? (
        <div className="flex justify-center p-10">
          <Spinner />
        </div>
      ) : streams.error ? (
        <div className="pt-6">
          <EmptyState
            title="Couldn't load live streams"
            body={(streams.error as Error).message}
            action={{ label: "Try again", onClick: () => streams.refetch() }}
          />
        </div>
      ) : list.length === 0 ? (
        <div className="pt-6">
          <EmptyState
            icon={<TvIcon size={22} />}
            title="No one is live right now"
            body="Creators who go live from the KingsSpace app show up here. Live TV channels are always on."
            action={{ label: "Watch Live TV", href: "/" }}
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 p-3">
          {list.map((stream) => (
            <Link
              key={stream.streamId}
              href={`/streams/${encodeURIComponent(stream.streamId)}`}
              className="block"
            >
              <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-card">
                {stream.thumbnail ? (
                  <Img src={stream.thumbnail} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-subtext">
                    <TvIcon size={26} />
                  </span>
                )}
                <span className="absolute left-2 top-2 rounded bg-error px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
                  LIVE
                </span>
                {stream.viewers > 0 && (
                  <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    <EyeIcon size={12} />
                    {stream.viewers}
                  </span>
                )}
              </div>
              <p className="mt-1.5 line-clamp-2 text-sm font-semibold">{clean(stream.title)}</p>
              <p className="truncate text-xs text-subtext">{clean(stream.broadcaster)}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
