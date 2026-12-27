import type { ChatMessage, PublicUser } from '@krikbuzz/shared';
import { AlertTriangle, MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiClientError } from '../lib/api';

interface Props {
  matchId: string;
  messages: ChatMessage[];
  user: PublicUser | null;
  token: string | null;
  onOpenAuth: () => void;
}

const QUICK_CHEERS = [
  'What a shot!',
  'Deadly yorker! Bowler is on fire!',
  'Need a wicket right here!',
  'Absolute six machine!',
];

export function ChatPanel({ matchId, messages, user, token, onOpenAuth }: Props) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<{ status: number; msg: string } | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const follow = useRef(true);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const log = logRef.current;
    if (log && follow.current) log.scrollTop = log.scrollHeight;
  }, [messages]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setInterval(() => setCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldownSec]);

  async function sendMessage(msgText: string) {
    if (!token) {
      onOpenAuth();
      return;
    }
    const clean = msgText.trim();
    if (!clean || sending) return;

    setSending(true);
    setErrorBanner(null);
    try {
      await api.postChat(matchId, token, clean);
      setText('');
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 429) {
          const retry = Number(err.details?.retryAfterSeconds ?? 5);
          setCooldownSec(retry);
        }
        setErrorBanner({ status: err.status, msg: err.message });
      } else {
        setErrorBanner({ status: 500, msg: 'Could not send message' });
      }
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage(text);
  }

  return (
    <div className="animate-panel-enter flex h-[540px] flex-col rounded-2xl border border-[#E4E4E7] bg-white shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
      <div className="flex items-center justify-between border-b border-[#E4E4E7] bg-[#FAFAFA] px-4 py-3 rounded-t-2xl">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[#059669]" />
          <h2 className="font-head text-sm font-bold text-[#111111]">Live Fan Stadium Chat</h2>
        </div>
        <span className="text-[11px] font-medium text-[#71717A]">
          Rate limit: 5 msgs / 10s • Groq AI Moderated
        </span>
      </div>

      {/* Chat Stream */}
      <div ref={logRef} onScroll={({currentTarget: log}) => {follow.current = log.scrollHeight-log.scrollTop-log.clientHeight < 42;}} className="flex-1 space-y-2.5 overflow-y-auto bg-[#FAF9F6]/60 p-4">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-[#71717A]">
            No messages yet — kick off the stadium banter!
          </div>
        ) : (
          messages.map((m) => {
            const isMine = user?.id === m.userId;
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-[0_1px_2px_0_rgba(0,0,0,0.04)] ${
                    isMine
                      ? 'bg-[#18181B] text-white'
                      : 'bg-white text-[#18181B] border border-[#E4E4E7]'
                  }`}
                >
                  <div className="mb-0.5 flex items-center gap-2 text-[11px]">
                    <span className={`font-bold ${isMine ? 'text-[#6EE7B7]' : 'text-[#0891B2]'}`}>
                      {m.userName}
                    </span>
                    <span className={isMine ? 'text-zinc-400' : 'text-[#A1A1AA]'}>
                      {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="break-words">{m.text}</p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Moderation / Rate-Limit Feedback */}
      {(errorBanner || cooldownSec > 0) && (
        <div
          role="alert"
          className={`mx-4 mb-2 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
            errorBanner?.status === 422
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-[#FCD34D] bg-[#FFFBEB] text-[#92400E]'
          }`}
        >
          {errorBanner?.status === 422 ? (
            <ShieldAlert className="h-4 w-4 shrink-0 text-red-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706]" />
          )}
          <span>
            {cooldownSec > 0
              ? `Slow down! Rate limit cooldown: ${cooldownSec}s remaining.`
              : errorBanner?.msg}
          </span>
        </div>
      )}

      {/* Quick Reactions + Composer */}
      <div className="border-t border-[#E4E4E7] bg-white p-3 space-y-2.5 rounded-b-2xl">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {QUICK_CHEERS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void sendMessage(q)}
              className="shrink-0 rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1 text-[11px] font-medium text-[#52525B] hover:border-[#059669] hover:bg-[#ECFDF5] hover:text-[#047857] transition"
            >
              {q}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={300}
            placeholder={user ? 'Cheer, react, or debate tactics...' : 'Sign in to join fan chat...'}
            className="min-h-[44px] flex-1 rounded-full border border-[#D4D4D8] bg-[#FAF9F6] px-4 text-sm text-[#111111] placeholder-[#A1A1AA] focus:border-[#18181B] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || cooldownSec > 0}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#18181B] px-5 text-xs font-semibold text-white hover:bg-[#27272A] disabled:opacity-50 transition"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">{sending ? 'Sending' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
