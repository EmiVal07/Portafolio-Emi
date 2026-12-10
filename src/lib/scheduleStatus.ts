import {
  AcademicMilestone,
  MilestoneSource,
  SCHEDULE_SEMESTERS,
  ScheduleDocument,
  ScheduleSemesterKey,
  Subject,
  SubjectRoadmap,
} from '../types/portfolio';
import type { ParsedCalendarEvent } from './projectAiClient';
import { todayIso } from './dateUtils';

const STOP_WORDS = new Set([
  'de',
  'del',
  'la',
  'las',
  'el',
  'los',
  'en',
  'y',
  'e',
  'o',
  'a',
  'para',
  'por',
  'con',
  'al',
  'un',
  'una',
  'sobre',
  'hacia',
  'desde',
  'como',
  'su',
  'sus',
  'nivel',
  'formacion',
  'educacion',
  'taller',
  'seminario',
  'materia',
  'clase',
  'encuentro',
  'entrega',
  'trabajo',
  'practico',
  'parcial',
  'evaluacion',
  'modulo',
  'unidad',
  'semana',
  'turno',
  'comision',
  'virtual',
  'presencial',
]);

export function normalizeScheduleText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSignificantWords(value: string): string[] {
  return normalizeScheduleText(value)
    .split(' ')
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function extractOrdinalTokens(normText: string): string[] {
  const matches = normText.match(/\b(i|ii|iii|iv|1|2|3|4)\b/g);
  if (!matches) return [];
  return matches.map((tok) => {
    if (tok === '1') return 'i';
    if (tok === '2') return 'ii';
    if (tok === '3') return 'iii';
    if (tok === '4') return 'iv';
    return tok;
  });
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T00:00:00`);
  const to = new Date(`${toIso}T00:00:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 9999;
  return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}

export function getSemesterTokenFromScheduleId(
  scheduleDocId?: string
): '1°' | '2°' | '3°' | null {
  if (!scheduleDocId) return null;
  const hit = SCHEDULE_SEMESTERS.find((s) => s.key === scheduleDocId);
  return hit ? hit.termToken : null;
}

export function getScheduleSemesterLabel(key?: string): string {
  if (key === 'semestre_1') return '1° Semestre';
  if (key === 'semestre_2') return '2° Semestre';
  if (key === 'semestre_3') return '3° Semestre';
  return 'Cronograma general';
}

export function getScheduleSourceLabel(
  source?: MilestoneSource,
  sourceDocId?: string
): string {
  if (source === 'subject_roadmap') return 'Hoja de ruta';
  if (source === 'general_schedule') {
    if (sourceDocId === 'semestre_1') return 'Cronograma · 1° Semestre';
    if (sourceDocId === 'semestre_2') return 'Cronograma · 2° Semestre';
    if (sourceDocId === 'semestre_3') return 'Cronograma · 3° Semestre';
    return 'Cronograma general';
  }
  return 'Agenda académica';
}

/**
 * Resolves the Subject ID for any calendar event.
 * Uses explicit subjectId if valid; otherwise deterministically matches
 * normalized subject code or name tokens inside the event's title and notes,
 * using optional semester context (e.g. sourceDocId === 'semestre_1') to break ties.
 */
export function resolveSubjectIdForEvent(
  event: { subjectId?: string; title?: string; notes?: string; sourceDocId?: string },
  subjects: Pick<Subject, 'id' | 'code' | 'name' | 'term'>[]
): string {
  if (subjects.length === 0) return '';

  const direct = (event.subjectId || '').trim();
  if (direct && subjects.some((s) => s.id === direct)) {
    return direct;
  }

  const hay = normalizeScheduleText(`${event.title || ''} ${event.notes || ''}`);
  if (!hay) return '';

  const preferredTermToken = getSemesterTokenFromScheduleId(event.sourceDocId);

  // 1. Exact subject code match (bounded token, length >= 3)
  for (const subj of subjects) {
    const normCode = normalizeScheduleText(subj.code);
    if (normCode.length >= 3) {
      const codeRe = new RegExp(
        `(^|\\s)${normCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`
      );
      if (codeRe.test(hay)) {
        return subj.id;
      }
    }
  }

  // 2. Full normalized subject name substring match (longest name first; prefer matching semester)
  const byLongestName = [...subjects].sort((a, b) => {
    const lenDiff = normalizeScheduleText(b.name).length - normalizeScheduleText(a.name).length;
    if (lenDiff !== 0) return lenDiff;
    if (preferredTermToken) {
      const aInTerm = (a.term || '').includes(preferredTermToken) ? 1 : 0;
      const bInTerm = (b.term || '').includes(preferredTermToken) ? 1 : 0;
      if (bInTerm !== aInTerm) return bInTerm - aInTerm;
    }
    return 0;
  });

  for (const subj of byLongestName) {
    const normName = normalizeScheduleText(subj.name);
    if (normName.length >= 5 && hay.includes(normName)) {
      return subj.id;
    }
  }

  // 3. Significant word-overlap scoring (handles abbreviations like "Didáctica Gral." or "Praxis I")
  let bestId = '';
  let bestScore = 0;
  const hayOrdinals = extractOrdinalTokens(hay);

  for (const subj of subjects) {
    const sigWords = extractSignificantWords(subj.name);
    if (sigWords.length === 0) continue;

    const subjNorm = normalizeScheduleText(subj.name);
    const subjOrdinals = extractOrdinalTokens(subjNorm);

    let matchedCount = 0;
    for (const w of sigWords) {
      const stem = w.length >= 6 ? w.slice(0, Math.min(w.length, 6)) : w;
      const wordRe = new RegExp(`(^|\\s)${stem}`);
      if (wordRe.test(hay)) {
        matchedCount += 1;
      }
    }

    if (matchedCount === 0) continue;

    const ratio = matchedCount / sigWords.length;
    const meetsThreshold =
      (sigWords.length === 1 && matchedCount === 1 && sigWords[0].length >= 6) ||
      (sigWords.length === 2 && matchedCount === 2) ||
      (sigWords.length >= 3 && matchedCount >= 2 && ratio >= 0.6);

    if (!meetsThreshold) continue;

    // Prevent confusing Praxis I vs Praxis II vs Praxis III when numerals are explicit
    if (subjOrdinals.length > 0 && hayOrdinals.length > 0) {
      const expectedOrdinal = subjOrdinals[subjOrdinals.length - 1];
      if (!hayOrdinals.includes(expectedOrdinal)) {
        continue;
      }
    }

    let score = ratio * 10 + matchedCount;
    if (preferredTermToken && (subj.term || '').includes(preferredTermToken)) {
      score += 2.5;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = subj.id;
    }
  }

  return bestId;
}

/**
 * Builds canonical deduplication signatures for a calendar event.
 * Any two events sharing a signature represent the same dated activity
 * so only a single entry is kept.
 */
export function buildEventDedupeKeys(
  event: {
    dueDate: string;
    dueTime?: string;
    title: string;
    subjectId?: string;
    eventType?: string;
  },
  resolvedSubjectId = ''
): string[] {
  const date = (event.dueDate || '').trim().slice(0, 10);
  const normTitle = normalizeScheduleText(event.title || '');
  const subj = (resolvedSubjectId || event.subjectId || '').trim();
  const time = (event.dueTime || '').trim().slice(0, 5);
  const type = (event.eventType || 'hito').trim().toLowerCase();

  const keys: string[] = [];
  if (date && normTitle) {
    keys.push(`dt:${date}|${normTitle}`);
  }
  if (date && subj && normTitle) {
    const sigPrefix = extractSignificantWords(event.title || '')
      .slice(0, 3)
      .join('_');
    if (sigPrefix) {
      keys.push(`ds:${date}|${subj}|${sigPrefix}`);
    }
  }
  if (date && subj && time) {
    keys.push(`dst:${date}|${subj}|${time}|${type}`);
  }
  return keys;
}

export interface DeduplicatedMergePlan {
  eventsToCreate: ParsedCalendarEvent[];
  eventsToUpdate: Array<{ id: string; incoming: ParsedCalendarEvent }>;
  duplicatesSkipped: number;
  existingDuplicateIdsToDelete: string[];
}

/**
 * Computes a clean deduplicated plan when adding/updating events from a new schedule
 * against existing milestones in Firestore.
 */
export function planDeduplicatedScheduleMerge(params: {
  incomingEvents: ParsedCalendarEvent[];
  existingMilestones: AcademicMilestone[];
  subjects: Pick<Subject, 'id' | 'code' | 'name' | 'term'>[];
  source: 'general_schedule' | 'subject_roadmap';
  sourceDocId?: string;
}): DeduplicatedMergePlan {
  const { incomingEvents, existingMilestones, subjects, source, sourceDocId } = params;

  const keyToExisting = new Map<string, AcademicMilestone>();
  const existingDuplicateIdsToDelete: string[] = [];
  const keptExistingIds = new Set<string>();

  const sortedExisting = [...existingMilestones].sort((a, b) => {
    const aRich = (a.subjectId ? 2 : 0) + (a.notes ? 1 : 0) + (a.completed ? 2 : 0);
    const bRich = (b.subjectId ? 2 : 0) + (b.notes ? 1 : 0) + (b.completed ? 2 : 0);
    if (bRich !== aRich) return bRich - aRich;
    return a.id.localeCompare(b.id);
  });

  for (const existing of sortedExisting) {
    const resolvedSubj = resolveSubjectIdForEvent(existing, subjects);
    const keys = buildEventDedupeKeys(existing, resolvedSubj);
    const alreadyMatched = keys.some((k) => keyToExisting.has(k));

    if (
      alreadyMatched &&
      existing.source === source &&
      (!sourceDocId || existing.sourceDocId === sourceDocId)
    ) {
      existingDuplicateIdsToDelete.push(existing.id);
      continue;
    }

    keptExistingIds.add(existing.id);
    for (const k of keys) {
      if (!keyToExisting.has(k)) {
        keyToExisting.set(k, existing);
      }
    }
  }

  const seenIncomingKeys = new Set<string>();
  const eventsToCreate: ParsedCalendarEvent[] = [];
  const updateById = new Map<string, ParsedCalendarEvent>();
  let duplicatesSkipped = 0;

  for (const rawEv of incomingEvents) {
    const resolvedSubj = resolveSubjectIdForEvent(
      { ...rawEv, sourceDocId },
      subjects
    );
    const normalizedEv: ParsedCalendarEvent = {
      ...rawEv,
      subjectId: rawEv.subjectId || resolvedSubj,
    };
    const keys = buildEventDedupeKeys(normalizedEv, normalizedEv.subjectId);

    if (keys.some((k) => seenIncomingKeys.has(k))) {
      duplicatesSkipped += 1;
      continue;
    }
    keys.forEach((k) => seenIncomingKeys.add(k));

    let matchedExisting: AcademicMilestone | undefined;
    for (const k of keys) {
      const hit = keyToExisting.get(k);
      if (hit) {
        matchedExisting = hit;
        break;
      }
    }

    if (matchedExisting) {
      duplicatesSkipped += 1;
      if (matchedExisting.source === source && keptExistingIds.has(matchedExisting.id)) {
        const addsSubject = !matchedExisting.subjectId && Boolean(normalizedEv.subjectId);
        const addsTime = !matchedExisting.dueTime && Boolean(normalizedEv.dueTime);
        const addsEnd = !matchedExisting.endDate && Boolean(normalizedEv.endDate);
        const richerNotes =
          normalizedEv.notes.length > (matchedExisting.notes || '').length + 12;
        if (addsSubject || addsTime || addsEnd || richerNotes) {
          updateById.set(matchedExisting.id, normalizedEv);
        }
      }
      continue;
    }

    eventsToCreate.push(normalizedEv);
  }

  return {
    eventsToCreate,
    eventsToUpdate: Array.from(updateById.entries()).map(([id, incoming]) => ({
      id,
      incoming,
    })),
    duplicatesSkipped,
    existingDuplicateIdsToDelete,
  };
}

/**
 * Finds duplicate milestones among stored general_schedule events
 * (optionally scoped to a specific scheduleDocId, or across all general_schedule events).
 */
export function findDuplicateGeneralScheduleMilestoneIds(
  milestones: AcademicMilestone[],
  subjects: Pick<Subject, 'id' | 'code' | 'name' | 'term'>[],
  sourceDocId?: ScheduleSemesterKey
): string[] {
  const generalOnly = milestones.filter(
    (m) =>
      m.source === 'general_schedule' &&
      (!sourceDocId || (m.sourceDocId || 'general') === sourceDocId)
  );
  const seen = new Set<string>();
  const duplicates: string[] = [];

  const ordered = [...generalOnly].sort((a, b) => {
    const aScore = (a.subjectId ? 2 : 0) + (a.notes ? 1 : 0) + (a.completed ? 2 : 0);
    const bScore = (b.subjectId ? 2 : 0) + (b.notes ? 1 : 0) + (b.completed ? 2 : 0);
    if (bScore !== aScore) return bScore - aScore;
    return a.id.localeCompare(b.id);
  });

  for (const item of ordered) {
    const resolvedSubj = resolveSubjectIdForEvent(item, subjects);
    const keys = buildEventDedupeKeys(item, resolvedSubj);
    if (keys.some((k) => seen.has(k))) {
      duplicates.push(item.id);
    } else {
      keys.forEach((k) => seen.add(k));
    }
  }

  return duplicates;
}

export type SubjectCoursePhase = 'cursada' | 'cursando' | 'proxima';

export interface SubjectCourseStatus {
  subjectId: string;
  phase: SubjectCoursePhase;
  inCourse: boolean;
  isCompleted: boolean;
  isUpcoming: boolean;
  hasScheduleDates: boolean;
  firstDate: string | null;
  lastDate: string | null;
  nextEvent: AcademicMilestone | null;
  eventCount: number;
}

export interface ScheduleCoverageSummary {
  firstDate: string | null;
  lastDate: string | null;
  eventCount: number;
  daysUntilEnd: number | null;
  isExpired: boolean;
  isEndingSoon: boolean;
}

export interface ScheduleCourseOverview {
  hasLoadedSchedule: boolean;
  scheduleFirstDate: string | null;
  scheduleLastDate: string | null;
  isScheduleExpired: boolean;
  isScheduleEndingSoon: boolean;
  daysUntilScheduleEnd: number | null;
  inCourseSubjectIds: Set<string>;
  completedSubjectIds: Set<string>;
  upcomingSubjectIds: Set<string>;
  statusBySubject: Map<string, SubjectCourseStatus>;
}

/**
 * Computes date coverage and expiration status for a specific semester schedule docId.
 */
export function computeSemesterScheduleCoverage(
  milestones: AcademicMilestone[],
  sourceDocId: ScheduleSemesterKey,
  referenceDate = todayIso()
): ScheduleCoverageSummary {
  const scoped = milestones.filter(
    (m) =>
      m.source === 'general_schedule' &&
      (m.sourceDocId || 'general') === sourceDocId &&
      Boolean(m.dueDate)
  );

  let firstDate: string | null = null;
  let lastDate: string | null = null;

  for (const ev of scoped) {
    const start = ev.dueDate;
    const end = ev.endDate && ev.endDate >= ev.dueDate ? ev.endDate : ev.dueDate;
    if (!firstDate || start < firstDate) firstDate = start;
    if (!lastDate || end > lastDate) lastDate = end;
  }

  const daysUntilEnd = lastDate ? daysBetweenIso(referenceDate, lastDate) : null;
  const isExpired = daysUntilEnd !== null && daysUntilEnd < 0;
  const isEndingSoon = daysUntilEnd !== null && daysUntilEnd >= 0 && daysUntilEnd <= 10;

  return {
    firstDate,
    lastDate,
    eventCount: scoped.length,
    daysUntilEnd,
    isExpired,
    isEndingSoon,
  };
}

/**
 * Reads all loaded schedules (per-semester schedules + legacy general schedule + subject roadmaps
 * + linked calendar dates) to classify every subject into:
 *   - 'cursada'  : scheduled dates already finished (lastDate < today)
 *   - 'cursando' : currently running (firstDate <= today <= lastDate, or single imminent exam/delivery <= 14d)
 *   - 'proxima'  : scheduled in the future (firstDate > today) OR not marked in any loaded schedule yet
 */
export function computeScheduleCourseOverview(params: {
  subjects: Subject[];
  milestones: AcademicMilestone[];
  scheduleDocument?: ScheduleDocument | null;
  scheduleDocuments?: ScheduleDocument[];
  subjectRoadmaps?: SubjectRoadmap[];
  onlyPublished?: boolean;
  referenceDate?: string;
}): ScheduleCourseOverview {
  const {
    subjects,
    milestones,
    scheduleDocument = null,
    scheduleDocuments = [],
    subjectRoadmaps = [],
    onlyPublished = true,
    referenceDate = todayIso(),
  } = params;

  const relevantMilestones = milestones.filter((m) =>
    onlyPublished ? m.published : true
  );

  const generalEvents = relevantMilestones.filter(
    (m) => m.source === 'general_schedule'
  );
  const scheduleEvents = relevantMilestones.filter(
    (m) =>
      m.source === 'general_schedule' ||
      m.source === 'subject_roadmap' ||
      Boolean(m.subjectId)
  );

  const allDocs =
    scheduleDocuments.length > 0
      ? scheduleDocuments
      : scheduleDocument
      ? [scheduleDocument]
      : [];

  const hasVisibleScheduleDoc = allDocs.some((docItem) =>
    onlyPublished ? docItem.published : true
  );
  const hasVisibleRoadmap = subjectRoadmaps.some((r) =>
    onlyPublished ? r.published : true
  );
  const hasLoadedSchedule =
    hasVisibleScheduleDoc ||
    generalEvents.length > 0 ||
    scheduleEvents.length > 0 ||
    hasVisibleRoadmap;

  const rangeSource = generalEvents.length > 0 ? generalEvents : scheduleEvents;
  let scheduleFirstDate: string | null = null;
  let scheduleLastDate: string | null = null;

  for (const ev of rangeSource) {
    if (!ev.dueDate) continue;
    const start = ev.dueDate;
    const end = ev.endDate && ev.endDate >= ev.dueDate ? ev.endDate : ev.dueDate;
    if (!scheduleFirstDate || start < scheduleFirstDate) scheduleFirstDate = start;
    if (!scheduleLastDate || end > scheduleLastDate) scheduleLastDate = end;
  }

  const daysUntilScheduleEnd = scheduleLastDate
    ? daysBetweenIso(referenceDate, scheduleLastDate)
    : null;
  const isScheduleExpired =
    daysUntilScheduleEnd !== null && daysUntilScheduleEnd < 0;
  const isScheduleEndingSoon =
    daysUntilScheduleEnd !== null &&
    daysUntilScheduleEnd >= 0 &&
    daysUntilScheduleEnd <= 10;

  // Group events by resolved subjectId (works for pre-loaded schedules too)
  const eventsBySubject = new Map<string, AcademicMilestone[]>();
  for (const ev of scheduleEvents) {
    const resolvedId = resolveSubjectIdForEvent(ev, subjects);
    if (!resolvedId) continue;
    const list = eventsBySubject.get(resolvedId) || [];
    list.push(ev);
    eventsBySubject.set(resolvedId, list);
  }

  const statusBySubject = new Map<string, SubjectCourseStatus>();
  const inCourseSubjectIds = new Set<string>();
  const completedSubjectIds = new Set<string>();
  const upcomingSubjectIds = new Set<string>();

  for (const subj of subjects) {
    const evs = (eventsBySubject.get(subj.id) || []).sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) ||
        (a.dueTime || '').localeCompare(b.dueTime || '')
    );

    // Rule: If the schedule does not mark this subject, it corresponds to "Próximamente a cursar"
    if (evs.length === 0) {
      upcomingSubjectIds.add(subj.id);
      statusBySubject.set(subj.id, {
        subjectId: subj.id,
        phase: 'proxima',
        inCourse: false,
        isCompleted: false,
        isUpcoming: true,
        hasScheduleDates: false,
        firstDate: null,
        lastDate: null,
        nextEvent: null,
        eventCount: 0,
      });
      continue;
    }

    let firstDate = evs[0].dueDate;
    let lastDate =
      evs[0].endDate && evs[0].endDate >= evs[0].dueDate
        ? evs[0].endDate
        : evs[0].dueDate;
    let nextEvent: AcademicMilestone | null = null;

    for (const ev of evs) {
      const start = ev.dueDate;
      const end = ev.endDate && ev.endDate >= ev.dueDate ? ev.endDate : ev.dueDate;
      if (start < firstDate) firstDate = start;
      if (end > lastDate) lastDate = end;
      if (!nextEvent && end >= referenceDate) {
        nextEvent = ev;
      }
    }

    const daysToStart = daysBetweenIso(referenceDate, firstDate);
    const daysToEnd = daysBetweenIso(referenceDate, lastDate);

    const isSingleImminentAssessment =
      evs.length === 1 &&
      daysToStart > 0 &&
      daysToStart <= 14 &&
      (evs[0].eventType === 'entrega' || evs[0].eventType === 'evaluacion');

    let phase: SubjectCoursePhase;
    if (daysToEnd < 0) {
      phase = 'cursada';
    } else if (daysToStart <= 0 && daysToEnd >= 0) {
      phase = 'cursando';
    } else if (isSingleImminentAssessment) {
      phase = 'cursando';
    } else {
      phase = 'proxima';
    }

    if (phase === 'cursando') {
      inCourseSubjectIds.add(subj.id);
    } else if (phase === 'cursada') {
      completedSubjectIds.add(subj.id);
    } else {
      upcomingSubjectIds.add(subj.id);
    }

    statusBySubject.set(subj.id, {
      subjectId: subj.id,
      phase,
      inCourse: phase === 'cursando',
      isCompleted: phase === 'cursada',
      isUpcoming: phase === 'proxima',
      hasScheduleDates: true,
      firstDate,
      lastDate,
      nextEvent,
      eventCount: evs.length,
    });
  }

  return {
    hasLoadedSchedule,
    scheduleFirstDate,
    scheduleLastDate,
    isScheduleExpired,
    isScheduleEndingSoon,
    daysUntilScheduleEnd,
    inCourseSubjectIds,
    completedSubjectIds,
    upcomingSubjectIds,
    statusBySubject,
  };
}
