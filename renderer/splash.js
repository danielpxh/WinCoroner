'use strict';

/* global coroner */

// Fill in the version and cycle a few friendly status lines while the main
// window loads. The main process closes this window when the app is ready.
(async function () {
  try {
    if (window.coroner && coroner.appVersion) {
      const v = await coroner.appVersion();
      document.getElementById('ver').textContent = 'v' + v;
    }
  } catch (_) { /* ignore */ }

  const msg = document.getElementById('msg');
  const lines = [
    'Starting up…',
    'Loading diagnostic engine…',
    'Preparing dashboard…',
    'Almost ready…'
  ];
  let i = 0;
  setInterval(() => {
    i = (i + 1) % lines.length;
    msg.textContent = lines[i];
  }, 900);
})();
