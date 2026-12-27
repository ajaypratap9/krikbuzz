import { Bot, LoaderCircle, Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiClientError } from '../lib/api';

interface Props {
  matchId: string;
  matchTitle: string;
  token: string | null;
}

interface AskEntry {
  id: string;
  question: string;
  answer: string;
  grounded: boolean;
  supported: boolean;
  source: string;
  cached?: boolean;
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
  'Who is batting now?',
  'Who is the top scorer?',
  'What is the current score and target?',
  'How does DRS work?',
  'LBW ka rule kya hai?',
];

export function AskMatchPanel({ matchId, matchTitle, token }: Props) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [history, setHistory] = useState<AskEntry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);

  const mounted = useRef(false);
  const speaking = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const rec = recRef.current;
      if (rec) {
        rec.onresult = rec.onend = rec.onerror = null;
        rec.stop();
      }
      if (speaking.current) window.speechSynthesis?.cancel();
    };
  }, []);

  const SpeechRec =
    typeof window !== 'undefined'
      ? (
          window as unknown as {
            SpeechRecognition?: SpeechRecognitionCtor;
            webkitSpeechRecognition?: SpeechRecognitionCtor;
          }
        ).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor })
          .webkitSpeechRecognition
      : undefined;

  async function askQuestion(qText: string) {
    const clean = qText.trim();
    if (loading) return;
    if (clean.length < 2 || clean.length > 400) {
      setErrorMsg('Ask a question between 2 and 400 characters.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.askMatch(matchId, clean, token);
      if (!mounted.current) return;
      const entry: AskEntry = {
        id: `${Date.now()}`,
        question: clean,
        answer: res.answer,
        grounded: res.grounded,
        supported: res.supported,
        source: res.source,
        cached: res.cached,
      };
      setHistory((prev) => [entry, ...prev]);
      setQuestion((value) => (value.trim() === clean ? '' : value));

      if (speakReplies && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        speaking.current = true;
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
    rec.onerror = () => {
      setListening(false);
      setErrorMsg('Voice input failed. Check microphone permission or type your question.');
    };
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
    <div className="ask-panel animate-panel-enter space-y-4">
      <div className="rounded-2xl border border-[#E4E4E7] bg-white p-3 sm:p-5 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#6137de]">
              <Bot className="h-4 w-4" />
              <span>Ask AI</span>
            </div>
            <h2 className="font-head mt-1 text-lg font-bold text-[#111111]">{matchTitle}</h2>
            <p className="mt-0.5 text-xs text-[#71717A]">
              Ask about this match, cricket rules, players or history. English, Hindi and Hinglish
              welcome.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (speakReplies) window.speechSynthesis?.cancel();
              setSpeakReplies(!speakReplies);
            }}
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
              disabled={loading || listening}
              onClick={() => void askQuestion(q)}
              className="min-w-0 max-w-full rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-1.5 text-xs font-medium text-[#52525B] hover:border-[#6137de] hover:bg-[#f5f2ff] hover:text-[#6137de] transition"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Prompt + Voice Input */}
        <form onSubmit={handleSubmit} className="ask-form mt-4" aria-busy={loading}>
          <button
            type="button"
            disabled={loading}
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
            aria-label="Cricket question"
            maxLength={400}
            minLength={2}
            required
            enterKeyHint="send"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={listening ? 'Listening…' : 'Ask about cricket…'}
            className="min-h-[44px] w-full min-w-0 rounded-full border border-[#D4D4D8] bg-[#f8f8fc] px-3 text-base sm:text-sm text-[#111111] placeholder-[#71717a] focus:border-[#6137de] focus:bg-white"
          />
          <button
            type="submit"
            disabled={loading || listening || question.trim().length < 2}
            aria-label={loading ? 'Asking' : 'Ask'}
            className="ask-submit inline-flex min-h-[44px] justify-center items-center gap-1.5 rounded-full bg-[#6137de] px-4 text-sm font-semibold text-white hover:bg-[#4821be] disabled:opacity-60 transition"
          >
            {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span>Ask</span>
          </button>
        </form>

        {errorMsg && (
          <p role="alert" className="mt-2.5 text-xs font-medium text-red-600">
            {errorMsg}
          </p>
        )}
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-4 space-y-2 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
          <div className="skeleton-shimmer h-4 w-48 rounded-full" />
          <div className="skeleton-shimmer h-5 w-full rounded-lg" />
        </div>
      )}

      {/* Grounded Answers History */}
      <div aria-live="polite" className="space-y-3">
        {history.length === 0 && !loading ? (
          <div className="rounded-2xl border border-dashed border-[#D4D4D8] bg-white p-8 text-center text-sm text-[#71717A]">
            Select a suggestion, type a question or use the microphone.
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
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${item.supported ? 'bg-[#f2eeff] text-[#5126c9]' : 'bg-amber-50 text-amber-900'}`}
                >
                  {item.source === 'groq-cricket'
                    ? 'Groq · Cricket'
                    : item.source === 'groq-verified'
                      ? 'Groq · Match'
                      : item.source === 'deterministic-grounded'
                        ? 'Scorecard · Local'
                        : item.grounded
                          ? 'Outside the scorecard'
                          : 'AI unavailable'}
                  {item.cached && ' · Cached'}
                </span>
              </div>
              <p className="text-sm text-[#41414d] whitespace-pre-wrap leading-relaxed">{item.answer}</p>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
