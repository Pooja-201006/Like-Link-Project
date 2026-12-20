import React from 'react';
import { BrandLogo } from './BrandLogo';

interface SplashScreenProps {
  message?: string;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  message = 'Initializing safety systems...',
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B192C] px-6 text-white"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center animate-fade-up">
        <BrandLogo variant="light" size="lg" showTagline />

        <div className="mt-10 w-56 overflow-hidden rounded-full bg-white/15 h-1.5">
          <div className="h-full w-full rounded-full bg-[#16A34A] animate-splash-progress" />
        </div>

        <p className="mt-4 text-xs font-medium tracking-wide text-slate-300">{message}</p>
      </div>
    </div>
  );
};
