const sampleOrigin = 'https://viclaw.superdoc.dev';
const frameOrigin = 'https://www.superdoc.dev';
const channel = 'superdoc-demo-analytics-v1';
const preferenceKey = 'superdoc_cookie_preferences';
const example = 'redline-desk';
const preferenceDays = 180 * 24 * 60 * 60 * 1000;
const capabilities = {
  task_started: 'review',
  task_succeeded: 'review',
  review_action: 'review',
  export_completed: 'document',
} as const;

type Action = keyof typeof capabilities;

function privacySignal() {
  const browser = navigator as Navigator & { globalPrivacyControl?: boolean };
  const options = window as Window & { superdocAnalyticsOptOut?: boolean; doNotTrack?: string };
  return browser.globalPrivacyControl === true || options.superdocAnalyticsOptOut === true
    || [browser.doNotTrack, options.doNotTrack].some(value => /^(1|yes)$/i.test(value ?? ''));
}

function permitted() {
  if (privacySignal() || location.origin !== sampleOrigin || location.pathname !== '/sample/' || location.search || location.hash) return false;
  try {
    const preference = JSON.parse(localStorage.getItem(preferenceKey) ?? 'null');
    const age = Date.now() - preference?.savedAt;
    return preference?.version === 1 && preference.analytics === true && age >= 0 && age < preferenceDays;
  } catch {
    return false;
  }
}

export function bindDemoAnalytics(): (action: Action) => void {
  if (!document.querySelector('meta[name="redline-demo-analytics"][content="enabled"]')
    || location.origin !== sampleOrigin || location.pathname !== '/sample/' || location.search || location.hash) return () => {};

  const settings = document.getElementById('analytics-settings');
  const dialog = document.getElementById('analytics-preferences') as HTMLDialogElement;
  const status = document.getElementById('analytics-status');
  const seen = new Set<Action>();
  const pending = new Set<Action>();
  let frame: HTMLIFrameElement | null = null;
  let online = false;

  function post(type: 'enable' | 'disable' | 'event', action?: Action) {
    const payload = action && {
      page: example,
      example_id: example,
      document_origin: 'builtin_example',
      entry: 'direct_link',
      action,
      capability: capabilities[action],
    };
    frame?.contentWindow?.postMessage({ channel, type, ...(payload ? { payload } : {}) }, frameOrigin);
  }

  function refresh() {
    if (!permitted()) {
      post('disable');
      frame?.remove();
      frame = null;
      online = false;
      pending.clear();
      return;
    }
    if (frame) return;
    frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'Optional demo analytics';
    frame.referrerPolicy = 'no-referrer';
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.src = frameOrigin + '/demo-analytics-frame.html?surface=redline-desk';
    document.body.append(frame);
  }

  window.addEventListener('message', event => {
    if (event.origin !== frameOrigin || !frame || event.source !== frame.contentWindow
      || event.data?.channel !== channel || event.data.type !== 'ready' || !permitted()) return;
    online = true;
    post('enable');
    for (const action of pending) {
      post('event', action);
      seen.add(action);
    }
    pending.clear();
  });
  window.addEventListener('storage', event => { if (event.key === preferenceKey || event.key === null) refresh(); });
  window.addEventListener('hashchange', refresh);
  window.addEventListener('popstate', refresh);
  window.addEventListener('pageshow', refresh);

  if (settings && dialog && status) {
    settings.hidden = false;
    settings.addEventListener('click', () => {
      status.textContent = privacySignal() ? 'Your browser privacy preference keeps analytics off.'
        : permitted() ? 'Analytics is on.' : 'Analytics is off.';
      dialog.returnValue = '';
      dialog.showModal();
    });
    dialog.addEventListener('close', () => {
      if (!['allow', 'decline'].includes(dialog.returnValue)) return;
      try {
        localStorage.setItem(preferenceKey, JSON.stringify({
          version: 1, analytics: dialog.returnValue === 'allow' && !privacySignal(),
          identification: false, savedAt: Date.now(),
        }));
      } catch {
        // Without readable storage there is no persisted consent.
      }
      refresh();
    });
  }
  refresh();

  return (action) => {
    if (!permitted()) { refresh(); return; }
    if (seen.has(action)) return;
    if (online) {
      post('event', action);
      seen.add(action);
    } else {
      pending.add(action);
    }
  };
}
