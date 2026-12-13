import test from 'node:test';
import assert from 'node:assert/strict';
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
  rankForYouPosts,
  selectHomeFeedWithLeadReel,
  validateAgeFromDob,
  validateEmail,
  validatePassword,
  validateUsername,
} from './domain';
import type { PostItem } from './types';

test('validateUsername enforces format, length, and reserved names', () => {
  assert.equal(validateUsername('@Kael_Vance').valid, true);
  assert.equal(validateUsername('@Kael_Vance').normalized, 'kael_vance');
  assert.equal(validateUsername('ab').valid, false);
  assert.equal(validateUsername('.badstart').valid, false);
  assert.equal(validateUsername('bad..dots').valid, false);
  assert.equal(validateUsername('admin').valid, false);
  assert.equal(validateUsername('bad handle!').valid, false);
});

test('validateAgeFromDob enforces minimum age 13 and valid calendar dates', () => {
  const ref = new Date('2026-12-11T00:00:00Z');
  assert.equal(validateAgeFromDob('2000-05-15', 13, ref).valid, true);
  assert.equal(validateAgeFromDob('2013-12-11', 13, ref).valid, true);
  assert.equal(validateAgeFromDob('2014-01-01', 13, ref).valid, false);
  assert.equal(validateAgeFromDob('2005-02-30', 13, ref).valid, false);
});

test('validateEmail and validatePassword enforce security baselines', () => {
  assert.equal(validateEmail('creator@dabup.app'), true);
  assert.equal(validateEmail('not-an-email'), false);
  assert.equal(validatePassword('DabUp2026').valid, true);
  assert.equal(validatePassword('short1').valid, false);
  assert.equal(validatePassword('onlyletters').valid, false);
});

test('extractHashtags and extractMentions deduplicate and normalize', () => {
  const text = 'Shooting #Analog #analog #Night_City with @Nova_Sound and @nova_sound!';
  assert.deepEqual(extractHashtags(text), ['analog', 'night_city']);
  assert.deepEqual(extractMentions(text), ['nova_sound']);
});

test('isStoryExpired strictly hides stories at or past 24h expiration', () => {
  const now = 1_700_000_000_000;
  assert.equal(isStoryExpired({ expiresAt: now + 1000 }, now), false);
  assert.equal(isStoryExpired({ expiresAt: now }, now), true);
  assert.equal(isStoryExpired({ expiresAt: now - 5000 }, now), true);
});

test('rankForYouPosts prioritizes interest/follow affinity and excludes blocked or suspended authors', () => {
  const now = 1_700_000_000_000;
  const makePost = (overrides: Partial<PostItem>): PostItem => ({
    id: 'p1',
    authorId: 'u1',
    author: {
      id: 'u1',
      username: 'u1',
      fullName: 'User One',
      bio: '',
      avatarUrl: '',
      isVerified: false,
      emailVerified: true,
      role: 'user',
      status: 'active',
      followersCount: 10,
      followingCount: 5,
      postsCount: 2,
      interests: [],
      createdAt: now - 100000,
      lastActiveAt: now,
    },
    kind: 'photo',
    mediaUrl: '',
    mediaType: 'image',
    caption: 'Test',
    hashtags: [],
    likesCount: 0,
    commentsCount: 0,
    bookmarksCount: 0,
    sharesCount: 0,
    viewsCount: 0,
    isLiked: false,
    isBookmarked: false,
    createdAt: now - 3600_000,
    ...overrides,
  });

  const lowPost = makePost({ id: 'low', authorId: 'u2', likesCount: 1 });
  const highPost = makePost({
    id: 'high',
    authorId: 'u3',
    hashtags: ['synth'],
    likesCount: 25,
    commentsCount: 8,
  });
  const blockedPost = makePost({ id: 'blocked', authorId: 'u_blocked', likesCount: 999 });

  const ranked = rankForYouPosts([lowPost, blockedPost, highPost], {
    followingIds: new Set(['u3']),
    blockedIds: new Set(['u_blocked']),
    userInterests: new Set(['synth']),
    likedPostTags: new Set(),
    now,
  });

  assert.deepEqual(
    ranked.map((p) => p.id),
    ['high', 'low'],
  );
});

test('evaluateVerificationEligibility requires all authenticity, engagement, and clean standing checks', () => {
  const settings = {
    autoVerifyMinFollowers: 3,
    autoVerifyMinPosts: 2,
    autoVerifyMinEngagement: 5,
  };

  const incomplete = evaluateVerificationEligibility(
    {
      emailVerified: false,
      bio: 'hi',
      avatarUrl: '',
      followersCount: 1,
      postsCount: 0,
      isVerified: false,
      strikesCount: 0,
      status: 'active',
    },
    2,
    settings,
  );
  assert.equal(incomplete.eligible, false);
  assert.ok(incomplete.score < 100);

  const complete = evaluateVerificationEligibility(
    {
      emailVerified: true,
      bio: 'Audio producer & photographer based in Tokyo.',
      avatarUrl: '/uploads/a.jpg',
      followersCount: 5,
      postsCount: 3,
      isVerified: false,
      strikesCount: 0,
      status: 'active',
    },
    12,
    settings,
  );
  assert.equal(complete.eligible, true);
  assert.equal(complete.score, 100);
});

test('isSuperAdminUser strictly restricts Super Admin access to Hashir Siddiqui', () => {
  assert.equal(isSuperAdminEmail('hashirsiddiqui890@gmail.com'), true);
  assert.equal(isSuperAdminEmail('HashirSiddiqui890@gmail.com '), true);
  assert.equal(isSuperAdminEmail('someone@gmail.com'), false);

  assert.equal(isSuperAdminUser({ email: 'hashirsiddiqui890@gmail.com', role: 'admin' }), true);
  assert.equal(isSuperAdminUser({ email: 'other@gmail.com', role: 'admin' }), false);
  assert.equal(isSuperAdminUser({ email: 'hashirsiddiqui890@gmail.com', role: 'user' }), false);
});

test('timed suspension computes expiry and auto-expires once duration elapses', () => {
  const now = 1_700_000_000_000;
  const expiry = computeSuspensionExpiry(5, now);
  assert.equal(expiry, now + 5 * 24 * 60 * 60 * 1000);

  assert.equal(isSuspensionActive('suspended', expiry, now + 1000), true);
  assert.equal(isSuspensionActive('suspended', expiry, expiry), false);
  assert.equal(isSuspensionActive('suspended', expiry, expiry + 60_000), false);
  assert.equal(isSuspensionActive('active', expiry, now), false);

  assert.equal(formatRemainingSuspension(expiry, now), '5 days remaining');
  assert.equal(formatRemainingSuspension(now + 3 * 60 * 60 * 1000, now), '3 hours remaining');
});

test('selectHomeFeedWithLeadReel picks one eligible reel, respects following feed, and avoids duplication', () => {
  const now = 1_700_000_000_000;
  const makeItem = (overrides: Partial<PostItem>): PostItem => ({
    id: 'p1',
    authorId: 'u1',
    author: {
      id: 'u1',
      username: 'creator1',
      fullName: 'Creator One',
      bio: '',
      avatarUrl: '',
      isVerified: false,
      emailVerified: true,
      role: 'user',
      status: 'active',
      followersCount: 10,
      followingCount: 5,
      postsCount: 2,
      interests: [],
      isFollowing: false,
      createdAt: now - 100000,
      lastActiveAt: now,
    },
    kind: 'photo',
    mediaUrl: '/uploads/photo.jpg',
    mediaType: 'image',
    caption: 'Test',
    hashtags: [],
    likesCount: 0,
    commentsCount: 0,
    bookmarksCount: 0,
    sharesCount: 0,
    viewsCount: 0,
    isLiked: false,
    isBookmarked: false,
    createdAt: now - 3600_000,
    ...overrides,
  });

  const post1 = makeItem({ id: 'post_1', kind: 'photo' });
  const post2 = makeItem({ id: 'post_2', kind: 'video', mediaUrl: '/uploads/vid.mp4', mediaType: 'video' });
  const reelUnfollowed = makeItem({
    id: 'reel_1',
    authorId: 'u_other',
    kind: 'short',
    mediaType: 'video',
    mediaUrl: '/uploads/reel1.mp4',
  });
  const reelFollowed = makeItem({
    id: 'reel_2',
    authorId: 'u_followed',
    author: {
      ...makeItem({}).author,
      id: 'u_followed',
      username: 'followed_creator',
      isFollowing: true,
    },
    kind: 'short',
    mediaType: 'video',
    mediaUrl: '/uploads/reel2.mp4',
  });

  // For You selects first eligible reel and leaves posts intact
  const forYou = selectHomeFeedWithLeadReel([post1, post2], [reelUnfollowed, reelFollowed], 'forYou', 'me');
  assert.equal(forYou.leadReel?.id, 'reel_1');
  assert.deepEqual(
    forYou.feedPosts.map((p) => p.id),
    ['post_1', 'post_2'],
  );

  // Following skips unfollowed reel and picks followed creator's reel
  const following = selectHomeFeedWithLeadReel([post1, post2], [reelUnfollowed, reelFollowed], 'following', 'me');
  assert.equal(following.leadReel?.id, 'reel_2');
  assert.deepEqual(
    following.feedPosts.map((p) => p.id),
    ['post_1', 'post_2'],
  );

  // No duplication if lead reel also existed in posts list
  const deduped = selectHomeFeedWithLeadReel([reelUnfollowed, post1], [reelUnfollowed], 'forYou', 'me');
  assert.equal(deduped.leadReel?.id, 'reel_1');
  assert.deepEqual(
    deduped.feedPosts.map((p) => p.id),
    ['post_1'],
  );

  // Following with only unfollowed reel returns null leadReel and keeps feedPosts intact
  const noEligible = selectHomeFeedWithLeadReel([post1], [reelUnfollowed], 'following', 'me');
  assert.equal(noEligible.leadReel, null);
  assert.deepEqual(
    noEligible.feedPosts.map((p) => p.id),
    ['post_1'],
  );
});
