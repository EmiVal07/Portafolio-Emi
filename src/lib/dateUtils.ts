import { AcademicMilestone } from '../types/portfolio';

export type MilestoneUrgency = 'overdue' | 'urgent' | 'soon' | 'scheduled' | 'completed';

export interface MilestoneTiming {
  urgency: MilestoneUrgency;
  daysDiff: number;
  label: string;
  shortCountdown: string;
}

const SHORT_MONTHS = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
];

const LONG_MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  const idx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${Number(d)} ${SHORT_MONTHS[idx]} ${y}`;
}

export function formatLongDate(isoDate: string): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  const idx = Math.max(0, Math.min(11, Number(m) - 1));
  return `${Number(d)} de ${LONG_MONTHS[idx]} de ${y}`;
}

export function getMilestoneTiming(milestone: AcademicMilestone): MilestoneTiming {
  if (milestone.completed) {
    return {
      urgency: 'completed',
      daysDiff: 999,
      label: 'Entregado',
      shortCountdown: 'Completado',
    };
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = milestone.dueDate.split('-').map(Number);
  const dueStart = new Date(y, (m || 1) - 1, d || 1);
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysDiff = Math.round((dueStart.getTime() - todayStart.getTime()) / msPerDay);

  if (daysDiff < 0) {
    const overdueDays = Math.abs(daysDiff);
    return {
      urgency: 'overdue',
      daysDiff,
      label: overdueDays === 1 ? 'Vencido hace 1 día' : `Vencido hace ${overdueDays} días`,
      shortCountdown: `-${overdueDays}d`,
    };
  }
  if (daysDiff === 0) {
    return {
      urgency: 'urgent',
      daysDiff: 0,
      label: milestone.dueTime ? `Vence hoy · ${milestone.dueTime}` : 'Vence hoy',
      shortCountdown: 'Hoy',
    };
  }
  if (daysDiff === 1) {
    return {
      urgency: 'urgent',
      daysDiff: 1,
      label: milestone.dueTime ? `Entrega mañana · ${milestone.dueTime}` : 'Entrega mañana',
      shortCountdown: '1 día',
    };
  }
  if (daysDiff <= 3) {
    return {
      urgency: 'urgent',
      daysDiff,
      label: `Entrega en ${daysDiff} días`,
      shortCountdown: `${daysDiff} días`,
    };
  }
  if (daysDiff <= 7) {
    return {
      urgency: 'soon',
      daysDiff,
      label: `Próximo · en ${daysDiff} días`,
      shortCountdown: `${daysDiff} días`,
    };
  }
  return {
    urgency: 'scheduled',
    daysDiff,
    label: `Programado · en ${daysDiff} días`,
    shortCountdown: `${daysDiff} días`,
  };
}

export function sortMilestonesByUrgency(items: AcademicMilestone[]): AcademicMilestone[] {
  return [...items].sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }
    const dateCompare = a.dueDate.localeCompare(b.dueDate);
    if (dateCompare !== 0) return dateCompare;
    return (a.dueTime || '23:59').localeCompare(b.dueTime || '23:59');
  });
}

export function isAlertWorthyMilestone(milestone: AcademicMilestone): boolean {
  if (milestone.completed || milestone.alertDismissed) return false;
  const timing = getMilestoneTiming(milestone);
  return timing.urgency === 'overdue' || timing.urgency === 'urgent' || timing.urgency === 'soon';
}

export function isDismissedAlertMilestone(milestone: AcademicMilestone): boolean {
  if (milestone.completed || !milestone.alertDismissed) return false;
  const timing = getMilestoneTiming(milestone);
  return timing.urgency === 'overdue' || timing.urgency === 'urgent' || timing.urgency === 'soon';
}
