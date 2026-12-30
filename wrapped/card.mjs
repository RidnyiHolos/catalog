import { months, numbers, rank, roleLabels, runtime } from './stats.mjs';

export const palettes = [
  { title: 'Фіолетова', bg: '#211047', mid: '#6441e9', ink: '#fff9ed', pop: '#e0fb70' },
  { title: 'Коралова', bg: '#420e30', mid: '#c32e5e', ink: '#fff4e5', pop: '#ffce66' },
  { title: 'Блакитна', bg: '#081e3d', mid: '#1657bd', ink: '#ebf9ff', pop: '#69f5d6' },
];

export function coverUrl(art, root) {
  const path = art.posterWidth > 320
    ? art.poster.replace('assets/posters/', 'assets/poster-variants/') + '-320.webp' : art.poster;
  return new URL(path, root).href;
}

export async function load(url) {
  const img = new Image();
  img.src = url;
  try {
    await Promise.race([img.decode(), new Promise((_, fail) => setTimeout(fail, 4500))]);
    return img;
  } catch { return null; }
}

export function posterPool(works, root) {
  const ids = new Set();
  const urls = new Map();
  for (const work of works) {
    if (!work.art?.poster || ids.has(work.titleId)) continue;
    const url = coverUrl(work.art, root);
    if (!urls.has(url)) urls.set(url, { url, name: work.name, titleId: work.titleId });
    ids.add(work.titleId);
  }
  return urls;
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export async function cardArt(pool, previous = []) {
  // Keep the original ranking for the first render. Prefer entirely new titles after that.
  const used = new Set(previous.map(image => image.src));
  const available = pool.filter(url => !used.has(url));
  if (previous.length) shuffle(available);
  const loaded = await Promise.all(available.slice(0, 5).map(load));
  const next = loaded.filter(Boolean);
  if (!previous.length) return next;
  if (next.length < 5) {
    next.push(...shuffle([...previous]).slice(0, 5 - next.length));
    shuffle(next);
    if (next.length > 1 && next.every((image, i) => image === previous[i])) next.push(next.shift());
  }
  return next;
}

// Draw the downloadable artwork directly at its target resolution.
export function cardFrame(canvas, theme, story) {
  const { bg, mid, ink, pop } = palettes[theme];
  const h = story ? 1920 : 1350;
  canvas.width = 1080;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const pad = story ? 145 : 0;
  const y = value => value + pad;
  const text = (str, x, top, size, color = ink, weight = 800, width = 960, align = 'left') => {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    do {
      ctx.font = weight + ' ' + size + 'px Inter, "Segoe UI", Arial, sans-serif';
      ctx.letterSpacing = size > 72 ? '-3px' : '0px';
      size -= 2;
    } while (ctx.measureText(str).width > width && size > 14);
    ctx.fillText(str, x, top);
  };
  const rect = (x, top, w, height, radius, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, top, w, height, radius);
    ctx.fill();
  };
  const grad = ctx.createLinearGradient(0, 0, 960, h);
  grad.addColorStop(0, mid); grad.addColorStop(.59, bg); grad.addColorStop(1, bg);
  rect(0, 0, 1080, h, 0, grad);
  ctx.lineWidth = 2;
  ctx.strokeStyle = ink + '30';
  for (let i = 0; i < 30; i++) {
    ctx.beginPath();
    ctx.ellipse(1010, y(108), 205 + i * 13, 72 + i * 9, -.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  [19, 42, 62, 31, 48, 24].forEach((a, i) => rect(60 + i * 13, y(80) - a / 2, 8, a, 5, pop));
  text('Рідний Голос', 154, y(80), 38);
  text('WRAPPED   /   2026', 1020, y(80), 34, ink, 850, 480, 'right');
  return { ctx, text, rect, ink, pop, mid, bg, y, h };
}

export function paint(canvas, group, team, images, theme, story) {
  const { ctx, text, rect, ink, pop, mid, bg, y, h } = cardFrame(canvas, theme, story);
  const view = group;
  const name = group.member?.name ?? 'Вся команда';
  const roles = Object.keys(roleLabels).filter(key => group.releasesByRole.has(key));
  const solo = roles.length === 1 ? roles[0] : null;
  const multi = roles.length > 1;
  text(name, 54, y(multi ? 184 : 211), multi ? 124 : 139, ink, 900, 967);
  if (multi) {
    const width = 960 / roles.length;
    const extra = story ? 34 : 0;
    rect(60, y(260), 960, 132 + extra, 28, bg + '9c');
    roles.forEach((role, i) => {
      const left = 60 + width * i;
      const center = left + width / 2;
      if (i) rect(left - 1, y(284), 2, 84 + extra, 1, ink + '52');
      text(numbers(group.releasesByRole.get(role)), center, y(306 + extra / 3),
        story ? 74 : 62, pop, 900, width - 35, 'center');
      text(roleLabels[role], center, y(362 + extra * .75), story ? 38 : 33, ink, 700, width - 24, 'center');
    });
  } else if (solo) {
    text(roleLabels[solo], 62, y(320), 46, pop, 800);
    const start = 96 + ctx.measureText(roleLabels[solo]).width;
    const bars = Math.floor((1020 - start) / 16);
    for (let i = 0; i < bars; i++) {
      const amp = 7 + Math.abs(Math.sin(i * .27) * Math.cos(i * .61)) * 48;
      rect(start + i * 16, y(320) - amp / 2, 8, amp, 4, pop + 'bb');
    }
  } else {
    text('Аніме, серіали й кіно українською', 62, y(320), 40, pop, 700, 964);
  }
  const offset = multi ? (story ? 96 : 62) : 0;
  const top = y(394 + offset);
  const high = (story ? 580 : 385) - offset;
  const delta = story ? 195 : 0;
  const count = Math.max(3, images.length);
  const w = 1150 / count;
  ctx.save();
  ctx.translate(540, top + high / 2);
  ctx.rotate(-.068);
  for (let i = 0; i < count; i++) {
    ctx.save();
    const cx = (i - (count - 1) / 2) * w;
    ctx.translate(cx, 0);
    ctx.transform(1, 0, -.14, 1, 0, 0);
    ctx.beginPath();
    ctx.roundRect(-w / 2 + 5, -high / 2, w - 10, high, 20);
    ctx.clip();
    ctx.transform(1, 0, .14, 1, 0, 0);
    const im = images[i - Math.floor((count - images.length) / 2)];
    if (im) {
      const scale = Math.max((w + high * .15) / im.width, high / im.height);
      const iw = im.width * scale, ih = im.height * scale;
      ctx.drawImage(im, -iw / 2, -high / 2 - (ih - high) * .25, iw, ih);
    } else {
      rect(-w, -high, 2 * w, 2 * high, 0, i % 2 ? mid : pop);
      for (let a = -12; a <= 12; a++) {
        const height = (Math.cos(a * .92) * .35 + .48) * high;
        rect(a * 21 - 5, -height / 2, 11, height, 6, i % 2 ? pop : mid);
      }
    }
    ctx.restore();
  }
  ctx.restore();
  const base = y(849) + delta;
  text(group.member ? 'МІЙ РІК У ЦИФРАХ' : 'РІК У ЦИФРАХ', 60, base, 26, pop, 800);
  if (view.seconds > 0) {
    const duration = runtime(view.seconds);
    const centerY = base + 4;
    const width = duration.length > 9 ? 332 : 284;
    const left = 1020 - width;
    rect(left, centerY - 33, width, 66, 33, pop);
    ctx.save();
    ctx.strokeStyle = bg;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(left + 40, centerY, 17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(left + 40, centerY - 10);
    ctx.lineTo(left + 40, centerY);
    ctx.lineTo(left + 48, centerY + 5);
    ctx.stroke();
    ctx.restore();
    text(duration, left + (width + 48) / 2, centerY, 42, bg, 850, width - 91, 'center');
  }
  const soloLabels = { voice: 'Озвучені релізи', sound: 'Зведені релізи', translation: 'Перекладені релізи' };
  const metrics = solo
    ? [[view.releasesByRole.get(solo), soloLabels[solo]], [view.titles.size, 'Тайтли']]
    : [[view.titles.size, 'Тайтли'], [view.total, 'Релізи']];
  metrics.push([view.days.size, 'Дні з релізами']);
  metrics.forEach(([num, label], i) => {
    const x = (solo ? [58, 457, 753] : [58, 372, 753])[i];
    const primary = solo && i === 0;
    text(numbers(num), x, base + 91, primary ? 116 : 100, primary ? pop : ink, 900,
      primary ? 365 : !solo && i === 1 ? 350 : 263);
    text(label, x + 3, base + 168, 32, ink, 600, primary ? 360 : 290);
  });
  const bottom = h - (story ? 232 : 128);
  if (story) {
    const tags = rank(view.tags).slice(0, 3).map(([tag]) => tag);
    text(tags.join('   /   '), 60, base + 238, 34, pop, 700, 960);
  }
  const maximum = Math.max(...view.months);
  view.months.forEach((n, i) => {
    const height = 6 + n / maximum * (story ? 166 : 99);
    const x = 60 + i * 81;
    rect(x, bottom - height, 66, height, 8, i === view.peak ? pop : n ? ink + '99' : ink + '55');
    if (n) text(numbers(n), x + 33, bottom - height - 22, 24, i === view.peak ? pop : ink, 750, 73, 'center');
    text(months[i].slice(0, 3), x + 33, bottom + 27, 22, ink, 600, 75, 'center');
  });
  text(team.period, 60, bottom + 88, 25, ink, 600);
  text('t.me/ridnyiholos', 1020, bottom + 88, 27, pop, 750, 490, 'right');
}
