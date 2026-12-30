/* Spark Points "Reports" tab. Read-only views built from Reports.gs.
   Uses $, call, state, escapeHtml and fmtPts from app.js. */
'use strict';

const rpt = { view: 'child', term: '', session: '', period: 'term', week: '', from: '', to: '', options: null, child: null, seq: 0, scope: '', by: 'week' };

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
        '<button type="button" class="smallBtn hidden" data-view="section" id="rptSectionBtn">Section</button>' +
        '<button type="button" class="smallBtn hidden" data-view="school" id="rptSchoolBtn">Whole school</button>' +
        '<button type="button" class="smallBtn hidden" data-view="trends" id="rptTrendsBtn">Trends</button>' +
      '</div>' +
      '<div id="rptTermArea"><label for="rptTerm">Term</label><select id="rptTerm"></select></div>' +
      '<div id="rptPeriodArea"><label for="rptPeriod">Period</label><select id="rptPeriod">' +
        '<option value="term">Whole term</option><option value="week">One week</option>' +
        '<option value="dates">Between two dates (half term)</option><option value="year">Whole year</option></select></div>' +
      '<div id="rptFromArea"><label for="rptFrom">From</label><input type="date" id="rptFrom"></div>' +
      '<div id="rptToArea"><label for="rptTo">To</label><input type="date" id="rptTo"></div>' +
      '<div id="rptSectionArea"><label for="rptSectionSel">Section</label><select id="rptSectionSel"></select></div>' +
      '<div id="rptClassArea"><label for="rptClassSel">Class</label><select id="rptClassSel"></select></div>' +
      '<div id="rptChildArea"><label for="rptChildSel">Child</label><select id="rptChildSel"></select></div>' +
      '<div id="rptScopeArea"><label for="rptScopeSel">For</label><select id="rptScopeSel"></select></div>' +
      '<div id="rptByArea"><label for="rptBySel">Compare by</label><select id="rptBySel">' +
        '<option value="week">Week</option><option value="term">Term</option></select></div>' +
    '</div>' +
    '<p class="error" id="rptError" role="alert"></p>' +
    '<div id="rptOut" aria-live="polite"></div>';
  $('reportsTab').querySelectorAll('.rptViews button').forEach(function (b) {
    b.addEventListener('click', function () { rpt.view = b.getAttribute('data-view'); rptShow(); });
  });
  $('rptTerm').addEventListener('change', function () {
    const p = this.value.split('|');
    rpt.session = p[0]; rpt.term = p[1];
    rpt.week = ''; rpt.from = ''; rpt.to = '';
    $('rptFrom').value = ''; $('rptTo').value = '';
    rptLoadOptions();
  });
  $('rptPeriod').addEventListener('change', function () {
    const yearBefore = rpt.period === 'year';
    rpt.period = this.value; rpt.week = '';
    if (yearBefore || rpt.period === 'year') rptLoadOptions(); else rptShow();   /* a whole year can list more children */
  });
  $('rptFrom').addEventListener('change', function () { rpt.from = this.value; rptShow(); });
  $('rptTo').addEventListener('change', function () { rpt.to = this.value; rptShow(); });
  $('rptSectionSel').addEventListener('change', rptShow);
  $('rptClassSel').addEventListener('change', function () { rptFillChildren(); if (rpt.view === 'class') rptShow(); else $('rptOut').innerHTML = ''; });
  $('rptChildSel').addEventListener('change', rptShow);
  $('rptScopeSel').addEventListener('change', function () { rpt.scope = this.value; rptShow(); });
  $('rptBySel').addEventListener('change', function () { rpt.by = this.value; rptShow(); });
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
  rptAsk('rptOptions', { term: rpt.term, session: rpt.session, period: rpt.period }, function (r) {
    rpt.options = r; rpt.term = r.term; rpt.session = r.session;
    const t = $('rptTerm'); t.innerHTML = '';
    r.terms.forEach(function (x) { t.appendChild(rptOption(x.session + '|' + x.term, x.term + ' ' + x.session)); });
    t.value = r.session + '|' + r.term;
    const c = $('rptClassSel'), keep = c.value; c.innerHTML = '';
    if (r.classes.length > 1) c.appendChild(rptOption('', 'Choose a class...'));
    r.classes.forEach(function (x) { c.appendChild(rptOption(x, x)); });
    if (r.classes.indexOf(keep) !== -1) c.value = keep;
    const sec = $('rptSectionSel'), keepSec = sec.value; sec.innerHTML = '';
    (r.sections || []).forEach(function (x) { sec.appendChild(rptOption(x, x)); });
    if ((r.sections || []).indexOf(keepSec) !== -1) sec.value = keepSec;
    $('rptSectionBtn').classList.toggle('hidden', !(r.sections || []).length);
    $('rptSchoolBtn').classList.toggle('hidden', !r.wholeSchool);
    const scope = $('rptScopeSel'); scope.innerHTML = '';
    if (r.wholeSchool) scope.appendChild(rptOption('', 'Whole school'));
    (r.sections || []).forEach(function (x) { scope.appendChild(rptOption(x, x + ' section')); });
    scope.value = rpt.scope;
    if (scope.selectedIndex < 0) scope.selectedIndex = 0;
    rpt.scope = scope.value;
    $('rptTrendsBtn').classList.toggle('hidden', !r.wholeSchool && !(r.sections || []).length);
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
  $('rptClassArea').classList.toggle('hidden', rpt.view !== 'class' && rpt.view !== 'child');
  $('rptSectionArea').classList.toggle('hidden', rpt.view !== 'section');
  $('rptChildArea').classList.toggle('hidden', rpt.view !== 'child');
  const trends = rpt.view === 'trends';
  $('rptPeriodArea').classList.toggle('hidden', trends);
  $('rptScopeArea').classList.toggle('hidden', !trends);
  $('rptByArea').classList.toggle('hidden', !trends);
  $('rptFromArea').classList.toggle('hidden', trends || rpt.period !== 'dates');
  $('rptToArea').classList.toggle('hidden', trends || rpt.period !== 'dates');
  rpt.seq++;
  $('rptError').textContent = '';
  $('rptOut').innerHTML = '';
  if (trends) {
    rptAsk('rptTrends', { term: rpt.term, session: rpt.session, section: rpt.scope, by: rpt.by }, rptRenderTrends);
    return;
  }
  const ask = {
    term: rpt.term, session: rpt.session, period: rpt.period,
    from: rpt.period === 'week' ? rpt.week : rpt.period === 'dates' ? rpt.from : '',
    to: rpt.period === 'dates' ? rpt.to : ''
  };
  if (rpt.view === 'child') {
    ask.studentId = $('rptChildSel').value;
    if (!ask.studentId) { $('rptOut').innerHTML = '<p class="subtitle">Choose a child.</p>'; return; }
    rptAsk('rptChild', ask, rptRenderChild);
    return;
  }
  ask.scope = rpt.view;
  if (rpt.view === 'class') {
    ask.className = $('rptClassSel').value;
    if (!ask.className) { $('rptOut').innerHTML = '<p class="subtitle">Choose a class.</p>'; return; }
  }
  if (rpt.view === 'section') ask.section = $('rptSectionSel').value;
  rptAsk('rptClass', ask, rptRenderGroup);
}

/* Previous and next week buttons, when one week is showing. */
function rptWeekNav(period, previous, next) {
  if (period.kind !== 'week') return '';
  return '<div class="rptViews"><button type="button" class="smallBtn" data-week="' + rptE(previous) + '">Previous week</button>' +
    (next ? '<button type="button" class="smallBtn" data-week="' + rptE(next) + '">Next week</button>' : '') + '</div>';
}
function rptWireWeekNav() {
  $('rptOut').querySelectorAll('[data-week]').forEach(function (b) {
    b.addEventListener('click', function () { rpt.week = b.getAttribute('data-week'); rptShow(); });
  });
}
function rptShiftWeek(day, n) {
  const p = day.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10);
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
  if (r.period.kind === 'week') rpt.week = r.period.from;
  let html = '<h2>' + rptE(r.child.name) + '</h2><p class="subtitle">' + rptE(r.child.className + ' · ' + r.period.label) + '</p>' +
    (r.period.kind === 'week' ? rptWeekNav(r.period, rptShiftWeek(r.period.from, -7), rptShiftWeek(r.period.from, 7)) : '') +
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
  }), 'No entries in this period.');

  if (r.incidents !== null) {
    html += '<h3>Incidents</h3>' + rptTable(['Date', 'Type', 'What happened', 'Action', 'By'], r.incidents.map(function (i) {
      return [rptE(i.date), rptE(i.type) + (i.other ? '<br><span class="subtitle">with ' + rptE(i.other) + '</span>' : ''),
        rptE(i.description), rptE(i.actionTaken), rptE(i.reportedBy)];
    }), 'No incidents in this period.');
  }

  const inc = r.incidents !== null;
  html += '<h3>Term by term</h3>' + rptTable(['Term', 'Achievement', 'Behaviour', 'Net', 'Level 2+', 'Attendance'].concat(inc ? ['Incidents'] : []),
    r.byTerm.map(function (t) {
      return [rptE(t.term + ' ' + t.session), rptE(fmtPts(t.achievement)), rptE(fmtPts(t.behavioural)), rptE(t.net), rptE(t.level2up), rptE(rptPct(t.attendancePct))]
        .concat(inc ? [rptE(t.incidents)] : []);
    }), 'Nothing recorded yet.');
  $('rptOut').innerHTML = html;
  $('rptPrint').addEventListener('click', rptPrintChild);
  rptWireWeekNav();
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
    '<p><strong>' + rptE(r.child.name) + '</strong><br>' + rptE(r.child.className + ' · ' + r.period.label) + '</p>' +
    rptTable(['Achievement points', 'Behaviour points', 'Net points'].concat(s.tier ? ['Tier'] : [], ['Attendance']),
      [[rptE(fmtPts(s.achievement)), rptE(fmtPts(s.behavioural)), rptE(s.net)].concat(s.tier ? [rptE(s.tier)] : [],
        [rptE(rptPct(s.attendancePct) + ' (' + s.absent + ' absent of ' + (s.present + s.absent) + ')')])], '') +
    '<h3>Entries</h3>' + rptTable(['Date', 'What', 'Points'], r.entries.map(function (e) {
      return [rptE(e.date), rptE(e.category), rptE(fmtPts(Number(e.points || 0)))];
    }), 'No entries in this period.') +
    (r.incidents !== null && r.incidents.length
      ? '<h3>Incidents</h3>' + rptTable(['Date', 'Type'], r.incidents.map(function (i) { return [rptE(i.date), rptE(i.type)]; }), '')
      : '') +
    '<p class="rptSign">Class teacher: ______________________ &nbsp; Parent/Guardian: ______________________</p>';
  document.body.classList.add('rptPrinting');
  const done = function () { document.body.classList.remove('rptPrinting'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}

/* ---------- class, section and whole school ---------- */

function rptName(x) {
  return '<button type="button" class="smallBtn linkName" data-id="' + rptE(x.id) + '">' + rptE(x.name) + '</button>';
}

function rptTopList(list, withClass) {
  return '<div class="rptTop"><h4>' + rptE(list.title) + '</h4>' +
    rptTable(['#', 'Child'].concat(withClass ? ['Class'] : [], ['Net']), list.rows.map(function (x) {
      return [rptE(x.rank), rptName(x)].concat(withClass ? [rptE(x.className)] : [], [rptE(x.net)]);
    }), 'Nobody has net points in this period.') + '</div>';
}

function rptRenderGroup(r) {
  if (r.period.kind === 'week') rpt.week = r.period.from;
  const inc = r.showIncidents, t = r.totals, p = r.previousTotals;
  const before = function (key, show) { return p ? 'week before: ' + (show ? show(p[key]) : p[key]) : ''; };
  const isClass = r.scope === 'class';

  const head = isClass
    ? ['Child', 'Achievement', 'Behaviour', 'Net', 'Tier', 'L2', 'L3', 'L4-5', 'Attendance', 'Absent'].concat(inc ? ['Incidents'] : [], ['Flag'])
    : ['Class', 'Children', 'Entries', 'Achievement', 'Behaviour entries', 'Level 3+'].concat(inc ? ['Incidents'] : [], ['Attendance', 'Register days']);
  const values = isClass
    ? function (x) { return [x.name, x.achievement, x.behavioural, x.net, x.tier, x.l2, x.l3, x.l45, rptPct(x.attendancePct), x.absent].concat(inc ? [x.incidents] : [], [x.flag]); }
    : function (x) { return [x.className, x.children, x.entries, x.achievement, x.behaviour, x.serious].concat(inc ? [x.incidents] : [], [rptPct(x.attendancePct), x.registerDays]); };
  const rows = isClass ? r.rows : r.classes;

  let html = '<h2>' + rptE(r.title) + '</h2><p class="subtitle">' + rptE(r.period.label + ' · ' + t.children + ' children. Tap a name to open it.') + '</p>' +
    rptWeekNav(r.period, r.previousFrom, r.nextFrom) +
    rptCards([['Achievement', fmtPts(t.achievement), before('achievement', fmtPts)], ['Behaviour entries', t.behaviour, before('behaviour')],
      ['Level 3+', t.serious, before('serious')]].concat(inc ? [['Incidents', t.incidents, before('incidents')]] : [],
      [['Attendance', rptPct(t.attendancePct), before('attendancePct', rptPct)]])) +
    '<h3>Top pupils</h3><p class="subtitle">Ranked by net points (achievement less behaviour). Children level on points share a place. For staff only.</p>' +
    '<div class="rptTops">' + r.tops.map(function (l) { return rptTopList(l, !isClass); }).join('') + '</div>' +
    (r.classTops.length ? '<details class="rptMore"><summary>Top 5 in each class</summary><div class="rptTops">' +
      r.classTops.map(function (l) { return rptTopList(l, false); }).join('') + '</div></details>' : '') +
    '<h3>Needs attention</h3>' + rptTable(['Child'].concat(isClass ? [] : ['Class'], ['Why']), r.attention.map(function (a) {
      return [rptName(a)].concat(isClass ? [] : [rptE(a.className)], [a.reasons.map(rptE).join('<br>')]);
    }), 'Nothing to follow up in this period.');

  if (!isClass) {
    const none = function (key) { return r.classes.filter(function (c) { return !c[key]; }).map(function (c) { return c.className; }); };
    const quiet = none('entries'), unmarked = none('registerDays');
    if (quiet.length) html += '<p class="rptFlag">No entries logged: ' + rptE(quiet.join(', ')) + '</p>';
    if (unmarked.length) html += '<p class="rptFlag">No register taken: ' + rptE(unmarked.join(', ')) + '</p>';
  }

  html += '<h3>' + (isClass ? 'Every child' : 'Classes') + '</h3><button type="button" class="smallBtn" id="rptCsv">Download CSV</button>' +
    rptTable(head, rows.map(function (x) {
      const cells = values(x).map(rptE);
      cells[0] = isClass ? rptName(x) : '<button type="button" class="smallBtn linkClass" data-class="' + rptE(x.className) + '">' + cells[0] + '</button>';
      return cells;
    }), 'Nothing recorded for that period.');
  $('rptOut').innerHTML = html;

  $('rptCsv').addEventListener('click', function () { rptCsv(r.title + ' ' + r.period.label, head, rows.map(values)); });
  $('rptOut').querySelectorAll('.linkName').forEach(function (b) {
    b.addEventListener('click', function () {
      const id = b.getAttribute('data-id');
      const found = rpt.options.children.filter(function (c) { return c.id === id; })[0];
      rpt.view = 'child';
      if (found) $('rptClassSel').value = found.className;
      rptFillChildren();
      $('rptChildSel').value = id;
      rptShow();
    });
  });
  $('rptOut').querySelectorAll('.linkClass').forEach(function (b) {
    b.addEventListener('click', function () { rpt.view = 'class'; $('rptClassSel').value = b.getAttribute('data-class'); rptShow(); });
  });
  rptWireWeekNav();
}

/* ---------- trends ---------- */

/* A number with a bar showing its size against the largest in the column. */
function rptBar(value, max, suffix) {
  if (value === null || value === undefined) return '—';
  const width = max > 0 ? Math.round(Math.max(0, value) * 100 / max) : 0;
  return rptE(value) + rptE(suffix || '') + '<span class="rptBar" aria-hidden="true"><i style="width:' + width + '%"></i></span>';
}

function rptTrendTable(first, rows, r) {
  const cols = [['Achievement', 'achievement'], ['Pupils praised', 'praised'], ['Behaviour entries', 'behaviour'], ['Level 3+', 'serious']]
    .concat(r.showIncidents ? [['Incidents', 'incidents']] : [], [['Attendance', 'attendancePct', '%']],
      r.showEscalations ? [['Escalations opened', 'escalations']] : []);
  const max = {};
  cols.forEach(function (c) {
    max[c[1]] = c[2] === '%' ? 100 : Math.max.apply(null, [0].concat(rows.map(function (x) { return x[c[1]] || 0; })));
  });
  const head = [first].concat(cols.map(function (c) { return c[0]; }));
  return {
    head: head,
    values: rows.map(function (x) { return [x.label].concat(cols.map(function (c) { return x[c[1]]; })); }),
    html: rptTable(head, rows.map(function (x) {
      return [rptE(x.label)].concat(cols.map(function (c) { return rptBar(x[c[1]], max[c[1]], c[2]); }));
    }), 'Nothing recorded in this period.')
  };
}

function rptRenderTrends(r) {
  const over = rptTrendTable(r.by === 'week' ? 'Week' : 'Term', r.rows, r);
  const sub = r.by === 'week' ? r.term + ' ' + r.session + ', week by week' : 'Term by term';
  let html = '<h2>' + rptE(r.title) + '</h2><p class="subtitle">' + rptE(sub) + '</p>' +
    '<button type="button" class="smallBtn" id="rptCsv">Download CSV</button>' + over.html;
  if (r.sections.length) {
    html += '<h3>Sections compared, ' + rptE(r.term + ' ' + r.session) + '</h3>' + rptTrendTable('Section', r.sections, r).html;
  }
  $('rptOut').innerHTML = html;
  $('rptCsv').addEventListener('click', function () { rptCsv(r.title + ' trends ' + sub, over.head, over.values); });
}
