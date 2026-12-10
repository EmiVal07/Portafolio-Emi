import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, RefreshCw } from 'lucide-react';
import { fetchVisitStats, VisitDay, VisitStats } from '../../lib/visits';

const CHART_DAYS = 14;

/** YYYY-MM-DD for `offset` days before `day` (both as calendar days). */
function shiftDay(day: string, offset: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d - offset));
  return date.toISOString().slice(0, 10);
}

function sumSince(days: VisitDay[], fromDay: string, field: 'visits' | 'visitors'): number {
  return days.filter((d) => d.day >= fromDay).reduce((acc, d) => acc + d[field], 0);
}

function shortDayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export const VisitsSummaryCard: React.FC = () => {
  const [stats, setStats] = useState<VisitStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStats(await fetchVisitStats());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las visitas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => {
    if (!stats) return null;
    const { today, days } = stats;
    const byDay = new Map(days.map((d) => [d.day, d]));
    const chart = Array.from({ length: CHART_DAYS }, (_, i) => {
      const day = shiftDay(today, CHART_DAYS - 1 - i);
      return { day, visits: byDay.get(day)?.visits || 0 };
    });
    return {
      today: byDay.get(today)?.visits || 0,
      todayVisitors: byDay.get(today)?.visitors || 0,
      week: sumSince(days, shiftDay(today, 6), 'visits'),
      month: sumSince(days, shiftDay(today, 29), 'visits'),
      total: days.reduce((acc, d) => acc + d.visits, 0),
      chart,
      chartMax: Math.max(1, ...chart.map((c) => c.visits)),
    };
  }, [stats]);

  const tiles = summary
    ? [
        { label: 'Hoy', value: summary.today, hint: `${summary.todayVisitors} visitantes` },
        { label: 'Últimos 7 días', value: summary.week },
        { label: 'Últimos 30 días', value: summary.month },
        { label: 'Total', value: summary.total },
      ]
    : [];

  return (
    <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-[#1C1C22] border border-zinc-200 dark:border-[#2C2C35] text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
            <Eye className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-sm font-bold text-zinc-950 dark:text-white">Visitas a la web</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Una visita por pestaña abierta en la página pública. Tus propias visitas como admin no se cuentan.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          aria-label="Actualizar visitas"
          className="p-2 rounded-lg border border-zinc-200 dark:border-[#2D2D37] text-zinc-500 hover:text-orange-600 hover:border-orange-500/60 cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error ? (
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      ) : !summary ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Cargando visitas…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {tiles.map((tile) => (
              <div
                key={tile.label}
                className="rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#27272F] p-3"
              >
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{tile.label}</p>
                <p className="font-display text-2xl font-bold text-zinc-950 dark:text-white mt-0.5 tabular-nums">
                  {tile.value.toLocaleString('es-AR')}
                </p>
                {tile.hint && (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">{tile.hint}</p>
                )}
              </div>
            ))}
          </div>

          <div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-2">Visitas por día (últimos {CHART_DAYS} días)</p>
            <div className="flex items-end gap-1 h-24" role="img" aria-label="Gráfico de visitas por día">
              {summary.chart.map((c) => (
                <div key={c.day} className="flex-1 h-full flex flex-col justify-end group relative">
                  <div
                    className="w-full rounded-t bg-orange-500/80 group-hover:bg-orange-500 transition-colors"
                    style={{ height: `${c.visits === 0 ? 2 : Math.max(6, (c.visits / summary.chartMax) * 100)}%` }}
                    title={`${shortDayLabel(c.day)}: ${c.visits} visitas`}
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-between text-[10px] text-zinc-400 mt-1 tabular-nums">
              <span>{shortDayLabel(summary.chart[0].day)}</span>
              <span>Hoy</span>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
