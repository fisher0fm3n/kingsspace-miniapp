"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getChannelCategories,
  getUserChannel,
  updateChannel,
  updateChannelCover,
  updateChannelThumbnail,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { moderateFields } from "@/lib/moderation";
import { channelAvatar, clean, fixCdn } from "@/lib/utils";
import { PageHeader } from "@/components/PageHeader";
import { Spinner } from "@/components/Skeletons";
import { ImageIcon } from "@/components/Icons";
import { ImageCropper } from "@/components/ImageCropper";

// Channel image shapes, matching the RN app (expo-image-picker allowsEditing):
// a square avatar/thumbnail and a 16:9 cover.
const THUMB_ASPECT = 1;
const THUMB_OUTPUT = { width: 720, height: 720 };
const COVER_ASPECT = 16 / 9;
const COVER_OUTPUT = { width: 1280, height: 720 };

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Couldn't read that image."));
    reader.readAsDataURL(file);
  });
}

/** A channel image slot: shows the current image (or a placeholder), opens a
 *  file picker, and shows a spinner while the new one uploads. */
function ImageSlot({
  value,
  label,
  aspect,
  busy,
  onPickRaw,
}: {
  value: string;
  label: string;
  aspect: string;
  busy: boolean;
  /** The raw chosen image (data URL), before cropping. */
  onPickRaw: (dataUrl: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <button
      type="button"
      onClick={() => ref.current?.click()}
      disabled={busy}
      className={`relative flex ${aspect} w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-card`}
    >
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="" className="h-full w-full object-cover" />
      ) : (
        <span className="flex flex-col items-center gap-1.5 text-subtext">
          <ImageIcon size={24} />
          <span className="text-xs font-semibold">{label}</span>
        </span>
      )}
      {busy && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/50">
          <Spinner size={20} />
        </span>
      )}
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) onPickRaw(await fileToDataUrl(f));
          e.target.value = "";
        }}
      />
    </button>
  );
}

export default function EditChannel({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const qc = useQueryClient();
  const { token, isLoggedIn, loading } = useAuth();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [category, setCategory] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Images are uploaded immediately on crop, via their own endpoints.
  const [thumbnail, setThumbnail] = useState("");
  const [cover, setCover] = useState("");
  const [rawImage, setRawImage] = useState("");
  const [cropTarget, setCropTarget] = useState<"thumbnail" | "cover" | null>(
    null,
  );
  const [uploading, setUploading] = useState<"thumbnail" | "cover" | null>(null);
  const [imageMsg, setImageMsg] = useState("");

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace("/login");
  }, [loading, isLoggedIn, router]);

  const { data, isLoading } = useQuery({
    queryKey: ["edit-channel", id, token],
    queryFn: async () => {
      const [channel, categories] = await Promise.all([
        getUserChannel(id, token),
        getChannelCategories(token),
      ]);
      return { channel, categories };
    },
    enabled: isLoggedIn,
  });

  useEffect(() => {
    if (!data?.channel) return;
    const ch = data.channel;
    setName(clean(ch.channel));
    setDescription(clean(ch.description));
    setTags(clean(ch.tags));
    setCategory(String(ch.cat_id ?? data.categories?.[0]?.id ?? ""));
    setThumbnail(channelAvatar(ch));
    setCover(ch.cover ? fixCdn(ch.cover) : "");
  }, [data]);

  const categories: any[] = data?.categories ?? [];

  const pickRaw = (dataUrl: string, target: "thumbnail" | "cover") => {
    setImageMsg("");
    setRawImage(dataUrl);
    setCropTarget(target);
  };

  // Upload the cropped image straight away (channel/thumb|cover/update), then
  // refresh the channel caches so the new image shows everywhere.
  const applyCrop = async (dataUrl: string) => {
    const target = cropTarget;
    setCropTarget(null);
    if (!target) return;
    setUploading(target);
    setImageMsg("");
    try {
      if (target === "thumbnail") {
        await updateChannelThumbnail(id, dataUrl, token);
        setThumbnail(dataUrl);
      } else {
        await updateChannelCover(id, dataUrl, token);
        setCover(dataUrl);
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["user-channels"] }),
        qc.invalidateQueries({ queryKey: ["channel", id] }),
        qc.invalidateQueries({ queryKey: ["edit-channel", id] }),
      ]);
      setImageMsg(target === "thumbnail" ? "Thumbnail updated." : "Cover updated.");
    } catch (err) {
      setImageMsg((err as Error).message || "Couldn't update the image.");
    } finally {
      setUploading(null);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim() || !description.trim())
      return setError("Please enter a channel name and description.");
    if (!category) return setError("Please select a category.");

    const screened = moderateFields({
      "channel name": name,
      description,
      tags,
    });
    if (!screened.ok) return setError(screened.message);

    setSaving(true);
    try {
      await updateChannel(
        {
          channel: id,
          channel_title: name.trim(),
          description: description.trim(),
          tags: tags.trim(),
          category,
        },
        token,
      );
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["user-channels"] }),
        qc.invalidateQueries({ queryKey: ["channel", id] }),
      ]);
      router.replace("/studio/channels");
    } catch (err) {
      setError((err as Error).message || "Unable to update channel.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pb-10">
      <PageHeader title="Edit Channel" />
      {isLoading ? (
        <div className="flex justify-center p-10">
          <Spinner />
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4 p-4">
          <div>
            <label className="mb-1.5 block text-sm font-semibold">
              Channel name
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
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
              rows={3}
              className="w-full resize-none rounded-xl border border-border bg-card px-4 py-3 text-sm outline-none placeholder:text-subtext"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-border bg-card px-4 py-3 text-sm outline-none"
            >
              {categories.map((c: any) => (
                <option key={c.id} value={c.id}>
                  {clean(c.title)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">
              Tags (comma separated)
            </label>
            <input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              className="w-full rounded-xl border border-border bg-card px-4 py-3 text-sm outline-none placeholder:text-subtext"
            />
          </div>

          {/* Images — saved immediately on crop, not with the form below. */}
          <div>
            <label className="mb-1.5 block text-sm font-semibold">
              Thumbnail
            </label>
            <div className="w-28">
              <ImageSlot
                value={thumbnail}
                label="Add thumbnail"
                aspect="aspect-square"
                busy={uploading === "thumbnail"}
                onPickRaw={(d) => pickRaw(d, "thumbnail")}
              />
            </div>
            <p className="mt-1 text-xs text-subtext">Square (1:1)</p>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">Cover</label>
            <ImageSlot
              value={cover}
              label="Add cover"
              aspect="aspect-video"
              busy={uploading === "cover"}
              onPickRaw={(d) => pickRaw(d, "cover")}
            />
            <p className="mt-1 text-xs text-subtext">Wide banner (16:9)</p>
          </div>

          {imageMsg && <p className="text-xs text-subtext">{imageMsg}</p>}

          {error && <p className="text-sm text-error">{error}</p>}

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 font-bold text-white disabled:opacity-60"
          >
            {saving ? <Spinner size={18} /> : "Save changes"}
          </button>
        </form>
      )}

      {cropTarget && rawImage && (
        <ImageCropper
          src={rawImage}
          aspectRatio={cropTarget === "cover" ? COVER_ASPECT : THUMB_ASPECT}
          output={cropTarget === "cover" ? COVER_OUTPUT : THUMB_OUTPUT}
          title={cropTarget === "cover" ? "Crop cover" : "Crop thumbnail"}
          onCancel={() => setCropTarget(null)}
          onApply={applyCrop}
        />
      )}
    </div>
  );
}
