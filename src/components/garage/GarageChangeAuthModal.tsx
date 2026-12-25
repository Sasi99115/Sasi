import React, { useState } from 'react';
import { Loader2, Lock, ShieldCheck, X } from 'lucide-react';
import type { GarageChangeSession } from '../../types/rotary';

interface GarageChangeAuthModalProps {
  portalToken: string;
  onSuccess: (session: GarageChangeSession) => void;
  onCancel: () => void;
}

export const GarageChangeAuthModal: React.FC<GarageChangeAuthModalProps> = ({
  portalToken,
  onSuccess,
  onCancel,
}) => {
  const [loginId, setLoginId] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!loginId.trim() || !pin) {
      setError('Enter your Garage Incharge Login ID and PIN.');
      return;
    }
    setSubmitting(true);
    try {
      const resp = await fetch('/api/garage/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${portalToken}`,
        },
        body: JSON.stringify({ loginId: loginId.trim(), pin }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.changeToken) {
        throw new Error(data.error || 'Authorisation failed.');
      }
      setPin('');
      onSuccess({
        changeToken: data.changeToken,
        loginId: data.loginId,
        displayName: data.displayName,
        roleLabel: data.roleLabel,
        expiresAt: data.expiresAt,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to validate authorisation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
        <div className="card-hdr-crimson flex items-center justify-between px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4" />
            <h3 className="text-sm font-extrabold uppercase tracking-wide">
              GARAGE INCHARGE LOGIN
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded p-1 text-white/80 hover:bg-white/15 hover:text-white"
            aria-label="Cancel login"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <p className="text-xs leading-relaxed text-slate-600">
            Entering <strong>GARAGE INCHARGE – AUTHORISED ACCESS</strong> unlocks protected approvals, scheduling, technician completion, VRR workflows, and FLR issue verification. Credentials are verified securely by the server.
          </p>

          {error && (
            <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-700">
              Login ID *
            </label>
            <input
              type="text"
              autoComplete="username"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              placeholder="Enter Garage Incharge Login ID"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-[#003B73] focus:outline-none focus:ring-2 focus:ring-[#003B73]/20"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-700">
              PIN *
            </label>
            <input
              type="password"
              autoComplete="current-password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Enter PIN"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#003B73] focus:outline-none focus:ring-2 focus:ring-[#003B73]/20"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="cursor-pointer rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Return to Display
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#D9232E] px-5 py-2 text-xs font-extrabold uppercase tracking-wide text-white shadow hover:bg-[#B8141E] disabled:opacity-60"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {submitting ? 'Verifying...' : 'Login as Garage Incharge'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
