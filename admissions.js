/* Learn City — Admissions and Pupil Profiles tabs (loaded after app.js; uses its
   call(), state, $ and escapeHtml).

   Admissions: the PA to the Head of School and the Bursar enter a new pupil or
   a change to a pupil's details; the Head of School (any class) or the Head
   Teacher (Nursery and Primary) approves it or returns it with a reason. A
   parent confirms the details by an emailed link first; only the Head of School
   can approve without that, with a reason.
   Pupil Profiles: pupils, classes and teachers, read-only. No fees anywhere.

   The server decides who may do what (Admissions.gs); this file only hides
   what would be refused. */
'use strict';

var ADM_PA_ROLE = 'PA to Head of School';
var ADM_TAB_ROLES = [ADM_PA_ROLE, 'Bursar', 'Head of School', 'Head Teacher'];
var ADM_PROFILE_ROLES = [ADM_PA_ROLE, 'Bursar', 'Class Teacher', 'Form Tutor', 'Section Head'];

var ADM = {
  boot: null, booting: null, wired: { admissionsTab: false, profilesTab: false },
  sub: 'requests', filter: 'open', requests: [], current: null, form: null,
  psub: 'pupils', pClass: '', pSearch: '', pupils: [], teachers: []
};

/* ---------- styles (own classes only, so the portal's stylesheet is untouched) ---------- */
(function () {
  var css = '' +
    '.admBar{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}' +
    '.admSubBtn{border:1px solid #CBD5E1;background:#fff;color:#1E293B;border-radius:18px;padding:6px 14px;font:inherit;font-size:14px;cursor:pointer;width:auto;margin:0}' +
    '.admSubBtn.on{background:#1E293B;color:#fff;border-color:#1E293B}' +
    '.admTable{width:100%;border-collapse:collapse;font-size:14px;margin:6px 0 12px}' +
    '.admTable th,.admTable td{text-align:left;padding:7px 8px;border-bottom:1px solid #E2E8F0;vertical-align:top}' +
    '.admTable th{font-size:12px;text-transform:uppercase;letter-spacing:.03em;color:#64748B;font-weight:600}' +
    '.admTable tr.admClick{cursor:pointer}.admTable tr.admClick:hover td{background:#F8FAFC}' +
    '.admBadge{display:inline-block;padding:1px 9px;border-radius:11px;font-size:12px;font-weight:600;white-space:nowrap}' +
    '.admB-pending{background:#FEF3C7;color:#92400E}.admB-returned{background:#FEE2E2;color:#991B1B}' +
    '.admB-parent{background:#DBEAFE;color:#1E40AF}.admB-approved{background:#DCFCE7;color:#166534}.admB-withdrawn{background:#F1F5F9;color:#475569}.admB-working{background:#E0E7FF;color:#3730A3}' +
    '.admCard{border:1px solid #E2E8F0;border-radius:10px;padding:12px 14px;margin:0 0 12px;background:#fff}' +
    '.admCard h3{margin:0 0 8px}' +
    '.admKV{display:grid;grid-template-columns:minmax(120px,38%) 1fr;gap:4px 12px;font-size:14px}' +
    '.admKV dt{color:#64748B}.admKV dd{margin:0;overflow-wrap:anywhere}' +
    '.admForm{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 16px}' +
    '.admForm label{display:block;font-size:14px;margin:6px 0 2px}' +
    '.admForm input,.admForm select,.admForm textarea{width:100%;box-sizing:border-box}' +
    '.admWide{grid-column:1/-1}' +
    '.admActions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}' +
    '.admActions button{width:auto;margin:0}' +
    '.admNote{font-size:13px;color:#64748B;margin:4px 0}' +
    '.admWarn{background:#FFFBEB;border:1px solid #FCD34D;border-radius:8px;padding:8px 12px;margin:8px 0;font-size:14px}' +
    '.admOk{background:#F0FDF4;border:1px solid #86EFAC;border-radius:8px;padding:8px 12px;margin:8px 0;font-size:14px}' +
    '.admChange{color:#64748B;text-decoration:line-through}' +
    '.admHist{font-size:13px;color:#475569;margin:4px 0 0;padding-left:18px}' +
    '.admScroll{overflow-x:auto}' +
    '@media (max-width:520px){.admKV{grid-template-columns:1fr}.admKV dt{margin-top:6px}}';
  var el = document.createElement('style');
  el.textContent = css;
  document.head.appendChild(el);
})();

function admE(s) { return escapeHtml(s === null || s === undefined ? '' : String(s)); }
function admSet(id, html) { var el = $(id); if (el) el.innerHTML = html; }
function admMsg(id, text, good) {
  var el = $(id); if (!el) return;
  el.textContent = text || '';
  el.className = good ? 'success' : 'error';
}
function admBadge(status) {
  var cls = { 'Awaiting approval': 'pending', 'Waiting for parent': 'parent', 'Returned': 'returned', 'Approved': 'approved', 'Withdrawn': 'withdrawn', 'Being approved': 'working' }[status] || 'withdrawn';
  return '<span class="admBadge admB-' + cls + '">' + admE(status) + '</span>';
}
function admField(key) {
  var f = (ADM.boot && ADM.boot.fields || []).find(function (x) { return x.key === key; });
  return f ? f.label : key;
}
function admFmtDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
  var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var p = iso.split('-');
  return (+p[2]) + ' ' + m[+p[1] - 1] + ' ' + p[0];
}
function admShow(key, v) {
  if (v === undefined || v === null || v === '') return '';
  return (key === 'dob' || key === 'dateJoining') ? admFmtDate(v) : String(v);
}

/* ---------- entry: which tabs this account gets ---------- */

/* Called by app.js once the person is signed in. */
function admShowTabs() {
  var all = (state.assignedClasses || []).indexOf('ALL') !== -1;
  var adm = ADM_TAB_ROLES.indexOf(state.role) !== -1;
  var prof = all || ADM_PROFILE_ROLES.indexOf(state.role) !== -1;
  if ($('admissionsTabBtn')) $('admissionsTabBtn').classList.toggle('hidden', !adm);
  if ($('profilesTabBtn')) $('profilesTabBtn').classList.toggle('hidden', !prof);
  if (adm) admLoadBoot().then(function () { admBadgeCount(); });
}

function admLoadBoot() {
  if (ADM.boot) return Promise.resolve(ADM.boot);
  if (ADM.booting) return ADM.booting;
  ADM.booting = call('admBootstrap').then(function (r) {
    ADM.booting = null;
    if (!r || !r.success) throw new Error((r && r.error) || 'Could not load admissions.');
    ADM.boot = r;
    return r;
  }, function (e) { ADM.booting = null; throw e; });
  return ADM.booting;
}

function admBadgeCount() {
  var b = $('admissionsTabBtn');
  if (!b || !ADM.boot) return;
  var n = ADM.boot.waiting || 0;
  b.textContent = 'Admissions' + (n ? ' (' + n + ')' : '');
  b.title = n ? (ADM.boot.canApprove ? n + ' waiting for your approval' : n + ' returned to you') : '';
}

/* Called by app.js switchTab. */
function admWire(tabId) {
  var panel = $(tabId);
  if (ADM.wired[tabId]) return;
  ADM.wired[tabId] = true;
  panel.addEventListener('click', tabId === 'admissionsTab' ? admOnClick : profOnClick);
  panel.addEventListener('change', tabId === 'admissionsTab' ? admOnChange : profOnChange);
  if (tabId === 'profilesTab') panel.addEventListener('input', profOnInput);
}

function admOpenTab(tabId) {
  var panel = $(tabId);
  admWire(tabId);
  panel.innerHTML = '<p class="subtitle">Loading...</p>';
  admLoadBoot().then(function () {
    if (tabId === 'admissionsTab') admShell(); else profShell();
  }).catch(function (e) {
    panel.innerHTML = '<p class="error">' + admE(e && e.message ? e.message : 'Could not reach the server.') + '</p>';
  });
}

/* =====================================================================
   ADMISSIONS
   ===================================================================== */

function admShell(noLoad) {
  var b = ADM.boot;
  var who = b.canSubmit ? 'You enter admissions and changes. A parent confirms a new admission, then the Head of School or Head Teacher approves it.'
    : 'You approve admissions and changes' + (b.approveScope === 'all' ? ' for every class.' : ' for ' + b.approveScope + '.');
  $('admissionsTab').innerHTML =
    '<p class="admNote">' + admE(who) + '</p>' +
    '<div class="admBar">' +
    '<button type="button" class="admSubBtn" data-adm-sub="requests">Requests</button>' +
    (b.canSubmit ? '<button type="button" class="admSubBtn" data-adm-sub="new">New admission</button>' : '') +
    '</div><p id="admMsg" class="error"></p><div id="admBody"></div>';
  if (!noLoad) admGo(ADM.sub === 'new' && b.canSubmit ? 'new' : 'requests');
}

function admMark() {
  document.querySelectorAll('#admissionsTab .admSubBtn').forEach(function (x) {
    x.classList.toggle('on', x.getAttribute('data-adm-sub') === ADM.sub);
  });
}

function admGo(sub) {
  ADM.sub = sub; admMsg('admMsg', ''); admMark();
  if (sub === 'new') admRenderForm({ type: 'Admission', values: {} });
  else admLoadRequests();
}

function admLoadRequests() {
  admSet('admBody', '<p class="subtitle">Loading...</p>');
  call('admListRequests').then(function (r) {
    if (!r || !r.success) { admSet('admBody', ''); admMsg('admMsg', (r && r.error) || 'Could not load requests.'); return; }
    ADM.requests = r.requests;
    var waiting = r.requests.filter(function (q) { return ADM.boot.canApprove ? q.canApprove : (q.status === 'Returned'); }).length;
    ADM.boot.waiting = waiting; admBadgeCount();
    if (ADM.sub !== 'requests') return;   // the form was opened while this was loading: leave it alone
    admRenderRequests();
  }).catch(function () { admSet('admBody', ''); admMsg('admMsg', 'Could not reach the server.'); });
}

function admRenderRequests() {
  var f = ADM.filter;
  var list = ADM.requests.filter(function (q) {
    if (f === 'open') return q.status === 'Awaiting approval' || q.status === 'Waiting for parent' || q.status === 'Returned' || q.status === 'Being approved';
    if (f === 'mine') return q.canApprove;
    return f === 'all' || q.status === f;
  });
  var opts = [['open', 'Open'], ['Waiting for parent', 'Waiting for parent'], ['Awaiting approval', 'Awaiting approval'], ['Returned', 'Returned'], ['Approved', 'Approved'], ['Withdrawn', 'Withdrawn'], ['all', 'All']];
  if (ADM.boot.canApprove) opts.splice(1, 0, ['mine', 'Waiting for me']);
  var rows = list.map(function (q) {
    var cls = q.type === 'Change' && q.details && q.details.after && q.details.after.className
      ? q.className + ' → ' + q.details.after.className : q.className;
    return '<tr class="admClick" data-adm-open="' + admE(q.id) + '"><td><b>' + admE(q.id) + '</b></td><td>' + admE(q.type === 'Change' ? 'Change of details' : 'Admission') +
      '</td><td>' + admE(q.studentName) + (q.studentId ? '<div class="admNote">' + admE(q.studentId) + '</div>' : '') + '</td><td>' + admE(cls) +
      '</td><td>' + admBadge(q.status) + (q.canApprove ? '<div class="admNote">Waiting for you</div>' : '') +
      '</td><td>' + admE(q.submittedBy) + '<div class="admNote">' + admE(q.submittedAt) + '</div></td></tr>';
  }).join('');
  admSet('admBody',
    '<label for="admFilter">Show</label><select id="admFilter">' + opts.map(function (o) {
      return '<option value="' + admE(o[0]) + '"' + (o[0] === f ? ' selected' : '') + '>' + admE(o[1]) + '</option>';
    }).join('') + '</select>' +
    (list.length
      ? '<div class="admScroll"><table class="admTable"><thead><tr><th>Request</th><th>Type</th><th>Pupil</th><th>Class</th><th>Status</th><th>Submitted</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
      : '<p class="subtitle">No requests to show.</p>'));
}

function admFind(id) { return ADM.requests.find(function (q) { return q.id === id; }); }

function admRenderRequest(id, result) {
  var q = admFind(id);
  if (!q) { admLoadRequests(); return; }
  ADM.current = q;
  var d = q.details || {};
  var body;
  if (q.type === 'Admission') {
    var keys = ['name', 'gender', 'dob', 'className', 'learnerType', 'track', 'parentNames', 'parentEmail', 'phone', 'address', 'previousSchool', 'dateJoining'];
    body = '<dl class="admKV">' + keys.filter(function (k) { return k !== 'track' || d.track; }).map(function (k) {
      var v = admShow(k, d[k]);
      if (k === 'parentEmail' && !v) v = 'None yet';
      return '<dt>' + admE(admField(k)) + '</dt><dd>' + (v ? admE(v) : '<span class="admNote">—</span>') + '</dd>';
    }).join('') + (d.force ? '<dt>Note</dt><dd>Same name as a pupil already in the class: submitted as a second child.</dd>' : '') + '</dl>';
  } else {
    var a = d.after || {}, b = d.before || {};
    body = '<p class="admNote">Pupil ' + admE(q.studentId) + '. Only the changed details are listed.</p><div class="admScroll"><table class="admTable"><thead><tr><th>Detail</th><th>Now</th><th>Change to</th></tr></thead><tbody>' +
      Object.keys(a).map(function (k) {
        return '<tr><td>' + admE(admField(k)) + '</td><td class="admChange">' + admE(admShow(k, b[k]) || '(blank)') + '</td><td><b>' + admE(admShow(k, a[k]) || '(blank)') + '</b></td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  var actions = '';
  if (q.canApprove || q.canOverride || q.canReturn) {
    var noParent = q.needsReason;
    if (noParent && !q.canApprove && !q.canOverride) actions += '<p class="admNote">You can approve this once a parent has confirmed the details. The Head of School can approve it sooner, with a reason.</p>';
    actions += (noParent && (q.canApprove || q.canOverride) ? '<div class="admWarn">No parent has confirmed these details' + (q.parents.length ? ' yet' : ': there is no parent email') + '. To approve it anyway, write the reason below.</div>' : '') +
      '<label for="admDecisionNote">Note (required to return it' + (noParent && (q.canApprove || q.canOverride) ? ', or to approve without a parent' : '') + ')</label><textarea id="admDecisionNote" rows="2" maxlength="500"></textarea>' +
      '<div class="admActions">' + (q.canApprove || q.canOverride ? '<button type="button" data-adm-decide="approve">' + (noParent ? 'Approve without a parent' : 'Approve') + '</button>' : '') +
      '<button type="button" class="linkBtn" data-adm-decide="return">Return to ' + admE(q.submittedBy || 'the sender') + '</button></div>';
  } else if (ADM.boot.canApprove && (q.status === 'Awaiting approval')) {
    actions += '<p class="admNote">' + (q.mine ? 'You submitted this, so someone else approves it.' : 'This one is for the Head of School to approve (it includes a Secondary class).') + '</p>';
  }
  if (q.canResend) {
    actions += '<div class="admActions"><button type="button" class="linkBtn" data-adm-resend="' + admE(q.id) + '">Send the parent’s link again</button></div>';
  }
  if (q.canEdit) {
    actions += '<div class="admActions"><button type="button" data-adm-edit="' + admE(q.id) + '">' + (q.status === 'Returned' ? 'Correct and resubmit' : 'Edit') + '</button>' +
      '<button type="button" class="linkBtn" data-adm-withdraw="' + admE(q.id) + '">Withdraw</button></div>';
  }
  admSet('admBody',
    '<button type="button" class="linkBtn" data-adm-back="1">&larr; All requests</button>' +
    (result || '') +
    '<div class="admCard"><h3>' + admE(q.id) + ' · ' + admE(q.type === 'Change' ? 'Change of details' : 'Admission') + ' ' + admBadge(q.status) + '</h3>' +
    '<p class="admNote">' + admE(q.studentName) + ' · ' + admE(q.classes.join(' → ')) + ' · submitted by ' + admE(q.submittedBy) + ', ' + admE(q.submittedAt) + '</p>' +
    (q.status === 'Returned' && q.note ? '<div class="admWarn"><b>Returned by ' + admE(q.decidedBy) + ':</b> ' + admE(q.note) + '</div>' : '') +
    body + '</div>' + admParentsHtml(q) +
    '<div id="admActionArea">' + actions + '</div>' +
    (q.history.length ? '<details><summary>History</summary><ul class="admHist">' + q.history.map(function (h) { return '<li>' + admE(h) + '</li>'; }).join('') + '</ul></details>' : ''));
}

/* How each parent address stands. */
function admParentsHtml(q) {
  if (!q.parents || !q.parents.length || (q.status === 'Withdrawn')) return '';
  var say = {
    'confirmed': ['approved', 'Confirmed'], 'asked': ['pending', 'Link sent, no answer yet'], 'link ran out': ['returned', 'Link ran out after 7 days'],
    'locked': ['returned', 'Locked: wrong phone digits 5 times'], 'says something is wrong': ['returned', 'Says something is wrong'], 'not asked': ['withdrawn', 'Not asked yet']
  };
  return '<div class="admCard"><h3>Parent confirmation</h3><dl class="admKV">' + q.parents.map(function (p) {
    var s = say[p.state] || ['withdrawn', p.state];
    return '<dt>' + admE(p.email) + '</dt><dd><span class="admBadge admB-' + s[0] + '">' + admE(s[1]) + '</span>' + (p.when ? ' <span class="admNote">' + admE(p.when) + '</span>' : '') +
      (p.wrong ? '<div>' + admE(p.wrong) + '</div>' : '') + '</dd>';
  }).join('') + '</dl></div>';
}

function admResend(id) {
  var btn = document.querySelector('[data-adm-resend]');
  if (btn) btn.disabled = true;
  admMsg('admMsg', 'Sending...', true);
  call('admResendConfirm', { requestId: id }).then(function (r) {
    if (!r || !r.success) { if (btn) btn.disabled = false; admMsg('admMsg', (r && r.error) || 'That did not work.'); return; }
    admMsg('admMsg', '');
    var html = (r.notified.length ? '<div class="admOk">A new link was sent to ' + admE(r.notified.join(', ')) + '. It works for 7 days.</div>' : '') +
      (r.notifyFailed.length ? '<div class="admWarn">Not emailed: ' + admE(r.notifyFailed.join('; ')) + '</div>' : '');
    call('admListRequests').then(function (l) { if (l && l.success) ADM.requests = l.requests; admRenderRequest(id, html); });
  }).catch(function () { if (btn) btn.disabled = false; admMsg('admMsg', 'Could not reach the server.'); });
}

function admResultHtml(r) {
  var parts = [];
  if (r.status === 'Approved') {
    parts.push('<div class="admOk"><b>Approved.</b> ' + (r.studentId ? admE(r.name || '') + ' · Student ID <b>' + admE(r.studentId) + '</b>' : '') + '</div>');
  } else if (r.status === 'Returned') {
    parts.push('<div class="admOk"><b>Returned</b> with your note.</div>');
  }
  (r.warnings || []).forEach(function (w) { parts.push('<div class="admWarn">' + admE(w) + '</div>'); });
  if (r.portal && r.portal.length) parts.push('<div class="admCard"><b>Parent portal</b>' + r.portal.map(function (x) { return '<div>' + admE(x) + '</div>'; }).join('') + '</div>');
  if (r.notified && r.notified.length) parts.push('<p class="admNote">Emailed: ' + admE(r.notified.join(', ')) + '</p>');
  if (r.notifyFailed && r.notifyFailed.length) parts.push('<div class="admWarn">Not emailed: ' + admE(r.notifyFailed.join('; ')) + '</div>');
  return parts.join('');
}

function admDecide(decision) {
  var q = ADM.current; if (!q) return;
  var note = ($('admDecisionNote') && $('admDecisionNote').value || '').trim();
  if (decision === 'return' && !note) { admMsg('admMsg', 'Write a note saying what needs putting right, then return it.'); return; }
  if (decision === 'approve' && q.needsReason && note.length < 5) { admMsg('admMsg', 'No parent has confirmed these details. Write the reason for approving without that.'); return; }
  if (decision === 'approve' && !confirm(q.type === 'Admission'
    ? 'Admit ' + q.studentName + ' to ' + q.className + '? A Student ID is given and the class staff, Head of IT, the Bursar and the Governors are emailed.'
    : 'Approve the change to ' + q.studentName + '’s details?')) return;
  document.querySelectorAll('#admActionArea button').forEach(function (x) { x.disabled = true; });
  admMsg('admMsg', decision === 'approve' ? 'Approving...' : 'Returning...', true);
  call('admDecide', { requestId: q.id, decision: decision, note: note }).then(function (r) {
    if (!r || !r.success) {
      admMsg('admMsg', (r && r.error) || 'That did not work.');
      document.querySelectorAll('#admActionArea button').forEach(function (x) { x.disabled = false; });
      return;
    }
    admMsg('admMsg', '');
    var keep = q.id, html = admResultHtml(r);
    call('admListRequests').then(function (l) {
      if (l && l.success) ADM.requests = l.requests;
      ADM.boot.waiting = ADM.requests.filter(function (x) { return x.canApprove; }).length; admBadgeCount();
      admRenderRequest(keep, html);
    });
  }).catch(function () { admMsg('admMsg', 'Could not reach the server. Check the request list before trying again.'); });
}

function admWithdraw(id) {
  var q = admFind(id); if (!q) return;
  if (!confirm('Withdraw ' + q.id + ' for ' + q.studentName + '? It cannot be reopened; a new request would be needed.')) return;
  call('admWithdraw', { requestId: id }).then(function (r) {
    if (!r || !r.success) { admMsg('admMsg', (r && r.error) || 'That did not work.'); return; }
    admMsg('admMsg', q.id + ' withdrawn.', true);
    admLoadRequests();
  }).catch(function () { admMsg('admMsg', 'Could not reach the server.'); });
}

/* ---------- the form (new admission, change of details, edit of either) ---------- */

/* spec: { type: 'Admission'|'Change', values, requestId?, studentId?, pupil? } */
function admRenderForm(spec) {
  ADM.form = spec;
  var v = spec.values || {}, b = ADM.boot;
  var isAdm = spec.type === 'Admission';
  var opt = function (list, cur, blank) {
    return (blank ? '<option value="">' + admE(blank) + '</option>' : '') + list.map(function (x) {
      var val = typeof x === 'string' ? x : x.name;
      return '<option value="' + admE(val) + '"' + (val === cur ? ' selected' : '') + '>' + admE(val) + '</option>';
    }).join('');
  };
  var inp = function (key, type, extra) {
    return '<div' + (extra && extra.wide ? ' class="admWide"' : '') + '><label for="admF_' + key + '">' + admE(admField(key)) + (extra && extra.optional ? ' <span class="admNote">(optional)</span>' : '') + '</label>' +
      (type === 'textarea'
        ? '<textarea id="admF_' + key + '" rows="2" maxlength="300">' + admE(v[key] || '') + '</textarea>'
        : '<input id="admF_' + key + '" type="' + type + '" value="' + admE(v[key] || '') + '"' + (extra && extra.attrs ? ' ' + extra.attrs : '') + '>') + '</div>';
  };
  var sss = /^SSS/i.test(v.className || '');
  var title = isAdm ? (spec.requestId ? 'Edit admission ' + spec.requestId : 'New admission')
    : (spec.requestId ? 'Edit change ' + spec.requestId : 'Change details: ' + (spec.pupil ? spec.pupil.name : ''));
  var html = '<div class="admCard"><h3>' + admE(title) + '</h3>' +
    (isAdm ? '<p class="admNote">When you submit this, each parent email gets a link to check the details. The link asks for the last 4 digits of the phone number, so please make sure it is right. Once a parent confirms, the Head of School or Head Teacher can approve it.</p>'
      : '<p class="admNote">Change only what is wrong; the request lists just the changes. A class move goes to the Bursar too, so fees can follow.' +
        (spec.pupil && spec.pupil.dobOnRecord && !spec.pupil.dob ? ' Date of birth on record: “' + admE(spec.pupil.dobOnRecord) + '” (could not be read).' : '') + '</p>') +
    '<div class="admForm">' +
    inp('name', 'text', { attrs: 'maxlength="120" autocomplete="off"' }) +
    '<div><label for="admF_gender">Gender</label><select id="admF_gender">' + opt(b.genders, v.gender, 'Choose...') + '</select></div>' +
    inp('dob', 'date') +
    '<div><label for="admF_className">Class</label><select id="admF_className">' + opt(b.classes, v.className, 'Choose a class...') + '</select></div>' +
    (isAdm ? '<div><label for="admF_learnerType">New or returning</label><select id="admF_learnerType">' + opt(['New', 'Returning'], v.learnerType || 'New') + '</select>' +
      '<div class="admNote">Returning: a pupil coming back to Learn City.</div></div>' +
      '<div id="admTrackArea"' + (sss ? '' : ' class="hidden"') + '><label for="admF_track">SSS track</label><select id="admF_track">' + opt(b.tracks, v.track, 'Choose...') + '</select></div>' : '') +
    inp('parentNames', 'text', { attrs: 'maxlength="200"' }) +
    '<div><label for="admF_parentEmail">Parent email(s)</label><input id="admF_parentEmail" type="text" inputmode="email" value="' + admE(v.parentEmail || '') + '" placeholder="up to three, separated by commas">' +
    (isAdm ? '<label class="check"><input type="checkbox" id="admF_noParentEmail"' + (v.noParentEmail ? ' checked' : '') + '> No parent email yet</label>' : '') + '</div>' +
    inp('phone', 'tel', { attrs: 'maxlength="60"' }) +
    inp('previousSchool', 'text', { optional: true, attrs: 'maxlength="150"' }) +
    inp('dateJoining', 'date') +
    inp('address', 'textarea', { wide: true, optional: true }) +
    '<div class="admWide"><label for="admF_comment">Note for the approver <span class="admNote">(optional)</span></label><input id="admF_comment" type="text" maxlength="300"></div>' +
    '</div><p id="admFormWarn"></p>' +
    '<div class="admActions"><button type="button" data-adm-submit="1">Submit</button>' +
    '<button type="button" class="linkBtn" data-adm-cancel="1">Cancel</button></div></div>';
  if (ADM.sub === 'new' || $('admBody')) admSet('admBody', html);
}

function admReadForm() {
  var g = function (k) { var el = $('admF_' + k); return el ? el.value.trim() : ''; };
  var out = {
    name: g('name'), gender: g('gender'), dob: g('dob'), className: g('className'),
    parentNames: g('parentNames'), parentEmail: g('parentEmail'), phone: g('phone'),
    previousSchool: g('previousSchool'), dateJoining: g('dateJoining'), address: g('address')
  };
  if (ADM.form.type === 'Admission') {
    out.learnerType = g('learnerType'); out.track = g('track');
    out.noParentEmail = !!($('admF_noParentEmail') && $('admF_noParentEmail').checked);
  }
  return out;
}

function admSubmitForm(force) {
  var spec = ADM.form; if (!spec) return;
  var fields = admReadForm();
  spec.values = Object.assign({}, spec.values, fields);
  var btn = document.querySelector('[data-adm-submit]');
  if (btn) btn.disabled = true;
  admMsg('admMsg', 'Submitting...', true);
  call('admSubmit', {
    type: spec.type, requestId: spec.requestId || '', studentId: spec.studentId || '',
    fields: fields, force: !!force, comment: g2('admF_comment')
  }).then(function (r) {
    if (btn) btn.disabled = false;
    if (!r || !r.success) {
      admMsg('admMsg', (r && r.error) || 'That did not work.');
      if (r && r.duplicate) {
        admSet('admFormWarn', '<div class="admWarn">' + admE(r.error) + '<div class="admActions"><button type="button" data-adm-force="1">It is a second child — submit anyway</button></div></div>');
      }
      return;
    }
    ADM.form = null;
    ADM.sub = 'requests'; admMark();
    var warn = (r.warnings || []).map(function (w) { return '<div class="admWarn">' + admE(w) + '</div>'; }).join('');
    admMsg('admMsg', '');
    call('admListRequests').then(function (l) {
      if (l && l.success) ADM.requests = l.requests;
      admSwitchToAdmissions();
      admRenderRequest(r.requestId, '<div class="admOk"><b>' + admE(r.requestId) + (r.status === 'Waiting for parent' ? ' submitted. Waiting for a parent to confirm.' : ' submitted for approval.') + '</b>' +
        (r.askedParents && r.askedParents.length ? ' Link sent to: ' + admE(r.askedParents.join(', ')) + '.' : '') +
        (r.notified && r.notified.length ? ' Emailed: ' + admE(r.notified.join(', ')) + '.' : '') + '</div>' + (r.notifyFailed && r.notifyFailed.length ? '<div class="admWarn">Not emailed: ' + admE(r.notifyFailed.join('; ')) + '</div>' : '') + warn);
    });
  }).catch(function () {
    if (btn) btn.disabled = false;
    admMsg('admMsg', 'Could not reach the server. Check the request list before submitting again.');
  });
}
function g2(id) { var el = $(id); return el ? el.value.trim() : ''; }

/* A change form opened from Pupil Profiles is shown in the Admissions tab. */
function admSwitchToAdmissions() {
  if ($('admissionsTab').classList.contains('hidden')) {
    document.querySelectorAll('.tabPanel').forEach(function (p) { p.classList.add('hidden'); });
    document.querySelectorAll('.tabBtn').forEach(function (x) { x.classList.remove('activeTab'); });
    $('admissionsTab').classList.remove('hidden');
    $('admissionsTabBtn').classList.add('activeTab');
  }
  admWire('admissionsTab');
  if (!$('admBody')) admShell(true);
}

function admEdit(id) {
  var q = admFind(id); if (!q) return;
  if (q.type === 'Admission') {
    admRenderForm({ type: 'Admission', requestId: q.id, values: Object.assign({}, q.details) });
    return;
  }
  admSet('admBody', '<p class="subtitle">Loading...</p>');
  call('admGetPupil', { studentId: q.studentId }).then(function (r) {
    if (!r || !r.success) { admMsg('admMsg', (r && r.error) || 'Could not load the pupil.'); admRenderRequest(id); return; }
    admRenderForm({ type: 'Change', requestId: q.id, studentId: q.studentId, pupil: r.pupil, values: Object.assign({}, r.pupil, q.details.after || {}) });
  }).catch(function () { admMsg('admMsg', 'Could not reach the server.'); });
}

function admOnClick(e) {
  var t = e.target.closest('[data-adm-sub],[data-adm-open],[data-adm-back],[data-adm-decide],[data-adm-edit],[data-adm-withdraw],[data-adm-submit],[data-adm-cancel],[data-adm-force],[data-adm-resend]');
  if (!t) return;
  if (t.hasAttribute('data-adm-sub')) admGo(t.getAttribute('data-adm-sub'));
  else if (t.hasAttribute('data-adm-open')) { admMsg('admMsg', ''); admRenderRequest(t.getAttribute('data-adm-open')); }
  else if (t.hasAttribute('data-adm-back')) { admMsg('admMsg', ''); admRenderRequests(); }
  else if (t.hasAttribute('data-adm-decide')) admDecide(t.getAttribute('data-adm-decide'));
  else if (t.hasAttribute('data-adm-edit')) admEdit(t.getAttribute('data-adm-edit'));
  else if (t.hasAttribute('data-adm-withdraw')) admWithdraw(t.getAttribute('data-adm-withdraw'));
  else if (t.hasAttribute('data-adm-resend')) admResend(t.getAttribute('data-adm-resend'));
  else if (t.hasAttribute('data-adm-submit')) admSubmitForm(false);
  else if (t.hasAttribute('data-adm-force')) admSubmitForm(true);
  else if (t.hasAttribute('data-adm-cancel')) {
    var spec = ADM.form; ADM.form = null; admMsg('admMsg', '');
    if (spec && spec.requestId) admRenderRequest(spec.requestId);
    else { ADM.sub = 'requests'; admMark(); admLoadRequests(); }
  }
}

function admOnChange(e) {
  if (e.target.id === 'admFilter') { ADM.filter = e.target.value; admRenderRequests(); }
  else if (e.target.id === 'admF_className' && $('admTrackArea')) {
    $('admTrackArea').classList.toggle('hidden', !/^SSS/i.test(e.target.value));
  } else if (e.target.id === 'admF_noParentEmail' && e.target.checked && $('admF_parentEmail')) {
    $('admF_parentEmail').value = '';
  }
}

/* =====================================================================
   PUPIL PROFILES
   ===================================================================== */

function profShell() {
  var b = ADM.boot;
  var subs = [['pupils', 'Pupils']];
  if (b.profileScope !== 'none') subs.push(['classes', b.profileScope === 'all' ? 'Classes' : 'My class']);
  if (b.seesTeachers) subs.push(['teachers', 'Teachers']);
  $('profilesTab').innerHTML =
    (b.profileScope === 'classes' ? '<p class="admNote">You see the pupils of ' + admE(b.myClasses.join(', ')) + '.</p>' : '') +
    '<div class="admBar">' + subs.map(function (s) { return '<button type="button" class="admSubBtn" data-prof-sub="' + s[0] + '">' + s[1] + '</button>'; }).join('') +
    '</div><p id="profMsg" class="error"></p><div id="profBody"></div>';
  profGo(ADM.psub);
}

function profMark() {
  document.querySelectorAll('#profilesTab .admSubBtn').forEach(function (x) { x.classList.toggle('on', x.getAttribute('data-prof-sub') === ADM.psub); });
}

function profGo(sub) {
  if (sub === 'teachers' && !ADM.boot.seesTeachers) sub = 'pupils';
  ADM.psub = sub; admMsg('profMsg', ''); profMark();
  if (sub === 'pupils') profLoadPupils();
  else if (sub === 'classes') profRenderClasses();
  else profLoadTeachers();
}

function profLoadPupils() {
  var b = ADM.boot;
  var classes = b.classes;
  if (b.profileScope === 'classes' && !ADM.pClass) ADM.pClass = b.myClasses[0] || '';
  admSet('profBody',
    '<div class="admForm"><div><label for="profClass">Class</label><select id="profClass">' +
    (b.profileScope === 'all' ? '<option value="">All classes</option>' : '') +
    classes.map(function (c) { return '<option value="' + admE(c.name) + '"' + (c.name === ADM.pClass ? ' selected' : '') + '>' + admE(c.name) + '</option>'; }).join('') +
    '</select></div><div><label for="profSearch">Search by name or ID</label><input id="profSearch" type="search" value="' + admE(ADM.pSearch) + '" autocomplete="off"></div></div>' +
    '<div id="profList"><p class="subtitle">Loading...</p></div>');
  call('admListPupils', { className: ADM.pClass }).then(function (r) {
    if (!r || !r.success) { admSet('profList', ''); admMsg('profMsg', (r && r.error) || 'Could not load pupils.'); return; }
    ADM.pupils = r.pupils;
    profRenderPupilList();
  }).catch(function () { admSet('profList', ''); admMsg('profMsg', 'Could not reach the server.'); });
}

function profRenderPupilList() {
  var q = ADM.pSearch.toLowerCase();
  var list = ADM.pupils.filter(function (p) { return !q || p.name.toLowerCase().indexOf(q) !== -1 || p.id.toLowerCase().indexOf(q) !== -1; });
  var shown = list.slice(0, 300);
  admSet('profList', list.length
    ? '<p class="admNote">' + list.length + ' pupil' + (list.length === 1 ? '' : 's') + (list.length > shown.length ? ' — showing the first ' + shown.length + '; search to narrow' : '') + '</p>' +
      '<div class="admScroll"><table class="admTable"><thead><tr><th>Name</th><th>Class</th><th>Student ID</th></tr></thead><tbody>' +
      shown.map(function (p) {
        return '<tr class="admClick" data-prof-pupil="' + admE(p.id) + '"><td>' + admE(p.name) + '</td><td>' + admE(p.className) + '</td><td>' + admE(p.id) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
    : '<p class="subtitle">No pupils match.</p>');
}

function profOpenPupil(id, back) {
  admSet('profBody', '<p class="subtitle">Loading...</p>');
  call('admGetPupil', { studentId: id }).then(function (r) {
    if (!r || !r.success) { admMsg('profMsg', (r && r.error) || 'Could not load the pupil.'); profGo(ADM.psub); return; }
    var p = r.pupil;
    var rows = [['Student ID', p.id], ['Class', p.className], ['Section', p.section], ['Gender', p.gender],
      ['Date of birth', p.dob ? admFmtDate(p.dob) : (p.dobOnRecord ? p.dobOnRecord + ' (as recorded)' : '')],
      ['Date joining', admFmtDate(p.dateJoining)], ['Parent/guardian names', p.parentNames], ['Parent email(s)', p.parentEmail],
      ['Phone', p.phone], ['Home address', p.address], ['Previous school', p.previousSchool]];
    var reqs = (r.requests || []).length
      ? '<h3>Admission and changes</h3><div class="admScroll"><table class="admTable"><tbody>' + r.requests.map(function (q) {
          return '<tr><td>' + admE(q.id) + '</td><td>' + admE(q.type === 'Change' ? 'Change of details' : 'Admission') + '</td><td>' + admBadge(q.status) + '</td><td>' + admE(q.submittedBy) + '<div class="admNote">' + admE(q.submittedAt) + '</div></td></tr>';
        }).join('') + '</tbody></table></div>' : '';
    var action = '';
    if (r.canRequestChange) {
      action = r.openChange
        ? '<p class="admNote">Change ' + admE(r.openChange.id) + ' is ' + admE(r.openChange.status.toLowerCase()) + '. Open it in Admissions to edit it.</p>'
        : '<div class="admActions"><button type="button" data-prof-change="' + admE(p.id) + '">Request a change to these details</button></div>';
    }
    ADM.lastPupil = p;
    admSet('profBody',
      '<button type="button" class="linkBtn" data-prof-back="' + admE(back || '') + '">&larr; Back</button>' +
      '<div class="admCard"><h3>' + admE(p.name) + '</h3><dl class="admKV">' +
      rows.map(function (x) { return '<dt>' + admE(x[0]) + '</dt><dd>' + (x[1] ? admE(x[1]) : '<span class="admNote">—</span>') + '</dd>'; }).join('') +
      '</dl></div>' + action + reqs);
  }).catch(function () { admMsg('profMsg', 'Could not reach the server.'); });
}

function profRenderClasses() {
  var b = ADM.boot;
  if (b.profileScope === 'classes' && b.myClasses.length === 1) { profOpenClass(b.myClasses[0]); return; }
  var by = {};
  b.classes.forEach(function (c) { (by[c.section || 'Other'] = by[c.section || 'Other'] || []).push(c.name); });
  admSet('profBody', Object.keys(by).map(function (sec) {
    return '<h3>' + admE(sec) + '</h3><div class="admBar">' + by[sec].map(function (c) {
      return '<button type="button" class="admSubBtn" data-prof-class="' + admE(c) + '">' + admE(c) + '</button>';
    }).join('') + '</div>';
  }).join(''));
}

function profOpenClass(cls) {
  admSet('profBody', '<p class="subtitle">Loading...</p>');
  call('admGetClass', { className: cls }).then(function (r) {
    if (!r || !r.success) { admMsg('profMsg', (r && r.error) || 'Could not load the class.'); return; }
    var multi = !(ADM.boot.profileScope === 'classes' && ADM.boot.myClasses.length === 1);
    admSet('profBody',
      (multi ? '<button type="button" class="linkBtn" data-prof-sub="classes">&larr; All classes</button>' : '') +
      '<div class="admCard"><h3>' + admE(r.className) + '</h3><dl class="admKV">' +
      '<dt>Section</dt><dd>' + admE(r.section) + '</dd>' +
      '<dt>Pupils</dt><dd>' + r.count + ' (' + r.boys + ' boys, ' + r.girls + ' girls' + (r.count - r.boys - r.girls ? ', ' + (r.count - r.boys - r.girls) + ' not recorded' : '') + ')</dd>' +
      '<dt>Class teacher</dt><dd>' + (r.teachers.length ? admE(r.teachers.map(function (t) { return t.name + ' (' + t.role + ')'; }).join(', ')) : '<span class="admNote">None assigned</span>') + '</dd>' +
      (r.assistants.length ? '<dt>Class assistant</dt><dd>' + admE(r.assistants.join(', ')) + '</dd>' : '') +
      '</dl></div>' +
      (r.subjectTeachers.length ? '<h3>Subject teachers</h3><div class="admScroll"><table class="admTable"><tbody>' + r.subjectTeachers.map(function (t) {
        return '<tr><td>' + admE(t.name) + '</td><td>' + admE(t.subjects.join(', ')) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '') +
      (r.subjectNote ? '<p class="admNote">' + admE(r.subjectNote) + '</p>' : '') +
      '<h3>Pupils</h3><div class="admScroll"><table class="admTable"><thead><tr><th>Name</th><th>Gender</th><th>Student ID</th></tr></thead><tbody>' +
      r.pupils.map(function (p) {
        return '<tr class="admClick" data-prof-pupil="' + admE(p.id) + '" data-prof-from="class:' + admE(r.className) + '"><td>' + admE(p.name) + '</td><td>' + admE(p.gender) + '</td><td>' + admE(p.id) + '</td></tr>';
      }).join('') + '</tbody></table></div>');
  }).catch(function () { admMsg('profMsg', 'Could not reach the server.'); });
}

function profLoadTeachers() {
  admSet('profBody', '<p class="subtitle">Loading...</p>');
  call('admListTeachers').then(function (r) {
    if (!r || !r.success) { admSet('profBody', ''); admMsg('profMsg', (r && r.error) || 'Could not load teachers.'); return; }
    ADM.teachers = r.teachers;
    admSet('profBody', '<div class="admScroll"><table class="admTable"><thead><tr><th>Name</th><th>Role</th><th>Form class</th></tr></thead><tbody>' +
      r.teachers.map(function (t) {
        return '<tr class="admClick" data-prof-teacher="' + admE(t.email) + '"><td>' + admE(t.name) + '</td><td>' + admE(t.role) + '</td><td>' + admE(t.homeClass) + '</td></tr>';
      }).join('') + '</tbody></table></div>');
  }).catch(function () { admMsg('profMsg', 'Could not reach the server.'); });
}

function profOpenTeacher(email) {
  admSet('profBody', '<p class="subtitle">Loading...</p>');
  call('admGetTeacher', { teacherEmail: email }).then(function (r) {
    if (!r || !r.success) { admMsg('profMsg', (r && r.error) || 'Could not load the teacher.'); profLoadTeachers(); return; }
    var t = r.teacher;
    var subj = {};
    (t.subjects || []).forEach(function (s) { (subj[s.subject] = subj[s.subject] || []).push(s.className); });
    admSet('profBody',
      '<button type="button" class="linkBtn" data-prof-sub="teachers">&larr; All teachers</button>' +
      '<div class="admCard"><h3>' + admE(t.name) + '</h3><dl class="admKV">' +
      '<dt>Role</dt><dd>' + admE(t.role) + '</dd><dt>Email</dt><dd>' + admE(t.email) + '</dd>' +
      '<dt>Form class</dt><dd>' + (t.formClass ? admE(t.formClass) : '<span class="admNote">—</span>') + '</dd>' +
      '<dt>Classes</dt><dd>' + (t.classes ? admE(t.classes) : '<span class="admNote">—</span>') + '</dd>' +
      '<dt>Logs Spark Points</dt><dd>' + (t.logsPoints ? 'Yes' : 'No') + '</dd>' +
      '<dt>Subjects</dt><dd>' + (Object.keys(subj).length ? Object.keys(subj).map(function (s) { return admE(s) + ' <span class="admNote">(' + admE(subj[s].join(', ')) + ')</span>'; }).join('<br>') : '<span class="admNote">None listed in Results</span>') + '</dd>' +
      '</dl>' + (t.subjectNote ? '<p class="admNote">' + admE(t.subjectNote) + '</p>' : '') + '</div>');
  }).catch(function () { admMsg('profMsg', 'Could not reach the server.'); });
}

function profOnClick(e) {
  var t = e.target.closest('[data-prof-sub],[data-prof-pupil],[data-prof-class],[data-prof-teacher],[data-prof-back],[data-prof-change]');
  if (!t) return;
  if (t.hasAttribute('data-prof-sub')) profGo(t.getAttribute('data-prof-sub'));
  else if (t.hasAttribute('data-prof-pupil')) profOpenPupil(t.getAttribute('data-prof-pupil'), t.getAttribute('data-prof-from') || '');
  else if (t.hasAttribute('data-prof-class')) profOpenClass(t.getAttribute('data-prof-class'));
  else if (t.hasAttribute('data-prof-teacher')) profOpenTeacher(t.getAttribute('data-prof-teacher'));
  else if (t.hasAttribute('data-prof-back')) {
    var from = t.getAttribute('data-prof-back');
    if (/^class:/.test(from)) profOpenClass(from.slice(6)); else profGo('pupils');
  } else if (t.hasAttribute('data-prof-change')) {
    var p = ADM.lastPupil; if (!p) return;
    admSwitchToAdmissions();
    ADM.sub = 'change'; admMark(); admMsg('admMsg', '');
    admRenderForm({ type: 'Change', studentId: p.id, pupil: p, values: Object.assign({}, p) });
  }
}

function profOnChange(e) {
  if (e.target.id === 'profClass') { ADM.pClass = e.target.value; profLoadPupils(); }
}
function profOnInput(e) {
  if (e.target.id === 'profSearch') { ADM.pSearch = e.target.value; profRenderPupilList(); }
}
