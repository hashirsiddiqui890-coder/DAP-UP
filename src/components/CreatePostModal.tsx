import React, { useState } from 'react';
import { Clapperboard, Image as ImageIcon, Link2, Loader2, Trash2, Upload, Video, X, Zap } from 'lucide-react';
import { motion } from 'motion/react';
import { apiRequest, uploadMediaFile } from '../lib/api';
import { playUiSound } from '../lib/sound';
import type { PostItem, StoryItem } from '../shared/types';
import { EASE_SMOOTH, MagneticButton } from './MotionPrimitives';

interface CreatePostModalProps {
  initialTab?: 'post' | 'short' | 'story';
  maxShortVideoSeconds: number;
  onClose: () => void;
  onPostCreated: (post: PostItem) => void;
  onStoryCreated: (story: StoryItem) => void;
  onToast: (msg: string) => void;
}

export const CreatePostModal: React.FC<CreatePostModalProps> = ({
  initialTab = 'post',
  maxShortVideoSeconds,
  onClose,
  onPostCreated,
  onStoryCreated,
  onToast,
}) => {
  const [tab, setTab] = useState<'post' | 'short' | 'story'>(initialTab);
  const [caption, setCaption] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [durationSec, setDurationSec] = useState<number>(15);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlDraft, setUrlDraft] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const isVideo = file.type.startsWith('video/');
      if (tab === 'short' && !isVideo) {
        setError('Short Reels require a video file (MP4 or WebM).');
        setUploading(false);
        return;
      }

      if (isVideo) {
        const objectUrl = URL.createObjectURL(file);
        const videoEl = document.createElement('video');
        videoEl.preload = 'metadata';
        videoEl.src = objectUrl;
        await new Promise<void>((resolve) => {
          videoEl.onloadedmetadata = () => {
            const dur = Math.round(videoEl.duration || 15);
            setDurationSec(dur);
            URL.revokeObjectURL(objectUrl);
            resolve();
          };
          videoEl.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            resolve();
          };
        });
      }

      const uploaded = await uploadMediaFile(file);
      setMediaUrl(uploaded.url);
      setMediaType(uploaded.mediaType === 'video' ? 'video' : 'image');
      setShowUrlInput(false);
      playUiSound('pop');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const applyMediaUrl = () => {
    const clean = urlDraft.trim();
    if (!clean) return;
    if (!/^https?:\/\//i.test(clean) && !clean.startsWith('/uploads/')) {
      setError('Enter a valid http:// or https:// media URL.');
      return;
    }
    setError(null);
    const looksVideo = /\.(mp4|webm|mov)(\?.*)?$/i.test(clean) || tab === 'short';
    setMediaUrl(clean);
    setMediaType(looksVideo ? 'video' : 'image');
    setShowUrlInput(false);
    setUrlDraft('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (tab === 'story') {
      if (!mediaUrl.trim()) {
        setError('Upload a photo or video for your 24-hour story.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await apiRequest<{ story: StoryItem }>('/api/stories', {
          method: 'POST',
          body: JSON.stringify({
            mediaUrl: mediaUrl.trim(),
            mediaType,
            caption: caption.trim(),
          }),
        });
        playUiSound('send');
        onStoryCreated(res.story);
        onToast('Story published for 24 hours.');
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to publish story.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (tab === 'short' && durationSec > maxShortVideoSeconds) {
      setError(`Short videos cannot exceed ${maxShortVideoSeconds} seconds.`);
      return;
    }

    if (!mediaUrl.trim() && !caption.trim()) {
      setError('Add media or write a caption before publishing.');
      return;
    }

    setSubmitting(true);
    try {
      const kind = tab === 'short' ? 'short' : mediaType === 'video' ? 'video' : 'photo';
      const res = await apiRequest<{ post: PostItem }>('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          kind,
          mediaUrl: mediaUrl.trim(),
          mediaType,
          caption: caption.trim(),
          durationSec: tab === 'short' ? durationSec : undefined,
        }),
      });
      playUiSound('send');
      onPostCreated(res.post);
      onToast(tab === 'short' ? 'Short video published.' : 'Post published to your feed.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-modal-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: EASE_SMOOTH }}
        className="w-full max-w-lg rounded-3xl glass-elevated overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <h2 id="create-modal-title" className="font-editorial text-2xl text-white leading-none">
            Create on DAB UP
          </h2>
          <button
            type="button"
            aria-label="Close create dialog"
            onClick={onClose}
            className="p-1.5 rounded-xl text-[#A1A1AA] hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <X size={18} strokeWidth={1.9} />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#121216] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setTab('post')}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                tab === 'post' ? 'bg-[#6D28D9] text-white' : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <ImageIcon size={15} strokeWidth={1.85} /> Post
            </button>
            <button
              type="button"
              onClick={() => setTab('short')}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                tab === 'short' ? 'bg-[#6D28D9] text-white' : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Clapperboard size={15} strokeWidth={1.85} /> Short Video
            </button>
            <button
              type="button"
              onClick={() => setTab('story')}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                tab === 'story' ? 'bg-[#6D28D9] text-white' : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Zap size={15} strokeWidth={1.85} /> 24h Story
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* File Upload Dropzone */}
          <label className="block cursor-pointer rounded-2xl border border-dashed border-white/[0.14] hover:border-[#8B5CF6] bg-[#121216] p-5 text-center transition-colors">
            <input
              type="file"
              accept={tab === 'short' ? 'video/mp4,video/webm' : 'image/*,video/mp4,video/webm'}
              onChange={handleFileChange}
              className="hidden"
            />
            {uploading ? (
              <div className="flex flex-col items-center gap-2 py-4 text-[#A1A1AA]">
                <Loader2 size={24} className="animate-spin text-[#A78BFA]" />
                <span className="text-xs">Uploading media…</span>
              </div>
            ) : mediaUrl ? (
              <div className="space-y-2">
                {mediaType === 'video' ? (
                  <video src={mediaUrl} controls className="max-h-56 mx-auto rounded-xl" />
                ) : (
                  <img src={mediaUrl} alt="Upload preview" className="max-h-56 mx-auto rounded-xl object-cover" />
                )}
                <p className="text-xs text-[#A78BFA] font-medium">Click to replace media</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 py-4">
                <div className="w-11 h-11 rounded-full bg-[#6D28D9]/20 border border-[#8B5CF6]/35 flex items-center justify-center text-[#A78BFA]">
                  {tab === 'short' ? <Video size={20} strokeWidth={1.85} /> : <Upload size={20} strokeWidth={1.85} />}
                </div>
                <p className="text-sm font-medium text-white">
                  {tab === 'short'
                    ? `Upload short video (max ${maxShortVideoSeconds}s)`
                    : tab === 'story'
                    ? 'Upload photo or video for 24h story'
                    : 'Upload photo or video (optional for text posts)'}
                </p>
                <p className="text-xs text-[#71717A]">JPG, PNG, WebP, GIF, MP4, or WebM</p>
              </div>
            )}
          </label>

          {/* Media controls */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => setShowUrlInput((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[#A1A1AA] hover:text-[#A78BFA] transition-colors"
            >
              <Link2 size={14} strokeWidth={1.85} /> {showUrlInput ? 'Hide media link' : 'Or paste media URL'}
            </button>
            {mediaUrl && (
              <button
                type="button"
                onClick={() => setMediaUrl('')}
                className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300"
              >
                <Trash2 size={14} strokeWidth={1.85} /> Remove media
              </button>
            )}
          </div>

          {showUrlInput && (
            <div className="flex items-center gap-2">
              <input
                type="url"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="https://example.com/photo.jpg"
                className="flex-1 rounded-xl bg-[#121216] border border-white/[0.09] px-3 py-2 text-xs text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#8B5CF6]"
              />
              <button
                type="button"
                onClick={applyMediaUrl}
                className="px-3 py-2 rounded-xl bg-white/[0.06] border border-white/[0.09] hover:border-[#8B5CF6] text-xs font-semibold text-white"
              >
                Attach
              </button>
            </div>
          )}

          {/* Caption */}
          <div>
            <label htmlFor="create-caption" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
              Caption &amp; Hashtags
            </label>
            <textarea
              id="create-caption"
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write something memorable… add #hashtags or @mentions"
              className="w-full rounded-2xl bg-[#121216] border border-white/[0.09] px-3.5 py-2.5 text-sm text-white placeholder:text-[#71717A] focus:outline-none focus:border-[#8B5CF6] resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-[#A1A1AA] hover:text-white hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <MagneticButton
              type="submit"
              disabled={submitting || uploading}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6D28D9] hover:bg-[#7C3AED] disabled:opacity-50 text-xs font-semibold text-white transition-colors"
            >
              {submitting && <Loader2 size={14} className="animate-spin" />}
              {tab === 'story' ? 'Publish Story' : tab === 'short' ? 'Publish Short' : 'Publish Post'}
            </MagneticButton>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
