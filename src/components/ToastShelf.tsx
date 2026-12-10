import React from 'react';
import { X } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';

export const ToastShelf: React.FC = () => {
  const { toasts, dismissToast } = usePortfolio();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)]"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="bg-zinc-950 dark:bg-[#1A1A20] text-zinc-50 border border-zinc-800 dark:border-orange-500/35 rounded-lg px-4 py-3 shadow-lg flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold leading-snug text-zinc-50">{toast.title}</p>
            {toast.description && (
              <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                {toast.description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Cerrar aviso"
            className="text-zinc-400 hover:text-orange-400 cursor-pointer shrink-0 p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
