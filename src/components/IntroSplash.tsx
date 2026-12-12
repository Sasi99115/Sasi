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
      className={`min-h-screen flex flex-col items-center justify-center bg-[#002247] text-white px-6 overflow-hidden transition-opacity duration-400 ${
        fadingOut ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Top HPCL Red Accent Rule */}
      <div className="fixed top-0 inset-x-0 h-1.5 bg-[#D51920]" />

      <div
        style={{ transformStyle: 'preserve-3d' }}
        className="flex flex-col items-center text-center max-w-md space-y-8"
      >
        {/* 3D Animated Capital "S" Crest Emblem */}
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
            className="absolute w-40 h-40 rounded-full border border-dashed border-white/30"
          />

          <svg
            width="142"
            height="142"
            viewBox="0 0 140 140"
            fill="none"
            role="img"
            aria-label="3D Animated Capital S Emblem"
            className="drop-shadow-2xl"
          >
            <circle cx="70" cy="70" r="65" stroke="#FFFFFF" strokeWidth="2.5" />
            <circle cx="70" cy="70" r="57" fill="#003B73" stroke="#D51920" strokeWidth="3.5" />
            <circle cx="70" cy="70" r="50" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="1" />

            {/* Layered 3D depth shadow behind S */}
            <text
              x="73"
              y="98"
              textAnchor="middle"
              fill="#D51920"
              fontSize="78"
              fontWeight="700"
              fontStyle="italic"
              fontFamily="Cormorant Garamond, Georgia, serif"
            >
              S
            </text>

            {/* Primary White Capital S */}
            <text
              x="70"
              y="95"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="78"
              fontWeight="700"
              fontStyle="italic"
              fontFamily="Cormorant Garamond, Georgia, serif"
            >
              S
            </text>

            <path
              d="M 44 106 Q 70 113 96 106"
              stroke="#D51920"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </svg>
        </motion.div>

        {/* 3D Perspective Reveal for "Created by Sasi" */}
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
          <p className="text-xs font-mono uppercase tracking-[0.28em] text-white/85">
            Rotary Dhanvantari · HPCL MWPs
          </p>

          <h1
            className="font-signature italic font-semibold text-4xl sm:text-5xl tracking-wide text-white leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Created by{' '}
            <span className="text-white underline decoration-[#D51920] decoration-2 underline-offset-8">
              Sasi
            </span>
          </h1>

          <div className="pt-4">
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.04, y: -2 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97, y: 1 }}
              onClick={handleContinueNow}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold uppercase tracking-wider text-white bg-[#D51920] hover:bg-[#AD1117] rounded-md shadow-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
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
