import { useCallback, useEffect, useState } from 'react';

export type CoverAiEngine = 'cloudflare' | 'gemini-illustration' | 'catalog';
export type FluxStepSetting = 1 | 2 | 3 | 4 | 5 | 6 | 8;

const ALLOWED_FLUX_STEPS: ReadonlySet<number> = new Set([1, 2, 3, 4, 5, 6, 8]);

export interface AiWorkflowPreferences {
  autoAnalyzeOnUpload: boolean;
  autoGenerateCoverOnUpload: boolean;
  coverEngine: CoverAiEngine;
  fluxSteps: FluxStepSetting;
}

export const DEFAULT_AI_PREFERENCES: AiWorkflowPreferences = {
  autoAnalyzeOnUpload: true,
  autoGenerateCoverOnUpload: true,
  coverEngine: 'cloudflare',
  fluxSteps: 6,
};

const STORAGE_KEY = 'portafolio_admin_ai_preferences_v1';
const CHANGE_EVENT = 'portafolio-ai-preferences-changed';

function normalizePreferences(raw: unknown): AiWorkflowPreferences {
  if (!raw || typeof raw !== 'object') return DEFAULT_AI_PREFERENCES;
  const obj = raw as Record<string, unknown>;
  const rawSteps = Number(obj.fluxSteps);
  const fluxSteps: FluxStepSetting = ALLOWED_FLUX_STEPS.has(rawSteps)
    ? (rawSteps as FluxStepSetting)
    : 6;
  const coverEngine: CoverAiEngine =
    obj.coverEngine === 'catalog'
      ? 'catalog'
      : obj.coverEngine === 'gemini-illustration'
      ? 'gemini-illustration'
      : 'cloudflare';

  return {
    autoAnalyzeOnUpload:
      typeof obj.autoAnalyzeOnUpload === 'boolean'
        ? obj.autoAnalyzeOnUpload
        : DEFAULT_AI_PREFERENCES.autoAnalyzeOnUpload,
    autoGenerateCoverOnUpload:
      typeof obj.autoGenerateCoverOnUpload === 'boolean'
        ? obj.autoGenerateCoverOnUpload
        : DEFAULT_AI_PREFERENCES.autoGenerateCoverOnUpload,
    coverEngine,
    fluxSteps,
  };
}

export function loadAiPreferences(): AiWorkflowPreferences {
  if (typeof window === 'undefined') return DEFAULT_AI_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AI_PREFERENCES;
    return normalizePreferences(JSON.parse(raw));
  } catch {
    return DEFAULT_AI_PREFERENCES;
  }
}

export function saveAiPreferences(next: AiWorkflowPreferences): AiWorkflowPreferences {
  const clean = normalizePreferences(next);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: clean }));
    } catch {
      // Ignore storage restrictions
    }
  }
  return clean;
}

export function useAiPreferences() {
  const [preferences, setPreferences] = useState<AiWorkflowPreferences>(() =>
    loadAiPreferences()
  );

  useEffect(() => {
    const handleSync = () => setPreferences(loadAiPreferences());
    window.addEventListener(CHANGE_EVENT, handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const updatePreferences = useCallback(
    (patch: Partial<AiWorkflowPreferences>) => {
      const updated = saveAiPreferences({ ...loadAiPreferences(), ...patch });
      setPreferences(updated);
      return updated;
    },
    []
  );

  const resetPreferences = useCallback(() => {
    const reset = saveAiPreferences(DEFAULT_AI_PREFERENCES);
    setPreferences(reset);
    return reset;
  }, []);

  return {
    preferences,
    updatePreferences,
    resetPreferences,
  };
}
