import React, { useState } from 'react';
import { BadgeCheck } from 'lucide-react';

export const DABUP_LOGO_SRC = '/assets/aistudio/Vibrant_Four-Quadrant_Gear_Emblem_4a2afd6a.png';

interface LogoProps {
  variant?: 'mark' | 'full' | 'splash';
  className?: string;
  showTagline?: boolean;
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
}) => {
  if (variant === 'mark') {
    return <DabUpMark size={38} className={className} />;
  }

  if (variant === 'splash') {
    return (
      <div className={`flex flex-col items-center text-center ${className}`}>
        <div className="relative">
          <div className="absolute -inset-4 rounded-full bg-[#7C3AED]/28 blur-2xl" />
          <DabUpMark size={76} className="relative" />
        </div>
        <span className="mt-4 text-2xl font-extrabold tracking-tight text-white">
          DAB <span className="text-[#8B5CF6]">UP</span>
        </span>
        {showTagline && (
          <p className="mt-1 font-editorial italic text-lg text-[#A1A1AA]">
            Your World, Your Feed.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-3 whitespace-nowrap shrink-0 ${className}`}>
      <DabUpMark size={36} />
      <div className="flex flex-col leading-none">
        <span className="text-[17px] font-extrabold tracking-tight text-white">
          DAB <span className="text-[#A78BFA]">UP</span>
        </span>
        {showTagline && (
          <span className="mt-0.5 font-editorial italic text-[13px] text-[#A1A1AA] tracking-normal">
            Your World, Your Feed.
          </span>
        )}
      </div>
    </div>
  );
};

export const VerifiedBadge: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <span
    className="inline-flex items-center justify-center shrink-0 text-[#A78BFA]"
    title="Verified DAB UP Account"
    aria-label="Verified account"
  >
    <BadgeCheck size={size} strokeWidth={2} className="fill-[#6D28D9]/30 text-[#A78BFA]" />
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
        className={`${SIZE_CLASSES[size]} rounded-full overflow-hidden flex items-center justify-center font-bold text-white bg-gradient-to-br from-[#6D28D9]/80 via-[#2E1065]/70 to-[#18181D] ${
          ring
            ? 'ring-2 ring-[#8B5CF6] ring-offset-2 ring-offset-[#0D0D10]'
            : 'border border-white/[0.10]'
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
          className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#A78BFA] ring-2 ring-[#151519] shadow-[0_0_8px_rgba(167,139,250,0.75)]"
          title="Online now"
        />
      )}
    </div>
  );
};
