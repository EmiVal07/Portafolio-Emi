import React, { useEffect, useState } from 'react';
import { BookMarked } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  fallbackTitle,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-zinc-100 dark:bg-[#1B1B21] text-zinc-500 dark:text-zinc-400 p-6 text-center ${className}`}
      >
        <BookMarked className="w-8 h-8 mb-3 stroke-[1.5] text-orange-500/80" />
        <span className="font-display text-sm text-zinc-800 dark:text-zinc-200 max-w-[20ch] leading-snug">
          {fallbackTitle}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
