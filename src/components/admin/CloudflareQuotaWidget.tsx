import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Loader2,
  Palette,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import {
  adjustCloudflareQuota,
  CLOUDFLARE_QUOTA_UPDATED_EVENT,
  CloudflareQuotaState,
  fetchCloudflareQuota,
  getCachedCloudflareQuota,
} from '../../lib/projectAiClient';
import { FluxStepSetting, useAiPreferences } from '../../lib/aiPreferences';

interface CloudflareQuotaWidgetProps {
  /** Compact density for tight editor panels; full for the AI settings center */
  compact?: boolean;
  /** Optional context label shown before the action (e.g. "Portada realista") */
  contextLabel?: string;
  /** Optional quick callback to switch to Gemini illustrative mode (0 Cloudflare neurons) */
  onSwitchToIllustrative?: () => void;
  /** Whether the user currently selected illustrative mode (shows informational 0-cost cue) */
  illustrativeActive?: boolean;
}

function formatCountdownToUtcReset(resetsAtUtcIso: string, nowMs: number): string {
  const targetMs = Date.parse(resetsAtUtcIso);
  if (!Number.isFinite(targetMs)) return '00:00 UTC';
  const diffMs = Math.max(0, targetMs - nowMs);
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

export const CloudflareQuotaWidget: React.FC<CloudflareQuotaWidgetProps> = ({
  compact = false,
  contextLabel,
  onSwitchToIllustrative,
  illustrativeActive = false,
}) => {
  const { preferences, updatePreferences } = useAiPreferences();
  const [quota, setQuota] = useState<CloudflareQuotaState | null>(() =>
    getCachedCloudflareQuota()
  );
  const [loading, setLoading] = useState(!getCachedCloudflareQuota());
  const [errorText, setErrorText] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [showManualSync, setShowManualSync] = useState(false);
  const [manualUsedInput, setManualUsedInput] = useState('');
  const [savingManual, setSavingManual] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const refreshQuota = useCallback(async () => {
    setLoading(true);
    setErrorText('');
    try {
      const fresh = await fetchCloudflareQuota();
      setQuota(fresh);
    } catch (error) {
      setErrorText(
        error instanceof Error ? error.message : 'No se pudo consultar el cupo de Cloudflare.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!getCachedCloudflareQuota()) {
      void refreshQuota();
    }
    const onQuotaUpdated = (event: Event) => {
      const detail = (event as CustomEvent<CloudflareQuotaState>).detail;
      if (detail) {
        setQuota(detail);
        setLoading(false);
      }
    };
    window.addEventListener(CLOUDFLARE_QUOTA_UPDATED_EVENT, onQuotaUpdated);
    return () => {
      window.removeEventListener(CLOUDFLARE_QUOTA_UPDATED_EVENT, onQuotaUpdated);
    };
  }, [refreshQuota]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const currentSteps: FluxStepSetting = preferences.fluxSteps;

  const computed = useMemo(() => {
    if (!quota) {
      return {
        usedPct: 0,
        remainingPhotos: 0,
        costPerPhoto: currentSteps * 110,
        tone: 'neutral' as 'ok' | 'low' | 'exhausted' | 'neutral',
        countdown: '00:00 UTC',
      };
    }
    const usedPct = Math.min(
      100,
      Math.round((quota.usedNeurons / Math.max(1, quota.dailyLimitNeurons)) * 100)
    );
    const costPerPhoto = currentSteps * quota.neuronsPerStep;
    const remainingPhotos =
      quota.estimatedRemainingBySteps[currentSteps] ??
      Math.floor(quota.remainingNeurons / Math.max(1, costPerPhoto));
    const tone: 'ok' | 'low' | 'exhausted' =
      quota.exhausted || remainingPhotos <= 0
        ? 'exhausted'
        : usedPct >= 75 || remainingPhotos <= 3
        ? 'low'
        : 'ok';
    return {
      usedPct,
      remainingPhotos,
      costPerPhoto,
      tone,
      countdown: formatCountdownToUtcReset(quota.resetsAtUtcIso, nowMs),
    };
  }, [quota, currentSteps, nowMs]);

  const handleApplyManualNeurons = async () => {
    const parsed = Number(manualUsedInput);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    setSavingManual(true);
    try {
      const updated = await adjustCloudflareQuota({
        usedNeurons: Math.min(10_000, Math.round(parsed)),
      });
      setQuota(updated);
      setShowManualSync(false);
      setManualUsedInput('');
    } finally {
      setSavingManual(false);
    }
  };

  const handleResetQuotaCounter = async () => {
    setSavingManual(true);
    try {
      const updated = await adjustCloudflareQuota({ reset: true });
      setQuota(updated);
      setShowManualSync(false);
      setManualUsedInput('');
    } finally {
      setSavingManual(false);
    }
  };

  const borderClasses =
    computed.tone === 'exhausted'
      ? 'border-red-300 dark:border-red-500/40 bg-red-50/70 dark:bg-red-500/10'
      : computed.tone === 'low'
      ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-500/10'
      : 'border-zinc-200 dark:border-[#2A2A35] bg-zinc-50/90 dark:bg-[#17171E]';

  const barColor =
    computed.tone === 'exhausted'
      ? 'bg-red-500'
      : computed.tone === 'low'
      ? 'bg-amber-500'
      : 'bg-emerald-500';

  return (
    <div className={`rounded-xl border transition-colors ${borderClasses}`}>
      {/* Interactive Summary Bar */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className={`w-full text-left flex flex-col gap-2 cursor-pointer ${
          compact ? 'px-3 py-2.5' : 'px-4 py-3'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                computed.tone === 'exhausted'
                  ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                  : computed.tone === 'low'
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
              }`}
            >
              {computed.tone === 'exhausted' ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <Cloud className="w-3.5 h-3.5" />
              )}
            </span>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Límite diario Cloudflare
                </span>
                {contextLabel && (
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    · {contextLabel}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
                {loading && !quota ? (
                  <span className="inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Consultando cupo...</span>
                  </span>
                ) : quota ? (
                  <>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                        computed.tone === 'exhausted'
                          ? 'text-red-700 dark:text-red-300'
                          : computed.tone === 'low'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      <Camera className="w-3 h-3 shrink-0" />
                      <span>
                        {computed.tone === 'exhausted'
                          ? '0 fotos realistas disponibles hoy'
                          : `~${computed.remainingPhotos} foto(s) realista(s) restante(s)`}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Zap className="w-3 h-3 text-orange-500 shrink-0" />
                      <span>
                        {quota.remainingNeurons.toLocaleString('es-AR')} /{' '}
                        {quota.dailyLimitNeurons.toLocaleString('es-AR')} neuronas
                      </span>
                    </span>
                  </>
                ) : (
                  <span className="text-amber-700 dark:text-amber-300">
                    {errorText || 'No disponible'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400">
            {quota && (
              <span className="hidden sm:inline-flex items-center gap-1 font-mono tabular-nums">
                <Clock className="w-3 h-3" />
                <span>{computed.countdown}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-0.5 font-semibold text-orange-600 dark:text-orange-400">
              <span>{expanded ? 'Ocultar' : 'Detalle'}</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </span>
          </div>
        </div>

        {/* Visual Progress Meter */}
        {quota && (
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-[#262632] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                style={{ width: `${Math.max(quota.usedNeurons > 0 ? 4 : 0, computed.usedPct)}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500 dark:text-zinc-400 tabular-nums">
              <span>
                Usado hoy: {quota.usedNeurons.toLocaleString('es-AR')} neuronas ({computed.usedPct}
                %) · {quota.generationsToday} generación(es)
              </span>
              {illustrativeActive ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                  <Palette className="w-3 h-3" />
                  <span>Modo Ilustración (Gemini): 0 neuronas Cloudflare</span>
                </span>
              ) : (
                <span>
                  ~{computed.costPerPhoto} neuronas/foto ({currentSteps}{' '}
                  {currentSteps === 1 ? 'paso' : 'pasos'})
                </span>
              )}
            </div>
          </div>
        )}
      </button>

      {/* Interactive Expanded Drawer */}
      {expanded && quota && (
        <div
          className={`border-t border-zinc-200/80 dark:border-[#2A2A35] space-y-3 ${
            compact ? 'px-3 py-3' : 'px-4 py-3.5'
          }`}
        >
          {/* Interactive Step / Quality Selector with Live Remaining Count */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
              Rendimiento por calidad FLUX (hacé clic para cambiar los pasos predeterminados):
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { steps: 1 as FluxStepSetting, label: 'Ultra rápido', cost: 1 * quota.neuronsPerStep },
                  { steps: 2 as FluxStepSetting, label: 'Muy económico', cost: 2 * quota.neuronsPerStep },
                  { steps: 3 as FluxStepSetting, label: 'Ahorro', cost: 3 * quota.neuronsPerStep },
                  { steps: 4 as FluxStepSetting, label: 'Rápido', cost: 4 * quota.neuronsPerStep },
                  { steps: 5 as FluxStepSetting, label: 'Balanceado', cost: 5 * quota.neuronsPerStep },
                  {
                    steps: 6 as FluxStepSetting,
                    label: 'Equilibrado',
                    cost: 6 * quota.neuronsPerStep,
                  },
                  { steps: 8 as FluxStepSetting, label: 'Detalle', cost: 8 * quota.neuronsPerStep },
                ] as const
              ).map((opt) => {
                const isActive = currentSteps === opt.steps;
                const rem =
                  quota.estimatedRemainingBySteps[opt.steps] ??
                  Math.floor(quota.remainingNeurons / Math.max(1, opt.cost));
                return (
                  <button
                    key={opt.steps}
                    type="button"
                    onClick={() => updatePreferences({ fluxSteps: opt.steps })}
                    className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'border-orange-500 bg-orange-500/10'
                        : 'border-zinc-200 dark:border-[#2C2C38] bg-white dark:bg-[#141418] hover:border-orange-500/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {opt.steps} {opt.steps === 1 ? 'paso' : 'pasos'}
                      </span>
                      {isActive && (
                        <CheckCircle2 className="w-3 h-3 text-orange-600 dark:text-orange-400 shrink-0" />
                      )}
                    </div>
                    <p className="font-mono tabular-nums text-sm font-bold text-zinc-950 dark:text-white mt-0.5">
                      ~{rem} fotos
                    </p>
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {opt.label} · {opt.cost} n/foto
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Info & Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
              <Clock className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              <span>Reinicio diario: 00:00 UTC (en {computed.countdown})</span>
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              {onSwitchToIllustrative && !illustrativeActive && (
                <button
                  type="button"
                  onClick={onSwitchToIllustrative}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-lg cursor-pointer transition-colors"
                >
                  <Palette className="w-3 h-3" />
                  <span>Cambiar a Ilustración (Gemini)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void refreshQuota()}
                disabled={loading}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#1E1E26] border border-zinc-200 dark:border-[#2E2E3A] hover:border-orange-500/60 rounded-lg cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                <span>Actualizar</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setManualUsedInput(String(quota.usedNeurons));
                  setShowManualSync((prev) => !prev);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#1E1E26] border border-zinc-200 dark:border-[#2E2E3A] hover:border-orange-500/60 rounded-lg cursor-pointer transition-colors"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Sincronizar</span>
              </button>
            </div>
          </div>

          {/* Optional Manual Sync Form (if Cloudflare account was also used externally) */}
          {showManualSync && (
            <div className="p-3 rounded-lg bg-white dark:bg-[#121216] border border-zinc-200 dark:border-[#2A2A35] space-y-2">
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Este contador registra las fotos generadas desde esta app (plan gratuito de 10.000
                neuronas/día). Si usaste tu cuenta de Cloudflare desde otro proyecto, podés ajustar
                el consumo manualmente:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step={100}
                  value={manualUsedInput}
                  onChange={(e) => setManualUsedInput(e.target.value)}
                  placeholder="Neuronas usadas (0 - 10000)"
                  className="w-44 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2E2E3A] rounded-lg text-zinc-950 dark:text-white"
                />
                <button
                  type="button"
                  disabled={savingManual}
                  onClick={() => void handleApplyManualNeurons()}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  Guardar ajuste
                </button>
                <button
                  type="button"
                  disabled={savingManual}
                  onClick={() => void handleResetQuotaCounter()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reiniciar a 0</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
