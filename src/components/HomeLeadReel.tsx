import React, { useRef, useState } from 'react';
import {
  Bookmark,
  Flag,
  MessageCircle,
  MoreHorizontal,
  Pause,
  Play,
  Send,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiRequest } from '../lib/api';
import { playUiSound } from '../lib/sound';
import { formatCompactCount, formatRelativeTime, isSuperAdminUser } from '../shared/domain';
import type { PostComment, PostItem, UserSelf } from '../shared/types';
import { Avatar, VerifiedBadge } from './Logo';
import { AnimatedLikeButton, EASE_SMOOTH } from './MotionPrimitives';

interface HomeLeadReelProps {
  reel: PostItem;
  currentUser: UserSelf;
  onSelectUser: (username: string) => void;
  onSelectHashtag: (tag: string) => void;
  onReelUpdated: (updated: PostItem) => void;
  onReelDeleted: (reelId: string) => void;
  onFollowToggled?: (authorId: string, following: boolean, followersCount: number) => void;
  onReport: (targetType: 'post' | 'user' | 'comment', targetId: string, label: string) => void;
  onBlockedUser: (userId: string) => void;
  onToast: (msg: string) => void;
}

export const HomeLeadReel: React.FC<HomeLeadReelProps> = ({
  reel,
  currentUser,
  onSelectUser,
  onSelectHashtag,
  onReelUpdated,
  onReelDeleted,
  onFollowToggled,
  onReport,
  onBlockedUser,
  onToast,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [viewRecorded, setViewRecorded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  const canDelete = reel.authorId === currentUser.id || isSuperAdminUser(currentUser);

  const recordViewOnce = () => {
    if (viewRecorded) return;
    setViewRecorded(true);
    apiRequest<{ viewsCount: number }>(`/api/reels/${reel.id}/view`, { method: 'POST' })
      .then((res) => {
        onReelUpdated({ ...reel, viewsCount: res.viewsCount });
      })
      .catch(() => {});
  };

  const togglePlayPause = async () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      try {
        await vid.play();
        setIsPlaying(true);
        recordViewOnce();
      } catch {
        setIsPlaying(false);
      }
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
    }
  };

  const toggleLike = async () => {
    playUiSound(reel.isLiked ? 'tap' : 'like');
    const optimistic: PostItem = {
      ...reel,
      isLiked: !reel.isLiked,
      likesCount: reel.isLiked ? Math.max(0, reel.likesCount - 1) : reel.likesCount + 1,
    };
    onReelUpdated(optimistic);
    try {
      const res = await apiRequest<{ liked: boolean; likesCount: number }>(
        `/api/posts/${reel.id}/like`,
        { method: 'POST' },
      );
      onReelUpdated({ ...reel, isLiked: res.liked, likesCount: res.likesCount });
    } catch (err) {
      onReelUpdated(reel);
      onToast(err instanceof Error ? err.message : 'Could not update like.');
    }
  };

  const toggleBookmark = async () => {
    playUiSound(reel.isBookmarked ? 'tap' : 'bookmark');
    const optimistic: PostItem = {
      ...reel,
      isBookmarked: !reel.isBookmarked,
      bookmarksCount: reel.isBookmarked
        ? Math.max(0, reel.bookmarksCount - 1)
        : reel.bookmarksCount + 1,
    };
    onReelUpdated(optimistic);
    try {
      const res = await apiRequest<{ bookmarked: boolean; bookmarksCount: number }>(
        `/api/posts/${reel.id}/bookmark`,
        { method: 'POST' },
      );
      onReelUpdated({
        ...reel,
        isBookmarked: res.bookmarked,
        bookmarksCount: res.bookmarksCount,
      });
      onToast(res.bookmarked ? 'Saved to bookmarks.' : 'Removed from bookmarks.');
    } catch (err) {
      onReelUpdated(reel);
      onToast(err instanceof Error ? err.message : 'Could not update bookmark.');
    }
  };

  const toggleFollow = async () => {
    playUiSound('pop');
    try {
      const res = await apiRequest<{ following: boolean; followersCount: number }>(
        `/api/users/${reel.authorId}/follow`,
        { method: 'POST' },
      );
      onReelUpdated({
        ...reel,
        author: {
          ...reel.author,
          isFollowing: res.following,
          followersCount: res.followersCount,
        },
      });
      onFollowToggled?.(reel.authorId, res.following, res.followersCount);
    } catch {
      onToast('Could not update follow.');
    }
  };

  const handleShare = async () => {
    playUiSound('pop');
    try {
      const res = await apiRequest<{ sharesCount: number }>(`/api/posts/${reel.id}/share`, {
        method: 'POST',
      });
      onReelUpdated({ ...reel, sharesCount: res.sharesCount });
      if (navigator.clipboard) {
        await navigator.clipboard
          .writeText(`${window.location.origin}/?post=${reel.id}`)
          .catch(() => {});
      }
      onToast('Reel link copied to clipboard.');
    } catch {
      onToast('Reel link ready to share.');
    }
  };

  const loadComments = async () => {
    playUiSound('tap');
    if (commentsOpen) {
      setCommentsOpen(false);
      return;
    }
    setCommentsOpen(true);
    setLoadingComments(true);
    try {
      const res = await apiRequest<{ comments: PostComment[] }>(`/api/posts/${reel.id}/comments`);
      setComments(res.comments);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load comments.');
    } finally {
      setLoadingComments(false);
    }
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text) return;
    setSubmittingComment(true);
    try {
      const res = await apiRequest<{ comment: PostComment; commentsCount: number }>(
        `/api/posts/${reel.id}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ text }),
        },
      );
      playUiSound('send');
      setComments((prev) => [...prev, res.comment]);
      setCommentText('');
      onReelUpdated({ ...reel, commentsCount: res.commentsCount });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to post comment.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const deleteComment = async (commentId: string) => {
    try {
      await apiRequest(`/api/comments/${commentId}`, { method: 'DELETE' });
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      onReelUpdated({ ...reel, commentsCount: Math.max(0, reel.commentsCount - 1) });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete comment.');
    }
  };

  const handleDeleteReel = async () => {
    setMenuOpen(false);
    try {
      await apiRequest(`/api/posts/${reel.id}`, { method: 'DELETE' });
      onReelDeleted(reel.id);
      onToast('Reel deleted.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete reel.');
    }
  };

  const handleBlockAuthor = async () => {
    setMenuOpen(false);
    try {
      await apiRequest(`/api/users/${reel.authorId}/block`, { method: 'POST' });
      onBlockedUser(reel.authorId);
      onToast(`Blocked ${reel.author.username}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not block user.');
    }
  };

  const renderCaption = (text: string) => {
    const parts = text.split(/(#[a-zA-Z0-9_]{2,32}|@[a-zA-Z0-9._]{3,24})/g);
    return parts.map((part, idx) => {
      if (part.startsWith('#')) {
        const tag = part.slice(1).toLowerCase();
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onSelectHashtag(tag)}
            className="text-zinc-900 dark:text-zinc-100 hover:underline decoration-[#D6F51B] underline-offset-2 font-medium"
          >
            {part}
          </button>
        );
      }
      if (part.startsWith('@')) {
        const handle = part.slice(1).toLowerCase();
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onSelectUser(handle)}
            className="text-zinc-900 dark:text-zinc-100 hover:underline font-medium"
          >
            {part}
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <article
      data-testid="home-lead-reel"
      className="border-b border-black/[0.08] dark:border-white/[0.09] pb-4"
    >
      {/* Creator Row + Reel Label above video */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onSelectUser(reel.author.username)}
            className="shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dab-accent)]"
            aria-label={`View ${reel.author.username} profile`}
          >
            <Avatar
              src={reel.author.avatarUrl}
              name={reel.author.fullName}
              size="sm"
              online={reel.author.isOnline}
            />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSelectUser(reel.author.username)}
                className="text-[13px] font-semibold text-zinc-950 dark:text-white hover:underline truncate"
              >
                {reel.author.username}
              </button>
              {reel.author.isVerified && <VerifiedBadge size={13} />}
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-nums text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
                {formatRelativeTime(reel.createdAt)}
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span
                data-testid="home-lead-reel-label"
                className="text-[11px] font-semibold tracking-[0.02em] text-zinc-600 dark:text-zinc-400"
              >
                Reel
              </span>
              {reel.viewsCount > 0 && (
                <span className="font-mono-nums text-[11px] text-zinc-500 dark:text-zinc-500">
                  · {formatCompactCount(reel.viewsCount)} {reel.viewsCount === 1 ? 'view' : 'views'}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {reel.authorId !== currentUser.id && (
            <button
              type="button"
              onClick={toggleFollow}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition-colors ${
                reel.author.isFollowing
                  ? 'border-black/[0.1] dark:border-white/[0.12] text-zinc-600 dark:text-zinc-300'
                  : 'border-black/[0.12] dark:border-white/[0.16] bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
              }`}
            >
              {reel.author.isFollowing ? (
                <UserCheck size={12} strokeWidth={2} />
              ) : (
                <UserPlus size={12} strokeWidth={2} />
              )}
              {reel.author.isFollowing ? 'Following' : 'Follow'}
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              aria-label="Reel options"
              onClick={() => setMenuOpen((v) => !v)}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              <MoreHorizontal size={18} strokeWidth={1.85} />
            </button>
            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="absolute right-0 mt-1 w-48 rounded-2xl glass-elevated py-1.5 z-20"
                >
                  {canDelete && (
                    <button
                      type="button"
                      onClick={handleDeleteReel}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-rose-500 dark:text-rose-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] text-left"
                    >
                      <Trash2 size={14} strokeWidth={1.85} />
                      Delete reel
                    </button>
                  )}
                  {reel.authorId !== currentUser.id && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onReport('post', reel.id, `reel by ${reel.author.username}`);
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-zinc-900 dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] text-left"
                      >
                        <Flag size={14} strokeWidth={1.85} />
                        Report reel
                      </button>
                      <button
                        type="button"
                        onClick={handleBlockAuthor}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-rose-500 dark:text-rose-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] text-left"
                      >
                        <UserX size={14} strokeWidth={1.85} />
                        Block {reel.author.username}
                      </button>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Centered 9:16 Video Frame with visible side gutters */}
      <div className="px-3 sm:px-4">
        <div
          data-testid="home-lead-reel-frame"
          className="dab-home-reel relative rounded-2xl overflow-hidden bg-black border border-black/[0.08] dark:border-white/[0.1] select-none"
        >
          <video
            ref={videoRef}
            src={reel.mediaUrl}
            loop
            muted={muted}
            playsInline
            preload="metadata"
            onClick={togglePlayPause}
            onPlay={() => {
              setIsPlaying(true);
              recordViewOnce();
            }}
            onPause={() => setIsPlaying(false)}
            className="w-full h-full object-cover cursor-pointer"
          />

          {/* Center Play / Pause Control */}
          <button
            type="button"
            aria-label={isPlaying ? 'Pause reel' : 'Play reel'}
            onClick={togglePlayPause}
            className={`absolute inset-0 flex items-center justify-center transition-opacity ${
              isPlaying ? 'opacity-0 hover:opacity-100' : 'opacity-100 bg-black/20'
            }`}
          >
            <span className="w-12 h-12 rounded-full bg-black/60 backdrop-blur-sm border border-white/20 text-white flex items-center justify-center">
              {isPlaying ? (
                <Pause size={20} strokeWidth={2} />
              ) : (
                <Play size={20} strokeWidth={2} className="translate-x-0.5 fill-white" />
              )}
            </span>
          </button>

          {/* Bottom-Right Mute Toggle */}
          <button
            type="button"
            aria-label={muted ? 'Unmute reel' : 'Mute reel'}
            onClick={toggleMute}
            className="absolute bottom-3 right-3 w-9 h-9 rounded-full bg-black/60 backdrop-blur-sm border border-white/20 text-white flex items-center justify-center hover:bg-black/80 transition-colors z-10"
          >
            {muted ? <VolumeX size={16} strokeWidth={1.85} /> : <Volume2 size={16} strokeWidth={1.85} />}
          </button>

          {reel.durationSec ? (
            <span className="pointer-events-none absolute top-3 right-3 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-sm text-[11px] font-mono-nums text-white">
              {reel.durationSec}s
            </span>
          ) : null}
        </div>
      </div>

      {/* Actions & Caption */}
      <div className="px-3 sm:px-4 pt-2.5 space-y-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 -ml-2">
            <AnimatedLikeButton
              liked={reel.isLiked}
              onClick={toggleLike}
              ariaLabel={
                reel.isLiked
                  ? `Unlike reel by ${reel.author.username}`
                  : `Like reel by ${reel.author.username}`
              }
            />
            <motion.button
              whileTap={{ scale: 0.88 }}
              type="button"
              onClick={loadComments}
              aria-label={`Comments on reel by ${reel.author.username}`}
              className="min-h-[40px] min-w-[40px] px-2 flex items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              <MessageCircle size={21} strokeWidth={1.85} />
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.88 }}
              type="button"
              onClick={handleShare}
              aria-label={`Share reel by ${reel.author.username}`}
              className="min-h-[40px] min-w-[40px] px-2 flex items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              <Send size={20} strokeWidth={1.85} />
            </motion.button>
          </div>

          <motion.button
            whileTap={{ scale: 0.85 }}
            type="button"
            onClick={toggleBookmark}
            aria-label={reel.isBookmarked ? 'Remove bookmark' : 'Bookmark reel'}
            className={`min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl transition-colors ${
              reel.isBookmarked
                ? 'text-zinc-950 dark:text-[#D6F51B]'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <Bookmark
              size={21}
              strokeWidth={1.85}
              className={reel.isBookmarked ? 'fill-current' : ''}
            />
          </motion.button>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-950 dark:text-white">
          <span className="font-mono-nums">
            {formatCompactCount(reel.likesCount)} {reel.likesCount === 1 ? 'like' : 'likes'}
          </span>
          {reel.commentsCount > 0 && (
            <>
              <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={loadComments}
                className="font-mono-nums text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white font-medium"
              >
                {formatCompactCount(reel.commentsCount)}{' '}
                {reel.commentsCount === 1 ? 'comment' : 'comments'}
              </button>
            </>
          )}
        </div>

        {reel.caption && (
          <p className="text-[13px] text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
            <button
              type="button"
              onClick={() => onSelectUser(reel.author.username)}
              className="font-semibold text-zinc-950 dark:text-white hover:underline mr-1.5"
            >
              {reel.author.username}
            </button>
            <span>{renderCaption(reel.caption)}</span>
          </p>
        )}

        <AnimatePresence>
          {commentsOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: EASE_SMOOTH }}
              className="overflow-hidden"
            >
              <div className="pt-3 mt-2 border-t border-black/[0.08] dark:border-white/[0.09] space-y-3">
                {loadingComments ? (
                  <p className="text-xs text-zinc-500">Loading comments…</p>
                ) : comments.length === 0 ? (
                  <p className="text-xs text-zinc-500">No comments yet. Start the conversation.</p>
                ) : (
                  <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                    {comments.map((c) => (
                      <div key={c.id} className="flex items-start justify-between gap-2 text-xs">
                        <div className="flex items-start gap-2 min-w-0">
                          <Avatar src={c.author.avatarUrl} name={c.author.fullName} size="xs" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onSelectUser(c.author.username)}
                                className="font-semibold text-zinc-950 dark:text-white hover:underline"
                              >
                                {c.author.username}
                              </button>
                              {c.author.isVerified && <VerifiedBadge size={12} />}
                              <span className="text-zinc-500 font-mono-nums">
                                {formatRelativeTime(c.createdAt)}
                              </span>
                            </div>
                            <p className="text-zinc-700 dark:text-zinc-300 mt-0.5 break-words">
                              {c.text}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {(c.authorId === currentUser.id || isSuperAdminUser(currentUser)) && (
                            <button
                              type="button"
                              aria-label={`Delete comment by ${c.author.username}`}
                              onClick={() => deleteComment(c.id)}
                              className="p-1 text-zinc-500 hover:text-rose-500"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                          {c.authorId !== currentUser.id && (
                            <button
                              type="button"
                              aria-label={`Report comment by ${c.author.username}`}
                              onClick={() => onReport('comment', c.id, `comment by ${c.author.username}`)}
                              className="p-1 text-zinc-500 hover:text-amber-500"
                            >
                              <ShieldAlert size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={submitComment} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add a comment…"
                    aria-label="Add a comment"
                    className="flex-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-black/[0.08] dark:border-white/[0.1] px-3 py-2 text-xs text-zinc-950 dark:text-white placeholder:text-zinc-500 focus:outline-none focus:border-zinc-950 dark:focus:border-[#D6F51B]"
                  />
                  <button
                    type="submit"
                    disabled={submittingComment || !commentText.trim()}
                    aria-label="Send comment"
                    className="min-h-[36px] px-3.5 rounded-xl bg-zinc-950 dark:bg-[#D6F51B] text-white dark:text-[#171A08] disabled:opacity-40 text-xs font-semibold flex items-center gap-1 transition-colors"
                  >
                    <Send size={13} strokeWidth={2} />
                    Post
                  </button>
                </form>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </article>
  );
};
