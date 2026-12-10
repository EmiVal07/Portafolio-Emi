import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Camera,
  CheckCircle2,
  Cpu,
  FileText,
  Image as ImageIcon,
  Loader2,
  Palette,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import {
  AiServiceStatus,
  CloudflareTestResult,
  fetchAiServiceStatus,
  GeminiTestResult,
  testCloudflareImageApi,
  testGeminiApi,
} from '../../lib/projectAiClient';
import {
  CoverAiEngine,
  FluxStepSetting,
  useAiPreferences,
} from '../../lib/aiPreferences';
import { ResilientImage } from '../ResilientImage';
import { CloudflareQuotaWidget } from './CloudflareQuotaWidget';

export const AdminAiSettingsManager: React.FC = () => {
  const { pushToast } = usePortfolio();
  const { preferences, updatePreferences, resetPreferences } = useAiPreferences();

  const [status, setStatus] = useState<AiServiceStatus | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [isTestingGemini, setIsTestingGemini] = useState(false);
  const [isTestingGeminiIllus, setIsTestingGeminiIllus] = useState(false);
  const [geminiResult, setGeminiResult] = useState<GeminiTestResult | null>(null);

  const [isTestingCloudflare, setIsTestingCloudflare] = useState(false);
  const [cloudflareResult, setCloudflareResult] = useState<CloudflareTestResult | null>(null);

  const [isTestingAll, setIsTestingAll] = useState(false);

  const refreshStatus = useCallback(async () => {
    setIsLoadingStatus(true);
    setStatusError(null);
    try {
      const next = await fetchAiServiceStatus();
      setStatus(next);
    } catch (error) {
      setStatusError(
        error instanceof Error
          ? error.message
          : 'No se pudo comprobar el estado de las credenciales en el servidor.'
      );
    } finally {
      setIsLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const handleTestGemini = useCallback(
    async (mode: 'text' | 'illustration' = 'text') => {
      if (mode === 'illustration') {
        setIsTestingGeminiIllus(true);
      } else {
        setIsTestingGemini(true);
      }
      try {
        const result = await testGeminiApi(mode);
        setGeminiResult(result);
        if (result.ok) {
          pushToast({
            title:
              mode === 'illustration'
                ? 'Ilustración generada con Gemini'
                : 'Gemini de texto operativo',
            description: `Respuesta recibida en ${result.latencyMs ?? 0} ms.`,
            tone: 'success',
          });
        } else {
          pushToast({
            title: 'Gemini requiere revisión',
            description: result.diagnostic?.message || 'Revisa la guía de diagnóstico.',
            tone: 'warning',
          });
        }
        return result;
      } catch (error) {
        const fallback: GeminiTestResult = {
          ok: false,
          mode,
          model: status?.geminiModel || 'gemini-4-hydrogen',
          diagnostic: {
            stage: 'network_error',
            message:
              error instanceof Error
                ? error.message
                : 'No se pudo completar la prueba con Gemini.',
            steps: [
              'Verifica que tu sesión de administrador esté activa.',
              'Intenta nuevamente en unos segundos.',
            ],
          },
        };
        setGeminiResult(fallback);
        return fallback;
      } finally {
        if (mode === 'illustration') {
          setIsTestingGeminiIllus(false);
        } else {
          setIsTestingGemini(false);
        }
      }
    },
    [pushToast, status?.geminiModel]
  );

  const handleTestCloudflare = useCallback(async () => {
    setIsTestingCloudflare(true);
    try {
      const result = await testCloudflareImageApi(preferences.fluxSteps);
      setCloudflareResult(result);
      if (result.ok) {
        pushToast({
          title: 'Cloudflare Workers AI operativo',
          description: `Fotografía realista generada en ${result.latencyMs ?? 0} ms.`,
          tone: 'success',
        });
      } else {
        pushToast({
          title: 'Cloudflare Workers AI requiere atención',
          description: result.diagnostic?.message || 'Revisa la guía paso a paso.',
          tone: 'warning',
        });
      }
      return result;
    } catch (error) {
      const fallback: CloudflareTestResult = {
        ok: false,
        model: status?.cloudflareModel || '@cf/black-forest-labs/flux-1-schnell',
        diagnostic: {
          stage: 'network_error',
          message:
            error instanceof Error
              ? error.message
              : 'No se pudo completar la prueba con Cloudflare Workers AI.',
          steps: [
            'Verifica que tu sesión de administrador esté activa.',
            'Intenta nuevamente en unos segundos.',
          ],
        },
      };
      setCloudflareResult(fallback);
      return fallback;
    } finally {
      setIsTestingCloudflare(false);
    }
  }, [preferences.fluxSteps, pushToast, status?.cloudflareModel]);

  const handleTestAll = async () => {
    if (isTestingAll) return;
    setIsTestingAll(true);
    try {
      await refreshStatus();
      const [gRes, cRes] = await Promise.all([handleTestGemini(), handleTestCloudflare()]);
      if (gRes.ok && cRes.ok) {
        pushToast({
          title: 'Todas las IAs funcionan correctamente',
          description: 'Gemini y Cloudflare Workers AI respondieron en vivo.',
          tone: 'success',
        });
      }
    } finally {
      setIsTestingAll(false);
    }
  };

  const cloudflareReady = Boolean(
    status?.cloudflareAccountConfigured &&
      status?.cloudflareAccountValidFormat &&
      status?.cloudflareTokenConfigured
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-[#27272F]">
        <div>
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            Automatización y Diagnóstico en Vivo
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-0.5">
            Inteligencia Artificial
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1 max-w-2xl">
            Configura cómo actúan las IAs al subir trabajos prácticos y prueba en vivo la conexión de Gemini y Cloudflare Workers AI.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isLoadingStatus}
            onClick={() => void refreshStatus()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-zinc-200 dark:border-[#2D2D37] bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-200 hover:border-orange-500/60 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStatus ? 'animate-spin' : ''}`} />
            <span>Actualizar estado</span>
          </button>

          <button
            type="button"
            disabled={isTestingAll || isTestingGemini || isTestingCloudflare}
            onClick={() => void handleTestAll()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {isTestingAll ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            <span>{isTestingAll ? 'Probando todas...' : 'Probar todas las IAs'}</span>
          </button>
        </div>
      </div>

      {statusError && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
          {statusError}
        </div>
      )}

      {/* Clear 3-Role AI Routing Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="p-4 rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
            <Camera className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-zinc-950 dark:text-white">
              Imágenes realistas
            </p>
            <p className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 mt-0.5">
              Cloudflare Workers AI
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              Fotografías documentales con personas (cupo diario de 10.000 neuronas).
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Palette className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-zinc-950 dark:text-white">
              Imágenes ilustrativas
            </p>
            <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
              Gemini gratuito
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              Ilustraciones vectoriales editoriales limpias (0 neuronas Cloudflare).
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-zinc-950 dark:text-white">
              Textos y documentos
            </p>
            <p className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 mt-0.5">
              Gemini gratuito
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              Análisis de Word/PDF, resúmenes, procesos y prompts de imagen.
            </p>
          </div>
        </div>
      </div>

      {/* AI Services Cards & Live Tests */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gemini Service Card */}
        <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                    Google Gemini (Textos e Ilustraciones)
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Redacta fichas a partir de Word/PDF y genera ilustraciones vectoriales editoriales limpias en plan gratuito.
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-semibold shrink-0 ${
                  status?.geminiConfigured
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {isLoadingStatus
                  ? 'Verificando...'
                  : status?.geminiConfigured
                  ? 'Secret detectado'
                  : 'Pendiente'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#27272F] space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">Modelo activo</span>
                <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                  {status?.geminiModel || 'gemini-4-hydrogen'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">Variable de entorno</span>
                <span className="font-mono text-zinc-700 dark:text-zinc-300">
                  GEMINI_API_KEY
                </span>
              </div>
            </div>

            {geminiResult && (
              <div
                className={`p-4 rounded-xl border text-xs space-y-2.5 ${
                  geminiResult.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    {geminiResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                    )}
                    <span>
                      {geminiResult.ok
                        ? 'Conexión exitosa con Gemini'
                        : 'Error al probar Gemini'}
                    </span>
                  </span>
                  {typeof geminiResult.latencyMs === 'number' && (
                    <span className="font-mono tabular-nums opacity-80">
                      {geminiResult.latencyMs} ms
                    </span>
                  )}
                </div>

                {geminiResult.ok && geminiResult.sampleText && (
                  <p className="text-zinc-700 dark:text-zinc-200 leading-relaxed">
                    «{geminiResult.sampleText}»
                  </p>
                )}

                {geminiResult.ok && geminiResult.previewDataUrl && (
                  <div className="flex items-center gap-3 pt-1">
                    <ResilientImage
                      src={geminiResult.previewDataUrl}
                      alt="Ilustración editorial de prueba generada con Gemini"
                      fallbackTitle="Ilustración Gemini"
                      className="w-28 h-20 object-cover rounded-lg border border-emerald-500/30 shrink-0"
                    />
                    <p className="text-zinc-700 dark:text-zinc-200 leading-relaxed">
                      Ilustración vectorial editorial generada con Gemini gratuito (sin consumir cupo de Cloudflare).
                    </p>
                  </div>
                )}

                {!geminiResult.ok && geminiResult.diagnostic && (
                  <div className="space-y-2">
                    <p className="leading-relaxed">{geminiResult.diagnostic.message}</p>
                    {geminiResult.diagnostic.steps.length > 0 && (
                      <ol className="list-decimal list-inside space-y-1 opacity-90">
                        {geminiResult.diagnostic.steps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Pruebas en vivo desde el servidor
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isTestingGemini || isTestingGeminiIllus || isTestingAll}
                onClick={() => void handleTestGemini('illustration')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {isTestingGeminiIllus ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Palette className="w-3.5 h-3.5" />
                )}
                <span>{isTestingGeminiIllus ? 'Ilustrando...' : 'Probar ilustración'}</span>
              </button>

              <button
                type="button"
                disabled={isTestingGemini || isTestingGeminiIllus || isTestingAll}
                onClick={() => void handleTestGemini('text')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {isTestingGemini ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Bot className="w-3.5 h-3.5" />
                )}
                <span>{isTestingGemini ? 'Probando...' : 'Probar texto'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Cloudflare Workers AI Card */}
        <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                    Cloudflare Workers AI
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Genera fotografías documentales realistas con personas para portadas y reflexiones (plan gratuito).
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-semibold shrink-0 ${
                  cloudflareReady
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {isLoadingStatus
                  ? 'Verificando...'
                  : cloudflareReady
                  ? 'Secrets detectados'
                  : 'Pendiente'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#27272F] space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">Modelo activo</span>
                <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {status?.cloudflareModel || '@cf/black-forest-labs/flux-1-schnell'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">CLOUDFLARE_ACCOUNT_ID</span>
                <span
                  className={`font-medium ${
                    status?.cloudflareAccountValidFormat
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {status?.cloudflareAccountValidFormat
                    ? 'Configurado (32 hex)'
                    : status?.cloudflareAccountConfigured
                    ? 'Formato inválido'
                    : 'No configurado'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-zinc-500 dark:text-zinc-400">CLOUDFLARE_API_TOKEN</span>
                <span
                  className={`font-medium ${
                    status?.cloudflareTokenConfigured
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {status?.cloudflareTokenConfigured ? 'Configurado' : 'No configurado'}
                </span>
              </div>
            </div>

            {cloudflareResult && (
              <div
                className={`p-4 rounded-xl border text-xs space-y-2.5 ${
                  cloudflareResult.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    {cloudflareResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                    )}
                    <span>
                      {cloudflareResult.ok
                        ? 'Conexión exitosa con Cloudflare FLUX.1'
                        : 'Cloudflare Workers AI requiere atención'}
                    </span>
                  </span>
                  {typeof cloudflareResult.latencyMs === 'number' && (
                    <span className="font-mono tabular-nums opacity-80">
                      {cloudflareResult.latencyMs} ms
                    </span>
                  )}
                </div>

                {cloudflareResult.ok && cloudflareResult.previewDataUrl && (
                  <div className="flex items-center gap-3 pt-1">
                    <ResilientImage
                      src={cloudflareResult.previewDataUrl}
                      alt="Fotografía de prueba generada con Cloudflare Workers AI"
                      fallbackTitle="Prueba Cloudflare"
                      className="w-28 h-20 object-cover rounded-lg border border-emerald-500/30 shrink-0"
                    />
                    <p className="text-zinc-700 dark:text-zinc-200 leading-relaxed">
                      Fotografía realista generada en vivo con {preferences.fluxSteps}{' '}
                      {preferences.fluxSteps === 1 ? 'paso' : 'pasos'} de inferencia.
                    </p>
                  </div>
                )}

                {!cloudflareResult.ok && cloudflareResult.diagnostic && (
                  <div className="space-y-2">
                    <p className="leading-relaxed">{cloudflareResult.diagnostic.message}</p>
                    {cloudflareResult.diagnostic.steps.length > 0 && (
                      <ol className="list-decimal list-inside space-y-1 opacity-90">
                        {cloudflareResult.diagnostic.steps.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            )}
            <CloudflareQuotaWidget contextLabel="Pruebas y fotos realistas" />
          </div>

          <div className="pt-3 border-t border-zinc-200 dark:border-[#27272F] flex items-center justify-between gap-3">
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Genera una foto real de verificación
            </span>
            <button
              type="button"
              disabled={isTestingCloudflare || isTestingAll}
              onClick={() => void handleTestCloudflare()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              {isTestingCloudflare ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5" />
              )}
              <span>{isTestingCloudflare ? 'Probando...' : 'Probar Cloudflare AI'}</span>
            </button>
          </div>
        </section>
      </div>

      {/* AI Behavior & Workflow Preferences (Synced with AdminProjectsManager) */}
      <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-[#27272F]">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-4 h-4 text-orange-500" />
            <div>
              <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                Comportamiento automático en Trabajos y Archivos
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Estos ajustes se aplican automáticamente cada vez que subís un documento o generás una portada.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              resetPreferences();
              pushToast({
                title: 'Ajustes de IA restablecidos',
                tone: 'neutral',
              });
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-orange-600 dark:text-zinc-400 dark:hover:text-orange-400 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restablecer predeterminados</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-start gap-3 p-4 rounded-xl border border-zinc-200 dark:border-[#27272F] bg-zinc-50 dark:bg-[#1B1B21] cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.autoAnalyzeOnUpload}
              onChange={(e) => {
                updatePreferences({ autoAnalyzeOnUpload: e.target.checked });
                pushToast({
                  title: e.target.checked
                    ? 'Análisis automático con Gemini activado'
                    : 'Análisis automático con Gemini pausado',
                  tone: 'neutral',
                });
              }}
              className="mt-0.5 accent-orange-600 w-4 h-4"
            />
            <div className="text-xs space-y-0.5">
              <p className="font-semibold text-zinc-950 dark:text-white">
                Analizar documentos Word/PDF al subirlos
              </p>
              <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Completa automáticamente el resumen y la descripción del proceso con Gemini cuando adjuntás un trabajo.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-4 rounded-xl border border-zinc-200 dark:border-[#27272F] bg-zinc-50 dark:bg-[#1B1B21] cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.autoGenerateCoverOnUpload}
              onChange={(e) => {
                updatePreferences({ autoGenerateCoverOnUpload: e.target.checked });
                pushToast({
                  title: e.target.checked
                    ? 'Generación automática de portada activada'
                    : 'Generación automática de portada pausada',
                  tone: 'neutral',
                });
              }}
              className="mt-0.5 accent-orange-600 w-4 h-4"
            />
            <div className="text-xs space-y-0.5">
              <p className="font-semibold text-zinc-950 dark:text-white">
                Generar portada fotográfica al subir un trabajo
              </p>
              <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Crea o elige una fotografía realista acorde a la actividad inmediatamente después del análisis.
              </p>
            </div>
          </label>

          <div className="p-4 rounded-xl border border-zinc-200 dark:border-[#27272F] bg-zinc-50 dark:bg-[#1B1B21] space-y-2.5">
            <p className="text-xs font-semibold text-zinc-950 dark:text-white">
              Motor predeterminado para portadas al subir archivos
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    id: 'cloudflare',
                    title: 'Cloudflare FLUX.1',
                    desc: 'Foto realista con IA',
                  },
                  {
                    id: 'gemini-illustration',
                    title: 'Gemini Ilustración',
                    desc: 'Vectorial limpia (0 cupo CF)',
                  },
                  {
                    id: 'catalog',
                    title: 'Catálogo',
                    desc: 'Foto instantánea local',
                  },
                ] as { id: CoverAiEngine; title: string; desc: string }[]
              ).map((opt) => {
                const active = preferences.coverEngine === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updatePreferences({ coverEngine: opt.id })}
                    className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'border-orange-500 bg-orange-500/10'
                        : 'border-zinc-200 dark:border-[#2D2D37] bg-white dark:bg-[#141418] hover:border-orange-500/40'
                    }`}
                  >
                    <p
                      className={`text-xs font-semibold ${
                        active
                          ? 'text-orange-700 dark:text-orange-400'
                          : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      {opt.title}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-zinc-200 dark:border-[#27272F] bg-zinc-50 dark:bg-[#1B1B21] space-y-2.5">
            <p className="text-xs font-semibold text-zinc-950 dark:text-white">
              Calidad de generación FLUX.1 Schnell (pasos)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { steps: 1, label: '1 paso', note: 'Ultra económico' },
                  { steps: 2, label: '2 pasos', note: 'Muy económico' },
                  { steps: 3, label: '3 pasos', note: 'Ahorro' },
                  { steps: 4, label: '4 pasos', note: 'Rápido' },
                  { steps: 5, label: '5 pasos', note: 'Balanceado' },
                  { steps: 6, label: '6 pasos', note: 'Equilibrado' },
                  { steps: 8, label: '8 pasos', note: 'Máximo detalle' },
                ] as { steps: FluxStepSetting; label: string; note: string }[]
              ).map((opt) => {
                const active = preferences.fluxSteps === opt.steps;
                return (
                  <button
                    key={opt.steps}
                    type="button"
                    onClick={() => updatePreferences({ fluxSteps: opt.steps })}
                    className={`text-center p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'border-orange-500 bg-orange-500/10'
                        : 'border-zinc-200 dark:border-[#2D2D37] bg-white dark:bg-[#141418] hover:border-orange-500/40'
                    }`}
                  >
                    <p
                      className={`text-xs font-semibold tabular-nums ${
                        active
                          ? 'text-orange-700 dark:text-orange-400'
                          : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      {opt.label}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {opt.note}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Security & Secrets Setup Guide (No Key Input Fields in Browser) */}
      <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-500" />
          <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
            Dónde cargar o rotar las claves de forma segura
          </h3>
        </div>
        <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
          Por seguridad, las claves de API nunca se guardan en el navegador ni en la base de datos pública. Se administran exclusivamente en{' '}
          <strong className="text-zinc-900 dark:text-zinc-100">Settings &gt; Secrets</strong> del proyecto con estos nombres exactos:
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#27272F]">
            <p className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              GEMINI_API_KEY
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              Clave de Google AI Studio para lectura de PDF/Word y prompts.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#27272F]">
            <p className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              CLOUDFLARE_ACCOUNT_ID
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              ID de cuenta (32 caracteres hex) en dash.cloudflare.com &gt; Workers AI.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#27272F]">
            <p className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              CLOUDFLARE_API_TOKEN
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              Token de API con permiso Account &gt; Workers AI &gt; Read y Edit.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
