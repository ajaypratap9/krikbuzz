import { Bot, CheckCircle2, Mic, MicOff, Send, ShieldAlert, Volume2, VolumeX } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { api, ApiClientError } from '../lib/api';

interface Props {
  matchId: string;
  token: string | null;
}

interface AskEntry {
  id: string;
  question: string;
  answer: string;
  grounded: boolean;
  supported: boolean;
  source: string;
  verifiedNumbers: string[];
}

interface SpeechRecognitionCtor {
  new (): {
    lang: string;
    interimResults: boolean;
    maxAlternatives: number;
    onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
    onerror: (() => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
  };
}

const SAMPLE_QUESTIONS = [
  'Who is the top scorer?',
  'Who has taken the most wickets?',
  'How many extras so far?',
  'What is the current score and target?',
  'What was the fastest bowling speed in km/h?',
];

export function AskMatchPanel({ matchId, token }: Props) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [history, setHistory] = useState<AskEntry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);

  const SpeechRec =
    typeof window !== 'undefined'
      ? ((window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor })
          .SpeechRecognition ||
          (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor })
            .webkitSpeechRecognition)
      : undefined;

  async function askQuestion(qText: string) {
    const clean = qText.trim();
    if (!clean || loading) return;

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.askMatch(matchId, clean, token);
      const entry: AskEntry = {
        id: `${Date.now()}`,
        question: clean,
        answer: res.answer,
        grounded: res.grounded,
        supported: res.supported,
        source: res.source,
        verifiedNumbers: res.verifiedNumbers,
      };
      setHistory((prev) => [entry, ...prev]);
      setQuestion('');

      if (speakReplies && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(res.answer);
        utter.rate = 1.04;
        window.speechSynthesis.speak(utter);
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to ask the match');
    } finally {
      setLoading(false);
    }
  }

  function handleVoiceToggle() {
    if (!SpeechRec) {
      setErrorMsg('Voice input is not supported in this browser (try Chrome or Edge).');
      return;
    }
    if (listening && recRef.current) {
      recRef.current.stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? '';
      if (transcript.trim()) {
        setQuestion(transcript);
        void askQuestion(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);

    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void askQuestion(question);
  }

  return (
    <div className="animate-panel-enter space-y-4">
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/65 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
              <Bot className="h-4 w-4" />
              <span>Groq AI • Postgres Fact-Sheet + Numeric Guardrail</span>
            </div>
            <h2 className="mt-1 text-base font-bold text-white">Ask the Match</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Every statistic is verified against live PostgreSQL data. Unrecorded metrics (speed, weather, future winners) are strictly refused.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setSpeakReplies((v) => !v)}
            aria-pressed={speakReplies}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              speakReplies
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-600'
            }`}
          >
            {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            <span>{speakReplies ? 'Voice Reply On' : 'Read Aloud'}</span>
          </button>
        </div>

        {/* Sample Question Chips */}
        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void askQuestion(q)}
              className="rounded-full border border-slate-700/80 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-200 hover:border-emerald-400/50 hover:text-emerald-200 transition"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Prompt + Voice Input */}
        <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={handleVoiceToggle}
            aria-label={listening ? 'Stop voice listening' : 'Ask using voice microphone'}
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border transition ${
              listening
                ? 'animate-pulse border-red-400 bg-red-500/20 text-red-200'
                : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-400/60 hover:text-emerald-300'
            }`}
            title="Voice Ask the Match"
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={listening ? 'Listening... speak your cricket question' : 'Ask about top scorer, extras, wickets, run rate...'}
            className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition"
          >
            <Send className="h-4 w-4" />
            <span>{loading ? 'Analyzing...' : 'Ask'}</span>
          </button>
        </form>

        {errorMsg && (
          <p className="mt-2.5 text-xs text-red-300">{errorMsg}</p>
        )}
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
          <div className="skeleton-shimmer h-4 w-48 rounded" />
          <div className="skeleton-shimmer h-5 w-full rounded" />
        </div>
      )}

      {/* Grounded Answers History */}
      <div className="space-y-3">
        {history.length === 0 && !loading ? (
          <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-500">
            Tap a suggested question or use the microphone to query live match facts.
          </div>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-300">Q: {item.question}</p>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    item.supported
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  }`}
                >
                  {item.supported ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    <ShieldAlert className="h-3 w-3" />
                  )}
                  {item.supported ? `Verified Grounded (${item.source})` : 'Guardrail Refusal'}
                </span>
              </div>

              <p className="text-sm text-slate-100 leading-relaxed">{item.answer}</p>

              {item.verifiedNumbers.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-500">
                    Verified Stats:
                  </span>
                  {item.verifiedNumbers.map((num) => (
                    <span
                      key={num}
                      className="font-mono-num rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-emerald-300"
                    >
                      {num}
                    </span>
                  ))}
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
