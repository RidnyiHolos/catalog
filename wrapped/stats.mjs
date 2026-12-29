export const roleLabels = { voice: 'Озвучення', sound: 'Звук', translation: 'Переклад' };
export const rolesOf = roles => Object.keys(roleLabels).filter(role => roles.has(role)).map(role => roleLabels[role]);
export const months = 'Січень Лютий Березень Квітень Травень Червень Липень Серпень Вересень Жовтень Листопад Грудень'.split(' ');
export const numbers = value => value.toLocaleString('uk-UA');
export const runtime = seconds => seconds < 3600 ? '< 1 год' : '≈ ' + numbers(Math.round(seconds / 3600)) + ' год';

function summary(member) {
  return { member, titles: new Set(), works: [], byRole: new Map(), releasesByRole: new Map(), colleagues: new Map(), tags: new Map(),
    months: Array(12).fill(0), days: new Set(), total: 0, seconds: 0, movies: 0,
    episodes: 0, dub: 0, sub: 0, reports: 0 };
}

function addToSet(map, label, value) {
  if (!map.has(label)) map.set(label, new Set());
  map.get(label).add(value);
}

export function rank(map) {
  return [...map].map(([key, values]) => [key, values.size])
    .sort(([a, av], [b, bv]) => bv - av || a.localeCompare(b, 'uk'));
}

// An interactive period includes each release once if either format appeared in it.
// The annual card retains its original first-release distribution.
export function activity(works) {
  const monthly = Array(12).fill(0);
  const daily = new Map();
  for (const work of works) {
    for (const { posts } of work.entries) {
      for (const month of new Set(posts.map(p => Number(p.date.slice(0, 2)) - 1))) monthly[month]++;
      for (const date of new Set(posts.filter(p => !p.weekly).map(p => p.date))) {
        daily.set(date, (daily.get(date) || 0) + 1);
      }
    }
  }
  return { monthly, daily };
}

// Credits belong to the release announcement. A combined batch can cover several episodes.
export function summarize(snapshot, people, anime, roster, period = '') {
  const team = summary(null);
  const cutoff = snapshot.snapshot.slice(0, 10);
  team.period = '01.01 — ' + cutoff.split('-').reverse().join('.');
  team.dayCount = 1 + (Date.parse(cutoff) - Date.UTC(2026, 0, 1)) / 86400000;
  const members = new Map(people.filter(p => Object.hasOwn(roster, p.id))
    .map(p => ({ ...p, name: roster[p.id], aliases: [p.name, ...(p.aliases ?? [])] }))
    .sort((a, b) => a.name.localeCompare(b.name, 'uk'))
    .map(p => [p.id, summary(p)]));
  const sets = snapshot.sets.map(group => {
    const roles = new Map();
    for (const [role, ids] of Object.entries(group)) {
      if (!Object.hasOwn(roleLabels, role)) continue;
      for (const id of ids) if (members.has(id)) addToSet(roles, id, role);
    }
    return roles;
  });
  for (const project of snapshot.projects) {
    const [titleId, releaseId] = project.key.split('/');
    const title = anime.get(titleId);
    const release = title?.releases.find(item => item.id === releaseId);
    const name = title?.title ?? project.title ?? titleId;
    const edition = release?.title ?? project.edition ?? '';
    const art = release?.poster ? release : title;
    const records = new Map();
    function credit(group, unit, posts, roles) {
      let work = records.get(group);
      if (!work) {
        work = { name, edition, art, title, release, titleId, roles: new Set(), entries: [], seconds: 0 };
        records.set(group, work);
        group.works.push(work);
        if (!group.titles.has(titleId)) {
          group.titles.add(titleId);
          for (const tag of title?.tags ?? []) addToSet(group.tags, tag, titleId);
        }
      }
      for (const role of roles) {
        // Each role occurs once per release, even when both formats credit it.
        group.releasesByRole.set(role, (group.releasesByRole.get(role) ?? 0) + 1);
        work.roles.add(role);
        addToSet(group.byRole, role, titleId);
      }
      const [ep, kind, , , seconds] = unit;
      const entries = posts.sort((a, b) => a.id - b.id);
      const first = entries[0];
      const month = Number(first.date.slice(0, 2)) - 1;
      work.entries.push({ ep, kind, posts: entries, month, seconds });
      group.months[month]++;
      for (const entry of entries) if (!entry.weekly) group.days.add(entry.date);
      if (first.weekly) group.reports++;
      group.total++;
      if (kind === 'movie') group.movies++;
      if (kind === 'season') group.episodes++;
      group.seconds += seconds;
      work.seconds += seconds;
      if (entries.some(p => p.format === 'dub')) group.dub++;
      if (entries.some(p => p.format === 'sub')) group.sub++;
    }
    for (const unit of project.units) {
      const posts = [];
      const participants = new Map();
      for (const [format, id] of [['dub', unit[2]], ['sub', unit[3]]]) {
        if (!id) continue;
        const [date, index, weekly] = snapshot.posts[id];
        // Filter before merging the formats so credits and partners belong to this period.
        if (period && (!date.startsWith(period) || (period.length === 5 && weekly))) continue;
        const entry = { format, id, date, weekly };
        posts.push(entry);
        for (const [person, roles] of sets[unit[5]?.[id] ?? index]) {
          const eligible = [...roles].filter(role => format === 'dub' || role === 'translation');
          if (!eligible.length) continue;
          if (!participants.has(person)) participants.set(person, { roles: new Set(), posts: [] });
          const part = participants.get(person);
          part.posts.push(entry);
          for (const role of eligible) part.roles.add(role);
        }
      }
      if (!posts.length) continue;
      credit(team, unit, posts, []);
      for (const [id, part] of participants) {
        credit(members.get(id), unit, part.posts, part.roles);
        for (const role of part.roles) addToSet(team.byRole, role, id);
      }
    }
    // Only voice credits on the same edition count toward shared titles.
    const cast = [...records].filter(([, work]) => work.roles.has('voice')).map(([group]) => group);
    for (const group of cast) {
      for (const other of cast) {
        if (other !== group) addToSet(group.colleagues, other.member.id, titleId);
      }
    }
  }
  for (const item of [team, ...members.values()]) {
    item.works.sort((a, b) => b.entries.length - a.entries.length || a.name.localeCompare(b.name, 'uk'));
    item.peak = item.months.indexOf(Math.max(...item.months));
  }
  return { team, members };
}
