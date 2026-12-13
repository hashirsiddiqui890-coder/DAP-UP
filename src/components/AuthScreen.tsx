import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiRequest, setAuthToken, uploadMediaFile } from '../lib/api';
import {
  initGoogleAuthListener,
  isGoogleAuthAvailable,
  signInWithGoogleAccountPicker,
} from '../lib/firebaseAuth';
import { playUiSound } from '../lib/sound';
import { validateAgeFromDob, validateEmail, validatePassword, validateUsername } from '../shared/domain';
import type { UserSelf } from '../shared/types';
import { DabUpLogo } from './Logo';
import { EASE_SMOOTH, MagneticButton } from './MotionPrimitives';

interface AuthScreenProps {
  onAuthenticated: (user: UserSelf, token: string, verificationCode?: string) => void;
}

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [dob, setDob] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available?: boolean;
    error?: string;
  }>({ checking: false });

  // Reset fields
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [previewResetCode, setPreviewResetCode] = useState<string | null>(null);

  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(isGoogleAuthAvailable());

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    const unsub = initGoogleAuthListener();
    apiRequest<{ configured: boolean }>('/api/auth/google-status')
      .then((res) => setGoogleConfigured(res.configured || isGoogleAuthAvailable()))
      .catch(() => {});
    return unsub;
  }, []);

  useEffect(() => {
    if (mode !== 'register') return;
    const raw = username.trim();
    if (!raw) {
      setUsernameStatus({ checking: false });
      return;
    }
    const localCheck = validateUsername(raw);
    if (!localCheck.valid) {
      setUsernameStatus({ checking: false, available: false, error: localCheck.error });
      return;
    }
    let cancelled = false;
    setUsernameStatus({ checking: true });
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<{ available: boolean; error?: string }>(
          `/api/auth/check-username?username=${encodeURIComponent(raw)}`,
        );
        if (!cancelled) {
          setUsernameStatus({ checking: false, available: res.available, error: res.error });
        }
      } catch {
        if (!cancelled) {
          setUsernameStatus({ checking: false });
        }
      }
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, mode]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const reader = new FileReader();
      reader.onload = () => setAvatarUrl(String(reader.result));
      reader.readAsDataURL(file);
    } catch {
      setError('Could not read profile image.');
    }
  };

  const handleGoogleSignIn = async () => {
    playUiSound('pop');
    setError(null);
    setInfo(null);
    if (!googleConfigured && !isGoogleAuthAvailable()) {
      setError('Google Sign-In is not connected in this environment.');
      return;
    }
    setGoogleBusy(true);
    try {
      const { accessToken, idToken } = await signInWithGoogleAccountPicker();
      const headers: Record<string, string> = {};
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const res = await apiRequest<{ token: string; user: UserSelf }>('/api/auth/google', {
        method: 'POST',
        headers,
        body: JSON.stringify({ accessToken, idToken }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err: unknown) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Google sign-in popup was closed before selecting an account.');
      } else if (code === 'auth/popup-blocked') {
        setError('Please allow popups in your browser to choose your Google account.');
      } else if (code === 'auth/unauthorized-domain') {
        setError('This preview domain is not authorized for Google Sign-In yet. Use username or email sign-in below.');
      } else if (code === 'auth/operation-not-allowed') {
        setError('Google Sign-In is not enabled on this project yet.');
      } else if (code === 'auth/network-request-failed') {
        setError('Network error while connecting to Google Sign-In.');
      } else {
        setError(err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.');
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!identifier.trim() || !password) {
      setError('Enter your username or email and password.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: UserSelf }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      playUiSound('pop');
      setAuthToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    const uCheck = validateUsername(username);
    if (!uCheck.valid) {
      setError(uCheck.error || 'Invalid username.');
      return;
    }
    if (usernameStatus.available === false) {
      setError(usernameStatus.error || 'That username is unavailable.');
      return;
    }
    if (!validateEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    const pCheck = validatePassword(password);
    if (!pCheck.valid) {
      setError(pCheck.error || 'Password is too weak.');
      return;
    }
    const dobCheck = validateAgeFromDob(dob, 13);
    if (!dobCheck.valid) {
      setError(dobCheck.error || 'Invalid date of birth.');
      return;
    }

    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: UserSelf; verificationCode?: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            fullName: fullName.trim(),
            username: uCheck.normalized,
            email: email.trim().toLowerCase(),
            password,
            dob,
            avatarUrl: '',
          }),
        },
      );
      setAuthToken(res.token);
      let finalUser = res.user;
      if (avatarUrl.startsWith('data:')) {
        try {
          const blob = await (await fetch(avatarUrl)).blob();
          const file = new File([blob], 'avatar.jpg', { type: blob.type || 'image/jpeg' });
          const uploaded = await uploadMediaFile(file);
          const updated = await apiRequest<{ user: UserSelf }>('/api/users/me', {
            method: 'PATCH',
            body: JSON.stringify({ avatarUrl: uploaded.url }),
          });
          finalUser = updated.user;
        } catch {
          // Non-fatal avatar upload failure
        }
      }
      playUiSound('pop');
      onAuthenticated(finalUser, res.token, res.verificationCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!identifier.trim()) {
      setError('Enter your username or email.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string; previewResetCode?: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ identifier: identifier.trim() }),
        },
      );
      setInfo(res.message);
      if (res.previewResetCode) {
        setPreviewResetCode(res.previewResetCode);
        setResetCode(res.previewResetCode);
      }
      setMode('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initiate reset.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const pCheck = validatePassword(newPassword);
    if (!pCheck.valid) {
      setError(pCheck.error || 'Invalid password.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ code: resetCode.trim(), newPassword }),
      });
      setInfo(res.message);
      setPreviewResetCode(null);
      setPassword('');
      setMode('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen dabup-canvas-bg text-zinc-950 dark:text-white flex flex-col lg:flex-row">
      {/* Left Brand Showcase */}
      <div className="lg:w-1/2 relative overflow-hidden border-b lg:border-b-0 lg:border-r border-black/[0.08] dark:border-white/[0.07] p-8 lg:p-16 flex flex-col justify-between bg-white/80 dark:bg-[#121217]/75">
        <div
          className="pointer-events-none absolute -top-44 -left-40 w-[520px] h-[520px] rounded-full bg-[#D6F51B]/20 dark:bg-[#D6F51B]/12 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute bottom-10 right-10 w-[300px] h-[300px] rounded-full bg-[#D6F51B]/15 dark:bg-[#D6F51B]/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10">
          <DabUpLogo variant="full" showTagline />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: EASE_SMOOTH }}
          className="relative z-10 my-10 lg:my-0 max-w-lg"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#556B00] dark:text-[#D6F51B] mb-3">
            Creator Social Network
          </p>
          <h1 className="font-editorial text-5xl sm:text-6xl text-zinc-950 dark:text-white leading-[1.02] text-balance">
            Your World, <span className="italic text-[#556B00] dark:text-[#D6F51B]">Your Feed.</span>
          </h1>
          <p className="mt-5 text-[15px] text-zinc-600 dark:text-[#A1A1AA] leading-relaxed max-w-md">
            Share visual stories, vertical short reels, and real-time conversations inside a clean social space crafted for signal over noise.
          </p>

          <div className="mt-9 grid grid-cols-3 gap-6 border-t border-black/[0.08] dark:border-white/[0.08] pt-6">
            <div>
              <p className="font-editorial text-xl text-zinc-950 dark:text-white">24h Stories</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-[#A1A1AA]">Permanent highlights &amp; viewers</p>
            </div>
            <div>
              <p className="font-editorial text-xl text-zinc-950 dark:text-white">Short Reels</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-[#A1A1AA]">Full-screen vertical cinema</p>
            </div>
            <div>
              <p className="font-editorial text-xl text-zinc-950 dark:text-white">Direct Chat</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-[#A1A1AA]">1:1 &amp; group rooms with receipts</p>
            </div>
          </div>
        </motion.div>

        <div className="relative z-10 hidden lg:flex items-center gap-3 text-xs text-zinc-500 dark:text-[#71717A]">
          <span>DAB UP Platform</span>
          <span aria-hidden="true">·</span>
          <span>Installable PWA</span>
          <span aria-hidden="true">·</span>
          <span>Verified Creator Ecosystem</span>
        </div>
      </div>

      {/* Right Floating Glass Authentication Card */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, ease: EASE_SMOOTH }}
          className="w-full max-w-md glass-elevated rounded-3xl p-6 sm:p-8"
        >
          <div className="mb-6">
            <h2 className="font-editorial text-3xl text-zinc-950 dark:text-white leading-tight">
              {mode === 'login' && 'Sign in to DAB UP'}
              {mode === 'register' && 'Create your account'}
              {mode === 'forgot' && 'Reset your password'}
              {mode === 'reset' && 'Enter reset code'}
            </h2>
            <p className="mt-1.5 text-xs text-zinc-500 dark:text-[#A1A1AA]">
              {mode === 'login' && 'Choose your Google account or sign in with your credentials.'}
              {mode === 'register' && 'Pick a unique handle and join the feed.'}
              {mode === 'forgot' && 'Enter your username or email to generate a code.'}
              {mode === 'reset' && 'Set a new password with at least 8 characters.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200"
            >
              <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-500 dark:text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="mb-4 flex items-start gap-2.5 rounded-2xl bg-[#D6F51B]/20 dark:bg-[#D6F51B]/12 border border-[#8FA600]/45 dark:border-[#D6F51B]/35 px-3.5 py-2.5 text-xs text-zinc-900 dark:text-[#EEF9A8]">
              <ShieldCheck size={16} className="shrink-0 mt-0.5 text-[#556B00] dark:text-[#D6F51B]" />
              <div className="space-y-1">
                <p>{info}</p>
                {previewResetCode && (
                  <p className="font-mono-nums text-[#556B00] dark:text-[#D6F51B] font-semibold">
                    Reset code: {previewResetCode}
                  </p>
                )}
              </div>
            </div>
          )}

          <AnimatePresence mode="wait">
            {mode === 'login' && (
              <motion.div
                key="login"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_SMOOTH }}
                className="space-y-4"
              >
                <MagneticButton
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={googleBusy || busy}
                  className="w-full h-11 flex items-center justify-center gap-3 rounded-2xl bg-white hover:bg-zinc-100 border border-black/[0.1] dark:border-transparent disabled:opacity-60 text-[#111113] text-sm font-semibold transition-colors shadow-sm"
                >
                  {googleBusy ? (
                    <Loader2 size={18} className="animate-spin text-[#111113]" />
                  ) : (
                    <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                    </svg>
                  )}
                  <span>{googleBusy ? 'Connecting Google Account…' : 'Sign in with Google'}</span>
                </MagneticButton>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-black/[0.08] dark:border-white/[0.08]" />
                  <span className="px-3 text-xs text-zinc-500 dark:text-[#71717A]">or sign in with username</span>
                  <div className="flex-grow border-t border-black/[0.08] dark:border-white/[0.08]" />
                </div>

                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label htmlFor="login-identifier" className="block text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] mb-1.5">
                      Username or Email
                    </label>
                    <input
                      id="login-identifier"
                      type="text"
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="username or you@example.com"
                      className="w-full rounded-2xl bg-zinc-100 dark:bg-[#121216]/90 border border-black/[0.08] dark:border-white/[0.08] px-3.5 py-2.5 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B] transition-colors"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="login-password" className="block text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setInfo(null);
                          setMode('forgot');
                        }}
                        className="text-xs font-medium text-[#556B00] dark:text-[#D6F51B] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full rounded-2xl bg-zinc-100 dark:bg-[#121216]/90 border border-black/[0.08] dark:border-white/[0.08] px-3.5 py-2.5 pr-10 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B] transition-colors"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white p-1"
                      >
                        {showPassword ? <EyeOff size={16} strokeWidth={1.85} /> : <Eye size={16} strokeWidth={1.85} />}
                      </button>
                    </div>
                  </div>

                  <MagneticButton
                    type="submit"
                    disabled={busy || googleBusy}
                    className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#D6F51B] hover:bg-[#c5e316] disabled:opacity-50 px-4 py-2.5 text-sm font-semibold text-[#171A08] border border-black/10 dark:border-transparent transition-all shadow-[0_10px_28px_-10px_rgba(214,245,27,0.55)]"
                  >
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} strokeWidth={2} />}
                    Sign In
                  </MagneticButton>
                </form>
              </motion.div>
            )}

            {mode === 'register' && (
              <motion.form
                key="register"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_SMOOTH }}
                onSubmit={handleRegister}
                className="space-y-3.5"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] overflow-hidden flex items-center justify-center shrink-0">
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="Avatar preview" className="w-full h-full object-cover" />
                    ) : (
                      <Upload size={18} strokeWidth={1.85} className="text-zinc-500 dark:text-[#71717A]" />
                    )}
                  </div>
                  <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.04] border border-black/[0.09] dark:border-white/[0.09] hover:border-[#8FA600] dark:hover:border-[#D6F51B] px-3 py-2 text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white transition-colors">
                    <span>Upload profile photo (optional)</span>
                    <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-fullname" className="block text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] mb-1">
                      Full Name
                    </label>
                    <input
                      id="reg-fullname"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Mercer"
                      className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216]/90 border border-black/[0.08] dark:border-white/[0.08] px-3 py-2 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-username" className="block text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] mb-1">
                      Username
                    </label>
                    <div className="relative">
                      <input
                        id="reg-username"
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="alex.mercer"
                        className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216]/90 border border-black/[0.08] dark:border-white/[0.08] px-3 py-2 pr-8 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2">
                        {usernameStatus.checking && <Loader2 size={14} className="animate-spin text-zinc-500 dark:text-[#A1A1AA]" />}
                        {!usernameStatus.checking && usernameStatus.available === true && (
                          <Check size={14} className="text-emerald-500 dark:text-emerald-400" />
                        )}
                        {!usernameStatus.checking && usernameStatus.available === false && (
                          <X size={14} className="text-rose-500 dark:text-rose-400" />
                        )}
                      </span>
                    </div>
                    {usernameStatus.error && (
                      <p className="mt-1 text-[11px] text-rose-500 dark:text-rose-400">{usernameStatus.error}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] mb-1">
                    Email Address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216]/90 border border-black/[0.08] dark:border-white/[0.08] px-3 py-2 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-password" className="block text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] mb-1">
                      Password
                    </label>
                    <input
                      id="reg-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="8+ chars & number"
                      className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216]/90 border border-black/[0.08] dark:border-white/[0.08] px-3 py-2 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-dob" className="block text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] mb-1">
                      Date of Birth (13+)
                    </label>
                    <input
                      id="reg-dob"
                      type="date"
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216]/90 border border-black/[0.08] dark:border-white/[0.08] px-3 py-2 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                    />
                  </div>
                </div>

                <MagneticButton
                  type="submit"
                  disabled={busy}
                  className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#D6F51B] hover:bg-[#c5e316] disabled:opacity-50 px-4 py-2.5 text-sm font-semibold text-[#171A08] border border-black/10 dark:border-transparent transition-all shadow-[0_10px_28px_-10px_rgba(214,245,27,0.55)]"
                >
                  {busy ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
                  Create Account
                </MagneticButton>
              </motion.form>
            )}

            {mode === 'forgot' && (
              <motion.form
                key="forgot"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_SMOOTH }}
                onSubmit={handleForgotPassword}
                className="space-y-4"
              >
                <div>
                  <label htmlFor="forgot-id" className="block text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] mb-1.5">
                    Username or Email
                  </label>
                  <input
                    id="forgot-id"
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Enter your username or email"
                    className="w-full rounded-2xl bg-zinc-100 dark:bg-[#121216]/90 border border-black/[0.08] dark:border-white/[0.08] px-3.5 py-2.5 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                  />
                </div>
                <MagneticButton
                  type="submit"
                  disabled={busy}
                  className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent px-4 py-2.5 text-sm font-semibold text-[#171A08] transition-colors"
                >
                  {busy ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
                  Generate Reset Code
                </MagneticButton>
              </motion.form>
            )}

            {mode === 'reset' && (
              <motion.form
                key="reset"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE_SMOOTH }}
                onSubmit={handleResetPassword}
                className="space-y-4"
              >
                <div>
                  <label htmlFor="reset-code" className="block text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] mb-1.5">
                    Reset Code
                  </label>
                  <input
                    id="reset-code"
                    type="text"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="8-character code"
                    className="w-full rounded-2xl bg-zinc-100 dark:bg-[#121216]/90 border border-black/[0.08] dark:border-white/[0.08] px-3.5 py-2.5 text-sm font-mono-nums text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                  />
                </div>
                <div>
                  <label htmlFor="reset-new-password" className="block text-xs font-medium text-zinc-600 dark:text-[#A1A1AA] mb-1.5">
                    New Password
                  </label>
                  <input
                    id="reset-new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 chars with a number"
                    className="w-full rounded-2xl bg-zinc-100 dark:bg-[#121216]/90 border border-black/[0.08] dark:border-white/[0.08] px-3.5 py-2.5 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                  />
                </div>
                <MagneticButton
                  type="submit"
                  disabled={busy}
                  className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent px-4 py-2.5 text-sm font-semibold text-[#171A08] transition-colors"
                >
                  {busy && <Loader2 size={16} className="animate-spin" />}
                  Update Password
                </MagneticButton>
              </motion.form>
            )}
          </AnimatePresence>

          <div className="mt-6 pt-5 border-t border-black/[0.08] dark:border-white/[0.08] text-center text-xs text-zinc-500 dark:text-[#A1A1AA]">
            {mode === 'login' ? (
              <span>
                New to DAB UP?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfo(null);
                    setMode('register');
                  }}
                  className="font-semibold text-[#556B00] dark:text-[#D6F51B] hover:underline"
                >
                  Create an account
                </button>
              </span>
            ) : (
              <span>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfo(null);
                    setMode('login');
                  }}
                  className="font-semibold text-[#556B00] dark:text-[#D6F51B] hover:underline"
                >
                  Back to sign in
                </button>
              </span>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
};
