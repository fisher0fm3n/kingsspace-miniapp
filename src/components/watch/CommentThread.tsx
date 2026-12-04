"use client";

// One comment and its replies, on the watch page and on clips, YouTube
// style: Like and Reply under the text, "N replies" opens the thread, and the
// ⋮ menu holds Report and Block (someone else's) or Delete (your own). Replies
// are one level deep - replying to a reply joins the same thread, starting
// @name.

import { useEffect, useRef, useState } from "react";
import { addComment, deleteComment, getReplies, toggleCommentLike } from "@/lib/api";
import { commentAuthorId, isBlocked } from "@/lib/blocklist";
import { moderateText } from "@/lib/moderation";
import { clean, fixCdn, timeAgo } from "@/lib/utils";
import { Img } from "@/components/Img";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  FlagIcon,
  MoreVerticalIcon,
  ThumbUpIcon,
  TrashIcon,
} from "@/components/Icons";

const DEFAULT_AVATAR = "https://ceflix.org/images/avatar.png";

type Shared = {
  videoId: string;
  token: string | null;
  currentUserId: string;
  /** Sends a signed-out viewer to log in; false then. */
  requireLogin: () => boolean;
  onReport: (commentId: string | number) => void;
  onBlock: (comment: any) => void;
};

export function CommentThread({
  comment,
  viewerAvatar,
  onRemoved,
  ...shared
}: Shared & {
  comment: any;
  viewerAvatar?: string | null;
  /** This comment - and so its thread - was deleted. */
  onRemoved: () => void;
}) {
  const { videoId, token, requireLogin } = shared;
  const [replyCount, setReplyCount] = useState(Number(comment.reply_count) || 0);
  const [replies, setReplies] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  /** null: no reply box; otherwise the text it opens with. */
  const [composer, setComposer] = useState<string | null>(null);

  const loadMore = async () => {
    setLoading(true);
    try {
      const next = await getReplies(comment.id, page + 1, token);
      setReplies((prev) => {
        const shown = new Set(prev.map((r) => String(r.id)));
        return [...prev, ...next.replies.filter((r: any) => !shown.has(String(r.id)))];
      });
      setPage((p) => p + 1);
      setHasMore(next.hasMore);
    } catch {
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  };

  const toggle = () => {
    if (open) return setOpen(false);
    setOpen(true);
    if (page === 0) void loadMore();
  };

  const startReply = (mention?: string) => {
    if (!requireLogin()) return;
    setComposer(mention ? `@${mention} ` : "");
  };

  const postReply = async (text: string) => {
    if (!token) return;
    await addComment(videoId, text, token, comment.id);
    setReplyCount((n) => n + 1);
    setComposer(null);
    setOpen(true);
    // Load (or reload) the thread so the new reply is in place.
    setPage(0);
    setReplies([]);
    setLoading(true);
    try {
      const next = await getReplies(comment.id, 1, token);
      setReplies(next.replies);
      setPage(1);
      setHasMore(next.hasMore);
    } finally {
      setLoading(false);
    }
  };

  const visibleReplies = replies.filter((r) => !isBlocked("user", commentAuthorId(r)));

  return (
    <div>
      <CommentRow {...shared} comment={comment} onReply={() => startReply()} onDeleted={onRemoved} />

      <div className="ml-11">
        {composer !== null && (
          <ReplyBox
            initial={composer}
            avatar={viewerAvatar}
            onCancel={() => setComposer(null)}
            onSubmit={postReply}
          />
        )}

        {replyCount > 0 && (
          <button
            onClick={toggle}
            className="mt-1 flex items-center gap-1 text-xs font-bold text-primary"
            aria-expanded={open}
          >
            {open ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />}
            {replyCount} {replyCount === 1 ? "reply" : "replies"}
          </button>
        )}

        {open && (
          <div className="mt-3 space-y-3">
            {visibleReplies.map((reply) => (
              <CommentRow
                key={reply.id}
                {...shared}
                comment={reply}
                small
                onReply={() => startReply(reply.handle || fullName(reply))}
                onDeleted={() => {
                  setReplies((prev) => prev.filter((r) => r.id !== reply.id));
                  setReplyCount((n) => Math.max(0, n - 1));
                }}
              />
            ))}
            {loading && <p className="text-xs text-subtext">Loading replies…</p>}
            {!loading && hasMore && page > 0 && (
              <button onClick={() => void loadMore()} className="text-xs font-bold text-primary">
                Show more replies
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function CommentRow({
  comment,
  small = false,
  token,
  currentUserId,
  requireLogin,
  onReport,
  onBlock,
  onReply,
  onDeleted,
}: Shared & {
  comment: any;
  small?: boolean;
  onReply: () => void;
  onDeleted: () => void;
}) {
  const [liked, setLiked] = useState(Number(comment.liked) === 1 || comment.liked === true);
  const [likes, setLikes] = useState(Number(comment.likes) || 0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const mine = currentUserId !== "" && commentAuthorId(comment) === currentUserId;

  // Any tap outside closes the menu.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  const like = async () => {
    if (!requireLogin() || !token) return;
    const before = { liked, likes };
    setLiked(!liked);
    setLikes(likes + (liked ? -1 : 1));
    try {
      const res = await toggleCommentLike(comment.id, token);
      setLiked(Boolean(res.liked));
      setLikes(Number(res.likes) || 0);
    } catch {
      setLiked(before.liked);
      setLikes(before.likes);
    }
  };

  const remove = async () => {
    if (!token) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteComment(comment.id, token);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete it.");
      setDeleting(false);
    }
  };

  return (
    <div className="flex gap-3">
      <Img
        src={fixCdn(comment.profile_pic || comment.image) || DEFAULT_AVATAR}
        className={`${small ? "h-6 w-6" : "h-8 w-8"} shrink-0 rounded-full bg-card object-cover`}
      />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-subtext">
          {displayName(comment)}{" "}
          <span className="font-normal">
            {timeAgo(comment.com_time ?? comment.datetime ?? comment.created_at)}
          </span>
        </p>
        <p className="whitespace-pre-wrap break-words text-sm">{clean(comment.comment || comment.body)}</p>

        <div className="mt-1.5 flex items-center gap-4 text-xs text-subtext">
          <button
            onClick={() => void like()}
            className="flex items-center gap-1"
            aria-label={liked ? "Unlike" : "Like"}
            aria-pressed={liked}
          >
            <ThumbUpIcon size={15} filled={liked} className={liked ? "text-text" : ""} />
            {likes > 0 && <span>{likes}</span>}
          </button>
          <button onClick={onReply} className="font-semibold">
            Reply
          </button>
        </div>

        {confirming && (
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
            <span className="text-subtext">Delete your {small ? "reply" : "comment"}?</span>
            <button onClick={() => void remove()} disabled={deleting} className="font-semibold text-red-500 disabled:opacity-50">
              {deleting ? "Deleting…" : "Delete"}
            </button>
            <button onClick={() => setConfirming(false)} disabled={deleting} className="font-semibold text-subtext">
              Keep
            </button>
            {error && <span className="w-full text-red-500">{error}</span>}
          </div>
        )}
      </div>

      {comment.id != null && (
        <div ref={menuRef} className="relative shrink-0 self-start">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Comment options"
            aria-expanded={menuOpen}
            className="-mr-1 rounded-full p-1 text-subtext"
          >
            <MoreVerticalIcon size={18} />
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-7 z-20 min-w-36 overflow-hidden rounded-xl border border-border bg-card py-1 text-sm shadow-xl"
            >
              {mine ? (
                <MenuItem
                  icon={<TrashIcon size={16} />}
                  label="Delete"
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirming(true);
                  }}
                />
              ) : (
                <>
                  <MenuItem
                    icon={<FlagIcon size={16} />}
                    label="Report"
                    onClick={() => {
                      setMenuOpen(false);
                      if (requireLogin()) onReport(comment.id);
                    }}
                  />
                  <MenuItem
                    icon={<span className="block h-4 w-4 rounded-full border-2 border-current" />}
                    label="Block user"
                    onClick={() => {
                      setMenuOpen(false);
                      onBlock(comment);
                    }}
                  />
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Their name, for people without a username. */
function fullName(c: any) {
  return clean([c.fname, c.lname].filter(Boolean).join(" ") || c.name || "User");
}

/** "@sevn", or their name if they have no username. */
function displayName(c: any) {
  return c.handle ? `@${clean(c.handle)}` : fullName(c);
}

function MenuItem({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button role="menuitem" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-2.5 text-left">
      {icon}
      {label}
    </button>
  );
}

function ReplyBox({
  initial,
  avatar,
  onCancel,
  onSubmit,
}: {
  initial: string;
  avatar?: string | null;
  onCancel: () => void;
  onSubmit: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState(initial);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    const screened = moderateText(value, "reply");
    if (!screened.ok) {
      setError(screened.message);
      return;
    }
    setPosting(true);
    setError(null);
    try {
      await onSubmit(value);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't post your reply.");
    } finally {
      setPosting(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-2 mb-1">
      <div className="flex items-center gap-2">
        {avatar && <Img src={avatar} className="h-6 w-6 shrink-0 rounded-full object-cover" />}
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => {
            const end = e.target.value.length;
            e.target.setSelectionRange(end, end);
          }}
          placeholder="Add a reply…"
          className="min-w-0 flex-1 rounded-full border border-border bg-card px-3 py-1.5 text-sm outline-none placeholder:text-subtext"
        />
      </div>
      <div className="mt-1.5 flex items-center justify-end gap-3 text-xs">
        {error && <span className="mr-auto text-red-500">{error}</span>}
        <button type="button" onClick={onCancel} disabled={posting} className="font-semibold text-subtext">
          Cancel
        </button>
        <button
          type="submit"
          disabled={!text.trim() || posting}
          className="rounded-full bg-primary px-3 py-1 font-bold text-white disabled:opacity-50"
        >
          {posting ? "…" : "Reply"}
        </button>
      </div>
    </form>
  );
}
