"use client";

import { use } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getCreatorStream,
  getStreamViewers,
  streamPlayerUrl,
} from "@/lib/creatorStreams";
import { clean } from "@/lib/utils";
import { PageHeader } from "@/components/PageHeader";
import { Spinner } from "@/components/Skeletons";
import { EmptyState } from "@/components/EmptyState";
import { EyeIcon, TvIcon } from "@/components/Icons";

const VIEWERS_REFRESH_MS = 15000;
/** Checks whether the stream is still on air. */
const STATUS_REFRESH_MS = 30000;

export default function WatchStreamPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const streamId = decodeURIComponent(id);

  const stream = useQuery({
    queryKey: ["creator-stream", streamId],
    queryFn: () => getCreatorStream(streamId),
    refetchInterval: STATUS_REFRESH_MS,
  });

  const live = Boolean(stream.data?.live);

  const viewers = useQuery({
    queryKey: ["creator-stream-viewers", streamId],
    queryFn: () => getStreamViewers(streamId),
    refetchInterval: VIEWERS_REFRESH_MS,
    enabled: live,
  });

  if (stream.isLoading)
    return (
      <div>
        <PageHeader />
        <div className="flex justify-center p-10">
          <Spinner />
        </div>
      </div>
    );

  if (!stream.data || !live)
    return (
      <div>
        <PageHeader title="Live stream" />
        <div className="pt-6">
          <EmptyState
            icon={<TvIcon size={22} />}
            title="This stream has ended"
            body="The creator isn't live any more."
            action={{ label: "See who's live", href: "/streams" }}
          />
        </div>
      </div>
    );

  const count = viewers.data ?? stream.data.viewers;

  return (
    <div className="pb-8">
      <PageHeader title={clean(stream.data.broadcaster)} />

      <div className="aspect-video w-full bg-black">
        <iframe
          key={streamId}
          src={streamPlayerUrl(streamId)}
          title={clean(stream.data.title)}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          className="h-full w-full border-0"
        />
      </div>

      <div className="p-4">
        <div className="flex items-center gap-2">
          <span className="rounded bg-error px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
            LIVE
          </span>
          {count > 0 && (
            <span className="flex items-center gap-1 text-xs text-subtext">
              <EyeIcon size={13} />
              {count} watching
            </span>
          )}
        </div>
        <h1 className="mt-2 text-lg font-bold">{clean(stream.data.title)}</h1>
        <p className="text-sm text-subtext">{clean(stream.data.broadcaster)}</p>
      </div>
    </div>
  );
}
