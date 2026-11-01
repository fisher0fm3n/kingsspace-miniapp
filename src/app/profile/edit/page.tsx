"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getUserProfile } from "@/lib/api";
import {
  updateProfile,
  updateProfilePicture,
  type EditableProfile,
} from "@/lib/account";
import { useAuth } from "@/lib/auth";
import { moderateFields } from "@/lib/moderation";
import { clean } from "@/lib/utils";
import { PageHeader } from "@/components/PageHeader";
import { Spinner } from "@/components/Skeletons";
import { EmptyState } from "@/components/EmptyState";
import { ImageIcon } from "@/components/Icons";

/** Profile pictures are stored at this size, square, as the app does. */
const AVATAR_SIZE = 360;

/**
 * Crops the picked image to a centred square and scales it to AVATAR_SIZE as
 * a JPEG data URL. Phone photos run to several megabytes; this keeps the
 * upload small.
 */
function toAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = AVATAR_SIZE;
      canvas.height = AVATAR_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error("Couldn't read that image."));
        return;
      }
      ctx.drawImage(
        img,
        (img.naturalWidth - side) / 2,
        (img.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        AVATAR_SIZE,
        AVATAR_SIZE,
      );
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Couldn't read that image."));
    };
    img.src = url;
  });
}

const inputClass =
  "w-full rounded-xl border border-border bg-card px-4 py-3 text-sm outline-none placeholder:text-subtext";

export default function EditProfilePage() {
  const router = useRouter();
  const { token, user, isLoggedIn, loading, setSession } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);

  const [fname, setFname] = useState("");
  const [lname, setLname] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [picture, setPicture] = useState("");
  /** A newly picked picture, not yet uploaded. */
  const [pendingPicture, setPendingPicture] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace("/login");
  }, [loading, isLoggedIn, router]);

  const {
    data: profile,
    isLoading,
    error: loadError,
    refetch,
  } = useQuery<EditableProfile>({
    queryKey: ["user-profile", token],
    queryFn: () => getUserProfile(token),
    enabled: isLoggedIn,
  });

  // Fill the form once, when the profile arrives.
  useEffect(() => {
    if (!profile) return;
    setFname(clean(profile.fname));
    setLname(clean(profile.lname));
    setPhone(clean(profile.phone));
    setBio(clean(profile.bio));
    setPicture(String(profile.profile_pic ?? ""));
  }, [profile]);

  const pickPicture = async (file: File) => {
    setError("");
    setSaved(false);
    try {
      const dataUrl = await toAvatarDataUrl(file);
      setPendingPicture(dataUrl);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaved(false);

    if (!fname.trim() || !lname.trim())
      return setError("Please enter your first and last name.");

    const screened = moderateFields({
      "first name": fname,
      "last name": lname,
      bio,
    });
    if (!screened.ok) return setError(screened.message);

    setSaving(true);
    try {
      const fields = {
        fname: fname.trim(),
        lname: lname.trim(),
        phone: phone.trim(),
        bio: bio.trim(),
      };
      await updateProfile(token, fields);

      let nextPicture = picture;
      if (pendingPicture) {
        nextPicture = (await updateProfilePicture(token, pendingPicture)) || picture;
        setPicture(nextPicture);
        setPendingPicture("");
      }

      // Refresh the stored account so the You tab shows the new details.
      setSession(token, { ...(user ?? {}), ...fields, profile_pic: nextPicture, token });
      setSaved(true);
    } catch (err) {
      setError((err as Error).message || "Couldn't save your profile.");
    } finally {
      setSaving(false);
    }
  };

  const shownPicture = pendingPicture || picture;

  return (
    <div className="pb-10">
      <PageHeader title="Edit profile" />
      {isLoading || loading ? (
        <div className="flex justify-center p-10">
          <Spinner />
        </div>
      ) : loadError ? (
        <div className="pt-6">
          <EmptyState
            title="Couldn't load your profile"
            body={(loadError as Error).message}
            action={{ label: "Try again", onClick: () => refetch() }}
          />
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4 p-4">
          <div className="flex flex-col items-center gap-2 pb-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="relative h-24 w-24 overflow-hidden rounded-full border border-border bg-card"
              aria-label="Change profile picture"
            >
              {shownPicture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shownPicture} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-subtext">
                  <ImageIcon size={26} />
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="text-sm font-semibold text-primary"
            >
              Change photo
            </button>
            {/* Gallery/Files only - no `capture`, as the KingsChat webview requires. */}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) pickPicture(file);
                e.target.value = "";
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-sm font-semibold">First name</label>
              <input
                value={fname}
                onChange={(e) => setFname(e.target.value)}
                autoComplete="given-name"
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-semibold">Last name</label>
              <input
                value={lname}
                onChange={(e) => setLname(e.target.value)}
                autoComplete="family-name"
                className={inputClass}
              />
            </div>
          </div>

          {profile?.username && (
            <div>
              <label className="mb-1.5 block text-sm font-semibold">Username</label>
              <input value={`@${profile.username}`} disabled className={`${inputClass} opacity-60`} />
            </div>
          )}

          {profile?.email && (
            <div>
              <label className="mb-1.5 block text-sm font-semibold">Email</label>
              <input value={profile.email} disabled className={`${inputClass} opacity-60`} />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-semibold">Phone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              type="tel"
              autoComplete="tel"
              placeholder="Your phone number"
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-semibold">Bio</label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={4}
              maxLength={500}
              placeholder="Tell people a little about yourself"
              className={`${inputClass} resize-none`}
            />
          </div>

          {error && <p className="text-sm text-error">{error}</p>}
          {saved && !error && <p className="text-sm text-primary">Profile updated.</p>}

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 font-bold text-white disabled:opacity-60"
          >
            {saving ? <Spinner size={18} /> : "Save changes"}
          </button>
        </form>
      )}
    </div>
  );
}
