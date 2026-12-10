import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpDown, Check } from 'lucide-react';

export interface SortOptionItem<T extends string> {
  id: T;
  label: string;
}

interface CompactSortMenuProps<T extends string> {
  value: T;
  defaultValue: T;
  options: readonly SortOptionItem<T>[];
  onChange: (next: T) => void;
  ariaLabel?: string;
}

export function CompactSortMenu<T extends string>({
  value,
  defaultValue,
  options,
  onChange,
  ariaLabel = 'Ordenar',
}: CompactSortMenuProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const activeOption = options.find((opt) => opt.id === value) || options[0];
  const isCustomSort = value !== defaultValue;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`${ariaLabel}: ${activeOption?.label || ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Ordenar: ${activeOption?.label || ''}`}
        className={`inline-flex items-center justify-center w-9 h-[36px] rounded-lg border transition-colors cursor-pointer ${
          open || isCustomSort
            ? 'bg-orange-500/15 border-orange-500/50 text-orange-700 dark:text-orange-400'
            : 'bg-white dark:bg-[#141418] border-zinc-200 dark:border-[#27272F] text-zinc-600 dark:text-zinc-300 hover:border-orange-500/50 hover:text-zinc-950 dark:hover:text-white'
        }`}
      >
        <ArrowUpDown className="w-4 h-4" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={ariaLabel}
          className="absolute right-0 mt-1.5 w-48 z-30 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl shadow-lg py-1.5"
        >
          <p className="px-3 py-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
            Ordenar por
          </p>
          {options.map((opt) => {
            const active = opt.id === value;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onChange(opt.id);
                  setOpen(false);
                }}
                className={`w-full px-3 py-1.5 text-xs flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-orange-500/10 text-orange-700 dark:text-orange-400 font-semibold'
                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#1E1E26] hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {active && <Check className="w-3.5 h-3.5 text-orange-500 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
