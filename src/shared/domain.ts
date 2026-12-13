import type {
  AccountStatus,
  FeedMode,
  PlatformSettings,
  PostItem,
  StoryItem,
  UserSelf,
  VerificationCheck,
  VerificationEvaluation,
} from './types';

export const SUPER_ADMIN_EMAIL = 'hashirsiddiqui890@gmail.com';

export function isSuperAdminEmail(email?: string | null): boolean {
  return typeof email === 'string' && email.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

export function isSuperAdminUser(
  user?: { email?: string | null; role?: string } | null,
): boolean {
  return Boolean(user && user.role === 'admin' && isSuperAdminEmail(user.email));
}

export function computeSuspensionExpiry(days: number, now = Date.now()): number {
  const safeDays = Number.isFinite(days) ? Math.max(1, Math.min(365, Math.round(days))) : 1;
  return now + safeDays * 24 * 60 * 60 * 1000;
}

export function isSuspensionActive(
  status: AccountStatus,
  suspendedUntil?: number | null,
  now = Date.now(),
): boolean {
  if (status !== 'suspended') return false;
  if (typeof suspendedUntil === 'number' && suspendedUntil > 0) {
    return now < suspendedUntil;
  }
  return true;
}

export function formatRemainingSuspension(
  suspendedUntil?: number | null,
  now = Date.now(),
): string {
  if (typeof suspendedUntil !== 'number' || suspendedUntil <= 0) {
    return 'suspended';
  }
  const diffMs = Math.max(0, suspendedUntil - now);
  if (diffMs <= 0) return 'expired';
  const totalHours = Math.ceil(diffMs / (1000 * 60 * 60));
  if (totalHours < 24) {
    return `${totalHours} ${totalHours === 1 ? 'hour' : 'hours'} remaining`;
  }
  const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return `${days} ${days === 1 ? 'day' : 'days'} remaining`;
}

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'dabup',
  'support',
  'help',
  'settings',
  'explore',
  'reels',
  'shorts',
  'messages',
  'notifications',
  'profile',
  'login',
  'register',
  'api',
  'uploads',
  'moderator',
  'system',
]);

export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase().replace(/^@+/, '');
}

export function validateUsername(raw: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeUsername(raw);
  if (normalized.length < 3 || normalized.length > 24) {
    return { valid: false, normalized, error: 'Username must be between 3 and 24 characters.' };
  }
  if (!/^[a-z0-9._]+$/.test(normalized)) {
    return { valid: false, normalized, error: 'Username can only contain letters, numbers, dots, and underscores.' };
  }
  if (normalized.startsWith('.') || normalized.endsWith('.')) {
    return { valid: false, normalized, error: 'Username cannot start or end with a period.' };
  }
  if (normalized.includes('..')) {
    return { valid: false, normalized, error: 'Username cannot contain consecutive periods.' };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return { valid: false, normalized, error: 'That username is reserved.' };
  }
  return { valid: true, normalized };
}

export function validateEmail(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed) && trimmed.length <= 254;
}

export function validatePassword(password: string): { valid: boolean; error?: string } {
  if (typeof password !== 'string' || password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password cannot exceed 128 characters.' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return { valid: false, error: 'Password must include at least one letter and one number.' };
  }
  return { valid: true };
}

export function validateAgeFromDob(
  dob: string,
  minAge = 13,
  referenceDate = new Date(),
): { valid: boolean; age?: number; error?: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    return { valid: false, error: 'Please enter a valid date of birth.' };
  }
  const [y, m, d] = dob.split('-').map(Number);
  const birth = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(birth.getTime()) ||
    birth.getUTCFullYear() !== y ||
    birth.getUTCMonth() !== m - 1 ||
    birth.getUTCDate() !== d
  ) {
    return { valid: false, error: 'Invalid calendar date.' };
  }

  let age = referenceDate.getUTCFullYear() - y;
  const monthDiff = referenceDate.getUTCMonth() - (m - 1);
  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getUTCDate() < d)) {
    age--;
  }

  if (age < minAge) {
    return { valid: false, age, error: `You must be at least ${minAge} years old to join DAB UP.` };
  }
  if (age > 120) {
    return { valid: false, age, error: 'Please verify your birth year.' };
  }
  return { valid: true, age };
}

export function extractHashtags(text: string): string[] {
  const matches = text.match(/#([a-zA-Z0-9_]{2,32})/g) || [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of matches) {
    const clean = raw.slice(1).toLowerCase();
    if (!seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
    if (result.length >= 15) break;
  }
  return result;
}

export function extractMentions(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9._]{3,24})/g) || [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of matches) {
    const clean = raw.slice(1).toLowerCase();
    if (!seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
    if (result.length >= 15) break;
  }
  return result;
}

export function isStoryExpired(story: Pick<StoryItem, 'expiresAt'>, now = Date.now()): boolean {
  return story.expiresAt <= now;
}

export interface RankingContext {
  followingIds: Set<string>;
  blockedIds: Set<string>;
  userInterests: Set<string>;
  likedPostTags: Set<string>;
  now?: number;
}

export function scorePostForUser(post: PostItem, ctx: RankingContext): number {
  const now = ctx.now ?? Date.now();
  const hoursOld = Math.max(0, (now - post.createdAt) / (1000 * 60 * 60));
  const decay = 1 / Math.pow(hoursOld + 2, 1.35);

  const engagement =
    post.likesCount * 2.2 +
    post.commentsCount * 3.5 +
    post.bookmarksCount * 4 +
    post.sharesCount * 3 +
    post.viewsCount * 0.08;

  let affinity = 0;
  if (ctx.followingIds.has(post.authorId)) {
    affinity += 28;
  }
  for (const tag of post.hashtags) {
    if (ctx.userInterests.has(tag)) affinity += 16;
    if (ctx.likedPostTags.has(tag)) affinity += 12;
  }

  const verifiedBonus = post.author.isVerified ? 4 : 0;
  return (10 + engagement + affinity + verifiedBonus) * decay;
}

export function rankForYouPosts(posts: PostItem[], ctx: RankingContext): PostItem[] {
  return posts
    .filter(
      (p) =>
        !ctx.blockedIds.has(p.authorId) &&
        p.author.status === 'active',
    )
    .map((post) => ({ post, score: scorePostForUser(post, ctx) }))
    .sort((a, b) => b.score - a.score || b.post.createdAt - a.post.createdAt)
    .map((entry) => entry.post);
}

export function evaluateVerificationEligibility(
  user: Pick<UserSelf, 'emailVerified' | 'bio' | 'avatarUrl' | 'followersCount' | 'postsCount' | 'isVerified' | 'strikesCount' | 'status'>,
  totalEngagement: number,
  settings: Pick<PlatformSettings, 'autoVerifyMinFollowers' | 'autoVerifyMinPosts' | 'autoVerifyMinEngagement'>,
): VerificationEvaluation {
  const hasCompleteProfile = user.bio.trim().length >= 12 && user.avatarUrl.trim().length > 0;
  const cleanStanding = user.strikesCount === 0 && user.status === 'active';

  const checks: VerificationCheck[] = [
    {
      key: 'email_verified',
      label: 'Email address verified',
      passed: user.emailVerified,
      current: user.emailVerified ? 'Verified' : 'Pending',
      target: 'Verified',
    },
    {
      key: 'profile_complete',
      label: 'Complete profile (avatar & 12+ char bio)',
      passed: hasCompleteProfile,
      current: hasCompleteProfile ? 'Complete' : 'Incomplete',
      target: 'Complete',
    },
    {
      key: 'followers',
      label: `Minimum ${settings.autoVerifyMinFollowers} followers`,
      passed: user.followersCount >= settings.autoVerifyMinFollowers,
      current: user.followersCount,
      target: settings.autoVerifyMinFollowers,
    },
    {
      key: 'posts',
      label: `At least ${settings.autoVerifyMinPosts} published posts`,
      passed: user.postsCount >= settings.autoVerifyMinPosts,
      current: user.postsCount,
      target: settings.autoVerifyMinPosts,
    },
    {
      key: 'engagement',
      label: `Community engagement (${settings.autoVerifyMinEngagement}+ likes & comments)`,
      passed: totalEngagement >= settings.autoVerifyMinEngagement,
      current: totalEngagement,
      target: settings.autoVerifyMinEngagement,
    },
    {
      key: 'standing',
      label: 'Clean safety standing (0 strikes)',
      passed: cleanStanding,
      current: user.strikesCount === 0 ? 'Clean' : `${user.strikesCount} strikes`,
      target: 'Clean',
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  const eligible = checks.every((c) => c.passed);

  return {
    eligible,
    alreadyVerified: user.isVerified,
    score,
    checks,
  };
}

export function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  const diffWeek = Math.floor(diffDay / 7);
  if (diffWeek < 5) return `${diffWeek}w`;
  return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function isEligibleHomeLeadReel(
  item: PostItem,
  feedMode: FeedMode,
  currentUserId?: string | null,
): boolean {
  if (item.kind !== 'short') return false;
  if (item.mediaType !== 'video') return false;
  if (!item.mediaUrl || item.mediaUrl.trim().length === 0) return false;
  if (item.author.status !== 'active') return false;
  if (feedMode === 'following') {
    if (currentUserId && item.authorId === currentUserId) return true;
    return Boolean(item.author.isFollowing);
  }
  return true;
}

export function selectHomeFeedWithLeadReel(
  posts: PostItem[],
  reels: PostItem[],
  feedMode: FeedMode,
  currentUserId?: string | null,
): { leadReel: PostItem | null; feedPosts: PostItem[] } {
  const leadReel =
    reels.find((r) => isEligibleHomeLeadReel(r, feedMode, currentUserId)) ||
    posts.find((p) => isEligibleHomeLeadReel(p, feedMode, currentUserId)) ||
    null;

  if (!leadReel) {
    return { leadReel: null, feedPosts: posts };
  }

  return {
    leadReel,
    feedPosts: posts.filter((p) => p.id !== leadReel.id),
  };
}
