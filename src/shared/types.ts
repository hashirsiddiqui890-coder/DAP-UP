export type UserRole = 'user' | 'moderator' | 'admin';
export type AccountStatus = 'active' | 'suspended' | 'banned';
export type PostKind = 'photo' | 'video' | 'short';
export type FeedMode = 'forYou' | 'following';
export type ReportTargetType = 'user' | 'post' | 'comment' | 'message';
export type ReportStatus = 'open' | 'dismissed' | 'action_taken';

export interface NotificationPreferences {
  likes: boolean;
  comments: boolean;
  follows: boolean;
  mentions: boolean;
  stories: boolean;
  messages: boolean;
  pushEnabled: boolean;
}

export interface UserPublic {
  id: string;
  username: string;
  fullName: string;
  bio: string;
  avatarUrl: string;
  isVerified: boolean;
  emailVerified: boolean;
  role: UserRole;
  status: AccountStatus;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  interests: string[];
  createdAt: number;
  lastActiveAt: number;
  suspendedUntil?: number | null;
  suspensionDays?: number | null;
  isOnline?: boolean;
  isFollowing?: boolean;
  isBlocked?: boolean;
}

export interface UserSelf extends UserPublic {
  email: string;
  dob: string;
  notificationPrefs: NotificationPreferences;
  strikesCount: number;
}

export interface PostItem {
  id: string;
  authorId: string;
  author: UserPublic;
  kind: PostKind;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string;
  hashtags: string[];
  durationSec?: number;
  likesCount: number;
  commentsCount: number;
  bookmarksCount: number;
  sharesCount: number;
  viewsCount: number;
  isLiked: boolean;
  isBookmarked: boolean;
  isSample?: boolean;
  createdAt: number;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  author: UserPublic;
  text: string;
  createdAt: number;
}

export interface StoryItem {
  id: string;
  authorId: string;
  author: UserPublic;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string;
  reactions: Array<{ userId: string; emoji: string; createdAt: number }>;
  viewerIds: string[];
  viewersCount: number;
  isViewed: boolean;
  createdAt: number;
  expiresAt: number;
}

export interface HighlightItem {
  id: string;
  userId: string;
  title: string;
  coverUrl: string;
  storyIds: string[];
  stories: Array<{
    id: string;
    mediaUrl: string;
    mediaType: 'image' | 'video';
    caption: string;
    createdAt: number;
  }>;
  createdAt: number;
}

export interface DirectMessage {
  id: string;
  conversationId: string;
  senderId: string;
  sender?: UserPublic;
  type: 'text' | 'image' | 'video' | 'voice';
  text: string;
  mediaUrl?: string;
  readBy: string[];
  createdAt: number;
}

export interface ConversationItem {
  id: string;
  isGroup: boolean;
  title: string;
  participantIds: string[];
  participants: UserPublic[];
  lastMessage?: DirectMessage | null;
  unreadCount: number;
  typingUserIds: string[];
  updatedAt: number;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  actorId: string;
  actor: UserPublic;
  type: 'like' | 'comment' | 'follow' | 'mention' | 'story_reply' | 'story_reaction' | 'message' | 'verification';
  entityId?: string;
  message: string;
  read: boolean;
  createdAt: number;
}

export interface ReportItem {
  id: string;
  reporterId: string;
  reporter?: UserPublic;
  targetType: ReportTargetType;
  targetId: string;
  targetUserId?: string;
  targetPreview?: string;
  reason: string;
  status: ReportStatus;
  resolvedBy?: string;
  resolutionNote?: string;
  createdAt: number;
  resolvedAt?: number;
}

export interface PlatformSettings {
  maxShortVideoSeconds: number;
  registrationOpen: boolean;
  autoVerifyMinFollowers: number;
  autoVerifyMinPosts: number;
  autoVerifyMinEngagement: number;
  maintenanceBanner: string;
}

export interface VerificationCheck {
  key: string;
  label: string;
  passed: boolean;
  current: string | number;
  target: string | number;
}

export interface VerificationEvaluation {
  eligible: boolean;
  alreadyVerified: boolean;
  score: number;
  checks: VerificationCheck[];
}

export interface AdminStats {
  totalUsers: number;
  activeUsers24h: number;
  suspendedUsers: number;
  bannedUsers: number;
  verifiedUsers: number;
  totalPosts: number;
  totalShorts: number;
  totalComments: number;
  totalLikes: number;
  openReports: number;
  firebaseConfigured: boolean;
}
