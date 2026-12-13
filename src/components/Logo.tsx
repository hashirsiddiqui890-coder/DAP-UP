import React, { useState } from 'react';
import { BadgeCheck } from 'lucide-react';

export const DABUP_LOGO_SRC = '/assets/aistudio/Vibrant_Four-Quadrant_Gear_Emblem_4a2afd6a.png';

interface LogoProps {
  variant?: 'mark' | 'full' | 'splash';
  className?: string;
  showTagline?: boolean;
  compact?: boolean;
}

export const DabUpMark: React.FC<{ size?: number; className?: string }> = ({
  size = 38,
  className = '',
}) => (
  <img
    src={DABUP_LOGO_SRC}
    alt="DAB UP logo"
    width={size}
    height={size}
    style={{ width: size, height: size }}
    draggable={false}
    className={`shrink-0 object-contain select-none ${className}`}
  />
);

export const DabUpLogo: React.FC<LogoProps> = ({
  variant = 'full',
  className = '',
  showTagline = false,
  compact = false,
}) => {
  if (variant === 'mark') {
    return <DabUpMark size={compact ? 28 : 38} className={className} />;
  }

  if (variant === 'splash') {
    return (
      <div className={`flex flex-col items-center text-center ${className}`}>
        <div className="relative">
          <DabUpMark size={76} className="relative" />
        </div>
        <span className="mt-4 text-2xl font-extrabold tracking-tight text-zinc-950 dark:text-white">
          DAB <span className="text-[#556B00] dark:text-[#D6F51B]">UP</span>
        </span>
        {showTagline && (
          <p className="mt-1 font-editorial italic text-lg text-zinc-600 dark:text-[#A1A1AA]">
            Your World, Your Feed.
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex items-center ${compact ? 'gap-2' : 'gap-3'} whitespace-nowrap shrink-0 ${className}`}
    >
      <DabUpMark size={compact ? 28 : 36} />
      <div className="flex flex-col leading-none">
        <span
          className={`${
            compact ? 'text-[15px]' : 'text-[17px]'
          } font-extrabold tracking-tight text-zinc-950 dark:text-white`}
        >
          DAB UP
        </span>
        {showTagline && (
          <span className="mt-0.5 font-editorial italic text-[13px] text-zinc-500 dark:text-[#A1A1AA] tracking-normal">
            Your World, Your Feed.
          </span>
        )}
      </div>
    </div>
  );
};

export const VerifiedBadge: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <span
    className="inline-flex items-center justify-center shrink-0"
    title="Verified DAB UP Account"
    aria-label="Verified account"
  >
    <BadgeCheck
      size={size}
      strokeWidth={2}
      className="fill-[#D6F51B] text-[#171A08]"
    />
  </span>
);

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  ring?: boolean;
  online?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-24 h-24 text-2xl',
};

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  size = 'md',
  ring = false,
  online = false,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'DU';

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div
        className={`${SIZE_CLASSES[size]} rounded-full overflow-hidden flex items-center justify-center font-bold text-zinc-900 dark:text-white bg-zinc-200 dark:bg-zinc-800 ${
          ring
            ? 'ring-2 ring-[#D6F51B] ring-offset-2 ring-offset-[#FAFAFA] dark:ring-offset-[#09090B]'
            : 'border border-black/[0.08] dark:border-white/[0.10]'
        }`}
      >
        {src && !failed ? (
          <img
            src={src}
            alt={name}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>
      {online && (
        <span
          className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[#FAFAFA] dark:ring-[#111114]"
          title="Online now"
        />
      )}
    </div>
  );
};
