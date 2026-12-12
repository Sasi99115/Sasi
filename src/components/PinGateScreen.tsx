import { FormEvent, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { HpclLogo } from './HpclLogo';
import { Card3D } from './Card3D';

interface PinGateScreenProps {
  mode: 'unlock' | 'claim';
  onUnlocked: (token: string) => void;
}

export function PinGateScreen({ mode, onUnlocked }: PinGateScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg('');

    const trimmed = pin.trim();
    if (!/^\d{4,12}$/.test(trimmed)) {
      setErrorMsg('Please enter a numeric PIN (4 to 12 digits).');
      return;
    }

    if (mode === 'claim' && trimmed !== confirmPin.trim()) {
      setErrorMsg('PIN entries do not match. Please re-enter.');
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint =
        mode === 'claim' ? '/api/auth/claim' : '/api/auth/verify';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: trimmed }),
      });

      const data = (await response.json()) as {
        token?: string;
        error?: string;
      };

      if (!response.ok || !data.token) {
        setErrorMsg(data.error || 'Unable to verify PIN. Please try again.');
        return;
      }

      setPin('');
      setConfirmPin('');
      onUnlocked(data.token);
    } catch {
      setErrorMsg('Unable to reach the verification server. Please retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#002247] text-white">
      <div className="h-1.5 w-full bg-[#D51920]" />

      <main className="flex-1 flex items-center justify-center px-5 py-12">
        <Card3D intensity={7} className="w-full max-w-md">
          <div className="bg-white text-[#002247] border-2 border-[#003B73] rounded-lg overflow-hidden shadow-2xl">
            <div className="bg-[#003B73] text-white px-6 py-6 border-b-4 border-[#D51920] flex items-center gap-4">
              <motion.div
                animate={
                  prefersReducedMotion
                    ? undefined
                    : { rotateY: [0, 12, -12, 0] }
                }
                transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
              >
                <HpclLogo size="lg" />
              </motion.div>
              <div>
                <p className="text-[11px] font-mono uppercase tracking-wider text-white/85">
                  HPCL Rotary Department
                </p>
                <h1 className="font-heading text-xl font-bold tracking-tight">
                  Rotary Dhanvantari
                </h1>
              </div>
            </div>

            <div className="p-6 sm:p-7 space-y-5">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-wider text-[#D51920]">
                  {mode === 'claim' ? (
                    <KeyRound className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {mode === 'claim'
                      ? 'First-Time Portal PIN Setup'
                      : 'Protected MWP Video Portal'}
                  </span>
                </div>

                <h2 className="font-heading text-xl font-bold text-[#002247]">
                  {mode === 'claim'
                    ? 'Activate Your Department Access PIN'
                    : 'Enter Access PIN to Continue'}
                </h2>

                <p className="text-sm text-[#244369] leading-relaxed">
                  {mode === 'claim'
                    ? 'Set your private Rotary Department access PIN below (or configure PORTAL_ACCESS_PIN in Settings -> Secrets) to protect MWP video access.'
                    : 'Maintenance Work Practices (MWPs) videos and engineering checklists are restricted to authorized HPCL Rotary personnel.'}
                </p>
              </div>

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="portal-pin-input"
                    className="block text-xs font-semibold text-[#002247] mb-1.5"
                  >
                    {mode === 'claim' ? 'Create Access PIN *' : 'Portal PIN *'}
                  </label>
                  <div className="relative">
                    <input
                      id="portal-pin-input"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoFocus
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      placeholder="Enter numeric PIN"
                      className="w-full pr-11 pl-3.5 py-2.5 text-base font-mono tracking-widest text-[#002247] bg-[#F4F8FC] border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-2 focus:ring-[#003B73]/30"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((prev) => !prev)}
                      aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-9 h-9 text-[#003B73] hover:text-[#D51920] rounded cursor-pointer"
                    >
                      {showPin ? (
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
                      htmlFor="portal-pin-confirm"
                      className="block text-xs font-semibold text-[#002247] mb-1.5"
                    >
                      Confirm Access PIN *
                    </label>
                    <input
                      id="portal-pin-confirm"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value)}
                      placeholder="Re-enter numeric PIN"
                      className="w-full px-3.5 py-2.5 text-base font-mono tracking-widest text-[#002247] bg-[#F4F8FC] border border-[#B3C9E2] rounded-md focus:outline-none focus:border-[#003B73] focus:ring-2 focus:ring-[#003B73]/30"
                    />
                  </div>
                )}

                {errorMsg && (
                  <p
                    role="alert"
                    className="px-3 py-2 text-xs font-semibold text-[#D51920] bg-[#FDF2F2] border border-[#D51920]/30 rounded"
                  >
                    {errorMsg}
                  </p>
                )}

                <motion.button
                  type="submit"
                  disabled={isSubmitting}
                  whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] disabled:opacity-60 rounded-md shadow-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#003B73]"
                >
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isSubmitting
                      ? 'Verifying...'
                      : mode === 'claim'
                        ? 'Save PIN & Enter Portal'
                        : 'Unlock MWP Portal'}
                  </span>
                </motion.button>
              </form>
            </div>
          </div>
        </Card3D>
      </main>

      <footer className="py-4 text-center text-xs text-white/85 border-t border-[#1A4B84]">
        Rotary Dhanvantari · HPCL Rotary Equipment Maintenance · Credits: SASI KUMAR
      </footer>
    </div>
  );
}
