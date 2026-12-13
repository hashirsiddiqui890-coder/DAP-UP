import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Eye,
  Heart,
  MessageCircle,
  Pause,
  Play,
  Plus,
  Send,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { playUiSound } from '../lib/sound';
import { formatCompactCount } from '../shared/domain';
import type { PostComment, PostItem, UserSelf } from '../shared/types';
import { Avatar, VerifiedBadge } from './Logo';
import { EASE_SMOOTH, MagneticButton } from './MotionPrimitives';

interface ReelsViewProps {
  reels: PostItem[];
  currentUser: UserSelf;
  onSelectUser: (username: string) => void;
  onReelUpdated: (reel: PostItem) => void;
  onOpenCreateShort: () => void;
  onToast: (msg: string) => void;
}

export const ReelsView: React.FC<ReelsViewProps> = ({
  reels,
  currentUser,
  onSelectUser,
  onReelUpdated,
  onOpenCreateShort,
  onToast,
}) => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const active = reels[index] || null;

  useEffect(() => {
    if (!active) return;
    setCommentsOpen(false);
    setPaused(false);
    apiRequest<{ viewsCount: number }>(`/api/reels/${active.id}/view`, { method: 'POST' })
      .then((res) => {
        onReelUpdated({ ...active, viewsCount: res.viewsCount });
      })
      .catch(() => {});
  }, [active?.id]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (paused) {
      vid.pause();
    } else {
      vid.play().catch(() => {});
    }
  }, [paused, active?.id]);

  const handleWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaY) < 40) return;
    if (e.deltaY > 0 && index < reels.length - 1) {
      setIndex((i) => i + 1);
    } else if (e.deltaY < 0 && index > 0) {
      setIndex((i) => i - 1);
    }
  };

  const toggleLike = async () => {
    if (!active) return;
    playUiSound(active.isLiked ? 'tap' : 'like');
    try {
      const res = await apiRequest<{ liked: boolean; likesCount: number }>(
        `/api/posts/${active.id}/like`,
        { method: 'POST' },
      );
      onReelUpdated({ ...active, isLiked: res.liked, likesCount: res.likesCount });
    } catch {
      onToast('Could not like short video.');
    }
  };

  const toggleFollow = async () => {
    if (!active) return;
    playUiSound('pop');
    try {
      const res = await apiRequest<{ following: boolean; followersCount: number }>(
        `/api/users/${active.authorId}/follow`,
        { method: 'POST' },
      );
      onReelUpdated({
        ...active,
        author: { ...active.author, isFollowing: res.following, followersCount: res.followersCount },
      });
    } catch {
      onToast('Could not update follow.');
    }
  };

  const openComments = async () => {
    if (!active) return;
    playUiSound('tap');
    setCommentsOpen(true);
    try {
      const res = await apiRequest<{ comments: PostComment[] }>(`/api/posts/${active.id}/comments`);
      setComments(res.comments);
    } catch {
      setComments([]);
    }
  };

  const postComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !commentText.trim()) return;
    try {
      const res = await apiRequest<{ comment: PostComment; commentsCount: number }>(
        `/api/posts/${active.id}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ text: commentText.trim() }),
        },
      );
      playUiSound('send');
      setComments((prev) => [...prev, res.comment]);
      setCommentText('');
      onReelUpdated({ ...active, commentsCount: res.commentsCount });
    } catch {
      onToast('Could not post comment.');
    }
  };

  const shareReel = async () => {
    if (!active) return;
    playUiSound('pop');
    try {
      const res = await apiRequest<{ sharesCount: number }>(`/api/posts/${active.id}/share`, {
        method: 'POST',
      });
      onReelUpdated({ ...active, sharesCount: res.sharesCount });
      onToast('Short video link copied.');
    } catch {
      onToast('Ready to share.');
    }
  };

  if (!active) {
    return (
      <div className="glass-card rounded-3xl p-10 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.09] flex items-center justify-center text-[#556B00] dark:text-[#D6F51B] mx-auto">
          <Clapperboard size={22} strokeWidth={1.85} />
        </div>
        <div>
          <p className="font-editorial text-2xl text-zinc-950 dark:text-white">No Short Videos Yet</p>
          <p className="text-sm text-zinc-500 dark:text-[#A1A1AA] mt-1">
            Upload the first DAB UP short reel to kick off the vertical feed.
          </p>
        </div>
        <MagneticButton
          type="button"
          onClick={onOpenCreateShort}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors"
        >
          <Plus size={15} strokeWidth={2} /> Create Short Video
        </MagneticButton>
      </div>
    );
  }

  return (
    <div onWheel={handleWheel} className="flex flex-col items-center gap-4">
      <div className="w-full max-w-[440px] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Clapperboard size={20} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />
          <div>
            <h1 className="font-editorial text-3xl text-zinc-950 dark:text-white leading-none">Reels</h1>
            <p className="text-xs text-zinc-500 dark:text-[#A1A1AA] mt-0.5">Vertical short-form creator stream</p>
          </div>
        </div>
        <MagneticButton
          type="button"
          onClick={onOpenCreateShort}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors shadow-[0_6px_20px_-6px_rgba(214,245,27,0.45)]"
        >
          <Plus size={14} strokeWidth={2} /> Upload Short
        </MagneticButton>
      </div>

      {/* Custom DAB UP Short Video Stage */}
      <div className="relative w-full max-w-[440px] h-[72vh] min-h-[520px] max-h-[760px] rounded-3xl overflow-hidden bg-black border border-black/[0.08] dark:border-white/[0.1] shadow-xl">
        {active.mediaType === 'video' ? (
          <video
            ref={videoRef}
            src={active.mediaUrl}
            autoPlay
            loop
            muted={muted}
            playsInline
            onClick={() => setPaused((p) => !p)}
            className="w-full h-full object-cover cursor-pointer"
          />
        ) : (
          <div
            onClick={() => setPaused((p) => !p)}
            className="w-full h-full relative cursor-pointer"
          >
            <img
              src={active.mediaUrl}
              alt={active.caption}
              className={`w-full h-full object-cover transition-transform duration-[6000ms] ease-out ${
                paused ? 'scale-100' : 'scale-105'
              }`}
            />
          </div>
        )}

        {/* Scrim */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

        {/* Top Bar Controls */}
        <div className="absolute top-4 left-4 right-4 flex items-center justify-between z-10">
          <span className="text-xs font-mono-nums text-white bg-black/55 backdrop-blur-md px-2.5 py-1 rounded-xl border border-white/10">
            {index + 1} / {reels.length} · {active.durationSec || 30}s
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={paused ? 'Play short video' : 'Pause short video'}
              onClick={() => setPaused((p) => !p)}
              className="w-9 h-9 rounded-full bg-black/55 backdrop-blur-md border border-white/10 text-white flex items-center justify-center hover:bg-black/75 transition-colors"
            >
              {paused ? <Play size={16} strokeWidth={1.85} /> : <Pause size={16} strokeWidth={1.85} />}
            </button>
            <button
              type="button"
              aria-label={muted ? 'Unmute short video' : 'Mute short video'}
              onClick={() => setMuted((m) => !m)}
              className="w-9 h-9 rounded-full bg-black/55 backdrop-blur-md border border-white/10 text-white flex items-center justify-center hover:bg-black/75 transition-colors"
            >
              {muted ? <VolumeX size={16} strokeWidth={1.85} /> : <Volume2 size={16} strokeWidth={1.85} />}
            </button>
          </div>
        </div>

        {/* Right Action Rail */}
        <div className="absolute right-3 bottom-24 z-10 flex flex-col items-center gap-3.5">
          <motion.button
            whileTap={{ scale: 0.84 }}
            type="button"
            onClick={toggleLike}
            aria-label="Like short video"
            className="flex flex-col items-center gap-1 text-white"
          >
            <span
              className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border border-white/10 transition-colors ${
                active.isLiked ? 'bg-[#D6F51B] text-[#171A08] shadow-[0_0_16px_rgba(214,245,27,0.55)]' : 'bg-black/55 text-white hover:bg-black/75'
              }`}
            >
              <Heart size={20} strokeWidth={1.85} className={active.isLiked ? 'fill-[#171A08]' : ''} />
            </span>
            <span className="font-mono-nums text-[11px] font-medium">
              {formatCompactCount(active.likesCount)}
            </span>
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.86 }}
            type="button"
            onClick={openComments}
            aria-label="Open short video comments"
            className="flex flex-col items-center gap-1 text-white"
          >
            <span className="w-11 h-11 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/10 flex items-center justify-center transition-colors">
              <MessageCircle size={20} strokeWidth={1.85} />
            </span>
            <span className="font-mono-nums text-[11px] font-medium">
              {formatCompactCount(active.commentsCount)}
            </span>
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.86 }}
            type="button"
            onClick={shareReel}
            aria-label="Share short video"
            className="flex flex-col items-center gap-1 text-white"
          >
            <span className="w-11 h-11 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-white/10 flex items-center justify-center transition-colors">
              <Send size={19} strokeWidth={1.85} />
            </span>
            <span className="font-mono-nums text-[11px] font-medium">
              {formatCompactCount(active.sharesCount)}
            </span>
          </motion.button>

          <div className="flex flex-col items-center gap-1 text-[#A1A1AA]">
            <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md border border-white/10 flex items-center justify-center">
              <Eye size={18} strokeWidth={1.85} />
            </span>
            <span className="font-mono-nums text-[11px]">
              {formatCompactCount(active.viewsCount)}
            </span>
          </div>
        </div>

        {/* Bottom Creator Metadata & Caption */}
        <div className="absolute bottom-4 left-4 right-16 z-10 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onSelectUser(active.author.username)}
              className="flex items-center gap-2 text-left"
            >
              <Avatar src={active.author.avatarUrl} name={active.author.fullName} size="sm" />
              <span className="text-sm font-bold text-white hover:text-[#D6F51B] transition-colors">
                {active.author.username}
              </span>
              {active.author.isVerified && <VerifiedBadge size={14} />}
            </button>
            {active.authorId !== currentUser.id && (
              <button
                type="button"
                onClick={toggleFollow}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors ${
                  active.author.isFollowing
                    ? 'bg-white/15 text-white'
                    : 'bg-[#D6F51B] hover:bg-[#c5e316] text-[#171A08]'
                }`}
              >
                {active.author.isFollowing ? (
                  <UserCheck size={12} strokeWidth={1.85} />
                ) : (
                  <UserPlus size={12} strokeWidth={1.85} />
                )}
                {active.author.isFollowing ? 'Following' : 'Follow'}
              </button>
            )}
          </div>
          <p className="text-xs sm:text-sm text-white/95 leading-relaxed line-clamp-3">
            {active.caption}
          </p>
        </div>

        {/* Vertical Navigation Buttons */}
        <div className="absolute right-3 top-1/2 -translate-y-1/2 z-10 flex flex-col gap-2">
          <button
            type="button"
            aria-label="Previous short video"
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            className="w-9 h-9 rounded-full bg-black/55 backdrop-blur-md border border-white/10 text-white disabled:opacity-25 flex items-center justify-center hover:bg-[#D6F51B] hover:text-[#171A08] transition-colors"
          >
            <ChevronUp size={18} strokeWidth={1.85} />
          </button>
          <button
            type="button"
            aria-label="Next short video"
            disabled={index >= reels.length - 1}
            onClick={() => setIndex((i) => Math.min(reels.length - 1, i + 1))}
            className="w-9 h-9 rounded-full bg-black/55 backdrop-blur-md border border-white/10 text-white disabled:opacity-25 flex items-center justify-center hover:bg-[#D6F51B] hover:text-[#171A08] transition-colors"
          >
            <ChevronDown size={18} strokeWidth={1.85} />
          </button>
        </div>

        {/* Slide-up Glass Comments Drawer */}
        <AnimatePresence>
          {commentsOpen && (
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.24, ease: EASE_SMOOTH }}
              className="absolute inset-x-0 bottom-0 h-[62%] glass-elevated rounded-t-3xl z-20 flex flex-col p-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-black/[0.08] dark:border-white/[0.08]">
                <h3 className="font-editorial text-xl text-zinc-950 dark:text-white">
                  Comments ({active.commentsCount})
                </h3>
                <button
                  type="button"
                  aria-label="Close comments"
                  onClick={() => setCommentsOpen(false)}
                  className="p-1 text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white"
                >
                  <X size={16} strokeWidth={1.85} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto py-3 space-y-3">
                {comments.length === 0 ? (
                  <p className="text-xs text-zinc-500 dark:text-[#71717A] text-center py-8">No comments yet.</p>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="flex items-start gap-2.5 text-xs">
                      <Avatar src={c.author.avatarUrl} name={c.author.fullName} size="xs" />
                      <div>
                        <span className="font-semibold text-zinc-950 dark:text-white">{c.author.username}</span>
                        <p className="text-zinc-600 dark:text-[#A1A1AA] mt-0.5">{c.text}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={postComment} className="flex items-center gap-2 pt-2 border-t border-black/[0.08] dark:border-white/[0.08]">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Write a comment…"
                  className="flex-1 rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-xs text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                />
                <button
                  type="submit"
                  disabled={!commentText.trim()}
                  className="px-3 py-2 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] text-[#171A08] disabled:opacity-40 transition-colors"
                >
                  <Send size={14} strokeWidth={1.85} />
                </button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
