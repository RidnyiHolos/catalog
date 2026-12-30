import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { titleCodes } from './share.mjs';
import { roleLabels } from './stats.mjs';

export async function wrappedAssets(root, people) {
  const read = file => readFile(join(root, 'wrapped', file), 'utf8');
  const [raw, css, page, card, stats, genre, picker, share] = await Promise.all(
    ['2026.json', 'page.css', 'page.mjs', 'card.mjs', 'stats.mjs', 'genre.mjs', 'picker.mjs', 'share.mjs'].map(read));
  const snapshot = JSON.parse(raw);
  const codes = [...titleCodes(snapshot.projects).values()];
  assert(codes.every(Number.isSafeInteger) && codes.length === new Set(codes).size, 'Invalid Wrapped share codes');
  // Only catalog keys are needed to order genre cards, including separately ranked editions.
  const order = JSON.parse(await read('genre-order.json'));
  const keys = new Set(snapshot.projects.flatMap(({ key }) => [key, key.split('/')[0]]));
  assert(Array.isArray(order) && order.every(key => keys.has(key)) && new Set(order).size === order.length,
    'Invalid Wrapped genre order');
  snapshot.genreOrder = order;
  // Wrapped has its own credits list without changing the catalog's team profiles.
  const roster = Object.fromEntries(people
    .filter(p => p.id === 'atomi' || (p.status === 'member' && p.id !== 'zacard'))
    .map(p => [p.id, p.id === 'atomi' ? 'Atomic' : p.name]));
  for (const set of snapshot.sets) {
    for (const [role, ids] of Object.entries(set)) {
      if (!Object.hasOwn(roleLabels, role)) { delete set[role]; continue; }
      set[role] = ids.filter(id => Object.hasOwn(roster, id));
      if (!set[role].length) delete set[role];
    }
  }
  const active = new Set();
  const unique = new Set();
  // Combined episodes share one video. Only the first episode carries its runtime.
  const combined = new Map(snapshot.combined.map(([key, ep, first]) => [key + '/' + ep, first]));
  for (const project of snapshot.projects) {
    for (const [ep, , dub, sub, time, override] of project.units) {
      const key = project.key + '/' + ep;
      assert(!unique.has(key) && (dub || sub) && Number.isFinite(time), 'Invalid Wrapped episode ' + key);
      if (combined.has(key)) {
        const first = project.units.find(unit => unit[0] === combined.get(key));
        assert(time === 0 && first?.[4] > 0 && first[2] === dub && first[3] === sub &&
          JSON.stringify(override) === JSON.stringify(first[5]), 'Invalid combined episode ' + key);
      } else assert(time > 0, 'Missing runtime for ' + key);
      unique.add(key);
      for (const id of [dub, sub].filter(Boolean)) {
        const post = snapshot.posts[id];
        const credits = post && snapshot.sets[override?.[id] ?? post[1]];
        assert(credits, 'Missing Wrapped post ' + id);
        for (const [role, ids] of Object.entries(credits)) {
          if (id === dub || role === 'translation') for (const person of ids) active.add(person);
        }
      }
    }
  }
  for (const id of Object.keys(roster)) if (!active.has(id)) delete roster[id];
  return { roster, page, css, card, stats, genre, picker, share, json: JSON.stringify(snapshot) };
}

export async function writeWrapped(output, assets, version) {
  const directory = join(output, 'wrapped');
  await mkdir(directory, { recursive: true });
  const hashed = source => source.replace(/\.\/(stats|card|genre|picker|share)\.mjs/gu, path => path + '?v=' + version);
  await Promise.all([
    writeFile(join(directory, 'page.mjs'), hashed(assets.page)),
    writeFile(join(directory, 'card.mjs'), hashed(assets.card)),
    writeFile(join(directory, 'stats.mjs'), assets.stats),
    writeFile(join(directory, 'picker.mjs'), assets.picker),
    writeFile(join(directory, 'share.mjs'), assets.share),
    writeFile(join(directory, 'genre.mjs'), hashed(assets.genre)),
    writeFile(join(output, 'data', 'wrapped-2026.json'), assets.json),
  ]);
}
