import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, X } from 'lucide-react';
import type { WorkshopEditSession } from '../../types/rotary';

interface WorkshopInchargeLoginModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (session: WorkshopEditSession) => void;
}

export function WorkshopInchargeLoginModal({
  open,
  onClose,
  onAuthenticated,
}: WorkshopInchargeLoginModalProps) {
  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleClose = () => {
    setError(null);
    setPassword('');
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedId = employeeId.trim().toUpperCase();
    const trimmedPwd = password.trim();
    if (!trimmedId || !trimmedPwd) {
      setError('Enter both Employee ID and password to unlock CHANGE mode.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/workshop-incharge/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employeeId: trimmedId, password: trimmedPwd }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        token?: string;
        employeeId?: string;
        displayName?: string;
        role?: 'ADMINISTRATOR' | 'WORKSHOP_INCHARGE';
        expiresAt?: number;
        error?: string;
      };

      if (!response.ok || !payload.token || !payload.employeeId || !payload.role || !payload.expiresAt) {
        setError(payload.error || 'Authentication failed. Retaining DISPLAY (read-only) mode.');
        return;
      }

      const session: WorkshopEditSession = {
        token: payload.token,
        employeeId: payload.employeeId,
        displayName: payload.displayName || payload.role,
        role: payload.role,
        expiresAt: payload.expiresAt,
      };
      setPassword('');
      setError(null);
      onAuthenticated(session);
    } catch {
      setError('Unable to reach authentication server. Retaining DISPLAY (read-only) mode.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-md border border-[#CBD5E1] bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-[#003B73] px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-amber-300" />
            <div>
              <h2 className="text-sm font-bold leading-tight">Workshop Incharge Authentication</h2>
              <p className="text-[11px] text-blue-200">
                Required to unlock CHANGE mode on Daily Workshop Report
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cancel login"
            className="rounded p-1 hover:bg-white/15 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-[#003B73]">
            <strong>Access Scope:</strong> Verified credentials unlock editing for the Daily
            Workshop Report, 43 Working Blocks Register, and Block Allocation Requests only.
            Other portal modules remain restricted to Administrator.
          </div>

          {error && (
            <div className="rounded border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-900">
              {error}
            </div>
          )}

          <label className="block text-xs">
            <span className="font-bold text-[#1E293B]">Employee ID</span>
            <input
              type="text"
              autoFocus
              autoComplete="username"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              placeholder="Enter Workshop Incharge or Admin ID"
              className="mt-1 w-full rounded border border-[#CBD5E1] px-3 py-2 font-mono text-xs focus:border-[#003B73] focus:outline-none"
            />
          </label>

          <label className="block text-xs">
            <span className="font-bold text-[#1E293B]">Password</span>
            <div className="relative mt-1">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded border border-[#CBD5E1] px-3 py-2 pr-9 font-mono text-xs focus:border-[#003B73] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#003B73] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={handleClose}
              className="rounded border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-slate-50 cursor-pointer"
            >
              Keep Display Mode
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded bg-[#D9232E] px-4 py-2 text-xs font-bold text-white hover:bg-[#b81b25] disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {submitting ? 'Verifying...' : 'Unlock CHANGE Mode'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
