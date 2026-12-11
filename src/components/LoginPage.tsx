import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { AlertCircle } from 'lucide-react';
import { trackEvent } from '../services/analyticsService';
import { TypeTestLoader } from './TypeTestLoader';

interface LoginPageProps {
  onSuccess: (role: 'trainer' | 'student' | 'admin') => void;
  onContinueAsGuest?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onSuccess }) => {
  const { login } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLoading(true);

    try {
      const res = await login(identifier, password);
      if (res && res.success) {
        const raw = sessionStorage.getItem('testtype_session_user') || localStorage.getItem('testtype_session_user');
        let role: 'trainer' | 'student' | 'admin' = 'student';
        if (raw) {
          const user = JSON.parse(raw);
          role = user.role || 'student';
        }

        if (rememberMe) {
          localStorage.setItem('testtype_remember_preference', 'true');
        } else {
          localStorage.removeItem('testtype_remember_preference');
          localStorage.removeItem('testtype_session_user');
          localStorage.removeItem('testtype_user_v2');
        }

        trackEvent('user_login', { role }, 'auth');
        onSuccess(role);
      } else {
        setErrorMsg(
          res?.message ||
          'Invalid credentials. Please verify your roll number, username, and password.'
        );
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Authentication error. Please verify your connection.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-10rem)] flex items-center justify-center px-4 py-8">
      {isLoading && <TypeTestLoader variant="fullscreen" status="Verifying your credentials..." />}
      <div className="w-full max-w-sm space-y-6 text-left">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-slate-100 tracking-tight">
            Sign in
          </h1>
          <p className="text-sm text-slate-400">
            Enter your roll number or username and password.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="bg-[#1C242F] border border-[#282F3A] rounded-xl p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="login-identifier" className="block text-xs font-medium text-[#BABABA]">
              Roll number or username
            </label>
            <input
              id="login-identifier"
              type="text"
              required
              value={identifier}
              onChange={e => setIdentifier(e.target.value)}
              placeholder="Roll number, trainer, or admin"
              autoComplete="username"
              className="w-full bg-[#111822] border border-[#282F3A] rounded-lg px-3.5 py-2.5 text-sm text-[#F0F3F4] font-mono placeholder-[#808080] focus:outline-none focus:border-[#39C0FA] transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="block text-xs font-medium text-[#BABABA]">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter password"
              autoComplete="current-password"
              className="w-full bg-[#111822] border border-[#282F3A] rounded-lg px-3.5 py-2.5 text-sm text-[#F0F3F4] font-mono placeholder-[#808080] focus:outline-none focus:border-[#39C0FA] transition-colors"
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-xs text-[#BABABA] hover:text-[#F0F3F4] select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={e => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border border-[#282F3A] bg-[#111822] accent-[#03519B] cursor-pointer"
            />
            <span>Remember me</span>
          </label>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-2.5 rounded-lg text-sm font-semibold bg-[#03519B] hover:bg-[#0464BC] text-white transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
};
