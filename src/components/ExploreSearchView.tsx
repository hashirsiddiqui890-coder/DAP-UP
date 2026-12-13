import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Clapperboard,
  Hash,
  Heart,
  MessageCircle,
  Play,
  Search,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { playUiSound } from '../lib/sound';
import { formatCompactCount } from '../shared/domain';
import type { PostItem, UserPublic } from '../shared/types';
import { Avatar, VerifiedBadge } from './Logo';
import { EASE_SMOOTH, ExploreSkeleton, MagneticButton } from './MotionPrimitives';

interface ExploreSearchViewProps {
  initialQuery?: string;
  onSelectUser: (username: string) => void;
  onOpenReels: () => void;
  onToast: (msg: string) => void;
}

export const ExploreSearchView: React.FC<ExploreSearchViewProps> = ({
  initialQuery = '',
  onSelectUser,
  onOpenReels,
  onToast,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(true);
  const [trendingPosts, setTrendingPosts] = useState<PostItem[]>([]);
  const [trendingShorts, setTrendingShorts] = useState<PostItem[]>([]);
  const [creators, setCreators] = useState<UserPublic[]>([]);

  const [searchResults, setSearchResults] = useState<{
    users: UserPublic[];
    posts: PostItem[];
    hashtags: Array<{ tag: string; count: number }>;
  } | null>(null);

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setLoading(true);
    apiRequest<{
      trendingPosts: PostItem[];
      trendingShorts: PostItem[];
      creators: UserPublic[];
    }>('/api/explore')
      .then((res) => {
        setTrendingPosts(res.trendingPosts);
        setTrendingShorts(res.trendingShorts);
        setCreators(res.creators);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const clean = query.trim();
    if (!clean) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<{
        users: UserPublic[];
        posts: PostItem[];
        hashtags: Array<{ tag: string; count: number }>;
      }>(`/api/search?q=${encodeURIComponent(clean)}`)
        .then(setSearchResults)
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  const toggleFollow = async (target: UserPublic) => {
    playUiSound('pop');
    try {
      const res = await apiRequest<{ following: boolean; followersCount: number }>(
        `/api/users/${target.id}/follow`,
        { method: 'POST' },
      );
      setCreators((prev) =>
        prev.map((u) =>
          u.id === target.id
            ? { ...u, isFollowing: res.following, followersCount: res.followersCount }
            : u,
        ),
      );
      if (searchResults) {
        setSearchResults({
          ...searchResults,
          users: searchResults.users.map((u) =>
            u.id === target.id
              ? { ...u, isFollowing: res.following, followersCount: res.followersCount }
              : u,
          ),
        });
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Follow action failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Glass Search Bar */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h1 className="font-editorial text-3xl text-zinc-950 dark:text-white leading-none">
            Explore &amp; <span className="italic text-[#556B00] dark:text-[#D6F51B]">Discover</span>
          </h1>
          <span className="text-xs text-zinc-500 dark:text-[#71717A]">Creators, tags &amp; visual culture</span>
        </div>
        <div className="relative">
          <Search
            size={18}
            strokeWidth={1.85}
            className="absolute left-4 top-1/2 -translate-y-1/2 z-10 text-[#556B00] dark:text-[#D6F51B] pointer-events-none"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search creators, #hashtags, or posts…"
            aria-label="Search DAB UP"
            className="w-full rounded-2xl glass-card pl-11 pr-10 py-3.5 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B] transition-colors"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-black/[0.06] dark:bg-white/[0.08] text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white flex items-center justify-center transition-colors"
            >
              <X size={13} strokeWidth={2} />
            </button>
          )}
        </div>
      </div>

      {searchResults ? (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: EASE_SMOOTH }}
          className="space-y-6"
        >
          {/* Matching Hashtags */}
          {searchResults.hashtags.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="font-editorial text-xl text-zinc-950 dark:text-white">Matching Hashtags</h2>
              <div className="flex flex-wrap gap-2">
                {searchResults.hashtags.map((h) => (
                  <button
                    key={h.tag}
                    type="button"
                    onClick={() => setQuery(`#${h.tag}`)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-card hover:border-[#8FA600]/60 dark:hover:border-[#D6F51B]/60 text-xs font-medium text-[#556B00] dark:text-[#D6F51B] transition-colors"
                  >
                    <Hash size={13} strokeWidth={1.85} />
                    <span className="text-zinc-950 dark:text-white">{h.tag}</span>
                    <span className="text-zinc-500 dark:text-[#71717A] font-mono-nums">· {h.count}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Matching Users */}
          <div className="space-y-3">
            <h2 className="font-editorial text-xl text-zinc-950 dark:text-white">Accounts</h2>
            {searchResults.users.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-[#71717A]">No matching accounts found.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {searchResults.users.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl glass-card"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectUser(u.username)}
                      className="flex items-center gap-3 min-w-0 text-left"
                    >
                      <Avatar src={u.avatarUrl} name={u.fullName} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
                            {u.username}
                          </span>
                          {u.isVerified && <VerifiedBadge size={13} />}
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA] truncate">{u.fullName}</p>
                      </div>
                    </button>
                    <MagneticButton
                      type="button"
                      onClick={() => toggleFollow(u)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                        u.isFollowing
                          ? 'bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.1] dark:border-white/[0.1] text-zinc-700 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white'
                          : 'bg-[#D6F51B] hover:bg-[#c5e316] text-[#171A08] border border-black/10 dark:border-transparent'
                      }`}
                    >
                      {u.isFollowing ? 'Following' : 'Follow'}
                    </MagneticButton>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Matching Posts */}
          <div className="space-y-3">
            <h2 className="font-editorial text-xl text-zinc-950 dark:text-white">Matching Posts</h2>
            {searchResults.posts.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-[#71717A]">No posts matched your search.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {searchResults.posts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectUser(p.author.username)}
                    className="group relative aspect-square rounded-2xl overflow-hidden glass-card text-left"
                  >
                    {p.mediaUrl ? (
                      p.mediaType === 'video' ? (
                        <video src={p.mediaUrl} muted playsInline className="w-full h-full object-cover" />
                      ) : (
                        <img
                          src={p.mediaUrl}
                          alt={p.caption}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      )
                    ) : (
                      <div className="p-3.5 text-xs text-zinc-600 dark:text-[#A1A1AA] line-clamp-5">{p.caption}</div>
                    )}
                    {p.mediaType === 'video' && (
                      <span className="absolute top-2.5 right-2.5 w-7 h-7 rounded-lg bg-black/60 backdrop-blur-md text-white flex items-center justify-center">
                        <Play size={13} fill="currentColor" />
                      </span>
                    )}
                    <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/85 to-transparent flex items-center justify-between text-[11px] text-white">
                      <span className="truncate">{p.author.username}</span>
                      <span className="font-mono-nums flex items-center gap-1">
                        <Heart size={11} strokeWidth={2} /> {p.likesCount}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      ) : loading ? (
        <ExploreSkeleton />
      ) : (
        <>
          {/* Recommended Creators */}
          <section className="space-y-3">
            <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white leading-none">
              Recommended Creators
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {creators.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-2xl glass-card hover:border-black/[0.14] dark:hover:border-white/[0.14] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onSelectUser(u.username)}
                    className="flex items-center gap-3 min-w-0 text-left"
                  >
                    <Avatar src={u.avatarUrl} name={u.fullName} size="md" online={u.isOnline} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
                          {u.username}
                        </span>
                        {u.isVerified && <VerifiedBadge size={13} />}
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-[#A1A1AA] truncate">{u.fullName}</p>
                      <p className="text-[11px] text-zinc-500 dark:text-[#71717A] font-mono-nums">
                        {formatCompactCount(u.followersCount)} {u.followersCount === 1 ? 'follower' : 'followers'}
                      </p>
                    </div>
                  </button>
                  <MagneticButton
                    type="button"
                    onClick={() => toggleFollow(u)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                      u.isFollowing
                        ? 'bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.1] dark:border-white/[0.09] text-zinc-700 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white'
                        : 'bg-[#D6F51B] hover:bg-[#c5e316] text-[#171A08] border border-black/10 dark:border-transparent'
                    }`}
                  >
                    {u.isFollowing ? (
                      <UserCheck size={13} strokeWidth={1.85} />
                    ) : (
                      <UserPlus size={13} strokeWidth={1.85} />
                    )}
                    {u.isFollowing ? 'Following' : 'Follow'}
                  </MagneticButton>
                </div>
              ))}
            </div>
          </section>

          {/* Trending Shorts */}
          {trendingShorts.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white leading-none">
                  Trending Short Reels
                </h2>
                <button
                  type="button"
                  onClick={onOpenReels}
                  className="text-xs font-semibold text-[#556B00] dark:text-[#D6F51B] hover:underline transition-colors"
                >
                  Watch in Reels
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {trendingShorts.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={onOpenReels}
                    className="group relative aspect-[9/14] rounded-2xl overflow-hidden glass-card text-left"
                  >
                    {s.mediaType === 'video' ? (
                      <video
                        src={s.mediaUrl}
                        muted
                        playsInline
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <img
                        src={s.mediaUrl}
                        alt={s.caption}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    )}
                    <div className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-black/60 backdrop-blur-md text-white">
                      <Clapperboard size={14} strokeWidth={1.85} />
                    </div>
                    <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 to-transparent">
                      <p className="text-xs font-semibold text-white truncate">{s.author.username}</p>
                      <p className="text-[11px] text-zinc-300 font-mono-nums">
                        {formatCompactCount(s.viewsCount)} views
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Mixed-size Discovery Mosaic for Trending Posts */}
          <section className="space-y-3">
            <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white leading-none">
              Visual Stream
            </h2>
            {trendingPosts.length === 0 ? (
              <div className="rounded-3xl glass-card p-8 text-center">
                <p className="font-editorial text-xl text-zinc-950 dark:text-white">No posts yet</p>
                <p className="text-xs text-zinc-500 dark:text-[#A1A1AA] mt-1">
                  Posts published by creators will appear here as they gain likes and comments.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 auto-rows-[170px] sm:auto-rows-[190px] gap-3">
                {trendingPosts.map((p, idx) => {
                  const isFeatured = Boolean(p.mediaUrl) && idx % 5 === 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectUser(p.author.username)}
                      className={`group relative rounded-2xl overflow-hidden glass-card text-left ${
                        isFeatured ? 'sm:row-span-2' : ''
                      }`}
                    >
                      {p.mediaUrl ? (
                        p.mediaType === 'video' ? (
                          <video src={p.mediaUrl} muted playsInline className="w-full h-full object-cover" />
                        ) : (
                          <img
                            src={p.mediaUrl}
                            alt={p.caption}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )
                      ) : (
                        <div className="h-full p-4 flex flex-col justify-between bg-zinc-100 dark:bg-[#131318]">
                          <p className="text-xs text-zinc-600 dark:text-[#A1A1AA] line-clamp-5 leading-relaxed">
                            {p.caption}
                          </p>
                          <span className="text-[11px] font-medium text-zinc-950 dark:text-white truncate">
                            {p.author.username}
                          </span>
                        </div>
                      )}
                      {p.mediaType === 'video' && (
                        <span className="absolute top-2.5 right-2.5 w-7 h-7 rounded-lg bg-black/60 backdrop-blur-md text-white flex items-center justify-center">
                          <Play size={13} fill="currentColor" />
                        </span>
                      )}
                      <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4 text-xs font-semibold text-white font-mono-nums">
                        <span className="flex items-center gap-1">
                          <Heart size={14} strokeWidth={2} /> {p.likesCount}
                        </span>
                        <span className="flex items-center gap-1">
                          <MessageCircle size={14} strokeWidth={2} /> {p.commentsCount}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
