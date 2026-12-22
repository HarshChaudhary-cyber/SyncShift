export function getStudentCalendarRoute(role?: string | null): string;
export function resolveMobileDayIndex(activeDays: Array<{ index: number }>, mobileDayIdx: number): number;
export function shiftIsoDateDays(isoDate: string, deltaDays: number): string;
export function calculateMinutesBetween(startTime: string, endTime: string, isOvernight?: boolean): number;
export function normalizeEmailInput(email?: string | null): string;
export function isValidEmailAddress(email?: string | null): boolean;
export function matchesExactEmailDomain(email?: string | null, officialDomain?: string | null): boolean;
export function validateAccessRequestForm(input: { institutionId?: number | string | null; email?: string | null }): {
  ok: boolean;
  error: string | null;
  normalizedEmail?: string;
};
export function validateEmailChangeSubmission(input: { proposedEmail?: string | null; currentEmail?: string | null }): {
  ok: boolean;
  error: string | null;
  normalizedEmail?: string;
};
export function resolveAsyncPanelState(input: { loading: boolean; error?: string | null; itemCount: number }): 'loading' | 'error' | 'empty' | 'ready';
