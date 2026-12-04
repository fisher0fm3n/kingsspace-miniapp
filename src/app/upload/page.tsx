"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getUserChannels } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useIsKingsChatWebView } from "@/lib/kcwebview";
import { moderateFields } from "@/lib/moderation";
import { channelAvatar, clean } from "@/lib/utils";
import { PageHeader } from "@/components/PageHeader";
import { Spinner } from "@/components/Skeletons";
import { Img } from "@/components/Img";
import { UploadIcon, ImageIcon } from "@/components/Icons";
import { ImageCropper } from "@/components/ImageCropper";

type UploadStatus = "idle" | "uploading" | "done" | "failed";

/** Sends a multipart form through the upload proxy with progress. */
function postForm(
  url: string,
  form: FormData,
  opts: { onProgress?: (pct: number) => void; signal?: AbortSignal } = {},
): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    // XHR gives real upload progress, which fetch cannot.
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && opts.onProgress)
        opts.onProgress(Math.round((ev.loaded * 100) / ev.total));
    };
    xhr.onload = () => {
      let json: any = null;
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        json = null;
      }
      resolve({ status: xhr.status, json });
    };
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new DOMException("aborted", "AbortError"));
    opts.signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(form);
  });
}

export default function UploadPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { token, isLoggedIn, loading } = useAuth();
  // Inside the KingsChat webview, uploads must come from Gallery/Files only —
  // direct camera capture is a host-side capability KingsChat has not granted.
  const inKcWebView = useIsKingsChatWebView();

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [channelId, setChannelId] = useState("");
  const [privacy, setPrivacy] = useState<"public" | "private">("public");
  const [isShort, setIsShort] = useState(false);

  // Thumbnail (required by the backend). "auto" follows the video type — 9:16
  // for clips, 16:9 otherwise — and either orientation can be chosen outright.
  const [thumbDataUrl, setThumbDataUrl] = useState("");
  const [thumbOrientation, setThumbOrientation] = useState<
    "auto" | "landscape" | "portrait"
  >("auto");
  const isPortraitThumb =
    thumbOrientation === "auto" ? isShort : thumbOrientation === "portrait";
  const thumbnailAspectRatio = isPortraitThumb ? 9 / 16 : 16 / 9;
  const thumbnailOutputSize = isPortraitThumb
    ? { width: 1080, height: 1920 }
    : { width: 1280, height: 720 };
  // Raw image handed to the cropper, and frames auto-grabbed from the video.
  const [rawThumbImage, setRawThumbImage] = useState("");
  const [showCropper, setShowCropper] = useState(false);
  const [generatedThumbs, setGeneratedThumbs] = useState<string[]>([]);
  // Source dimensions, so the API can cap the encoding ladder at the source
  // resolution (a 720p upload is never encoded up to 1080p).
  const [sourceSize, setSourceSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const [contentRating, setContentRating] = useState<"general" | "16+">(
    "general",
  );
  const [declared, setDeclared] = useState(false);
  const [progress, setProgress] = useState(0);
  /** True while publishing (sending the details). */
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  // The file transfer itself, which starts as soon as a video is chosen so
  // it runs while the rest of the form is filled in.
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>("idle");
  const [uploadError, setUploadError] = useState("");
  const uploadIdRef = useRef<string | null>(null);
  const uploadPromiseRef = useRef<Promise<string | null> | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const publishedRef = useRef(false);
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const videoRef = useRef<HTMLInputElement>(null);
  const thumbRef = useRef<HTMLInputElement>(null);

  const {
    data: channels = [],
    isLoading,
    isFetching,
    isSuccess,
  } = useQuery({
    queryKey: ["user-channels", token],
    queryFn: () => getUserChannels(token),
    enabled: isLoggedIn,
  });

  useEffect(() => {
    if (!channelId && channels.length) setChannelId(String(channels[0].id));
  }, [channels, channelId]);

  // You can't upload without a channel — send first-time creators straight to
  // channel creation once we've confirmed (fetch settled) they have none.
  useEffect(() => {
    if (isLoggedIn && isSuccess && !isFetching && channels.length === 0) {
      router.replace("/studio/createchannel");
    }
  }, [isLoggedIn, isSuccess, isFetching, channels.length, router]);

  const videoPreview = useMemo(
    () => (videoFile ? URL.createObjectURL(videoFile) : ""),
    [videoFile],
  );
  useEffect(
    () => () => {
      if (videoPreview) URL.revokeObjectURL(videoPreview);
    },
    [videoPreview],
  );

  // Read a chosen image file and hand it to the cropper.
  const pickThumbFile = (file: File) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        setRawThumbImage(reader.result);
        setShowCropper(true);
      }
    };
    reader.readAsDataURL(file);
  };

  // Grab a few frames from the chosen video to offer as ready-made thumbnails,
  // and record the source dimensions. The first frame becomes the default
  // thumbnail so publishing never fails for lack of one.
  const generateThumbnailsFromVideo = (file: File) => {
    try {
      const url = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.src = url;
      video.muted = true;
      video.addEventListener("loadedmetadata", () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          setSourceSize({ width: video.videoWidth, height: video.videoHeight });
        }
        const duration = video.duration;
        if (!duration || !Number.isFinite(duration)) {
          URL.revokeObjectURL(url);
          return;
        }
        const captureTimes = [0.1, 0.3, 0.6, 0.8].map((p) =>
          Math.min(duration * p, duration - 0.1),
        );
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        const images: string[] = [];
        const captureAtIndex = (idx: number) => {
          if (!ctx) {
            URL.revokeObjectURL(url);
            return;
          }
          if (idx >= captureTimes.length) {
            URL.revokeObjectURL(url);
            setGeneratedThumbs(images);
            setThumbDataUrl((prev) => prev || images[0] || "");
            return;
          }
          video.currentTime = captureTimes[idx];
          video.onseeked = () => {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            images.push(canvas.toDataURL("image/jpeg", 0.8));
            captureAtIndex(idx + 1);
          };
        };
        captureAtIndex(0);
      });
    } catch {
      // Frame grabbing is best-effort; a custom thumbnail is always available.
    }
  };

  const cancelUpload = (id: string | null) => {
    const t = tokenRef.current;
    if (!id || !t) return;
    const form = new FormData();
    form.append("token", t);
    form.append("upload_id", id);
    fetch("/api/upload?action=cancel", { method: "POST", body: form }).catch(
      () => {},
    );
  };

  /**
   * Sends the chosen file straight away, while the form is still being
   * filled in. Publishing later only has to send the details.
   */
  const startBackgroundUpload = (file: File): Promise<string | null> => {
    if (!token) {
      setUploadStatus("failed");
      setUploadError("Sign in to upload a video.");
      return Promise.resolve(null);
    }

    // A previous file still transferring, or already stored, is dropped so
    // only the latest one can be published.
    uploadAbortRef.current?.abort();
    cancelUpload(uploadIdRef.current);
    uploadIdRef.current = null;

    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setUploadStatus("uploading");
    setUploadError("");
    setProgress(0);

    const form = new FormData();
    form.append("token", token);
    form.append("file", file, file.name);

    const promise = postForm("/api/upload?action=start", form, {
      signal: controller.signal,
      onProgress: setProgress,
    })
      .then(({ status, json }) => {
        const id = json?.data?.upload_id;
        if (status < 200 || status >= 300 || json?.status === false || !id) {
          throw new Error(json?.message || `Upload failed (${status}).`);
        }
        uploadIdRef.current = String(id);
        setUploadStatus("done");
        setProgress(100);
        return String(id);
      })
      .catch((err) => {
        // Replaced by a newer file: not an error worth showing.
        if (controller.signal.aborted) return null;
        setUploadStatus("failed");
        setUploadError(
          err?.message === "network"
            ? "Upload failed. Please check your connection and choose the video again."
            : err?.message || "Upload failed. Please choose the video again.",
        );
        return null;
      });

    uploadPromiseRef.current = promise;
    return promise;
  };

  const pickVideo = (file: File) => {
    setVideoFile(file);
    generateThumbnailsFromVideo(file);
    void startBackgroundUpload(file);
  };

  // Leaving with an unpublished file: stop the transfer and let the server
  // drop what it already has, so abandoned videos do not pile up.
  useEffect(
    () => () => {
      uploadAbortRef.current?.abort();
      if (!publishedRef.current) cancelUpload(uploadIdRef.current);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!videoFile) return setError("Please choose a video file.");
    if (uploadStatus === "failed")
      return setError(
        uploadError || "The video upload failed. Please choose the video again.",
      );
    if (!name.trim()) return setError("Please enter a title.");
    if (!channelId) return setError("Please select a channel to upload to.");
    if (!thumbDataUrl)
      return setError(
        "Please add a thumbnail — pick a frame or upload and crop your own.",
      );
    if (!declared)
      return setError(
        "Please confirm your video follows the Content Rules and is suitable for viewers aged 16+.",
      );

    // First-line objectionable-content screen on title/description/tags.
    // Backend moderation + the report queue remain authoritative.
    const screened = moderateFields({
      title: name,
      description,
      tags,
    });
    if (!screened.ok) return setError(screened.message);

    setUploading(true);

    try {
      // Usually already done by now. If the file is still transferring, wait
      // for it rather than making the uploader come back later.
      let id = uploadIdRef.current;
      if (!id && uploadPromiseRef.current) id = await uploadPromiseRef.current;
      if (!id) {
        setError(
          uploadError ||
            "The video upload did not finish. Please choose the video again.",
        );
        return;
      }

      const form = new FormData();
      form.append("token", token);
      form.append("upload_id", id);
      form.append("video_title", name.trim());
      form.append("description", description.trim());
      form.append("tags", tags.trim());
      form.append("startDate", Math.floor(Date.now() / 1000).toString());
      form.append("privacy", privacy);
      form.append("channel", channelId);
      form.append("is_short", isShort ? "yes" : "no");
      // Uploader-declared audience rating. KingsChat's App Store rating is 16+,
      // so nothing above "16+" can be declared or published.
      form.append("content_rating", contentRating);
      form.append("age_declaration", "16plus_confirmed");
      // The backend requires a thumbnail and reads it with file_get_contents(),
      // which accepts a base64 data URL via PHP's data:// stream wrapper.
      form.append("thumbnail", thumbDataUrl);
      if (sourceSize) {
        form.append("source_width", String(sourceSize.width));
        form.append("source_height", String(sourceSize.height));
      }

      const { status, json } = await postForm(
        "/api/upload?action=publish",
        form,
      );

      if (status >= 200 && status < 300 && json?.status !== false) {
        publishedRef.current = true;
        // The channel page is cached (5-min staleTime) — often from landing on
        // it right after creating the channel — so without this it showed the
        // old, empty video list. Remove (not just invalidate) so it loads fresh
        // instead of flashing the stale list first.
        qc.removeQueries({ queryKey: ["channel", String(channelId)] });
        qc.removeQueries({ queryKey: ["user-videos"] });
        router.replace(`/channel/${channelId}`);
        return;
      }

      // The stored file is gone (cancelled, already used, or expired): the
      // only way forward is to choose the video again.
      if (status === 404) {
        uploadIdRef.current = null;
        setUploadStatus("failed");
      }
      setError(json?.message || `Publishing failed (${status}).`);
    } catch {
      setError("Publishing failed. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  if (!loading && !isLoggedIn)
    return (
      <div>
        <PageHeader title="Upload" />
        <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-card text-3xl">
            🎬
          </span>
          <h1 className="text-xl font-bold">Upload to KingsSpace</h1>
          <p className="max-w-xs text-sm text-subtext">
            Sign in to upload videos and manage your channels.
          </p>
          <Link
            href="/login"
            className="rounded-xl bg-primary px-6 py-3 font-bold text-white"
          >
            Log in
          </Link>
        </div>
      </div>
    );

  return (
    <div className="pb-10">
      <PageHeader title="Upload video" />
      <form onSubmit={submit} className="space-y-4 p-4">
        {/* Video picker */}
        <button
          type="button"
          onClick={() => videoRef.current?.click()}
          className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-card"
        >
          {videoPreview ? (
            <video
              src={videoPreview}
              className="h-full w-full object-contain"
              muted
              playsInline
            />
          ) : (
            <span className="flex flex-col items-center gap-2 text-subtext">
              <UploadIcon size={30} />
              <span className="text-sm font-semibold">
                {inKcWebView
                  ? "Choose a video from Gallery or Files"
                  : "Tap to choose a video"}
              </span>
            </span>
          )}
          {/* No `capture` attribute and no getUserMedia anywhere in this app:
              uploads come from Gallery/Files pickers only. Direct camera
              capture is intentionally not requested — inside the KingsChat
              webview it requires host-side consent that is not granted. */}
          <input
            ref={videoRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) pickVideo(f);
            }}
          />
        </button>
        {inKcWebView && !videoFile && (
          <p className="-mt-2 text-xs text-subtext">
            Camera capture isn&apos;t available inside KingsChat — pick an
            existing video from your Gallery or Files.
          </p>
        )}
        {videoFile && (
          <div className="-mt-2 space-y-1.5">
            <p className="truncate text-xs text-subtext">{videoFile.name}</p>

            {uploadStatus === "uploading" && (
              <>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-card">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-xs text-subtext">
                  Uploading… {progress}% — keep filling in the details, you can
                  publish as soon as it finishes.
                </p>
              </>
            )}
            {uploadStatus === "done" && (
              <p className="text-xs font-semibold text-primary">
                Video uploaded — ready to publish.
              </p>
            )}
            {uploadStatus === "failed" && (
              <p className="text-xs text-error">
                {uploadError}{" "}
                <button
                  type="button"
                  onClick={() => startBackgroundUpload(videoFile)}
                  className="font-semibold underline"
                >
                  Retry
                </button>
              </p>
            )}
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-sm font-semibold">Title</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Add a title"
            className="w-full rounded-xl border border-border bg-card px-4 py-3 text-sm outline-none placeholder:text-subtext"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold">
            Description
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Tell viewers about your video"
            rows={3}
            className="w-full resize-none rounded-xl border border-border bg-card px-4 py-3 text-sm outline-none placeholder:text-subtext"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold">Channel</label>
          {isLoading ? (
            <div className="rounded-xl border border-border bg-card px-4 py-3">
              <Spinner size={16} />
            </div>
          ) : channels.length === 0 ? (
            <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-subtext">
              You need a channel first.{" "}
              <Link
                href="/studio/createchannel"
                className="font-semibold text-primary"
              >
                Create one
              </Link>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
              {(() => {
                const c = channels.find(
                  (x: any) => String(x.id) === channelId,
                );
                return c ? (
                  <Img
                    src={channelAvatar(c)}
                    alt=""
                    className="h-8 w-8 shrink-0 rounded-full bg-card2 object-cover"
                  />
                ) : null;
              })()}
              <select
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                className="flex-1 bg-transparent py-1 text-sm outline-none"
              >
                {channels.map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {clean(c.channel)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold">
            Tags (comma separated)
          </label>
          <input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="news, music, teaching"
            className="w-full rounded-xl border border-border bg-card px-4 py-3 text-sm outline-none placeholder:text-subtext"
          />
        </div>

        {/* Thumbnail (required) */}
        <div>
          <label className="mb-1.5 block text-sm font-semibold">Thumbnail</label>

          {/* Orientation */}
          <div className="mb-2 flex gap-2">
            {(
              [
                { v: "auto", label: "Auto" },
                { v: "landscape", label: "Landscape 16:9" },
                { v: "portrait", label: "Portrait 9:16" },
              ] as const
            ).map((o) => (
              <button
                type="button"
                key={o.v}
                onClick={() => setThumbOrientation(o.v)}
                className="flex-1 rounded-xl border px-2 py-2 text-xs font-semibold"
                style={{
                  borderColor:
                    thumbOrientation === o.v
                      ? "var(--primary)"
                      : "var(--border)",
                  color:
                    thumbOrientation === o.v
                      ? "var(--primary)"
                      : "var(--subtext)",
                }}
              >
                {o.label}
              </button>
            ))}
          </div>

          {/* Preview at the selected shape */}
          <button
            type="button"
            onClick={() => thumbRef.current?.click()}
            className="relative mx-auto flex items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-card"
            style={{
              aspectRatio: thumbnailAspectRatio,
              width: isPortraitThumb ? 140 : 240,
              maxWidth: "100%",
            }}
          >
            {thumbDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={thumbDataUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="flex flex-col items-center gap-1.5 text-subtext">
                <ImageIcon size={22} />
                <span className="text-xs font-semibold">Add thumbnail</span>
                <span className="text-[10px]">
                  {isPortraitThumb ? "9:16" : "16:9"}
                </span>
              </span>
            )}
          </button>

          {/* Actions */}
          <div className="mt-2 flex items-center justify-center gap-4 text-xs">
            <button
              type="button"
              onClick={() => thumbRef.current?.click()}
              className="font-semibold text-primary"
            >
              {thumbDataUrl ? "Upload a different image" : "Upload an image"}
            </button>
            {thumbDataUrl && (
              <button
                type="button"
                onClick={() => {
                  setRawThumbImage(thumbDataUrl);
                  setShowCropper(true);
                }}
                className="font-semibold text-primary"
              >
                Re-crop
              </button>
            )}
          </div>

          {/* Frames grabbed from the video */}
          {generatedThumbs.length > 0 && (
            <div className="mt-3">
              <p className="mb-1.5 text-xs text-subtext">
                Or pick a frame from your video:
              </p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {generatedThumbs.map((frame, i) => (
                  <button
                    type="button"
                    key={i}
                    onClick={() => {
                      setRawThumbImage(frame);
                      setShowCropper(true);
                    }}
                    className="relative h-12 w-20 shrink-0 overflow-hidden rounded-lg border"
                    style={{
                      borderColor:
                        thumbDataUrl === frame
                          ? "var(--primary)"
                          : "var(--border)",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={frame}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          <input
            ref={thumbRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) pickThumbFile(f);
              e.target.value = "";
            }}
          />
        </div>

        {/* Type + privacy */}
        <div>
          <label className="mb-1.5 block text-sm font-semibold">Type</label>
          <div className="flex gap-2">
            {[
              { label: "Video", v: false },
              { label: "Clip", v: true },
            ].map((o) => (
              <button
                type="button"
                key={o.label}
                onClick={() => setIsShort(o.v)}
                className="flex-1 rounded-xl border px-4 py-2 text-sm font-semibold"
                style={{
                  borderColor:
                    isShort === o.v ? "var(--primary)" : "var(--border)",
                  color: isShort === o.v ? "var(--primary)" : "var(--subtext)",
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold">Privacy</label>
          <div className="flex gap-2">
            {(["public", "private"] as const).map((p) => (
              <button
                type="button"
                key={p}
                onClick={() => setPrivacy(p)}
                className="flex-1 rounded-xl border px-4 py-2 text-sm font-semibold capitalize"
                style={{
                  borderColor:
                    privacy === p ? "var(--primary)" : "var(--border)",
                  color: privacy === p ? "var(--primary)" : "var(--subtext)",
                }}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Audience / content rating — KingsChat's App Store rating is 16+,
            so this is the highest rating that can be published. */}
        <div>
          <label className="mb-1.5 block text-sm font-semibold">
            Audience rating
          </label>
          <div className="flex gap-2">
            {(
              [
                { v: "general", label: "General audience" },
                { v: "16+", label: "16+ themes" },
              ] as const
            ).map((o) => (
              <button
                type="button"
                key={o.v}
                onClick={() => setContentRating(o.v)}
                className="flex-1 rounded-xl border px-4 py-2 text-sm font-semibold"
                style={{
                  borderColor:
                    contentRating === o.v ? "var(--primary)" : "var(--border)",
                  color:
                    contentRating === o.v ? "var(--primary)" : "var(--subtext)",
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-subtext">
            Content rated above 16+ (adult, graphic or explicit material) is
            not allowed on KingsSpace.
          </p>
        </div>

        <label className="flex items-start gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <input
            type="checkbox"
            checked={declared}
            onChange={(e) => setDeclared(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]"
          />
          <span className="text-xs text-subtext">
            I confirm this video, its thumbnail, title, description and tags
            follow the{" "}
            <Link href="/legal/terms" className="font-semibold text-primary">
              Content Rules
            </Link>{" "}
            and are suitable for viewers aged 16 and over. Content that breaks
            these rules will be removed and may lead to account termination.
          </span>
        </label>

        {error && <p className="text-sm text-error">{error}</p>}

        <button
          type="submit"
          disabled={channels.length === 0 || uploading}
          className="w-full rounded-xl bg-primary py-3 font-bold text-white disabled:opacity-60"
        >
          {uploading
            ? uploadStatus === "uploading"
              ? `Finishing upload… ${progress}%`
              : "Publishing…"
            : uploadStatus === "uploading"
              ? "Publish when upload finishes"
              : "Publish"}
        </button>
      </form>

      {showCropper && rawThumbImage && (
        <ImageCropper
          src={rawThumbImage}
          aspectRatio={thumbnailAspectRatio}
          output={thumbnailOutputSize}
          title="Crop thumbnail"
          hint="Drag to reposition, pinch or scroll to zoom. The frame is locked to the selected orientation."
          onCancel={() => setShowCropper(false)}
          onApply={(dataUrl) => {
            setThumbDataUrl(dataUrl);
            setShowCropper(false);
          }}
        />
      )}
    </div>
  );
}
