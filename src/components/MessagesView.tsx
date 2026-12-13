import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  CheckCheck,
  ChevronLeft,
  Flag,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Mic,
  Plus,
  Send,
  Smile,
  Square,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, uploadMediaFile } from '../lib/api';
import { playUiSound } from '../lib/sound';
import { formatRelativeTime } from '../shared/domain';
import type { ConversationItem, DirectMessage, UserPublic, UserSelf } from '../shared/types';
import { Avatar, VerifiedBadge } from './Logo';
import { EASE_SMOOTH, MagneticButton, TypingDots } from './MotionPrimitives';

interface MessagesViewProps {
  currentUser: UserSelf;
  initialTargetUserId?: string | null;
  realtimeEventSeq: number;
  onUnreadCountChange: (count: number) => void;
  onSelectUser: (username: string) => void;
  onReport: (targetType: 'message' | 'user', targetId: string, label: string) => void;
  onToast: (msg: string) => void;
}

const EMOJIS = ['⚡', '💚', '🔥', '🙌', '👏', '✨', '🎧', '📸', '🚀', '👍'];

export const MessagesView: React.FC<MessagesViewProps> = ({
  currentUser,
  initialTargetUserId,
  realtimeEventSeq,
  onUnreadCountChange,
  onSelectUser,
  onReport,
  onToast,
}) => {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [text, setText] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [sending, setSending] = useState(false);

  // Voice recording
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // New chat / group modal
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [foundUsers, setFoundUsers] = useState<UserPublic[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [groupTitle, setGroupTitle] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const threadScrollRef = useRef<HTMLDivElement | null>(null);

  const fetchConversations = async () => {
    try {
      const res = await apiRequest<{ conversations: ConversationItem[] }>('/api/conversations');
      setConversations(res.conversations);
      const totalUnread = res.conversations.reduce((acc, c) => acc + c.unreadCount, 0);
      onUnreadCountChange(totalUnread);
      if (!activeId && res.conversations.length > 0) {
        setActiveId(res.conversations[0].id);
      }
    } catch {
      // ignore
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    fetchConversations();
  }, [realtimeEventSeq]);

  useEffect(() => {
    if (!initialTargetUserId) return;
    apiRequest<{ conversationId: string }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ participantIds: [initialTargetUserId] }),
    })
      .then((res) => {
        setActiveId(res.conversationId);
        setMobileThreadOpen(true);
        fetchConversations();
      })
      .catch((err) => {
        onToast(err instanceof Error ? err.message : 'Could not open chat.');
      });
  }, [initialTargetUserId]);

  useEffect(() => {
    if (!activeId) return;
    apiRequest<{ messages: DirectMessage[]; typingUserIds: string[] }>(
      `/api/conversations/${activeId}/messages`,
    )
      .then((res) => {
        setMessages(res.messages);
        setTypingUsers(res.typingUserIds || []);
        setConversations((prev) =>
          prev.map((c) => (c.id === activeId ? { ...c, unreadCount: 0 } : c)),
        );
      })
      .catch(() => {});
  }, [activeId, realtimeEventSeq]);

  useEffect(() => {
    if (threadScrollRef.current) {
      threadScrollRef.current.scrollTop = threadScrollRef.current.scrollHeight;
    }
  }, [messages.length, activeId]);

  useEffect(() => {
    if (!newChatOpen) return;
    const q = userSearch.trim();
    const url = q ? `/api/search?q=${encodeURIComponent(q)}` : '/api/explore';
    apiRequest<{ users?: UserPublic[]; creators?: UserPublic[] }>(url)
      .then((res) => {
        const list = (res.users || res.creators || []).filter((u) => u.id !== currentUser.id);
        setFoundUsers(list);
      })
      .catch(() => {});
  }, [newChatOpen, userSearch]);

  const activeConv = conversations.find((c) => c.id === activeId) || null;

  const notifyTyping = (isTyping: boolean) => {
    if (!activeId) return;
    apiRequest(`/api/conversations/${activeId}/typing`, {
      method: 'POST',
      body: JSON.stringify({ isTyping }),
    }).catch(() => {});
  };

  const sendMessage = async (
    payload: { type: 'text' | 'image' | 'video' | 'voice'; text?: string; mediaUrl?: string },
  ) => {
    if (!activeId) return;
    setSending(true);
    try {
      const res = await apiRequest<{ message: DirectMessage }>(
        `/api/conversations/${activeId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      playUiSound('send');
      setMessages((prev) => [...prev, res.message]);
      setText('');
      setEmojiOpen(false);
      fetchConversations();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    sendMessage({ type: 'text', text: text.trim() });
  };

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeId) return;
    setSending(true);
    try {
      const uploaded = await uploadMediaFile(file);
      await sendMessage({
        type: uploaded.mediaType === 'video' ? 'video' : 'image',
        mediaUrl: uploaded.url,
        text: '',
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Media upload failed.');
      setSending(false);
    }
  };

  const toggleVoiceRecording = async () => {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onToast('Microphone access is not available in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        if (blob.size > 0) {
          try {
            const file = new File([blob], 'voice-note.webm', { type: 'audio/webm' });
            const uploaded = await uploadMediaFile(file);
            await sendMessage({ type: 'voice', mediaUrl: uploaded.url, text: 'Voice message' });
          } catch {
            onToast('Failed to send voice message.');
          }
        }
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
    } catch {
      onToast('Microphone permission denied.');
    }
  };

  const createConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    try {
      const res = await apiRequest<{ conversationId: string }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({
          participantIds: selectedIds,
          title: selectedIds.length > 1 ? groupTitle.trim() || 'Group Chat' : '',
        }),
      });
      playUiSound('pop');
      setNewChatOpen(false);
      setSelectedIds([]);
      setGroupTitle('');
      setActiveId(res.conversationId);
      setMobileThreadOpen(true);
      fetchConversations();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not start conversation.');
    }
  };

  return (
    <div className="glass-card rounded-3xl overflow-hidden grid grid-cols-1 md:grid-cols-12 h-[calc(100vh-11rem)] md:h-[calc(100vh-3rem)] min-h-[460px]">
      {/* Conversation List */}
      <aside
        className={`md:col-span-4 border-b md:border-b-0 md:border-r border-black/[0.08] dark:border-white/[0.08] flex-col min-h-0 bg-white/80 dark:bg-[#15151A]/75 ${
          mobileThreadOpen ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="px-4 py-3.5 border-b border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageCircle size={18} strokeWidth={1.85} className="text-[#556B00] dark:text-[#D6F51B]" />
            <h1 className="font-editorial text-2xl text-zinc-950 dark:text-white leading-none">Messages</h1>
          </div>
          <MagneticButton
            type="button"
            onClick={() => setNewChatOpen(true)}
            aria-label="New conversation"
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors"
          >
            <Plus size={14} strokeWidth={2} /> New
          </MagneticButton>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-black/[0.06] dark:divide-white/[0.05]">
          {loadingList ? (
            <div className="p-6 flex justify-center">
              <Loader2 size={18} className="animate-spin text-[#556B00] dark:text-[#D6F51B]" />
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500 dark:text-[#A1A1AA]">
              No conversations yet. Start a direct or group chat.
            </div>
          ) : (
            conversations.map((conv) => {
              const other = conv.participants.find((p) => p.id !== currentUser.id);
              const isSelected = conv.id === activeId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    playUiSound('tap');
                    setActiveId(conv.id);
                    setMobileThreadOpen(true);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors ${
                    isSelected ? 'bg-[#D6F51B]/20 dark:bg-[#D6F51B]/12' : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  {conv.isGroup ? (
                    <div className="w-11 h-11 rounded-full bg-[#D6F51B]/20 dark:bg-[#D6F51B]/15 border border-[#8FA600]/45 dark:border-[#D6F51B]/35 flex items-center justify-center text-[#556B00] dark:text-[#D6F51B] shrink-0">
                      <Users size={18} strokeWidth={1.85} />
                    </div>
                  ) : (
                    <Avatar
                      src={other?.avatarUrl}
                      name={other?.fullName || conv.title}
                      size="md"
                      online={other?.isOnline}
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-zinc-950 dark:text-white min-w-0">
                        <span className="truncate">
                          {conv.isGroup ? conv.title : other ? other.username : conv.title}
                        </span>
                        {!conv.isGroup && other?.isVerified && <VerifiedBadge size={13} />}
                      </span>
                      {conv.lastMessage && (
                        <span className="font-mono-nums text-[11px] text-zinc-500 dark:text-[#71717A] shrink-0">
                          {formatRelativeTime(conv.lastMessage.createdAt)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-xs text-zinc-500 dark:text-[#A1A1AA] truncate">
                        {conv.lastMessage
                          ? conv.lastMessage.text || `Sent a ${conv.lastMessage.type}`
                          : 'Start chatting'}
                      </p>
                      {conv.unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#D6F51B] text-[10px] font-bold text-[#171A08] font-mono-nums">
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Chat Area */}
      <div
        className={`md:col-span-8 flex-col min-h-0 bg-[#FAF9F7] dark:bg-[#111116]/75 ${
          mobileThreadOpen ? 'flex' : 'hidden md:flex'
        }`}
      >
        {activeConv ? (
          <>
            <div className="px-4 py-3 border-b border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-[#16161C]/90 flex items-center justify-between">
              {(() => {
                const other = activeConv.participants.find((p) => p.id !== currentUser.id);
                return (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      aria-label="Back to conversations"
                      onClick={() => setMobileThreadOpen(false)}
                      className="md:hidden min-h-[36px] min-w-[36px] -ml-1.5 flex items-center justify-center rounded-xl text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
                    >
                      <ChevronLeft size={19} strokeWidth={1.9} />
                    </button>
                    {activeConv.isGroup ? (
                      <div className="w-9 h-9 rounded-full bg-[#D6F51B]/20 dark:bg-[#D6F51B]/15 border border-[#8FA600]/45 dark:border-[#D6F51B]/35 flex items-center justify-center text-[#556B00] dark:text-[#D6F51B]">
                        <Users size={16} strokeWidth={1.85} />
                      </div>
                    ) : (
                      <Avatar
                        src={other?.avatarUrl}
                        name={other?.fullName || activeConv.title}
                        size="sm"
                        online={other?.isOnline}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => other && !activeConv.isGroup && onSelectUser(other.username)}
                          className="text-sm font-bold text-zinc-950 dark:text-white truncate hover:text-[#556B00] dark:hover:text-[#D6F51B] transition-colors"
                        >
                          {activeConv.isGroup
                            ? activeConv.title
                            : other
                            ? other.username
                            : activeConv.title}
                        </button>
                        {!activeConv.isGroup && other?.isVerified && <VerifiedBadge size={13} />}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-[#A1A1AA] flex items-center gap-1.5">
                        {typingUsers.length > 0 ? (
                          <>
                            <span>Typing</span>
                            <TypingDots />
                          </>
                        ) : activeConv.isGroup ? (
                          `${activeConv.participants.length} members`
                        ) : (
                          <>
                            {other?.fullName && (
                              <span className="truncate max-w-[140px]">{other.fullName}</span>
                            )}
                            {other?.fullName && <span aria-hidden="true">·</span>}
                            <span>{other?.isOnline ? 'Active now' : 'Offline'}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div ref={threadScrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 dabup-chat-bg">
              {messages.map((m) => {
                const isMine = m.senderId === currentUser.id;
                const readByOthers = m.readBy.filter((id) => id !== currentUser.id).length > 0;
                return (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, ease: EASE_SMOOTH }}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    {!isMine && activeConv.isGroup && m.sender && (
                      <span className="text-[11px] text-zinc-600 dark:text-[#D6C3B8] mb-1 px-1">
                        {m.sender.username}
                      </span>
                    )}
                    <div className="group flex items-end gap-1.5 max-w-[82%]">
                      {!isMine && (
                        <button
                          type="button"
                          aria-label="Report message"
                          onClick={() => onReport('message', m.id, 'direct message')}
                          className="opacity-0 group-hover:opacity-100 p-1 text-zinc-500 dark:text-[#A1A1AA] hover:text-amber-500 dark:hover:text-amber-400 transition-opacity"
                        >
                          <Flag size={12} strokeWidth={1.85} />
                        </button>
                      )}
                      <div
                        data-testid={isMine ? 'chat-bubble-mine' : 'chat-bubble-other'}
                        className={`rounded-2xl px-3.5 py-2.5 text-sm ${
                          isMine
                            ? 'bg-[#D6F51B] border border-[#b8d414] text-[#171A08] rounded-br-sm shadow-[0_8px_22px_-8px_rgba(214,245,27,0.35)]'
                            : 'bg-[#4B3427] border border-[#73513E]/65 text-[#F7EFEA] rounded-bl-sm shadow-[0_8px_18px_-10px_rgba(0,0,0,0.65)]'
                        }`}
                      >
                        {m.type === 'image' && m.mediaUrl && (
                          <img
                            src={m.mediaUrl}
                            alt="Shared image"
                            className="max-h-60 rounded-xl mb-1.5 object-cover"
                          />
                        )}
                        {m.type === 'video' && m.mediaUrl && (
                          <video
                            src={m.mediaUrl}
                            controls
                            className="max-h-60 rounded-xl mb-1.5"
                          />
                        )}
                        {m.type === 'voice' && m.mediaUrl && (
                          <audio src={m.mediaUrl} controls className="max-w-[240px] mb-1" />
                        )}
                        {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                        <div
                          className={`mt-1 flex items-center justify-end gap-1 text-[10px] font-mono-nums ${
                            isMine ? 'text-[#171A08]/75' : 'text-[#D6C3B8]'
                          }`}
                        >
                          <span>{formatRelativeTime(m.createdAt)}</span>
                          {isMine &&
                            (readByOthers ? (
                              <CheckCheck size={12} strokeWidth={2} />
                            ) : (
                              <Check size={12} strokeWidth={2} />
                            ))}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
              {typingUsers.length > 0 && (
                <div className="flex items-start">
                  <div className="rounded-2xl rounded-bl-sm bg-[#4B3427] border border-[#73513E]/65 px-3.5 py-2.5">
                    <TypingDots dotClassName="bg-[#D6F51B]" />
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Composer */}
            <div className="relative p-3 border-t border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-[#16161C]/90">
              {emojiOpen && (
                <div className="absolute bottom-16 left-3 glass-elevated rounded-2xl p-2 flex items-center gap-1 z-10">
                  {EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setText((t) => t + em)}
                      className="w-8 h-8 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center text-base"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={handleTextSubmit} className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  aria-label="Emoji picker"
                  onClick={() => setEmojiOpen((v) => !v)}
                  className="p-2 rounded-xl text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors"
                >
                  <Smile size={18} strokeWidth={1.85} />
                </button>

                <label
                  aria-label="Attach photo or video"
                  className="cursor-pointer p-2 rounded-xl text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors"
                >
                  <ImageIcon size={18} strokeWidth={1.85} />
                  <input
                    type="file"
                    accept="image/*,video/mp4,video/webm"
                    onChange={handleMediaUpload}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  aria-label={recording ? 'Stop voice recording' : 'Record voice message'}
                  onClick={toggleVoiceRecording}
                  className={`p-2 rounded-xl transition-colors ${
                    recording
                      ? 'bg-rose-500/20 text-rose-500 dark:text-rose-400'
                      : 'text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {recording ? <Square size={16} strokeWidth={1.85} /> : <Mic size={18} strokeWidth={1.85} />}
                </button>

                <input
                  type="text"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    notifyTyping(e.target.value.length > 0);
                  }}
                  onBlur={() => notifyTyping(false)}
                  placeholder="Message…"
                  aria-label="Message input"
                  className="flex-1 min-w-0 rounded-full bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-4 py-2 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B] transition-colors"
                />

                <MagneticButton
                  type="submit"
                  disabled={sending || !text.trim()}
                  aria-label="Send message"
                  className="min-h-[38px] px-3.5 rounded-full bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent disabled:opacity-40 text-[#171A08] text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
                >
                  <Send size={14} strokeWidth={1.85} />
                  <span className="hidden sm:inline">Send</span>
                </MagneticButton>
              </form>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.09] flex items-center justify-center text-[#556B00] dark:text-[#D6F51B]">
              <MessageCircle size={22} strokeWidth={1.85} />
            </div>
            <div>
              <p className="font-editorial text-2xl text-zinc-950 dark:text-white">Your Messages</p>
              <p className="text-xs text-zinc-500 dark:text-[#A1A1AA] mt-1">
                Send private photos, voice notes, or start a group conversation.
              </p>
            </div>
            <MagneticButton
              type="button"
              onClick={() => setNewChatOpen(true)}
              className="px-4 py-2 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent text-xs font-semibold text-[#171A08] transition-colors"
            >
              Send Message
            </MagneticButton>
          </div>
        )}
      </div>

      {/* New Chat / Group Modal */}
      <AnimatePresence>
        {newChatOpen && (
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
              className="w-full max-w-md rounded-3xl glass-elevated p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-editorial text-2xl text-zinc-950 dark:text-white">New Conversation</h2>
                <button
                  type="button"
                  onClick={() => setNewChatOpen(false)}
                  className="text-zinc-500 dark:text-[#A1A1AA] hover:text-zinc-950 dark:hover:text-white transition-colors"
                >
                  <X size={18} strokeWidth={1.85} />
                </button>
              </div>

              <form onSubmit={createConversation} className="space-y-3">
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search users to add…"
                  className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                />

                {selectedIds.length > 1 && (
                  <input
                    type="text"
                    value={groupTitle}
                    onChange={(e) => setGroupTitle(e.target.value)}
                    placeholder="Group chat name (optional)"
                    className="w-full rounded-xl bg-zinc-100 dark:bg-[#121216] border border-black/[0.09] dark:border-white/[0.09] px-3 py-2 text-sm text-zinc-950 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#556B00] dark:focus:border-[#D6F51B]"
                  />
                )}

                <div className="max-h-56 overflow-y-auto space-y-1.5">
                  {foundUsers.map((u) => {
                    const picked = selectedIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() =>
                          setSelectedIds((prev) =>
                            picked ? prev.filter((id) => id !== u.id) : [...prev, u.id],
                          )
                        }
                        className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-colors ${
                          picked
                            ? 'bg-[#D6F51B]/20 dark:bg-[#D6F51B]/14 border-[#8FA600]/65 dark:border-[#D6F51B]/55'
                            : 'bg-zinc-100 dark:bg-[#121216] border-black/[0.08] dark:border-white/[0.08] hover:border-[#8FA600]/45 dark:hover:border-[#D6F51B]/45'
                        }`}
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
                        {picked && <Check size={16} strokeWidth={2} className="text-[#556B00] dark:text-[#D6F51B]" />}
                      </button>
                    );
                  })}
                </div>

                <MagneticButton
                  type="submit"
                  disabled={selectedIds.length === 0}
                  className="w-full py-2.5 rounded-xl bg-[#D6F51B] hover:bg-[#c5e316] border border-black/10 dark:border-transparent disabled:opacity-40 text-xs font-semibold text-[#171A08] transition-colors"
                >
                  {selectedIds.length > 1 ? `Create Group (${selectedIds.length})` : 'Start Direct Chat'}
                </MagneticButton>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
