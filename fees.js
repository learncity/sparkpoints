/* Learn City — Fees tab (loaded after app.js; uses its call(), state, $ and escapeHtml).
   Bursar: view + edit. Head of IT / Governors / Head of School: view only.
   The server decides who may do what; this file only hides buttons that would be refused. */
'use strict';

var FIN = {
  sub: 'overview', session: '', term: '', canEdit: false, sessions: [],
  overview: null, students: [], filter: { query: '', className: '', owingOnly: false, status: '' },
  ledger: null, report: null, reportRange: null, schedule: null, wired: false,
  chargePreview: null, resetPreview: null, newPupils: null, invList: null, invSendPlan: null, sending: false,
  awards: null, awardSession: '', ledgerInvoice: null
};

function finMoney(n) {
  n = Number(n) || 0;
  var s = (Math.round(Math.abs(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return (n < 0 ? '-' : '') + '₦' + s;
}
function finPct(a, b) { return b > 0 ? Math.round((a / b) * 100) + '%' : '0%'; }
function finTodayStr() {
  var d = new Date();
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function finCsvCell(v) {
  var s = String(v === null || v === undefined ? '' : v);
  if (typeof v === 'number') return s;            // numbers stay numbers, credits (negatives) included
  if (/^[=+\-@]/.test(s)) s = "'" + s;           // stop a name or note being read as a spreadsheet formula
  return '"' + s.replace(/"/g, '""') + '"';
}
function finDownloadCsv(name, head, rows) {
  var lines = [head.map(finCsvCell).join(',')];
  rows.forEach(function (r) { lines.push(r.map(finCsvCell).join(',')); });
  var blob = new Blob([lines.join('\n')], { type: 'text/csv' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name + '_' + finTodayStr() + '.csv';
  a.click();
}
function finMsg(text, good) {
  var el = $('finMsg'); if (!el) return;
  el.textContent = text || '';
  el.className = good ? 'success' : 'error';
}
function finSet(id, html) { var el = $(id); if (el) el.innerHTML = html; }

/* ---------- entry ---------- */

function initFeesTab() {
  FIN.canEdit = state.role === 'Bursar';
  $('feesTabBtn').classList.remove('hidden');
  if (!FIN.wired) {
    FIN.wired = true;
    $('feesTab').addEventListener('click', finOnClick);
    $('feesTab').addEventListener('change', finOnChange);
    $('feesTab').addEventListener('input', finOnInput);
  }
  finBuildShell();
  finLoadOverview();
}

function finBuildShell() {
  var subs = [['overview', 'Overview'], ['students', 'Students'], ['invoices', 'Invoices'], ['services', 'Optional services'], ['awards', 'Scholarships'], ['report', 'Reports'],
    ['schedule', FIN.canEdit ? 'New term' : 'Fee schedule']];
  /* Payroll (payroll.js): Bursar, Head of IT and Head of School only. */
  if (typeof payAllowed === 'function' && payAllowed()) subs.push(['payroll', 'Payroll']);
  $('feesTab').innerHTML =
    '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:8px">' +
    '<strong id="finTermLabel">Fees</strong>' +
    '<span style="padding:2px 10px;border-radius:12px;font-size:13px;' + (FIN.canEdit ? 'background:#ECFDF5;color:#047857;border:1px solid #6EE7B7' : 'background:#EEF2FF;color:#4338CA;border:1px solid #C7D2FE') + '">' +
    (FIN.canEdit ? 'Bursar — can edit fees' : state.role === 'Head of IT' ? 'Fees: view only, can send invoices' : 'Fees: view only') + '</span></div>' +
    '<div id="finSubBar" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">' +
    subs.map(function (s) { return '<button type="button" class="finSubBtn" data-fin-sub="' + s[0] + '">' + s[1] + '</button>'; }).join('') + '</div>' +
    '<p id="finMsg" class="error"></p><div id="finConfirm"></div><div id="finBody"><p class="subtitle">Loading...</p></div>';
  finMarkSub();
}
function finMarkSub() {
  document.querySelectorAll('.finSubBtn').forEach(function (b) {
    var on = b.getAttribute('data-fin-sub') === FIN.sub;
    b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'true' : 'false');
  });
}
function finShowSub(name) {
  /* Leaving a payroll month with unsaved figures asks first. */
  if (FIN.sub === 'payroll' && name !== 'payroll' && typeof payLeave === 'function') {
    payLeave(function () { finGoSub(name); });
    return;
  }
  finGoSub(name);
}
function finGoSub(name) {
  FIN.sub = name; FIN.ledger = null; finMsg(''); finSet('finConfirm', ''); finMarkSub();
  if (name === 'overview') finLoadOverview();
  else if (name === 'students') finLoadStudents();
  else if (name === 'report') finRenderReport();
  else if (name === 'payroll') payShow();
  else if (name === 'invoices') finLoadInvoices();
  else if (name === 'awards') finLoadAwards();
  else if (name === 'services') { if (FIN.svcMode === 'uniforms') finLoadUniforms(); else finLoadServices(); }
  else finLoadSchedule();
}

/* ---------- overview ---------- */

function finTermPicker() {
  var opts = FIN.sessions.map(function (s) {
    var v = s.session + '|' + s.term;
    return '<option value="' + escapeHtml(v) + '"' + (v === FIN.session + '|' + FIN.term ? ' selected' : '') + '>' + escapeHtml(s.session + ' — ' + s.term) + '</option>';
  }).join('');
  return '<select id="finTermSelect" aria-label="Session and term">' + opts + '</select>';
}

function finLoadOverview() {
  finSet('finBody', '<p class="subtitle">Loading...</p>');
  call('finGetOverview', { session: FIN.session, term: FIN.term }).then(function (r) {
    if (!r || !r.success) { finSet('finBody', ''); finMsg((r && r.error) || 'Could not load fee records.'); return; }
    FIN.overview = r; FIN.session = r.session; FIN.term = r.term; FIN.sessions = r.sessions || []; FIN.canEdit = !!r.canEdit;
    $('finTermLabel').textContent = 'Fees — ' + r.session + ', ' + r.term;
    finRenderOverview();
  }).catch(function () { finSet('finBody', ''); finMsg('Could not reach the server.'); });
}

function finRenderOverview() {
  var o = FIN.overview, t = o.total;
  var card = function (label, val, cls) {
    return '<div class="statCard"><span class="statLabel">' + label + '</span><span class="statValue ' + (cls || '') + '">' + val + '</span></div>';
  };
  /* Every figure in the tables is for the term picked above. */
  var line = function (c) {
    return '<tr><td>' + escapeHtml(c.name) + '</td><td>' + c.students + '</td><td>' + finMoney(c.termCharged) + '</td><td>' + finMoney(c.termPaid) +
      '</td><td>' + finMoney(c.termOutstanding) + '</td><td>' + finPct(c.termPaid, c.termCharged) + '</td><td>' + (c.termOwing || 0) + '</td></tr>';
  };
  var rows = o.classes.map(line).join('');
  var secs = o.sections.map(line).join('');
  var recent = o.recentPayments.length ? o.recentPayments.map(function (p) {
    return '<tr><td>' + escapeHtml(p.date) + '</td><td>' + escapeHtml(p.studentId) + '</td><td>' + finMoney(p.amount) + '</td><td>' + escapeHtml(p.method) +
      '</td><td>' + escapeHtml(p.receiptNo) + '</td></tr>';
  }).join('') : '<tr><td colspan="5" class="subtitle">No payments recorded here yet.</td></tr>';
  var th = '<th>Students</th><th>Charged (net)</th><th>Collected</th><th>Outstanding</th><th>Collection rate</th><th>Owing</th>';
  /* 29 Dec 2026: the Bursar had not found the Split button, so say it here. */
  var todo = FIN.canEdit && o.unsplit ? '<div style="border:2px solid #BE123C;border-radius:8px;padding:10px 12px;margin:0 0 12px 0;background:#FFF1F2">' +
    '<strong style="color:#BE123C">' + o.unsplit + ' payment' + (o.unsplit === 1 ? ' is' : 's are') + ' not split yet.</strong> ' +
    'Say what each one paid for, so bills and the account totals are right. ' +
    '<button type="button" data-fin="open-unsplit" style="background:#BE123C;color:#fff;border-color:#BE123C">Show payments to split</button></div>' : '';
  var passOn = FIN.canEdit ? '<p style="margin:0 0 12px 0"><button type="button" class="linkBtn" data-fin="open-unsplit">Money by account: what was paid into the wrong account, and record money passed on</button></p>' : '';
  finSet('finBody', todo + passOn +
    '<div style="margin-bottom:8px">' + finTermPicker() + '</div>' +
    '<div class="statGrid">' +
    card('Charged this term (after discounts)', finMoney(t.termCharged)) + card('Collected this term', finMoney(t.termPaid), 'good') +
    card('Outstanding this term', finMoney(t.termOutstanding), 'bad') + card('Collection rate', finPct(t.termPaid, t.termCharged)) +
    card('Students owing this term', (t.termOwing || 0) + ' of ' + t.students) +
    card('Still owed from earlier terms', finMoney(t.earlier || 0) + '<span class="subtitle" style="display:block;font-size:13px;font-weight:normal">' + (t.earlierOwing || 0) + ' pupil' + (t.earlierOwing === 1 ? '' : 's') + '</span>', t.earlier > 0 ? 'bad' : '') + '</div>' +
    '<h3>By section — ' + escapeHtml(o.session + ', ' + o.term) + '</h3><div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Section</th>' + th + '</tr></thead><tbody>' + secs + '</tbody></table></div>' +
    '<h3>By class — ' + escapeHtml(o.session + ', ' + o.term) + '</h3><button type="button" data-fin="dl-classes">Download CSV</button>' +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Class</th>' + th + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
    '<h3>Latest payments</h3><div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Date</th><th>Student ID</th><th>Amount</th><th>Method</th><th>Receipt</th></tr></thead><tbody>' + recent + '</tbody></table></div>' +
    '<p class="subtitle">All figures are for the term picked above: charges, discounts and payments recorded against that term. "Still owed from earlier terms" counts only terms before it, never later ones. Payments recorded when fees were first imported are not listed as recent payments.</p>');
}

/* ---------- students ---------- */

function finLoadStudents() {
  finSet('finBody', '<p class="subtitle">Loading...</p>');
  call('finListStudents', { session: FIN.session, term: FIN.term }).then(function (r) {
    if (!r || !r.success) { finSet('finBody', ''); finMsg((r && r.error) || 'Could not load students.'); return; }
    FIN.students = r.students; FIN.canEdit = !!r.canEdit; finRenderStudents();
  }).catch(function () { finSet('finBody', ''); finMsg('Could not reach the server.'); });
}

function finFilteredStudents() {
  var f = FIN.filter, q = f.query.toLowerCase();
  return FIN.students.filter(function (s) {
    if (f.className && s.className !== f.className) return false;
    if (f.status && s.status !== f.status) return false;
    if (f.owingOnly && s.balance <= 0) return false;
    if (q && s.name.toLowerCase().indexOf(q) === -1 && s.id.toLowerCase().indexOf(q) === -1) return false;
    return true;
  });
}

function finRenderStudents() {
  var classes = []; FIN.students.forEach(function (s) { if (classes.indexOf(s.className) === -1) classes.push(s.className); });
  classes.sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
  finSet('finBody',
    '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px">' +
    '<input id="finSearch" type="search" placeholder="Search name or ID" value="' + escapeHtml(FIN.filter.query) + '" style="flex:1;min-width:160px">' +
    '<select id="finClassFilter"><option value="">All classes</option>' + classes.map(function (c) { return '<option' + (c === FIN.filter.className ? ' selected' : '') + '>' + escapeHtml(c) + '</option>'; }).join('') + '</select>' +
    '<select id="finStatusFilter"><option value="">Active and withdrawn</option><option' + (FIN.filter.status === 'Active' ? ' selected' : '') + '>Active</option><option' + (FIN.filter.status === 'Withdrawn' ? ' selected' : '') + '>Withdrawn</option></select>' +
    '<label class="check"><input type="checkbox" id="finOwingOnly"' + (FIN.filter.owingOnly ? ' checked' : '') + '> Owing only</label>' +
    '<button type="button" data-fin="dl-students">Download CSV</button></div>' +
    '<div id="finStudentList"></div>');
  finRenderStudentRows();
}

function finRenderStudentRows() {
  var list = finFilteredStudents();
  var tot = list.reduce(function (a, s) { return a + s.balance; }, 0);
  var rows = list.map(function (s) {
    return '<tr data-fin-student="' + escapeHtml(s.id) + '" style="cursor:pointer"><td>' + escapeHtml(s.name) + (s.status === 'Withdrawn' ? ' <em>(withdrawn)</em>' : '') +
      '</td><td>' + escapeHtml(s.className) + '</td><td>' + finMoney(s.termBalance) + '</td><td><strong style="color:' + (s.balance > 0 ? '#BE123C' : '#047857') + '">' + finMoney(s.balance) + '</strong></td>' +
      '<td>' + (s.hasEmail ? '' : '<span title="No parent email on file" style="color:#4338CA">no email</span>') + '</td></tr>';
  }).join('') || '<tr><td colspan="5" class="subtitle">No students match.</td></tr>';
  finSet('finStudentList', '<p class="subtitle">' + list.length + ' student' + (list.length === 1 ? '' : 's') + ' — total outstanding ' + finMoney(tot) + '</p>' +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Student</th><th>Class</th><th>This term</th><th>Balance, all terms</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>');
}

/* ---------- one student ---------- */

function finOpenLedger(id, keepMsg) {
  if (!keepMsg) finMsg('');
  finSet('finConfirm', '');
  finSet('finBody', '<p class="subtitle">Loading...</p>');
  call('finGetStudentLedger', { studentId: id }).then(function (r) {
    if (!r || !r.success) { finMsg((r && r.error) || 'Could not load this student.'); finRenderStudents(); return; }
    FIN.ledger = r; FIN.canEdit = !!r.canEdit; finRenderLedger();
  }).catch(function () { finMsg('Could not reach the server.'); });
}

function finRenderLedger() {
  var r = FIN.ledger, s = r.student, E = FIN.canEdit;
  var byTerm = {};
  r.lines.forEach(function (l) { var k = l.session + '|' + l.term; (byTerm[k] = byTerm[k] || []).push(l); });
  var termHtml = r.terms.map(function (t) {
    var k = t.session + '|' + t.term, lines = byTerm[k] || [];
    return '<details' + (k === FIN.session + '|' + FIN.term ? ' open' : '') + '><summary><strong>' + escapeHtml(t.session + ' ' + t.term) + '</strong> — charged ' + finMoney(t.charged) +
      ', discounts ' + finMoney(t.discounts) + ', paid ' + finMoney(t.paid) + ', balance <strong>' + finMoney(t.balance) + '</strong></summary>' +
      '<table class="finTable"><tbody>' + lines.map(function (l) {
        return '<tr><td>' + escapeHtml(l.description) + '</td><td style="text-align:right">' + finMoney(l.amount) + '</td>' +
          (E && l.amount > 0 && l.source.indexOf('Reversal') !== 0 ? '<td><button type="button" class="linkBtn" data-fin="rev-charge" data-id="' + escapeHtml(l.id) + '">Reverse</button></td>' : '<td></td>') + '</tr>';
      }).join('') + '</tbody></table>' + (E ? finLedgerTermTools(t, lines) : '') + '</details>';
  }).join('') || '<p class="subtitle">No charges yet.</p>';

  var disc = r.discounts.length ? r.discounts.map(function (d) {
    return '<tr><td>' + escapeHtml(d.date) + '</td><td>' + escapeHtml(d.term) + '</td><td>' + finMoney(d.amount) + '</td><td>' + escapeHtml(d.reason) + (d.note ? ' — ' + escapeHtml(d.note) : '') +
      '</td><td>' + escapeHtml(d.approvedBy) + '</td><td>' + (d.status === 'Cancelled' ? '<em>cancelled</em>' : (E ? '<button type="button" class="linkBtn" data-fin="cancel-disc" data-id="' + escapeHtml(d.id) + '">Cancel</button>' : '')) + '</td></tr>';
  }).join('') : '<tr><td colspan="6" class="subtitle">None.</td></tr>';

  var pays = r.payments.length ? r.payments.map(function (p) {
    var canRev = E && p.type === 'Payment' && p.status !== 'Reversed';
    var splitTxt = (p.splits || []).map(function (x) {
      return escapeHtml(x.code === 'CREDIT' ? 'Credit: ' + x.description : x.description + (x.term ? ' (' + x.term + ')' : '')) + ' ' + finMoney(x.amount);
    }).join(' · ');
    var into = p.account ? '<div class="subtitle" style="font-size:12px">Into: ' + escapeHtml((r.accountLabels || {})[p.account] || p.account) + '</div>' : '';
    return '<tr' + (p.status === 'Reversed' || p.type === 'Reversal' ? ' style="color:#888"' : '') + '><td>' + escapeHtml(p.date || (p.type === 'Opening' ? 'opening' : '')) + '</td><td>' + finMoney(p.amount) + '</td><td>' + escapeHtml(p.method) +
      (p.reference ? ' (' + escapeHtml(p.reference) + ')' : '') + into + '</td><td>' + escapeHtml(p.receiptNo) + '</td><td>' + escapeHtml(p.status === 'Reversed' ? 'reversed' : p.type === 'Reversal' ? 'reversal: ' + p.reverseReason : p.receiptEmailed) +
      (splitTxt ? '<div style="font-size:12px;color:#334155">For: ' + splitTxt + '</div>' : p.needsSplit ? '<div style="font-size:12px;color:#BE123C">Not split yet</div>' : '') + '</td><td>' +
      (E && p.needsSplit ? '<button type="button" data-fin="split-pay" data-id="' + escapeHtml(p.id) + '" style="background:#004AAD;color:#fff">Split</button> ' : '') +
      (E && !p.needsSplit && (p.splits || []).length && p.status !== 'Reversed' ? '<button type="button" class="linkBtn" data-fin="split-pay" data-id="' + escapeHtml(p.id) + '">Change split</button> ' : '') +
      (canRev ? '<button type="button" class="linkBtn" data-fin="rev-pay" data-id="' + escapeHtml(p.id) + '">Reverse</button> ' : '') +
      (E && p.type === 'Payment' && p.status !== 'Reversed' ? '<button type="button" class="linkBtn" data-fin="resend" data-id="' + escapeHtml(p.id) + '">Resend receipt</button>' : '') + '</td></tr>';
  }).join('') : '<tr><td colspan="6" class="subtitle">No payments yet.</td></tr>';

  var methods = r.methods.map(function (m) { return '<option>' + escapeHtml(m) + '</option>'; }).join('');
  var reasons = r.discountReasons.map(function (m) { return '<option>' + escapeHtml(m) + '</option>'; }).join('');
  var forms = !E ? '' :
    '<h3>Record a payment</h3><div class="finForm">' +
    '<label>Amount (₦)<input id="finPayAmount" type="number" min="1" step="any" inputmode="decimal"></label>' +
    '<label>Date<input id="finPayDate" type="date" value="' + finTodayStr() + '" max="' + finTodayStr() + '"></label>' +
    '<label>Method<select id="finPayMethod">' + methods + '</select></label>' +
    '<label>Reference / teller no.<input id="finPayRef" type="text" maxlength="80"></label>' +
    '<label>Paid into<select id="finPayAccount"><option value="">Choose…</option>' + (r.payAccounts || []).map(function (k) { return '<option value="' + escapeHtml(k) + '">' + escapeHtml(r.accountLabels[k] || k) + '</option>'; }).join('') + '</select></label></div>' +
    '<div id="finPaySplit">' + finSplitBoxHtml('pay', r.items, r.bf, null) + '</div>' +
    '<div class="finForm"><button type="button" data-fin="pay-review">Review payment</button></div>' +
    '<h3>Apply a discount</h3><div class="finForm">' +
    '<label>Amount (₦)<input id="finDiscAmount" type="number" min="1" step="any" inputmode="decimal"></label>' +
    '<label>Reason<select id="finDiscReason">' + reasons + '</select></label>' +
    '<label>Note<input id="finDiscNote" type="text" maxlength="200" placeholder="Required if reason is Other"></label>' +
    '<button type="button" data-fin="disc-review">Review discount</button></div>' +
    '<h3>Add a one-off charge (excursion, exam, other)</h3><div class="finForm">' +
    '<label>Item<select id="finChargeItem"><option value="EXC">Excursion</option><option value="JSC">NECO - JSCE</option><option value="WXT">WAEC - WASSCE (External)</option><option value="WIN">WAEC - WASSCE (Internal)</option><option value="NSC">NECO - SSCE</option><option value="OTH">Other charge</option></select></label>' +
    '<label>Amount (₦)<input id="finChargeAmount" type="number" min="1" step="any" inputmode="decimal"></label>' +
    '<label>Note<input id="finChargeNote" type="text" maxlength="200"></label>' +
    '<button type="button" data-fin="charge-review">Review charge</button></div>' +
    '<p class="subtitle">Meals, Shuttle, clubs and After School Lessons are set on the <button type="button" class="linkBtn" data-fin-sub="services">Optional services</button> page, where they repeat every term until unticked.</p>' +
    finUniformFormHtml(r) +
    '<h3>Fee profile</h3><div class="finForm">' +
    '<label>Learner<select id="finProfLearner"><option' + (s.learnerType === 'New' ? ' selected' : '') + '>New</option><option' + (s.learnerType === 'Returning' ? ' selected' : '') + '>Returning</option></select></label>' +
    (/^SSS/.test(s.className) ? '<label>Track<select id="finProfTrack"><option' + (s.track === 'Science' ? ' selected' : '') + '>Science</option><option' + (s.track === 'Arts & Commercial' ? ' selected' : '') + '>Arts &amp; Commercial</option></select></label>' : '') +
    '<label>Status<select id="finProfStatus"><option' + (s.status === 'Active' ? ' selected' : '') + '>Active</option><option' + (s.status === 'Withdrawn' ? ' selected' : '') + '>Withdrawn</option></select></label>' +
    '<label>Joined<select id="finProfJoined">' + finJoinedOptions(s.joined) + '</select></label>' +
    '<label>Notes<input id="finProfNotes" type="text" maxlength="300" value="' + escapeHtml(r.notes) + '"></label>' +
    '<label>Parent email(s)<input id="finProfEmail" type="text" maxlength="200" placeholder="up to 3, separated by commas" value="' + escapeHtml(r.parentEmail) + '" style="min-width:260px"></label>' +
    '<button type="button" data-fin="profile-save">Save profile</button></div>' +
    '<p class="subtitle">Fee column: ' + escapeHtml(s.variant || 'not set') + (r.profileSource ? ' — ' + escapeHtml(r.profileSource) : '') +
    '. Joined: ' + escapeHtml(s.joined || 'on the books before joining dates were recorded') +
    '. A pupil who joined this session and is first charged after Term 1 pays the annual fees too.</p>';

  finSet('finBody',
    '<button type="button" class="linkBtn" data-fin="back">&larr; Back</button>' +
    '<h3 style="margin-bottom:2px">' + escapeHtml(s.name) + '</h3>' +
    '<p class="subtitle">' + escapeHtml(s.id) + ' — ' + escapeHtml(s.className) + (s.status === 'Withdrawn' ? ' — withdrawn' : '') +
    (E ? ' — parent email: ' + (r.parentEmail ? escapeHtml(r.parentEmail) : '<strong style="color:#4338CA">none on file (receipts cannot be emailed)</strong>') : '') + '</p>' +
    '<div class="statGrid"><div class="statCard"><span class="statLabel">Charged</span><span class="statValue">' + finMoney(s.charged) + '</span></div>' +
    '<div class="statCard"><span class="statLabel">Discounts</span><span class="statValue">' + finMoney(s.discounts) + '</span></div>' +
    '<div class="statCard"><span class="statLabel">Paid</span><span class="statValue good">' + finMoney(s.paid) + '</span></div>' +
    '<div class="statCard"><span class="statLabel">Balance</span><span class="statValue ' + (s.balance > 0 ? 'bad' : 'good') + '">' + finMoney(s.balance) + '</span></div></div>' +
    (function () {
      var need = (r.payments || []).filter(function (p) { return p.needsSplit; });
      if (!E || !need.length) return '';
      return '<div style="border:2px solid #BE123C;border-radius:8px;padding:10px 12px;margin:10px 0;background:#FFF1F2"><strong style="color:#BE123C">' +
        (need.length === 1 ? 'A payment is not split yet.' : need.length + ' payments are not split yet.') + '</strong> Say what ' + (need.length === 1 ? 'it' : 'each') + ' paid for: ' +
        need.map(function (p) { return '<button type="button" data-fin="split-pay" data-id="' + escapeHtml(p.id) + '" style="background:#004AAD;color:#fff;margin:4px 4px 0 0">Split ' + finMoney(p.amount) + (p.date ? ' of ' + escapeHtml(String(p.date).slice(0, 10)) : '') + '</button>'; }).join('') +
        '<div class="subtitle" style="margin-top:4px">Do not reverse and re-enter it: Split keeps the receipt and the date.</div></div>';
    })() +
    '<div class="finForm" style="margin-top:8px">' +
    (E ? '<button type="button" data-fin="led-charge">Charge for ' + escapeHtml(FIN.session + ' ' + FIN.term) + '</button>' : '') +
    '<button type="button" data-fin="led-invoice">Invoice for ' + escapeHtml(FIN.session + ' ' + FIN.term) + '</button>' +
    '<button type="button" data-fin="dl-ledger">Download statement (CSV)</button></div>' +
    '<div id="finLedgerOut"></div>' +
    '<h3>Charges by term</h3>' + termHtml +
    '<h3>Discounts</h3><div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Date</th><th>Term</th><th>Amount</th><th>Reason</th><th>Approved by</th><th></th></tr></thead><tbody>' + disc + '</tbody></table></div>' +
    finLedgerItemsHtml(r) +
    '<h3>Payments</h3><div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Date</th><th>Amount</th><th>Method</th><th>Receipt</th><th>Status</th><th></th></tr></thead><tbody>' + pays + '</tbody></table></div>' +
    finLedgerAwardsHtml(r) + forms);
}

/* ---------- what a payment is for (from Term 2 2026/2027) ---------- */

function finItemLabel(b) { return escapeHtml(b.name) + ' <span class="subtitle">(' + escapeHtml(b.term) + ')</span>'; }

/* Inputs, one per item still owing, oldest term first. id: 'pay' or 'resplit'. */
function finSplitBoxHtml(id, items, bf, current) {
  var cur = {};
  (current || []).forEach(function (x) { var k = x.code === 'BF' ? 'BF' : x.code === 'CREDIT' ? 'CREDIT' : x.session + '|' + x.term + '|' + x.code; cur[k] = (cur[k] || 0) + x.amount; });
  var rows = [];
  if (bf && bf.owed > 0.005) rows.push({ key: 'BF', label: escapeHtml(bf.label) + ' <span class="subtitle">(not split by item)</span>', owed: bf.owed, account: 'School' });
  (items || []).forEach(function (b) { if (b.owed > 0.005) rows.push({ key: b.key, label: finItemLabel(b), owed: b.owed, account: b.account }); });
  var labels = (FIN.ledger && FIN.ledger.accountLabels) || {};
  var body = rows.map(function (x) {
    return '<tr><td>' + x.label + '</td><td style="font-size:12px">' + escapeHtml(labels[x.account] || x.account) + '</td><td style="text-align:right">' + finMoney(x.owed) + '</td>' +
      '<td><input type="number" min="0" step="any" data-split="' + id + '" data-key="' + escapeHtml(x.key) + '" data-owed="' + x.owed + '" value="' + (cur[x.key] || '') + '" style="width:110px"></td></tr>';
  }).join('') || '<tr><td colspan="4" class="subtitle">Nothing is owing. The whole payment will be a credit.</td></tr>';
  var purposes = ['Next term school fees', 'Transport', 'After School Lessons', 'Other'];
  var curCredit = (current || []).filter(function (x) { return x.code === 'CREDIT'; })[0];
  var curPurpose = curCredit ? curCredit.description.split(' — ')[0] : '';
  return '<div style="border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;margin:6px 0">' +
    '<strong>What is it for?</strong> <button type="button" class="linkBtn" data-fin="split-fill" data-box="' + id + '">Fill in order</button> ' +
    '<button type="button" class="linkBtn" data-fin="split-clear" data-box="' + id + '">Clear</button>' +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Fee</th><th>Belongs to</th><th>Owing</th><th>From this payment</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
    '<p id="finSplitLeft_' + id + '" class="subtitle" style="margin:6px 0"></p>' +
    '<div id="finSplitCredit_' + id + '" class="finForm" style="display:none"><label>The extra is for<select data-credit-purpose="' + id + '"><option value="">Choose…</option>' +
    purposes.map(function (x) { return '<option' + (x === curPurpose ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
    '<label>Note<input type="text" maxlength="200" data-credit-note="' + id + '" value="' + escapeHtml(curCredit && curCredit.description.indexOf(' — ') !== -1 ? curCredit.description.split(' — ').slice(1).join(' — ') : '') + '"></label></div></div>';
}
function finSplitAmount(id) {
  var a = id === 'pay' ? Number(($('finPayAmount') || {}).value) : Number((FIN.resplit || {}).amount);
  return a > 0 ? a : 0;
}
function finSplitUpdate(id) {
  var amount = finSplitAmount(id), sum = 0;
  document.querySelectorAll('[data-split="' + id + '"]').forEach(function (i) { sum += Number(i.value) || 0; });
  var left = Math.round((amount - sum) * 100) / 100, el = $('finSplitLeft_' + id), cr = $('finSplitCredit_' + id);
  if (!el) return;
  el.innerHTML = !amount ? 'Enter the amount first.' : left > 0.005 ? '<strong>' + finMoney(left) + '</strong> not put on a fee: it will be held as a credit. Say what it is for.'
    : left < -0.005 ? '<span style="color:#BE123C">The split is ' + finMoney(-left) + ' more than the payment.</span>' : '<span style="color:#15803d">The split matches the payment.</span>';
  if (cr) cr.style.display = left > 0.005 ? '' : 'none';
}
function finSplitFill(id) {
  var left = finSplitAmount(id);
  document.querySelectorAll('[data-split="' + id + '"]').forEach(function (i) {
    var owed = Number(i.getAttribute('data-owed')), take = Math.min(owed, left);
    i.value = take > 0.005 ? Math.round(take * 100) / 100 : '';
    left -= take > 0 ? take : 0;
  });
  finSplitUpdate(id);
}
/* { splits, creditPurpose, creditNote, summary } or { error } */
function finSplitRead(id, amount) {
  var splits = [], sum = 0, parts = [], err = '';
  document.querySelectorAll('[data-split="' + id + '"]').forEach(function (i) {
    var v = Number(i.value) || 0;
    if (!v) return;
    if (v < 0) err = 'Amounts cannot be negative.';
    if (v > Number(i.getAttribute('data-owed')) + 0.005) err = 'One fee has more put on it than is owing. Put the rest on another fee or leave it as a credit.';
    sum += v; splits.push({ key: i.getAttribute('data-key'), amount: v });
    var label = i.closest('tr').firstChild.textContent;
    parts.push(escapeHtml(label) + ' ' + finMoney(v));
  });
  if (err) return { error: err };
  var left = Math.round((amount - sum) * 100) / 100;
  if (left < -0.005) return { error: 'The split is ' + finMoney(-left) + ' more than the payment.' };
  var purposeEl = document.querySelector('[data-credit-purpose="' + id + '"]'), noteEl = document.querySelector('[data-credit-note="' + id + '"]');
  var purpose = left > 0.005 && purposeEl ? purposeEl.value : '', note = left > 0.005 && noteEl ? noteEl.value.trim() : '';
  if (left > 0.005 && !purpose) return { error: finMoney(left) + ' is more than the fees it is put on. Say what the extra is for.' };
  if (left > 0.005 && purpose === 'Other' && note.length < 3) return { error: 'Describe what the extra ' + finMoney(left) + ' is for.' };
  if (left > 0.005) parts.push('credit (' + escapeHtml(purpose + (note ? ' — ' + note : '')) + ') ' + finMoney(left));
  return { splits: splits, creditPurpose: purpose, creditNote: note, summary: parts.join('; ') };
}

/* Item by item, from Term 2: what each fee came to, what has been paid, what is owed. */
function finLedgerItemsHtml(r) {
  if (!r.items) return '';
  var labels = r.accountLabels || {};
  var rows = r.items.map(function (b) {
    var state = b.owed <= 0.005 ? '<span style="color:#15803d">paid</span>' : b.paid > 0.005 ? 'part paid' : 'not paid';
    return '<tr><td>' + escapeHtml(b.term) + '</td><td>' + escapeHtml(b.name) + '</td><td style="font-size:12px">' + escapeHtml(labels[b.account] || b.account) + '</td><td>' + finMoney(b.charged - b.discount) +
      '</td><td>' + finMoney(b.paid) + '</td><td><strong>' + finMoney(b.owed) + '</strong></td><td style="font-size:12px">' + state + '</td></tr>';
  }).join('');
  if (Math.abs(r.bf.owed) > 0.005) rows = '<tr><td colspan="2">' + escapeHtml(r.bf.label) + '</td><td style="font-size:12px">' + escapeHtml(labels.School || '') + '</td><td></td><td></td><td><strong>' + finMoney(r.bf.owed) + '</strong></td><td></td></tr>' + rows;
  var credits = (r.credits || []).map(function (c) { return '<li>' + finMoney(c.amount) + ' — ' + escapeHtml(c.purpose) + ' <span class="subtitle">(' + escapeHtml(c.date) + ', belongs to the ' + escapeHtml(labels[c.account] || c.account) + ')</span></li>'; }).join('');
  return '<h3>Paid and owed, fee by fee</h3>' +
    (rows ? '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Term</th><th>Fee</th><th>Belongs to</th><th>Charged (net)</th><th>Paid</th><th>Owed</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<p class="subtitle">Nothing charged from ' + escapeHtml(r.splitFrom) + ' yet.</p>') +
    (credits ? '<p><strong>Credits held</strong></p><ul>' + credits + '</ul>' : '') +
    '<p class="subtitle">Tracked fee by fee from ' + escapeHtml(r.splitFrom) + '. Earlier terms show as one balance.</p>';
}

/* Splitting a payment recorded earlier, or changing a split. */
function finOpenResplit(payId) {
  var p = FIN.ledger.payments.filter(function (x) { return x.id === payId; })[0];
  if (!p) return;
  finSet('finLedgerOut', '<p class="subtitle">Loading...</p>');
  call('finGetPaymentSplitter', { studentId: FIN.ledger.student.id, paymentId: payId }).then(function (r) {
    if (!r || !r.success) { finSet('finLedgerOut', ''); finMsg((r && r.error) || 'Could not load.'); return; }
    FIN.resplit = { id: payId, amount: p.amount, isChange: !p.needsSplit };
    var labels = FIN.ledger.accountLabels;
    finSet('finLedgerOut', '<div style="border:2px solid #004AAD;border-radius:8px;padding:10px 12px;margin:10px 0">' +
      '<h3 style="margin-top:0">' + (p.needsSplit ? 'Split' : 'Change the split of') + ' payment ' + escapeHtml(p.receiptNo || p.id) + ': ' + finMoney(p.amount) + ' on ' + escapeHtml(p.date) + '</h3>' +
      '<div class="finForm"><label>Paid into<select id="finResplitAccount"><option value="">Choose…</option>' + (FIN.ledger.payAccounts || []).map(function (k) { return '<option value="' + escapeHtml(k) + '"' + (k === r.paymentAccount ? ' selected' : '') + '>' + escapeHtml(labels[k] || k) + '</option>'; }).join('') + '</select></label>' +
      (r.paymentAccount === 'School' ? '<p class="subtitle" style="flex-basis:100%">This payment was recorded as "school main account" before the banks were separated: choose the bank.</p>' : '') +
      (p.needsSplit ? '' : '<label style="flex:1 1 260px">Reason for the change<input id="finResplitReason" type="text" maxlength="200" style="width:100%" placeholder="e.g. use the credit for Term 3 fees"></label>') + '</div>' +
      finSplitBoxHtml('resplit', r.items, r.bf, r.current) +
      '<div class="finForm"><button type="button" data-fin="split-save">Save split</button><button type="button" class="linkBtn" data-fin="split-cancel">Cancel</button></div></div>');
    finSplitUpdate('resplit');
    $('finLedgerOut').scrollIntoView && $('finLedgerOut').scrollIntoView({ block: 'nearest' });
  }).catch(function () { finSet('finLedgerOut', ''); finMsg('Could not reach the server.'); });
}
function finSaveResplit() {
  var x = FIN.resplit, acc = $('finResplitAccount').value;
  if (!acc) { finMsg('Choose the account the money was paid into.'); return; }
  var sp = finSplitRead('resplit', x.amount);
  if (sp.error) { finMsg(sp.error); return; }
  var reason = $('finResplitReason') ? $('finResplitReason').value.trim() : '';
  if (x.isChange && reason.length < 3) { finMsg('Give a reason for the change.'); return; }
  call('finSplitPayment', { paymentId: x.id, account: acc, splits: sp.splits, creditPurpose: sp.creditPurpose, creditNote: sp.creditNote, reason: reason })
    .then(function (r) { finDone(r, 'Payment split saved.', FIN.ledger.student.id); }).catch(finFail);
}

/* ---------- confirm step ---------- */

function finAsk(html, yesLabel, onYes) {
  finSet('finConfirm', '<div style="border:2px solid #c77b00;background:#fff6e6;border-radius:8px;padding:14px;margin:10px 0"><p style="margin:0 0 10px 0">' + html +
    '</p><button type="button" id="finYes">' + escapeHtml(yesLabel) + '</button> <button type="button" class="linkBtn" id="finNo">Cancel</button></div>');
  $('finYes').onclick = function () { $('finYes').disabled = true; onYes(); };
  $('finNo').onclick = function () { finSet('finConfirm', ''); };
  $('finConfirm').scrollIntoView && $('finConfirm').scrollIntoView({ block: 'nearest' });
}
function finDone(r, okMsg, reopenId) {
  finSet('finConfirm', '');
  if (r && r.success) { finMsg(okMsg, true); finOpenLedger(reopenId, true); window.scrollTo && window.scrollTo(0, 0); return; }
  finMsg((r && r.error) || 'That did not save. Nothing was changed.');
}
function finFail() { finSet('finConfirm', ''); finMsg('Could not reach the server. Check whether the change was saved before trying again.'); }

function finPayReview() {
  var s = FIN.ledger.student, amount = Number($('finPayAmount').value), date = $('finPayDate').value, method = $('finPayMethod').value, ref = $('finPayRef').value.trim();
  if (!(amount > 0)) { finMsg('Enter the amount received.'); return; }
  if (!date) { finMsg('Choose the payment date.'); return; }
  if (!$('finPayAccount').value) { finMsg('Choose the account the money was paid into.'); return; }
  var sp = finSplitRead('pay', amount);
  if (sp.error) { finMsg(sp.error); return; }
  finMsg('');
  var mail = FIN.ledger.parentEmail ? 'A receipt will be emailed to ' + escapeHtml(FIN.ledger.parentEmail) + '.' : '<strong>No parent email is on file, so no receipt can be emailed.</strong>';
  finAsk('Record <strong>' + finMoney(amount) + '</strong> from <strong>' + escapeHtml(s.name) + '</strong> (' + escapeHtml(s.className) + '), paid ' + escapeHtml(date) + ' by ' + escapeHtml(method) +
    (ref ? ', ref ' + escapeHtml(ref) : '') + ', into the <strong>' + escapeHtml(FIN.ledger.accountLabels[$('finPayAccount').value]) + '</strong>?<br>For: ' + sp.summary +
    '<br>Balance after: <strong>' + finMoney(s.balance - amount) + '</strong>. ' + mail, 'Confirm & Save', function () { finSendPayment(false, false); });
}
function finSendPayment(force, allowOverpay) {
  var id = FIN.ledger.student.id;
  var sp = finSplitRead('pay', Number($('finPayAmount').value));
  call('finRecordPayment', { studentId: id, amount: Number($('finPayAmount').value), date: $('finPayDate').value, method: $('finPayMethod').value, reference: $('finPayRef').value.trim(), force: force, allowOverpay: allowOverpay,
    account: $('finPayAccount').value, splits: sp.splits, creditPurpose: sp.creditPurpose, creditNote: sp.creditNote })
    .then(function (r) {
      if (r && !r.success && r.duplicate) { finAsk(escapeHtml(r.error), 'Yes, record it again', function () { finSendPayment(true, allowOverpay); }); return; }
      if (r && !r.success && r.overpay) { finAsk(escapeHtml(r.error), 'Record as advance payment', function () { finSendPayment(force, true); }); return; }
      finDone(r, r && r.success ? 'Payment recorded. Receipt ' + r.receiptNo + ' — ' + r.receiptStatus + '.' : '', id);
    }).catch(finFail);
}

function finDiscReview() {
  var s = FIN.ledger.student, amount = Number($('finDiscAmount').value), reason = $('finDiscReason').value, note = $('finDiscNote').value.trim();
  if (!(amount > 0)) { finMsg('Enter the discount amount.'); return; }
  if (reason === 'Other' && note.length < 3) { finMsg('Describe the reason in the note.'); return; }
  finMsg('');
  finAsk('Apply a discount of <strong>' + finMoney(amount) + '</strong> to <strong>' + escapeHtml(s.name) + '</strong> for ' + escapeHtml(FIN.term) + ' — ' + escapeHtml(reason) + (note ? ' (' + escapeHtml(note) + ')' : '') + '? It will be recorded as approved by you.', 'Confirm & Apply', function () {
    call('finApplyDiscount', { studentId: s.id, amount: amount, reason: reason, note: note, session: FIN.session, term: FIN.term }).then(function (r) { finDone(r, 'Discount applied.', s.id); }).catch(finFail);
  });
}
function finChargeReview() {
  var s = FIN.ledger.student, amount = Number($('finChargeAmount').value), code = $('finChargeItem').value, note = $('finChargeNote').value.trim(), rec = false;
  var label = $('finChargeItem').options[$('finChargeItem').selectedIndex].text;
  if (!(amount > 0)) { finMsg('Enter the charge amount.'); return; }
  if (code === 'OTH' && note.length < 3) { finMsg('Describe the charge in the note.'); return; }
  finMsg('');
  finAsk('Add <strong>' + escapeHtml(label) + '</strong> of <strong>' + finMoney(amount) + '</strong> to <strong>' + escapeHtml(s.name) + '</strong> for ' + escapeHtml(FIN.term) + (rec ? ', repeating every term' : '') + '?', 'Confirm & Add', function () {
    call('finAddCharge', { studentId: s.id, itemCode: code, amount: amount, note: note, recurring: rec, session: FIN.session, term: FIN.term }).then(function (r) { finDone(r, 'Charge added.', s.id); }).catch(finFail);
  });
}
/* Joined choices: not recorded, or a term of the session being viewed, the
   one after it, or whatever the pupil already has. */
function finJoinedOptions(current) {
  var sessions = [], add = function (x) { if (x && sessions.indexOf(x) === -1) sessions.push(x); };
  var cs = (current || '').split(' ')[0];
  add(cs); add(FIN.session); add(finNextTerm(FIN.session, 'Term 3').session);
  sessions.sort();
  var opts = '<option value="">Not recorded (on the books before)</option>';
  if (current && !/ Term [123]$/.test(current)) opts += '<option selected>' + escapeHtml(current) + '</option>';
  sessions.forEach(function (x) {
    ['Term 1', 'Term 2', 'Term 3'].forEach(function (t) {
      var v = x + ' ' + t;
      opts += '<option' + (v === current ? ' selected' : '') + '>' + escapeHtml(v) + '</option>';
    });
  });
  return opts;
}
function finProfileSave() {
  var s = FIN.ledger.student;
  var track = $('finProfTrack') ? $('finProfTrack').value : s.track;
  call('finUpdateStudent', { studentId: s.id, learnerType: $('finProfLearner').value, track: track, status: $('finProfStatus').value, notes: $('finProfNotes').value.trim(), parentEmail: $('finProfEmail').value.trim(),
    joined: $('finProfJoined') ? $('finProfJoined').value : undefined })
    .then(function (r) { finDone(r, 'Profile saved. Fee column: ' + (r && r.variant) + '.', s.id); }).catch(finFail);
}
function finAskReason(label, yes, run) {
  finAsk(label + '<br><input id="finReason" type="text" maxlength="200" placeholder="Reason (required)" style="width:100%;margin-top:6px">', yes, function () {
    var reason = $('finReason').value.trim();
    if (reason.length < 3) { $('finYes').disabled = false; finMsg('Give a reason.'); return; }
    finMsg(''); run(reason);
  });
}

/* ---------- payments report ---------- */

function finRangeFor(kind) {
  var d = new Date(), pad = function (n) { return ('0' + n).slice(-2); };
  var iso = function (x) { return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
  var to = iso(d), from;
  if (kind === 'week') { var m = new Date(d); m.setDate(d.getDate() - ((d.getDay() + 6) % 7)); from = iso(m); }
  else if (kind === 'month') from = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-01';
  else { from = to; }
  return { from: from, to: to };
}
function finRenderReport() {
  var kind = FIN.reportKind || 'outstanding';
  var head = '<div class="finForm" style="margin-bottom:10px"><label>Report <select id="finReportKind">' +
    '<option value="outstanding"' + (kind === 'outstanding' ? ' selected' : '') + '>Outstanding fees</option>' +
    '<option value="items"' + (kind === 'items' ? ' selected' : '') + '>Paid and owed by fee</option>' +
    '<option value="accounts"' + (kind === 'accounts' ? ' selected' : '') + '>Money by account</option>' +
    '<option value="credits"' + (kind === 'credits' ? ' selected' : '') + '>Credits held</option>' +
    '<option value="payments"' + (kind === 'payments' ? ' selected' : '') + '>Payments received</option></select></label></div>';
  if (kind === 'outstanding') { finSet('finBody', head + '<div id="finReportOut"><p class="subtitle">Loading...</p></div>'); finLoadOutstanding(); return; }
  if (kind === 'items' || kind === 'accounts' || kind === 'credits') { finSet('finBody', head + '<div id="finReportOut"><p class="subtitle">Loading...</p></div>'); finLoadSplitReport(); return; }
  var rg = FIN.reportRange || finRangeFor('month');
  finSet('finBody', head +
    '<div class="finForm"><label>From<input id="finFrom" type="date" value="' + rg.from + '"></label><label>To<input id="finTo" type="date" value="' + rg.to + '"></label>' +
    '<button type="button" data-fin="range-week">This week</button><button type="button" data-fin="range-month">This month</button><button type="button" data-fin="run-report">Show</button></div>' +
    '<div id="finReportOut"></div>');
  if (FIN.report) finRenderReportOut();
}

/* ---------- outstanding fees report ---------- */

function finLoadOutstanding() {
  call('finGetOutstandingReport', { session: FIN.session, term: FIN.term }).then(function (r) {
    if (!r || !r.success) { finSet('finReportOut', ''); finMsg((r && r.error) || 'Could not load the report.'); return; }
    FIN.os = r; FIN.session = r.session; FIN.term = r.term;
    if (r.sessions && r.sessions.length) FIN.sessions = r.sessions;
    FIN.osF = FIN.osF || { basis: 'term', section: '', className: '', status: 'Active', owingOnly: true, sort: 'class' };
    finRenderOutstanding();
  }).catch(function () { finSet('finReportOut', ''); finMsg('Could not reach the server.'); });
}

var FIN_OS_BASIS = { term: 'This term', earlier: 'Earlier terms', total: 'Total owed to date' };

/* The pupils that pass the filters, and the amount each owes on the chosen basis. */
function finOsRows() {
  var f = FIN.osF;
  return FIN.os.rows.filter(function (r) {
    if (f.status && r.status !== f.status) return false;
    if (f.section && r.section !== f.section) return false;
    if (f.className && r.className !== f.className) return false;
    if (f.owingOnly && !(r[f.basis] > 0.005)) return false;
    return true;
  }).sort(function (a, b) {
    if (f.sort === 'amount') return b[f.basis] - a[f.basis] || a.name.localeCompare(b.name);
    return a.className.localeCompare(b.className, undefined, { numeric: true }) || a.name.localeCompare(b.name);
  });
}

/* Totals by class or section over every pupil in scope (status and section
   filters apply; "only pupils who owe" does not, so credits show). */
function finOsGroups(by) {
  var f = FIN.osF, g = {};
  FIN.os.rows.forEach(function (r) {
    if (f.status && r.status !== f.status) return;
    if (f.section && r.section !== f.section) return;
    if (by === 'className' && f.className && r.className !== f.className) return;
    var k = r[by] || '(none)', x = g[k] || (g[k] = { name: k, section: r.section, pupils: 0, owing: 0, owed: 0, credits: 0, charged: 0, paid: 0 });
    var v = r[f.basis];
    x.pupils++; x.charged += r.charged - r.discounts; x.paid += r.paid;
    if (v > 0.005) { x.owing++; x.owed += v; } else if (v < -0.005) x.credits += -v;
  });
  return Object.keys(g).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); }).map(function (k) { return g[k]; });
}

function finRenderOutstanding() {
  var r = FIN.os, f = FIN.osF, B = FIN_OS_BASIS[f.basis];
  var sections = [], classes = [];
  r.rows.forEach(function (x) {
    if (sections.indexOf(x.section) === -1) sections.push(x.section);
    if ((!f.section || x.section === f.section) && classes.indexOf(x.className) === -1) classes.push(x.className);
  });
  sections.sort(); classes.sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
  var opt = function (v, label, cur) { return '<option value="' + escapeHtml(v) + '"' + (v === cur ? ' selected' : '') + '>' + escapeHtml(label) + '</option>'; };
  var rows = finOsRows();
  var owed = rows.reduce(function (n, x) { return n + Math.max(0, x[f.basis]); }, 0);
  var bySec = finOsGroups('section'), byCls = finOsGroups('className');
  var credits = byCls.reduce(function (n, x) { return n + x.credits; }, 0);
  var owingN = byCls.reduce(function (n, x) { return n + x.owing; }, 0);
  var termCols = f.basis === 'term';
  var gHead = '<th>Pupils</th><th>Owing</th><th>Owed</th><th>In credit</th>' + (termCols ? '<th>Charged (net)</th><th>Collected</th><th>Collection rate</th>' : '');
  var gRow = function (x) {
    return '<tr><td>' + escapeHtml(x.name) + '</td><td>' + x.pupils + '</td><td>' + x.owing + '</td><td><strong>' + finMoney(x.owed) + '</strong></td><td>' + (x.credits ? finMoney(x.credits) : '—') + '</td>' +
      (termCols ? '<td>' + finMoney(x.charged) + '</td><td>' + finMoney(x.paid) + '</td><td>' + finPct(x.paid, x.charged) + '</td>' : '') + '</tr>';
  };
  var pRows = rows.map(function (x) {
    return '<tr><td>' + escapeHtml(x.name) + '<div class="subtitle" style="font-size:11px">' + escapeHtml(x.id) + '</div></td><td>' + escapeHtml(x.className) + '</td>' +
      '<td>' + finMoney(x.term) + '</td><td>' + finMoney(x.earlier) + '</td><td><strong>' + finMoney(x.total) + '</strong></td>' +
      '<td>' + (x.lastPayDate ? escapeHtml(x.lastPayDate) + '<div class="subtitle" style="font-size:11px">' + finMoney(x.lastPayAmount) + '</div>' : '—') + '</td>' +
      '<td style="font-size:12px">' + escapeHtml(x.invoiceStatus) + '</td>' +
      '<td style="font-size:12px">' + (x.lastReminder ? escapeHtml(x.lastReminder.slice(0, 10)) + (x.reminders > 1 ? ' (' + x.reminders + ')' : '') : '—') + (x.hasEmail ? '' : '<div style="color:#BE123C">no email</div>') + '</td></tr>';
  }).join('') || '<tr><td colspan="8" class="subtitle">No pupils match.</td></tr>';
  var card = function (label, val, cls) { return '<div class="statCard"><span class="statLabel">' + label + '</span><span class="statValue ' + (cls || '') + '">' + val + '</span></div>'; };
  finSet('finReportOut',
    '<div class="finForm">' + finTermOptions('finOsTerm', r.session + '|' + r.term) +
    '<label>Owed for <select id="finOsBasis">' + opt('term', 'This term', f.basis) + opt('earlier', 'Earlier terms', f.basis) + opt('total', 'Total owed to date', f.basis) + '</select></label>' +
    '<label>Section <select id="finOsSection">' + opt('', 'All sections', f.section) + sections.map(function (x) { return opt(x, x, f.section); }).join('') + '</select></label>' +
    '<label>Class <select id="finOsClass">' + opt('', 'All classes', f.className) + classes.map(function (x) { return opt(x, x, f.className); }).join('') + '</select></label>' +
    '<label>Pupils <select id="finOsStatus">' + opt('Active', 'Current pupils', f.status) + opt('Withdrawn', 'Withdrawn / left', f.status) + opt('', 'All', f.status) + '</select></label>' +
    '<label>Order <select id="finOsSort">' + opt('class', 'Class, then name', f.sort) + opt('amount', 'Largest first', f.sort) + '</select></label>' +
    '<label class="check"><input type="checkbox" id="finOsOwing"' + (f.owingOnly ? ' checked' : '') + '> Only pupils who owe</label></div>' +
    '<p class="subtitle">' + escapeHtml(r.session + ', ' + r.term) + ' · owed for: <strong>' + escapeHtml(B) + '</strong>. "Earlier terms" never includes later terms. As at ' + escapeHtml(r.asAt) + '.</p>' +
    '<div class="statGrid">' + card('Pupils owing', owingN) + card('Amount owed', finMoney(owed), 'bad') + card('In credit (overpaid)', finMoney(credits)) + '</div>' +
    '<div class="finForm" style="margin:10px 0"><button type="button" data-fin="os-dl-pupils">Download pupils (CSV)</button><button type="button" data-fin="os-dl-classes">Download by class (CSV)</button>' +
    '<button type="button" data-fin="os-dl-sections">Download by section (CSV)</button><button type="button" data-fin="os-print">Print, one page per class</button>' +
    (r.canEdit && f.status !== 'Withdrawn' ? '<button type="button" data-fin="os-remind" style="background:#004AAD;color:#fff">Send reminders…</button>' : '') + '</div>' +
    '<div id="finRemind"></div>' +
    (f.className ? '' : '<h3>By section</h3><div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Section</th>' + gHead + '</tr></thead><tbody>' + bySec.map(gRow).join('') + '</tbody></table></div>' +
      '<h3>By class</h3><div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Class</th>' + gHead + '</tr></thead><tbody>' + byCls.map(gRow).join('') + '</tbody></table></div>') +
    '<h3>Pupils (' + rows.length + ')</h3><div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Pupil</th><th>Class</th><th>This term</th><th>Earlier terms</th><th>Total owed</th><th>Last payment</th><th>' + escapeHtml(r.term) + ' invoice</th><th>Last reminder</th></tr></thead><tbody>' + pRows + '</tbody></table></div>' +
    '<p class="subtitle">"This term" is what was charged for the term, less discounts and payments recorded against it. A negative figure is a credit.</p>');
}

function finOsFileName(what) {
  var f = FIN.osF;
  return 'outstanding_' + what + '_' + FIN.os.session.replace('/', '-') + '_' + FIN.os.term.replace(' ', '') + '_' + f.basis +
    (f.section ? '_' + f.section.replace(/\s+/g, '') : '') + (f.className ? '_' + f.className.replace(/\s+/g, '') : '');
}
function finOsDownload(what) {
  var f = FIN.osF, t = FIN.os.term;
  if (what === 'pupils') {
    var head = ['Student ID', 'Name', 'Class', 'Section', 'Status', 'Charged ' + t, 'Discounts ' + t, 'Paid ' + t, 'Owed ' + t, 'Owed earlier terms', 'Total owed to date', 'Last payment date', 'Last payment amount', t + ' invoice', 'Invoice status', 'Last reminder', 'Reminders sent'];
    if (FIN.os.canEdit) head.push('Parent email');
    finDownloadCsv(finOsFileName('pupils'), head, finOsRows().map(function (x) {
      var row = [x.id, x.name, x.className, x.section, x.status, x.charged, x.discounts, x.paid, x.term, x.earlier, x.total, x.lastPayDate, x.lastPayAmount || '', x.invoice, x.invoiceStatus, x.lastReminder, x.reminders];
      if (FIN.os.canEdit) row.push(x.email);
      return row;
    }));
    return;
  }
  var by = what === 'classes' ? 'className' : 'section';
  var g = finOsGroups(by);
  var tot = g.reduce(function (a, x) { ['pupils', 'owing', 'owed', 'credits', 'charged', 'paid'].forEach(function (k) { a[k] += x[k]; }); return a; }, { pupils: 0, owing: 0, owed: 0, credits: 0, charged: 0, paid: 0 });
  var line = function (name, x, sec) { return (by === 'className' ? [name, sec] : [name]).concat([x.pupils, x.owing, Math.round(x.owed * 100) / 100, Math.round(x.credits * 100) / 100, x.charged, x.paid]); };
  finDownloadCsv(finOsFileName(what), (by === 'className' ? ['Class', 'Section'] : ['Section']).concat(['Pupils', 'Pupils owing', 'Owed (' + FIN_OS_BASIS[f.basis] + ')', 'In credit', 'Charged net ' + t, 'Collected ' + t]),
    g.map(function (x) { return line(x.name, x, x.section); }).concat([line('Total', tot, '')]));
}

/* A printable page per class: the pupils who owe and how much. */
function finOsPrint() {
  var f = FIN.osF, r = FIN.os, rows = finOsRows(), w = finPrintWindow();
  var byClass = {};
  rows.forEach(function (x) { (byClass[x.className] || (byClass[x.className] = [])).push(x); });
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var money = function (n) { return '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 }); };
  var pages = Object.keys(byClass).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); }).map(function (c) {
    var list = byClass[c], sum = list.reduce(function (n, x) { return n + Math.max(0, x[f.basis]); }, 0);
    return '<section><h2>' + esc(c) + '</h2><p>Outstanding fees · ' + esc(r.session + ', ' + r.term) + ' · owed for: ' + esc(FIN_OS_BASIS[f.basis]) + ' · as at ' + esc(r.asAt) + '</p>' +
      '<table><thead><tr><th>#</th><th>Pupil</th><th>This term</th><th>Earlier terms</th><th>Total owed</th><th>Last payment</th></tr></thead><tbody>' +
      list.map(function (x, i) { return '<tr><td>' + (i + 1) + '</td><td>' + esc(x.name) + '</td><td>' + money(x.term) + '</td><td>' + money(x.earlier) + '</td><td><b>' + money(x.total) + '</b></td><td>' + esc(x.lastPayDate || '—') + '</td></tr>'; }).join('') +
      '</tbody><tfoot><tr><td></td><td>' + list.length + ' pupil' + (list.length === 1 ? '' : 's') + '</td><td colspan="4"><b>Owed: ' + money(sum) + '</b></td></tr></tfoot></table></section>';
  }).join('') || '<p>No pupils match.</p>';
  var html = '<!doctype html><html><head><meta charset="utf-8"><title>Outstanding fees</title><style>body{font-family:Arial,sans-serif;font-size:12px;color:#111;margin:20px}' +
    'h2{margin:0 0 2px 0;color:#004AAD}section{page-break-after:always;margin-bottom:24px}section:last-child{page-break-after:auto}table{border-collapse:collapse;width:100%}' +
    'th,td{border-bottom:1px solid #ccc;padding:5px 6px;text-align:left}th{background:#f1f5f9}tfoot td{border-top:2px solid #111}</style></head><body>' + pages +
    '<script>window.onload=function(){window.print();};<\/script></body></html>';
  finPrintInto(w, html, finOsFileName('print'));
}

/* ---------- payment reminders ---------- */

/* The reminder form, for the pupils now on the list who owe on the chosen basis. */
function finOsRemindForm() {
  var f = FIN.osF, r = FIN.os;
  var ids = finOsRows().filter(function (x) { return x[f.basis] > 0.005 && x.status === 'Active'; }).map(function (x) { return x.id; });
  if (!ids.length) { finMsg('Nobody on this list owes on that basis.'); return; }
  FIN.remindIds = ids;
  var scope = (f.className || f.section || 'the whole school') + ', owed for ' + FIN_OS_BASIS[f.basis].toLowerCase();
  finSet('finRemind', '<div style="border:1px solid #c7d2fe;border-radius:8px;padding:10px 12px;margin:8px 0;background:#f8faff">' +
    '<h3 style="margin-top:0">Send payment reminders</h3>' +
    '<p class="subtitle">To the families of the <strong>' + ids.length + '</strong> pupil' + (ids.length === 1 ? '' : 's') + ' on this list who owe (' + escapeHtml(scope) + '). ' +
    'Each email shows what is owed for ' + escapeHtml(r.term) + ', what is still owed from earlier terms and the total, with a link to their invoice as it stands today. ' +
    'Families reminded in the last ' + r.reminderGapDays + ' days are left out.</p>' +
    (r.noInstructions ? '<p style="color:#BE123C">The payment instructions are blank, so the email will not say how to pay. Add them on the Invoices tab first.</p>' : '') +
    '<div class="finForm"><label>Pay by (optional)<input type="date" id="finRemPayBy"></label>' +
    '<label style="flex:1 1 320px">Your message (optional)<textarea id="finRemMsg" rows="2" maxlength="600" style="width:100%" placeholder="e.g. Kindly settle the balance before the mid-term break."></textarea></label></div>' +
    '<label class="check"><input type="checkbox" id="finRemRecent"> Include families reminded in the last ' + r.reminderGapDays + ' days</label>' +
    '<div class="finForm" style="margin-top:8px"><button type="button" data-fin="os-remind-check">Check who will get one</button><button type="button" data-fin="os-remind-close">Cancel</button></div>' +
    '<div id="finRemOut"></div></div>');
}
function finOsRemindParams() {
  return { session: FIN.os.session, term: FIN.os.term, basis: FIN.osF.basis, studentIds: FIN.remindIds,
    payBy: $('finRemPayBy').value, message: $('finRemMsg').value.trim(), ignoreRecent: $('finRemRecent').checked };
}
function finOsRemindCheck() {
  var params = finOsRemindParams();
  finSet('finRemOut', '<p class="subtitle">Checking...</p>');
  call('finSendReminders', Object.assign({ preview: true }, params)).then(function (p) {
    if (!p || !p.success) { finSet('finRemOut', '<p class="error">' + escapeHtml((p && p.error) || 'Could not check.') + '</p>'); return; }
    var who = function (l) { return l.map(function (x) { return escapeHtml(x.name) + ' (' + escapeHtml(x.className) + ')'; }).join(', '); };
    FIN.remindPlan = { params: params, toSend: p.toSend };
    finSet('finRemOut', '<p><strong>' + p.toSend + '</strong> reminder' + (p.toSend === 1 ? '' : 's') + ' to send, ' + finMoney(p.total) + ' outstanding between them.</p><ul>' +
      (p.recent.length ? '<li>' + p.recent.length + ' reminded in the last ' + p.gapDays + ' days — left out: ' + who(p.recent) + '</li>' : '') +
      (p.noEmail.length ? '<li style="color:#BE123C">' + p.noEmail.length + ' with no parent email — contact them another way: ' + who(p.noEmail) + '</li>' : '') +
      (p.nothing ? '<li>' + p.nothing + ' no longer owe — left out.</li>' : '') + '</ul>' +
      (p.toSend ? '<button type="button" data-fin="os-remind-send" style="background:#004AAD;color:#fff">Send ' + p.toSend + ' reminder' + (p.toSend === 1 ? '' : 's') + ' now</button>' : ''));
  }).catch(function () { finSet('finRemOut', '<p class="error">Could not reach the server.</p>'); });
}
function finOsRemindSend() {
  var plan = FIN.remindPlan; if (!plan) return;
  var runId = 'M' + Date.now(), sent = 0, failed = 0, fails = [];
  FIN.sending = true;
  var step = function () {
    call('finSendReminders', Object.assign({ preview: false, runId: runId }, plan.params)).then(function (x) {
      if (!x || !x.success) { FIN.sending = false; finSet('finRemOut', '<p class="error">' + escapeHtml((x && x.error) || 'Sending stopped.') + ' Press Check again to carry on: nobody already reminded is sent another.</p>'); return; }
      sent += x.sent; failed += x.failed; fails = fails.concat(x.failures || []);
      if (!x.done) { finSet('finRemOut', '<p><strong>Sending... ' + (sent + failed) + ' of ' + plan.toSend + '</strong> Keep this page open.</p>'); step(); return; }
      FIN.sending = false; FIN.remindPlan = null;
      finMsg(sent + ' reminder' + (sent === 1 ? '' : 's') + ' sent' + (failed ? ', ' + failed + ' failed' : '') + '.', !failed);
      var keep = '<p class="success">' + sent + ' reminder' + (sent === 1 ? '' : 's') + ' sent.</p>' +
        (fails.length ? '<p class="error">Not sent: ' + fails.map(escapeHtml).join('; ') + '</p>' : '');
      call('finGetOutstandingReport', { session: FIN.os.session, term: FIN.os.term }).then(function (g) {
        if (g && g.success) { FIN.os = g; finRenderOutstanding(); finSet('finRemind', keep); }
      });
    }).catch(function () { FIN.sending = false; finSet('finRemOut', '<p class="error">The connection dropped. Press Check again to carry on: nobody already reminded is sent another.</p>'); });
  };
  finSet('finRemOut', '<p><strong>Sending... 0 of ' + plan.toSend + '</strong> Keep this page open.</p>');
  step();
}

/* ---------- reports on what was paid for, and where ---------- */

function finLoadSplitReport() {
  var rg = FIN.srRange || {};
  call('finGetSplitReport', { session: FIN.session, term: FIN.term, from: rg.from || '', to: rg.to || '' }).then(function (r) {
    if (!r || !r.success) { finSet('finReportOut', ''); finMsg((r && r.error) || 'Could not load the report.'); return; }
    FIN.sr = r; FIN.session = r.session; FIN.term = r.term;
    if (r.sessions && r.sessions.length) FIN.sessions = r.sessions;
    FIN.srF = FIN.srF || { section: '', className: '', item: '', owingOnly: true };
    var k = FIN.reportKind;
    if (k === 'items') finRenderItemsReport(); else if (k === 'accounts') finRenderAccountsReport(); else finRenderCreditsReport();
  }).catch(function () { finSet('finReportOut', ''); finMsg('Could not reach the server.'); });
}
function finAcctLabel(code) { return (FIN.sr.labels || {})[code] || code; }
function finSrPupils() {
  var f = FIN.srF;
  return FIN.sr.pupils.filter(function (p) { return p.status === 'Active' && (!f.section || p.section === f.section) && (!f.className || p.className === f.className); });
}

function finRenderItemsReport() {
  var r = FIN.sr, f = FIN.srF;
  var sections = [], classes = [], items = {};
  r.pupils.forEach(function (p) {
    if (sections.indexOf(p.section) === -1) sections.push(p.section);
    if ((!f.section || p.section === f.section) && classes.indexOf(p.className) === -1) classes.push(p.className);
  });
  sections.sort(); classes.sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
  var list = finSrPupils();
  list.forEach(function (p) {
    p.items.forEach(function (i) {
      var x = items[i.code] || (items[i.code] = { code: i.code, name: i.name, account: i.account, pupils: 0, charged: 0, paid: 0, owed: 0, owing: 0 });
      x.pupils++; x.charged += i.charged; x.paid += i.paid; if (i.owed > 0.005) { x.owed += i.owed; x.owing++; }
    });
  });
  var codes = Object.keys(items).sort(function (a, b) { return items[b].charged - items[a].charged; });
  var opt = function (v, l, cur) { return '<option value="' + escapeHtml(v) + '"' + (v === cur ? ' selected' : '') + '>' + escapeHtml(l) + '</option>'; };
  var sum = codes.map(function (c) {
    var x = items[c];
    return '<tr' + (f.item === c ? ' style="background:#eef2ff"' : '') + '><td><button type="button" class="linkBtn" data-sr-item="' + escapeHtml(c) + '">' + escapeHtml(x.name) + '</button></td><td style="font-size:12px">' + escapeHtml(finAcctLabel(x.account)) + '</td><td>' + x.pupils + '</td><td>' + finMoney(x.charged) +
      '</td><td>' + finMoney(x.paid) + '</td><td><strong>' + finMoney(x.owed) + '</strong></td><td>' + x.owing + '</td><td>' + finPct(x.paid, x.charged) + '</td></tr>';
  }).join('') || '<tr><td colspan="8" class="subtitle">Nothing charged for this term yet.</td></tr>';
  var detail = '';
  if (f.item && items[f.item]) {
    var rows = [];
    list.forEach(function (p) { p.items.forEach(function (i) { if (i.code === f.item && (!f.owingOnly || i.owed > 0.005)) rows.push({ p: p, i: i }); }); });
    rows.sort(function (a, b) { return a.p.className.localeCompare(b.p.className, undefined, { numeric: true }) || a.p.name.localeCompare(b.p.name); });
    detail = '<h3>' + escapeHtml(items[f.item].name) + ' — ' + rows.length + ' pupil' + (rows.length === 1 ? '' : 's') + (f.owingOnly ? (rows.length === 1 ? ' owes' : ' owe') + ' for it' : ' charged') + '</h3>' +
      '<label class="check"><input type="checkbox" id="finSrOwing"' + (f.owingOnly ? ' checked' : '') + '> Only pupils who still owe for it</label>' +
      '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Pupil</th><th>Class</th><th>Charged (net)</th><th>Paid</th><th>Owed</th></tr></thead><tbody>' +
      (rows.map(function (x) { return '<tr data-fin-student="' + escapeHtml(x.p.id) + '" style="cursor:pointer"><td>' + escapeHtml(x.p.name) + '</td><td>' + escapeHtml(x.p.className) + '</td><td>' + finMoney(x.i.charged) + '</td><td>' + finMoney(x.i.paid) + '</td><td><strong>' + finMoney(x.i.owed) + '</strong></td></tr>'; }).join('') ||
        '<tr><td colspan="5" class="subtitle">Everyone has paid for it.</td></tr>') + '</tbody></table></div>';
  }
  finSet('finReportOut',
    '<div class="finForm">' + finTermOptions('finSrTerm', r.session + '|' + r.term) +
    '<label>Section <select id="finSrSection">' + opt('', 'All sections', f.section) + sections.map(function (x) { return opt(x, x, f.section); }).join('') + '</select></label>' +
    '<label>Class <select id="finSrClass">' + opt('', 'All classes', f.className) + classes.map(function (x) { return opt(x, x, f.className); }).join('') + '</select></label></div>' +
    '<p class="subtitle">Each fee for ' + escapeHtml(r.session + ', ' + r.term) + ': what was charged after discounts, what payments were put towards it, and what is still owed. Pick a fee to see who has and has not paid for it.' +
    (r.unsplit.length ? ' <strong style="color:#BE123C">' + r.unsplit.length + ' payment' + (r.unsplit.length === 1 ? ' is' : 's are') + ' not split yet, so ' + (r.unsplit.length === 1 ? 'it is' : 'they are') + ' not counted here</strong> (see Money by account).' : '') + '</p>' +
    '<div class="finForm" style="margin:8px 0"><button type="button" data-fin="sr-dl-itemsum">Download fee totals (CSV)</button><button type="button" data-fin="sr-dl-items">Download every pupil, fee by fee (CSV)</button></div>' +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Fee</th><th>Belongs to</th><th>Pupils</th><th>Charged (net)</th><th>Paid</th><th>Owed</th><th>Pupils owing</th><th>Paid %</th></tr></thead><tbody>' + sum + '</tbody></table></div>' + detail);
  FIN.srItems = items;
}

function finRenderAccountsReport() {
  var r = FIN.sr, rg = FIN.srRange || { from: r.from || '', to: r.to || '' }, E = r.canEdit;
  var accs = r.accounts, pays = r.payAccounts.slice();
  /* Payments recorded as "school main account" before the banks were separated. */
  if (r.received.School) pays.splice(3, 0, { code: 'School', label: 'School main account (bank not stated)' });
  var grp = function (c) { return /^School/.test(c) ? 'School' : c; };
  var recv = pays.map(function (a) { return '<div class="statCard"><span class="statLabel">Paid into ' + escapeHtml(a.label) + '</span><span class="statValue">' + finMoney(r.received[a.code] || 0) + '</span></div>'; }).join('') +
    '<div class="statCard"><span class="statLabel">All three school accounts</span><span class="statValue">' + finMoney(r.received['group:School'] || 0) + '</span></div>';
  var mx = '<table class="finTable"><thead><tr><th>Paid into ↓ / belongs to →</th>' + accs.map(function (a) { return '<th>' + escapeHtml(a.label) + '</th>'; }).join('') + '</tr></thead><tbody>' +
    pays.map(function (a) {
      return '<tr><td><strong>' + escapeHtml(a.label) + '</strong></td>' + accs.map(function (b) {
        var v = (r.matrix[a.code] || {})[b.code] || 0;
        return '<td' + (grp(a.code) !== b.code && v ? ' style="background:#fff7ed"' : '') + '>' + (v ? finMoney(v) : '—') + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody></table>';
  var flows = r.flows.filter(function (x) { return x.paidIn || x.passedOn; }).map(function (x) {
    return '<tr><td>' + escapeHtml(finAcctLabel(x.from)) + ' → ' + escapeHtml(finAcctLabel(x.to)) + '</td><td>' + finMoney(x.paidIn) + '</td><td>' + finMoney(x.passedOn) + '</td><td><strong style="color:' + (x.due > 0.005 ? '#BE123C' : '#15803d') + '">' + finMoney(x.due) + '</strong></td></tr>';
  }).join('') || '<tr><td colspan="4" class="subtitle">No money has gone into the wrong account.</td></tr>';
  var opts = r.payAccounts.map(function (a) { return '<option value="' + escapeHtml(a.code) + '">' + escapeHtml(a.label) + '</option>'; }).join('');
  var xfers = r.transfers.map(function (t) {
    return '<tr' + (t.status !== 'Valid' ? ' style="color:#888;text-decoration:line-through"' : '') + '><td>' + escapeHtml(t.date) + '</td><td>' + escapeHtml(finAcctLabel(t.from)) + ' → ' + escapeHtml(finAcctLabel(t.to)) + '</td><td>' + finMoney(t.amount) +
      '</td><td>' + escapeHtml(t.reference) + (t.note ? ' — ' + escapeHtml(t.note) : '') + '</td><td>' + escapeHtml(t.by) + '</td><td>' + (E && t.status === 'Valid' ? '<button type="button" class="linkBtn" data-fin="xfer-cancel" data-id="' + escapeHtml(t.id) + '">Cancel</button>' : '') + '</td></tr>';
  }).join('') || '<tr><td colspan="6" class="subtitle">None recorded.</td></tr>';
  var unsplit = r.unsplit.map(function (u) { return '<tr data-fin-student="' + escapeHtml(u.studentId) + '" style="cursor:pointer"><td>' + escapeHtml(u.date) + '</td><td>' + escapeHtml(u.name) + '</td><td>' + escapeHtml(u.className) + '</td><td>' + finMoney(u.amount) + '</td><td>' + escapeHtml(u.receiptNo) + '</td></tr>'; }).join('');
  var acctRows = r.itemAccounts.filter(function (i) { return i.code !== 'OTH'; }).map(function (i) {
    return '<tr><td>' + escapeHtml(i.name) + '</td><td>' + (E ? '<select data-item-acct="' + escapeHtml(i.code) + '">' + accs.map(function (a) { return '<option value="' + escapeHtml(a.code) + '"' + (a.code === i.account ? ' selected' : '') + '>' + escapeHtml(a.label) + '</option>'; }).join('') + '</select>' : escapeHtml(finAcctLabel(i.account))) + '</td></tr>';
  }).join('');
  finSet('finReportOut',
    '<div class="finForm"><label>From<input id="finSrFrom" type="date" value="' + escapeHtml(rg.from || '') + '"></label><label>To<input id="finSrTo" type="date" value="' + escapeHtml(rg.to || '') + '"></label><button type="button" data-fin="sr-run">Show</button></div>' +
    '<p class="subtitle">Payments split from ' + escapeHtml(r.splitFrom) + (rg.from || rg.to ? ', dated ' + escapeHtml((rg.from || '…') + ' to ' + (rg.to || '…')) : ', all dates') + '.</p>' +
    '<div class="statGrid">' + recv + '</div>' +
    '<h3>Where it went and whose it is</h3><div style="overflow-x:auto">' + mx + '</div>' +
    '<p class="subtitle">Shaded: money paid into one account that belongs to another.</p>' +
    '<h3>To pass on</h3><p class="subtitle">All dates. Paid into the wrong account, less what has been passed on.</p>' +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>From → to</th><th>Paid into the wrong account</th><th>Passed on</th><th>Still to pass on</th></tr></thead><tbody>' + flows + '</tbody></table></div>' +
    '<button type="button" data-fin="sr-dl-flows">Download (CSV)</button>' +
    (E ? '<h3>Record money passed on</h3><div class="finForm"><label>From<select id="finXferFrom">' + opts + '</select></label><label>To<select id="finXferTo">' + opts + '</select></label>' +
      '<label>Amount (₦)<input id="finXferAmount" type="number" min="1" step="any"></label><label>Date<input id="finXferDate" type="date" value="' + finTodayStr() + '" max="' + finTodayStr() + '"></label>' +
      '<label>Reference<input id="finXferRef" type="text" maxlength="80"></label><label>Note<input id="finXferNote" type="text" maxlength="200"></label>' +
      '<button type="button" data-fin="xfer-save">Save</button></div>' : '') +
    '<h3>Money passed on</h3><div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Date</th><th>From → to</th><th>Amount</th><th>Reference</th><th>By</th><th></th></tr></thead><tbody>' + xfers + '</tbody></table></div>' +
    (unsplit ? '<h3 style="color:#BE123C">Payments not split yet (' + r.unsplit.length + ')</h3><p class="subtitle">Recorded from ' + escapeHtml(r.splitFrom) + ' before splitting began. Open each pupil and press Split.</p>' +
      '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Date</th><th>Pupil</th><th>Class</th><th>Amount</th><th>Receipt</th></tr></thead><tbody>' + unsplit + '</tbody></table></div>' : '') +
    '<details style="margin-top:14px"><summary><strong>Which account each fee belongs to</strong></summary><div style="overflow-x:auto"><table class="finTable"><tbody>' + acctRows + '</tbody></table></div>' +
    (E ? '<button type="button" data-fin="acct-save">Save accounts</button><p class="subtitle">Applies to payments split from now on.</p>' : '') + '</details>');
  if ($('finXferTo')) $('finXferTo').value = 'Transport vendor';
  if ($('finXferFrom')) $('finXferFrom').value = 'School - Access Bank';
}
function finXferSave() {
  var from = $('finXferFrom').value, to = $('finXferTo').value, amount = Number($('finXferAmount').value);
  if (from === to || (/^School/.test(from) && /^School/.test(to))) { finMsg('Choose accounts of two different owners: the school, the Cooperative or the transport vendor.'); return; }
  if (!(amount > 0)) { finMsg('Enter the amount passed on.'); return; }
  finAsk('Record <strong>' + finMoney(amount) + '</strong> passed on from the ' + escapeHtml(finAcctLabel(from)) + ' to the ' + escapeHtml(finAcctLabel(to)) + '?', 'Save', function () {
    call('finRecordTransfer', { from: from, to: to, amount: amount, date: $('finXferDate').value, reference: $('finXferRef').value.trim(), note: $('finXferNote').value.trim() }).then(function (r) {
      finSet('finConfirm', '');
      if (r && r.success) { finMsg('Recorded.', true); finLoadSplitReport(); } else finMsg((r && r.error) || 'Not saved.');
    }).catch(finFail);
  });
}
function finAcctSave() {
  var map = {};
  document.querySelectorAll('[data-item-acct]').forEach(function (s) { map[s.getAttribute('data-item-acct')] = s.value; });
  call('finSaveItemAccounts', { accounts: map }).then(function (r) {
    if (r && r.success) { finMsg(r.changed ? r.changed + ' fee' + (r.changed === 1 ? '' : 's') + ' moved to another account.' : 'No change.', true); finLoadSplitReport(); } else finMsg((r && r.error) || 'Not saved.');
  }).catch(finFail);
}

function finRenderCreditsReport() {
  var r = FIN.sr, rows = [], byPurpose = {};
  r.pupils.forEach(function (p) {
    p.credits.forEach(function (c) {
      rows.push({ p: p, c: c });
      var k = c.purpose.split(' — ')[0]; byPurpose[k] = (byPurpose[k] || 0) + c.amount;
    });
  });
  rows.sort(function (a, b) { return a.p.className.localeCompare(b.p.className, undefined, { numeric: true }) || a.p.name.localeCompare(b.p.name); });
  var total = rows.reduce(function (n, x) { return n + x.c.amount; }, 0);
  finSet('finReportOut',
    '<p class="subtitle">Money paid on top of what was owed, with what it is for. A credit is used by changing the split of the payment it came from, on the pupil\u2019s page.</p>' +
    '<div class="statGrid"><div class="statCard"><span class="statLabel">Credits held</span><span class="statValue">' + finMoney(total) + '</span></div>' +
    Object.keys(byPurpose).sort().map(function (k) { return '<div class="statCard"><span class="statLabel">' + escapeHtml(k) + '</span><span class="statValue">' + finMoney(byPurpose[k]) + '</span></div>'; }).join('') + '</div>' +
    '<button type="button" data-fin="sr-dl-credits" style="margin:8px 0">Download (CSV)</button>' +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Pupil</th><th>Class</th><th>Amount</th><th>For</th><th>Belongs to</th><th>Paid</th></tr></thead><tbody>' +
    (rows.map(function (x) { return '<tr data-fin-student="' + escapeHtml(x.p.id) + '" style="cursor:pointer"><td>' + escapeHtml(x.p.name) + (x.p.status !== 'Active' ? ' <em>(withdrawn)</em>' : '') + '</td><td>' + escapeHtml(x.p.className) + '</td><td>' + finMoney(x.c.amount) + '</td><td>' + escapeHtml(x.c.purpose) + '</td><td style="font-size:12px">' + escapeHtml(finAcctLabel(x.c.account)) + '</td><td>' + escapeHtml(x.c.date) + '</td></tr>'; }).join('') ||
      '<tr><td colspan="6" class="subtitle">No credits held.</td></tr>') + '</tbody></table></div>');
}

function finSrDownload(what) {
  var r = FIN.sr, t = r.session.replace('/', '-') + '_' + r.term.replace(' ', ''), round = function (n) { return Math.round(n * 100) / 100; };
  if (what === 'items') {
    var rows = [];
    finSrPupils().forEach(function (p) { p.items.forEach(function (i) { rows.push([p.id, p.name, p.className, p.section, i.name, finAcctLabel(i.account), round(i.charged), round(i.paid), round(i.owed)]); }); });
    finDownloadCsv('fees_by_item_pupils_' + t, ['Student ID', 'Name', 'Class', 'Section', 'Fee', 'Belongs to', 'Charged net', 'Paid', 'Owed'], rows);
  } else if (what === 'itemsum') {
    var it = FIN.srItems || {};
    finDownloadCsv('fees_by_item_totals_' + t, ['Fee', 'Belongs to', 'Pupils', 'Charged net', 'Paid', 'Owed', 'Pupils owing'],
      Object.keys(it).map(function (c) { var x = it[c]; return [x.name, finAcctLabel(x.account), x.pupils, round(x.charged), round(x.paid), round(x.owed), x.owing]; }));
  } else if (what === 'flows') {
    finDownloadCsv('money_to_pass_on', ['From', 'To', 'Paid into the wrong account', 'Passed on', 'Still to pass on'],
      r.flows.map(function (x) { return [finAcctLabel(x.from), finAcctLabel(x.to), x.paidIn, x.passedOn, x.due]; }));
  } else if (what === 'credits') {
    var cr = [];
    r.pupils.forEach(function (p) { p.credits.forEach(function (c) { cr.push([p.id, p.name, p.className, c.amount, c.purpose, finAcctLabel(c.account), c.date, c.paymentId]); }); });
    finDownloadCsv('credits_held', ['Student ID', 'Name', 'Class', 'Amount', 'For', 'Belongs to', 'Paid on', 'Payment ID'], cr);
  }
}

/* ---------- payments received report ---------- */

function finRunReport() {
  var from = $('finFrom').value, to = $('finTo').value;
  if (!from || !to || from > to) { finMsg('Choose a valid date range.'); return; }
  finMsg(''); FIN.reportRange = { from: from, to: to };
  finSet('finReportOut', '<p class="subtitle">Loading...</p>');
  call('finGetPaymentsReport', { from: from, to: to }).then(function (r) {
    if (!r || !r.success) { finSet('finReportOut', ''); finMsg((r && r.error) || 'Could not load the report.'); return; }
    FIN.report = r; finRenderReportOut();
  }).catch(function () { finSet('finReportOut', ''); finMsg('Could not reach the server.'); });
}
function finRenderReportOut() {
  var r = FIN.report;
  var kv = function (o) { return Object.keys(o).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); }).map(function (k) { return '<li>' + escapeHtml(k || 'Unknown') + ': <strong>' + finMoney(o[k]) + '</strong></li>'; }).join(''); };
  var byClass = {};
  r.payments.forEach(function (p) { byClass[p.className] = (byClass[p.className] || 0) + p.amount; });
  var rows = r.payments.map(function (p) {
    return '<tr><td>' + escapeHtml(p.date) + '</td><td>' + escapeHtml(p.name) + '</td><td>' + escapeHtml(p.className) + '</td><td>' + finMoney(p.amount) + '</td><td>' + escapeHtml(p.method) + '</td><td>' + escapeHtml(p.receiptNo) + '</td></tr>';
  }).join('') || '<tr><td colspan="6" class="subtitle">No payments in this period.</td></tr>';
  finSet('finReportOut',
    '<h3>' + escapeHtml(r.from) + ' to ' + escapeHtml(r.to) + ': ' + finMoney(r.total) + ' in ' + r.count + ' payment' + (r.count === 1 ? '' : 's') + '</h3>' +
    '<div class="finForm"><button type="button" data-fin="dl-report">Download payments (CSV)</button><button type="button" data-fin="dl-report-classes">Download by class (CSV)</button></div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:24px"><div><strong>By method</strong><ul>' + kv(r.byMethod) + '</ul></div><div><strong>By section</strong><ul>' + kv(r.bySection) + '</ul></div>' +
    '<div><strong>By class</strong><ul>' + kv(byClass) + '</ul></div></div>' +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Date</th><th>Student</th><th>Class</th><th>Amount</th><th>Method</th><th>Receipt</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    '<p class="subtitle">Reversed payments appear with their reversal, so the total is net.</p>');
}

/* ---------- printing ----------
   The window is opened at the moment of the click, before the server answers,
   because a browser blocks a window opened later. If it is blocked anyway, the
   page is downloaded instead, to be opened and printed from there. */

function finPrintWindow() {
  var w = null;
  try { w = window.open('', '_blank'); } catch (e) { w = null; }
  if (w) { try { w.document.write('<p style="font-family:sans-serif;padding:20px">Preparing invoices...</p>'); } catch (e2) { /* ignore */ } }
  return w;
}
function finPrintInto(w, html, name) {
  if (w && !w.closed) { w.document.open(); w.document.write(html); w.document.close(); return; }
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = (name || 'invoices') + '_' + finTodayStr() + '.html';
  document.body.appendChild(a); a.click(); a.remove();
  finMsg('Your browser blocked the print window, so the invoices were downloaded instead. Open the file and print it.', true);
}

function finTermKey() { return FIN.session + '|' + FIN.term; }
function finTermOptions(id, sel, extra) {
  var seen = {}, o = [];
  (FIN.sessions || []).concat(extra || []).concat([{ session: FIN.session, term: FIN.term }]).forEach(function (s) {
    if (!s || !s.session) return;
    var k = s.session + '|' + s.term; if (!seen[k]) { seen[k] = 1; o.push(k); }
  });
  o.sort();
  return '<select id="' + id + '" aria-label="Session and term">' + o.map(function (k) {
    return '<option value="' + escapeHtml(k) + '"' + (k === sel ? ' selected' : '') + '>' + escapeHtml(k.replace('|', ' — ')) + '</option>';
  }).join('') + '</select>';
}
function finNextTerm(session, term) {
  var i = ['Term 1', 'Term 2', 'Term 3'].indexOf(term);
  if (i > -1 && i < 2) return { session: session, term: ['Term 1', 'Term 2', 'Term 3'][i + 1] };
  var m = /^(\d{4})\/(\d{4})$/.exec(session || '');
  return m ? { session: (Number(m[1]) + 1) + '/' + (Number(m[2]) + 1), term: 'Term 1' } : { session: session, term: term };
}
var FIN_SCOPE_LABEL = { 'All fees': 'All fees', TUI: 'Tuition', 'TUI,EXL': 'Tuition and After School Lessons', EXL: 'After School Lessons' };
function finScopeLabel(s) { return FIN_SCOPE_LABEL[s] || s; }
function finAwardAmount(a) { return a.type === 'Percentage' ? a.percent + '%' : finMoney(a.amount) + ' a term'; }

/* ---------- new term (fee schedule, new pupils, charging, reset) ---------- */

function finLoadSchedule() {
  finSet('finBody', '<p class="subtitle">Loading...</p>');
  call('finGetFeeSchedule', { session: FIN.session, term: FIN.term }).then(function (r) {
    if (!r || !r.success) { finSet('finBody', ''); finMsg((r && r.error) || 'Could not load the fee schedule.'); return; }
    FIN.schedule = r; FIN.canEdit = !!r.canEdit; FIN.chargePreview = null; FIN.resetPreview = null; finRenderSchedule();
    if (FIN.canEdit) finLoadNewPupils();
  }).catch(function () { finSet('finBody', ''); finMsg('Could not reach the server.'); });
}

function finRenderSchedule() {
  var r = FIN.schedule, E = FIN.canEdit, k = r.session + '|' + r.term;
  var codeOpts = r.itemList.map(function (i) { return '<option value="' + escapeHtml(i.code) + '">' + escapeHtml(i.name) + '</option>'; }).join('');
  var variants = r.variants.map(function (v) {
    return '<details><summary><strong>' + escapeHtml(v.variant) + '</strong> — ' + finMoney(v.total) + '</summary><table class="finTable"><tbody>' + v.items.map(function (i) {
      return '<tr><td>' + escapeHtml(i.name) + '</td><td style="text-align:right">' + (E ? '<input type="number" min="0" step="any" value="' + i.amount + '" data-fin-amt data-variant="' + escapeHtml(v.variant) + '" data-code="' + escapeHtml(i.code) + '" style="width:110px"> <button type="button" class="linkBtn" data-fin="save-amt" data-variant="' + escapeHtml(v.variant) + '" data-code="' + escapeHtml(i.code) + '">Save</button>' : finMoney(i.amount)) + '</td></tr>';
    }).join('') + '</tbody></table>' +
      (E ? '<div class="finForm"><label>Add item<select data-fin-newcode="' + escapeHtml(v.variant) + '">' + codeOpts + '</select></label><label>Amount<input type="number" min="1" step="any" data-fin-newamt="' + escapeHtml(v.variant) + '" style="width:110px"></label><button type="button" data-fin="add-item" data-variant="' + escapeHtml(v.variant) + '">Add</button></div>' : '') + '</details>';
  }).join('') || '<p class="subtitle">No fee schedule has been set up for this term.</p>';

  var step = function (n, title, body) {
    return '<div style="border-left:4px solid #004AAD;padding:2px 0 2px 12px;margin:18px 0"><h3 style="margin:4px 0">' + n + '. ' + title + '</h3>' + body + '</div>';
  };
  var nxt = finNextTerm(r.session, r.term);
  var html = '<div style="margin-bottom:8px">' + finTermOptions('finSchedTerm', k) + '</div>' +
    '<p class="subtitle">' + (E ? 'Setting up <strong>' + escapeHtml(r.session + ', ' + r.term) + '</strong>. Work down the steps in order — each depends on the one before it.'
      : 'Fee amounts for the selected term.') + '</p>';

  if (E) {
    html += step(1, 'Set the current term', '<p class="subtitle">Everything you record from now on — payments, discounts, charges — is filed under this term.</p>' +
      '<div class="finForm"><label>Session<input id="finCurSession" value="' + escapeHtml(r.session) + '" style="width:110px"></label><label>Term<select id="finCurTerm">' +
      ['Term 1', 'Term 2', 'Term 3'].map(function (t) { return '<option' + (t === r.term ? ' selected' : '') + '>' + t + '</option>'; }).join('') +
      '</select></label><button type="button" data-fin="set-current">Set current term</button></div>');
    html += step(2, 'Fee schedule', '<p class="subtitle">Copy the previous term, then change what is different. Changing an amount only affects charges made from then on.</p>' +
      variants + '<div class="finForm"><label>Copy from' + finTermOptions('finCopyFrom', k) + '</label><label>To session<input id="finCopyToSession" value="' + escapeHtml(nxt.session) + '" style="width:110px"></label>' +
      '<label>To term<select id="finCopyToTerm">' + ['Term 1', 'Term 2', 'Term 3'].map(function (t) { return '<option' + (t === nxt.term ? ' selected' : '') + '>' + t + '</option>'; }).join('') +
      '</select></label><button type="button" data-fin="copy-sched">Copy fees</button></div>');
    html += step(3, 'Scholarships', '<p class="subtitle">End what should end and grant what should start <strong>before</strong> charging — an award added afterwards does not reach a pupil already charged.</p>' +
      '<button type="button" data-fin-sub="awards">Review scholarships</button>');
    html += step(4, 'The school roll', '<p class="subtitle">Bring the fee records up to date with the school roll: class moves, New pupils becoming Returning at a new school year, and pupils who have left. Then create fee records for anyone new.</p>' +
      '<button type="button" data-fin="roll-preview">Check the school roll</button><div id="finRollOut"></div>' +
      '<h4 style="margin:14px 0 4px 0">Pupils with no fee record</h4><div id="finNewPupils"><p class="subtitle">Checking the school roll...</p></div>');
    html += step(5, 'Charge the term', '<p class="subtitle">Optional services (meals, shuttle, clubs, After School Lessons) are charged with the term. Check their prices and who has them first: ' +
      '<button type="button" class="linkBtn" data-fin-sub="services">Optional services</button>. Preview first. Nothing is charged until you press the second button.</p>' +
      '<button type="button" data-fin="chg-preview">Preview the charge for ' + escapeHtml(r.session + ' ' + r.term) + '</button><div id="finChgOut"></div>');
    html += step(6, 'Send invoices', '<p class="subtitle">Once the term is charged, send every family its invoice.</p><button type="button" data-fin-sub="invoices">Go to Invoices</button>');
    html += '<div style="border:2px solid #9b1c1c;border-radius:8px;padding:10px 14px;margin:26px 0 10px 0"><h3 style="margin:4px 0;color:#9b1c1c">Reset this term</h3>' +
      '<p class="subtitle">Only if the term was charged wrongly — the wrong schedule, wrong amounts, an award missed for many pupils. It reverses every charge the charge run made for ' +
      escapeHtml(r.session + ' ' + r.term) + ' and cancels the scholarship deductions it applied, so you can put things right and charge again. Payments, charges you added by hand and one-off discounts are not touched.</p>' +
      '<label class="check"><input type="checkbox" id="finResetSched"> Also remove this term’s fee schedule, so it can be copied again (a copy is kept)</label> ' +
      '<button type="button" data-fin="reset-preview">Preview the reset</button><div id="finResetOut"></div></div>';
  } else {
    html += variants +
      '<h3>Charge preview</h3><p class="subtitle">See what charging this term would do. Only the Bursar can charge.</p>' +
      '<button type="button" data-fin="chg-preview">Preview the charge for ' + escapeHtml(r.session + ' ' + r.term) + '</button><div id="finChgOut"></div>';
  }
  finSet('finBody', html);
}

/* step 4: pupils on the school roll with no fee record */
function finLoadNewPupils() {
  call('finListNewPupils', {}).then(function (r) {
    if (!r || !r.success) { finSet('finNewPupils', '<p class="error">' + escapeHtml((r && r.error) || 'Could not check the school roll.') + '</p>'); return; }
    FIN.newPupils = r.pupils; finRenderNewPupils();
  }).catch(function () { finSet('finNewPupils', '<p class="error">Could not reach the server.</p>'); });
}
function finRenderNewPupils() {
  var list = FIN.newPupils || [];
  if (!list.length) { finSet('finNewPupils', '<p class="subtitle">Every pupil on the school roll has a fee record.</p>'); return; }
  finSet('finNewPupils', '<p><strong>' + list.length + '</strong> pupil' + (list.length === 1 ? ' is' : 's are') + ' on the school roll with no fee record, so they cannot be charged yet. ' +
    'Choose New or Returning (and the track for SSS) and create the record. A pupil joining after Term 1 is charged the annual fees when the term is charged.</p>' +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Pupil</th><th>Class</th><th>Learner</th><th>Track</th><th></th></tr></thead><tbody>' +
    list.map(function (p) {
      return '<tr><td>' + escapeHtml(p.name) + '<div class="subtitle" style="font-size:12px">' + escapeHtml(p.id) + (p.hasEmail ? '' : ' — no parent email') + '</div></td><td>' + escapeHtml(p.className) + '</td>' +
        '<td><select data-np-learner="' + escapeHtml(p.id) + '"><option>New</option><option>Returning</option></select></td>' +
        '<td>' + (p.needsTrack ? '<select data-np-track="' + escapeHtml(p.id) + '"><option value="">Choose...</option><option>Science</option><option>Arts &amp; Commercial</option></select>' : '') + '</td>' +
        '<td><button type="button" data-fin="np-create" data-id="' + escapeHtml(p.id) + '">Create fee record</button></td></tr>';
    }).join('') + '</tbody></table></div>');
}
function finNewPupilCreate(id) {
  var p = (FIN.newPupils || []).find(function (x) { return x.id === id; });
  var learner = document.querySelector('[data-np-learner="' + id.replace(/"/g, '\\"') + '"]').value;
  var t = document.querySelector('[data-np-track="' + id.replace(/"/g, '\\"') + '"]');
  var track = t ? t.value : '';
  if (p && p.needsTrack && !track) { finMsg('Choose Science or Arts & Commercial for ' + p.name + '.'); return; }
  finAsk('Create a fee record for <strong>' + escapeHtml(p ? p.name : id) + '</strong> (' + escapeHtml(p ? p.className : '') + ') as a <strong>' + escapeHtml(learner) + '</strong> pupil' +
    (track ? ', ' + escapeHtml(track) : '') + '? Nothing is charged yet.', 'Create', function () {
    call('finCreateProfile', { studentId: id, learnerType: learner, track: track, session: FIN.schedule.session, term: FIN.schedule.term }).then(function (r) {
      finSet('finConfirm', '');
      if (!r || !r.success) { finMsg((r && r.error) || 'Not created.'); return; }
      FIN.newPupils = FIN.newPupils.filter(function (x) { return x.id !== id; });
      finRenderNewPupils();
      finMsg('Fee record created' + (r.variant ? ' on ' + r.variant : ' — but no fee column matches the class, so they cannot be charged until that is sorted') + '.' +
        (r.hasEmail ? '' : ' There is no parent email on the school roll; add one on the pupil\'s fee profile.'), !!r.variant);
    }).catch(finFail);
  });
}

/* step 4: the school roll -- class moves, New -> Returning, leavers */
function finRollPreview() {
  var r = FIN.schedule;
  finSet('finRollOut', '<p class="subtitle">Comparing the fee records with the school roll...</p>');
  call('finSyncRoll', { session: r.session, term: r.term, preview: true }).then(function (x) {
    if (!x || !x.success) { finSet('finRollOut', '<p class="error">' + escapeHtml((x && x.error) || 'Could not check the school roll.') + '</p>'); return; }
    FIN.roll = x; finRenderRoll();
  }).catch(function () { finSet('finRollOut', '<p class="error">Could not reach the server.</p>'); });
}
function finRenderRoll() {
  var x = FIN.roll, E = FIN.canEdit;
  var nothing = !x.changes.length && !x.leavers.length;
  var trackFor = {}; x.needsTrack.forEach(function (p) { trackFor[p.id] = true; });
  var rowFor = function (c) {
    var bits = [];
    if (c.fromClass !== c.toClass) bits.push(escapeHtml(c.fromClass || '(none)') + ' → <strong>' + escapeHtml(c.toClass) + '</strong>');
    if (c.fromLearner !== c.toLearner) bits.push(escapeHtml(c.fromLearner || '(blank)') + ' → <strong>' + escapeHtml(c.toLearner) + '</strong>');
    if (c.previousName) bits.push('name was ' + escapeHtml(c.previousName));
    var fee = trackFor[c.id]
      ? (E ? '<select data-roll-track="' + escapeHtml(c.id) + '"><option value="">Choose track...</option><option>Science</option><option>Arts &amp; Commercial</option></select>' : '<span style="color:#BE123C">needs a track</span>')
      : (c.fromVariant !== c.toVariant ? escapeHtml(c.fromVariant || '(none)') + ' → ' + escapeHtml(c.toVariant || '(none)') : escapeHtml(c.toVariant));
    return '<tr><td>' + escapeHtml(c.name) + '<div class="subtitle" style="font-size:12px">' + escapeHtml(c.id) + '</div></td><td>' + (bits.join('<br>') || '—') + '</td><td>' + fee +
      (c.chargedAtOldRate ? '<div style="color:#BE123C;font-size:12px">Already charged for this term at the old fee column</div>' : '') + '</td></tr>';
  };
  var html = '<p><strong>' + x.changes.length + '</strong> fee record' + (x.changes.length === 1 ? '' : 's') + ' to update: ' + x.classMoves + ' class move' + (x.classMoves === 1 ? '' : 's') +
    ', ' + x.toReturning + ' New → Returning. <strong>' + x.leavers.length + '</strong> no longer on the school roll.</p>';
  if (x.changes.length) {
    html += '<details' + (x.changes.length <= 40 ? ' open' : '') + '><summary><strong>Changes (' + x.changes.length + ')</strong></summary><div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Pupil</th><th>Change</th><th>Fee column</th></tr></thead><tbody>' +
      x.changes.map(rowFor).join('') + '</tbody></table></div></details>';
  }
  if (x.needsTrack.length) html += '<p style="color:#BE123C">' + x.needsTrack.length + ' pupil' + (x.needsTrack.length === 1 ? ' is' : 's are') + ' moving into SSS and need' + (x.needsTrack.length === 1 ? 's' : '') + ' a track. Choose it in the table; without one there is no fee column, so they cannot be charged.</p>';
  if (x.noFeeColumn.length) html += '<details open><summary style="color:#BE123C"><strong>No fee column for their class (' + x.noFeeColumn.length + ')</strong></summary><ul>' +
    x.noFeeColumn.map(function (p) { return '<li>' + escapeHtml(p.name) + ' — ' + escapeHtml(p.className) + '</li>'; }).join('') + '</ul><p class="subtitle">The class name on the roll does not match any fee column. Ask Head of IT to check it.</p></details>';
  if (x.leavers.length) {
    html += '<details' + (x.leavers.length <= 40 ? ' open' : '') + '><summary><strong>Not on the school roll (' + x.leavers.length + ')</strong></summary><ul>' +
      x.leavers.map(function (l) { return '<li>' + escapeHtml(l.name) + ' — ' + escapeHtml(l.className) + (l.balance > 0 ? ' — owes ' + finMoney(l.balance) + ' (kept)' : '') + '</li>'; }).join('') + '</ul></details>' +
      (x.suspiciousLeavers ? '<p class="error">More than half the pupils are missing from the school roll. That looks like a problem with the roll, not leavers. Ask Head of IT to check it before marking anyone withdrawn.</p>' :
        (E ? '<label class="check"><input type="checkbox" id="finRollWithdraw" checked> Mark these pupils as Withdrawn (they keep their history and anything they owe)</label>' : ''));
  }
  if (x.chargedAtOldRate) html += '<p class="subtitle" style="color:#BE123C">' + x.chargedAtOldRate + ' of them ' + (x.chargedAtOldRate === 1 ? 'was' : 'were') + ' already charged for ' + escapeHtml(x.session + ' ' + x.term) + ' at the old fee column. Updating does not change that charge: undo their term charge on their page and charge them again.</p>';
  if (x.withdrawnOnRoll.length) html += '<p class="subtitle">' + x.withdrawnOnRoll.length + ' pupil' + (x.withdrawnOnRoll.length === 1 ? ' is' : 's are') + ' marked Withdrawn here but still on the school roll: ' +
    x.withdrawnOnRoll.slice(0, 20).map(function (p) { return escapeHtml(p.name); }).join(', ') + (x.withdrawnOnRoll.length > 20 ? '…' : '') + '. If one has come back, set them Active on their fee profile.</p>';
  if (nothing) html = '<p class="subtitle">The fee records match the school roll: no class moves, nobody to make Returning, nobody missing from the roll.</p>' + html.replace(/^<p>.*?<\/p>/, '');
  if (E && !nothing) html += '<button type="button" data-fin="roll-apply">Update the fee records</button>';
  finSet('finRollOut', html);
}
function finRollApply() {
  var x = FIN.roll, tracks = {}, missing = 0;
  x.needsTrack.forEach(function (p) {
    var el = document.querySelector('[data-roll-track="' + p.id.replace(/"/g, '\\"') + '"]');
    if (el && el.value) tracks[p.id] = el.value; else missing++;
  });
  var w = $('finRollWithdraw'), withdraw = !!(w && w.checked);
  finAsk('Update <strong>' + x.changes.length + '</strong> fee record' + (x.changes.length === 1 ? '' : 's') + ' from the school roll' +
    (withdraw && x.leavers.length ? ' and mark <strong>' + x.leavers.length + '</strong> pupil' + (x.leavers.length === 1 ? '' : 's') + ' Withdrawn' : '') + '?' +
    (missing ? ' ' + missing + ' pupil' + (missing === 1 ? '' : 's') + ' moving into SSS still ha' + (missing === 1 ? 's' : 've') + ' no track and will have no fee column until you set one.' : '') +
    ' Nothing is charged.', 'Update', function () {
    call('finSyncRoll', { session: x.session, term: x.term, preview: false, tracks: tracks, withdrawLeavers: withdraw }).then(function (r) {
      finSet('finConfirm', '');
      if (!r || !r.success) { finMsg((r && r.error) || 'Nothing was changed.'); return; }
      finMsg(r.changed + ' fee record' + (r.changed === 1 ? '' : 's') + ' updated' + (r.withdrawn ? ', ' + r.withdrawn + ' marked Withdrawn' : '') + '.', true);
      finRollPreview();
    }).catch(finFail);
  });
}

/* step 5: charge the term */
function finChargePreview() {
  var r = FIN.schedule;
  finSet('finChgOut', '<p class="subtitle">Working out the preview...</p>');
  call('finGenerateInvoices', { session: r.session, term: r.term, preview: true }).then(function (x) {
    if (!x || !x.success) { finSet('finChgOut', ''); finMsg((x && x.error) || 'Could not preview.'); return; }
    FIN.chargePreview = { session: r.session, term: r.term, summary: x.summary }; finMsg('');
    var s = x.summary;
    var list = function (title, items, fmt, warn) {
      if (!items || !items.length) return '';
      return '<details' + (warn ? ' open' : '') + '><summary' + (warn ? ' style="color:#BE123C"' : '') + '><strong>' + title + ' (' + items.length + ')</strong></summary><ul>' +
        items.slice(0, 300).map(function (i) { return '<li>' + fmt(i) + '</li>'; }).join('') + '</ul></details>';
    };
    var who = function (i) { return escapeHtml(i.name) + ' — ' + escapeHtml(i.className || ''); };
    var cards = '<div class="statGrid">' +
      '<div class="statCard"><span class="statLabel">Pupils to charge</span><span class="statValue">' + s.students + '</span></div>' +
      '<div class="statCard"><span class="statLabel">Gross charge</span><span class="statValue">' + finMoney(s.total) + '</span></div>' +
      '<div class="statCard"><span class="statLabel">Scholarships</span><span class="statValue good">' + finMoney(s.scholarships) + '</span></div>' +
      '<div class="statCard"><span class="statLabel">Net to collect</span><span class="statValue">' + finMoney(s.net) + '</span></div></div>';
    finSet('finChgOut', cards +
      '<p class="subtitle">Read the net figure. ' + s.alreadyInvoiced + ' already charged and left alone.</p>' +
      list('New to the session — annual fees added', s.joiners, function (j) {
        return who(j) + ': ' + finMoney(j.catchUp) + ' (' + escapeHtml(j.items.join(', ')) + ')' +
          (j.examFlags.length ? '<br><span style="color:#BE123C">Not added: ' + escapeHtml(j.examFlags.join(', ')) + '. Add it with Add charge if they will sit the exam.</span>' : '');
      }, true) +
      (s.joiners && s.joiners.length ? '<p class="subtitle">Each of them joined this session and has not been charged before, so they pay the annual fees now.</p>' : '') +
      list('Not charged for an earlier term — this term only', s.notChargedEarlier, who) +
      (s.notChargedEarlier && s.notChargedEarlier.length ? '<p class="subtitle">These pupils were on the books before but have no charges for an earlier term this session (a child on a free place who was never billed, say). They are charged this term only. If one of them actually joined this term, set Joined on their fee profile and preview again.</p>' : '') +
      list('Scholarship holders', s.scholarList, function (i) { return who(i) + ': ' + finMoney(i.charged) + ' less ' + finMoney(i.remitted) + ' = ' + finMoney(i.net); }) +
      list('Award not applied — already charged', s.awardNotApplied, function (i) { return who(i) + ': ' + escapeHtml(i.awardId + ' ' + i.reason) + '. Apply it as a one-off discount.'; }, true) +
      list('No fee column — profile incomplete', s.noVariantList, who, true) +
      list('Fee column with no schedule for this term', s.noSchedule, function (i) { return escapeHtml(i.name) + ' — ' + escapeHtml(i.variant); }, true) +
      list('Optional service with no price — left off', s.noServicePrice, function (i) { return who(i) + ': ' + escapeHtml(i.items.join(', ')) + '. Set the price on the Optional services page.'; }, true) +
      (s.services ? '<p class="subtitle">Includes ' + s.services + ' optional service charge' + (s.services === 1 ? '' : 's') + ' (meals, shuttle and the like).</p>' : '') +
      (FIN.canEdit && s.students > 0 ? '<button type="button" data-fin="chg-run">Charge ' + s.students + ' pupil' + (s.students === 1 ? '' : 's') + '</button>' : ''));
  }).catch(function () { finSet('finChgOut', ''); finMsg('Could not reach the server.'); });
}
function finChargeRun() {
  var p = FIN.chargePreview, s = p.summary;
  finAsk('Charge <strong>' + s.students + '</strong> pupil' + (s.students === 1 ? '' : 's') + ' for ' + escapeHtml(p.session + ' ' + p.term) + ': gross ' + finMoney(s.total) +
    ', scholarships ' + finMoney(s.scholarships) + ', net <strong>' + finMoney(s.net) + '</strong>? Pupils already charged are left alone.', 'Charge the term', function () {
    call('finGenerateInvoices', { session: p.session, term: p.term, preview: false }).then(function (r) {
      finSet('finConfirm', '');
      if (r && r.success) { finMsg('Charged ' + r.summary.students + ' pupils, net ' + finMoney(r.summary.net) + '. Next: send the invoices.', true); finSet('finChgOut', ''); }
      else finMsg((r && r.error) || 'Not charged.');
    }).catch(finFail);
  });
}

/* reset (whole term, or one pupil from the pupil's page) */
function finResetSummaryHtml(x) {
  var paid = x.paidPupils ? '<li><strong>' + x.paidPupils + '</strong> pupil' + (x.paidPupils === 1 ? ' has' : 's have') + ' paid ' + finMoney(x.paidTotal) +
    ' towards this term. Those payments stay, and show as credit until the term is charged again.</li>' : '';
  return '<ul>' +
    '<li>Reverse <strong>' + x.lines + '</strong> charge line' + (x.lines === 1 ? '' : 's') + ' totalling <strong>' + finMoney(x.charges) + '</strong>' + (x.studentId ? '' : ' for <strong>' + x.pupils + '</strong> pupils') + '</li>' +
    '<li>Cancel <strong>' + x.deductions + '</strong> scholarship deduction' + (x.deductions === 1 ? '' : 's') + ' (' + finMoney(x.deductionTotal) + ')</li>' +
    '<li>Mark <strong>' + x.invoicesWithdrawn + '</strong> invoice' + (x.invoicesWithdrawn === 1 ? '' : 's') + ' already sent as withdrawn. Families are not emailed now; the corrected invoice says it replaces the old one.</li>' +
    paid +
    (x.keptCharges ? '<li>Leave alone ' + x.keptCharges + ' charge line' + (x.keptCharges === 1 ? '' : 's') + ' added by hand or carried from the import.</li>' : '') +
    (x.keptDiscounts ? '<li>Leave alone ' + x.keptDiscounts + ' one-off discount' + (x.keptDiscounts === 1 ? '' : 's') + '. Check them after charging again.</li>' : '') +
    (x.scheduleRows ? '<li>Remove the <strong>' + x.scheduleRows + '</strong> fee schedule rows for this term (a copy is kept in SCHEDULE_ARCHIVE).</li>' : '') +
    '</ul>';
}
function finResetPreview() {
  var r = FIN.schedule, clear = $('finResetSched') && $('finResetSched').checked;
  finSet('finResetOut', '<p class="subtitle">Working out what the reset would do...</p>');
  call('finResetTerm', { session: r.session, term: r.term, clearSchedule: clear, preview: true }).then(function (x) {
    if (!x || !x.success) { finSet('finResetOut', ''); finMsg((x && x.error) || 'Could not preview.'); return; }
    FIN.resetPreview = { session: r.session, term: r.term, clear: clear, x: x };
    if (!x.lines && !x.deductions && !x.scheduleRows) { finSet('finResetOut', '<p class="subtitle">There is nothing to reset: no charge run has charged ' + escapeHtml(r.session + ' ' + r.term) + '.</p>'); return; }
    if (x.scheduleBlocked) { finSet('finResetOut', '<p class="error">' + escapeHtml(x.scheduleBlocked) + '</p>'); return; }
    finSet('finResetOut', '<p>The reset would:</p>' + finResetSummaryHtml(x) +
      '<div class="finForm"><label>Reason (required)<input id="finResetReason" type="text" maxlength="200" style="min-width:260px"></label>' +
      '<label>Type <strong>' + escapeHtml(x.confirmText) + '</strong> to confirm<input id="finResetConfirm" type="text" autocomplete="off" style="min-width:180px"></label>' +
      '<button type="button" class="danger" data-fin="reset-run">Reset the term</button></div>');
  }).catch(function () { finSet('finResetOut', ''); finMsg('Could not reach the server.'); });
}
function finResetRun() {
  var p = FIN.resetPreview, reason = $('finResetReason').value.trim(), conf = $('finResetConfirm').value.trim();
  if (reason.length < 3) { finMsg('Give a reason for the reset.'); return; }
  if (conf !== p.x.confirmText) { finMsg('Type ' + p.x.confirmText + ' exactly to confirm.'); return; }
  finMsg('Resetting...', true);
  call('finResetTerm', { session: p.session, term: p.term, clearSchedule: p.clear, preview: false, reason: reason, confirm: conf }).then(function (r) {
    if (!r || !r.success) { finMsg((r && r.error) || 'Nothing was changed.'); return; }
    finMsg(p.session + ' ' + p.term + ' reset: ' + r.lines + ' charge lines reversed for ' + r.pupils + ' pupils' + (r.scheduleRemoved ? ', fee schedule removed' : '') +
      '. Put things right, then charge the term again and send the corrected invoices.', true);
    FIN.sessions = []; finLoadSchedule();
  }).catch(finFail);
}

/* ---------- invoices ---------- */

function finLoadInvoices() {
  finSet('finBody', '<p class="subtitle">Loading...</p>');
  call('finListInvoices', { session: FIN.session, term: FIN.term }).then(function (r) {
    if (!r || !r.success) { finSet('finBody', ''); finMsg((r && r.error) || 'Could not load invoices.'); return; }
    FIN.invList = r; FIN.canEdit = !!r.canEdit; if (r.sessions && r.sessions.length) FIN.sessions = r.sessions; finRenderInvoices();
  }).catch(function () { finSet('finBody', ''); finMsg('Could not reach the server.'); });
}

function finRenderInvoices() {
  var r = FIN.invList, E = FIN.canEdit, S = E || !!r.canSendInvoices, c = r.counts;
  var card = function (label, v, cls) { return '<div class="statCard"><span class="statLabel">' + label + '</span><span class="statValue ' + (cls || '') + '">' + v + '</span></div>'; };
  var classOpts = '<option value="">The whole school</option>' + r.classes.map(function (x) { return '<option>' + escapeHtml(x) + '</option>'; }).join('');
  var attention = r.attention.length ? '<h3>Needs attention</h3><div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Pupil</th><th>Class</th><th>Status</th><th>Due now</th></tr></thead><tbody>' +
    r.attention.map(function (a) {
      return '<tr data-fin-student="' + escapeHtml(a.id) + '" style="cursor:pointer"><td>' + escapeHtml(a.name) + '</td><td>' + escapeHtml(a.className) + '</td><td>' + escapeHtml(a.status) + '</td><td>' + finMoney(a.due) + '</td></tr>';
    }).join('') + '</tbody></table></div><p class="subtitle">Open a pupil to fix their parent email, then send their invoice from their page.</p>' : '';
  var show = FIN.invShow || 'all';
  var shown = r.rows.filter(function (a) {
    if (show === 'withResults') return a.withResults;
    if (show === 'byBursar') return a.kind === 'sent' && !a.withResults;
    if (show === 'notYet') return a.kind === 'none' && a.due > 0;
    return true;
  });
  var rows = shown.map(function (a) {
    return '<tr data-fin-student="' + escapeHtml(a.id) + '" style="cursor:pointer"><td>' + escapeHtml(a.name) + '</td><td>' + escapeHtml(a.className) + '</td><td>' + escapeHtml(a.invoiceNo) + '</td><td>' +
      escapeHtml(a.status) + (a.feesChanged ? ' <span title="Charges or discounts for the term have changed since this invoice was sent" style="color:#BE123C">(bill changed since sent)</span>'
        : a.changed ? ' <span title="The balance has changed since this invoice was sent" style="color:#4338CA">(balance since changed)</span>' : '') +
      '</td><td>' + escapeHtml(a.sentAt) + '</td><td>' + finMoney(a.due) + '</td><td>' + (a.opens ? a.opens + '×' : '') + '</td></tr>';
  }).join('') || '<tr><td colspan="7" class="subtitle">' + (r.rows.length ? 'Nobody in this list.' : 'Nobody has been charged for this term yet.') + '</td></tr>';
  var showSel = '<label>Show <select id="finInvShow">' + [['all', 'All invoices'], ['withResults', 'Sent with results'], ['byBursar', 'Sent from the Fees tab'], ['notYet', 'Not sent yet']]
    .map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === show ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>';

  var send = !S ? '' :
    '<h3>Send invoices</h3>' +
    (r.logMissing ? '' : '') +
    '<div class="finForm"><label>To<select id="finInvClass">' + classOpts + '</select></label>' +
    '<label>Pay by (optional)<input id="finInvPayBy" type="date"></label>' +
    '<label class="check"><input type="checkbox" id="finInvSkipNil" checked> Skip families with nothing to pay</label>' +
    (c.feesChanged ? '<label class="check"><input type="checkbox" id="finInvChanged"> Only families whose bill has changed since their invoice (' + c.feesChanged + ')</label>' : '') +
    '<label class="check"><input type="checkbox" id="finInvAgain"> Send again to everyone, including families already sent (untick any you want to leave out)</label>' +
    '<button type="button" data-fin="inv-send-preview">Preview</button></div><div id="finInvPick"></div><div id="finInvSendOut"></div>' +
    (c.failed ? '<p><button type="button" data-fin="inv-retry">Try the ' + c.failed + ' failed one' + (c.failed === 1 ? '' : 's') + ' again</button></p>' : '');

  var printing = '<h3>Print</h3><div class="finForm">' +
    '<button type="button" data-fin="inv-print" data-which="noEmail">Print for families with no email' + (c.noEmail ? ' (' + c.noEmail + ')' : '') + '</button>' +
    '<label>Class<select id="finInvPrintClass">' + r.classes.map(function (x) { return '<option>' + escapeHtml(x) + '</option>'; }).join('') + '</select></label>' +
    '<button type="button" data-fin="inv-print" data-which="class">Print this class</button></div>';

  var wording = !E ? '' :
    '<details><summary><strong>Invoice wording</strong></summary>' +
    '<p class="subtitle" style="margin-top:8px">The bank accounts, the no-cash rule, the POS and where to send proof of payment are printed on every invoice, reminder and receipt (when something is still owed) by the system, by school: Access Bank and First Bank for Learn City Model Schools, Wema Bank for Learn City Academy, Fidelity Bank (Cooperative) for After School Lessons, ballet, karate and coding.</p>' +
    '<label style="display:block;margin-top:8px">Extra note under "How to pay" (optional)<textarea id="finSetInstr" rows="3" style="width:100%" maxlength="800">' + escapeHtml(r.settings.paymentInstructions) + '</textarea></label>' +
    '<label style="display:block">Note at the foot of every invoice (optional)<textarea id="finSetNote" rows="2" style="width:100%" maxlength="500">' + escapeHtml(r.settings.invoiceNote) + '</textarea></label>' +
    '<button type="button" data-fin="save-wording">Save wording</button></details>';

  finSet('finBody',
    '<div style="margin-bottom:8px">' + finTermOptions('finInvTermSel', r.session + '|' + r.term) + '</div>' +
    '<div class="statGrid">' + card('Sent', c.sent, 'good') + card('Sent with results', c.withResults || 0) + card('Not sent yet', c.notYet) + card('Failed', c.failed, c.failed ? 'bad' : '') +
    card('No parent email', c.noEmail, c.noEmail ? 'bad' : '') + card('Withdrawn', c.withdrawn) + card('Nothing to pay', c.nothingDue) + card('Not charged', c.notCharged) + '</div>' +
    send + attention + printing +
    '<h3>Invoices for ' + escapeHtml(r.session + ', ' + r.term) + '</h3><div class="finForm">' + showSel + '<button type="button" data-fin="dl-invoices">Download CSV</button></div>' +
    (show === 'withResults' ? '<p class="subtitle">Sent with each pupil\'s report card when results were published: the invoice attached, plus a link that shows it as it stands today. "Opened" counts visits to that link.</p>' : '') +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Pupil</th><th>Class</th><th>Invoice</th><th>Status</th><th>Sent</th><th>Due now</th><th>Opened</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    wording);
}

function finInvSendParams(onlyFailed) {
  return {
    session: FIN.invList.session, term: FIN.invList.term,
    className: onlyFailed ? '' : ($('finInvClass') ? $('finInvClass').value : ''),
    payBy: $('finInvPayBy') ? $('finInvPayBy').value : '',
    skipNilDue: $('finInvSkipNil') ? $('finInvSkipNil').checked : true, onlyFailed: !!onlyFailed,
    changedOnly: !onlyFailed && !finInvAgainOn() && !!($('finInvChanged') && $('finInvChanged').checked),
    resendAll: !onlyFailed && finInvAgainOn(),
    studentIds: !onlyFailed && finInvAgainOn() ? finInvPicked() : undefined
  };
}
/* Send again to everyone: a ticked list of the families in scope; unticked ones are left out. */
function finInvAgainOn() { return !!($('finInvAgain') && $('finInvAgain').checked); }
function finInvPickList() {
  var r = FIN.invList, cls = $('finInvClass') ? $('finInvClass').value : '', skip = $('finInvSkipNil') ? $('finInvSkipNil').checked : true;
  return r.rows.filter(function (a) { return a.hasEmail && (!cls || a.className === cls) && !(skip && !(a.due > 0.005)) && !/not charged/.test(a.status); });
}
function finInvPicked() {
  FIN.invOff = FIN.invOff || {};
  return finInvPickList().filter(function (a) { return !FIN.invOff[a.id]; }).map(function (a) { return a.id; });
}
function finInvPickCount() {
  var n = finInvPicked().length, all = finInvPickList().length;
  finSet('finInvPickCount', '<strong>' + n + '</strong> of ' + all + ' famil' + (all === 1 ? 'y' : 'ies') + ' ticked');
}
function finInvRenderPick() {
  FIN.invSendPlan = null; finSet('finInvSendOut', '');
  if (!finInvAgainOn()) { finSet('finInvPick', ''); return; }
  if ($('finInvChanged')) $('finInvChanged').checked = false;
  FIN.invOff = FIN.invOff || {};
  var list = finInvPickList();
  finSet('finInvPick', '<p class="subtitle">Each family below gets a new invoice as it stands today. Where one was sent before, the new one says it replaces it. Families with no parent email are not listed: print theirs.</p>' +
    '<p><span id="finInvPickCount"></span> &nbsp; <button type="button" class="linkBtn" data-fin="inv-pick-all">Tick all</button> · <button type="button" class="linkBtn" data-fin="inv-pick-none">Untick all</button></p>' +
    '<div style="overflow:auto;max-height:420px"><table class="finTable"><thead><tr><th></th><th>Pupil</th><th>Class</th><th>Last invoice</th><th>Due now</th></tr></thead><tbody>' +
    (list.map(function (a) {
      return '<tr><td><input type="checkbox" class="finInvPickBox" data-id="' + escapeHtml(a.id) + '"' + (FIN.invOff[a.id] ? '' : ' checked') + ' aria-label="Send to ' + escapeHtml(a.name) + '"></td><td>' + escapeHtml(a.name) + '</td><td>' + escapeHtml(a.className) +
        '</td><td>' + escapeHtml(a.invoiceNo ? a.invoiceNo + ' (' + a.status + ')' : a.status) + '</td><td>' + finMoney(a.due) + '</td></tr>';
    }).join('') || '<tr><td colspan="5" class="subtitle">Nobody to send to.</td></tr>') + '</tbody></table></div>' +
    (list.length ? '<p><button type="button" data-fin="inv-send-preview">Preview</button></p>' : ''));
  finInvPickCount();
}
function finInvSendPreview(onlyFailed) {
  var p = finInvSendParams(onlyFailed);
  if (p.resendAll && !p.studentIds.length) { finMsg('Tick at least one family to send again.'); return; }
  finSet('finInvSendOut', '<p class="subtitle">Working out who would be sent an invoice...</p>');
  call('finSendInvoices', Object.assign({ preview: true }, p)).then(function (x) {
    if (!x || !x.success) { finSet('finInvSendOut', ''); finMsg((x && x.error) || 'Could not preview.'); return; }
    finMsg('');
    var names = function (l) { return l.map(function (w) { return escapeHtml(w.name) + ' (' + escapeHtml(w.className) + ')'; }).join(', '); };
    finSet('finInvSendOut',
      '<p><strong>' + x.toSend + '</strong> ' + (p.changedOnly ? 'updated ' : '') + 'invoice' + (x.toSend === 1 ? '' : 's') + ' to send' + (p.resendAll ? ' again' : '') + (p.className ? ' to ' + escapeHtml(p.className) : '') + ', totalling <strong>' + finMoney(x.totalDue) + '</strong>' +
      (p.changedOnly || p.resendAll ? '. Each one already sent is replaced by the new one' : '') +
      (p.payBy ? ', pay by ' + escapeHtml(p.payBy) : '') + '.</p><ul>' +
      (x.alreadySent ? '<li>' + x.alreadySent + ' already sent for this term' + (p.changedOnly ? ' with the bill unchanged' : '') + ' — not sent again. To send one again, do it from that pupil\'s page.</li>' : '') +
      (x.nilDue ? '<li>' + x.nilDue + ' with nothing to pay — skipped.</li>' : '') +
      (x.noEmail.length ? '<li style="color:#BE123C">' + x.noEmail.length + ' with no parent email: ' + names(x.noEmail) + '. Print theirs.</li>' : '') +
      (x.notCharged.length ? '<li style="color:#BE123C">' + x.notCharged.length + ' not charged for this term, so no invoice: ' + names(x.notCharged.slice(0, 20)) + (x.notCharged.length > 20 ? '...' : '') + '</li>' : '') +
      (x.noInstructions ? '<li style="color:#BE123C">No payment instructions are set.</li>' : '') + '</ul>' +
      (x.toSend ? '<button type="button" data-fin="inv-send-run" data-failed="' + (onlyFailed ? '1' : '') + '">Send ' + x.toSend + ' invoice' + (x.toSend === 1 ? '' : 's') + '</button>' : ''));
    FIN.invSendPlan = { params: p, toSend: x.toSend };
  }).catch(function () { finSet('finInvSendOut', ''); finMsg('Could not reach the server.'); });
}
function finInvSendRun() {
  var plan = FIN.invSendPlan; if (!plan) return;
  finAsk('Email <strong>' + plan.toSend + '</strong> invoice' + (plan.toSend === 1 ? '' : 's') + ' now? Keep this page open until it finishes — a large school takes a few minutes.', 'Send', function () {
    finSet('finConfirm', '');
    var runId = 'R' + Date.now(), sent = 0, failed = 0, failures = [];
    FIN.sending = true;
    var progress = function (t) { finSet('finInvSendOut', '<p><strong>' + t + '</strong></p>'); };
    progress('Sending... 0 of ' + plan.toSend);
    var step = function () {
      call('finSendInvoices', Object.assign({}, plan.params, { preview: false, runId: runId })).then(function (r) {
        if (!r || !r.success) { FIN.sending = false; finMsg((r && r.error) || 'Sending stopped.'); finLoadInvoices(); return; }
        sent += r.sent; failed += r.failed; failures = failures.concat(r.failures || []);
        if (!r.done) { progress('Sending... ' + (sent + failed) + ' of ' + plan.toSend); step(); return; }
        FIN.sending = false; FIN.invSendPlan = null; FIN.invOff = {};
        finMsg(sent + ' invoice' + (sent === 1 ? '' : 's') + ' sent' + (failed ? ', ' + failed + ' failed — see Needs attention' : '') + '.', !failed);
        finLoadInvoices();
      }).catch(function () {
        FIN.sending = false;
        finMsg('The connection dropped after ' + sent + ' were sent. Press Preview and Send again — nobody already sent is sent twice.');
        finLoadInvoices();
      });
    };
    step();
  });
}
function finInvPrint(which) {
  var r = FIN.invList, cls = which === 'class' ? $('finInvPrintClass').value : '';
  var w = finPrintWindow();
  call('finPrintInvoices', { session: r.session, term: r.term, which: which === 'class' ? 'all' : which, className: cls, payBy: $('finInvPayBy') ? $('finInvPayBy').value : '' }).then(function (x) {
    if (!x || !x.success) { if (w) w.close(); finMsg((x && x.error) || 'Nothing to print.'); return; }
    finPrintInto(w, x.printHtml, 'invoices_' + (cls || which).replace(/\s+/g, '_'));
  }).catch(function () { if (w) w.close(); finMsg('Could not reach the server.'); });
}
function finSaveWording() {
  call('finSaveFeeSettings', { paymentInstructions: $('finSetInstr').value, invoiceNote: $('finSetNote').value }).then(function (r) {
    if (r && r.success) { finMsg('Wording saved. It appears on every invoice sent from now on.', true); finLoadInvoices(); }
    else finMsg((r && r.error) || 'Not saved.');
  }).catch(finFail);
}

/* ---------- scholarships ---------- */

function finLoadAwards(session) {
  finSet('finBody', '<p class="subtitle">Loading...</p>');
  call('finListScholarships', { session: session || FIN.awardSession || FIN.session }).then(function (r) {
    if (!r || !r.success) { finSet('finBody', ''); finMsg((r && r.error) || 'Could not load scholarships.'); return; }
    FIN.awards = r; FIN.awardSession = r.session; finRenderAwards();
  }).catch(function () { finSet('finBody', ''); finMsg('Could not reach the server.'); });
}
function finRenderAwards() {
  var r = FIN.awards, E = !!r.canEdit;
  var sessions = {}; (FIN.sessions || []).forEach(function (s) { sessions[s.session] = 1; }); sessions[r.session] = 1;
  var nx = finNextTerm(r.session, 'Term 3').session; sessions[nx] = 1;
  var active = r.awards.filter(function (a) { return a.status === 'Active'; });
  var rows = r.awards.map(function (a) {
    return '<tr' + (a.status !== 'Active' ? ' style="color:#888"' : '') + '><td data-fin-student="' + escapeHtml(a.studentId) + '" style="cursor:pointer;text-decoration:underline">' + escapeHtml(a.name || a.studentId) + '</td><td>' + escapeHtml(a.className) +
      '</td><td>' + escapeHtml(finScopeLabel(a.scope)) + '</td><td>' + escapeHtml(finAwardAmount(a)) + '</td><td>' + escapeHtml(a.reason) + (a.note ? '<div class="subtitle" style="font-size:12px">' + escapeHtml(a.note) + '</div>' : '') +
      '</td><td>' + escapeHtml(a.status) + '</td><td>' + (E && a.status === 'Active' ? '<button type="button" class="linkBtn" data-fin="award-end" data-id="' + escapeHtml(a.id) + '">End</button>' : '') + '</td></tr>';
  }).join('') || '<tr><td colspan="7" class="subtitle">No awards for this session.</td></tr>';
  finSet('finBody',
    '<div class="finForm"><label>Session<select id="finAwardSession">' + Object.keys(sessions).sort().map(function (s) { return '<option' + (s === r.session ? ' selected' : '') + '>' + escapeHtml(s) + '</option>'; }).join('') + '</select></label></div>' +
    '<p><strong>' + active.length + '</strong> active award' + (active.length === 1 ? '' : 's') + ' for ' + escapeHtml(r.session) + '. ' +
    'An award comes off the bill each time a term is charged. Awards belong to one session — at a new school year, grant afresh the ones that continue.</p>' +
    (E ? '<p class="subtitle">To grant an award, open the pupil (from Students, or click a name here) and use <em>Grant an award</em> on their page.</p>' : '') +
    '<button type="button" data-fin="dl-awards">Download CSV</button>' +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Pupil</th><th>Class</th><th>Covers</th><th>Amount</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>');
}
function finAwardEnd(id, back) {
  finAskReason('End award ' + escapeHtml(id) + '? Terms already charged keep their deduction; from the next charge the pupil pays in full.', 'End award', function (reason) {
    call('finEndScholarship', { awardId: id, reason: reason }).then(function (r) {
      finSet('finConfirm', '');
      if (!r || !r.success) { finMsg((r && r.error) || 'Not ended.'); return; }
      finMsg('Award ended.', true);
      if (back) finOpenLedger(back, true); else finLoadAwards();
    }).catch(finFail);
  });
}

/* ---------- on a pupil's page: charge, invoice, undo, awards ---------- */

function finLedgerTermTools(t, lines) {
  /* "Undo" is offered for a term the charge run charged, while any of those
     charges is still standing. */
  var reversed = {};
  lines.forEach(function (l) { var m = /^Reversal of (\S+)/.exec(l.source); if (m) reversed[m[1]] = 1; });
  var standing = lines.some(function (l) { return ['Schedule', 'Service', 'Catch-up'].indexOf(l.source) !== -1 && l.amount > 0 && !reversed[l.id]; });
  return standing ? '<p><button type="button" class="linkBtn" data-fin="undo-term" data-session="' + escapeHtml(t.session) + '" data-term="' + escapeHtml(t.term) + '">Undo this term’s charge</button></p>' : '';
}
function finLedgerChargePreview() {
  var s = FIN.ledger.student;
  finSet('finLedgerOut', '<p class="subtitle">Working out the charge...</p>');
  call('finChargeStudent', { studentId: s.id, session: FIN.session, term: FIN.term, preview: true }).then(function (r) {
    if (!r || !r.success) { finSet('finLedgerOut', '<p class="error">' + escapeHtml((r && r.error) || 'Could not preview.') + '</p>'); return; }
    var rows = r.lines.map(function (l) {
      return '<tr><td>' + escapeHtml(l.description) + (l.source === 'Catch-up' ? ' <span class="subtitle" style="font-size:12px">— new to the session</span>' : '') + '</td><td style="text-align:right">' + finMoney(l.amount) + '</td></tr>';
    }).join('') + (r.awards || []).map(function (a) {
      return '<tr><td style="color:#047857">Less: ' + escapeHtml(a.reason || 'Scholarship') + ' (' + escapeHtml(a.awardId) + ')</td><td style="text-align:right;color:#047857">-' + finMoney(a.amount) + '</td></tr>';
    }).join('');
    finSet('finLedgerOut', '<h3>Charge for ' + escapeHtml(r.session + ' ' + r.term) + '</h3><table class="finTable"><tbody>' + rows +
      '<tr><td><strong>Net</strong></td><td style="text-align:right"><strong>' + finMoney(r.net) + '</strong></td></tr></tbody></table>' +
      (r.catchUp && r.catchUp.length ? '<p class="subtitle">This pupil joined this session (' + escapeHtml(r.joined) + ') and has not been charged before, so the annual fees are added.</p>' : '') +
      (r.notChargedEarlier ? '<p class="subtitle">No charges for an earlier term this session, but on the books from before, so only this term is charged. If they actually joined this term, set Joined on their fee profile first.</p>' : '') +
      (r.noPrice && r.noPrice.length ? '<p style="color:#BE123C">Left off, no price set: ' + escapeHtml(r.noPrice.join(', ')) + '. Set it on the Optional services page.</p>' : '') +
      (r.examFlags && r.examFlags.length ? '<p style="color:#BE123C">Not added: ' + r.examFlags.map(function (f) { return escapeHtml(f.name) + ' ' + finMoney(f.amount); }).join(', ') +
        '. Add it with Add charge if they will sit the exam.</p>' : '') +
      '<button type="button" data-fin="led-charge-run">Charge ' + finMoney(r.net) + '</button> <button type="button" class="linkBtn" data-fin="led-close">Cancel</button>');
  }).catch(function () { finSet('finLedgerOut', '<p class="error">Could not reach the server.</p>'); });
}
function finLedgerChargeRun() {
  var s = FIN.ledger.student;
  call('finChargeStudent', { studentId: s.id, session: FIN.session, term: FIN.term, preview: false }).then(function (r) {
    finDone(r, r && r.success ? 'Charged ' + finMoney(r.net) + ' for ' + r.term + '. Next: send the invoice.' : '', s.id);
  }).catch(finFail);
}
function finLedgerInvoice() {
  var s = FIN.ledger.student;
  finSet('finLedgerOut', '<p class="subtitle">Preparing the invoice...</p>');
  call('finPreviewInvoice', { studentId: s.id, session: FIN.session, term: FIN.term }).then(function (r) {
    if (!r || !r.success) { finSet('finLedgerOut', '<p class="error">' + escapeHtml((r && r.error) || 'Could not prepare the invoice.') + '</p>'); return; }
    FIN.ledgerInvoice = r;
    var inv = r.invoice, last = r.lastStatus;
    finSet('finLedgerOut', '<h3>Invoice for ' + escapeHtml(inv.session + ' ' + inv.term) + '</h3>' +
      (last ? '<p class="subtitle">Last: ' + escapeHtml(last.no) + ' — ' + escapeHtml(last.status) + ' ' + escapeHtml(last.at) + '</p>' : '<p class="subtitle">Not sent yet.</p>') +
      (!inv.hasTermCharges ? '<p class="error">Not charged for this term yet, so there is nothing to invoice. Charge the term first.</p>' :
        '<div style="border:1px solid #d1d5db;border-radius:8px;padding:12px;max-width:640px;background:#fff">' + r.html + '</div>' +
        finLinkBlock(r.link) +
        '<div class="finForm" style="margin-top:8px">' +
        (FIN.canEdit || r.canSendInvoices ? '<label>Pay by (optional)<input id="finLedPayBy" type="date"></label><button type="button" data-fin="led-inv-send"' + (inv.emails.length ? '' : ' disabled title="No parent email on file"') + '>Email to parent' + (last && /Sent|Replaced|Withdrawn/.test(last.status) ? ' again' : '') + '</button> ' : '') +
        '<button type="button" data-fin="led-inv-print">Print</button> <button type="button" class="linkBtn" data-fin="led-close">Close</button></div>'));
  }).catch(function () { finSet('finLedgerOut', '<p class="error">Could not reach the server.</p>'); });
}
/* The parent's live link for this invoice: shown, copied, made or cancelled. */
function finLinkBlock(link) {
  if (!FIN.canEdit) return link ? '<p class="subtitle">Online link: opened ' + link.opens + ' time' + (link.opens === 1 ? '' : 's') + '.</p>' : '';
  if (!link) return '<p class="subtitle">No online link yet. <button type="button" class="linkBtn" data-fin="led-link-make">Make a link to share</button></p>';
  return '<div class="finForm" style="margin-top:8px"><label style="flex:1 1 320px">Online link (shows the invoice as it stands today)<input id="finLedLink" type="text" readonly value="' + escapeHtml(link.url) + '"></label>' +
    '<button type="button" data-fin="led-link-copy">Copy link</button> <button type="button" class="linkBtn" data-fin="led-link-cancel">Cancel this link</button></div>' +
    '<p class="subtitle">Opened ' + link.opens + ' time' + (link.opens === 1 ? '' : 's') + (link.lastOpened ? ', last ' + escapeHtml(link.lastOpened) : '') +
    '. Works until ' + escapeHtml(link.expires) + '. Anyone with the link can see this invoice, so share it only with the family.</p>';
}
function finLedgerLinkMake() {
  var s = FIN.ledger.student;
  call('finInvoiceLink', { studentId: s.id, session: FIN.session, term: FIN.term }).then(function (r) {
    if (!r || !r.success) { finMsg((r && r.error) || 'Could not make the link.'); return; }
    finLedgerInvoice();
  }).catch(finFail);
}
function finLedgerLinkCopy() {
  var el = $('finLedLink');
  if (!el) return;
  el.select();
  var done = function () { finMsg('Link copied.', true); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(el.value).then(done, function () { document.execCommand('copy'); done(); });
  else { document.execCommand('copy'); done(); }
}
function finLedgerLinkCancel() {
  var s = FIN.ledger.student;
  finAsk('Stop this link working? The family will see "no longer in use" if they open it. You can make a new one afterwards.', 'Stop the link', function () {
    call('finCancelInvoiceLink', { studentId: s.id, session: FIN.session, term: FIN.term }).then(function (r) {
      finSet('finConfirm', '');
      if (!r || !r.success) { finMsg((r && r.error) || 'Nothing was changed.'); return; }
      finMsg('Link cancelled.', true);
      finLedgerInvoice();
    }).catch(finFail);
  });
}
function finLedgerInvoiceSend() {
  var s = FIN.ledger.student, payBy = $('finLedPayBy') ? $('finLedPayBy').value : '';
  var again = FIN.ledgerInvoice && FIN.ledgerInvoice.replaces;
  finAsk('Email the invoice for ' + escapeHtml(FIN.term) + ' to ' + escapeHtml(FIN.ledger.parentEmail || 'the parent email on file') + '?' +
    (again ? ' It will say it replaces invoice ' + escapeHtml(FIN.ledgerInvoice.replaces) + '.' : ''), 'Send', function () {
    call('finSendInvoice', { studentId: s.id, session: FIN.session, term: FIN.term, payBy: payBy }).then(function (r) {
      finDone(r, r && r.success ? 'Invoice ' + r.invoiceNo + ' sent.' : '', s.id);
    }).catch(finFail);
  });
}
function finLedgerUndo(session, term) {
  var s = FIN.ledger.student;
  call('finResetTerm', { session: session, term: term, studentId: s.id, preview: true }).then(function (x) {
    if (!x || !x.success) { finMsg((x && x.error) || 'Could not preview.'); return; }
    x.studentId = s.id;
    finAsk('Undo the ' + escapeHtml(session + ' ' + term) + ' charge for <strong>' + escapeHtml(s.name) + '</strong>? This will:' + finResetSummaryHtml(x) +
      '<input id="finReason" type="text" maxlength="200" placeholder="Reason (required)" style="width:100%;margin-top:6px">', 'Undo the charge', function () {
      var reason = $('finReason').value.trim();
      if (reason.length < 3) { $('finYes').disabled = false; finMsg('Give a reason.'); return; }
      call('finResetTerm', { session: session, term: term, studentId: s.id, preview: false, reason: reason }).then(function (r) {
        finDone(r, r && r.success ? 'The ' + term + ' charge was undone. Charge the term again once it is right.' : '', s.id);
      }).catch(finFail);
    });
  }).catch(finFail);
}
function finLedgerAwardsHtml(r) {
  var E = FIN.canEdit;
  var rows = (r.awards || []).map(function (a) {
    return '<tr' + (a.status !== 'Active' ? ' style="color:#888"' : '') + '><td>' + escapeHtml(a.session) + '</td><td>' + escapeHtml(finScopeLabel(a.scope)) + '</td><td>' + escapeHtml(finAwardAmount(a)) +
      '</td><td>' + escapeHtml(a.reason) + (a.note ? ' — ' + escapeHtml(a.note) : '') + '</td><td>' + escapeHtml(a.status) + '</td><td>' +
      (E && a.status === 'Active' ? '<button type="button" class="linkBtn" data-fin="award-end" data-id="' + escapeHtml(a.id) + '" data-back="1">End</button>' : '') + '</td></tr>';
  }).join('') || '<tr><td colspan="6" class="subtitle">None.</td></tr>';
  var reasons = (r.discountReasons || []).map(function (m) { return '<option>' + escapeHtml(m) + '</option>'; }).join('');
  return '<h3>Scholarships and standing discounts</h3><div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Session</th><th>Covers</th><th>Amount</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    (!E ? '' : '<h3>Grant an award</h3><p class="subtitle">Comes off the bill every time a term of that session is charged — not off a term already charged.</p><div class="finForm">' +
      '<label>Session<input id="finAwSession" value="' + escapeHtml(FIN.session) + '" style="width:110px"></label>' +
      '<label>Covers<select id="finAwScope"><option value="All fees">All fees</option><option value="TUI">Tuition only</option><option value="TUI,EXL">Tuition and After School Lessons</option><option value="custom">Particular items...</option></select></label>' +
      '<label id="finAwCodesWrap" class="hidden">Item codes<input id="finAwCodes" placeholder="e.g. TUI, WEL" style="width:120px"></label>' +
      '<label>Type<select id="finAwType"><option>Percentage</option><option>Fixed amount</option></select></label>' +
      '<label id="finAwPctWrap">Percent<input id="finAwPct" type="number" min="1" max="100" step="any" style="width:80px"></label>' +
      '<label id="finAwAmtWrap" class="hidden">Amount a term (₦)<input id="finAwAmt" type="number" min="1" step="any" style="width:110px"></label>' +
      '<label>Reason<select id="finAwReason">' + reasons + '</select></label>' +
      '<label>Note<input id="finAwNote" type="text" maxlength="200"></label>' +
      '<button type="button" data-fin="award-grant">Review award</button></div>');
}
function finAwardGrant() {
  var s = FIN.ledger.student;
  var scope = $('finAwScope').value === 'custom' ? $('finAwCodes').value.trim().toUpperCase().replace(/\s+/g, '') : $('finAwScope').value;
  var type = $('finAwType').value, pct = Number($('finAwPct').value), amt = Number($('finAwAmt').value);
  var reason = $('finAwReason').value, note = $('finAwNote').value.trim(), session = $('finAwSession').value.trim();
  if (!scope) { finMsg('Enter the item codes the award covers.'); return; }
  if (type === 'Percentage' && !(pct > 0 && pct <= 100)) { finMsg('Enter a percentage between 1 and 100.'); return; }
  if (type === 'Fixed amount' && !(amt > 0)) { finMsg('Enter the amount taken off each term.'); return; }
  if (reason === 'Other' && note.length < 3) { finMsg('Describe the reason in the note.'); return; }
  finMsg('');
  finAsk('Grant <strong>' + escapeHtml(s.name) + '</strong> ' + (type === 'Percentage' ? pct + '% off ' : finMoney(amt) + ' a term off ') + escapeHtml(finScopeLabel(scope).toLowerCase()) +
    ' for ' + escapeHtml(session) + ' (' + escapeHtml(reason) + ')? Nothing changes until a term is charged.', 'Grant award', function () {
    call('finAwardScholarship', { studentId: s.id, session: session, scope: scope, type: type, percent: pct, amount: amt, reason: reason, note: note }).then(function (r) {
      finDone(r, r && r.success ? 'Award ' + r.awardId + ' granted.' : '', s.id);
    }).catch(finFail);
  });
}

/* ---------- events ---------- */

function finOnClick(e) {
  var row = e.target.closest && e.target.closest('[data-fin-student]');
  if (row && !e.target.closest('button')) { finOpenLedger(row.getAttribute('data-fin-student')); return; }
  var sub = e.target.closest && e.target.closest('[data-fin-sub]');
  if (sub) { finShowSub(sub.getAttribute('data-fin-sub')); return; }
  var sri = e.target.closest && e.target.closest('[data-sr-item]');
  if (sri) { FIN.srF.item = FIN.srF.item === sri.getAttribute('data-sr-item') ? '' : sri.getAttribute('data-sr-item'); finRenderItemsReport(); return; }
  var b = e.target.closest && e.target.closest('[data-fin]');
  if (!b) return;
  var a = b.getAttribute('data-fin'), id = b.getAttribute('data-id');
  var sid = FIN.ledger && FIN.ledger.student.id;
  switch (a) {
    case 'back': FIN.ledger = null; finMsg(''); finSet('finConfirm', '');
      if (FIN.sub === 'students') { if (FIN.students.length) finRenderStudents(); else finLoadStudents(); } else finGoSub(FIN.sub); break;
    case 'pay-review': finPayReview(); break;
    case 'disc-review': finDiscReview(); break;
    case 'charge-review': finChargeReview(); break;
    case 'profile-save': finProfileSave(); break;
    case 'roll-preview': finRollPreview(); break;
    case 'roll-apply': finRollApply(); break;
    case 'rev-pay': finAskReason('Reverse payment ' + escapeHtml(id) + '? The balance goes back up and the reversal stays on the record.', 'Reverse payment', function (reason) {
      call('finReversePayment', { paymentId: id, reason: reason }).then(function (r) { finDone(r, 'Payment reversed.', sid); }).catch(finFail); }); break;
    case 'cancel-disc': finAskReason('Cancel discount ' + escapeHtml(id) + '?', 'Cancel discount', function (reason) {
      call('finCancelDiscount', { discountId: id, reason: reason }).then(function (r) { finDone(r, 'Discount cancelled.', sid); }).catch(finFail); }); break;
    case 'rev-charge': finAskReason('Reverse this charge?', 'Reverse charge', function (reason) {
      call('finReverseCharge', { lineId: id, reason: reason }).then(function (r) { finDone(r, 'Charge reversed.', sid); }).catch(finFail); }); break;
    case 'resend': b.disabled = true; call('finResendReceipt', { paymentId: id }).then(function (r) { finDone(r, 'Receipt sent again.', sid); }).catch(finFail); break;
    case 'dl-classes': finDownloadCsv('fees_by_class_' + FIN.session.replace('/', '-') + '_' + FIN.term.replace(' ', ''), ['Class', 'Students', 'Charged net this term', 'Collected this term', 'Outstanding this term', 'Students owing this term', 'Still owed from earlier terms'],
      FIN.overview.classes.map(function (c) { return [c.name, c.students, c.termCharged, c.termPaid, c.termOutstanding, c.termOwing, c.earlier]; })); break;
    case 'dl-students': finDownloadCsv('fees_students', ['Student ID', 'Name', 'Class', 'Status', 'Charged', 'Discounts', 'Paid', 'Balance', 'Parent email on file'],
      finFilteredStudents().map(function (s) { return [s.id, s.name, s.className, s.status, s.charged, s.discounts, s.paid, s.balance, s.hasEmail ? 'Yes' : 'No']; })); break;
    case 'dl-report': finDownloadCsv('fees_payments_' + FIN.report.from + '_to_' + FIN.report.to, ['Date', 'Receipt', 'Student ID', 'Name', 'Class', 'Section', 'Amount', 'Method', 'Reference', 'Recorded by'],
      FIN.report.payments.map(function (p) { return [p.date, p.receiptNo, p.studentId, p.name, p.className, p.section, p.amount, p.method, p.reference, p.recordedBy]; })); break;
    case 'dl-ledger': var L = FIN.ledger;
      finDownloadCsv('fee_statement_' + L.student.id.replace(/\//g, '-'), ['Type', 'Session', 'Term', 'Date', 'Description', 'Amount'],
        L.lines.map(function (l) { return ['Charge', l.session, l.term, '', l.description, l.amount]; })
          .concat(L.discounts.filter(function (d) { return d.status !== 'Cancelled'; }).map(function (d) { return ['Discount', d.session, d.term, d.date, d.reason, -d.amount]; }))
          .concat(L.payments.map(function (p) { return ['Payment', p.session, p.term, p.date, (p.method + ' ' + p.reference + ' ' + p.receiptNo).trim(), -p.amount]; }))); break;
    case 'range-week': FIN.reportRange = finRangeFor('week'); $('finFrom').value = FIN.reportRange.from; $('finTo').value = FIN.reportRange.to; finRunReport(); break;
    case 'range-month': FIN.reportRange = finRangeFor('month'); $('finFrom').value = FIN.reportRange.from; $('finTo').value = FIN.reportRange.to; finRunReport(); break;
    case 'run-report': finRunReport(); break;
    case 'os-dl-pupils': finOsDownload('pupils'); break;
    case 'os-dl-classes': finOsDownload('classes'); break;
    case 'os-dl-sections': finOsDownload('sections'); break;
    case 'os-print': finOsPrint(); break;
    case 'os-remind': finOsRemindForm(); break;
    case 'split-fill': finSplitFill(b.getAttribute('data-box')); break;
    case 'split-clear': document.querySelectorAll('[data-split="' + b.getAttribute('data-box') + '"]').forEach(function (i) { i.value = ''; }); finSplitUpdate(b.getAttribute('data-box')); break;
    case 'split-pay': finOpenResplit(id); break;
    case 'open-unsplit': FIN.reportKind = 'accounts'; finShowSub('report'); break;
    case 'split-save': finSaveResplit(); break;
    case 'split-cancel': finSet('finLedgerOut', ''); break;
    case 'xfer-save': finXferSave(); break;
    case 'xfer-cancel': finAskReason('Cancel this record of money passed on?', 'Cancel it', function (reason) {
      call('finCancelTransfer', { transferId: id, reason: reason }).then(function (r) { finSet('finConfirm', ''); if (r && r.success) { finMsg('Cancelled.', true); finLoadSplitReport(); } else finMsg((r && r.error) || 'Not cancelled.'); }).catch(finFail); }); break;
    case 'acct-save': finAcctSave(); break;
    case 'sr-dl-items': finSrDownload('items'); break;
    case 'sr-dl-itemsum': finSrDownload('itemsum'); break;
    case 'sr-dl-flows': finSrDownload('flows'); break;
    case 'sr-dl-credits': finSrDownload('credits'); break;
    case 'sr-run': FIN.srRange = { from: $('finSrFrom').value, to: $('finSrTo').value }; finLoadSplitReport(); break;
    case 'os-remind-check': finOsRemindCheck(); break;
    case 'os-remind-send': b.disabled = true; finOsRemindSend(); break;
    case 'os-remind-close': finSet('finRemind', ''); break;
    case 'dl-report-classes': var bc = {}, bn = {};
      FIN.report.payments.forEach(function (p) { bc[p.className] = (bc[p.className] || 0) + p.amount; bn[p.className] = (bn[p.className] || 0) + 1; });
      finDownloadCsv('fees_payments_by_class_' + FIN.report.from + '_to_' + FIN.report.to, ['Class', 'Payments', 'Amount'],
        Object.keys(bc).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); }).map(function (k) { return [k, bn[k], Math.round(bc[k] * 100) / 100]; }).concat([['Total', FIN.report.count, FIN.report.total]])); break;
    case 'save-amt': var inp = document.querySelector('[data-fin-amt][data-variant="' + b.getAttribute('data-variant').replace(/"/g, '\\"') + '"][data-code="' + b.getAttribute('data-code') + '"]');
      call('finSaveScheduleAmount', { session: FIN.schedule.session, term: FIN.schedule.term, variant: b.getAttribute('data-variant'), itemCode: b.getAttribute('data-code'), amount: Number(inp.value) })
        .then(function (r) { if (r && r.success) { finMsg('Saved. New invoices will use this amount.', true); finLoadSchedule(); } else finMsg((r && r.error) || 'Not saved.'); }).catch(finFail); break;
    case 'add-item': var v = b.getAttribute('data-variant');
      var code = document.querySelector('[data-fin-newcode="' + v.replace(/"/g, '\\"') + '"]').value, amt = Number(document.querySelector('[data-fin-newamt="' + v.replace(/"/g, '\\"') + '"]').value);
      if (!(amt > 0)) { finMsg('Enter an amount.'); break; }
      call('finSaveScheduleAmount', { session: FIN.schedule.session, term: FIN.schedule.term, variant: v, itemCode: code, amount: amt })
        .then(function (r) { if (r && r.success) { finMsg('Item added.', true); finLoadSchedule(); } else finMsg((r && r.error) || 'Not added.'); }).catch(finFail); break;
    case 'chg-preview': finChargePreview(); break;
    case 'chg-run': finChargeRun(); break;
    case 'reset-preview': finResetPreview(); break;
    case 'reset-run': finResetRun(); break;
    case 'np-create': finNewPupilCreate(id); break;
    case 'inv-send-preview': finInvSendPreview(false); break;
    case 'inv-retry': finInvSendPreview(true); break;
    case 'inv-pick-all': FIN.invOff = {}; finInvRenderPick(); break;
    case 'inv-pick-none': FIN.invOff = FIN.invOff || {}; finInvPickList().forEach(function (a) { FIN.invOff[a.id] = true; }); finInvRenderPick(); break;
    case 'inv-send-run': finInvSendRun(); break;
    case 'inv-print': finInvPrint(b.getAttribute('data-which')); break;
    case 'save-wording': finSaveWording(); break;
    case 'dl-invoices': finDownloadCsv('invoices_' + FIN.invList.session.replace('/', '-') + '_' + FIN.invList.term.replace(' ', ''),
      ['Student ID', 'Name', 'Class', 'Invoice', 'Status', 'Sent', 'Due now', 'Due when sent', 'Link opened'],
      FIN.invList.rows.map(function (a) { return [a.id, a.name, a.className, a.invoiceNo, a.status, a.sentAt, a.due, a.dueWhenSent === null ? '' : a.dueWhenSent, a.opens || 0]; })); break;
    case 'dl-awards': finDownloadCsv('scholarships_' + FIN.awards.session.replace('/', '-'), ['Award', 'Student ID', 'Name', 'Class', 'Covers', 'Type', 'Percent', 'Amount', 'Reason', 'Note', 'Awarded by', 'Date', 'Status'],
      FIN.awards.awards.map(function (a) { return [a.id, a.studentId, a.name, a.className, a.scope, a.type, a.type === 'Percentage' ? a.percent : '', a.type === 'Percentage' ? '' : a.amount, a.reason, a.note, a.awardedBy, a.date, a.status]; })); break;
    case 'award-end': finAwardEnd(id, b.getAttribute('data-back') ? sid : ''); break;
    case 'award-grant': finAwardGrant(); break;
    case 'led-charge': finLedgerChargePreview(); break;
    case 'led-charge-run': finLedgerChargeRun(); break;
    case 'led-invoice': finLedgerInvoice(); break;
    case 'led-inv-send': finLedgerInvoiceSend(); break;
    case 'led-link-make': finLedgerLinkMake(); break;
    case 'led-link-copy': finLedgerLinkCopy(); break;
    case 'led-link-cancel': finLedgerLinkCancel(); break;
    case 'led-inv-print': var pw = finPrintWindow(); finPrintInto(pw, FIN.ledgerInvoice.printHtml, 'invoice_' + sid.replace(/\//g, '-')); break;
    case 'led-close': finSet('finLedgerOut', ''); break;
    case 'undo-term': finLedgerUndo(b.getAttribute('data-session'), b.getAttribute('data-term')); break;
    case 'svc-save': finSvcSave(); break;
    case 'svc-prices': finSvcSavePrices(); break;
    case 'svc-email': finSvcEmail(); break;
    case 'svc-all': finSvcColumn(b.getAttribute('data-code'), true); break;
    case 'svc-mode':
      if (b.getAttribute('data-mode') === 'uniforms') { if (FIN.svc && finSvcChanges().length && !window.confirm('You have service changes that are not saved. Leave without saving?')) break; FIN.svcMode = 'uniforms'; finLoadUniforms(); }
      else { if (finUniOrders().orders.length && !window.confirm('You have uniform quantities that are not added. Leave without adding them?')) break; FIN.svcMode = 'termly'; finLoadServices(); }
      break;
    case 'uni-save': finUniSave(); break;
    case 'uni-prices': finUniSavePrices(); break;
    case 'uni-one': finUniOne(); break;
    case 'uni-open': FIN.svcMode = 'uniforms'; finShowSub('services'); break;
    case 'copy-sched': var f = $('finCopyFrom').value.split('|');
      call('finCopySchedule', { fromSession: f[0], fromTerm: f[1], toSession: $('finCopyToSession').value.trim(), toTerm: $('finCopyToTerm').value })
        .then(function (r) { if (r && r.success) { finMsg('Copied ' + r.lines + ' fee lines. Now adjust any amounts that changed.', true); FIN.session = $('finCopyToSession').value.trim(); FIN.term = $('finCopyToTerm').value; FIN.sessions = []; finLoadSchedule(); } else finMsg((r && r.error) || 'Not copied.'); }).catch(finFail); break;
    case 'set-current':
      call('finSetCurrentTerm', { session: $('finCurSession').value.trim(), term: $('finCurTerm').value })
        .then(function (r) { if (r && r.success) { FIN.session = $('finCurSession').value.trim(); FIN.term = $('finCurTerm').value; finMsg('Current term set.', true); finLoadSchedule(); } else finMsg((r && r.error) || 'Not changed.'); }).catch(finFail); break;
  }
}
function finOnChange(e) {
  var t = e.target;
  if (t.id === 'finTermSelect') { var v = t.value.split('|'); FIN.session = v[0]; FIN.term = v[1]; finLoadOverview(); }
  else if (t.id === 'finSchedTerm') { var w = t.value.split('|'); FIN.session = w[0]; FIN.term = w[1]; finLoadSchedule(); }
  else if (t.id === 'finInvTermSel') { var q = t.value.split('|'); FIN.session = q[0]; FIN.term = q[1]; finLoadInvoices(); }
  else if (t.id === 'finInvShow') { FIN.invShow = t.value; finRenderInvoices(); }
  else if (t.id === 'finInvAgain' || t.id === 'finInvClass' || t.id === 'finInvSkipNil') { finInvRenderPick(); }
  else if (t.id === 'finInvChanged' && t.checked && $('finInvAgain') && $('finInvAgain').checked) { $('finInvAgain').checked = false; finInvRenderPick(); }
  else if (t.classList && t.classList.contains('finInvPickBox')) { FIN.invOff = FIN.invOff || {}; if (t.checked) delete FIN.invOff[t.getAttribute('data-id')]; else FIN.invOff[t.getAttribute('data-id')] = true; FIN.invSendPlan = null; finSet('finInvSendOut', ''); finInvPickCount(); }
  else if (t.id === 'finReportKind') { FIN.reportKind = t.value; finRenderReport(); }
  else if (t.id === 'finSrTerm') { var sv2 = t.value.split('|'); FIN.session = sv2[0]; FIN.term = sv2[1]; finSet('finReportOut', '<p class="subtitle">Loading...</p>'); finLoadSplitReport(); }
  else if (t.id === 'finSrSection') { FIN.srF.section = t.value; FIN.srF.className = ''; finRenderItemsReport(); }
  else if (t.id === 'finSrClass') { FIN.srF.className = t.value; finRenderItemsReport(); }
  else if (t.id === 'finSrOwing') { FIN.srF.owingOnly = t.checked; finRenderItemsReport(); }
  else if (t.getAttribute && t.getAttribute('data-split')) { finSplitUpdate(t.getAttribute('data-split')); }
  else if (t.id === 'finOsTerm') { var ov = t.value.split('|'); FIN.session = ov[0]; FIN.term = ov[1]; finSet('finReportOut', '<p class="subtitle">Loading...</p>'); finLoadOutstanding(); }
  else if (t.id === 'finOsBasis') { FIN.osF.basis = t.value; finRenderOutstanding(); }
  else if (t.id === 'finOsSection') { FIN.osF.section = t.value; FIN.osF.className = ''; finRenderOutstanding(); }
  else if (t.id === 'finOsClass') { FIN.osF.className = t.value; finRenderOutstanding(); }
  else if (t.id === 'finOsStatus') { FIN.osF.status = t.value; finRenderOutstanding(); }
  else if (t.id === 'finOsSort') { FIN.osF.sort = t.value; finRenderOutstanding(); }
  else if (t.id === 'finOsOwing') { FIN.osF.owingOnly = t.checked; finRenderOutstanding(); }
  else if (t.id === 'finSvcTerm') { var sv = t.value.split('|'); FIN.session = sv[0]; FIN.term = sv[1]; finLoadServices(); }
  else if (t.id === 'finUniTerm' || t.id === 'finUniClass') {
    if (finUniOrders().orders.length && !window.confirm('You have uniform quantities that are not added. Leave without adding them?')) { t.value = t.id === 'finUniClass' ? FIN.uni.className : FIN.uni.session + '|' + FIN.uni.term; return; }
    if (t.id === 'finUniTerm') { var uv = t.value.split('|'); FIN.session = uv[0]; FIN.term = uv[1]; finLoadUniforms(); } else finLoadUniforms(t.value);
  }
  else if (t.id === 'finSvcClass') {
    if (finSvcChanges().length && !window.confirm('You have changes for ' + FIN.svc.className + ' that are not saved. Leave without saving?')) { t.value = FIN.svc.className; return; }
    finLoadServices(t.value);
  }
  else if (t.getAttribute && t.getAttribute('data-svc-on') !== null) { finSvcToggle(t); }
  else if (t.id === 'finAwardSession') { finLoadAwards(t.value); }
  else if (t.id === 'finAwScope') { $('finAwCodesWrap').classList.toggle('hidden', t.value !== 'custom'); }
  else if (t.id === 'finAwType') { $('finAwPctWrap').classList.toggle('hidden', t.value !== 'Percentage'); $('finAwAmtWrap').classList.toggle('hidden', t.value === 'Percentage'); }
  else if (t.id === 'finClassFilter') { FIN.filter.className = t.value; finRenderStudentRows(); }
  else if (t.id === 'finStatusFilter') { FIN.filter.status = t.value; finRenderStudentRows(); }
  else if (t.id === 'finOwingOnly') { FIN.filter.owingOnly = t.checked; finRenderStudentRows(); }
}
function finOnInput(e) {
  if (e.target.id === 'finSearch') { FIN.filter.query = e.target.value; finRenderStudentRows(); }
  else if (e.target.getAttribute && e.target.getAttribute('data-split')) finSplitUpdate(e.target.getAttribute('data-split'));
  else if (e.target.id === 'finPayAmount') finSplitUpdate('pay');
  else if (e.target.getAttribute && e.target.getAttribute('data-svc-amt') !== null) finSvcCount();
  else if (e.target.getAttribute && e.target.getAttribute('data-uni-qty') !== null) finUniCount();
}
/* Leaving the page mid-send would stop it part-way. It is safe to resume, but
   better not to stop by accident. */
window.addEventListener('beforeunload', function (e) {
  if (FIN.sending) { e.preventDefault(); e.returnValue = ''; }
});

/* ---------- optional services (meals, shuttle, clubs, After School Lessons) ---------- */

function finLoadServices(className) {
  finSet('finBody', '<p class="subtitle">Loading...</p>');
  call('finGetServices', { session: FIN.session, term: FIN.term, className: className || (FIN.svc && FIN.svc.className) || '' }).then(function (r) {
    if (!r || !r.success) { finSet('finBody', ''); finMsg((r && r.error) || 'Could not load optional services.'); return; }
    FIN.svc = r; FIN.session = r.session; FIN.term = r.term; FIN.canEdit = !!r.canEdit;
    if (r.sessions && r.sessions.length) FIN.sessions = r.sessions;
    finRenderServices();
  }).catch(function () { finSet('finBody', ''); finMsg('Could not reach the server.'); });
}

function finSvcPriceHint(code, section) {
  var p = FIN.svc.prices[section] && FIN.svc.prices[section][code];
  return p ? finMoney(p.amount) : 'no price';
}

function finRenderServices(resultHtml) {
  var r = FIN.svc, E = FIN.canEdit;
  var review = Object.keys(r.toReview), reviewTotal = review.reduce(function (n, k) { return n + r.toReview[k]; }, 0);
  var classOpts = r.classes.map(function (c) {
    return '<option value="' + escapeHtml(c) + '"' + (c === r.className ? ' selected' : '') + '>' + escapeHtml(c) + (r.toReview[c] ? ' (' + r.toReview[c] + ' to check)' : '') + '</option>';
  }).join('');
  var prices = '<details' + (E && !Object.keys(r.prices.Primary || {}).some(function (k) { return r.prices.Primary[k]; }) ? ' open' : '') + '><summary><strong>Prices for ' + escapeHtml(r.session + ', ' + r.term) + '</strong></summary>' +
    '<p class="subtitle">Per term, by section. A blank uses the price carried from an earlier term (shown in grey). 0 means not offered in that section.</p>' +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Service</th>' + r.sections.map(function (sec) { return '<th>' + escapeHtml(sec) + '</th>'; }).join('') + '</tr></thead><tbody>' +
    r.items.map(function (i) {
      return '<tr><td>' + escapeHtml(i.name) + '</td>' + r.sections.map(function (sec) {
        var p = r.prices[sec][i.code];
        var own = p && !p.from ? p.amount : '';
        var carried = p && p.from ? 'carried ' + finMoney(p.amount) : '';
        return '<td>' + (E ? '<input type="number" min="0" step="any" data-svc-price="' + escapeHtml(i.code) + '" data-section="' + escapeHtml(sec) + '" value="' + own + '" placeholder="' + escapeHtml(carried) + '" style="width:130px">'
          : (p ? finMoney(p.amount) + (p.from ? ' <span class="subtitle">(from ' + escapeHtml(p.from) + ')</span>' : '') : '—')) + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>' + (E ? '<button type="button" data-fin="svc-prices">Save prices</button>' : '') + '</details>';
  var head = '<th style="position:sticky;left:0;background:#fff;z-index:1">Pupil</th>' + r.items.map(function (i) {
    return '<th style="min-width:118px">' + escapeHtml(i.name) + '<div class="subtitle" style="font-size:11px;font-weight:normal">' + escapeHtml(finSvcPriceHint(i.code, (r.pupils[0] || {}).section || 'Primary')) + '</div>' +
      (E ? '<button type="button" class="linkBtn" data-fin="svc-all" data-code="' + escapeHtml(i.code) + '" style="font-size:11px">tick all</button>' : '') + '</th>';
  }).join('');
  var rows = r.pupils.map(function (p) {
    return '<tr><td style="position:sticky;left:0;background:#fff">' + escapeHtml(p.name) + (p.charged ? '' : '<div class="subtitle" style="font-size:11px">not charged for ' + escapeHtml(r.term) + ' yet</div>') + '</td>' +
      r.items.map(function (i) {
        var c = p.cells[i.code];
        if (c.inSchedule) return '<td class="subtitle" style="font-size:12px">in the fee schedule</td>';
        var on = c.on || c.suggested;
        var price = c.own ? c.ownAmount : (c.suggested && c.listPrice !== c.lastAmount ? c.lastAmount : '');
        var key = escapeHtml(p.id) + '|' + escapeHtml(i.code);
        return '<td style="white-space:nowrap' + (c.suggested ? ';background:#FFF7ED' : '') + '"><label class="check" style="margin:0"><input type="checkbox" data-svc-on="' + key + '"' + (on ? ' checked' : '') + (E ? '' : ' disabled') + '></label>' +
          '<input type="number" min="1" step="any" data-svc-amt="' + key + '" value="' + price + '" placeholder="' + (c.listPrice !== null ? c.listPrice : 'price') + '" style="width:86px' + (on ? '' : ';visibility:hidden') + '"' + (E ? '' : ' disabled') + '>' +
          (c.suggested ? '<div style="font-size:11px;color:#9A3412">from ' + escapeHtml(r.prevLabel.split(' ').slice(1).join(' ') || 'last term') + ' (' + finMoney(c.lastAmount) + ')</div>' : '') +
          (c.chargedNow ? '<div class="subtitle" style="font-size:11px">on this bill ' + finMoney(c.chargedNow) + '</div>' : '') + '</td>';
      }).join('') + '</tr>';
  }).join('') || '<tr><td colspan="' + (r.items.length + 1) + '" class="subtitle">No active pupils in this class.</td></tr>';
  finSet('finBody', finSvcModeBar('termly') +
    '<div class="finForm" style="margin-bottom:8px">' + finTermOptions('finSvcTerm', r.session + '|' + r.term) + '<label>Class <select id="finSvcClass">' + classOpts + '</select></label></div>' +
    (reviewTotal ? '<p style="border-left:4px solid #EA580C;padding:6px 10px;background:#FFF7ED"><strong>' + reviewTotal + '</strong> service' + (reviewTotal === 1 ? '' : 's') +
      ' charged in ' + escapeHtml(r.prevLabel) + ' ' + (reviewTotal === 1 ? 'is' : 'are') + ' not on this term\u2019s bill yet, in ' + review.length + ' class' + (review.length === 1 ? '' : 'es') + ' (marked in the class list). ' +
      'They show ticked and shaded. Untick any the family has stopped, check the price, then save.</p>' : '') +
    '<div id="finSvcOut">' + (resultHtml || '') + '</div>' +
    prices +
    '<p class="subtitle" style="margin-top:12px">Tick what each family has chosen. The price box is for a price of this pupil\u2019s own (Shuttle, say); leave it blank to use the price list. ' +
    'A ticked service is charged every term until unticked. Unticking stops it from the next charge.</p>' +
    '<div style="overflow-x:auto"><table class="finTable" id="finSvcGrid"><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
    (E ? '<div class="finForm" style="margin-top:8px"><button type="button" data-fin="svc-save">Save changes for ' + escapeHtml(r.className) + '</button><span class="subtitle" id="finSvcCount"></span></div>' : ''));
  finSvcCount();
}

function finSvcToggle(box) {
  var amt = document.querySelector('[data-svc-amt="' + box.getAttribute('data-svc-on').replace(/"/g, '\\"') + '"]');
  if (amt) amt.style.visibility = box.checked ? '' : 'hidden';
  finSvcCount();
}
function finSvcColumn(code, on) {
  document.querySelectorAll('[data-svc-on$="|' + code + '"]').forEach(function (b) { if (!b.disabled) { b.checked = on; finSvcToggle(b); } });
}

/* What differs from what the server has: the changes to send. */
function finSvcChanges() {
  var r = FIN.svc, out = [];
  r.pupils.forEach(function (p) {
    r.items.forEach(function (i) {
      var c = p.cells[i.code];
      if (c.inSchedule) return;
      var key = p.id + '|' + i.code;
      var box = document.querySelector('[data-svc-on="' + key.replace(/"/g, '\\"') + '"]');
      var amt = document.querySelector('[data-svc-amt="' + key.replace(/"/g, '\\"') + '"]');
      if (!box) return;
      var on = box.checked, raw = amt ? amt.value.trim() : '';
      var price = raw === '' || Number(raw) === c.listPrice ? '' : Number(raw);
      var was = c.own ? c.ownAmount : '';
      if (on === c.on && (!on || price === was) && !(on && c.suggested)) return;
      out.push({ studentId: p.id, code: i.code, on: on, price: price, name: p.name, item: i.name, was: c.on, suggested: c.suggested });
    });
  });
  return out;
}
function finSvcCount() {
  var el = $('finSvcCount'); if (!el) return;
  var n = finSvcChanges().length;
  el.textContent = n ? n + ' change' + (n === 1 ? '' : 's') + ' not saved' : '';
}

function finSvcSave() {
  var ch = finSvcChanges(), r = FIN.svc;
  if (!ch.length) { finMsg('Nothing has been changed.'); return; }
  var start = ch.filter(function (c) { return c.on && !c.was; }).length, stop = ch.filter(function (c) { return !c.on; }).length, re = ch.length - start - stop;
  finAsk('Save for <strong>' + escapeHtml(r.className) + '</strong>: ' + start + ' service' + (start === 1 ? '' : 's') + ' started, ' + stop + ' stopped' + (re ? ', ' + re + ' price change' + (re === 1 ? '' : 's') : '') +
    '? Pupils already charged for ' + escapeHtml(r.term) + ' have a newly started service added to this term\u2019s bill now. A stopped one stays on this term\u2019s bill unless you reverse it on the pupil\u2019s page.', 'Save', function () {
    call('finSaveServices', { session: r.session, term: r.term, className: r.className, changes: ch.map(function (c) { return { studentId: c.studentId, code: c.code, on: c.on, price: c.price }; }) }).then(function (x) {
      finSet('finConfirm', '');
      if (!x || !x.success) { finMsg((x && x.error) || 'Nothing was saved.'); return; }
      finMsg('Saved: ' + x.started + ' started, ' + x.stopped + ' stopped' + (x.repriced ? ', ' + x.repriced + ' repriced' : '') + '.', true);
      FIN.svcToEmail = x.toEmail;
      var html = '';
      if (x.chargedNow.length) html += '<p><strong>' + finMoney(x.chargedTotal) + '</strong> added to ' + escapeHtml(x.term) + ' bills: ' + x.chargedNow.map(function (c) { return escapeHtml(c.name) + ' (' + escapeHtml(c.item) + ' ' + finMoney(c.amount) + ')'; }).join(', ') + '.</p>';
      if (x.laterCharge) html += '<p class="subtitle">' + x.laterCharge + ' will be charged when ' + escapeHtml(x.term) + ' is charged for those pupils.</p>';
      if (x.stillCharged.length) html += '<p style="color:#BE123C">Still on this term\u2019s bill: ' + x.stillCharged.map(function (c) { return escapeHtml(c.name) + ' (' + escapeHtml(c.item) + ' ' + finMoney(c.amount) + ')'; }).join(', ') +
        '. If they did not use it this term, open the pupil and reverse that charge.</p>';
      if (x.toEmail.length) html += '<div style="border-left:4px solid #004AAD;padding:6px 10px;margin:8px 0"><p style="margin:0 0 6px 0"><strong>' + x.toEmail.length + '</strong> famil' + (x.toEmail.length === 1 ? 'y has' : 'ies have') +
        ' an invoice for ' + escapeHtml(x.term) + ' that is now out of date. Their online link already shows the new amount; the attached PDF does not.</p>' +
        '<button type="button" data-fin="svc-email">Email updated invoices to ' + x.toEmail.length + ' famil' + (x.toEmail.length === 1 ? 'y' : 'ies') + '</button><div id="finSvcSend"></div></div>';
      var keep = html;
      call('finGetServices', { session: r.session, term: r.term, className: r.className }).then(function (g) { if (g && g.success) { FIN.svc = g; finRenderServices(keep); } });
    }).catch(finFail);
  });
}

function finSvcSavePrices() {
  var r = FIN.svc, list = [];
  document.querySelectorAll('[data-svc-price]').forEach(function (inp) {
    var code = inp.getAttribute('data-svc-price'), sec = inp.getAttribute('data-section'), p = r.prices[sec][code];
    var was = p && !p.from ? String(p.amount) : '';
    if (inp.value.trim() !== was) list.push({ section: sec, code: code, amount: inp.value.trim() });
  });
  if (!list.length) { finMsg('No price has been changed.'); return; }
  call('finSaveServicePrices', { session: r.session, term: r.term, prices: list }).then(function (x) {
    if (!x || !x.success) { finMsg((x && x.error) || 'Prices not saved.'); return; }
    finMsg(x.changed + ' price' + (x.changed === 1 ? '' : 's') + ' saved. They apply to charges made from now on, not to bills already charged.', true);
    finLoadServices(r.className);
  }).catch(finFail);
}

/* Sends updated invoices to the families from the last save, in batches. */
function finSvcEmail() {
  var ids = FIN.svcToEmail || [], r = FIN.svcMode === 'uniforms' && FIN.uni ? FIN.uni : FIN.svc;
  if (!ids.length) return;
  var params = { session: r.session, term: r.term, className: '', payBy: '', skipNilDue: false, onlyFailed: false, changedOnly: true, studentIds: ids };
  finSet('finSvcSend', '<p class="subtitle">Checking...</p>');
  call('finSendInvoices', Object.assign({ preview: true }, params)).then(function (p) {
    if (!p || !p.success) { finSet('finSvcSend', '<p class="error">' + escapeHtml((p && p.error) || 'Could not check.') + '</p>'); return; }
    if (!p.toSend) { finSet('finSvcSend', '<p class="subtitle">Nothing to send: ' + (p.noEmail.length ? p.noEmail.length + ' with no parent email (print theirs from Invoices).' : 'those invoices are already up to date.') + '</p>'); return; }
    var runId = 'R' + Date.now(), sent = 0, failed = 0;
    FIN.sending = true;
    var step = function () {
      call('finSendInvoices', Object.assign({ preview: false, runId: runId }, params)).then(function (x) {
        if (!x || !x.success) { FIN.sending = false; finSet('finSvcSend', '<p class="error">' + escapeHtml((x && x.error) || 'Sending stopped.') + '</p>'); return; }
        sent += x.sent; failed += x.failed;
        if (!x.done) { finSet('finSvcSend', '<p><strong>Sending... ' + (sent + failed) + ' of ' + p.toSend + '</strong></p>'); step(); return; }
        FIN.sending = false; FIN.svcToEmail = [];
        finSet('finSvcSend', '<p class="success">' + sent + ' updated invoice' + (sent === 1 ? '' : 's') + ' sent' + (failed ? ', ' + failed + ' failed (see Invoices)' : '') +
          (p.noEmail.length ? '. ' + p.noEmail.length + ' with no parent email: print theirs from Invoices' : '') + '.</p>');
      }).catch(function () { FIN.sending = false; finSet('finSvcSend', '<p class="error">The connection dropped. Press the button again: nobody already sent is sent twice.</p>'); });
    };
    finSet('finSvcSend', '<p><strong>Sending... 0 of ' + p.toSend + '</strong></p>');
    step();
  }).catch(function () { finSet('finSvcSend', '<p class="error">Could not reach the server.</p>'); });
}

window.initFeesTab = initFeesTab;

/* ---------- Uniforms (29 Dec 2026): any pupil, any time, charged once ---------- */
function finSvcModeBar(mode) {
  var b = function (m, label) {
    return '<button type="button" data-fin="svc-mode" data-mode="' + m + '"' + (m === mode ? ' aria-pressed="true" style="background:#004AAD;color:#fff;border-color:#004AAD"' : ' aria-pressed="false"') + '>' + label + '</button>';
  };
  return '<div class="finForm" style="margin-bottom:10px">' + b('termly', 'Termly services') + b('uniforms', 'Uniforms') + '</div>';
}
function finLoadUniforms(className) {
  finSet('finBody', '<p class="subtitle">Loading...</p>');
  call('finGetUniforms', { session: FIN.session, term: FIN.term, className: className || (FIN.uni && FIN.uni.className) || '' }).then(function (r) {
    if (!r || !r.success) { finSet('finBody', ''); finMsg((r && r.error) || 'Could not load uniforms.'); return; }
    FIN.uni = r; FIN.session = r.session; FIN.term = r.term; FIN.canEdit = !!r.canEdit;
    if (r.sessions && r.sessions.length) FIN.sessions = r.sessions;
    finRenderUniforms();
  }).catch(function () { finSet('finBody', ''); finMsg('Could not reach the server.'); });
}
function finRenderUniforms(resultHtml) {
  var r = FIN.uni, E = FIN.canEdit;
  var unpriced = r.items.filter(function (i) { return i.price === null; }).length;
  var anyPrice = r.items.some(function (i) { return i.prices.LCMS !== null || i.prices.LCA !== null; });
  var schoolName = (r.schools.find(function (s) { return s.code === r.school; }) || {}).name || r.school;
  var classOpts = r.classes.map(function (c) { return '<option value="' + escapeHtml(c) + '"' + (c === r.className ? ' selected' : '') + '>' + escapeHtml(c) + '</option>'; }).join('');
  var prices = '<details' + (E && !anyPrice ? ' open' : '') + '><summary><strong>Uniform prices</strong> <span class="subtitle">(one price per school, for every class and term)</span></summary>' +
    '<p class="subtitle">Learn City Model Schools covers Nursery and Primary; Learn City Academy covers Secondary. 0 means the item is not sold there. Changing a price affects new orders only.</p>' +
    '<div style="overflow-x:auto"><table class="finTable"><thead><tr><th>Item</th>' + r.schools.map(function (s) { return '<th>' + escapeHtml(s.code) + ' price (₦)<div class="subtitle" style="font-size:11px;font-weight:normal">' + escapeHtml(s.name) + '</div></th>'; }).join('') + '</tr></thead><tbody>' +
    r.items.map(function (i) {
      return '<tr><td>' + escapeHtml(i.name) + '</td>' + r.schools.map(function (s) {
        var v = i.prices[s.code];
        return '<td>' + (E ? '<input type="number" min="0" step="any" data-uni-price="' + escapeHtml(s.code + '|' + i.code) + '" value="' + (v !== null ? v : '') + '" placeholder="not set" style="width:120px" aria-label="' + escapeHtml(s.code + ' ' + i.name) + '">'
          : (v !== null ? finMoney(v) : 'not set')) + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>' + (E ? '<button type="button" data-fin="uni-prices">Save prices</button>' : '') + '</details>';
  var head = '<th style="position:sticky;left:0;background:#fff;z-index:1">Pupil</th>' + r.items.map(function (i) {
    return '<th style="min-width:84px">' + escapeHtml(i.name) + '<div class="subtitle" style="font-size:11px;font-weight:normal">' + (i.price > 0 ? finMoney(i.price) : i.price === 0 ? 'not sold' : 'no price') + '</div></th>';
  }).join('') + '<th>Bought this session</th>';
  var rows = r.pupils.map(function (p) {
    var bought = p.bought.map(function (b) { return escapeHtml(b.description.replace(/^Uniform\s*-\s*/, '')) + ' <span class="subtitle">(' + escapeHtml(b.term) + ')</span>'; }).join('<br>');
    return '<tr><td style="position:sticky;left:0;background:#fff">' + escapeHtml(p.name) + (p.learnerType === 'New' ? '<div class="subtitle" style="font-size:11px">new learner</div>' : '') + '</td>' +
      r.items.map(function (i) {
        var ok = E && i.price > 0;
        return '<td><input type="number" min="0" max="' + r.maxQty + '" step="1" inputmode="numeric" data-uni-qty="' + escapeHtml(p.id) + '|' + escapeHtml(i.code) + '" aria-label="' + escapeHtml(i.name + ' for ' + p.name) + '"' +
          (ok ? '' : ' disabled') + ' placeholder="' + (ok ? '0' : '—') + '" style="width:58px"></td>';
      }).join('') + '<td style="font-size:12px">' + (bought || '<span class="subtitle">—</span>') + '</td></tr>';
  }).join('') || '<tr><td colspan="' + (r.items.length + 2) + '" class="subtitle">No active pupils in this class.</td></tr>';
  finSet('finBody', finSvcModeBar('uniforms') +
    '<div class="finForm" style="margin-bottom:8px">' + finTermOptions('finUniTerm', r.session + '|' + r.term) + '<label>Class <select id="finUniClass">' + classOpts + '</select></label></div>' +
    '<div id="finUniOut">' + (resultHtml || '') + '</div>' + prices +
    '<p style="margin:8px 0"><strong>' + escapeHtml(r.className) + '</strong> is ' + escapeHtml(schoolName) + ': the grid uses its ' + escapeHtml(r.school) + ' prices.</p>' +
    (unpriced && E ? '<p style="border-left:4px solid #EA580C;padding:6px 10px;background:#FFF7ED">' + unpriced + ' item' + (unpriced === 1 ? ' has' : 's have') + ' no ' + escapeHtml(r.school) + ' price yet, so ' + (unpriced === 1 ? 'it' : 'they') + ' cannot be ordered for this class. Set prices above.</p>' : '') +
    '<p class="subtitle" style="margin-top:12px">For any pupil, new or returning, at any time of year. Enter how many of each item the family is buying. They are added to the ' + escapeHtml(r.term) + ' bill once and are not repeated next term. ' +
    'New learners also get their uniform through the fee schedule. To undo an order, reverse that charge on the pupil\u2019s page.</p>' +
    '<div style="overflow-x:auto"><table class="finTable" id="finUniGrid"><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
    (E ? '<div class="finForm" style="margin-top:8px"><button type="button" data-fin="uni-save">Add to ' + escapeHtml(r.term) + ' bills</button><span class="subtitle" id="finUniCount"></span></div>' : ''));
  finUniCount();
}
function finUniOrders() {
  var r = FIN.uni, price = {}, by = {}, total = 0, count = 0, bad = '';
  r.items.forEach(function (i) { price[i.code] = i.price; });
  Array.prototype.forEach.call(document.querySelectorAll('[data-uni-qty]'), function (el) {
    if (el.value === '') return;
    var q = Number(el.value), k = el.getAttribute('data-uni-qty').split('|');
    if (!q) return;
    if (q !== Math.floor(q) || q < 1 || q > r.maxQty) { bad = 'Quantities must be whole numbers from 1 to ' + r.maxQty + '.'; return; }
    (by[k[0]] || (by[k[0]] = [])).push({ code: k[1], qty: q });
    total += q * (price[k[1]] || 0); count += q;
  });
  return { orders: Object.keys(by).map(function (id) { return { studentId: id, items: by[id] }; }), total: total, count: count, bad: bad };
}
function finUniCount() {
  if (!$('finUniCount')) return;
  var o = finUniOrders();
  finSet('finUniCount', o.bad ? '<span style="color:#BE123C">' + escapeHtml(o.bad) + '</span>' : o.count ? o.count + ' item' + (o.count === 1 ? '' : 's') + ' for ' + o.orders.length + ' pupil' + (o.orders.length === 1 ? '' : 's') + ', ' + finMoney(o.total) : '');
}
function finUniSave() {
  var o = finUniOrders(), r = FIN.uni;
  if (o.bad) { finMsg(o.bad); return; }
  if (!o.orders.length) { finMsg('Enter a quantity for at least one item.'); return; }
  finMsg('');
  finAsk('Add <strong>' + o.count + '</strong> uniform item' + (o.count === 1 ? '' : 's') + ' for <strong>' + o.orders.length + '</strong> pupil' + (o.orders.length === 1 ? '' : 's') + ' in ' + escapeHtml(r.className) + ', totalling <strong>' + finMoney(o.total) + '</strong>, to their ' + escapeHtml(r.term) + ' bills?', 'Add', function () {
    call('finOrderUniform', { session: r.session, term: r.term, orders: o.orders }).then(function (x) {
      finSet('finConfirm', '');
      if (!x || !x.success) { finMsg((x && x.error) || 'Nothing was added.'); return; }
      finMsg('Uniforms added: ' + finMoney(x.total) + '.', true);
      FIN.svcToEmail = x.toEmail;
      var html = '<p><strong>' + finMoney(x.total) + '</strong> added to ' + escapeHtml(x.term) + ' bills: ' + x.added.map(function (a) { return escapeHtml(a.name) + ' (' + escapeHtml(a.items) + ', ' + finMoney(a.amount) + ')'; }).join('; ') + '.</p>';
      if (x.toEmail.length) html += '<div style="border-left:4px solid #004AAD;padding:6px 10px;margin:8px 0"><p style="margin:0 0 6px 0"><strong>' + x.toEmail.length + '</strong> famil' + (x.toEmail.length === 1 ? 'y has' : 'ies have') +
        ' an invoice for ' + escapeHtml(x.term) + ' that is now out of date. Their online link already shows the new amount; the attached PDF does not.</p>' +
        '<button type="button" data-fin="svc-email">Email updated invoices to ' + x.toEmail.length + ' famil' + (x.toEmail.length === 1 ? 'y' : 'ies') + '</button><div id="finSvcSend"></div></div>';
      var keep = html;
      call('finGetUniforms', { session: r.session, term: r.term, className: r.className }).then(function (g) { if (g && g.success) { FIN.uni = g; finRenderUniforms(keep); } });
    }).catch(finFail);
  });
}
function finUniSavePrices() {
  var prices = {};
  Array.prototype.forEach.call(document.querySelectorAll('[data-uni-price]'), function (el) {
    if (el.value === '') return;
    var k = el.getAttribute('data-uni-price').split('|');
    (prices[k[0]] || (prices[k[0]] = {}))[k[1]] = el.value;
  });
  call('finSaveUniformPrices', { prices: prices }).then(function (x) {
    if (!x || !x.success) { finMsg((x && x.error) || 'Prices not saved.'); return; }
    finMsg('Uniform prices saved.', true);
    finLoadUniforms(FIN.uni.className);
  }).catch(function () { finMsg('Could not reach the server.'); });
}
/* Pupil page: one item at a time. */
function finUniformFormHtml(r) {
  var list = (r.uniforms || []).filter(function (i) { return i.price > 0; });
  if (!(r.uniforms || []).length) return '';
  return '<h3>Add uniform</h3>' + (list.length ?
    '<div class="finForm"><label>Item<select id="finUniItem">' + list.map(function (i) { return '<option value="' + escapeHtml(i.code) + '" data-price="' + i.price + '">' + escapeHtml(i.name) + ' — ' + finMoney(i.price) + '</option>'; }).join('') + '</select></label>' +
    '<label>Quantity<input id="finUniQty" type="number" min="1" max="20" step="1" value="1" inputmode="numeric" style="width:80px"></label>' +
    '<button type="button" data-fin="uni-one">Review uniform</button></div>' +
    '<p class="subtitle">Added once to the ' + escapeHtml(FIN.term) + ' bill. For several pupils at once, use <button type="button" class="linkBtn" data-fin="uni-open">Optional services › Uniforms</button>.</p>'
    : '<p class="subtitle">Uniform prices are not set yet. Set them under <button type="button" class="linkBtn" data-fin="uni-open">Optional services › Uniforms</button>.</p>');
}
function finUniOne() {
  var s = FIN.ledger.student, sel = $('finUniItem'), q = Number($('finUniQty').value);
  if (!sel) return;
  if (!(q >= 1 && q <= 20 && q === Math.floor(q))) { finMsg('Enter a quantity from 1 to 20.'); return; }
  var opt = sel.options[sel.selectedIndex], price = Number(opt.getAttribute('data-price')), name = opt.text.split(' — ')[0];
  finMsg('');
  finAsk('Add <strong>' + escapeHtml(name) + (q > 1 ? ' x ' + q : '') + '</strong> (' + finMoney(price * q) + ') to <strong>' + escapeHtml(s.name) + '</strong>\u2019s ' + escapeHtml(FIN.term) + ' bill?', 'Confirm & Add', function () {
    call('finOrderUniform', { session: FIN.session, term: FIN.term, orders: [{ studentId: s.id, items: [{ code: sel.value, qty: q }] }] }).then(function (r) { finDone(r, 'Uniform added.', s.id); }).catch(finFail);
  });
}
