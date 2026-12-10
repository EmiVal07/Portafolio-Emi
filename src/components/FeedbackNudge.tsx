import React, { useEffect, useState } from 'react';
import { MessageSquare, Star, X } from 'lucide-react';

interface FeedbackNudgeProps {
  /** sessionStorage key: once dismissed or shown, the nudge stays hidden for this visit. */
  storageKey: string;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Milliseconds before the nudge appears. */
  delay?: number;
  /** Milliseconds the nudge stays visible before hiding itself. */
  visibleFor?: number;
  /** When false the nudge never appears (for example, the visitor already rated). */
  enabled?: boolean;
}

function wasShown(key: string): boolean {
  try {
    return window.sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function markShown(key: string) {
  try {
    window.sessionStorage.setItem(key, '1');
  } catch {
    // Private mode: the nudge may show again, which is harmless.
  }
}

/**
 * Small, dismissible reminder card in the bottom corner that asks visitors to
 * rate the works and leave a comment. It shows at most once per visit per key.
 */
export function FeedbackNudge({
  storageKey,
  title,
  message,
  actionLabel,
  onAction,
  delay = 10000,
  visibleFor = 14000,
  enabled = true,
}: FeedbackNudgeProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!enabled || wasShown(storageKey)) return;
    const showTimer = window.setTimeout(() => {
      markShown(storageKey);
      setVisible(true);
    }, delay);
    return () => window.clearTimeout(showTimer);
  }, [enabled, storageKey, delay]);

  useEffect(() => {
    if (!visible) return;
    const hideTimer = window.setTimeout(() => setVisible(false), visibleFor);
    return () => window.clearTimeout(hideTimer);
  }, [visible, visibleFor]);

  useEffect(() => {
    if (!enabled) setVisible(false);
  }, [enabled]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed z-40 left-4 right-4 bottom-24 sm:left-auto sm:right-6 md:bottom-6 sm:w-[340px] animate-page-enter"
    >
      <div className="flex gap-3 rounded-xl border border-orange-200 dark:border-orange-400/25 bg-white/95 dark:bg-[#17171C]/95 backdrop-blur shadow-lg shadow-zinc-900/10 p-3.5">
        <div className="shrink-0 mt-0.5 w-8 h-8 rounded-full bg-orange-50 dark:bg-orange-400/10 flex items-center justify-center">
          <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-zinc-900 dark:text-white leading-snug">{title}</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed mt-0.5">{message}</p>
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={() => {
                setVisible(false);
                onAction();
              }}
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              {actionLabel}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label="Cerrar aviso"
          className="shrink-0 self-start p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
