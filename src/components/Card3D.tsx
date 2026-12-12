import { ReactNode, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface Card3DProps {
  children: ReactNode;
  className?: string;
  intensity?: number;
  delay?: number;
}

export function Card3D({
  children,
  className = '',
  intensity = 6,
  delay = 0,
}: Card3DProps) {
  const prefersReducedMotion = useReducedMotion();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rotateX: 0, rotateY: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rotateX: -py * intensity,
      rotateY: px * intensity,
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rotateX: 0, rotateY: 0 });
  };

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      initial={
        prefersReducedMotion
          ? { opacity: 1 }
          : { opacity: 0, y: 20, rotateX: 8 }
      }
      whileInView={{ opacity: 1, y: 0, rotateX: tilt.rotateX, rotateY: tilt.rotateY }}
      viewport={{ once: true, amount: 0.15 }}
      animate={
        prefersReducedMotion
          ? undefined
          : {
              rotateX: tilt.rotateX,
              rotateY: tilt.rotateY,
            }
      }
      transition={{
        type: 'spring',
        stiffness: 220,
        damping: 22,
        delay: tilt.rotateX === 0 && tilt.rotateY === 0 ? delay : 0,
      }}
      style={{
        transformPerspective: 1100,
        transformStyle: 'preserve-3d',
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
