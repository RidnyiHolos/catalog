export function normalize(value) {
  return value.toLocaleLowerCase('uk').normalize('NFC')
    .replace(/[’'ʼ`]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function distance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, i) => i);
  let beforePrevious;
  for (let i = 1; i <= left.length; i++) {
    const row = [i];
    for (let j = 1; j <= right.length; j++) {
      row[j] = Math.min(row[j - 1] + 1, previous[j] + 1,
        previous[j - 1] + Number(left[i - 1] !== right[j - 1]));
      if (i > 1 && j > 1 && left[i - 1] === right[j - 2] && left[i - 2] === right[j - 1]) {
        row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
      }
    }
    beforePrevious = previous;
    previous = row;
  }
  return previous[right.length];
}

function fuzzyScore(query, value) {
  if (query.length < 3) return 0;
  const words = value.split(' ');
  const terms = query.split(' ');
  const scores = terms.map(term => Math.max(...words.map(word => {
    if (word === term || word.startsWith(term)) return 1;
    if (term.length < 3 || Math.abs(term.length - word.length) > 2) return 0;
    const edits = distance(term, word);
    const limit = term.length >= 6 ? 2 : 1;
    return edits <= limit ? 1 - edits / Math.max(term.length, word.length) : 0;
  })));
  return scores.every(Boolean) ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
}

export function matchFields(fields, input) {
  const query = normalize(input);
  if (!query) return { exact: [], similar: [] };

  const direct = [];
  const similar = [];
  for (const field of fields) {
    const value = normalize(field.value);
    if (!value) continue;
    const rank = value === query ? 3 : value.startsWith(query) ? 2 : value.includes(query) ? 1 : 0;
    if (rank) direct.push({ ...field, rank });
    else {
      const score = fuzzyScore(query, value);
      if (score >= 0.63) similar.push({ ...field, rank: score });
    }
  }
  const bestFirst = (a, b) => b.rank - a.rank || (b.weight ?? 0) - (a.weight ?? 0);
  return { exact: direct.sort(bestFirst), similar: similar.sort(bestFirst) };
}
