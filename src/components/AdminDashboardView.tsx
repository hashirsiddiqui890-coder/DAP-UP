import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Check,
  Clock,
  Flag,
  Loader2,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiRequest } from '../lib/api';
import {
  formatCompactCount,
  formatRemainingSuspension,
  isSuperAdminUser,
} from '../shared/domain';
import type {
  AdminStats,
  PlatformSettings,
  PostItem,
  ReportItem,
  UserPublic,
  UserSelf,
} from '../shared/types';
import { Avatar, VerifiedBadge } from './Logo';
import { EASE_SMOOTH, MagneticButton } from './MotionPrimitives';

interface AdminDashboardViewProps {
  currentUser: UserSelf;
  onUpdateSelf: (user: UserSelf) => void;
  onToast: (msg: string) => void;
}

type AdminUserRow = UserPublic & { strikesCount: number };

const SUSPEND_DAY_PRESETS = [1, 3, 7, 14, 30];

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  currentUser,
  onUpdateSelf,
  onToast,
}) => {
  const [tab, setTab] = useState<'overview' | 'users' | 'reports' | 'posts' | 'settings'>('overview');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [postQuery, setPostQuery] = useState('');
  const [loading, setLoading] = useState(true);

  // Timed suspension modal state
  const [suspendTarget, setSuspendTarget] = useState<AdminUserRow | null>(null);
  const [suspendDays, setSuspendDays] = useState<number>(7);
  const [suspending, setSuspending] = useState(false);

  // Permanent user ID deletion modal state
  const [deleteUserTarget, setDeleteUserTarget] = useState<AdminUserRow | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);

  const isAuthorized = isSuperAdminUser(currentUser);

  const loadAdminData = async () => {
    setLoading(true);
    try {
      if (!isAuthorized) {
        setLoading(false);
        return;
      }

      const [statsRes, usersRes, reportsRes, postsRes] = await Promise.all([
        apiRequest<{ stats: AdminStats; settings: PlatformSettings }>('/api/admin/stats'),
        apiRequest<{ users: AdminUserRow[] }>(`/api/admin/users?q=${encodeURIComponent(userQuery)}`),
        apiRequest<{ reports: ReportItem[] }>('/api/admin/reports'),
        apiRequest<{ posts: PostItem[] }>(`/api/admin/posts?q=${encodeURIComponent(postQuery)}`),
      ]);
      setStats(statsRes.stats);
      setSettings(statsRes.settings);
      setUsers(usersRes.users);
      setReports(reportsRes.reports);
      setPosts(postsRes.posts);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Admin load failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [currentUser.id, currentUser.role, currentUser.email]);

  useEffect(() => {
    if (!isAuthorized) return;
    apiRequest<{ users: AdminUserRow[] }>(`/api/admin/users?q=${encodeURIComponent(userQuery)}`)
      .then((res) => setUsers(res.users))
      .catch(() => {});
  }, [userQuery, isAuthorized]);

  useEffect(() => {
    if (!isAuthorized) return;
    apiRequest<{ posts: PostItem[] }>(`/api/admin/posts?q=${encodeURIComponent(postQuery)}`)
      .then((res) => setPosts(res.posts))
      .catch(() => {});
  }, [postQuery, isAuthorized]);

  const setUserStatus = async (
    userId: string,
    status: 'active' | 'suspended' | 'banned',
    days?: number,
  ) => {
    try {
      const res = await apiRequest<{ user: UserPublic }>(`/api/admin/users/${userId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status, days }),
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId
            ? {
                ...u,
                status: res.user.status,
                suspendedUntil: res.user.suspendedUntil ?? null,
                suspensionDays: res.user.suspensionDays ?? null,
              }
            : u,
        ),
      );
      if (status === 'suspended' && days) {
        onToast(`Account suspended for ${days} ${days === 1 ? 'day' : 'days'}.`);
      } else {
        onToast(`Account status updated to ${status}.`);
      }
      loadAdminData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleConfirmSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendTarget) return;
    const cleanDays = Math.round(Number(suspendDays));
    if (!Number.isFinite(cleanDays) || cleanDays < 1 || cleanDays > 365) {
      onToast('Enter suspension duration between 1 and 365 days.');
      return;
    }
    setSuspending(true);
    await setUserStatus(suspendTarget.id, 'suspended', cleanDays);
    setSuspending(false);
    setSuspendTarget(null);
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteUserTarget) return;
    setDeletingUser(true);
    try {
      await apiRequest(`/api/admin/users/${deleteUserTarget.id}`, { method: 'DELETE' });
      setUsers((prev) => prev.filter((u) => u.id !== deleteUserTarget.id));
      setPosts((prev) => prev.filter((p) => p.authorId !== deleteUserTarget.id));
      onToast(`Permanently removed ${deleteUserTarget.username}.`);
      setDeleteUserTarget(null);
      loadAdminData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not permanently remove account.');
    } finally {
      setDeletingUser(false);
    }
  };

  const setUserRole = async (userId: string, role: 'user' | 'moderator' | 'admin') => {
    try {
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role } : u)));
      onToast(`Role updated to ${role}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Role update failed.');
    }
  };

  const toggleVerify = async (userId: string, nextVal: boolean) => {
    try {
      await apiRequest(`/api/admin/users/${userId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ isVerified: nextVal }),
      });
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, isVerified: nextVal } : u)));
      if (userId === currentUser.id) {
        onUpdateSelf({ ...currentUser, isVerified: nextVal });
      }
      onToast(nextVal ? 'Verification granted.' : 'Verification removed.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed.');
    }
  };

  const resolveReport = async (id: string, action: 'dismissed' | 'action_taken') => {
    try {
      const res = await apiRequest<{ report: ReportItem }>(`/api/admin/reports/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setReports((prev) => prev.map((r) => (r.id === id ? { ...r, ...res.report } : r)));
      onToast(action === 'action_taken' ? 'Moderation action applied.' : 'Report dismissed.');
      loadAdminData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not resolve report.');
    }
  };

  const deletePost = async (postId: string) => {
    try {
      await apiRequest(`/api/admin/posts/${postId}`, { method: 'DELETE' });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      onToast('Post permanently removed.');
      loadAdminData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to delete post.');
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      const res = await apiRequest<{ settings: PlatformSettings }>('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      onToast('Platform settings saved.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save settings.');
    }
  };

  if (loading) {
    return (
      <div className="glass-card rounded-3xl p-12 flex justify-center">
        <Loader2 size={24} className="animate-spin text-[#556B00] dark:text-[#D6F51B]" />
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="glass-card rounded-3xl p-6 sm:p-8 max-w-lg mx-auto space-y-3">
        <div className="flex items-center gap-2.5">
          <ShieldAlert size={22} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />
          <h1 className="font-editorial text-2xl text-zinc-950 dark:text-white">Super Admin Access Restricted</h1>
        </div>
        <p className="text-sm text-zinc-500 dark:text-[#A1A1AA] leading-relaxed">
          This dashboard is exclusively restricted to the platform owner account.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="glass-card rounded-3xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Shield size={20} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />
          <div>
            <h1 className="font-editorial text-3xl text-zinc-950 dark:text-white leading-none">Super Admin Dashboard</h1>
            <p className="text-xs text-zinc-500 dark:text-[#A1A1AA] mt-1 flex items-center gap-1">
              <span>Owner: {currentUser.username}</span>
              {currentUser.isVerified && <VerifiedBadge size={12} />}
              <span>· {currentUser.fullName}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['overview', 'Overview'],
              ['users', 'Users'],
              ['reports', `Reports (${reports.filter((r) => r.status === 'open').length})`],
              ['posts', `Content (${posts.length})`],
              ['settings', 'Settings'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                tab === id
                  ? 'bg-[#D6F51B] text-[#171A08] border border-black/10 dark:border-transparent'
                  : 'bg-zinc-100 dark:bg-[#121216] border border-black/[0.08] dark:border-white/[0.08] text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { label: 'Total Users', value: stats.totalUsers },
            { label: 'Active (24h)', value: stats.activeUsers24h },
            { label: 'Posts & Shorts', value: stats.totalPosts + stats.totalShorts },
            { label: 'Total Engagement', value: stats.totalLikes + stats.totalComments },
            { label: 'Open Reports', value: stats.openReports },
          ].map((kpi) => (
            <div key={kpi.label} className="glass-card rounded-2xl p-4">
              <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">{kpi.label}</p>
              <p className="font-mono-nums text-2xl font-bold text-zinc-950 dark:text-white mt-1">
                {formatCompactCount(kpi.value)}
              </p>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div className="glass-card rounded-3xl p-5 space-y-4">
          <div className="relative">
            <Search size={16} strokeWidth={1.85} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#556B00] dark:text-[#D6F51B]" />
            <input
              type="search"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              placeholder="Search users by username, name, or user ID…"
              className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] pl-10 pr-4 py-2 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-500 dark:text-[#A1A1AA] border-b border-black/[0.08] dark:border-white/[0.08]">
                <tr>
                  <th className="py-2.5 pr-4 font-semibold">Account</th>
                  <th className="py-2.5 pr-4 font-semibold">Role</th>
                  <th className="py-2.5 pr-4 font-semibold">Status</th>
                  <th className="py-2.5 pr-4 font-semibold text-right">Followers</th>
                  <th className="py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors">
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2.5">
                        <Avatar src={u.avatarUrl} name={u.fullName} size="xs" />
                        <div>
                          <div className="flex items-center gap-1 font-semibold text-zinc-950 dark:text-white">
                            <span>{u.username}</span>
                            {u.isVerified && <VerifiedBadge size={12} />}
                          </div>
                          <span className="text-[11px] text-zinc-500 dark:text-[#71717A]">{u.fullName}</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-zinc-600 dark:text-[#A1A1AA] capitalize">{u.role}</td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-col">
                        <span
                          className={`font-medium capitalize ${
                            u.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : u.status === 'suspended'
                              ? 'text-amber-600 dark:text-amber-300'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {u.status}
                        </span>
                        {u.status === 'suspended' && u.suspendedUntil && (
                          <span className="text-[10px] text-amber-600/90 dark:text-amber-200/80 font-mono-nums">
                            {formatRemainingSuspension(u.suspendedUntil)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono-nums text-zinc-950 dark:text-white">{u.followersCount}</td>
                    <td className="py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleVerify(u.id, !u.isVerified)}
                          className="px-2 py-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 text-[11px] text-[#556B00] dark:text-[#D6F51B]"
                        >
                          <BadgeCheck size={12} strokeWidth={1.85} className="inline mr-1" />
                          {u.isVerified ? 'Unverify' : 'Verify'}
                        </button>
                        {u.id !== currentUser.id && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setUserRole(u.id, u.role === 'moderator' ? 'user' : 'moderator')
                              }
                              className="px-2 py-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 text-[11px] text-zinc-950 dark:text-white"
                            >
                              <Users size={12} strokeWidth={1.85} className="inline mr-1" />
                              {u.role === 'moderator' ? 'Remove Mod' : 'Make Mod'}
                            </button>
                            {u.status !== 'active' ? (
                              <button
                                type="button"
                                onClick={() => setUserStatus(u.id, 'active')}
                                className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-[11px] text-emerald-700 dark:text-emerald-300"
                              >
                                Restore
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setSuspendDays(7);
                                  setSuspendTarget(u);
                                }}
                                className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-[11px] text-amber-700 dark:text-amber-300"
                              >
                                <Clock size={12} strokeWidth={1.85} className="inline mr-1" />
                                Suspend
                              </button>
                            )}
                            {u.status !== 'banned' && (
                              <button
                                type="button"
                                onClick={() => setUserStatus(u.id, 'banned')}
                                className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-[11px] text-rose-700 dark:text-rose-300"
                              >
                                Ban
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteUserTarget(u)}
                              className="px-2 py-1 rounded-lg bg-rose-600/15 dark:bg-rose-600/25 border border-rose-500/35 hover:bg-rose-600/30 dark:hover:bg-rose-600/40 text-[11px] text-rose-700 dark:text-rose-200"
                            >
                              <UserMinus size={12} strokeWidth={1.85} className="inline mr-1" />
                              Remove ID
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="glass-card rounded-3xl p-5 space-y-3">
          <h2 className="font-editorial text-xl text-zinc-950 dark:text-white flex items-center gap-2">
            <Flag size={15} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" /> Safety &amp; Content Reports
          </h2>
          {reports.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-[#71717A] py-4">No reports filed.</p>
          ) : (
            <div className="space-y-2.5">
              {reports.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.08] dark:border-white/[0.08]"
                >
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-zinc-950 dark:text-white">
                      {r.targetType.toUpperCase()} · {r.targetPreview || r.targetId}
                    </p>
                    <p className="text-zinc-600 dark:text-[#A1A1AA]">Reason: {r.reason}</p>
                    <p className="text-[11px] text-zinc-500 dark:text-[#71717A]">
                      Reported by {r.reporter?.username || 'user'} · Status: {r.status}
                    </p>
                  </div>
                  {r.status === 'open' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => resolveReport(r.id, 'dismissed')}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 text-xs text-zinc-950 dark:text-white"
                      >
                        <X size={13} strokeWidth={1.85} /> Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => resolveReport(r.id, 'action_taken')}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"
                      >
                        <Check size={13} strokeWidth={1.85} /> Remove / Suspend
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'posts' && (
        <div className="glass-card rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-editorial text-xl text-zinc-950 dark:text-white">All Platform Posts &amp; Reels</h2>
            <span className="text-xs font-mono-nums text-zinc-500 dark:text-[#A1A1AA]">
              {posts.length} {posts.length === 1 ? 'post' : 'posts'}
            </span>
          </div>

          <div className="relative">
            <Search size={16} strokeWidth={1.85} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#556B00] dark:text-[#D6F51B]" />
            <input
              type="search"
              value={postQuery}
              onChange={(e) => setPostQuery(e.target.value)}
              placeholder="Search any post by username, name, caption, or #tag…"
              className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] pl-10 pr-4 py-2 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
            />
          </div>

          {posts.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-[#71717A] py-4">No posts matched.</p>
          ) : (
            <div className="space-y-2.5">
              {posts.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.08] dark:border-white/[0.08]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {p.mediaUrl && p.mediaType === 'image' ? (
                      <img
                        src={p.mediaUrl}
                        alt=""
                        className="w-11 h-11 rounded-xl object-cover shrink-0 border border-black/[0.08] dark:border-white/[0.08]"
                      />
                    ) : (
                      <Avatar src={p.author.avatarUrl} name={p.author.fullName} size="sm" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-950 dark:text-white truncate">
                        {p.author.username}{' '}
                        <span className="font-normal text-zinc-500 dark:text-[#71717A]">· {p.author.fullName} · {p.kind}</span>
                      </p>
                      <p className="text-xs text-zinc-600 dark:text-[#A1A1AA] truncate mt-0.5">
                        {p.caption || 'Media post'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove post ${p.id}`}
                    onClick={() => deletePost(p.id)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-xs text-rose-700 dark:text-rose-300 shrink-0"
                  >
                    <Trash2 size={13} strokeWidth={1.85} /> Remove Post
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'settings' && settings && (
        <form onSubmit={saveSettings} className="glass-card rounded-3xl p-6 space-y-4">
          <h2 className="font-editorial text-xl text-zinc-950 dark:text-white flex items-center gap-2">
            <Settings size={15} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" /> Platform Configuration
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-zinc-500 dark:text-[#A1A1AA] mb-1">Max Short Video Duration (seconds)</label>
              <input
                type="number"
                min={10}
                max={180}
                value={settings.maxShortVideoSeconds}
                onChange={(e) =>
                  setSettings({ ...settings, maxShortVideoSeconds: Number(e.target.value) })
                }
                className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
              />
            </div>
            <div>
              <label className="block text-zinc-500 dark:text-[#A1A1AA] mb-1">Auto-Verify Min Followers</label>
              <input
                type="number"
                min={0}
                value={settings.autoVerifyMinFollowers}
                onChange={(e) =>
                  setSettings({ ...settings, autoVerifyMinFollowers: Number(e.target.value) })
                }
                className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
              />
            </div>
            <div>
              <label className="block text-zinc-500 dark:text-[#A1A1AA] mb-1">Auto-Verify Min Posts</label>
              <input
                type="number"
                min={0}
                value={settings.autoVerifyMinPosts}
                onChange={(e) =>
                  setSettings({ ...settings, autoVerifyMinPosts: Number(e.target.value) })
                }
                className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
              />
            </div>
            <div>
              <label className="block text-zinc-500 dark:text-[#A1A1AA] mb-1">Auto-Verify Min Engagement</label>
              <input
                type="number"
                min={0}
                value={settings.autoVerifyMinEngagement}
                onChange={(e) =>
                  setSettings({ ...settings, autoVerifyMinEngagement: Number(e.target.value) })
                }
                className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between p-3 rounded-2xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.08] dark:border-white/[0.08] text-xs">
            <span className="text-zinc-950 dark:text-white">Allow new user registrations</span>
            <button
              type="button"
              onClick={() =>
                setSettings({ ...settings, registrationOpen: !settings.registrationOpen })
              }
              className={`px-3 py-1 rounded-lg font-semibold ${
                settings.registrationOpen
                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
              }`}
            >
              {settings.registrationOpen ? 'Open' : 'Paused'}
            </button>
          </div>

          <div>
            <label className="block text-xs text-zinc-500 dark:text-[#A1A1AA] mb-1">Platform Banner Message (optional)</label>
            <input
              type="text"
              value={settings.maintenanceBanner}
              onChange={(e) => setSettings({ ...settings, maintenanceBanner: e.target.value })}
              placeholder="Leave empty to hide"
              className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
            />
          </div>

          <MagneticButton
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors"
          >
            Save Platform Settings
          </MagneticButton>
        </form>
      )}

      {/* Timed Suspension Modal */}
      <AnimatePresence>
        {suspendTarget && (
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
              className="w-full max-w-sm rounded-3xl glass-elevated p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white">Suspend Account</h2>
                <button
                  type="button"
                  aria-label="Close suspend dialog"
                  onClick={() => setSuspendTarget(null)}
                  className="text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white"
                >
                  <X size={18} strokeWidth={1.85} />
                </button>
              </div>
              <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
                Suspend <strong className="text-zinc-950 dark:text-white">{suspendTarget.username}</strong> ({suspendTarget.fullName}). How many days should this suspension last?
              </p>

              <form onSubmit={handleConfirmSuspend} className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {SUSPEND_DAY_PRESETS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSuspendDays(d)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                        suspendDays === d
                          ? 'bg-[#D6F51B] border-[#8FA600] dark:border-[#D6F51B] text-[#171A08]'
                          : 'bg-zinc-100 dark:bg-[#121216] border-black/[0.08] dark:border-white/[0.08] text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      {d} {d === 1 ? 'day' : 'days'}
                    </button>
                  ))}
                </div>

                <div>
                  <label htmlFor="suspend-days-input" className="block text-xs text-zinc-500 dark:text-[#A1A1AA] mb-1">
                    Suspension Duration (days)
                  </label>
                  <input
                    id="suspend-days-input"
                    type="number"
                    min={1}
                    max={365}
                    value={suspendDays}
                    onChange={(e) => setSuspendDays(Number(e.target.value))}
                    className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm font-mono-nums text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSuspendTarget(null)}
                    className="px-4 py-2 rounded-xl text-xs text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white"
                  >
                    Cancel
                  </button>
                  <MagneticButton
                    type="submit"
                    disabled={suspending}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-black transition-colors"
                  >
                    {suspending ? 'Suspending…' : `Suspend for ${suspendDays}d`}
                  </MagneticButton>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Permanent Account Removal Confirmation Modal */}
      <AnimatePresence>
        {deleteUserTarget && (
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
              className="w-full max-w-sm rounded-3xl glass-elevated p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white">Permanently Remove ID</h2>
                <button
                  type="button"
                  aria-label="Close remove user dialog"
                  onClick={() => setDeleteUserTarget(null)}
                  className="text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white"
                >
                  <X size={18} strokeWidth={1.85} />
                </button>
              </div>
              <p className="text-xs text-zinc-500 dark:text-[#A1A1AA] leading-relaxed">
                This will permanently delete <strong className="text-zinc-950 dark:text-white">{deleteUserTarget.username}</strong> ({deleteUserTarget.fullName}) along with all of their posts, stories, highlights, comments, followers, and chats. This action cannot be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteUserTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white"
                >
                  Cancel
                </button>
                <MagneticButton
                  type="button"
                  disabled={deletingUser}
                  onClick={handleConfirmDeleteUser}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors"
                >
                  {deletingUser ? 'Removing…' : 'Permanently Delete'}
                </MagneticButton>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
