/* Spark Points "Reports" tab. Read-only views built from Reports.gs.
   Uses $, call, state, escapeHtml and fmtPts from app.js. */
'use strict';

const rpt = { view: 'child', term: '', session: '', options: null, child: null, cls: null, week: '', seq: 0 };

function rptOpenTab() {
  if (!$('reportsTab').dataset.ready) rptBuild();
  rptLoadOptions();
}

function rptBuild() {
  $('reportsTab').dataset.ready = '1';
  $('reportsTab').innerHTML =
    '<div class="rptControls">' +
      '<div class="rptViews" role="group" aria-label="Report type">' +
        '<button type="button" class="smallBtn" data-view="child">Child</button>' +
        '<button type="button" class="smallBtn" data-view="class">Class</button>' +
        '<button type="button" class="smallBtn hidden" data-view="week" id="rptWeekBtn">Weekly overview</button>' +
      '</div>' +
      '<div id="rptTermArea"><label for="rptTerm">Term</label><select id="rptTerm"></select></div>' +
      '<div id="rptClassArea"><label for="rptClassSel">Class</label><select id="rptClassSel"></select></div>' +
      '<div id="rptChildArea"><label for="rptChildSel">Child</label><select id="rptChildSel"></select></div>' +
    '</div>' +
    '<p class="error" id="rptError" role="alert"></p>' +
    '<div id="rptOut" aria-live="polite"></div>';
  $('reportsTab').querySelectorAll('.rptViews button').forEach(function (b) {
    b.addEventListener('click', function () { rpt.view = b.getAttribute('data-view'); rptShow(); });
  });
  $('rptTerm').addEventListener('change', function () {
    const p = this.value.split('|');
    rpt.session = p[0]; rpt.term = p[1];
    rptLoadOptions();
  });
  $('rptClassSel').addEventListener('change', function () { rptFillChildren(); if (rpt.view === 'class') rptShow(); else $('rptOut').innerHTML = ''; });
  $('rptChildSel').addEventListener('change', rptShow);
}

/* Every request is numbered, so a slow reply cannot overwrite a newer choice. */
function rptAsk(action, extra, done) {
  const mine = ++rpt.seq;
  $('rptError').textContent = '';
  $('rptOut').innerHTML = '<p class="subtitle">Loading...</p>';
  call(action, extra).then(function (r) {
    if (mine !== rpt.seq) return;
    $('rptOut').innerHTML = '';
    if (!r || !r.success) { $('rptError').textContent = (r && r.error) || 'Could not load the report.'; return; }
    done(r);
  }).catch(function () {
    if (mine !== rpt.seq) return;
    $('rptOut').innerHTML = '';
    $('rptError').textContent = 'Could not reach the server.';
  });
}

function rptOption(value, label) {
  const o = document.createElement('option');
  o.value = value; o.textContent = label;
  return o;
}

function rptLoadOptions() {
  rptAsk('rptOptions', { term: rpt.term, session: rpt.session }, function (r) {
    rpt.options = r; rpt.term = r.term; rpt.session = r.session;
    const t = $('rptTerm'); t.innerHTML = '';
    r.terms.forEach(function (x) { t.appendChild(rptOption(x.session + '|' + x.term, x.term + ' ' + x.session)); });
    t.value = r.session + '|' + r.term;
    const c = $('rptClassSel'), keep = c.value; c.innerHTML = '';
    if (r.classes.length > 1) c.appendChild(rptOption('', 'Choose a class...'));
    r.classes.forEach(function (x) { c.appendChild(rptOption(x, x)); });
    if (r.classes.indexOf(keep) !== -1) c.value = keep;
    $('rptWeekBtn').classList.toggle('hidden', !r.overview);
    rptFillChildren();
    rptShow();
  });
}

function rptFillChildren() {
  const cls = $('rptClassSel').value, s = $('rptChildSel'), keep = s.value;
  s.innerHTML = '';
  s.appendChild(rptOption('', 'Choose a child...'));
  rpt.options.children.forEach(function (c) {
    if (!cls || c.className === cls) s.appendChild(rptOption(c.id, c.name + ' — ' + c.className));
  });
  s.value = keep;
  if (s.selectedIndex < 0) s.value = '';
}

function rptShow() {
  $('reportsTab').querySelectorAll('.rptViews button').forEach(function (b) {
    const on = b.getAttribute('data-view') === rpt.view;
    b.classList.toggle('rptOn', on);
    b.setAttribute('aria-pressed', on);
  });
  $('rptTermArea').classList.toggle('hidden', rpt.view === 'week');
  $('rptClassArea').classList.toggle('hidden', rpt.view === 'week');
  $('rptChildArea').classList.toggle('hidden', rpt.view !== 'child');
  rpt.seq++;
  $('rptError').textContent = '';
  $('rptOut').innerHTML = '';
  if (rpt.view === 'week') {
    rptAsk('rptOverview', { weekStart: rpt.week }, rptRenderWeek);
  } else if (rpt.view === 'class') {
    const cls = $('rptClassSel').value;
    if (!cls) { $('rptOut').innerHTML = '<p class="subtitle">Choose a class.</p>'; return; }
    rptAsk('rptClass', { className: cls, term: rpt.term, session: rpt.session }, rptRenderClass);
  } else {
    const id = $('rptChildSel').value;
    if (!id) { $('rptOut').innerHTML = '<p class="subtitle">Choose a child.</p>'; return; }
    rptAsk('rptChild', { studentId: id, term: rpt.term, session: rpt.session }, rptRenderChild);
  }
}

/* ---------- shared pieces ---------- */

function rptE(v) { return escapeHtml(String(v === null || v === undefined ? '' : v)); }
function rptPct(v) { return v === null || v === undefined ? '—' : v + '%'; }

function rptCards(list) {
  return '<div class="statGrid">' + list.map(function (c) {
    return '<div class="statCard small"><span class="statLabel">' + rptE(c[0]) + '</span><span class="statValue">' + rptE(c[1]) + '</span>' +
      (c[2] ? '<span class="subtitle">' + rptE(c[2]) + '</span>' : '') + '</div>';
  }).join('') + '</div>';
}

function rptTable(head, rows, empty) {
  if (!rows.length) return '<p class="subtitle">' + rptE(empty) + '</p>';
  return '<div class="rptScroll"><table><thead><tr>' + head.map(function (h) { return '<th>' + rptE(h) + '</th>'; }).join('') +
    '</tr></thead><tbody>' + rows.map(function (r) {
      return '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>';
}

function rptCsv(name, head, rows) {
  const cell = function (v) {
    let s = String(v === null || v === undefined ? '' : v);
    if (/^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s;   /* stop spreadsheets running it as a formula */
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const text = [head].concat(rows).map(function (r) { return r.map(cell).join(','); }).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }));
  a.download = name.replace(/[^A-Za-z0-9 _-]+/g, '-') + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
}

/* ---------- child ---------- */

function rptRenderChild(r) {
  rpt.child = r;
  const s = r.stats;
  let html = '<h2>' + rptE(r.child.name) + '</h2><p class="subtitle">' + rptE(r.child.className + ' · ' + r.term + ' ' + r.session) + '</p>' +
    (s.flag ? '<p class="rptFlag">' + rptE(s.flag) + '</p>' : '') +
    '<button type="button" class="smallBtn" id="rptPrint">Print parent copy</button>' +
    rptCards([['Achievement', fmtPts(s.achievement)], ['Behaviour', fmtPts(s.behavioural)], ['Net', s.net, s.tier],
      ['Attendance', rptPct(s.attendancePct), s.absent + ' absent of ' + (s.present + s.absent) + ' days']]) +
    '<p class="subtitle">Behaviour entries by level: ' + s.levels.map(function (n, i) { return 'L' + (i + 1) + ' ' + n; }).join(' · ') + '</p>' +
    (s.absentDates.length ? '<p class="subtitle">Absent on: ' + rptE(s.absentDates.join(', ')) + '</p>' : '');

  html += '<h3>Entries</h3>' + rptTable(['Date', 'What', 'Points', 'Note and action', 'By'], r.entries.map(function (e) {
    const detail = [e.note, e.actionTaken && 'Action: ' + e.actionTaken, e.followUp && e.followUp !== 'None required' && 'Follow-up: ' + e.followUp].filter(Boolean);
    return [rptE(e.date), rptE(e.category) + (e.level ? ' <span class="subtitle">L' + rptE(e.level) + '</span>' : ''),
      rptE(fmtPts(Number(e.points || 0))), detail.map(rptE).join('<br>'), rptE(e.staff)];
  }), 'No entries this term.');

  if (r.incidents !== null) {
    html += '<h3>Incidents</h3>' + rptTable(['Date', 'Type', 'What happened', 'Action', 'By'], r.incidents.map(function (i) {
      return [rptE(i.date), rptE(i.type) + (i.other ? '<br><span class="subtitle">with ' + rptE(i.other) + '</span>' : ''),
        rptE(i.description), rptE(i.actionTaken), rptE(i.reportedBy)];
    }), 'No incidents this term.');
  }

  const inc = r.incidents !== null;
  html += '<h3>Term by term</h3>' + rptTable(['Term', 'Achievement', 'Behaviour', 'Net', 'Level 2+', 'Attendance'].concat(inc ? ['Incidents'] : []),
    r.byTerm.map(function (t) {
      return [rptE(t.term + ' ' + t.session), rptE(fmtPts(t.achievement)), rptE(fmtPts(t.behavioural)), rptE(t.net), rptE(t.level2up), rptE(rptPct(t.attendancePct))]
        .concat(inc ? [rptE(t.incidents)] : []);
    }), 'Nothing recorded yet.');
  $('rptOut').innerHTML = html;
  $('rptPrint').addEventListener('click', rptPrintChild);
}

/* The parent copy leaves out notes, actions, follow-ups, staff names, the
   free text of incidents and any other child. */
function rptPrintChild() {
  const r = rpt.child, s = r.stats;
  const school = /^(JSS|SSS)/.test(r.child.className) ? 'Learn City Academy' : 'Learn City Model Schools';
  let box = document.getElementById('rptPrintBox');
  if (!box) { box = document.createElement('div'); box.id = 'rptPrintBox'; document.body.appendChild(box); }
  box.innerHTML =
    '<h1>' + school + '</h1><h2>Behaviour and attendance report</h2>' +
    '<p><strong>' + rptE(r.child.name) + '</strong><br>' + rptE(r.child.className + ' · ' + r.term + ' ' + r.session) + '</p>' +
    rptTable(['Achievement points', 'Behaviour points', 'Net points', 'Tier', 'Attendance'],
      [[rptE(fmtPts(s.achievement)), rptE(fmtPts(s.behavioural)), rptE(s.net), rptE(s.tier),
        rptE(rptPct(s.attendancePct) + ' (' + s.absent + ' absent of ' + (s.present + s.absent) + ')')]], '') +
    '<h3>Entries</h3>' + rptTable(['Date', 'What', 'Points'], r.entries.map(function (e) {
      return [rptE(e.date), rptE(e.category), rptE(fmtPts(Number(e.points || 0)))];
    }), 'No entries this term.') +
    (r.incidents !== null && r.incidents.length
      ? '<h3>Incidents</h3>' + rptTable(['Date', 'Type'], r.incidents.map(function (i) { return [rptE(i.date), rptE(i.type)]; }), '')
      : '') +
    '<p class="rptSign">Class teacher: ______________________ &nbsp; Parent/Guardian: ______________________</p>';
  document.body.classList.add('rptPrinting');
  const done = function () { document.body.classList.remove('rptPrinting'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}

/* ---------- class ---------- */

function rptRenderClass(r) {
  rpt.cls = r;
  const inc = r.showIncidents;
  const head = ['Child', 'Achievement', 'Behaviour', 'Net', 'Tier', 'L2', 'L3', 'L4-5', 'Attendance', 'Absent'].concat(inc ? ['Incidents'] : [], ['Flag']);
  const values = function (x) {
    return [x.name, x.achievement, x.behavioural, x.net, x.tier, x.l2, x.l3, x.l45, rptPct(x.attendancePct), x.absent].concat(inc ? [x.incidents] : [], [x.flag]);
  };
  $('rptOut').innerHTML = '<h2>' + rptE(r.className) + '</h2><p class="subtitle">' + rptE(r.term + ' ' + r.session + ' · ' + r.rows.length + ' children. Tap a name for the child report.') + '</p>' +
    '<button type="button" class="smallBtn" id="rptCsvClass">Download CSV</button>' +
    rptTable(head, r.rows.map(function (x) {
      const cells = values(x).map(rptE);
      cells[0] = '<button type="button" class="smallBtn linkName" data-id="' + rptE(x.id) + '">' + cells[0] + '</button>';
      return cells;
    }), 'No children recorded for this class in that term.');
  $('rptCsvClass').addEventListener('click', function () {
    rptCsv(r.className + ' ' + r.term + ' ' + r.session, head, r.rows.map(values));
  });
  $('rptOut').querySelectorAll('.linkName').forEach(function (b) {
    b.addEventListener('click', function () { rpt.view = 'child'; $('rptChildSel').value = b.getAttribute('data-id'); rptShow(); });
  });
}

/* ---------- weekly overview ---------- */

function rptRenderWeek(r) {
  rpt.week = r.weekStart;
  const t = r.totals, p = r.previousTotals, inc = t.incidents !== null;
  const before = function (v) { return 'week before: ' + v; };
  const head = ['Class', 'Children', 'Achievement', 'Behaviour entries', 'Level 3+'].concat(inc ? ['Incidents'] : [], ['Attendance', 'Register days']);
  const values = function (x) {
    return [x.className, x.children, x.achievement, x.behaviour, x.serious].concat(inc ? [x.incidents] : [], [rptPct(x.attendancePct), x.registerDays]);
  };
  $('rptOut').innerHTML =
    '<h2>Week ' + rptE(r.weekStart + ' to ' + r.weekEnd) + '</h2>' +
    '<div class="rptViews"><button type="button" class="smallBtn" id="rptPrev">Previous week</button>' +
    (r.nextWeek ? '<button type="button" class="smallBtn" id="rptNext">Next week</button>' : '') +
    '<button type="button" class="smallBtn" id="rptCsvWeek">Download CSV</button></div>' +
    rptCards([['Achievement', fmtPts(t.achievement), before(fmtPts(p.achievement))], ['Behaviour entries', t.behaviour, before(p.behaviour)],
      ['Level 3+', t.serious, before(p.serious)]].concat(inc ? [['Incidents', t.incidents, before(p.incidents)]] : [],
      [['Attendance', rptPct(t.attendancePct), before(rptPct(p.attendancePct))]])) +
    '<h3>Needs attention</h3>' + rptTable(['Child', 'Class', 'Why'], r.attention.map(function (a) {
      return [rptE(a.name), rptE(a.className), a.reasons.map(rptE).join('<br>')];
    }), 'No Level 3+ entries, incidents or repeated absence this week.') +
    '<h3>Classes</h3>' + rptTable(head, r.rows.map(function (x) { return values(x).map(rptE); }), 'No classes to show.');
  $('rptPrev').addEventListener('click', function () { rpt.week = r.previousWeek; rptShow(); });
  if (r.nextWeek) $('rptNext').addEventListener('click', function () { rpt.week = r.nextWeek; rptShow(); });
  $('rptCsvWeek').addEventListener('click', function () { rptCsv('Week ' + r.weekStart, head, r.rows.map(values)); });
}
