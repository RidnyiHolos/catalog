import { animePath, cover, escape, localizationNames, posterSizes, posterSrcset, releaseLocalization } from './anime-page.mjs';
import { matchFields, normalize } from './search.mjs';
import { createGameViews } from './games.mjs';
import { createRanobeViews } from './ranobe.mjs';

const main = document.querySelector('main');
const siteRoot = new URL('./', import.meta.url);
const isTelegramCatalog = document.documentElement.hasAttribute('data-telegram-catalog');
const desktop = window.matchMedia('(min-width: 981px)');
const telegramRoot = new URL('telegram/', siteRoot);
const telegram = isTelegramCatalog && window.Telegram?.WebApp?.platform !== 'unknown'
  ? window.Telegram?.WebApp
  : undefined;
const base = document.querySelector('base');
if (base) base.href = siteRoot.href;
const roleNames = {
  organization: 'Організація проєкту', direction: 'Контроль озвучення',
  technical: 'Технічна робота', testing: 'Тестування', loader: 'Автор завантажувача модів',
  translation: 'Переклад', voice: 'Озвучення', sound: 'Робота зі звуком',
  editing: 'Редактура', poster: 'Постер',
  subtitles: 'Субтитри', timing: 'Таймінг', adaptation: 'Адаптація',
};
const profileRoleNames = { translation: 'Перекладач', editing: 'Редактор' };
const primaryProfileRoles = ['voice', 'sound', 'translation'];
const statusNames = { member: 'Учасник команди', invited: 'Запрошені' };
const teamSortNames = {
  'works-desc': 'Найбільше робіт', 'works-asc': 'Найменше робіт', name: 'За ніком (А–Я)', 'name-desc': 'За ніком (Я–А)',
};
const kindNames = { season: 'Сезон', movie: 'Фільм', ova: 'OVA', special: 'Спецвипуск', other: 'Реліз' };
const premiereSeasonNames = { winter: 'Зима', spring: 'Весна', summer: 'Літо', fall: 'Осінь' };
const premiereSeasons = Object.keys(premiereSeasonNames);
const premiereDate = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const collator = new Intl.Collator('uk', { numeric: true });
const plural = new Intl.PluralRules('uk');
const pageSize = 24;
const browse = { query: '', kind: '', localization: '', year: '', season: '', tags: [], count: pageSize, teamQuery: '', status: 'member', teamSort: 'works-desc', teamRole: '' };
const reconnectUrl = new URL(location.href);
const reconnecting = reconnectUrl.searchParams.has('rh-reconnect');
if (reconnecting) {
  reconnectUrl.searchParams.delete('rh-reconnect');
  const { catalogBrowse, ...state } = history.state ?? {};
  Object.assign(browse, catalogBrowse);
  history.replaceState(state, '', reconnectUrl);
}

let data;
const servedSavedPage = document.documentElement.hasAttribute('data-offline');
let offline = !navigator.onLine && document.documentElement.hasAttribute('data-cached-shell');
const usingSavedCatalog = offline || servedSavedPage;
const posterRetries = new WeakMap();
let byAnime;
let animeRedirects;
let byPerson;
let workByPerson;
const ranobe = createRanobeViews({ main, escape, poster, searchInput, matchFields, quantity,
  outbound, navigate, isTelegramCatalog, sectionHref, crumbs });
const games = createGameViews({ main, escape, poster, searchInput, matchFields, quantity, icon,
  creditGroups, releaseLinks, outbound, navigate, isTelegramCatalog, sectionHref, crumbs });
let searchFields;
let catalogTransition;

function quantity(value, one, few, many) {
  return `${value} ${{ one, few, many }[plural.select(value)] ?? many}`;
}

function publicUrl(value) {
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    return '';
  }
  return '';
}

function outbound(url, label, extra = '') {
  const href = publicUrl(url);
  return href ? `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer" ${extra}>${label}</a>` : '';
}

function icon(name) {
  const icons = {
    back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
    search: '<circle cx="10.8" cy="10.8" r="5.8"/><path d="m15 15 4.5 4.5"/>',
    link: '<path d="M13.5 7.5 15 6a3.5 3.5 0 0 1 5 5l-3 3a3.5 3.5 0 0 1-5 0m-1.5 2.5L9 18a3.5 3.5 0 0 1-5-5l3-3a3.5 3.5 0 0 1 5 0"/>',
    play: '<path d="m9 6 10 6-10 6z"/>',
  };
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}

function animeHref(anime, release) {
  const path = animePath(anime, release);
  return isTelegramCatalog ? `./telegram/#/${path}` : path;
}

function personHref(person) {
  return sectionHref(`person/${person.id}`);
}

function sectionHref(section = '') {
  return `${isTelegramCatalog ? './telegram/' : './'}#/${section}`;
}

function groupBy(items, keyFor) {
  const groups = new Map();
  for (const item of items) {
    const key = keyFor(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

function poster(item, title, { loading = 'lazy', priority = false, slot = 'card', formats = [] } = {}) {
  const { poster: ref, posterHasWordmark } = item;
  const theme = [...title].reduce((hash, char) => (hash + char.codePointAt(0)) % 4, 0);
  const source = ref ? `./${escape(ref)}` : '';
  const srcset = posterSrcset(item);
  const responsive = srcset ? `srcset="${escape(srcset)}"` : '';
  const image = source ? `<img class="poster-image" data-poster-src="${source}" data-poster-srcset="${escape(srcset)}" sizes="${posterSizes[slot]}" ${offline ? 'hidden' : `src="${source}" ${responsive}`} alt="" loading="${loading}" decoding="async"${priority ? ' fetchpriority="high"' : ''}>` : '';
  const markers = formats.map(format => {
    const label = localizationNames[format];
    return `<span class="poster-marker poster-marker-${format}" role="img" aria-label="${label}" title="${label}"></span>`;
  }).join('');
  return `<div class="poster poster-tone-${theme}${posterHasWordmark ? ' poster-with-wordmark' : ''}"><div class="poster-placeholder" aria-hidden="true"><span>${escape(title)}</span></div>${image}${markers ? `<div class="poster-localization">${markers}</div>` : ''}</div>`;
}

function releaseHeading(release) {
  const match = /^season-(\d+)(?:-part-(\d+))?$/u.exec(release.id);
  if (release.kind === 'season' && match) {
    const label = release.seasonNumber ? `Сезон ${release.seasonNumber}` : `Сезон ${match[1]}${match[2] ? `, частина ${match[2]}` : ''}`;
    const name = /^(?:сезон\s+\d+(?:,\s*частина\s+\d+)?|\d+\s+сезон)$/iu.test(release.title) ? '' : release.title;
    return { label, name };
  }
  const movieNumber = /^movie-(\d+)$/u.exec(release.id);
  const label = release.kind === 'movie' && movieNumber ? `Фільм ${movieNumber[1]}` : kindNames[release.kind];
  const name = release.title.replace(/^(?:Фільм|OVA)\s*(?:\d+)?(?:[.·:–—-]\s*|$)/iu, '').trim();
  return { label, name: normalize(name) === normalize(label) ? '' : name };
}

function localizationBadges(release) {
  const formats = releaseLocalization(release);
  const visibleFormats = formats.length ? formats : ['unknown'];
  const badges = visibleFormats.map(format =>
    `<span class="localization-badge localization-${format}">${localizationNames[format]}</span>`).join('');
  return `<div class="release-localization" role="group" aria-label="Тип локалізації">${badges}</div>`;
}

function cardFormats(anime, release) {
  return release ? releaseLocalization(release) : [...new Set(anime.releases.flatMap(releaseLocalization))];
}

function animeCard(anime, release, work = false, index = Infinity) {
  const isMovie = release?.kind === 'movie';
  const hasDateFilter = browse.year || browse.season;
  const featured = (isMovie || ((work || hasDateFilter) && release?.poster)) ? release : cover(anime);
  const cardRelease = release ?? (anime.releases.length === 1 ? anime.releases[0] : null);
  const season = Number(/^season-(\d+)/u.exec(cardRelease?.id ?? '')?.[1]);
  const laterSeason = cardRelease?.kind === 'season' && season > 1;
  const info = work || laterSeason ? releaseHeading(cardRelease) : null;
  const releaseCaption = info && [info.label, info.name].filter(Boolean).join(' · ');
  const formats = cardFormats(anime, cardRelease);
  return `<article class="anime-card${work ? ' work-card' : ''}"><a href="${animeHref(anime, release)}">
    ${poster(featured, isMovie ? release.title : anime.title, { loading: index < 4 ? 'eager' : 'lazy', priority: index === 0, formats })}
    <div class="card-body">
      <${work ? 'h4' : 'h3'} class="card-title">${escape(anime.title)}</${work ? 'h4' : 'h3'}>
      ${anime.originalTitle ? `<p class="card-subtitle" dir="auto">${escape(anime.originalTitle)}</p>` : ''}
      ${releaseCaption ? `<p class="${work ? 'card-release' : 'card-season'}">${escape(releaseCaption)}</p>` : ''}
    </div></a></article>`;
}

function fieldsFor(anime) {
  const entry = (value, weight, release) => ({ value, weight, anime, release });
  return [entry(anime.title, 4), ...anime.names.map(name => entry(name, 3)),
    ...(anime.originalTitle ? [entry(anime.originalTitle, 4)] : []),
    ...(anime.tags ?? []).map(tag => entry(tag, 1)),
    ...anime.releases.flatMap(release => {
      const premiere = release.premiere ?? {};
      const premiereFields = premiere.year ? [entry(String(premiere.year), 2, release)] : [];
      if (premiere.season) {
        const season = premiereSeasonNames[premiere.season];
        premiereFields.push(entry(season, 2, release), entry(`${season} ${premiere.year}`, 3, release),
          entry(`${premiere.year} ${season}`, 3, release));
      }
      const fields = [entry(`${anime.title} ${release.title}`, 5, release), ...premiereFields,
        ...(release.names ?? []).map(name => entry(name, 5, release))];
      if (!(release.title === anime.title || /^(сезон\s+\d+|\d+\s+сезон|сезон|реліз|фільм|ova)$/iu.test(release.title))) {
        fields.push(entry(release.title, 5, release));
      }
      return fields;
    })];
}

function releaseMatches(release) {
  return (!browse.kind || release.kind === browse.kind) &&
    (!browse.localization || releaseLocalization(release).includes(browse.localization)) &&
    (!browse.year || release.premiere?.year === Number(browse.year)) &&
    (!browse.season || release.premiere?.season === browse.season);
}

function animeMatchesTags(anime) {
  const tags = anime.tags ?? [];
  return browse.tags.every(selected => tags.includes(selected));
}

function matchingReleases(anime) {
  if (!animeMatchesTags(anime)) return [];
  return anime.releases.filter(releaseMatches);
}

function byTeamPublication(a, b) {
  return (b.teamPublishedOn ?? '').localeCompare(a.teamPublishedOn ?? '');
}

function premierePeriod(release) {
  const premiere = release.premiere;
  return premiere ? premiere.year * (premiereSeasons.length + 1) + premiereSeasons.indexOf(premiere.season) : 0;
}

function sortContributorWorks(works, currentPeriod) {
  works.sort((a, b) => {
    const first = premierePeriod(a.release);
    const second = premierePeriod(b.release);
    const upcoming = Number(first > currentPeriod) - Number(second > currentPeriod);
    return upcoming || (first > currentPeriod ? first - second : second - first) ||
      collator.compare(a.anime.title, b.anime.title) || collator.compare(a.release.title, b.release.title);
  });
}

function tagFilters() {
  const tags = [...new Set(data.anime.flatMap(anime => anime.tags ?? []))].sort(collator.compare);
  if (!tags.length) return '';
  return `<div class="tag-picker">
    <details class="tag-filters"><summary data-tag-label>${tagFilterLabel()}</summary><div class="tag-filter-list">${tags.map(tag =>
      `<label><input type="checkbox" data-tag-filter="${escape(tag)}"${browse.tags.includes(tag) ? ' checked' : ''}><span>${escape(tag)}</span></label>`).join('')}</div></details>
    <button class="tag-filter-open" type="button" aria-haspopup="dialog" aria-controls="tag-dialog" data-tag-label>${tagFilterLabel()}</button>
    <dialog class="tag-dialog" id="tag-dialog" aria-labelledby="tag-dialog-title">
      <header class="tag-dialog-header"><h2 id="tag-dialog-title">Теми</h2>
        <form method="dialog"><button type="submit" autofocus>Готово</button></form>
      </header>
    </dialog>
  </div>`;
}

function tagFilterLabel() {
  return browse.tags.length ? `Теми · ${browse.tags.length}` : 'Теми';
}

function premiereFilters() {
  const years = [...new Set(data.anime.flatMap(anime => anime.releases.map(release => release.premiere?.year).filter(Boolean)))].sort((a, b) => b - a);
  const seasons = Object.entries(premiereSeasonNames);
  return `<label class="facet-select"><span>Рік</span><select id="catalog-year" aria-label="Рік виходу"><option value="">Усі</option>${years.map(year => `<option value="${year}"${String(year) === String(browse.year) ? ' selected' : ''}>${year}</option>`).join('')}</select></label>
    <label class="facet-select"><span>Сезон</span><select id="catalog-season" aria-label="Сезон виходу"><option value="">Усі</option>${seasons.map(([key, name]) => `<option value="${key}"${key === browse.season ? ' selected' : ''}>${name}</option>`).join('')}</select></label>`;
}

function searchInput(id, value, label, placeholder) {
  return `<label class="search-box" for="${id}">${icon('search')}<span class="sr-only">${label}</span>
    <input id="${id}" type="search" autocomplete="off" maxlength="140" value="${escape(value)}" placeholder="${placeholder}"></label>`;
}

function filterButtons(group, value, choices, filterGroup = group) {
  return `<div class="filters" data-filter-group="${escape(filterGroup)}" role="group" aria-label="${group}">${choices.map(([key, label]) =>
    `<button type="button" data-filter="${key}" aria-pressed="${value === key}">${label}</button>`).join('')}</div>`;
}

function setFilter(active, filterGroup) {
  const selector = filterGroup ? `[data-filter-group="${CSS.escape(filterGroup)}"] [data-filter]` : '[data-filter]';
  for (const button of main.querySelectorAll(selector)) {
    button.setAttribute('aria-pressed', String(button.dataset.filter === active));
  }
}

function distinctAnime(matches) {
  const seen = new Set();
  return matches.filter(({ anime }) => {
    if (seen.has(anime.id)) return false;
    seen.add(anime.id);
    return true;
  });
}

function animeResults() {
  const dateFiltered = browse.year || browse.season;
  const selected = ({ anime, release }) => release ? releaseMatches(release) && animeMatchesTags(anime) : matchingReleases(anime).length > 0;
  const query = normalize(browse.query);
  const dateQuery = /^(?:\d{4}|(?:зима|весна|літо|осінь)(?: \d{4})?|\d{4} (?:зима|весна|літо|осінь))$/u.test(query);
  const matches = query ? matchFields(searchFields.filter(selected), query) : null;
  const catalogEntry = entry => {
    const { anime, release } = entry;
    const latest = release ?? matchingReleases(anime).sort(byTeamPublication)[0];
    return { ...entry, release: dateFiltered || browse.localization ? (release ?? latest) : release, teamPublishedOn: latest?.teamPublishedOn };
  };
  const byCatalogOrder = (a, b) => byTeamPublication(a, b) || collator.compare(a.anime.title, b.anime.title);
  if (matches && dateQuery) matches.exact.sort((a, b) => byTeamPublication(a.release ?? {}, b.release ?? {}));
  const direct = (matches ? distinctAnime(matches.exact) : data.anime.map(anime => ({ anime })).filter(selected)).map(catalogEntry);
  if (!matches || dateQuery) direct.sort(byCatalogOrder);
  else direct.sort((a, b) => b.rank - a.rank || b.weight - a.weight || byCatalogOrder(a, b));
  const similar = matches && direct.length === 0 && !dateQuery ? distinctAnime(matches.similar).slice(0, 8).map(catalogEntry) : [];
  const found = direct.length ? direct : similar;
  const heading = similar.length ? 'Схожі назви' : browse.query.trim() ? 'Результати пошуку' : 'Усі тайтли';
  return { found, heading };
}

function renderCatalogResults() {
  const { found, heading } = animeResults();
  main.querySelector('#results-heading').textContent = heading;
  main.querySelector('#catalog-count').textContent = quantity(found.length, 'тайтл', 'тайтли', 'тайтлів');
  const results = main.querySelector('#catalog-results');
  const renderCards = entries => entries.map(({ anime, release }, index) => animeCard(anime, release, false, index)).join('');
  results.innerHTML = found.length ? `<div class="card-grid">${renderCards(found.slice(0, browse.count))}</div>
    ${found.length > browse.count ? '<div class="more-row"><button class="more-button" id="show-more" type="button">Показати ще</button></div>' : ''}` :
    '<div class="empty-state"><h3>Нічого не знайдено</h3><p>Спробуй іншу назву або зміни фільтр.</p></div>';
  results.querySelector('#show-more')?.addEventListener('click', event => {
    const grid = results.querySelector('.card-grid');
    const previousCount = browse.count;
    browse.count += pageSize;
    grid.insertAdjacentHTML('beforeend', renderCards(found.slice(previousCount, browse.count)));
    grid.children[previousCount]?.querySelector('a').focus({ preventScroll: true });
    if (browse.count >= found.length) event.currentTarget.closest('.more-row').remove();
  });
}

function animeSearch(placeholder = 'Назва, тема або сезон виходу') {
  return searchInput('catalog-search', browse.query, 'Пошук аніме', placeholder);
}

function renderCatalog() {
  main.innerHTML = `<section class="hero"><div class="shell hero-inner">
    <div class="hero-copy"><h1>Аніме українською</h1>
    <p class="hero-description">Озвучення, субтитри й люди, які над ними працювали.</p></div>
    <div class="hero-art" aria-hidden="true">${data.teamMark && !usingSavedCatalog ? `<img src="./${escape(data.teamMark)}" alt="">` : '<svg viewBox="0 0 240 160" fill="none"><path d="M20 80h20m18-25v50m25-74v98m25-116v134m25-111v84m25-64v43m25-32v21m20-10h17" stroke="currentColor" stroke-width="11" stroke-linecap="round"/></svg>'}</div>
    </div></section>
    <section class="catalog"><div class="shell">
    <div class="catalog-toolbar anime-toolbar">${animeSearch()}
    <div class="catalog-facets">${filterButtons('Тип релізу', browse.kind, [['', 'Усі'], ['season', 'Серіали'], ['movie', 'Фільми'], ['ova', 'OVA']], 'kind')}
    <div class="facet-select localization-facet"><span>Тип локалізації</span>${filterButtons('Тип локалізації', browse.localization, [['', 'Усі'], ['dub', localizationNames.dub], ['sub', localizationNames.sub]], 'localization')}</div></div>
    <div class="catalog-secondary-filters">${premiereFilters()}${tagFilters()}</div></div>
    <div class="section-heading"><h2 id="results-heading">Усі тайтли</h2><span id="catalog-count" role="status"></span></div>
    <div id="catalog-results"></div></div></section>`;
  main.querySelector('#catalog-search').addEventListener('input', event => {
    browse.query = event.target.value;
    browse.count = pageSize;
    renderCatalogResults();
  });
  main.querySelector('.catalog-facets').addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    const filterGroup = button.closest('[data-filter-group]')?.dataset.filterGroup;
    if (filterGroup === 'localization') browse.localization = button.dataset.filter;
    else browse.kind = button.dataset.filter;
    browse.count = pageSize;
    setFilter(filterGroup === 'localization' ? browse.localization : browse.kind, filterGroup);
    renderCatalogResults();
  });
  for (const id of ['catalog-year', 'catalog-season']) {
    main.querySelector(`#${id}`).addEventListener('change', event => {
      browse[id === 'catalog-year' ? 'year' : 'season'] = event.target.value;
      browse.count = pageSize;
      renderCatalogResults();
    });
  }
  const tagPicker = main.querySelector('.tag-picker');
  const tagDialog = tagPicker?.querySelector('.tag-dialog');
  const tagFiltersMenu = tagPicker?.querySelector('.tag-filters');
  const tagList = tagPicker?.querySelector('.tag-filter-list');
  tagPicker?.querySelector('.tag-filter-open').addEventListener('click', () => {
    tagFiltersMenu.open = false;
    tagDialog.append(tagList);
    tagDialog.showModal();
  });
  tagDialog?.addEventListener('close', () => tagFiltersMenu.append(tagList));
  tagPicker?.addEventListener('change', event => {
    if (!event.target.matches('[data-tag-filter]')) return;
    browse.tags = [...tagList.querySelectorAll(':checked')].map(input => input.dataset.tagFilter);
    tagPicker.querySelectorAll('[data-tag-label]').forEach(label => { label.textContent = tagFilterLabel(); });
    browse.count = pageSize;
    renderCatalogResults();
  });
  renderCatalogResults();
}

function announcementCard(item, index) {
  const date = item.premiereDate;
  const kind = item.seasonNumber ? `Сезон ${item.seasonNumber}` : kindNames[item.kind];
  const episodes = item.episodes ? quantity(item.episodes, 'епізод', 'епізоди', 'епізодів') : '';
  return `<article class="announcement-card">
    ${poster(item, item.title, { loading: index < 4 ? 'eager' : 'lazy', priority: index === 0, formats: item.formats })}
    <div class="card-body">
      <h3 class="card-title">${escape(item.title)}</h3>
      ${item.originalTitle !== item.title ? `<p class="card-subtitle" dir="auto">${escape(item.originalTitle)}</p>` : ''}
      <p class="announcement-meta">${escape(kind)}${episodes ? ` · ${episodes}` : ''}</p>
      <details>
        <summary>Опис і жанри</summary>
        ${date ? `<p>Прем’єра оригіналу <time datetime="${date}">${premiereDate.format(new Date(date))}</time></p>` : ''}
        <p class="announcement-description">${escape(item.description)}</p>
        <ul class="chips" aria-label="Жанри">${item.tags.map(tag => `<li class="chip">${escape(tag)}</li>`).join('')}</ul>
      </details>
    </div>
  </article>`;
}

function renderAnnouncements() {
  const announcements = data.announcements ?? [];
  const groups = groupBy(announcements, ({ period }) => `${period.year}-${period.season}`);
  const sections = [...groups.values()].sort(([a], [b]) =>
    b.period.year - a.period.year || premiereSeasons.indexOf(b.period.season) - premiereSeasons.indexOf(a.period.season));
  main.innerHTML = `<section class="announcements"><div class="shell">
    <header class="announcements-heading"><h1>Зима 2027</h1><p>Майбутні проєкти команди «Рідний Голос»</p></header>
    <section class="season-support" aria-labelledby="season-support-heading">
      <div>
        <h2 id="season-support-heading">Підтримайте зимовий сезон</h2>
        <p>Хочете побачити ще одне аніме українською? Долучайтеся до збору на обраний тайтл. Коли зберемо потрібну суму, заплануємо його локалізацію.</p>
        <ul>
          <li><strong>Субтитри</strong> — 4 000 грн за тайтл.</li>
          <li><strong>Озвучення</strong> — станом на 30 грудня залишалося 4 місця по 7 000 грн за тайтл. Для наступних десяти тайтлів вартість озвучення становитиме 8 000 грн за тайтл.</li>
          <li>Перед донатом перевірте статус у таблиці. <strong>У коментарі до переказу вкажіть назву аніме.</strong></li>
        </ul>
      </div>
      <div class="season-support-links">
        ${outbound('https://base.monobank.ua/g/6oYdsVMfrdDzjF', 'Задонатити через Монобазу', 'class="season-donate"')}
        ${outbound('https://www.privat24.ua/send/kv7v3', 'Конверт ПриватБанку')}
        ${outbound('https://docs.google.com/spreadsheets/d/1-IRh5MTv8jQ6v5-dE0cGZx06ta8PJNzBSK_CHjKiefA/edit?gid=0#gid=0', 'Перевірити статус тайтлу')}
        ${outbound('https://t.me/ridnyiholos/12714', 'Актуальні умови в Telegram')}
      </div>
    </section>
    ${sections.map(items => {
      const { year, season } = items[0].period;
      items.sort((a, b) => collator.compare(a.title, b.title));
      const heading = year === 2027 && season === 'winter' ? 'Підтверджені проєкти' : `${premiereSeasonNames[season]} ${year}`;
      return `<section class="announcement-season" aria-labelledby="season-${year}-${season}">
        <div class="section-heading"><h2 id="season-${year}-${season}">${heading}</h2></div>
        <div class="card-grid">${items.map(announcementCard).join('')}</div>
      </section>`;
    }).join('') || '<div class="empty-state"><p>Анонсів поки немає.</p></div>'}
  </div></section>`;
}

function teamStatus(person) {
  return person.status === 'member' ? 'member' : 'invited';
}

function statusBadge(person) {
  const status = teamStatus(person);
  return `<span class="status" data-status="${status}">${statusNames[status]}</span>`;
}

function initials(name) {
  return [...name.trim()].slice(0, 2).join('').toLocaleUpperCase('uk');
}

function orderedRoles(roles) {
  const unique = new Set(roles);
  return [...new Set([...primaryProfileRoles, ...unique])].filter(role => unique.has(role));
}

function profileRoleName(role) {
  return profileRoleNames[role] ?? roleNames[role] ?? role;
}

function renderTeamResults() {
  const query = normalize(browse.teamQuery);
  const people = data.people.filter(person => teamStatus(person) === browse.status &&
    (!query || [person.name, ...person.aliases].some(name => normalize(name).includes(query))))
    .map(person => {
      const works = workByPerson.get(person.id) ?? [];
      const selectedWorks = browse.teamRole ? works.filter(work => work.roles.includes(browse.teamRole)) : works;
      const sortCount = browse.teamRole === 'poster' ? 0 : selectedWorks.filter(work => work.roles.some(role => role !== 'poster')).length;
      return { person, count: selectedWorks.length, sortCount, roles: orderedRoles(works.flatMap(work => work.roles)) };
    }).filter(({ count }) => !browse.teamRole || count > 0);
  const countDifference = (a, b) => a.sortCount - b.sortCount;
  const sort = {
    'works-desc': (a, b) => countDifference(b, a), 'works-asc': countDifference,
    name: (a, b) => collator.compare(a.person.name, b.person.name),
    'name-desc': (a, b) => collator.compare(b.person.name, a.person.name),
  };
  people.sort(sort[browse.teamSort]);
  main.querySelector('#team-count').textContent = quantity(people.length, 'профіль', 'профілі', 'профілів');
  main.querySelector('#team-results').innerHTML = people.length ? `<div class="person-grid">${people.map(({ person, count, roles }) => {
    const tags = roles.map(role => `<li>${escape(profileRoleName(role))}</li>`).join('');
    return `<article class="person-card"><a href="${personHref(person)}">
      <h3 class="person-card-name">${escape(person.name)}</h3>
      <p>${quantity(count, 'робота', 'роботи', 'робіт')}</p>
      ${tags ? `<ul class="person-role-tags" aria-label="Ролі">${tags}</ul>` : ''}</a></article>`;
  }).join('')}</div>` : '<div class="empty-state"><h3>Профілів не знайдено</h3><p>Спробуй інший нік або зміни фільтр.</p></div>';
}

function renderTeam() {
  const roles = new Set([...workByPerson.values()].flatMap(works => works.flatMap(work => work.roles)));
  const roleOptions = [...roles].map(role => [role, profileRoleName(role)]).sort((a, b) => collator.compare(a[1], b[1]));
  const selects = [
    ['teamSort', 'Сортування', Object.entries(teamSortNames)],
    ['teamRole', 'Роль', [['', 'Усі ролі'], ...roleOptions]],
  ];
  main.innerHTML = `<section class="catalog team-catalog"><div class="shell">
    <div class="section-heading"><h1>Команда</h1><span id="team-count" role="status"></span>
      <a class="wr-entry" href="${sectionHref('wrapped/2026')}">Wrapped 2026 ↗</a></div>
    <div class="catalog-toolbar">${searchInput('team-search', browse.teamQuery, 'Пошук профілів', 'Нік учасника')}
    <div class="catalog-facets">${filterButtons('Статус учасника', browse.status, [['member', 'Учасники команди'], ['invited', statusNames.invited]])}
    ${selects.map(([key, label, options]) => `<label class="facet-select"><span>${label}</span><select id="${key}" aria-label="${label}">${options.map(([value, name]) =>
      `<option value="${escape(value)}"${value === browse[key] ? ' selected' : ''}>${escape(name)}</option>`).join('')}</select></label>`).join('')}</div></div>
    <div id="team-results"></div></div></section>`;
  main.querySelector('#team-search').addEventListener('input', event => {
    browse.teamQuery = event.target.value;
    renderTeamResults();
  });
  main.querySelector('.filters').addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    browse.status = button.dataset.filter;
    setFilter(browse.status);
    renderTeamResults();
  });
  for (const [key] of selects) {
    main.querySelector(`#${key}`).addEventListener('change', event => {
      browse[key] = event.target.value;
      renderTeamResults();
    });
  }
  renderTeamResults();
}

function creditGroups(credits) {
  const grouped = groupBy(credits, credit => credit.role);
  return [...grouped].map(([role, items]) => `<div><dt>${escape(roleNames[role] ?? role)}</dt><dd>${items.map(({ personId, name, url }) => {
    if (!personId) return outbound(url, escape(name));
    const person = byPerson.get(personId);
    return `<a href="${personHref(person)}">${escape(person.name)}</a>`;
  }).join(', ')}</dd></div>`).join('');
}

function crumbs(section, label, href = sectionHref()) {
  if (section !== 'Команда' && desktop.matches && !isTelegramCatalog) {
    return `<a class="grid-back" href="${href}">${icon('back')}До сітки</a>`;
  }
  return `<nav class="breadcrumb" aria-label="Шлях"><a href="${href}">${section}</a><span aria-hidden="true">/</span><span>${escape(label)}</span></nav>`;
}

function isTelegramWatchLink({ url, label }) {
  return /^https:\/\/t\.me\//iu.test(publicUrl(url)) &&
    /^тг\s+(?:озвучення|субтитри|смартфони|перегляд)/u.test(normalize(label));
}

function releaseLinks(release) {
  const links = release.links ?? [];
  if (!links.length) return '';
  if (!isTelegramCatalog) return `<div class="release-links">${links.map(({ url, label }) => outbound(url, escape(label))).join('')}</div>`;

  const watch = [];
  const other = [];
  for (const link of links) {
    if (isTelegramWatchLink(link)) {
      const label = link.label.replace(/^ТГ(?=\s)/iu, 'Telegram');
      watch.push(outbound(link.url, escape(label), 'data-telegram-watch'));
    } else {
      other.push(outbound(link.url, escape(link.label)));
    }
  }
  return `<div class="release-links">${watch.join('')}${other.join('')}</div>`;
}

function renderRelease(anime, release, active) {
  const { label, name } = releaseHeading(release);
  const { year, season } = release.premiere ?? {};
  return `<article class="release release-tile" id="release-${release.id}" tabindex="-1"${active ? ' data-active="true"' : ''}>
    <div class="release-head"><div><h3>${escape(label)}</h3>
    ${name ? `<p class="release-name">${escape(name)}</p>` : ''}</div><a class="release-permalink" href="${animeHref(anime, release)}" aria-label="Посилання на ${escape([label, name].filter(Boolean).join(' · '))}">${icon('link')}</a></div>
    ${localizationBadges(release)}
    ${year ? `<div class="chips" aria-label="Прем’єра"><button type="button" class="chip" data-premiere-year="${year}">${year}</button>${season ? `<button type="button" class="chip" data-premiere-season="${season}">${premiereSeasonNames[season]}</button>` : ''}</div>` : ''}
    ${release.kind === 'movie' || (release.poster && release.poster !== cover(anime).poster) ? `<div class="release-cover${release.kind === 'movie' ? ' film-cover' : ''}">${poster(release, release.title, { slot: release.kind === 'movie' ? 'film' : 'release', formats: releaseLocalization(release) })}</div>` : ''}
    ${releaseLinks(release)}
    ${release.credits.length ? `<dl class="credit-list">${creditGroups(release.credits)}</dl>` : ''}
  </article>`;
}

function descriptions(anime) {
  const text = anime.description || anime.releases.find(release => release.description)?.description;
  if (!text) return '';
  const seen = new Set([normalize(text)]);
  const additional = [];
  for (const release of anime.releases) {
    if (!release.description) continue;
    const key = normalize(release.description);
    if (seen.has(key)) continue;
    seen.add(key);
    const heading = releaseHeading(release);
    additional.push(`<div><dt>${escape(heading.name || heading.label)}</dt><dd>${escape(release.description)}</dd></div>`);
  }
  return `<p class="description">${escape(text)}</p>${additional.length ? `<details class="release-descriptions"><summary>Описи окремих релізів</summary><dl>${additional.join('')}</dl></details>` : ''}`;
}

function renderAnime(anime, active, container = main) {
  const movie = anime.releases.find(release => release.kind === 'movie' && release.id === active);
  const featured = movie ?? cover(anime);
  const titleLength = [...anime.title].length;
  const titleSize = titleLength > 120 ? 'compact' : titleLength > 80 ? 'small' : titleLength > 45 ? 'medium' : 'default';
  container.innerHTML = `<section class="detail"><div class="shell">
    ${crumbs('Каталог', anime.title)}
    <div class="detail-intro"><div class="detail-cover">${poster(featured, movie?.title ?? anime.title, { loading: 'eager', priority: true, slot: 'detail', formats: cardFormats(anime, movie) })}</div>
    <div class="detail-copy"><h1 data-title-size="${titleSize}">${escape(anime.title)}</h1>
    ${anime.originalTitle ? `<p class="alternate-names" dir="auto">${escape(anime.originalTitle)}</p>` : ''}
    ${descriptions(anime)}
    ${anime.tags?.length ? `<div class="chips">${anime.tags.map(tag => `<button type="button" class="chip" data-tag="${escape(tag)}">${escape(tag)}</button>`).join('')}</div>` : ''}</div></div>
    <div class="section-heading"><h2>Сезони та релізи</h2></div>
    <div class="release-list release-grid">${[...anime.releases].sort(byTeamPublication).map(release => renderRelease(anime, release, release.id === active)).join('')}</div>
    </div></section>`;
  container.querySelector('.detail').addEventListener('click', event => {
    const chip = event.target.closest('[data-tag], [data-premiere-year], [data-premiere-season]');
    if (!chip) return;
    const { tag, premiereYear = '', premiereSeason = '' } = chip.dataset;
    Object.assign(browse, { query: '', kind: '', localization: '', year: premiereYear, season: premiereSeason, tags: tag ? [tag] : [], count: pageSize });
    navigate(sectionHref());
  });
}

function socialIcon(social) {
  if (social.icon && !usingSavedCatalog) return `<img alt="" src="./${escape(social.icon)}" width="22" height="22">`;
  const path = data.socialIcons?.[social.iconId];
  if (path) return `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="${escape(path)}"/></svg>`;
  return icon('link');
}

function personWorks(works) {
  if (!works.length) return '<div class="empty-state"><p>У каталозі ще немає робіт учасника.</p></div>';
  const groups = groupBy(works.flatMap(work => work.roles.map(role => ({ ...work, role }))), work => work.role);
  return orderedRoles(groups.keys()).map((role, index) => {
    const roleWorks = groups.get(role);
    return `<section class="work-role">
    <h3 class="work-role-heading"><span id="work-role-${index}">${escape(profileRoleName(role))}</span>
      <small>${quantity(roleWorks.length, 'робота', 'роботи', 'робіт')}</small></h3>
    <div class="card-grid work-grid" id="work-grid-${index}">${roleWorks.map(({ anime, game, release }) =>
      game ? games.card(game, release, true) : animeCard(anime, release, true)).join('')}</div>
    <div class="work-more-row" hidden><button type="button" class="more-button" id="work-more-${index}"
      aria-controls="work-grid-${index}" aria-labelledby="work-more-${index} work-role-${index}" aria-expanded="false">Показати ще</button></div>
    </section>`;
  }).join('');
}

function updateWorkRows() {
  const grids = main.querySelectorAll('.work-grid');
  if (!grids.length) return;
  const columns = Number(getComputedStyle(grids[0]).getPropertyValue('--card-columns'));
  for (const grid of grids) {
    const controls = grid.nextElementSibling;
    const button = controls.firstElementChild;
    const expanded = button.getAttribute('aria-expanded') === 'true';
    controls.hidden = grid.childElementCount <= columns;
    for (const [index, card] of [...grid.children].entries()) {
      card.hidden = !expanded && index >= columns;
    }
  }
}

function renderPerson(person) {
  const works = workByPerson.get(person.id) ?? [];
  main.innerHTML = `<section class="detail person-detail"><div class="shell">
    ${crumbs('Команда', person.name, sectionHref('team'))}
    <div class="person-intro"><div class="avatar" aria-hidden="true">${escape(initials(person.name))}</div><div>
    <h1>${escape(person.name)}</h1>${statusBadge(person)}
    ${Object.hasOwn(data.wrapped2026, person.id) ? `<a class="wr-entry" href="${sectionHref('wrapped/2026/' + person.id)}">Wrapped 2026 ↗</a>` : ''}
    ${person.socials.length ? `<div class="social-list" aria-label="Соцмережі">${person.socials.map(social => {
      const label = social.label ?? social.platform;
      return outbound(social.url, `${socialIcon(social)}<span class="sr-only">${escape(label)}</span>`, `class="social-link" title="${escape(label)}"`);
    }).join('')}</div>` : ''}</div></div>
    <div class="section-heading"><h2>Роботи</h2><span>${quantity(works.length, 'реліз', 'релізи', 'релізів')}</span></div>
    ${personWorks(works)}
    </div></section>`;
  updateWorkRows();
  main.querySelectorAll('.work-more-row button').forEach(button => {
    button.addEventListener('click', () => {
      const expand = button.getAttribute('aria-expanded') === 'false';
      const grid = document.getElementById(button.getAttribute('aria-controls'));
      const nextLink = expand ? grid.querySelector('[hidden] > a') : null;
      button.setAttribute('aria-expanded', String(expand));
      button.textContent = expand ? 'Згорнути' : 'Показати ще';
      updateWorkRows();
      nextLink?.focus();
    });
  });
}

function railItem({ anime, release, game, edition, book }) {
  if (book) return railLink(book, ranobe.href(book), book, ranobe.caption(book));
  const item = anime ?? game;
  const href = anime ? animeHref(anime, release) : games.href(game, edition);
  const image = anime ? (release?.poster ? release : cover(anime)) : (edition?.poster ? edition : game);
  const single = release ?? (anime?.releases.length === 1 ? anime.releases[0] : null);
  const caption = game ? (edition?.title ?? [...new Set(game.editions.flatMap(entry => entry.platforms))].join(', '))
    : single ? [releaseHeading(single).label, single.premiere?.year].filter(Boolean).join(' · ')
    : quantity(anime.releases.length, 'реліз', 'релізи', 'релізів');
  return railLink(item, href, image, caption);
}

function railLink(item, href, image, caption) {
  return `<a class="rail-item" data-item="${item.id}" href="${href}">
    ${poster(image, item.title, { slot: 'rail' })}
    <span class="rail-copy"><span class="rail-title"><span>${escape(item.title)}</span></span>
    <small>${escape(caption)}</small></span></a>`;
}

function measureRailTitle(event) {
  const row = event.target.closest('.rail-item');
  if (!row || row.contains(event.relatedTarget)) return;
  const title = row.querySelector('.rail-title');
  const overflow = title.firstElementChild.offsetWidth - title.clientWidth;
  if (overflow > 0) {
    title.style.setProperty('--travel', `-${overflow}px`);
    title.style.setProperty('--duration', `${Math.max(2, overflow / 45)}s`);
  } else {
    title.style.removeProperty('--travel');
    title.style.removeProperty('--duration');
  }
}

function selectRailItem(list, id, reveal) {
  list.dataset.selected = id;
  list.querySelector('[aria-current]')?.removeAttribute('aria-current');
  const selected = list.querySelector(`[data-item="${CSS.escape(id)}"]`);
  if (!selected) return;
  selected.setAttribute('aria-current', 'page');
  if (!reveal) return;
  const top = selected.getBoundingClientRect().top - list.getBoundingClientRect().top;
  if (top < 0 || top + selected.offsetHeight > list.clientHeight) {
    list.scrollTop += top - (list.clientHeight - selected.offsetHeight) / 2;
  }
}

function renderSplit(page) {
  const anime = page === 'anime';
  const label = { anime: 'Аніме', games: 'Ігри', ranobe: 'Ранобе' }[page];
  const views = page === 'ranobe' ? ranobe : games;
  main.innerHTML = `<div class="shell catalog-split" data-catalog="${page}">
    <div class="split-content"></div>
    <nav class="catalog-rail" aria-label="${label}">
      <h2>${label} <span role="status"></span></h2>
      ${anime ? animeSearch('Назва, тема або сезон') : views.search()}
      <div class="rail-list"></div>
    </nav></div>`;
  const list = main.querySelector('.rail-list');
  const filters = anime ? browse : views.filters;
  const { query, count } = filters;
  function update() {
    const entries = anime ? animeResults().found : views.results(data[page]);
    main.querySelector('.catalog-rail [role="status"]').textContent = entries.length;
    list.innerHTML = entries.length ? entries.map(railItem).join('') : '<p>Нічого не знайдено</p>';
    list.scrollTop = 0;
  }
  list.addEventListener('pointerover', measureRailTitle);
  list.addEventListener('focusin', measureRailTitle);
  main.querySelector('.catalog-rail input').addEventListener('input', event => {
    filters.query = event.target.value;
    if (anime) browse.count = filters.query === query ? count : pageSize;
    update();
    selectRailItem(list, list.dataset.selected, false);
  });
  update();
}

function detailContainer(page, item) {
  if (isTelegramCatalog || !desktop.matches) return main;
  // Keep the list, search field and scroll position when switching titles.
  if (!main.querySelector(`.catalog-split[data-catalog="${page}"]`)) renderSplit(page);
  selectRailItem(main.querySelector('.rail-list'), item.id, true);
  return main.querySelector('.split-content');
}

// Only pair a grid cover with the same visible title, even after browsing the list.
function transitionCatalog(card, render) {
  // A quick Back can arrive before the previous transition has even rendered.
  catalogTransition?.skipTransition();
  catalogTransition = null;
  if (!card || !desktop.matches || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    render();
    return;
  }
  function markCover() {
    const selected = main.querySelector('.rail-item[aria-current]');
    const cover = selected ? main.querySelector('.detail-cover')
      : main.querySelector(`.catalog a[href="${CSS.escape(card)}"] .poster`);
    if (!cover || (selected && selected.getAttribute('href') !== card)) return;
    const bounds = cover.getBoundingClientRect();
    if (bounds.bottom <= 65 || bounds.top >= innerHeight) return;
    cover.style.viewTransitionName = 'catalog-cover';
    return cover;
  }
  markCover();
  let nextCover;
  const transition = document.startViewTransition(() => {
    if (transition !== catalogTransition) return;
    render();
    nextCover = markCover();
  });
  catalogTransition = transition;
  transition.ready.catch(() => {}); // Skipped transitions reject ready but still finish.
  transition.finished.then(() => {
    if (transition !== catalogTransition) return;
    nextCover?.style.removeProperty('view-transition-name');
    catalogTransition = null;
  });
}

function navigate(href, link) {
  const url = new URL(href, siteRoot);
  const fromGrid = !isTelegramCatalog && desktop.matches && link?.closest('.catalog .anime-card')
    ? link.getAttribute('href') : null;
  const inSplit = link?.closest('.catalog-split');
  const toGrid = link?.matches('.grid-back');
  if (toGrid && history.state?.fromGrid) {
    history.back();
    return;
  }
  if (url.href !== location.href) {
    let state = null;
    if (isTelegramCatalog) {
      history.replaceState({ ...history.state, catalogScrollY: window.scrollY }, '');
      state = { catalogDepth: (history.state?.catalogDepth ?? 0) + 1 };
    }
    if (fromGrid) {
      // The grid must be at its saved position before the browser captures the return animation.
      history.scrollRestoration = 'manual';
      const gridQuery = main.querySelector('.catalog input[type="search"]').value;
      history.replaceState({ ...history.state, catalogScrollY: window.scrollY, card: fromGrid, gridQuery }, '');
      state = { fromGrid };
    }
    // A selection inside the open catalogue is still one step from the grid.
    if (inSplit && link.matches('.rail-item, .release-permalink')) history.replaceState(history.state, '', url);
    else {
      history.pushState(state, '', url);
      if (!isTelegramCatalog && !fromGrid) history.scrollRestoration = 'auto';
    }
  }
  const card = toGrid ? main.querySelector('.rail-item[aria-current]')?.getAttribute('href') : fromGrid;
  transitionCatalog(card, () => route(true, Boolean(fromGrid || link?.matches('.rail-item'))));
}

function route(focus = false, showIntro = false) {
  const path = location.pathname.slice(siteRoot.pathname.length).replace(/(?:\/?index\.html|\/)$/u, '');
  const legacy = location.hash.startsWith('#/');
  const routePath = legacy ? location.hash.slice(2) : isTelegramCatalog ? '' : path;
  const routeName = routePath.startsWith('wrapped/2026') ? routePath.split('?')[0] : routePath;
  const [page, id, requestedRelease, extra] = routeName.split('/');
  const game = page === 'games' && data.games.find(item => item.id === id);
  const book = page === 'ranobe' && data.ranobe.find(item => item.id === id);
  const edition = game && game.editions.find(item => item.id === requestedRelease);
  let label = 'Каталог аніме';
  const redirect = page === 'anime' ? animeRedirects.get(id) : undefined;
  const anime = page === 'anime' && byAnime.get(redirect?.animeId ?? id);
  const redirectedRelease = redirect?.releases[requestedRelease] ?? anime?.releaseRedirects?.[anime.id]?.[requestedRelease];
  const targetRelease = redirectedRelease ?? requestedRelease;
  const active = redirect && !anime.releases.some(release => release.id === targetRelease) ? '' : targetRelease;
  const shouldNormalize = legacy && !isTelegramCatalog && anime && (!active || anime.releases.some(release => release.id === active));
  if (anime && (redirect || redirectedRelease || shouldNormalize)) {
    history.replaceState(history.state, '', new URL(animeHref(anime, active ? { id: active } : null), siteRoot));
  }
  const person = page === 'person' && byPerson.get(id);
  if (person && id !== person.id) history.replaceState(history.state, '', personHref(person));
  if (anime && (!active || anime.releases.some(release => release.id === active))) {
    const release = anime.releases.find(entry => entry.id === active);
    label = release && release.title !== anime.title ? `${anime.title} · ${release.title}` : anime.title;
    renderAnime(anime, active, detailContainer(page, anime));
  } else if (page === 'ranobe' && !id && !requestedRelease) {
    label = 'Ранобе';
    ranobe.catalog(data.ranobe);
  } else if (book && !requestedRelease && !extra) {
    label = `${book.title} · Ранобе`;
    ranobe.detail(book, detailContainer(page, book));
  } else if (page === 'games' && !id && !requestedRelease) {
    label = 'Українізатори ігор';
    games.catalog(data.games);
  } else if (game && (!requestedRelease || edition) && !extra) {
    label = `${game.title} · ${edition ? edition.title : 'Українізатор'}`;
    games.detail(game, edition, detailContainer(page, game));
  } else if (person) {
    label = person.name;
    renderPerson(person);
  } else if (page === 'team') {
    label = 'Команда';
    renderTeam();
  } else if (page === 'wrapped' && id === '2026' && !extra) {
    const name = Object.hasOwn(data.wrapped2026, requestedRelease) && data.wrapped2026[requestedRelease];
    label = (name ? name + ' · ' : '') + 'Wrapped 2026';
    main.innerHTML = '<section class="shell wrapped"><p role="status">Завантажуємо підсумки…</p></section>';
    const host = main.firstElementChild;
    import('./wrapped/page.mjs').then(module =>
      module.renderWrapped(host, requestedRelease, { data, byAnime, sectionHref, animeHref, quantity, escape })
    ).catch(error => {
      if (!host.isConnected) return;
      console.error(error);
      host.innerHTML = '<p>Не вдалося відкрити підсумки.</p><button class="wr-action">Спробувати ще раз</button>';
      host.querySelector('button').onclick = () => route();
    });
  } else if (page === 'announcements') {
    label = 'Зима 2027 · Анонси';
    renderAnnouncements();
  } else if (!page) {
    renderCatalog();
  } else {
    label = 'Сторінку не знайдено';
    main.innerHTML = `<section class="shell empty-state"><h1>Сторінку не знайдено</h1><a href="${sectionHref()}">До каталогу</a></section>`;
  }
  const backButton = telegram?.BackButton;
  if (backButton) {
    if (page || history.state?.catalogDepth) backButton.show();
    else backButton.hide();
  }
  document.title = `${label} · Рідний Голос`;
  const currentNav = ['team', 'person'].includes(page) ? 'team' : ['announcements', 'games', 'ranobe', 'wrapped'].includes(page) ? page : 'catalog';
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.dataset.nav === currentNav) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  const target = !showIntro && (anime || game) && active ? main.querySelector(`[id="release-${CSS.escape(active)}"]`) : null;
  if (target) {
    if (focus) target.focus({ preventScroll: true });
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
  } else if (focus) {
    if (!document.activeElement.closest('.rail-item')) main.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

async function start() {
  try {
    const catalogUrl = new URL('data/catalog.json', siteRoot);
    catalogUrl.search = new URL(import.meta.url).search;
    const response = await fetch(catalogUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    data = await response.json();
    document.querySelector('#offline-catalog').hidden = !usingSavedCatalog;
    if (data.teamMark && !usingSavedCatalog) {
      document.querySelector('.brand-icon').innerHTML = `<img class="header-logo" src="./${escape(data.teamMark)}" alt="">`;
    }
    data.people.sort((a, b) => collator.compare(a.name, b.name));
    byAnime = new Map(data.anime.map(anime => [anime.id, anime]));
    animeRedirects = new Map(data.anime.flatMap(anime => (anime.redirects ?? []).map(id => [id, {
      animeId: anime.id, releases: anime.releaseRedirects?.[id] ?? {},
    }])));
    byPerson = new Map(data.people.flatMap(person =>
      [person.id, ...(person.redirects ?? [])].map(id => [id, person])));
    workByPerson = new Map();
    for (const anime of data.anime) {
      for (const release of anime.releases) {
        release.credits = release.credits.filter(credit => credit.role !== 'video');
        for (const [personId, credits] of groupBy(release.credits, credit => credit.personId)) {
          if (!workByPerson.has(personId)) workByPerson.set(personId, []);
          workByPerson.get(personId).push({ anime, release, roles: credits.map(credit => credit.role) });
        }
      }
    }
    const today = new Date();
    const currentPeriod = today.getFullYear() * (premiereSeasons.length + 1) + Math.floor(today.getMonth() / 3);
    for (const works of workByPerson.values()) sortContributorWorks(works, currentPeriod);
    for (const game of data.games) {
      for (const release of game.editions) {
        const contributors = release.credits.filter(credit => credit.personId);
        for (const [personId, credits] of groupBy(contributors, credit => credit.personId)) {
          if (!workByPerson.has(personId)) workByPerson.set(personId, []);
          workByPerson.get(personId).unshift({ game, release, roles: credits.map(credit => credit.role) });
        }
      }
    }
    searchFields = data.anime.flatMap(fieldsFor);
    route();
    if (!isTelegramCatalog) desktop.addEventListener('change', () => {
      if (main.querySelector('.detail:not(.person-detail)')) route();
    });
    window.addEventListener('popstate', () => {
      const { catalogScrollY, card, fromGrid, gridQuery } = history.state ?? {};
      const pairedCard = main.querySelector('.catalog-split') ? card : main.querySelector('.catalog') && fromGrid;
      transitionCatalog(pairedCard, () => {
        route(true, Boolean(fromGrid));
        if (card && gridQuery !== main.querySelector('.catalog input[type="search"]')?.value) {
          main.querySelector('.catalog-toolbar')?.scrollIntoView({ behavior: 'instant' });
          return;
        }
        if (card) main.querySelector(`.catalog a[href="${CSS.escape(card)}"]`)?.focus({ preventScroll: true });
        if (Number.isFinite(catalogScrollY)) window.scrollTo({ top: catalogScrollY, behavior: 'instant' });
      });
    });
    document.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest('a[href]');
      if (!link || link.hasAttribute('download')) return;
      const url = new URL(link.href);
      if (telegram?.openTelegramLink && url.protocol === 'https:' && url.host === 't.me') {
        try {
          telegram.openTelegramLink(url.href);
          event.preventDefault();
        } catch {
          // Let the original link handle clients without native Telegram navigation.
        }
        return;
      }
      if (link.target) return;
      if (isTelegramCatalog) {
        if (url.origin === telegramRoot.origin && url.pathname === telegramRoot.pathname && url.hash.startsWith('#/')) {
          event.preventDefault();
          navigate(url);
        }
        return;
      }
      if (url.origin !== siteRoot.origin || !url.pathname.startsWith(siteRoot.pathname)) return;
      const path = url.pathname.slice(siteRoot.pathname.length);
      if (/^(anime|games|ranobe)\//u.test(path) || (!path && url.hash.startsWith('#/'))) {
        event.preventDefault();
        navigate(url, link);
      }
    });
    window.addEventListener('resize', updateWorkRows);
  } catch (error) {
    console.error(error);
    main.insertAdjacentHTML('afterbegin', '<section class="shell empty-state"><h2>Каталог не завантажився</h2><p>Онови сторінку, щоб спробувати знову.</p><button type="button" id="retry">Оновити</button></section>');
    main.querySelector('#retry').addEventListener('click', () => location.reload());
  }
}

document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  main.focus();
});

main.addEventListener('error', event => {
  const image = event.target;
  if (!image.matches('[data-poster-src]')) return;
  if (image.hasAttribute('srcset') && image.currentSrc !== image.src) {
    image.removeAttribute('srcset');
    image.dataset.posterFallback = '1';
    return;
  }
  image.hidden = true;
}, true);

function retryPosters(reset = false) {
  if (offline || document.hidden) return;
  for (const image of main.querySelectorAll('[data-poster-src][hidden]')) {
    const attempts = reset ? 0 : posterRetries.get(image) ?? 0;
    if (attempts >= 2) continue;
    const url = new URL(image.dataset.posterSrc, siteRoot);
    if (image.hasAttribute('src')) url.searchParams.set('rh-poster-retry', Date.now());
    posterRetries.set(image, attempts + 1);
    if (image.dataset.posterFallback !== '1' && image.dataset.posterSrcset) {
      image.setAttribute('srcset', image.dataset.posterSrcset);
    }
    image.src = url.href;
    image.hidden = false;
  }
}

function watchConnection() {
  let needsRefresh = usingSavedCatalog || !data;
  let checking = false;

  async function refreshWhenReachable() {
    retryPosters();
    if (!needsRefresh || checking || document.hidden) return;
    if (Date.now() - (history.state?.catalogReconnectAt ?? 0) < 10000) return;
    checking = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const url = new URL('data/catalog.json', siteRoot);
      const response = await fetch(url, { method: 'HEAD', cache: 'no-store', signal: controller.signal });
      if (!response.ok || response.redirected) return;
      offline = false;
      retryPosters(true);
      const page = new URL(location.href);
      page.searchParams.set('rh-reconnect', '1');
      history.replaceState({ ...history.state, catalogBrowse: browse, catalogReconnectAt: Date.now() }, '', page);
      needsRefresh = false;
      location.reload();
    } catch {
      // The device may report a connection before the catalog is reachable.
    } finally {
      clearTimeout(timeout);
      checking = false;
    }
  }

  window.addEventListener('offline', () => {
    offline = true;
    needsRefresh = true;
  });
  window.addEventListener('online', () => {
    offline = false;
    needsRefresh = true;
    retryPosters(true);
    refreshWhenReachable();
  });
  window.addEventListener('pageshow', refreshWhenReachable);
  document.addEventListener('visibilitychange', refreshWhenReachable);
  setInterval(refreshWhenReachable, 8000);
  refreshWhenReachable();
}

if (isTelegramCatalog) history.scrollRestoration = 'manual';
telegram?.BackButton?.onClick(() => {
  if (history.state?.catalogDepth) history.back();
  else {
    history.replaceState(history.state, '', new URL(sectionHref(), siteRoot));
    route(true);
  }
});
telegram?.expand();

start().then(() => {
  telegram?.ready();
  watchConnection();
  if (!isTelegramCatalog && 'serviceWorker' in navigator && !usingSavedCatalog) {
    navigator.serviceWorker.register(new URL('service-worker.js', siteRoot), { updateViaCache: 'none' })
      .catch(error => console.warn('Offline catalog setup failed:', error));
  }
});
