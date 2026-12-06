import { matchFields, normalize } from './search.mjs';

const main = document.querySelector('main');
const roleNames = {
  translation: 'Переклад', voice: 'Озвучення', sound: 'Робота зі звуком',
  editing: 'Редактура', poster: 'Постер', video: 'Робота з відео',
  subtitles: 'Субтитри', timing: 'Таймінг', adaptation: 'Адаптація',
};
const profileRoleNames = { voice: 'Дабер', sound: 'Звукар', translation: 'Перекладач', editing: 'Редактор' };
const primaryProfileRoles = ['voice', 'sound', 'translation'];
const statusNames = { member: 'Учасник команди', former: 'Колишній учасник', guest: 'Гість' };
const kindNames = { season: 'Сезон', movie: 'Фільм', ova: 'OVA', special: 'Спецвипуск', other: 'Реліз' };
const collator = new Intl.Collator('uk', { numeric: true });
const plural = new Intl.PluralRules('uk');
const pageSize = 24;
const browse = { query: '', kind: '', count: pageSize, teamQuery: '', status: '' };

let data;
let byAnime;
let animeRedirects;
let byPerson;
let workByPerson;
let searchFields;

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/gu, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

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
    search: '<circle cx="10.8" cy="10.8" r="5.8"/><path d="m15 15 4.5 4.5"/>',
    link: '<path d="M13.5 7.5 15 6a3.5 3.5 0 0 1 5 5l-3 3a3.5 3.5 0 0 1-5 0m-1.5 2.5L9 18a3.5 3.5 0 0 1-5-5l3-3a3.5 3.5 0 0 1 5 0"/>',
    play: '<path d="m9 6 10 6-10 6z"/>',
  };
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
}

function animeHref(anime, release) {
  return `#/anime/${anime.id}${release ? `/${release.id}` : ''}`;
}

function personHref(person) {
  return `#/person/${person.id}`;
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

function poster({ poster: ref, brand, posterHasWordmark }, title, loading = 'lazy') {
  const theme = [...title].reduce((hash, char) => (hash + char.codePointAt(0)) % 4, 0);
  const image = ref ? `<img class="poster-image" src="./${escape(ref)}" alt="" loading="${loading}" decoding="async">` : '';
  const mark = ref && brand === 'robota-holosom' && !posterHasWordmark && data.teamMark ?
    `<img class="legacy-mark" src="./${escape(data.teamMark)}" alt="Рідний Голос" loading="${loading}">` : '';
  return `<div class="poster poster-tone-${theme}${posterHasWordmark ? ' poster-with-wordmark' : ''}"><div class="poster-placeholder" aria-hidden="true"><span>${escape(title)}</span></div>${image}${mark}</div>`;
}

function cover(anime) {
  const published = anime.releases.filter(release => release.poster);
  const seasons = published.flatMap(release => {
    const match = /^season-(\d+)(?:-part-(\d+))?$/u.exec(release.id);
    return release.kind === 'season' && match ? [{ release, season: Number(match[1]), part: Number(match[2] ?? 0) }] : [];
  });
  seasons.sort((a, b) => b.season - a.season || b.part - a.part);
  return seasons[0]?.release ?? published.find(release => release.poster === anime.poster) ??
    (anime.poster ? anime : published[published.length - 1]) ?? {};
}

function releaseHeading(release) {
  const match = /^season-(\d+)(?:-part-(\d+))?$/u.exec(release.id);
  if (release.kind === 'season' && match) {
    const label = `Сезон ${match[1]}${match[2] ? `, частина ${match[2]}` : ''}`;
    const name = /^(?:сезон\s+\d+(?:,\s*частина\s+\d+)?|\d+\s+сезон)$/iu.test(release.title) ? '' : release.title;
    return { label, name };
  }
  const movieNumber = /^movie-(\d+)$/u.exec(release.id);
  const label = release.kind === 'movie' && movieNumber ? `Фільм ${movieNumber[1]}` : kindNames[release.kind];
  const name = release.title.replace(/^(?:Фільм|OVA)\s*(?:\d+)?(?:[.·:–—-]\s*|$)/iu, '').trim();
  return { label, name: normalize(name) === normalize(label) ? '' : name };
}

function animeCard(anime, release, work = false) {
  const isMovie = release?.kind === 'movie';
  const featured = isMovie || (work && release?.poster) ? release : cover(anime);
  const info = work ? releaseHeading(release) : null;
  const releaseCaption = info && [info.label, info.name].filter(Boolean).join(' · ');
  return `<article class="anime-card${work ? ' work-card' : ''}"><a href="${animeHref(anime, release)}">
    ${poster(featured, isMovie ? release.title : anime.title)}
    <div class="card-body">
      <${work ? 'h4' : 'h3'} class="card-title">${escape(anime.title)}</${work ? 'h4' : 'h3'}>
      ${anime.originalTitle ? `<p class="card-subtitle" dir="auto">${escape(anime.originalTitle)}</p>` : ''}
      ${releaseCaption ? `<p class="card-release">${escape(releaseCaption)}</p>` : ''}
    </div></a></article>`;
}

function fieldsFor(anime) {
  const entry = (value, weight, release) => ({ value, weight, anime, release });
  return [entry(anime.title, 4), ...anime.names.map(name => entry(name, 3)),
    ...(anime.originalTitle ? [entry(anime.originalTitle, 4)] : []),
    ...(anime.tags ?? []).map(tag => entry(tag, 1)),
    ...anime.releases.flatMap(release => {
      const fields = [entry(`${anime.title} ${release.title}`, 5, release),
        ...(release.names ?? []).map(name => entry(name, 5, release))];
      if (!(release.title === anime.title || /^(сезон\s+\d+|\d+\s+сезон|сезон|реліз|фільм|ova)$/iu.test(release.title))) {
        fields.push(entry(release.title, 5, release));
      }
      return fields;
    })];
}

function searchInput(id, value, label, placeholder) {
  return `<label class="search-box" for="${id}">${icon('search')}<span class="sr-only">${label}</span>
    <input id="${id}" type="search" autocomplete="off" maxlength="140" value="${escape(value)}" placeholder="${placeholder}"></label>`;
}

function filterButtons(group, value, choices) {
  return `<div class="filters" role="group" aria-label="${group}">${choices.map(([key, label]) =>
    `<button type="button" data-filter="${key}" aria-pressed="${value === key}">${label}</button>`).join('')}</div>`;
}

function setFilter(active) {
  for (const button of main.querySelectorAll('[data-filter]')) {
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

function renderCatalogResults() {
  const selected = ({ anime, release }) => !browse.kind || (release ? release.kind === browse.kind : anime.releases.some(item => item.kind === browse.kind));
  const matches = normalize(browse.query) ? matchFields(searchFields.filter(selected), browse.query) : null;
  const direct = matches ? distinctAnime(matches.exact) : data.anime.map(anime => ({ anime })).filter(selected);
  const similar = matches && direct.length === 0 ? distinctAnime(matches.similar).slice(0, 8) : [];
  const found = direct.length ? direct : similar;
  const heading = similar.length ? 'Схожі назви' : browse.query.trim() ? 'Результати пошуку' : 'Усі тайтли';
  main.querySelector('#results-heading').textContent = heading;
  main.querySelector('#catalog-count').textContent = quantity(found.length, 'тайтл', 'тайтли', 'тайтлів');
  const results = main.querySelector('#catalog-results');
  results.innerHTML = found.length ? `<div class="card-grid">${found.slice(0, browse.count).map(({ anime, release }) => animeCard(anime, release)).join('')}</div>
    ${found.length > browse.count ? '<div class="more-row"><button class="more-button" id="show-more" type="button">Показати ще</button></div>' : ''}` :
    '<div class="empty-state"><h3>Нічого не знайдено</h3><p>Спробуй іншу назву або зміни фільтр.</p></div>';
  results.querySelector('#show-more')?.addEventListener('click', () => {
    const previousCount = browse.count;
    browse.count += pageSize;
    renderCatalogResults();
    results.querySelectorAll('.anime-card a')[previousCount]?.focus();
  });
}

function renderCatalog() {
  main.innerHTML = `<section class="hero"><div class="shell hero-inner">
    <div class="hero-copy"><h1>Аніме <em>українською</em></h1>
    <p class="hero-description">Озвучення, субтитри й люди, які над ними працювали.</p></div>
    <div class="hero-art" aria-hidden="true">${data.teamMark ? `<img src="./${escape(data.teamMark)}" alt="">` : '<svg viewBox="0 0 240 160" fill="none"><path d="M20 80h20m18-25v50m25-74v98m25-116v134m25-111v84m25-64v43m25-32v21m20-10h17" stroke="currentColor" stroke-width="11" stroke-linecap="round"/></svg>'}</div>
    </div></section>
    <section class="catalog"><div class="shell">
    <div class="catalog-toolbar">${searchInput('catalog-search', browse.query, 'Пошук аніме', 'Назва аніме або тег')}
    ${filterButtons('Тип релізу', browse.kind, [['', 'Усі'], ['season', 'Серіали'], ['movie', 'Фільми'], ['ova', 'OVA']])}</div>
    <div class="section-heading"><h2 id="results-heading">Усі тайтли</h2><span id="catalog-count" role="status"></span></div>
    <div id="catalog-results"></div></div></section>`;
  main.querySelector('#catalog-search').addEventListener('input', event => {
    browse.query = event.target.value;
    browse.count = pageSize;
    renderCatalogResults();
  });
  main.querySelector('.filters').addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    browse.kind = button.dataset.filter;
    browse.count = pageSize;
    setFilter(browse.kind);
    renderCatalogResults();
  });
  renderCatalogResults();
}

function statusBadge(person) {
  return person.status ? `<span class="status" data-status="${escape(person.status)}">${escape(statusNames[person.status])}</span>` : '';
}

function initials(name) {
  return [...name.trim()].slice(0, 2).join('').toLocaleUpperCase('uk');
}

function renderTeamResults() {
  const query = normalize(browse.teamQuery);
  const people = data.people.filter(person => (!browse.status || person.status === browse.status) &&
    (!query || [person.name, ...person.aliases].some(name => normalize(name).includes(query))));
  main.querySelector('#team-count').textContent = quantity(people.length, 'профіль', 'профілі', 'профілів');
  main.querySelector('#team-results').innerHTML = people.length ? `<div class="person-grid">${people.map(person => {
    const count = workByPerson.get(person.id)?.length ?? 0;
    return `<article class="person-card"><a href="${personHref(person)}"><div class="avatar" aria-hidden="true">${escape(initials(person.name))}</div>
      <div><h3>${escape(person.name)}</h3><p>${quantity(count, 'робота', 'роботи', 'робіт')}</p>${statusBadge(person)}</div></a></article>`;
  }).join('')}</div>` : '<div class="empty-state"><h3>Профілів не знайдено</h3><p>Спробуй інший нік або зміни фільтр.</p></div>';
}

function renderTeam() {
  main.innerHTML = `<section class="catalog team-catalog"><div class="shell">
    <div class="section-heading"><h1>Команда</h1><span id="team-count" role="status"></span></div>
    <div class="catalog-toolbar">${searchInput('team-search', browse.teamQuery, 'Пошук профілів', 'Нік учасника')}
    ${filterButtons('Статус учасника', browse.status, [['', 'Усі'], ...Object.entries(statusNames)])}</div>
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
  renderTeamResults();
}

function creditGroups(credits) {
  const grouped = groupBy(credits, credit => credit.role);
  return [...grouped].map(([role, items]) => `<div><dt>${escape(roleNames[role] ?? role)}</dt><dd>${items.map(({ personId }) => {
    const person = byPerson.get(personId);
    return `<a href="${personHref(person)}">${escape(person.name)}</a>`;
  }).join(', ')}</dd></div>`).join('');
}

function crumbs(section, label) {
  const href = section === 'Команда' ? '#/team' : '#/';
  return `<nav class="breadcrumb" aria-label="Шлях"><a href="${href}">${section}</a><span aria-hidden="true">/</span><span>${escape(label)}</span></nav>`;
}

function renderRelease(anime, release, active) {
  const { label, name } = releaseHeading(release);
  return `<article class="release release-tile" id="release-${release.id}" tabindex="-1"${active ? ' data-active="true"' : ''}>
    <div class="release-head"><div><h3>${escape(label)}</h3>
    ${name ? `<p class="release-name">${escape(name)}</p>` : ''}</div><a class="release-permalink" href="${animeHref(anime, release)}" aria-label="Посилання на ${escape([label, name].filter(Boolean).join(' · '))}">${icon('link')}</a></div>
    ${release.kind === 'movie' || (release.poster && release.poster !== cover(anime).poster) ? `<div class="release-cover${release.kind === 'movie' ? ' film-cover' : ''}">${poster(release, release.title)}</div>` : ''}
    ${release.links?.length ? `<div class="release-links">${release.links.map(({ url, label }) => outbound(url, escape(label))).join('')}</div>` : ''}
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

function renderAnime(anime, active) {
  const movie = anime.releases.find(release => release.kind === 'movie' && release.id === active);
  const featured = movie ?? cover(anime);
  main.innerHTML = `<section class="detail"><div class="shell">
    ${crumbs('Каталог', anime.title)}
    <div class="detail-intro"><div class="detail-cover">${poster(featured, movie?.title ?? anime.title, 'eager')}</div>
    <div class="detail-copy"><h1>${escape(anime.title)}</h1>
    ${anime.originalTitle ? `<p class="alternate-names" dir="auto">${escape(anime.originalTitle)}</p>` : ''}
    ${descriptions(anime)}
    ${anime.tags?.length ? `<div class="chips">${anime.tags.map(tag => `<button type="button" class="chip" data-tag="${escape(tag)}">${escape(tag)}</button>`).join('')}</div>` : ''}</div></div>
    <div class="section-heading"><h2>Сезони та релізи</h2></div>
    <div class="release-list release-grid">${anime.releases.map(release => renderRelease(anime, release, release.id === active)).join('')}</div>
    </div></section>`;
  main.querySelector('.chips')?.addEventListener('click', event => {
    const tag = event.target.closest('[data-tag]');
    if (!tag) return;
    Object.assign(browse, { query: tag.dataset.tag, kind: '', count: pageSize });
    location.hash = '#/';
  });
}

function socialIcon(social) {
  if (social.icon) return `<img alt="" src="./${escape(social.icon)}" width="22" height="22">`;
  const path = data.socialIcons?.[social.iconId];
  if (path) return `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24"><path fill="currentColor" d="${escape(path)}"/></svg>`;
  return icon('link');
}

function personWorks(works) {
  if (!works.length) return '<div class="empty-state"><p>У каталозі ще немає робіт учасника.</p></div>';
  const groups = groupBy(works.flatMap(work => work.roles.map(role => ({ ...work, role }))), work => work.role);
  const roles = [...new Set([...primaryProfileRoles, ...groups.keys()])].filter(role => groups.has(role));
  return roles.map(role => `<section class="work-role">
    <h3 class="work-role-heading">${escape(profileRoleNames[role] ?? roleNames[role] ?? role)}</h3>
    <div class="card-grid work-grid">${groups.get(role).map(({ anime, release }) => animeCard(anime, release, true)).join('')}</div>
    </section>`).join('');
}

function renderPerson(person) {
  const works = workByPerson.get(person.id) ?? [];
  main.innerHTML = `<section class="detail person-detail"><div class="shell">
    ${crumbs('Команда', person.name)}
    <div class="person-intro"><div class="avatar" aria-hidden="true">${escape(initials(person.name))}</div><div>
    <h1>${escape(person.name)}</h1>${statusBadge(person)}
    ${person.aliases.length ? `<p class="alternate-names">${person.aliases.map(escape).join(' · ')}</p>` : ''}
    ${person.socials.length ? `<div class="social-list" aria-label="Соцмережі">${person.socials.map(social => {
      const label = social.label ?? social.platform;
      return outbound(social.url, `${socialIcon(social)}<span class="sr-only">${escape(label)}</span>`, `class="social-link" title="${escape(label)}"`);
    }).join('')}</div>` : ''}</div></div>
    <div class="section-heading"><h2>Роботи</h2><span>${quantity(works.length, 'реліз', 'релізи', 'релізів')}</span></div>
    ${personWorks(works)}
    </div></section>`;
}

function route(focus = false) {
  if (location.hash === '#main') return;
  const [page, id, requestedRelease] = location.hash.replace(/^#\/?/u, '').split('/');
  let label = 'Каталог аніме';
  const redirect = page === 'anime' ? animeRedirects.get(id) : undefined;
  const anime = page === 'anime' && byAnime.get(redirect?.animeId ?? id);
  const targetRelease = redirect?.releases[requestedRelease] ?? requestedRelease;
  const active = redirect && !anime.releases.some(release => release.id === targetRelease) ? '' : targetRelease;
  if (redirect) history.replaceState(history.state, '', animeHref(anime, active ? { id: active } : null));
  const person = page === 'person' && byPerson.get(id);
  if (person && id !== person.id) history.replaceState(history.state, '', personHref(person));
  if (anime && (!active || anime.releases.some(release => release.id === active))) {
    label = anime.title;
    renderAnime(anime, active);
  } else if (person) {
    label = person.name;
    renderPerson(person);
  } else if (page === 'team') {
    label = 'Команда';
    renderTeam();
  } else if (!page) {
    renderCatalog();
  } else {
    label = 'Сторінку не знайдено';
    main.innerHTML = '<section class="shell empty-state"><h1>Сторінку не знайдено</h1><a href="#/">До каталогу</a></section>';
  }
  document.title = `${label} · Рідний Голос`;
  const currentNav = ['team', 'person'].includes(page) ? 'team' : 'catalog';
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.dataset.nav === currentNav) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  const target = anime && active ? main.querySelector(`[id="release-${CSS.escape(active)}"]`) : null;
  if (target) {
    if (focus) target.focus({ preventScroll: true });
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
  } else if (focus) {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

async function start() {
  try {
    const response = await fetch('./data/catalog.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    data = await response.json();
    if (data.teamMark) {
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
        for (const [personId, credits] of groupBy(release.credits, credit => credit.personId)) {
          if (!workByPerson.has(personId)) workByPerson.set(personId, []);
          workByPerson.get(personId).push({ anime, release, roles: credits.map(credit => credit.role) });
        }
      }
    }
    for (const works of workByPerson.values()) works.sort((a, b) => collator.compare(a.anime.title, b.anime.title));
    searchFields = data.anime.flatMap(fieldsFor);
    route();
    window.addEventListener('hashchange', () => route(true));
  } catch (error) {
    console.error(error);
    main.innerHTML = '<section class="shell empty-state"><h1>Каталог не завантажився</h1><p>Онови сторінку, щоб спробувати знову.</p><button type="button" id="retry">Оновити</button></section>';
    main.querySelector('#retry').addEventListener('click', () => location.reload());
  }
}

document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  main.focus();
});

main.addEventListener('error', event => {
  if (event.target.matches('.poster img')) event.target.hidden = true;
}, true);

start();
