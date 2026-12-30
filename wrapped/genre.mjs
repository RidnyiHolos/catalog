import { cardFrame, coverUrl, load } from './card.mjs';

// Works are editions, while a genre counts each catalog title once.
export function genrePicks(group, tag, ratings) {
  const titles = new Map();
  for (const work of group.works) {
    if (!work.title?.tags?.includes(tag)) continue;
    const { titleId, name, release, entries } = work;
    const edition = ratings.get(titleId + '/' + release?.id);
    const rating = edition ?? ratings.get(titleId);
    const item = titles.get(titleId) ?? { titleId, name, count: 0, score: null, votes: 0 };
    item.count += entries.length;
    // For separately rated films, keep the poster and score from the same edition.
    if (!item.art || (Number.isFinite(rating?.score) && rating.score > (item.score ?? 0))) {
      item.art = work.art?.poster ? work.art : work.title.releases?.find(r => r.poster) ?? work.art;
      if (Number.isFinite(rating?.score)) {
        item.score = rating.score;
        item.votes = rating.votes ?? 0;
        if (edition && work.edition) item.name = name + ' · ' + work.edition;
      }
    }
    if (item.count > entries.length) item.name = name;
    titles.set(titleId, item);
  }
  return [...titles.values()].sort((a, b) =>
    (b.score ?? -1) - (a.score ?? -1) || b.votes - a.votes ||
    b.count - a.count || a.name.localeCompare(b.name, 'uk')).slice(0, 5);
}

function titleLines(ctx, name, width, size) {
  ctx.font = '800 ' + size + 'px Inter, "Segoe UI", Arial, sans-serif';
  ctx.letterSpacing = '0px';
  const measure = value => ctx.measureText(value).width;
  if (measure(name) <= width * 1.14) return { lines: [name], size: Math.min(size, Math.floor(size * width / measure(name))) };
  let best = [name];
  let longest = measure(name);
  for (const match of name.matchAll(/ /gu)) {
    const lines = [name.slice(0, match.index), name.slice(match.index + 1)];
    const max = Math.max(...lines.map(measure));
    if (max < longest) {
      best = lines;
      longest = max;
    }
  }
  return { lines: best, size: Math.min(size, Math.floor(size * width / longest)) };
}

export async function genreImage({ picks, root, tag, label, units, theme, story }) {
  const images = await Promise.all(picks.map(p => p.art?.poster ? load(coverUrl(p.art, root)) : null));
  const canvas = document.createElement('canvas');
  const { ctx, text, rect, ink, pop, mid, bg, y, h } = cardFrame(canvas, theme, story);
  const n = picks.length;
  const rated = picks.some(p => p.score != null);
  const number = i => String(i + 1).padStart(2, '0');
  text(tag, 54, y(217), 140, ink, 900, 968);
  text(label, 60, y(323), 43, pop, 800);
  const w = Math.min((972 / n) - 12, story ? 452 : n === 2 ? 360 : 414);
  const height = Math.min(w * (story ? 1.86 : 1.53), story ? 760 : 610);
  const top = y(story ? 435 : 394);
  ctx.save();
  ctx.translate(540, top + height / 2);
  ctx.rotate(n === 1 ? -.025 : -.055);
  images.forEach((image, i) => {
    ctx.save();
    ctx.translate((i - (n - 1) / 2) * (w + 12) - w / 2, -height / 2);
    ctx.shadowColor = '#05021480';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    rect(0, 0, w, height, 20, mid);
    ctx.shadowColor = 'transparent';
    ctx.clip();
    if (image) {
      const scale = Math.max(w / image.width, height / image.height);
      const iw = image.width * scale, ih = image.height * scale;
      ctx.drawImage(image, (w - iw) / 2, (height - ih) * .28, iw, ih);
    } else {
      for (let j = -7; j <= 7; j++) {
        const length = height * (.18 + .35 * Math.abs(Math.cos(j * .8)));
        rect(w / 2 + j * w / 17 - 3, (height - length) / 2, 6, length, 4, pop);
      }
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink + '50';
    ctx.beginPath();
    ctx.roundRect(0, 0, w, height, 20);
    ctx.stroke();
    rect(12, 14, 60, 51, 15, pop);
    text(number(i), 42, 40, 31, bg, 900, 54, 'center');
    ctx.restore();
  });
  ctx.restore();
  const bottom = h - (story ? 188 : 63);
  const start = top + height + (story ? 90 : 59);
  const row = (bottom - 49 - start) / n;
  const width = rated ? 753 : 887;
  const size = Math.min(53, Math.floor(row * .365));
  picks.forEach((pick, i) => {
    const middle = start + row * (i + .5);
    rect(60, start + i * row, 960, 2, 0, ink + '35');
    text(number(i), 60, middle, 32, ink + 'b8', 800);
    const { lines, size: fitted } = titleLines(ctx, pick.name, width, size);
    const font = Math.min(fitted, Math.floor((row - 44) / lines.length));
    const offset = 17 + (lines.length - 1) * font * .52;
    lines.forEach((line, j) => text(line, 124, middle - offset + j * font * 1.04, font, ink, 800, width));
    text(units(pick.count), 124, middle + offset + (font - 30) * .4, 26, ink + 'ce', 610);
    if (pick.score != null) {
      text('★ ' + pick.score.toFixed(1).replace('.', ','), 1020, middle, 47, pop, 900, 134, 'right');
    }
  });
  text(rated ? 'Оцінки IMDb' : 'Рідний Голос', 60, bottom, 28, ink, 650);
  text('t.me/ridnyiholos', 1020, bottom, 28, pop, 800, 450, 'right');
  return canvas.toDataURL('image/png');
}
