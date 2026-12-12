import React, { useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type HTMLMotionProps,
} from 'motion/react';
import { DabUpMark } from './Logo';

export const EASE_SMOOTH = [0.16, 1, 0.3, 1] as const;

export const TypingDots: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`inline-flex items-center gap-1 ${className}`} aria-label="Typing">
    {[0, 1, 2].map((i) => (
      <motion.span
        key={i}
        className="w-1.5 h-1.5 rounded-full bg-[#A78BFA]"
        animate={{ opacity: [0.35, 1, 0.35], y: [0, -2.5, 0] }}
        transition={{
          duration: 0.9,
          repeat: Infinity,
          ease: 'easeInOut',
          delay: i * 0.16,
        }}
      />
    ))}
  </span>
);

interface MagneticButtonProps extends Omit<HTMLMotionProps<'button'>, 'ref'> {
  strength?: number;
}

export const MagneticButton: React.FC<MagneticButtonProps> = ({
  children,
  className = '',
  strength = 0.22,
  disabled,
  onMouseMove,
  onMouseLeave,
  ...rest
}) => {
  const ref = useRef<HTMLButtonElement | null>(null);
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springX = useSpring(x, { stiffness: 320, damping: 24, mass: 0.4 });
  const springY = useSpring(y, { stiffness: 320, damping: 24, mass: 0.4 });

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    onMouseMove?.(e);
    if (reduced || disabled || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = (e.clientX - (rect.left + rect.width / 2)) * strength;
    const dy = (e.clientY - (rect.top + rect.height / 2)) * strength;
    x.set(Math.max(-4, Math.min(4, dx)));
    y.set(Math.max(-4, Math.min(4, dy)));
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    onMouseLeave?.(e);
    x.set(0);
    y.set(0);
  };

  return (
    <motion.button
      ref={ref}
      style={reduced ? undefined : { x: springX, y: springY }}
      whileTap={reduced || disabled ? undefined : { scale: 0.97 }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      disabled={disabled}
      className={className}
      {...rest}
    >
      {children}
    </motion.button>
  );
};

interface AnimatedLikeButtonProps {
  liked: boolean;
  onClick: () => void;
  ariaLabel: string;
  size?: number;
  className?: string;
}

export const AnimatedLikeButton: React.FC<AnimatedLikeButtonProps> = ({
  liked,
  onClick,
  ariaLabel,
  size = 22,
  className = '',
}) => {
  const [pulseSeq, setPulseSeq] = useState(0);

  const handleClick = () => {
    if (!liked) {
      setPulseSeq((s) => s + 1);
    }
    onClick();
  };

  return (
    <motion.button
      whileTap={{ scale: 0.82 }}
      type="button"
      onClick={handleClick}
      aria-label={ariaLabel}
      className={`relative min-h-[40px] min-w-[40px] px-2 flex items-center justify-center rounded-xl transition-colors ${
        liked ? 'text-[#A78BFA]' : 'text-[#A1A1AA] hover:text-white'
      } ${className}`}
    >
      <AnimatePresence>
        {pulseSeq > 0 && liked && (
          <motion.span
            key={pulseSeq}
            initial={{ scale: 0.5, opacity: 0.75 }}
            animate={{ scale: 1.9, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.42, ease: EASE_SMOOTH }}
            className="pointer-events-none absolute w-7 h-7 rounded-full border border-[#A78BFA]/70"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>
      <motion.span
        animate={liked ? { scale: [1, 1.32, 0.94, 1] } : { scale: 1 }}
        transition={{ duration: 0.34, ease: EASE_SMOOTH }}
        className="inline-flex items-center justify-center"
      >
        <Heart
          size={size}
          strokeWidth={1.9}
          className={
            liked
              ? 'fill-[#8B5CF6] text-[#A78BFA] drop-shadow-[0_0_8px_rgba(139,92,246,0.55)]'
              : ''
          }
        />
      </motion.span>
    </motion.button>
  );
};

export const FeedSkeleton: React.FC = () => (
  <div className="space-y-5">
    {Array.from({ length: 2 }).map((_, idx) => (
      <div key={idx} className="rounded-3xl glass-card overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5">
          <div className="w-9 h-9 rounded-full dabup-shimmer shrink-0" />
          <div className="space-y-2 flex-1">
            <div className="h-3 w-32 rounded-md dabup-shimmer" />
            <div className="h-2.5 w-20 rounded-md dabup-shimmer" />
          </div>
        </div>
        <div className="h-72 w-full dabup-shimmer" />
        <div className="p-4 space-y-2.5">
          <div className="h-3 w-24 rounded-md dabup-shimmer" />
          <div className="h-3 w-3/4 rounded-md dabup-shimmer" />
        </div>
      </div>
    ))}
  </div>
);

export const ExploreSkeleton: React.FC = () => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {Array.from({ length: 4 }).map((_, idx) => (
        <div key={idx} className="rounded-2xl glass-card p-3.5 flex items-center gap-3">
          <div className="w-11 h-11 rounded-full dabup-shimmer shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-28 rounded-md dabup-shimmer" />
            <div className="h-2.5 w-20 rounded-md dabup-shimmer" />
          </div>
          <div className="h-8 w-16 rounded-xl dabup-shimmer shrink-0" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="aspect-square rounded-2xl dabup-shimmer border border-white/[0.06]" />
      ))}
    </div>
  </div>
);

export const ProfileSkeleton: React.FC = () => (
  <div className="space-y-6">
    <div className="glass-card rounded-3xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-6">
        <div className="w-24 h-24 rounded-full dabup-shimmer shrink-0" />
        <div className="flex-1 space-y-3">
          <div className="h-6 w-48 rounded-lg dabup-shimmer" />
          <div className="h-3.5 w-28 rounded-md dabup-shimmer" />
          <div className="h-3.5 w-3/4 rounded-md dabup-shimmer" />
        </div>
      </div>
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div key={idx} className="aspect-square rounded-2xl dabup-shimmer border border-white/[0.06]" />
      ))}
    </div>
  </div>
);

export const DabUpSplashScreen: React.FC = () => (
  <div className="min-h-screen dabup-canvas-bg flex flex-col items-center justify-center p-6">
    <motion.div
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.35, ease: EASE_SMOOTH }}
      className="flex flex-col items-center text-center"
    >
      <div className="relative">
        <motion.div
          animate={{ opacity: [0.22, 0.45, 0.22], scale: [0.95, 1.06, 0.95] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -inset-4 rounded-full bg-[#7C3AED]/28 blur-2xl"
        />
        <motion.div
          animate={{ y: [0, -3, 0] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <DabUpMark size={76} className="relative" />
        </motion.div>
      </div>
      <span className="mt-5 text-2xl font-extrabold tracking-tight text-white">
        DAB <span className="text-[#A78BFA]">UP</span>
      </span>
      <p className="mt-1 font-editorial italic text-lg text-[#A1A1AA]">
        Your World, Your Feed.
      </p>
      <div className="mt-5 w-32 h-1 rounded-full bg-white/[0.08] overflow-hidden">
        <motion.div
          className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#6D28D9] via-[#8B5CF6] to-[#C4B5FD]"
          animate={{ x: ['-100%', '220%'] }}
          transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>
    </motion.div>
  </div>
);
