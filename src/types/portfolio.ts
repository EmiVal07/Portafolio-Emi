export const ADMIN_EMAIL = 'EmikapoValenzuela@gmail.com';

export const PORTFOLIO_CATEGORIES = [
  'Trabajos prácticos',
  'Imágenes',
  'Reflexiones',
  'Videos',
  'Presentaciones',
  'Otros',
] as const;

export type PortfolioCategory = (typeof PORTFOLIO_CATEGORIES)[number];

export function normalizePortfolioCategory(raw: unknown): PortfolioCategory {
  if (typeof raw === 'string') {
    if ((PORTFOLIO_CATEGORIES as readonly string[]).includes(raw)) {
      return raw as PortfolioCategory;
    }
    if (raw === 'Reflexiones') return 'Reflexiones';
  }
  return 'Trabajos prácticos';
}

export type ReviewState = 'borrador' | 'en_revision' | 'validado';
export type MilestonePriority = 'alta' | 'media' | 'baja';
export type MilestoneSource = 'manual' | 'general_schedule' | 'subject_roadmap';
export type MilestoneEventType =
  | 'clase'
  | 'entrega'
  | 'evaluacion'
  | 'encuentro'
  | 'feriado'
  | 'hito';
export type AttachmentKind = 'pdf' | 'word';
export type RoadmapFileKind = 'pdf' | 'word' | 'none';
export type ScheduleSemesterKey = 'semestre_1' | 'semestre_2' | 'semestre_3' | 'general';

export const SCHEDULE_SEMESTERS: ReadonlyArray<{
  key: Exclude<ScheduleSemesterKey, 'general'>;
  label: string;
  shortLabel: string;
  termToken: '1°' | '2°' | '3°';
  defaultTitle: string;
  defaultTerm: string;
}> = [
  {
    key: 'semestre_1',
    label: '1° Semestre',
    shortLabel: '1° Sem.',
    termToken: '1°',
    defaultTitle: 'Cronograma · 1° Semestre',
    defaultTerm: '1° Semestre · Nivel Secundario',
  },
  {
    key: 'semestre_2',
    label: '2° Semestre',
    shortLabel: '2° Sem.',
    termToken: '2°',
    defaultTitle: 'Cronograma · 2° Semestre',
    defaultTerm: '2° Semestre · Nivel Secundario',
  },
  {
    key: 'semestre_3',
    label: '3° Semestre',
    shortLabel: '3° Sem.',
    termToken: '3°',
    defaultTitle: 'Cronograma · 3° Semestre',
    defaultTerm: '3° Semestre · Nivel Superior',
  },
] as const;

export type SubjectAccentTone = 'vibrant' | 'amber' | 'burnt';
export type PublicTab = 'inicio' | 'materias' | 'perfil' | 'reflexiones' | 'calendario';
export type AdminSection =
  | 'resumen'
  | 'pagina_publica'
  | 'materias'
  | 'trabajos'
  | 'reflexiones'
  | 'galeria'
  | 'comentarios'
  | 'hitos'
  | 'ia'
  | 'base_datos';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  timePattern: /^([0-9]{2}:[0-9]{2})?$/,
  site: {
    brandName: 80,
    heroTagline: 140,
    fullName: 120,
    roleTitle: 140,
    institution: 160,
    courseName: 160,
    academicTerm: 80,
    publicEmail: 160,
    whatsappNumber: 24,
    whatsappMessage: 240,
    location: 120,
    supervisorName: 120,
    bio: 2000,
    teachingPhilosophy: 1500,
    photoDataUrl: 250000,
    footerNote: 240,
    workExperience: 3500,
    educationAndAwards: 3500,
    ventureName: 120,
    ventureUrl: 200,
    ventureDescription: 1800,
    interestsAndFocus: 1500,
    interestsTopics: 300,
    trainingObjective: 1500,
    shareMessageTemplate: 2000,
  },
  subject: {
    code: 32,
    name: 140,
    term: 80,
    professor: 120,
    shortDescription: 400,
    fullDescription: 4000,
    pedagogicalFocus: 1200,
    coverImage: 250000,
  },
  project: {
    code: 32,
    title: 180,
    summary: 600,
    processDescription: 6000,
    learningObtained: 6000,
    competencies: 1000,
    coverImage: 250000,
    learningImage: 250000,
    videoUrl: 500,
    maxTags: 10,
    maxTagLength: 40,
  },
  attachment: {
    fileName: 200,
    mimeType: 140,
    maxSizeBytes: 4200000,
    maxChunks: 12,
    chunkCharLimit: 475000,
  },
  reflection: {
    title: 160,
    content: 5000,
    imageDataUrl: 250000,
    maxTags: 8,
    maxTagLength: 40,
  },
  gallery: {
    title: 140,
    caption: 500,
    imageDataUrl: 250000,
  },
  milestone: {
    title: 180,
    notes: 1500,
    sourceDocId: 128,
  },
  roadmap: {
    title: 180,
    fileName: 200,
    mimeType: 140,
    summary: 1200,
    objectives: 4000,
    structuredContent: 20000,
    evaluationCriteria: 4000,
    scheduleNotes: 3000,
  },
  scheduleDoc: {
    title: 180,
    academicTerm: 120,
    summary: 2000,
    fileName: 200,
    mimeType: 140,
  },
  comment: {
    firstNameMin: 2,
    firstNameMax: 60,
    lastNameMin: 2,
    lastNameMax: 60,
    authorRoleMax: 80,
    contentMin: 3,
    contentMax: 1500,
  },
} as const;

/** Roles a visitor picks when commenting; used to classify comments in the admin panel. */
export const COMMENT_ROLES = [
  'Docente',
  'Directivo',
  'Tutor/a o supervisor/a',
  'Colega',
  'Estudiante',
  'Familia',
  'Otro',
] as const;

export interface SiteConfig {
  brandName: string;
  heroTagline: string;
  fullName: string;
  roleTitle: string;
  institution: string;
  courseName: string;
  academicTerm: string;
  publicEmail: string;
  whatsappNumber: string;
  whatsappMessage: string;
  location: string;
  supervisorName: string;
  bio: string;
  teachingPhilosophy: string;
  photoDataUrl: string;
  footerNote: string;
  showPublicEmail: boolean;
  showWhatsappButton: boolean;
  showReflections: boolean;
  showGallery: boolean;
  showMilestones: boolean;
  workExperience: string;
  educationAndAwards: string;
  ventureName: string;
  ventureUrl: string;
  ventureDescription: string;
  interestsAndFocus: string;
  interestsTopics: string;
  trainingObjective: string;
  shareMessageTemplate?: string;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  term: string;
  professor: string;
  shortDescription: string;
  fullDescription: string;
  pedagogicalFocus: string;
  accentTone: SubjectAccentTone;
  coverImage: string;
  order: number;
  published: boolean;
}

export interface PedagogicalProject {
  id: string;
  subjectId: string;
  code: string;
  title: string;
  category: PortfolioCategory;
  tags: string[];
  date: string;
  summary: string;
  processDescription: string;
  learningObtained: string;
  competencies: string;
  reviewState: ReviewState;
  coverImage: string;
  learningImage?: string;
  videoUrl?: string;
  order?: number;
  published: boolean;
}

export function compareProjectsByOrder(a: PedagogicalProject, b: PedagogicalProject): number {
  const hasA = typeof a.order === 'number' && Number.isFinite(a.order);
  const hasB = typeof b.order === 'number' && Number.isFinite(b.order);
  if (hasA && hasB && a.order !== b.order) {
    return (a.order as number) - (b.order as number);
  }
  if (hasA !== hasB) {
    return hasA ? -1 : 1;
  }
  return (
    a.code.localeCompare(b.code, 'es', { numeric: true, sensitivity: 'base' }) ||
    a.date.localeCompare(b.date)
  );
}

export interface ProjectAttachment {
  id: string;
  projectId: string;
  fileName: string;
  fileKind: AttachmentKind;
  mimeType: string;
  sizeBytes: number;
  chunkCount: number;
  published: boolean;
}

export interface PedagogicalReflection {
  id: string;
  subjectId: string;
  projectId: string;
  title: string;
  content: string;
  imageDataUrl?: string;
  category: PortfolioCategory;
  tags: string[];
  pinned: boolean;
  published: boolean;
  date: string;
}

export interface GalleryImage {
  id: string;
  subjectId: string;
  projectId: string;
  title: string;
  caption: string;
  imageDataUrl: string;
  date: string;
  published: boolean;
}

export interface ProjectRating {
  id: string;
  projectId: string;
  voterId: string;
  stars: number;
  /** When the vote was first cast (ms). Missing on votes saved before this field existed. */
  createdAtMs?: number;
  /** When the vote was last changed (ms). */
  updatedAtMs?: number;
}

export interface ProjectRatingSummary {
  average: number;
  count: number;
  userStars: number | null;
}

export interface ProjectComment {
  id: string;
  projectId: string;
  firstName: string;
  lastName: string;
  authorRole: string;
  content: string;
  published: boolean;
  createdAtMs: number;
}

export interface AcademicMilestone {
  id: string;
  subjectId: string;
  projectId: string;
  title: string;
  dueDate: string;
  dueTime: string;
  endDate?: string;
  category: PortfolioCategory;
  notes: string;
  priority: MilestonePriority;
  source?: MilestoneSource;
  sourceDocId?: string;
  eventType?: MilestoneEventType;
  completed: boolean;
  notificationRead: boolean;
  alertDismissed?: boolean;
  published: boolean;
}

export interface SubjectRoadmap {
  id: string;
  subjectId: string;
  title: string;
  fileName: string;
  fileKind: RoadmapFileKind;
  mimeType: string;
  sizeBytes: number;
  chunkCount: number;
  summary: string;
  objectives: string;
  structuredContent: string;
  evaluationCriteria: string;
  scheduleNotes: string;
  published: boolean;
}

export interface ScheduleDocument {
  id: string;
  semesterKey?: ScheduleSemesterKey;
  title: string;
  academicTerm: string;
  summary: string;
  fileName: string;
  fileKind: RoadmapFileKind;
  mimeType: string;
  sizeBytes: number;
  chunkCount: number;
  eventCount: number;
  published: boolean;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'neutral' | 'success' | 'warning' | 'error';
}
