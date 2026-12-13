import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  CheckCheck,
  Heart,
  MessageCircle,
  Send,
  ShieldCheck,
  UserPlus,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { playUiSound } from '../lib/sound';
import { formatRelativeTime } from '../shared/domain';
import type { NotificationItem, NotificationPreferences, UserSelf } from '../shared/types';
import { Avatar, VerifiedBadge } from './Logo';

interface NotificationsViewProps {
  currentUser: UserSelf;
  realtimeEventSeq: number;
  onUpdateSelf: (user: UserSelf) => void;
  onUnreadCountChange: (count: number) => void;
  onSelectUser: (username: string) => void;
  onOpenMessages: () => void;
  onToast: (msg: string) => void;
}

type FilterCategory = 'all' | 'likes' | 'comments' | 'followers' | 'messages';

const FILTER_TABS: Array<{ id: FilterCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'likes', label: 'Likes' },
  { id: 'comments', label: 'Comments' },
  { id: 'followers', label: 'Followers' },
  { id: 'messages', label: 'Messages' },
];

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  currentUser,
  realtimeEventSeq,
  onUpdateSelf,
  onUnreadCountChange,
  onSelectUser,
  onOpenMessages,
  onToast,
}) => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPrefs, setShowPrefs] = useState(false);
  const [filter, setFilter] = useState<FilterCategory>('all');

  const loadNotifications = async () => {
    try {
      const res = await apiRequest<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/api/notifications',
      );
      setItems(res.notifications);
      onUnreadCountChange(res.unreadCount);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [realtimeEventSeq]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((n) => {
      if (filter === 'likes') return n.type === 'like' || n.type === 'story_reaction';
      if (filter === 'comments') return n.type === 'comment' || n.type === 'mention';
      if (filter === 'followers') return n.type === 'follow';
      if (filter === 'messages') return n.type === 'message' || n.type === 'story_reply';
      return true;
    });
  }, [items, filter]);

  const markAllRead = async () => {
    playUiSound('pop');
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      onUnreadCountChange(0);
      onToast('All notifications marked as read.');
    } catch {
      onToast('Could not update notifications.');
    }
  };

  const handleOpenNotification = async (n: NotificationItem) => {
    if (!n.read) {
      apiRequest(`/api/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
      setItems((prev) => prev.map((item) => (item.id === n.id ? { ...item, read: true } : item)));
      onUnreadCountChange(Math.max(0, items.filter((i) => !i.read && i.id !== n.id).length));
    }
    if (n.type === 'message' || n.type === 'story_reply') {
      onOpenMessages();
    } else {
      onSelectUser(n.actor.username);
    }
  };

  const togglePref = async (key: keyof NotificationPreferences) => {
    const nextValue = !currentUser.notificationPrefs[key];
    if (key === 'pushEnabled' && nextValue && 'Notification' in window) {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        onToast('Browser notification permission was not granted.');
        return;
      }
    }
    try {
      const res = await apiRequest<{ notificationPrefs: NotificationPreferences }>(
        '/api/users/me/notification-prefs',
        {
          method: 'PATCH',
          body: JSON.stringify({ [key]: nextValue }),
        },
      );
      playUiSound('tap');
      onUpdateSelf({ ...currentUser, notificationPrefs: res.notificationPrefs });
    } catch {
      onToast('Could not update preference.');
    }
  };

  const iconFor = (type: NotificationItem['type']) => {
    switch (type) {
      case 'like':
        return <Heart size={15} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />;
      case 'follow':
        return <UserPlus size={15} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />;
      case 'verification':
        return <ShieldCheck size={15} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />;
      case 'story_reaction':
      case 'story_reply':
        return <Zap size={15} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />;
      case 'message':
        return <Send size={15} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />;
      default:
        return <MessageCircle size={15} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />;
    }
  };

  return (
    <div className="space-y-4">
      <div className="glass-card rounded-3xl px-5 py-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell size={19} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />
            <h1 className="font-editorial text-3xl text-zinc-950 dark:text-white leading-none">Notifications</h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPrefs((v) => !v)}
              className="px-3 py-1.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.09] hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white transition-colors"
            >
              {showPrefs ? 'Hide Settings' : 'Preferences'}
            </button>
            <button
              type="button"
              onClick={markAllRead}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors"
            >
              <CheckCheck size={14} strokeWidth={1.85} /> Mark all read
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-t border-black/[0.08] dark:border-white/[0.08] pt-3">
          {FILTER_TABS.map((t) => {
            const active = filter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  playUiSound('tap');
                  setFilter(t.id);
                }}
                className={`relative px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'text-[#171A08]'
                    : 'text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="notif-filter-pill"
                    className="absolute inset-0 rounded-xl bg-[#D6F51B]"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {showPrefs && (
        <div className="glass-card rounded-3xl p-5 space-y-3">
          <h2 className="font-editorial text-xl text-zinc-950 dark:text-white">Notification Preferences</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(
              [
                ['likes', 'Post likes'],
                ['comments', 'Comments & replies'],
                ['follows', 'New followers'],
                ['mentions', '@Mentions'],
                ['stories', 'Story reactions & replies'],
                ['messages', 'Direct messages'],
                ['pushEnabled', 'Browser push alerts'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => togglePref(key)}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.08] dark:border-white/[0.08] hover:border-[#8FA600]/55 dark:hover:border-[#D6F51B]/55 text-xs transition-colors"
              >
                <span className="text-zinc-900 dark:text-white">{label}</span>
                <span
                  className={`font-semibold ${
                    currentUser.notificationPrefs[key] ? 'text-[#556B00] dark:text-[#D6F51B]' : 'text-zinc-400 dark:text-[#71717A]'
                  }`}
                >
                  {currentUser.notificationPrefs[key] ? 'On' : 'Off'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="glass-card rounded-3xl overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.06]">
        {loading ? (
          <div className="p-5 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 rounded-xl dabup-shimmer" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="font-editorial text-2xl text-zinc-950 dark:text-white">
              {filter === 'all' ? "You're all caught up" : `No ${filter} notifications`}
            </p>
            <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
              Likes, comments, new followers, and mentions will appear here.
            </p>
          </div>
        ) : (
          filteredItems.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => handleOpenNotification(n)}
              className={`w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors ${
                n.read
                  ? 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                  : 'bg-[#D6F51B]/[0.12] dark:bg-[#D6F51B]/[0.09] hover:bg-[#D6F51B]/[0.20] dark:hover:bg-[#D6F51B]/[0.14]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar src={n.actor.avatarUrl} name={n.actor.fullName} size="sm" />
                <div className="min-w-0">
                  <p className="text-sm text-zinc-600 dark:text-[#A1A1AA]">
                    <span className="inline-flex items-center gap-1 font-semibold text-zinc-950 dark:text-white align-baseline">
                      <span>{n.actor.username}</span>
                      {n.actor.isVerified && <VerifiedBadge size={12} />}
                    </span>{' '}
                    {n.message}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-[#71717A] font-mono-nums mt-0.5">
                    {formatRelativeTime(n.createdAt)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                {iconFor(n.type)}
                {!n.read && (
                  <span className="w-2 h-2 rounded-full bg-[#556B00] dark:bg-[#D6F51B]" />
                )}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
};
