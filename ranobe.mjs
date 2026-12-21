export function createRanobeViews({ main, escape, poster, searchInput, matchFields, quantity,
  outbound, navigate, isTelegramCatalog, sectionHref, crumbs }) {
  const filters = { query: '', part: '', minimum: '', tags: [] };

  function href(book) {
    const path = book ? `ranobe/${book.id}/` : 'ranobe/';
    return isTelegramCatalog ? sectionHref(path) : path;
  }

  function search() {
    return searchInput('ranobe-search', filters.query, 'Пошук ранобе', 'Назва ранобе або тема');
  }

  function caption(book) {
    return book.parts.map((part, index) => {
      const count = quantity(part.count, 'том', 'томи', 'томів');
      return index === 0 ? count : `${part.title} · ${count}`;
    }).join(' / ');
  }

  function results(items) {
    return items.filter(book => {
      if (!filters.tags.every(tag => book.tags.includes(tag))) return false;
      if (!book.parts.some(part => (!filters.part || filters.part === part.title) &&
        part.count >= Number(filters.minimum))) return false;
      if (!filters.query.trim()) return true;
      const fields = [book.title, ...book.names, ...book.tags].map(value => ({ value }));
      const { exact, similar } = matchFields(fields, filters.query);
      return exact.length || similar.length;
    }).sort((a, b) => b.teamPublishedOn.localeCompare(a.teamPublishedOn))
      .map(book => ({ book }));
  }

  function card({ book }) {
    return `<article class="anime-card"><a href="${href(book)}">
      ${poster(book, book.title)}
      <div class="card-body"><h3 class="card-title">${escape(book.title)}</h3>
      <p class="card-season">${escape(caption(book))}</p></div></a></article>`;
  }

  function tagsHtml(tags) {
    return tags.map(tag => `<button class="chip" type="button" data-tag="${escape(tag)}"
      aria-pressed="${filters.tags.includes(tag)}">${escape(tag)}</button>`).join('');
  }

  function reset(tags = []) {
    Object.assign(filters, { query: '', part: '', minimum: '', tags });
  }

  function catalog(items) {
    const tags = [...new Set(items.flatMap(book => book.tags))].sort((a, b) => a.localeCompare(b, 'uk'));
    const parts = [...new Set(items.flatMap(book => book.parts.map(part => part.title)))];
    main.innerHTML = `<section class="catalog ranobe-catalog"><div class="shell">
      <h1>Ранобе українською</h1>
      <div class="catalog-toolbar">${search()}
        <div class="catalog-facets">
          <label class="facet-select">Частина<select name="part"><option value="">Усі</option>
            ${parts.map(title => `<option>${escape(title)}</option>`).join('')}</select></label>
          <label class="facet-select">Томів у частині<select name="minimum"><option value="">Усі</option>
            <option value="5">Від 5</option><option value="10">Від 10</option></select></label>
        </div>
      </div>
      <div class="chips" role="group" aria-label="Жанри й теми">${tagsHtml(tags)}
        <button class="chip" type="button" data-reset>Скинути фільтри</button></div>
      <div class="section-heading"><h2>Ранобе</h2><span role="status"></span></div>
      <div id="ranobe-results"></div></div></section>`;

    function update() {
      const matches = results(items);
      main.querySelector('[role="status"]').textContent = quantity(matches.length, 'назва', 'назви', 'назв');
      main.querySelector('#ranobe-results').innerHTML = matches.length
        ? `<div class="card-grid">${matches.map(card).join('')}</div>`
        : '<p class="empty-state">Ранобе не знайдено. Зміни запит або скинь фільтри.</p>';
    }
    main.querySelector('#ranobe-search').addEventListener('input', event => {
      filters.query = event.target.value;
      update();
    });
    for (const select of main.querySelectorAll('select')) {
      select.value = filters[select.name];
      select.addEventListener('change', () => {
        filters[select.name] = select.value;
        update();
      });
    }
    for (const button of main.querySelectorAll('[data-tag]')) {
      button.addEventListener('click', () => {
        const tag = button.dataset.tag;
        filters.tags = filters.tags.includes(tag) ? filters.tags.filter(value => value !== tag) : [...filters.tags, tag];
        button.setAttribute('aria-pressed', String(filters.tags.includes(tag)));
        update();
      });
    }
    main.querySelector('[data-reset]').addEventListener('click', () => {
      reset();
      catalog(items);
      main.querySelector('#ranobe-search').focus();
    });
    update();
  }

  function detail(book, container) {
    const links = new Map(book.parts.map(part => [part.url, part.title]));
    const size = book.title.length > 80 ? 'small' : book.title.length > 45 ? 'medium' : 'default';
    container.innerHTML = `<section class="detail"><div class="shell">
      ${crumbs('Ранобе', book.title, href())}
      <div class="detail-intro"><div class="detail-cover">
        ${poster(book, book.title, { loading: 'eager', priority: true, slot: 'detail' })}</div>
        <div class="detail-copy"><h1 data-title-size="${size}">${escape(book.title)}</h1>
          <p class="description">${escape(book.description)}</p>
          <div class="chips">${tagsHtml(book.tags)}</div>
          <dl class="credit-list">${book.parts.map(part =>
            `<div><dt>${escape(part.title)}</dt><dd>${part.count === 1 ? 'Том 1' : `Томи 1–${part.count}`}</dd></div>`).join('')}</dl>
          <div class="release-links">${[...links].map(([url, title]) =>
            outbound(url, links.size === 1 ? 'Томи в Telegram' : escape(title))).join('')}
            ${outbound(book.source, 'Допис про реліз')}</div>
        </div>
      </div></div></section>`;
    container.querySelectorAll('[data-tag]').forEach(button => button.addEventListener('click', () => {
      reset([button.dataset.tag]);
      navigate(href());
    }));
  }

  return { href, search, filters, results, caption, catalog, detail };
}
