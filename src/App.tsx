import React, { useEffect, useState } from 'react';
import {
  Bell,
  Clapperboard,
  Compass,
  Hash,
  House,
  Image as ImageIcon,
  Loader2,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  PlusSquare,
  Search,
  Settings,
  Shield,
  UserCheck,
  UserPlus,
  UserRound,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AuthScreen } from './components/AuthScreen';
import { CreatePostModal } from './components/CreatePostModal';
import { ExploreSearchView } from './components/ExploreSearchView';
import { Avatar, DabUpLogo, VerifiedBadge } from './components/Logo';
import { MessagesView } from './components/MessagesView';
import {
  DabUpSplashScreen,
  EASE_SMOOTH,
  FeedSkeleton,
  MagneticButton,
} from './components/MotionPrimitives';
import { NotificationsView } from './components/NotificationsView';
import { PostCard } from './components/PostCard';
import { ProfileView } from './components/ProfileView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReelsView } from './components/ReelsView';
import { ReportModal } from './components/ReportModal';
import { SettingsView } from './components/SettingsView';
import { StoriesBar } from './components/StoriesBar';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { apiRequest, getAuthToken, setAuthToken, uploadMediaFile } from './lib/api';
import { signOutGoogle } from './lib/firebaseAuth';
import { playUiSound } from './lib/sound';
import { formatCompactCount, isSuperAdminUser } from './shared/domain';
import type {
  FeedMode,
  PostItem,
  ReportTargetType,
  StoryItem,
  UserPublic,
  UserSelf,
} from './shared/types';

type NavView =
  | 'home'
  | 'search'
  | 'explore'
  | 'reels'
  | 'messages'
  | 'notifications'
  | 'profile'
  | 'settings'
  | 'admin';

export default function App() {
  const isOnline = useOnlineStatus();
  const [authLoading, setAuthLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<UserSelf | null>(null);
  const [activeView, setActiveView] = useState<NavView>('home');
  const [profileUsername, setProfileUsername] = useState<string>('');
  const [searchSeed, setSearchSeed] = useState<string>('');
  const [chatTargetUserId, setChatTargetUserId] = useState<string | null>(null);

  // Feed & Discovery State
  const [feedMode, setFeedMode] = useState<FeedMode>('forYou');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [reels, setReels] = useState<PostItem[]>([]);
  const [maxShortVideoSeconds, setMaxShortVideoSeconds] = useState(60);

  const [suggestedAccounts, setSuggestedAccounts] = useState<UserPublic[]>([]);
  const [popularCreators, setPopularCreators] = useState<UserPublic[]>([]);
  const [trendingTopics, setTrendingTopics] = useState<Array<{ tag: string; postsCount: number }>>([]);
  const [maintenanceBanner, setMaintenanceBanner] = useState('');

  // Badges & Realtime
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [realtimeSeq, setRealtimeSeq] = useState(0);

  // Overlays
  const [createOpen, setCreateOpen] = useState<'post' | 'short' | 'story' | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    type: ReportTargetType;
    id: string;
    label: string;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Inline Quick Post Composer
  const [quickCaption, setQuickCaption] = useState('');
  const [quickMediaUrl, setQuickMediaUrl] = useState('');
  const [quickMediaType, setQuickMediaType] = useState<'image' | 'video'>('image');
  const [quickUploading, setQuickUploading] = useState(false);
  const [quickPublishing, setQuickPublishing] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  const switchView = (next: NavView) => {
    if (next !== activeView) {
      playUiSound('tap');
    }
    setActiveView(next);
    setMoreMenuOpen(false);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Restore persistent session
  useEffect(() => {
    const initAuth = async () => {
      try {
        const me = await apiRequest<{ user: UserSelf | null; token?: string }>('/api/auth/me');
        if (me.user) {
          if (me.token) setAuthToken(me.token);
          setCurrentUser(me.user);
          setProfileUsername(me.user.username);
        }
      } catch {
        // Fall back to AuthScreen
      } finally {
        setAuthLoading(false);
      }
    };
    initAuth();
  }, []);

  const loadFeed = async (mode: FeedMode, offset = 0, append = false) => {
    if (!append) setPostsLoading(true);
    try {
      const res = await apiRequest<{ posts: PostItem[]; hasMore: boolean }>(
        `/api/posts?feed=${mode}&offset=${offset}&limit=10`,
      );
      setPosts((prev) => (append ? [...prev, ...res.posts] : res.posts));
      setHasMorePosts(res.hasMore);
    } catch {
      // ignore
    } finally {
      setPostsLoading(false);
    }
  };

  const loadWorkspaceData = async () => {
    try {
      const [storiesRes, sugRes, reelsRes, notifRes, convRes, statusRes] = await Promise.all([
        apiRequest<{ stories: StoryItem[] }>('/api/stories'),
        apiRequest<{
          suggestedAccounts: UserPublic[];
          popularCreators: UserPublic[];
          trendingTopics: Array<{ tag: string; postsCount: number }>;
        }>('/api/discovery/suggestions'),
        apiRequest<{ reels: PostItem[]; maxShortVideoSeconds: number }>('/api/reels'),
        apiRequest<{ unreadCount: number }>('/api/notifications'),
        apiRequest<{ conversations: Array<{ unreadCount: number }> }>('/api/conversations'),
        apiRequest<{ maintenanceBanner: string }>('/api/auth/google-status'),
      ]);
      setStories(storiesRes.stories);
      setSuggestedAccounts(sugRes.suggestedAccounts);
      setPopularCreators(sugRes.popularCreators);
      setTrendingTopics(sugRes.trendingTopics);
      setReels(reelsRes.reels);
      setMaxShortVideoSeconds(reelsRes.maxShortVideoSeconds || 60);
      setUnreadNotifications(notifRes.unreadCount || 0);
      setUnreadMessages(convRes.conversations.reduce((s, c) => s + c.unreadCount, 0));
      setMaintenanceBanner(statusRes.maintenanceBanner || '');
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!currentUser) return;
    loadFeed(feedMode, 0, false);
  }, [currentUser?.id, feedMode]);

  useEffect(() => {
    if (!currentUser) return;
    loadWorkspaceData();

    const token = getAuthToken();
    const eventsUrl = token ? `/api/events?token=${encodeURIComponent(token)}` : '/api/events';
    const es = new EventSource(eventsUrl);
    let polling: ReturnType<typeof setInterval> | undefined;
    let lastUnread: string | undefined;
    const refreshUnread = () => {
      if (document.visibilityState !== 'visible') return;
      void Promise.all([
        apiRequest<{ unreadCount: number }>('/api/notifications'),
        apiRequest<{ conversations: Array<{ unreadCount: number }> }>('/api/conversations'),
      ]).then(([notifications, conversations]) => {
        const unreadMessages = conversations.conversations.reduce((sum, item) => sum + item.unreadCount, 0);
        const unread = notifications.unreadCount + ':' + unreadMessages;
        setUnreadNotifications(notifications.unreadCount);
        setUnreadMessages(unreadMessages);
        if (unread !== lastUnread) {
          lastUnread = unread;
          setRealtimeSeq((value) => value + 1);
        }
      }).catch(() => {});
    };
    es.onerror = () => {
      if (polling) return;
      es.close();
      refreshUnread();
      polling = setInterval(refreshUnread, 30_000);
      document.addEventListener('visibilitychange', refreshUnread);
    };
    es.addEventListener('notification', (ev) => {
      setUnreadNotifications((c) => c + 1);
      setRealtimeSeq((s) => s + 1);
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as {
          actor?: { username?: string };
          message?: string;
        };
        if (
          currentUser.notificationPrefs.pushEnabled &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          parsed.actor?.username
        ) {
          new Notification(`${parsed.actor.username} on DAB UP`, {
            body: parsed.message || 'New activity',
            icon: '/pwa-192x192.png',
          });
        }
      } catch {
        // ignore
      }
    });
    es.addEventListener('message', () => {
      setRealtimeSeq((s) => s + 1);
      apiRequest<{ conversations: Array<{ unreadCount: number }> }>('/api/conversations')
        .then((res) => setUnreadMessages(res.conversations.reduce((s, c) => s + c.unreadCount, 0)))
        .catch(() => {});
    });
    es.addEventListener('typing', () => {
      setRealtimeSeq((s) => s + 1);
    });

    return () => {
      es.close();
      if (polling) clearInterval(polling);
      document.removeEventListener('visibilitychange', refreshUnread);
    };
  }, [currentUser?.id]);

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    await signOutGoogle();
    setAuthToken(null);
    setCurrentUser(null);
    setMoreMenuOpen(false);
    setActiveView('home');
  };

  const openProfile = (username: string) => {
    playUiSound('tap');
    setProfileUsername(username);
    setActiveView('profile');
    setMoreMenuOpen(false);
  };

  const openHashtagSearch = (tag: string) => {
    playUiSound('tap');
    setSearchSeed(`#${tag}`);
    setActiveView('search');
  };

  const toggleSuggestedFollow = async (target: UserPublic) => {
    playUiSound('pop');
    try {
      const res = await apiRequest<{ following: boolean; followersCount: number }>(
        `/api/users/${target.id}/follow`,
        { method: 'POST' },
      );
      const patch = (list: UserPublic[]) =>
        list.map((u) =>
          u.id === target.id
            ? { ...u, isFollowing: res.following, followersCount: res.followersCount }
            : u,
        );
      setSuggestedAccounts(patch);
      setPopularCreators(patch);
      if (feedMode === 'following') loadFeed('following', 0, false);
    } catch {
      showToast('Could not update follow.');
    }
  };

  const handleQuickMediaChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQuickUploading(true);
    try {
      const uploaded = await uploadMediaFile(file);
      setQuickMediaUrl(uploaded.url);
      setQuickMediaType(uploaded.mediaType === 'video' ? 'video' : 'image');
      playUiSound('pop');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Media upload failed.');
    } finally {
      setQuickUploading(false);
      e.target.value = '';
    }
  };

  const handleQuickPostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCaption.trim() && !quickMediaUrl.trim()) {
      showToast('Write a caption or attach a photo/video first.');
      return;
    }
    setQuickPublishing(true);
    try {
      const res = await apiRequest<{ post: PostItem }>('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          kind: quickMediaType === 'video' ? 'video' : 'photo',
          mediaUrl: quickMediaUrl.trim(),
          mediaType: quickMediaType,
          caption: quickCaption.trim(),
        }),
      });
      setPosts((prev) => [res.post, ...prev]);
      setQuickCaption('');
      setQuickMediaUrl('');
      setQuickMediaType('image');
      playUiSound('send');
      loadWorkspaceData();
      showToast('Post published to your feed.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to publish post.');
    } finally {
      setQuickPublishing(false);
    }
  };

  if (authLoading) {
    return (
      <MotionConfig reducedMotion="user">
        <DabUpSplashScreen />
      </MotionConfig>
    );
  }

  if (!currentUser) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthScreen
          onAuthenticated={(user, token, verificationCode) => {
            setAuthToken(token);
            setCurrentUser(user);
            setProfileUsername(user.username);
            if (verificationCode) {
              showToast(`Account created! Email verification code in Settings: ${verificationCode}`);
            }
          }}
        />
      </MotionConfig>
    );
  }

  const navItems: Array<{
    id: NavView;
    label: string;
    renderIcon: (active: boolean) => React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'home',
      label: 'Home',
      renderIcon: (active) => <House size={21} strokeWidth={active ? 2.2 : 1.75} />,
    },
    {
      id: 'search',
      label: 'Search',
      renderIcon: (active) => <Search size={21} strokeWidth={active ? 2.2 : 1.75} />,
    },
    {
      id: 'explore',
      label: 'Explore',
      renderIcon: (active) => <Compass size={21} strokeWidth={active ? 2.2 : 1.75} />,
    },
    {
      id: 'reels',
      label: 'Reels',
      renderIcon: (active) => <Clapperboard size={21} strokeWidth={active ? 2.2 : 1.75} />,
    },
    {
      id: 'messages',
      label: 'Messages',
      renderIcon: (active) => <MessageCircle size={21} strokeWidth={active ? 2.2 : 1.75} />,
      badge: unreadMessages,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      renderIcon: (active) => <Bell size={21} strokeWidth={active ? 2.2 : 1.75} />,
      badge: unreadNotifications,
    },
  ];

  const canAccessAdmin = isSuperAdminUser(currentUser);
  const isWideWorkspace = activeView === 'messages' || (activeView === 'admin' && canAccessAdmin);
  const isOwnProfileActive = activeView === 'profile' && profileUsername === currentUser.username;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen dabup-canvas-bg text-white flex flex-col md:flex-row">
        {/* Mobile Floating Glass Header (48px) */}
        <header className="md:hidden sticky top-0 z-30 h-12 px-4 glass-dock rounded-none border-x-0 border-t-0 flex items-center justify-between">
          <button type="button" onClick={() => switchView('home')} aria-label="DAB UP Home">
            <DabUpLogo variant="full" />
          </button>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="Search"
              onClick={() => {
                setSearchSeed('');
                switchView('search');
              }}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#A1A1AA] hover:text-white transition-colors"
            >
              <Search size={20} strokeWidth={1.85} />
            </button>
            <button
              type="button"
              aria-label="Create post"
              onClick={() => {
                playUiSound('pop');
                setCreateOpen('post');
              }}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#A78BFA] hover:text-white transition-colors"
            >
              <PlusSquare size={21} strokeWidth={1.9} />
            </button>
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => switchView('notifications')}
              className="relative min-h-[44px] min-w-[44px] flex items-center justify-center text-[#A1A1AA] hover:text-white transition-colors"
            >
              <Bell size={20} strokeWidth={1.85} />
              {unreadNotifications > 0 && (
                <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-[#8B5CF6] shadow-[0_0_8px_rgba(139,92,246,0.9)]" />
              )}
            </button>
            <button
              type="button"
              aria-label="Settings"
              onClick={() => switchView('settings')}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#A1A1AA] hover:text-white transition-colors"
            >
              <Settings size={20} strokeWidth={1.85} />
            </button>
          </div>
        </header>

        {/* Desktop Floating Glass Navigation Rail */}
        <aside className="hidden md:flex md:w-[76px] xl:w-[252px] shrink-0 flex-col justify-between sticky top-4 ml-3 xl:ml-4 my-4 h-[calc(100vh-2rem)] rounded-3xl glass-dock px-3 xl:px-4 py-5">
          <div className="space-y-6">
            <div className="px-1.5">
              <button
                type="button"
                onClick={() => switchView('home')}
                className="text-left focus:outline-none"
                aria-label="DAB UP Home"
              >
                <span className="xl:hidden">
                  <DabUpLogo variant="mark" />
                </span>
                <span className="hidden xl:inline-flex">
                  <DabUpLogo variant="full" showTagline />
                </span>
              </button>
            </div>

            <nav aria-label="Primary navigation" className="space-y-1">
              {navItems.map((item) => {
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'search') setSearchSeed('');
                      switchView(item.id);
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`relative w-full flex items-center justify-center xl:justify-between gap-3 px-3 py-2.5 rounded-2xl text-[13.5px] transition-colors whitespace-nowrap group ${
                      active
                        ? 'text-white font-semibold'
                        : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.04] font-medium'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active-pill"
                        transition={{ duration: 0.22, ease: EASE_SMOOTH }}
                        className="absolute inset-0 rounded-2xl bg-[#6D28D9]/24 border border-[#8B5CF6]/45 shadow-[0_0_24px_-8px_rgba(139,92,246,0.55)]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-3.5">
                      <span
                        className={`transition-transform duration-150 group-hover:scale-105 ${
                          active ? 'text-[#A78BFA]' : 'text-[#A1A1AA] group-hover:text-white'
                        }`}
                      >
                        {item.renderIcon(active)}
                      </span>
                      <span className="hidden xl:inline">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="relative z-10 hidden xl:inline-flex px-2 py-0.5 rounded-full bg-[#6D28D9] text-[11px] font-bold text-white font-mono-nums shadow-sm">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              <MagneticButton
                type="button"
                onClick={() => {
                  playUiSound('pop');
                  setCreateOpen('post');
                }}
                className="w-full flex items-center justify-center xl:justify-start gap-3.5 px-3 py-2.5 rounded-2xl text-[13.5px] font-semibold bg-gradient-to-r from-[#6D28D9] to-[#7C3AED] hover:from-[#7C3AED] hover:to-[#8B5CF6] text-white transition-all mt-3 whitespace-nowrap shadow-[0_10px_28px_-8px_rgba(109,40,217,0.7)] border border-[#A78BFA]/30"
              >
                <PlusSquare size={21} strokeWidth={1.95} />
                <span className="hidden xl:inline">Create</span>
              </MagneticButton>

              <button
                type="button"
                onClick={() => openProfile(currentUser.username)}
                aria-current={isOwnProfileActive ? 'page' : undefined}
                className={`relative w-full flex items-center justify-center xl:justify-start gap-3.5 px-3 py-2.5 rounded-2xl text-[13.5px] transition-colors whitespace-nowrap group ${
                  isOwnProfileActive
                    ? 'text-white font-semibold'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.04] font-medium'
                }`}
              >
                {isOwnProfileActive && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ duration: 0.22, ease: EASE_SMOOTH }}
                    className="absolute inset-0 rounded-2xl bg-[#6D28D9]/24 border border-[#8B5CF6]/45 shadow-[0_0_24px_-8px_rgba(139,92,246,0.55)]"
                    aria-hidden="true"
                  />
                )}
                <span
                  className={`relative z-10 transition-transform duration-150 group-hover:scale-105 ${
                    isOwnProfileActive ? 'text-[#A78BFA]' : 'text-[#A1A1AA] group-hover:text-white'
                  }`}
                >
                  <UserRound size={21} strokeWidth={isOwnProfileActive ? 2.2 : 1.75} />
                </span>
                <span className="relative z-10 hidden xl:inline truncate">Profile</span>
              </button>

              <button
                type="button"
                onClick={() => switchView('settings')}
                aria-current={activeView === 'settings' ? 'page' : undefined}
                className={`relative w-full flex items-center justify-center xl:justify-start gap-3.5 px-3 py-2.5 rounded-2xl text-[13.5px] transition-colors whitespace-nowrap group ${
                  activeView === 'settings'
                    ? 'text-white font-semibold'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.04] font-medium'
                }`}
              >
                {activeView === 'settings' && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ duration: 0.22, ease: EASE_SMOOTH }}
                    className="absolute inset-0 rounded-2xl bg-[#6D28D9]/24 border border-[#8B5CF6]/45 shadow-[0_0_24px_-8px_rgba(139,92,246,0.55)]"
                    aria-hidden="true"
                  />
                )}
                <span
                  className={`relative z-10 transition-transform duration-150 group-hover:scale-105 ${
                    activeView === 'settings' ? 'text-[#A78BFA]' : 'text-[#A1A1AA] group-hover:text-white'
                  }`}
                >
                  <Settings size={21} strokeWidth={activeView === 'settings' ? 2.2 : 1.75} />
                </span>
                <span className="relative z-10 hidden xl:inline">Settings</span>
              </button>
            </nav>
          </div>

          {/* More Menu & Current User */}
          <div className="relative space-y-2 pt-3 border-t border-white/[0.08]">
            <AnimatePresence>
              {moreMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.16, ease: EASE_SMOOTH }}
                  className="absolute bottom-14 left-0 w-56 rounded-2xl glass-elevated p-1.5 z-40"
                >
                  {canAccessAdmin && (
                    <button
                      type="button"
                      onClick={() => switchView('admin')}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-white hover:bg-white/[0.06] text-left transition-colors"
                    >
                      <Shield size={16} strokeWidth={1.85} className="text-[#A78BFA]" />
                      Admin Dashboard
                    </button>
                  )}
                  <div className="px-2 py-1">
                    <PWAInstallButton compact />
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-rose-300 hover:bg-white/[0.06] text-left transition-colors"
                  >
                    <LogOut size={16} strokeWidth={1.85} />
                    Sign Out
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <button
              type="button"
              onClick={() => setMoreMenuOpen((v) => !v)}
              className="w-full flex items-center justify-center xl:justify-between gap-3 px-3 py-2.5 rounded-2xl text-sm font-medium text-[#A1A1AA] hover:text-white hover:bg-white/[0.04] transition-colors"
            >
              <span className="flex items-center gap-3.5">
                <MoreHorizontal size={21} strokeWidth={1.85} />
                <span className="hidden xl:inline text-[13.5px]">More</span>
              </span>
              <span className="hidden xl:inline-flex items-center gap-1 text-[11px] text-[#71717A] max-w-[104px]">
                <span className="truncate">{currentUser.username}</span>
                {currentUser.isVerified && <VerifiedBadge size={12} />}
              </span>
            </button>
          </div>
        </aside>

        {/* Center + Right Discovery */}
        <div className={`flex-1 min-w-0 flex justify-center pb-24 ${isWideWorkspace ? 'md:pb-0' : 'md:pb-10'}`}>
          <div
            className={`w-full ${
              isWideWorkspace ? 'max-w-6xl' : 'max-w-[1060px]'
            } px-3 sm:px-6 py-5 sm:py-6 flex gap-8 items-start`}
          >
            {/* Main Content Column */}
            <main className={`flex-1 min-w-0 ${isWideWorkspace ? '' : 'max-w-[630px] mx-auto'}`}>
              {maintenanceBanner && (
                <div className="mb-4 rounded-2xl glass-card border-[#8B5CF6]/35 px-4 py-2.5 text-xs text-violet-200">
                  {maintenanceBanner}
                </div>
              )}

              <AnimatePresence mode="wait">
                {activeView === 'home' && (
                  <motion.div
                    key="view-home"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                    className="space-y-5"
                  >
                    <StoriesBar
                      stories={stories}
                      currentUser={currentUser}
                      onAddStory={() => {
                        playUiSound('pop');
                        setCreateOpen('story');
                      }}
                      onStoryViewed={(id) =>
                        setStories((prev) =>
                          prev.map((s) => (s.id === id ? { ...s, isViewed: true } : s)),
                        )
                      }
                      onHighlightSaved={() => {
                        showToast('Highlight saved to your profile.');
                      }}
                      onToast={showToast}
                    />

                    {/* Inline Quick Post Composer */}
                    <form
                      onSubmit={handleQuickPostSubmit}
                      className="glass-card rounded-3xl p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-editorial text-xl text-white leading-none">
                          Share a moment
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono-nums text-[#71717A]">
                          <span>{currentUser.username}</span>
                          {currentUser.isVerified && <VerifiedBadge size={12} />}
                        </span>
                      </div>

                      <div className="flex items-start gap-3">
                        <Avatar src={currentUser.avatarUrl} name={currentUser.fullName} size="sm" />
                        <textarea
                          rows={2}
                          value={quickCaption}
                          onChange={(e) => setQuickCaption(e.target.value)}
                          placeholder={`What's happening, ${currentUser.username}… add #hashtags`}
                          aria-label="Quick post composer"
                          className="flex-1 bg-[#121216]/85 border border-white/[0.08] rounded-2xl px-3.5 py-2.5 text-sm text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#8B5CF6] resize-none transition-colors"
                        />
                      </div>

                      {quickMediaUrl && (
                        <div className="relative rounded-2xl overflow-hidden bg-[#0D0D10] border border-white/[0.08]">
                          {quickMediaType === 'video' ? (
                            <video src={quickMediaUrl} controls className="max-h-60 w-full object-contain bg-black" />
                          ) : (
                            <img src={quickMediaUrl} alt="Post attachment" className="max-h-60 w-full object-cover" />
                          )}
                          <button
                            type="button"
                            aria-label="Remove attached media"
                            onClick={() => setQuickMediaUrl('')}
                            className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/75 backdrop-blur-md text-white flex items-center justify-center hover:bg-black"
                          >
                            <X size={14} strokeWidth={2} />
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors whitespace-nowrap">
                            <ImageIcon size={14} strokeWidth={1.85} className="text-[#A78BFA]" />
                            <span>{quickUploading ? 'Uploading…' : 'Media'}</span>
                            <input
                              type="file"
                              accept="image/*,video/mp4,video/webm"
                              onChange={handleQuickMediaChange}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setCreateOpen('story')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors whitespace-nowrap"
                          >
                            <Zap size={14} strokeWidth={1.85} className="text-[#A78BFA]" />
                            <span>Story</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreateOpen('short')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors whitespace-nowrap"
                          >
                            <Clapperboard size={14} strokeWidth={1.85} className="text-[#A78BFA]" />
                            <span>Short</span>
                          </button>
                        </div>

                        <MagneticButton
                          type="submit"
                          disabled={quickPublishing || quickUploading || (!quickCaption.trim() && !quickMediaUrl.trim())}
                          className="ml-auto inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#7C3AED] disabled:opacity-40 text-xs font-semibold text-white transition-colors whitespace-nowrap shadow-[0_6px_20px_-6px_rgba(109,40,217,0.75)]"
                        >
                          {quickPublishing && <Loader2 size={13} className="animate-spin" />}
                          Post
                        </MagneticButton>
                      </div>
                    </form>

                    {/* Floating Glass Feed Switcher */}
                    <div className="flex items-center gap-1.5 glass-card rounded-2xl p-1.5">
                      {(['forYou', 'following'] as const).map((modeOption) => {
                        const active = feedMode === modeOption;
                        return (
                          <button
                            key={modeOption}
                            type="button"
                            onClick={() => {
                              playUiSound('tap');
                              setFeedMode(modeOption);
                            }}
                            className={`relative flex-1 py-2 rounded-xl text-xs font-semibold transition-colors ${
                              active ? 'text-white' : 'text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="feed-mode-pill"
                                transition={{ duration: 0.22, ease: EASE_SMOOTH }}
                                className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#6D28D9] to-[#7C3AED] shadow-[0_4px_16px_-4px_rgba(109,40,217,0.7)]"
                                aria-hidden="true"
                              />
                            )}
                            <span className="relative z-10">
                              {modeOption === 'forYou' ? 'For You' : 'Following'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Posts Stream */}
                    {postsLoading ? (
                      <FeedSkeleton />
                    ) : posts.length === 0 ? (
                      <div className="glass-card rounded-3xl p-10 text-center space-y-3">
                        <p className="font-editorial text-2xl text-white">
                          {feedMode === 'following'
                            ? 'Your Following feed is quiet'
                            : 'Your canvas is waiting'}
                        </p>
                        <p className="text-xs text-[#A1A1AA] max-w-sm mx-auto leading-relaxed">
                          {feedMode === 'following'
                            ? 'Follow creators in Explore or switch to For You to discover new voices.'
                            : 'Publish the first photo, reel, or reflection to start your feed.'}
                        </p>
                        <div className="flex justify-center gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={() => switchView('explore')}
                            className="px-4 py-2 rounded-xl bg-white/[0.05] border border-white/[0.09] hover:border-[#8B5CF6]/50 text-xs font-semibold text-white transition-colors"
                          >
                            Browse Explore
                          </button>
                          <MagneticButton
                            type="button"
                            onClick={() => setCreateOpen('post')}
                            className="px-4 py-2 rounded-xl bg-[#6D28D9] hover:bg-[#7C3AED] text-xs font-semibold text-white transition-colors"
                          >
                            Create Post
                          </MagneticButton>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-5">
                        {posts.map((post) => (
                          <PostCard
                            key={post.id}
                            post={post}
                            currentUser={currentUser}
                            onSelectUser={openProfile}
                            onSelectHashtag={openHashtagSearch}
                            onPostUpdated={(updated) =>
                              setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                            }
                            onPostDeleted={(id) =>
                              setPosts((prev) => prev.filter((p) => p.id !== id))
                            }
                            onReport={(type, id, label) => setReportTarget({ type, id, label })}
                            onBlockedUser={(uid) =>
                              setPosts((prev) => prev.filter((p) => p.authorId !== uid))
                            }
                            onToast={showToast}
                          />
                        ))}

                        {hasMorePosts && (
                          <button
                            type="button"
                            onClick={() => loadFeed(feedMode, posts.length, true)}
                            className="w-full py-3 rounded-2xl glass-card hover:border-[#8B5CF6]/45 text-xs font-semibold text-[#A1A1AA] hover:text-white transition-colors"
                          >
                            Load more posts
                          </button>
                        )}
                      </div>
                    )}
                  </motion.div>
                )}

                {(activeView === 'search' || activeView === 'explore') && (
                  <motion.div
                    key="view-explore"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                  >
                    <ExploreSearchView
                      initialQuery={searchSeed}
                      onSelectUser={openProfile}
                      onOpenReels={() => switchView('reels')}
                      onToast={showToast}
                    />
                  </motion.div>
                )}

                {activeView === 'reels' && (
                  <motion.div
                    key="view-reels"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                  >
                    <ReelsView
                      reels={reels}
                      currentUser={currentUser}
                      onSelectUser={openProfile}
                      onReelUpdated={(updated) =>
                        setReels((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
                      }
                      onOpenCreateShort={() => setCreateOpen('short')}
                      onToast={showToast}
                    />
                  </motion.div>
                )}

                {activeView === 'messages' && (
                  <motion.div
                    key="view-messages"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                  >
                    <MessagesView
                      currentUser={currentUser}
                      initialTargetUserId={chatTargetUserId}
                      realtimeEventSeq={realtimeSeq}
                      onUnreadCountChange={setUnreadMessages}
                      onSelectUser={openProfile}
                      onReport={(type, id, label) => setReportTarget({ type, id, label })}
                      onToast={showToast}
                    />
                  </motion.div>
                )}

                {activeView === 'notifications' && (
                  <motion.div
                    key="view-notifications"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                  >
                    <NotificationsView
                      currentUser={currentUser}
                      realtimeEventSeq={realtimeSeq}
                      onUpdateSelf={setCurrentUser}
                      onUnreadCountChange={setUnreadNotifications}
                      onSelectUser={openProfile}
                      onOpenMessages={() => switchView('messages')}
                      onToast={showToast}
                    />
                  </motion.div>
                )}

                {activeView === 'profile' && (
                  <motion.div
                    key="view-profile"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                  >
                    <ProfileView
                      targetUsername={profileUsername || currentUser.username}
                      currentUser={currentUser}
                      onUpdateSelf={setCurrentUser}
                      onStartChat={(uid) => {
                        setChatTargetUserId(uid);
                        switchView('messages');
                      }}
                      onSelectUser={openProfile}
                      onSelectHashtag={openHashtagSearch}
                      onReport={(type, id, label) => setReportTarget({ type, id, label })}
                      onToast={showToast}
                    />
                  </motion.div>
                )}

                {activeView === 'settings' && (
                  <motion.div
                    key="view-settings"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                  >
                    <SettingsView
                      currentUser={currentUser}
                      onUpdateSelf={setCurrentUser}
                      onOpenAdmin={() => switchView('admin')}
                      onLogout={handleLogout}
                      onToast={showToast}
                    />
                  </motion.div>
                )}

                {activeView === 'admin' && canAccessAdmin && (
                  <motion.div
                    key="view-admin"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_SMOOTH }}
                  >
                    <AdminDashboardView
                      currentUser={currentUser}
                      onUpdateSelf={setCurrentUser}
                      onToast={showToast}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </main>

            {/* Right Discovery Sidebar (Desktop xl+) */}
            {!isWideWorkspace && (
              <aside className="hidden xl:block w-80 shrink-0 space-y-5 sticky top-6">
                {/* Current User Mini Header */}
                <div className="glass-card rounded-2xl p-3.5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => openProfile(currentUser.username)}
                    className="flex items-center gap-3 min-w-0 text-left group"
                  >
                    <Avatar src={currentUser.avatarUrl} name={currentUser.fullName} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="text-sm font-semibold text-white group-hover:text-[#A78BFA] transition-colors truncate">
                          {currentUser.username}
                        </span>
                        {currentUser.isVerified && <VerifiedBadge size={14} />}
                      </div>
                      <p className="text-xs text-[#A1A1AA] truncate">{currentUser.fullName}</p>
                    </div>
                  </button>
                  <PWAInstallButton compact />
                </div>

                {/* Suggested Accounts */}
                <section className="glass-card rounded-3xl p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-editorial text-lg text-white leading-none">
                      Suggested Creators
                    </h2>
                    <button
                      type="button"
                      onClick={() => switchView('explore')}
                      className="text-xs font-semibold text-[#A78BFA] hover:text-white transition-colors"
                    >
                      See all
                    </button>
                  </div>

                  {suggestedAccounts.length === 0 ? (
                    <p className="text-xs text-[#71717A]">No new suggestions right now.</p>
                  ) : (
                    <div className="space-y-3">
                      {suggestedAccounts.map((u) => (
                        <div key={u.id} className="flex items-center justify-between gap-2.5">
                          <button
                            type="button"
                            onClick={() => openProfile(u.username)}
                            className="flex items-center gap-2.5 min-w-0 text-left group"
                          >
                            <Avatar src={u.avatarUrl} name={u.fullName} size="sm" online={u.isOnline} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="text-xs font-semibold text-white group-hover:text-[#A78BFA] transition-colors truncate">
                                  {u.username}
                                </span>
                                {u.isVerified && <VerifiedBadge size={12} />}
                              </div>
                              <p className="text-[11px] text-[#71717A] truncate">{u.fullName}</p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSuggestedFollow(u)}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-colors ${
                              u.isFollowing
                                ? 'bg-white/[0.05] text-[#A1A1AA] border border-white/[0.08]'
                                : 'bg-[#6D28D9]/25 text-[#A78BFA] border border-[#8B5CF6]/30 hover:bg-[#6D28D9] hover:text-white'
                            }`}
                          >
                            {u.isFollowing ? <UserCheck size={12} strokeWidth={2} /> : <UserPlus size={12} strokeWidth={2} />}
                            {u.isFollowing ? 'Following' : 'Follow'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Trending Topics */}
                <section className="glass-card rounded-3xl p-4 space-y-3">
                  <h2 className="font-editorial text-lg text-white leading-none">
                    Trending Topics
                  </h2>
                  {trendingTopics.length === 0 ? (
                    <p className="text-xs text-[#71717A]">
                      Use #hashtags in your posts to start trending topics.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {trendingTopics.map((topic) => (
                        <button
                          key={topic.tag}
                          type="button"
                          onClick={() => openHashtagSearch(topic.tag)}
                          className="w-full flex items-center justify-between py-2 px-2.5 rounded-xl hover:bg-white/[0.05] text-left transition-colors"
                        >
                          <span className="flex items-center gap-1.5 text-xs font-medium text-white">
                            <Hash size={13} strokeWidth={2} className="text-[#A78BFA]" />
                            {topic.tag}
                          </span>
                          <span className="font-mono-nums text-[11px] text-[#71717A]">
                            {formatCompactCount(topic.postsCount)} {topic.postsCount === 1 ? 'post' : 'posts'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                {/* Popular Creators */}
                <section className="glass-card rounded-3xl p-4 space-y-3">
                  <h2 className="font-editorial text-lg text-white leading-none">
                    Popular Voices
                  </h2>
                  <div className="space-y-1.5">
                    {popularCreators.slice(0, 4).map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => openProfile(u.username)}
                        className="w-full flex items-center justify-between gap-2 text-left hover:bg-white/[0.05] p-1.5 rounded-xl transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar src={u.avatarUrl} name={u.fullName} size="xs" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="text-xs font-semibold text-white truncate">
                                {u.username}
                              </span>
                              {u.isVerified && <VerifiedBadge size={12} />}
                            </div>
                            <p className="text-[11px] text-[#71717A] truncate">{u.fullName}</p>
                          </div>
                        </div>
                        <span className="font-mono-nums text-[11px] text-[#71717A] shrink-0">
                          {formatCompactCount(u.followersCount)}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              </aside>
            )}
          </div>
        </div>

        {/* Mobile Floating Glass Bottom Dock (56px, well inside <=15% cap) */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-2.5 left-3 right-3 z-30 h-14 pb-safe rounded-2xl glass-dock grid grid-cols-5 items-center"
        >
          {(
            [
              {
                id: 'home',
                label: 'Home',
                renderIcon: (active: boolean) => <House size={20} strokeWidth={active ? 2.2 : 1.75} />,
              },
              {
                id: 'explore',
                label: 'Explore',
                renderIcon: (active: boolean) => <Compass size={20} strokeWidth={active ? 2.2 : 1.75} />,
              },
              {
                id: 'reels',
                label: 'Reels',
                renderIcon: (active: boolean) => <Clapperboard size={20} strokeWidth={active ? 2.2 : 1.75} />,
              },
              {
                id: 'messages',
                label: 'Messages',
                renderIcon: (active: boolean) => <MessageCircle size={20} strokeWidth={active ? 2.2 : 1.75} />,
                badge: unreadMessages,
              },
              {
                id: 'profile',
                label: 'Profile',
                renderIcon: (active: boolean) => <UserRound size={20} strokeWidth={active ? 2.2 : 1.75} />,
              },
            ] as const
          ).map((tab) => {
            const active =
              tab.id === 'profile' ? isOwnProfileActive : activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'profile') {
                    openProfile(currentUser.username);
                  } else {
                    switchView(tab.id);
                  }
                }}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#A78BFA]' : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {tab.renderIcon(active)}
                <span className="text-[10px] font-medium tracking-tight">{tab.label}</span>
                {'badge' in tab && tab.badge ? (
                  <span className="absolute top-1.5 right-4 w-2 h-2 rounded-full bg-[#8B5CF6] shadow-[0_0_8px_rgba(139,92,246,0.9)]" />
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Modals & Status */}
        {createOpen && (
          <CreatePostModal
            initialTab={createOpen}
            maxShortVideoSeconds={maxShortVideoSeconds}
            onClose={() => setCreateOpen(null)}
            onPostCreated={(newPost) => {
              if (newPost.kind === 'short') {
                setReels((prev) => [newPost, ...prev]);
                setActiveView('reels');
              } else {
                setPosts((prev) => [newPost, ...prev]);
                setActiveView('home');
              }
            }}
            onStoryCreated={(newStory) => {
              setStories((prev) => [newStory, ...prev]);
            }}
            onToast={showToast}
          />
        )}

        {reportTarget && (
          <ReportModal
            targetType={reportTarget.type}
            targetId={reportTarget.id}
            label={reportTarget.label}
            onClose={() => setReportTarget(null)}
            onSubmitted={() => showToast('Report submitted for moderation review.')}
          />
        )}

        {!isOnline && (
          <div className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-black shadow-lg">
            <WifiOff size={14} />
            Offline Mode — Reconnect to sync feed
          </div>
        )}

        <AnimatePresence>
          {toast && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.18, ease: EASE_SMOOTH }}
              className="fixed bottom-20 md:bottom-5 right-5 z-50 rounded-2xl glass-elevated border-[#8B5CF6]/45 px-4 py-2.5 text-xs font-medium text-white"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
