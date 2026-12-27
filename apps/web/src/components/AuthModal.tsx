import type { PublicUser } from '@krikbuzz/shared';
import { ShieldCheck, User, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, ApiClientError } from '../lib/api';

interface Props {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: PublicUser) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.signup({ email, password, name });
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  }

  async function quickLogin(presetEmail: string, presetPassword: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await api.login({ email: presetEmail, password: presetPassword });
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Quick login failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in or sign up"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-panel-enter w-full max-w-md rounded-2xl border border-[#E4E4E7] bg-white p-6 shadow-[0_10px_15px_-3px_rgba(0,0,0,0.1)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/brand/krikbuzz-logo.svg" alt="Krikbuzz" className="h-8 w-8 rounded-lg" />
            <h2 className="font-head text-lg font-bold text-[#111111]">
              {mode === 'login' ? 'Sign in to Krikbuzz' : 'Create Fan Account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close auth dialog"
            className="rounded-full p-1.5 text-[#71717A] hover:bg-[#F4F4F5] hover:text-[#111111]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* One-click Demo Shortcuts */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void quickLogin('fan@krikbuzz.live', 'Fan@12345')}
            className="flex items-center justify-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#D1FAE5] px-3 py-2 text-xs font-semibold text-[#047857] hover:bg-[#A7F3D0] transition"
          >
            <User className="h-3.5 w-3.5" /> Quick Demo Fan
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void quickLogin('admin@krikbuzz.live', 'Admin@12345')}
            className="flex items-center justify-center gap-1.5 rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-3 py-2 text-xs font-semibold text-[#92400E] hover:bg-[#FDE68A] transition"
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Quick Admin
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'signup' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#52525B]">Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Virat Fan"
                className="min-h-[42px] w-full rounded-xl border border-[#D4D4D8] bg-[#FAF9F6] px-3.5 text-sm text-[#111111] placeholder-[#A1A1AA] focus:border-[#18181B] focus:bg-white focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#52525B]">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="min-h-[42px] w-full rounded-xl border border-[#D4D4D8] bg-[#FAF9F6] px-3.5 text-sm text-[#111111] placeholder-[#A1A1AA] focus:border-[#18181B] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#52525B]">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="min-h-[42px] w-full rounded-xl border border-[#D4D4D8] bg-[#FAF9F6] px-3.5 text-sm text-[#111111] placeholder-[#A1A1AA] focus:border-[#18181B] focus:bg-white focus:outline-none"
            />
          </div>

          {error && <p className="text-xs font-semibold text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] w-full rounded-2xl bg-[#18181B] text-sm font-semibold text-white hover:bg-[#27272A] disabled:opacity-50 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.1)] transition"
          >
            {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Sign Up as Fan'}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-[#71717A]">
          {mode === 'login' ? 'New here?' : 'Already have an account?'}{' '}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setError(null);
            }}
            className="font-bold text-[#059669] hover:underline"
          >
            {mode === 'login' ? 'Create fan account' : 'Sign in'}
          </button>
        </p>
      </div>
    </div>
  );
}
