/* DentFlow boot guard (a classic script, loaded before the modules). core.js boot() sets window.DF_BOOTED.
   - A slow first load (weak signal) is not a failure: after 8 seconds a quiet "Still loading…" line shows under the logo.
   - The boot logo is replaced with what to do only when the modules really did not start: the page finished loading (every file
     answered or failed, e.g. a file is missing or an old cached copy is mixed with a new one) without DentFlow starting, or nothing
     has started after about 30 seconds (final review M2). */
(function () {
  'use strict';
  var STILL_MS = 8000, FAIL_MS = 30000, failed = false;
  function fail() {
    if (window.DF_BOOTED || failed) return;
    var app = document.getElementById('app');
    if (!app) return;
    failed = true;
    var box = document.createElement('div');
    box.className = 'boot boot-failed';
    box.setAttribute('role', 'alert');
    box.textContent = 'DentFlow could not start. Press Ctrl+F5; if this keeps happening, tell the coordinator.';
    app.replaceChildren(box);
  }
  function still() {
    if (window.DF_BOOTED || failed) return;
    var boot = document.querySelector('#app > .boot');
    if (!boot || boot.querySelector('.boot-note')) return;
    var note = document.createElement('div');
    note.className = 'boot-note';
    note.setAttribute('role', 'status');
    note.textContent = 'Still loading…';
    boot.appendChild(note);
  }
  // the load event comes after every module has run, so a page that loaded without starting DentFlow has failed
  window.addEventListener('load', function () { setTimeout(fail, 0); });
  setTimeout(still, STILL_MS);
  setTimeout(fail, FAIL_MS);
})();
