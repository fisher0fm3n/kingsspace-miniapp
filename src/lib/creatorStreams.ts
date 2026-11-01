// Live streams creators broadcast from the mobile app (Ant Media).
import { LIVE_APP_URL } from "./config";

const REST = `${LIVE_APP_URL}/rest/v2`;

type Broadcast = {
  streamId?: string;
  name?: string;
  description?: string;
  status?: string;
  metaData?: string;
  [key: string]: unknown;
};

/** The JSON the broadcaster attaches: display name, thumbnail, visibility. */
type StreamMeta = {
  thumbnail?: string;
  name?: string;
  visibility?: boolean;
};

export type CreatorStream = {
  streamId: string;
  title: string;
  broadcaster: string;
  thumbnail: string;
  viewers: number;
};

async function get<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  const res = await fetch(`${REST}${path}`, { signal, cache: "no-store" });
  if (!res.ok) return null;
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : null;
}

function parseMeta(raw?: string): StreamMeta {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Ant Media reports viewers per protocol and -1 for protocols not in use, so
 * only positive counts are summed.
 */
function sumViewers(source: Record<string, unknown>) {
  return Object.entries(source).reduce((total, [key, value]) => {
    if (!key.toLowerCase().includes("viewercount") && !key.startsWith("total")) {
      return total;
    }
    return typeof value === "number" && value > 0 ? total + value : total;
  }, 0);
}

function toStream(b: Broadcast): CreatorStream {
  const meta = parseMeta(b.metaData);
  return {
    streamId: String(b.streamId),
    title: b.description || b.name || "Untitled stream",
    broadcaster: meta.name || b.name || "KingsSpace creator",
    thumbnail: meta.thumbnail || "",
    viewers: sumViewers(b),
  };
}

/**
 * Streams on air right now. Ant Media keeps finished broadcasts around, so
 * only those broadcasting and not marked private are returned - the same rule
 * as the app.
 */
export async function listCreatorStreams(signal?: AbortSignal) {
  const broadcasts = await get<Broadcast[]>("/broadcasts/list/0/200", signal);
  if (!Array.isArray(broadcasts)) return [];

  return broadcasts
    .filter(
      (b) => b?.status === "broadcasting" && parseMeta(b.metaData).visibility !== false,
    )
    .map(toStream);
}

/** One stream, or null when it has ended or never existed. */
export async function getCreatorStream(streamId: string) {
  const b = await get<Broadcast>(`/broadcasts/${encodeURIComponent(streamId)}`);
  if (!b || !b.streamId) return null;

  return { ...toStream(b), live: b.status === "broadcasting" };
}

export async function getStreamViewers(streamId: string) {
  const stats = await get<Record<string, unknown>>(
    `/broadcasts/${encodeURIComponent(streamId)}/broadcast-statistics`,
  );
  return stats ? sumViewers(stats) : null;
}

/**
 * Ant Media's own player page: WebRTC playback with HLS as the fallback.
 * Watching needs no camera or microphone, so it works in the KingsChat
 * webview too.
 */
export function streamPlayerUrl(streamId: string) {
  const params = new URLSearchParams({
    id: streamId,
    playOrder: "webrtc,hls",
    autoplay: "true",
  });
  return `${LIVE_APP_URL}/play.html?${params.toString()}`;
}
