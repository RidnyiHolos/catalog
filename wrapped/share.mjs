// Use the first release post as a short identifier independent of catalog sorting.
export function titleCodes(projects) {
  const codes = new Map();
  for (const { key, units } of projects) {
    const id = key.split('/')[0];
    let first = codes.get(id) ?? Infinity;
    for (const [, , dub, sub] of units) first = Math.min(first, dub || Infinity, sub || Infinity);
    codes.set(id, first);
  }
  return codes;
}

// Resolve only titles available to this participant, genre and period.
export function sharedPicks(items, params, codes) {
  const ids = params.get('titles')?.split('.') ?? [];
  if (!ids.length || ids.length > 5 || new Set(ids).size !== ids.length) return;
  const picks = ids.map(id => items.find(item => String(codes.get(item.titleId)) === id));
  if (picks.every(Boolean)) return picks;
}

export function cardURL(base, codes, { id, story, palette, period, tag, picks }) {
  const url = new URL(base);
  const params = new URLSearchParams({ color: palette, size: story ? 'story' : 'post' });
  if (period) params.set('period', period);
  if (tag) params.set('genre', tag);
  params.set('titles', picks.map(p => codes.get(p.titleId)).join('.'));
  url.hash = '/wrapped/2026' + (id ? '/' + id : '') + '?' + params;
  return url.href;
}

export const shareMarkup = `
  <dialog class="wr-dialog wr-share-fallback" data-share-fallback aria-labelledby="wr-share-heading">
    <div class="wr-line">
      <h2 id="wr-share-heading">Поділитися карткою</h2>
      <button data-close aria-label="Закрити">✕</button>
    </div>
    <p>Збережи картку й додай посилання до повідомлення.</p>
    <input type="text" readonly aria-label="Посилання на налаштовану картку">
    <div class="wr-share-actions">
      <button class="wr-action" data-copy>Скопіювати посилання</button>
      <a class="wr-quiet" download>Зберегти PNG</a>
    </div>
    <p role="status"></p>
  </dialog>`;

export function setupShare(dialog) {
  const input = dialog.querySelector('input');
  const link = dialog.querySelector('a');
  const status = dialog.querySelector('[role=status]');
  input.onclick = () => input.select();
  dialog.querySelector('[data-copy]').onclick = async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = 'Посилання скопійовано';
    } catch {
      input.focus();
      input.select();
      status.textContent = 'Скопіюй виділене посилання вручну.';
    }
  };
  dialog.onclose = () => link.removeAttribute('href');

  return async ({ png, filename, url, title }) => {
    // Decode the exact preview synchronously to keep the click's user activation.
    if (navigator.share && navigator.canShare) {
      try {
        const raw = atob(png.slice(png.indexOf(',') + 1));
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        const files = [new File([bytes], filename, { type: 'image/png' })];
        const payload = { files, url, title };
        if (navigator.canShare({ files }) && navigator.canShare(payload)) {
          await navigator.share(payload);
          return;
        }
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    if (!dialog.isConnected) return;
    input.value = url;
    status.textContent = '';
    link.download = filename;
    link.href = png;
    dialog.showModal();
  };
}
