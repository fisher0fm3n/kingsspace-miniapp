"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getHomeLayout,
  resetHomeLayout,
  saveHomeLayout,
  type HomeSectionPreference,
} from "@/lib/account";
import { useAuth } from "@/lib/auth";
import { clean } from "@/lib/utils";
import { PageHeader } from "@/components/PageHeader";
import { Spinner } from "@/components/Skeletons";
import { EmptyState } from "@/components/EmptyState";
import { ChevronDownIcon, ChevronUpIcon } from "@/components/Icons";

/*
 * Show, hide and reorder the home page's sections, as in the app. Changes
 * stay local until saved; the home feed is refetched after a save or reset
 * so the new layout shows on the next visit to Home.
 */
export default function HomeLayoutPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { token, isLoggedIn, loading } = useAuth();

  const [sections, setSections] = useState<HomeSectionPreference[]>([]);
  const [original, setOriginal] = useState<HomeSectionPreference[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace("/login");
  }, [loading, isLoggedIn, router]);

  const layout = useQuery({
    queryKey: ["home-layout", token],
    queryFn: () => getHomeLayout(token),
    enabled: isLoggedIn,
  });

  useEffect(() => {
    if (!layout.data) return;
    setSections(layout.data);
    setOriginal(layout.data);
  }, [layout.data]);

  // sort_order is recalculated on save, so only order and visibility count.
  const dirty = useMemo(
    () =>
      sections.length !== original.length ||
      sections.some(
        (s, i) =>
          original[i]?.section_key !== s.section_key ||
          original[i]?.is_hidden !== s.is_hidden,
      ),
    [sections, original],
  );

  const visibleCount = sections.filter((s) => !s.is_hidden).length;

  const toggle = (key: string) => {
    setMessage("");
    setError("");
    setSections((prev) => {
      const next = prev.map((s) =>
        s.section_key === key ? { ...s, is_hidden: !s.is_hidden } : s,
      );
      // An empty home page is never what someone wants.
      if (next.every((s) => s.is_hidden)) {
        setError("Your home page needs at least one visible section.");
        return prev;
      }
      return next;
    });
  };

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sections.length) return;
    setMessage("");
    setSections((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const afterChange = () =>
    queryClient.invalidateQueries({ queryKey: ["home"] });

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await saveHomeLayout(
        token,
        sections.map((s) => ({ section_key: s.section_key, is_hidden: s.is_hidden })),
      );
      setOriginal(sections);
      setMessage("Saved. Your home page will show the new layout.");
      afterChange();
    } catch (e) {
      setError((e as Error).message || "Couldn't save. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setConfirmReset(false);
    setBusy(true);
    setError("");
    try {
      await resetHomeLayout(token);
      await layout.refetch();
      setMessage("Home page reset to the default layout.");
      afterChange();
    } catch (e) {
      setError((e as Error).message || "Couldn't reset. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pb-28">
      <PageHeader title="Home page" />

      {layout.isLoading || loading ? (
        <div className="flex justify-center p-10">
          <Spinner />
        </div>
      ) : layout.error ? (
        <div className="pt-6">
          <EmptyState
            title="Couldn't load your home page settings"
            body={(layout.error as Error).message}
            action={{ label: "Try again", onClick: () => layout.refetch() }}
          />
        </div>
      ) : (
        <>
          <p className="px-4 pt-4 text-sm text-subtext">
            Choose which sections appear on Home and in what order.{" "}
            {visibleCount} of {sections.length} shown.
          </p>

          <ul className="mt-3 divide-y divide-border border-y border-border">
            {sections.map((section, index) => (
              <li
                key={section.section_key}
                className={`flex items-center gap-3 px-4 py-3 ${section.is_hidden ? "opacity-55" : ""}`}
              >
                <div className="flex flex-col">
                  <button
                    type="button"
                    onClick={() => move(index, -1)}
                    disabled={index === 0}
                    aria-label={`Move ${clean(section.title)} up`}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-subtext disabled:opacity-30"
                  >
                    <ChevronUpIcon size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(index, 1)}
                    disabled={index === sections.length - 1}
                    aria-label={`Move ${clean(section.title)} down`}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-subtext disabled:opacity-30"
                  >
                    <ChevronDownIcon size={18} />
                  </button>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">
                    {clean(section.title)}
                    {section.personalized && (
                      <span className="ml-2 rounded-full bg-card px-2 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-primary">
                        For you
                      </span>
                    )}
                  </p>
                  {section.description && (
                    <p className="line-clamp-2 text-xs text-subtext">
                      {clean(section.description)}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={!section.is_hidden}
                  aria-label={`Show ${clean(section.title)}`}
                  onClick={() => toggle(section.section_key)}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                    section.is_hidden ? "bg-border" : "bg-primary"
                  }`}
                >
                  <span
                    className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${
                      section.is_hidden ? "left-1" : "left-6"
                    }`}
                  />
                </button>
              </li>
            ))}
          </ul>

          <div className="px-4 pt-4">
            {confirmReset ? (
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-sm font-semibold">Reset your home page?</p>
                <p className="mt-1 text-xs text-subtext">
                  This restores the default sections and order.
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={reset}
                    className="rounded-lg bg-error px-4 py-2 text-sm font-bold text-white"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg border border-border px-4 py-2 text-sm font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                disabled={busy}
                className="text-sm font-semibold text-subtext underline-offset-2 hover:underline"
              >
                Reset to default
              </button>
            )}
          </div>

          {/* Save bar, above the tab bar. */}
          <div className="fixed bottom-[64px] left-1/2 z-30 w-full max-w-[480px] -translate-x-1/2 border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
            {error && <p className="mb-2 text-sm text-error">{error}</p>}
            {message && !error && <p className="mb-2 text-sm text-primary">{message}</p>}
            <button
              type="button"
              onClick={save}
              disabled={!dirty || busy}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 font-bold text-white disabled:opacity-50"
            >
              {busy ? <Spinner size={18} /> : dirty ? "Save changes" : "No changes"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
