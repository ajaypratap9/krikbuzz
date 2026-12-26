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
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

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
    <div className="animate-panel-enter flex h-[540px] flex-col rounded-2xl border border-slate-800/90 bg-slate-900/65">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-bold text-white">Live Fan Stadium Chat</h2>
        </div>
        <span className="text-[11px] text-slate-400">Rate limit: 5 msgs / 10s • Groq AI Moderated</span>
      </div>

      {/* Chat Stream */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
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
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${
                    isMine
                      ? 'bg-emerald-500/20 text-emerald-50 border border-emerald-500/30'
                      : 'bg-slate-950/80 text-slate-200 border border-slate-800'
                  }`}
                >
                  <div className="mb-0.5 flex items-center gap-2 text-[11px]">
                    <span className={`font-bold ${isMine ? 'text-emerald-300' : 'text-sky-300'}`}>
                      {m.userName}
                    </span>
                    <span className="text-slate-500">
                      {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="break-words">{m.text}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Moderation / Rate-Limit Feedback */}
      {(errorBanner || cooldownSec > 0) && (
        <div
          role="alert"
          className={`mx-4 mb-2 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
            errorBanner?.status === 422
              ? 'border-red-500/40 bg-red-500/10 text-red-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          {errorBanner?.status === 422 ? (
            <ShieldAlert className="h-4 w-4 shrink-0 text-red-400" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          )}
          <span>
            {cooldownSec > 0
              ? `Slow down! Rate limit cooldown: ${cooldownSec}s remaining.`
              : errorBanner?.msg}
          </span>
        </div>
      )}

      {/* Quick Reactions + Composer */}
      <div className="border-t border-slate-800 p-3 space-y-2">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {QUICK_CHEERS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void sendMessage(q)}
              className="shrink-0 rounded-full border border-slate-700 bg-slate-950/70 px-3 py-1 text-[11px] text-slate-300 hover:border-emerald-400/50 hover:text-emerald-200 transition"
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
            className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || cooldownSec > 0}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">{sending ? 'Sending' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
