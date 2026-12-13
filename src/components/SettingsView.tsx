import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  LogOut,
  MailCheck,
  Moon,
  Settings,
  Shield,
  Sun,
  UserX,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { isSoundEnabled, playUiSound, setSoundEnabled } from '../lib/sound';
import { isSuperAdminUser } from '../shared/domain';
import type { UserPublic, UserSelf } from '../shared/types';
import { Avatar, VerifiedBadge } from './Logo';
import { MagneticButton } from './MotionPrimitives';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  currentUser: UserSelf;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onUpdateSelf: (user: UserSelf) => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
  onToast: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  theme = 'dark',
  onToggleTheme,
  onUpdateSelf,
  onOpenAdmin,
  onLogout,
  onToast,
}) => {
  const [blockedUsers, setBlockedUsers] = useState<UserPublic[]>([]);
  const [verifyCode, setVerifyCode] = useState('');
  const [previewVerifyCode, setPreviewVerifyCode] = useState<string | null>(null);
  const [firebaseConfigured, setFirebaseConfigured] = useState(false);
  const [soundsOn, setSoundsOn] = useState<boolean>(() => isSoundEnabled());

  useEffect(() => {
    apiRequest<{ users: UserPublic[] }>('/api/users/me/blocked')
      .then((res) => setBlockedUsers(res.users))
      .catch(() => {});
    apiRequest<{ configured: boolean }>('/api/auth/google-status')
      .then((res) => setFirebaseConfigured(res.configured))
      .catch(() => {});
  }, []);

  const toggleSounds = () => {
    const next = !soundsOn;
    setSoundsOn(next);
    setSoundEnabled(next);
    if (next) {
      playUiSound('pop');
    }
    onToast(next ? 'Subtle UI interaction sounds enabled.' : 'UI interaction sounds muted.');
  };

  const requestEmailCode = async () => {
    try {
      const res = await apiRequest<{ verificationCode?: string; alreadyVerified?: boolean }>(
        '/api/auth/send-verification',
        { method: 'POST' },
      );
      if (res.verificationCode) {
        setPreviewVerifyCode(res.verificationCode);
        setVerifyCode(res.verificationCode);
      }
      playUiSound('pop');
      onToast('Verification code generated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to send verification.');
    }
  };

  const confirmEmailCode = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ user: UserSelf }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code: verifyCode.trim() }),
      });
      onUpdateSelf(res.user);
      setPreviewVerifyCode(null);
      playUiSound('pop');
      onToast('Email verified.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const unblockUser = async (userId: string) => {
    try {
      await apiRequest(`/api/users/${userId}/block`, { method: 'POST' });
      setBlockedUsers((prev) => prev.filter((u) => u.id !== userId));
      onToast('User unblocked.');
    } catch {
      onToast('Could not unblock user.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="glass-card rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Settings size={19} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />
          <h1 className="font-editorial text-3xl text-zinc-950 dark:text-white leading-none">Account &amp; Settings</h1>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="rounded-2xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.08] dark:border-white/[0.08] p-4">
            <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">Signed in as</p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <p className="font-semibold text-zinc-950 dark:text-white">{currentUser.username}</p>
              {currentUser.isVerified && <VerifiedBadge size={14} />}
            </div>
            <p className="text-xs text-[#556B00] dark:text-[#D6F51B] mt-0.5">{currentUser.fullName}</p>
          </div>
          <div className="rounded-2xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.08] dark:border-white/[0.08] p-4">
            <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">Name &amp; Verification</p>
            <p className="font-medium text-zinc-950 dark:text-white mt-0.5 truncate">{currentUser.fullName}</p>
            <div className="mt-1 flex items-center gap-1.5 text-xs">
              {currentUser.emailVerified ? (
                <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 size={13} strokeWidth={1.85} /> Account email verified
                </span>
              ) : (
                <span className="text-amber-600 dark:text-amber-300">Email pending verification</span>
              )}
            </div>
          </div>
        </div>

        {!currentUser.emailVerified && (
          <div className="rounded-2xl bg-zinc-100 dark:bg-[#121216] border border-[#8FA600]/45 dark:border-[#D6F51B]/35 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-950 dark:text-white">
                <MailCheck size={15} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />
                Verify your email address (required for automatic verification badge)
              </div>
              <button
                type="button"
                onClick={requestEmailCode}
                className="px-3 py-1.5 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors"
              >
                Send Verification Code
              </button>
            </div>
            {previewVerifyCode && (
              <p className="text-xs text-[#556B00] dark:text-[#D6F51B] font-mono-nums">
                Preview verification code: {previewVerifyCode}
              </p>
            )}
            <form onSubmit={confirmEmailCode} className="flex items-center gap-2">
              <input
                type="text"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                placeholder="Enter verification code"
                className="flex-1 rounded-xl bg-white dark:bg-[#191920] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-xs text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.09] dark:border-white/[0.09] hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 text-xs font-semibold text-zinc-950 dark:text-white transition-colors"
              >
                Verify
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Appearance Theme Toggle */}
      {onToggleTheme && (
        <div className="glass-card rounded-3xl p-6 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white flex items-center gap-2 leading-none">
                {theme === 'dark' ? (
                  <Moon size={17} strokeWidth={1.85} className="text-[#D6F51B]" />
                ) : (
                  <Sun size={17} strokeWidth={1.85} className="text-amber-500" />
                )}
                Appearance
              </h2>
              <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
                Switch between clean Light mode and near-black Dark mode.
              </p>
            </div>
            <MagneticButton
              type="button"
              role="switch"
              aria-checked={theme === 'dark'}
              aria-label="Toggle Light and Dark theme"
              onClick={() => {
                playUiSound('tap');
                onToggleTheme();
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-black/[0.1] dark:border-white/[0.12] bg-zinc-100 dark:bg-white/[0.06] text-zinc-950 dark:text-white transition-colors shrink-0"
            >
              {theme === 'dark' ? 'Dark' : 'Light'}
            </MagneticButton>
          </div>
        </div>
      )}

      {/* Interaction Sounds & Tactile Feedback */}
      <div className="glass-card rounded-3xl p-6 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white flex items-center gap-2 leading-none">
              {soundsOn ? (
                <Volume2 size={17} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />
              ) : (
                <VolumeX size={17} strokeWidth={1.85} className="text-zinc-400 dark:text-[#71717A]" />
              )}
              Interaction Sounds
            </h2>
            <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
              Subtle acoustic micro-feedback when liking, bookmarking, or sending messages.
            </p>
          </div>
          <MagneticButton
            type="button"
            role="switch"
            aria-checked={soundsOn}
            aria-label="Toggle UI interaction sounds"
            onClick={toggleSounds}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors shrink-0 ${
              soundsOn
                ? 'bg-[#D6F51B]/25 dark:bg-[#D6F51B]/18 border-[#8FA600]/60 dark:border-[#D6F51B]/50 text-[#425200] dark:text-[#D6F51B]'
                : 'bg-black/[0.04] dark:bg-white/[0.04] border-black/[0.09] dark:border-white/[0.09] text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            {soundsOn ? 'Enabled' : 'Muted'}
          </MagneticButton>
        </div>
      </div>

      {/* PWA & Backend Status */}
      <div className="glass-card rounded-3xl p-6 space-y-4">
        <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white flex items-center gap-2 leading-none">
          <Database size={17} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" /> Platform &amp; Installable App
        </h2>
        <div className="rounded-2xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.08] dark:border-white/[0.08] p-4 text-xs text-zinc-600 dark:text-[#A1A1AA] space-y-1.5">
          <p>
            <strong className="text-zinc-950 dark:text-white">Storage &amp; Auth Backend:</strong>{' '}
            {firebaseConfigured
              ? 'Firebase Authentication & Google Sign-In Active'
              : 'DAB UP Persistent Server Storage Active'}
          </p>
          <p className="text-zinc-600 dark:text-[#A1A1AA] leading-relaxed">
            {firebaseConfigured
              ? 'Google account sign-in is active alongside persistent media and feed storage on the DAB UP server.'
              : 'Accounts, posts, stories, messaging, and moderation run on the persistent DAB UP server.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <PWAInstallButton />
          {isSuperAdminUser(currentUser) && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 text-xs font-semibold text-zinc-950 dark:text-white transition-colors"
            >
              <Shield size={14} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />
              Open Admin Dashboard
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-500/12 dark:bg-rose-500/15 border border-rose-500/25 hover:bg-rose-500/20 dark:hover:bg-rose-500/25 text-xs font-semibold text-rose-700 dark:text-rose-200 transition-colors"
          >
            <LogOut size={14} strokeWidth={1.85} /> Sign Out
          </button>
        </div>
      </div>

      {/* Blocked Users */}
      <div className="glass-card rounded-3xl p-6 space-y-3">
        <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white flex items-center gap-2 leading-none">
          <UserX size={17} strokeWidth={1.85} className="text-zinc-500 dark:text-[#A1A1AA]" /> Blocked Accounts
        </h2>
        {blockedUsers.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-[#71717A]">You have not blocked any accounts.</p>
        ) : (
          <div className="space-y-2">
            {blockedUsers.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between p-3 rounded-2xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.08] dark:border-white/[0.08]"
              >
                <div className="flex items-center gap-2.5">
                  <Avatar src={u.avatarUrl} name={u.fullName} size="sm" />
                  <div>
                    <div className="flex items-center gap-1">
                      <p className="text-xs font-semibold text-zinc-950 dark:text-white">{u.username}</p>
                      {u.isVerified && <VerifiedBadge size={12} />}
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">{u.fullName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => unblockUser(u.id)}
                  className="px-3 py-1.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.09] dark:border-white/[0.09] hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 text-xs font-medium text-zinc-950 dark:text-white transition-colors"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
