import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { RedFoxLogo } from '../components/AppShell';
import { ApiError } from '../lib/api';
import { cn } from '../lib/cn';

type AuthMode = 'login' | 'register';

const SPECIMEN_DESK_ROWS = [
  {
    ticker: 'SPY',
    name: 'SPDR S&P 500 ETF',
    last: '589.42',
    change: '+0.64%',
    positive: true,
    band5d: '583.10 – 596.80',
  },
  {
    ticker: 'NVDA',
    name: 'NVIDIA Corp.',
    last: '138.25',
    change: '+2.18%',
    positive: true,
    band5d: '131.40 – 146.90',
  },
  {
    ticker: 'AAPL',
    name: 'Apple Inc.',
    last: '229.80',
    change: '-0.37%',
    positive: false,
    band5d: '224.50 – 234.10',
  },
];

export function AuthPage() {
  const { login, register, loginDemo } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(name.trim(), email.trim(), password);
      }
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Authentication failed. Please verify your credentials.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setDemoLoading(true);
    try {
      await loginDemo();
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to launch demo portfolio. Ensure backend service is reachable.');
      }
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col justify-between bg-[#080D14] px-4 py-8 text-[#E8EFF7] lg:px-8">
      <main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-10 lg:grid-cols-12">
        {/* Left Editorial Overview Column */}
        <section className="space-y-6 lg:col-span-7">
          <div className="flex items-center gap-4">
            <RedFoxLogo className="h-14 w-14" />
            <div>
              <div className="text-xs font-medium tracking-wide text-[#4CC3F7]">
                RedFox Terminal
              </div>
              <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-[#E8EFF7] sm:text-3xl">
                Equity Research &amp; Portfolio Risk
              </h1>
            </div>
          </div>

          <p className="max-w-lg text-sm leading-relaxed text-[#A5B3C4]">
            Multi-horizon price forecasts, technical market structure, and portfolio VaR
            telemetry in a unified research workspace.
          </p>

          {/* Hairline Specimen Market Table */}
          <div className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]">
            <div className="flex items-center justify-between border-b border-[#1D2836] bg-[#0A1018] px-3.5 py-2 text-[11px] font-medium text-[#7E8FA3]">
              <span>Specimen Coverage</span>
              <span className="font-mono-num">5D Horizon</span>
            </div>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#1D2836] text-[11px] font-medium text-[#7E8FA3]">
                  <th className="px-3.5 py-2 font-medium">Ticker</th>
                  <th className="px-3.5 py-2 text-right font-medium">Last</th>
                  <th className="px-3.5 py-2 text-right font-medium">1D Chg</th>
                  <th className="px-3.5 py-2 text-right font-medium">Forecast Band</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D2836]">
                {SPECIMEN_DESK_ROWS.map((row) => (
                  <tr key={row.ticker} className="hover:bg-[#141D28]/50">
                    <td className="px-3.5 py-2.5">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono-num font-semibold text-[#E8EFF7]">
                          {row.ticker}
                        </span>
                        <span className="hidden truncate text-[11px] text-[#7E8FA3] sm:inline">
                          {row.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono-num text-[#E8EFF7]">
                      ${row.last}
                    </td>
                    <td
                      className={cn(
                        'px-3.5 py-2.5 text-right font-mono-num font-medium',
                        row.positive ? 'text-[#34D399]' : 'text-[#F87171]'
                      )}
                    >
                      {row.change}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono-num text-[#A5B3C4]">
                      {row.band5d}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={handleDemo}
              disabled={demoLoading || submitting}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-[#4CC3F7] px-4 py-2.5 text-sm font-medium text-[#04121C] transition-colors hover:bg-[#6FD2F9] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{demoLoading ? 'Launching Demo...' : 'Explore Demo Portfolio'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="text-xs text-[#7E8FA3]">
              Pre-seeded with multi-sector positions &amp; audit history
            </span>
          </div>
        </section>

        {/* Right Flat Sign-In / Create Account Form */}
        <section className="lg:col-span-5">
          <div className="rounded-md border border-[#1D2836] bg-[#0E151E] p-6">
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="mb-5 grid grid-cols-2 gap-1 rounded-md border border-[#1D2836] bg-[#080D14] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={cn(
                  'rounded py-1.5 text-xs font-medium transition-colors',
                  mode === 'login'
                    ? 'bg-[#141D28] text-[#E8EFF7]'
                    : 'text-[#A5B3C4] hover:text-[#E8EFF7]'
                )}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={cn(
                  'rounded py-1.5 text-xs font-medium transition-colors',
                  mode === 'register'
                    ? 'bg-[#141D28] text-[#E8EFF7]'
                    : 'text-[#A5B3C4] hover:text-[#E8EFF7]'
                )}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 rounded-md border border-[#F87171]/40 bg-[#F87171]/10 px-3 py-2 text-xs text-[#FCA5A5]"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="mb-1.5 block text-xs font-medium text-[#A5B3C4]"
                  >
                    Full name
                  </label>
                  <input
                    id="auth-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Claire Vance"
                    className="h-10 w-full rounded-md border border-[#1D2836] bg-[#080D14] px-3 text-sm text-[#E8EFF7] placeholder-[#7E8FA3] focus:border-[#4CC3F7] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="mb-1.5 block text-xs font-medium text-[#A5B3C4]"
                >
                  Email address
                </label>
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analyst@redfox.ai"
                  className="h-10 w-full rounded-md border border-[#1D2836] bg-[#080D14] px-3 text-sm text-[#E8EFF7] placeholder-[#7E8FA3] focus:border-[#4CC3F7] focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-[#A5B3C4]"
                  >
                    Password
                  </label>
                  {mode === 'register' && (
                    <span id="password-hint" className="text-[11px] text-[#7E8FA3]">
                      Minimum 8 characters
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    minLength={mode === 'register' ? 8 : undefined}
                    aria-describedby={mode === 'register' ? 'password-hint' : undefined}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="h-10 w-full rounded-md border border-[#1D2836] bg-[#080D14] pl-3 pr-10 text-sm text-[#E8EFF7] placeholder-[#7E8FA3] focus:border-[#4CC3F7] focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[#A5B3C4] hover:text-[#E8EFF7]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || demoLoading}
                className="mt-1 flex h-10 w-full items-center justify-center rounded-md border border-[#2A394C] bg-[#141D28] text-sm font-medium text-[#E8EFF7] transition-colors hover:border-[#4CC3F7] hover:bg-[#18232F] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? mode === 'login'
                    ? 'Signing In...'
                    : 'Creating Account...'
                  : mode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
              </button>
            </form>

            <div className="mt-5 border-t border-[#1D2836] pt-4 text-center text-xs text-[#7E8FA3]">
              Demo credentials: <code className="font-mono-num text-[#A5B3C4]">demo@redfox.ai</code>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto mt-8 w-full max-w-5xl border-t border-[#1D2836] pt-4 text-center text-[11px] text-[#7E8FA3]">
        Analytical predictions only — not financial advice.
      </footer>
    </div>
  );
}
