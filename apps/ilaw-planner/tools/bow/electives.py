"""EPP and TLE of Grades 4-7, 9 and 10, and Grades 11-12.  python3 electives.py <folder bow-text> <folder web/src/data/bow>
The wording comes from the DepEd files. Ours: the days of each competency, and SPILL: items whose two columns run together in
the text of the PDF, put right by hand after reading them (the words are DepEd's)."""
import glob, os, re, sys
from read_bow import week_table, standards, blocks, tidy, text_of, weeks_of
from side import parse, rows_of, AREA
import common
from common import save, whole, updated_in, pick
from match import match
from spill import SPILL, DROP, TWELVE_NAMES

SRC, OUT = sys.argv[1], sys.argv[2]
common.OUT[0] = OUT
warn, index, used = [], [], set()
TLE = ['Technology and Livelihood Education (TLE)', 'TLE']
EPP = ['EPP', 'Edukasyong Pantahanan at Pangkabuhayan']


def clean(t):
    t = re.split(r'\s*(?:[●○]|Activity \d|Task:|Materials:|Output:|Instructions?:|Learning Activities:| (?=The learners )|Performance Standard)', t)[0]
    t = re.sub(r'^\*\s*|\s\*\s(?=[A-Z])', lambda m: '' if m.start() == 0 else ' ', t)
    t = re.sub(r'^([A-Z]) ([a-z])', r'\1\2', t)
    m = re.match(r'^(.{15,}?[A-Za-z)]\.)\s+(?=\S)', t)
    if m and not m.group(1).endswith(('e.g.', 'i.e.', 'etc.')):
        t = m.group(1)
    t = re.sub(r'(?<=[a-z]{3}\.) [a-z].*$', '', t)
    t = tidy(t).rstrip('; ')
    return t if t.endswith('.') else t + '.'


def header(text):
    """EPP 4 and 5: the tables of Terms 2 and 3 have no heading row; it is put back before their first area."""
    out, seen, area = [], True, False
    for l in text.split('\n'):
        if re.match(r'^\s*(First|Second|Third) Term\s*$', l):
            seen = False
        if re.match(r'^\s*Week\b.*ompetenc', l):
            seen = True
        elif not seen and AREA.match(l.replace('\u200b', '').strip()):
            out.append(' Week                                            Learning Competency')
            seen = True
        t = l.replace('\u200b', '').strip()
        # TLE ICT 6 has no bullets.
        if area and t and not re.match(r'^\d+( to \d+)?$', t):
            if t[0].isupper():
                l = l.replace(t[:12], '● ' + t[:12], 1)
            area = False
        if AREA.match(t):
            area = True
        out.append(l)
    return '\n'.join(out)


def plain(path, grade, id_, areas, title, fil=False, **kw):
    text = open(path).read()
    rows = week_table(header(text), warn, title)
    last = ''
    for r in rows:
        last = r['topic'] = r['topic'] or last or {3: 'Industrial Arts'}.get(r['term'], '')
        r['cs'], r['ps'] = whole(r['std'], 'cs').rstrip('.') + '.', whole(r['std'], 'ps').rstrip('.') + '.'
        r['cs'], r['ps'] = ['' if len(x) < 5 else x for x in (r['cs'], r['ps'])]
        # Cut at the edge of the page in DepEd's PDF.
        r['competency'] = re.sub(r'header and f$', 'header and footer', r['competency'].rstrip('.')) + '.'
    if len({r['term'] for r in rows}) < 3:
        warn.append(title + ': not all terms')
    index.append(save(id_, areas, title, updated_in(text), rows, grade=grade, fil=fil, **kw))
    return rows


STDLAB = re.compile(r'^\s*(Performance Standards?|Content Standards?|Pamantayang Pangnilalaman|Pamantayan sa Pagganap|Pamantayang|Pangnilalaman|Performance|Content|Standards?)(?=\s{2,}|\s*$)')


def good_std(lines):
    """Standards of an elective: the ones on understanding are the content standards, the others the performance standards."""
    cut = max([i for i, l in enumerate(lines) if re.match(r'^\s*(Elective|Sector|Prerequisite|Term Plan|Term|\S*Please note|Grade \d+|For Learning Comp)\b', l)] + [-1])
    parts = []
    # The title of a term (Filipino files) stands before the first standard.
    while cut + 1 < len(lines) and re.match(r'^\s{15,}(Kamalayang|Pakikibaka)', lines[cut + 1]) and not re.search('Naipamamalas', lines[cut + 1]):
        cut += 1
    for l in lines[cut + 1:]:
        t = STDLAB.sub('', l).strip()
        if not t:
            continue
        if t[0] == '●' or not parts or re.match(r'(The learners?|Learners|Demonstrate|Naipamamalas|Nakapag\w*|Nakabubuo)\b', t) and re.search(r'[.;]$|Pilipino$|karanasan$|daigdig$', parts[-1]):
            parts.append(t.lstrip('● ').strip())
        else:
            parts[-1] += ' ' + t
    out = {'cs': [], 'ps': []}
    for x in parts:
        for y in re.split(r'(?<=[a-z)]\.)\s+(?=The learner|Learners|They )', tidy(x)):
            out['cs' if re.search(r'(?i)understand|grasp|Naipamamalas|knowledge of|comprehen', y) else 'ps'].append(y.rstrip('. ') + '.')
    ok = all(re.match(r'(?i)(The learners?|Learners|Demonstrates?|Understands?|They|Naipamamalas|Nakapag\w*|Nakabubuo|Discuss)\b', x) for k in out for x in out[k])
    return [' '.join(out[k]) if ok and len(' '.join(out[k])) < 1600 else '' for k in ('cs', 'ps')]


TWELVE = {}
norm = lambda c: re.sub(r'[^a-z]', '', c.lower())


def like_twelve(name, t):
    """The Grade 11 tables have their activities closer: the same competency in the Grade 12 file shows where it ends."""
    for x in TWELVE.get(name.rsplit(' ', 1)[0], []):
        a, b = norm(t), norm(x)
        if len(b) > 14 and (a.startswith(b) or (len(a) > 24 and b.startswith(a))):
            return x
    return t


def not_lost(text, rows, title):
    have = norm(' '.join(r['competency'] for r in rows))
    for l in text.replace('\u200b', '').split('\n'):
        m = re.match(r'^\s{8,25}\*?\s*●\s*((?:%s)\b.{14,})$' % VERBS, l)
        if m and not re.match('Demonstrate (an )?understanding', m.group(1)) and norm(re.split(r'\s{2,}|[●○]', m.group(1))[0])[:22] not in have:
            warn.append('%s: LOST: %s' % (title, m.group(1)[:90]))


VERBS = 'Discuss|Perform|Explain|Identify|Apply|Prepare|Demonstrate|Create|Produce|Differentiate|Distinguish|Use|Utilize|Calculate|Compute|Develop|Draft|Draw|Describe|Determine|Categorize|Analyze|Compare|Report|Conduct|Execute|Classify|Recognize|Design|Organize|Plan|Engage|Weave|Assess|Simulate|Navigate|Navigat|Operate|Sell'


def elective(path, grade, id_, areas, title, per_term, name, **kw):
    text = open(path).read()
    rows, last, cs, ps = [], None, '', ''
    for p in parse(text):
        if p['term'] != last:
            last, cs, ps = p['term'], '', ''
        c, q = good_std(p['std'])
        cs, ps = c or cs, q or ps
        for wk, its in rows_of(p, warn, title):
            for x in its:
                raw = re.sub(r'^([A-Z]) ([a-z])', r'\1\2', tidy(x['t']))
                t = clean(x['t'])
                for key, v in SPILL.items():
                    if key[0] == name and key[1] in (None, p['term']) and raw.startswith(key[-1]):
                        used.add(key)
                        t = v
                if name.endswith(' 11'):
                    t = like_twelve(name, t)
                if (name, t.rstrip('.')) in DROP:
                    used.add((name, t.rstrip('.')))
                    continue
                if not t.strip('. ') or re.match(r'^[A-Z][\w -]+!|^(Individual|Group|Learners? (will|use)|Students)\b', t):
                    continue
                subs = [] if x['s'] and (len(' '.join(x['s'])) > 260 or re.search(r'(?i)learners|students|challenge|collaborat', ' '.join(x['s'])) or any(k[0] == name and raw.startswith(k[-1]) for k in SPILL)) else x['s']
                if subs:
                    t = text_of({'t': t.rstrip('.'), 's': subs})
                if not re.match(r'^[A-Z][A-Za-z]+\b', t) or len(t) < 17 or len(t) > 420:
                    warn.append('%s term %s week %s: look at: %s' % (title, p['term'], wk, t[:120]))
                rows.append({'term': p['term'], 'weeks': wk if p['sure'] else '', 'topic': x.get('area') or kw.get('topic', ''), 'competency': t, 'cs': cs, 'ps': ps, '_n': x['n']})
    not_lost(text, rows, title)
    if name.endswith(' 12'):
        n = name[:-3]
        TWELVE[TWELVE_NAMES.get(n, n)] = [r['competency'] for r in rows]
    # A term where a part has no clear weeks is given whole without weeks.
    for t in {r['term'] for r in rows}:
        mine = [r for r in rows if r['term'] == t]
        ws = [weeks_of(r['weeks']) if r['weeks'] else None for r in mine]
        full = None not in ws and any(sum(w == x for x in ws) > 5 * len(w) for w in ws)
        if full or None in ws or any(b[0] < a[0] for a, b in zip(ws, ws[1:])):
            for r in mine:
                r['weeks'] = ''
    if per_term:
        have = {r['term'] for r in rows}
        if have != {1, 2, 3}:
            warn.append('%s: terms %s' % (title, have))
    note = '' if all(r['weeks'] for r in rows) else 'Some weeks are not clear in the DepEd file: ILAW shares the days over the term.'
    if not per_term:
        note = 'For one term: choose the term when your class takes it. ' + note
    for t in {r['term'] for r in rows}:
        k = sum(r['term'] == t for r in rows)
        if k > 50:
            warn.append('%s: %d competencies in a term' % (title, k))
    index.append(save(id_, areas, title, updated_in(text), rows, grade=grade, term_weeks=11 if grade in ('Grade 11', 'Grade 12') else 10, note=note.strip()))


slug = lambda n: re.sub(r'[^a-z0-9]+', '-', n.lower()).strip('-')
for g in (4, 5, 6, 7):
    G, ar, nm = 'Grade %d' % g, EPP if g < 6 else TLE, 'EPP' if g < 6 else 'TLE'
    d = os.path.join(SRC, 'grade-%d' % g)
    if g < 7:
        plain('%s/%s - AFA - FCS - IA.txt' % (d, nm), G, 'g%d-tle' % g, ar, '%s %s: AFA, FCS, IA' % (nm, G), fil=g < 6)
        plain('%s/%s - ICT.txt' % (d, nm), G, 'g%d-tle-ict' % g, ar, '%s %s: ICT' % (nm, G), fil=g < 6)
    else:
        elective('%s/%s - AFA - FCS - IA.txt' % (d, nm), G, 'g7-tle', ar, 'TLE Grade 7: AFA, FCS, IA', True, 'TLE 7')
        elective('%s/%s - ICT.txt' % (d, nm), G, 'g7-tle-ict', ar, 'TLE Grade 7: ICT', True, 'TLE ICT 7', topic='ICT')
for f in sorted(glob.glob(os.path.join(SRC, 'grade-9', 'TLE*.txt'))):
    sector, name = re.match(r'TLE - (\w+) - (.+)\.txt', os.path.basename(f)).groups()
    for g in (9, 10):
        elective(f.replace('grade-9', 'grade-%d' % g), 'Grade %d' % g, 'g%d-tle-%s' % (g, slug(name)), TLE, '%s: %s' % (sector, name), False, name, topic=name)
NAMES = {'Broadband Installation': 'Broadband Installation (Fixed Wireless Systems)'}
CORE = {'General Mathematics': False, 'General Science': False, 'Life and Career Skills': False, 'Pag-aaral ng Kasaysayan at Lipunang Pilipino': True}
for n, fil in CORE.items():
    f = os.path.join(SRC, 'grade-11', n + '.txt')
    text = open(f).read()
    if fil:
        elective(f, 'Grade 11', 'g11-' + slug(n), [n], n + ', Grade 11', True, n)
        index[-1]['language'] = 'Filipino'
        continue
    rows = week_table(text, warn, n)
    if n == 'General Science':
        # The suggested tasks under the table of each term.
        rows = [r for r in rows if not re.search(r'[–-] Learners\b|Learners will', r['competency'])]
    if n == 'Life and Career Skills':
        # The middle column has the competency and the outline of its content: the outline is the topic.
        keep = []
        for r in rows:
            if re.match(r'(Examine|Exhibit|Reflect|Articulate|Apply|Discuss|Analyze|Demonstrate|Evaluate|Engage in|Survey|Develop|Create|Identify|Explain|Assess|Practice|Use|Perform|Participate|Describe|Formulate|Design)\b', r['competency']):
                c, _, out = r['competency'].partition(': (a) ')
                r['competency'] = c
                r['topic'] = re.split(r'; \([b-z]\)', out)[0] or r['topic']
                keep.append(r)
        rows = keep
    for t in (1, 2, 3):
        mine = [r for r in rows if r['term'] == t]
        for k in ('cs', 'ps'):
            s = mine[0]['std'][k]
            m = match([r['topic'] + ' ' + r['competency'] for r in mine], s['items'], 1.2, 0.7) if s['items'] and n == 'General Science' else [[]] * len(mine)
            for i, r in enumerate(mine):
                idx = m[i] or range(len(s['items']))
                r[k] = (pick(r['std'], k, idx) if s['items'] and s['intro'] else ' '.join(s['items'][j].rstrip('.') + '.' for j in idx) or s['intro']).strip()
                r['competency'] = r['competency'].rstrip('.') + '.'
    index.append(save('g11-' + slug(n), [n], n + ', Grade 11', updated_in(text), rows, grade='Grade 11'))
for n, lab, lang in (('Effective Communication', 'Learning Competencies', ''), ('Mabisang Komunikasyon', 'Kasanayang Pampagkatuto', 'Filipino')):
    text = open(os.path.join(SRC, 'grade-11', n + '.txt')).read().replace('\u200b', '')
    text = re.sub(r'(?<=[^\s●]) +●\s*(?=Nag)', '\n   ● ', text)
    rows, t, mode, top, head, last = [], 0, '', '', [], ''
    def close():
        s = standards(blocks(head))
        for r in rows:
            if r['term'] == t:
                r['cs'], r['ps'] = [x if x.endswith('.') else '' for x in (whole(s, 'cs').rstrip('. ') + '.' if s['cs']['intro'] else '', whole(s, 'ps').rstrip('. ') + '.' if s['ps']['intro'] else '')]
    blank = True
    for l in text.replace('\f', '\n').split('\n'):
        m = re.match(r'^\s*(First|Second|Third|Unang|Ikalawang|Ikatlong) (Term|Termino)\b(:.*)?$', l)
        if m:
            close()
            t, mode, head, top = t + 1, 'head', [], ''
            continue
        if re.match(r'^\s*(Note:|\*\s*(Note|Pangkatin)|TRIMESTRAL)', l):
            mode = ''
        if re.match(r'^\s*(Page \d+ of|Pahina \d+ ng|Last updated|Huling na|Budget of Work|`)', l):
            continue
        if lab in l and mode == 'head':
            mode = 'list'
            continue
        if mode == 'head':
            if re.match(r'^\s*(Suggested|Mga Mungkahing)|●', l.strip()):
                head.append('')
                head += ['~']
            if '~' not in head and not re.match(r'^\s*Mabisang Komunikasyon sa', l):
                head.append(l)
        elif mode == 'list':
            x = re.sub(r'^(Linggo\b)?', '', l.strip())
            if not x:
                blank = True
                continue
            if x[0] == '●':
                rows.append({'term': t, 'weeks': '', 'topic': tidy(top), 'competency': x[1:].strip(), 'cs': '', 'ps': ''})
                last = 'item'
            elif rows and rows[-1]['term'] == t and last == 'item' and not (blank and x[0].isupper()):
                rows[-1]['competency'] += ' ' + x
            else:
                top = top + ' ' + x if last == 'top' and not blank else x
                last = 'top'
            blank = False
    close()
    for r in rows:
        r['competency'] = tidy(re.sub(r'\s\*\s', ' ', r['competency'])).rstrip('.') + '.'
        if r['topic'].startswith('and cultural'):
            r['topic'] = 'Reflecting on the processes of interpretation, engagement, and expression in personal, interpersonal, social, ' + r['topic']
    index.append(save('g11-' + slug(n), [n], n + ', Grade 11', updated_in(text), rows, grade='Grade 11', term_weeks=10, fil=bool(lang), note='DepEd gives no weeks: teachers group the competencies for each week.'))
for g in (12, 11):
    for f in sorted(glob.glob(os.path.join(SRC, 'grade-%d' % g, '*.txt'))):
        n = os.path.basename(f)[:-4]
        if n in CORE or n in ('Effective Communication', 'Mabisang Komunikasyon'):
            continue
        # One name for both grades, without brackets (the app leaves out what stands in brackets when it compares subjects).
        show = re.sub(r' \((.+?)\)', r' - \1', TWELVE_NAMES.get(n, n) if g == 12 else n).replace('Operations Housekeeping', 'Operations - Housekeeping')
        elective(f, 'Grade %d' % g, 'g%d-%s' % (g, slug(n)), [show], '%s, Grade %d' % (show, g), g == 11, '%s %d' % (n, g), topic=show)

for k in list(SPILL) + list(DROP):
    if k not in used:
        warn.append('correction not used: %s' % (k,))
common.save_index(index, [])
print('\n'.join('!! ' + w for w in warn) or 'no warnings')
