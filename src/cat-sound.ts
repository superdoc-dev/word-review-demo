const preference = 'redline-desk:laser-muted';

export function createLaserSound() {
  let muted = false;
  try { muted = localStorage.getItem(preference) === 'true'; } catch { /* Use the in-memory preference. */ }
  let context: AudioContext | undefined;
  let output: GainNode | undefined;
  let pending: Promise<void> | undefined;
  let shot = 0;

  function prepare() {
    if (muted || !window.AudioContext) return;
    try {
      if (!context) {
        context = new AudioContext();
        output = context.createGain();
        output.gain.value = 1;
        output.connect(context.destination);
      }
      if (context.state !== 'running') pending = context.resume().catch(() => {});
    } catch { /* Sound is optional if the browser cannot start it. */ }
  }

  function chirp() {
    if (muted || !output || context?.state !== 'running') return;
    try {
      const now = context.currentTime;
      const tone = context.createOscillator();
      const envelope = context.createGain();
      tone.type = 'triangle';
      tone.frequency.setValueAtTime(1120, now);
      tone.frequency.exponentialRampToValueAtTime(185, now + 0.145);
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.exponentialRampToValueAtTime(0.076, now + 0.008);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      tone.connect(envelope).connect(output);
      tone.addEventListener('ended', () => { tone.disconnect(); envelope.disconnect(); }, { once: true });
      tone.start(now);
      tone.stop(now + 0.16);
    } catch { /* An audio interruption never changes a document result. */ }
  }

  return {
    get enabled() { return !muted; },
    prepare,
    play() {
      const id = ++shot;
      if (muted || !context) return;
      if (context.state === 'running') {
        chirp();
        return;
      }
      const deadline = performance.now() + 400;
      void pending?.then(() => {
        if (id === shot && performance.now() <= deadline) chirp();
      });
    },
    cancel() { shot++; },
    toggle() {
      muted = !muted;
      shot++;
      try { localStorage.setItem(preference, String(muted)); } catch { /* The control still works in this tab. */ }
      if (output) output.gain.value = muted ? 0 : 1;
      prepare();
    },
    destroy() {
      shot++;
      output?.disconnect();
      if (context) void context.close().catch(() => {});
    },
  };
}
