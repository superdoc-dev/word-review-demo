import type { SuperDoc } from 'superdoc';
import type { BrowserDocumentApi, CommentsSlice, EntityAddress, SelectionTarget, TextTarget, TrackChangesSlice } from 'superdoc/ui';
import { createLaserSound } from './cat-sound';
import { button, element, visible } from './elements';

const proposals = [
  {
    location: '§ 2 · Closing mechanics', before: 'updated schedule', after: 'signed schedule',
    followUps: ['The notice', 'must include', 'an', 'of the', 'Purchased Assets'],
  },
  {
    location: '§ 3 · Post-Closing cooperation', before: 'provide reasonable access', after: 'provide electronic access',
    followUps: ['For', 'after Closing', 'each party', 'will', 'to the', 'records', 'reasonably required', 'to complete', 'the transfer'],
  },
  {
    location: 'Exhibit A · Delivery schedule', before: 'records retained by the Seller', after: 'records listed in the retention schedule',
    followUps: ['The schedule', 'excludes'],
  },
] as const;

type MatchQuery = Extract<Parameters<BrowserDocumentApi['query']['match']>[0], { select: unknown }>;
type Block = Extract<MatchQuery['within'], { kind: 'block' }>;
type Aim = { selection: SelectionTarget; target: TextTarget; revision: string; block: Block };
type Passage = TextTarget | EntityAddress;
type Shot = { ids: readonly string[]; anchor: EntityAddress; seen: boolean; pending: boolean };
type Clause = { block?: Block; shots: Shot[]; cursor: number };

export function bindCatMode(editor: SuperDoc, options: {
  available: () => boolean;
  isPhone: () => boolean;
  onBusyChange: () => void;
  onReview: (ids: readonly string[], open: boolean) => void;
  onStart: () => void;
  onShot: () => void;
}) {
  const ui = editor.ui;
  const toggle = button('cat-toggle');
  const dock = element('cat-dock');
  const scene = element('cat-scene');
  const outline = element('cat-target');
  const sprite = element<HTMLImageElement>('cat-sprite');
  const railArtwork = element<HTMLImageElement>('cat-rail-image');
  const beam = element('cat-beam');
  const fireButton = button('cat-fire');
  const reviewButton = button('cat-review');
  const soundButton = button('cat-sound');
  const audio = createLaserSound();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const listen = { signal: controller.signal };
  const clauses: Clause[] = proposals.map(() => ({ shots: [], cursor: 0 }));
  let index = 0;
  let active = false;
  let aiming = false;
  let firing = false;
  let generation = 0;
  let scrollQueue: Promise<void> = Promise.resolve();
  let changes: TrackChangesSlice | undefined;
  let comments: CommentsSlice | undefined;
  let aimed: Aim | undefined;
  let reviewTarget: Passage | undefined;
  let queued = false;
  let closeAfterShot: boolean | undefined;
  let flash: Animation | undefined;

  const catIcon = '/art/cat-press-small.jpg';
  element<HTMLImageElement>('cat-button-image').src = catIcon;
  visible(toggle, true);

  function message(text: string) {
    element('cat-message').textContent = text;
  }

  function pendingShot(clause: Clause) {
    return clause.shots.findLast((shot) => shot.pending);
  }

  function refreshShot(shot: Shot) {
    if (changes?.listStatus !== 'ready') return;
    const listed = changes.items.some((item) =>
      shot.ids.includes(item.id) || item.aliasIds?.some((id) => shot.ids.includes(id)),
    );
    if (listed) shot.seen = true;
    if (shot.seen) shot.pending = listed;
  }

  function render() {
    const proposal = proposals[index];
    const clause = clauses[index];
    const first = clause.shots.length === 0;
    const remaining = proposal.followUps.length - clause.cursor + Number(first);
    const word = first ? proposal.before : proposal.followUps[clause.cursor];
    const total = clauses.reduce((count, item) => count + item.shots.length, 0);
    toggle.disabled = !options.available() || firing;
    toggle.setAttribute('aria-pressed', String(active));
    document.body.toggleAttribute('data-cat-active', active);
    visible(dock, active);
    visible(element('cat-art'), active);
    element('cat-progress').textContent = `${total} ${total === 1 ? 'edit' : 'edits'}`;
    element('cat-position').textContent = `${index + 1} of ${proposals.length}`;
    element('cat-location').textContent = proposal.location;
    visible(element('cat-words'), !!word);
    element('cat-words').toggleAttribute('data-replacement', first);
    element('cat-before').textContent = word ?? '';
    element('cat-after').textContent = proposal.after;
    button('cat-previous').disabled = button('cat-next').disabled = firing || !options.available();
    element('cat-remaining').textContent = remaining ? `${remaining} ${remaining === 1 ? 'shot' : 'shots'} left` : '';
    fireButton.disabled = !remaining || !options.available();
    fireButton.setAttribute('aria-busy', String(aiming || firing));
    fireButton.textContent = !remaining ? 'Line cleared' : aimed || aiming || firing ? 'Fire' : 'Aim';
    visible(reviewButton, Boolean(pendingShot(clause)));
    reviewButton.disabled = aiming || firing;
    soundButton.setAttribute('aria-pressed', String(audio.enabled));
    element('cat-sound-state').textContent = audio.enabled ? 'on' : 'off';
  }

  function geometry(target: Passage) {
    const measured = ui.viewport.getRect({ target });
    if (!measured.found || !measured.rect) return;
    const rect = measured.rect;
    const viewport = window.visualViewport;
    const right = (viewport?.offsetLeft ?? 0) + (viewport?.width ?? innerWidth);
    const bottom = Math.min(
      (viewport?.offsetTop ?? 0) + (viewport?.height ?? innerHeight),
      options.isPhone() ? dock.getBoundingClientRect().top : Infinity,
    );
    const paper = element('document-canvas').getBoundingClientRect();
    if (rect.bottom < Math.max(paper.top, viewport?.offsetTop ?? 0)
      || rect.top > Math.min(paper.bottom, bottom - 8)
      || rect.right < Math.max(paper.left, 0)
      || rect.left > Math.min(paper.right, right)) return;
    return rect;
  }

  function redraw() {
    if (flash) return;
    if (active && !options.isPhone()) railArtwork.src ||= '/art/cat-press.jpg';
    visible(outline, !reviewTarget);
    const target = reviewTarget ?? aimed?.target;
    const rect = active && target ? geometry(target) : undefined;
    visible(scene, Boolean(rect));
    if (!rect) return;
    const small = options.isPhone();
    const paper = element('document-canvas').getBoundingClientRect();
    const x = Math.max(paper.left, window.visualViewport?.offsetLeft ?? 0) + (small ? 5 : 11);
    const size = small ? 36 : 87;
    const height = size * 0.75;
    const top = Math.max(window.visualViewport?.offsetTop ?? 0, rect.top - height / 2 + rect.height / 2);
    outline.style.setProperty('--target-x', `${rect.left}px`);
    outline.style.setProperty('--target-y', `${rect.top}px`);
    outline.style.setProperty('--target-w', `${rect.width}px`);
    outline.style.setProperty('--target-h', `${rect.height}px`);
    sprite.style.setProperty('--sprite-x', `${x}px`);
    sprite.style.setProperty('--sprite-y', `${top}px`);
    sprite.style.setProperty('--sprite-size', `${size}px`);
    sprite.style.setProperty('--sprite-height', `${height}px`);
    return { x: x + size * 0.62, y: top + height * 0.56, tx: rect.left + rect.width / 2, ty: rect.top + rect.height / 2 };
  }

  function cancelFlash() {
    flash?.cancel();
    flash = undefined;
    visible(beam, false);
  }

  function playShot(points: ReturnType<typeof redraw>) {
    cancelFlash();
    if (!points || motion.matches) return;
    const dx = points.tx - points.x;
    const dy = points.ty - points.y;
    beam.style.setProperty('--beam-x', `${points.x}px`);
    beam.style.setProperty('--beam-y', `${points.y}px`);
    beam.style.setProperty('--beam-width', `${Math.hypot(dx, dy)}px`);
    beam.style.setProperty('--beam-angle', `${Math.atan2(dy, dx)}rad`);
    visible(scene, true);
    visible(outline, false);
    visible(beam, true);
    const animation = beam.animate([
      { transform: 'rotate(var(--beam-angle)) scaleX(0)', opacity: 0.6, offset: 0 },
      { transform: 'rotate(var(--beam-angle)) scaleX(1)', opacity: 1, offset: 0.25 },
      { transform: 'rotate(var(--beam-angle)) scaleX(1)', opacity: 0.8, offset: 0.55 },
      { transform: 'rotate(var(--beam-angle)) scaleX(1)', opacity: 0, offset: 1 },
    ], { duration: 470 });
    flash = animation;
    animation.onfinish = () => {
      if (flash !== animation) return;
      flash = undefined;
      visible(beam, false);
      redraw();
    };
  }

  async function locate(pattern: string, within?: Block): Promise<Aim | undefined> {
    const result = await editor.activeEditor?.doc?.query.match({
      select: { type: 'text', pattern, caseSensitive: true, wholeWord: true },
      within,
      require: 'any',
      limit: 2,
    });
    const match = result?.items[0];
    if (!result || result.items.length !== 1 || match?.matchKind !== 'text') return;
    const { start, end, story, coordinateSpace } = match.target;
    if (start.kind !== 'text' || end.kind !== 'text' || start.blockId !== end.blockId) return;
    return {
      target: { kind: 'text', story, coordinateSpace, segments: [{ blockId: start.blockId, range: { start: start.offset, end: end.offset } }] },
      selection: match.target,
      revision: result.evaluatedRevision,
      block: match.address,
    };
  }

  async function isProtected(shot: Aim) {
    const segment = shot.target.segments[0];
    const overlaps = (other: TextTarget['segments'][number]) => other.blockId === segment.blockId
      && other.range.start < segment.range.end && segment.range.start < other.range.end;
    if (comments?.items.some((item) => item.target?.segments.some(overlaps))) return true;
    if (changes?.items.some((item) => {
      const other = item.target;
      return other && 'segments' in other && other.coordinateSpace !== 'tracked' && other.segments?.some(overlaps);
    })) return true;
    const capture = await editor.activeEditor?.doc?.selection.extractOoxml({ at: shot.selection });
    if (!capture || capture.evaluatedRevision !== shot.revision) throw new Error('The passage changed');
    // Only fire through plain Word runs. Skip revision carriers and document boundaries.
    return capture.fragment.placement !== 'inline'
      || /<(?:[\w.-]+:)?(?:ins|del|delText|moveFrom|moveTo|rPrChange|commentRangeStart|commentRangeEnd|commentReference|fldChar|instrText|fldSimple|sdt|hyperlink|drawing|object|footnoteReference|endnoteReference|br|tab)(?=[\s/>])/i.test(capture.fragment.xml);
  }

  async function aim(next: number, followShot = false) {
    if (!active || firing || !options.available()) return;
    const request = ++generation;
    const current = () => active && request === generation;
    const proposal = proposals[next];
    const clause = clauses[next];
    const first = clause.shots.length === 0;
    if (next !== index) queued = false;
    index = next;
    if (!followShot) cancelFlash();
    aimed = undefined;
    reviewTarget = undefined;
    if (!flash) visible(scene, false);
    aiming = true;
    if (!followShot) message('');
    render();
    try {
      let target: Passage | undefined;
      let selection: Aim | undefined;
      while (first || clause.cursor < proposal.followUps.length) {
        const phrase = first ? proposal.before : proposal.followUps[clause.cursor];
        selection = await locate(phrase, clause.block);
        if (!current()) return;
        if (!selection) {
          message('This phrase changed or occurs more than once. Aim again or choose another passage.');
          return;
        }
        const protectedText = await isProtected(selection);
        if (!current()) return;
        if (!protectedText) {
          target = selection.target;
          break;
        }
        if (first) {
          message('The first phrase crosses protected markup. Choose another passage.');
          return;
        }
        clause.cursor++;
        selection = undefined;
      }
      if (!target) {
        message('Line cleared.');
        target = pendingShot(clause)?.anchor;
      }
      if (!target) return;
      const passage = target;
      const scroll = scrollQueue.then(async () => {
        if (!current()) return;
        const result = await ui.viewport.scrollIntoView({ target: passage, block: 'center', behavior: 'instant' });
        if (!current()) return;
        if (!result.success) {
          if (selection) message('This passage could not be shown. Aim again or choose another target.');
          return;
        }
        if (options.isPhone()) {
          const rect = ui.viewport.getRect({ target: passage }).rect;
          const availableBottom = dock.getBoundingClientRect().top - 12;
          if (rect && rect.bottom > availableBottom) {
            window.scrollBy({ top: rect.bottom - availableBottom, behavior: 'instant' });
          }
        }
        aimed = selection;
        if (!selection) reviewTarget = passage;
        redraw();
      });
      scrollQueue = scroll.catch(() => {});
      await scroll;
    } catch {
      if (current()) message('This target is unavailable. Choose another target.');
    } finally {
      if (request === generation) {
        aiming = false;
        render();
        if (queued) {
          queued = false;
          if (aimed) void fire();
        }
      }
    }
  }

  function step(direction: number) {
    void aim((index + direction + proposals.length) % proposals.length);
  }

  function close(restoreFocus = true) {
    queued = false;
    if (!active) return;
    if (firing) {
      closeAfterShot = restoreFocus;
      return;
    }
    active = false;
    generation++;
    aiming = false;
    aimed = undefined;
    reviewTarget = undefined;
    cancelFlash();
    audio.cancel();
    visible(scene, false);
    render();
    if (restoreFocus) toggle.focus({ preventScroll: true });
  }

  async function fire() {
    if (!active || !options.available() || closeAfterShot !== undefined) return;
    if (firing || aiming) {
      queued = true;
      return;
    }
    if (!aimed) {
      await aim(index);
      return;
    }
    audio.prepare();
    const selection = aimed;
    const proposal = proposals[index];
    const clause = clauses[index];
    const first = clause.shots.length === 0;
    const doc = editor.activeEditor?.doc;
    cancelFlash();
    const points = redraw();
    let fired = false;
    firing = true;
    render();
    options.onBusyChange();
    try {
      const mutation = { changeMode: 'tracked' as const, expectedRevision: selection.revision, author: { name: 'Redline Cat' } };
      const receipt = await (first
        ? doc?.replace({ target: selection.selection, text: proposal.after, replacementGranularity: 'range' }, mutation)
        : doc?.delete({ target: selection.selection, behavior: 'exact' }, mutation));
      aimed = undefined;
      if (!receipt?.success) {
        message('The passage changed before firing. Aim again to check the current text.');
        return;
      }
      if (receipt.appliedChangeMode !== 'tracked' || !receipt.trackedChangeRefs?.length) {
        message('A reviewable edit could not be confirmed. Check the document before continuing.');
        return;
      }
      const ids = receipt.trackedChangeRefs.map((ref) => ref.entityId);
      const anchor = receipt.trackedChangeRefs[0];
      const shot = { ids, anchor, pending: true, seen: false };
      refreshShot(shot);
      clause.shots.push(shot);
      clause.block = selection.block;
      if (!first) clause.cursor++;
      fired = true;
      reviewTarget = anchor;
      playShot(points);
      audio.play();
      message('Tracked change added.');
      options.onShot();
      options.onReview(ids, false);
    } catch {
      aimed = undefined;
      message('The edit could not be confirmed. Check the passage before trying again.');
    } finally {
      firing = false;
      render();
      options.onBusyChange();
      if (closeAfterShot !== undefined) {
        const restoreFocus = closeAfterShot;
        closeAfterShot = undefined;
        close(restoreFocus);
      } else if (fired) {
        if (document.activeElement === document.body || document.activeElement === fireButton) {
          (fireButton.disabled ? reviewButton : fireButton).focus({ preventScroll: true });
        }
        void aim(index, true);
      } else {
        queued = false;
      }
    }
  }

  toggle.addEventListener('click', () => {
    if (active) {
      close();
      return;
    }
    if (!options.available()) return;
    active = true;
    options.onStart();
    audio.prepare();
    sprite.src ||= catIcon;
    if (!options.isPhone()) railArtwork.src ||= '/art/cat-press.jpg';
    element<HTMLImageElement>('cat-dock-image').src ||= catIcon;
    message('');
    render();
    dock.focus({ preventScroll: true });
    void aim(index);
  }, listen);
  button('cat-previous').addEventListener('click', () => step(-1), listen);
  button('cat-next').addEventListener('click', () => step(1), listen);
  fireButton.addEventListener('click', () => void fire(), listen);
  soundButton.addEventListener('click', () => { audio.toggle(); render(); }, listen);
  button('cat-exit').addEventListener('click', () => close(), listen);
  reviewButton.addEventListener('click', () => {
    const shot = pendingShot(clauses[index]);
    if (!shot || aiming || firing) return;
    close();
    options.onReview(shot.ids, true);
  }, listen);
  document.addEventListener('keydown', (event) => {
    if (!active || !(event.target instanceof Node) || (!dock.contains(event.target) && event.target !== toggle)
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!['ArrowUp', 'ArrowDown', ' ', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    if (event.repeat) return;
    if (event.key === 'ArrowUp') step(-1);
    if (event.key === 'ArrowDown') step(1);
    if (event.key === ' ' && (event.target === toggle || event.target === fireButton || event.target === dock)) void fire();
    else if (event.key === ' ' && event.target instanceof HTMLButtonElement) event.target.click();
    if (event.key === 'Escape') close();
  }, listen);
  element('editor').addEventListener('focusin', () => { if (!firing) close(false); }, listen);
  // Keep the real editor scrollable; viewport updates only remeasure the painted target.
  const stopViewport = ui.viewport.observe(() => redraw());
  const stopChanges = ui.trackChanges.observe((snapshot) => {
    changes = snapshot;
    clauses.forEach((clause) => clause.shots.forEach(refreshShot));
    if (active) render();
  });
  const stopComments = ui.comments.observe((snapshot) => { comments = snapshot; });
  const dockSize = new ResizeObserver(() => {
    if (active) document.body.style.setProperty('--cat-dock-height', `${dock.offsetHeight}px`);
    redraw();
  });
  dockSize.observe(dock);
  window.visualViewport?.addEventListener('resize', redraw, listen);
  window.visualViewport?.addEventListener('scroll', redraw, listen);
  window.addEventListener('scroll', redraw, { ...listen, passive: true });

  render();
  return {
    get firing() { return firing; },
    refresh: render,
    close,
    destroy() {
      close(false);
      stopViewport();
      stopChanges();
      stopComments();
      dockSize.disconnect();
      audio.destroy();
      controller.abort();
      visible(toggle, false);
    },
  };
}
