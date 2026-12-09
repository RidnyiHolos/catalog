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

export const localizationNames = {
  dub: 'Озвучення', sub: 'Субтитри', both: 'Озвучення + субтитри', unknown: 'Формат не вказано',
};

export function releaseLocalization(release) {
  const labels = (release.links ?? []).map(link => link.label ?? '');
  const hasDubLabel = labels.some(label => /озвучення/iu.test(label));
  const hasSubLabel = labels.some(label => /субтитри/iu.test(label));
  const hasVoiceCredit = release.credits?.some(credit => credit.role === 'voice');
  const hasDub = hasDubLabel || hasVoiceCredit;
  if (hasDub && hasSubLabel) return 'both';
  if (hasDub) return 'dub';
  if (hasSubLabel) return 'sub';
  return 'unknown';
}
