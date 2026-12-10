import { auth } from './firebase';
import { fileToBase64 } from './fileUtils';
import { extractPdfText } from './pdfText';
import { normalizeAiPhotoToCoverDataUrl } from './projectGuidance';
import { toImageDataUrl } from './fileUtils';

async function getAdminAuthHeader(): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Debes iniciar sesión en /admin para usar las herramientas de IA.');
  }
  const token = await currentUser.getIdToken();
  return `Bearer ${token}`;
}

export type ImageGenerationStyle = 'realistic' | 'illustrative';

export interface CloudflareQuotaState {
  utcDate: string;
  dailyLimitNeurons: number;
  usedNeurons: number;
  remainingNeurons: number;
  generationsToday: number;
  exhausted: boolean;
  resetsAtUtcIso: string;
  neuronsPerStep: number;
  estimatedRemainingBySteps: {
    1: number;
    2: number;
    3: number;
    4: number;
    5: number;
    6: number;
    8: number;
  };
  lastUpdatedIso: string;
}

export const CLOUDFLARE_QUOTA_UPDATED_EVENT = 'portafolio-cloudflare-quota-updated';
let cachedCloudflareQuota: CloudflareQuotaState | null = null;

export function getCachedCloudflareQuota(): CloudflareQuotaState | null {
  return cachedCloudflareQuota;
}

export function notifyCloudflareQuotaUpdated(quota: CloudflareQuotaState | undefined): void {
  if (!quota) return;
  cachedCloudflareQuota = quota;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CLOUDFLARE_QUOTA_UPDATED_EVENT, { detail: quota }));
  }
}

export interface DocumentAnalysisResult {
  summary: string;
  processDescription: string;
  visualConcept: string;
}

export interface CloudflareDiagnostic {
  stage:
    | 'missing_secrets'
    | 'invalid_account_id'
    | 'auth_error'
    | 'routing_error'
    | 'quota_error'
    | 'network_error';
  httpStatus?: number;
  cfCode?: number;
  message: string;
  steps: string[];
}

export interface CloudflareTestResult {
  ok: boolean;
  model: string;
  latencyMs?: number;
  previewDataUrl?: string;
  diagnostic?: CloudflareDiagnostic;
  quota?: CloudflareQuotaState;
}

export interface GeneratedProjectImageResult {
  imageUrl: string;
  provider: 'cloudflare-flux' | 'gemini-illustration' | 'curated-photo';
  notice?: string;
  quota?: CloudflareQuotaState;
}

export class ProjectImageAiError extends Error {
  diagnostic?: CloudflareDiagnostic;
  fallbackImageUrl?: string;
  quota?: CloudflareQuotaState;

  constructor(
    message: string,
    diagnostic?: CloudflareDiagnostic,
    fallbackImageUrl?: string,
    quota?: CloudflareQuotaState
  ) {
    super(message);
    this.name = 'ProjectImageAiError';
    this.diagnostic = diagnostic;
    this.fallbackImageUrl = fallbackImageUrl;
    this.quota = quota;
  }
}

export async function fetchCloudflareQuota(): Promise<CloudflareQuotaState> {
  const authHeader = await getAdminAuthHeader();
  const response = await fetch('/api/ai/cloudflare-quota', {
    method: 'GET',
    headers: {
      Authorization: authHeader,
    },
  });

  const data = (await response.json().catch(() => ({}))) as Partial<CloudflareQuotaState> & {
    error?: string;
  };
  if (!response.ok || typeof data.dailyLimitNeurons !== 'number') {
    throw new Error(data.error || 'No se pudo consultar la cuota diaria de Cloudflare.');
  }

  const quota = data as CloudflareQuotaState;
  notifyCloudflareQuotaUpdated(quota);
  return quota;
}

export async function adjustCloudflareQuota(input: {
  usedNeurons?: number;
  generationsToday?: number;
  reset?: boolean;
}): Promise<CloudflareQuotaState> {
  const authHeader = await getAdminAuthHeader();
  const response = await fetch('/api/ai/cloudflare-quota', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify(input),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<CloudflareQuotaState> & {
    error?: string;
  };
  if (!response.ok || typeof data.dailyLimitNeurons !== 'number') {
    throw new Error(data.error || 'No se pudo actualizar el contador de Cloudflare.');
  }

  const quota = data as CloudflareQuotaState;
  notifyCloudflareQuotaUpdated(quota);
  return quota;
}

export async function analyzeUploadedProjectDocument(params: {
  file: File;
  subjectName?: string;
  category?: string;
  currentTitle?: string;
}): Promise<DocumentAnalysisResult> {
  const authHeader = await getAdminAuthHeader();
  const fileBase64 = await fileToBase64(params.file);
  const isPdf = params.file.type === 'application/pdf' || params.file.name.toLowerCase().endsWith('.pdf');
  const documentText = isPdf ? await extractPdfText(params.file) : '';

  const response = await fetch('/api/projects/analyze-document', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify({
      fileName: params.file.name,
      mimeType: params.file.type || '',
      fileBase64,
      documentText,
      subjectName: params.subjectName || '',
      category: params.category || '',
      currentTitle: params.currentTitle || '',
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<DocumentAnalysisResult> & {
    error?: string;
  };

  if (!response.ok) {
    if (!data.error && (response.status === 502 || response.status === 504)) {
      throw new Error('La IA tardó demasiado en leer el documento. Probá de nuevo con "Volver a analizar documento" o completá la descripción a mano.');
    }
    throw new Error(data.error || 'No se pudo analizar el documento automáticamente.');
  }

  return {
    summary: data.summary || '',
    processDescription: data.processDescription || '',
    visualConcept: data.visualConcept || '',
  };
}

export interface ReflectionBriefNoteResult {
  briefNote: string;
  suggestedTitle: string;
}

export async function generateReflectionBriefNoteWithGemini(params: {
  imageDataUrl: string;
  title?: string;
  subjectName?: string;
  projectTitle?: string;
  projectSummary?: string;
  category?: string;
}): Promise<ReflectionBriefNoteResult> {
  const authHeader = await getAdminAuthHeader();

  const response = await fetch('/api/reflections/analyze-image', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify({
      imageDataUrl: await toImageDataUrl(params.imageDataUrl),
      title: params.title || '',
      subjectName: params.subjectName || '',
      projectTitle: params.projectTitle || '',
      projectSummary: params.projectSummary || '',
      category: params.category || '',
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<ReflectionBriefNoteResult> & {
    error?: string;
  };

  if (!response.ok || !data.briefNote) {
    throw new Error(
      data.error || 'No se pudo generar la nota breve automáticamente con Gemini.'
    );
  }

  return {
    briefNote: data.briefNote,
    suggestedTitle: data.suggestedTitle || '',
  };
}

export interface ParsedCalendarEvent {
  title: string;
  dueDate: string;
  dueTime: string;
  endDate: string;
  subjectId: string;
  eventType: 'clase' | 'entrega' | 'evaluacion' | 'encuentro' | 'feriado' | 'hito';
  priority: 'alta' | 'media' | 'baja';
  notes: string;
}

export interface SubjectRoadmapAnalysisResult {
  title: string;
  summary: string;
  objectives: string;
  structuredContent: string;
  evaluationCriteria: string;
  scheduleNotes: string;
  events: ParsedCalendarEvent[];
}

export interface GeneralScheduleAnalysisResult {
  title: string;
  academicTerm: string;
  summary: string;
  events: ParsedCalendarEvent[];
}

export async function analyzeSubjectRoadmapDocument(params: {
  file: File;
  subjectName: string;
  subjectCode?: string;
  subjectTerm?: string;
}): Promise<SubjectRoadmapAnalysisResult> {
  const authHeader = await getAdminAuthHeader();
  const fileBase64 = await fileToBase64(params.file);

  const response = await fetch('/api/subjects/analyze-roadmap', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify({
      fileName: params.file.name,
      mimeType: params.file.type || '',
      fileBase64,
      subjectName: params.subjectName,
      subjectCode: params.subjectCode || '',
      subjectTerm: params.subjectTerm || '',
      currentYear: new Date().getFullYear(),
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<SubjectRoadmapAnalysisResult> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || 'No se pudo leer la hoja de ruta automáticamente.');
  }

  return {
    title: data.title || `Hoja de ruta · ${params.subjectName}`,
    summary: data.summary || '',
    objectives: data.objectives || '',
    structuredContent: data.structuredContent || '',
    evaluationCriteria: data.evaluationCriteria || '',
    scheduleNotes: data.scheduleNotes || '',
    events: Array.isArray(data.events) ? data.events : [],
  };
}

export async function analyzeGeneralScheduleDocument(params: {
  file: File;
  subjects: Array<{ id: string; code: string; name: string; term: string }>;
  semesterKey?: string;
  semesterLabel?: string;
}): Promise<GeneralScheduleAnalysisResult> {
  const authHeader = await getAdminAuthHeader();
  const fileBase64 = await fileToBase64(params.file);

  const response = await fetch('/api/schedule/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify({
      fileName: params.file.name,
      mimeType: params.file.type || '',
      fileBase64,
      subjects: params.subjects,
      semesterKey: params.semesterKey || '',
      semesterLabel: params.semesterLabel || '',
      currentYear: new Date().getFullYear(),
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<GeneralScheduleAnalysisResult> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || 'No se pudo leer el cronograma automáticamente.');
  }

  return {
    title: data.title || (params.semesterLabel ? `Cronograma · ${params.semesterLabel}` : 'Cronograma académico'),
    academicTerm: data.academicTerm || '',
    summary: data.summary || '',
    events: Array.isArray(data.events) ? data.events : [],
  };
}

export interface AiServiceStatus {
  geminiConfigured: boolean;
  geminiModel: string;
  cloudflareAccountConfigured: boolean;
  cloudflareAccountValidFormat: boolean;
  cloudflareTokenConfigured: boolean;
  cloudflareModel: string;
  cloudflareQuota?: CloudflareQuotaState;
}

export interface GeminiDiagnostic {
  stage: 'missing_secret' | 'auth_error' | 'quota_error' | 'network_error';
  httpStatus?: number;
  message: string;
  steps: string[];
}

export interface GeminiTestResult {
  ok: boolean;
  model: string;
  mode?: 'text' | 'illustration';
  latencyMs?: number;
  sampleText?: string;
  previewDataUrl?: string;
  diagnostic?: GeminiDiagnostic;
}

export async function fetchAiServiceStatus(): Promise<AiServiceStatus> {
  const authHeader = await getAdminAuthHeader();
  const response = await fetch('/api/ai/status', {
    method: 'GET',
    headers: {
      Authorization: authHeader,
    },
  });

  const data = (await response.json().catch(() => ({}))) as Partial<AiServiceStatus> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'No se pudo consultar el estado de los servicios de IA.');
  }

  if (data.cloudflareQuota) {
    notifyCloudflareQuotaUpdated(data.cloudflareQuota);
  }

  return {
    geminiConfigured: Boolean(data.geminiConfigured),
    geminiModel: data.geminiModel || 'gemini-4-hydrogen',
    cloudflareAccountConfigured: Boolean(data.cloudflareAccountConfigured),
    cloudflareAccountValidFormat: Boolean(data.cloudflareAccountValidFormat),
    cloudflareTokenConfigured: Boolean(data.cloudflareTokenConfigured),
    cloudflareModel: data.cloudflareModel || '@cf/black-forest-labs/flux-1-schnell',
    cloudflareQuota: data.cloudflareQuota,
  };
}

export async function testGeminiApi(
  mode: 'text' | 'illustration' = 'text'
): Promise<GeminiTestResult> {
  const authHeader = await getAdminAuthHeader();
  const response = await fetch('/api/projects/test-gemini', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify({ mode }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<GeminiTestResult> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || 'No se pudo ejecutar la prueba de Gemini.');
  }

  return {
    ok: Boolean(data.ok),
    model: data.model || 'gemini-4-hydrogen',
    mode: data.mode || mode,
    latencyMs: data.latencyMs,
    sampleText: data.sampleText,
    previewDataUrl: data.previewDataUrl,
    diagnostic: data.diagnostic,
  };
}

export async function testCloudflareImageApi(steps?: number): Promise<CloudflareTestResult> {
  const authHeader = await getAdminAuthHeader();

  const response = await fetch('/api/projects/test-cloudflare', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify({ steps }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<CloudflareTestResult> & {
    error?: string;
  };

  if (data.quota) {
    notifyCloudflareQuotaUpdated(data.quota);
  }

  if (!response.ok) {
    throw new Error(data.error || 'No se pudo ejecutar la prueba de Cloudflare Workers AI.');
  }

  return {
    ok: Boolean(data.ok),
    model: data.model || '@cf/black-forest-labs/flux-1-schnell',
    latencyMs: data.latencyMs,
    previewDataUrl: data.previewDataUrl,
    diagnostic: data.diagnostic,
    quota: data.quota,
  };
}

export async function generateProjectArtworkWithAi(params: {
  mode: 'cover' | 'learning';
  style?: ImageGenerationStyle;
  title?: string;
  subjectName?: string;
  category?: string;
  summary?: string;
  processDescription?: string;
  learningObtained?: string;
  visualConcept?: string;
  currentCoverUrl?: string;
  useFallbackOnly?: boolean;
  steps?: number;
}): Promise<GeneratedProjectImageResult> {
  const authHeader = await getAdminAuthHeader();
  const resolvedStyle: ImageGenerationStyle = params.style || 'realistic';

  const response = await fetch('/api/projects/generate-image', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify({
      ...params,
      style: resolvedStyle,
      variationSeed: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    imageDataUrl?: string;
    imageUrl?: string;
    provider?: 'cloudflare-flux' | 'gemini-illustration' | 'curated-photo';
    notice?: string;
    error?: string;
    diagnostic?: CloudflareDiagnostic;
    fallbackImageUrl?: string;
    quota?: CloudflareQuotaState;
  };

  if (data.quota) {
    notifyCloudflareQuotaUpdated(data.quota);
  }

  if (!response.ok || (!data.imageDataUrl && !data.imageUrl)) {
    throw new ProjectImageAiError(
      data.error ||
        (resolvedStyle === 'illustrative'
          ? 'No se pudo generar la ilustración editorial con Gemini.'
          : 'No se pudo generar la fotografía realista con Cloudflare Workers AI.'),
      data.diagnostic,
      data.fallbackImageUrl,
      data.quota
    );
  }

  if (data.imageDataUrl) {
    const normalized = await normalizeAiPhotoToCoverDataUrl(data.imageDataUrl, 880, 660);
    return {
      imageUrl: normalized,
      provider:
        data.provider ||
        (resolvedStyle === 'illustrative' ? 'gemini-illustration' : 'cloudflare-flux'),
      notice: data.notice,
      quota: data.quota,
    };
  }

  return {
    imageUrl: data.imageUrl || '',
    provider: data.provider || 'curated-photo',
    notice: data.notice,
    quota: data.quota,
  };
}
