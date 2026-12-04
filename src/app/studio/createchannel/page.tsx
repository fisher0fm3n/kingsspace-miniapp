"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createChannel, getChannelCategories } from "@/lib/api";
import { moderateFields } from "@/lib/moderation";
import { useAuth } from "@/lib/auth";
import { clean } from "@/lib/utils";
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
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function ImagePicker({
  label,
  value,
  onPickRaw,
  aspect,
}: {
  label: string;
  value: string;
  /** The raw chosen image, before cropping. */
  onPickRaw: (dataUrl: string) => void;
  aspect: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <button
      type="button"
      onClick={() => ref.current?.click()}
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
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) onPickRaw(await fileToDataUrl(file));
          e.target.value = "";
        }}
      />
    </button>
  );
}

export default function CreateChannel() {
  const router = useRouter();
  const qc = useQueryClient();
  const { token, isLoggedIn, loading } = useAuth();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [category, setCategory] = useState("");
  const [thumbnail, setThumbnail] = useState("");
  const [cover, setCover] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Cropping: the raw chosen image and which field it is being cropped for.
  const [rawImage, setRawImage] = useState("");
  const [cropTarget, setCropTarget] = useState<"thumbnail" | "cover" | null>(
    null,
  );

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace("/login");
  }, [loading, isLoggedIn, router]);

  const { data: categories = [], isLoading } = useQuery({
    queryKey: ["channel-categories", token],
    queryFn: () => getChannelCategories(token),
    enabled: isLoggedIn,
  });

  useEffect(() => {
    if (!category && categories.length) setCategory(String(categories[0].id));
  }, [categories, category]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim() || !description.trim())
      return setError("Please enter a channel name and description.");
    if (!category) return setError("Please select a category.");
    if (!thumbnail) return setError("Please choose a channel thumbnail.");
    if (!cover) return setError("Please choose a cover image.");

    const screened = moderateFields({
      "channel name": name,
      description,
      tags,
    });
    if (!screened.ok) return setError(screened.message);

    setSubmitting(true);
    try {
      const res = await createChannel(
        {
          category,
          channel_title: name.trim(),
          description: description.trim(),
          tags: tags.trim(),
          thumbnail,
          cover,
        },
        token,
      );
      // The channel list is cached (5-min staleTime, no refetch on focus), so
      // without this the new channel only appeared after a full reload.
      await qc.invalidateQueries({ queryKey: ["user-channels"] });
      const channelId = (res as any)?.data?.id;
      router.replace(channelId ? `/channel/${channelId}` : "/studio/channels");
    } catch (err) {
      setError((err as Error).message || "Unable to create channel.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pb-10">
      <PageHeader title="Create Channel" />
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
              placeholder="Enter channel name"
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
              placeholder="What is your channel about?"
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
              placeholder="news, music, teaching"
              className="w-full rounded-xl border border-border bg-card px-4 py-3 text-sm outline-none placeholder:text-subtext"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">
              Thumbnail
            </label>
            <div className="w-28">
              <ImagePicker
                label="Add thumbnail"
                value={thumbnail}
                onPickRaw={(d) => {
                  setRawImage(d);
                  setCropTarget("thumbnail");
                }}
                aspect="aspect-square"
              />
            </div>
            <p className="mt-1 text-xs text-subtext">Square (1:1)</p>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">Cover</label>
            <ImagePicker
              label="Add cover"
              value={cover}
              onPickRaw={(d) => {
                setRawImage(d);
                setCropTarget("cover");
              }}
              aspect="aspect-video"
            />
            <p className="mt-1 text-xs text-subtext">Wide banner (16:9)</p>
          </div>

          {error && <p className="text-sm text-error">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 font-bold text-white disabled:opacity-60"
          >
            {submitting ? <Spinner size={18} /> : "Create channel"}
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
          onApply={(dataUrl) => {
            if (cropTarget === "cover") setCover(dataUrl);
            else setThumbnail(dataUrl);
            setCropTarget(null);
          }}
        />
      )}
    </div>
  );
}
