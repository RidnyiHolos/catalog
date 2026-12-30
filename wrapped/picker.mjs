export const pickerMarkup = `
  <dialog class="wr-dialog wr-art-picker" data-art-picker aria-labelledby="wr-art-heading">
    <div class="wr-line">
      <div><h2 id="wr-art-heading">Обрати тайтли</h2><p data-context></p></div>
      <button data-close aria-label="Закрити">✕</button>
    </div>
    <div class="wr-slots" role="group" aria-label="Порядок на картці"></div>
    <div class="wr-art-current">
      <button data-move="-1" aria-label="Перемістити ліворуч">←</button>
      <strong aria-live="polite"></strong>
      <button data-move="1" aria-label="Перемістити праворуч">→</button>
    </div>
    <label for="wr-art-search">Обери місце вгорі, потім тайтл для заміни</label>
    <input id="wr-art-search" type="search" placeholder="Пошук за назвою" autocomplete="off" aria-label="Знайти тайтл">
    <div class="wr-art-grid" role="group" aria-label="Доступні тайтли"></div>
    <div class="wr-line">
      <button data-auto>Автодобірка</button>
      <button class="wr-action" data-apply>Застосувати</button>
    </div>
  </dialog>`;

export function setupPicker(dialog, esc, normalize, byAnime) {
  const get = selector => dialog.querySelector(selector);
  const search = get('input');
  const slots = get('.wr-slots');
  const grid = get('.wr-art-grid');
  const apply = get('[data-apply]');
  const current = get('.wr-art-current strong');
  const poster = (item, lazy = false) => item.url
    ? '<img ' + (lazy ? 'loading="lazy" ' : '') + 'src="' + esc(item.url) + '" alt="">'
    : '<span class="wr-no-art">РГ</span>';
  return ({ label, items, selected, onApply }) => {
    const initial = items.slice(0, 5);
    let draft = selected.slice();
    let active = 0;
    // Keep the grid still while replacing several posters. Offer new ones first.
    const gallery = [...items.filter(item => !draft.includes(item)), ...draft];
    const index = gallery.map(item => {
      const title = byAnime.get(item.titleId);
      return [item.name, title?.originalTitle, ...(title?.names ?? [])].filter(Boolean).map(normalize);
    });
    function highlight() {
      for (const b of grid.querySelectorAll('[data-choice]')) {
        const pos = draft.indexOf(gallery[+b.dataset.choice]);
        b.setAttribute('aria-pressed', String(pos >= 0));
        b.querySelector('b').textContent = pos >= 0 ? pos + 1 : '';
      }
    }
    function renderSlots() {
      slots.innerHTML = draft.map((item, i) => `<button data-slot="${i}" aria-pressed="${active === i}"
        title="${esc(item.name)}" aria-label="Місце ${i + 1}. ${esc(item.name)}">${poster(item)}<b>${i + 1}</b></button>`).join('');
      current.textContent = (active + 1) + ' · ' + draft[active].name;
      current.title = draft[active].name;
      get('[data-move="-1"]').disabled = active === 0;
      get('[data-move="1"]').disabled = active === draft.length - 1;
      highlight();
    }
    function renderGrid() {
      const query = normalize(search.value);
      grid.innerHTML = gallery.map((item, i) => !query || index[i].some(s => s.includes(query))
        ? `<button data-choice="${i}" title="${esc(item.name)}">${poster(item, true)}<b></b><span>${esc(item.name)}</span></button>`
        : '').join('') || '<p>Нічого не знайдено. Спробуй іншу назву.</p>';
      grid.scrollTop = 0;
      highlight();
    }
    slots.onclick = event => {
      const button = event.target.closest('[data-slot]');
      if (!button) return;
      active = +button.dataset.slot;
      renderSlots();
      slots.children[active].focus({ preventScroll: true });
    };
    for (const button of dialog.querySelectorAll('[data-move]')) {
      button.onclick = () => {
        const next = active + Number(button.dataset.move);
        [draft[active], draft[next]] = [draft[next], draft[active]];
        active = next;
        renderSlots();
      };
    }
    grid.onclick = event => {
      const button = event.target.closest('[data-choice]');
      if (!button) return;
      const item = gallery[+button.dataset.choice];
      const previous = draft.indexOf(item);
      if (previous >= 0) draft[previous] = draft[active];
      draft[active] = item;
      active = (active + 1) % draft.length;
      renderSlots();
      if (search.value) {
        search.value = '';
        renderGrid();
      }
    };
    search.oninput = renderGrid;
    search.onkeydown = event => {
      if (event.key === 'Enter') grid.querySelector('button')?.click();
    };
    get('[data-auto]').onclick = () => {
      draft = initial.slice();
      active = 0;
      search.value = '';
      renderSlots();
      renderGrid();
    };
    apply.onclick = () => {
      dialog.close();
      onApply(draft);
    };
    get('[data-context]').textContent = label;
    search.placeholder = 'Пошук за назвою (' + items.length + ')';
    search.value = '';
    renderSlots();
    renderGrid();
    dialog.showModal();
    dialog.scrollTop = grid.scrollTop = 0;
    if (matchMedia('(pointer: fine)').matches && innerWidth > 620) search.focus();
  };
}
