import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Clapperboard,
  Compass,
  Hash,
  House,
  LogOut,
  MessageCircle,
  Moon,
  MoreHorizontal,
  PlusSquare,
  Search,
  Settings,
  Shield,
  Sun,
  UserCheck,
  UserPlus,
  UserRound,
  WifiOff,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AuthScreen } from './components/AuthScreen';
import { CreatePostModal } from './components/CreatePostModal';
import { ExploreSearchView } from './components/ExploreSearchView';
import { HomeLeadReel } from './components/HomeLeadReel';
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
import { useTheme } from './hooks/useTheme';
import { apiRequest, getAuthToken, setAuthToken } from './lib/api';
import { signOutGoogle } from './lib/firebaseAuth';
import { playUiSound } from './lib/sound';
import {
  formatCompactCount,
  isSuperAdminUser,
  selectHomeFeedWithLeadReel,
} from './shared/domain';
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
  const { theme, isDark, toggleTheme } = useTheme();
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

  const syncAuthorFollowState = (authorId: string, following: boolean, followersCount: number) => {
    const patchUser = (list: UserPublic[]) =>
      list.map((u) =>
        u.id === authorId ? { ...u, isFollowing: following, followersCount } : u,
      );
    const patchPost = (list: PostItem[]) =>
      list.map((p) =>
        p.authorId === authorId
          ? { ...p, author: { ...p.author, isFollowing: following, followersCount } }
          : p,
      );
    setSuggestedAccounts(patchUser);
    setPopularCreators(patchUser);
    setReels(patchPost);
    setPosts(patchPost);
    if (feedMode === 'following') loadFeed('following', 0, false);
  };

  const toggleSuggestedFollow = async (target: UserPublic) => {
    playUiSound('pop');
    try {
      const res = await apiRequest<{ following: boolean; followersCount: number }>(
        `/api/users/${target.id}/follow`,
        { method: 'POST' },
      );
      syncAuthorFollowState(target.id, res.following, res.followersCount);
    } catch {
      showToast('Could not update follow.');
    }
  };

  const { leadReel, feedPosts } = useMemo(
    () => selectHomeFeedWithLeadReel(posts, reels, feedMode, currentUser?.id),
    [posts, reels, feedMode, currentUser?.id],
  );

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
  const isHomeView = activeView === 'home';

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen dabup-canvas-bg text-zinc-950 dark:text-[#FAFAFA] flex flex-col md:flex-row">
        {/* Compact Mobile Header (52px) */}
        <header className="md:hidden sticky top-0 z-30 h-[52px] px-3 sm:px-4 bg-[#FAFAFA]/95 dark:bg-[#09090B]/95 backdrop-blur-md border-b border-black/[0.08] dark:border-white/[0.09] flex items-center justify-between">
          <button
            type="button"
            onClick={() => switchView('home')}
            aria-label="DAB UP Home"
            className="flex items-center min-h-[44px]"
          >
            <DabUpLogo variant="full" compact />
          </button>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              data-testid="theme-toggle"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={isDark}
              onClick={() => {
                playUiSound('tap');
                toggleTheme();
              }}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              {isDark ? <Sun size={19} strokeWidth={1.85} /> : <Moon size={19} strokeWidth={1.85} />}
            </button>
            <button
              type="button"
              data-testid="header-messages-btn"
              aria-label="Messages"
              onClick={() => switchView('messages')}
              className="relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              <MessageCircle size={20} strokeWidth={1.85} />
              {unreadMessages > 0 && (
                <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-[var(--dab-accent)] ring-2 ring-[#FAFAFA] dark:ring-[#09090B]" />
              )}
            </button>
          </div>
        </header>

        {/* Desktop Navigation Rail */}
        <aside className="hidden md:flex md:w-[76px] xl:w-[252px] shrink-0 flex-col justify-between sticky top-4 ml-3 xl:ml-4 my-4 h-[calc(100vh-2rem)] rounded-3xl glass-dock px-3 xl:px-4 py-5">
          <div className="space-y-6">
            <div className="px-1.5 flex items-center justify-between gap-2">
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
              <button
                type="button"
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                aria-pressed={isDark}
                onClick={() => {
                  playUiSound('tap');
                  toggleTheme();
                }}
                className="hidden xl:flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-black/[0.08] dark:border-white/[0.1] text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
              >
                {isDark ? <Sun size={16} strokeWidth={1.85} /> : <Moon size={16} strokeWidth={1.85} />}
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
                        ? 'text-zinc-950 dark:text-white font-semibold'
                        : 'text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.04] font-medium'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active-pill"
                        transition={{ duration: 0.22, ease: EASE_SMOOTH }}
                        className="absolute inset-0 rounded-2xl bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.08] dark:border-white/[0.12]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-3.5">
                      <span
                        className={`transition-transform duration-150 group-hover:scale-105 ${
                          active
                            ? 'text-zinc-950 dark:text-[#D6F51B]'
                            : 'text-zinc-600 dark:text-[#A1A1AA] group-hover:text-zinc-950 dark:group-hover:text-white'
                        }`}
                      >
                        {item.renderIcon(active)}
                      </span>
                      <span className="hidden xl:inline">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="relative z-10 hidden xl:inline-flex px-2 py-0.5 rounded-full bg-[var(--dab-accent)] text-[11px] font-bold text-[var(--dab-on-accent)] font-mono-nums">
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
                className="w-full flex items-center justify-center xl:justify-start gap-3.5 px-3 py-2.5 rounded-2xl text-[13.5px] font-semibold bg-zinc-950 dark:bg-[var(--dab-accent)] text-white dark:text-[var(--dab-on-accent)] hover:opacity-90 transition-opacity mt-3 whitespace-nowrap"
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
                    ? 'text-zinc-950 dark:text-white font-semibold'
                    : 'text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.04] font-medium'
                }`}
              >
                {isOwnProfileActive && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ duration: 0.22, ease: EASE_SMOOTH }}
                    className="absolute inset-0 rounded-2xl bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.08] dark:border-white/[0.12]"
                    aria-hidden="true"
                  />
                )}
                <span
                  className={`relative z-10 transition-transform duration-150 group-hover:scale-105 ${
                    isOwnProfileActive
                      ? 'text-zinc-950 dark:text-[#D6F51B]'
                      : 'text-zinc-600 dark:text-[#A1A1AA] group-hover:text-zinc-950 dark:group-hover:text-white'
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
                    ? 'text-zinc-950 dark:text-white font-semibold'
                    : 'text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.04] font-medium'
                }`}
              >
                {activeView === 'settings' && (
                  <motion.span
                    layoutId="sidebar-active-pill"
                    transition={{ duration: 0.22, ease: EASE_SMOOTH }}
                    className="absolute inset-0 rounded-2xl bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.08] dark:border-white/[0.12]"
                    aria-hidden="true"
                  />
                )}
                <span
                  className={`relative z-10 transition-transform duration-150 group-hover:scale-105 ${
                    activeView === 'settings'
                      ? 'text-zinc-950 dark:text-[#D6F51B]'
                      : 'text-zinc-600 dark:text-[#A1A1AA] group-hover:text-zinc-950 dark:group-hover:text-white'
                  }`}
                >
                  <Settings size={21} strokeWidth={activeView === 'settings' ? 2.2 : 1.75} />
                </span>
                <span className="relative z-10 hidden xl:inline">Settings</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiSound('tap');
                  toggleTheme();
                }}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                className="xl:hidden w-full flex items-center justify-center px-3 py-2.5 rounded-2xl text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.04] transition-colors"
              >
                {isDark ? <Sun size={20} strokeWidth={1.85} /> : <Moon size={20} strokeWidth={1.85} />}
              </button>
            </nav>
          </div>

          {/* More Menu & Current User */}
          <div className="relative space-y-2 pt-3 border-t border-black/[0.08] dark:border-white/[0.08]">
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
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-zinc-900 dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-left transition-colors"
                    >
                      <Shield size={16} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />
                      Admin Dashboard
                    </button>
                  )}
                  <div className="px-2 py-1">
                    <PWAInstallButton compact />
                  </div>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-left transition-colors"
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
              className="w-full flex items-center justify-center xl:justify-between gap-3 px-3 py-2.5 rounded-2xl text-sm font-medium text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.04] transition-colors"
            >
              <span className="flex items-center gap-3.5">
                <MoreHorizontal size={21} strokeWidth={1.85} />
                <span className="hidden xl:inline text-[13.5px]">More</span>
              </span>
              <span className="hidden xl:inline-flex items-center gap-1 text-[11px] text-zinc-500 max-w-[104px]">
                <span className="truncate">{currentUser.username}</span>
                {currentUser.isVerified && <VerifiedBadge size={12} />}
              </span>
            </button>
          </div>
        </aside>

        {/* Center + Right Discovery */}
        <div
          className={`flex-1 min-w-0 flex justify-center ${
            isHomeView
              ? 'dab-home-feed'
              : `pb-20 ${isWideWorkspace ? 'md:pb-0' : 'md:pb-10'}`
          }`}
        >
          <div
            className={`w-full ${
              isWideWorkspace ? 'max-w-6xl' : 'max-w-[1060px]'
            } ${
              isHomeView
                ? 'px-0 sm:px-6 py-0 sm:py-4'
                : 'px-3 sm:px-6 py-4 sm:py-6'
            } flex gap-8 items-start`}
          >
            {/* Main Content Column */}
            <main className={`flex-1 min-w-0 ${isWideWorkspace ? '' : 'max-w-[600px] mx-auto'}`}>
              {maintenanceBanner && (
                <div className="mx-3 sm:mx-0 my-3 rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-zinc-100 dark:bg-zinc-900 px-3.5 py-2 text-xs text-zinc-800 dark:text-zinc-200">
                  {maintenanceBanner}
                </div>
              )}

              <AnimatePresence mode="wait">
                {activeView === 'home' && (
                  <motion.div
                    key="view-home"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16, ease: EASE_SMOOTH }}
                  >
                    {/* Compact Horizontally Scrollable Stories Row */}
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

                    {/* Slim Following / For You Tab Row with Thin Lime Underline */}
                    <div
                      role="tablist"
                      aria-label="Feed mode"
                      className="grid grid-cols-2 border-b border-black/[0.08] dark:border-white/[0.09]"
                    >
                      {(
                        [
                          { id: 'following', label: 'Following' },
                          { id: 'forYou', label: 'For You' },
                        ] as const
                      ).map((tabOption) => {
                        const active = feedMode === tabOption.id;
                        return (
                          <button
                            key={tabOption.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => {
                              playUiSound('tap');
                              setFeedMode(tabOption.id);
                            }}
                            className={`relative h-10 flex items-center justify-center text-[13px] transition-colors ${
                              active
                                ? 'font-semibold text-zinc-950 dark:text-white'
                                : 'font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                            }`}
                          >
                            <span>{tabOption.label}</span>
                            {active && (
                              <span
                                data-testid="home-feed-active-underline"
                                className="absolute bottom-0 left-6 right-6 h-[2px] bg-[var(--dab-accent)] rounded-full"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Feed: Inline Lead Reel (if eligible) + Rest of Feed */}
                    {postsLoading ? (
                      <FeedSkeleton />
                    ) : !leadReel && feedPosts.length === 0 ? (
                      <div className="px-4 py-12 text-center space-y-3">
                        <p className="font-editorial text-2xl text-zinc-950 dark:text-white">
                          {feedMode === 'following'
                            ? 'Your Following feed is quiet'
                            : 'Your feed is empty'}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto leading-relaxed">
                          {feedMode === 'following'
                            ? 'Follow creators in Explore or switch to For You to discover posts and reels.'
                            : 'Publish a photo, video, or reel to start your feed.'}
                        </p>
                        <div className="flex justify-center gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={() => switchView('explore')}
                            className="px-4 py-2 rounded-xl border border-black/[0.1] dark:border-white/[0.12] text-xs font-semibold text-zinc-900 dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                          >
                            Browse Explore
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreateOpen('post')}
                            className="px-4 py-2 rounded-xl bg-zinc-950 dark:bg-[var(--dab-accent)] text-white dark:text-[var(--dab-on-accent)] text-xs font-semibold transition-opacity hover:opacity-90"
                          >
                            Create Post
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        {leadReel && (
                          <HomeLeadReel
                            reel={leadReel}
                            currentUser={currentUser}
                            onSelectUser={openProfile}
                            onSelectHashtag={openHashtagSearch}
                            onReelUpdated={(updated) => {
                              setReels((prev) =>
                                prev.map((r) => (r.id === updated.id ? updated : r)),
                              );
                              setPosts((prev) =>
                                prev.map((p) => (p.id === updated.id ? updated : p)),
                              );
                            }}
                            onReelDeleted={(id) => {
                              setReels((prev) => prev.filter((r) => r.id !== id));
                              setPosts((prev) => prev.filter((p) => p.id !== id));
                            }}
                            onFollowToggled={syncAuthorFollowState}
                            onReport={(type, id, label) => setReportTarget({ type, id, label })}
                            onBlockedUser={(uid) => {
                              setReels((prev) => prev.filter((r) => r.authorId !== uid));
                              setPosts((prev) => prev.filter((p) => p.authorId !== uid));
                            }}
                            onToast={showToast}
                          />
                        )}

                        {feedPosts.map((post) => (
                          <PostCard
                            key={post.id}
                            post={post}
                            variant="feed"
                            currentUser={currentUser}
                            onSelectUser={openProfile}
                            onSelectHashtag={openHashtagSearch}
                            onPostUpdated={(updated) =>
                              setPosts((prev) =>
                                prev.map((p) => (p.id === updated.id ? updated : p)),
                              )
                            }
                            onPostDeleted={(id) =>
                              setPosts((prev) => prev.filter((p) => p.id !== id))
                            }
                            onReport={(type, id, label) => setReportTarget({ type, id, label })}
                            onBlockedUser={(uid) => {
                              setPosts((prev) => prev.filter((p) => p.authorId !== uid));
                              setReels((prev) => prev.filter((r) => r.authorId !== uid));
                            }}
                            onToast={showToast}
                          />
                        ))}

                        {hasMorePosts && (
                          <div className="px-3 sm:px-4 py-4">
                            <button
                              type="button"
                              onClick={() => loadFeed(feedMode, posts.length, true)}
                              className="w-full py-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.1] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] text-xs font-semibold text-zinc-600 dark:text-zinc-300 transition-colors"
                            >
                              Load more posts
                            </button>
                          </div>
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
                      unreadNotifications={unreadNotifications}
                      onUpdateSelf={setCurrentUser}
                      onStartChat={(uid) => {
                        setChatTargetUserId(uid);
                        switchView('messages');
                      }}
                      onSelectUser={openProfile}
                      onSelectHashtag={openHashtagSearch}
                      onOpenNotifications={() => switchView('notifications')}
                      onOpenSettings={() => switchView('settings')}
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
                      theme={theme}
                      onToggleTheme={toggleTheme}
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
                        <span className="text-sm font-semibold text-zinc-950 dark:text-white group-hover:underline truncate">
                          {currentUser.username}
                        </span>
                        {currentUser.isVerified && <VerifiedBadge size={14} />}
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-[#A1A1AA] truncate">
                        {currentUser.fullName}
                      </p>
                    </div>
                  </button>
                  <PWAInstallButton compact />
                </div>

                {/* Suggested Accounts */}
                <section className="glass-card rounded-3xl p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-editorial text-lg text-zinc-950 dark:text-white leading-none">
                      Suggested Creators
                    </h2>
                    <button
                      type="button"
                      onClick={() => switchView('explore')}
                      className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
                    >
                      See all
                    </button>
                  </div>

                  {suggestedAccounts.length === 0 ? (
                    <p className="text-xs text-zinc-500">No new suggestions right now.</p>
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
                                <span className="text-xs font-semibold text-zinc-950 dark:text-white group-hover:underline truncate">
                                  {u.username}
                                </span>
                                {u.isVerified && <VerifiedBadge size={12} />}
                              </div>
                              <p className="text-[11px] text-zinc-500 truncate">{u.fullName}</p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSuggestedFollow(u)}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1 shrink-0 border transition-colors ${
                              u.isFollowing
                                ? 'border-black/[0.1] dark:border-white/[0.12] text-zinc-600 dark:text-zinc-300'
                                : 'border-transparent bg-zinc-950 dark:bg-[var(--dab-accent)] text-white dark:text-[var(--dab-on-accent)]'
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
                  <h2 className="font-editorial text-lg text-zinc-950 dark:text-white leading-none">
                    Trending Topics
                  </h2>
                  {trendingTopics.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      Use #hashtags in your posts to start trending topics.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {trendingTopics.map((topic) => (
                        <button
                          key={topic.tag}
                          type="button"
                          onClick={() => openHashtagSearch(topic.tag)}
                          className="w-full flex items-center justify-between py-2 px-2.5 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.05] text-left transition-colors"
                        >
                          <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-950 dark:text-white">
                            <Hash size={13} strokeWidth={2} className="text-[#556B00] dark:text-[#D6F51B]" />
                            {topic.tag}
                          </span>
                          <span className="font-mono-nums text-[11px] text-zinc-500">
                            {formatCompactCount(topic.postsCount)} {topic.postsCount === 1 ? 'post' : 'posts'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                {/* Popular Creators */}
                <section className="glass-card rounded-3xl p-4 space-y-3">
                  <h2 className="font-editorial text-lg text-zinc-950 dark:text-white leading-none">
                    Popular Voices
                  </h2>
                  <div className="space-y-1.5">
                    {popularCreators.slice(0, 4).map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => openProfile(u.username)}
                        className="w-full flex items-center justify-between gap-2 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.05] p-1.5 rounded-xl transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar src={u.avatarUrl} name={u.fullName} size="xs" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="text-xs font-semibold text-zinc-950 dark:text-white truncate">
                                {u.username}
                              </span>
                              {u.isVerified && <VerifiedBadge size={12} />}
                            </div>
                            <p className="text-[11px] text-zinc-500 truncate">{u.fullName}</p>
                          </div>
                        </div>
                        <span className="font-mono-nums text-[11px] text-zinc-500 shrink-0">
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

        {/* Mobile Anchored Bottom Navigation Bar (56px, exact order: Home, Explore, Create (+), Reels, Profile) */}
        <nav
          aria-label="Mobile navigation"
          data-testid="mobile-bottom-nav"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 dab-bottom-nav bg-[#FAFAFA]/95 dark:bg-[#09090B]/95 backdrop-blur-md border-t border-black/[0.08] dark:border-white/[0.09] grid grid-cols-5 items-center"
        >
          {(
            [
              {
                id: 'home',
                label: 'Home',
                renderIcon: (active: boolean) => <House size={20} strokeWidth={active ? 2.25 : 1.75} />,
              },
              {
                id: 'explore',
                label: 'Explore',
                renderIcon: (active: boolean) => <Compass size={20} strokeWidth={active ? 2.25 : 1.75} />,
              },
              {
                id: 'create',
                label: 'Create',
                renderIcon: () => <PlusSquare size={21} strokeWidth={1.85} />,
              },
              {
                id: 'reels',
                label: 'Reels',
                renderIcon: (active: boolean) => <Clapperboard size={20} strokeWidth={active ? 2.25 : 1.75} />,
              },
              {
                id: 'profile',
                label: 'Profile',
                renderIcon: (active: boolean) => <UserRound size={20} strokeWidth={active ? 2.25 : 1.75} />,
              },
            ] as const
          ).map((tab) => {
            const active =
              tab.id === 'profile'
                ? isOwnProfileActive
                : tab.id === 'explore'
                ? activeView === 'explore' || activeView === 'search'
                : tab.id === 'create'
                ? Boolean(createOpen)
                : activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active && tab.id !== 'create' ? 'page' : undefined}
                aria-label={tab.id === 'create' ? 'Create' : tab.label}
                onClick={() => {
                  if (tab.id === 'create') {
                    playUiSound('pop');
                    setCreateOpen('post');
                  } else if (tab.id === 'profile') {
                    openProfile(currentUser.username);
                  } else {
                    switchView(tab.id);
                  }
                }}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'text-zinc-950 dark:text-[var(--dab-accent)] font-semibold'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                {tab.renderIcon(active)}
                <span className="text-[10px] tracking-tight">{tab.label}</span>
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
          <div className="fixed bottom-16 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-black shadow-lg">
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
              className="fixed bottom-16 md:bottom-5 right-5 z-50 rounded-2xl glass-elevated px-4 py-2.5 text-xs font-medium text-zinc-950 dark:text-white"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
