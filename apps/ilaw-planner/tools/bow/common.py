"""What the builders of every grade share: the days of each competency and the file format of the app."""
import json, os, re
from read_bow import weeks_of, tidy

OUT = ['']


LIGHT = re.compile(r'^(Identify|Name|List|Recognize|Familiarize|Define|Describe|Extract|Naiisa-isa|Natutukoy|Nakapipili|Nailalarawan|Nakapagtatala)', re.I)
HEAVY = re.compile(r'^(Solve|Perform|Create|Investigate|Apply|Construct|Produce|Compose|Publish|Integrate|Completely|Execute|Simplify|Multiply|Demonstrate|Conduct|Nakabubuo|Nakasusulat|Nakapagsasagawa|Nailalapat|Nakapaghahanda)|problems|investigation|experiment', re.I)
WHY = {2: 'identifies or describes', 3: 'explains or discusses', 4: 'needs practice or a product'}


def weight(c):
    w = 4 if HEAVY.search(c) else 2 if LIGHT.match(c) else 3
    return w, w + 0.5 * len(re.findall(r'\([a-h]\) ', c))


def days(rows, total):
    """Shares the days of a block by what each competency asks; every one gets at least one."""
    w = [weight(r['competency'])[1] for r in rows]
    if len(rows) > total:
        # DepEd put more of them in the week than it has days (General Science): one day each, taken together by the teacher.
        total = len(rows)
    raw = [total * x / sum(w) for x in w]
    d = [max(1, int(x)) for x in raw]
    while sum(d) < total:
        i = max(range(len(d)), key=lambda i: raw[i] - d[i])
        d[i] += 1
    while sum(d) > total:
        i = max((i for i in range(len(d)) if d[i] > 1), key=lambda i: d[i] - raw[i])
        d[i] -= 1
    for r, x in zip(rows, d):
        r['estimate'] = x
        r['why'] = WHY[weight(r['competency'])[0]] + (', in parts' if '(b)' in r['competency'] else '')


def save(id_, areas, title, updated, rows, per_week=5, term_weeks=None, note='', fil=False, grade='Grade 8', show=True):
    out, blocks = [], []
    for i, r in enumerate(rows, 1):
        wk = r.get('weeks', '')
        # Small slips of DepEd's file: a small first letter, a list's semicolon at the end, a word twice.
        c = re.sub(r'\b(mga|the|ng|sa|of|and) \1\b', r'\1', r['competency'])
        r['competency'] = (c[:1].upper() + c[1:]).rstrip('; ') if c[-1:] == ';' else c[:1].upper() + c[1:]
        o = {'id': '%s-%02d' % (id_, i), 'period': ', '.join(x for x in ('Term %d' % r['term'] if r['term'] else '', 'Week%s %s' % ('s' if '-' in wk else '', wk) if wk else '') if x), 'topic': r.get('topic', ''), 'competency': r['competency'],
             'contentStandard': r.get('cs', ''), 'performanceStandard': r.get('ps', '')}
        if r.get('days'):
            o['days'] = r['days']
        for k, f in (('act', 'activities'), ('task', 'performanceTask')):
            if r.get(k):
                o[f] = r[k]
        out.append(o)
        # As in the app (blocksOf): rows one after another whose weeks overlap ("2-3", "3-4") share the days of all those weeks.
        ws = weeks_of(wk) if wk else []
        last = blocks[-1] if blocks else None
        if last and last['term'] == r['term'] and ((not ws and not last['weeks']) or set(ws) & last['weeks']):
            last['weeks'] |= set(ws)
            last['rows'].append(o)
        else:
            blocks.append({'term': r['term'], 'weeks': set(ws), 'rows': [o]})
    for k in blocks:
        b = k['rows']
        if b[0].get('days'):
            continue
        days(b, (len(k['weeks']) or term_weeks) * per_week)
    meta = {'id': id_, 'version': 1, 'grade': grade, 'areas': areas, 'title': title, 'updated': updated}
    if note:
        meta['note'] = note
    if fil:
        meta['language'] = 'Filipino'
    data = dict(meta)
    if per_week != 5:
        data['daysPerWeek'] = per_week
    if term_weeks:
        data['termWeeks'] = term_weeks
    if not rows[0]['term']:
        # Taken in one term, the school chooses which: the app shows it under the term that the teacher picks.
        data['oneTerm'] = True
    data['rows'] = out
    json.dump(data, open(os.path.join(OUT[0], id_ + '.json'), 'w'), ensure_ascii=False, indent=1)
    if show:
        print('%-16s %3d rows  %s' % (id_, len(out), [sum(r['term'] == t for r in rows) for t in ((1, 2, 3) if rows[0]['term'] else (None,))]))
    return meta


def updated_in(text):
    m = re.search(r'(?:Last updated|Huling na-update)[^\n]*?(\w+ \d+, \d{4})', text)
    return m.group(1) if m else ''


def whole(std, k):
    s = std[k]
    return tidy(' '.join([s['intro']] + s['items']))


def pick(std, k, idx):
    s = std[k]
    # "able to finds" in the DepEd file
    return tidy(s['intro'].rstrip('… .') + ' ' + '; '.join(s['items'][i].rstrip('.') for i in idx).replace('finds the volume', 'find the volume') + '.')


def save_index(mine, grades):
    """Puts these lists in index.json in the place of the old ones of their grades (only those with the same id)."""
    p = os.path.join(OUT[0], 'index.json')
    old = json.load(open(p)) if os.path.exists(p) else []
    ids = {m['id'] for m in mine}
    al = [m for m in old if m['id'] not in ids] + mine
    order = lambda m: (0 if m['grade'] == 'Kindergarten' else int(re.search(r'\d+', m['grade']).group()))
    al.sort(key=order)
    json.dump(al, open(p, 'w'), ensure_ascii=False, indent=1)
