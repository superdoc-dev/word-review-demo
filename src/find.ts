import type { SuperDoc } from 'superdoc';
import { button, element, visible } from './elements';

type Search = SuperDoc['ui']['search'];
type Snapshot = ReturnType<Search['getSnapshot']>;

export function bindFind(options: { isReadOnly: () => boolean; isBusy: () => boolean; onOpen: () => void; onBusyChange: () => void }) {
  const toggle = button('find');
  const form = element<HTMLFormElement>('find-bar');
  const query = element<HTMLInputElement>('find-query');
  const replacement = element<HTMLInputElement>('find-replacement');
  const replaceRow = element('find-replace-row');
  const expand = button('find-toggle-replace');
  const previous = button('find-previous');
  const next = button('find-next');
  const replace = button('find-replace');
  const replaceAll = button('find-replace-all');
  const count = element('find-count');
  const status = element('find-status');
  const feedback = element('find-feedback');
  const dialog = element<HTMLDialogElement>('replace-all-dialog');
  let editor: SuperDoc | null = null;
  let stopObserving: (() => void) | undefined;
  let expanded = false;
  let applying = false;
  let confirmation: { editor: SuperDoc; version: ReturnType<SuperDoc['ui']['document']['getVersion']>; total: number; query: string; replacement: string } | null = null;

  function render(state?: Snapshot) {
    const editable = !options.isReadOnly();
    const showReplace = expanded && editable;
    const busy = applying || options.isBusy();
    visible(expand, editable);
    visible(replaceRow, showReplace);
    expand.textContent = showReplace ? 'Hide replace' : 'Replace';
    expand.setAttribute('aria-expanded', String(showReplace));
    element('find-heading').textContent = showReplace ? 'Find and replace' : 'Find in document';

    const current = state?.query === query.value && Boolean(query.value);
    const settled = current && state?.status === 'ready' && !state.reason;
    const hasMatch = Boolean(settled && state.total && state.activeIndex >= 0);
    previous.disabled = next.disabled = busy || !hasMatch;
    replace.disabled = busy || !showReplace || !hasMatch || !state?.canReplace;
    replaceAll.disabled = busy || !showReplace || !settled || !state?.canReplaceAll;
    expand.disabled = query.disabled = replacement.disabled = busy;
    button('find-close').disabled = applying;

    const total = state?.total ?? 0;
    const position = (state?.activeIndex ?? -1) + 1;
    const invalid = current && state?.status === 'ready' && state.reason && !total;
    const value = !query.value ? '' : invalid ? 'Unavailable'
      : !settled ? 'Searching…' : hasMatch ? `${position} / ${total}`
      : `${total} ${total === 1 ? 'match' : 'matches'}`;
    if (count.textContent !== value) count.textContent = value;
    const announcement = [feedback.textContent, hasMatch ? `Match ${position} of ${total}` : value].filter(Boolean).join('. ');
    if (status.textContent !== announcement) status.textContent = announcement;
  }

  function message(text = '') {
    feedback.textContent = text;
    visible(feedback, Boolean(text));
  }

  function refresh() {
    if (!form.hidden) render(editor?.ui.search.getSnapshot());
  }

  function close(restoreFocus = false) {
    if (form.hidden) return;
    visible(form, false);
    toggle.setAttribute('aria-expanded', 'false');
    stopObserving?.();
    stopObserving = undefined;
    editor?.ui.search.close();
    message();
    if (restoreFocus) toggle.focus({ preventScroll: true });
  }

  function findQuery() {
    const search = editor?.ui.search;
    if (!search) return;
    message();
    if (query.value) search.find(query.value);
    else search.clear();
    refresh();
  }

  function open() {
    if (!editor || applying || options.isBusy()) return;
    if (form.hidden) {
      options.onOpen();
      editor.ui.search.open();
      visible(form, true);
      toggle.setAttribute('aria-expanded', 'true');
      stopObserving = editor.ui.search.observe(render);
      findQuery();
    }
    query.focus();
    query.select();
  }

  async function apply(all: boolean, value = replacement.value) {
    const active = editor;
    if (!active || (all ? replaceAll : replace).disabled) return;
    applying = true;
    options.onBusyChange();
    message();
    try {
      const search = active.ui.search;
      const result = await (all ? search.replaceAll(value) : search.replace(value));
      if (!result.ok) {
        message('The matches changed. Check the search and try again.');
        if (query.value) search.find(query.value);
      } else {
        const total = result.replaced ?? 0;
        message(total ? `${total} ${total === 1 ? 'replacement' : 'replacements'} made.` : 'No text changed.');
      }
    } catch {
      message('Replace couldn’t finish. Check the document and try again.');
    } finally {
      applying = false;
      options.onBusyChange();
    }
  }

  toggle.addEventListener('click', () => { if (form.hidden) open(); else close(true); });
  button('find-close').addEventListener('click', () => close(true));
  query.addEventListener('input', findQuery);
  expand.addEventListener('click', () => {
    expanded = !expanded;
    refresh();
    if (expanded) replacement.focus();
  });
  previous.addEventListener('click', () => { message(); editor?.ui.search.previous(); refresh(); });
  next.addEventListener('click', () => { message(); editor?.ui.search.next(); refresh(); });
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    if (event.target === replacement) {
      event.preventDefault();
      void apply(false);
    } else if (event.target === query) {
      event.preventDefault();
      next.click();
    }
  });

  replace.addEventListener('click', () => void apply(false));
  replaceAll.addEventListener('click', () => {
    if (!editor) return;
    const total = editor.ui.search.getSnapshot().total;
    confirmation = { editor, total, query: query.value, version: editor.ui.document.getVersion(), replacement: replacement.value };
    element('replace-all-title').textContent = `Replace all ${total} ${total === 1 ? 'match' : 'matches'}?`;
    dialog.returnValue = '';
    dialog.showModal();
  });
  dialog.addEventListener('close', () => {
    const pending = confirmation;
    confirmation = null;
    if (!pending || dialog.returnValue !== 'replace' || editor !== pending.editor) return;
    if (editor.ui.document.getVersion() !== pending.version || query.value !== pending.query
      || editor.ui.search.getSnapshot().total !== pending.total) {
      message('The match list changed. Review the count and try again.');
      refresh();
      return;
    }
    void apply(true, pending.replacement);
  });

  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f' && editor && !applying && !options.isBusy()) {
      event.preventDefault();
      open();
    } else if (event.key === 'Escape' && !form.hidden && !applying && form.contains(document.activeElement)) {
      event.preventDefault();
      close(true);
    }
  });

  return {
    close, refresh,
    get applying() { return applying; },
    setEditor(active: SuperDoc | null) {
      close();
      if (dialog.open) dialog.close();
      query.value = replacement.value = '';
      expanded = false;
      editor = active;
    },
  };
}
