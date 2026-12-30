/* Spark Points "Escalations" tab (Escalations.gs). Uses $, call and escapeHtml
   from app.js, and rptE, rptTable and rptOption from reports.js. */
'use strict';

const esc = { status: 'Open', seq: 0 };

function escOpenTab() {
  if (!$('escalationsTab').dataset.ready) escBuild();
  escLoadList();
}

function escBuild() {
  $('escalationsTab').dataset.ready = '1';
  $('escalationsTab').innerHTML =
    '<div class="rptViews" role="group" aria-label="Which cases">' +
      '<button type="button" class="smallBtn" data-status="Open">Open</button>' +
      '<button type="button" class="smallBtn" data-status="Closed">Closed</button>' +
    '</div>' +
    '<p class="error" id="escError" role="alert"></p>' +
    '<div id="escOut" aria-live="polite"></div>';
  $('escalationsTab').querySelectorAll('[data-status]').forEach(function (b) {
    b.addEventListener('click', function () { esc.status = b.getAttribute('data-status'); escLoadList(); });
  });
}

/* Numbered requests, so a slow reply cannot overwrite a newer choice. */
function escAsk(action, extra, done, keep) {
  const mine = ++esc.seq;
  $('escError').textContent = '';
  if (!keep) $('escOut').innerHTML = '<p class="subtitle">Loading...</p>';
  call(action, extra).then(function (r) {
    if (mine !== esc.seq) return;
    if (!r || !r.success) {
      if (!keep) $('escOut').innerHTML = '';
      else escButtons(false);
      $('escError').textContent = (r && r.error) || 'Could not load escalations.';
      return;
    }
    done(r);
  }).catch(function () {
    if (mine !== esc.seq) return;
    if (!keep) $('escOut').innerHTML = '';
    else escButtons(false);
    $('escError').textContent = keep ? 'Could not reach the server. Open the case again to see whether it saved.' : 'Could not reach the server.';
  });
}

function escButtons(disabled) {
  $('escOut').querySelectorAll('button').forEach(function (b) { b.disabled = disabled; });
}

function escTab(status) {
  $('escalationsTab').querySelectorAll('[data-status]').forEach(function (b) {
    const on = b.getAttribute('data-status') === status;
    b.classList.toggle('rptOn', on);
    b.setAttribute('aria-pressed', on);
  });
}

function escLoadList() {
  escTab(esc.status);
  escAsk('escList', { status: esc.status }, escRenderList);
}

function escRenderList(r) {
  if (!r.ready) { $('escOut').innerHTML = '<p class="subtitle">Escalations are not switched on yet.</p>'; return; }
  const closed = esc.status === 'Closed';
  const head = ['Pupil', 'Class', 'Level', 'Why', 'Opened'].concat(closed ? ['Closed', 'By', 'Reason'] : ['Days open', 'Last action']);
  $('escOut').innerHTML =
    '<p class="subtitle">' + rptE(r.open + ' open, ' + r.overdue + ' overdue. Tap a name to open the case.') + '</p>' +
    rptTable(head, r.cases.map(function (c) {
      return ['<button type="button" class="smallBtn linkName" data-case="' + rptE(c.id) + '">' + rptE(c.name) + '</button>' +
          (c.overdue ? ' <strong>Overdue</strong>' : ''), rptE(c.className), rptE(c.level), rptE(c.reason), rptE(c.opened)]
        .concat(closed ? [rptE(c.closedOn), rptE(c.closedBy), rptE(c.closeReason)] : [rptE(c.daysOpen), rptE(c.lastAction)]);
    }), closed ? 'No closed cases.' : 'No open cases.');
  $('escOut').querySelectorAll('[data-case]').forEach(function (b, i) {
    if (r.cases[i].overdue) b.closest('tr').classList.add('escLate');
    b.addEventListener('click', function () { escAsk('escCase', { caseId: b.getAttribute('data-case') }, escRenderCase); });
  });
}

function escRenderCase(r) {
  const c = r.item;
  const limit = c.level === 5 ? 'Act the same day' : 'Act within ' + c.limit + ' school days';
  let html = '<button type="button" class="smallBtn" id="escBack">Back to the list</button>' +
    '<h2>' + rptE(c.name) + '</h2>' +
    '<p class="subtitle">' + rptE(c.className + ' · Level ' + c.level + ' · ' + c.reason + ' · ' + c.term) + '</p>' +
    '<p class="subtitle">' + rptE('Opened ' + c.opened + ' · ' + c.status + ' · ' + limit) + '</p>' +
    (c.overdue ? '<p class="rptFlag">Overdue: nothing has been recorded in the time allowed.</p>' : '') +
    (c.status === 'Closed' ? '<p><strong>' + rptE('Closed by ' + c.closedBy + ' on ' + c.closedOn) + '</strong><br>' + rptE(c.closeReason) + '</p>' : '') +
    '<h3>What has been done</h3>' + rptTable(['Date', 'What', 'Note', 'By'], r.actions.map(function (a) {
      return [rptE(a.date + ' ' + a.time), rptE(a.type), rptE(a.note), rptE(a.by === 'System' ? 'Spark Points' : a.by + ' (' + a.role + ')')];
    }), 'Nothing recorded yet.');
  if (r.canAct) {
    html += '<h3>Add an action</h3><div class="escForm">' +
      '<div><label for="escType">What was done</label><select id="escType"></select></div>' +
      '<div><label for="escNote">Note (do not name another child)</label><textarea id="escNote" maxlength="1000"></textarea></div>' +
      '<div><button type="button" class="smallBtn" id="escAdd">Add action</button></div></div>';
  }
  if (r.canClose) {
    html += '<h3>Close this case</h3><div class="escForm">' +
      '<div><label for="escReason">Reason for closing</label><textarea id="escReason" maxlength="1000"></textarea></div>' +
      '<div><button type="button" class="smallBtn" id="escCloseBtn">Close case</button></div></div>';
  }
  $('escOut').innerHTML = html;
  $('escBack').addEventListener('click', escLoadList);
  if (r.canAct) {
    $('escType').appendChild(rptOption('', 'Choose...'));
    r.types.forEach(function (t) { $('escType').appendChild(rptOption(t, t)); });
    $('escAdd').addEventListener('click', function () {
      const ask = { caseId: c.id, type: $('escType').value, note: $('escNote').value.trim() };
      if (!ask.type || ask.note.length < 10) { $('escError').textContent = 'Choose what was done and write at least 10 characters.'; return; }
      escButtons(true);
      escAsk('escAct', ask, escRenderCase, true);
    });
  }
  if (r.canClose) {
    $('escCloseBtn').addEventListener('click', function () {
      const reason = $('escReason').value.trim();
      if (reason.length < 10) { $('escError').textContent = 'Give the reason for closing (at least 10 characters).'; return; }
      if (!window.confirm('Close this case for ' + c.name + '?')) return;
      escButtons(true);
      escAsk('escClose', { caseId: c.id, reason: reason }, escRenderCase, true);
    });
  }
}
