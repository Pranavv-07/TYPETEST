import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { X, AlertCircle } from 'lucide-react';
import { TypeTestLoader } from './TypeTestLoader';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (role: 'trainer' | 'student' | 'admin') => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { login } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);

    try {
      const res = await login(identifier, password);
      if (res && res.success) {
        let role: 'trainer' | 'student' | 'admin' = res.user?.role || 'student';
        if (!res.user?.role) {
          try {
            const raw = sessionStorage.getItem('testtype_session_user') || localStorage.getItem('testtype_session_user');
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed?.role === 'trainer' || parsed?.role === 'student' || parsed?.role === 'admin') {
                role = parsed.role;
              }
            }
          } catch {}
        }
        setPassword('');
        setErrorMsg('');
        if (onSuccess) onSuccess(role);
        onClose();
      } else {
        setErrorMsg(res?.message || 'Invalid credentials. Please verify your roll number, username, and password.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication error. Please verify your connection.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-in fade-in">
      {isSubmitting && <TypeTestLoader variant="fullscreen" status="Signing you in..." />}
      <div className="bg-[#1C242F] border border-[#282F3A] rounded-xl w-full max-w-sm overflow-hidden text-left">
        <div className="p-5 border-b border-[#282F3A] flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#F0F3F4]">Sign in</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E] transition-colors cursor-pointer"
            aria-label="Close sign in dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="modal-identifier" className="block text-xs font-medium text-[#BABABA]">
              Roll number or username
            </label>
            <input
              id="modal-identifier"
              type="text"
              required
              value={identifier}
              onChange={e => setIdentifier(e.target.value)}
              placeholder="Roll number, trainer, or admin"
              autoComplete="username"
              className="w-full bg-[#111822] border border-[#282F3A] rounded-lg px-3.5 py-2.5 text-sm text-[#F0F3F4] font-mono placeholder-[#808080] focus:outline-none focus:border-[#39C0FA]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="modal-password" className="block text-xs font-medium text-[#BABABA]">
              Password
            </label>
            <input
              id="modal-password"
              type="password"
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter password"
              autoComplete="current-password"
              className="w-full bg-[#111822] border border-[#282F3A] rounded-lg px-3.5 py-2.5 text-sm text-[#F0F3F4] font-mono placeholder-[#808080] focus:outline-none focus:border-[#39C0FA]"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 rounded-lg text-sm font-semibold bg-[#03519B] hover:bg-[#0464BC] text-white transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
};
