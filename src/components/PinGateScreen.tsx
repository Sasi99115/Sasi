import { FormEvent, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { HpclLogo } from './HpclLogo';
import { Card3D } from './Card3D';
import type { AuthSession } from '../types/rotary';

interface PinGateScreenProps {
  mode: 'unlock' | 'claim';
  onUnlocked: (session: AuthSession) => void;
  onCancel?: () => void;
}

export function PinGateScreen({
  mode,
  onUnlocked,
  onCancel,
}: PinGateScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg('');

    const normalizedId = employeeId.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9._-]{1,31}$/.test(normalizedId)) {
      setErrorMsg(
        'Enter a valid HPCL Employee ID (2–32 alphanumeric characters, e.g. 32003526).',
      );
      return;
    }

    const trimmedPw = password.trim();
    if (trimmedPw.length < 4 || trimmedPw.length > 64) {
      setErrorMsg('Enter the portal password (4 to 64 characters).');
      return;
    }

    if (mode === 'claim' && trimmedPw !== confirmPassword.trim()) {
      setErrorMsg('Password entries do not match. Please re-enter.');
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint =
        mode === 'claim' ? '/api/auth/claim' : '/api/auth/verify';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: normalizedId,
          password: trimmedPw,
        }),
      });

      const data = (await response.json()) as {
        token?: string;
        employeeId?: string;
        role?: 'ADMINISTRATOR' | 'STANDARD_USER';
        expiresAt?: number;
        error?: string;
      };

      if (!response.ok || !data.token || !data.employeeId || !data.role) {
        setErrorMsg(
          data.error || 'Unable to verify credentials. Please try again.',
        );
        return;
      }

      setPassword('');
      setConfirmPassword('');
      onUnlocked({
        token: data.token,
        employeeId: data.employeeId,
        role: data.role,
        expiresAt: data.expiresAt ?? Date.now() + 8 * 60 * 60 * 1000,
      });
    } catch {
      setErrorMsg('Unable to reach the authentication server. Please retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className={
        onCancel
          ? 'w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-lg shadow-2xl bg-[#E8EEF5] text-[#1E293B]'
          : 'min-h-screen flex flex-col bg-[#E8EEF5] text-[#1E293B]'
      }
    >
      <div className="h-1.5 w-full bg-[#D9232E]" />

      <main
        className={
          onCancel
            ? 'p-2 sm:p-3 flex items-center justify-center'
            : 'flex-1 flex items-center justify-center px-5 py-10'
        }
      >
        <Card3D intensity={6} className="w-full max-w-lg">
          <div className="portal-card border-[#CBD5E1] shadow-lg">
            <div className="card-hdr-blue text-white px-6 py-5 border-b-4 border-[#D9232E] flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <motion.div
                  animate={
                    prefersReducedMotion
                      ? undefined
                      : { rotateY: [0, 10, -10, 0] }
                  }
                  transition={{
                    duration: 5,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                >
                  <HpclLogo size="lg" />
                </motion.div>
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-white/85">
                    HPCL Visakh Refinery · Rotary Maintenance
                  </p>
                  <h1 className="text-xl font-bold tracking-tight">
                    Rotary Dhanvantari Portal
                  </h1>
                </div>
              </div>
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label="Close sign in dialog"
                  className="p-1.5 rounded text-white/80 hover:text-white hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            <div className="p-6 sm:p-7 space-y-5 bg-white">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#D9232E]">
                  {mode === 'claim' ? (
                    <KeyRound className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {mode === 'claim'
                      ? 'Initial Department Portal Setup'
                      : 'Employee ID & Access Password Gate'}
                  </span>
                </div>

                <h2 className="text-xl font-extrabold text-[#003B73]">
                  {mode === 'claim'
                    ? 'Initialize Shared Department Access'
                    : 'Sign In to Rotary Dhanvantari'}
                </h2>

                <p className="text-sm text-[#475569] leading-relaxed">
                  {mode === 'claim'
                    ? 'Enter your HPCL Employee ID and set the department access password to initialize the encrypted session gateway.'
                    : 'Enter your HPCL Employee ID and the department shared access password to access Equipment Master, 5-Zone Schedules, MTTR/MTBF Reliability, and Overhauling Library.'}
                </p>
              </div>

              <div className="rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-amber-900">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Temporary Shared-Password Security Notice (Operational Accountability)
                  </span>
                </div>
                <p className="leading-relaxed text-[11px] text-amber-900/90">
                  This portal currently uses a temporary shared department password paired with your self-entered Employee ID for operational tracking, not individual identity verification or cryptographic non-repudiation. Server-side roles assign{' '}
                  <span className="font-mono font-bold">ADMINISTRATOR</span>{' '}
                  privileges strictly to authorized Admin Employee ID{' '}
                  <span className="font-mono font-bold">32003526</span>.
                </p>
              </div>

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="portal-employee-id"
                    className="block text-xs font-bold text-[#0F172A] mb-1.5"
                  >
                    Employee ID *
                  </label>
                  <div className="relative">
                    <UserCheck
                      className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="portal-employee-id"
                      type="text"
                      autoComplete="username"
                      autoFocus
                      value={employeeId}
                      onChange={(e) =>
                        setEmployeeId(e.target.value.toUpperCase())
                      }
                      placeholder="Enter your HPCL Employee ID (e.g. 32003526)"
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono uppercase text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-2 focus:ring-[#003B73]/30"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="portal-password-input"
                    className="block text-xs font-bold text-[#0F172A] mb-1.5"
                  >
                    {mode === 'claim'
                      ? 'Set Department Password *'
                      : 'Access Password *'}
                  </label>
                  <div className="relative">
                    <input
                      id="portal-password-input"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter department password"
                      className="w-full pr-11 pl-3.5 py-2.5 text-sm font-mono text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-2 focus:ring-[#003B73]/30"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? 'Hide password' : 'Show password'
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-9 h-9 text-[#003B73] hover:text-[#D9232E] rounded cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {mode === 'claim' && (
                  <div>
                    <label
                      htmlFor="portal-password-confirm"
                      className="block text-xs font-bold text-[#0F172A] mb-1.5"
                    >
                      Confirm Password *
                    </label>
                    <input
                      id="portal-password-confirm"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter department password"
                      className="w-full px-3.5 py-2.5 text-sm font-mono text-[#0F172A] bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:border-[#003B73] focus:ring-2 focus:ring-[#003B73]/30"
                    />
                  </div>
                )}

                {errorMsg && (
                  <p
                    role="alert"
                    className="px-3 py-2 text-xs font-bold text-[#D9232E] bg-[#FEF2F2] border border-[#FECACA] rounded"
                  >
                    {errorMsg}
                  </p>
                )}

                <motion.button
                  type="submit"
                  disabled={isSubmitting}
                  whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#D9232E] hover:bg-[#B8141E] disabled:opacity-60 rounded-md shadow-xs transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#003B73]"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isSubmitting
                      ? 'Authenticating...'
                      : mode === 'claim'
                        ? 'Save Password & Sign In'
                        : 'Verify Credentials & Enter Portal'}
                  </span>
                </motion.button>

                {onCancel && (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold text-[#003B73] bg-[#F8FAFC] hover:bg-[#E2E8F0] border border-[#CBD5E1] rounded-md transition-colors cursor-pointer"
                  >
                    Continue Without Signing In
                  </button>
                )}
              </form>
            </div>
          </div>
        </Card3D>
      </main>

      {!onCancel && (
        <footer className="py-4 text-center text-xs font-medium text-[#475569] bg-white border-t border-[#CBD5E1]">
          Rotary Dhanvantari · HPCL Visakh Refinery Mechanical Maintenance ·
          Initiated &amp; Built by Mekala Sasi Kumar (32003526)
        </footer>
      )}
    </div>
  );
}
