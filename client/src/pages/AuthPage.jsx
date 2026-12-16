import { useState } from 'react';
import { ArrowRight, KeyRound, Webhook } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export function AuthPage() {
  const { login, register, loginDemo } = useAuth();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await login({ email, password });
      } else {
        await register({ name, email, password });
      }
    } catch (err) {
      setError(err?.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setDemoLoading(true);
    try {
      await loginDemo();
    } catch (err) {
      setError(err?.message || 'Unable to launch demo workspace');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="bg-tech-grid flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-[380px] rounded-lg border border-[#E4E4E0] bg-white p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-[#E4E4E0] bg-[#F7F7F5]">
            <Webhook className="h-4 w-4 text-[#141413]" strokeWidth={1.75} />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-[#141413]">Hookbench</h1>
            <p className="text-[11px] text-[#5C5C57]">
              Webhook capture, HMAC verification &amp; schema drift
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 rounded-md border border-[#E4E4E0] bg-[#F7F7F5] p-0.5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`rounded py-1.5 text-xs font-medium transition-colors ${
              mode === 'login'
                ? 'bg-white text-[#141413] shadow-[0_0_0_1px_#E4E4E0]'
                : 'text-[#5C5C57] hover:text-[#141413]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`rounded py-1.5 text-xs font-medium transition-colors ${
              mode === 'register'
                ? 'bg-white text-[#141413] shadow-[0_0_0_1px_#E4E4E0]'
                : 'text-[#5C5C57] hover:text-[#141413]'
            }`}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-[#141413]">Full Name</label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Mehta"
                className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 text-xs text-[#141413] outline-none focus:border-[#18181B]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#141413]">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="engineer@company.com"
              className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 text-xs text-[#141413] outline-none focus:border-[#18181B]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#141413]">Password</label>
            <input
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'Minimum 8 characters' : '••••••••'}
              className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-1.5 text-xs text-[#141413] outline-none focus:border-[#18181B]"
            />
          </div>

          <button
            type="submit"
            disabled={loading || demoLoading}
            className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-md bg-[#18181B] px-3 py-2 text-xs font-medium text-white hover:bg-[#27272A] disabled:opacity-60"
          >
            <span>
              {loading
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
            </span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </form>

        <div className="my-4 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#E4E4E0]" />
          <span className="text-[11px] text-[#8A8A83]">or</span>
          <div className="h-px flex-1 bg-[#E4E4E0]" />
        </div>

        <button
          type="button"
          onClick={handleDemo}
          disabled={loading || demoLoading}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#E4E4E0] bg-[#F7F7F5] px-3 py-2 text-xs font-medium text-[#141413] hover:bg-[#F1F1EE] disabled:opacity-60"
        >
          <KeyRound className="h-3.5 w-3.5 text-[#5C5C57]" strokeWidth={1.75} />
          <span>{demoLoading ? 'Preparing Workspace...' : 'Open Seeded Demo Workspace'}</span>
        </button>
      </div>
    </div>
  );
}
