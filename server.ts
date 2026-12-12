import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  clearSessionCookie,
  extractRequestToken,
  generateSessionId,
  hashPassword,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './server/auth';
import { store, UPLOADS_DIR, type StoredPost, type StoredUser } from './server/store';
import { hostedDatabaseEnabled, readHostedUpload, saveHostedUpload, withHostedDatabase } from './server/postgres';
import {
  computeSuspensionExpiry,
  evaluateVerificationEligibility,
  extractHashtags,
  extractMentions,
  formatRemainingSuspension,
  isStoryExpired,
  isSuperAdminEmail,
  isSuperAdminUser,
  isSuspensionActive,
  normalizeUsername,
  rankForYouPosts,
  validateAgeFromDob,
  validateEmail,
  validatePassword,
  validateUsername,
} from './src/shared/domain';
import type {
  AdminStats,
  ConversationItem,
  NotificationItem,
  PostItem,
  ReportTargetType,
  StoryItem,
} from './src/shared/types';

dotenv.config();

interface AuthedRequest extends Request {
  currentUser?: StoredUser;
  sessionId?: string;
}

const sseClients = new Map<string, Set<Response>>();

function emitRealtimeEvent(userIds: string[], event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const uid of userIds) {
    const clients = sseClients.get(uid);
    if (!clients) continue;
    for (const res of clients) {
      res.write(payload);
    }
  }
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function hydratePost(post: StoredPost, viewerId?: string): PostItem | null {
  const author = store.db.users.find((u) => u.id === post.authorId);
  if (!author) return null;
  const likesCount = store.db.likes.filter((l) => l.postId === post.id).length;
  const commentsCount = store.db.comments.filter((c) => c.postId === post.id).length;
  const bookmarksCount = store.db.bookmarks.filter((b) => b.postId === post.id).length;
  const isLiked = viewerId
    ? store.db.likes.some((l) => l.postId === post.id && l.userId === viewerId)
    : false;
  const isBookmarked = viewerId
    ? store.db.bookmarks.some((b) => b.postId === post.id && b.userId === viewerId)
    : false;

  return {
    id: post.id,
    authorId: post.authorId,
    author: store.toPublicUser(author, viewerId),
    kind: post.kind,
    mediaUrl: post.mediaUrl,
    mediaType: post.mediaType,
    caption: post.caption,
    hashtags: post.hashtags,
    durationSec: post.durationSec,
    likesCount,
    commentsCount,
    bookmarksCount,
    sharesCount: post.sharesCount,
    viewsCount: post.viewsCount,
    isLiked,
    isBookmarked,
    isSample: post.isSample,
    createdAt: post.createdAt,
  };
}

function createNotification(params: {
  recipientId: string;
  actor: StoredUser;
  type: NotificationItem['type'];
  entityId?: string;
  message: string;
}): void {
  if (params.recipientId === params.actor.id) return;
  const recipient = store.db.users.find((u) => u.id === params.recipientId);
  if (!recipient) return;

  const prefMap: Record<NotificationItem['type'], keyof StoredUser['notificationPrefs'] | null> = {
    like: 'likes',
    comment: 'comments',
    follow: 'follows',
    mention: 'mentions',
    story_reply: 'stories',
    story_reaction: 'stories',
    message: 'messages',
    verification: null,
  };
  const prefKey = prefMap[params.type];
  if (prefKey && !recipient.notificationPrefs[prefKey]) {
    return;
  }

  const item: NotificationItem = {
    id: makeId('ntf'),
    recipientId: params.recipientId,
    actorId: params.actor.id,
    actor: store.toPublicUser(params.actor, params.recipientId),
    type: params.type,
    entityId: params.entityId,
    message: params.message,
    read: false,
    createdAt: Date.now(),
  };
  store.db.notifications.unshift(item);
  if (store.db.notifications.length > 500) {
    store.db.notifications.length = 500;
  }
  emitRealtimeEvent([params.recipientId], 'notification', item);
}

function resolveUserFromRequest(req: AuthedRequest): StoredUser | undefined {
  const token = extractRequestToken(req);
  if (!token) return undefined;
  const verified = verifySessionToken(token);
  if (!verified) return undefined;
  const session = store.db.sessions.find((s) => s.id === verified.sid && s.userId === verified.uid);
  if (!session || session.expiresAt < Date.now()) return undefined;
  const user = store.db.users.find((u) => u.id === verified.uid);
  if (!user) return undefined;
  req.currentUser = user;
  req.sessionId = session.id;
  store.markOnline(user.id);
  return user;
}

function checkAndRefreshSuspension(user: StoredUser): string | null {
  if (user.status === 'banned') {
    return 'This account has been permanently banned.';
  }
  if (user.status === 'suspended') {
    if (!isSuspensionActive(user.status, user.suspendedUntil)) {
      user.status = 'active';
      user.suspendedUntil = null;
      user.suspensionDays = null;
      store.save();
      return null;
    }
    return `This account is currently suspended (${formatRemainingSuspension(user.suspendedUntil)}).`;
  }
  return null;
}

function deletePostCascade(postId: string): boolean {
  const idx = store.db.posts.findIndex((p) => p.id === postId);
  if (idx === -1) return false;
  store.db.posts.splice(idx, 1);
  store.db.likes = store.db.likes.filter((l) => l.postId !== postId);
  store.db.bookmarks = store.db.bookmarks.filter((b) => b.postId !== postId);
  store.db.comments = store.db.comments.filter((c) => c.postId !== postId);
  store.db.notifications = store.db.notifications.filter((n) => n.entityId !== postId);
  return true;
}

function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  resolveUserFromRequest(req);
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = resolveUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const blockReason = checkAndRefreshSuspension(user);
  if (blockReason) {
    res.status(403).json({ error: blockReason });
    return;
  }
  // CSRF safeguard for cookie-authenticated state-changing requests
  const hasBearer = req.headers.authorization?.startsWith('Bearer ');
  if (!hasBearer && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const requestedWith = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
    let originMatches = false;
    if (origin && host) {
      try {
        originMatches = new URL(origin).host === host;
      } catch {
        originMatches = false;
      }
    }
    if (!requestedWith && !originMatches) {
      res.status(403).json({ error: 'Missing request verification header.' });
      return;
    }
  }
  next();
}

function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!isSuperAdminUser(req.currentUser)) {
      res.status(403).json({ error: 'Super Admin access is restricted to the platform owner.' });
      return;
    }
    next();
  });
}

export function createApp(hosted = hostedDatabaseEnabled()) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: hosted ? '4mb' : '28mb' }));

  if (hosted) {
    app.get('/uploads/:filename', async (req, res) => {
      if (!/^media_[a-f0-9]{12}\.[a-z0-9]+$/.test(req.params.filename)) {
        res.sendStatus(404);
        return;
      }
      try {
        const stored = await readHostedUpload(req.params.filename);
        if (!stored) {
          res.sendStatus(404);
          return;
        }
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
        res.type(stored.mime_type).send(stored.content);
      } catch {
        res.sendStatus(503);
      }
    });

    // Vercel requests can run in separate instances. The client polls instead
    // of keeping a connection open to a process-local event broadcaster.
    app.get('/api/events', (_req, res) => res.sendStatus(204));
    app.use('/api', (_req, res, next) => {
      res.setHeader('Cache-Control', 'private, no-store');
      if ((process.env.DABUP_SESSION_SECRET?.trim().length ?? 0) < 32) {
        res.status(503).json({ error: 'DAB UP session configuration is unavailable.' });
        return;
      }
      next();
    }, withHostedDatabase);
  } else {
    app.use('/uploads', (_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      next();
    }, express.static(UPLOADS_DIR));
  }

  // Health & Config Check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  function readFirebaseWebConfig(): { apiKey?: string; projectId?: string } | null {
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
          apiKey?: string;
          projectId?: string;
        };
        if (parsed.apiKey && parsed.projectId) return parsed;
      }
    } catch {
      // ignore malformed config
    }
    if (process.env.VITE_FIREBASE_API_KEY?.trim() && process.env.VITE_FIREBASE_PROJECT_ID?.trim()) {
      return {
        apiKey: process.env.VITE_FIREBASE_API_KEY.trim(),
        projectId: process.env.VITE_FIREBASE_PROJECT_ID.trim(),
      };
    }
    return null;
  }

  app.get('/api/auth/google-status', (_req, res) => {
    const configured = Boolean(readFirebaseWebConfig());
    res.json({
      configured,
      adminClaimed: store.db.adminClaimed,
      registrationOpen: store.db.settings.registrationOpen,
      maintenanceBanner: store.db.settings.maintenanceBanner,
      passwordResetAvailable: !hosted,
    });
  });

  // Username availability check
  app.get('/api/auth/check-username', (req, res) => {
    const raw = String(req.query.username || '');
    const validation = validateUsername(raw);
    if (!validation.valid) {
      res.json({ available: false, normalized: validation.normalized, error: validation.error });
      return;
    }
    const taken = store.db.users.some((u) => u.username === validation.normalized);
    res.json({
      available: !taken,
      normalized: validation.normalized,
      error: taken ? 'Username is already taken.' : undefined,
    });
  });

  // Register
  app.post('/api/auth/register', (req, res) => {
    if (!store.db.settings.registrationOpen) {
      res.status(403).json({ error: 'New registrations are currently paused by an administrator.' });
      return;
    }

    const { fullName, username, email, password, dob, avatarUrl } = req.body ?? {};
    const cleanName = typeof fullName === 'string' ? fullName.trim() : '';
    if (cleanName.length < 2 || cleanName.length > 60) {
      res.status(400).json({ error: 'Full name must be between 2 and 60 characters.' });
      return;
    }

    const usernameCheck = validateUsername(String(username || ''));
    if (!usernameCheck.valid) {
      res.status(400).json({ error: usernameCheck.error });
      return;
    }
    if (store.db.users.some((u) => u.username === usernameCheck.normalized)) {
      res.status(409).json({ error: 'Username is already taken.' });
      return;
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!validateEmail(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (isSuperAdminEmail(cleanEmail)) {
      res.status(400).json({ error: 'Use Google sign-in for this account.' });
      return;
    }
    if (store.db.users.some((u) => u.email === cleanEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passCheck = validatePassword(String(password || ''));
    if (!passCheck.valid) {
      res.status(400).json({ error: passCheck.error });
      return;
    }

    const ageCheck = validateAgeFromDob(String(dob || ''), 13);
    if (!ageCheck.valid) {
      res.status(400).json({ error: ageCheck.error });
      return;
    }

    let safeAvatar = '';
    if (typeof avatarUrl === 'string' && avatarUrl.trim()) {
      const trimmed = avatarUrl.trim();
      if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/') || /^https?:\/\//i.test(trimmed)) {
        safeAvatar = trimmed.slice(0, 500);
      }
    }

    const now = Date.now();
    const isHashirHandle =
      usernameCheck.normalized === 'hashirsiddiqui' ||
      usernameCheck.normalized === 'hashirsiddiqui890';
    const newUser: StoredUser = {
      id: makeId('usr'),
      username: usernameCheck.normalized,
      fullName: cleanName,
      email: cleanEmail,
      dob: String(dob),
      passwordHash: hashPassword(String(password)),
      bio: '',
      avatarUrl: safeAvatar,
      isVerified: isHashirHandle,
      emailVerified: false,
      role: 'user',
      status: 'active',
      suspendedUntil: null,
      suspensionDays: null,
      interests: [],
      strikesCount: 0,
      notificationPrefs: {
        likes: true,
        comments: true,
        follows: true,
        mentions: true,
        stories: true,
        messages: true,
        pushEnabled: false,
      },
      createdAt: now,
      lastActiveAt: now,
    };

    const verifyRawToken = crypto.randomBytes(16).toString('hex');
    store.db.users.push(newUser);
    if (!hosted) {
      store.db.emailVerifyTokens.push({
        tokenHash: crypto.createHash('sha256').update(verifyRawToken).digest('hex'),
        userId: newUser.id,
        expiresAt: now + 1000 * 60 * 60 * 24,
      });
    }

    const sid = generateSessionId();
    store.db.sessions.push({
      id: sid,
      userId: newUser.id,
      createdAt: now,
      expiresAt: now + 1000 * 60 * 60 * 24 * 7,
    });
    store.save();

    const token = signSessionToken(sid, newUser.id);
    setSessionCookie(req, res, token);
    res.status(201).json({
      token,
      user: store.toSelfUser(newUser),
      ...(!hosted ? { verificationCode: verifyRawToken } : {}),
    });
  });

  // Login (email OR username + password)
  app.post('/api/auth/login', (req, res) => {
    const { identifier, password } = req.body ?? {};
    const rawId = typeof identifier === 'string' ? identifier.trim().toLowerCase() : '';
    const cleanUsername = normalizeUsername(rawId);

    if (!rawId || typeof password !== 'string' || !password) {
      res.status(400).json({ error: 'Username or email and password are required.' });
      return;
    }

    // Securely resolve username or email on the server without exposing email addresses
    const user = store.db.users.find(
      (u) => u.email === rawId || u.username === cleanUsername,
    );

    if (!user || isSuperAdminEmail(user.email) || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }

    const blockReason = checkAndRefreshSuspension(user);
    if (blockReason) {
      res.status(403).json({ error: blockReason });
      return;
    }

    if (
      user.username === 'hashirsiddiqui' ||
      user.username === 'hashirsiddiqui890'
    ) {
      user.isVerified = true;
    }

    const now = Date.now();
    const sid = generateSessionId();
    store.db.sessions.push({
      id: sid,
      userId: user.id,
      createdAt: now,
      expiresAt: now + 1000 * 60 * 60 * 24 * 7,
    });
    user.lastActiveAt = now;
    store.save();

    const token = signSessionToken(sid, user.id);
    setSessionCookie(req, res, token);
    res.json({ token, user: store.toSelfUser(user) });
  });

  // Google Account Picker Sign-In (verifies client Google OAuth / Firebase token)
  app.post('/api/auth/google', async (req, res) => {
    const authHeader = req.headers.authorization;
    const headerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const accessToken =
      headerToken || (typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '');
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';

    if (!accessToken && !idToken) {
      res.status(400).json({ error: 'Google authentication token is required.' });
      return;
    }

    let googleEmail = '';
    let googleName = '';
    let googlePicture = '';

    try {
      if (accessToken) {
        const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (userInfoRes.ok) {
          const data = (await userInfoRes.json()) as {
            email?: string;
            email_verified?: boolean;
            name?: string;
            picture?: string;
          };
          if (data.email && data.email_verified === true) {
            googleEmail = data.email.trim().toLowerCase();
            googleName = (data.name || '').trim();
            googlePicture = (data.picture || '').trim();
          }
        }
      }

      if (!googleEmail && idToken) {
        const fbCfg = readFirebaseWebConfig();
        if (fbCfg?.apiKey) {
          const lookupRes = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbCfg.apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken }),
            },
          );
          if (lookupRes.ok) {
            const payload = (await lookupRes.json()) as {
              users?: Array<{
                email?: string; emailVerified?: boolean; displayName?: string; photoUrl?: string;
                providerUserInfo?: Array<{ providerId?: string; email?: string }>;
              }>;
            };
            const first = payload.users?.[0];
            if (first?.email && first.emailVerified === true && first.providerUserInfo?.some(
              (provider) => provider.providerId === 'google.com' &&
                provider.email?.trim().toLowerCase() === first.email?.trim().toLowerCase(),
            )) {
              googleEmail = first.email.trim().toLowerCase();
              googleName = (first.displayName || '').trim();
              googlePicture = (first.photoUrl || '').trim();
            }
          }
        }
      }
    } catch {
      res.status(502).json({ error: 'Unable to verify your Google account right now.' });
      return;
    }

    if (!googleEmail || !validateEmail(googleEmail)) {
      res.status(401).json({ error: 'Google account verification failed. Please try again.' });
      return;
    }

    const now = Date.now();
    const isOwner = isSuperAdminEmail(googleEmail);
    let user = store.db.users.find((u) => u.email === googleEmail);

    if (user) {
      const blockReason = checkAndRefreshSuspension(user);
      if (blockReason) {
        res.status(403).json({ error: blockReason });
        return;
      }
      if (!user.emailVerified && hosted) {
        // An unverified signup cannot retain access once the email owner signs in.
        user.passwordHash = hashPassword(crypto.randomBytes(32).toString('hex'));
        const verifiedUserId = user.id;
        store.db.sessions = store.db.sessions.filter((session) => session.userId !== verifiedUserId);
      }
      user.emailVerified = true;
      user.lastActiveAt = now;
      if (isOwner) {
        user.role = 'admin';
        user.isVerified = true;
      }
      if (!user.avatarUrl && /^https?:\/\//i.test(googlePicture)) {
        user.avatarUrl = googlePicture.slice(0, 500);
      }
      if (!user.fullName && googleName.length >= 2) {
        user.fullName = googleName.slice(0, 60);
      }
    } else {
      if (!store.db.settings.registrationOpen && !isOwner) {
        res.status(403).json({ error: 'New registrations are currently paused by an administrator.' });
        return;
      }
      const localPart = googleEmail.split('@')[0] || 'creator';
      let baseUsername = localPart
        .toLowerCase()
        .replace(/[^a-z0-9._]/g, '_')
        .replace(/\.{2,}/g, '.')
        .replace(/^\.+|\.+$/g, '')
        .slice(0, 18);
      if (baseUsername.length < 3 || !validateUsername(baseUsername).valid) {
        baseUsername = 'creator';
      }
      let candidate = baseUsername;
      let suffix = 1;
      while (
        !validateUsername(candidate).valid ||
        store.db.users.some((u) => u.username === candidate)
      ) {
        candidate = `${baseUsername.slice(0, 18)}${suffix}`;
        suffix += 1;
      }

      const displayName =
        googleName.length >= 2 ? googleName.slice(0, 60) : candidate.replace(/[._]/g, ' ');

      user = {
        id: makeId('usr'),
        username: candidate,
        fullName: displayName,
        email: googleEmail,
        dob: '2000-01-01',
        passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
        bio: '',
        avatarUrl: /^https?:\/\//i.test(googlePicture) ? googlePicture.slice(0, 500) : '',
        isVerified: isOwner,
        emailVerified: true,
        role: isOwner ? 'admin' : 'user',
        status: 'active',
        suspendedUntil: null,
        suspensionDays: null,
        interests: [],
        strikesCount: 0,
        notificationPrefs: {
          likes: true,
          comments: true,
          follows: true,
          mentions: true,
          stories: true,
          messages: true,
          pushEnabled: false,
        },
        createdAt: now,
        lastActiveAt: now,
      };
      store.db.users.push(user);
    }

    const sid = generateSessionId();
    store.db.sessions.push({
      id: sid,
      userId: user.id,
      createdAt: now,
      expiresAt: now + 1000 * 60 * 60 * 24 * 7,
    });
    store.save();

    const token = signSessionToken(sid, user.id);
    setSessionCookie(req, res, token);
    res.json({ token, user: store.toSelfUser(user) });
  });

  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    const user = resolveUserFromRequest(req);
    if (!user) {
      res.status(200).json({ authenticated: false, user: null });
      return;
    }
    const blockReason = checkAndRefreshSuspension(user);
    if (blockReason) {
      res.status(403).json({ error: blockReason });
      return;
    }
    const token = extractRequestToken(req);
    res.json({ authenticated: true, user: store.toSelfUser(user), token });
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res) => {
    const user = resolveUserFromRequest(req);
    if (user && req.sessionId) {
      store.db.sessions = store.db.sessions.filter((s) => s.id !== req.sessionId);
      store.save();
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Forgot & Reset Password
  app.post('/api/auth/forgot-password', (req, res) => {
    if (hosted) {
      res.status(503).json({ error: 'Email delivery is not configured. Accounts using Google can sign in with Google.' });
      return;
    }
    const rawId = typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
    const cleanUsername = normalizeUsername(rawId);
    const user = store.db.users.find((u) => u.email === rawId || u.username === cleanUsername);
    if (!user) {
      // Do not reveal account existence
      res.json({ ok: true, message: 'If an account matches, a reset code has been generated.' });
      return;
    }
    const resetCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const tokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');
    store.db.resetTokens = store.db.resetTokens.filter((t) => t.userId !== user.id);
    store.db.resetTokens.push({
      tokenHash,
      userId: user.id,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
    store.save();
    res.json({
      ok: true,
      message: 'Password reset code generated (valid for 15 minutes).',
      previewResetCode: resetCode,
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    if (hosted) {
      res.status(503).json({ error: 'Email delivery is not configured. Accounts using Google can sign in with Google.' });
      return;
    }
    const { code, newPassword } = req.body ?? {};
    const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const passCheck = validatePassword(String(newPassword || ''));
    if (!passCheck.valid) {
      res.status(400).json({ error: passCheck.error });
      return;
    }
    const tokenHash = crypto.createHash('sha256').update(cleanCode).digest('hex');
    const entry = store.db.resetTokens.find((t) => t.tokenHash === tokenHash && t.expiresAt > Date.now());
    if (!entry) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }
    const user = store.db.users.find((u) => u.id === entry.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    user.passwordHash = hashPassword(String(newPassword));
    store.db.resetTokens = store.db.resetTokens.filter((t) => t.tokenHash !== tokenHash);
    store.save();
    res.json({ ok: true, message: 'Password updated. You can now sign in.' });
  });

  // Email verification
  app.post('/api/auth/send-verification', requireAuth, (req: AuthedRequest, res) => {
    if (hosted) {
      res.status(503).json({ error: 'Email delivery is not configured. Accounts using Google can sign in with Google.' });
      return;
    }
    const user = req.currentUser!;
    if (user.emailVerified) {
      res.json({ ok: true, alreadyVerified: true });
      return;
    }
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    store.db.emailVerifyTokens = store.db.emailVerifyTokens.filter((t) => t.userId !== user.id);
    store.db.emailVerifyTokens.push({
      tokenHash: crypto.createHash('sha256').update(code).digest('hex'),
      userId: user.id,
      expiresAt: Date.now() + 1000 * 60 * 60 * 24,
    });
    store.save();
    res.json({ ok: true, verificationCode: code });
  });

  app.post('/api/auth/verify-email', requireAuth, (req: AuthedRequest, res) => {
    if (hosted) {
      res.status(503).json({ error: 'Email delivery is not configured. Accounts using Google can sign in with Google.' });
      return;
    }
    const user = req.currentUser!;
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!rawCode) {
      res.status(400).json({ error: 'Verification code is required.' });
      return;
    }
    const hashLower = crypto.createHash('sha256').update(rawCode.toLowerCase()).digest('hex');
    const hashUpper = crypto.createHash('sha256').update(rawCode.toUpperCase()).digest('hex');
    const match = store.db.emailVerifyTokens.find(
      (t) =>
        t.userId === user.id &&
        t.expiresAt > Date.now() &&
        (t.tokenHash === hashLower || t.tokenHash === hashUpper),
    );
    if (!match) {
      res.status(400).json({ error: 'Invalid or expired verification code.' });
      return;
    }
    user.emailVerified = true;
    store.db.emailVerifyTokens = store.db.emailVerifyTokens.filter((t) => t.userId !== user.id);
    store.save();
    res.json({ ok: true, user: store.toSelfUser(user) });
  });

  // Media Upload (Images, Videos, Voice Notes)
  const ALLOWED_MIME: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'audio/webm': '.webm',
    'audio/mpeg': '.mp3',
    'audio/mp4': '.m4a',
  };

  app.post('/api/media/upload', requireAuth, async (req: AuthedRequest, res) => {
    const { dataUrl, mimeType } = req.body ?? {};
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
      res.status(400).json({ error: 'Invalid media payload.' });
      return;
    }
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      res.status(400).json({ error: 'Malformed media encoding.' });
      return;
    }
    const detectedMime = String(mimeType || match[1]).toLowerCase();
    const ext = ALLOWED_MIME[detectedMime];
    if (!ext) {
      res.status(400).json({ error: 'Unsupported media format.' });
      return;
    }
    const buffer = Buffer.from(match[2], 'base64');
    const maxSize = detectedMime.startsWith('image/') ? 10 * 1024 * 1024 : 25 * 1024 * 1024;
    if (buffer.length === 0 || buffer.length > maxSize) {
      res.status(400).json({ error: 'Media exceeds maximum allowed file size.' });
      return;
    }
    const filename = `${makeId('media')}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid target path.' });
      return;
    }
    try {
      if (hosted) await saveHostedUpload(filename, detectedMime, buffer);
      else fs.writeFileSync(targetPath, buffer);
    } catch {
      res.status(503).json({ error: 'Media storage is temporarily unavailable.' });
      return;
    }
    res.status(201).json({
      url: `/uploads/${filename}`,
      mediaType: detectedMime.startsWith('video/') ? 'video' : detectedMime.startsWith('audio/') ? 'audio' : 'image',
    });
  });

  // SSE Real-time Event Stream
  app.get('/api/events', (req: AuthedRequest, res) => {
    let user = resolveUserFromRequest(req);
    if (!user && typeof req.query.token === 'string' && req.query.token.trim()) {
      const verified = verifySessionToken(req.query.token.trim());
      if (verified) {
        const session = store.db.sessions.find(
          (s) => s.id === verified.sid && s.userId === verified.uid && s.expiresAt >= Date.now(),
        );
        if (session) {
          user = store.db.users.find((u) => u.id === verified.uid);
        }
      }
    }
    if (!user) {
      res.status(401).end();
      return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`event: connected\ndata: ${JSON.stringify({ userId: user.id })}\n\n`);

    let set = sseClients.get(user.id);
    if (!set) {
      set = new Set();
      sseClients.set(user.id, set);
    }
    set.add(res);

    const heartbeat = setInterval(() => {
      if (res.writableEnded) {
        clearInterval(heartbeat);
        set?.delete(res);
        return;
      }
      store.markOnline(user!.id);
      res.write(`event: ping\ndata: ${Date.now()}\n\n`);
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      set?.delete(res);
    });
  });

  // Profile & Users
  app.patch('/api/users/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const { fullName, username, bio, avatarUrl, interests } = req.body ?? {};

    if (typeof fullName === 'string') {
      const cleanName = fullName.trim();
      if (cleanName.length < 2 || cleanName.length > 60) {
        res.status(400).json({ error: 'Display name must be 2–60 characters.' });
        return;
      }
      user.fullName = cleanName;
    }

    if (typeof username === 'string' && normalizeUsername(username) !== user.username) {
      const check = validateUsername(username);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      if (store.db.users.some((u) => u.id !== user.id && u.username === check.normalized)) {
        res.status(409).json({ error: 'Username is already taken.' });
        return;
      }
      user.username = check.normalized;
    }

    if (typeof bio === 'string') {
      if (bio.trim().length > 220) {
        res.status(400).json({ error: 'Bio cannot exceed 220 characters.' });
        return;
      }
      user.bio = bio.trim();
    }

    if (typeof avatarUrl === 'string') {
      const trimmed = avatarUrl.trim();
      if (
        trimmed === '' ||
        trimmed.startsWith('/uploads/') ||
        /^https?:\/\//i.test(trimmed)
      ) {
        user.avatarUrl = trimmed.slice(0, 500);
      }
    }

    if (Array.isArray(interests)) {
      user.interests = interests
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().toLowerCase().replace(/^#/, ''))
        .filter((item) => item.length >= 2 && item.length <= 24)
        .slice(0, 12);
    }

    // Note: isVerified, role, status, strikesCount are NEVER editable here!
    store.save();
    res.json({ user: store.toSelfUser(user) });
  });

  app.patch('/api/users/me/notification-prefs', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const incoming = req.body ?? {};
    const keys: Array<keyof StoredUser['notificationPrefs']> = [
      'likes',
      'comments',
      'follows',
      'mentions',
      'stories',
      'messages',
      'pushEnabled',
    ];
    for (const key of keys) {
      if (typeof incoming[key] === 'boolean') {
        user.notificationPrefs[key] = incoming[key];
      }
    }
    store.save();
    res.json({ notificationPrefs: user.notificationPrefs });
  });

  app.get('/api/users/me/blocked', requireAuth, (req: AuthedRequest, res) => {
    const uid = req.currentUser!.id;
    const blockedIds = store.db.blocks.filter((b) => b.blockerId === uid).map((b) => b.blockedId);
    const blockedUsers = store.db.users
      .filter((u) => blockedIds.includes(u.id))
      .map((u) => store.toPublicUser(u, uid));
    res.json({ users: blockedUsers });
  });

  app.get('/api/users/:username', optionalAuth, (req: AuthedRequest, res) => {
    const viewerId = req.currentUser?.id;
    const clean = normalizeUsername(String(req.params.username || ''));
    const target = store.db.users.find((u) => u.username === clean || u.id === req.params.username);
    if (!target || target.status === 'banned') {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const blockedSet = store.getBlockedSet(viewerId);
    const isBlocked = blockedSet.has(target.id);

    const posts = isBlocked
      ? []
      : store.db.posts
          .filter((p) => p.authorId === target.id)
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((p) => hydratePost(p, viewerId))
          .filter((p): p is PostItem => p !== null);

    const bookmarkedPosts =
      viewerId === target.id
        ? store.db.bookmarks
            .filter((b) => b.userId === target.id)
            .sort((a, b) => b.createdAt - a.createdAt)
            .map((b) => store.db.posts.find((p) => p.id === b.postId))
            .filter((p): p is StoredPost => Boolean(p))
            .map((p) => hydratePost(p, viewerId))
            .filter((p): p is PostItem => p !== null)
        : [];

    const highlights = isBlocked
      ? []
      : store.db.highlights
          .filter((h) => h.userId === target.id)
          .map((h) => ({ ...h, storyIds: h.stories.map((s) => s.id) }));

    res.json({
      user: store.toPublicUser(target, viewerId),
      posts,
      bookmarkedPosts,
      highlights,
    });
  });

  app.post('/api/users/:userId/follow', requireAuth, (req: AuthedRequest, res) => {
    const follower = req.currentUser!;
    const targetId = req.params.userId;
    if (follower.id === targetId) {
      res.status(400).json({ error: 'You cannot follow yourself.' });
      return;
    }
    const target = store.db.users.find((u) => u.id === targetId && u.status === 'active');
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (store.getBlockedSet(follower.id).has(targetId)) {
      res.status(403).json({ error: 'Unable to follow a blocked account.' });
      return;
    }

    const existingIdx = store.db.follows.findIndex(
      (f) => f.followerId === follower.id && f.followingId === targetId,
    );
    let following = false;
    if (existingIdx >= 0) {
      store.db.follows.splice(existingIdx, 1);
      following = false;
    } else {
      store.db.follows.push({ followerId: follower.id, followingId: targetId, createdAt: Date.now() });
      following = true;
      createNotification({
        recipientId: targetId,
        actor: follower,
        type: 'follow',
        entityId: follower.id,
        message: 'started following you',
      });
    }
    store.save();
    res.json({
      following,
      followersCount: store.db.follows.filter((f) => f.followingId === targetId).length,
    });
  });

  app.post('/api/users/:userId/block', requireAuth, (req: AuthedRequest, res) => {
    const blocker = req.currentUser!;
    const targetId = req.params.userId;
    if (blocker.id === targetId) {
      res.status(400).json({ error: 'You cannot block yourself.' });
      return;
    }
    const existingIdx = store.db.blocks.findIndex(
      (b) => b.blockerId === blocker.id && b.blockedId === targetId,
    );
    let blocked = false;
    if (existingIdx >= 0) {
      store.db.blocks.splice(existingIdx, 1);
      blocked = false;
    } else {
      store.db.blocks.push({ blockerId: blocker.id, blockedId: targetId, createdAt: Date.now() });
      // Also remove follow links in both directions
      store.db.follows = store.db.follows.filter(
        (f) =>
          !(f.followerId === blocker.id && f.followingId === targetId) &&
          !(f.followerId === targetId && f.followingId === blocker.id),
      );
      blocked = true;
    }
    store.save();
    res.json({ blocked });
  });

  // Verification Eligibility Check (server-authoritative)
  app.get('/api/verification/status', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const self = store.toSelfUser(user);
    const userPostIds = new Set(store.db.posts.filter((p) => p.authorId === user.id).map((p) => p.id));
    const totalLikes = store.db.likes.filter((l) => userPostIds.has(l.postId)).length;
    const totalComments = store.db.comments.filter((c) => userPostIds.has(c.postId)).length;
    const evaluation = evaluateVerificationEligibility(self, totalLikes + totalComments, store.db.settings);
    res.json(evaluation);
  });

  app.post('/api/verification/check', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const self = store.toSelfUser(user);
    const userPostIds = new Set(store.db.posts.filter((p) => p.authorId === user.id).map((p) => p.id));
    const totalLikes = store.db.likes.filter((l) => userPostIds.has(l.postId)).length;
    const totalComments = store.db.comments.filter((c) => userPostIds.has(c.postId)).length;
    const evaluation = evaluateVerificationEligibility(self, totalLikes + totalComments, store.db.settings);

    if (evaluation.eligible && !user.isVerified) {
      user.isVerified = true;
      store.db.notifications.unshift({
        id: makeId('ntf'),
        recipientId: user.id,
        actorId: user.id,
        actor: store.toPublicUser(user, user.id),
        type: 'verification',
        message: 'Your account met all criteria and is now verified on DAB UP.',
        read: false,
        createdAt: Date.now(),
      });
      store.save();
    }
    res.json({
      ...evaluation,
      alreadyVerified: user.isVerified,
      user: store.toSelfUser(user),
    });
  });

  // Discovery / Right Sidebar Suggestions
  app.get('/api/discovery/suggestions', optionalAuth, (req: AuthedRequest, res) => {
    const viewerId = req.currentUser?.id;
    const blocked = store.getBlockedSet(viewerId);
    const followingIds = new Set(
      viewerId
        ? store.db.follows.filter((f) => f.followerId === viewerId).map((f) => f.followingId)
        : [],
    );

    const activeUsers = store.db.users
      .filter((u) => u.status === 'active' && u.id !== viewerId && !blocked.has(u.id))
      .map((u) => store.toPublicUser(u, viewerId));

    const suggestedAccounts = activeUsers
      .filter((u) => !followingIds.has(u.id))
      .sort((a, b) => b.followersCount - a.followersCount)
      .slice(0, 5);

    const popularCreators = [...activeUsers]
      .sort((a, b) => (b.isVerified ? 1 : 0) - (a.isVerified ? 1 : 0) || b.followersCount - a.followersCount)
      .slice(0, 5);

    const tagCounts = new Map<string, number>();
    for (const post of store.db.posts) {
      if (blocked.has(post.authorId)) continue;
      for (const tag of post.hashtags) {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      }
    }
    const trendingTopics = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([tag, postsCount]) => ({ tag, postsCount }));

    res.json({
      suggestedAccounts,
      popularCreators,
      trendingTopics,
    });
  });

  // Posts Feed (Following & For You with Pagination)
  app.get('/api/posts', optionalAuth, (req: AuthedRequest, res) => {
    const viewerId = req.currentUser?.id;
    const feed = req.query.feed === 'following' ? 'following' : 'forYou';
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.min(25, Math.max(1, Number(req.query.limit) || 10));
    const blocked = store.getBlockedSet(viewerId);

    const followingIds = new Set(
      viewerId
        ? store.db.follows.filter((f) => f.followerId === viewerId).map((f) => f.followingId)
        : [],
    );

    const hydrated = store.db.posts
      .filter((p) => p.kind !== 'short' && !blocked.has(p.authorId))
      .map((p) => hydratePost(p, viewerId))
      .filter((p): p is PostItem => p !== null && p.author.status === 'active');

    let ordered: PostItem[];
    if (feed === 'following') {
      ordered = hydrated
        .filter((p) => followingIds.has(p.authorId) || p.authorId === viewerId)
        .sort((a, b) => b.createdAt - a.createdAt);
    } else {
      const likedTags = new Set<string>();
      if (viewerId) {
        const likedIds = new Set(
          store.db.likes.filter((l) => l.userId === viewerId).map((l) => l.postId),
        );
        for (const post of hydrated) {
          if (likedIds.has(post.id)) {
            post.hashtags.forEach((t) => likedTags.add(t));
          }
        }
      }
      const userInterests = new Set(req.currentUser?.interests ?? []);
      ordered = rankForYouPosts(hydrated, {
        followingIds,
        blockedIds: blocked,
        userInterests,
        likedPostTags: likedTags,
      });
    }

    const items = ordered.slice(offset, offset + limit);
    res.json({
      posts: items,
      total: ordered.length,
      hasMore: offset + limit < ordered.length,
      nextOffset: offset + items.length,
    });
  });

  app.post('/api/posts', requireAuth, (req: AuthedRequest, res) => {
    const author = req.currentUser!;
    const { kind, mediaUrl, mediaType, caption, durationSec } = req.body ?? {};
    const postKind = kind === 'short' || kind === 'video' ? kind : 'photo';
    const cleanCaption = typeof caption === 'string' ? caption.trim() : '';

    if (cleanCaption.length > 2000) {
      res.status(400).json({ error: 'Caption cannot exceed 2000 characters.' });
      return;
    }

    const cleanMediaUrl = typeof mediaUrl === 'string' ? mediaUrl.trim() : '';
    if (!cleanMediaUrl && !cleanCaption) {
      res.status(400).json({ error: 'Please provide media or a caption for your post.' });
      return;
    }
    if (
      cleanMediaUrl &&
      !cleanMediaUrl.startsWith('/uploads/') &&
      !/^https?:\/\//i.test(cleanMediaUrl)
    ) {
      res.status(400).json({ error: 'Invalid media URL.' });
      return;
    }

    if (postKind === 'short') {
      const dur = Number(durationSec) || 0;
      if (dur > store.db.settings.maxShortVideoSeconds) {
        res.status(400).json({
          error: `Short videos cannot exceed ${store.db.settings.maxShortVideoSeconds} seconds.`,
        });
        return;
      }
    }

    const hashtags = extractHashtags(cleanCaption);
    const mentions = extractMentions(cleanCaption);

    const newPost: StoredPost = {
      id: makeId('pst'),
      authorId: author.id,
      kind: postKind,
      mediaUrl: cleanMediaUrl,
      mediaType: mediaType === 'video' ? 'video' : 'image',
      caption: cleanCaption,
      hashtags,
      durationSec: postKind === 'short' ? Math.max(1, Number(durationSec) || 15) : undefined,
      sharesCount: 0,
      viewsCount: 1,
      createdAt: Date.now(),
    };
    store.db.posts.unshift(newPost);

    for (const handle of mentions) {
      const mentioned = store.db.users.find((u) => u.username === handle && u.status === 'active');
      if (mentioned) {
        createNotification({
          recipientId: mentioned.id,
          actor: author,
          type: 'mention',
          entityId: newPost.id,
          message: 'mentioned you in a post',
        });
      }
    }

    store.save();
    res.status(201).json({ post: hydratePost(newPost, author.id) });
  });

  app.get('/api/posts/:id', optionalAuth, (req: AuthedRequest, res) => {
    const post = store.db.posts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const hydrated = hydratePost(post, req.currentUser?.id);
    if (!hydrated) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    res.json({ post: hydrated });
  });

  app.delete('/api/posts/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const post = store.db.posts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    if (post.authorId !== user.id && !isSuperAdminUser(user)) {
      res.status(403).json({ error: 'You do not have permission to delete this post.' });
      return;
    }
    deletePostCascade(post.id);
    store.save();
    res.json({ ok: true });
  });

  app.post('/api/posts/:id/like', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const post = store.db.posts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const existingIdx = store.db.likes.findIndex(
      (l) => l.postId === post.id && l.userId === user.id,
    );
    let liked = false;
    if (existingIdx >= 0) {
      store.db.likes.splice(existingIdx, 1);
      liked = false;
    } else {
      store.db.likes.push({ postId: post.id, userId: user.id, createdAt: Date.now() });
      liked = true;
      createNotification({
        recipientId: post.authorId,
        actor: user,
        type: 'like',
        entityId: post.id,
        message: 'liked your post',
      });
    }
    store.save();
    res.json({
      liked,
      likesCount: store.db.likes.filter((l) => l.postId === post.id).length,
    });
  });

  app.post('/api/posts/:id/bookmark', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const post = store.db.posts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const existingIdx = store.db.bookmarks.findIndex(
      (b) => b.postId === post.id && b.userId === user.id,
    );
    let bookmarked = false;
    if (existingIdx >= 0) {
      store.db.bookmarks.splice(existingIdx, 1);
      bookmarked = false;
    } else {
      store.db.bookmarks.push({ postId: post.id, userId: user.id, createdAt: Date.now() });
      bookmarked = true;
    }
    store.save();
    res.json({
      bookmarked,
      bookmarksCount: store.db.bookmarks.filter((b) => b.postId === post.id).length,
    });
  });

  app.post('/api/posts/:id/share', requireAuth, (req: AuthedRequest, res) => {
    const post = store.db.posts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    post.sharesCount += 1;
    store.save();
    res.json({ sharesCount: post.sharesCount });
  });

  app.get('/api/posts/:id/comments', optionalAuth, (req: AuthedRequest, res) => {
    const viewerId = req.currentUser?.id;
    const blocked = store.getBlockedSet(viewerId);
    const comments = store.db.comments
      .filter((c) => c.postId === req.params.id && !blocked.has(c.authorId))
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((c) => {
        const author = store.db.users.find((u) => u.id === c.authorId);
        if (!author || author.status === 'banned') return null;
        return {
          ...c,
          author: store.toPublicUser(author, viewerId),
        };
      })
      .filter((c) => c !== null);
    res.json({ comments });
  });

  app.post('/api/posts/:id/comments', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const post = store.db.posts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 600) {
      res.status(400).json({ error: 'Comment must be 1–600 characters.' });
      return;
    }
    const comment = {
      id: makeId('cmt'),
      postId: post.id,
      authorId: user.id,
      text,
      createdAt: Date.now(),
    };
    store.db.comments.push(comment);
    createNotification({
      recipientId: post.authorId,
      actor: user,
      type: 'comment',
      entityId: post.id,
      message: `commented: "${text.slice(0, 48)}"`,
    });
    for (const handle of extractMentions(text)) {
      const mentioned = store.db.users.find((u) => u.username === handle && u.status === 'active');
      if (mentioned) {
        createNotification({
          recipientId: mentioned.id,
          actor: user,
          type: 'mention',
          entityId: post.id,
          message: 'mentioned you in a comment',
        });
      }
    }
    store.save();
    res.status(201).json({
      comment: { ...comment, author: store.toPublicUser(user, user.id) },
      commentsCount: store.db.comments.filter((c) => c.postId === post.id).length,
    });
  });

  app.delete('/api/comments/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const idx = store.db.comments.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Comment not found.' });
      return;
    }
    const comment = store.db.comments[idx];
    if (comment.authorId !== user.id && !isSuperAdminUser(user)) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    store.db.comments.splice(idx, 1);
    store.save();
    res.json({ ok: true });
  });

  // Reels / Short Videos
  app.get('/api/reels', optionalAuth, (req: AuthedRequest, res) => {
    const viewerId = req.currentUser?.id;
    const blocked = store.getBlockedSet(viewerId);
    const reels = store.db.posts
      .filter((p) => p.kind === 'short' && !blocked.has(p.authorId))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((p) => hydratePost(p, viewerId))
      .filter((p): p is PostItem => p !== null && p.author.status === 'active');
    res.json({ reels, maxShortVideoSeconds: store.db.settings.maxShortVideoSeconds });
  });

  app.post('/api/reels/:id/view', optionalAuth, (req, res) => {
    const post = store.db.posts.find((p) => p.id === req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Short video not found.' });
      return;
    }
    post.viewsCount += 1;
    store.save();
    res.json({ viewsCount: post.viewsCount });
  });

  // Stories (24h expiration enforced server-side) & Highlights
  app.get('/api/stories', optionalAuth, (req: AuthedRequest, res) => {
    store.cleanupExpiredStories();
    const viewerId = req.currentUser?.id;
    const blocked = store.getBlockedSet(viewerId);
    const now = Date.now();

    const activeStories: StoryItem[] = store.db.stories
      .filter((s) => !isStoryExpired(s, now) && !blocked.has(s.authorId))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((s) => {
        const author = store.db.users.find((u) => u.id === s.authorId);
        if (!author || author.status !== 'active') return null;
        return {
          id: s.id,
          authorId: s.authorId,
          author: store.toPublicUser(author, viewerId),
          mediaUrl: s.mediaUrl,
          mediaType: s.mediaType,
          caption: s.caption,
          reactions: s.reactions,
          viewerIds: s.authorId === viewerId ? s.viewerIds : [],
          viewersCount: s.viewerIds.length,
          isViewed: viewerId ? s.viewerIds.includes(viewerId) : false,
          createdAt: s.createdAt,
          expiresAt: s.expiresAt,
        };
      })
      .filter((s): s is StoryItem => s !== null);

    res.json({ stories: activeStories });
  });

  app.get('/api/stories/mine', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const combined = new Map<string, (typeof store.db.stories)[number]>();
    for (const s of [...store.db.stories, ...store.db.storyArchive]) {
      if (s.authorId === user.id && !combined.has(s.id)) {
        combined.set(s.id, s);
      }
    }
    const items = Array.from(combined.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((s) => ({
        ...s,
        author: store.toPublicUser(user, user.id),
        viewersCount: s.viewerIds.length,
        isViewed: true,
      }));
    res.json({ stories: items });
  });

  app.post('/api/stories', requireAuth, (req: AuthedRequest, res) => {
    const author = req.currentUser!;
    const { mediaUrl, mediaType, caption } = req.body ?? {};
    const cleanUrl = typeof mediaUrl === 'string' ? mediaUrl.trim() : '';
    if (!cleanUrl) {
      res.status(400).json({ error: 'Story media is required.' });
      return;
    }
    if (!cleanUrl.startsWith('/uploads/') && !/^https?:\/\//i.test(cleanUrl)) {
      res.status(400).json({ error: 'Invalid story media URL.' });
      return;
    }
    const cleanCaption = typeof caption === 'string' ? caption.trim().slice(0, 220) : '';
    const now = Date.now();
    const story = {
      id: makeId('sty'),
      authorId: author.id,
      mediaUrl: cleanUrl,
      mediaType: (mediaType === 'video' ? 'video' : 'image') as 'image' | 'video',
      caption: cleanCaption,
      reactions: [],
      viewerIds: [],
      createdAt: now,
      expiresAt: now + 24 * 60 * 60 * 1000,
    };
    store.db.stories.unshift(story);
    store.db.storyArchive.unshift({ ...story });
    store.save();
    res.status(201).json({
      story: {
        ...story,
        author: store.toPublicUser(author, author.id),
        viewersCount: 0,
        isViewed: false,
      },
    });
  });

  app.post('/api/stories/:id/view', requireAuth, (req: AuthedRequest, res) => {
    store.cleanupExpiredStories();
    const viewer = req.currentUser!;
    const story = store.db.stories.find((s) => s.id === req.params.id && !isStoryExpired(s));
    if (!story) {
      res.status(404).json({ error: 'Story not found or expired.' });
      return;
    }
    if (story.authorId !== viewer.id && !story.viewerIds.includes(viewer.id)) {
      story.viewerIds.push(viewer.id);
      store.save();
    }
    const viewers =
      story.authorId === viewer.id
        ? story.viewerIds
            .map((uid) => store.db.users.find((u) => u.id === uid))
            .filter((u): u is StoredUser => Boolean(u))
            .map((u) => store.toPublicUser(u, viewer.id))
        : [];
    res.json({ viewersCount: story.viewerIds.length, viewers });
  });

  app.post('/api/stories/:id/react', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const story = store.db.stories.find((s) => s.id === req.params.id && !isStoryExpired(s));
    if (!story) {
      res.status(404).json({ error: 'Story expired or not found.' });
      return;
    }
    const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim().slice(0, 8) : '⚡';
    story.reactions.push({ userId: user.id, emoji, createdAt: Date.now() });
    createNotification({
      recipientId: story.authorId,
      actor: user,
      type: 'story_reaction',
      entityId: story.id,
      message: `reacted ${emoji} to your story`,
    });
    store.save();
    res.json({ reactions: story.reactions });
  });

  app.post('/api/stories/:id/reply', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const story = store.db.stories.find((s) => s.id === req.params.id && !isStoryExpired(s));
    if (!story) {
      res.status(404).json({ error: 'Story expired or not found.' });
      return;
    }
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 400) : '';
    if (!text) {
      res.status(400).json({ error: 'Reply message cannot be empty.' });
      return;
    }
    // Deliver story reply directly to DM conversation with story author
    let conv = store.db.conversations.find(
      (c) =>
        !c.isGroup &&
        c.participantIds.length === 2 &&
        c.participantIds.includes(user.id) &&
        c.participantIds.includes(story.authorId),
    );
    if (!conv) {
      conv = {
        id: makeId('conv'),
        isGroup: false,
        title: '',
        participantIds: [user.id, story.authorId],
        updatedAt: Date.now(),
      };
      store.db.conversations.unshift(conv);
    }
    const msg = {
      id: makeId('msg'),
      conversationId: conv.id,
      senderId: user.id,
      type: 'text' as const,
      text: `Replied to story: ${text}`,
      readBy: [user.id],
      createdAt: Date.now(),
    };
    store.db.messages.push(msg);
    conv.updatedAt = msg.createdAt;
    createNotification({
      recipientId: story.authorId,
      actor: user,
      type: 'story_reply',
      entityId: story.id,
      message: `replied to your story: "${text.slice(0, 40)}"`,
    });
    store.save();
    emitRealtimeEvent(conv.participantIds, 'message', { ...msg, sender: store.toPublicUser(user) });
    res.status(201).json({ ok: true, conversationId: conv.id });
  });

  app.get('/api/highlights/mine', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const highlights = store.db.highlights
      .filter((h) => h.userId === user.id)
      .map((h) => ({ ...h, storyIds: h.stories.map((s) => s.id) }));
    res.json({ highlights });
  });

  app.post('/api/highlights', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const { title, storyId, mediaUrl, mediaType, caption } = req.body ?? {};
    const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 32) : '';
    if (!cleanTitle) {
      res.status(400).json({ error: 'Highlight title is required.' });
      return;
    }

    let storyData: { id: string; mediaUrl: string; mediaType: 'image' | 'video'; caption: string; createdAt: number } | null = null;
    if (typeof storyId === 'string' && storyId) {
      const found =
        store.db.stories.find((s) => s.id === storyId && s.authorId === user.id) ||
        store.db.storyArchive.find((s) => s.id === storyId && s.authorId === user.id);
      if (found) {
        storyData = {
          id: found.id,
          mediaUrl: found.mediaUrl,
          mediaType: found.mediaType,
          caption: found.caption,
          createdAt: found.createdAt,
        };
      }
    }
    if (!storyData && typeof mediaUrl === 'string' && mediaUrl.trim()) {
      const cleanUrl = mediaUrl.trim();
      if (!cleanUrl.startsWith('/uploads/') && !/^https?:\/\//i.test(cleanUrl)) {
        res.status(400).json({ error: 'Invalid highlight media URL.' });
        return;
      }
      storyData = {
        id: makeId('hlst'),
        mediaUrl: cleanUrl,
        mediaType: mediaType === 'video' ? 'video' : 'image',
        caption: typeof caption === 'string' ? caption.trim().slice(0, 140) : '',
        createdAt: Date.now(),
      };
    }
    if (!storyData) {
      res.status(400).json({ error: 'Please select a story or upload media for the highlight.' });
      return;
    }

    const highlight = {
      id: makeId('hl'),
      userId: user.id,
      title: cleanTitle,
      coverUrl: storyData.mediaUrl,
      stories: [storyData],
      createdAt: Date.now(),
    };
    store.db.highlights.unshift(highlight);
    store.save();
    res.status(201).json({ highlight: { ...highlight, storyIds: [storyData.id] } });
  });

  app.post('/api/highlights/:id/stories', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const highlight = store.db.highlights.find((h) => h.id === req.params.id);
    if (!highlight) {
      res.status(404).json({ error: 'Highlight not found.' });
      return;
    }
    if (highlight.userId !== user.id) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }

    const { storyId, mediaUrl, mediaType, caption } = req.body ?? {};
    let storyData: { id: string; mediaUrl: string; mediaType: 'image' | 'video'; caption: string; createdAt: number } | null = null;
    if (typeof storyId === 'string' && storyId) {
      const found =
        store.db.stories.find((s) => s.id === storyId && s.authorId === user.id) ||
        store.db.storyArchive.find((s) => s.id === storyId && s.authorId === user.id);
      if (found) {
        storyData = {
          id: found.id,
          mediaUrl: found.mediaUrl,
          mediaType: found.mediaType,
          caption: found.caption,
          createdAt: found.createdAt,
        };
      }
    }
    if (!storyData && typeof mediaUrl === 'string' && mediaUrl.trim()) {
      const cleanUrl = mediaUrl.trim();
      if (!cleanUrl.startsWith('/uploads/') && !/^https?:\/\//i.test(cleanUrl)) {
        res.status(400).json({ error: 'Invalid highlight media URL.' });
        return;
      }
      storyData = {
        id: makeId('hlst'),
        mediaUrl: cleanUrl,
        mediaType: mediaType === 'video' ? 'video' : 'image',
        caption: typeof caption === 'string' ? caption.trim().slice(0, 140) : '',
        createdAt: Date.now(),
      };
    }
    if (!storyData) {
      res.status(400).json({ error: 'Please select a story or upload media to add.' });
      return;
    }

    if (!highlight.stories.some((s) => s.id === storyData!.id)) {
      highlight.stories.push(storyData);
      if (!highlight.coverUrl) {
        highlight.coverUrl = storyData.mediaUrl;
      }
      store.save();
    }

    res.json({
      highlight: {
        ...highlight,
        storyIds: highlight.stories.map((s) => s.id),
      },
    });
  });

  app.delete('/api/highlights/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const idx = store.db.highlights.findIndex((h) => h.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Highlight not found.' });
      return;
    }
    if (store.db.highlights[idx].userId !== user.id && user.role !== 'admin') {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    store.db.highlights.splice(idx, 1);
    store.save();
    res.json({ ok: true });
  });

  // Explore & Search
  app.get('/api/explore', optionalAuth, (req: AuthedRequest, res) => {
    const viewerId = req.currentUser?.id;
    const blocked = store.getBlockedSet(viewerId);
    const activePosts = store.db.posts
      .filter((p) => !blocked.has(p.authorId))
      .map((p) => hydratePost(p, viewerId))
      .filter((p): p is PostItem => p !== null && p.author.status === 'active');

    const trendingPosts = [...activePosts]
      .filter((p) => p.kind !== 'short')
      .sort((a, b) => b.likesCount * 2 + b.commentsCount * 3 - (a.likesCount * 2 + a.commentsCount * 3))
      .slice(0, 12);

    const trendingShorts = [...activePosts]
      .filter((p) => p.kind === 'short')
      .sort((a, b) => b.viewsCount - a.viewsCount)
      .slice(0, 6);

    const creators = store.db.users
      .filter((u) => u.status === 'active' && u.id !== viewerId && !blocked.has(u.id))
      .map((u) => store.toPublicUser(u, viewerId))
      .sort((a, b) => b.followersCount - a.followersCount)
      .slice(0, 8);

    res.json({ trendingPosts, trendingShorts, creators });
  });

  app.get('/api/search', optionalAuth, (req: AuthedRequest, res) => {
    const viewerId = req.currentUser?.id;
    const blocked = store.getBlockedSet(viewerId);
    const q = String(req.query.q || '').trim().toLowerCase();
    const cleanQ = q.replace(/^[#@]+/, '');

    if (!cleanQ) {
      res.json({ users: [], posts: [], hashtags: [] });
      return;
    }

    const users = store.db.users
      .filter(
        (u) =>
          u.status === 'active' &&
          !blocked.has(u.id) &&
          (u.username.includes(cleanQ) ||
            u.fullName.toLowerCase().includes(cleanQ) ||
            u.bio.toLowerCase().includes(cleanQ)),
      )
      .slice(0, 12)
      .map((u) => store.toPublicUser(u, viewerId));

    const posts = store.db.posts
      .filter(
        (p) =>
          !blocked.has(p.authorId) &&
          (p.caption.toLowerCase().includes(cleanQ) || p.hashtags.some((t) => t.includes(cleanQ))),
      )
      .slice(0, 20)
      .map((p) => hydratePost(p, viewerId))
      .filter((p): p is PostItem => p !== null && p.author.status === 'active');

    const tagMap = new Map<string, number>();
    for (const p of store.db.posts) {
      if (blocked.has(p.authorId)) continue;
      for (const t of p.hashtags) {
        if (t.includes(cleanQ)) {
          tagMap.set(t, (tagMap.get(t) || 0) + 1);
        }
      }
    }
    const hashtags = Array.from(tagMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag, count]) => ({ tag, count }));

    res.json({ users, posts, hashtags });
  });

  // Direct Messaging & Group Chats
  app.get('/api/conversations', requireAuth, (req: AuthedRequest, res) => {
    const uid = req.currentUser!.id;
    const blocked = store.getBlockedSet(uid);

    const list: ConversationItem[] = store.db.conversations
      .filter((c) => c.participantIds.includes(uid))
      .filter((c) => c.isGroup || !c.participantIds.some((pid) => pid !== uid && blocked.has(pid)))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((c) => {
        const participants = c.participantIds
          .map((pid) => store.db.users.find((u) => u.id === pid))
          .filter((u): u is StoredUser => Boolean(u))
          .map((u) => store.toPublicUser(u, uid));

        const convMsgs = store.db.messages
          .filter((m) => m.conversationId === c.id)
          .sort((a, b) => a.createdAt - b.createdAt);
        const last = convMsgs.length > 0 ? convMsgs[convMsgs.length - 1] : null;
        const unreadCount = convMsgs.filter((m) => m.senderId !== uid && !m.readBy.includes(uid)).length;

        const otherParticipant = participants.find((p) => p.id !== uid);
        const displayTitle = c.isGroup
          ? c.title || participants.map((p) => p.username).join(', ')
          : otherParticipant
          ? otherParticipant.username
          : 'Direct Message';

        return {
          id: c.id,
          isGroup: c.isGroup,
          title: displayTitle,
          participantIds: c.participantIds,
          participants,
          lastMessage: last
            ? {
                ...last,
                sender: participants.find((p) => p.id === last.senderId),
              }
            : null,
          unreadCount,
          typingUserIds: store.getTypingUsers(c.id, uid),
          updatedAt: c.updatedAt,
        };
      });

    res.json({ conversations: list });
  });

  app.post('/api/conversations', requireAuth, (req: AuthedRequest, res) => {
    const uid = req.currentUser!.id;
    const { participantIds, title } = req.body ?? {};
    const ids = Array.isArray(participantIds)
      ? Array.from(new Set([uid, ...participantIds.filter((id): id is string => typeof id === 'string')]))
      : [uid];

    if (ids.length < 2) {
      res.status(400).json({ error: 'Select at least one person to message.' });
      return;
    }

    const blocked = store.getBlockedSet(uid);
    if (ids.some((id) => id !== uid && blocked.has(id))) {
      res.status(403).json({ error: 'Cannot start a conversation with a blocked user.' });
      return;
    }

    const validUsers = ids.every((id) => store.db.users.some((u) => u.id === id && u.status === 'active'));
    if (!validUsers) {
      res.status(404).json({ error: 'One or more selected participants were not found.' });
      return;
    }

    const isGroup = ids.length > 2 || Boolean(typeof title === 'string' && title.trim());
    if (!isGroup && ids.length === 2) {
      const existing = store.db.conversations.find(
        (c) =>
          !c.isGroup &&
          c.participantIds.length === 2 &&
          ids.every((id) => c.participantIds.includes(id)),
      );
      if (existing) {
        res.json({ conversationId: existing.id, existing: true });
        return;
      }
    }

    const conv = {
      id: makeId('conv'),
      isGroup,
      title: isGroup ? String(title || 'Group Chat').trim().slice(0, 60) : '',
      participantIds: ids,
      updatedAt: Date.now(),
    };
    store.db.conversations.unshift(conv);
    store.save();
    res.status(201).json({ conversationId: conv.id, existing: false });
  });

  app.get('/api/conversations/:id/messages', requireAuth, (req: AuthedRequest, res) => {
    const uid = req.currentUser!.id;
    const conv = store.db.conversations.find((c) => c.id === req.params.id);
    if (!conv || !conv.participantIds.includes(uid)) {
      res.status(403).json({ error: 'You are not a participant in this conversation.' });
      return;
    }

    let changed = false;
    const messages = store.db.messages
      .filter((m) => m.conversationId === conv.id)
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((m) => {
        if (m.senderId !== uid && !m.readBy.includes(uid)) {
          m.readBy.push(uid);
          changed = true;
        }
        const sender = store.db.users.find((u) => u.id === m.senderId);
        return {
          ...m,
          sender: sender ? store.toPublicUser(sender, uid) : undefined,
        };
      });

    if (changed) store.save();
    res.json({ messages, typingUserIds: store.getTypingUsers(conv.id, uid) });
  });

  app.post('/api/conversations/:id/messages', requireAuth, (req: AuthedRequest, res) => {
    const sender = req.currentUser!;
    const conv = store.db.conversations.find((c) => c.id === req.params.id);
    if (!conv || !conv.participantIds.includes(sender.id)) {
      res.status(403).json({ error: 'You are not a participant in this conversation.' });
      return;
    }

    const { type, text, mediaUrl } = req.body ?? {};
    const msgType = type === 'image' || type === 'video' || type === 'voice' ? type : 'text';
    const cleanText = typeof text === 'string' ? text.trim().slice(0, 2000) : '';
    const cleanMedia = typeof mediaUrl === 'string' ? mediaUrl.trim() : undefined;

    if (!cleanText && !cleanMedia) {
      res.status(400).json({ error: 'Message content cannot be empty.' });
      return;
    }

    const msg = {
      id: makeId('msg'),
      conversationId: conv.id,
      senderId: sender.id,
      type: msgType as 'text' | 'image' | 'video' | 'voice',
      text: cleanText,
      mediaUrl: cleanMedia,
      readBy: [sender.id],
      createdAt: Date.now(),
    };

    store.db.messages.push(msg);
    conv.updatedAt = msg.createdAt;
    store.setTyping(conv.id, sender.id, false);

    for (const recipientId of conv.participantIds) {
      if (recipientId !== sender.id) {
        createNotification({
          recipientId,
          actor: sender,
          type: 'message',
          entityId: conv.id,
          message:
            msgType === 'text'
              ? `sent a message: "${cleanText.slice(0, 42)}"`
              : `sent a ${msgType} message`,
        });
      }
    }

    store.save();
    const hydrated = { ...msg, sender: store.toPublicUser(sender) };
    emitRealtimeEvent(conv.participantIds, 'message', hydrated);
    res.status(201).json({ message: hydrated });
  });

  app.post('/api/conversations/:id/typing', requireAuth, (req: AuthedRequest, res) => {
    const uid = req.currentUser!.id;
    const conv = store.db.conversations.find((c) => c.id === req.params.id);
    if (!conv || !conv.participantIds.includes(uid)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const isTyping = Boolean(req.body?.isTyping);
    store.setTyping(conv.id, uid, isTyping);
    emitRealtimeEvent(
      conv.participantIds.filter((p) => p !== uid),
      'typing',
      { conversationId: conv.id, userId: uid, isTyping },
    );
    res.json({ ok: true });
  });

  // Notifications
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
    const uid = req.currentUser!.id;
    const items = store.db.notifications
      .filter((n) => n.recipientId === uid)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 60);
    const unreadCount = items.filter((n) => !n.read).length;
    res.json({ notifications: items, unreadCount });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    const uid = req.currentUser!.id;
    for (const n of store.db.notifications) {
      if (n.recipientId === uid) n.read = true;
    }
    store.save();
    res.json({ ok: true });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const uid = req.currentUser!.id;
    const item = store.db.notifications.find((n) => n.id === req.params.id && n.recipientId === uid);
    if (item) {
      item.read = true;
      store.save();
    }
    res.json({ ok: true });
  });

  // Safety & Reports
  app.post('/api/reports', requireAuth, (req: AuthedRequest, res) => {
    const reporter = req.currentUser!;
    const { targetType, targetId, reason } = req.body ?? {};
    const validTypes: ReportTargetType[] = ['user', 'post', 'comment', 'message'];
    if (!validTypes.includes(targetType) || typeof targetId !== 'string' || !targetId) {
      res.status(400).json({ error: 'Invalid report target.' });
      return;
    }
    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    if (cleanReason.length < 4 || cleanReason.length > 400) {
      res.status(400).json({ error: 'Please describe the reason (4–400 characters).' });
      return;
    }

    let targetUserId: string | undefined;
    let targetPreview = '';
    if (targetType === 'user') {
      const targetUser = store.db.users.find((u) => u.id === targetId);
      targetUserId = targetUser?.id;
      targetPreview = targetUser ? targetUser.username : targetId;
    } else if (targetType === 'post') {
      const post = store.db.posts.find((p) => p.id === targetId);
      targetUserId = post?.authorId;
      targetPreview = post ? post.caption.slice(0, 80) || 'Media post' : targetId;
    } else if (targetType === 'comment') {
      const comment = store.db.comments.find((c) => c.id === targetId);
      targetUserId = comment?.authorId;
      targetPreview = comment ? comment.text.slice(0, 80) : targetId;
    } else if (targetType === 'message') {
      const msg = store.db.messages.find((m) => m.id === targetId);
      targetUserId = msg?.senderId;
      targetPreview = msg ? msg.text.slice(0, 80) || msg.type : targetId;
    }

    const report = {
      id: makeId('rpt'),
      reporterId: reporter.id,
      targetType: targetType as ReportTargetType,
      targetId,
      targetUserId,
      targetPreview,
      reason: cleanReason,
      status: 'open' as const,
      createdAt: Date.now(),
    };
    store.db.reports.unshift(report);
    store.save();
    res.status(201).json({ report });
  });

  // Owner-locked Super Admin confirmation endpoint
  app.post('/api/admin/claim', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    if (!isSuperAdminEmail(user.email)) {
      res.status(403).json({ error: 'Super Admin dashboard is restricted to the platform owner.' });
      return;
    }
    user.role = 'admin';
    user.isVerified = true;
    store.db.adminClaimed = true;
    store.save();
    res.json({ ok: true, user: store.toSelfUser(user) });
  });

  // Protected Super Admin Routes (strictly Hashir Siddiqui only)
  app.get('/api/admin/stats', requireSuperAdmin, (_req, res) => {
    store.resolveExpiredSuspensions();
    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60 * 1000;
    const stats: AdminStats = {
      totalUsers: store.db.users.length,
      activeUsers24h: store.db.users.filter((u) => u.lastActiveAt >= dayAgo).length,
      suspendedUsers: store.db.users.filter((u) => u.status === 'suspended').length,
      bannedUsers: store.db.users.filter((u) => u.status === 'banned').length,
      verifiedUsers: store.db.users.filter((u) => u.isVerified).length,
      totalPosts: store.db.posts.filter((p) => p.kind !== 'short').length,
      totalShorts: store.db.posts.filter((p) => p.kind === 'short').length,
      totalComments: store.db.comments.length,
      totalLikes: store.db.likes.length,
      openReports: store.db.reports.filter((r) => r.status === 'open').length,
      firebaseConfigured: Boolean(readFirebaseWebConfig()),
    };
    res.json({ stats, settings: store.db.settings });
  });

  app.get('/api/admin/users', requireSuperAdmin, (req, res) => {
    store.resolveExpiredSuspensions();
    const q = String(req.query.q || '').trim().toLowerCase().replace(/^@+/, '');
    const users = store.db.users
      .filter(
        (u) =>
          !q ||
          u.username.includes(q) ||
          u.fullName.toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q),
      )
      .map((u) => ({
        ...store.toPublicUser(u),
        strikesCount: u.strikesCount,
      }));
    res.json({ users });
  });

  app.post('/api/admin/users/:id/status', requireSuperAdmin, (req: AuthedRequest, res) => {
    const target = store.db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.id === req.currentUser!.id || isSuperAdminEmail(target.email)) {
      res.status(400).json({ error: 'You cannot suspend or ban your own Super Admin account.' });
      return;
    }
    const status = req.body?.status;
    if (status !== 'active' && status !== 'suspended' && status !== 'banned') {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    if (status === 'suspended') {
      const rawDays = Number(req.body?.days);
      if (!Number.isFinite(rawDays) || rawDays < 1 || rawDays > 365) {
        res.status(400).json({ error: 'Specify suspension duration between 1 and 365 days.' });
        return;
      }
      const cleanDays = Math.round(rawDays);
      target.status = 'suspended';
      target.suspensionDays = cleanDays;
      target.suspendedUntil = computeSuspensionExpiry(cleanDays);
      target.strikesCount += 1;
      store.db.sessions = store.db.sessions.filter((s) => s.userId !== target.id);
    } else if (status === 'banned') {
      target.status = 'banned';
      target.suspensionDays = null;
      target.suspendedUntil = null;
      target.strikesCount += 1;
      store.db.sessions = store.db.sessions.filter((s) => s.userId !== target.id);
    } else {
      target.status = 'active';
      target.suspensionDays = null;
      target.suspendedUntil = null;
    }
    store.save();
    res.json({ user: store.toPublicUser(target) });
  });

  app.delete('/api/admin/users/:id', requireSuperAdmin, (req: AuthedRequest, res) => {
    const targetId = req.params.id;
    const targetIdx = store.db.users.findIndex((u) => u.id === targetId);
    if (targetIdx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const target = store.db.users[targetIdx];
    if (target.id === req.currentUser!.id || isSuperAdminEmail(target.email)) {
      res.status(400).json({ error: 'You cannot permanently remove the platform owner account.' });
      return;
    }

    store.db.users.splice(targetIdx, 1);

    const removedPostIds = new Set(
      store.db.posts.filter((p) => p.authorId === targetId).map((p) => p.id),
    );
    store.db.posts = store.db.posts.filter((p) => p.authorId !== targetId);
    store.db.likes = store.db.likes.filter(
      (l) => l.userId !== targetId && !removedPostIds.has(l.postId),
    );
    store.db.bookmarks = store.db.bookmarks.filter(
      (b) => b.userId !== targetId && !removedPostIds.has(b.postId),
    );
    store.db.comments = store.db.comments.filter(
      (c) => c.authorId !== targetId && !removedPostIds.has(c.postId),
    );
    store.db.follows = store.db.follows.filter(
      (f) => f.followerId !== targetId && f.followingId !== targetId,
    );
    store.db.blocks = store.db.blocks.filter(
      (b) => b.blockerId !== targetId && b.blockedId !== targetId,
    );
    store.db.stories = store.db.stories.filter((s) => s.authorId !== targetId);
    store.db.storyArchive = store.db.storyArchive.filter((s) => s.authorId !== targetId);
    store.db.highlights = store.db.highlights.filter((h) => h.userId !== targetId);

    const nextConvs = [];
    for (const c of store.db.conversations) {
      const remaining = c.participantIds.filter((pid) => pid !== targetId);
      if ((c.isGroup && remaining.length >= 1) || (!c.isGroup && remaining.length >= 2)) {
        nextConvs.push({ ...c, participantIds: remaining });
      }
    }
    store.db.conversations = nextConvs;
    const validConvIds = new Set(nextConvs.map((c) => c.id));
    store.db.messages = store.db.messages.filter(
      (m) => m.senderId !== targetId && validConvIds.has(m.conversationId),
    );

    store.db.notifications = store.db.notifications.filter(
      (n) =>
        n.recipientId !== targetId &&
        n.actorId !== targetId &&
        !removedPostIds.has(n.entityId || ''),
    );
    store.db.reports = store.db.reports.filter(
      (r) =>
        r.reporterId !== targetId &&
        r.targetUserId !== targetId &&
        !(r.targetType === 'user' && r.targetId === targetId),
    );
    store.db.sessions = store.db.sessions.filter((s) => s.userId !== targetId);
    store.db.resetTokens = store.db.resetTokens.filter((t) => t.userId !== targetId);
    store.db.emailVerifyTokens = store.db.emailVerifyTokens.filter((t) => t.userId !== targetId);

    store.save();
    res.json({ ok: true, deletedUserId: targetId });
  });

  app.post('/api/admin/users/:id/role', requireSuperAdmin, (req: AuthedRequest, res) => {
    const target = store.db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const role = req.body?.role;
    if (role !== 'user' && role !== 'moderator' && role !== 'admin') {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }
    if (target.id === req.currentUser!.id && role !== 'admin') {
      res.status(400).json({ error: 'You cannot demote yourself from Super Admin.' });
      return;
    }
    if (!isSuperAdminEmail(target.email) && role === 'admin') {
      res.status(403).json({ error: 'Only the platform owner can hold Super Admin role.' });
      return;
    }
    target.role = role;
    store.save();
    res.json({ user: store.toPublicUser(target) });
  });

  app.post('/api/admin/users/:id/verify', requireSuperAdmin, (req, res) => {
    const target = store.db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    target.isVerified = Boolean(req.body?.isVerified);
    store.save();
    res.json({ user: store.toPublicUser(target) });
  });

  app.get('/api/admin/reports', requireSuperAdmin, (_req, res) => {
    const reports = store.db.reports.map((r) => {
      const reporter = store.db.users.find((u) => u.id === r.reporterId);
      return {
        ...r,
        reporter: reporter ? store.toPublicUser(reporter) : undefined,
      };
    });
    res.json({ reports });
  });

  app.post('/api/admin/reports/:id/resolve', requireSuperAdmin, (req: AuthedRequest, res) => {
    const report = store.db.reports.find((r) => r.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    const { action, note } = req.body ?? {};
    if (action !== 'dismissed' && action !== 'action_taken') {
      res.status(400).json({ error: 'Invalid resolution action.' });
      return;
    }

    if (action === 'action_taken') {
      if (report.targetType === 'post') {
        deletePostCascade(report.targetId);
      } else if (report.targetType === 'comment') {
        store.db.comments = store.db.comments.filter((c) => c.id !== report.targetId);
      } else if (report.targetType === 'user') {
        const u = store.db.users.find((usr) => usr.id === report.targetId);
        if (u && !isSuperAdminEmail(u.email)) {
          u.status = 'suspended';
          u.suspensionDays = 7;
          u.suspendedUntil = computeSuspensionExpiry(7);
          u.strikesCount += 1;
          store.db.sessions = store.db.sessions.filter((s) => s.userId !== u.id);
        }
      }
      if (report.targetUserId) {
        const offending = store.db.users.find((u) => u.id === report.targetUserId);
        if (offending && !isSuperAdminEmail(offending.email)) {
          offending.strikesCount += 1;
        }
      }
    }

    report.status = action;
    report.resolvedBy = req.currentUser!.username;
    report.resolutionNote = typeof note === 'string' ? note.trim().slice(0, 200) : '';
    report.resolvedAt = Date.now();
    store.save();
    res.json({ report });
  });

  app.get('/api/admin/posts', requireSuperAdmin, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase().replace(/^@+/, '');
    const posts = [...store.db.posts]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((p) => hydratePost(p))
      .filter((p): p is PostItem => p !== null)
      .filter(
        (p) =>
          !q ||
          p.author.username.includes(q) ||
          p.author.fullName.toLowerCase().includes(q) ||
          p.caption.toLowerCase().includes(q) ||
          p.hashtags.some((t) => t.includes(q)),
      );
    res.json({ posts });
  });

  app.delete('/api/admin/posts/:id', requireSuperAdmin, (req, res) => {
    const deleted = deletePostCascade(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }
    store.save();
    res.json({ ok: true, deletedPostId: req.params.id });
  });

  app.patch('/api/admin/settings', requireSuperAdmin, (req, res) => {
    const s = req.body ?? {};
    if (typeof s.maxShortVideoSeconds === 'number' && s.maxShortVideoSeconds >= 10 && s.maxShortVideoSeconds <= 180) {
      store.db.settings.maxShortVideoSeconds = Math.round(s.maxShortVideoSeconds);
    }
    if (typeof s.registrationOpen === 'boolean') {
      store.db.settings.registrationOpen = s.registrationOpen;
    }
    if (typeof s.autoVerifyMinFollowers === 'number' && s.autoVerifyMinFollowers >= 0) {
      store.db.settings.autoVerifyMinFollowers = Math.round(s.autoVerifyMinFollowers);
    }
    if (typeof s.autoVerifyMinPosts === 'number' && s.autoVerifyMinPosts >= 0) {
      store.db.settings.autoVerifyMinPosts = Math.round(s.autoVerifyMinPosts);
    }
    if (typeof s.autoVerifyMinEngagement === 'number' && s.autoVerifyMinEngagement >= 0) {
      store.db.settings.autoVerifyMinEngagement = Math.round(s.autoVerifyMinEngagement);
    }
    if (typeof s.maintenanceBanner === 'string') {
      store.db.settings.maintenanceBanner = s.maintenanceBanner.trim().slice(0, 160);
    }
    store.save();
    res.json({ settings: store.db.settings });
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));
  return app;
}

export async function startServer() {
  const app = createApp();
  // Vite / Static Frontend Hosting
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // HMR is disabled in this environment; stub /@vite/client so browsers
    // do not open unreachable WebSocket connections to port 24678.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DAB UP server running at http://localhost:${PORT}`);
  });
}
