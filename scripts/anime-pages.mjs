import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { gameFormats } from '../games.mjs';
import { animePath, cover, escape, localizationNames, posterSizes, posterSrcset, releaseLocalization } from '../anime-page.mjs';

const siteName = 'Рідний Голос';
const catalogTitle = `Каталог аніме · ${siteName}`;
const catalogDescription = 'Каталог українських аніме-релізів команди «Рідний Голос». Знайдіть аніме, озвучення, субтитри й учасників команди.';
const titleOrder = new Intl.Collator('uk', { numeric: true });

function firstPosterPreloads(anime) {
  const ordered = anime.map(item => ({
    item,
    published: item.releases.reduce((latest, release) =>
      release.teamPublishedOn > latest ? release.teamPublishedOn : latest, ''),
  })).sort((a, b) => b.published.localeCompare(a.published) || titleOrder.compare(a.item.title, b.item.title));
  const posters = new Map(ordered.slice(0, 2).map(({ item }) => cover(item)).filter(({ poster }) => poster)
    .map(cover => [cover.poster, cover]));
  return [...posters.values()].map(cover => {
    const srcset = posterSrcset(cover);
    return srcset ? `  <link rel="preload" as="image" imagesrcset="${escape(srcset)}" imagesizes="${posterSizes.card}">` : '';
  }).filter(Boolean);
}

function metadata({ title, description, image, imageAlt, url, canonical = url }) {
  const property = (name, value) => `  <meta property="og:${name}" content="${escape(value)}">`;
  return [
    `  <title>${escape(title)}</title>`,
    `  <meta name="description" content="${escape(description)}">`,
    `  <link rel="canonical" href="${escape(canonical)}">`,
    property('title', title),
    property('description', description),
    property('type', 'website'),
    property('site_name', siteName),
    property('locale', 'uk_UA'),
    property('url', url),
    ...(image ? [property('image', image), property('image:alt', imageAlt)] : []),
  ].join('\n');
}

function documentHtml(template, depth, head, content, route = './') {
  const base = depth ? '../'.repeat(depth) : './';
  return template
    .replace(/^  <title>[^\n]+\n/mu, '')
    .replace(/  <meta name="description"[^\n]+/u, () => head)
    .replace(/(<meta charset="utf-8">)/u, `$1\n  <base href="${base}">`)
    .replace('class="skip-link" href="#main"', `class="skip-link" href="${route}#main"`)
    .replace(/(<main\b[^>]*>)[\s\S]*?(<\/main>)/u, (_, start, end) => start + content + end);
}

function releaseLinks(anime) {
  return `<ul>${anime.releases.map(release => {
    const formats = releaseLocalization(release).map(format => localizationNames[format]);
    return `<li><a href="${animePath(anime, release)}">${escape(release.title)}</a>${formats.map(name => ` · ${name}`).join('')}</li>`;
  }).join('')}</ul>`;
}

export function gamePath(game, edition) {
  return `games/${game.id}/${edition ? `${edition.id}/` : ''}`;
}

function gameLinks(game) {
  return `<ul>${game.editions.map(edition => `<li><a href="${gamePath(game, edition)}">${escape(edition.title)}</a></li>`).join('')}</ul>`;
}

function gamePoster(game) {
  return game.poster ? `<div class="detail-cover"><div class="poster"><img class="poster-image" src="${escape(game.poster)}" srcset="${escape(posterSrcset(game))}" sizes="${posterSizes.detail}" alt="${escape(game.title)}"></div></div>` : '';
}

export async function writeAnimePages(output, template, anime, teamMark, siteUrl, games = []) {
  const root = new URL(siteUrl);
  if (!['https:', 'http:'].includes(root.protocol) || root.username || root.password || root.search || root.hash) {
    throw new Error('SITE_URL must be an absolute HTTP(S) URL without credentials, query or fragment');
  }
  if (!root.pathname.endsWith('/')) root.pathname += '/';
  const absolute = path => new URL(path, root).href;
  const defaultImage = teamMark ? absolute(teamMark) : undefined;
  const siteHead = [metadata({ title: catalogTitle, description: catalogDescription, url: root.href,
    image: defaultImage, imageAlt: siteName }), ...firstPosterPreloads(anime)].join('\n');
  const links = anime.map(item => `<li><a href="${animePath(item)}">${escape(item.title)}</a></li>`).join('');
  const catalogHtml = documentHtml(template, 0, siteHead,
    `<section class="shell"><h1>Каталог аніме</h1><p>${escape(catalogDescription)}</p><ul>${links}</ul></section>`);

  const urls = [root.href, absolute('games/')];
  for (const item of anime) {
    const canonical = absolute(animePath(item));
    urls.push(canonical);
    for (const release of [null, ...item.releases]) {
      const route = animePath(item, release);
      const title = release && release.title !== item.title ? `${item.title} · ${release.title}` : item.title;
      const synopsis = release?.description || item.description || item.releases.find(entry => entry.description)?.description;
      const description = (synopsis || `${title} у каталозі команди «Рідний Голос». Випуски, посилання й учасники локалізації.`).replace(/\s+/gu, ' ').trim();
      const summary = [...description].length > 240 ? `${[...description].slice(0, 237).join('').replace(/\s+\S*$/u, '')}…` : description;
      const featured = release?.poster ? release : cover(item);
      const poster = featured.poster;
      const srcset = posterSrcset(featured);
      const head = metadata({ title: `${title} · ${siteName}`, description: summary, url: absolute(route),
        canonical, image: poster ? absolute(poster) : defaultImage, imageAlt: poster ? title : siteName });
      const content = `<section class="detail"><div class="shell"><h1>${escape(title)}</h1>
        ${item.originalTitle ? `<p>${escape(item.originalTitle)}</p>` : ''}
        ${poster ? `<div class="detail-cover"><div class="poster"><img class="poster-image" src="${escape(poster)}" srcset="${escape(srcset)}" sizes="${posterSizes.detail}" alt="${escape(title)}"></div></div>` : ''}
        <p class="description">${escape(description)}</p>
        ${item.tags?.length ? `<p>${item.tags.map(escape).join(' · ')}</p>` : ''}
        <h2>Сезони та релізи</h2>${releaseLinks(item)}</div></section>`;
      const file = join(output, route, 'index.html');
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, documentHtml(template, release ? 3 : 2, head, content, route));
    }
  }
  for (const game of games) {
    urls.push(absolute(gamePath(game)));
    for (const edition of game.editions) urls.push(absolute(gamePath(game, edition)));
  }
  await Promise.all([
    writeFile(join(output, 'index.html'), catalogHtml),
    writeFile(join(output, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${absolute('sitemap.xml')}\n`),
    writeFile(join(output, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(url => `  <url><loc>${escape(url)}</loc></url>`).join('\n')}\n</urlset>\n`),
  ]);
}

export async function writeGamePages(output, template, games, teamMark, siteUrl) {
  const root = new URL(siteUrl);
  if (!['https:', 'http:'].includes(root.protocol) || root.username || root.password || root.search || root.hash) {
    throw new Error('SITE_URL must be an absolute HTTP(S) URL without credentials, query or fragment');
  }
  if (!root.pathname.endsWith('/')) root.pathname += '/';
  const absolute = path => new URL(path, root).href;
  const gamesRoute = 'games/';
  const defaultImage = teamMark ? absolute(teamMark) : undefined;
  const siteName = 'Рідний Голос';
  const catalogTitle = `Українізатори ігор · ${siteName}`;
  const catalogDescription = 'Українські локалізації ігор команди «Рідний Голос». Версії, платформи, формати й посилання.';
  const siteHead = metadata({ title: catalogTitle, description: catalogDescription, url: absolute(gamesRoute), image: defaultImage, imageAlt: siteName });
  const links = games.map(game => `<li><a href="${gamePath(game)}">${escape(game.title)}</a></li>`).join('');
  const catalogHtml = documentHtml(template, 1, siteHead,
    `<section class="shell"><h1>Каталог ігор</h1><p>${escape(catalogDescription)}</p><ul>${links}</ul></section>`, gamesRoute);
  await mkdir(join(output, 'games'), { recursive: true });
  await writeFile(join(output, 'games', 'index.html'), catalogHtml);

  for (const game of games) {
    const gameRoute = gamePath(game);
    const gameUrl = absolute(gameRoute);
    const gameDescription = game.description.replace(/\s+/gu, ' ').trim();
    const gameSummary = [...gameDescription].length > 240 ? `${[...gameDescription].slice(0, 237).join('').replace(/\s+\S*$/u, '')}…` : gameDescription;
    const gameHead = metadata({ title: `${game.title} · ${siteName}`, description: gameSummary,
      url: gameUrl, image: game.poster ? absolute(game.poster) : defaultImage, imageAlt: game.title });
    const gameContent = `<section class="detail"><div class="shell"><h1>${escape(game.title)}</h1>${gamePoster(game)}
      <p class="description">${escape(gameDescription)}</p>${game.tags?.length ? `<p>${game.tags.map(escape).join(' · ')}</p>` : ''}
      <h2>Видання</h2>${gameLinks(game)}</div></section>`;
    const gameFile = join(output, gameRoute, 'index.html');
    await mkdir(dirname(gameFile), { recursive: true });
    await writeFile(gameFile, documentHtml(template, 2, gameHead, gameContent, gameRoute));
    for (const edition of game.editions) {
      const route = gamePath(game, edition);
      const title = `${game.title} · ${edition.title}`;
      const description = edition.notes?.replace(/\s+/gu, ' ').trim() || gameDescription;
      const summary = [...description].length > 240 ? `${[...description].slice(0, 237).join('').replace(/\s+\S*$/u, '')}…` : description;
      const head = metadata({ title: `${title} · ${siteName}`, description: summary, url: absolute(route),
        canonical: gameUrl, image: game.poster ? absolute(game.poster) : defaultImage, imageAlt: title });
      const formats = edition.formats.map(key => gameFormats[key]).join(' · ');
      const linksHtml = edition.links?.length ? `<ul>${edition.links.map(link => `<li><a href="${escape(link.url)}">${escape(link.label)}</a></li>`).join('')}</ul>` : '<p>Посилання буде додано.</p>';
      const content = `<section class="detail"><div class="shell"><h1>${escape(title)}</h1>${gamePoster(game)}
        <p class="description">${escape(description)}</p><p>${escape(String(edition.year))}${edition.version ? ` · ${escape(edition.version)}` : ''}</p>
        ${edition.platforms?.length ? `<p>Платформи: ${edition.platforms.map(escape).join(' · ')}</p>` : ''}
        ${formats ? `<p>Формати: ${escape(formats)}</p>` : ''}<h2>Посилання</h2>${linksHtml}</div></section>`;
      const file = join(output, route, 'index.html');
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, documentHtml(template, 3, head, content, route));
    }
  }
}
