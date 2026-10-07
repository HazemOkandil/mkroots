/* DentFlow boot guard (a classic script, loaded before the modules). If the modules have not started DentFlow
   within 8 seconds (a file failed to load, or an old cached copy is mixed with a new one), the boot logo is
   replaced with what to do. core.js boot() sets window.DF_BOOTED. */
(function () {
  'use strict';
  setTimeout(function () {
    if (window.DF_BOOTED) return;
    var app = document.getElementById('app');
    if (!app) return;
    var box = document.createElement('div');
    box.className = 'boot boot-failed';
    box.setAttribute('role', 'alert');
    box.textContent = 'DentFlow could not start. Press Ctrl+F5; if this keeps happening, tell the coordinator.';
    app.replaceChildren(box);
  }, 8000);
})();
