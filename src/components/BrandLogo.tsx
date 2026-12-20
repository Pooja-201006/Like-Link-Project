import React from 'react';

interface BrandLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'light',
  size = 'md',
  showTagline = false,
}) => {
  const iconSize = size === 'lg' ? 'h-14 w-14' : size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  const titleClass =
    size === 'lg'
      ? 'text-3xl font-extrabold tracking-tight'
      : size === 'sm'
      ? 'text-base font-bold tracking-tight'
      : 'text-lg font-bold tracking-tight';

  const textColor = variant === 'light' ? 'text-white' : 'text-[#0B192C]';
  const subColor = variant === 'light' ? 'text-slate-300' : 'text-slate-500';

  return (
    <div className={`inline-flex items-center gap-3 ${size === 'lg' ? 'flex-col text-center gap-4' : ''}`}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 128 128"
        fill="none"
        className={`${iconSize} shrink-0`}
        aria-hidden="true"
      >
        <rect
          width="128"
          height="128"
          rx="28"
          fill={variant === 'light' ? '#132744' : '#0B192C'}
        />
        <circle cx="64" cy="19" r="5.5" fill="#DC2626" />
        <path
          d="M64 28L96 38V63C96 83.5 81.8 97.4 64 104C46.2 97.4 32 83.5 32 63V38L64 28Z"
          fill="#0B192C"
          stroke="#FFFFFF"
          strokeWidth="5.5"
          strokeLinejoin="round"
        />
        <path
          d="M36 65H48L55 46L63 83L71 56L77 65H92"
          stroke="#16A34A"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div className="min-w-0">
        <div className={`${titleClass} ${textColor} whitespace-nowrap`}>LIFE LINK</div>
        {showTagline && (
          <p className={`mt-1 text-sm leading-relaxed ${subColor} max-w-xs`}>
            Prevent Accidents. Detect Faster. Respond Smarter. Save Lives.
          </p>
        )}
      </div>
    </div>
  );
};
