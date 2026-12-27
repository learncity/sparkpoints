/* Learn City — Parent Access tab (loaded after app.js and admissions.js; uses their
   call(), state, $, admE and the adm... styles).

   Sends parents their parent portal code. The Head of School, the Head of IT and
   the Bursar can send codes; only the Head of School and the Head of IT can block
   a parent or switch automatic codes on. ParentPortal.gs checks all of this
   itself. Codes go only to the parent's email and are never shown here. */
'use strict';

var PAR_ROLES = ['Head of School', 'Head of IT', 'Bursar'];
var PAR = { data: null, wired: false, busy: false, show: 'none', cls: '', q: '', picked: {} };
var PAR_STATES = {
  none: ['withdrawn', 'Not invited'], invited: ['pending', 'Invited, not signed in'], active: ['approved', 'Using the portal'],
  blocked: ['returned', 'Blocked'], unsure: ['returned', 'Email may not have gone'], gone: ['withdrawn', 'No longer on a pupil’s record']
};

(function () {
  var el = document.createElement('style');
  el.textContent = '.parRow{display:grid;grid-template-columns:32px minmax(0,1.3fr) minmax(0,1.2fr) auto;gap:4px 12px;align-items:center;padding:10px 0;border-bottom:1px solid #E2E8F0;font-size:15px}' +
    '.parRow.noTick{grid-template-columns:minmax(0,1.3fr) minmax(0,1.2fr) auto}.parRow>*{min-width:0;overflow-wrap:anywhere}' +
    '.parRow input[type=checkbox]{margin:0}.parActs{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;align-items:center}' +
    '.parActs button{margin:0!important;width:auto;padding:0 12px!important;font-size:14px!important}' +
    '.parFlag{color:#92400E;font-size:13px}.parBar{position:sticky;bottom:0;background:#fff;border-top:2px solid #1E293B;padding:10px 0;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin-top:8px}' +
    '.parBar button{margin:0;width:auto}.parFilters{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:4px 16px}' +
    '.parSum{display:flex;flex-wrap:wrap;gap:6px 22px;margin:0 0 6px;font-size:15px}.parSum b{font-size:20px}' +
    '@media (max-width:640px){.parRow,.parRow.noTick{grid-template-columns:32px minmax(0,1fr)}.parRow.noTick{grid-template-columns:minmax(0,1fr)}.parRow:not(.noTick)>*:nth-child(n+3){grid-column:2}.parActs{justify-content:flex-start}}';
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
    $('parentsTab').addEventListener('input', function (e) { if (e.target.id === 'parSearch') { PAR.q = e.target.value; parList(); } });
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

function parShell(note) {
  var d = PAR.data, n = {};
  d.parents.forEach(function (p) { n[p.state] = (n[p.state] || 0) + 1; });
  var classes = {};
  d.parents.forEach(function (p) { p.kids.forEach(function (k) { classes[k[1]] = true; }); });
  var opt = function (v, t, cur) { return '<option value="' + admE(v) + '"' + (v === cur ? ' selected' : '') + '>' + admE(t) + '</option>'; };
  $('parentsTab').innerHTML =
    '<p class="admNote">Send parents their code for the parent portal. The code goes only to the parent’s email. It is never shown here.</p>' +
    '<p id="parMsg" class="error" role="status"></p><div id="parNote">' + (note || '') + '</div>' +
    '<div class="parSum"><span><b>' + (n.none || 0) + '</b> not invited</span><span><b>' + ((n.invited || 0) + (n.unsure || 0)) + '</b> invited</span><span><b>' + (n.active || 0) + '</b> using it</span>' +
    (n.blocked ? '<span><b>' + n.blocked + '</b> blocked</span>' : '') + '</div>' +
    '<div class="parFilters"><div><label for="parShow">Show</label><select id="parShow">' +
    [['none', 'Not invited'], ['check', 'Needs checking'], ['invited', 'Invited, not signed in'], ['active', 'Using the portal'], ['blocked', 'Blocked'], ['all', 'Everyone']].map(function (o) { return opt(o[0], o[1], PAR.show); }).join('') +
    '</select></div><div><label for="parClass">Class</label><select id="parClass">' + opt('', 'All classes', PAR.cls) +
    Object.keys(classes).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); }).map(function (c) { return opt(c, c, PAR.cls); }).join('') +
    '</select></div><div><label for="parSearch">Search</label><input id="parSearch" type="search" placeholder="Parent email or child" value="' + admE(PAR.q) + '"></div></div>' +
    '<div id="parRows"></div><div id="parBar"></div>' +
    (d.fix.length ? '<details><summary>Pupil records to correct (' + d.fix.length + ')</summary><p class="admNote">These pupils have a missing or wrong parent email. Correct it from Pupil Profiles.</p><ul class="admHist">' +
      d.fix.map(function (f) { return '<li>' + admE([f[1] || f[0], f[2]].filter(Boolean).join(', ')) + ': ' + admE(f[3]) + '</li>'; }).join('') + '</ul></details>' : '') +
    '<div class="admCard" style="margin-top:14px"><h3>New admissions</h3><p class="admNote">When this is on, a parent who has confirmed the details gets their code as soon as the admission is approved.</p>' +
    '<p><b>Automatic codes are ' + (d.autoCodes ? 'on' : 'off') + '.</b></p>' +
    (d.canControl ? '<button type="button" class="linkBtn" data-par-auto="' + (d.autoCodes ? '0' : '1') + '">Turn ' + (d.autoCodes ? 'off' : 'on') + '</button>' : '<p class="admNote">The Head of School or the Head of IT can change this.</p>') + '</div>' +
    (d.log.length ? '<details><summary>Recent activity</summary><ul class="admHist">' + d.log.map(function (l) { return '<li>' + admE(l[0]) + ' · ' + admE(l[1]) + ': ' + admE(l[2]) + (l[3] ? ' · ' + admE(l[3]) : '') + '</li>'; }).join('') + '</ul></details>' : '');
  parList();
}

function parVisible() {
  var q = PAR.q.trim().toLowerCase();
  return PAR.data.parents.filter(function (p) {
    if (PAR.show === 'check' ? !(p.check && p.state === 'none') : PAR.show === 'invited' ? (p.state !== 'invited' && p.state !== 'unsure') : PAR.show !== 'all' && p.state !== PAR.show) return false;
    if (PAR.cls && !p.kids.some(function (k) { return k[1] === PAR.cls; })) return false;
    return !q || p.email.indexOf(q) !== -1 || p.kids.some(function (k) { return k[0].toLowerCase().indexOf(q) !== -1; });
  });
}

function parList() {
  var list = parVisible(), can = list.some(function (p) { return p.state === 'none'; });
  $('parRows').innerHTML = !list.length ? '<p class="subtitle">Nobody to show.</p>' :
    (list.some(function (p) { return p.state === 'none' && !p.check; }) ? '<label class="check"><input type="checkbox" id="parAll"> Tick everyone shown who is ready to invite</label>' : '') +
    list.map(function (p) {
      var s = PAR_STATES[p.state], tick = p.state === 'none', acts = '';
      if (p.state === 'invited' || p.state === 'active' || p.state === 'unsure') acts += '<button type="button" class="linkBtn" data-par-again="' + admE(p.email) + '">Send new code</button>';
      if (PAR.data.canControl && p.state !== 'none' && p.state !== 'gone') acts += '<button type="button" class="linkBtn" data-par-block="' + admE(p.email) + '">' + (p.state === 'blocked' ? 'Unblock' : 'Block') + '</button>';
      return '<div class="parRow' + (can ? '' : ' noTick') + '">' +
        (can ? '<span>' + (tick ? '<input type="checkbox" data-par-pick="' + admE(p.email) + '" aria-label="Invite ' + admE(p.email) + '"' + (PAR.picked[p.email] ? ' checked' : '') + '>' : '') + '</span>' : '') +
        '<div><b>' + admE(p.email) + '</b>' + (p.check && tick ? '<div class="parFlag">Check first: ' + admE(p.check) + '</div>' : '') + '</div>' +
        '<div>' + p.kids.map(function (k) { return admE(k[0]) + ' <span class="admNote">' + admE(k[1]) + '</span>'; }).join('<br>') + '</div>' +
        '<div class="parActs"><span><span class="admBadge admB-' + s[0] + '">' + admE(s[1]) + '</span>' +
        (p.last ? '<div class="admNote">Last seen ' + admE(p.last.slice(0, 10)) + '</div>' : p.invited ? '<div class="admNote">Sent ' + admE(p.invited.slice(0, 10)) + '</div>' : '') + '</span>' + acts + '</div></div>';
    }).join('');
  parBar();
}

function parPicked() { return PAR.data.parents.filter(function (p) { return PAR.picked[p.email] && p.state === 'none'; }); }
function parBar() {
  var n = parPicked().length;
  $('parBar').innerHTML = n ? '<div class="parBar"><button type="button" data-par-send="1">Send ' + n + (n === 1 ? ' invite' : ' invites') + '</button><button type="button" class="linkBtn" data-par-clear="1">Clear</button>' +
    '<span class="admNote">' + PAR.data.emailsLeft + ' emails left today for the whole school</span></div>' : '';
}

function parChange(e) {
  var t = e.target;
  if (t.id === 'parShow') { PAR.show = t.value; parList(); }
  else if (t.id === 'parClass') { PAR.cls = t.value; parList(); }
  else if (t.id === 'parAll') {
    /* A doubtful address is never ticked by this: it needs its own tick. */
    parVisible().forEach(function (p) { if (p.state === 'none' && !p.check) { if (t.checked) PAR.picked[p.email] = true; else delete PAR.picked[p.email]; } });
    document.querySelectorAll('[data-par-pick]').forEach(function (x) { x.checked = !!PAR.picked[x.getAttribute('data-par-pick')]; });
    parBar();
  } else if (t.hasAttribute('data-par-pick')) {
    var e2 = t.getAttribute('data-par-pick');
    if (t.checked) PAR.picked[e2] = true; else delete PAR.picked[e2];
    parBar();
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
  var t = e.target.closest('[data-par-send],[data-par-clear],[data-par-again],[data-par-block],[data-par-auto]');
  if (!t || PAR.busy) return;
  var email;
  if (t.hasAttribute('data-par-send')) parSend();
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
