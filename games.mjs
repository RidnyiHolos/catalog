export const gameFormats = { interface: 'Інтерфейс', sub: 'Субтитри', dub: 'Озвучення', textures: 'Текстури' };

export function createGameViews({ main, escape, poster, searchInput, matchFields, quantity, icon,
  creditGroups, releaseLinks, outbound, navigate, isTelegramCatalog, sectionHref, crumbs }) {
  const filters = { query: '', platform: '', year: '', format: '', tags: [] };

  function search() {
    return searchInput('game-search', filters.query, 'Пошук ігор', 'Назва гри або видання');
  }

  function href(game, edition) {
    const path = ['games', game?.id, edition?.id].filter(Boolean).join('/') + '/';
    return isTelegramCatalog ? sectionHref(path) : path;
  }

  function card(game, edition, work = false) {
    const heading = work ? 'h4' : 'h3';
    const formats = edition ? edition.formats : [...new Set(game.editions.flatMap(item => item.formats))];
    return `<article class="anime-card${work ? ' work-card' : ''}"><a href="${href(game, edition)}">
      ${poster(edition?.poster ? edition : game, game.title, { formats: formats.filter(key => ['sub', 'dub'].includes(key)) })}
      <div class="card-body"><${heading} class="card-title">${escape(game.title)}</${heading}>
        ${edition ? `<p class="card-release">${escape(edition.title)}</p>` : ''}
        <p class="card-subtitle">${formats.map(key => gameFormats[key]).join(' · ')}</p>
      </div></a></article>`;
  }

  function select(key, label, values) {
    const options = [...new Set(values)].map(value =>
      `<option value="${escape(value)}"${filters[key] === String(value) ? ' selected' : ''}>${escape(value)}</option>`);
    return `<label class="facet-select"><span>${label}</span><select name="${key}">
      <option value="">Усі</option>${options.join('')}</select></label>`;
  }

  function results(items) {
    const output = [];
    for (const game of items) {
      if (!filters.tags.every(tag => game.tags.includes(tag))) continue;
      const matches = game.editions.filter(item => {
        if (filters.platform && !item.platforms.includes(filters.platform)) return false;
        if (filters.year && String(item.year) !== filters.year) return false;
        if (filters.format && !item.formats.some(key => gameFormats[key] === filters.format)) return false;
        if (!filters.query.trim()) return true;
        const fields = [game.title, ...game.names, item.title, `${game.title} ${item.title}`];
        const found = matchFields(fields.map(value => ({ value })), filters.query);
        return found.exact.length || found.similar.length;
      });
      if (!matches.length) continue;
      const selected = game.editions.length > 1 && matches.length === 1 ? matches[0] : undefined;
      output.push({ game: { ...game, editions: matches }, edition: selected });
    }
    return output;
  }

  function catalog(items) {
    const editions = items.flatMap(game => game.editions);
    const tags = [...new Set(items.flatMap(game => game.tags))].sort((a, b) => a.localeCompare(b, 'uk'));
    main.innerHTML = `<section class="catalog game-catalog"><div class="shell">
      <h1>Українізатори ігор</h1>
      <div class="catalog-toolbar">
        ${search()}
        <div class="catalog-facets">
          ${select('platform', 'Платформа', editions.flatMap(item => item.platforms))}
          ${select('year', 'Рік виходу', editions.map(item => item.year).sort((a, b) => b - a))}
          ${select('format', 'Локалізація', editions.flatMap(item => item.formats.map(key => gameFormats[key])))}
        </div>
      </div>
      <div class="chips" role="group" aria-label="Жанри й теми">${tags.map(tag =>
        `<button type="button" class="chip" data-tag="${escape(tag)}" aria-pressed="${filters.tags.includes(tag)}">${escape(tag)}</button>`).join('')}
        <button type="button" class="chip" data-reset>Скинути фільтри</button>
      </div>
      <div class="section-heading"><h2>Ігри</h2><span role="status"></span></div>
      <div id="game-results"></div></div></section>`;

    function update() {
      const matches = results(items);
      main.querySelector('[role="status"]').textContent = quantity(matches.length, 'гра', 'гри', 'ігор');
      main.querySelector('#game-results').innerHTML = matches.length
        ? `<div class="card-grid">${matches.map(({ game, edition }) => card(game, edition)).join('')}</div>`
        : '<p class="empty-state">Ігор не знайдено. Зміни запит або скинь фільтри.</p>';
    }
    main.querySelector('#game-search').addEventListener('input', event => {
      filters.query = event.target.value;
      update();
    });
    main.querySelectorAll('select').forEach(select => select.addEventListener('change', () => {
      filters[select.name] = select.value;
      update();
    }));
    main.querySelectorAll('[data-tag]').forEach(button => button.addEventListener('click', () => {
      const tag = button.dataset.tag;
      filters.tags = filters.tags.includes(tag) ? filters.tags.filter(value => value !== tag) : [...filters.tags, tag];
      button.setAttribute('aria-pressed', String(filters.tags.includes(tag)));
      update();
    }));
    main.querySelector('[data-reset]').addEventListener('click', () => {
      Object.assign(filters, { query: '', platform: '', year: '', format: '', tags: [] });
      catalog(items);
      main.querySelector('#game-search').focus();
    });
    update();
  }

  function editionView(game, item, active) {
    return `<article class="release release-tile" id="release-${item.id}" tabindex="-1"${active ? ' data-active="true"' : ''}>
      <div class="release-head"><div><h3>${escape(item.title)} · ${item.year}</h3>
        <p class="release-name">${item.platforms.map(escape).join(', ')}${item.version ? ` · Українізатор ${escape(item.version)}` : ''}</p>
      </div><a class="release-permalink" href="${href(game, item)}" aria-label="Посилання на видання">${icon('link')}</a></div>
      <div class="release-localization">${item.formats.map(key =>
        `<span class="localization-badge localization-${key === 'dub' ? 'dub' : 'sub'}">${gameFormats[key]}</span>`).join('')}</div>
      <strong>Завантажити українізатор</strong>
      ${releaseLinks(item)}
      ${item.notes ? `<p>${escape(item.notes)}</p>` : ''}
      <div class="chips">${item.sources.map(url => outbound(url, 'Допис про реліз', 'class="chip"')).join('')}
        ${item.supportUrl ? outbound(item.supportUrl, 'Підтримати проєкт', 'class="chip"') : ''}</div>
      ${item.credits.length ? `<dl class="credit-list">${creditGroups(item.credits)}</dl>` : ''}
    </article>`;
  }

  function detail(game, active, container = main) {
    container.innerHTML = `<section class="detail game-detail"><div class="shell">
      ${crumbs('Українізатори ігор', game.title, href())}
      <div class="detail-intro"><div class="detail-cover">${poster(active?.poster ? active : game, game.title, { loading: 'eager', priority: true, slot: 'detail' })}</div>
      <div class="detail-copy"><h1>${escape(game.title)}</h1><p class="description">${escape(game.description)}</p>
        <div class="chips">${game.tags.map(tag => `<button class="chip" data-tag="${escape(tag)}">${escape(tag)}</button>`).join('')}</div>
        <h2 class="sr-only">Видання</h2>
        <div class="release-list">${game.editions.map(item => editionView(game, item, active === item)).join('')}</div>
      </div></div></div></section>`;
    container.querySelectorAll('[data-tag]').forEach(button => button.addEventListener('click', () => {
      Object.assign(filters, { query: '', platform: '', year: '', format: '', tags: [button.dataset.tag] });
      navigate(href());
    }));
  }

  return { card, catalog, detail, results, href, search, filters };
}
