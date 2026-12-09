"""Convert Telegram post metadata to a draft catalog in a new directory."""

import argparse
import collections
import json
import re
import unicodedata
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit


ROLE_PATTERN = re.compile(
    r'^\s*[^\w\n]{0,10}(?P<label>переклад(?: і редактура)?|перекладач(?:ка)?|'
    r'(?:ролі\s+)?озвуч(?:или|ували|ував|ила|ення)|звук(?:ар|орежисер)?|'
    r'робота (?:зі|із|з|над) звуком|редактор(?:ка)?|редактура|редагування|'
    r'постер|прев[’\']?ю|таймінг|робота (?:з|над) відео)\s*\**\s*:\s*(.*)$', re.I)
PROGRESS = re.compile(r'\[\s*\d{1,3}\s*(?:[-–—,]\s*\d{1,3}\s*)*(?:з|із|of|/)\s*(?:\d{1,3}|x{1,3}|х{1,3}|\?{1,3})(?:\s*\+\s*OVA)?\s*\]', re.I)
EPISODE = re.compile(r'(?:сері[яїю]|епізод)\s*(?:№\s*)?\d{1,3}\s*(?:із|з)\s*(?:\d+|x{1,3}|х{1,3})', re.I)
FIRST_EPISODE = re.compile(r'^\s*[^\w\n]{0,8}додано\s+(?:першу\s+серію|перший\s+епізод)\b', re.I | re.M)
SEASON = re.compile(r'(?:\b(\d{1,2})\s*(?:[-–]\s*(?:й|ий))?\s*(?:сезон|season)\b|\b(?:сезон|season)\s*(\d{1,2})\b|\b(\d{1,2})(?:st|nd|rd|th)\s+season\b)', re.I)
PART = re.compile(r'(?:\b(?:частина|часть|part|cour)\s*(\d{1,2})\b|\b(\d{1,2})\s*частина\b)', re.I)
MARKDOWN_LINK = re.compile(r'\[([^\]]+)\]\((https?://[^)]+)\)')
URL = re.compile(r'https?://[^\s<>]+')
TAG = re.compile(r'(?<!\w)#([\w’\-]+)')
SOCIAL = {'t.me': 'telegram', 'telegram.me': 'telegram', 'youtube.com': 'youtube', 'youtu.be': 'youtube',
          'tiktok.com': 'tiktok', 'twitch.tv': 'twitch', 'instagram.com': 'instagram', 'facebook.com': 'facebook',
          'x.com': 'x', 'twitter.com': 'x', 'linktr.ee': 'linktree', 'boosty.to': 'boosty', 'threads.net': 'threads',
          'bsky.app': 'bluesky', 'patreon.com': 'patreon', 'm.youtube.com': 'youtube'}
TRANSLIT = dict(zip('абвгґдежзиіїйклмнопрстуфхцчшщьюяє', (
    'a', 'b', 'v', 'h', 'g', 'd', 'e', 'zh', 'z', 'y', 'i', 'yi', 'y', 'k', 'l', 'm', 'n', 'o',
    'p', 'r', 's', 't', 'u', 'f', 'kh', 'ts', 'ch', 'sh', 'shch', '', 'iu', 'ia', 'ie'), strict=True))
TRANSLIT.update({'ø': 'o', 'ŧ': 't', 'Ⱥ': 'a', 'ⱥ': 'a', 'ɨ': 'i', 'ы': 'y', 'э': 'e', 'ё': 'yo', 'ъ': ''})


def normalize(value):
    value = unicodedata.normalize('NFKC', value).casefold()
    value = re.sub(r"['’ʼ`\u200b\ufeff]", '', value)
    return ' '.join(re.findall(r'[^\W_]+', value, re.UNICODE))


def slug(value):
    value = ''.join(TRANSLIT.get(char, char) for char in normalize(value))
    value = unicodedata.normalize('NFKD', value).encode('ascii', 'ignore').decode()
    return re.sub('[^a-z0-9]+', '-', value).strip('-')


def unique(items):
    return list(dict.fromkeys(items))


def canonical_genre(genre):
    genre = genre.strip().capitalize()
    return {'Щоденність': 'Щодення', 'Екшн': 'Бойовик'}.get(genre, genre)


def role_for(label):
    label = label.lower()
    if label.startswith('переклад'):
        return 'translation'
    if 'озвуч' in label:
        return 'voice'
    if 'звук' in label:
        return 'sound'
    if label.startswith(('редак', 'редаг')):
        return 'editing'
    if label == 'таймінг':
        return 'timing'
    if label == 'постер' or label.startswith('прев'):
        return 'poster'
    return None


def plain(text):
    return MARKDOWN_LINK.sub(r'\1', text).replace('**', '')


def clean_title(value):
    value = re.sub(r'^\s*(?:[\W_]{0,8})\[?(?:РГ|RG|Робота Голосом|AniTube\s*\+\s*РГ|MVO|SUB|DVO|DUB)\]\s*', '', plain(value), flags=re.I)
    value = re.sub(r'^(?:назва|аніме|тайтл)\s*:\s*', '', value, flags=re.I)
    value = re.sub(r'\[(?:\d|h26[45]|x26[45]|WEB|BDRip|DVDRip|UKR|1080p|2160p).*$', '', value, flags=re.I)
    value = re.sub(r'\s*[-–—]?\s*\b\d+\s+серія$', '', value, flags=re.I)
    return value.strip(' \t\u00a0"«»“”🎬🎙️▶💬📝🔸❗🔹🖊#*_[]–—')


def parse_title(text):
    for raw in text.splitlines():
        match = PROGRESS.search(raw)
        if match:
            title = clean_title(raw[:match.start()])
            if len(title) >= 3 and not re.match(r'^(?:додан|(?:серія|епізод)\s*(?:№\s*)?\d|вийш|озвучен|завантаж)', title, re.I):
                return title
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    special = re.search(r'(?:додано|реліз|повнометраж\w*).{0,24}(?:фільм|\bOVA\b)|\bповнометраж\w*', text[:550], re.I)
    for line in lines[:12]:
        header = re.search(r'\s+\[(?:WEB|BDRip|DVD|UKR)', line, re.I)
        if header and (special or re.search(r'\b(?:фільм|OVA|OAD)\b', line[:header.start()], re.I)):
            return clean_title(line[:header.start()])
    for line in lines[:9]:
        if re.match(r'^.{0,3}назва\s*:', plain(line), re.I):
            title = re.sub(r'^.{0,3}назва\s*:', '', plain(line), flags=re.I)
            if EPISODE.search(text) or len(title) < 125:
                return clean_title(title)
    for line in lines[:12]:
        if line != lines[0] and not re.match(r'^\[(?:РГ|RG|Робота Голосом)\]', line, re.I):
            continue
        file_header = re.match(r'^(.+?)\s+\[(?:WEB|BDRip|DVDRip)[^\]]*\].*\[(?:UKR|DUB|SUB|MVO|DVO)\b',
                               plain(line), re.I)
        if file_header:
            return clean_title(file_header[1])
    if lines:
        first = clean_title(lines[0])
        complete_release = re.match(r'^[🎙️💬]+\s*\S', lines[0]) and any(
            re.fullmatch(r'Додано з (?:озвученням(?: (?:та|і) субтитрами)?|субтитрами)[!.]?', line, re.I)
            for line in lines[1:5]
        )
        if 2 < len(first) < 170 and (
            EPISODE.search(text)
            or complete_release
            or (re.search(r'(^|\W)(?:повнометражний фільм|ova|компіляція — повний сезон)\b', text[:460], re.I)
                and not first.startswith('Реліз'))
            or (re.search(r'\[(?:UKR|WEB|BDRip|DVDRip)', lines[0], re.I)
                and re.search(r'\b(фільм|ova)\b', text[:420], re.I))
        ):
            return clean_title(re.split(r'\[(?:WEB|BDRip|UKR|DVDRip)', first, flags=re.I)[0])
    return None


def first_number(pattern, value):
    match = pattern.search(value)
    return int(next(group for group in match.groups() if group)) if match else None


def strip_subdivision(value):
    value = SEASON.sub('', PART.sub('', value))
    value = re.sub(r'\s+(?:part|season)\b\s*\)?$', '', value, flags=re.I)
    return re.sub(r'\(\s*[,·-]?\s*\)', '', value).strip(' ,:;.-–—(').strip()


def clean_link(value):
    try:
        parsed = urlsplit(value.strip().rstrip(').,;'))
        if parsed.scheme not in ('https', 'http') or not parsed.hostname or parsed.username or parsed.password:
            return None
        host = parsed.hostname.lower().removeprefix('www.')
        if not re.fullmatch(r'[a-z0-9.-]+\.[a-z]{2,}', host):
            return None
        return host, urlunsplit(('https', parsed.netloc, parsed.path.rstrip('/'), parsed.query, ''))
    except ValueError:
        return None


def social_link(url):
    link = clean_link(url)
    if not link or link[0] not in SOCIAL:
        return None
    host, value = link
    parsed = urlsplit(value)
    if not parsed.path or parsed.path.startswith(('/+', '/joinchat/', '/c/', '/mediareser', '/ridnyiholos', '/robotaholosom')):
        return None
    if host in ('t.me', 'telegram.me') and parsed.path.count('/') > 1:
        return None
    return SOCIAL[host], urlunsplit(('https', host, parsed.path, '', ''))


def credit_rows(text):
    lines = text.splitlines()
    song_credits = False
    for index, line in enumerate(lines):
        if not line.strip():
            song_credits = False
        if re.match(r'^\s*над переспівом\b', plain(line), re.I):
            song_credits = True
        match = ROLE_PATTERN.match(line)
        if not match:
            continue
        label, value = match.groups()
        role = role_for(label)
        if role is None:
            continue
        if song_credits and role not in ('translation', 'editing'):
            continue
        if not value.strip() and index + 1 < len(lines):
            value = lines[index + 1]
            if ROLE_PATTERN.match(value):
                continue
        value = re.sub(r'\([^()]*\)', '', plain(value))
        for name in re.split(r'[,;•]| +(?:та|і|й|and|далі|&|\+) +| +(?=\d{1,2}\+)', value, flags=re.I):
            name = re.sub(r'^\s*(?:(?:\d{1,2}(?:[-–]\d{1,2}|\+|:|\.)\s*)|[-–—@*]+\s*)', '', name).strip(' .:!\u200b\ufeff')
            if (1 < len(name) <= 45 and len(name.split()) <= 5 and re.search(r'\w', name)
                    and not URL.search(name) and normalize(name) not in ('команда', 'робота голосом', 'рг', 'рідний голос', 'невідомо', 'відсутній', 'поки недоступне')):
                yield name, role
                if label.lower() == 'переклад і редактура':
                    yield name, 'editing'


def release_links(post, mode):
    text = post['text']
    choices = []
    for label, url in post.get('links', []):
        link = clean_link(url)
        if not link:
            continue
        host, address = link
        path = urlsplit(address).path
        if path.startswith(('/+', '/joinchat', '/c/')):
            continue
        if host in ('t.me', 'telegram.me') and path.strip('/').split('/', 1)[0].casefold() == 'rh_medialib':
            continue
        if host == 'fex.net' and re.match(r'^/(?:[a-z]{2}/)?s/[^/]+$', path, flags=re.I):
            choices.append(('FEX', address))
        elif host == 'coani.net' and path.startswith('/catalog/') and any(
            url in line for line in text.splitlines() if re.match(r'переглянути можна', line, re.I)
        ):
            choices.append(('Coani.net', address))
        elif host in ('t.me', 'telegram.me') and path.startswith('/mediareser_smartphone/'):
            choices.append(('ТГ · смартфони', address))
        elif host in ('t.me', 'telegram.me') and path.startswith('/mediareser/'):
            channel_mode = 'SUB' if re.search('суб|sub', label, re.I) else 'MVO' if re.search('озвуч|dub|mvo', label, re.I) else mode
            choices.append(('ТГ · субтитри' if channel_mode == 'SUB' else 'ТГ · озвучення' if channel_mode == 'MVO' else 'ТГ · медіатека', address))
        elif host in ('t.me', 'telegram.me') and path not in ('/ridnyiholos', '/robotaholosom'):
            line = next((line for line in text.splitlines() if url in line or (label and label in line)), '')
            watch_context = re.search(r'глянути|онлайн|перегляд|дивитися|телеграм', line, re.I)
            if not ROLE_PATTERN.match(line) and (watch_context or re.fullmatch(r'(?:Hajime\s*)?(?:DUB|SUB)|озвучення|субтитри|[тт][гґ]|telegram', label, re.I)):
                channel_mode = 'SUB' if re.search('суб|sub', label, re.I) else 'MVO' if re.search('озвуч|dub|mvo', label, re.I) else mode
                choices.append(('ТГ · субтитри' if channel_mode == 'SUB' else 'ТГ · озвучення' if channel_mode == 'MVO' else 'ТГ · архів', address))
    return unique(choices)


def if_description(text):
    match = re.search(r'^\s*[^\w\n]{0,8}(?:сюжет|опис|синопсис)\s*:\s*([^\n]+)', plain(text), re.M | re.I)
    if match:
        value = match.group(1).strip()
        if 55 <= len(value) <= 1000 and not URL.search(value):
            return value
    return None


def forum_index(topics):
    index = collections.defaultdict(lambda: collections.defaultdict(set))
    for key, title in topics.items():
        match = re.match(r'^\[РГ\s+(MVO|SUB|DVO|DUB)\]\s*(.+)$', title, re.I)
        if match:
            mode, name = match.groups()
            index[normalize(name)]['SUB' if mode.upper() == 'SUB' else 'MVO'].add(key)
    return index


def records(args):
    if args.snapshot:
        library, channel = json.loads(args.snapshot.read_text(encoding='utf-8-sig'))
        topics = {str(topic['id']): topic['title'] for topic in library['topics']}
        posts = []
        for post in channel['messages'] + channel.get('matching_posts', []):
            text = post['text'] or ''
            links = MARKDOWN_LINK.findall(text)
            links.extend((url, url) for url in URL.findall(text) if url not in {link[1] for link in links})
            posts.append({**post, 'text': text, 'links': links, 'date': post.get('date', '2026-10-12'),
                          'dateKnown': bool(post.get('date'))})
    else:
        with args.posts.open(encoding='utf-8') as source:
            posts = [json.loads(line) for line in source if line.endswith('\n')]
        topics = json.loads(args.topics.read_text(encoding='utf-8')) if args.topics and args.topics.exists() else {}
    return sorted({post['id']: post for post in posts}.values(), key=lambda post: post['id'], reverse=True), topics


def load_rules(path):
    rules = json.loads(path.read_text(encoding='utf-8')) if path and path.exists() else {}
    by_name = {}
    for anime in rules.get('anime', []):
        for entry in anime['entries']:
            for name in entry['matches']:
                by_name[normalize(name)] = (anime, entry)
    return rules, by_name


def write_entries(directory, entries):
    directory.mkdir(parents=True)
    for entry in entries:
        (directory / f"{entry['id']}.json").write_text(
            json.dumps(entry, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def run(args):
    posts, topics = records(args)
    topic_lookup = forum_index(topics)
    rules, manual = load_rules(args.rules)
    renames = {normalize(name): preferred for name, preferred in rules.get('people', {}).items()}
    credit_splits = {normalize(name): names for name, names in rules.get('creditSplits', {}).items()}
    excluded_credits = {int(post_id): {(normalize(name), role) for name, role in entries}
                        for post_id, entries in rules.get('excludeCreditsByPost', {}).items()}
    excluded = {normalize(title) for title in rules.get('exclude', [])}
    numbered_seasons = {normalize(title) for title in rules.get('numberedSeasons', [])}
    title_aliases = {normalize(title): replacement for title, replacement in rules.get('titleAliases', {}).items()}
    fixed_posts = {int(post_id): title for post_id, title in rules.get('postTitles', {}).items()}
    fex_link_overrides = rules.get('fexLinkOverrides', {})
    poster_manifest = json.loads(args.posters.read_text(encoding='utf-8')) if args.posters and args.posters.exists() else []
    posters = {p['post_id']: p['file'] for p in poster_manifest if p.get('post_id') and p['channel'] == 'ridnyiholos'}
    anime_by_key, people_by_key = {}, {}
    anime_ids, people_ids = {}, {}
    photo_posts = collections.defaultdict(set)
    social_votes = collections.defaultdict(collections.Counter)
    social_urls = {}
    parsed_posts = 0

    def allocate_id(item_key, preferred, seen, fallback):
        if preferred not in seen or seen[preferred] == item_key:
            seen[preferred] = item_key
            return preferred
        identifier = f'{preferred}-{fallback}'
        seen[identifier] = item_key
        return identifier

    for post in posts:
        text = post['text']
        title = fixed_posts.get(post['id']) or parse_title(text)
        raw_credits = list(credit_rows(text))
        excluded_for_post = excluded_credits.get(post['id'], ())
        credits = [(name, role) for raw_name, role in raw_credits
                   for name in credit_splits.get(normalize(raw_name), [raw_name])
                   if (normalize(name), role) not in excluded_for_post]
        if not title or not credits or len(title) > 245:
            continue
        mode = 'SUB' if not any(role == 'voice' for _, role in credits) and re.search(r'субтитр|UKR SUB|(?:_| )SUB\b', text, re.I) else 'MVO' if any(role == 'voice' for _, role in credits) else ''
        links = release_links(post, mode)
        compilation = bool(re.search(r'^\s*компіляція\s*[-–—:]\s*повний сезон\b', plain(text), re.I | re.M))
        if compilation:
            links = [(f'{label} · компіляція' if label.startswith('ТГ ·') else label, url) for label, url in links]
        if not (links or PROGRESS.search(text) or EPISODE.search(text) or post['id'] in fixed_posts):
            continue
        available_links = []
        for label, url in links:
            if label == 'FEX':
                share_key = urlsplit(url).path.rsplit('/', 1)[-1]
                url = fex_link_overrides.get(share_key, url)
            if url:
                available_links.append((label, url))
        links = available_links
        era_brand = 'ridnyi-holos' if post['date'] >= args.brand_since else 'robota-holosom'
        candidate_names = [name.strip() for name in re.split(r'\s+/\s+', title, maxsplit=1) if name.strip()]
        if not candidate_names:
            continue
        parenthetical = re.fullmatch(r'(.+?)\s*\(([A-Za-z][A-Za-z0-9 :.,!&.\'-]{2,95})\)', candidate_names[0])
        if parenthetical and not re.match(r'(?:part|season)\s+\d', parenthetical[2], re.I):
            candidate_names = [parenthetical[1], parenthetical[2], *candidate_names[1:]]
        raw_primary = candidate_names[0]
        season, part = first_number(SEASON, title), first_number(PART, title)
        base = strip_subdivision(raw_primary)
        suffix = re.fullmatch(r'(.+?)\s+(2|3|4|5|6|II|III|IV|V|VI)', base, re.I)
        if suffix and normalize(suffix[1]) in numbered_seasons:
            roman = {'II': 2, 'III': 3, 'IV': 4, 'V': 5, 'VI': 6}
            number = int(suffix[2]) if suffix[2].isdigit() else roman[suffix[2].upper()]
            if season in (None, number):
                base, season = suffix[1], number
        if len(base) < 2 or normalize(base) in excluded or re.search(r'^(?:а от і |додано\b|серія\s*(?:№\s*)?\d|вийшла\b)', base, re.I):
            continue
        base = title_aliases.get(normalize(base), base)
        custom = manual.get(normalize(raw_primary)) or manual.get(normalize(base))
        if custom:
            override, entry = custom
            anime_key = override['id']
            primary = override['title']
            release_id = entry['id']
            release_title = entry['title']
            kind = entry.get('kind', 'season')
        else:
            anime_key = normalize(base)
            primary = base
            kind = 'ova' if re.search(r'\b(?:OVA|OAD)\b', raw_primary, re.I) else 'movie' if (
                re.search(r'\b(?:фільм|movie)\b', raw_primary, re.I) or re.search(r'додано\s+(?:повнометражний\s+)?фільм|повнометражка', text[:420], re.I)
            ) else 'season' if (season or part or compilation or PROGRESS.search(text) or EPISODE.search(text)
                                or FIRST_EPISODE.search(text)) else 'other'
            release_id = f'season-{season or 1}' if kind == 'season' else kind
            if part and kind == 'season':
                release_id += f'-part-{part}'
            release_title = f'Сезон {season or 1}' if kind == 'season' else raw_primary
            if part and kind == 'season':
                release_title += f', частина {part}'
        anime = anime_by_key.get(anime_key)
        if anime is None:
            preferred = (custom[0]['id'] if custom else slug(primary)) or f'anime-{post["id"]}'
            anime = anime_by_key[anime_key] = {
                'id': allocate_id(anime_key, preferred, anime_ids, post['id']), 'title': primary,
                'names': [], 'tags': [], 'releases': {},
            }
            if custom and override.get('originalTitle'):
                anime['originalTitle'] = override['originalTitle']
        release = anime['releases'].get(release_id)
        if release is None:
            release = anime['releases'][release_id] = {
                'id': release_id, 'title': release_title, 'kind': kind, 'brand': era_brand,
                'names': [], 'links': {}, 'credits': {}, 'sources': [],
            }
        published = f'https://t.me/ridnyiholos/{post["id"]}'
        parsed_posts += 1
        for name in candidate_names:
            base_name = strip_subdivision(name)
            if normalize(base_name) != normalize(anime['title']) and len(base_name) > 1:
                anime['names'].append(base_name)
            if normalize(name) not in (normalize(anime['title']), normalize(release['title'])):
                release['names'].append(name)
        for tag in TAG.findall(text):
            tag = re.sub(r'_(?:MVO|SUB|DVO|DUB)$', '', tag, flags=re.I).replace('_', ' ')
            if normalize(tag) not in (normalize(anime['title']), 'рг', 'рідний голос', 'робота голосом', 'mvo', 'sub', 'dvo', 'dub') and 2 < len(tag) < 140:
                anime['names'].append(tag)
        for genre_list in re.findall(r'^\s*Жанр(?:и)?\s*:\s*([^\n]+)', plain(text), re.I | re.M):
            anime['tags'].extend(genre.strip() for genre in re.split('[,;/]', genre_list) if 2 < len(genre.strip()) < 36)
        description = if_description(text)
        if description and 'description' not in release:
            release['description'] = description
        if post.get('photo') and 'posterSource' not in release and era_brand == 'ridnyi-holos':
            release['posterSource'] = published
        if post['id'] in posters and era_brand == 'ridnyi-holos' and 'poster' not in release:
            release['poster'] = f'assets/posters/{posters[post["id"]]}'
            release['posterSource'] = published
        if post.get('photo') and era_brand == 'ridnyi-holos' and len(photo_posts[(anime_key, release_id)]) < 3:
            photo_posts[(anime_key, release_id)].add(post['id'])
        has_new = False
        for label, url in links:
            if label not in release['links']:
                release['links'][label] = url
                has_new = True
        claimed = set()
        credited_names = {normalize(name): name for name, _ in credits}
        for label, url in post.get('links', []):
            candidate = social_link(url)
            normalized_label = normalize(label)
            if candidate and normalized_label in credited_names:
                person_key = normalize(renames.get(normalized_label, credited_names[normalized_label]))
                platform, address = candidate
                # Telegram usernames are case-insensitive. Case can matter on other platforms.
                key = (platform, address.lower() if platform == 'telegram' else address)
                social_urls.setdefault(key, address)
                claimed.add((key, person_key))
        for key, person_key in claimed:
            social_votes[key][person_key] += 1
        for name, role in credits:
            original_key = normalize(name)
            preferred = renames.get(original_key, name)
            person_key = normalize(preferred)
            if not person_key:
                continue
            if person_key not in people_by_key:
                candidate_id = slug(preferred) or f'person-{post["id"]}'
                person_id = allocate_id(person_key, candidate_id, people_ids, post['id'])
                people_by_key[person_key] = {'id': person_id, 'name': preferred, 'aliases': [], 'socials': []}
            person = people_by_key[person_key]
            if person['name'] != name:
                person['aliases'].append(name)
            credit_key = (person['id'], role)
            if credit_key not in release['credits']:
                release['credits'][credit_key] = {'personId': person['id'], 'role': role}
                has_new = True
        if has_new or not release['sources']:
            release['sources'].append(published)
            if post.get('dateKnown', True):
                try:
                    published_on = date.fromisoformat(str(post.get('date', ''))[:10]).isoformat()
                except ValueError:
                    pass
                else:
                    release['teamPublishedOn'] = max(release.get('teamPublishedOn', ''), published_on)
        if links or post.get('photo'):
            topic_keys = unique(normalize(name) for name in candidate_names)
            for label, channel_mode in [('ТГ · озвучення', 'MVO'), ('ТГ · субтитри', 'SUB')]:
                candidates = set().union(*(topic_lookup[key][channel_mode] for key in topic_keys))
                if len(candidates) == 1:
                    current = release['links'].get(label, '')
                    if '/mediareser/' not in current:
                        release['links'][label] = f'https://t.me/mediareser/{candidates.pop()}'

    by_id = {record['id']: record for record in anime_by_key.values()}
    for entry in rules.get('anime', []):
        if entry['id'] in by_id:
            anime = by_id[entry['id']]
            anime['names'].extend(entry.get('names', []))
            anime['tags'].extend(entry.get('tags', []))
            if entry.get('description'):
                anime['description'] = entry['description']
            for custom_release in entry['entries']:
                release = anime['releases'].get(custom_release['id'])
                if release:
                    for key in ('poster', 'posterSource', 'description', 'brand'):
                        if key in custom_release:
                            release[key] = custom_release[key]

    for anime in anime_by_key.values():
        anime['names'] = unique(anime['names'])[:22]
        anime['tags'] = unique(canonical_genre(tag) for tag in anime['tags'])[:20]
        anime['releases'] = sorted(anime['releases'].values(), key=lambda release: (
            {'season': 0, 'movie': 1, 'ova': 2, 'special': 3, 'other': 4}[release['kind']],
            tuple(int(value) for value in re.findall(r'\d+', release['id'])), release['id']))
        for release in anime['releases']:
            release['names'] = unique(release['names'])[:22]
            release['links'] = [{'label': label, 'url': url} for label, url in release['links'].items()]
            release['credits'] = sorted(release['credits'].values(), key=lambda credit: (
                {'translation': 0, 'editing': 1, 'voice': 2, 'sound': 3, 'poster': 4}.get(credit['role'], 5), credit['personId']))
        if 'description' not in anime and len(anime['releases']) == 1 and 'description' in anime['releases'][0]:
            anime['description'] = anime['releases'][0].pop('description')
    for person in people_by_key.values():
        person['aliases'] = unique(person['aliases'])
    for key, votes in sorted(social_votes.items()):
        (person_key, count), *others = votes.most_common()
        if person_key in people_by_key and (not others or count > sum(other_count for _, other_count in others)):
            people_by_key[person_key]['socials'].append({'platform': key[0], 'url': social_urls[key]})
    write_entries(args.output / 'anime', anime_by_key.values())
    write_entries(args.output / 'people', people_by_key.values())
    print(f'{len(posts)} source posts, {parsed_posts} matched; {len(anime_by_key)} cards, '
          f'{sum(len(anime["releases"]) for anime in anime_by_key.values())} releases, {len(people_by_key)} profiles')
    if args.poster_candidates:
        candidates = [{'anime': anime_by_key[key]['id'], 'release': release, 'posts': sorted(ids, reverse=True)}
                      for (key, release), ids in photo_posts.items()]
        args.poster_candidates.write_text(json.dumps(candidates, ensure_ascii=False), encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--posts', type=Path)
    source.add_argument('--snapshot', type=Path)
    parser.add_argument('--topics', type=Path)
    parser.add_argument('--posters', type=Path)
    parser.add_argument('--poster-candidates', type=Path)
    parser.add_argument('--rules', type=Path)
    parser.add_argument('--brand-since', default='2026-08-27T19:01:07', help='UTC date or time of the team rename')
    parser.add_argument('--output', type=Path, required=True, help='New output directory')
    args = parser.parse_args()
    if args.output.exists():
        parser.error('The output directory already exists. Use a fresh staging directory.')
    run(args)
