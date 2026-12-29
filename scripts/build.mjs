import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as simpleIcons from 'simple-icons';
import { writeAnimePages, writeGamePages, writeRanobePages } from './anime-pages.mjs';
import { generatePosterSet } from './generate-posters.mjs';
import { wrappedAssets, writeWrapped } from '../wrapped/build.mjs';
import { gameFormats } from '../games.mjs';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const output = join(root, 'dist');
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const platforms = new Map(Object.values(simpleIcons).filter(icon => icon?.slug).map(icon => [icon.slug, icon]));
platforms.set('linkedin', { title: 'LinkedIn', path: 'M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2ZM8.3 18H5.7V9.6h2.6V18ZM7 8.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3ZM18 18h-2.6v-4.1c0-1-.1-2.2-1.4-2.2s-1.6 1.1-1.6 2.1V18H9.8V9.6h2.5v1.2h.1a2.7 2.7 0 0 1 2.4-1.3c2.6 0 3.2 1.7 3.2 4V18Z' });
const aliases = { twitter: 'x', telegramme: 'telegram', youtu: 'youtube', youtubecom: 'youtube',
  tme: 'telegram', boostyto: 'boosty', tiktokcom: 'tiktok', twitchtv: 'twitch' };
const labels = { telegram: 'Telegram', youtube: 'YouTube', tiktok: 'TikTok', twitch: 'Twitch',
  instagram: 'Instagram', facebook: 'Facebook', x: 'X', discord: 'Discord', github: 'GitHub',
  patreon: 'Patreon', kofi: 'Ko-fi', boosty: 'Boosty', linkedin: 'LinkedIn', reddit: 'Reddit' };
const usedIcons = new Map();
const usedAssets = new Set();
const cyrillic = /\p{Script=Cyrillic}/u;
const originalScript = /[\p{Script=Latin}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\p{Script=Hangul}]/u;

async function records(folder, optional = false) {
  const directory = join(root, 'data', folder);
  const entries = await readdir(directory).catch(error => {
    if (optional && error.code === 'ENOENT') return [];
    throw error;
  });
  const files = entries.filter(file => file.endsWith('.json')).sort();
  assert(optional || files.length, `No JSON files in data/${folder}`);
  const ids = new Set();
  return Promise.all(files.map(async file => {
    try {
      const text = await readFile(join(directory, file), 'utf8');
      const record = JSON.parse(text.replace(/^\uFEFF/u, ''));
      assert(idPattern.test(record.id), 'invalid id');
      assert.equal(file, `${record.id}.json`, 'the file name must match its id');
      assert(!ids.has(record.id), `duplicate id ${record.id}`);
      ids.add(record.id);
      return record;
    } catch (error) {
      throw new Error(`data/${folder}/${file}: ${error.message}`, { cause: error });
    }
  }));
}

function nonempty(value) {
  return typeof value === 'string' && Boolean(value.trim());
}

function strings(value) {
  return Array.isArray(value) && value.every(nonempty);
}

function validateRedirects(record, ids, redirects) {
  assert(strings(record.redirects ?? []), `${record.id}: invalid redirects`);
  for (const redirect of record.redirects ?? []) {
    assert(idPattern.test(redirect) && !ids.has(redirect) && !redirects.has(redirect),
      `${record.id}: conflicting redirect ${redirect}`);
    redirects.add(redirect);
  }
}

function originalName(value) {
  return originalScript.test(value) && !cyrillic.test(value);
}

function fillDisplayTitles(anime) {
  const sourceTitle = anime.title;
  anime.title = sourceTitle.replace(/^(?:\[)?(?:РГ|RH)\s+(?:MVO|DVO|SUB|DUB)\s*\]\s*/iu, '');
  const candidates = [
    /^(.*?)\s*\(([^()]+)\)$/u.exec(anime.title)?.slice(1),
    /^(.+?)\s*\/\s*([^/]+)$/u.exec(anime.title)?.slice(1),
  ].filter(Boolean);
  for (const divided of candidates) {
    const ukrainian = divided.find(title => cyrillic.test(title) && (!originalScript.test(title) || /\b[IVX]+$/u.test(title)));
    const alternate = divided.find(originalName);
    if (!ukrainian || !alternate) continue;
    anime.title = ukrainian.replace(/[\s,–—-]+$/u, '');
    anime.names = [...new Set([...divided.map(title => title.trim()), sourceTitle, ...anime.names])]
      .filter(title => title !== anime.title);
    anime.originalTitle ??= alternate.trim();
    break;
  }
  anime.originalTitle ??= [...anime.names, ...anime.releases.flatMap(release => release.names ?? [])]
    .find(title => originalName(title) && title.toLowerCase() !== anime.title.toLowerCase());
}

function isPublicUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

async function asset(ref, category, owner) {
  if (ref === undefined) return;
  assert(typeof ref === 'string' && ref.startsWith(`assets/${category}/`), `${owner}: invalid ${category} path`);
  const path = resolve(root, ref);
  const directory = join(root, 'assets', category);
  assert(path.startsWith(`${directory}${sep}`), `${owner}: asset escaped its directory`);
  assert((await realpath(path)).startsWith(`${directory}${sep}`) && (await lstat(path)).isFile(), `${owner}: invalid asset`);
  usedAssets.add(ref);
}

function addSocialIcon(social) {
  const key = social.platform.toLowerCase().replace(/[^a-z0-9]+/gu, '');
  const slug = aliases[key] ?? key;
  const icon = platforms.get(slug);
  if (icon && !social.icon) {
    usedIcons.set(slug, icon.path);
    social.iconId = slug;
  } else {
    delete social.iconId;
  }
  social.label ??= labels[slug] ?? icon?.title ?? social.platform;
}

function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(`${value}T`);
}

const [anime, people, announcements, games, ranobe] = await Promise.all([
  records('anime'), records('people'), records('announcements', true), records('games', true), records('ranobe', true),
]);
const peopleIds = new Set(people.map(person => person.id));
const animeIds = new Set(anime.map(item => item.id));
const animeRedirects = new Set();
const personRedirects = new Set();

for (const person of people) {
  const owner = `profile ${person.id}`;
  validateRedirects(person, peopleIds, personRedirects);
  person.aliases ??= [];
  person.socials ??= [];
  assert(nonempty(person.name) && strings(person.aliases), `${owner}: invalid name or aliases`);
  assert(!person.status || ['member', 'former', 'guest'].includes(person.status), `${owner}: invalid status`);
  assert(Array.isArray(person.socials), `${owner}: expected a list of social profiles`);
  for (const social of person.socials) {
    assert(nonempty(social.platform) && isPublicUrl(social.url), `${owner}: invalid social profile`);
    assert(social.label === undefined || nonempty(social.label), `${owner}: invalid social label`);
    await asset(social.icon, 'icons', owner);
    addSocialIcon(social);
  }
}

for (const item of anime) {
  item.names ??= [];
  item.tags ??= [];
  assert(nonempty(item.title) && strings(item.names) && strings(item.tags), `${item.id}: invalid title, names or tags`);
  assert(item.originalTitle === undefined || nonempty(item.originalTitle), `${item.id}: invalid original title`);
  validateRedirects(item, animeIds, animeRedirects);
  await asset(item.poster, 'posters', item.id);
  assert(item.posterHasWordmark === undefined || (item.poster && typeof item.posterHasWordmark === 'boolean'),
    `${item.id}: posterHasWordmark requires a poster`);
  assert(Array.isArray(item.releases) && item.releases.length, `${item.id}: requires a release`);
  const releaseIds = new Set();
  const moviePosters = new Set();
  for (const release of item.releases) {
    const owner = `${item.id}/${release.id}`;
    assert(idPattern.test(release.id) && !releaseIds.has(release.id), `${owner}: invalid or duplicate release id`);
    releaseIds.add(release.id);
    assert(nonempty(release.title) && strings(release.names ?? []), `${owner}: invalid release title or names`);
    assert(['season', 'movie', 'ova', 'special', 'other'].includes(release.kind), `${owner}: invalid kind`);
    assert(['ridnyi-holos', 'robota-holosom'].includes(release.brand), `${owner}: invalid brand`);
    assert(release.teamPublishedOn === undefined || isCalendarDate(release.teamPublishedOn), `${owner}: invalid team publication date`);
    assert(release.seasonNumber === undefined || (release.kind === 'season' && Number.isInteger(release.seasonNumber) && release.seasonNumber > 0),
      `${owner}: invalid season number`);
    if (release.premiere !== undefined) {
      assert(release.premiere && typeof release.premiere === 'object', `${owner}: invalid premiere`);
      const { year, season, source } = release.premiere;
      assert(Number.isInteger(year) && year >= 1900 && year < 2100, `${owner}: invalid premiere year`);
      assert(season === undefined || ['winter', 'spring', 'summer', 'fall'].includes(season), `${owner}: invalid premiere season`);
      assert(source === undefined || isPublicUrl(source), `${owner}: invalid premiere source`);
    }
    await asset(release.poster, 'posters', owner);
    if (release.kind === 'movie' && release.poster) {
      assert(!moviePosters.has(release.poster), `${owner}: poster is already used for another film in this title`);
      moviePosters.add(release.poster);
    }
    assert(release.posterHasWordmark === undefined || (release.poster && typeof release.posterHasWordmark === 'boolean'),
      `${owner}: posterHasWordmark requires a poster`);
    assert(Array.isArray(release.credits), `${owner}: expected a list of credits`);
    const credits = new Set();
    for (const { personId, role } of release.credits) {
      assert(peopleIds.has(personId), `${owner}: unknown person ${personId}`);
      const key = `${personId}:${role}`;
      assert(nonempty(role) && !credits.has(key), `${owner}: invalid or duplicate credit ${key}`);
      credits.add(key);
    }
    assert((release.links ?? []).every(({ label, url }) => nonempty(label) && isPublicUrl(url)), `${owner}: invalid release link`);
    assert((release.sources ?? []).every(isPublicUrl), `${owner}: invalid source URL`);
    if (release.posterSource) assert(isPublicUrl(release.posterSource), `${owner}: invalid poster source`);
  }
  for (const [alias, redirects] of Object.entries(item.releaseRedirects ?? {})) {
    assert(alias === item.id || item.redirects?.includes(alias), `${item.id}: release redirect references unknown alias ${alias}`);
    for (const [from, to] of Object.entries(redirects)) {
      assert(idPattern.test(from) && releaseIds.has(to), `${item.id}: invalid release redirect ${from} to ${to}`);
      assert(alias !== item.id || !releaseIds.has(from), `${item.id}: release redirect conflicts with existing release ${from}`);
    }
  }
  fillDisplayTitles(item);
}

for (const item of announcements) {
  const owner = `announcement ${item.id}`;
  assert([item.title, item.originalTitle, item.description].every(nonempty), `${owner}: requires titles and description`);
  assert(strings(item.tags) && item.tags.length, `${owner}: requires tags`);
  assert(['season', 'movie', 'ova', 'special', 'other'].includes(item.kind), `${owner}: invalid kind`);
  assert(Array.isArray(item.formats) && item.formats.length === new Set(item.formats).size &&
    item.formats.length > 0 && item.formats.every(format => ['dub', 'sub'].includes(format)),
    `${owner}: requires a confirmed localization format`);
  const { year, season } = item.period ?? {};
  assert(Number.isInteger(year) && year >= 1900 && year < 2100 &&
    ['winter', 'spring', 'summer', 'fall'].includes(season), `${owner}: invalid announcement period`);
  assert(item.premiereDate === undefined || isCalendarDate(item.premiereDate),
    `${owner}: invalid premiere date`);
  assert(item.episodes === undefined || (Number.isInteger(item.episodes) && item.episodes > 0),
    `${owner}: invalid episode count`);
  assert(item.seasonNumber === undefined || (item.kind === 'season' && Number.isInteger(item.seasonNumber) && item.seasonNumber > 0),
    `${owner}: invalid season number`);
  assert(nonempty(item.poster) && item.poster.endsWith('.webp'), `${owner}: requires a WebP poster`);
  assert(item.posterHasWordmark === undefined || typeof item.posterHasWordmark === 'boolean',
    `${owner}: invalid posterHasWordmark`);
  await asset(item.poster, 'posters', owner);
  for (const field of ['metadataSource', 'posterSource']) {
    assert(item[field] === undefined || isPublicUrl(item[field]), `${owner}: invalid ${field}`);
  }
}

for (const game of games) {
  const owner = `game ${game.id}`;
  game.names ??= [];
  game.tags ??= [];
  assert(nonempty(game.title) && strings(game.names) && strings(game.tags),
    `${owner}: invalid title, names or tags`);
  assert(nonempty(game.description) && nonempty(game.poster), `${owner}: requires a description and poster`);
  await asset(game.poster, 'posters', owner);
  assert(game.posterSource === undefined || isPublicUrl(game.posterSource), `${owner}: invalid poster source`);
  assert(Array.isArray(game.editions) && game.editions.length, `${owner}: requires an edition`);
  const editionIds = new Set();
  for (const edition of game.editions) {
    const editionOwner = `${owner}/${edition.id}`;
    assert(idPattern.test(edition.id) && !editionIds.has(edition.id),
      `${editionOwner}: invalid or duplicate edition id`);
    editionIds.add(edition.id);
    assert(nonempty(edition.title), `${editionOwner}: invalid title`);
    assert(Number.isInteger(edition.year) && edition.year >= 1970 && edition.year < 2100,
      `${editionOwner}: invalid year`);
    assert(edition.version === undefined || nonempty(edition.version), `${editionOwner}: invalid version`);
    assert(strings(edition.platforms) && edition.platforms.length, `${editionOwner}: requires platforms`);
    assert(strings(edition.formats) && edition.formats.length &&
      edition.formats.every(format => Object.hasOwn(gameFormats, format)),
      `${editionOwner}: invalid formats`);
    assert(Array.isArray(edition.links) && edition.links.length &&
      edition.links.every(({ label, url }) => nonempty(label) && isPublicUrl(url)),
      `${editionOwner}: invalid links`);
    assert(Array.isArray(edition.credits), `${editionOwner}: expected a list of credits`);
    const credits = new Set();
    for (const credit of edition.credits) {
      assert(nonempty(credit?.role), `${editionOwner}: invalid credit role`);
      if (credit.personId === undefined) {
        assert(nonempty(credit.name) && isPublicUrl(credit.url), `${editionOwner}: invalid external credit`);
      } else {
        assert(peopleIds.has(credit.personId) && credit.url === undefined && credit.name === undefined,
          `${editionOwner}: invalid profile credit`);
      }
      const key = `${credit.personId ?? credit.url}:${credit.role}`;
      assert(!credits.has(key), `${editionOwner}: duplicate credit ${key}`);
      credits.add(key);
    }
    assert(Array.isArray(edition.sources) && edition.sources.every(isPublicUrl),
      `${editionOwner}: invalid source URL`);
    assert(edition.teamPublishedOn === undefined || isCalendarDate(edition.teamPublishedOn),
      `${editionOwner}: invalid team publication date`);
    assert(edition.notes === undefined || nonempty(edition.notes), `${editionOwner}: invalid notes`);
    assert(edition.supportUrl === undefined || isPublicUrl(edition.supportUrl),
      `${editionOwner}: invalid support URL`);
    await asset(edition.poster, 'posters', editionOwner);
  }
}

for (const item of ranobe) {
  const owner = `ranobe ${item.id}`;
  item.names ??= [];
  item.tags ??= [];
  assert(nonempty(item.title) && strings(item.names) && strings(item.tags),
    `${owner}: invalid title, names or tags`);
  assert(nonempty(item.description) && nonempty(item.poster), `${owner}: requires a description and poster`);
  await asset(item.poster, 'posters', owner);
  assert(isPublicUrl(item.posterSource), `${owner}: invalid poster source`);
  assert(isCalendarDate(item.teamPublishedOn), `${owner}: invalid team publication date`);
  assert(isPublicUrl(item.source), `${owner}: invalid source URL`);
  assert(Array.isArray(item.parts) && item.parts.length, `${owner}: expected at least one part`);
  for (const [index, part] of item.parts.entries()) {
    const partOwner = `${owner}/parts[${index}]`;
    assert(nonempty(part?.title), `${partOwner}: invalid title`);
    assert(Number.isInteger(part?.count) && part.count > 0, `${partOwner}: invalid count`);
    assert(isPublicUrl(part?.url), `${partOwner}: invalid URL`);
  }
}

const teamMarkPath = 'assets/posters/team-mark.webp';
const teamMark = await lstat(join(root, teamMarkPath)).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (teamMark) await asset(teamMarkPath, 'posters', 'team mark');
for (const size of [26, 52, 78]) {
  await asset(`assets/icons/telegram-localization-${size}.webp`, 'icons', 'Telegram localization markers');
}

const catalog = { anime, games, ranobe, people, announcements, socialIcons: Object.fromEntries(usedIcons), ...(teamMark ? { teamMark: teamMarkPath } : {}) };
const posterRecords = [
  ...anime.flatMap(item => [item, ...item.releases]),
  ...announcements,
  ...games.flatMap(item => [item, ...item.editions]),
  ...ranobe,
];
const posterRefs = [...new Set(posterRecords.map(record => record.poster).filter(Boolean))];

assert(dirname(output) === root && basename(output) === 'dist', 'unexpected build directory');
const existing = await lstat(output).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (existing) {
  assert(existing.isDirectory() && await realpath(output) === output, 'refusing to replace a redirected build directory');
  await rm(output, { recursive: true });
}
await mkdir(join(output, 'data'), { recursive: true });
await mkdir(join(output, 'assets'), { recursive: true });
const posterMeasurements = await generatePosterSet({ sourceRoot: root, outputRoot: output, assetPaths: posterRefs });
for (const record of posterRecords) {
  if (record.poster) record.posterWidth = posterMeasurements.get(record.poster);
}
if (teamMark) {
  const avatar = (await readFile(join(root, teamMarkPath))).toString('base64');
  const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="36 36 440 440">
  <clipPath id="circle"><circle cx="256" cy="256" r="220"/></clipPath>
  <image width="512" height="512" clip-path="url(#circle)" href="data:image/webp;base64,${avatar}"/>
</svg>`;
  await writeFile(join(output, 'favicon.svg'), favicon);
}
const frontEnd = ['index.html', 'styles.css', 'app.mjs', 'search.mjs', 'anime-page.mjs', 'games.mjs', 'ranobe.mjs'];
const [html, css, app, search, animePage, gamesModule, ranobeModule] = await Promise.all(frontEnd.map(name => readFile(join(root, name), 'utf8')));
const worker = await readFile(join(root, 'service-worker.js'), 'utf8');
const wrapped = await wrappedAssets(root, people);
catalog.wrapped2026 = wrapped.roster;
const catalogJson = JSON.stringify(catalog);
const siteUrl = process.env.SITE_URL || 'https://ridnyiholos.github.io/catalog/';
const version = createHash('sha256').update(JSON.stringify([html, css, app, search, animePage, gamesModule, ranobeModule, worker, catalogJson, siteUrl, wrapped]))
  .digest('hex').slice(0, 12);
const htmlWithIcon = teamMark ? html : html.replace(/^  <link rel="icon"[^\n]*\n/m, '');
const versionedHtml = htmlWithIcon.replace('./styles.css', `./styles.css?v=${version}`)
  .replace('./app.mjs', `./app.mjs?v=${version}`)
  .replace('./data/catalog.json', `./data/catalog.json?v=${version}`);
const telegramHtml = versionedHtml
  .replace('<html lang="uk">', '<html lang="uk" data-telegram-catalog>')
  .replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <base href="../">\n  <meta name="robots" content="noindex">')
  .replace('initial-scale=1"', 'initial-scale=1, viewport-fit=cover"')
  .replace(/^  <link rel="manifest"[^\r\n]+\r?\n/mu, '')
  .replace('  <script>', '  <script defer src="https://telegram.org/js/telegram-web-app.js?65"></script>\n  <script>')
  .replaceAll('href="./#/', 'href="./telegram/#/')
  .replace('href="./games/"', 'href="./telegram/#/games/"')
  .replace('href="./ranobe/"', 'href="./telegram/#/ranobe/"');
const versionedApp = app.replace('./wrapped/page.mjs', `./wrapped/page.mjs?v=${version}`)
  .replace('./search.mjs', `./search.mjs?v=${version}`)
  .replace('./anime-page.mjs', `./anime-page.mjs?v=${version}`)
  .replace('./games.mjs', `./games.mjs?v=${version}`)
  .replace('./ranobe.mjs', `./ranobe.mjs?v=${version}`);
await Promise.all([...usedAssets].map(async name => {
  const target = join(output, name);
  await mkdir(dirname(target), { recursive: true });
  await cp(join(root, name), target);
}));
await mkdir(join(output, 'telegram'), { recursive: true });
await Promise.all([
  writeWrapped(output, wrapped, version),
  ...[css + '\n' + wrapped.css, versionedApp, search, animePage, gamesModule, ranobeModule].map((content, index) => writeFile(join(output, frontEnd[index + 1]), content)),
  writeAnimePages(output, versionedHtml, anime, catalog.teamMark, siteUrl, games, ranobe),
  writeGamePages(output, versionedHtml, games, catalog.teamMark, siteUrl),
  writeRanobePages(output, versionedHtml, ranobe, catalog.teamMark, siteUrl),
  writeFile(join(output, 'telegram', 'index.html'), telegramHtml),
  writeFile(join(output, 'service-worker.js'), worker.replace('__CATALOG_VERSION__', version)),
  cp(join(root, 'manifest.webmanifest'), join(output, 'manifest.webmanifest')),
  cp(join(root, 'assets/pwa'), join(output, 'assets/pwa'), { recursive: true }),
  writeFile(join(output, 'data', 'catalog.json'), catalogJson),
  writeFile(join(output, '.nojekyll'), ''),
]);
console.log(`Зібрано ${anime.length} карток, ${anime.reduce((n, item) => n + item.releases.length, 0)} релізів, ${games.length} ігор, ${ranobe.length} ранобе, ${people.length} профілів і ${announcements.length} анонсів.`);
