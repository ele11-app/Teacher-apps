"""Grades 1-10 (Grade 8 has its own builder): the subjects whose files have the same layout in every grade.
  python3 grades.py <folder bow-text> <folder web/src/data/bow>
The wording comes from the DepEd files. Ours are only the days of each competency (DepEd gives weeks) and, in Mathematics and
Science, which standard of the term goes with which competency (the whole list of the term when that is not sure)."""
import os, re, sys
from read_bow import week_table, values_table, mapeh, filipino, tidy, lines_of, terms
import common
from common import save, whole, updated_in
from match import match
from fixes import FIX

SRC, OUT = sys.argv[1], sys.argv[2]
common.OUT[0] = OUT
warn, index = [], []
# The competencies of Physical Education (the others are of Health); the games and dances belong to them.
PE = r'(?i)physical activit|skills of sports|movement|sports?\b|\bgames?\b|\bdances?\b|rhythmic'
flat = lambda t: re.sub(r'[^a-zñáéíóúâêîôû0-9]', '', t.replace('’', "'").lower())


def lost(text, rows, where):
    """Every line of DepEd's file must stand somewhere in the rows."""
    for t, ls in terms(lines_of(text)).items():
        have = ''.join(flat(' '.join(str(v) for v in (r.get('topic'), r.get('competency'), r.get('cs'), r.get('ps'), r.get('_x', '')))) + '|' for r in rows if r['term'] == t)
        have = re.sub(r'(?<=[a-z0-9])\|', '|', have)
        for l in ls:
            for x in re.split(r'\s{2,}', l.strip()):
                k = flat(re.sub(r'^(?:\W*\([a-z]\)\s*|\W*[a-z][.)]\s|\W*\d+\.?\s|\W*)', '', x))
                if len(k) > 14 and k not in have and not re.match(r'(content|performance)?standard|pamantayan|lilinanging|kasanayangpampag|valuestobe|learningcomp|suggested|week|pangnilalaman(content)?|pagganap|musicandarts|physicaleducationandh|teachers|note|fivedaystheadd|pangkatinicluster|pangangailanganatkakayahan', k):
                    warn.append('%s term %d: LOST: %s' % (where, t, x[:110]))


def give(rows, sure, g, sub):
    """Standards of Mathematics and Science."""
    unsure = 0
    for t in (1, 2, 3):
        mine = [r for r in rows if r['term'] == t]
        for k in ('cs', 'ps'):
            s = mine[0]['std'][k]
            m = match([r['topic'] + ' ' + r['competency'] for r in mine], s['items'], sure, 0.65 if k == 'cs' and not s['intro'] else 0.86) if s['items'] else []
            for n, (fg, fs, ft, start, c, p) in enumerate(FIX):
                want = c if k == 'cs' else p
                if (fg, fs, ft) == (g, sub, t):
                    hit = [i for i, r in enumerate(mine) if r['competency'].startswith(start)]
                    idx = [j for j, x in enumerate(s['items']) if want and re.search(want, x)]
                    if not hit or (want and want != 'all' and not idx):
                        warn.append('correction not used: %s %s' % (FIX[n], k))
                    for i in hit if want else []:
                        m[i] = idx
            for i, r in enumerate(mine):
                r['_x'] = r.get('_x', '') + ' ' + whole(r['std'], k)
                if not m:
                    r[k] = s['intro']
                else:
                    unsure += not m[i]
                    idx = m[i] or range(len(s['items']))
                    r[k] = common.pick(r['std'], k, idx) if s['intro'] else ' '.join(s['items'][j].rstrip('.') + '.' for j in idx)
                r[k] = r[k].rstrip('. ') + '.'
    return unsure


for g in (1, 2, 3, 4, 5, 6, 7, 9, 10):
    G = 'Grade %d' % g
    def have(name):
        p = os.path.join(SRC, 'grade-%d' % g, name + '.txt')
        return open(p).read() if os.path.exists(p) else ''
    for name, id_, areas in (('Mathematics', 'math', ['Mathematics', 'Math']), ('Science', 'science', ['Science'])):
        text = have(name)
        if text:
            where = G + ' ' + name
            rows = week_table(text, warn, where)
            n = give(rows, 1.3 if id_ == 'science' else 1.0, g, id_)
            lost(text, [dict(r, _x=r['_x'] + str(r['extra'])) for r in rows], where)
            index.append(save('g%d-%s' % (g, id_), areas, '%s, %s' % (name, G), updated_in(text), rows, grade=G))
            print('      whole list of standards given: %d' % n)
    for name, id_, title, areas in (('Araling Panlipunan', 'ap', 'Araling Panlipunan', ['Araling Panlipunan', 'AP']), ('MAKABANSA', 'makabansa', 'Makabansa', ['Makabansa'])):
        text = have(name)
        if text:
            where = G + ' ' + name
            rows = week_table(text, warn, where)
            for r in rows:
                r['topic'] = r['topic'] or r['std']['theme']
                r['cs'], r['ps'] = whole(r['std'], 'cs').rstrip('.') + '.', whole(r['std'], 'ps').rstrip('.') + '.'
                r['competency'] = r['competency'].rstrip('.') + '.'
            lost(text, [dict(r, _x=r['std']['theme'] + str(r['extra'])) for r in rows], where)
            index.append(save('g%d-%s' % (g, id_), areas, '%s, %s' % (title, G), updated_in(text), rows, fil=True, grade=G))
    for name, id_, areas in (('GMRC', 'gmrc', ['GMRC', 'Good Manners and Right Conduct']), ('Values Education', 'values', ['Values Education', 'Edukasyon sa Pagpapakatao', 'ESP'])):
        text = have(name)
        if text:
            where = G + ' ' + name
            rows = values_table(text, warn, where)
            lost(text, rows, where)
            index.append(save('g%d-%s' % (g, id_), areas, '%s, %s' % (name, G), updated_in(text), rows, fil=True, grade=G))
    text = have('MAPEH')
    if text:
        rows = mapeh(text, warn, G + ' MAPEH')
        lost(text, [dict(r, _x=str(r['extra'])) for r in rows], G + ' MAPEH')
        for part, id_ in (('Music and Arts', 'music-arts'), ('Physical Education and Health', 'pe-health')):
            mine = [dict(r) for r in rows if r['part'] == part]
            for r in mine:
                if re.search(PE, r['competency']) and r['extra']:
                    r['act'] = '\n'.join(r['extra'])
                r['topic'] = r['topic'] or ('Physical Education' if r.get('act') else part if part.startswith('Music') else 'Health')
            index.append(save('g%d-%s' % (g, id_), [part, 'MAPEH'], '%s, %s' % (part, G), updated_in(text), mine, per_week=2, term_weeks=10, grade=G, note='DepEd gives no weeks: two days a week are for ' + part + '.'))

    text = have('Filipino')
    if text and g >= 7:
        rows = filipino(text, warn, G + ' Filipino')
        for r in rows:
            s, work = r['stem'], re.search(r'Obra(?: Maestra)?(?: –|-) ?([^:;]+)', r['note'])
            r['cs'], r['ps'] = whole(r['std'], 'cs').rstrip('.') + '.', whole(r['std'], 'ps').rstrip('.') + '.'
            r['_x'] = ' '.join([s, r['note'], r['note'].replace(',', '')])
            kind = re.search(r'tekstong (ekspositori|argumentatibo|pampahayagan)', s)
            if re.match(r'Naiisa-isa ang mahahalagang pangyayari', s):
                r['topic'] = 'Kaligirang pangkasaysayan'
            elif re.match(r'Nasusuri ang mga detalye', s):
                r['topic'] = r['note']
            elif re.match(r'(Nakabubuo|Naibabahagi)', s):
                r['topic'] = 'Paglikha at presentasyon ng ' + ('korespondensiya opisyal' if 'korespondensiya' in s else 'pananaliksik' if 'pananaliksik' in s else 'tekstong multimodal')
                if r['sub']:
                    r['competency'] = r['competency'].rstrip('.') + ' (' + s + ')'
            elif 'biswal' in s:
                w = re.search(r'makikita sa (.+)$', s)
                r['topic'] = 'Mga tekstong biswal' + (' sa ' + w.group(1) if w else '')
            elif kind:
                r['topic'] = 'Tekstong ' + kind.group(1)
            elif 'orespondensiya' in s:
                r['topic'] = 'Korespondensiya opisyal: ' + r['note']
            elif re.search('pananaliksik|impormasyon, mensahe', s):
                r['topic'] = 'Pananaliksik'
            else:
                warn.append(G + ' Filipino: no topic for ' + s[:80])
            r['competency'] = r['competency'].rstrip('.') + '.'
        lost(text, rows, G + ' Filipino')
        index.append(save('g%d-filipino' % g, ['Filipino'], 'Filipino, ' + G, updated_in(text), rows, fil=True, term_weeks=10, grade=G, note='DepEd gives no weeks: teachers group the competencies for each week.'))

common.save_index(index, [])
print('\n'.join('!! ' + w for w in warn) or 'no warnings')
