import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { ProjectRatingSummary } from '../types/portfolio';

interface InlineStarRatingProps {
  summary: ProjectRatingSummary;
  onRate: (stars: number) => Promise<void> | void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  showHelperText?: boolean;
}

export const InlineStarRating: React.FC<InlineStarRatingProps> = ({
  summary,
  onRate,
  ariaLabel = 'Calificar con estrellas',
  size = 'sm',
  showHelperText = false,
}) => {
  const [hoverStar, setHoverStar] = useState(0);
  const [isSaving, setIsSaving] = useState(false);

  const displayedStars = hoverStar || summary.userStars || Math.round(summary.average);

  const handleClick = async (e: React.MouseEvent, starValue: number) => {
    e.stopPropagation();
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      await onRate(starValue);
    } finally {
      setIsSaving(false);
    }
  };

  const starClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-5 h-5';
  const btnPadding = size === 'sm' ? 'p-1' : 'p-1.5';

  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1"
      onClick={(e) => e.stopPropagation()}
      onMouseLeave={() => setHoverStar(0)}
    >
      <div
        className="inline-flex items-center -ml-1"
        role="radiogroup"
        aria-label={ariaLabel}
      >
        {[1, 2, 3, 4, 5].map((starValue) => {
          const active = starValue <= displayedStars;
          return (
            <button
              key={starValue}
              type="button"
              disabled={isSaving}
              onMouseEnter={() => setHoverStar(starValue)}
              onClick={(e) => void handleClick(e, starValue)}
              aria-label={`Calificar con ${starValue} ${starValue === 1 ? 'estrella' : 'estrellas'}`}
              aria-checked={summary.userStars === starValue}
              role="radio"
              className={`${btnPadding} rounded-md hover:bg-zinc-100 dark:hover:bg-[#23232C] transition-colors cursor-pointer disabled:opacity-50`}
            >
              <Star
                className={`${starClass} transition-transform ${
                  active
                    ? 'fill-amber-400 text-amber-400 scale-105'
                    : 'text-zinc-300 dark:text-zinc-600'
                }`}
              />
            </button>
          );
        })}
      </div>

      <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
        {summary.count > 0 ? (
          <>
            <strong className="text-amber-600 dark:text-amber-400 font-semibold">
              {summary.average.toFixed(1)}
            </strong>{' '}
            ({summary.count})
          </>
        ) : showHelperText ? (
          'Calificar'
        ) : (
          'Sin votos'
        )}
      </span>
    </div>
  );
};
