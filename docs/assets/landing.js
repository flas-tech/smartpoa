/* Request-an-invitation form on the smartPOA landing page. Posts to the help-request function (no account needed). */
(function () {
  var f = document.getElementById('reqForm'); if (!f) return;
  var C = { url: 'https://wzxsqgpdrmesqukdlvui.supabase.co' };
  var msg = document.getElementById('reqMsg');
  f.addEventListener('submit', function (e) {
    e.preventDefault(); msg.className = ''; msg.textContent = '';
    if (!f.name.value.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.value.trim())) { msg.className = 'bad'; msg.textContent = 'Enter your name and a valid email.'; return; }
    var b = f.querySelector('button'); b.disabled = true; b.textContent = 'Sending…';
    fetch(C.url + '/functions/v1/help-request', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: f.kind.value, role: f.role.value, name: f.name.value, email: f.email.value, message: f.message.value, website: f.website.value }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Could not send. Try again later.'); }); })
      .then(function () { f.reset(); msg.className = 'ok'; msg.textContent = 'Sent. Flite Line will reply by email.'; })
      .catch(function (er) { msg.className = 'bad'; msg.textContent = er.message; })
      .then(function () { b.disabled = false; b.textContent = 'Send request'; });
  });
})();
