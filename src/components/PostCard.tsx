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
            className="text-[#A78BFA] hover:text-violet-300 font-medium"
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
            className="text-violet-300 hover:underline font-medium"
          >
            {part}
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <motion.article
      data-testid="feed-post-card"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_SMOOTH }}
      className="glass-card rounded-3xl overflow-hidden hover:border-white/[0.12] transition-colors"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 sm:px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onSelectUser(post.author.username)}
            className="shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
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
                className="text-sm font-semibold text-white hover:text-[#A78BFA] transition-colors truncate"
              >
                {post.author.username}
              </button>
              {post.author.isVerified && <VerifiedBadge size={14} />}
              <span className="text-xs text-[#71717A]" aria-hidden="true">·</span>
              <span className="font-mono-nums text-xs text-[#A1A1AA]">
                {formatRelativeTime(post.createdAt)}
              </span>
            </div>
            <p className="text-xs text-[#71717A] truncate">{post.author.fullName}</p>
          </div>
        </div>

        <div className="relative">
          <button
            type="button"
            aria-label="Post options"
            onClick={() => setMenuOpen((v) => !v)}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <MoreHorizontal size={20} strokeWidth={1.85} />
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
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-rose-400 hover:bg-white/[0.05] text-left"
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
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-white hover:bg-white/[0.05] text-left"
                    >
                      <Flag size={14} strokeWidth={1.85} />
                      Report post
                    </button>
                    <button
                      type="button"
                      onClick={handleBlockAuthor}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-rose-300 hover:bg-white/[0.05] text-left"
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
          className="relative bg-[#0D0D10] border-y border-white/[0.06] select-none"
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
            <div className="h-64 flex flex-col items-center justify-center gap-2 bg-[#141418] text-[#71717A]">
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
                <Heart
                  size={80}
                  className="fill-[#8B5CF6] text-[#A78BFA] drop-shadow-[0_0_28px_rgba(139,92,246,0.8)]"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Instagram-style Actions & Caption */}
      <div className="px-4 sm:px-5 py-3.5 space-y-2">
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
              className="min-h-[40px] min-w-[40px] px-2 flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-white transition-colors"
            >
              <MessageCircle size={22} strokeWidth={1.85} />
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.88 }}
              type="button"
              onClick={handleShare}
              aria-label={`Share post by ${post.author.username}`}
              className="min-h-[40px] min-w-[40px] px-2 flex items-center justify-center rounded-xl text-[#A1A1AA] hover:text-white transition-colors"
            >
              <Send size={21} strokeWidth={1.85} />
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
                ? 'text-[#A78BFA]'
                : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            <Bookmark
              size={22}
              strokeWidth={1.85}
              className={post.isBookmarked ? 'fill-[#8B5CF6] text-[#A78BFA]' : ''}
            />
          </motion.button>
        </div>

        {/* Counts Row */}
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <span className="font-mono-nums">
            {formatCompactCount(post.likesCount)} {post.likesCount === 1 ? 'like' : 'likes'}
          </span>
          {post.commentsCount > 0 && (
            <>
              <span className="text-[#71717A]" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={loadComments}
                className="font-mono-nums text-[#A1A1AA] hover:text-white font-medium"
              >
                {formatCompactCount(post.commentsCount)} {post.commentsCount === 1 ? 'comment' : 'comments'}
              </button>
            </>
          )}
          {post.sharesCount > 0 && (
            <>
              <span className="text-[#71717A]" aria-hidden="true">·</span>
              <span className="font-mono-nums text-[#A1A1AA] font-medium">
                {formatCompactCount(post.sharesCount)} {post.sharesCount === 1 ? 'share' : 'shares'}
              </span>
            </>
          )}
        </div>

        {post.caption && (
          <p className="text-sm text-[#A1A1AA] leading-relaxed whitespace-pre-wrap">
            <button
              type="button"
              onClick={() => onSelectUser(post.author.username)}
              className="font-semibold text-white hover:text-[#A78BFA] mr-1.5"
            >
              {post.author.username}
            </button>
            <span className="text-white/90">{renderCaption(post.caption)}</span>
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
              <div className="pt-3 mt-2 border-t border-white/[0.08] space-y-3">
                {loadingComments ? (
                  <p className="text-xs text-[#71717A]">Loading comments…</p>
                ) : comments.length === 0 ? (
                  <p className="text-xs text-[#71717A]">No comments yet. Start the conversation.</p>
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
                                className="font-semibold text-white hover:text-[#A78BFA]"
                              >
                                {c.author.username}
                              </button>
                              {c.author.isVerified && <VerifiedBadge size={12} />}
                              <span className="text-[#71717A] font-mono-nums">
                                {formatRelativeTime(c.createdAt)}
                              </span>
                            </div>
                            <p className="text-[#A1A1AA] mt-0.5 break-words">{c.text}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {(c.authorId === currentUser.id || isSuperAdminUser(currentUser)) && (
                            <button
                              type="button"
                              aria-label={`Delete comment by ${c.author.username}`}
                              onClick={() => deleteComment(c.id)}
                              className="p-1 text-[#71717A] hover:text-rose-400"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                          {c.authorId !== currentUser.id && (
                            <button
                              type="button"
                              aria-label={`Report comment by ${c.author.username}`}
                              onClick={() => onReport('comment', c.id, `comment by ${c.author.username}`)}
                              className="p-1 text-[#71717A] hover:text-amber-400"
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
                    className="flex-1 rounded-xl bg-[#121216]/90 border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#8B5CF6]"
                  />
                  <button
                    type="submit"
                    disabled={submittingComment || !commentText.trim()}
                    aria-label="Send comment"
                    className="min-h-[36px] px-3.5 rounded-xl bg-[#6D28D9] hover:bg-[#7C3AED] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 transition-colors"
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
