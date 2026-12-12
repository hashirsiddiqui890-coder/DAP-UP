import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { isSuperAdminEmail, isSuspensionActive } from '../src/shared/domain.js';
import type {
  AccountStatus,
  NotificationItem,
  NotificationPreferences,
  PlatformSettings,
  PostKind,
  ReportItem,
  UserPublic,
  UserRole,
  UserSelf,
} from '../src/shared/types.js';

export interface StoredUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  dob: string;
  passwordHash: string;
  bio: string;
  avatarUrl: string;
  isVerified: boolean;
  emailVerified: boolean;
  role: UserRole;
  status: AccountStatus;
  interests: string[];
  strikesCount: number;
  notificationPrefs: NotificationPreferences;
  createdAt: number;
  lastActiveAt: number;
  suspendedUntil?: number | null;
  suspensionDays?: number | null;
}

export interface StoredPost {
  id: string;
  authorId: string;
  kind: PostKind;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string;
  hashtags: string[];
  durationSec?: number;
  sharesCount: number;
  viewsCount: number;
  isSample?: boolean;
  createdAt: number;
}

export interface StoredComment {
  id: string;
  postId: string;
  authorId: string;
  text: string;
  createdAt: number;
}

export interface StoredStory {
  id: string;
  authorId: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string;
  reactions: Array<{ userId: string; emoji: string; createdAt: number }>;
  viewerIds: string[];
  createdAt: number;
  expiresAt: number;
}

export interface StoredHighlight {
  id: string;
  userId: string;
  title: string;
  coverUrl: string;
  stories: Array<{
    id: string;
    mediaUrl: string;
    mediaType: 'image' | 'video';
    caption: string;
    createdAt: number;
  }>;
  createdAt: number;
}

export interface StoredConversation {
  id: string;
  isGroup: boolean;
  title: string;
  participantIds: string[];
  updatedAt: number;
}

export interface StoredMessage {
  id: string;
  conversationId: string;
  senderId: string;
  type: 'text' | 'image' | 'video' | 'voice';
  text: string;
  mediaUrl?: string;
  readBy: string[];
  createdAt: number;
}

export interface StoredSession {
  id: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

export interface StoredResetToken {
  tokenHash: string;
  userId: string;
  expiresAt: number;
}

export interface DatabaseState {
  users: StoredUser[];
  follows: Array<{ followerId: string; followingId: string; createdAt: number }>;
  blocks: Array<{ blockerId: string; blockedId: string; createdAt: number }>;
  posts: StoredPost[];
  likes: Array<{ postId: string; userId: string; createdAt: number }>;
  bookmarks: Array<{ postId: string; userId: string; createdAt: number }>;
  comments: StoredComment[];
  stories: StoredStory[];
  storyArchive: StoredStory[];
  highlights: StoredHighlight[];
  conversations: StoredConversation[];
  messages: StoredMessage[];
  notifications: NotificationItem[];
  reports: ReportItem[];
  sessions: StoredSession[];
  resetTokens: StoredResetToken[];
  resetDeliveries?: Array<{ requester: string; sentAt: number }>;
  emailVerifyTokens: Array<{ tokenHash: string; userId: string; expiresAt: number }>;
  adminClaimed: boolean;
  adminPasscodeHash: string | null;
  settings: PlatformSettings;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'dabup-db.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const DEFAULT_PREFS: NotificationPreferences = {
  likes: true,
  comments: true,
  follows: true,
  mentions: true,
  stories: true,
  messages: true,
  pushEnabled: false,
};

const DEMO_USER_IDS = new Set(['usr_kael', 'usr_nova', 'usr_tomas']);

function isDemoAccount(user: Pick<StoredUser, 'id' | 'email'>): boolean {
  return DEMO_USER_IDS.has(user.id) || user.email.toLowerCase().endsWith('@dabup.example');
}

export function createInitialState(): DatabaseState {
  return {
    users: [],
    follows: [],
    blocks: [],
    posts: [],
    likes: [],
    bookmarks: [],
    comments: [],
    stories: [],
    storyArchive: [],
    highlights: [],
    conversations: [],
    messages: [],
    notifications: [],
    reports: [],
    sessions: [],
    resetTokens: [],
    emailVerifyTokens: [],
    adminClaimed: true,
    adminPasscodeHash: null,
    settings: {
      maxShortVideoSeconds: 60,
      registrationOpen: true,
      autoVerifyMinFollowers: 3,
      autoVerifyMinPosts: 2,
      autoVerifyMinEngagement: 5,
      maintenanceBanner: '',
    },
  };
}

class DataStore {
  private localState?: DatabaseState;
  private readonly requests = new AsyncLocalStorage<{ state: DatabaseState; dirty: boolean }>();

  withDatabase<T>(state: DatabaseState, run: (snapshot: { state: DatabaseState; dirty: boolean }) => T): T {
    const snapshot = { state, dirty: false };
    return this.requests.run(snapshot, () => run(snapshot));
  }

  private get state(): DatabaseState {
    const snapshot = this.requests.getStore();
    if (snapshot) return snapshot.state;
    if (process.env.VERCEL === '1') throw new Error('Database request context is unavailable.');
    if (!this.localState) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      this.localState = this.load();
    }
    return this.localState;
  }
  private onlineUsers = new Map<string, number>();
  private typingMap = new Map<string, Map<string, number>>();

  private load(): DatabaseState {
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.posts)) {
          let dirty = false;
          if (!Array.isArray(parsed.storyArchive)) {
            parsed.storyArchive = [];
            dirty = true;
          }

          const removedIds = new Set<string>(DEMO_USER_IDS);
          for (const u of parsed.users) {
            if (isDemoAccount(u)) {
              removedIds.add(u.id);
            }
          }

          const beforeUsers = parsed.users.length;
          parsed.users = parsed.users.filter((u) => !removedIds.has(u.id));
          if (parsed.users.length !== beforeUsers) dirty = true;

          if (removedIds.size > 0) {
            const validIds = new Set(parsed.users.map((u) => u.id));
            const cleanByIds = <T>(list: T[], keep: (item: T) => boolean): T[] => {
              const filtered = list.filter(keep);
              if (filtered.length !== list.length) dirty = true;
              return filtered;
            };

            parsed.follows = cleanByIds(
              parsed.follows || [],
              (f) => validIds.has(f.followerId) && validIds.has(f.followingId),
            );
            parsed.blocks = cleanByIds(
              parsed.blocks || [],
              (b) => validIds.has(b.blockerId) && validIds.has(b.blockedId),
            );
            parsed.posts = cleanByIds(parsed.posts || [], (p) => validIds.has(p.authorId));
            const validPostIds = new Set(parsed.posts.map((p) => p.id));

            parsed.likes = cleanByIds(
              parsed.likes || [],
              (l) => validIds.has(l.userId) && validPostIds.has(l.postId),
            );
            parsed.bookmarks = cleanByIds(
              parsed.bookmarks || [],
              (b) => validIds.has(b.userId) && validPostIds.has(b.postId),
            );
            parsed.comments = cleanByIds(
              parsed.comments || [],
              (c) => validIds.has(c.authorId) && validPostIds.has(c.postId),
            );
            parsed.stories = cleanByIds(parsed.stories || [], (s) => validIds.has(s.authorId));
            parsed.storyArchive = cleanByIds(
              parsed.storyArchive || [],
              (s) => validIds.has(s.authorId),
            );
            parsed.highlights = cleanByIds(
              parsed.highlights || [],
              (h) => validIds.has(h.userId),
            );

            const nextConvs: StoredConversation[] = [];
            for (const c of parsed.conversations || []) {
              if (c.id === 'conv_kael_nova' || c.id === 'conv_creators_collective') {
                dirty = true;
                continue;
              }
              const remainingParticipants = c.participantIds.filter((pid) => validIds.has(pid));
              if (remainingParticipants.length !== c.participantIds.length) {
                dirty = true;
              }
              if ((c.isGroup && remainingParticipants.length >= 1) || (!c.isGroup && remainingParticipants.length >= 2)) {
                nextConvs.push({ ...c, participantIds: remainingParticipants });
              } else {
                dirty = true;
              }
            }
            parsed.conversations = nextConvs;
            const validConvIds = new Set(nextConvs.map((c) => c.id));
            parsed.messages = cleanByIds(
              parsed.messages || [],
              (m) => validConvIds.has(m.conversationId) && validIds.has(m.senderId),
            );
            parsed.notifications = cleanByIds(
              parsed.notifications || [],
              (n) => validIds.has(n.recipientId) && validIds.has(n.actorId),
            );
            parsed.reports = cleanByIds(parsed.reports || [], (r) => validIds.has(r.reporterId));
            parsed.sessions = cleanByIds(parsed.sessions || [], (s) => validIds.has(s.userId));
            parsed.resetTokens = cleanByIds(parsed.resetTokens || [], (t) => validIds.has(t.userId));
            parsed.emailVerifyTokens = cleanByIds(
              parsed.emailVerifyTokens || [],
              (t) => validIds.has(t.userId),
            );
          }

          for (const u of parsed.users) {
            if (isSuperAdminEmail(u.email)) {
              if (u.role !== 'admin' || !u.isVerified || u.status !== 'active') {
                u.role = 'admin';
                u.isVerified = true;
                u.status = 'active';
                u.suspendedUntil = null;
                u.suspensionDays = null;
                dirty = true;
              }
            } else if (u.role !== 'user') {
              u.role = 'user';
              dirty = true;
            }
            if (
              (u.username === 'hashirsiddiqui' || u.username === 'hashirsiddiqui890') &&
              !u.isVerified
            ) {
              u.isVerified = true;
              dirty = true;
            }
            if (u.username === 'nova_sound' && u.isVerified) {
              u.isVerified = false;
              dirty = true;
            }
            if (u.status === 'suspended' && !isSuspensionActive(u.status, u.suspendedUntil)) {
              u.status = 'active';
              u.suspendedUntil = null;
              u.suspensionDays = null;
              dirty = true;
            }
          }

          if (!parsed.adminClaimed) {
            parsed.adminClaimed = true;
            dirty = true;
          }

          if (dirty) {
            this.save(parsed);
          }
          return parsed;
        }
      } catch (err) {
        console.error('Failed to parse DAB UP database, re-initializing:', err);
      }
    }
    const initial = createInitialState();
    this.save(initial);
    return initial;
  }

  save(nextState = this.state): void {
    const snapshot = this.requests.getStore();
    if (snapshot) {
      snapshot.state = nextState;
      snapshot.dirty = true;
      return;
    }
    this.localState = nextState;
    const tmp = `${DB_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  }

  get db(): DatabaseState {
    return this.state;
  }

  markOnline(userId: string): void {
    this.onlineUsers.set(userId, Date.now());
    const user = this.state.users.find((u) => u.id === userId);
    if (user && Date.now() - user.lastActiveAt >= 60_000) {
      user.lastActiveAt = Date.now();
      if (this.requests.getStore()) this.save();
    }
  }

  isUserOnline(userId: string): boolean {
    const last = this.onlineUsers.get(userId);
    if (last && Date.now() - last < 90_000) return true;
    const user = this.state.users.find((u) => u.id === userId);
    return !!user && Date.now() - user.lastActiveAt < 5 * 60 * 1000;
  }

  setTyping(conversationId: string, userId: string, isTyping: boolean): void {
    let map = this.typingMap.get(conversationId);
    if (!map) {
      map = new Map();
      this.typingMap.set(conversationId, map);
    }
    if (isTyping) {
      map.set(userId, Date.now());
    } else {
      map.delete(userId);
    }
  }

  getTypingUsers(conversationId: string, excludeUserId?: string): string[] {
    const map = this.typingMap.get(conversationId);
    if (!map) return [];
    const now = Date.now();
    const active: string[] = [];
    for (const [uid, ts] of map.entries()) {
      if (now - ts > 6000) {
        map.delete(uid);
      } else if (uid !== excludeUserId) {
        active.push(uid);
      }
    }
    return active;
  }

  getBlockedSet(viewerId?: string): Set<string> {
    if (!viewerId) return new Set();
    const set = new Set<string>();
    for (const b of this.state.blocks) {
      if (b.blockerId === viewerId) set.add(b.blockedId);
      if (b.blockedId === viewerId) set.add(b.blockerId);
    }
    return set;
  }

  toPublicUser(user: StoredUser, viewerId?: string): UserPublic {
    const followersCount = this.state.follows.filter((f) => f.followingId === user.id).length;
    const followingCount = this.state.follows.filter((f) => f.followerId === user.id).length;
    const postsCount = this.state.posts.filter((p) => p.authorId === user.id).length;
    const isFollowing = viewerId
      ? this.state.follows.some((f) => f.followerId === viewerId && f.followingId === user.id)
      : false;
    const isBlocked = viewerId
      ? this.state.blocks.some((b) => b.blockerId === viewerId && b.blockedId === user.id)
      : false;

    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      bio: user.bio,
      avatarUrl: user.avatarUrl,
      isVerified: user.isVerified,
      emailVerified: user.emailVerified,
      role: user.role,
      status: user.status,
      followersCount,
      followingCount,
      postsCount,
      interests: user.interests,
      createdAt: user.createdAt,
      lastActiveAt: user.lastActiveAt,
      suspendedUntil: user.suspendedUntil ?? null,
      suspensionDays: user.suspensionDays ?? null,
      isOnline: this.isUserOnline(user.id),
      isFollowing,
      isBlocked,
    };
  }

  resolveExpiredSuspensions(): boolean {
    const now = Date.now();
    let changed = false;
    for (const u of this.state.users) {
      if (u.status === 'suspended' && !isSuspensionActive(u.status, u.suspendedUntil, now)) {
        u.status = 'active';
        u.suspendedUntil = null;
        u.suspensionDays = null;
        changed = true;
      }
    }
    if (changed) this.save();
    return changed;
  }

  toSelfUser(user: StoredUser): UserSelf {
    return {
      ...this.toPublicUser(user, user.id),
      email: user.email,
      dob: user.dob,
      notificationPrefs: user.notificationPrefs,
      strikesCount: user.strikesCount,
    };
  }

  cleanupExpiredStories(): boolean {
    const now = Date.now();
    const before = this.state.stories.length;
    this.state.stories = this.state.stories.filter((s) => s.expiresAt > now);
    if (this.state.stories.length !== before) {
      this.save();
      return true;
    }
    return false;
  }
}

export const store = new DataStore();
