/* smartPOA extras: built-in help, Start here checklist, plan and export, owner help inbox and account recovery,
   FAA source acceptance, DMS closeout card and calendar files. */
(function () {
  'use strict';
  const A = window.SPOA; const C = window.SPOA_CONFIG;
  const { esc, qs, qsa, fmtDate, fmtDT, q, rpc, act, toast, modal, confirmBox, org, can, isOwner, shell, head } = A;
  const sb = () => A.sb; const S = A.S;
  const daysSince = (d) => Math.floor((Date.now() - new Date(d + 'T12:00:00').getTime()) / 864e5);

  // ---------- built-in help (SP-17) ----------
  const P = (...x) => x.map((t) => `<p class="sm">${t}</p>`).join('');
  const HELP = {
    home: P('The dashboard shows upcoming finalized plans, drafts in progress and recent applicants for the selected organization.', 'Pass rate is passes divided by passes plus disapprovals. Discontinued and cancelled tests are left out, and the same rule is used on every report.'),
    poas: P('A plan of action is built from the governing ACS or PTS. Start one from an applicant or with New plan of action, pick the test, then choose tasks, elements and scenarios.', 'Finalizing a plan locks it. Changes after that are made as a new revision so the printed plan always matches the record.', 'Only the examiner of record can sign the debrief for a plan.'),
    schedule: P('Scheduled and completed checkrides. Select a row to edit it or to build a plan of action from it.', 'Calendar file downloads the checkrides currently shown as an .ics file you can open in Apple, Google or Outlook calendars. Each event is four hours long; adjust it in your calendar.'),
    'past-checkrides': P('Every recorded checkride with its result, times and remarks. Use the filters to narrow the list and export it as a spreadsheet.'),
    applicants: P('Applicant records hold identity, eligibility evidence and uploaded documents. Office staff can manage applicants and scheduling but cannot open plans, debriefs or Notices of Disapproval.', 'An applicant cannot be deleted while a finalized plan or signed debrief refers to them.'),
    aircraft: P('Aircraft used on checkrides. Landing gear (wheels, skids, floats) controls gear-specific tasks, such as the rotorcraft wheel-gear task, which is added when the aircraft has wheels.'),
    questions: P('Questions your organization reuses on plans. Questions marked "AI draft, needs examiner review" were written by AI and have not been approved. Approve a question only after checking it against the regulation or FAA handbook it cites.'),
    reports: P('Results from signed debriefs. Pass rate excludes discontinued tests. First-time pass counts only first attempts.', 'Element coverage shows which knowledge and risk elements your plans select most and least often.'),
    'data-review': P('Records that need attention, such as missing fields or possible duplicates. Resolve or dismiss each item; nothing changes until you choose.'),
    standards: P('The FAA documents smartPOA plans against. Each ACS and PTS is fingerprinted. A weekly check compares the FAA file to the loaded edition and flags any change for owner review.', 'smartPOA is evidence, not certification. The FAA document governs.'),
    members: P('Invite people by email and give them one or more roles. Accounts are created only from invitations.', 'Office staff can schedule and manage applicants. Examiners build plans and sign their own debriefs. Auditors can read records and the audit trail. Administrators manage members and settings.'),
    'org-settings': P('Defaults for scenario profiles, AI writing style and pre-test briefing checklists. Checklists labelled AI draft need an examiner to check every line before they are relied on.'),
    'org-plan': P('Your plan, seat limit and AI drafting usage, plus a full export of your records. If an account ever becomes read-only, viewing, printing and export keep working.'),
    audit: P('Every change to records is written to a hash-chained log. Each entry lists which fields changed. Use Verify on the Platform page to confirm no entry was altered or removed.'),
    settings: P('Your name, password and authenticator. Your sign-in email can be changed only by the platform owner.'),
    debrief: P('Tap S, U or NT for each task. For U, tap the elements that were not met; they carry to the Notice of Disapproval.', 'Grades are saved on this device first and uploaded when there is a connection. High contrast helps in bright sunlight. Sign and lock when the test is complete; only the examiner of record can sign.'),
  };
  A.HELP = HELP;

  const GUIDES = [
    ['Build your first plan of action', ['Add the applicant and aircraft.', 'Open New plan of action, choose the certificate, rating and test.', 'Review the required tasks, then add elements and scenarios.', 'Check the compliance panel for gaps, then finalize.', 'Print the plan or share it with the applicant.']],
    ['Run a retest', ['Start a new plan and choose Retest.', 'Select the prior debrief for this applicant and certificate.', 'Tasks graded S last time are credited and not required again. Tasks graded U or not tested are required. You may still add a credited task back.', 'If you leave out a required task, give the reason on the Review step. A task graded U last time has to be tested again.', 'smartPOA warns when the retest is more than 60 days after the original test.']],
    ['Grade a checkride on a tablet', ['Open the finalized plan and choose Start debrief.', 'Use the timers for ground and flight time; the screen stays awake while a timer runs.', 'Grade each task; the page updates only that task so you keep your place.', 'Choose the outcome, add remarks and sign.']],
    ['Close out in DMS', ['After signing, the debrief shows a DMS closeout card with the fields DMS asks for.', 'Copy the fields into DMS.', 'Mark it reported. Signed results not marked within 7 days show a reminder on the dashboard.']],
    ['Get back into your account', ['On the sign-in screen choose Forgot password or Lost authenticator.', 'Flite Line confirms who you are, then sends a single-use reset link or clears your authenticator so you can set up a new one.']],
    ['Export all records', ['Administrators open Plan and export.', 'Choose Export everything. The download is a .zip with every table as JSON and all uploaded files.']],
  ];
  async function viewHelp() {
    const c = shell('help');
    const rows = Object.entries(HELP).map(([k, v]) => `<details class="help-how" data-s="${esc(k)}"><summary>${esc(k.replace(/-/g, ' ').replace(/^\w/, (m) => m.toUpperCase()))}</summary>${v}</details>`).join('');
    c.innerHTML = head('How-to guides', 'Short guides for common tasks. Each page also has a "How this page works" section under its title.') +
      `<div class="card"><input id="hs" placeholder="Search the guides" style="margin:0"></div>
      <div class="grid2"><div class="card"><h2>Step by step</h2>${GUIDES.map(([t, st]) => `<details class="help-how" data-s="${esc(t)}"><summary>${esc(t)}</summary><ol class="sm">${st.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></details>`).join('')}</div>
      <div class="card"><h2>Pages</h2>${rows}</div></div>
      <div class="card"><h2>Still stuck</h2><p class="sm">Use the Feedback button at the top of any page. It goes straight to Flite Line with the page you were on.</p></div>`;
    qs('#hs', c).oninput = (e) => { const s = e.target.value.toLowerCase(); qsa('details[data-s]', c).forEach((d) => { const hit = !s || d.textContent.toLowerCase().includes(s); d.style.display = hit ? '' : 'none'; if (s && hit) d.open = true; }); };
  }

  // ---------- dashboard: Start here and DMS reminder ----------
  A.homeExtras = async (c, data) => {
    const o = org(); if (!o) return;
    let at = qs('.page-head', c); if (!at) return; if (at.nextElementSibling && at.nextElementSibling.matches('details.help-how')) at = at.nextElementSibling;
    const box = document.createElement('div'); at.after(box);
    const late = (data.dbs || []).filter((d) => d.status === 'signed' && !d.dms_reported_at && d.examiner_id === S.ctx.user_id && d.outcome && d.test_date && daysSince(d.test_date) > 7);
    let html = late.length ? `<div class="banner warn">${late.length} signed result${late.length > 1 ? 's are' : ' is'} not marked as reported in DMS and ${late.length > 1 ? 'are' : 'is'} more than 7 days past the test date. ${late.slice(0, 5).map((d) => `<a href="#/debrief/${d.poa_id}">${fmtDate(d.test_date)}</a>`).join(' · ')}</div>` : '';
    const key = 'spoa_start_' + o.id;
    if (localStorage.getItem(key) !== 'hidden') {
      let n = { ac: 0, ap: (data.apps || []).length, mem: 0, plan: (data.poas || []).length, db: (data.dbs || []).filter((d) => d.status === 'signed').length };
      try { n.ac = ((await q(sb().from('aircraft').select('id').eq('org_id', o.id).limit(1))) || []).length; } catch (_) {}
      let ei = false; try { const ms = (await rpc('org_members_list', { p_org: o.id })) || []; n.mem = ms.length; const me = ms.find((m) => m.user_id === S.ctx.user_id); ei = !!(me && me.examiner_info && (me.examiner_info.num || me.examiner_info.fsdo || me.examiner_info.auth)); } catch (_) {}
      const items = [];
      if (can('org_admin')) items.push([n.mem > 1, 'Invite your team', '#/members']);
      if (can('examiner')) items.push([ei, 'Add your examiner information', '#/settings']);
      if (can('org_admin', 'examiner', 'office')) items.push([n.ap > 0, 'Add an applicant', '#/applicants']);
      if (can('org_admin', 'examiner', 'office')) items.push([n.ac > 0, 'Add an aircraft and its landing gear', '#/aircraft']);
      if (can('org_admin', 'examiner')) items.push([n.plan > 0, 'Build a plan of action', '#/poa/new']);
      if (can('org_admin', 'examiner')) items.push([n.db > 0, 'Grade and sign a debrief', '#/poas']);
      if (can('auditor')) items.push([false, 'Review the audit trail', '#/audit']);
      if (items.length && !items.every((x) => x[0])) html += `<div class="card"><div class="card-head"><h2>Start here</h2><button class="btn ghost sm" id="hideStart" type="button">Hide</button></div><ol class="start-list sm">${items.map(([ok, t, h]) => `<li class="${ok ? 'done' : ''}"><a href="${h}">${esc(t)}</a>${ok ? ' <span class="pill ok">Done</span>' : ''}</li>`).join('')}</ol><p class="xs muted"><a href="#/help">How-to guides</a></p></div>`;
    }
    box.innerHTML = html;
    const hb = qs('#hideStart', box); if (hb) hb.onclick = () => { localStorage.setItem(key, 'hidden'); box.querySelector('.card').remove(); };
  };

  // ---------- DMS closeout card (SP-29) ----------
  const OUT = { pass: 'Pass (temporary certificate issued)', fail: 'Disapproval (Notice of Disapproval issued)', discontinued: 'Discontinuance (Letter of Discontinuance issued)' };
  A.dmsCard = async (el, x) => {
    if (!el) return; const { d, p, app, doc } = x;
    if (x.ac === undefined) { x.ac = null; try { if (p.aircraft_id) x.ac = (await q(sb().from('aircraft').select('tail,make_model').eq('id', p.aircraft_id).limit(1)))[0] || null; } catch (_) {} }
    const due = d.test_date ? new Date(new Date(d.test_date + 'T12:00:00').getTime() + 7 * 864e5).toISOString().slice(0, 10) : null;
    const tp = p.test_profile || {};
    const f = [['Applicant', app ? app.first_name + ' ' + app.last_name : ''], ['FTN', app && app.ftn], ['Test date', d.test_date], ['Practical test', p.title], ['Standard', doc ? doc.num + ' (' + doc.edition_date + ')' : ''],
      ['Aircraft', x.ac ? x.ac.make_model + ' ' + x.ac.tail : (tp.aircraft || tp.make_model || '')], ['Result', OUT[d.outcome] || d.outcome], ['Ground time (HH:MM)', mm(d.oral_minutes)], ['Flight time (HH:MM)', mm(d.flight_minutes != null ? d.flight_minutes : d.flight_hours != null ? Math.round(d.flight_hours * 60) : null)],
      ['Areas/tasks not met', (d.unsat_codes || []).join(', ')]].filter((r) => r[1]);
    const done = !!d.dms_reported_at;
    const mine = d.examiner_id === S.ctx.user_id || can('org_admin');
    el.innerHTML = `<div class="card"><div class="card-head"><h2>DMS closeout</h2>${done ? `<span class="pill ok">Reported ${fmtDate(d.dms_reported_at)}</span>` : due ? `<span class="pill ${due < A.today() ? 'bad' : 'warn'}">Report by ${fmtDate(due)}</span>` : ''}</div>
      <p class="xs muted" style="margin-top:0">The fields DMS asks for after a practical test, taken from this record. Copy them into DMS, then mark it reported. smartPOA does not send anything to the FAA.</p>
      <table class="t">${f.map(([k, v]) => `<tr><td class="xs muted" style="width:38%">${esc(k)}</td><td class="sm">${esc(v)}</td></tr>`).join('')}</table>
      <div class="btn-row" style="margin-top:.6rem"><button class="btn ghost sm" id="dmsCopy" type="button">Copy fields</button>${mine ? `<button class="btn ${done ? 'ghost' : ''} sm" id="dmsMark" type="button">${done ? 'Mark not reported' : 'Mark reported in DMS'}</button>` : ''}</div></div>`;
    qs('#dmsCopy', el).onclick = () => navigator.clipboard.writeText(f.map(([k, v]) => k + ': ' + v).join('\n')).then(() => toast('Copied'));
    const mb = qs('#dmsMark', el); if (mb) mb.onclick = async () => { try { const v = await act(mb, () => rpc('mark_dms_reported', { p_id: d.id, p_done: !done }), done ? 'Marked not reported' : 'Marked reported'); d.dms_reported_at = v; A.dmsCard(el, x); } catch (_) {} };
  };
  function mm(n) { if (n == null || n === '') return ''; n = Math.round(Number(n)); return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); }

  // ---------- calendar file ----------
  A.downloadIcs = (fname, events) => {
    const z = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const t = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const fold = (l) => { const out = []; while (l.length > 74) { out.push(l.slice(0, 74)); l = ' ' + l.slice(74); } out.push(l); return out.join('\r\n'); };
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Flite Line Technologies//smartPOA//EN', 'CALSCALE:GREGORIAN'];
    events.forEach((e) => { const s = new Date(e.start); lines.push('BEGIN:VEVENT', 'UID:' + e.uid + '@smartpoa.flitelinetech.com', 'DTSTAMP:' + z(Date.now()), 'DTSTART:' + z(s), 'DTEND:' + z(s.getTime() + (e.hours || 4) * 36e5), 'SUMMARY:' + t(e.title), 'LOCATION:' + t(e.location), 'DESCRIPTION:' + t(e.desc), 'END:VEVENT'); });
    lines.push('END:VCALENDAR');
    save(new Blob([lines.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar' }), fname);
  };
  function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }

  // ---------- plan and export (SP-18, SP-19, SP-23) ----------
  async function viewPlan() {
    const c = shell('org-plan'); if (!org()) return A.noOrg(c);
    if (!can('org_admin')) { c.innerHTML = '<div class="banner warn">Administrators only.</div>'; return; }
    const o = org();
    const mem = await rpc('org_members_list', { p_org: o.id }).catch(() => []);
    const cnt = async (from) => { try { const r = await sb().from('ai_usage').select('id', { count: 'exact', head: true }).eq('org_id', o.id).gte('at', from); return r.count; } catch (_) { return null; } };
    const nd = await cnt(new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString());
    const nm = await cnt(new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString());
    const active = (mem || []).filter((m) => m.status === 'active').length;
    const PS = { comped: 'Free during private beta', trial: 'Trial', active: 'Active', past_due: 'Payment past due', read_only: 'Read-only', canceled: 'Canceled' };
    const ro = o.status === 'read_only' || ['read_only', 'canceled'].includes(o.plan_status);
    c.innerHTML = head('Plan and export', 'Your plan, limits and a full copy of your records. This page is read-only; contact Flite Line to change your plan.') +
      `<div class="grid2"><div class="card"><h2>Plan</h2><table class="t">
        <tr><td class="sm muted">Plan</td><td class="sm strong">${esc(o.plan === 'beta' ? 'Private beta' : o.plan || 'Private beta')}</td></tr>
        <tr><td class="sm muted">Status</td><td class="sm">${esc(PS[o.plan_status] || o.plan_status || 'Free during private beta')}</td></tr>
        ${o.trial_ends_at ? `<tr><td class="sm muted">Trial ends</td><td class="sm">${fmtDate(o.trial_ends_at)}</td></tr>` : ''}
        <tr><td class="sm muted">Members</td><td class="sm">${active}${o.seat_limit ? ' of ' + o.seat_limit + ' seats' : ' (no seat limit during beta)'}</td></tr>
        <tr><td class="sm muted">AI drafting today</td><td class="sm">${nd == null ? '—' : nd} of ${esc(o.ai_daily_cap || 200)} (resets at midnight UTC)</td></tr>
        <tr><td class="sm muted">AI drafting this month</td><td class="sm">${nm == null ? '—' : nm} of ${esc(o.ai_monthly_cap || 2000)}</td></tr></table>
        <p class="xs muted">${ro ? 'This organization is read-only. Viewing, printing and export keep working; new plans, AI drafting and new members are paused.' : 'If an account ever lapses it becomes read-only: viewing, printing and export keep working, and no records are removed.'}</p></div>
      <div class="card"><h2>Export everything</h2><p class="sm">One .zip with every plan, plan revision, debrief, applicant, aircraft, checkride, question, document record and audit entry as JSON, plus all uploaded files. Large organizations may take a few minutes.</p>
        <button class="btn" id="exp" type="button">Export everything</button><div id="expS" class="xs muted" style="margin-top:.5rem" role="status"></div></div></div>`;
    qs('#exp', c).onclick = (e) => exportAll(e.target, qs('#expS', c));
  }
  async function exportAll(btn, st) {
    const o = org(); const files = []; const enc = new TextEncoder(); const say = (t) => { st.textContent = t; };
    A.busy(btn, true, 'Exporting…');
    try {
      const T = ['applicants', 'aircraft', 'checkrides', 'poas', 'poa_versions', 'debriefs', 'documents', 'questions', 'data_flags', 'audit_log'];
      for (const t of T) {
        say('Reading ' + t.replace(/_/g, ' ') + '…');
        let rows = [];
        try { rows = await A.fetchAll(() => sb().from(t).select('*').eq('org_id', o.id).order(t === 'audit_log' ? 'id' : 'created_at', { ascending: true })); }
        catch (_) { try { rows = await A.fetchAll(() => sb().from(t).select('*').eq('org_id', o.id)); } catch (e2) { rows = { error: A.friendly(e2) }; } }
        files.push({ name: 'data/' + t + '.json', data: enc.encode(JSON.stringify(rows, null, 1)) });
        if (t === 'documents' && Array.isArray(rows)) {
          let i = 0;
          for (const d of rows) {
            i++; if (!d.storage_path) continue; say('Downloading file ' + i + ' of ' + rows.length + '…');
            try { const { data, error } = await sb().storage.from('records').download(d.storage_path); if (error) throw error; files.push({ name: 'files/' + d.id.slice(0, 8) + '-' + (d.filename || 'file').replace(/[^\w.\- ]+/g, '_'), data: new Uint8Array(await data.arrayBuffer()) }); }
            catch (_) { files.push({ name: 'files/' + d.id.slice(0, 8) + '-MISSING.txt', data: enc.encode('Could not download ' + d.storage_path) }); }
          }
        }
      }
      try { files.push({ name: 'data/members.json', data: enc.encode(JSON.stringify(await rpc('org_members_list', { p_org: o.id }), null, 1)) }); } catch (_) {}
      files.push({ name: 'data/organization.json', data: enc.encode(JSON.stringify(o, null, 1)) });
      files.push({ name: 'README.txt', data: enc.encode(`smartPOA export for ${o.name}\nCreated ${new Date().toISOString()} by ${(S.ctx.profile || {}).email || ''}\n\nEach file in data/ is one table as JSON. files/ holds uploaded documents; the first 8 characters of each name match the id in data/documents.json.\nSigned debriefs carry their SHA-256 fingerprint (signed_hash). Audit entries carry the hash chain (prev_hash, hash).\n`) });
      say('Building the .zip…');
      save(zip(files), 'smartpoa-export-' + o.name.replace(/[^\w]+/g, '-').toLowerCase() + '-' + A.today() + '.zip');
      say('Export downloaded: ' + files.length + ' files.');
    } catch (e) { toast(A.friendly(e), true); say(''); } finally { A.busy(btn, false); }
  }
  // Store-only zip writer (no compression), enough for JSON and already-compressed PDFs and images.
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {
    const enc = new TextEncoder(); const parts = []; const cen = []; let off = 0; const seen = {};
    const now = new Date(); const dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF; const dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
    files.forEach((f) => {
      let nm = f.name; if (seen[nm]) nm = nm.replace(/(\.[^.]*)?$/, '-' + (seen[nm]++) + '$1'); else seen[nm] = 1;
      const n = enc.encode(nm); const crc = crc32(f.data); const sz = f.data.length;
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, sz, true); h.setUint32(22, sz, true); h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), n, f.data);
      const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, dt, true); ch.setUint16(14, dd, true); ch.setUint32(16, crc, true); ch.setUint32(20, sz, true); ch.setUint32(24, sz, true); ch.setUint16(28, n.length, true); ch.setUint32(42, off, true);
      cen.push(new Uint8Array(ch.buffer), n); off += 30 + n.length + sz;
    });
    const cs = cen.reduce((a, b) => a + b.length, 0);
    const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: 'application/zip' });
  }
  A.zip = zip;

  // ---------- owner: help inbox and account recovery (SP-8, SP-13) ----------
  async function viewHelpInbox() {
    const c = shell('help-inbox');
    if (!isOwner()) { c.innerHTML = '<div class="banner warn">Platform owner only.</div>'; return; }
    const rows = await q(sb().from('help_requests').select('*').order('created_at', { ascending: false }).limit(300));
    const K = { access: 'Invitation request', demo: 'Demo request', password: 'Forgot password', two_factor: 'Lost authenticator', other: 'Other' };
    const open = rows.filter((r) => r.status === 'open');
    c.innerHTML = head('Help requests', 'Invitation and demo requests from the public page, and sign-in help from the login screen. Confirm who the person is before resetting anything.', `<span class="pill ${open.length ? 'warn' : 'ok'}">${open.length} open</span>`) +
      `<div class="card"><h2>Account recovery</h2><p class="xs muted" style="margin-top:0">Reset link creates a single-use password reset link that expires in one hour; send it to the member yourself. Reset authenticator removes the member's authenticator so they set up a new one at the next sign-in. Both are written to the audit trail.</p>
        <form id="rf" class="btn-row" style="align-items:flex-end"><label style="flex:1;margin:0">Member email<input name="e" type="email" required></label><button class="btn ghost" type="button" id="rl">Reset link</button><button class="btn ghost" type="button" id="rm">Reset authenticator</button></form><div id="ro" style="margin-top:.5rem"></div></div>
      <div class="card flush"><div class="table-wrap"><table class="t"><thead><tr><th>Received</th><th>Request</th><th>From</th><th>Details</th><th></th></tr></thead><tbody>
      ${rows.map((r) => `<tr class="${r.status === 'done' ? 'muted' : ''}"><td class="xs">${fmtDT(r.created_at)}</td><td class="sm">${esc(K[r.kind] || r.kind)}</td><td class="sm"><span class="strong">${esc(r.name || '')}</span><div class="xs"><a href="mailto:${esc(r.email)}">${esc(r.email)}</a></div><div class="xs muted">${esc([r.role, r.organization].filter(Boolean).join(' · '))}</div></td><td class="sm">${esc(r.message || '')}</td>
        <td><div class="btn-row">${['password', 'two_factor'].includes(r.kind) ? `<button class="btn ghost sm" data-fill="${esc(r.email)}">Use email</button>` : ''}<button class="btn ${r.status === 'open' ? '' : 'ghost'} sm" data-done="${r.id}" data-st="${r.status}">${r.status === 'open' ? 'Mark done' : 'Reopen'}</button></div></td></tr>`).join('') || '<tr><td colspan="5"><div class="empty sm">No requests yet.</div></td></tr>'}</tbody></table></div></div>`;
    qsa('[data-fill]', c).forEach((b) => b.onclick = () => { qs('#rf', c).e.value = b.dataset.fill; qs('#rf', c).e.focus(); });
    qsa('[data-done]', c).forEach((b) => b.onclick = async () => { try { await act(b, () => q(sb().from('help_requests').update({ status: b.dataset.st === 'open' ? 'done' : 'open', updated_at: new Date().toISOString() }).eq('id', b.dataset.done))); A.route(); } catch (_) {} });
    const call = async (btn, action) => {
      const f = qs('#rf', c); if (!f.reportValidity()) return;
      const email = f.e.value.trim();
      if (!(await confirmBox(action === 'reset_link' ? 'Create a reset link?' : 'Reset the authenticator?', (action === 'reset_link' ? 'A single-use password reset link will be created for ' : 'Every authenticator will be removed from ') + email + '. Only do this after confirming who asked.', 'Continue'))) return;
      try {
        const j = await act(btn, async () => {
          const { data: { session } } = await sb().auth.getSession();
          const r = await fetch(C.url + '/functions/v1/account-recovery', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.key, Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ action, email }) });
          const x = await r.json(); if (!r.ok) throw new Error(x.error || 'Request failed'); return x;
        });
        const out = qs('#ro', c);
        out.innerHTML = j.link ? `<p class="sm">${esc(j.note)}</p><div class="linkbox mono xs">${esc(j.link)}</div><button class="btn ghost sm" id="cpl" type="button">Copy link</button>` : `<div class="banner ok sm">Removed ${j.removed} authenticator(s). ${esc(j.note)}</div>`;
        const cp = qs('#cpl', out); if (cp) cp.onclick = () => navigator.clipboard.writeText(j.link).then(() => toast('Copied'));
      } catch (_) {}
    };
    qs('#rl', c).onclick = (e) => call(e.target, 'reset_link');
    qs('#rm', c).onclick = (e) => call(e.target, 'reset_mfa');
  }

  // ---------- owner: accept a changed FAA file (SP-24) ----------
  A.platformExtras = async (c) => {
    await A.loadDocsDb();
    const ch = (S.docsDb || []).filter((r) => r.status !== 'current');
    const card = document.createElement('div'); card.className = 'card';
    card.innerHTML = `<h2>FAA files waiting for review</h2><p class="xs muted" style="margin-top:0">The weekly check runs Mondays at 11:00 UTC and flags any FAA file whose fingerprint changed. Open the FAA document, confirm what changed and whether the loaded tasks still match, then accept it. Accepting records the new fingerprint; it does not change any task text.</p>
      ${ch.length ? `<table class="t">${ch.map((r) => `<tr><td class="sm strong">${esc(r.doc_number)}<div class="xs muted">${esc(r.title)}</div></td><td><span class="pill warn">${esc(r.status)}</span></td><td><a class="btn ghost sm" href="${esc(r.url || '#')}" target="_blank" rel="noopener">FAA file</a> <button class="btn sm" data-acc="${esc(r.id)}" type="button">Accept new version</button></td></tr>`).join('')}</table>` : '<p class="sm"><span class="pill ok">None</span> Every loaded document matches its last FAA check.</p>'}`;
    const anchor = qs('.grid2', c) || qs('.page-head', c); anchor.after(card);
    qsa('[data-acc]', card).forEach((b) => b.onclick = async () => {
      if (!(await confirmBox('Accept the new FAA file?', 'Confirm you reviewed the change. If tasks or elements changed, the standards data must also be updated before plans use it.', 'Accept'))) return;
      try { await act(b, () => rpc('accept_source_version', { p_doc: b.dataset.acc }), 'Accepted'); S.docsDb = null; A.route(); } catch (_) {}
    });
  };

  A.addRoute(/^\/help$/, viewHelp);
  A.addRoute(/^\/org-plan$/, viewPlan);
  A.addRoute(/^\/help-inbox$/, viewHelpInbox);
})();
