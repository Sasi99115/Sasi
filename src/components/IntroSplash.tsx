import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight } from 'lucide-react';

interface IntroSplashProps {
  onComplete: () => void;
}

export function IntroSplash({ onComplete }: IntroSplashProps) {
  const prefersReducedMotion = useReducedMotion();
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, 2400);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, 2800);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleContinueNow = () => {
    setFadingOut(true);
    window.setTimeout(onComplete, 200);
  };

  return (
    <div
      style={{ perspective: 1200 }}
      className={`min-h-screen flex flex-col items-center justify-center bg-[#E8EEF5] text-[#0F172A] px-6 overflow-hidden transition-opacity duration-400 ${
        fadingOut ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Top HPCL Red Accent Rule */}
      <div className="fixed top-0 inset-x-0 h-1.5 bg-[#D9232E]" />

      <div
        style={{ transformStyle: 'preserve-3d' }}
        className="flex flex-col items-center text-center max-w-md space-y-8 bg-white border border-[#CBD5E1] rounded-md px-10 py-10 shadow-xl"
      >
        {/* 3D Animated "RD" Rotary Dhanvantari Crest Emblem */}
        <motion.div
          initial={
            prefersReducedMotion
              ? { opacity: 1 }
              : { opacity: 0, rotateY: -90, scale: 0.72 }
          }
          animate={
            prefersReducedMotion
              ? { opacity: 1 }
              : {
                  opacity: 1,
                  rotateY: [0, 14, -14, 0],
                  rotateX: [0, -6, 6, 0],
                  scale: 1,
                }
          }
          transition={{
            opacity: { duration: 0.5 },
            scale: { type: 'spring', stiffness: 180, damping: 16 },
            rotateY: {
              duration: 3.4,
              repeat: Infinity,
              ease: 'easeInOut',
            },
            rotateX: {
              duration: 4.2,
              repeat: Infinity,
              ease: 'easeInOut',
            },
          }}
          style={{ transformStyle: 'preserve-3d' }}
          className="relative flex items-center justify-center"
        >
          {/* Orbiting 3D Ring */}
          <motion.div
            aria-hidden="true"
            animate={
              prefersReducedMotion
                ? undefined
                : { rotateZ: 360 }
            }
            transition={{
              duration: 8,
              repeat: Infinity,
              ease: 'linear',
            }}
            className="absolute w-40 h-40 pointer-events-none"
          >
            <svg width="160" height="160" viewBox="0 0 160 160" fill="none">
              <circle
                cx="80"
                cy="80"
                r="76"
                stroke="#003B73"
                strokeOpacity="0.3"
                strokeWidth="1.5"
                strokeDasharray="6 6"
              />
            </svg>
          </motion.div>

          <svg
            width="142"
            height="142"
            viewBox="0 0 140 140"
            fill="none"
            role="img"
            aria-label="3D Animated Rotary Dhanvantari Emblem"
            className="drop-shadow-lg"
          >
            <circle cx="70" cy="70" r="65" stroke="#003B73" strokeWidth="2.5" />
            <circle cx="70" cy="70" r="57" fill="#003B73" stroke="#D9232E" strokeWidth="3.5" />
            <circle cx="70" cy="70" r="50" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="1" />

            {/* Layered 3D depth shadow behind RD */}
            <text
              x="72.5"
              y="88"
              textAnchor="middle"
              fill="#D9232E"
              fontSize="52"
              fontWeight="800"
              fontStyle="italic"
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              RD
            </text>

            {/* Primary White RD Monogram */}
            <text
              x="70"
              y="85.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="52"
              fontWeight="800"
              fontStyle="italic"
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              RD
            </text>

            <path
              d="M 44 104 Q 70 111 96 104"
              stroke="#D9232E"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </svg>
        </motion.div>

        {/* 3D Perspective Reveal for Rotary Dhanvantari */}
        <motion.div
          initial={
            prefersReducedMotion
              ? { opacity: 1 }
              : { opacity: 0, rotateX: 35, y: 20 }
          }
          animate={{ opacity: 1, rotateX: 0, y: 0 }}
          transition={{ duration: 0.7, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-3"
        >
          <p className="text-xs font-mono font-bold uppercase tracking-[0.2em] text-[#D9232E]">
            HPCL Visakh Refinery · Rotary Maintenance
          </p>

          <h1
            className="font-sans font-extrabold text-3xl sm:text-4xl tracking-tight text-[#003B73] leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Rotary{' '}
            <span className="text-[#003B73] underline decoration-[#D9232E] decoration-2 underline-offset-8">
              Dhanvantari
            </span>
          </h1>

          <div className="pt-4">
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.04, y: -2 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97, y: 1 }}
              onClick={handleContinueNow}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white bg-[#D9232E] hover:bg-[#B8141E] rounded-md shadow-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#003B73]"
            >
              <span>Enter Portal</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </motion.button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
