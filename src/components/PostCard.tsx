import React, { useState } from 'react';
import {
  Bookmark,
  Flag,
  Heart,
  ImageOff,
  MessageCircle,
  MoreHorizontal,
  Send,
  ShieldAlert,
  Trash2,
  UserX,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiRequest } from '../lib/api';
import { playUiSound } from '../lib/sound';
import { formatCompactCount, formatRelativeTime, isSuperAdminUser } from '../shared/domain';
import type { PostComment, PostItem, UserSelf } from '../shared/types';
import { Avatar, VerifiedBadge } from './Logo';
import { AnimatedLikeButton, EASE_SMOOTH } from './MotionPrimitives';

interface PostCardProps {
  post: PostItem;
  currentUser: UserSelf;
  variant?: 'feed' | 'card';
  onSelectUser: (username: string) => void;
  onSelectHashtag: (tag: string) => void;
  onPostUpdated: (updated: PostItem) => void;
  onPostDeleted: (postId: string) => void;
  onReport: (targetType: 'post' | 'user' | 'comment', targetId: string, label: string) => void;
  onBlockedUser: (userId: string) => void;
  onToast: (msg: string) => void;
}

export const PostCard: React.FC<PostCardProps> = ({
  post,
  currentUser,
  variant = 'card',
  onSelectUser,
  onSelectHashtag,
  onPostUpdated,
  onPostDeleted,
  onReport,
  onBlockedUser,
  onToast,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);

  const canDelete = post.authorId === currentUser.id || isSuperAdminUser(currentUser);

  const toggleLike = async () => {
    if (!post.isLiked) {
      playUiSound('like');
    } else {
      playUiSound('tap');
    }
    const optimistic: PostItem = {
      ...post,
      isLiked: !post.isLiked,
      likesCount: post.isLiked ? Math.max(0, post.likesCount - 1) : post.likesCount + 1,
    };
    onPostUpdated(optimistic);
    try {
      const res = await apiRequest<{ liked: boolean; likesCount: number }>(
        `/api/posts/${post.id}/like`,
        { method: 'POST' },
      );
      onPostUpdated({ ...post, isLiked: res.liked, likesCount: res.likesCount });
    } catch (err) {
      onPostUpdated(post);
      onToast(err instanceof Error ? err.message : 'Could not update like.');
    }
  };

  const handleMediaDoubleClick = () => {
    setHeartBurst(true);
    playUiSound('like');
    setTimeout(() => setHeartBurst(false), 700);
    if (!post.isLiked) {
      toggleLike();
    }
  };

  const toggleBookmark = async () => {
    playUiSound(post.isBookmarked ? 'tap' : 'bookmark');
    const optimistic: PostItem = {
      ...post,
      isBookmarked: !post.isBookmarked,
      bookmarksCount: post.isBookmarked
        ? Math.max(0, post.bookmarksCount - 1)
        : post.bookmarksCount + 1,
    };
    onPostUpdated(optimistic);
    try {
      const res = await apiRequest<{ bookmarked: boolean; bookmarksCount: number }>(
        `/api/posts/${post.id}/bookmark`,
        { method: 'POST' },
      );
      onPostUpdated({
        ...post,
        isBookmarked: res.bookmarked,
        bookmarksCount: res.bookmarksCount,
      });
      onToast(res.bookmarked ? 'Saved to bookmarks.' : 'Removed from bookmarks.');
    } catch (err) {
      onPostUpdated(post);
      onToast(err instanceof Error ? err.message : 'Could not update bookmark.');
    }
  };

  const handleShare = async () => {
    playUiSound('pop');
    try {
      const res = await apiRequest<{ sharesCount: number }>(`/api/posts/${post.id}/share`, {
        method: 'POST',
      });
      onPostUpdated({ ...post, sharesCount: res.sharesCount });
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(`${window.location.origin}/?post=${post.id}`).catch(() => {});
      }
      onToast('Post link copied to clipboard.');
    } catch {
      onToast('Post link ready to share.');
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
      const res = await apiRequest<{ comments: PostComment[] }>(`/api/posts/${post.id}/comments`);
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
        `/api/posts/${post.id}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ text }),
        },
      );
      playUiSound('send');
      setComments((prev) => [...prev, res.comment]);
      setCommentText('');
      onPostUpdated({ ...post, commentsCount: res.commentsCount });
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
      onPostUpdated({ ...post, commentsCount: Math.max(0, post.commentsCount - 1) });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete comment.');
    }
  };

  const handleDeletePost = async () => {
    setMenuOpen(false);
    try {
      await apiRequest(`/api/posts/${post.id}`, { method: 'DELETE' });
      onPostDeleted(post.id);
      onToast('Post deleted.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete post.');
    }
  };

  const handleBlockAuthor = async () => {
    setMenuOpen(false);
    try {
      await apiRequest(`/api/users/${post.authorId}/block`, { method: 'POST' });
      onBlockedUser(post.authorId);
      onToast(`Blocked ${post.author.username}.`);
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
            className="text-zinc-950 dark:text-zinc-100 hover:underline decoration-[#D6F51B] underline-offset-2 font-medium"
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
            className="text-zinc-950 dark:text-zinc-100 hover:underline font-medium"
          >
            {part}
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const isFeedVariant = variant === 'feed';

  return (
    <motion.article
      data-testid="feed-post-card"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_SMOOTH }}
      className={
        isFeedVariant
          ? 'border-b border-black/[0.08] dark:border-white/[0.09] pb-2 bg-transparent'
          : 'glass-card rounded-3xl overflow-hidden transition-colors'
      }
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 sm:px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onSelectUser(post.author.username)}
            className="shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dab-accent)]"
            aria-label={`View ${post.author.username} profile`}
          >
            <Avatar
              src={post.author.avatarUrl}
              name={post.author.fullName}
              size="sm"
              online={post.author.isOnline}
            />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSelectUser(post.author.username)}
                className="text-[13px] font-semibold text-zinc-950 dark:text-white hover:underline transition-colors truncate"
              >
                {post.author.username}
              </button>
              {post.author.isVerified && <VerifiedBadge size={13} />}
              <span className="text-[11px] text-zinc-400 dark:text-zinc-500" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-nums text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
                {formatRelativeTime(post.createdAt)}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              {post.author.fullName}
            </p>
          </div>
        </div>

        <div className="relative">
          <button
            type="button"
            aria-label="Post options"
            onClick={() => setMenuOpen((v) => !v)}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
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
                    onClick={handleDeletePost}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-rose-500 dark:text-rose-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] text-left"
                  >
                    <Trash2 size={14} strokeWidth={1.85} />
                    Delete post
                  </button>
                )}
                {post.authorId !== currentUser.id && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onReport('post', post.id, `post by ${post.author.username}`);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-zinc-900 dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05] text-left"
                    >
                      <Flag size={14} strokeWidth={1.85} />
                      Report post
                    </button>
                    <button
                      type="button"
                      onClick={handleBlockAuthor}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-rose-500 dark:text-rose-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] text-left"
                    >
                      <UserX size={14} strokeWidth={1.85} />
                      Block {post.author.username}
                    </button>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Media */}
      {post.mediaUrl && (
        <div
          onDoubleClick={handleMediaDoubleClick}
          className={`relative bg-zinc-100 dark:bg-black select-none ${
            isFeedVariant
              ? 'mx-3 sm:mx-4 rounded-xl overflow-hidden border border-black/[0.06] dark:border-white/[0.08]'
              : 'border-y border-black/[0.06] dark:border-white/[0.06]'
          }`}
        >
          {post.mediaType === 'video' ? (
            <video
              src={post.mediaUrl}
              controls
              playsInline
              preload="metadata"
              className="w-full max-h-[540px] object-contain mx-auto bg-black"
            />
          ) : !imgFailed ? (
            <img
              src={post.mediaUrl}
              alt={post.caption || `Post by ${post.author.username}`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full max-h-[540px] object-cover"
            />
          ) : (
            <div className="h-64 flex flex-col items-center justify-center gap-2 bg-zinc-100 dark:bg-[#141418] text-zinc-500">
              <ImageOff size={24} strokeWidth={1.85} />
              <span className="text-xs">Media preview unavailable</span>
            </div>
          )}

          <AnimatePresence>
            {heartBurst && (
              <motion.div
                initial={{ opacity: 0, scale: 0.45 }}
                animate={{ opacity: 1, scale: 1.18 }}
                exit={{ opacity: 0, scale: 1.4 }}
                transition={{ duration: 0.36, ease: EASE_SMOOTH }}
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <Heart size={80} className="fill-rose-500 text-rose-400 drop-shadow-lg" />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Actions & Caption */}
      <div className="px-3 sm:px-4 py-2.5 space-y-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 -ml-2">
            <AnimatedLikeButton
              liked={post.isLiked}
              onClick={toggleLike}
              ariaLabel={
                post.isLiked
                  ? `Unlike post by ${post.author.username}`
                  : `Like post by ${post.author.username}`
              }
            />

            <motion.button
              whileTap={{ scale: 0.88 }}
              type="button"
              onClick={loadComments}
              aria-label={`Comments on post by ${post.author.username}`}
              className="min-h-[40px] min-w-[40px] px-2 flex items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              <MessageCircle size={21} strokeWidth={1.85} />
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.88 }}
              type="button"
              onClick={handleShare}
              aria-label={`Share post by ${post.author.username}`}
              className="min-h-[40px] min-w-[40px] px-2 flex items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              <Send size={20} strokeWidth={1.85} />
            </motion.button>
          </div>

          <motion.button
            whileTap={{ scale: 0.85 }}
            animate={post.isBookmarked ? { scale: [1, 1.22, 1] } : { scale: 1 }}
            transition={{ duration: 0.25 }}
            type="button"
            onClick={toggleBookmark}
            aria-label={post.isBookmarked ? 'Remove bookmark' : 'Bookmark post'}
            className={`min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl transition-colors ${
              post.isBookmarked
                ? 'text-zinc-950 dark:text-[#D6F51B]'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <Bookmark
              size={21}
              strokeWidth={1.85}
              className={post.isBookmarked ? 'fill-current' : ''}
            />
          </motion.button>
        </div>

        {/* Counts Row */}
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-950 dark:text-white">
          <span className="font-mono-nums">
            {formatCompactCount(post.likesCount)} {post.likesCount === 1 ? 'like' : 'likes'}
          </span>
          {post.commentsCount > 0 && (
            <>
              <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={loadComments}
                className="font-mono-nums text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white font-medium"
              >
                {formatCompactCount(post.commentsCount)}{' '}
                {post.commentsCount === 1 ? 'comment' : 'comments'}
              </button>
            </>
          )}
          {post.sharesCount > 0 && (
            <>
              <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-nums text-zinc-600 dark:text-zinc-400 font-medium">
                {formatCompactCount(post.sharesCount)} {post.sharesCount === 1 ? 'share' : 'shares'}
              </span>
            </>
          )}
        </div>

        {post.caption && (
          <p className="text-[13px] text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
            <button
              type="button"
              onClick={() => onSelectUser(post.author.username)}
              className="font-semibold text-zinc-950 dark:text-white hover:underline mr-1.5"
            >
              {post.author.username}
            </button>
            <span>{renderCaption(post.caption)}</span>
          </p>
        )}

        {/* Comments Drawer */}
        <AnimatePresence>
          {commentsOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: EASE_SMOOTH }}
              className="overflow-hidden"
            >
              <div className="pt-3 mt-2 border-t border-black/[0.08] dark:border-white/[0.08] space-y-3">
                {loadingComments ? (
                  <p className="text-xs text-zinc-500">Loading comments…</p>
                ) : comments.length === 0 ? (
                  <p className="text-xs text-zinc-500">No comments yet. Start the conversation.</p>
                ) : (
                  <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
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
                              onClick={() =>
                                onReport('comment', c.id, `comment by ${c.author.username}`)
                              }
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
    </motion.article>
  );
};
