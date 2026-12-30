import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  ArrowRight,
  Route,
  ShieldCheck,
  HardHat,
} from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = identifier.trim();
    if (!trimmed) {
      setErrorMessage('Please enter your username or email address.');
      return;
    }
    if (trimmed.length < 3) {
      setErrorMessage('Username or email must be at least 3 characters.');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await login(trimmed, password);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Authentication failed. Please verify your credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center bg-[#02060D] text-white font-sans overflow-hidden px-4 py-8">
      <div className="absolute inset-0 pointer-events-none z-0">
        <div className="absolute inset-0 bg-gradient-to-tr from-[#02060D] via-[#040A17] to-[#0A1628]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_var(--tw-gradient-stops))] from-[#00E599]/10 via-transparent to-transparent" />
      </div>

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="text-center space-y-2.5">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#081220] border border-[#00E599]/30 shadow-xl shadow-black/60 mb-1">
            <HardHat className="w-7 h-7 text-[#00E599]" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00E599]/15 border border-[#00E599]/30 text-[#00E599] text-[11px] font-bold uppercase tracking-wider mb-1.5">
              <Route className="w-3.5 h-3.5" />
              <span>BFHL • National Highway 12</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white leading-tight">
              Field Operations Portal
            </h1>
            <p className="text-xs text-slate-400 mt-1 font-mono">
              Baharampore–Farakka Section (KM 191+700 to KM 292+300 • West Bengal)
            </p>
          </div>
        </div>

        <div className="bg-[#060D19]/95 border border-white/15 rounded-3xl p-6 sm:p-8 shadow-2xl shadow-black/90 backdrop-blur-xl">
          <div className="mb-5 border-b border-white/10 pb-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#00E599]" />
              <span>Authorized Portal Sign In</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Sign in with your issued BFHL Team Lead or Administrator credentials.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mb-4 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 font-medium leading-relaxed">{errorMessage}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="bfhl-login-identifier"
                className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Username or Email *
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="bfhl-login-identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter username or official email"
                  autoComplete="username"
                  className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-[#10192A] border border-white/15 rounded-xl text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00E599] focus:ring-1 focus:ring-[#00E599]/30 transition-all font-mono"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="bfhl-login-password"
                className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5"
              >
                Portal Password *
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="bfhl-login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  autoComplete="current-password"
                  className="w-full min-h-[44px] pl-10 pr-11 py-2.5 bg-[#10192A] border border-white/15 rounded-xl text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00E599] focus:ring-1 focus:ring-[#00E599]/30 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[46px] mt-2 py-3 px-4 rounded-xl bg-gradient-to-r from-[#00E599] to-[#00B377] hover:from-[#00F5A3] hover:to-[#00C583] text-black font-extrabold text-sm tracking-wide transition-all shadow-lg shadow-[#00E599]/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <>
                  <span>Sign In to Field Portal</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-white/10 flex items-start gap-2 text-[11px] text-slate-400">
            <ShieldCheck className="w-4 h-4 text-[#00E599] shrink-0 mt-0.5" />
            <span>
              Public registration is disabled. Team Lead accounts are provisioned by the BFHL Project Administrator.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
