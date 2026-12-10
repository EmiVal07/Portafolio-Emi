import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import mammoth from 'mammoth';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { registerDataStoreRoutes } from './dataStore';

const ADMIN_EMAIL = 'emikapovalenzuela@gmail.com';
const FREE_GEMINI_MODEL = 'gemini-4-hydrogen';
const CLOUDFLARE_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const DAILY_CLOUDFLARE_NEURON_LIMIT = 10_000;
const CLOUDFLARE_NEURONS_PER_STEP = 110;
const CLOUDFLARE_QUOTA_FILE = '/tmp/portafolio_cf_quota_v1.json';

interface CloudflareQuotaRecord {
  utcDate: string;
  usedNeurons: number;
  generationsToday: number;
  exhausted: boolean;
  lastUpdatedIso: string;
}

interface CloudflareQuotaState extends CloudflareQuotaRecord {
  dailyLimitNeurons: number;
  remainingNeurons: number;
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
}

let inMemoryQuotaRecord: CloudflareQuotaRecord | null = null;

function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function getNextUtcResetIso(date = new Date()): string {
  const next = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1, 0, 0, 0, 0)
  );
  return next.toISOString();
}

function createFreshQuotaRecord(utcDate = getUtcDateKey()): CloudflareQuotaRecord {
  return {
    utcDate,
    usedNeurons: 0,
    generationsToday: 0,
    exhausted: false,
    lastUpdatedIso: new Date().toISOString(),
  };
}

function loadRawQuotaRecord(): CloudflareQuotaRecord {
  const todayUtc = getUtcDateKey();
  if (inMemoryQuotaRecord && inMemoryQuotaRecord.utcDate === todayUtc) {
    return inMemoryQuotaRecord;
  }
  try {
    if (fs.existsSync(CLOUDFLARE_QUOTA_FILE)) {
      const parsed = JSON.parse(
        fs.readFileSync(CLOUDFLARE_QUOTA_FILE, 'utf8')
      ) as Partial<CloudflareQuotaRecord>;
      if (parsed.utcDate === todayUtc) {
        const clampedUsed = Math.max(
          0,
          Math.min(DAILY_CLOUDFLARE_NEURON_LIMIT, Math.round(Number(parsed.usedNeurons) || 0))
        );
        const clampedGens = Math.max(0, Math.round(Number(parsed.generationsToday) || 0));
        inMemoryQuotaRecord = {
          utcDate: todayUtc,
          usedNeurons: clampedUsed,
          generationsToday: clampedGens,
          exhausted: Boolean(parsed.exhausted) || clampedUsed >= DAILY_CLOUDFLARE_NEURON_LIMIT,
          lastUpdatedIso:
            typeof parsed.lastUpdatedIso === 'string'
              ? parsed.lastUpdatedIso
              : new Date().toISOString(),
        };
        return inMemoryQuotaRecord;
      }
    }
  } catch {
    // Fallback cleanly to in-memory tracking
  }
  inMemoryQuotaRecord = createFreshQuotaRecord(todayUtc);
  return inMemoryQuotaRecord;
}

function persistRawQuotaRecord(record: CloudflareQuotaRecord): void {
  inMemoryQuotaRecord = record;
  try {
    fs.writeFileSync(CLOUDFLARE_QUOTA_FILE, JSON.stringify(record), 'utf8');
  } catch {
    // Ignore read-only /tmp environments gracefully
  }
}

function buildCloudflareQuotaState(record: CloudflareQuotaRecord): CloudflareQuotaState {
  const remainingNeurons = record.exhausted
    ? 0
    : Math.max(0, DAILY_CLOUDFLARE_NEURON_LIMIT - record.usedNeurons);
  return {
    ...record,
    dailyLimitNeurons: DAILY_CLOUDFLARE_NEURON_LIMIT,
    remainingNeurons,
    resetsAtUtcIso: getNextUtcResetIso(),
    neuronsPerStep: CLOUDFLARE_NEURONS_PER_STEP,
    estimatedRemainingBySteps: {
      1: Math.floor(remainingNeurons / (1 * CLOUDFLARE_NEURONS_PER_STEP)),
      2: Math.floor(remainingNeurons / (2 * CLOUDFLARE_NEURONS_PER_STEP)),
      3: Math.floor(remainingNeurons / (3 * CLOUDFLARE_NEURONS_PER_STEP)),
      4: Math.floor(remainingNeurons / (4 * CLOUDFLARE_NEURONS_PER_STEP)),
      5: Math.floor(remainingNeurons / (5 * CLOUDFLARE_NEURONS_PER_STEP)),
      6: Math.floor(remainingNeurons / (6 * CLOUDFLARE_NEURONS_PER_STEP)),
      8: Math.floor(remainingNeurons / (8 * CLOUDFLARE_NEURONS_PER_STEP)),
    },
  };
}

function readCloudflareQuota(): CloudflareQuotaState {
  return buildCloudflareQuotaState(loadRawQuotaRecord());
}

function recordCloudflareUsage(steps: number): CloudflareQuotaState {
  const current = loadRawQuotaRecord();
  const safeSteps = Math.max(1, Math.min(8, Math.round(steps || 6)));
  const cost = safeSteps * CLOUDFLARE_NEURONS_PER_STEP;
  const nextUsed = Math.min(DAILY_CLOUDFLARE_NEURON_LIMIT, current.usedNeurons + cost);
  const updated: CloudflareQuotaRecord = {
    utcDate: current.utcDate,
    usedNeurons: nextUsed,
    generationsToday: current.generationsToday + 1,
    exhausted: current.exhausted || nextUsed >= DAILY_CLOUDFLARE_NEURON_LIMIT,
    lastUpdatedIso: new Date().toISOString(),
  };
  persistRawQuotaRecord(updated);
  return buildCloudflareQuotaState(updated);
}

function markCloudflareQuotaExhausted(): CloudflareQuotaState {
  const current = loadRawQuotaRecord();
  const updated: CloudflareQuotaRecord = {
    utcDate: current.utcDate,
    usedNeurons: DAILY_CLOUDFLARE_NEURON_LIMIT,
    generationsToday: current.generationsToday,
    exhausted: true,
    lastUpdatedIso: new Date().toISOString(),
  };
  persistRawQuotaRecord(updated);
  return buildCloudflareQuotaState(updated);
}

function updateCloudflareQuotaManual(input: {
  usedNeurons?: number;
  generationsToday?: number;
  reset?: boolean;
}): CloudflareQuotaState {
  const todayUtc = getUtcDateKey();
  if (input.reset) {
    const fresh = createFreshQuotaRecord(todayUtc);
    persistRawQuotaRecord(fresh);
    return buildCloudflareQuotaState(fresh);
  }
  const current = loadRawQuotaRecord();
  const nextUsed =
    typeof input.usedNeurons === 'number' && Number.isFinite(input.usedNeurons)
      ? Math.max(0, Math.min(DAILY_CLOUDFLARE_NEURON_LIMIT, Math.round(input.usedNeurons)))
      : current.usedNeurons;
  const nextGens =
    typeof input.generationsToday === 'number' && Number.isFinite(input.generationsToday)
      ? Math.max(0, Math.min(500, Math.round(input.generationsToday)))
      : current.generationsToday;
  const updated: CloudflareQuotaRecord = {
    utcDate: todayUtc,
    usedNeurons: nextUsed,
    generationsToday: nextGens,
    exhausted: nextUsed >= DAILY_CLOUDFLARE_NEURON_LIMIT,
    lastUpdatedIso: new Date().toISOString(),
  };
  persistRawQuotaRecord(updated);
  return buildCloudflareQuotaState(updated);
}

interface RealisticPhotoCandidate {
  id: string;
  url: string;
  description: string;
}

const REALISTIC_COVER_CATALOG: RealisticPhotoCandidate[] = [
  {
    id: 'teacher-guidance',
    url: '/src/assets/images/cover_teacher_guidance_1796783576524.jpg',
    description:
      'Docente acompañando y guiando a estudiantes de secundaria con un trabajo práctico y prototipos sobre la mesa en aula luminosa.',
  },
  {
    id: 'team-research',
    url: '/src/assets/images/cover_team_research_1796783575434.jpg',
    description:
      'Grupo de estudiantes universitarios y docente debatiendo e investigando con libros, apuntes y computadora en biblioteca.',
  },
  {
    id: 'tech-workshop',
    url: '/src/assets/images/cover_tech_workshop_1796783576916.jpg',
    description:
      'Docente y estudiantes jóvenes trabajando en taller práctico de tecnología educativa, electrónica, robótica o mecatrónica con notebooks.',
  },
  {
    id: 'oral-presentation',
    url: '/src/assets/images/cover_oral_presentation_1796783591007.jpg',
    description:
      'Docente realizando una exposición oral y presentación didáctica con proyección frente a estudiantes en clase.',
  },
  {
    id: 'curriculum-planning',
    url: '/src/assets/images/cover_curriculum_planning_1796783592426.jpg',
    description:
      'Dos docentes planificando secuencias didácticas, rúbricas, criterios de evaluación y documentos curriculares en sala de profesores.',
  },
  {
    id: 'secondary-classroom',
    url: '/src/assets/images/secondary_classroom_learners_1796769482432.jpg',
    description:
      'Estudiantes adolescentes participando en una clase escolar de nivel secundario, trayectorias y sujeto del aprendizaje.',
  },
  {
    id: 'digital-teaching',
    url: '/src/assets/images/digital_teaching_classroom_1796769483009.jpg',
    description:
      'Enseñanza mediada por tecnologías digitales, pantallas y recursos interactivos en el aula moderna.',
  },
  {
    id: 'higher-ed-seminar',
    url: '/src/assets/images/higher_education_seminar_1796769482688.jpg',
    description:
      'Seminario de educación superior, debate académico, formación docente y trabajo colaborativo entre adultos.',
  },
  {
    id: 'sociocultural-school',
    url: '/src/assets/images/sociocultural_community_school_1796769482106.jpg',
    description:
      'Comunidad educativa, patio escolar, vínculo escuela-comunidad, contextos socioculturales e inclusión.',
  },
  {
    id: 'education-state',
    url: '/src/assets/images/education_state_facade_1796769480213.jpg',
    description:
      'Institución educativa pública, política educativa, normativa, historia y sistema educativo nacional.',
  },
  {
    id: 'psychology-study',
    url: '/src/assets/images/educational_psychology_study_1796769481506.jpg',
    description:
      'Estudio de psicología educativa, lectura profunda, procesos cognitivos y teorías del aprendizaje.',
  },
  {
    id: 'pedagogy-classroom',
    url: '/src/assets/images/evidence_classroom_1795707364872.jpg',
    description:
      'Escena real de aula pedagógica contemporánea y prácticas de enseñanza cotidiana.',
  },
  {
    id: 'workshop-notes',
    url: '/src/assets/images/gallery_workshop_notes_1796764469181.jpg',
    description:
      'Taller de práctica docente, cuadernos de campo, observación institucional y reflexión pedagógica.',
  },
  {
    id: 'didactics-studio',
    url: '/src/assets/images/subject_pedagogy_studio_1796764464225.jpg',
    description:
      'Escritorio de diseño didáctico, planificación de clases, materiales impresos y preparación docente.',
  },
];

interface FirebaseConfigFile {
  apiKey?: string;
}

function loadFirebaseApiKey(): string {
  const parsed = firebaseConfig as FirebaseConfigFile;
  return typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
}

const FIREBASE_WEB_API_KEY = loadFirebaseApiKey();

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'No se encontró la clave GEMINI_API_KEY configurada en el servidor. Verifícala en las variables de entorno de Netlify.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function requireAdminAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Debes iniciar sesión como administrador para usar esta función.' });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 8192) {
    res.status(401).json({ error: 'Token de sesión inválido.' });
    return;
  }

  if (!FIREBASE_WEB_API_KEY) {
    res.status(500).json({ error: 'Configuración de autenticación no disponible en el servidor.' });
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!verifyRes.ok) {
      res.status(401).json({ error: 'La sesión de administrador expiró o no es válida.' });
      return;
    }

    const payload = (await verifyRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const account = payload.users?.[0];
    if (
      !account?.email ||
      !account.emailVerified ||
      account.email.toLowerCase() !== ADMIN_EMAIL
    ) {
      res.status(403).json({ error: 'Acceso restringido al administrador autorizado.' });
      return;
    }

    next();
  } catch {
    res.status(500).json({ error: 'No se pudo verificar la sesión de administrador.' });
  }
}

function clampText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

function detectImageMimeFromBase64(base64: string): string {
  const sample = base64.slice(0, 16);
  if (sample.startsWith('iVBOR')) return 'image/png';
  if (sample.startsWith('UklGR')) return 'image/webp';
  return 'image/jpeg';
}

interface CloudflareDiagnostic {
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

const CLOUDFLARE_SETUP_STEPS: string[] = [
  'Ingresá a dash.cloudflare.com con tu cuenta gratuita de Cloudflare.',
  'En el menú lateral, abrí AI > Workers AI y hacé clic en "Use REST API".',
  'Copiá tu Account ID (código hexadecimal de 32 caracteres visible en esa pantalla o en la URL del panel).',
  'Hacé clic en "Create a Workers AI API Token" (o creá un token con permiso Account > Workers AI > Read y Edit) y copiá el token.',
  'En Netlify abrí Project configuration > Environment variables y agregá exactamente CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN (sin comillas ni el prefijo "Bearer ").',
  'Guardá las variables, hacé Deploys > Trigger deploy y volvé a probar la conexión.',
];

function cleanSecretValue(raw: string | undefined): string {
  if (!raw) return '';
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function inspectCloudflareCredentials(): {
  credentials: { accountId: string; apiToken: string } | null;
  diagnostic?: CloudflareDiagnostic;
} {
  const rawAccountId = cleanSecretValue(
    process.env.CLOUDFLARE_ACCOUNT_ID || process.env.CF_ACCOUNT_ID
  );
  let rawToken = cleanSecretValue(
    process.env.CLOUDFLARE_API_TOKEN || process.env.CF_API_TOKEN
  );
  if (/^bearer\s+/i.test(rawToken)) {
    rawToken = rawToken.replace(/^bearer\s+/i, '').trim();
  }

  const missingAccount = !rawAccountId || rawAccountId === 'MY_CLOUDFLARE_ACCOUNT_ID';
  const missingToken = !rawToken || rawToken === 'MY_CLOUDFLARE_API_TOKEN';

  if (missingAccount || missingToken) {
    const missingNames = [
      missingAccount ? 'CLOUDFLARE_ACCOUNT_ID' : '',
      missingToken ? 'CLOUDFLARE_API_TOKEN' : '',
    ].filter(Boolean);
    return {
      credentials: null,
      diagnostic: {
        stage: 'missing_secrets',
        message: `Falta configurar ${missingNames.join(' y ')} en las variables de entorno de Netlify.`,
        steps: CLOUDFLARE_SETUP_STEPS,
      },
    };
  }

  if (!/^[a-f0-9]{32}$/i.test(rawAccountId)) {
    return {
      credentials: null,
      diagnostic: {
        stage: 'invalid_account_id',
        message:
          'El valor de CLOUDFLARE_ACCOUNT_ID no tiene el formato esperado (debe ser un identificador hexadecimal de 32 caracteres, no un correo ni una URL).',
        steps: [
          'En dash.cloudflare.com abrí AI > Workers AI > Use REST API.',
          'Copiá únicamente el código de 32 caracteres de "Account ID" (sin espacios ni barras).',
          'Actualizá el valor de CLOUDFLARE_ACCOUNT_ID en las variables de entorno de Netlify y volvé a probar.',
        ],
      },
    };
  }

  return {
    credentials: { accountId: rawAccountId, apiToken: rawToken },
  };
}

class CloudflareApiError extends Error {
  diagnostic: CloudflareDiagnostic;

  constructor(diagnostic: CloudflareDiagnostic) {
    super(diagnostic.message);
    this.name = 'CloudflareApiError';
    this.diagnostic = diagnostic;
  }
}

async function buildPhotorealisticEnglishPrompt(params: {
  mode: 'cover' | 'learning';
  title: string;
  subjectName: string;
  category: string;
  summary: string;
  processDescription: string;
  learningObtained: string;
  visualConcept: string;
  variationSeed: string;
}): Promise<string> {
  const fallbackPrompt = [
    'Candid editorial documentary photograph of Latin American educators and students collaborating naturally in a sunlit contemporary Argentine classroom or academic workshop,',
    params.title ? `engaged in an authentic practical activity related to ${params.title},` : '',
    params.subjectName ? `academic context of ${params.subjectName},` : '',
    'warm natural window daylight, realistic people with genuine expressions, notebooks and real tools on wooden tables, shot on 35mm DSLR lens, shallow depth of field, true-to-life documentary photojournalism, strictly no illustration, no vector art, no cartoon, no drawing, no overlaid text, no watermark.',
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, 620);

  try {
    const ai = createGeminiClient();
    const promptRequest = [
      'Write ONE concise English prompt (maximum 520 characters) for the photorealistic image generation model FLUX.1 Schnell.',
      'STRICT RULES:',
      '- The result MUST be a real-life candid documentary photograph with REAL PEOPLE (Argentine/Latin American teachers, secondary or higher-education students, workshop participants, or educators) or an authentic real-world scene directly matching the practical work topic.',
      '- NEVER generate an illustration, vector graphic, icon, cartoon, drawing, painting, 3D render, or abstract art.',
      '- NEVER include text overlays, titles, banners, logos, or watermarks.',
      '- Describe specific authentic details: who the people are, what concrete activity or objects from the practical work they are interacting with, the realistic setting (classroom, library, school patio, technical/mechatronics workshop, laboratory, community center, staffroom), natural window daylight, 35mm DSLR camera, shallow depth of field, natural skin and material textures.',
      '- Output ONLY the plain English prompt text, no quotes, no markdown, no intro.',
      '',
      params.mode === 'learning'
        ? 'Focus: personal pedagogical reflection, growth, and meaningful teaching insight achieved through this work.'
        : 'Focus: cover photograph representing this practical academic work.',
      params.subjectName ? `Subject: ${params.subjectName}` : '',
      params.category ? `Category: ${params.category}` : '',
      params.title ? `Work title: ${params.title}` : '',
      params.visualConcept ? `Scene idea: ${params.visualConcept}` : '',
      params.summary ? `Summary: ${params.summary}` : '',
      params.mode === 'learning' && params.learningObtained
        ? `Personal reflection: ${params.learningObtained.slice(0, 420)}`
        : params.processDescription
        ? `Process details: ${params.processDescription.slice(0, 420)}`
        : '',
      `Creative variation cue (use a fresh camera angle/moment): ${params.variationSeed}`,
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: FREE_GEMINI_MODEL,
      contents: promptRequest,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const cleaned = (response.text || '')
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (cleaned.length >= 40) {
      const antiIllustrationSuffix =
        ' Authentic candid documentary photograph, 35mm DSLR, natural daylight, photorealistic, not an illustration, no text, no watermark.';
      const hasPhotoCue = /\b(photo|photograph|photorealistic|dslr|documentary)\b/i.test(cleaned);
      const finalPrompt = hasPhotoCue ? cleaned : `${cleaned}.${antiIllustrationSuffix}`;
      return finalPrompt.slice(0, 700);
    }
  } catch {
    // Fall back to deterministic English documentary photography prompt
  }

  return fallbackPrompt;
}

function sanitizeEditorialSvg(rawText: string): string | null {
  const trimmed = rawText
    .replace(/```(?:svg|xml|html)?/gi, '')
    .replace(/```/g, '')
    .trim();
  const startIdx = trimmed.search(/<svg[\s>]/i);
  const endIdx = trimmed.lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return null;
  }

  let svg = trimmed.slice(startIdx, endIdx + '</svg>'.length);

  // Strip dangerous elements and event handlers / external links
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[^>]*\/?>/gi, '')
    .replace(/<image[^>]*\/?>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"(?:https?:|javascript:|data:)[^"]*"|'(?:https?:|javascript:|data:)[^']*')/gi, '')
    .replace(/javascript:/gi, '');

  // Normalize opening <svg> tag to guarantee clean 880x660 4:3 dimensions
  svg = svg.replace(/<svg\b[^>]*>/i, (openTag) => {
    let tag = openTag;
    if (!/\bxmlns=/.test(tag)) {
      tag = tag.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    if (/\bviewBox=/.test(tag)) {
      tag = tag.replace(/\bviewBox\s*=\s*(?:"[^"]*"|'[^']*')/i, 'viewBox="0 0 880 660"');
    } else {
      tag = tag.replace('>', ' viewBox="0 0 880 660">');
    }
    if (/\bwidth=/.test(tag)) {
      tag = tag.replace(/\bwidth\s*=\s*(?:"[^"]*"|'[^']*')/i, 'width="880"');
    } else {
      tag = tag.replace('>', ' width="880">');
    }
    if (/\bheight=/.test(tag)) {
      tag = tag.replace(/\bheight\s*=\s*(?:"[^"]*"|'[^']*')/i, 'height="660"');
    } else {
      tag = tag.replace('>', ' height="660">');
    }
    return tag;
  });

  if (svg.length < 180 || svg.length > 65_000) {
    return null;
  }

  return svg;
}

function buildFallbackEditorialSvg(params: {
  title: string;
  subjectName: string;
  mode: 'cover' | 'learning';
}): string {
  const accent = params.mode === 'learning' ? '#0F766E' : '#EA580C';
  const accentSoft = params.mode === 'learning' ? '#CCFBF1' : '#FFEDD5';
  const secondary = '#D97706';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="660" viewBox="0 0 880 660">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FDF8F2"/>
      <stop offset="55%" stop-color="#F8EFE4"/>
      <stop offset="100%" stop-color="#EFE3D3"/>
    </linearGradient>
    <linearGradient id="cardGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#FAF4EC"/>
    </linearGradient>
  </defs>
  <rect width="880" height="660" fill="url(#bg)"/>
  <circle cx="720" cy="145" r="150" fill="${accentSoft}" opacity="0.85"/>
  <circle cx="155" cy="525" r="120" fill="#FEF3C7" opacity="0.9"/>
  <g stroke="#E2D5C4" stroke-width="1.5" opacity="0.65">
    <line x1="80" y1="120" x2="800" y2="120"/>
    <line x1="80" y1="240" x2="800" y2="240"/>
    <line x1="80" y1="360" x2="800" y2="360"/>
    <line x1="80" y1="480" x2="800" y2="480"/>
  </g>
  <rect x="170" y="135" width="540" height="390" rx="28" fill="url(#cardGrad)" stroke="#E5D8C7" stroke-width="2"/>
  <rect x="215" y="180" width="210" height="295" rx="18" fill="${accentSoft}"/>
  <path d="M250 260 C250 225 390 225 390 260 L390 420 C390 400 250 400 250 420 Z" fill="#FFFFFF" stroke="${accent}" stroke-width="4"/>
  <line x1="320" y1="235" x2="320" y2="408" stroke="${accent}" stroke-width="3.5"/>
  <line x1="270" y1="285" x2="305" y2="285" stroke="#334155" stroke-width="4" stroke-linecap="round"/>
  <line x1="270" y1="312" x2="305" y2="312" stroke="#64748B" stroke-width="4" stroke-linecap="round"/>
  <line x1="335" y1="285" x2="370" y2="285" stroke="#334155" stroke-width="4" stroke-linecap="round"/>
  <line x1="335" y1="312" x2="364" y2="312" stroke="#64748B" stroke-width="4" stroke-linecap="round"/>
  <circle cx="555" cy="255" r="56" fill="${accent}" opacity="0.16"/>
  <circle cx="555" cy="255" r="34" fill="${accent}"/>
  <circle cx="630" cy="365" r="34" fill="${secondary}" opacity="0.88"/>
  <circle cx="485" cy="385" r="28" fill="#1E293B"/>
  <path d="M555 289 L610 342 M538 286 L496 360 M513 382 L596 368" stroke="#334155" stroke-width="4" stroke-linecap="round" fill="none"/>
  <rect x="465" y="445" width="195" height="16" rx="8" fill="#CBD5E1"/>
  <rect x="465" y="473" width="135" height="12" rx="6" fill="#E2E8F0"/>
</svg>`;
}

async function generateIllustrativeSvgWithGemini(params: {
  mode: 'cover' | 'learning';
  title: string;
  subjectName: string;
  category: string;
  summary: string;
  processDescription: string;
  learningObtained: string;
  visualConcept: string;
  variationSeed: string;
}): Promise<string> {
  try {
    const ai = createGeminiClient();
    const prompt = [
      'Design a crisp, high-craft editorial vector illustration in pure SVG (width="880" height="660" viewBox="0 0 880 660") for an Argentine pedagogical teaching portfolio.',
      'VISUAL DIRECTION:',
      '- Style: refined modern editorial illustration (warm studio magazine / educational infographic style, clean geometric vectors, layered paper-like shapes, smooth curves, balanced negative space).',
      '- Palette: bright warm ivory/sand background gradient (#FDF8F2 to #F1E5D6) — NEVER a dark black/charcoal background — paired with burnt orange (#EA580C), warm amber (#D97706), deep editorial ink (#1E293B), slate (#475569), and subtle teal (#0F766E) accents.',
      '- Subject matter: craft rich, specific visual metaphors directly representing the topic (books, mind-maps, interconnected nodes, classroom desk, compass, gears/mechatronics, lightbulb, steps, bridge, magnifying glass, timeline arcs, stylized silhouettes, charts, notebooks, etc.).',
      '- STRICT RULES:',
      '  1. Output ONLY raw valid <svg xmlns="http://www.w3.org/2000/svg" width="880" height="660" viewBox="0 0 880 660">...</svg> code. No markdown fences, no commentary.',
      '  2. Do NOT include any <text> elements or sentences (zero words inside the illustration so it looks clean at any card size).',
      '  3. Use only standard SVG elements: defs, linearGradient, radialGradient, rect, circle, ellipse, path, line, polygon, polyline, g.',
      '  4. Never use <script>, <style>, <image>, <foreignObject>, external URLs, or event attributes.',
      '  5. Keep composition centered with generous padding (~60px margins) and 22 to 45 expressive vector shapes so the artwork feels intentional and detailed.',
      '',
      params.mode === 'learning'
        ? 'Focus: visual metaphor of personal reflection, pedagogical growth, and learning synthesis.'
        : 'Focus: cover illustration representing this practical academic work.',
      params.subjectName ? `Subject: ${params.subjectName}` : '',
      params.category ? `Category: ${params.category}` : '',
      params.title ? `Title: ${params.title}` : '',
      params.visualConcept ? `Visual idea: ${params.visualConcept}` : '',
      params.summary ? `Summary: ${params.summary}` : '',
      params.mode === 'learning' && params.learningObtained
        ? `Reflection: ${params.learningObtained.slice(0, 380)}`
        : params.processDescription
        ? `Process: ${params.processDescription.slice(0, 380)}`
        : '',
      `Variation cue: ${params.variationSeed}`,
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: FREE_GEMINI_MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const sanitized = sanitizeEditorialSvg(response.text || '');
    if (sanitized) {
      return `data:image/svg+xml;base64,${Buffer.from(sanitized, 'utf8').toString('base64')}`;
    }
  } catch (error) {
    // Re-throw clear auth/quota Gemini errors so Admin sees diagnostic when testing
    const msg = error instanceof Error ? error.message : String(error || '');
    if (
      msg.includes('GEMINI_API_KEY') ||
      msg.includes('API_KEY_INVALID') ||
      msg.includes('PERMISSION_DENIED') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('429')
    ) {
      throw error;
    }
  }

  const fallbackSvg = buildFallbackEditorialSvg({
    title: params.title,
    subjectName: params.subjectName,
    mode: params.mode,
  });
  return `data:image/svg+xml;base64,${Buffer.from(fallbackSvg, 'utf8').toString('base64')}`;
}

async function generatePhotoViaCloudflareFlux(
  credentials: { accountId: string; apiToken: string },
  prompt: string,
  steps = 6
): Promise<string> {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    credentials.accountId
  )}/ai/run/${CLOUDFLARE_IMAGE_MODEL}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 38_000);

  try {
    const cfRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: prompt.slice(0, 1800),
        steps: Math.max(1, Math.min(8, steps)),
      }),
      signal: controller.signal,
    });

    const contentType = (cfRes.headers.get('content-type') || '').toLowerCase();

    if (!cfRes.ok) {
      let detail = '';
      let cfCode: number | undefined;
      if (contentType.includes('application/json')) {
        const errJson = (await cfRes.json().catch(() => ({}))) as {
          errors?: Array<{ message?: string; code?: number }>;
        };
        detail = errJson.errors?.[0]?.message || '';
        cfCode = errJson.errors?.[0]?.code;
      } else {
        detail = (await cfRes.text().catch(() => '')).slice(0, 180);
      }

      if (cfRes.status === 401 || cfRes.status === 403 || cfCode === 10000) {
        throw new CloudflareApiError({
          stage: 'auth_error',
          httpStatus: cfRes.status,
          cfCode,
          message:
            'Cloudflare Workers AI rechazó la autenticación (error 401/403 o código 10000). El token es inválido o le faltan permisos de Workers AI.',
          steps: [
            'En dash.cloudflare.com abrí AI > Workers AI > Use REST API.',
            'Hacé clic en "Create a Workers AI API Token" para generar un token con permisos Account > Workers AI > Read y Edit (no uses un token de AI Gateway ni uno de solo lectura sin ejecución).',
            'Actualizá CLOUDFLARE_API_TOKEN en las variables de entorno de Netlify (solo el token, sin "Bearer ") y verificá que CLOUDFLARE_ACCOUNT_ID corresponda a la misma cuenta.',
          ],
        });
      }

      if (cfRes.status === 400 || cfRes.status === 404 || cfCode === 7003) {
        throw new CloudflareApiError({
          stage: 'routing_error',
          httpStatus: cfRes.status,
          cfCode,
          message: detail
            ? `Cloudflare devolvió un error de ruta/identificador (${cfRes.status}${cfCode ? ` · código ${cfCode}` : ''}): ${detail}`
            : `Cloudflare no encontró la cuenta o el recurso (${cfRes.status}).`,
          steps: [
            'Verificá que CLOUDFLARE_ACCOUNT_ID sea el Account ID de tu cuenta (no un Zone ID de dominio).',
            'Confirmá en dash.cloudflare.com > AI > Workers AI que Workers AI esté habilitado en esa cuenta.',
            'Actualizá CLOUDFLARE_ACCOUNT_ID en las variables de entorno de Netlify y volvé a probar.',
          ],
        });
      }

      if (cfRes.status === 429 || cfCode === 3036) {
        throw new CloudflareApiError({
          stage: 'quota_error',
          httpStatus: cfRes.status,
          cfCode,
          message:
            'Se alcanzó el límite diario gratuito de Cloudflare Workers AI (10.000 neuronas/día). Se restablece a las 00:00 UTC.',
          steps: [
            'Podés usar mientras tanto una fotografía realista del catálogo de respaldo o subir una foto propia.',
            'El cupo gratuito de 10.000 neuronas diarias de Cloudflare Workers AI se reinicia automáticamente cada día a las 00:00 UTC.',
          ],
        });
      }

      throw new CloudflareApiError({
        stage: 'network_error',
        httpStatus: cfRes.status,
        cfCode,
        message: detail
          ? `Cloudflare Workers AI devolvió un error (${cfRes.status}): ${detail}`
          : `Cloudflare Workers AI no respondió correctamente (${cfRes.status}).`,
        steps: [
          'Intentá nuevamente en unos segundos para descartar una demora temporal de Cloudflare.',
          'Si el error persiste, revisá el estado del token y del Account ID en dash.cloudflare.com.',
        ],
      });
    }

    if (contentType.startsWith('image/')) {
      const arrayBuf = await cfRes.arrayBuffer();
      const base64 = Buffer.from(arrayBuf).toString('base64');
      const mime = contentType.split(';')[0] || 'image/jpeg';
      return `data:${mime};base64,${base64}`;
    }

    const payload = (await cfRes.json()) as {
      success?: boolean;
      result?: { image?: string };
      image?: string;
      errors?: Array<{ message?: string; code?: number }>;
    };

    const rawBase64 = payload.result?.image || payload.image || '';
    if (!rawBase64) {
      const errMsg = payload.errors?.[0]?.message;
      throw new CloudflareApiError({
        stage: 'network_error',
        cfCode: payload.errors?.[0]?.code,
        message:
          errMsg || 'Cloudflare Workers AI no devolvió datos de imagen en la respuesta.',
        steps: [
          'Volvé a ejecutar la prueba en unos segundos.',
          'Verificá que el token tenga permiso de Workers AI Edit/Read activo.',
        ],
      });
    }

    const cleanBase64 = rawBase64.replace(/^data:image\/[^;]+;base64,/i, '').trim();
    const mime = detectImageMimeFromBase64(cleanBase64);
    return `data:${mime};base64,${cleanBase64}`;
  } catch (err) {
    if (err instanceof CloudflareApiError) {
      throw err;
    }
    const isAbort = err instanceof Error && err.name === 'AbortError';
    throw new CloudflareApiError({
      stage: 'network_error',
      message: isAbort
        ? 'Cloudflare Workers AI tardó demasiado en responder (tiempo de espera agotado).'
        : `Error de red al conectar con Cloudflare Workers AI: ${
            err instanceof Error ? err.message : 'sin respuesta'
          }`,
      steps: [
        'Reintentá la prueba en unos segundos.',
        'Si estás usando una cuenta nueva de Cloudflare, verificá que Workers AI esté activado en dash.cloudflare.com.',
      ],
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function selectBestRealisticCatalogPhoto(params: {
  title: string;
  subjectName: string;
  category: string;
  summary: string;
  processDescription: string;
  learningObtained: string;
  visualConcept: string;
  currentCoverUrl: string;
  variationSeed: string;
}): Promise<RealisticPhotoCandidate> {
  const pool = REALISTIC_COVER_CATALOG.filter((item) => item.url !== params.currentCoverUrl);
  const candidates = pool.length > 0 ? pool : REALISTIC_COVER_CATALOG;

  try {
    const ai = createGeminiClient();
    const catalogText = candidates
      .map((item) => `- ${item.id}: ${item.description}`)
      .join('\n');

    const selectionPrompt = [
      'Elige el ID de la fotografía realista más afín al siguiente trabajo práctico (prioriza escenas con personas cuando correspondan a la actividad).',
      'Catálogo disponible:',
      catalogText,
      '',
      params.subjectName ? `Materia: ${params.subjectName}` : '',
      params.category ? `Categoría: ${params.category}` : '',
      params.title ? `Título: ${params.title}` : '',
      params.visualConcept ? `Escena sugerida: ${params.visualConcept}` : '',
      params.summary ? `Resumen: ${params.summary}` : '',
      params.processDescription ? `Proceso: ${params.processDescription.slice(0, 450)}` : '',
      params.learningObtained ? `Reflexión: ${params.learningObtained.slice(0, 300)}` : '',
      `Semilla de variación: ${params.variationSeed}`,
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: FREE_GEMINI_MODEL,
      contents: selectionPrompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            photoId: {
              type: Type.STRING,
              description: 'ID exacto de la fotografía elegida del catálogo.',
            },
          },
          required: ['photoId'],
        },
      },
    });

    const parsed = JSON.parse((response.text || '{}').trim()) as { photoId?: string };
    const matched = candidates.find((c) => c.id === parsed.photoId);
    if (matched) return matched;
  } catch {
    // Deterministic keyword-scored fallback below
  }

  const combined = `${params.title} ${params.subjectName} ${params.category} ${params.summary} ${params.processDescription}`.toLowerCase();
  if (/(mecatr|robot|electr|taller|impresi|3d|prototip|tecnolog|fabricaci)/.test(combined)) {
    return candidates.find((c) => c.id === 'tech-workshop') || candidates[0];
  }
  if (/(exposic|presentac|diapositiv|oral|video|micro-clase|defensa)/.test(combined)) {
    return candidates.find((c) => c.id === 'oral-presentation') || candidates[0];
  }
  if (/(evaluac|rubric|planific|secuencia|curricul|didact)/.test(combined)) {
    return candidates.find((c) => c.id === 'curriculum-planning') || candidates[0];
  }
  if (/(estado|ley|politic|normativ|sistema educativo|instituc)/.test(combined)) {
    return candidates.find((c) => c.id === 'education-state') || candidates[0];
  }
  if (/(psicolog|cognitiv|aprendizaje|teoria|motivac)/.test(combined)) {
    return candidates.find((c) => c.id === 'psychology-study') || candidates[0];
  }
  if (/(comunidad|sociocultural|inclusi|diversidad|ciudadan)/.test(combined)) {
    return candidates.find((c) => c.id === 'sociocultural-school') || candidates[0];
  }
  if (/(digital|tic|virtual|comput|informatic|pantalla)/.test(combined)) {
    return candidates.find((c) => c.id === 'digital-teaching') || candidates[0];
  }
  if (/(investig|bibliograf|monograf|ensayo|lectura|estudio)/.test(combined)) {
    return candidates.find((c) => c.id === 'team-research') || candidates[0];
  }

  let hash = 0;
  const key = `${params.title}|${params.variationSeed}`;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return candidates[hash % candidates.length];
}

/**
 * Document analysis must answer before Netlify stops the function at 30 s.
 * Each model gets a short attempt; if it is busy (503 "high demand"),
 * rate-limited or slow, the next one is tried with the time that is left.
 * The last one is a light model that is usually less busy.
 */
const DOCUMENT_ANALYSIS_BUDGET_MS = 25_000;
// Gemini rejects deadlines shorter than 10 s, so only two attempts fit in the budget.
const DOCUMENT_ANALYSIS_ATTEMPTS: Array<{ model: string; maxMs: number; thinking: boolean }> = [
  { model: FREE_GEMINI_MODEL, maxMs: 10_000, thinking: true },
  { model: 'gemini-3.5-flash-lite', maxMs: 25_000, thinking: false },
];
/** Gemini minimum deadline: with less time left, no other model is tried. */
const DOCUMENT_ANALYSIS_MIN_ATTEMPT_MS = 10_000;

function isRetryableGeminiError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error || '');
  return isTimeoutError(error) || /503|504|UNAVAILABLE|high demand|overloaded|429|RESOURCE_EXHAUSTED/i.test(msg);
}

function isTimeoutError(error: unknown): boolean {
  const name = error instanceof Error ? error.name : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  return (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    /aborted|timed? ?out|timeout|DEADLINE_EXCEEDED|deadline expired/i.test(msg)
  );
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const msg = error instanceof Error ? error.message : String(error || '');
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return {
      status: 403,
      message: 'Verifica tu clave GEMINI_API_KEY en las variables de entorno de Netlify para usar las funciones de IA.',
    };
  }
  if (msg.includes('UNAVAILABLE') || msg.includes('503') || /high demand|overloaded/i.test(msg)) {
    return {
      status: 503,
      message: 'Gemini está con mucha demanda en este momento. Probá de nuevo en unos minutos.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'Se alcanzó temporalmente el límite gratuito de Gemini. Intenta nuevamente en unos segundos.',
    };
  }
  return {
    status: 500,
    message: msg || 'No se pudo completar la solicitud con Gemini.',
  };
}

/**
 * Express app with every /api route. Used by server.ts (local dev) and by
 * netlify/functions/api.mts (production on Netlify).
 */
export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  // Ensure API responses are never served from stale browser or proxy caches
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  // -------------------------------------------------------------------------
  // POST /api/projects/analyze-document (Free Gemini: gemini-4-hydrogen)
  // Reads uploaded PDF or DOCX and returns editable summary + description
  // -------------------------------------------------------------------------
  app.post('/api/projects/analyze-document', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const fileName = clampText(req.body?.fileName, 200);
      const mimeType = clampText(req.body?.mimeType, 140).toLowerCase();
      const fileBase64 = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64.trim() : '';
      // PDF text read in the browser; much faster for Gemini than the whole PDF.
      const documentText = clampText(req.body?.documentText, 28_000);
      const subjectName = clampText(req.body?.subjectName, 160);
      const category = clampText(req.body?.category, 60);
      const currentTitle = clampText(req.body?.currentTitle, 180);

      if (!fileName || !fileBase64) {
        res.status(400).json({ error: 'Falta el archivo para analizar.' });
        return;
      }
      if (fileBase64.length > 6_200_000) {
        res.status(413).json({ error: 'El documento supera el tamaño máximo permitido (4 MB).' });
        return;
      }

      const lowerName = fileName.toLowerCase();
      const isPdf = mimeType === 'application/pdf' || lowerName.endsWith('.pdf');
      const isDocx =
        mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        lowerName.endsWith('.docx');
      const isLegacyDoc = mimeType === 'application/msword' || lowerName.endsWith('.doc');

      if (!isPdf && !isDocx && !isLegacyDoc) {
        res.status(400).json({ error: 'Solo se admiten archivos PDF (.pdf) o Word (.docx / .doc).' });
        return;
      }

      const ai = createGeminiClient();

      const instructionPrompt = [
        'Eres un asistente académico que redacta fichas claras y naturales en español rioplatense/neutro para un portafolio docente de Formación Pedagógica (Nivel Secundario y Superior).',
        'A partir del documento adjunto, genera exclusivamente un objeto JSON con:',
        '1. "summary": resumen breve de 1 a 2 oraciones claras (máximo 260 caracteres) sobre de qué trata el trabajo.',
        '2. "processDescription": descripción ordenada del trabajo y proceso realizado (2 a 3 párrafos breves, máximo 1400 caracteres), fiel al contenido real del documento, en tono profesional, concreto y humano (sin frases genéricas ni mencionar IA).',
        '3. "visualConcept": descripción concreta de 1 frase en español de una escena fotográfica realista con personas reales (docentes, estudiantes o participantes en un aula, biblioteca, taller o contexto afín al trabajo), sin ilustraciones ni texto superpuesto.',
        subjectName ? `Materia: ${subjectName}.` : '',
        category ? `Categoría elegida: ${category}.` : '',
        currentTitle ? `Título actual del trabajo: ${currentTitle}.` : '',
        `Nombre del archivo: ${fileName}.`,
      ]
        .filter(Boolean)
        .join('\n');

      let contents:
        | string
        | {
            parts: Array<
              | { text: string }
              | { inlineData: { mimeType: string; data: string } }
            >;
          };

      if (isPdf && documentText.length >= 200) {
        contents = `${instructionPrompt}\n\nTexto extraído del documento PDF:\n"""\n${documentText}\n"""`;
      } else if (isPdf) {
        contents = {
          parts: [
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: fileBase64,
              },
            },
            { text: instructionPrompt },
          ],
        };
      } else if (isDocx) {
        const buffer = Buffer.from(fileBase64, 'base64');
        const extracted = await mammoth.extractRawText({ buffer });
        const docText = (extracted.value || '').trim().slice(0, 28_000);
        if (!docText) {
          res.status(422).json({
            error: 'No se pudo leer texto dentro del archivo Word (.docx). Prueba guardarlo como PDF o escribir la descripción manualmente.',
          });
          return;
        }
        contents = `${instructionPrompt}\n\nContenido extraído del documento Word:\n"""\n${docText}\n"""`;
      } else {
        // Legacy .doc binary fallback: extract readable Latin text runs
        const buffer = Buffer.from(fileBase64, 'base64');
        const readable = buffer
          .toString('latin1')
          .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 18_000);
        if (readable.length < 40) {
          res.status(422).json({
            error: 'El formato Word antiguo (.doc) no permitió extraer texto automáticamente. Conviértelo a .docx o .pdf, o escribe la descripción manualmente.',
          });
          return;
        }
        contents = `${instructionPrompt}\n\nExtracto textual del documento .doc:\n"""\n${readable}\n"""`;
      }

      const analysisConfig = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: 'Resumen breve en 1 o 2 oraciones claras.',
            },
            processDescription: {
              type: Type.STRING,
              description: 'Descripción del contenido y proceso realizado del trabajo práctico.',
            },
            visualConcept: {
              type: Type.STRING,
              description:
                'Escena fotográfica realista con personas o contexto real acorde al trabajo, sin texto ni ilustraciones.',
            },
          },
          required: ['summary', 'processDescription', 'visualConcept'],
        },
      };
      const startedAt = Date.now();
      let response: Awaited<ReturnType<typeof ai.models.generateContent>> | undefined;
      let lastError: unknown;
      for (const attempt of DOCUMENT_ANALYSIS_ATTEMPTS) {
        const remainingMs = DOCUMENT_ANALYSIS_BUDGET_MS - (Date.now() - startedAt);
        if (remainingMs < DOCUMENT_ANALYSIS_MIN_ATTEMPT_MS) break;
        try {
          response = await ai.models.generateContent({
            model: attempt.model,
            contents,
            config: {
              ...analysisConfig,
              httpOptions: { timeout: Math.min(attempt.maxMs, remainingMs) },
              ...(attempt.thinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            },
          });
          break;
        } catch (attemptError) {
          lastError = attemptError;
          if (!isRetryableGeminiError(attemptError)) throw attemptError;
        }
      }
      if (!response) throw lastError ?? new Error('timeout');

      const rawJson = (response.text || '{}').trim();
      const parsed = JSON.parse(rawJson) as {
        summary?: string;
        processDescription?: string;
        visualConcept?: string;
      };

      res.json({
        summary: clampText(parsed.summary, 600),
        processDescription: clampText(parsed.processDescription, 6000),
        visualConcept: clampText(parsed.visualConcept, 400),
      });
    } catch (error) {
      if (isTimeoutError(error)) {
        res.status(504).json({
          error: 'La IA tardó demasiado en leer el documento. Probá de nuevo con "Volver a analizar documento" o completá la descripción a mano.',
        });
        return;
      }
      const err = formatGeminiError(error);
      res.status(err.status).json({ error: err.message });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/reflections/analyze-image (Free Gemini: gemini-4-hydrogen)
  // Reads an uploaded reflection image and writes a brief pedagogical note
  // -------------------------------------------------------------------------
  app.post('/api/reflections/analyze-image', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const imageDataUrl =
        typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
      const title = clampText(req.body?.title, 180);
      const subjectName = clampText(req.body?.subjectName, 160);
      const projectTitle = clampText(req.body?.projectTitle, 180);
      const projectSummary = clampText(req.body?.projectSummary, 500);
      const category = clampText(req.body?.category, 60);

      if (!imageDataUrl) {
        res.status(400).json({ error: 'Falta la imagen de la reflexión para analizar.' });
        return;
      }

      const dataUrlMatch = imageDataUrl.match(
        /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i
      );
      if (!dataUrlMatch) {
        res.status(400).json({
          error: 'Formato de imagen no admitido para lectura automática (usa JPG, PNG o WebP).',
        });
        return;
      }

      const normalizedMime =
        dataUrlMatch[1].toLowerCase() === 'image/jpg'
          ? 'image/jpeg'
          : dataUrlMatch[1].toLowerCase();
      const base64Data = dataUrlMatch[2].replace(/\s+/g, '');

      if (base64Data.length > 4_500_000) {
        res.status(413).json({
          error: 'La imagen supera el tamaño máximo permitido para generar la nota automática.',
        });
        return;
      }

      const ai = createGeminiClient();

      const instructionPrompt = [
        'Eres un asistente académico que redacta notas breves de reflexión pedagógica en español rioplatense/neutro para el portafolio de Formación Pedagógica (Nivel Secundario y Superior) de Emiliano Valenzuela.',
        'Observa cuidadosamente la imagen de reflexión subida (puede incluir texto escrito, mapa conceptual, esquema, infografía, notas de clase o escena educativa) y devuelve exclusivamente un JSON con:',
        '1. "briefNote": una nota breve y clara de 2 a 3 oraciones (máximo 340 caracteres) en tono reflexivo natural, sintetizando la idea central, el aprendizaje pedagógico o el aporte clave presente en la reflexión. No menciones IA ni uses frases mecánicas como "En esta imagen se observa...". Redáctala como una nota breve propia del portafolio.',
        '2. "suggestedTitle": un título breve y descriptivo en español (máximo 85 caracteres) acorde al contenido de la reflexión.',
        subjectName ? `Materia: ${subjectName}.` : '',
        projectTitle ? `Trabajo práctico o actividad vinculada: ${projectTitle}.` : '',
        projectSummary ? `Resumen del trabajo vinculado: ${projectSummary}.` : '',
        category ? `Categoría: ${category}.` : '',
        title ? `Título actual ingresado: ${title}.` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: FREE_GEMINI_MODEL,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: normalizedMime,
                data: base64Data,
              },
            },
            { text: instructionPrompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              briefNote: {
                type: Type.STRING,
                description:
                  'Nota breve pedagógica de 2 a 3 oraciones en español (máximo 340 caracteres) que sintetiza el contenido y aprendizaje clave de la reflexión.',
              },
              suggestedTitle: {
                type: Type.STRING,
                description: 'Título breve y descriptivo en español (máximo 85 caracteres).',
              },
            },
            required: ['briefNote'],
          },
        },
      });

      const rawJson = (response.text || '{}').trim();
      const parsed = JSON.parse(rawJson) as {
        briefNote?: string;
        suggestedTitle?: string;
      };

      const briefNote = clampText(parsed.briefNote, 450);
      if (!briefNote) {
        res.status(502).json({
          error: 'Gemini no devolvió una nota breve para esta imagen. Intenta nuevamente.',
        });
        return;
      }

      res.json({
        briefNote,
        suggestedTitle: clampText(parsed.suggestedTitle, 110),
      });
    } catch (error) {
      const err = formatGeminiError(error);
      res.status(err.status).json({ error: err.message });
    }
  });

  // Shared helper: validate & prepare PDF / DOCX / DOC content for full Gemini reading
  async function buildFullDocumentContents(params: {
    fileName: string;
    mimeType: string;
    fileBase64: string;
    instructionPrompt: string;
    maxTextChars?: number;
  }): Promise<
    | {
        ok: true;
        contents:
          | string
          | {
              parts: Array<
                | { text: string }
                | { inlineData: { mimeType: string; data: string } }
              >;
            };
      }
    | { ok: false; status: number; error: string }
  > {
    const { fileName, mimeType, fileBase64, instructionPrompt, maxTextChars = 60_000 } = params;
    if (!fileName || !fileBase64) {
      return { ok: false, status: 400, error: 'Falta el archivo para analizar.' };
    }
    if (fileBase64.length > 6_200_000) {
      return {
        ok: false,
        status: 413,
        error: 'El documento supera el tamaño máximo permitido (4 MB).',
      };
    }

    const lowerName = fileName.toLowerCase();
    const isPdf = mimeType === 'application/pdf' || lowerName.endsWith('.pdf');
    const isDocx =
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      lowerName.endsWith('.docx');
    const isLegacyDoc = mimeType === 'application/msword' || lowerName.endsWith('.doc');

    if (!isPdf && !isDocx && !isLegacyDoc) {
      return {
        ok: false,
        status: 400,
        error: 'Solo se admiten archivos PDF (.pdf) o Word (.docx / .doc).',
      };
    }

    if (isPdf) {
      return {
        ok: true,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: fileBase64,
              },
            },
            { text: instructionPrompt },
          ],
        },
      };
    }

    if (isDocx) {
      const buffer = Buffer.from(fileBase64, 'base64');
      let docText = '';
      try {
        // Convert to HTML first to preserve Word table row/column structure (critical for schedules)
        const htmlResult = await mammoth.convertToHtml({ buffer });
        const rawHtml = htmlResult.value || '';
        if (rawHtml.trim()) {
          docText = rawHtml
            .replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, ' | ')
            .replace(/<\/tr>/gi, '\n')
            .replace(/<\/(p|div|li|h[1-6]|br)\s*>/gi, '\n')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"')
            .replace(/&#39;/gi, "'")
            .replace(/[ \t]+/g, ' ')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        }
      } catch {
        // Fall through to raw text extraction
      }
      if (!docText) {
        const extracted = await mammoth.extractRawText({ buffer });
        docText = (extracted.value || '').trim();
      }
      docText = docText.slice(0, maxTextChars);
      if (!docText) {
        return {
          ok: false,
          status: 422,
          error:
            'No se pudo leer texto dentro del archivo Word (.docx). Prueba guardarlo como PDF o revisar que el archivo no contenga solo imágenes.',
        };
      }
      return {
        ok: true,
        contents: `${instructionPrompt}\n\nContenido completo extraído del documento Word:\n"""\n${docText}\n"""`,
      };
    }

    const buffer = Buffer.from(fileBase64, 'base64');
    const readable = buffer
      .toString('latin1')
      .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, Math.min(maxTextChars, 35_000));
    if (readable.length < 40) {
      return {
        ok: false,
        status: 422,
        error:
          'El formato Word antiguo (.doc) no permitió extraer texto automáticamente. Guardalo como .docx o .pdf para leerlo completo.',
      };
    }
    return {
      ok: true,
      contents: `${instructionPrompt}\n\nExtracto textual del documento .doc:\n"""\n${readable}\n"""`,
    };
  }

  const ISO_DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
  const ALLOWED_EVENT_TYPES = new Set([
    'clase',
    'entrega',
    'evaluacion',
    'encuentro',
    'feriado',
    'hito',
  ]);
  const ALLOWED_PRIORITIES = new Set(['alta', 'media', 'baja']);

  function normalizeTextForMatch(value: string): string {
    return (value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeDateInput(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';

    // YYYY-MM-DD or YYYY-MM-DDTHH:MM...
    const isoPrefix = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoPrefix) {
      const y = isoPrefix[1];
      const m = isoPrefix[2].padStart(2, '0');
      const d = isoPrefix[3].padStart(2, '0');
      const mNum = Number(m);
      const dNum = Number(d);
      if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
        return `${y}-${m}-${d}`;
      }
    }

    // YYYY/MM/DD
    const slashYmd = trimmed.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/);
    if (slashYmd) {
      const y = slashYmd[1];
      const m = slashYmd[2].padStart(2, '0');
      const d = slashYmd[3].padStart(2, '0');
      const mNum = Number(m);
      const dNum = Number(d);
      if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
        return `${y}-${m}-${d}`;
      }
    }

    // DD/MM/YYYY or DD-MM-YYYY
    const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (dmy) {
      const d = dmy[1].padStart(2, '0');
      const m = dmy[2].padStart(2, '0');
      const y = dmy[3];
      const mNum = Number(m);
      const dNum = Number(d);
      if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
        return `${y}-${m}-${d}`;
      }
    }

    return '';
  }

  function normalizeTimeInput(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    const m = raw.trim().match(/^(\d{1,2}):(\d{2})/);
    if (!m) return '';
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return '';
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  function parseGeminiJsonObject<T extends Record<string, unknown>>(rawText: string): T {
    const cleaned = (rawText || '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    if (!cleaned) {
      return {} as T;
    }

    try {
      return JSON.parse(cleaned) as T;
    } catch {
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        const candidate = cleaned.slice(firstBrace, lastBrace + 1);
        try {
          return JSON.parse(candidate) as T;
        } catch {
          // Try recovering truncated JSON whose events array got cut off
          const eventsKeyIdx = candidate.indexOf('"events"');
          if (eventsKeyIdx >= 0) {
            const lastCompleteObjIdx = candidate.lastIndexOf('},');
            if (lastCompleteObjIdx > eventsKeyIdx) {
              const repaired = `${candidate.slice(0, lastCompleteObjIdx + 1)}]}`;
              try {
                return JSON.parse(repaired) as T;
              } catch {
                // Fall through
              }
            }
          }
        }
      }
      throw new Error(
        'La respuesta de análisis del documento resultó incompleta. Intenta nuevamente o sube un PDF/Word más compacto.'
      );
    }
  }

  interface RawParsedCalendarEvent {
    title?: string;
    dueDate?: string;
    dueTime?: string;
    endDate?: string;
    subjectId?: string;
    eventType?: string;
    priority?: string;
    notes?: string;
  }

  function matchSubjectIdDeterministic(
    rawSubjId: string,
    title: string,
    notes: string,
    catalog?: Array<{ id: string; code: string; name: string }>
  ): string {
    if (!catalog || catalog.length === 0) return '';
    const trimmed = rawSubjId.trim();
    if (trimmed) {
      const exactId = catalog.find((s) => s.id === trimmed);
      if (exactId) return exactId.id;
      const normRaw = normalizeTextForMatch(trimmed);
      const byCodeOrName = catalog.find(
        (s) =>
          normalizeTextForMatch(s.code) === normRaw ||
          normalizeTextForMatch(s.name) === normRaw
      );
      if (byCodeOrName) return byCodeOrName.id;
    }

    const hay = normalizeTextForMatch(`${title} ${notes}`);
    if (!hay) return '';

    const byLongestName = [...catalog].sort(
      (a, b) => normalizeTextForMatch(b.name).length - normalizeTextForMatch(a.name).length
    );
    for (const subj of byLongestName) {
      const normCode = normalizeTextForMatch(subj.code);
      if (normCode.length >= 3) {
        const re = new RegExp(`(^|\\s)${normCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`);
        if (re.test(hay)) return subj.id;
      }
      const normName = normalizeTextForMatch(subj.name);
      if (normName.length >= 5 && hay.includes(normName)) {
        return subj.id;
      }
    }

    return '';
  }

  function sanitizeParsedEvents(
    rawEvents: unknown,
    subjectCatalog?: Array<{ id: string; code: string; name: string }>,
    maxItems = 180
  ): Array<{
    title: string;
    dueDate: string;
    dueTime: string;
    endDate: string;
    subjectId: string;
    eventType: 'clase' | 'entrega' | 'evaluacion' | 'encuentro' | 'feriado' | 'hito';
    priority: 'alta' | 'media' | 'baja';
    notes: string;
  }> {
    if (!Array.isArray(rawEvents)) return [];
    const seen = new Set<string>();
    const out: Array<{
      title: string;
      dueDate: string;
      dueTime: string;
      endDate: string;
      subjectId: string;
      eventType: 'clase' | 'entrega' | 'evaluacion' | 'encuentro' | 'feriado' | 'hito';
      priority: 'alta' | 'media' | 'baja';
      notes: string;
    }> = [];

    for (const item of rawEvents) {
      if (!item || typeof item !== 'object') continue;
      const ev = item as RawParsedCalendarEvent;
      const title = clampText(ev.title, 180);
      const dueDate = normalizeDateInput(ev.dueDate);
      if (!title || !ISO_DATE_RE.test(dueDate)) continue;

      const dueTime = normalizeTimeInput(ev.dueTime);

      const rawEnd = normalizeDateInput(ev.endDate);
      const endDate = ISO_DATE_RE.test(rawEnd) && rawEnd >= dueDate ? rawEnd : '';

      const rawType = typeof ev.eventType === 'string' ? ev.eventType.trim().toLowerCase() : 'hito';
      const eventType = (
        ALLOWED_EVENT_TYPES.has(rawType) ? rawType : 'hito'
      ) as 'clase' | 'entrega' | 'evaluacion' | 'encuentro' | 'feriado' | 'hito';

      const rawPriority =
        typeof ev.priority === 'string' ? ev.priority.trim().toLowerCase() : 'media';
      const priority = (
        ALLOWED_PRIORITIES.has(rawPriority) ? rawPriority : 'media'
      ) as 'alta' | 'media' | 'baja';

      const notes = clampText(ev.notes, 1500);
      const rawSubjId = typeof ev.subjectId === 'string' ? ev.subjectId.trim() : '';
      const subjectId = matchSubjectIdDeterministic(rawSubjId, title, notes, subjectCatalog);

      const normTitleKey = normalizeTextForMatch(title);
      const dedupeKey = `${dueDate}::${normTitleKey}`;
      const dedupeSubjectTimeKey = subjectId && dueTime ? `${dueDate}::${subjectId}::${dueTime}::${eventType}` : '';
      if (seen.has(dedupeKey) || (dedupeSubjectTimeKey && seen.has(dedupeSubjectTimeKey))) {
        continue;
      }
      seen.add(dedupeKey);
      if (dedupeSubjectTimeKey) seen.add(dedupeSubjectTimeKey);

      out.push({
        title,
        dueDate,
        dueTime,
        endDate,
        subjectId,
        eventType,
        priority,
        notes,
      });

      if (out.length >= maxItems) break;
    }

    return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.dueTime.localeCompare(b.dueTime));
  }

  // -------------------------------------------------------------------------
  // POST /api/subjects/analyze-roadmap (Admin only)
  // Reads a complete subject roadmap (Hoja de ruta) in PDF/Word and extracts
  // structured content + dated calendar events without modifying projects.
  // -------------------------------------------------------------------------
  app.post('/api/subjects/analyze-roadmap', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const fileName = clampText(req.body?.fileName, 200);
      const mimeType = clampText(req.body?.mimeType, 140).toLowerCase();
      const fileBase64 = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64.trim() : '';
      const subjectName = clampText(req.body?.subjectName, 160);
      const subjectCode = clampText(req.body?.subjectCode, 40);
      const subjectTerm = clampText(req.body?.subjectTerm, 80);
      const currentYear = Number(req.body?.currentYear) || new Date().getFullYear();

      const instructionPrompt = [
        'Eres un especialista académico que lee de forma íntegra y fiel la Hoja de Ruta de una materia de Formación Pedagógica (Nivel Secundario y Superior) en español rioplatense/neutro.',
        'Lee TODO el documento de principio a fin sin omitir secciones, tablas, clases, actividades ni fechas.',
        'Devuelve exclusivamente un objeto JSON con:',
        '1. "title": título claro de la hoja de ruta (máximo 160 caracteres, ej. "Hoja de Ruta · [Materia]").',
        '2. "summary": presentación o síntesis general fiel al documento (máximo 900 caracteres).',
        '3. "objectives": propósitos, objetivos y aprendizajes esperados indicados en la hoja de ruta (máximo 3500 caracteres; si no figura, dejar vacío "").',
        '4. "structuredContent": desarrollo completo, ordenado y fiel de toda la hoja de ruta (encuentros, clases, ejes, consignas, lecturas, bibliografía y orientaciones), organizado con subtítulos y viñetas claras en texto plano legible (sin HTML ni markdown complejo, máximo 18000 caracteres).',
        '5. "evaluationCriteria": condiciones de cursada, asistencia, entregas, acreditación y criterios de evaluación (máximo 3500 caracteres; si no figura, "").',
        '6. "scheduleNotes": modalidad (presencial/virtual), días y horarios habituales, enlaces o pautas organizativas del cronograma de la materia (máximo 2500 caracteres; si no figura, "").',
        `7. "events": arreglo con TODAS las fechas concretas mencionadas en la hoja de ruta (clases, entregas, trabajos prácticos, parciales, recuperatorios, coloquios, encuentros sincrónicos, foros con cierre). Cada evento debe tener:`,
        `   - "title": nombre claro y conciso del evento (máximo 160 caracteres).`,
        `   - "dueDate": fecha exacta en formato YYYY-MM-DD. Si el documento indica día y mes sin año, usa el año lectivo indicado en el documento o ${currentYear}.`,
        '   - "dueTime": horario en formato HH:MM (24h) si figura explícitamente; de lo contrario "".',
        '   - "endDate": fecha de cierre en formato YYYY-MM-DD solo si el evento abarca un rango de días (ej. "del 10 al 17 de mayo"); de lo contrario "".',
        '   - "eventType": uno de "clase" | "entrega" | "evaluacion" | "encuentro" | "feriado" | "hito".',
        '   - "priority": "alta" para evaluaciones/entregas/parciales, "media" para clases/encuentros, "baja" para recordatorios.',
        '   - "notes": detalle concreto de la actividad, tema o consigna para esa fecha (máximo 900 caracteres).',
        'No inventes fechas que no aparezcan en el documento. Si el documento no tiene fechas explícitas, devuelve "events": [].',
        subjectName ? `Materia: ${subjectName}.` : '',
        subjectCode ? `Código: ${subjectCode}.` : '',
        subjectTerm ? `Período: ${subjectTerm}.` : '',
        `Archivo cargado: ${fileName}.`,
      ]
        .filter(Boolean)
        .join('\n');

      const prepared = await buildFullDocumentContents({
        fileName,
        mimeType,
        fileBase64,
        instructionPrompt,
        maxTextChars: 65_000,
      });

      if (!prepared.ok) {
        res.status(prepared.status).json({ error: prepared.error });
        return;
      }

      const ai = createGeminiClient();
      const response = await ai.models.generateContent({
        model: FREE_GEMINI_MODEL,
        contents: prepared.contents,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              objectives: { type: Type.STRING },
              structuredContent: { type: Type.STRING },
              evaluationCriteria: { type: Type.STRING },
              scheduleNotes: { type: Type.STRING },
              events: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    dueDate: { type: Type.STRING },
                    dueTime: { type: Type.STRING },
                    endDate: { type: Type.STRING },
                    eventType: { type: Type.STRING },
                    priority: { type: Type.STRING },
                    notes: { type: Type.STRING },
                  },
                  required: ['title', 'dueDate', 'eventType', 'priority', 'notes'],
                },
              },
            },
            required: [
              'title',
              'summary',
              'objectives',
              'structuredContent',
              'evaluationCriteria',
              'scheduleNotes',
              'events',
            ],
          },
        },
      });

      const rawJson = (response.text || '{}').trim();
      const parsed = parseGeminiJsonObject<{
        title?: string;
        summary?: string;
        objectives?: string;
        structuredContent?: string;
        evaluationCriteria?: string;
        scheduleNotes?: string;
        events?: unknown;
      }>(rawJson);

      const sanitizedEvents = sanitizeParsedEvents(parsed.events, undefined, 100);

      res.json({
        title: clampText(parsed.title || `Hoja de ruta · ${subjectName || fileName}`, 180),
        summary: clampText(parsed.summary, 1200),
        objectives: clampText(parsed.objectives, 4000),
        structuredContent: clampText(parsed.structuredContent, 20000),
        evaluationCriteria: clampText(parsed.evaluationCriteria, 4000),
        scheduleNotes: clampText(parsed.scheduleNotes, 3000),
        events: sanitizedEvents,
      });
    } catch (error) {
      const err = formatGeminiError(error);
      res.status(err.status).json({ error: err.message });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/schedule/analyze (Admin only)
  // Reads a complete general schedule (Cronograma general) in PDF/Word and
  // extracts every dated event mapped to existing subjects when recognized.
  // -------------------------------------------------------------------------
  app.post('/api/schedule/analyze', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const fileName = clampText(req.body?.fileName, 200);
      const mimeType = clampText(req.body?.mimeType, 140).toLowerCase();
      const fileBase64 = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64.trim() : '';
      const currentYear = Number(req.body?.currentYear) || new Date().getFullYear();
      const semesterKey = clampText(req.body?.semesterKey, 32);
      const semesterLabel = clampText(req.body?.semesterLabel, 80);

      const rawSubjects = Array.isArray(req.body?.subjects) ? req.body.subjects : [];
      const cleanSubjects: Array<{ id: string; code: string; name: string; term: string }> = [];
      for (const s of rawSubjects) {
        if (!s || typeof s !== 'object') continue;
        const item = s as { id?: unknown; code?: unknown; name?: unknown; term?: unknown };
        const id = typeof item.id === 'string' ? item.id.trim() : '';
        const name = clampText(item.name, 140);
        if (!id || !name) continue;
        cleanSubjects.push({
          id,
          code: clampText(item.code, 32),
          name,
          term: clampText(item.term, 80),
        });
      }

      const subjectCatalogText =
        cleanSubjects.length > 0
          ? [
              'Catálogo de materias existentes en el portafolio (usa el "id" exacto en "subjectId" SOLO cuando el evento corresponda claramente a esa materia; si es institucional o general deja "subjectId": ""):',
              ...cleanSubjects.map(
                (s) => `- id: "${s.id}" | código: "${s.code}" | nombre: "${s.name}" | período: "${s.term}"`
              ),
            ].join('\n')
          : 'No hay materias cargadas aún; deja "subjectId": "" en los eventos.';

      const semesterContextLine = semesterLabel
        ? `Este cronograma se está cargando específicamente para el período "${semesterLabel}" (${semesterKey || 'semestre'}). Prioriza las materias de ese semestre al asignar "subjectId" cuando haya títulos similares (por ejemplo, Praxis I vs II vs III).`
        : '';

      const instructionPrompt = [
        'Eres un asistente académico experto en leer cronogramas y calendarios de cursada (tablas, grillas mensuales, listados por semana o semestre) en PDF o Word.',
        'Lee el documento COMPLETO y extrae absolutamente todas las fechas, clases, entregas, mesas de examen, parciales, encuentros presenciales/virtuales, recesos, feriados e hitos.',
        semesterContextLine,
        subjectCatalogText,
        'Devuelve exclusivamente un objeto JSON con:',
        `1. "title": título claro del cronograma${semesterLabel ? ` del ${semesterLabel}` : ' general'} (máximo 160 caracteres).`,
        `2. "academicTerm": período o ciclo lectivo detectado (ej. "${semesterLabel ? `${semesterLabel} ${currentYear}` : `1° Semestre ${currentYear}`}", máximo 100 caracteres).`,
        '3. "summary": síntesis clara de la organización del cronograma, modalidades y períodos clave (máximo 1800 caracteres).',
        '4. "events": arreglo completo con todos los eventos fechados del cronograma. Cada elemento debe incluir:',
        '   - "title": título claro del evento (máximo 160 caracteres).',
        `   - "dueDate": fecha exacta de inicio en formato YYYY-MM-DD (si falta el año, usa el año del cronograma o ${currentYear}).`,
        '   - "dueTime": horario HH:MM (24h) si figura; si no, "".',
        '   - "endDate": fecha de cierre YYYY-MM-DD solo si el evento es un rango de varios días; si no, "".',
        '   - "subjectId": id exacto de la materia del catálogo si corresponde a una materia puntual; si es general o institucional, "".',
        '   - "eventType": uno de "clase" | "entrega" | "evaluacion" | "encuentro" | "feriado" | "hito".',
        '   - "priority": "alta" para exámenes/entregas/cierres, "media" para clases/encuentros, "baja" para feriados/avisos.',
        '   - "notes": detalle adicional (sede, modalidad, comisión, tema o aclaración del cronograma, máximo 900 caracteres).',
        'No inventes fechas inexistentes. Conserva el mayor nivel de detalle y precisión posible.',
        `Archivo cargado: ${fileName}.`,
      ]
        .filter(Boolean)
        .join('\n');

      const prepared = await buildFullDocumentContents({
        fileName,
        mimeType,
        fileBase64,
        instructionPrompt,
        maxTextChars: 65_000,
      });

      if (!prepared.ok) {
        res.status(prepared.status).json({ error: prepared.error });
        return;
      }

      const ai = createGeminiClient();
      const scheduleSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          academicTerm: { type: Type.STRING },
          summary: { type: Type.STRING },
          events: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                dueDate: { type: Type.STRING },
                dueTime: { type: Type.STRING },
                endDate: { type: Type.STRING },
                subjectId: { type: Type.STRING },
                eventType: { type: Type.STRING },
                priority: { type: Type.STRING },
                notes: { type: Type.STRING },
              },
              required: ['title', 'dueDate', 'subjectId', 'eventType', 'priority', 'notes'],
            },
          },
        },
        required: ['title', 'academicTerm', 'summary', 'events'],
      };

      const runScheduleExtraction = async (level: ThinkingLevel) => {
        const resModel = await ai.models.generateContent({
          model: FREE_GEMINI_MODEL,
          contents: prepared.contents,
          config: {
            thinkingConfig: { thinkingLevel: level },
            responseMimeType: 'application/json',
            responseSchema: scheduleSchema,
          },
        });
        return parseGeminiJsonObject<{
          title?: string;
          academicTerm?: string;
          summary?: string;
          events?: unknown;
        }>(resModel.text || '{}');
      };

      let parsed: {
        title?: string;
        academicTerm?: string;
        summary?: string;
        events?: unknown;
      };
      try {
        parsed = await runScheduleExtraction(ThinkingLevel.MEDIUM);
      } catch (firstErr) {
        const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr || '');
        if (firstMsg.includes('API_KEY_INVALID') || firstMsg.includes('PERMISSION_DENIED') || firstMsg.includes('403')) {
          throw firstErr;
        }
        // Retry once with lower thinking latency to avoid timeouts or transient responses
        parsed = await runScheduleExtraction(ThinkingLevel.LOW);
      }

      const sanitizedEvents = sanitizeParsedEvents(parsed.events, cleanSubjects, 180);

      res.json({
        title: clampText(
          parsed.title ||
            (semesterLabel
              ? `Cronograma · ${semesterLabel}`
              : `Cronograma académico · ${currentYear}`),
          180
        ),
        academicTerm: clampText(
          parsed.academicTerm ||
            (semesterLabel ? `${semesterLabel} · ${currentYear}` : `Ciclo ${currentYear}`),
          120
        ),
        summary: clampText(parsed.summary, 2000),
        events: sanitizedEvents,
      });
    } catch (error) {
      const err = formatGeminiError(error);
      res.status(err.status).json({ error: err.message });
    }
  });

  // -------------------------------------------------------------------------
  // Portfolio database in Netlify Blobs: /api/db/*, /api/media/*,
  // /api/public-snapshot (see server/dataStore.ts)
  // -------------------------------------------------------------------------
  registerDataStoreRoutes(app, requireAdminAuth);

  // -------------------------------------------------------------------------
  // GET /healthz (Cloud Run health check)
  // -------------------------------------------------------------------------
  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // GET /api/ai/status (Admin-only secret presence check — never returns values)
  // -------------------------------------------------------------------------
  app.get('/api/ai/status', requireAdminAuth, (_req: Request, res: Response) => {
    const rawGemini = cleanSecretValue(process.env.GEMINI_API_KEY);
    const geminiConfigured = Boolean(rawGemini && rawGemini !== 'MY_GEMINI_API_KEY');

    const rawAccountId = cleanSecretValue(
      process.env.CLOUDFLARE_ACCOUNT_ID || process.env.CF_ACCOUNT_ID
    );
    const rawToken = cleanSecretValue(
      process.env.CLOUDFLARE_API_TOKEN || process.env.CF_API_TOKEN
    );

    const cloudflareAccountConfigured = Boolean(
      rawAccountId && rawAccountId !== 'MY_CLOUDFLARE_ACCOUNT_ID'
    );
    const cloudflareAccountValidFormat =
      cloudflareAccountConfigured && /^[a-f0-9]{32}$/i.test(rawAccountId);
    const cloudflareTokenConfigured = Boolean(
      rawToken && rawToken !== 'MY_CLOUDFLARE_API_TOKEN'
    );

    res.status(200).json({
      geminiConfigured,
      geminiModel: FREE_GEMINI_MODEL,
      cloudflareAccountConfigured,
      cloudflareAccountValidFormat,
      cloudflareTokenConfigured,
      cloudflareModel: CLOUDFLARE_IMAGE_MODEL,
      cloudflareQuota: readCloudflareQuota(),
    });
  });

  // -------------------------------------------------------------------------
  // GET / POST /api/ai/cloudflare-quota (Admin-only Cloudflare daily quota meter)
  // -------------------------------------------------------------------------
  app.get('/api/ai/cloudflare-quota', requireAdminAuth, (_req: Request, res: Response) => {
    res.status(200).json(readCloudflareQuota());
  });

  app.post('/api/ai/cloudflare-quota', requireAdminAuth, (req: Request, res: Response) => {
    const reset = req.body?.reset === true;
    const usedNeurons =
      req.body?.usedNeurons !== undefined ? Number(req.body.usedNeurons) : undefined;
    const generationsToday =
      req.body?.generationsToday !== undefined ? Number(req.body.generationsToday) : undefined;
    const updated = updateCloudflareQuotaManual({
      reset,
      usedNeurons,
      generationsToday,
    });
    res.status(200).json(updated);
  });

  // -------------------------------------------------------------------------
  // POST /api/projects/test-gemini (Admin-only live connection test: text or illustration)
  // -------------------------------------------------------------------------
  app.post('/api/projects/test-gemini', requireAdminAuth, async (req: Request, res: Response) => {
    const testMode = req.body?.mode === 'illustration' ? 'illustration' : 'text';
    const rawGemini = cleanSecretValue(process.env.GEMINI_API_KEY);
    if (!rawGemini || rawGemini === 'MY_GEMINI_API_KEY') {
      res.status(200).json({
        ok: false,
        model: FREE_GEMINI_MODEL,
        mode: testMode,
        diagnostic: {
          stage: 'missing_secret',
          message: 'Falta configurar GEMINI_API_KEY en las variables de entorno de Netlify.',
          steps: [
            'Abrí Google AI Studio > Get API key para crear o copiar tu clave gratuita de Gemini.',
            'En Netlify > Project configuration > Environment variables agregá exactamente GEMINI_API_KEY.',
            'Guardá, hacé Deploys > Trigger deploy y volvé a presionar "Probar Gemini".',
          ],
        },
      });
      return;
    }

    const startedAt = Date.now();
    try {
      if (testMode === 'illustration') {
        const previewDataUrl = await generateIllustrativeSvgWithGemini({
          mode: 'cover',
          title: 'Secuencia didáctica interdisciplinaria en formación docente',
          subjectName: 'Didáctica General y Diseño de la Enseñanza',
          category: 'Trabajos prácticos',
          summary: 'Integración de planificación áulica, evaluación formativa y tecnología educativa.',
          processDescription: '',
          learningObtained: '',
          visualConcept: 'Mapa conceptual geométrico de enseñanza, libros y nodos de aprendizaje',
          variationSeed: String(Date.now()),
        });
        res.status(200).json({
          ok: true,
          model: FREE_GEMINI_MODEL,
          mode: 'illustration',
          latencyMs: Date.now() - startedAt,
          previewDataUrl,
        });
        return;
      }

      const ai = createGeminiClient();
      const response = await ai.models.generateContent({
        model: FREE_GEMINI_MODEL,
        contents:
          'Responde en una sola oración breve en español confirmando que el servicio de análisis pedagógico está operativo.',
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const sampleText = (response.text || '').trim().slice(0, 220);
      res.status(200).json({
        ok: true,
        model: FREE_GEMINI_MODEL,
        mode: 'text',
        latencyMs: Date.now() - startedAt,
        sampleText:
          sampleText || 'Conexión verificada correctamente con el modelo de análisis de documentos.',
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      const isQuota = formatted.status === 429;
      const isAuth = formatted.status === 403;
      res.status(200).json({
        ok: false,
        model: FREE_GEMINI_MODEL,
        mode: testMode,
        latencyMs: Date.now() - startedAt,
        diagnostic: {
          stage: isQuota ? 'quota_error' : isAuth ? 'auth_error' : 'network_error',
          httpStatus: formatted.status,
          message: formatted.message,
          steps: isQuota
            ? [
                'Esperá unos segundos y volvé a probar la conexión.',
                'La cuota gratuita de Gemini se restablece automáticamente.',
              ]
            : [
                'Verificá que GEMINI_API_KEY en las variables de entorno de Netlify no tenga espacios ni comillas.',
                'Comprobá en Google AI Studio que la clave esté activa y sin restricciones de proyecto.',
              ],
        },
      });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/projects/test-cloudflare (Admin-only live connection test)
  // Verifies Secrets, Account ID format, and executes a real FLUX.1 Schnell call
  // -------------------------------------------------------------------------
  app.post('/api/projects/test-cloudflare', requireAdminAuth, async (req: Request, res: Response) => {
    const { credentials, diagnostic } = inspectCloudflareCredentials();
    if (!credentials) {
      res.status(200).json({
        ok: false,
        model: CLOUDFLARE_IMAGE_MODEL,
        diagnostic,
        quota: readCloudflareQuota(),
      });
      return;
    }

    const requestedSteps = Number(req.body?.steps);
    const steps = Number.isFinite(requestedSteps)
      ? Math.max(1, Math.min(8, Math.round(requestedSteps)))
      : 4;

    const startedAt = Date.now();
    try {
      const previewDataUrl = await generatePhotoViaCloudflareFlux(
        credentials,
        'Candid documentary photograph of a Latin American teacher and students collaborating with notebooks in a sunlit contemporary classroom, 35mm DSLR photography, natural daylight, realistic, no text, no illustration',
        steps
      );
      const quota = recordCloudflareUsage(steps);
      res.status(200).json({
        ok: true,
        model: CLOUDFLARE_IMAGE_MODEL,
        latencyMs: Date.now() - startedAt,
        previewDataUrl,
        quota,
      });
    } catch (err) {
      const diag: CloudflareDiagnostic =
        err instanceof CloudflareApiError
          ? err.diagnostic
          : {
              stage: 'network_error',
              message:
                err instanceof Error
                  ? err.message
                  : 'No se pudo completar la prueba con Cloudflare Workers AI.',
              steps: CLOUDFLARE_SETUP_STEPS,
            };
      const quota =
        diag.stage === 'quota_error'
          ? markCloudflareQuotaExhausted()
          : readCloudflareQuota();
      res.status(200).json({
        ok: false,
        model: CLOUDFLARE_IMAGE_MODEL,
        latencyMs: Date.now() - startedAt,
        diagnostic: diag,
        quota,
      });
    }
  });

  // -------------------------------------------------------------------------
  // POST /api/projects/generate-image
  // - style='realistic'    -> Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell)
  // - style='illustrative' -> Free Gemini (gemini-4-hydrogen) clean editorial vector illustration
  // - useFallbackOnly=true -> Curated realistic documentary photo
  // -------------------------------------------------------------------------
  app.post('/api/projects/generate-image', requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const mode = req.body?.mode === 'learning' ? 'learning' : 'cover';
      const style = req.body?.style === 'illustrative' ? 'illustrative' : 'realistic';
      const title = clampText(req.body?.title, 180);
      const subjectName = clampText(req.body?.subjectName, 160);
      const category = clampText(req.body?.category, 60);
      const summary = clampText(req.body?.summary, 600);
      const processDescription = clampText(req.body?.processDescription, 1400);
      const learningObtained = clampText(req.body?.learningObtained, 1200);
      const visualConcept = clampText(req.body?.visualConcept, 400);
      const currentCoverUrl = clampText(req.body?.currentCoverUrl, 300);
      const variationSeed = clampText(req.body?.variationSeed, 40) || String(Date.now());
      const useFallbackOnly = req.body?.useFallbackOnly === true;
      const requestedSteps = Number(req.body?.steps);
      const fluxSteps = Number.isFinite(requestedSteps)
        ? Math.max(1, Math.min(8, Math.round(requestedSteps)))
        : 6;

      if (!title && !summary && !processDescription && !learningObtained && !subjectName) {
        res.status(400).json({
          error: 'Agrega al menos un título, materia o documento antes de generar la imagen con IA.',
        });
        return;
      }

      if (useFallbackOnly) {
        const selectedPhoto = await selectBestRealisticCatalogPhoto({
          title,
          subjectName,
          category,
          summary,
          processDescription,
          learningObtained,
          visualConcept,
          currentCoverUrl,
          variationSeed,
        });
        res.json({
          imageUrl: selectedPhoto.url,
          provider: 'curated-photo',
        });
        return;
      }

      // Illustrative images are strictly powered by free Gemini (0 Cloudflare neurons)
      if (style === 'illustrative') {
        const imageDataUrl = await generateIllustrativeSvgWithGemini({
          mode,
          title,
          subjectName,
          category,
          summary,
          processDescription,
          learningObtained,
          visualConcept,
          variationSeed,
        });
        res.json({
          imageDataUrl,
          provider: 'gemini-illustration',
        });
        return;
      }

      // Realistic documentary photos are powered by Cloudflare Workers AI
      const { credentials: cfCredentials, diagnostic: credDiagnostic } =
        inspectCloudflareCredentials();

      if (cfCredentials) {
        const photoPrompt = await buildPhotorealisticEnglishPrompt({
          mode,
          title,
          subjectName,
          category,
          summary,
          processDescription,
          learningObtained,
          visualConcept,
          variationSeed,
        });

        try {
          const imageDataUrl = await generatePhotoViaCloudflareFlux(
            cfCredentials,
            photoPrompt,
            fluxSteps
          );
          const quota = recordCloudflareUsage(fluxSteps);
          res.json({
            imageDataUrl,
            provider: 'cloudflare-flux',
            quota,
          });
          return;
        } catch (cfError) {
          const cfDiag: CloudflareDiagnostic =
            cfError instanceof CloudflareApiError
              ? cfError.diagnostic
              : {
                  stage: 'network_error',
                  message:
                    cfError instanceof Error
                      ? cfError.message
                      : 'Cloudflare Workers AI no respondió correctamente.',
                  steps: CLOUDFLARE_SETUP_STEPS,
                };
          const quota =
            cfDiag.stage === 'quota_error'
              ? markCloudflareQuotaExhausted()
              : readCloudflareQuota();
          const fallbackPhoto = await selectBestRealisticCatalogPhoto({
            title,
            subjectName,
            category,
            summary,
            processDescription,
            learningObtained,
            visualConcept,
            currentCoverUrl,
            variationSeed,
          });
          res.status(cfDiag.stage === 'quota_error' ? 429 : 502).json({
            error: cfDiag.message,
            diagnostic: cfDiag,
            fallbackImageUrl: fallbackPhoto.url,
            quota,
          });
          return;
        }
      }

      // Cloudflare Secrets not yet configured: return clear diagnostic + optional realistic fallback photo
      const fallbackPhoto = await selectBestRealisticCatalogPhoto({
        title,
        subjectName,
        category,
        summary,
        processDescription,
        learningObtained,
        visualConcept,
        currentCoverUrl,
        variationSeed,
      });

      res.status(503).json({
        error:
          credDiagnostic?.message ||
          'Falta configurar CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN en las variables de entorno de Netlify.',
        diagnostic: credDiagnostic || {
          stage: 'missing_secrets',
          message:
            'Falta configurar CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN en las variables de entorno de Netlify.',
          steps: CLOUDFLARE_SETUP_STEPS,
        },
        fallbackImageUrl: fallbackPhoto.url,
        quota: readCloudflareQuota(),
      });
    } catch (error) {
      const err = formatGeminiError(error);
      res.status(err.status).json({ error: err.message });
    }
  });


  return app;
}
