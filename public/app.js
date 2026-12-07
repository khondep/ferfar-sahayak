import { STR } from './i18n.js';

const S = { user: null, meta: null, aiProvider: 'rules', lang: localStorage.getItem('lang') || 'mr', filter: 'mine', list: [], detail: null };
const t = (k, ...a) => { const v = STR[S.lang][k] ?? STR.mr[k] ?? k; return typeof v === 'function' ? v(...a) : v; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, el = document) => el.querySelector(sel);
const root = $('#app');
const locale = () => (S.lang === 'mr' ? 'mr-IN' : 'en-IN');
const fmtDate = (d) => (d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtTime = (d) => new Date(d).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const typeName = (k) => S.meta?.types[k]?.[S.lang] || k;
const docName = (k) => S.meta?.docs[k]?.[S.lang] || k;
const roleName = (r) => t(`role_${r}`);

// ---------- API ----------
async function api(path, opts = {}) {
  const sep = path.includes('?') ? '&' : '?';
  let res;
  try {
    res = await fetch(`/api${path}${sep}lang=${S.lang}`, { headers: { 'content-type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  } catch { toast(t('offline'), 'err'); throw new Error('offline'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') { S.user = null; render(); throw new Error('login'); }
  if (!res.ok) { const e = new Error(data.error || 'error'); e.code = data.error; throw e; }
  return data;
}

function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`; el.textContent = msg; el.setAttribute('role', 'status');
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}
const errMsg = (e) => (STR[S.lang][`err_${e.code}`] ? t(`err_${e.code}`) : t('errGeneric'));

// ---------- shell ----------
function topbar() {
  return `<header class="topbar">
    <div class="brand"><span class="logo" aria-hidden="true">फे</span><div><b>${t('appName')}</b><small>${esc(S.user.name)} · ${roleName(S.user.role)}</small></div></div>
    <div class="top-actions">
      <button class="ghost" data-act="lang">${t('lang')}</button>
      <button class="ghost" data-act="logout">${t('logout')}</button>
    </div></header>`;
}

async function boot() {
  try {
    const me = await api('/me');
    S.user = me.user; S.meta = me.meta; S.aiProvider = me.ai;
  } catch { S.user = null; }
  render();
}

window.addEventListener('hashchange', () => render());
document.documentElement.lang = S.lang;

function render() {
  document.documentElement.lang = S.lang === 'mr' ? 'mr' : 'en';
  document.title = t('appName');
  if (!S.user) return renderLogin();
  const h = location.hash.replace(/^#/, '') || '/';
  const m = h.match(/^\/a\/(\d+)/);
  if (m) return renderDetail(Number(m[1]));
  if (h === '/new' && S.user.role === 'talathi') return renderNew();
  return renderDashboard();
}

// ---------- login ----------
function renderLogin() {
  root.innerHTML = `<main class="login">
    <div class="login-card">
      <div class="login-head"><span class="logo big" aria-hidden="true">फे</span><h1>${t('appName')}</h1><p>${t('tagline')}</p></div>
      <form id="loginForm" autocomplete="on">
        <label>${t('username')}<input name="username" autocapitalize="none" required></label>
        <label>${t('password')}<input name="password" type="password" required></label>
        <p class="form-err" id="loginErr" hidden></p>
        <button class="primary big" type="submit">${t('login')}</button>
      </form>
      <div class="demo"><p>${t('demoUsers')}</p>
        <button class="chip" data-demo="talathi|talathi@123">${t('role_talathi')} · talathi / talathi@123</button>
        <button class="chip" data-demo="mandal|mandal@123">${t('role_mandal')} · mandal / mandal@123</button>
      </div>
      <button class="ghost small" data-act="lang">${t('lang')}</button>
    </div></main>`;
  $('#loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api('/login', { method: 'POST', body: { username: f.get('username'), password: f.get('password') } });
      location.hash = '#/'; await boot();
    } catch (err) { if (err.message !== 'offline') { const p = $('#loginErr'); p.textContent = t('badLogin'); p.hidden = false; } }
  };
}

// ---------- dashboard ----------
const STAGES = ['scrutiny', 'returned', 'notice', 'certification', 'certified', 'rejected'];
const FLAG_TONE = { overdue: 'red', due_soon: 'amber', notice_complete: 'green', objection: 'purple', returned_by_officer: 'amber', notice_running: 'grey', waiting_applicant: 'grey' };

function daysPill(st) {
  if (st.terminal) return '';
  const tone = st.daysLeft < 0 ? 'red' : st.daysLeft <= 5 ? 'amber' : 'plain';
  return `<span class="pill ${tone}">${t('daysLeft', st.daysLeft)}</span>`;
}

function card(i) {
  const st = i.status;
  const pct = Math.min(100, Math.max(0, (st.elapsed / 30) * 100));
  const probs = t('problems', i.problems.high, i.problems.medium);
  return `<a class="card ${st.terminal ? 'done' : ''}" href="#/a/${i.id}">
    <div class="card-top"><span class="entry">${esc(i.entry_no)}</span><span class="type">${typeName(i.type)}</span>${daysPill(st)}</div>
    <div class="card-main">${t('village')} ${esc(i.village)} · ${t('survey')} ${esc(i.survey_no)}</div>
    <div class="card-sub">${esc(i.applicant)} · <b>${t(`stage_${i.stage}`)}</b></div>
    ${st.flags.length || probs ? `<div class="flags">${st.flags.map((f) => `<span class="tag ${FLAG_TONE[f] || ''}">${t(`flag_${f}`)}</span>`).join('')}${probs && !st.terminal && ['scrutiny', 'returned'].includes(i.stage) ? `<span class="tag outline">${probs}</span>` : ''}</div>` : ''}
    ${st.terminal ? '' : `<div class="bar" aria-hidden="true"><span class="${st.daysLeft < 0 ? 'red' : st.daysLeft <= 5 ? 'amber' : ''}" style="width:${pct}%"></span></div>`}
  </a>`;
}

async function renderDashboard() {
  root.innerHTML = `${topbar()}<main class="wrap"><div class="loading">…</div></main>`;
  const [{ items }, metrics] = await Promise.all([api('/applications'), api('/metrics')]);
  S.list = items;
  const mine = items.filter((i) => i.status.awaitingRole === S.user.role);
  const counts = Object.fromEntries(STAGES.map((s) => [s, items.filter((i) => i.stage === s).length]));
  const shown = S.filter === 'mine' ? mine : S.filter === 'all' ? items : S.filter === 'overdue' ? items.filter((i) => i.status.flags.includes('overdue')) : items.filter((i) => i.stage === S.filter);

  const tabs = [['mine', t('myTurn'), mine.length], ['all', t('all'), items.length], ...STAGES.map((s) => [s, t(`stage_${s}`), counts[s]])];
  const pct = (v) => (v == null ? '—' : `${v}%`);
  root.innerHTML = `${topbar()}<main class="wrap">
    <section class="summary">
      ${['scrutiny', 'notice', 'certification'].map((s, n) => `<button class="sum ${S.filter === s ? 'on' : ''}" data-filter="${s}"><span>${t(`step${n + 1}`)}</span><b>${counts[s]}</b></button>`).join('')}
      <button class="sum red ${S.filter === 'overdue' ? 'on' : ''}" data-filter="overdue"><span>${t('overdueOpen')}</span><b>${metrics.overdue}</b></button>
    </section>
    <div class="list-head">
      <div><h2>${S.filter === 'mine' ? t('attention') : S.filter === 'overdue' ? t('overdueOpen') : tabs.find((x) => x[0] === S.filter)?.[1] || ''}</h2><p class="muted">${t('attentionSub')}</p></div>
      ${S.user.role === 'talathi' ? `<a class="primary" href="#/new">${t('newEntry')}</a>` : ''}
    </div>
    <nav class="tabs" aria-label="filter">${tabs.map(([k, l, c]) => `<button class="tab ${S.filter === k ? 'on' : ''}" data-filter="${k}">${l} <span>${c}</span></button>`).join('')}</nav>
    <section class="cards">${shown.length ? shown.map(card).join('') : `<p class="empty">${t('empty')}</p>`}</section>
    <details class="stats"><summary>${t('stats')}</summary>
      <div class="stat-grid">
        <div><b>${metrics.medianDays ?? '—'}</b><span>${t('medianDays')}</span></div>
        <div><b>${pct(metrics.withinRtsPct)}</b><span>${t('withinRts')}</span></div>
        <div><b>${pct(metrics.aiAgreementPct)}</b><span>${t('aiAgree')} (${metrics.aiDecisions})</span></div>
        <div><b>${metrics.returnsPerApp}</b><span>${t('returns')}</span></div>
      </div>
    </details>
    <p class="foot"><button class="link" data-act="reset">${t('reset')}</button> · AI: ${S.aiProvider === 'rules' ? t('sourceRules') : esc(S.aiProvider)}</p>
  </main>`;
}

// ---------- detail ----------
const STEP_STAGES = [['step1', ['scrutiny', 'returned']], ['step2', ['notice']], ['step3', ['certification']], ['step4', ['certified', 'rejected']]];

function stepper(stage) {
  const cur = STEP_STAGES.findIndex(([, s]) => s.includes(stage));
  return `<ol class="stepper">${STEP_STAGES.map(([k], n) => {
    const cls = n < cur ? 'done' : n === cur ? 'now' : '';
    const label = n === 3 && cur === 3 ? t(`stage_${stage}`) : t(k);
    return `<li class="${cls} ${n === 3 && stage === 'rejected' ? 'rej' : ''}"><span>${n < cur ? '✓' : n + 1}</span>${label}</li>`;
  }).join('')}</ol>`;
}

function recordBlock(a) {
  const r = a.record_712, x = a.txn;
  const holders = r.holders.map((h) => `<li>${esc(h.name)} <span class="muted">${h.area} ${S.lang === 'mr' ? 'हे.' : 'ha'}</span></li>`).join('');
  let txn = '';
  if (a.type === 'inheritance') txn = `<dt>${t('deceased')}</dt><dd>${esc(x.deceased)}</dd><dt>${t('heirs')}</dt><dd><ul>${(x.heirs || []).map((h) => `<li>${esc(h.name)} <span class="muted">${esc(h.relation)}</span></li>`).join('')}</ul></dd>`;
  else if (a.type === 'loan_release') txn = `<dt>${t('bank')}</dt><dd>${esc(x.bank)}</dd><dt>${t('noc')}</dt><dd>${esc(x.noc_no)}</dd>`;
  else txn = `<dt>${t('from')}</dt><dd>${esc((x.from || []).join(', '))}</dd><dt>${t('to')}</dt><dd>${esc((x.to || []).join(', '))}</dd>
    <dt>${t('area')}</dt><dd>${esc(x.area)}</dd><dt>${t('survey')}</dt><dd>${esc(x.survey_no)}</dd><dt>${t('docNo')}</dt><dd>${esc(x.doc_no || '—')} ${x.doc_date ? `<span class="muted">${fmtDate(x.doc_date)}</span>` : ''}</dd>`;
  return `<div class="compare">
    <div><h4>${t('record')}</h4><dl><dt>${t('survey')}</dt><dd>${esc(a.survey_no)}</dd><dt>${t('holders')}</dt><dd><ul>${holders}</ul></dd>
      <dt>${t('encumbrance')}</dt><dd>${esc(r.encumbrance || t('none'))}</dd></dl></div>
    <div><h4>${t('txn')}</h4><dl>${txn}</dl></div></div>`;
}

function checksBlock(checks) {
  return `<ul class="checks">${checks.map((c) => `<li class="${c.ok ? 'ok' : c.severity}"><span aria-hidden="true">${c.ok ? '✓' : c.severity === 'high' ? '✕' : '!'}</span>${esc(S.lang === 'en' ? c.en : c.mr)}</li>`).join('')}</ul>`;
}

function docsBlock(a, editable) {
  const req = S.meta.requiredDocs[a.type] || [];
  return `<ul class="docs">${req.map((k) => {
    const got = !!a.documents[k];
    return editable
      ? `<li><label class="check"><input type="checkbox" data-doc="${k}" ${got ? 'checked' : ''}><span>${docName(k)}</span></label></li>`
      : `<li class="${got ? 'ok' : 'miss'}"><span aria-hidden="true">${got ? '✓' : '✕'}</span>${docName(k)}</li>`;
  }).join('')}</ul>`;
}

function aiTasksFor(d) {
  const s = d.app.stage, objs = d.app.objections.length;
  if (s === 'scrutiny' || s === 'returned') return ['scrutiny'];
  if (s === 'notice') return objs ? ['objections', 'notice'] : ['notice'];
  if (s === 'certification') return objs ? ['certification', 'objections'] : ['certification'];
  return [];
}

function aiResult(task, r) {
  const src = r.source === 'rules' ? t('sourceRules') : esc(r.source);
  const sugg = r.suggestion ? `<div class="suggest"><span>${t('aiSuggests')}:</span> <b>${t(`act_${r.suggestion}`)}</b>${r.reason ? `<p>${esc(r.reason)}</p>` : ''}</div>` : '';
  const list = (arr, title) => (arr?.length ? `<h5>${title}</h5><ul class="bullets">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  let body = '';
  if (task === 'scrutiny') body = `<p>${esc(r.summary)}</p>${sugg}${list(r.issues, t('issues'))}`;
  if (task === 'notice') body = `<h5>${t('sms')}</h5><textarea class="draft" rows="4" data-copysrc>${esc(r.sms)}</textarea><button class="ghost small" data-copy>${t('copy')}</button>`;
  if (task === 'objections') body = `<p>${esc(r.summary)}</p><p><span class="tag ${r.substantive ? 'purple' : 'grey'}">${r.substantive ? t('substantive') : t('clerical')}</span></p>${list(r.points, t('objections'))}${r.next_step ? `<h5>${t('nextStep')}</h5><p>${esc(r.next_step)}</p>` : ''}`;
  if (task === 'certification') body = `<p>${esc(r.brief)}</p>${r.suggestion ? sugg : `<p class="note-box">${t('noSuggestion')}</p>`}${list(r.reasons, t('reasons'))}
    <h5>${t('orderDraft')}</h5><textarea class="draft" rows="9" data-copysrc>${esc(r.order)}</textarea><button class="ghost small" data-copy>${t('copy')}</button>`;
  return `${body}<p class="src">${t('source')}: ${src}${r.at ? ` · ${fmtTime(r.at)}` : ''}</p>`;
}

function aiBlock(d) {
  const tasks = aiTasksFor(d);
  if (!tasks.length) return '';
  return `<section class="panel ai-panel"><h3><span class="ai-dot" aria-hidden="true">✦</span>${t('ai')}</h3><p class="muted">${t('aiOnlyAdvice')}</p>
    ${tasks.map((task) => {
      const r = d.ai[task];
      return `<div class="ai-task" id="ai-${task}"><div class="ai-task-head"><h4>${t(`ai_${task}`)}</h4>
        <button class="${r ? 'ghost small' : 'secondary'}" data-ai="${task}">${r ? t('aiRerun') : t('aiRun')}</button></div>
        <div class="ai-body">${r ? aiResult(task, r) : ''}</div></div>`;
    }).join('')}</section>`;
}

function noticeBlock(d) {
  if (!d.notice) return '';
  const st = d.status;
  return `<section class="panel"><h3>${t('notice')} <span class="muted small">${fmtDate(d.app.notice_date)}</span></h3>
    ${d.app.stage === 'notice' ? `<p class="tag ${st.noticeComplete ? 'green' : 'grey'}">${st.noticeComplete ? t('flag_notice_complete') : t('noticeLeft', st.noticeDaysLeft)}</p>` : ''}
    <details><summary>${t('notice')}</summary><pre class="notice-text" id="noticeText">${esc(d.notice.text)}</pre>
    <button class="ghost small" data-print>${t('print')}</button></details></section>`;
}

function objectionsBlock(d) {
  const a = d.app;
  if (!['notice', 'certification', 'certified', 'rejected'].includes(a.stage) && !a.objections.length) return '';
  const canAdd = a.stage === 'notice' && S.user.role === 'talathi';
  return `<section class="panel"><h3>${t('objections')} <span class="count">${a.objections.length}</span></h3>
    ${a.objections.length ? `<ul class="objs">${a.objections.map((o) => `<li><b>${esc(o.by)}</b> <span class="muted">${fmtDate(o.date)}</span><p>${esc(o.text)}</p></li>`).join('')}</ul>` : `<p class="muted">${t('noObjections')}</p>`}
    ${canAdd ? `<details><summary>${t('addObjection')}</summary><form id="objForm" class="stack">
      <label>${t('objBy')}<input name="by" required maxlength="120"></label>
      <label>${t('objText')}<textarea name="text" rows="3" required maxlength="1000"></textarea></label>
      <button class="secondary" type="submit">${t('save')}</button></form></details>` : ''}
  </section>`;
}

function historyBlock(h) {
  const label = (e) => e.kind === 'create' ? t('created') : e.kind === 'ai' ? `${t('aiRan')} — ${t(`ai_${e.action}`)}` : e.kind === 'objection' ? t('objectionRecorded') : e.kind === 'document' ? t('docUpdated') : t(`past_${e.action}`);
  return `<ol class="timeline">${[...h].reverse().map((e) => {
    const aiTag = e.kind === 'action' && e.ai?.suggestion ? `<span class="tag ${e.ai.suggestion === e.action ? 'green' : 'amber'}">${e.ai.suggestion === e.action ? t('agree') : `${t('override')}: ${t(`act_${e.ai.suggestion}`)}`}</span>` : '';
    const aiNote = e.kind === 'ai' && e.ai?.suggestion ? `<p class="muted">${t('aiSuggests')}: ${t(`act_${e.ai.suggestion}`)}</p>` : '';
    return `<li class="k-${e.kind}"><div class="when">${fmtTime(e.at)}</div><div class="what"><b>${label(e)}</b> ${aiTag}
      <div class="who">${esc(e.actor)}</div>${e.note && e.kind !== 'ai' ? `<p>${esc(e.note)}</p>` : ''}${aiNote}</div></li>`;
  }).join('')}</ol>`;
}

const ACTION_TONE = { issue_notice: 'go', forward: 'go', certify: 'go', resubmitted: 'go', reject: 'stop', return_applicant: 'warn', back_to_scrutiny: 'warn', return_talathi: 'warn' };

function actionBar(d) {
  const st = d.status;
  if (st.terminal) return `<div class="actionbar closed">${t('closed')} · ${t(`stage_${d.app.stage}`)} ${fmtDate(d.app.decided_on)}</div>`;
  if (!d.actions.length) return `<div class="actionbar closed">${t('waitingFor', roleName(st.awaitingRole))}</div>`;
  const sugg = d.ai[d.app.stage === 'certification' ? 'certification' : 'scrutiny']?.suggestion;
  return `<div class="actionbar"><span class="ab-label">${t('actionsFor')}</span><div class="ab-buttons">${d.actions.map((a) => {
    const blocked = a === 'forward' && !st.noticeComplete;
    return `<button class="act ${ACTION_TONE[a]}" data-action="${a}" ${blocked ? 'disabled title="' + esc(t('err_notice_period_running')) + '"' : ''}>${t(`act_${a}`)}${sugg === a ? ' <small>✦ AI</small>' : ''}</button>`;
  }).join('')}</div></div>`;
}

async function renderDetail(id, data) {
  if (!data) root.innerHTML = `${topbar()}<main class="wrap"><div class="loading">…</div></main>`;
  const d = data || (await api(`/applications/${id}`));
  S.detail = d;
  const a = d.app, st = d.status;
  const editableDocs = S.user.role === 'talathi' && ['scrutiny', 'returned'].includes(a.stage);
  const scroll = window.scrollY;
  root.innerHTML = `${topbar()}<main class="wrap detail">
    <div class="detail-head">
      <a href="#/" class="back">${t('back')}</a>
      <div class="title"><h2>${esc(a.entry_no)} <span class="type">${typeName(a.type)}</span></h2>
        <p>${t('village')} ${esc(a.village)} · ${t('survey')} ${esc(a.survey_no)} · ${esc(a.applicant)} ${a.phone ? `· <a href="tel:${esc(a.phone)}">${esc(a.phone)}</a>` : ''}</p>
        <p class="muted">${t('received')} ${fmtDate(a.received_on)} ${daysPill(st)} ${st.flags.map((f) => `<span class="tag ${FLAG_TONE[f] || ''}">${t(`flag_${f}`)}</span>`).join('')}</p></div>
    </div>
    ${stepper(a.stage)}
    <div class="cols">
      <div class="col-main">
        ${aiBlock(d)}
        <section class="panel"><h3>${t('checks')}</h3><p class="muted small">${t('checksSub')}</p>${checksBlock(d.checks)}</section>
        ${noticeBlock(d)}
        ${objectionsBlock(d)}
      </div>
      <div class="col-side">
        <section class="panel"><h3>${t('details')}</h3>${recordBlock(a)}</section>
        <section class="panel"><h3>${t('documents')}</h3>${docsBlock(a, editableDocs)}</section>
        <section class="panel"><h3>${t('history')}</h3>${historyBlock(d.history)}</section>
      </div>
    </div>
  </main>${actionBar(d)}`;
  if (data) window.scrollTo(0, scroll);

  const form = $('#objForm');
  if (form) form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    try { renderDetail(id, await api(`/applications/${id}/objections`, { method: 'POST', body: { by: f.get('by'), text: f.get('text') } })); }
    catch (err) { toast(errMsg(err), 'err'); }
  };
}

// ---------- decision modal ----------
function openDecision(action) {
  const def = S.meta.actions[action];
  const quick = STR[S.lang].quickReasons[action] || [];
  const dlg = document.createElement('dialog');
  dlg.className = 'modal';
  dlg.innerHTML = `<form method="dialog" class="stack">
    <h3>${t('confirmTitle')}</h3>
    <p class="act-name ${ACTION_TONE[action]}">${t(`act_${action}`)} — ${esc(S.detail.app.entry_no)}</p>
    ${quick.length ? `<div class="chips">${quick.map((q) => `<button type="button" class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : ''}
    <label>${def.needsNote ? t('noteRequired') : t('noteOptional')}<textarea name="note" rows="3" maxlength="1000" ${def.needsNote ? 'required' : ''}></textarea></label>
    <div class="row"><button type="button" class="ghost" data-x>${t('cancel')}</button><button type="submit" class="act ${ACTION_TONE[action]}">${t('confirm')}</button></div>
  </form>`;
  document.body.appendChild(dlg);
  dlg.showModal();
  const ta = $('textarea', dlg);
  dlg.addEventListener('click', (e) => {
    const q = e.target.closest('[data-q]');
    if (q) { ta.value = ta.value ? `${ta.value}; ${q.dataset.q}` : q.dataset.q; ta.focus(); }
    if (e.target.closest('[data-x]')) dlg.close();
  });
  dlg.addEventListener('close', () => dlg.remove());
  $('form', dlg).onsubmit = async (e) => {
    e.preventDefault();
    try {
      const d = await api(`/applications/${S.detail.app.id}/actions`, { method: 'POST', body: { action, note: ta.value } });
      dlg.close(); toast(`${t(`past_${action}`)} ✓`, 'ok');
      renderDetail(d.app.id, d);
    } catch (err) { toast(errMsg(err), 'err'); }
  };
}

// ---------- new entry ----------
function renderNew() {
  const types = Object.keys(S.meta.types);
  root.innerHTML = `${topbar()}<main class="wrap narrow"><a href="#/" class="back">${t('back')}</a><h2>${t('newTitle')}</h2>
  <form id="newForm" class="stack panel">
    <label>${t('type')}<select name="type">${types.map((k) => `<option value="${k}">${typeName(k)}</option>`).join('')}</select></label>
    <div class="row2"><label>${t('village')}<input name="village" required></label><label>${t('survey')}<input name="survey_no" required></label></div>
    <div class="row2"><label>${t('applicant')}<input name="applicant" required></label><label>${t('phone')}<input name="phone" inputmode="tel" maxlength="10"></label></div>
    <label>${t('holdersHelp')}<textarea name="holders" rows="2" required placeholder="रामचंद्र गणपत पाटील, 0.80"></textarea></label>
    <label>${t('encumbrance')}<input name="encumbrance"></label>
    <div data-for="sale gift"><label>${t('fromHelp')}<textarea name="from" rows="2"></textarea></label><label>${t('toHelp')}<textarea name="to" rows="2"></textarea></label>
      <div class="row2"><label>${t('areaTransfer')}<input name="area" inputmode="decimal"></label><label>${t('docNo')}<input name="doc_no"></label></div></div>
    <div data-for="inheritance"><label>${t('deceased')}<input name="deceased"></label><label>${t('heirsHelp')}<textarea name="heirs" rows="3" placeholder="संतोष काशिनाथ घरत - मुलगा"></textarea></label></div>
    <div data-for="loan_release"><div class="row2"><label>${t('bank')}<input name="bank"></label><label>${t('noc')}<input name="noc"></label></div></div>
    <fieldset><legend>${t('documents')}</legend><div id="docBoxes"></div></fieldset>
    <button class="primary big" type="submit">${t('create')}</button>
  </form></main>`;
  const form = $('#newForm');
  const sync = () => {
    const type = form.type.value;
    form.querySelectorAll('[data-for]').forEach((el) => { el.hidden = !el.dataset.for.split(' ').includes(type); });
    $('#docBoxes').innerHTML = (S.meta.requiredDocs[type] || []).map((k) => `<label class="check"><input type="checkbox" name="doc_${k}"><span>${docName(k)}</span></label>`).join('');
  };
  form.type.onchange = sync; sync();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const holders = (f.holders || '').split('\n').map((l) => { const [name, area] = l.split(',').map((x) => x.trim()); return { name, area: parseFloat(area) || 0 }; }).filter((h) => h.name);
    const documents = Object.fromEntries((S.meta.requiredDocs[f.type] || []).map((k) => [k, !!f[`doc_${k}`]]));
    try {
      const { id } = await api('/applications', { method: 'POST', body: { ...f, holders, documents, doc_no: f.type === 'loan_release' ? f.noc : f.doc_no } });
      location.hash = `#/a/${id}`;
    } catch (err) { toast(err.code === 'missing_fields' ? t('missingFields') : errMsg(err), 'err'); }
  };
}

// ---------- global events ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('button, [data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'lang') { S.lang = S.lang === 'mr' ? 'en' : 'mr'; localStorage.setItem('lang', S.lang); return render(); }
  if (act === 'logout') { await api('/logout', { method: 'POST' }).catch(() => {}); S.user = null; location.hash = '#/'; return render(); }
  if (act === 'reset') { if (confirm(t('resetConfirm'))) { await api('/demo/reset', { method: 'POST' }); render(); } return; }
  if (el.dataset.demo) { const [u, p] = el.dataset.demo.split('|'); const f = $('#loginForm'); f.username.value = u; f.password.value = p; return; }
  if (el.dataset.filter) { S.filter = el.dataset.filter; return renderDashboard(); }
  if (el.dataset.action) return openDecision(el.dataset.action);
  if (el.dataset.ai) {
    const task = el.dataset.ai, body = $(`#ai-${task} .ai-body`);
    el.disabled = true; el.textContent = t('aiWorking'); body.classList.add('busy');
    try {
      const { result } = await api(`/applications/${S.detail.app.id}/ai`, { method: 'POST', body: { task } });
      S.detail.ai[task] = result;
      const fresh = await api(`/applications/${S.detail.app.id}`);
      renderDetail(fresh.app.id, fresh);
      document.getElementById(`ai-${task}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch (err) { toast(errMsg(err), 'err'); el.disabled = false; el.textContent = t('aiRun'); body.classList.remove('busy'); }
    return;
  }
  if (el.hasAttribute('data-copy')) {
    const src = el.previousElementSibling;
    try { await navigator.clipboard.writeText(src.value); toast(t('copied'), 'ok'); } catch { src.select(); }
    return;
  }
  if (el.hasAttribute('data-print')) {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<html lang="mr"><head><meta charset="utf-8"><title>${esc(S.detail.app.entry_no)}</title><style>body{font-family:'Noto Sans Devanagari',sans-serif;padding:32px;line-height:1.7;white-space:pre-wrap;font-size:15px}</style></head><body>${esc(S.detail.notice.text)}</body></html>`);
    w.document.close(); w.print();
  }
});

document.addEventListener('change', async (e) => {
  const box = e.target.closest('[data-doc]');
  if (!box || !S.detail) return;
  try { renderDetail(S.detail.app.id, await api(`/applications/${S.detail.app.id}/documents`, { method: 'POST', body: { key: box.dataset.doc, received: box.checked } })); }
  catch (err) { toast(errMsg(err), 'err'); box.checked = !box.checked; }
});

boot();
