import React, { useMemo } from 'react';
import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import {
  formatLongDate,
  getMilestoneTiming,
  sortMilestonesByUrgency,
} from '../lib/dateUtils';

export const PublicMilestonesView: React.FC = () => {
  const { subjects, milestones } = usePortfolio();

  const publicMilestones = useMemo(
    () => sortMilestonesByUrgency(milestones.filter((m) => m.published)),
    [milestones]
  );

  return (
    <div className="space-y-8">
      <header className="pb-6 border-b border-zinc-200 dark:border-[#27272F]">
        <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
          Cronograma Académico
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 dark:text-white mt-1">
          Próximos hitos y entregas
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2 max-w-2xl">
          Seguimiento público de fechas clave, tutorías y coloquios del trayecto pedagógico.
        </p>
      </header>

      <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl divide-y divide-zinc-200 dark:divide-[#27272F]">
        {publicMilestones.length === 0 ? (
          <div className="p-10 text-center">
            <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
              No hay hitos públicos programados
            </p>
          </div>
        ) : (
          publicMilestones.map((ms) => {
            const timing = getMilestoneTiming(ms);
            const subj = subjects.find((s) => s.id === ms.subjectId);
            return (
              <div
                key={ms.id}
                className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="font-semibold text-orange-600 dark:text-orange-400">
                      {ms.category}
                    </span>
                    {subj && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{subj.name}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatLongDate(ms.dueDate)}
                      {ms.dueTime ? ` · ${ms.dueTime}` : ''}
                    </span>
                  </div>

                  <h2
                    className={`font-display text-lg font-bold ${
                      ms.completed
                        ? 'line-through text-zinc-500 dark:text-zinc-500'
                        : 'text-zinc-950 dark:text-white'
                    }`}
                  >
                    {ms.title}
                  </h2>

                  {ms.notes && (
                    <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
                      {ms.notes}
                    </p>
                  )}
                </div>

                <div className="shrink-0">
                  {ms.completed ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Entregado</span>
                    </span>
                  ) : timing.urgency === 'overdue' || timing.urgency === 'urgent' ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400">
                      <AlertCircle className="w-4 h-4" />
                      <span>{timing.label}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                      <Clock className="w-4 h-4 text-amber-500" />
                      <span>{timing.label}</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
