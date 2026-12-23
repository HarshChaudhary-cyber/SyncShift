import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isPortalAllowed,
  getPortalRedirect,
  safeReturnUrl,
  verifySession,
} from '../lib/session-policy.mjs';
import {
  getStudentCalendarRoute,
  resolveMobileDayIndex,
  shiftIsoDateDays,
  calculateMinutesBetween,
  matchesExactEmailDomain,
  validateAccessRequestForm,
  validateEmailChangeSubmission,
  resolveAsyncPanelState,
} from '../lib/frontend-helpers.mjs';

test('role-based route protection isolates student, faculty, admin, and standalone portals', () => {
  assert.equal(isPortalAllowed('student', 'student'), true);
  assert.equal(isPortalAllowed('student', 'university'), false);
  assert.equal(isPortalAllowed('student', 'admin'), false);
  assert.equal(isPortalAllowed('student', 'super_admin'), false);

  assert.equal(isPortalAllowed('professor', 'university'), true);
  assert.equal(isPortalAllowed('professor', 'professor'), true);
  assert.equal(isPortalAllowed('professor', 'admin'), false);

  assert.equal(isPortalAllowed('admin', 'university'), true);
  assert.equal(isPortalAllowed('admin', 'admin'), true);
  assert.equal(isPortalAllowed('admin', 'super_admin'), false);

  assert.equal(isPortalAllowed('super_admin', 'super_admin'), true);
  assert.equal(getPortalRedirect('student'), '/student/dashboard');
  assert.equal(getPortalRedirect('professor'), '/university/dashboard');
  assert.equal(getPortalRedirect('super_admin'), '/university/dashboard');
  assert.equal(getPortalRedirect(''), '/dashboard');
});

test('authentication return URL sanitizer prevents open redirects and auth loops', () => {
  assert.equal(safeReturnUrl('/student/calendar?week=2026-10-05'), '/student/calendar?week=2026-10-05');
  assert.equal(safeReturnUrl('//evil.example/phish', '/student/dashboard'), '/student/dashboard');
  assert.equal(safeReturnUrl('/%2f%2fevil.example', '/dashboard'), '/dashboard');
  assert.equal(safeReturnUrl('/login?next=/student/dashboard', '/dashboard'), '/dashboard');
  assert.equal(safeReturnUrl('/verify-email?token=abc', '/dashboard'), '/dashboard');
});

test('student calendar navigation resolves correct routes, week shifts, and mobile day selection', () => {
  assert.equal(getStudentCalendarRoute('student'), '/student/calendar');
  assert.equal(getStudentCalendarRoute('professor'), '/calendar');
  assert.equal(shiftIsoDateDays('2026-12-21', 7), '2026-12-28');
  assert.equal(shiftIsoDateDays('2026-12-21', -7), '2026-12-14');

  const workDays = [{ index: 1 }, { index: 2 }, { index: 3 }, { index: 4 }, { index: 5 }];
  assert.equal(resolveMobileDayIndex(workDays, 3), 3);
  assert.equal(resolveMobileDayIndex(workDays, 6), 1);
  assert.equal(resolveMobileDayIndex([], 0), 1);
});

test('timetable duration calculator handles standard and overnight shifts accurately', () => {
  assert.equal(calculateMinutesBetween('09:00', '10:30'), 90);
  assert.equal(calculateMinutesBetween('22:00', '02:00'), 240);
  assert.equal(calculateMinutesBetween('14:00', '14:00'), 0);
});

test('forms validate access requests, email changes, and exact institutional domains', () => {
  assert.deepEqual(validateAccessRequestForm({ institutionId: '', email: 'student@gmail.com' }), {
    ok: false,
    error: 'Please select your university or college.',
  });
  assert.deepEqual(validateAccessRequestForm({ institutionId: 4, email: 'not-an-email' }), {
    ok: false,
    error: 'Please enter a valid email address.',
  });
  assert.equal(
    validateAccessRequestForm({ institutionId: 4, email: '  Student@Gmail.COM ' }).normalizedEmail,
    'student@gmail.com'
  );

  assert.equal(
    validateEmailChangeSubmission({ proposedEmail: 'same@college.edu', currentEmail: 'SAME@college.edu' }).ok,
    false
  );
  assert.equal(
    validateEmailChangeSubmission({ proposedEmail: 'new.mail@gmail.com', currentEmail: 'old@college.edu' }).ok,
    true
  );

  assert.equal(matchesExactEmailDomain('student@college.edu', 'college.edu'), true);
  assert.equal(matchesExactEmailDomain('student@college.edu.evil.com', 'college.edu'), false);
  assert.equal(matchesExactEmailDomain('college.edu@gmail.com', 'college.edu'), false);
});

test('loading, error, empty, and retry authentication states behave deterministically', async () => {
  assert.equal(resolveAsyncPanelState({ loading: true, error: null, itemCount: 0 }), 'loading');
  assert.equal(resolveAsyncPanelState({ loading: false, error: 'Network error', itemCount: 0 }), 'error');
  assert.equal(resolveAsyncPanelState({ loading: false, error: null, itemCount: 0 }), 'empty');
  assert.equal(resolveAsyncPanelState({ loading: true, error: null, itemCount: 3 }), 'ready');

  const sessionErr = await verifySession(
    async () => {
      throw { status: 503 };
    },
    async () => []
  );
  assert.equal(sessionErr.status, 'error');
  assert.equal(sessionErr.verified, false);
});

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('university workspace CSS does not force flex-wrap onto flex-col or modal dialogs', () => {
  const workspaceCss = fs.readFileSync(
    path.join(APP_ROOT, 'components', 'unified', 'workspace.css'),
    'utf8'
  );
  assert.doesNotMatch(workspaceCss, /\.university-content\s+:where\(\.flex\)\s*\{/);
  assert.match(workspaceCss, /\.university-content\s+:where\(\.flex:not\(\.flex-col\):not\(\.flex-nowrap\):not\(\[role="dialog"\]\):not\(\[role="dialog"\] \*\)\)/);
});

test('university impact and publish modals keep vertical flex-col layout with non-shrinking header/footer', () => {
  for (const relPath of [
    ['components', 'university', 'TimetableImpactModal.tsx'],
    ['components', 'university', 'TimetablePublishModal.tsx'],
  ]) {
    const src = fs.readFileSync(path.join(APP_ROOT, ...relPath), 'utf8');
    assert.match(src, /role="dialog"/);
    assert.match(src, /aria-modal="true"/);
    assert.match(src, /flex flex-col flex-nowrap/);
    assert.match(src, /flex-1 min-h-0/);
    assert.match(src, /shrink-0/);
  }
});
