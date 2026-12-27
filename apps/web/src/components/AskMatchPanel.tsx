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
      <div className="rounded-2xl border border-[#E4E4E7] bg-white p-5 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#059669]">
              <Bot className="h-4 w-4" />
              <span>Groq AI • Postgres Fact-Sheet + Numeric Guardrail</span>
            </div>
            <h2 className="font-head mt-1 text-lg font-bold text-[#111111]">Ask the Match</h2>
            <p className="mt-0.5 text-xs text-[#71717A]">
              Every statistic is verified against live PostgreSQL data. Unrecorded metrics (speed, weather, future winners) are strictly refused.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setSpeakReplies((v) => !v)}
            aria-pressed={speakReplies}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              speakReplies
                ? 'border-[#18181B] bg-[#18181B] text-white'
                : 'border-[#E4E4E7] bg-[#FAFAFA] text-[#52525B] hover:border-[#D4D4D8] hover:text-[#18181B]'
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
              className="rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-1.5 text-xs font-medium text-[#52525B] hover:border-[#059669] hover:bg-[#ECFDF5] hover:text-[#047857] transition"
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
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border transition ${
              listening
                ? 'animate-pulse border-red-300 bg-red-50 text-red-600'
                : 'border-[#D4D4D8] bg-[#FAF9F6] text-[#52525B] hover:border-[#18181B] hover:text-[#18181B]'
            }`}
            title="Voice Ask the Match"
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              listening
                ? 'Listening... speak your cricket question'
                : 'Ask about top scorer, extras, wickets, run rate...'
            }
            className="min-h-[44px] flex-1 rounded-full border border-[#D4D4D8] bg-[#FAF9F6] px-4 text-sm text-[#111111] placeholder-[#A1A1AA] focus:border-[#18181B] focus:bg-white focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#06B6D4] px-5 text-xs font-semibold text-[#09090B] hover:bg-[#0891B2] hover:text-white disabled:opacity-50 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)] transition"
          >
            <Send className="h-4 w-4" />
            <span>{loading ? 'Analyzing...' : 'Ask'}</span>
          </button>
        </form>

        {errorMsg && <p className="mt-2.5 text-xs font-medium text-red-600">{errorMsg}</p>}
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-4 space-y-2 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
          <div className="skeleton-shimmer h-4 w-48 rounded-full" />
          <div className="skeleton-shimmer h-5 w-full rounded-lg" />
        </div>
      )}

      {/* Grounded Answers History */}
      <div className="space-y-3">
        {history.length === 0 && !loading ? (
          <div className="rounded-2xl border border-dashed border-[#D4D4D8] bg-white p-8 text-center text-sm text-[#71717A]">
            Tap a suggested question or use the microphone to query live match facts.
          </div>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-[#E4E4E7] bg-white p-4 space-y-2 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#18181B]">Q: {item.question}</p>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    item.supported
                      ? 'border-[#A7F3D0] bg-[#D1FAE5] text-[#047857]'
                      : 'border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]'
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

              <p className="text-sm text-[#52525B] leading-relaxed">{item.answer}</p>

              {item.verifiedNumbers.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                    Verified Stats:
                  </span>
                  {item.verifiedNumbers.map((num) => (
                    <span
                      key={num}
                      className="font-mono-num rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#047857]"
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
