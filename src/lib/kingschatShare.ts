// src/lib/kingschatShare.ts

/**
 * Share to the KingsChat timeline.
 *
 * KingsChat's share link opens KingsChat with a new timeline post already
 * filled in; the user reviews it and taps Post. No API key: the post travels
 * in the query string. Rules from KingsChat's docs:
 * - `post_body` is always sent, even with media - a post can't go out
 *   without text.
 * - At most one media item: an image or a video, never both. A video is
 *   attached whenever there is one (KingsChat makes its thumbnail from the
 *   first frame); the image stands in where there isn't, as for a channel.
 * - Values percent-encoded - URLSearchParams does it, `+` and `&` included.
 * - Media must be a public https address that stays up: KingsChat shows the
 *   file from that address, it doesn't copy it.
 * - Render it as a link the user taps. Navigating to it from script can open
 *   KingsChat's login page in the browser instead of the KingsChat app.
 *
 * A link that breaks a rule opens KingsChat with no post and no error.
 */

const SHARE_URL = "https://kingschat.online/integrations/share-on-timeline";

/** Long titles are cut, so the post stays under the user's character limit. */
const MAX_TITLE = 180;

export type KingsChatPost = {
  text: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
};

/** A media address KingsChat can fetch, or "" when there isn't one. */
export function publicMediaUrl(url?: string | null): string {
  const value = String(url ?? "")
    .trim()
    // The old CloudFront host is gone; the same files live here.
    .replace("d3c5pcohbexzc4.cloudfront.net", "cdnvideos.ceflix.org")
    .replace(/^http:\/\//i, "https://")
    // A space in a file name is legal on the CDN but not in a URL.
    .replace(/ /g, "%20");

  return /^https:\/\/\S+$/i.test(value) ? value : "";
}

/**
 * The video file to attach to a KingsChat post: KingsChat plays MP4 (H.264)
 * from a public address, so the MP4 rendition nearest 720p - sharp enough,
 * light enough on mobile data - else the video's main MP4. Never a live
 * stream or an HLS playlist (.m3u8), which KingsChat can't attach.
 */
export function shareVideoUrl(video: any): string {
  if (!video || String(video.isLive ?? "0") === "1") return "";

  const isMp4 = (url: unknown) => /\.mp4(?:$|[?#])/i.test(String(url ?? ""));
  const renditions: { url: string; height: number }[] = (Array.isArray(video.qualities) ? video.qualities : [])
    .filter((q: any) => q && isMp4(q.url))
    .map((q: any) => ({ url: String(q.url), height: Number(q.height) || 0 }))
    .sort((a: { height: number }, b: { height: number }) => a.height - b.height);

  const sized = renditions.filter((q) => q.height > 0);
  const pick = [...sized].reverse().find((q) => q.height <= 720) ?? sized[0] ?? renditions[0];
  if (pick) return publicMediaUrl(pick.url);

  for (const url of [video.url, video.ios_url]) {
    if (isMp4(url)) return publicMediaUrl(url);
  }

  return "";
}

/** "Title" + a blank line + "Watch on KingsSpace: <link>". */
export function kingsChatPostText(title: string, link: string, lead = "Watch on KingsSpace"): string {
  const clean = String(title ?? "").replace(/\s+/g, " ").trim();
  const short = clean.length > MAX_TITLE ? `${clean.slice(0, MAX_TITLE - 1).trimEnd()}…` : clean;

  return short ? `${short}\n\n${lead}: ${link}` : `${lead}: ${link}`;
}

export function kingsChatShareLink({ text, imageUrl, videoUrl }: KingsChatPost): string {
  const params = new URLSearchParams({ post_body: text });
  const image = publicMediaUrl(imageUrl);
  const video = publicMediaUrl(videoUrl);

  if (video) params.set("video_url", video);
  else if (image) params.set("image_url", image);

  return `${SHARE_URL}?${params}`;
}
