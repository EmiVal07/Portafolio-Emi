import React from 'react';
import { BookOpen, Check } from 'lucide-react';

interface LoadingSplashProps {
  exiting: boolean;
  progress?: number;
  subtitle?: string;
}

function getStatusLabel(progress: number, customSubtitle?: string): string {
  if (customSubtitle) return customSubtitle;
  if (progress >= 100) return 'Portafolio actualizado';
  if (progress >= 75) return 'Sincronizando trabajos y calendario';
  if (progress >= 40) return 'Cargando materias y cronograma';
  return 'Conectando con el portafolio';
}

export const LoadingSplash: React.FC<LoadingSplashProps> = ({
  exiting,
  progress = 20,
  subtitle,
}) => {
  const clampedProgress = Math.max(8, Math.min(100, Math.round(progress)));
  const isComplete = clampedProgress >= 100;
  const statusText = getStatusLabel(clampedProgress, subtitle);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-hidden={exiting}
      className={`fixed inset-0 z-[80] bg-zinc-50 dark:bg-[#0B0B0D] text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-6 overflow-hidden ${
        exiting ? 'animate-splash-exit pointer-events-none' : ''
      }`}
    >
      {/* Warm ambient breathing glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-[360px] h-[360px] rounded-full bg-gradient-to-tr from-orange-500/20 via-amber-400/15 to-transparent blur-3xl animate-splash-breathe"
      />

      <div className="relative flex flex-col items-center text-center gap-6 max-w-xs w-full">
        {/* Multi-layer kinetic orbital emblem */}
        <div className="relative w-24 h-24 flex items-center justify-center">
          {/* Expanding pulse waves */}
          <span
            aria-hidden="true"
            className="absolute inset-2 rounded-full border border-orange-500/45 animate-splash-pulse-ring"
          />
          <span
            aria-hidden="true"
            className="absolute inset-2 rounded-full border border-amber-400/35 animate-splash-pulse-ring"
            style={{ animationDelay: '1s' }}
          />

          {/* Outer counter-rotating orbital track with glowing satellite dot */}
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full border border-dashed border-orange-500/35 dark:border-orange-400/30 animate-splash-spin-reverse"
          >
            <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_10px_rgba(251,146,60,0.9)]" />
          </div>

          {/* Inner circular base track */}
          <span
            aria-hidden="true"
            className="absolute inset-3 rounded-full border-2 border-zinc-200/80 dark:border-[#24242E]"
          />

          {/* Fast luminous gradient arc */}
          <span
            aria-hidden="true"
            className="absolute inset-3 rounded-full border-2 border-transparent border-t-orange-500 border-r-amber-400 animate-splash-spin"
          />

          {/* Gently floating central badge */}
          <div
            className={`relative w-11 h-11 rounded-2xl text-white shadow-lg flex items-center justify-center transition-colors duration-300 animate-splash-float ${
              isComplete
                ? 'bg-gradient-to-br from-emerald-500 to-teal-500 shadow-emerald-500/30'
                : 'bg-gradient-to-br from-orange-500 to-amber-500 shadow-orange-500/30'
            }`}
          >
            {isComplete ? <Check className="w-5 h-5" /> : <BookOpen className="w-5 h-5" />}
          </div>
        </div>

        {/* Title + Live Animated Progress Bar */}
        <div className="w-full space-y-3">
          <div className="space-y-1">
            <p className="font-display text-base font-bold tracking-tight text-zinc-950 dark:text-white">
              Portafolio · Formación Pedagógica
            </p>
            <p className="inline-flex items-center justify-center gap-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">
              <span>{statusText}</span>
              {!isComplete && (
                <span className="inline-flex items-center gap-0.5 ml-0.5" aria-hidden="true">
                  <span
                    className="w-1 h-1 rounded-full bg-orange-500 animate-splash-dot"
                    style={{ animationDelay: '0ms' }}
                  />
                  <span
                    className="w-1 h-1 rounded-full bg-orange-500 animate-splash-dot"
                    style={{ animationDelay: '160ms' }}
                  />
                  <span
                    className="w-1 h-1 rounded-full bg-orange-500 animate-splash-dot"
                    style={{ animationDelay: '320ms' }}
                  />
                </span>
              )}
            </p>
          </div>

          {/* Live progress bar with sweeping shimmer */}
          <div className="w-52 mx-auto space-y-1.5">
            <div
              aria-hidden="true"
              className="relative h-1.5 w-full rounded-full bg-zinc-200 dark:bg-[#22222B] overflow-hidden"
            >
              <div
                className="relative h-full rounded-full bg-gradient-to-r from-orange-600 via-orange-500 to-amber-400 transition-[width] duration-300 ease-out overflow-hidden"
                style={{ width: `${clampedProgress}%` }}
              >
                <span className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent animate-splash-shimmer" />
              </div>
            </div>
            <p className="font-mono text-[11px] font-medium text-zinc-400 dark:text-zinc-500 tabular-nums">
              {clampedProgress}%
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
