import { isPortalAllowed } from './session-policy.mjs';

export function getStudentCalendarRoute(role) {
  if (isPortalAllowed(role, 'university')) return '/calendar';
  if ((role || '').toLowerCase().trim() === 'student') return '/student/calendar';
  return '/calendar';
}

export function resolveMobileDayIndex(activeDays, mobileDayIdx) {
  if (!Array.isArray(activeDays) || activeDays.length === 0) return 1;
  return activeDays.some((d) => d.index === mobileDayIdx)
    ? mobileDayIdx
    : activeDays[0].index;
}

export function shiftIsoDateDays(isoDate, deltaDays) {
  const parts = String(isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return String(isoDate || '');
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function calculateMinutesBetween(startTime, endTime, isOvernight = false) {
  const toMin = (value) => {
    const [h = '0', m = '0'] = String(value || '').split(':');
    return (parseInt(h, 10) || 0) * 60 + (parseInt(m, 10) || 0);
  };
  const start = toMin(startTime);
  const end = toMin(endTime);
  if (isOvernight || end < start) return 24 * 60 - start + end;
  return Math.max(0, end - start);
}

export function normalizeEmailInput(email) {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmailAddress(email) {
  const normalized = normalizeEmailInput(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

export function matchesExactEmailDomain(email, officialDomain) {
  const normalizedEmail = normalizeEmailInput(email);
  const cleanDomain = String(officialDomain || '').trim().toLowerCase().replace(/^@+/, '');
  if (!cleanDomain || !normalizedEmail.includes('@')) return false;
  const domainPart = normalizedEmail.split('@').pop();
  return domainPart === cleanDomain;
}

export function validateAccessRequestForm({ institutionId, email }) {
  if (!institutionId) return { ok: false, error: 'Please select your university or college.' };
  const cleanEmail = normalizeEmailInput(email);
  if (!isValidEmailAddress(cleanEmail)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  return { ok: true, error: null, normalizedEmail: cleanEmail };
}

export function validateEmailChangeSubmission({ proposedEmail, currentEmail }) {
  const clean = normalizeEmailInput(proposedEmail);
  if (!isValidEmailAddress(clean)) {
    return { ok: false, error: 'Enter a valid proposed email address' };
  }
  if (clean === normalizeEmailInput(currentEmail)) {
    return { ok: false, error: 'Proposed email must differ from your current email address' };
  }
  return { ok: true, error: null, normalizedEmail: clean };
}

export function resolveAsyncPanelState({ loading, error, itemCount }) {
  if (loading && itemCount === 0) return 'loading';
  if (error) return 'error';
  if (!loading && itemCount === 0) return 'empty';
  return 'ready';
}
