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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-panel-enter w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#0F172A] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/brand/krikbuzz-logo.svg" alt="Krikbuzz" className="h-8 w-8 rounded-lg" />
            <h2 className="text-lg font-bold text-white">
              {mode === 'login' ? 'Sign in to Krikbuzz' : 'Create Fan Account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close auth dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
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
            className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
          >
            <User className="h-3.5 w-3.5" /> Quick Demo Fan
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void quickLogin('admin@krikbuzz.live', 'Admin@12345')}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20"
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Quick Admin
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'signup' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Virat Fan"
                className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="min-h-[42px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white focus:border-emerald-400 focus:outline-none"
            />
          </div>

          {error && <p className="text-xs font-medium text-red-300">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] w-full rounded-xl bg-emerald-500 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition"
          >
            {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Sign Up as Fan'}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-slate-400">
          {mode === 'login' ? 'New here?' : 'Already have an account?'}{' '}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setError(null);
            }}
            className="font-bold text-emerald-400 hover:underline"
          >
            {mode === 'login' ? 'Create fan account' : 'Sign in'}
          </button>
        </p>
      </div>
    </div>
  );
}
