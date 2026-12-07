import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTransition, transitionPatch, computeStatus, computeMetrics } from '../server/workflow.js';

const talathi = { role: 'talathi' }, mandal = { role: 'mandal' };
const base = { received_on: '2026-11-01', stage: 'scrutiny', objections: [], returned_by_officer: 0 };

test('only the right role can act at each stage', () => {
  assert.equal(validateTransition(base, 'issue_notice', talathi, '', '2026-11-05'), null);
  assert.equal(validateTransition(base, 'issue_notice', mandal, '', '2026-11-05'), 'not_allowed');
  assert.equal(validateTransition({ ...base, stage: 'certification' }, 'certify', talathi), 'not_allowed');
  assert.equal(validateTransition({ ...base, stage: 'certification' }, 'certify', mandal), null);
});

test('reject and return need a reason', () => {
  assert.equal(validateTransition(base, 'reject', talathi, ''), 'note_required');
  assert.equal(validateTransition(base, 'reject', talathi, 'not a holder'), null);
});

test('cannot forward before the 15-day objection window closes', () => {
  const a = { ...base, stage: 'notice', notice_date: '2026-11-05' };
  assert.equal(validateTransition(a, 'forward', talathi, '', '2026-11-19'), 'notice_period_running');
  assert.equal(validateTransition(a, 'forward', talathi, '', '2026-11-20'), null);
});

test('transitions set dates and flags', () => {
  assert.deepEqual(transitionPatch(base, 'issue_notice', '2026-11-05'), { stage: 'notice', notice_date: '2026-11-05', returned_by_officer: 0 });
  const back = transitionPatch({ ...base, stage: 'certification' }, 'return_talathi', '2026-11-25');
  assert.equal(back.stage, 'scrutiny'); assert.equal(back.returned_by_officer, 1); assert.equal(back.notice_date, null);
  assert.equal(transitionPatch({ ...base, stage: 'certification' }, 'certify', '2026-11-25').decided_on, '2026-11-25');
});

test('overdue cases rank above everything else', () => {
  const overdue = computeStatus({ ...base, received_on: '2026-10-01' }, '2026-11-05');
  const ready = computeStatus({ ...base, stage: 'notice', notice_date: '2026-10-15', received_on: '2026-10-14' }, '2026-11-05');
  const fresh = computeStatus(base, '2026-11-02');
  assert.ok(overdue.flags.includes('overdue'));
  assert.ok(ready.flags.includes('notice_complete'));
  assert.ok(overdue.priority > ready.priority && ready.priority > fresh.priority);
});

test('metrics: median days, within-RTS share and AI agreement', () => {
  const apps = [
    { ...base, stage: 'certified', received_on: '2026-10-01', decided_on: '2026-10-20' },
    { ...base, stage: 'rejected', received_on: '2026-10-01', decided_on: '2026-11-10' },
  ];
  const history = [
    { kind: 'action', action: 'certify', ai: JSON.stringify({ suggestion: 'certify' }) },
    { kind: 'action', action: 'reject', ai: JSON.stringify({ suggestion: 'issue_notice' }) },
  ];
  const m = computeMetrics(apps, history);
  assert.equal(m.withinRtsPct, 50);
  assert.equal(m.aiAgreementPct, 50);
});
