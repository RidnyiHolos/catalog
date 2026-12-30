import { activity, months, numbers, rank, roleLabels, rolesOf, runtime, summarize } from './stats.mjs';
import { cardArt, coverUrl, load, paint, palettes, posterPool } from './card.mjs';
import { pickerMarkup, setupPicker } from './picker.mjs';
import { genreImage, genrePicks } from './genre.mjs';
import { cardURL, setupShare, sharedPicks, shareMarkup, titleCodes } from './share.mjs';

const base = new URL('../', import.meta.url);
const version = new URL(import.meta.url).search;
let cached;
let palette = 0;
let story = false;
const monthLabel = m => months[m].slice(0, 3);
const svg = path => '<svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
const editIcon = svg('m15 5 4 4M4 20l4.5-1L20 7.5a2.8 2.8 0 0 0-4-4L4.5 15Z');
const editButton = attrs => `<button class="wr-edit-art" ${attrs} aria-label="Обрати тайтли"
  title="Обрати тайтли" aria-haspopup="dialog">${editIcon}</button>`;
const down = svg('M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5');
const shareButton = `<button class="wr-quiet" data-share disabled aria-label="Поділитися" title="Поділитися">
  ${svg('M12 15V3m-5 5 5-5 5 5M5 12H3v8h18v-8h-2')}<span>Поділитися</span></button>`;
const shuffleIcon = svg('M3 6h2c5 0 9 12 14 12h2m-3-3 3 3-3 3M3 18h2c2 0 3.5-1.6 5-3.5M14 9c1.5-1.9 3-3 5-3h2m-3-3 3 3-3 3');
const arrow = svg('M5 12h14m-6-6 6 6-6 6');
const caret = svg('m6 9 6 6 6-6');
const bars = svg('M3 10v4m4-9v14m5-17v20m5-16v12m4-8v4');

async function loadStats(data, byAnime) {
  const response = await fetch(new URL('data/wrapped-2026.json' + version, base));
  if (!response.ok) throw new Error('Wrapped ' + response.status);
  const snapshot = await response.json();
  const forPeriod = period => summarize(snapshot, data.people, byAnime, data.wrapped2026, period);
  return { ...forPeriod(''), forPeriod, codes: titleCodes(snapshot.projects),
    genreOrder: new Map(snapshot.genreOrder.map((key, i) => [key, i])) };
}

export async function renderWrapped(host, id, ctx) {
  const { data, byAnime, escape: esc, sectionHref, animeHref, quantity } = ctx;
  cached ??= loadStats(data, byAnime).catch(error => { cached = null; throw error; });
  const { team, members, forPeriod, genreOrder, codes } = await cached;
  if (!host.isConnected) return;
  const href = pid => sectionHref('wrapped/2026' + (pid ? '/' + pid : ''));
  const selected = id ? members.get(id) : team;
  if (!selected) {
    host.innerHTML = '<h1>Профіль недоступний</h1><a class="wr-action" href="' + href() + '">До підсумків команди</a>';
    return;
  }
  const incoming = new URLSearchParams(location.hash.split('?')[1]);
  if (incoming.has('titles')) {
    const color = Number(incoming.get('color'));
    palette = Number.isInteger(color) && color >= 0 && color < palettes.length ? color : 0;
    story = incoming.get('size') === 'story';
  }
  const stats = selected;
  const choicesByUrl = posterPool(stats.works, base);
  const posters = [...choicesByUrl.keys()];
  const name = id ? selected.member.name : 'Вся команда';
  const participants = [team, ...members.values()];
  const pos = participants.indexOf(selected);
  const next = step => href(participants[(pos + step + participants.length) % participants.length].member?.id);
  const titles = n => quantity(n, 'тайтл', 'тайтли', 'тайтлів');
  const units = n => quantity(n, 'реліз', 'релізи', 'релізів');
  const people = n => quantity(n, 'учасник', 'учасники', 'учасників');
  const heading = id ? rolesOf(stats.byRole).join(' · ') : people(members.size) + ' у команді';
  const cardRoles = id ? Object.keys(roleLabels).filter(role => stats.releasesByRole.has(role))
    .map(role => roleLabels[role] + ' — ' + units(stats.releasesByRole.get(role))).join(', ') : heading;
  const highlights = [[numbers(stats.titles.size), 'Тайтли'], [numbers(stats.total), 'Релізи'], [numbers(stats.days.size), 'Дні з релізами']];
  const { monthly, daily: dayCounts } = activity(stats.works);
  const max = Math.max(...monthly);
  const peak = monthly.indexOf(max);
  const ranking = (rows, labels, suffix, clickable = false) => rows.map(([key, count]) => {
    const tag = clickable ? 'a' : 'div';
    return '<' + tag + (clickable ? ' href="' + href(key) + '"' : '') + ' class="wr-rank"><span>' + esc(labels(key)) +
      '</span><strong>' + suffix(count) + '</strong><i style="width:' + count / rows[0][1] * 100 + '%"></i></' + tag + '>';
  }).join('');
  const swatches = palettes.map((item, i) => '<button class="wr-swatch" style="--shade:' + item.mid + ';--spot:' + item.pop +
    '" data-palette="' + i + '" aria-label="' + item.title + '" title="' + item.title + '"></button>').join('');
  const figures = highlights.map(([value, label]) => '<div><b>' + value + '</b><span>' + label + '</span></div>').join('');
  const panel = (title, content) => '<section class="wr-box"><h2>' + title + '</h2>' + content + '</section>';
  function typeSummary(group) {
    const extras = group.total - group.movies - group.episodes;
    return [group.episodes && quantity(group.episodes, 'серія', 'серії', 'серій'),
      group.movies && quantity(group.movies, 'фільм', 'фільми', 'фільмів'),
      extras && ('Спецрелізи й OVA — ' + extras)].filter(Boolean).join(' · ');
  }
  const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
  const days = Array.from({ length: team.dayCount }, (_, i) => new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(5, 10));
  const best = Math.max(1, ...dayCounts.values());
  const cells = days.map(date => {
    const count = dayCounts.get(date) ?? 0;
    const label = date.split('-').reverse().join('.') + ' · ' + units(count);
    return '<button data-day="' + date + '" style="--strength:' + (count ? 25 + Math.round(75 * Math.sqrt(count / best)) : 0) +
      '%" title="' + label + '" aria-label="' + label + '" tabindex="-1"></button>';
  }).join('');
  host.innerHTML = `
    <div class="wr-top"><h1>Рідний Голос <em>Wrapped 2026</em></h1><span>${team.period}</span></div>
    <div class="wr-hero">
      <div class="wr-intro">
        <div class="wr-picker"><button data-pick aria-haspopup="dialog">${bars}<span>${id ? 'Змінити учасника' : 'Знайти картку учасника'}</span>${caret}</button>
          <a class="wr-prev" aria-label="Попередня картка" href="${next(-1)}">${arrow}</a>
          <a aria-label="Наступна картка" href="${next(1)}">${arrow}</a></div>
        <h2 class="wr-name" style="--name:${Math.min(78, 835 / Math.max(name.length, 1))}px">${esc(name)}</h2>
        <p class="wr-roles">${heading}</p>
        <div class="wr-figures">${figures}</div>
        <p class="wr-info">${typeSummary(stats)}</p>
        <div class="wr-controls">
          <div class="wr-paints" role="group" aria-label="Колір картки">${swatches}</div>
          <div class="wr-sizes" role="group" aria-label="Формат картки">
            <button data-size="post">Допис 4:5</button><button data-size="story">Історія 9:16</button>
          </div>
          ${posters.length > 1 ? `<button class="wr-quiet wr-shuffle" data-shuffle disabled>
            ${shuffleIcon} ${posters.length > 5 ? 'Інші тайтли' : 'Перемішати'}
          </button>` : ''}
        </div>
        <div class="wr-save"><button class="wr-action" data-save disabled>${down} Зберегти PNG</button>
          ${shareButton}
          <button class="wr-quiet" data-open disabled title="Збільшити" aria-label="Збільшити">
            ${svg('M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6M10 7v6m-3-3h6')}</button></div>
        <div class="wr-message" role="status"></div>
      </div>
      <div class="wr-preview"><div class="wr-art-frame"><canvas aria-label="Картка ${esc(name)}. ${cardRoles}. ${titles(stats.titles.size)}, ${units(stats.total)}, днів з релізами — ${stats.days.size}. Тривалість релізів — ${runtime(stats.seconds)}." width="1080" height="1350"></canvas>
        ${posters.length > 1 ? editButton('data-pick-art disabled') : ''}
      </div></div>
    </div>
    <div class="wr-blocks">
      <section class="wr-box wr-months">
        <div class="wr-line"><h2>Ритм року</h2><button data-all>Весь рік</button></div>
        <p data-month-label aria-live="polite"></p>
        <div class="wr-chart">${monthly.map((v, i) => `<button data-month="${i}" aria-label="${months[i]} · ${units(v)}" title="${months[i]} · ${units(v)}">
          <span style="height:${Math.max(3, v / max * 80)}%"><strong>${v}</strong></span><small>${monthLabel(i)}</small></button>`).join('')}</div>
      </section>
      <section class="wr-box wr-time"><h2>Марафон</h2><b></b>
        <p>Орієнтовна тривалість релізів</p><p data-time-period></p>
      </section>
    </div>
    <section class="wr-box wr-calendar">
      <div class="wr-line"><h2>Дні з релізами</h2><span data-streak></span></div>
      <div class="wr-weeks"><div>${weekdays.map(day => '<small>' + day + '</small>').join('')}</div>
        <div class="wr-days" role="group" aria-label="Календар релізів за 2026 рік">${cells}</div></div>
      <div class="wr-line"><span data-day-text aria-live="polite"></span>
        <label class="wr-date">Обрати день <input type="date" data-date min="2026-01-01" max="2026-${days.at(-1)}"></label><small>Менше <i></i> Більше</small></div>
    </section>
    <div class="wr-line wr-period" hidden>
      <div role="status"><strong></strong><span></span></div>
      <button data-reset>Весь рік ✕</button>
    </div>
    <div class="wr-panels"></div>
    <div class="wr-line wr-library"><h2>Тайтли року</h2><input type="search" placeholder="Знайти тайтл" aria-label="Знайти тайтл"></div>
    <div data-results></div><button class="wr-quiet" data-more>Показати ще</button>
    <dialog class="wr-dialog" data-members aria-label="Виберіть учасника">
      <div class="wr-line"><h2>Чия картка?</h2><button data-close aria-label="Закрити">✕</button></div>
      <input autofocus type="search" aria-label="Знайти учасника" placeholder="Введіть нік">
      <div class="wr-choices"></div>
    </dialog>
    <dialog class="wr-dialog wr-large" aria-label="Зображення картки"><div class="wr-line"><a download>Зберегти PNG</a>${shareButton}<button data-close aria-label="Закрити">✕</button></div>
      <div class="wr-art-frame"><img alt="Картка ${esc(name)}">
        ${posters.length > 1 ? editButton('data-edit-expanded disabled') : ''}
      </div>
    </dialog>
    ${shareMarkup}
    ${pickerMarkup}
    <dialog class="wr-dialog wr-large wr-genre">
      <div class="wr-line"><a download>Зберегти PNG</a>${shareButton}
        <button data-close aria-label="Закрити">✕</button></div>
      <p role="status"></p>
      <div class="wr-art-frame"><img hidden alt="">${editButton('data-edit-genre hidden')}</div>
    </dialog>`;
  const $ = selector => host.querySelector(selector);
  const all = selector => host.querySelectorAll(selector);
  let period = '';
  let filtered = stats;
  let peakDay;
  const dayPicker = $('[data-date]');
  const selectedDay = () => period.length === 5 ? period : peakDay;
  const dayText = $('[data-day-text]');
  const activeDay = date => {
    const cell = $('[data-day="' + date + '"]');
    dayText.textContent = cell ? (date === peakDay ? 'Рекорд · ' : '') + cell.title : 'Немає релізів';
  };
  const dayGrid = $('.wr-days');
  const dayButtons = Array.from(all('[data-day]'));
  dayButtons[0].tabIndex = 0;
  const showDay = event => activeDay(event.target.dataset.day);
  dayGrid.addEventListener('focusin', showDay);
  dayGrid.onpointerover = showDay;
  dayGrid.onclick = event => {
    const day = event.target.dataset.day;
    if (day) choosePeriod(day);
  };
  dayPicker.onchange = () => {
    if (dayPicker.validity.valid) choosePeriod(dayPicker.value.slice(5), false);
  };
  dayGrid.onpointerleave = event => {
    if (event.pointerType === 'mouse') activeDay(dayGrid.querySelector(':focus-visible')?.dataset.day ?? selectedDay());
  };
  dayGrid.onkeydown = event => {
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    const target = dayButtons[dayButtons.indexOf(event.target) + step];
    if (target) {
      for (const cell of dayButtons) cell.tabIndex = -1;
      target.tabIndex = 0;
      target.focus();
    }
  };
  dayGrid.onfocusout = () => activeDay(selectedDay());
  const dialog = $('[data-members]');
  const picker = dialog.querySelector('input');
  const normalize = str => str.toLocaleLowerCase('uk').replace(/[^\p{L}\p{N}]/gu, '');
  function choices() {
    const query = normalize(picker.value);
    $('.wr-choices').innerHTML = participants.filter(g => !query || [g.member?.name ?? 'Вся команда', ...(g.member?.aliases ?? [])]
      .some(n => normalize(n).includes(query))).map(g => `<a href="${href(g.member?.id)}" ${g === selected ? 'aria-current="page"' : ''}>
       <span>${esc(g.member?.name ?? 'Вся команда')}</span>${g.total ? '<small>' + titles(g.titles.size) + '</small>' : ''}</a>`).join('') || '<p>Нікого не знайдено</p>';
  }
  $('[data-pick]').onclick = () => { picker.value = ''; choices(); dialog.showModal(); picker.focus(); };
  picker.oninput = choices;
  picker.onkeydown = event => {
    if (event.key === 'Enter') $('.wr-choices a')?.click();
  };
  for (const modal of all('dialog')) {
    modal.querySelector('[data-close]').onclick = () => modal.close();
    modal.onclick = event => { if (event.target === modal) modal.close(); };
  }

  const canvas = $('canvas');
  const save = $('[data-save]');
  const open = $('[data-open]');
  const expanded = $('.wr-large');
  const share = setupShare($('[data-share-fallback]'));
  const shareMain = $('.wr-save [data-share]');
  const shareExpanded = expanded.querySelector('[data-share]');
  const mainFile = () => 'RH-Wrapped-2026-' + (id || 'team') + (story ? '-story' : '') + '.png';
  function shareCard(png, filename, picks, tag) {
    const url = cardURL(base, codes, { id, story, palette, period, tag, picks });
    const title = ['Рідний Голос Wrapped 2026', name, tag].filter(Boolean).join(' · ');
    return share({ png, filename, url, title });
  }
  const pickArt = setupPicker($('[data-art-picker]'), esc, normalize, byAnime);
  const pickButtons = all('[data-pick-art], [data-edit-expanded]');
  const shuffleButton = $('[data-shuffle]');
  let art = [];
  let ready = false;
  function redraw() {
    for (const b of all('[data-size]')) b.setAttribute('aria-pressed', String(story === (b.dataset.size === 'story')));
    for (const b of all('[data-palette]')) b.setAttribute('aria-pressed', String(palette === +b.dataset.palette));
    paint(canvas, selected, team, art, palette, story);
    canvas.classList.toggle('wr-story', story);
    save.disabled = open.disabled = shareMain.disabled = shareExpanded.disabled = !ready;
    if (shuffleButton) shuffleButton.disabled = !ready;
    for (const button of pickButtons) button.disabled = !ready;
    canvas.setAttribute('aria-busy', String(!ready));
  }
  for (const b of all('[data-size]')) b.onclick = () => { story = b.dataset.size === 'story'; redraw(); };
  for (const b of all('[data-palette]')) b.onclick = () => { palette = +b.dataset.palette; redraw(); };
  async function updatePosters(manual) {
    ready = false;
    redraw();
    const images = manual
      ? await Promise.all(manual.map(item => load(item.url)))
      : await cardArt(posters, art);
    if (!host.isConnected) return;
    const failed = images.some(image => !image);
    $('.wr-message').textContent = failed ? 'Не вдалося завантажити постер. Спробуйте інший тайтл.' : '';
    if (!failed) art = images;
    ready = true;
    redraw();
    if (expanded.open) exportCard(true);
  }
  if (shuffleButton) shuffleButton.onclick = () => updatePosters();
  for (const button of pickButtons) button.onclick = () => {
    const items = [...choicesByUrl.values()];
    const selected = art.map(img => choicesByUrl.get(img.src));
    for (const item of items) {
      if (selected.length >= 5) break;
      if (!selected.includes(item)) selected.push(item);
    }
    pickArt({ label: name + ' · 2026', items, selected, onApply: updatePosters });
  };
  const sharedTag = incoming.get('genre');
  updatePosters(sharedTag ? undefined : sharedPicks([...choicesByUrl.values()], incoming, codes));
  function exportCard(show) {
    const link = expanded.querySelector('a');
    link.download = mainFile();
    try {
      link.href = canvas.toDataURL('image/png');
      if (!show) {
        link.click();
        return;
      }
      expanded.querySelector('img').src = link.href;
      if (!expanded.open) expanded.showModal();
    } catch {
      $('.wr-message').textContent = 'Не вдалося створити PNG. Оновіть сторінку та повторіть спробу.';
    }
  }
  shareMain.onclick = shareExpanded.onclick = () => {
    try {
      const png = expanded.open ? expanded.querySelector('img').src : canvas.toDataURL('image/png');
      return shareCard(png, mainFile(), art.map(img => choicesByUrl.get(img.src)));
    } catch {
      $('.wr-message').textContent = 'Не вдалося створити PNG. Оновіть сторінку та повторіть спробу.';
    }
  };
  save.onclick = () => exportCard(false);
  open.onclick = () => exportCard(true);
  canvas.onclick = () => { if (ready) exportCard(true); };
  let limit = 12;
  const search = $('.wr-library input');
  function renderList() {
    const q = normalize(search.value);
    const list = filtered.works.filter(w => !q || [w.name, w.edition, w.title?.originalTitle, ...(w.title?.names ?? [])].some(v => v && normalize(v).includes(q)));
    $('[data-results]').innerHTML = list.slice(0, limit).map(w => {
      const entries = w.entries;
      const cap = w.edition && w.name !== w.edition ? w.edition : '';
      const url = w.release ? animeHref(w.title, w.release) : 'https://t.me/ridnyiholos/' + entries[0].posts[0].id;
      const episodes = period.length === 5 ? entries.filter(e => e.kind === 'season').map(e => e.ep) : [];
      const episodeLabel = episodes.length ? (episodes.length === 1 ? 'Серія ' : 'Серії ') + episodes.join(', ') : '';
      const label = [cap, episodeLabel, ...rolesOf(w.roles)].filter(Boolean).join(' · ');
      return `<a class="wr-work" href="${esc(url)}">${w.art?.poster ? '<img loading="lazy" src="./' + esc(w.art.poster) + '" alt="">' : '<i>' + bars + '</i>'}
       <span>${esc(w.name)}<small>${esc(label)}</small></span><b>${units(entries.length)}</b>${arrow}</a>`;
    }).join('') || '<p>За цими умовами немає релізів.</p>';
    $('[data-more]').hidden = list.length <= limit;
  }
  const genreDialog = $('.wr-genre');
  const shareGenre = genreDialog.querySelector('[data-share]');
  const editGenre = $('[data-edit-genre]');
  const customGenres = new Map();
  let request = 0;
  async function openGenre(tag, params) {
    const items = genrePicks(filtered, tag, genreOrder, Infinity);
    if (!items.length) return;
    const key = period + '/' + tag;
    if (params) {
      const restored = sharedPicks(items, params, codes);
      if (restored) customGenres.set(key, restored);
    }
    const picks = customGenres.get(key) ?? items.slice(0, 5);
    const current = ++request;
    const link = genreDialog.querySelector('[download]');
    const image = genreDialog.querySelector('img');
    const status = genreDialog.querySelector('p');
    const label = period ? name + ' · ' + $('.wr-period strong').textContent : name;
    genreDialog.setAttribute('aria-label', tag + ' · ' + label);
    link.removeAttribute('href');
    shareGenre.disabled = true;
    image.hidden = true;
    status.textContent = 'Готуємо картку…';
    editGenre.hidden = items.length < 2;
    editGenre.onclick = () => {
      const options = items.map(item => ({
        ...item, url: item.art?.poster ? coverUrl(item.art, base) : ''
      }));
      const selected = picks.map(p => options.find(o => o.titleId === p.titleId));
      pickArt({ label: tag + ' · ' + label, items: options, selected, onApply: draft => {
        customGenres.set(key, draft);
        openGenre(tag);
      } });
    };
    if (!genreDialog.open) genreDialog.showModal();
    try {
      const url = await genreImage({ picks, root: base, tag, label, units, theme: palette, story });
      if (request !== current || !genreDialog.open) return;
      image.alt = tag + ' · ' + label + '. ' + picks.map(p => p.name + ', ' + units(p.count)).join('. ');
      image.src = link.href = url;
      link.download = ['RH-Wrapped-2026', id || 'team', period, tag.replace(/[^\p{L}\p{N}]+/gu, '-')].filter(Boolean).join('-') + '.png';
      shareGenre.onclick = () => shareCard(url, link.download, picks, tag);
      shareGenre.disabled = false;
      image.hidden = false;
      status.textContent = '';
    } catch {
      if (request === current) status.textContent = 'Не вдалося створити картку. Спробуйте ще раз.';
    }
  }
  genreDialog.onclose = () => {
    genreDialog.querySelector('img').removeAttribute('src');
    genreDialog.querySelector('[download]').removeAttribute('href');
  };
  function genreRows(rows) {
    if (!rows.length) return '<p>Поки без жанрів</p>';
    const icon = svg('M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM3 17l5-5 4 4 4-5 5 5M8 8h.01');
    const items = rows.map(([tag, count]) => `<div class="wr-rank wr-tag">
      <span>${esc(tag)}</span><strong>${titles(count)}</strong>
      <button data-genre="${esc(tag)}" aria-haspopup="dialog" aria-label="Відкрити картку «${esc(tag)}»">${icon}Картка</button>
      <i style="width:${count / rows[0][1] * 100}%"></i></div>`).join('');
    return '<div class="wr-tags" id="wr-tags">' + items + '</div>' + (rows.length > 5
      ? '<button class="wr-toggle" aria-expanded="false" aria-controls="wr-tags">Усі жанри (' + rows.length + ')</button>' : '');
  }
  $('.wr-panels').onclick = event => {
    const genre = event.target.closest('[data-genre]');
    if (genre) return openGenre(genre.dataset.genre);
    const toggle = event.target.closest('.wr-toggle');
    if (!toggle) return;
    const expanded = $('.wr-tags').classList.toggle('wr-show-all');
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.textContent = expanded ? 'Згорнути' : 'Усі жанри (' + filtered.tags.size + ')';
    $('.wr-tags').scrollTop = 0;
  };

  function renderPanels() {
    const box = $('.wr-panels');
    box.hidden = !filtered.total;
    if (!filtered.total) { box.innerHTML = ''; return; }
    const roles = rank(filtered.byRole);
    const stamps = rank(filtered.tags);
    const colleagues = rank(filtered.colleagues).slice(0, 5);
    const formats = [['Озвучення', filtered.dub], ['Субтитри', filtered.sub],
      ['В обох форматах', filtered.dub + filtered.sub - filtered.total]].sort((a, b) => b[1] - a[1]);
    box.innerHTML =
      panel(id ? 'Ролі в тайтлах' : 'Команда за ролями',
        ranking(roles, r => roleLabels[r], id ? titles : people) || '<p>Немає даних про ролі</p>') +
      panel('Жанри й теми', genreRows(stamps)) +
      (id && stats.colleagues.size
        ? panel('Спільні тайтли', ranking(colleagues, key => members.get(key).member.name, titles, true)
          || '<p>За цей період спільного озвучення немає.</p>')
        : panel('Формати релізів', ranking(formats, key => key, units)));
  }

  function choosePeriod(value, toggle = true) {
    period = toggle && value === period ? '' : value;
    if (period) {
      const result = forPeriod(period);
      filtered = id ? result.members.get(id) : result.team;
    } else filtered = stats;
    const day = period.length === 5;
    const month = period ? Number(period.slice(0, 2)) - 1 : -1;
    const active = period ? month : peak;
    const label = day ? period.split('-').reverse().join('.') + '.2026' : months[active];
    const duration = !filtered.total ? '0 хв' : period && filtered.seconds < 3600
      ? '≈ ' + Math.round(filtered.seconds / 60) + ' хв' : runtime(filtered.seconds);
    const summary = titles(filtered.titles.size) + ' · ' + units(filtered.total);
    $('[data-month-label]').textContent = period ? 'Вибрано · ' + label + ' · ' + units(filtered.total)
      : 'Пік року · ' + months[peak] + ' · ' + units(monthly[peak]);
    $('.wr-time b').textContent = duration;
    $('[data-time-period]').textContent = period ? label : '';
    $('.wr-period').hidden = !period;
    $('.wr-period strong').textContent = label;
    $('.wr-period span').textContent = summary + ' · ' + duration;
    $('.wr-library h2').textContent = period ? 'Тайтли · ' + label : 'Тайтли року';
    for (const b of all('[data-month]')) {
      b.classList.toggle('wr-peak', +b.dataset.month === active);
      b.setAttribute('aria-pressed', String(!day && +b.dataset.month === month));
    }
    dayPicker.value = day ? '2026-' + period : '';
    let run = 0, longestRun = 0;
    peakDay = null;
    for (const cell of dayButtons) {
      const date = cell.dataset.day;
      const inMonth = !period || date.startsWith(period.slice(0, 2));
      cell.classList.toggle('wr-dim', !inMonth);
      cell.setAttribute('aria-pressed', String(date === period));
      if (inMonth && dayCounts.get(date) > (dayCounts.get(peakDay) ?? 0)) peakDay = date;
      if (inMonth && dayCounts.has(date)) run++;
      else run = 0;
      longestRun = Math.max(longestRun, run);
    }
    const anchor = day ? period : days.find(date => date.startsWith(period));
    for (const cell of dayButtons) cell.tabIndex = cell.dataset.day === anchor ? 0 : -1;
    const streak = 'Найдовша серія · ' + quantity(longestRun, 'день', 'дні', 'днів') + ' поспіль';
    $('[data-streak]').textContent = day ? typeSummary(filtered) || 'Немає релізів' : streak;
    activeDay(selectedDay());
    limit = 12;
    renderPanels();
    renderList();
  }
  for (const b of all('[data-month]')) b.onclick = () => choosePeriod(String(+b.dataset.month + 1).padStart(2, '0'));
  $('[data-all]').onclick = $('[data-reset]').onclick = () => choosePeriod('');
  search.oninput = () => { limit = 12; renderList(); };
  $('[data-more]').onclick = () => { limit += 24; renderList(); };
  const sharedPeriod = incoming.get('period');
  choosePeriod(sharedPeriod && days.some(day => day === sharedPeriod || day.slice(0, 2) === sharedPeriod)
    ? sharedPeriod : '');
  if (sharedTag && filtered.tags.has(sharedTag)) openGenre(sharedTag, incoming);
}
