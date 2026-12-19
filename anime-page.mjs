export function animePath(anime, release) {
  return `anime/${anime.id}/${release ? `${release.id}/` : ''}`;
}

export function escape(value) {
  return String(value ?? '').replace(/[&<>"']/gu, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

export function cover(anime) {
  const published = anime.releases.filter(release => release.poster);
  const seasons = published.flatMap(release => {
    const match = /^season-(\d+)(?:-part-(\d+))?$/u.exec(release.id);
    return release.kind === 'season' && match ? [{ release, season: Number(match[1]), part: Number(match[2] ?? 0) }] : [];
  });
  seasons.sort((a, b) => b.season - a.season || b.part - a.part);
  return seasons[0]?.release ?? published.find(release => release.poster === anime.poster) ??
    (anime.poster ? anime : published[published.length - 1]) ?? {};
}

export const posterWidths = [160, 320, 640];
const desktopShell = 'min(1240px, 100vw - 2 * clamp(1.25rem, 3vw, 3rem))';
const desktopGap = 'clamp(1rem, 2vw, 1.65rem)';
export const posterSizes = {
  rail: '42px',
  card: `(max-width: 720px) calc((100vw - 3.1rem) / 2), (max-width: 980px) calc((${desktopShell} - 2 * ${desktopGap}) / 3), calc((${desktopShell} - 3 * ${desktopGap}) / 4)`,
  detail: `(max-width: 720px) min(310px, calc((100vw - 2.3rem) * .72)), min(360px, max(220px, calc((${desktopShell} - clamp(2rem, 6vw, 6.5rem)) * .324324)))`,
  release: '(max-width: 720px) 125px, 132px',
  film: '(max-width: 720px) 125px, 176px',
};

export function posterVariantPath(ref, width) {
  return `assets/poster-variants/${ref.slice('assets/posters/'.length)}-${width}.webp`;
}

export function posterSrcset({ poster, posterWidth }) {
  if (!poster || !Number.isInteger(posterWidth) || posterWidth <= 0) return '';
  const candidates = posterWidths.filter(width => width < posterWidth)
    .map(width => [posterVariantPath(poster, width), width]);
  candidates.push([poster, posterWidth]);
  return candidates.map(([path, width]) => `./${path.split('/').map(encodeURIComponent).join('/')} ${width}w`).join(', ');
}

export const localizationNames = {
  dub: 'Озвучення', sub: 'Субтитри', unknown: 'Формат не вказано',
};

export function releaseLocalization(release) {
  const labels = (release.links ?? []).map(link => link.label ?? '');
  const hasDubLabel = labels.some(label => /озвучення/iu.test(label));
  const hasSubLabel = labels.some(label => /субтитри/iu.test(label));
  const hasVoiceCredit = release.credits?.some(credit => credit.role === 'voice');
  const hasDub = hasDubLabel || hasVoiceCredit;
  const formats = [];
  if (hasDub) formats.push('dub');
  if (hasSubLabel) formats.push('sub');
  return formats;
}
