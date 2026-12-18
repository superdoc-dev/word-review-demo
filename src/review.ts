import type { SuperDoc } from 'superdoc';
import type { CommentInfo, CommentsSlice, SelectionCapture, TrackChangesItem, TrackChangesSlice } from 'superdoc/ui';
import { button, element, phoneLayout, visible } from './elements';

const target = (change: TrackChangesItem) => ({
  id: change.id,
  story: change.address?.story,
});

const changeTitle = (change: TrackChangesItem) =>
  change.listLabel || ({
    insertion: 'Insertion', deletion: 'Deletion', replacement: 'Replacement',
    format: 'Formatting', move: 'Move', structural: 'Structure',
  } as Record<string, string>)[change.type] || 'Tracked change';

export function bindReview(editor: SuperDoc, opts: {
  initialSample: boolean;
  isReadOnly: () => boolean;
  isBusy: () => boolean;
  onDecision: () => void;
  onReturnToCat: () => boolean;
}) {
  const ui = editor.ui;
  const panel = element('review-panel');
  const panelScroll = element('panel-scroll');
  const screen = phoneLayout;
  const form = element<HTMLFormElement>('reply-form');
  const reply = element<HTMLTextAreaElement>('reply-text');
  const reviewStatus = element('review-status');
  const abort = new AbortController();
  const listen: AddEventListenerOptions = { signal: abort.signal };
  let changes: TrackChangesSlice | undefined;
  let comments: CommentsSlice | undefined;
  let selectedChange: TrackChangesItem | undefined;
  let selectedComment: string | undefined;
  let selection: SelectionCapture | null = null;
  let initial = opts.initialSample;
  let busy = false;
  let advance: { change: TrackChangesItem; position: number } | undefined;
  let view: 'changes' | 'comments' = 'changes';
  let composer: { thread: string } | { capture: SelectionCapture } | undefined;
  let returnFocus: HTMLElement = button('open-review');
  let returnPassage: HTMLElement | undefined;
  let lastCommentRender = '';
  let requestedChange: { ids: readonly string[]; open: boolean } | undefined;
  let pendingComment: { ids: string[]; mark: HTMLElement } | undefined;

  function announce(message: string) {
    reviewStatus.textContent = message;
  }

  function showPanel(trigger?: HTMLElement, catInk = false) {
    if (!screen.matches) {
      panel.toggleAttribute('data-cat-ink', catInk);
      return;
    }
    if (panel.dataset.open !== 'true') {
      returnFocus = trigger ?? button('open-review');
      panel.toggleAttribute('data-cat-ink', catInk);
      panel.dataset.open = 'true';
      button('open-review').setAttribute('aria-expanded', 'true');
      layoutSheet();
      element('review-title').focus({ preventScroll: true });
    }
  }

  function closePanel() {
    if (button('submit-reply').disabled) return;
    if (composer && reply.value.trim() && !confirm('Discard this comment draft?')) return;
    hideComposer();
    panel.dataset.open = 'false';
    button('open-review').setAttribute('aria-expanded', 'false');
    if (returnPassage) (returnPassage.isConnected ? returnPassage : element('document-canvas')).focus({ preventScroll: true });
    else returnFocus.focus({ preventScroll: true });
  }

  function layoutSheet() {
    const viewport = window.visualViewport;
    const height = viewport?.height ?? innerHeight;
    const bottom = viewport ? Math.max(0, innerHeight - height - viewport.offsetTop) : 0;
    const compact = !!composer && (bottom > 65 || height <= 480);
    const desiredHeight = compact ? height * 0.88 : height * 0.58;
    panel.toggleAttribute('data-compact-composer', compact);
    document.documentElement.style.setProperty('--sheet-bottom', `${bottom}px`);
    document.documentElement.style.setProperty('--sheet-height', `${Math.min(height - 12, Math.max(215, desiredHeight))}px`);
  }

  function switchTo(tab: typeof view) {
    view = tab;
    button('changes-tab').setAttribute('aria-pressed', String(tab === 'changes'));
    button('comments-tab').setAttribute('aria-pressed', String(tab === 'comments'));
    visible(element('changes-view'), tab === 'changes');
    visible(element('comments-view'), tab === 'comments');
    const composing = tab === 'comments' && !!composer;
    visible(form, composing);
    panel.toggleAttribute('data-composing', composing);
    if (tab === 'comments') renderComments();
    panelScroll.scrollTop = 0;
  }

  function renderChanges() {
    const items = changes?.items ?? [];
    const active = selectedChange && items.find((row) =>
      row.id === selectedChange?.id && JSON.stringify(row.address?.story) === JSON.stringify(selectedChange?.address?.story),
    );
    const index = active ? items.indexOf(active) : -1;
    const ready = changes?.listStatus === 'ready';
    element('changes-count').textContent = ready ? String(changes?.total ?? 0) : '·';
    visible(element('change-card'), !!active);
    visible(element('changes-empty'), !active);
    visible(element('review-navigation'), items.length > 1);
    const pending = busy || !!advance || opts.isBusy();
    button('previous').disabled = pending || index <= 0;
    button('next').disabled = pending || index >= items.length - 1;
    button('accept').disabled = button('reject').disabled = !active || pending || opts.isReadOnly();
    button('cat-back').disabled = pending || opts.isReadOnly();
    if (!active) {
      element('changes-empty').textContent = ready ? 'No open changes.' : 'Opening tracked changes…';
      return;
    }

    const original = active.deletedText || '';
    const revision = active.insertedText || '';
    element('change-kind').textContent = original && revision ? 'Replacement' : changeTitle(active);
    element('change-position').textContent = `${index + 1} / ${items.length}`;
    element('change-author').textContent = active.author || 'Author unavailable';
    element('before').textContent = original;
    visible(element('before'), Boolean(original));
    element('after').textContent = revision || (!original ? 'See the marked change in the document.' : '');
    visible(element('after'), Boolean(revision || !original));
    const originalAmount = /^(\d+)\s+(days?|hours?|weeks?|months?|years?)$/i.exec(original);
    const revisionAmount = /^(\d+)\s+(days?|hours?|weeks?|months?|years?)$/i.exec(revision);
    const unit = revisionAmount?.[2].toLowerCase();
    const originalUnit = originalAmount?.[2].toLowerCase();
    const figure = element('change-figure');
    figure.hidden = true;
    if (originalAmount && revisionAmount && originalUnit?.replace(/s$/, '') === unit?.replace(/s$/, '')) {
      element('figure-before').textContent = originalAmount[1];
      element('figure-after').textContent = revisionAmount[1];
      element('figure-unit').textContent = revisionAmount[2];
      figure.hidden = false;
    }
    element('change-card').toggleAttribute('data-replacement', Boolean(original && revision));
  }

  async function showChange(change: TrackChangesItem, scroll: boolean) {
    const address = target(change);
    if (!ui.trackChanges.setActive(address)) return;
    selectedChange = change;
    switchTo('changes');
    renderChanges();
    if (!scroll) return;
    await scrollToChange(change);
  }

  async function scrollToChange(change: TrackChangesItem) {
    const result = await ui.trackChanges.scrollTo(target(change));
    if (!result.success || selectedChange?.id !== change.id || view !== 'changes' || !screen.matches || panel.dataset.open !== 'true') return;
    const rect = ui.viewport.getRect({ target: change.address }).rect;
    const visibleBottom = panel.getBoundingClientRect().top - 12;
    if (rect && rect.bottom > visibleBottom) window.scrollBy({ top: rect.bottom - visibleBottom, behavior: 'instant' });
  }

  function applyAdvance() {
    if (!advance || changes?.listStatus !== 'ready' || changes.items.some((row) => row.id === advance?.change.id)) return;
    selectedChange = changes.items[Math.min(advance.position, changes.items.length - 1)];
    advance = undefined;
    if (selectedChange && view === 'changes') {
      ui.trackChanges.setActive(target(selectedChange));
      void scrollToChange(selectedChange).catch(() => {});
    }
  }

  async function decide(decision: 'accept' | 'reject') {
    const change = selectedChange;
    if (!change || busy || advance || opts.isBusy() || opts.isReadOnly()) return;
    const items = changes?.items ?? [];
    const position = items.findIndex((item) => item.id === change.id);
    busy = true;
    renderChanges();
    try {
      const result = decision === 'accept'
        ? await ui.trackChanges.acceptAsync(target(change))
        : await ui.trackChanges.rejectAsync(target(change));
      if (result === false || (result !== true && !result.success)) {
        announce(result === false ? 'That decision is unavailable.' : result.failure.message);
        return;
      }
      advance = { change, position: Math.max(position, 0) };
      applyAdvance();
      announce(decision === 'accept' ? 'Change accepted.' : 'Change rejected.');
      opts.onDecision();
    } catch {
      announce('The review action failed. Check the current markup and try again.');
    } finally {
      busy = false;
      renderChanges();
      if (document.activeElement === document.body) (selectedChange && !advance ? button(decision) : button('changes-tab')).focus({ preventScroll: true });
    }
  }

  function commentEntry(comment: CommentInfo) {
    const row = document.createElement('div');
    row.className = 'comment-entry';
    const author = document.createElement('strong');
    author.textContent = comment.creatorName || 'Author unavailable';
    const body = document.createElement('p');
    body.textContent = comment.text || 'Empty comment';
    row.append(author, body);
    return row;
  }

  function reviewButton(label: string, action: () => void | Promise<void>) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'text-action';
    control.textContent = label;
    control.addEventListener('click', action);
    return control;
  }

  function renderComments() {
    const all = comments?.items ?? [];
    const roots = all.filter((item) => !item.parentCommentId);
    const ready = comments?.listStatus === 'ready';
    const thread = roots.find((item) => item.id === selectedComment)
      ?? (ready ? roots.find((item) => item.status !== 'resolved') ?? roots[0] : undefined);
    if (ready) selectedComment = thread?.id;
    element('comments-count').textContent = ready ? String(roots.length) : '·';
    const body = element('comment-thread');
    const list = element('comment-list');
    updateNewComment();
    const childItems = all.filter((item) => item.parentCommentId === thread?.id);
    const renderKey = JSON.stringify([
      ready, selectedComment, opts.isReadOnly(), opts.isBusy(),
      [...roots, ...childItems].map(({ id, text, creatorName, parentCommentId, status, anchoredText }) =>
        [id, text, creatorName, parentCommentId, status, anchoredText]),
    ]);
    if (renderKey === lastCommentRender) return;
    lastCommentRender = renderKey;
    body.replaceChildren();
    list.replaceChildren();

    const switcher = element<HTMLDetailsElement>('comment-switcher');
    visible(switcher, roots.length > 1);
    element('comment-switcher-label').textContent = `Other threads (${Math.max(0, roots.length - 1)})`;
    if (thread) {
      const actions = document.createElement('div');
      actions.className = 'comment-tools';
      const replyButton = reviewButton('Reply to thread', () => openComposer({ thread: thread.id }));
      const resolved = thread.status === 'resolved';
      const resolve = reviewButton(resolved ? 'Reopen thread' : 'Resolve thread', async () => {
        if (opts.isReadOnly() || opts.isBusy()) return;
        const result = resolved ? await ui.comments.reopen(thread.id) : await ui.comments.resolve(thread.id);
        announce(result.success ? (resolved ? 'Thread reopened.' : 'Thread resolved.') : result.failure.message);
      });
      replyButton.disabled = resolved || opts.isReadOnly() || opts.isBusy();
      resolve.disabled = opts.isReadOnly() || opts.isBusy();
      actions.append(replyButton, resolve);
      if (thread.anchoredText) {
        const excerpt = document.createElement('blockquote');
        excerpt.className = 'comment-anchor';
        excerpt.textContent = thread.anchoredText;
        body.append(excerpt);
      }
      body.append(commentEntry(thread), ...childItems.map(commentEntry), actions);
    } else {
      const empty = document.createElement('p');
      empty.className = 'panel-empty';
      empty.textContent = ready ? 'No comments yet. Select text to add a comment.' : 'Opening comments…';
      body.append(empty);
    }

    roots.filter((item) => item.id !== thread?.id).forEach((item) => {
      const row = document.createElement('li');
      const label = item.text?.slice(0, 96) || item.anchoredText || 'Comment thread';
      const control = reviewButton('', async () => {
        if (await showComment(item.id, true)) switcher.open = false;
      });
      const author = document.createElement('strong');
      author.textContent = item.creatorName || 'Author unavailable';
      const excerpt = document.createElement('span');
      excerpt.textContent = label;
      control.append(author, excerpt);
      row.append(control);
      list.append(row);
    });
  }

  function updateNewComment() {
    const available = !!selection && !composer && !opts.isReadOnly() && !opts.isBusy();
    visible(button('new-comment'), available);
    button('new-comment').disabled = !available;
  }

  function openMarkedComment(ids: string[], mark: HTMLElement) {
    const item = comments?.items.find((comment) =>
      ids.includes(comment.id) || (comment.rawOoxmlId && ids.includes(comment.rawOoxmlId)),
    );
    if (!item) return false;
    mark.tabIndex = -1;
    returnPassage = mark;
    requestedChange = undefined;
    showPanel();
    void showComment(item.parentCommentId || item.id, false);
    return true;
  }

  async function showComment(id: string, scroll: boolean) {
    if (button('submit-reply').disabled) return false;
    if (composer && (!('thread' in composer) || composer.thread !== id) && reply.value.trim() &&
      !confirm('Discard this reply to open another thread?')) return false;
    if (!ui.comments.setActive(id)) return false;
    if (composer && (!('thread' in composer) || composer.thread !== id)) hideComposer();
    selectedComment = id;
    switchTo('comments');
    renderComments();
    if (!scroll) return true;
    const result = await ui.comments.scrollTo(id);
    if (!result.success) announce('This comment anchor could not be shown.');
    return true;
  }

  function openComposer(input: Exclude<typeof composer, undefined>) {
    if (opts.isReadOnly() || opts.isBusy() || button('submit-reply').disabled) return;
    const oldThread = composer && 'thread' in composer ? composer.thread : undefined;
    const newThread = 'thread' in input ? input.thread : undefined;
    if (oldThread !== newThread && composer && reply.value.trim() && !confirm('Discard this comment draft?')) return;
    if (oldThread !== newThread) reply.value = '';
    composer = input;
    showPanel();
    switchTo('comments');
    const label = 'thread' in input ? 'Reply' : 'Add comment';
    const context = element('reply-context');
    context.textContent = comments?.items.find((item) => item.id === newThread)?.anchoredText || '';
    visible(context, !!context.textContent);
    element('reply-label').textContent = label;
    button('submit-reply').textContent = label;
    reply.focus({ preventScroll: true });
    layoutSheet();
  }

  function hideComposer() {
    composer = undefined;
    reply.value = '';
    visible(form, false);
    panel.removeAttribute('data-composing');
    updateNewComment();
    layoutSheet();
  }

  async function submitComment(event: SubmitEvent) {
    event.preventDefault();
    const draft = composer;
    const text = reply.value.trim();
    if (!draft || !text || opts.isReadOnly() || opts.isBusy() || button('submit-reply').disabled) return;
    button('submit-reply').disabled = true;
    button('cancel-reply').disabled = true;
    try {
      const result = 'thread' in draft
        ? await ui.comments.reply(draft.thread, { text })
        : await ui.comments.createFromCapture(draft.capture, { text });
      announce(result.success ? ('thread' in draft ? 'Reply added.' : 'Comment added.') : result.failure.message);
      if (result.success) {
        hideComposer();
        const id = 'thread' in draft ? draft.thread : ui.comments.getSnapshot().activeId;
        button('submit-reply').disabled = false;
        if (id) await showComment(id, false);
        const newest = Array.from(element('comment-thread').querySelectorAll('.comment-entry')).at(-1);
        if (newest) panelScroll.scrollTop = Math.max(0, newest.getBoundingClientRect().bottom - panelScroll.getBoundingClientRect().bottom + panelScroll.scrollTop);
        button('comments-tab').focus({ preventScroll: true });
      }
    } catch {
      announce('The comment could not be saved. Your draft is still here.');
    } finally {
      button('submit-reply').disabled = false;
      button('cancel-reply').disabled = false;
    }
  }

  button('open-review').addEventListener('click', () => {
    returnPassage = undefined;
    showPanel(button('open-review'));
  }, listen);
  button('close-review').addEventListener('click', closePanel, listen);
  button('cat-back').addEventListener('click', () => {
    if (button('submit-reply').disabled) return;
    if (composer && reply.value.trim() && !confirm('Discard this comment draft?')) return;
    if (opts.onReturnToCat()) hideComposer();
  }, listen);
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && screen.matches) closePanel();
  }, listen);
  button('changes-tab').addEventListener('click', () => { announce(''); switchTo('changes'); }, listen);
  button('comments-tab').addEventListener('click', () => { announce(''); switchTo('comments'); }, listen);
  button('accept').addEventListener('click', () => void decide('accept'), listen);
  button('reject').addEventListener('click', () => void decide('reject'), listen);
  for (const [id, offset] of [['previous', -1], ['next', 1]] as const) {
    button(id).addEventListener('click', () => {
      const rows = changes?.items ?? [];
      const index = rows.findIndex((item) => item.id === selectedChange?.id);
      const row = rows[index + offset];
      if (row) void showChange(row, true);
    }, listen);
  }

  button('new-comment').addEventListener('pointerdown', () => {
    selection = ui.selection.capture() ?? selection;
  }, listen);
  button('new-comment').addEventListener('click', () => {
    if (selection) openComposer({ capture: selection });
  }, listen);
  button('cancel-reply').addEventListener('click', () => {
    hideComposer();
    button('comments-tab').focus({ preventScroll: true });
  }, listen);
  form.addEventListener('submit', (event) => void submitComment(event), listen);
  window.visualViewport?.addEventListener('resize', layoutSheet, listen);
  window.visualViewport?.addEventListener('scroll', layoutSheet, listen);
  window.addEventListener('resize', layoutSheet, listen);

  element('editor').addEventListener('click', (event) => {
    if (busy || opts.isBusy() || !(event.target instanceof HTMLElement)) return;
    const commentMark = event.target.closest<HTMLElement>('[data-comment-ids],[data-comment-id]');
    if (commentMark) {
      const ids = (commentMark.dataset.commentIds ?? commentMark.dataset.commentId ?? '').split(/[,\s]+/);
      if (openMarkedComment(ids, commentMark)) return;
      if (comments?.listStatus !== 'ready') {
        pendingComment = { ids, mark: commentMark };
        return;
      }
    }
    const mark = event.target.closest<HTMLElement>('[data-track-change-ids],[data-track-change-id]');
    const paintedIds = (mark?.getAttribute('data-track-change-ids') ?? mark?.getAttribute('data-track-change-id') ?? '').split(/[,\s]+/);
    const direct = paintedIds.length === 1 && changes?.items.find((item) =>
      paintedIds.includes(item.id) || item.aliasIds?.some((id) => paintedIds.includes(id)),
    );
    const change = direct || ui.trackChanges.getAt({ x: event.clientX, y: event.clientY })?.item;
    if (change) {
      requestedChange = undefined;
      pendingComment = undefined;
      const passage = mark ?? event.target;
      passage.tabIndex = -1;
      returnPassage = passage;
      showPanel();
      void showChange(change, false);
    }
  }, listen);

  function showRequestedChange() {
    if (!requestedChange || changes?.listStatus !== 'ready') return;
    const { ids, open } = requestedChange;
    const row = changes.items.find((item) => ids.includes(item.id) || item.aliasIds?.some((id) => ids.includes(id)));
    if (!row) return;
    requestedChange = undefined;
    if (open) {
      announce('');
      returnPassage = undefined;
      returnFocus = button('cat-toggle');
      showPanel(returnFocus, true);
    }
    void showChange(row, open);
    if (open && !screen.matches) element('review-title').focus({ preventScroll: true });
  }

  const stopChanges = ui.trackChanges.observe((snapshot) => {
    changes = snapshot;
    if (snapshot.listStatus === 'ready' && snapshot.items.length) {
      if (initial) {
        initial = false;
        const row = snapshot.items.find((item) => item.deletedText?.includes('30 days') && item.insertedText?.includes('10 days'))
          ?? snapshot.items[0];
        selectedChange ??= row;
        if (view === 'changes') ui.trackChanges.setActive(target(selectedChange));
      } else if (!busy && !advance) {
        selectedChange = snapshot.items.find((item) => item.id === selectedChange?.id) ?? snapshot.items[0];
      }
    } else if (snapshot.listStatus === 'ready' && !busy && !advance) selectedChange = undefined;
    applyAdvance();
    showRequestedChange();
    renderChanges();
  });
  const stopComments = ui.comments.observe((snapshot) => {
    comments = snapshot;
    if (pendingComment && snapshot.listStatus === 'ready') {
      const { ids, mark } = pendingComment;
      pendingComment = undefined;
      openMarkedComment(ids, mark);
    }
    renderComments();
  });
  const stopSelection = ui.selection.observe((snapshot) => {
    if (!snapshot.empty) selection = ui.selection.capture();
    else if (!panel.contains(document.activeElement)) selection = null;
    updateNewComment();
  });

  switchTo('changes');
  return {
    focusAuthoredChange(ids: readonly string[], open: boolean) {
      requestedChange = { ids, open };
      showRequestedChange();
    },
    refresh() { renderChanges(); renderComments(); },
    leaveCatReview() {
      if (!screen.matches) panel.removeAttribute('data-cat-ink');
    },
    destroy() {
      abort.abort();
      stopChanges();
      stopComments();
      stopSelection();
      hideComposer();
      panel.dataset.open = 'false';
      panel.removeAttribute('data-cat-ink');
      button('open-review').setAttribute('aria-expanded', 'false');
      announce('');
    },
  };
}
