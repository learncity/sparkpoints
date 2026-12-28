/* Learn City — Parent Access tab (loaded after app.js and admissions.js; uses their
   call(), state, $, admE and the adm... styles).

   Sends parents their parent portal code. The Head of School, the Head of IT and
   the Bursar can send codes; only the Head of School and the Head of IT can block
   a parent or switch automatic codes on. ParentPortal.gs checks all of this
   itself. Codes go only to the parent's email and are never shown here. */
'use strict';

var PAR_ROLES = ['Head of School', 'Head of IT', 'Bursar'];
var PAR = { data: null, wired: false, busy: false, show: 'none', cls: '', q: '', sort: 'class', page: 0, picked: {} };
var PAR_PAGE = 50;
var PAR_STATES = {
  none: ['withdrawn', 'Not invited'], invited: ['pending', 'Invited'], active: ['approved', 'Using the portal'],
  blocked: ['returned', 'Blocked'], unsure: ['returned', 'Email may not have gone'], gone: ['withdrawn', 'No longer on a pupil’s record']
};

(function () {
  var el = document.createElement('style');
  el.textContent =
    '.parChips{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 14px}' +
    '#parentsTab .parChips button{width:auto;margin:0;min-height:44px;padding:8px 14px;border:1px solid #CBD5E1;border-radius:10px;background:#fff;color:#1E293B;font-size:14px;font-weight:600;box-shadow:none}' +
    '#parentsTab .parChips button b{margin-left:6px;font-variant-numeric:tabular-nums}' +
    '#parentsTab .parChips button[aria-pressed=true]{background:#1E293B;border-color:#1E293B;color:#fff}' +
    '.parFilters{display:grid;grid-template-columns:2fr 1fr 1fr;gap:4px 16px;margin-bottom:12px}' +
    '.parTop{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;justify-content:space-between;margin:0 0 8px;font-size:14px;color:#475569}.parTop p{margin:0}' +
    '.parTop button,.parPager button{width:auto!important;margin:0!important}' +
    '.parTable{width:100%;border-collapse:collapse;font-size:14px;border:1px solid #E2E8F0}' +
    '.parTable th{white-space:nowrap}.parTable td{vertical-align:top;overflow-wrap:anywhere}' +
    '.parTable tbody tr:nth-child(even){background:#F8FAFC}.parTable tbody tr.on{background:#EEF2FF}' +
    '.parTable .sn{width:44px;text-align:right;font-variant-numeric:tabular-nums;color:#64748B}.parTable th.sn{color:#fff}' +
    '.parTable .tk{width:40px;padding-right:0}.parTable .tk input{margin:0;display:block}' +
    '.parTable .em{font-weight:600}.parTable .dt{white-space:nowrap}' +
    '.parTable .kd{min-width:262px;overflow-wrap:break-word}' +
    '.parKid{display:grid;grid-template-columns:minmax(0,1fr) 92px;gap:0 10px}.parKid+.parKid{margin-top:6px}' +
    '.parFlag{color:#92400E;font-size:13px;margin-top:4px}' +
    '.parActs{display:flex;flex-direction:column;gap:6px;align-items:stretch}.parTable .admBadge{white-space:normal;overflow-wrap:normal}.parTable th,.parTable td{padding-left:10px;padding-right:10px}#parentsTab .parActs button{margin:0;width:auto;min-height:36px;padding:4px 10px;font-size:13px;white-space:nowrap}' +
    '.parPager{display:flex;gap:12px;align-items:center;justify-content:center;margin:12px 0;font-size:14px}' +
    '.parBar{position:sticky;bottom:0;z-index:2;background:#fff;border-top:2px solid #1E293B;padding:10px 0;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin-top:8px}' +
    '#parentsTab .parBar button{margin:0;width:auto}.parAuto{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between}.parAuto button{margin:0;width:auto}' +
    '#parentsTab details{margin-top:14px}' +
    '@media (max-width:900px){.parFilters{grid-template-columns:1fr 1fr}.parFilters>:first-child{grid-column:1/-1}' +
    '.parList{border:0}.parList,.parList tbody{display:block}.parList thead{display:none}' +
    '.parList tr{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:6px 8px;padding:12px;border:1px solid #E2E8F0;border-radius:10px;margin-bottom:8px;background:#fff!important}.parList tr.on{background:#EEF2FF!important}' +
    '.parList td{display:block;padding:0;border:0;grid-column:2/-1}.parList td:empty{display:none}' +
    '.parList .sn{grid-column:1;grid-row:1;width:auto;text-align:left}.parList .em{grid-column:2;grid-row:1}.parList .tk{grid-column:3;grid-row:1;width:auto}' +
    '.parList .kd{min-width:0}.parList .parActs{flex-direction:row}.parList [data-h]::before{content:attr(data-h) ": ";color:#64748B}}';
  document.head.appendChild(el);
})();

function parShowTab() {
  if ($('parentsTabBtn')) $('parentsTabBtn').classList.toggle('hidden', PAR_ROLES.indexOf(state.role) === -1);
}

function parOpenTab() {
  if (!PAR.wired) {
    PAR.wired = true;
    $('parentsTab').addEventListener('click', parClick);
    $('parentsTab').addEventListener('change', parChange);
    $('parentsTab').addEventListener('input', function (e) { if (e.target.id === 'parSearch') { PAR.q = e.target.value; PAR.page = 0; parList(); } });
  }
  if (PAR.busy) return;
  $('parentsTab').innerHTML = '<p class="subtitle">Checking the parent list against the school roll. This can take a few seconds.</p>';
  parLoad(true);
}

function parLoad(refresh, note) {
  return call('parent.staffAccess', { refresh: !!refresh }).then(function (r) {
    if (!r || !r.success) { $('parentsTab').innerHTML = '<p class="error">' + admE((r && r.error) || 'Could not load the parent list.') + '</p>'; return; }
    PAR.data = r; PAR.picked = {};
    parShell(note);
  }).catch(function () { $('parentsTab').innerHTML = '<p class="error">Could not reach the server. Open the tab again to retry.</p>'; });
}

var PAR_VIEWS = [['none', 'Not invited'], ['check', 'Check first'], ['invited', 'Invited'], ['active', 'Using the portal'], ['blocked', 'Blocked'], ['all', 'Everyone']];
function parIn(p, view) {
  return view === 'all' || (view === 'check' ? !!p.check && p.state === 'none' : view === 'invited' ? p.state === 'invited' || p.state === 'unsure' : p.state === view);
}
function parCmp(a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); }
/* Classes in school order, not alphabetical (which would put JSS before Nursery). */
var PAR_ORDER = [/^cr[eè]che/i, /^pre[- ]?nursery/i, /^nursery/i, /^primary/i, /^jss/i, /^sss?/i];
function parRank(c) { for (var i = 0; i < PAR_ORDER.length; i++) if (PAR_ORDER[i].test(c)) return i; return PAR_ORDER.length; }
function parClassCmp(a, b) { return parRank(a) - parRank(b) || parCmp(a, b); }
function parDate(s) {
  var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || '');
  return m ? Number(m[3]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m[2] - 1] + ' ' + m[1] : admE(s || '');
}

function parShell(note) {
  var d = PAR.data, classes = {};
  d.parents.forEach(function (p) { p.kids.forEach(function (k) { if (k[1]) classes[k[1]] = true; }); });
  var opt = function (v, t, cur) { return '<option value="' + admE(v) + '"' + (v === cur ? ' selected' : '') + '>' + admE(t) + '</option>'; };
  $('parentsTab').innerHTML =
    '<p class="admNote">Send parents their code for the parent portal. The code goes only to the parent’s email. It is never shown here.</p>' +
    '<p id="parMsg" class="error" role="status"></p><div id="parNote">' + (note || '') + '</div>' +
    '<div class="parChips" id="parChips" role="group" aria-label="Which parents to show"></div>' +
    '<div class="parFilters"><div><label for="parSearch">Search</label><input id="parSearch" type="search" placeholder="Parent email or child’s name" value="' + admE(PAR.q) + '"></div>' +
    '<div><label for="parClass">Class</label><select id="parClass">' + opt('', 'All classes', PAR.cls) +
    Object.keys(classes).sort(parClassCmp).map(function (c) { return opt(c, c, PAR.cls); }).join('') + '</select></div>' +
    '<div><label for="parSort">Sort by</label><select id="parSort">' + [['class', 'Class'], ['child', 'Child’s name'], ['email', 'Parent email']].map(function (o) { return opt(o[0], o[1], PAR.sort); }).join('') + '</select></div></div>' +
    '<div id="parRows"></div><div id="parBar"></div>' +
    (d.fix.length ? '<details><summary>Pupil records to correct (' + d.fix.length + ')</summary><p class="admNote">These pupils have a missing or wrong parent email. Correct it from Pupil Profiles.</p>' +
      '<div class="admScroll"><table class="parTable"><thead><tr><th class="sn">S/N</th><th>Pupil</th><th>Class</th><th>What is wrong</th></tr></thead><tbody>' +
      d.fix.map(function (f, i) { return '<tr><td class="sn">' + (i + 1) + '</td><td>' + admE(f[1] || f[0]) + '</td><td>' + admE(f[2]) + '</td><td>' + admE(f[3]) + '</td></tr>'; }).join('') + '</tbody></table></div></details>' : '') +
    (d.log.length ? '<details><summary>Recent activity</summary><div class="admScroll"><table class="parTable"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Parent</th></tr></thead><tbody>' +
      d.log.map(function (l) { return '<tr><td class="dt">' + parDate(l[0]) + admE(String(l[0]).slice(10, 16)) + '</td><td>' + admE(l[1]) + '</td><td>' + admE(l[2]) + '</td><td>' + admE(l[3]) + '</td></tr>'; }).join('') + '</tbody></table></div></details>' : '') +
    '<div class="admCard parAuto" style="margin-top:14px"><div><b>Automatic codes are ' + (d.autoCodes ? 'on' : 'off') + '.</b><div class="admNote">When on, a parent gets their code as soon as a new admission they confirmed is approved, or an approved change adds their email.' +
    (d.canControl ? '' : ' The Head of School or the Head of IT can change this.') + '</div></div>' +
    (d.canControl ? '<button type="button" class="linkBtn" data-par-auto="' + (d.autoCodes ? '0' : '1') + '">Turn ' + (d.autoCodes ? 'off' : 'on') + '</button>' : '') + '</div>';
  parList();
}

function parVisible() {
  var q = PAR.q.trim().toLowerCase();
  var list = PAR.data.parents.filter(function (p) {
    if (!parIn(p, PAR.show)) return false;
    if (PAR.cls && !p.kids.some(function (k) { return k[1] === PAR.cls; })) return false;
    return !q || p.email.indexOf(q) !== -1 || p.kids.some(function (k) { return k[0].toLowerCase().indexOf(q) !== -1; });
  });
  /* A family is placed by the child in the chosen class, or else by its first child. */
  var kid = function (p) { return (PAR.cls && p.kids.filter(function (k) { return k[1] === PAR.cls; })[0]) || p.kids[0] || ['', '']; };
  return list.sort(function (a, b) {
    var x = kid(a), y = kid(b);
    return (PAR.sort === 'class' ? parClassCmp(x[1], y[1]) || parCmp(x[0], y[0]) : PAR.sort === 'child' ? parCmp(x[0], y[0]) : 0) || parCmp(a.email, b.email);
  });
}
function parReady(list) { return list.filter(function (p) { return p.state === 'none' && !p.check; }); }
function parPageOf(list) { return list.slice(PAR.page * PAR_PAGE, (PAR.page + 1) * PAR_PAGE); }

function parList() {
  var list = parVisible(), pages = Math.max(1, Math.ceil(list.length / PAR_PAGE));
  if (PAR.page >= pages) PAR.page = pages - 1;
  var first = PAR.page * PAR_PAGE, rows = parPageOf(list), can = rows.some(function (p) { return p.state === 'none'; }), ready = parReady(list);
  var sentCols = PAR.show !== 'none' && PAR.show !== 'check';
  $('parChips').innerHTML = PAR_VIEWS.map(function (v) {
    var n = PAR.data.parents.filter(function (p) { return parIn(p, v[0]); }).length;
    return '<button type="button" data-par-show="' + v[0] + '" aria-pressed="' + (PAR.show === v[0]) + '">' + v[1] + '<b>' + n + '</b></button>';
  }).join('');
  $('parRows').innerHTML = !list.length ? '<p class="subtitle">Nobody to show.</p>' :
    '<div class="parTop"><p>' + (list.length > PAR_PAGE ? 'Showing ' + (first + 1) + ' to ' + (first + rows.length) + ' of ' + list.length + ' parents' : list.length + (list.length === 1 ? ' parent' : ' parents')) + '</p>' +
    (ready.length ? '<button type="button" class="linkBtn" data-par-all="1">Tick all ' + ready.length + ' ready to invite</button>' : '') + '</div>' +
    '<table class="parTable parList"><thead><tr><th class="sn">S/N</th>' + (can ? '<th class="tk"><input type="checkbox" id="parAll" aria-label="Tick everyone on this page who is ready to invite"></th>' : '') +
    '<th>Parent email</th><th><div class="parKid"><span>Child</span><span>Class</span></div></th><th>Status</th>' + (sentCols ? '<th>Code sent</th><th>Last sign-in</th><th>Action</th>' : '') + '</tr></thead><tbody>' +
    rows.map(function (p, i) {
      var s = PAR_STATES[p.state], tick = p.state === 'none', acts = '';
      if (p.state === 'invited' || p.state === 'active' || p.state === 'unsure') acts += '<button type="button" class="linkBtn" data-par-again="' + admE(p.email) + '">New code</button>';
      if (PAR.data.canControl && p.state !== 'none' && p.state !== 'gone') acts += '<button type="button" class="linkBtn" data-par-block="' + admE(p.email) + '">' + (p.state === 'blocked' ? 'Unblock' : 'Block') + '</button>';
      return '<tr' + (PAR.picked[p.email] ? ' class="on"' : '') + '><td class="sn">' + (first + i + 1) + '</td>' +
        (can ? '<td class="tk">' + (tick ? '<input type="checkbox" data-par-pick="' + admE(p.email) + '" aria-label="Invite ' + admE(p.email) + '"' + (PAR.picked[p.email] ? ' checked' : '') + '>' : '') + '</td>' : '') +
        '<td class="em">' + admE(p.email) + '</td>' +
        '<td class="kd">' + p.kids.map(function (k) { return '<div class="parKid"><span>' + admE(k[0]) + '</span><span>' + admE(k[1]) + '</span></div>'; }).join('') + '</td>' +
        '<td>' + (tick && p.check ? '<span class="admBadge admB-pending">Check first</span><div class="parFlag">' + admE(p.check) + '</div>' : '<span class="admBadge admB-' + s[0] + '">' + admE(tick && !sentCols ? 'Ready' : s[1]) + '</span>') + '</td>' +
        (sentCols ? '<td class="dt"' + (p.invited ? ' data-h="Code sent"' : '') + '>' + parDate(p.invited) + '</td><td class="dt"' + (p.last ? ' data-h="Last sign-in"' : '') + '>' + parDate(p.last) + '</td><td>' + (acts ? '<div class="parActs">' + acts + '</div>' : '') + '</td>' : '') + '</tr>';
    }).join('') + '</tbody></table>' +
    (pages > 1 ? '<div class="parPager"><button type="button" class="linkBtn" data-par-page="-1"' + (PAR.page ? '' : ' disabled') + '>Previous</button><span>Page ' + (PAR.page + 1) + ' of ' + pages + '</span><button type="button" class="linkBtn" data-par-page="1"' + (PAR.page < pages - 1 ? '' : ' disabled') + '>Next</button></div>' : '');
  parBar();
}

function parMarks() {
  document.querySelectorAll('#parRows [data-par-pick]').forEach(function (x) {
    x.checked = !!PAR.picked[x.getAttribute('data-par-pick')];
    x.closest('tr').classList.toggle('on', x.checked);
  });
}

function parPicked() { return PAR.data.parents.filter(function (p) { return PAR.picked[p.email] && p.state === 'none'; }); }
function parBar() {
  var n = parPicked().length, page = parReady(parPageOf(parVisible())), all = $('parAll');
  if (all) { all.checked = page.length > 0 && page.every(function (p) { return PAR.picked[p.email]; }); all.disabled = !page.length; }
  $('parBar').innerHTML = n ? '<div class="parBar"><button type="button" data-par-send="1">Send ' + n + (n === 1 ? ' invite' : ' invites') + '</button><button type="button" class="linkBtn" data-par-clear="1">Clear</button>' +
    '<span class="admNote">' + PAR.data.emailsLeft + ' emails left today for the whole school</span></div>' :
    all ? '<p class="admNote">Tick the parents to invite. The Send button then appears here.</p>' : '';
}
/* A doubtful address is never ticked in bulk: it needs its own tick. */
function parPickAll(list, on) {
  parReady(list).forEach(function (p) { if (on) PAR.picked[p.email] = true; else delete PAR.picked[p.email]; });
  parMarks(); parBar();
}

function parChange(e) {
  var t = e.target;
  if (t.id === 'parClass') { PAR.cls = t.value; PAR.page = 0; parList(); }
  else if (t.id === 'parSort') { PAR.sort = t.value; PAR.page = 0; parList(); }
  else if (t.id === 'parAll') parPickAll(parPageOf(parVisible()), t.checked);
  else if (t.hasAttribute('data-par-pick')) {
    var e2 = t.getAttribute('data-par-pick');
    if (t.checked) PAR.picked[e2] = true; else delete PAR.picked[e2];
    parMarks(); parBar();
  }
}

function parLock(on) { PAR.busy = on; document.querySelectorAll('#parentsTab button, #parentsTab input, #parentsTab select').forEach(function (x) { x.disabled = on; }); }
function parFail(r) { parLock(false); admMsg('parMsg', (r && r.error) || 'That did not work.'); }

/* Sends in small groups so a long list never runs out of time half-way. */
function parSend() {
  var list = parPicked(), odd = list.filter(function (p) { return p.check; });
  if (!list.length || PAR.busy) return;
  if (list.length > PAR.data.emailsLeft) { admMsg('parMsg', 'Only ' + PAR.data.emailsLeft + ' emails can still be sent today. Tick fewer parents and send the rest tomorrow.'); return; }
  if (!confirm('Send a parent portal code to ' + list.length + (list.length === 1 ? ' parent?' : ' parents?') +
    '\nEach one will see their child’s results, fees, points and homework.' +
    (odd.length ? '\n\nThese need care. Send only if you are sure they are right:\n' + odd.map(function (p) { return p.email + ' (' + p.check + ')'; }).join('\n') : ''))) return;
  var todo = list.map(function (p) { return p.email; }), ok = odd.map(function (p) { return p.email; }), sent = 0, not = [];
  parLock(true);
  var finish = function (stopped) {
    PAR.busy = false;
    parLoad(false, (sent ? '<div class="admOk"><b>' + sent + (sent === 1 ? ' invite' : ' invites') + ' sent.</b></div>' : '') +
      (stopped ? '<div class="admWarn">' + admE(stopped) + '</div>' : '') +
      (not.length ? '<div class="admWarn"><b>Not sent:</b>' + not.map(function (x) { return '<div>' + admE(x[0]) + ': ' + admE(x[1]) + '</div>'; }).join('') + '</div>' : ''));
  };
  var next = function () {
    if (!todo.length) { finish(); return; }
    admMsg('parMsg', 'Sending ' + (sent + not.length) + ' of ' + list.length + '. Please keep this page open.', true);
    call('parent.staffInvite', { emails: todo.splice(0, PAR.data.batch), checked: ok }).then(function (r) {
      if (!r || !r.success) { finish((r && r.error) || 'The rest were not sent.'); return; }
      sent += r.sent.length; not = not.concat(r.notSent);
      next();
    }).catch(function () { finish('The connection dropped. The list below shows who has been sent a code. Send the rest again.'); });
  };
  next();
}

function parClick(e) {
  var t = e.target.closest('[data-par-show],[data-par-page],[data-par-all],[data-par-send],[data-par-clear],[data-par-again],[data-par-block],[data-par-auto]');
  if (!t || PAR.busy) return;
  var email;
  if (t.hasAttribute('data-par-show')) {
    PAR.show = t.getAttribute('data-par-show'); PAR.page = 0; parList();
    document.querySelector('[data-par-show="' + PAR.show + '"]').focus();
  } else if (t.hasAttribute('data-par-page')) {
    PAR.page += Number(t.getAttribute('data-par-page')); parList(); $('parRows').scrollIntoView();
  } else if (t.hasAttribute('data-par-all')) parPickAll(parVisible(), true);
  else if (t.hasAttribute('data-par-send')) parSend();
  else if (t.hasAttribute('data-par-clear')) { PAR.picked = {}; parList(); }
  else if (t.hasAttribute('data-par-again')) {
    email = t.getAttribute('data-par-again');
    if (!confirm('Send a new code to ' + email + '? Their present code works until they use the new one.')) return;
    parLock(true); admMsg('parMsg', 'Sending...', true);
    call('parent.staffInvite', { emails: [email], again: true }).then(function (r) {
      if (!r || !r.success) { parFail(r); return; }
      PAR.busy = false;
      parLoad(false, r.sent.length ? '<div class="admOk">A new code was sent to ' + admE(email) + '.</div>' : '<div class="admWarn">Not sent: ' + admE(r.notSent[0][1]) + '</div>');
    }).catch(function () { parFail({ error: 'Could not reach the server.' }); });
  } else if (t.hasAttribute('data-par-block')) {
    email = t.getAttribute('data-par-block');
    var on = t.textContent === 'Block';
    if (!confirm(on ? 'Block ' + email + '? They are signed out at once and cannot sign in.' : 'Unblock ' + email + '? Their old code stays dead, so you will need to invite them again.')) return;
    parLock(true); admMsg('parMsg', 'Saving...', true);
    call('parent.staffBlock', { parentEmail: email, block: on }).then(function (r) {
      if (!r || !r.success) { parFail(r); return; }
      PAR.busy = false;
      parLoad(false, '<div class="admOk">' + admE(email) + (on ? ' is blocked.' : ' is unblocked. Find them under Not invited to send a new code.') + '</div>');
    }).catch(function () { parFail({ error: 'Could not reach the server.' }); });
  } else {
    var turnOn = t.getAttribute('data-par-auto') === '1';
    if (!confirm(turnOn ? 'Turn automatic codes on? From now on, parents who confirm their details get a code as soon as the admission is approved.' : 'Turn automatic codes off?')) return;
    parLock(true);
    call('parent.staffAuto', { on: turnOn }).then(function (r) {
      if (!r || !r.success) { parFail(r); return; }
      PAR.busy = false;
      parLoad(false);
    }).catch(function () { parFail({ error: 'Could not reach the server.' }); });
  }
}
