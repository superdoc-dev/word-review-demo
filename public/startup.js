// This stays outside the versioned bundle so the page can recover if its entry is missing.
(() => {
  const timeout = setTimeout(showFailure, 20_000);
  let started = false;

  function showFailure() {
    if (started) return;
    const panel = document.getElementById('startup');
    if (!panel) return;
    panel.dataset.failed = '';
    document.getElementById('startup-status').textContent = 'The editor did not load.';
    document.getElementById('startup-retry').hidden = false;
  }

  document.addEventListener('DOMContentLoaded', showFailure, { once: true });
  window.addEventListener('redline:started', () => {
    started = true;
    clearTimeout(timeout);
  }, { once: true });
})();
