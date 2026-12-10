// Visit counter for the public site (see /api/visit in server/dataStore.ts).
// One visit is counted per browser tab session; the first visit of the day
// from a browser also counts as a new visitor. The admin's own visits are not
// counted (the server skips requests signed in as admin, and this file skips
// the /admin pages).
import { auth } from './firebase';

const SESSION_KEY = 'portfolio_visit_counted';
const LAST_DAY_KEY = 'portfolio_visit_last_day';

export interface VisitDay {
  day: string;
  visits: number;
  visitors: number;
}

export interface VisitStats {
  today: string;
  days: VisitDay[];
}

function localDayKey(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Counts this tab session as one visit. Safe to call more than once. */
export async function trackVisit(): Promise<void> {
  try {
    if (sessionStorage.getItem(SESSION_KEY)) return;
    sessionStorage.setItem(SESSION_KEY, '1');
    const today = localDayKey();
    const newVisitor = localStorage.getItem(LAST_DAY_KEY) !== today;
    localStorage.setItem(LAST_DAY_KEY, today);

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const user = auth.currentUser;
    if (user) headers.Authorization = `Bearer ${await user.getIdToken()}`;

    await fetch('/api/visit', {
      method: 'POST',
      headers,
      body: JSON.stringify({ newVisitor }),
      keepalive: true,
    });
  } catch {
    // Counting visits must never break the page.
  }
}

/** Daily visit counters, for the admin panel. */
export async function fetchVisitStats(): Promise<VisitStats> {
  const user = auth.currentUser;
  if (!user) throw new Error('Iniciá sesión para ver las visitas.');
  const response = await fetch('/api/visits', {
    headers: { Authorization: `Bearer ${await user.getIdToken()}` },
  });
  if (!response.ok) throw new Error('No se pudieron cargar las visitas.');
  return (await response.json()) as VisitStats;
}
