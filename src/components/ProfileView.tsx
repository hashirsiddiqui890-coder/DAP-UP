import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BadgeCheck,
  Bell,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Flag,
  Grid,
  Heart,
  Loader2,
  MessageCircle,
  Play,
  Plus,
  Settings,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { apiRequest, uploadMediaFile } from '../lib/api';
import { playUiSound } from '../lib/sound';
import { formatCompactCount } from '../shared/domain';
import type {
  HighlightItem,
  PostItem,
  StoryItem,
  UserPublic,
  UserSelf,
  VerificationEvaluation,
} from '../shared/types';
import { Avatar, VerifiedBadge } from './Logo';
import { EASE_SMOOTH, MagneticButton, ProfileSkeleton } from './MotionPrimitives';
import { PostCard } from './PostCard';

interface ProfileViewProps {
  targetUsername: string;
  currentUser: UserSelf;
  unreadNotifications?: number;
  onUpdateSelf: (user: UserSelf) => void;
  onStartChat: (userId: string) => void;
  onSelectUser: (username: string) => void;
  onSelectHashtag: (tag: string) => void;
  onOpenNotifications?: () => void;
  onOpenSettings?: () => void;
  onReport: (targetType: 'user' | 'post' | 'comment', targetId: string, label: string) => void;
  onToast: (msg: string) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  targetUsername,
  currentUser,
  unreadNotifications = 0,
  onUpdateSelf,
  onStartChat,
  onSelectUser,
  onSelectHashtag,
  onOpenNotifications,
  onOpenSettings,
  onReport,
  onToast,
}) => {
  const [profile, setProfile] = useState<UserPublic | null>(null);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [bookmarks, setBookmarks] = useState<PostItem[]>([]);
  const [highlights, setHighlights] = useState<HighlightItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'posts' | 'bookmarks'>('posts');
  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);

  // Edit profile modal
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Highlight modals
  const [activeHighlight, setActiveHighlight] = useState<HighlightItem | null>(null);
  const [hlStoryIndex, setHlStoryIndex] = useState(0);
  const [newHighlightOpen, setNewHighlightOpen] = useState(false);
  const [hlSourceTab, setHlSourceTab] = useState<'stories' | 'upload'>('stories');
  const [myStories, setMyStories] = useState<StoryItem[]>([]);
  const [loadingMyStories, setLoadingMyStories] = useState(false);
  const [selectedStoryId, setSelectedStoryId] = useState('');
  const [hlTitle, setHlTitle] = useState('');
  const [hlMediaUrl, setHlMediaUrl] = useState('');
  const [hlMediaType, setHlMediaType] = useState<'image' | 'video'>('image');
  const [hlCaption, setHlCaption] = useState('');

  // Verification modal
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verificationEval, setVerificationEval] = useState<VerificationEvaluation | null>(null);

  const isOwn =
    profile?.id === currentUser.id ||
    targetUsername.toLowerCase() === currentUser.username.toLowerCase();

  const loadProfile = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        user: UserPublic;
        posts: PostItem[];
        bookmarkedPosts: PostItem[];
        highlights: HighlightItem[];
      }>(`/api/users/${encodeURIComponent(targetUsername)}`);
      setProfile(res.user);
      setPosts(res.posts);
      setBookmarks(res.bookmarkedPosts || []);
      setHighlights(res.highlights || []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Profile unavailable.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setTab('posts');
    setSelectedPost(null);
    loadProfile();
  }, [targetUsername]);

  const openEditModal = () => {
    if (!profile) return;
    setEditName(profile.fullName);
    setEditUsername(profile.username);
    setEditBio(profile.bio);
    setEditAvatar(profile.avatarUrl);
    setEditOpen(true);
  };

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await uploadMediaFile(file);
      setEditAvatar(uploaded.url);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Avatar upload failed.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    try {
      const res = await apiRequest<{ user: UserSelf }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editName,
          username: editUsername,
          bio: editBio,
          avatarUrl: editAvatar,
        }),
      });
      onUpdateSelf(res.user);
      setProfile(res.user);
      setEditOpen(false);
      playUiSound('pop');
      onToast('Profile updated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleFollow = async () => {
    if (!profile) return;
    playUiSound('pop');
    try {
      const res = await apiRequest<{ following: boolean; followersCount: number }>(
        `/api/users/${profile.id}/follow`,
        { method: 'POST' },
      );
      setProfile({
        ...profile,
        isFollowing: res.following,
        followersCount: res.followersCount,
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update follow.');
    }
  };

  const toggleBlock = async () => {
    if (!profile) return;
    try {
      const res = await apiRequest<{ blocked: boolean }>(`/api/users/${profile.id}/block`, {
        method: 'POST',
      });
      setProfile({ ...profile, isBlocked: res.blocked, isFollowing: false });
      onToast(res.blocked ? `Blocked ${profile.username}.` : `Unblocked ${profile.username}.`);
      loadProfile();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Block toggle failed.');
    }
  };

  const openVerificationModal = async () => {
    setVerifyOpen(true);
    try {
      const res = await apiRequest<VerificationEvaluation>('/api/verification/status');
      setVerificationEval(res);
    } catch {
      onToast('Could not load verification status.');
    }
  };

  const runVerificationCheck = async () => {
    try {
      const res = await apiRequest<VerificationEvaluation & { user: UserSelf }>(
        '/api/verification/check',
        { method: 'POST' },
      );
      setVerificationEval(res);
      onUpdateSelf(res.user);
      if (res.alreadyVerified) {
        setProfile((p) => (p ? { ...p, isVerified: true } : p));
        playUiSound('pop');
        onToast('Account verified.');
      } else {
        onToast('Complete all requirements to unlock automatic verification.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Verification check failed.');
    }
  };

  const openNewHighlightModal = async () => {
    setHlTitle('');
    setHlMediaUrl('');
    setHlMediaType('image');
    setHlCaption('');
    setSelectedStoryId('');
    setNewHighlightOpen(true);
    setLoadingMyStories(true);
    try {
      const res = await apiRequest<{ stories: StoryItem[] }>('/api/stories/mine');
      const items = res.stories || [];
      setMyStories(items);
      if (items.length > 0) {
        setHlSourceTab('stories');
        setSelectedStoryId(items[0].id);
      } else {
        setHlSourceTab('upload');
      }
    } catch {
      setMyStories([]);
      setHlSourceTab('upload');
    } finally {
      setLoadingMyStories(false);
    }
  };

  const handleHighlightCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await uploadMediaFile(file);
      setHlMediaUrl(uploaded.url);
      setHlMediaType(uploaded.mediaType === 'video' ? 'video' : 'image');
    } catch {
      onToast('Could not upload highlight media.');
    }
  };

  const createHighlight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hlTitle.trim()) {
      onToast('Enter a title for your highlight.');
      return;
    }
    if (hlSourceTab === 'stories' && !selectedStoryId) {
      onToast('Select one of your stories or switch to Upload.');
      return;
    }
    if (hlSourceTab === 'upload' && !hlMediaUrl.trim()) {
      onToast('Upload a photo or video for your highlight.');
      return;
    }
    try {
      const payload =
        hlSourceTab === 'stories'
          ? { title: hlTitle.trim(), storyId: selectedStoryId }
          : {
              title: hlTitle.trim(),
              mediaUrl: hlMediaUrl.trim(),
              mediaType: hlMediaType,
              caption: hlCaption.trim(),
            };
      const res = await apiRequest<{ highlight: HighlightItem }>('/api/highlights', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      playUiSound('bookmark');
      setHighlights((prev) => [res.highlight, ...prev]);
      setHlTitle('');
      setHlMediaUrl('');
      setHlCaption('');
      setSelectedStoryId('');
      setNewHighlightOpen(false);
      onToast('Highlight added to your profile.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create highlight.');
    }
  };

  const deleteHighlight = async (id: string) => {
    try {
      await apiRequest(`/api/highlights/${id}`, { method: 'DELETE' });
      setHighlights((prev) => prev.filter((h) => h.id !== id));
      setActiveHighlight(null);
      onToast('Highlight deleted.');
    } catch {
      onToast('Could not delete highlight.');
    }
  };

  if (loading || !profile) {
    return <ProfileSkeleton />;
  }

  const displayedPosts = tab === 'bookmarks' ? bookmarks : posts;

  return (
    <div className="space-y-6">
      {/* Editorial Profile Header Card */}
      <section className="glass-card rounded-3xl p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center gap-6">
          <Avatar src={profile.avatarUrl} name={profile.fullName} size="xl" ring={profile.isVerified} />
          <div className="flex-1 min-w-0 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-editorial text-3xl sm:text-4xl text-zinc-950 dark:text-white leading-none">
                    {profile.username}
                  </h1>
                  {profile.isVerified && <VerifiedBadge size={18} />}
                </div>
                <p className="text-xs text-zinc-500 dark:text-[#A1A1AA] mt-1.5">{profile.fullName}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isOwn ? (
                  <>
                    <button
                      type="button"
                      onClick={openEditModal}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 text-xs font-semibold text-zinc-950 dark:text-white transition-colors"
                    >
                      <Edit3 size={14} strokeWidth={1.85} /> Edit Profile
                    </button>
                    <button
                      type="button"
                      onClick={openVerificationModal}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D6F51B]/20 dark:bg-[#D6F51B]/15 border border-[#8FA600]/55 dark:border-[#D6F51B]/45 hover:bg-[#D6F51B]/30 dark:hover:bg-[#D6F51B]/25 text-xs font-semibold text-zinc-950 dark:text-white transition-colors"
                    >
                      <BadgeCheck size={14} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" /> Verification
                    </button>
                    {onOpenNotifications && (
                      <button
                        type="button"
                        aria-label="Notifications"
                        onClick={onOpenNotifications}
                        className="md:hidden relative p-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] text-zinc-700 dark:text-zinc-200 hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 transition-colors"
                      >
                        <Bell size={15} strokeWidth={1.85} />
                        {unreadNotifications > 0 && (
                          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--dab-accent)] text-[10px] font-bold text-[var(--dab-on-accent)] flex items-center justify-center font-mono-nums">
                            {unreadNotifications}
                          </span>
                        )}
                      </button>
                    )}
                    {onOpenSettings && (
                      <button
                        type="button"
                        aria-label="Settings"
                        onClick={onOpenSettings}
                        className="md:hidden p-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] text-zinc-700 dark:text-zinc-200 hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 transition-colors"
                      >
                        <Settings size={15} strokeWidth={1.85} />
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <MagneticButton
                      type="button"
                      onClick={toggleFollow}
                      className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                        profile.isFollowing
                          ? 'bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.1] dark:border-white/[0.1] text-zinc-900 dark:text-white hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60'
                          : 'bg-[#D6F51B] hover:bg-[#c5e316] text-[#171A08] border border-black/10 dark:border-transparent shadow-[0_6px_18px_-6px_rgba(214,245,27,0.45)]'
                      }`}
                    >
                      {profile.isFollowing ? (
                        <UserCheck size={14} strokeWidth={1.85} />
                      ) : (
                        <UserPlus size={14} strokeWidth={1.85} />
                      )}
                      {profile.isFollowing ? 'Following' : 'Follow'}
                    </MagneticButton>
                    <button
                      type="button"
                      onClick={() => onStartChat(profile.id)}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 text-xs font-semibold text-zinc-950 dark:text-white transition-colors"
                    >
                      <MessageCircle size={14} strokeWidth={1.85} /> Message
                    </button>
                    <button
                      type="button"
                      aria-label={`Report ${profile.username}`}
                      onClick={() => onReport('user', profile.id, profile.username)}
                      className="p-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] text-zinc-500 dark:text-[#A1A1AA] hover:text-amber-500 dark:hover:text-amber-300 transition-colors"
                    >
                      <Flag size={14} strokeWidth={1.85} />
                    </button>
                    <button
                      type="button"
                      aria-label={profile.isBlocked ? `Unblock ${profile.username}` : `Block ${profile.username}`}
                      onClick={toggleBlock}
                      className="p-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] text-zinc-500 dark:text-[#A1A1AA] hover:text-rose-500 dark:hover:text-rose-400 transition-colors"
                    >
                      <UserX size={14} strokeWidth={1.85} />
                    </button>
                  </>
                )}
              </div>
            </div>

            {profile.bio && <p className="text-sm text-zinc-600 dark:text-[#A1A1AA] leading-relaxed">{profile.bio}</p>}

            <div className="flex items-center gap-6 pt-1 text-sm">
              <div>
                <span className="font-mono-nums font-bold text-zinc-950 dark:text-white">
                  {formatCompactCount(profile.postsCount)}
                </span>{' '}
                <span className="text-zinc-500 dark:text-[#A1A1AA]">{profile.postsCount === 1 ? 'post' : 'posts'}</span>
              </div>
              <div>
                <span className="font-mono-nums font-bold text-zinc-950 dark:text-white">
                  {formatCompactCount(profile.followersCount)}
                </span>{' '}
                <span className="text-zinc-500 dark:text-[#A1A1AA]">
                  {profile.followersCount === 1 ? 'follower' : 'followers'}
                </span>
              </div>
              <div>
                <span className="font-mono-nums font-bold text-zinc-950 dark:text-white">
                  {formatCompactCount(profile.followingCount)}
                </span>{' '}
                <span className="text-zinc-500 dark:text-[#A1A1AA]">following</span>
              </div>
            </div>
          </div>
        </div>

        {/* Highlights Row */}
        {(highlights.length > 0 || isOwn) && (
          <div className="mt-6 pt-5 border-t border-black/[0.08] dark:border-white/[0.08] flex items-center gap-4 overflow-x-auto no-scrollbar">
            {isOwn && (
              <button
                type="button"
                onClick={openNewHighlightModal}
                className="flex flex-col items-center gap-1.5 shrink-0 group"
              >
                <span className="w-14 h-14 rounded-full border border-dashed border-[#8FA600]/70 dark:border-[#D6F51B]/65 group-hover:border-[#556B00] dark:group-hover:border-[#D6F51B] flex items-center justify-center text-[#556B00] dark:text-[#D6F51B] bg-zinc-100 dark:bg-[#131318] transition-colors">
                  <Plus size={18} strokeWidth={1.85} />
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-[#A1A1AA] group-hover:text-zinc-950 dark:group-hover:text-white transition-colors">
                  New Highlight
                </span>
              </button>
            )}
            {highlights.map((hl) => (
              <button
                key={hl.id}
                type="button"
                aria-label={hl.title}
                onClick={() => {
                  playUiSound('tap');
                  setHlStoryIndex(0);
                  setActiveHighlight(hl);
                }}
                className="flex flex-col items-center gap-1.5 shrink-0 group"
              >
                <span className="w-14 h-14 rounded-full p-[2px] border border-[#8FA600]/75 dark:border-[#D6F51B]/70 overflow-hidden bg-zinc-100 dark:bg-[#131318] group-hover:border-[#556B00] dark:group-hover:border-[#D6F51B] transition-colors">
                  {hl.stories[0]?.mediaType === 'video' ? (
                    <video
                      src={hl.coverUrl}
                      muted
                      playsInline
                      className="w-full h-full rounded-full object-cover"
                    />
                  ) : (
                    <img
                      src={hl.coverUrl}
                      alt=""
                      className="w-full h-full rounded-full object-cover"
                    />
                  )}
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-[#A1A1AA] group-hover:text-zinc-950 dark:group-hover:text-white max-w-[68px] truncate transition-colors">
                  {hl.title}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Animated Switcher Tabs */}
      <div className="flex items-center gap-2 border-b border-black/[0.08] dark:border-white/[0.08] pb-2.5">
        <button
          type="button"
          onClick={() => {
            playUiSound('tap');
            setTab('posts');
            setSelectedPost(null);
          }}
          className={`relative flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
            tab === 'posts'
              ? 'text-[#171A08]'
              : 'text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white'
          }`}
        >
          {tab === 'posts' && (
            <motion.span
              layoutId="profile-tab-pill"
              className="absolute inset-0 rounded-xl bg-[#D6F51B]"
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            />
          )}
          <Grid size={14} strokeWidth={1.85} className="relative z-10" />
          <span className="relative z-10">Posts</span>
        </button>
        {isOwn && (
          <button
            type="button"
            onClick={() => {
              playUiSound('tap');
              setTab('bookmarks');
              setSelectedPost(null);
            }}
            className={`relative flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === 'bookmarks'
                ? 'text-[#171A08]'
                : 'text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            {tab === 'bookmarks' && (
              <motion.span
                layoutId="profile-tab-pill"
                className="absolute inset-0 rounded-xl bg-[#D6F51B]"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <Bookmark size={14} strokeWidth={1.85} className="relative z-10" />
            <span className="relative z-10">Saved ({bookmarks.length})</span>
          </button>
        )}
      </div>

      {/* Selected Post Detail or Grid */}
      {selectedPost ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setSelectedPost(null)}
            className="text-xs font-semibold text-[#556B00] dark:text-[#D6F51B] hover:underline transition-colors"
          >
            ← Back to grid
          </button>
          <PostCard
            post={selectedPost}
            currentUser={currentUser}
            onSelectUser={onSelectUser}
            onSelectHashtag={onSelectHashtag}
            onPostUpdated={(u) => {
              setSelectedPost(u);
              setPosts((prev) => prev.map((p) => (p.id === u.id ? u : p)));
              setBookmarks((prev) => prev.map((p) => (p.id === u.id ? u : p)));
            }}
            onPostDeleted={(id) => {
              setSelectedPost(null);
              setPosts((prev) => prev.filter((p) => p.id !== id));
              setBookmarks((prev) => prev.filter((p) => p.id !== id));
            }}
            onReport={onReport}
            onBlockedUser={() => loadProfile()}
            onToast={onToast}
          />
        </div>
      ) : profile.isBlocked ? (
        <div className="glass-card rounded-3xl p-10 text-center space-y-2">
          <p className="font-editorial text-2xl text-zinc-950 dark:text-white">Account Blocked</p>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">Unblock {profile.username} to view their posts and stories.</p>
        </div>
      ) : displayedPosts.length === 0 ? (
        <div className="glass-card rounded-3xl p-10 text-center space-y-1.5">
          <p className="font-editorial text-2xl text-zinc-950 dark:text-white">
            {tab === 'bookmarks' ? 'Nothing saved yet' : 'No posts published yet'}
          </p>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            {tab === 'bookmarks'
              ? 'Bookmark posts in your feed to curate your private collection.'
              : 'Published photos, reels, and reflections will appear here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {displayedPosts.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedPost(p)}
              className="group relative aspect-square rounded-2xl overflow-hidden glass-card text-left"
            >
              {p.mediaUrl ? (
                p.mediaType === 'video' ? (
                  <video src={p.mediaUrl} muted playsInline className="w-full h-full object-cover" />
                ) : (
                  <img
                    src={p.mediaUrl}
                    alt={p.caption}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                )
              ) : (
                <div className="p-3.5 text-xs text-zinc-600 dark:text-[#A1A1AA] line-clamp-5">{p.caption}</div>
              )}
              {p.mediaType === 'video' && (
                <span className="absolute top-2.5 right-2.5 w-7 h-7 rounded-lg bg-black/60 backdrop-blur-md text-white flex items-center justify-center">
                  <Play size={13} fill="currentColor" />
                </span>
              )}
              <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 text-xs font-semibold text-white font-mono-nums">
                <span className="flex items-center gap-1">
                  <Heart size={14} strokeWidth={2} /> {p.likesCount}
                </span>
                <span className="flex items-center gap-1">
                  <MessageCircle size={14} strokeWidth={2} /> {p.commentsCount}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Edit Profile Modal */}
      <AnimatePresence>
        {editOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_SMOOTH }}
              className="w-full max-w-md rounded-3xl glass-elevated p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white">Edit Profile</h2>
                <button type="button" onClick={() => setEditOpen(false)} className="text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white">
                  <X size={18} strokeWidth={1.85} />
                </button>
              </div>
              <form onSubmit={handleSaveProfile} className="space-y-3.5">
                <div className="flex items-center gap-3.5">
                  <Avatar src={editAvatar} name={editName || profile.fullName} size="lg" />
                  <label className="cursor-pointer inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] text-xs font-medium text-zinc-950 dark:text-white hover:border-[#8FA600] dark:hover:border-[#D6F51B] transition-colors">
                    <Upload size={14} strokeWidth={1.85} /> Change photo
                    <input type="file" accept="image/*" onChange={handleAvatarFile} className="hidden" />
                  </label>
                </div>
                <div>
                  <label className="block text-xs text-zinc-500 dark:text-[#A1A1AA] mb-1">Display Name</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-500 dark:text-[#A1A1AA] mb-1">Username</label>
                  <input
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-500 dark:text-[#A1A1AA] mb-1">Bio</label>
                  <textarea
                    rows={3}
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value)}
                    className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B] resize-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setEditOpen(false)} className="px-4 py-2 text-xs text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white">
                    Cancel
                  </button>
                  <MagneticButton
                    type="submit"
                    disabled={savingEdit}
                    className="px-4 py-2 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors"
                  >
                    {savingEdit ? 'Saving…' : 'Save Changes'}
                  </MagneticButton>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* New Highlight Modal */}
      <AnimatePresence>
        {newHighlightOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_SMOOTH }}
              className="w-full max-w-md rounded-3xl glass-elevated p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white">Create Profile Highlight</h2>
                <button type="button" onClick={() => setNewHighlightOpen(false)} className="text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white">
                  <X size={18} strokeWidth={1.85} />
                </button>
              </div>
              <form onSubmit={createHighlight} className="space-y-3.5">
                <div>
                  <label className="block text-xs text-zinc-500 dark:text-[#A1A1AA] mb-1">Highlight Title</label>
                  <input
                    type="text"
                    value={hlTitle}
                    onChange={(e) => setHlTitle(e.target.value)}
                    placeholder="Studio Tour, Moments, Travel…"
                    maxLength={32}
                    className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                  />
                </div>

                {/* Source selector */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.08] dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setHlSourceTab('stories')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      hlSourceTab === 'stories' ? 'bg-[#D6F51B] text-[#171A08]' : 'text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    <Zap size={13} strokeWidth={1.85} /> From Stories ({myStories.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setHlSourceTab('upload')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      hlSourceTab === 'upload' ? 'bg-[#D6F51B] text-[#171A08]' : 'text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    <Upload size={13} strokeWidth={1.85} /> Upload Media
                  </button>
                </div>

                {hlSourceTab === 'stories' ? (
                  loadingMyStories ? (
                    <div className="py-6 flex justify-center">
                      <Loader2 size={18} className="animate-spin text-[#556B00] dark:text-[#D6F51B]" />
                    </div>
                  ) : myStories.length === 0 ? (
                    <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-zinc-100 dark:bg-[#121216] p-4 text-center space-y-1.5">
                      <p className="text-xs font-medium text-zinc-950 dark:text-white">No stories saved yet</p>
                      <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                        Publish a 24h story first or switch to Upload Media to create a highlight now.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 max-h-52 overflow-y-auto pr-1">
                      {myStories.map((st) => {
                        const selected = selectedStoryId === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setSelectedStoryId(st.id)}
                            className={`relative aspect-[3/4] rounded-xl overflow-hidden border-2 transition-colors ${
                              selected ? 'border-[#8FA600] dark:border-[#D6F51B]' : 'border-black/[0.09] dark:border-white/[0.09] hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60'
                            }`}
                          >
                            {st.mediaType === 'video' ? (
                              <video src={st.mediaUrl} muted playsInline className="w-full h-full object-cover" />
                            ) : (
                              <img src={st.mediaUrl} alt={st.caption || 'Story'} className="w-full h-full object-cover" />
                            )}
                            {selected && (
                              <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#D6F51B] text-[#171A08] flex items-center justify-center">
                                <Check size={12} strokeWidth={2.2} />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )
                ) : (
                  <>
                    <label className="block cursor-pointer rounded-xl border border-dashed border-black/[0.14] dark:border-white/[0.14] hover:border-[#8FA600]/65 dark:hover:border-[#D6F51B]/65 p-4 text-center bg-zinc-100 dark:bg-[#121216] transition-colors">
                      <input type="file" accept="image/*,video/mp4,video/webm" onChange={handleHighlightCoverUpload} className="hidden" />
                      {hlMediaUrl ? (
                        hlMediaType === 'video' ? (
                          <video src={hlMediaUrl} controls className="max-h-40 mx-auto rounded-lg" />
                        ) : (
                          <img src={hlMediaUrl} alt="Highlight cover" className="max-h-40 mx-auto rounded-lg object-cover" />
                        )
                      ) : (
                        <span className="text-xs text-zinc-500 dark:text-[#A1A1AA]">Upload Highlight Photo or Video</span>
                      )}
                    </label>
                    <div>
                      <label className="block text-xs text-zinc-500 dark:text-[#A1A1AA] mb-1">Caption (optional)</label>
                      <input
                        type="text"
                        value={hlCaption}
                        onChange={(e) => setHlCaption(e.target.value)}
                        className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                      />
                    </div>
                  </>
                )}

                <MagneticButton
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors"
                >
                  Save Highlight
                </MagneticButton>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Highlight Viewer Modal */}
      <AnimatePresence>
        {activeHighlight && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xl flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_SMOOTH }}
              className="relative w-full max-w-sm h-[76vh] rounded-3xl overflow-hidden bg-[#0D0D10] border border-white/[0.12] shadow-2xl flex flex-col"
            >
              {activeHighlight.stories.length > 1 && (
                <div className="px-3 pt-2.5 flex items-center gap-1">
                  {activeHighlight.stories.map((st, idx) => (
                    <div key={st.id} className="h-1 flex-1 rounded-full bg-white/15 overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-[#D6F51B] ${
                          idx <= hlStoryIndex ? 'w-full' : 'w-0'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
                <div>
                  <span className="font-editorial text-xl text-white">{activeHighlight.title}</span>
                  {activeHighlight.stories.length > 1 && (
                    <span className="ml-2 text-[11px] font-mono-nums text-[#A1A1AA]">
                      {hlStoryIndex + 1} / {activeHighlight.stories.length}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {isOwn && (
                    <button
                      type="button"
                      aria-label="Delete highlight"
                      onClick={() => deleteHighlight(activeHighlight.id)}
                      className="p-1.5 text-rose-400 hover:bg-white/[0.06] rounded-lg"
                    >
                      <Trash2 size={15} strokeWidth={1.85} />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Close highlight"
                    onClick={() => setActiveHighlight(null)}
                    className="p-1.5 text-[#A1A1AA] hover:text-white"
                  >
                    <X size={16} strokeWidth={1.85} />
                  </button>
                </div>
              </div>
              <div className="flex-1 bg-[#0D0D10] relative flex items-center justify-center overflow-hidden">
                {(() => {
                  const item = activeHighlight.stories[hlStoryIndex] || activeHighlight.stories[0];
                  const mediaSrc = item?.mediaUrl || activeHighlight.coverUrl;
                  if (item?.mediaType === 'video') {
                    return (
                      <video
                        key={item.id}
                        src={mediaSrc}
                        autoPlay
                        playsInline
                        controls
                        className="w-full h-full object-cover"
                      />
                    );
                  }
                  return (
                    <img
                      src={mediaSrc}
                      alt={activeHighlight.title}
                      className="w-full h-full object-cover"
                    />
                  );
                })()}
                {activeHighlight.stories.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous highlight story"
                      disabled={hlStoryIndex === 0}
                      onClick={() => setHlStoryIndex((i) => Math.max(0, i - 1))}
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 backdrop-blur-md text-white disabled:opacity-20 flex items-center justify-center hover:bg-black/75"
                    >
                      <ChevronLeft size={18} strokeWidth={1.85} />
                    </button>
                    <button
                      type="button"
                      aria-label="Next highlight story"
                      disabled={hlStoryIndex >= activeHighlight.stories.length - 1}
                      onClick={() =>
                        setHlStoryIndex((i) => Math.min(activeHighlight.stories.length - 1, i + 1))
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 backdrop-blur-md text-white disabled:opacity-20 flex items-center justify-center hover:bg-black/75"
                    >
                      <ChevronRight size={18} strokeWidth={1.85} />
                    </button>
                  </>
                )}
                {(activeHighlight.stories[hlStoryIndex] || activeHighlight.stories[0])?.caption && (
                  <p className="absolute bottom-4 left-4 right-4 text-sm text-white bg-black/65 backdrop-blur-md px-3 py-2 rounded-xl">
                    {(activeHighlight.stories[hlStoryIndex] || activeHighlight.stories[0]).caption}
                  </p>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Automatic Verification Eligibility Modal */}
      <AnimatePresence>
        {verifyOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.2, ease: EASE_SMOOTH }}
              className="w-full max-w-md rounded-3xl glass-elevated p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <VerifiedBadge size={18} />
                  <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white">
                    Verification Eligibility
                  </h2>
                </div>
                <button type="button" onClick={() => setVerifyOpen(false)} className="text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white">
                  <X size={18} strokeWidth={1.85} />
                </button>
              </div>
              <p className="text-xs text-zinc-500 dark:text-[#A1A1AA] leading-relaxed">
                Verification on DAB UP is evaluated server-side based on authenticity, profile completeness, community engagement, and clean safety standing.
              </p>
              {verificationEval ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-zinc-500 dark:text-[#A1A1AA]">
                      {verificationEval.alreadyVerified ? 'Verification Status' : 'Readiness Score'}
                    </span>
                    <span className="font-mono-nums text-[#556B00] dark:text-[#D6F51B]">
                      {verificationEval.alreadyVerified ? 'Verified' : `${verificationEval.score}%`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-zinc-200 dark:bg-[#121216] overflow-hidden border border-black/[0.08] dark:border-white/[0.08]">
                    <div
                      className="h-full bg-[#D6F51B] transition-all"
                      style={{ width: `${verificationEval.alreadyVerified ? 100 : verificationEval.score}%` }}
                    />
                  </div>
                  <div className="space-y-2 pt-1">
                    {verificationEval.checks.map((c) => (
                      <div
                        key={c.key}
                        className="flex items-center justify-between gap-3 rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.08] dark:border-white/[0.08] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {c.passed ? (
                            <CheckCircle2 size={15} strokeWidth={1.85} className="text-emerald-500 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <XCircle size={15} strokeWidth={1.85} className="text-zinc-400 dark:text-[#71717A] shrink-0" />
                          )}
                          <span className="text-zinc-900 dark:text-white truncate">{c.label}</span>
                        </div>
                        <span className="font-mono-nums text-zinc-500 dark:text-[#A1A1AA] shrink-0">
                          {c.current} / {c.target}
                        </span>
                      </div>
                    ))}
                  </div>
                  <MagneticButton
                    type="button"
                    onClick={runVerificationCheck}
                    className="w-full py-2.5 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors"
                  >
                    {verificationEval.alreadyVerified ? 'Verified Account' : 'Run Server Verification Check'}
                  </MagneticButton>
                </div>
              ) : (
                <div className="py-6 flex justify-center">
                  <Loader2 size={20} className="animate-spin text-[#556B00] dark:text-[#D6F51B]" />
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
