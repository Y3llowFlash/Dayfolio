(() => {
  'use strict';
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const find = selector => document.querySelector(selector);
  const active = new Set();
  function animate(node, frames, duration = 170) {
    if (!node || preference.matches || !node.animate) return;
    const effect = node.animate(frames, {duration, easing:'cubic-bezier(.2,.7,.3,1)'});
    active.add(effect);
    effect.finished.then(() => active.delete(effect), () => active.delete(effect));
  }
  preference.addEventListener('change', () => {
    if (preference.matches) for (const effect of active) effect.cancel();
  });
  const reveal = (node, x = 0, y = 3) => animate(node, [
    {opacity:.65, translate:x + 'px ' + y + 'px'}, {opacity:1, translate:'0 0'}
  ]);
  const capacity = '.at-capacity .ledger-num, .wa-budget strong:last-child, .fr-pace summary small';
  const proposal = '.at-review span, .wa-proposal summary';
  function snapshot() {
    if (preference.matches) return null;
    const dial = find('#today-energy:not(.at-unset)');
    const needle = dial?.querySelector('.at-needle');
    let angle = dial ? (Number(dial.getAttribute('aria-valuenow')) - 1) * 37.5 : null;
    if (needle && needle.getAnimations().length) {
      const transform = getComputedStyle(needle).transform;
      if (transform !== 'none') {
        const matrix = new DOMMatrix(transform);
        angle += Math.atan2(matrix.b, matrix.a) * 180 / Math.PI;
      }
    }
    return {
      view:find('#workspace').dataset.view,
      theme:document.documentElement.dataset.theme,
      angle,
      date:find('.wa-selected[data-date], .wa-selected [data-date], .at-selected')?.dataset,
      period:find('.wa-switch [aria-pressed=true]')?.dataset.fs,
      capacity:find(capacity)?.textContent,
      proposal:find(proposal)?.textContent
    };
  }
  function finish(before) {
    if (!before?.view || preference.matches) return;
    const workspace = find('#workspace');
    if (workspace.dataset.view !== before.view) {
      reveal(workspace);
      return;
    }
    if (before.theme !== document.documentElement.dataset.theme) reveal(find('#theme-toggle'));
    const dial = find('#today-energy:not(.at-unset)');
    if (dial) {
      const angle = (Number(dial.getAttribute('aria-valuenow')) - 1) * 37.5;
      if (before.angle === null) reveal(dial.querySelector('.at-needle'));
      else if (Math.abs(angle - before.angle) > .1) animate(dial.querySelector('.at-needle'), [
        {transform:'rotate(' + (before.angle - angle) + 'deg)'}, {transform:'rotate(0deg)'}
      ], 200);
    }
    if (before.capacity !== find(capacity)?.textContent) reveal(find(capacity));
    if (before.proposal !== find(proposal)?.textContent) reveal(find(proposal));
    const date = find('.wa-selected[data-date], .wa-selected [data-date], .at-selected')?.dataset;
    const day = date?.date || date?.planDate;
    const previousDay = before.date?.date || before.date?.planDate;
    if (day !== previousDay || before.period !== find('.wa-switch [aria-pressed=true]')?.dataset.fs) {
      reveal(find('.wa-days, .wa-month, .at-days'), day < previousDay ? -5 : 5, 0);
    }
  }
  document.addEventListener('click', event => {
    const control = event.target.closest('[data-done], [data-fs="toggle"]');
    if (!control || preference.matches) return;
    const id = CSS.escape(control.dataset.done || control.dataset.id);
    queueMicrotask(() => {
      // Native click dispatch may checkpoint microtasks before the bubbling handlers.
      requestAnimationFrame(() => {
        const changed = find('[data-done="' + id + '"], [data-fs="toggle"][data-id="' + id + '"]');
        reveal(changed || find('.fr-actions, #notice'));
      });
    });
  }, true);
  globalThis.FolioMotion = {snapshot, finish};
})();
