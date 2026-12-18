import type { Config, SuperDoc as Editor } from 'superdoc';
import 'superdoc/style.css';
import './styles.css';
import { button, element, phoneLayout, visible } from './elements';
import { inspectLocalDocument } from './local-file';
import { bindReview } from './review';
import { bindCatMode } from './cat-mode';
import { bindDemoAnalytics } from './demo-analytics';

declare const __EDITOR_VERSION__: string;
declare const __ENGINE_VERSION__: string;

const local = document.body.dataset.workspace === 'local';
const recordDemo = bindDemoAnalytics();
const sample = '/fixtures/northstar-acquisition.docx';
const download = button('download');
const downloadLabel = element('download-label');
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const chooser = element<HTMLInputElement>('file-input');
const mode = element<HTMLSelectElement>('document-mode');
const notice = element('notice');
const docStatus = element('doc-status');
const startup = element('startup');
const startupStatus = element('startup-status');
const startupRetry = element('startup-retry');
const title = element('document-title');
const findBar = element<HTMLFormElement>('find-bar');
const findQuery = element<HTMLInputElement>('find-query');
let editor: Editor | null = null;
let bindings: ReturnType<typeof bindReview> | null = null;
let catMode: ReturnType<typeof bindCatMode> | null = null;
let releaseDocument: (() => void) | null = null;
let ready = false;
let working = false;
let dirty = false;
let protectedDocument = false;
let documentMode: Parameters<Editor['setDocumentMode']>[0] = 'editing';
let author = 'Local Reviewer';
let localName = '';
type ExportVersion = ReturnType<Editor['ui']['document']['getVersion']>;
let preparedExport: { editor: Editor; file: File; version: ExportVersion; useShare: boolean } | null = null;

element('version').textContent = `SuperDoc ${__EDITOR_VERSION__}`;
element('engine-version').textContent = `DOCX engine ${__ENGINE_VERSION__}`;

function showMessage(message = '') {
  notice.textContent = message;
  visible(notice, Boolean(message));
}

function showStartup(message: string, failed = false) {
  startupStatus.textContent = message;
  startup.toggleAttribute('data-failed', failed);
  visible(startupRetry, failed);
  visible(startup, true);
}

function handleLeave(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

function setDirty(value: boolean) {
  if (preparedExport && (editor !== preparedExport.editor
    || editor.ui.document.getVersion() !== preparedExport.version)) setPreparedExport(null);
  dirty = value;
  if (dirty) window.addEventListener('beforeunload', handleLeave);
  else window.removeEventListener('beforeunload', handleLeave);
  docStatus.classList.toggle('sr-only', dirty);
  docStatus.textContent = dirty ? 'Unsaved changes' : protectedDocument ? 'Protected · View only' : local ? 'Local file' : 'Sample document';
}

function syncControls() {
  const busy = working || Boolean(catMode?.firing);
  for (const id of ['download', 'find', 'reviewer', 'fit', 'actual-size']) button(id).disabled = !ready || busy;
  button('choose-file').disabled = button('open-again').disabled = button('reset').disabled = busy;
  mode.disabled = !ready || busy || protectedDocument;
  catMode?.refresh();
  bindings?.refresh();
}

function onReady(active: Editor) {
  documentMode = protectedDocument ? 'viewing' : 'editing';
  mode.value = documentMode;
  active.setDocumentMode(documentMode);
  active.setZoomMode('fit-width');
  catMode?.destroy();
  bindings?.destroy();
  bindings = bindReview(active, {
    initialSample: !local,
    isReadOnly: () => protectedDocument || documentMode === 'viewing',
    isBusy: () => working || Boolean(catMode?.firing),
    onDecision: () => recordDemo('review_action'),
    onReturnToCat: () => catMode?.open() ?? false,
  });
  catMode = local ? null : bindCatMode(active, {
    available: () => ready && !working && !protectedDocument && documentMode !== 'viewing',
    isPhone: () => phoneLayout.matches,
    onBusyChange: syncControls,
    onReview: (ids, open) => bindings?.focusAuthoredChange(ids, open),
    onStart: () => {
      bindings?.leaveCatReview();
      recordDemo('task_started');
    },
    onShot: () => recordDemo('task_succeeded'),
  });
  releaseDocument?.();
  releaseDocument = active.ui.document.observe((state) => {
    if (!working) setDirty(state.dirty);
  });
  editor = active;
  ready = true;
  document.body.classList.add('has-document');
  visible(startup, false);
  visible(element('open-box'), false);
  visible(button('open-again'), local);
  setDirty(false);
  syncControls();
}

async function loadEditor() {
  let timer: number | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = window.setTimeout(reject, 90_000);
    });
    return await Promise.race([import('superdoc'), deadline]);
  } catch {
    throw new Error('The editor did not load.');
  } finally {
    clearTimeout(timer);
  }
}

async function mount(source: File, SuperDoc: typeof Editor) {
  await new Promise<void>((resolve, reject) => {
    let attempt: Editor | undefined;
    let settled = false;
    const timer = window.setTimeout(() => fail(), 25_000);
    const fail = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      queueMicrotask(() => {
        if (attempt) {
          catMode?.destroy();
          bindings?.destroy();
          releaseDocument?.();
          catMode = null;
          bindings = null;
          releaseDocument = null;
          editor = null;
          ready = false;
          document.body.classList.remove('has-document');
          visible(element('open-box'), local);
          visible(button('open-again'), false);
          attempt.destroy();
        }
      });
      reject(new Error('The editor could not open this Word document.'));
    };

    const config = {
      selector: '#editor',
      document: source,
      documentMode: protectedDocument ? 'viewing' : 'editing',
      viewing: { trackedChanges: 'markup' },
      user: { name: author },
      telemetry: { enabled: false },
      hyperlinks: { onActivate: () => ({ type: 'none' }) },
      ui: {
        toolbar: {
          container: element('toolbar'),
          responsiveTo: 'container',
          excludeItems: ['document-mode', 'search'],
        },
        comments: false,
      },
      trackChanges: { replacementMode: 'grouped' },
      onReady: ({ superdoc }) => {
        if (settled) return;
        try {
          onReady(superdoc);
          settled = true;
          clearTimeout(timer);
          resolve();
        } catch {
          fail();
        }
      },
      onContentError: fail,
      onException: fail,
    } satisfies Config;
    try { attempt = new SuperDoc(config); } catch { fail(); }
  });
}

async function useLocalFile(file: File) {
  const wasProtected = protectedDocument;
  const wasDirty = dirty;
  working = true;
  syncControls();
  showMessage('Checking the Word file…');
  try {
    const inspection = await inspectLocalDocument(file);
    if (wasDirty && !confirm('Open a different document? Unsaved changes in this tab will be lost.')) {
      showMessage();
      return;
    }
    protectedDocument = inspection.protectedDocument;
    if (editor) {
      const result = await editor.replaceDocument(file);
      if (!result.ok) throw new Error('This DOCX could not replace your current document.');
      onReady(editor);
    } else {
      showMessage('Opening the Word document…');
      let library;
      try {
        library = await loadEditor();
      } catch (error) {
        showStartup('The editor did not load. Reload, then choose your DOCX again.', true);
        throw error;
      }
      await mount(file, library.SuperDoc);
    }
    localName = file.name.replace(/\.docx$/i, '');
    title.textContent = file.name;
    element('file-name').textContent = file.name;
    setDirty(false);
    showMessage(protectedDocument
      ? 'Word editing protection is enabled. This file opened for viewing.'
      : '');
  } catch (error) {
    protectedDocument = wasProtected;
    setDirty(wasDirty);
    showMessage(error instanceof Error ? error.message : 'The document could not be opened.');
  } finally {
    working = false;
    syncControls();
  }
}

async function loadSample() {
  if (working || catMode?.firing) return;
  if (dirty && !confirm('Reset this sample and discard unsaved changes?')) return;
  working = true;
  docStatus.textContent = 'Opening sample…';
  if (!editor) showStartup('Opening the sample document…');
  syncControls();
  showMessage();
  try {
    if (!editor) {
      const [file, { SuperDoc }] = await Promise.all([fetchSample(), loadEditor()]);
      await mount(file, SuperDoc);
    } else {
      const result = await editor.replaceDocument(await fetchSample());
      if (!result.ok) throw new Error('The sample could not be reset.');
      onReady(editor);
    }
  } catch {
    if (editor) {
      setDirty(dirty);
      showMessage('The sample could not reload. Select Reset sample to try again.');
    } else {
      docStatus.textContent = 'Sample unavailable';
      showStartup('The sample document could not open.', true);
    }
  } finally {
    working = false;
    syncControls();
  }
}

async function fetchSample() {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch(sample, { credentials: 'same-origin', signal: controller.signal });
    if (!response.ok) throw new Error('The sample is unavailable.');
    const blob = await response.blob();
    const header = new DataView(await blob.slice(0, 4).arrayBuffer());
    if (header.byteLength < 4 || header.getUint32(0) !== 0x504b0304) {
      throw new Error('The sample response is not a DOCX.');
    }
    return new File([blob], 'northstar-acquisition.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
  } finally {
    clearTimeout(timer);
  }
}

async function saveReview() {
  const active = editor;
  if (!active || !ready || working || catMode?.firing) return;
  const version = active.ui.document.getVersion();
  const outputName = `${localName || 'Northstar acquisition'} reviewed`;
  const prepared = preparedExport?.editor === active && preparedExport.version === version ? preparedExport : null;
  working = true;
  syncControls();
  if (!prepared) showMessage('Preparing DOCX…');
  try {
    let file = prepared?.file;
    if (!file) {
      const blob = await active.export({
        triggerDownload: false,
        policies: { trackedChanges: 'review-preserving', comments: 'preserve' },
      });
      if (!blob.size) throw new Error('Empty export');
      file = new File([blob], `${outputName}.docx`, {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
    }
    const useShare = prepared?.useShare ?? (ios && typeof navigator.share === 'function'
      && navigator.canShare?.({ files: [file] }) === true);
    if (ios && navigator.userActivation?.isActive === false) {
      setPreparedExport({ editor: active, file, version, useShare });
      showMessage(useShare ? 'DOCX ready. Tap Save or share DOCX to choose where it goes.'
        : 'DOCX ready. Tap Download DOCX again to open the file.');
      return;
    }
    if (useShare) {
      try {
        await navigator.share({ files: [file] });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          setPreparedExport({ editor: active, file, version, useShare: true });
          showMessage('DOCX ready. Tap Save or share DOCX whenever you’re ready.');
        } else {
          setPreparedExport({ editor: active, file, version, useShare: false });
          showMessage('Sharing is unavailable here. Tap Download DOCX again to open the file.');
        }
        return;
      }
    } else {
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      if (ios) {
        link.target = '_blank';
        link.rel = 'noopener';
      }
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }
    setPreparedExport(null);
    if (version && active.ui.document.markClean(version).ok) setDirty(false);
    showMessage(useShare ? 'DOCX handed off. Comments and undecided revisions are included.'
      : 'Download started. Comments and undecided revisions are included.');
    if (!local) recordDemo('export_completed');
  } catch {
    showMessage('The DOCX could not be exported. Your open document is still here. Try downloading again.');
  } finally {
    setDirty(active.ui.document.getSnapshot().dirty);
    working = false;
    syncControls();
  }
}

function setPreparedExport(value: typeof preparedExport) {
  preparedExport = value;
  downloadLabel.textContent = value?.useShare ? 'Save or share DOCX' : 'Download DOCX';
}

mode.addEventListener('change', () => {
  const nextMode = mode.value;
  if (!editor || !ready || working || protectedDocument || catMode?.firing
    || (nextMode !== 'editing' && nextMode !== 'suggesting' && nextMode !== 'viewing')) {
    mode.value = documentMode;
    return;
  }
  catMode?.close(false);
  try {
    editor.setDocumentMode(nextMode);
    documentMode = nextMode;
  } catch {
    mode.value = documentMode;
    showMessage('The document mode could not be changed.');
  }
  syncControls();
});
button('reset').addEventListener('click', () => void loadSample());
button('open-again').addEventListener('click', () => chooser.click());
button('choose-file').addEventListener('click', () => chooser.click());
download.addEventListener('click', () => void saveReview());
button('fit').addEventListener('click', () => editor?.setZoomMode('fit-width'));
button('actual-size').addEventListener('click', () => editor?.setZoom(100));
phoneLayout.addEventListener('change', () => editor?.setZoomMode('fit-width'));

chooser.addEventListener('change', () => {
  const file = chooser.files?.[0];
  chooser.value = '';
  if (local && file && !working) void useLocalFile(file);
});

const reviewerDialog = element<HTMLDialogElement>('reviewer-dialog');
const reviewerInput = element<HTMLInputElement>('reviewer-input');
button('reviewer').addEventListener('click', () => {
  reviewerDialog.returnValue = '';
  reviewerInput.value = author;
  reviewerDialog.showModal();
  reviewerInput.select();
});
reviewerDialog.addEventListener('close', () => {
  const name = reviewerInput.value.trim();
  if (reviewerDialog.returnValue !== 'save' || !name || !editor) return;
  void editor.setUser({ name }).then(() => {
    author = name;
    element('reviewer-name').textContent = author;
  }).catch(() => showMessage('The reviewer name could not be updated.'));
});

function openFind() {
  if (!editor || !ready || working || catMode?.firing) return;
  catMode?.close();
  editor.ui.search.open();
  visible(findBar, true);
  findQuery.focus();
  findQuery.select();
}
button('find').addEventListener('click', openFind);
findBar.addEventListener('submit', async (event) => {
  event.preventDefault();
  const search = editor?.ui.search;
  const query = findQuery.value.trim();
  if (!search || !query) return;
  search.find(query);
  const state = await search.whenSettled();
  if (state.query === query) element('find-status').textContent = String(state.total) + (state.total === 1 ? ' match' : ' matches');
});
button('find-next').addEventListener('click', () => editor?.ui.search.next());
button('find-close').addEventListener('click', () => {
  editor?.ui.search.close();
  visible(findBar, false);
  button('find').focus();
});
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f' && ready && !reviewerDialog.open) {
    event.preventDefault();
    openFind();
  }
});

// The built-in overflow renders in a portal, and its font inputs have no value before a selection.
new MutationObserver(() => {
  const overflow = document.querySelector('.sd-toolbar-overflow-menu');
  overflow?.querySelector('input[data-item="btn-fontFamily-input"]')?.setAttribute('placeholder', 'Font');
  overflow?.querySelector('input[data-item="btn-fontSize-input"]')?.setAttribute('placeholder', 'Size');
}).observe(document.body, { childList: true });

window.dispatchEvent(new Event('redline:started'));
if (!local) void loadSample();
