import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  Heart,
  Loader2,
  Plus,
  Send,
  ThumbsUp,
  X,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { playUiSound } from '../lib/sound';
import { formatRelativeTime } from '../shared/domain';
import type { HighlightItem, StoryItem, UserPublic, UserSelf } from '../shared/types';
import { Avatar, VerifiedBadge } from './Logo';
import { EASE_SMOOTH } from './MotionPrimitives';

interface StoriesBarProps {
  stories: StoryItem[];
  currentUser: UserSelf;
  onAddStory: () => void;
  onStoryViewed: (storyId: string) => void;
  onHighlightSaved?: (highlight: HighlightItem) => void;
  onToast: (msg: string) => void;
}

const STORY_REACTIONS = [
  { emoji: '⚡', label: 'Zap', Icon: Zap },
  { emoji: '🔥', label: 'Fire', Icon: Flame },
  { emoji: '💚', label: 'Love', Icon: Heart },
  { emoji: '👏', label: 'Applause', Icon: ThumbsUp },
] as const;

export const StoriesBar: React.FC<StoriesBarProps> = ({
  stories,
  currentUser,
  onAddStory,
  onStoryViewed,
  onHighlightSaved,
  onToast,
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');
  const [viewersList, setViewersList] = useState<UserPublic[]>([]);
  const [showViewers, setShowViewers] = useState(false);

  // Add to Highlight state
  const [showHighlightPicker, setShowHighlightPicker] = useState(false);
  const [myHighlights, setMyHighlights] = useState<HighlightItem[]>([]);
  const [loadingHighlights, setLoadingHighlights] = useState(false);
  const [newHighlightTitle, setNewHighlightTitle] = useState('');
  const [savingHighlight, setSavingHighlight] = useState(false);

  const orderedStories = useMemo(() => {
    const mine = stories.filter((s) => s.authorId === currentUser.id);
    const others = stories.filter((s) => s.authorId !== currentUser.id);
    return [...mine, ...others];
  }, [stories, currentUser.id]);

  const activeStory = activeIndex !== null ? orderedStories[activeIndex] || null : null;

  useEffect(() => {
    if (!activeStory) return;
    setShowViewers(false);
    setShowHighlightPicker(false);
    setNewHighlightTitle('');
    apiRequest<{ viewersCount: number; viewers: UserPublic[] }>(`/api/stories/${activeStory.id}/view`, {
      method: 'POST',
    })
      .then((res) => {
        setViewersList(res.viewers || []);
        onStoryViewed(activeStory.id);
      })
      .catch(() => {});
  }, [activeStory?.id]);

  useEffect(() => {
    if (activeIndex === null || showViewers || showHighlightPicker) return;
    if (activeStory?.mediaType === 'video') return;
    const timer = setTimeout(() => {
      if (activeIndex < orderedStories.length - 1) {
        setActiveIndex(activeIndex + 1);
      } else {
        setActiveIndex(null);
      }
    }, 6000);
    return () => clearTimeout(timer);
  }, [activeIndex, orderedStories.length, showViewers, showHighlightPicker, activeStory?.mediaType]);

  const openHighlightPicker = async () => {
    setShowViewers(false);
    const next = !showHighlightPicker;
    setShowHighlightPicker(next);
    if (!next) return;
    setLoadingHighlights(true);
    try {
      const res = await apiRequest<{ highlights: HighlightItem[] }>('/api/highlights/mine');
      setMyHighlights(res.highlights || []);
    } catch {
      setMyHighlights([]);
    } finally {
      setLoadingHighlights(false);
    }
  };

  const handleAddToExistingHighlight = async (hl: HighlightItem) => {
    if (!activeStory) return;
    setSavingHighlight(true);
    try {
      const res = await apiRequest<{ highlight: HighlightItem }>(
        `/api/highlights/${hl.id}/stories`,
        {
          method: 'POST',
          body: JSON.stringify({ storyId: activeStory.id }),
        },
      );
      playUiSound('bookmark');
      setMyHighlights((prev) => prev.map((item) => (item.id === hl.id ? res.highlight : item)));
      onHighlightSaved?.(res.highlight);
      setShowHighlightPicker(false);
      onToast(`Added story to "${hl.title}" highlight.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add story to highlight.');
    } finally {
      setSavingHighlight(false);
    }
  };

  const handleCreateHighlightFromStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStory || !newHighlightTitle.trim()) return;
    setSavingHighlight(true);
    try {
      const res = await apiRequest<{ highlight: HighlightItem }>('/api/highlights', {
        method: 'POST',
        body: JSON.stringify({
          title: newHighlightTitle.trim(),
          storyId: activeStory.id,
        }),
      });
      playUiSound('bookmark');
      setMyHighlights((prev) => [res.highlight, ...prev]);
      onHighlightSaved?.(res.highlight);
      setNewHighlightTitle('');
      setShowHighlightPicker(false);
      onToast(`Saved "${res.highlight.title}" to your profile highlights.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create highlight.');
    } finally {
      setSavingHighlight(false);
    }
  };

  const sendReaction = async (emoji: string, label: string) => {
    if (!activeStory) return;
    playUiSound('like');
    try {
      await apiRequest(`/api/stories/${activeStory.id}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
      onToast(`Sent ${label} reaction.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to react.');
    }
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStory || !replyText.trim()) return;
    try {
      await apiRequest(`/api/stories/${activeStory.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ text: replyText.trim() }),
      });
      playUiSound('send');
      setReplyText('');
      onToast('Story reply sent to messages.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send reply.');
    }
  };

  return (
    <>
      <section
        aria-label="Stories"
        className="w-full border-b border-black/[0.08] dark:border-white/[0.09] px-3 sm:px-4 py-2.5"
      >
        <div className="flex items-center gap-3.5 overflow-x-auto no-scrollbar">
          {/* Add Story button */}
          <motion.button
            whileTap={{ scale: 0.95 }}
            type="button"
            onClick={onAddStory}
            aria-label="Add to your story"
            className="flex flex-col items-center gap-1 shrink-0 group focus:outline-none"
          >
            <div className="relative w-[52px] h-[52px] rounded-full p-[2px] border border-black/[0.12] dark:border-white/[0.18] flex items-center justify-center transition-colors">
              <Avatar src={currentUser.avatarUrl} name={currentUser.fullName} size="md" />
              <span className="absolute -bottom-0.5 -right-0.5 w-[18px] h-[18px] rounded-full bg-[var(--dab-accent)] border-2 border-[#FAFAFA] dark:border-[#09090B] flex items-center justify-center text-[var(--dab-on-accent)]">
                <Plus size={11} strokeWidth={2.7} />
              </span>
            </div>
            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 group-hover:text-zinc-950 dark:group-hover:text-white max-w-[60px] truncate transition-colors">
              Your Story
            </span>
          </motion.button>

          {orderedStories.length === 0 ? (
            <button
              type="button"
              onClick={onAddStory}
              className="text-left text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors truncate py-2"
            >
              Share a 24h photo or video story
            </button>
          ) : (
            orderedStories.map((story, idx) => (
              <motion.button
                key={story.id}
                whileTap={{ scale: 0.95 }}
                type="button"
                aria-label={
                  story.authorId === currentUser.id
                    ? 'View your story'
                    : `View story by ${story.author.username}`
                }
                onClick={() => {
                  playUiSound('tap');
                  setActiveIndex(idx);
                }}
                className="flex flex-col items-center gap-1 shrink-0 group focus:outline-none"
              >
                <div
                  className={`p-[1.5px] rounded-full transition-transform duration-200 group-hover:scale-[1.03] ${
                    story.isViewed
                      ? 'bg-zinc-300 dark:bg-zinc-700'
                      : 'bg-[var(--dab-accent)]'
                  }`}
                >
                  <div className="p-[2px] rounded-full bg-[#FAFAFA] dark:bg-[#09090B]">
                    <Avatar src={story.author.avatarUrl} name={story.author.fullName} size="md" />
                  </div>
                </div>
                <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 group-hover:text-zinc-950 dark:group-hover:text-white max-w-[62px] truncate transition-colors">
                  {story.authorId === currentUser.id ? 'You' : story.author.username}
                </span>
              </motion.button>
            ))
          )}
        </div>
      </section>

      {/* Full-screen Story Viewer */}
      <AnimatePresence>
        {activeStory && activeIndex !== null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            role="dialog"
            aria-modal="true"
            aria-label={`Story by ${activeStory.author.username}`}
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xl flex items-center justify-center p-2 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.22, ease: EASE_SMOOTH }}
              className="relative w-full max-w-md h-[88vh] max-h-[780px] rounded-3xl overflow-hidden glass-elevated flex flex-col"
            >
              {/* Animated Progress Indicators */}
              <div className="absolute top-3 left-3 right-3 z-20 flex items-center gap-1.5">
                {orderedStories.map((s, i) => (
                  <div key={s.id} className="h-1 flex-1 rounded-full bg-white/20 overflow-hidden">
                    {i < activeIndex ? (
                      <div className="h-full w-full rounded-full bg-[#D6F51B]" />
                    ) : i === activeIndex ? (
                      <motion.div
                        key={`prog-${activeStory.id}-${showViewers || showHighlightPicker ? 'paused' : 'run'}`}
                        initial={{ width: '0%' }}
                        animate={{
                          width: showViewers || showHighlightPicker || activeStory.mediaType === 'video' ? '35%' : '100%',
                        }}
                        transition={{ duration: 6, ease: 'linear' }}
                        className="h-full rounded-full bg-[#D6F51B]"
                      />
                    ) : (
                      <div className="h-full w-0" />
                    )}
                  </div>
                ))}
              </div>

              {/* Header */}
              <div className="absolute top-6 left-4 right-4 z-20 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Avatar src={activeStory.author.avatarUrl} name={activeStory.author.fullName} size="sm" />
                  <div>
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-semibold text-white">
                        {activeStory.author.username}
                      </span>
                      {activeStory.author.isVerified && <VerifiedBadge size={13} />}
                    </div>
                    <span className="text-[11px] text-[#A1A1AA] font-mono-nums">
                      {formatRelativeTime(activeStory.createdAt)} · 24h Story
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label="Close story viewer"
                  onClick={() => setActiveIndex(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-black/55 backdrop-blur-md text-white hover:bg-black/80 transition-colors"
                >
                  <X size={18} strokeWidth={1.85} />
                </button>
              </div>

              {/* Media */}
              <div className="relative flex-1 bg-[#0D0D10] flex items-center justify-center overflow-hidden">
                {activeStory.mediaType === 'video' ? (
                  <video
                    src={activeStory.mediaUrl}
                    autoPlay
                    playsInline
                    controls
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={activeStory.mediaUrl}
                    alt={activeStory.caption || 'Story'}
                    className="w-full h-full object-cover"
                  />
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
                <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/70 to-transparent" />

                {/* Left / Right Nav */}
                <button
                  type="button"
                  aria-label="Previous story"
                  disabled={activeIndex === 0}
                  onClick={() => setActiveIndex((i) => (i !== null && i > 0 ? i - 1 : i))}
                  className="absolute left-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-black/45 backdrop-blur-md text-white disabled:opacity-20 hover:bg-black/70 transition-colors"
                >
                  <ChevronLeft size={20} strokeWidth={1.85} />
                </button>
                <button
                  type="button"
                  aria-label="Next story"
                  onClick={() =>
                    setActiveIndex((i) =>
                      i !== null && i < orderedStories.length - 1 ? i + 1 : null,
                    )
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-black/45 backdrop-blur-md text-white hover:bg-black/70 transition-colors"
                >
                  <ChevronRight size={20} strokeWidth={1.85} />
                </button>

                {activeStory.caption && (
                  <p className="absolute bottom-6 left-4 right-4 text-sm text-white font-medium drop-shadow">
                    {activeStory.caption}
                  </p>
                )}
              </div>

              {/* Footer Controls */}
              <div className="relative z-20 p-3.5 bg-[#141418]/95 border-t border-white/[0.08] space-y-2.5">
                {activeStory.authorId === currentUser.id ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowHighlightPicker(false);
                          setShowViewers((v) => !v);
                        }}
                        className="flex items-center gap-2 text-xs font-medium text-[#A1A1AA] hover:text-white px-2.5 py-1.5 rounded-xl bg-white/[0.05] border border-white/[0.08] transition-colors"
                      >
                        <Eye size={14} strokeWidth={1.85} className="text-[#D6F51B]" />
                        <span className="font-mono-nums text-white">{activeStory.viewersCount}</span> viewers
                      </button>

                      <button
                        type="button"
                        onClick={openHighlightPicker}
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#171A08] bg-[#D6F51B] hover:bg-[#c5e316] px-3 py-1.5 rounded-xl transition-colors"
                      >
                        <BookmarkPlus size={14} strokeWidth={1.85} />
                        Add to Highlight
                      </button>
                    </div>

                    {showViewers && (
                      <div className="max-h-28 overflow-y-auto space-y-1.5 border-t border-white/[0.08] pt-2">
                        {viewersList.length === 0 ? (
                          <p className="text-xs text-[#71717A]">No viewers yet.</p>
                        ) : (
                          viewersList.map((v) => (
                            <div key={v.id} className="flex items-center gap-2 text-xs text-white">
                              <Avatar src={v.avatarUrl} name={v.fullName} size="xs" />
                              <span>{v.username}</span>
                              {v.isVerified && <VerifiedBadge size={12} />}
                            </div>
                          ))
                        )}
                      </div>
                    )}

                    {showHighlightPicker && (
                      <div className="border-t border-white/[0.08] pt-2.5 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-white">Save to Highlight</span>
                          <button
                            type="button"
                            onClick={() => setShowHighlightPicker(false)}
                            className="text-[11px] text-[#A1A1AA] hover:text-white"
                          >
                            Close
                          </button>
                        </div>

                        {loadingHighlights ? (
                          <div className="flex items-center gap-2 text-xs text-[#A1A1AA] py-1">
                            <Loader2 size={13} className="animate-spin text-[#D6F51B]" /> Loading highlights…
                          </div>
                        ) : myHighlights.length > 0 ? (
                          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                            {myHighlights.map((hl) => {
                              const alreadyAdded = hl.storyIds?.includes(activeStory.id);
                              return (
                                <button
                                  key={hl.id}
                                  type="button"
                                  disabled={savingHighlight || alreadyAdded}
                                  onClick={() => handleAddToExistingHighlight(hl)}
                                  className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                                    alreadyAdded
                                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                      : 'bg-white/[0.04] border-white/[0.09] hover:border-[#D6F51B] text-white'
                                  }`}
                                >
                                  {alreadyAdded ? <Check size={12} /> : <Plus size={12} />}
                                  {hl.title}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}

                        <form onSubmit={handleCreateHighlightFromStory} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={newHighlightTitle}
                            onChange={(e) => setNewHighlightTitle(e.target.value)}
                            placeholder="New highlight title…"
                            aria-label="New highlight title"
                            maxLength={32}
                            className="flex-1 rounded-xl bg-[#121216] border border-white/[0.08] px-3 py-1.5 text-xs text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#D6F51B]"
                          />
                          <button
                            type="submit"
                            disabled={savingHighlight || !newHighlightTitle.trim()}
                            className="px-3 py-1.5 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] disabled:opacity-40 text-xs font-semibold text-[#171A08] whitespace-nowrap"
                          >
                            {savingHighlight ? 'Saving…' : 'Create'}
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {STORY_REACTIONS.map(({ emoji, label, Icon }) => (
                          <motion.button
                            key={emoji}
                            whileTap={{ scale: 0.86 }}
                            type="button"
                            onClick={() => sendReaction(emoji, label)}
                            className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/[0.09] hover:border-[#D6F51B] hover:bg-[#D6F51B]/20 text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors"
                            aria-label={`React with ${label}`}
                          >
                            <Icon size={15} strokeWidth={1.85} />
                          </motion.button>
                        ))}
                      </div>
                      <span className="text-[11px] text-[#71717A] flex items-center gap-1">
                        <Zap size={11} strokeWidth={1.85} className="text-[#D6F51B]" /> Quick react
                      </span>
                    </div>
                    <form onSubmit={sendReply} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={`Reply to ${activeStory.author.username}…`}
                        className="flex-1 rounded-xl bg-[#121216] border border-white/[0.08] px-3 py-2 text-xs text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#D6F51B]"
                      />
                      <button
                        type="submit"
                        disabled={!replyText.trim()}
                        aria-label="Send story reply"
                        className="min-h-[36px] px-3 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] disabled:opacity-40 text-[#171A08] transition-colors"
                      >
                        <Send size={14} strokeWidth={1.85} />
                      </button>
                    </form>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
