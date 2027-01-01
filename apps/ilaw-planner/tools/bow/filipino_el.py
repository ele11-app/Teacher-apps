"""Filipino of Grades 2-6: an outline (competency, lettered parts, bullets), with check marks for the kind of skill at the right.
  python3 filipino_el.py <folder bow-text> <folder web/src/data/bow>"""
import os, re, sys
import common
from common import save, whole, updated_in
from read_bow import terms, lines_of, blocks, standards, tidy, add, split_head, HEAD

MARKS = re.compile(r'(?<!\S)[✓✔*](?!\S)')
VERB = r'(?:Na|Nakak|Nakapa)[a-z]{3,}(?:-[a-z]+)*'


def page_split(ls):
    out = [[]]
    for l in ls:
        if l == '\f':
            out.append([])
        else:
            out[-1].append(l)
    return out


def outline(ls, warn, where):
    """Nodes: {'lev', 't'}: 0 = competency, 1 and 2 = its parts."""
    nodes, mode = [], True
    lo = 20
    for p in page_split(ls):
        cols = []
        for l in p:
            m = re.search(r'(?:^|\s{2,}|\t)(%s\b.*)$' % VERB, MARKS.sub(' ', l))
            if m and 12 <= m.start(1) <= 34:
                cols.append(m.start(1))
        if cols:
            lo = min(cols)
        for l in p:
            if re.match(r'^\s*\*\s*Pangkatin', l):
                return nodes
            if HEAD.match(l):
                continue
            l = re.sub(r'[✓✔]', ' ', l).rstrip()
            # the subdomain at the left
            left = re.match(r'^\s{0,%d}(\S.*?)(?=\s{2,}\S|\s*$)' % max(0, lo - 3), l)
            if left and left.start(1) < lo - 2:
                end = left.end(1)
                if end > lo + 1:
                    m = re.search(r'\s(%s)\b' % VERB, l)
                    end = m.start(1) if m and abs(m.start(1) - lo) < 6 else lo
                l = ' ' * end + l[end:]
            t = l.strip()
            if not t:
                continue
            c = len(l) - len(l.lstrip())
            m = re.match(r'^(?:\(?([a-z])\)|([●•○■▪]))\s*(.*)$', t)
            if m:
                body = m.group(3)
                # A bullet under a letter (or a letter under a bullet) is a part of that part.
                lev = 1
                prev = [n for n in nodes if n['lev']]
                if prev and nodes[-1]['lev']:
                    q = nodes[-1]
                    lev = q['lev'] if abs(c - q['c']) <= 1 else q['lev'] + 1 if c > q['c'] else max([n['lev'] for n in nodes[::-1][:12] if n['lev'] and abs(c - n['c']) <= 1] or [1])
                nodes.append({'lev': min(lev, 3), 't': body, 'c': c, 'mk': '(' if m.group(1) else '●'})
            elif re.match(VERB + r'\b', t) and (c <= lo + 2 or not nodes) and (not nodes or not re.search(r'(\b(ng|sa|na|at|mga|ang|o|ayon)|,)$', nodes[-1]['t']) ):
                nodes.append({'lev': 0, 't': t, 'c': c, 'mk': ''})
            elif nodes:
                nodes[-1]['t'] = add(nodes[-1]['t'], t)
            else:
                warn.append('%s: before the first: %s' % (where, t[:60]))
    return nodes


def topic_of(stem):
    t = re.sub(r'^%s(?: nang (?:wasto|maayos|may)(?: at wasto)?)?(?: ang| ng| sa)?(?: mga)? ' % VERB, '', stem)
    t = re.split(r' (?:batay|ayon|upang|na isinasaalang|sa pagpapahayag|sa pagbuo|tungkol)\b', t)[0].rstrip(',:. ')
    return (t[:1].upper() + t[1:])[:110]


def compose(nodes):
    """Parts that are skills of their own ("Nasusuri ...") become competencies under their statement."""
    out, i = [], 0
    while i < len(nodes):
        j = i + 1
        while j < len(nodes) and nodes[j]['lev']:
            j += 1
        stem, kids = tidy(nodes[i]['t']).rstrip(':. '), nodes[i + 1:j]
        groups = []
        for k in kids:
            if k['lev'] == 1 or not groups:
                groups.append([k, []])
            else:
                groups[-1][1].append(k)
        txt = lambda g: tidy(g[0]['t']).rstrip(':.; ') + (': ' + ', '.join(tidy(x['t']).rstrip('.;: ') for x in g[1]) if g[1] else '')
        skill = [bool(re.match(VERB + r'\b', g[0]['t'])) for g in groups]
        rest = [txt(g) for g, s in zip(groups, skill) if not s]
        if rest or not groups:
            parts = ': ' + '; '.join('(%s) %s' % (chr(97 + n), x) for n, x in enumerate(rest)) if len(rest) > 1 else ': ' + rest[0] if rest else ''
            out.append((topic_of(stem), stem + parts + '.'))
        for g, s in zip(groups, skill):
            if s:
                out.append((topic_of(stem), stem + ': ' + txt(g) + '.'))
        i = j
    return out


if __name__ == '__main__':
    SRC, OUT = sys.argv[1], sys.argv[2]
    common.OUT[0] = OUT
    warn, index = [], []
    flat = lambda t: re.sub(r'[^a-zñ0-9]', '', t.replace('’', "'").lower())
    for g in (2, 3, 4, 5, 6):
        text = open(os.path.join(SRC, 'grade-%d' % g, 'Filipino.txt')).read()
        rows, G = [], 'Grade %d' % g
        for t, ls in terms(lines_of(text)).items():
            head, body, _ = split_head(ls)
            std = standards(blocks(head))
            nodes = outline(body, warn, 'Filipino %d term %d' % (g, t))
            cs, ps = whole(std, 'cs').rstrip('.') + '.', whole(std, 'ps').rstrip('.') + '.'
            for topic, c in compose(nodes):
                rows.append({'term': t, 'topic': topic, 'competency': c, 'cs': cs, 'ps': ps})
            have = flat(' '.join(r['competency'] for r in rows if r['term'] == t))
            for l in body:
                if re.match(r'^\s*\*\s*Pangkatin', l):
                    break
                if HEAD.match(l):
                    continue
                for x in re.split(r'\s{2,}', re.sub(r'[✓✔]', ' ', l).strip()):
                    k = flat(re.sub(r'^\W*\(?[a-z]?\)\s*', '', x))
                    if len(k) > 16 and k not in have and not re.search(r'kasanayang|talasalitaan|pagunawa|pagsusuri|palabigkasan|kamalayan|ponolohikal|pakikinigatpag|pagsasalita|panonood|paglikha', k):
                        warn.append('Filipino %d term %d: LOST: %s' % (g, t, x[:100]))
        index.append(save('g%d-filipino' % g, ['Filipino'], 'Filipino, ' + G, updated_in(text), rows, fil=True, grade=G, term_weeks=10, note='DepEd gives no weeks: teachers group the competencies for each week.'))
    common.save_index(index, [])
    print('\n'.join('!! ' + w for w in warn) or 'no warnings')
