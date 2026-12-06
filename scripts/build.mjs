import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as simpleIcons from 'simple-icons';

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

async function records(folder) {
  const directory = join(root, 'data', folder);
  const files = (await readdir(directory)).filter(file => file.endsWith('.json')).sort();
  assert(files.length, `No JSON files in data/${folder}`);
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

function originalTagKey(tag) {
  return tag.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function originalFromTags(item, tagCounts) {
  const tag = item.tags.find(value => {
    const key = originalTagKey(value);
    return originalName(value) && key.length >= 3 && tagCounts.get(key) === 1 &&
      !/^(?:anime|anitube|fex|hajime|mvo|dvo|dub|sub|tba|trailer|pv|ai ?remaster|web ?rip|bd ?rip|web ?dl|\d+p)$/iu.test(key);
  });
  return tag?.replace(/\s+/gu, ' ').trim();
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

function displayOrder(anime) {
  const hasImage = anime.poster || anime.releases.some(release => release.poster);
  const modern = anime.releases.some(release => release.brand === 'ridnyi-holos');
  return Number(Boolean(hasImage)) * 2 + Number(modern);
}

const [anime, people] = await Promise.all([records('anime'), records('people')]);
const peopleIds = new Set(people.map(person => person.id));
const animeIds = new Set(anime.map(item => item.id));
const animeRedirects = new Set();
const personRedirects = new Set();
const tagCounts = new Map();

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
    assert(item.redirects?.includes(alias), `${item.id}: release redirect references unknown alias ${alias}`);
    for (const [from, to] of Object.entries(redirects)) {
      assert(idPattern.test(from) && releaseIds.has(to), `${item.id}: invalid release redirect ${from} to ${to}`);
    }
  }
  fillDisplayTitles(item);
  for (const key of new Set(item.tags.map(originalTagKey))) {
    tagCounts.set(key, (tagCounts.get(key) ?? 0) + 1);
  }
}
for (const item of anime) item.originalTitle ??= originalFromTags(item, tagCounts);

const teamMarkPath = 'assets/posters/team-mark.webp';
const teamMark = await lstat(join(root, teamMarkPath)).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (teamMark) await asset(teamMarkPath, 'posters', 'team mark');

const collator = new Intl.Collator('uk', { numeric: true });
anime.sort((a, b) => displayOrder(b) - displayOrder(a) || collator.compare(a.title, b.title));
const catalog = { anime, people, socialIcons: Object.fromEntries(usedIcons), ...(teamMark ? { teamMark: teamMarkPath } : {}) };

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
const frontEnd = ['index.html', 'styles.css', 'app.mjs', 'search.mjs'];
const [html, css, app, search] = await Promise.all(frontEnd.map(name => readFile(join(root, name), 'utf8')));
const version = createHash('sha256').update(css).update(app).update(search).digest('hex').slice(0, 12);
const versionedHtml = html.replace('./styles.css', `./styles.css?v=${version}`).replace('./app.mjs', `./app.mjs?v=${version}`);
const versionedApp = app.replace('./search.mjs', `./search.mjs?v=${version}`);
await Promise.all([...usedAssets].map(async name => {
  const target = join(output, name);
  await mkdir(dirname(target), { recursive: true });
  await cp(join(root, name), target);
}));
await Promise.all([
  ...[versionedHtml, css, versionedApp, search].map((content, index) => writeFile(join(output, frontEnd[index]), content)),
  writeFile(join(output, 'data', 'catalog.json'), JSON.stringify(catalog)),
  writeFile(join(output, '.nojekyll'), ''),
]);
console.log(`Зібрано ${anime.length} карток, ${anime.reduce((n, item) => n + item.releases.length, 0)} релізів і ${people.length} профілів.`);
