// Workflow rules for a mutation entry (फेरफार नोंद) under Section 150, MLRC 1966.
// Pure functions only, so they can be unit-tested without a database.

export const RTS_DAYS = 30;    // Right to Public Services Act limit for a mutation
export const NOTICE_DAYS = 15; // Objection window after the Namuna 9 notice

// Which role may act at each stage, and which actions are open there.
export const FLOW = {
  scrutiny:      { step: 1, role: 'talathi', actions: ['issue_notice', 'return_applicant', 'reject'] },
  returned:      { step: 1, role: 'talathi', actions: ['resubmitted'] },
  notice:        { step: 2, role: 'talathi', actions: ['forward', 'back_to_scrutiny'] },
  certification: { step: 3, role: 'mandal',  actions: ['certify', 'reject', 'return_talathi'] },
  certified:     { step: 4, role: null, actions: [] },
  rejected:      { step: 4, role: null, actions: [] },
};

export const ACTIONS = {
  issue_notice:     { to: 'notice' },
  return_applicant: { to: 'returned', needsNote: true },
  reject:           { to: 'rejected', needsNote: true },
  resubmitted:      { to: 'scrutiny' },
  forward:          { to: 'certification' },
  back_to_scrutiny: { to: 'scrutiny', needsNote: true },
  certify:          { to: 'certified' },
  return_talathi:   { to: 'scrutiny', needsNote: true },
};

export const TERMINAL = new Set(['certified', 'rejected']);

const DAY = 86400000;
export const toDay = (d) => new Date(String(d).slice(0, 10) + 'T00:00:00Z');
export const isoDay = (d = new Date()) => new Date(d).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((toDay(to) - toDay(from)) / DAY);

export function allowedActions(app, user) {
  const f = FLOW[app.stage];
  if (!f || !user || f.role !== user.role) return [];
  return f.actions;
}

export function validateTransition(app, action, user, note = '', today = isoDay()) {
  const def = ACTIONS[action];
  if (!def) return 'unknown_action';
  if (!allowedActions(app, user).includes(action)) return 'not_allowed';
  if (def.needsNote && !String(note).trim()) return 'note_required';
  if (action === 'forward') {
    const s = computeStatus(app, today);
    if (!s.noticeComplete) return 'notice_period_running';
  }
  return null;
}

// Fields to update in the database when an action is taken.
export function transitionPatch(app, action, today = isoDay()) {
  const to = ACTIONS[action].to;
  const patch = { stage: to };
  if (action === 'issue_notice') patch.notice_date = today;
  if (action === 'return_talathi') { patch.returned_by_officer = 1; patch.notice_date = null; }
  if (action === 'back_to_scrutiny') patch.notice_date = null;
  if (action === 'issue_notice' || action === 'resubmitted') patch.returned_by_officer = app.returned_by_officer ? 1 : 0;
  if (TERMINAL.has(to)) patch.decided_on = today;
  return patch;
}

// Everything the overview needs: time left, flags and a priority score.
export function computeStatus(app, today = isoDay()) {
  const end = app.decided_on || today;
  const elapsed = daysBetween(app.received_on, end);
  const daysLeft = RTS_DAYS - elapsed;
  const noticeElapsed = app.notice_date ? daysBetween(app.notice_date, today) : null;
  const noticeComplete = app.stage === 'notice' && noticeElapsed !== null && noticeElapsed >= NOTICE_DAYS;
  const objections = Array.isArray(app.objections) ? app.objections.length : 0;
  const terminal = TERMINAL.has(app.stage);

  const flags = [];
  if (!terminal) {
    if (daysLeft < 0) flags.push('overdue');
    else if (daysLeft <= 5) flags.push('due_soon');
    if (noticeComplete) flags.push('notice_complete');
    if (app.stage === 'notice' && !noticeComplete) flags.push('notice_running');
    if (objections) flags.push('objection');
    if (app.returned_by_officer && app.stage === 'scrutiny') flags.push('returned_by_officer');
    if (app.stage === 'returned') flags.push('waiting_applicant');
  }

  let priority = -1;
  if (!terminal) {
    priority = Math.max(0, RTS_DAYS - daysLeft) * 3;
    if (daysLeft < 0) priority += 1000 + -daysLeft * 10;
    if (noticeComplete) priority += 40;
    if (flags.includes('returned_by_officer')) priority += 30;
    if (objections) priority += 15;
    if (flags.includes('notice_running')) priority -= 60; // nothing to do until the window closes
    if (app.stage === 'returned') priority -= 40;        // waiting on the applicant
  }

  return {
    elapsed, daysLeft, noticeElapsed,
    noticeDaysLeft: noticeElapsed === null ? null : Math.max(0, NOTICE_DAYS - noticeElapsed),
    noticeComplete, flags, priority, terminal,
    step: FLOW[app.stage]?.step ?? 0,
    awaitingRole: FLOW[app.stage]?.role ?? null,
  };
}

// Impact metrics computed from decided applications and the action history.
export function computeMetrics(apps, history) {
  const decided = apps.filter((a) => TERMINAL.has(a.stage) && a.decided_on);
  const durations = decided.map((a) => daysBetween(a.received_on, a.decided_on)).sort((x, y) => x - y);
  const median = durations.length ? durations[Math.floor(durations.length / 2)] : null;
  const withinRts = durations.length ? Math.round((100 * durations.filter((d) => d <= RTS_DAYS).length) / durations.length) : null;

  const decisions = history.filter((h) => h.kind === 'action' && h.ai);
  const withSuggestion = decisions.filter((h) => { try { return JSON.parse(h.ai).suggestion; } catch { return false; } });
  const agreed = withSuggestion.filter((h) => JSON.parse(h.ai).suggestion === h.action).length;

  const returns = history.filter((h) => h.kind === 'action' && ['return_applicant', 'return_talathi', 'back_to_scrutiny'].includes(h.action)).length;
  const open = apps.filter((a) => !TERMINAL.has(a.stage));
  const overdue = open.filter((a) => computeStatus(a).daysLeft < 0).length;

  return {
    decided: decided.length,
    medianDays: median,
    withinRtsPct: withinRts,
    open: open.length,
    overdue,
    aiDecisions: withSuggestion.length,
    aiAgreementPct: withSuggestion.length ? Math.round((100 * agreed) / withSuggestion.length) : null,
    returnsPerApp: apps.length ? +(returns / apps.length).toFixed(2) : 0,
  };
}
