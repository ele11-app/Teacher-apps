"""Tables 'Week | Learning Competency | Suggested Activities' (TLE 7, TLE 9-10, Grades 11 and 12). A week number stands in the
middle of its cell, so the rows are found from the places of the competencies, the activities and the numbers together. Where
that is not clear the term is given without weeks."""
import collections, re
from read_bow import BUL, add, tidy, text_of, weeks_of

TERMS = [re.compile(r'(?i)^\s*(?:1st|first|unang)\s+term(?:ino?)?\s*$'), re.compile(r'(?i)^\s*(?:2nd|second|ikalawang)\s+term(?:ino?)?\s*$'), re.compile(r'(?i)^\s*(?:3rd|third|ikatlong)\s+term(?:ino?)?\s*$')]
SKIP = re.compile(r'^\s*(Page \d+ of \d+|Pahina \d+ ng \d+|Last [Uu]pdated.*|Huling (?:na-|in)update.*|`|Budget of Work\b.*)\s*$')
HEADER = re.compile(r'^\s*(Weeks?|Linggo)\b.*(ompetenc|asanayan)')
WEEK = re.compile(r'^(\s{0,24})(?:Weeks?\s+)?(\d{1,2}(?:\s*(?:to|-|–|—|and|&)\s*\d{1,2})?)\.?(?=\s{2,}\S|\s*$)')
LAB = re.compile(r'^(\s{0,24})(Suggested\s+Performance\s+Tasks?|Suggested\s+Performance|Suggested\s+Activit(?:ies|y)|Suggested|Performance\s+Tasks?|Performance\s+Standards?|Content\s+Standards?|Performance|Content|Standards?|Tasks?|Activities|Elective|Sector|Prerequisite|Pamantayang Pangnilalaman|Pamantayan sa Pagganap)\b(?=\s{2,}|\s*$)')
TASK = re.compile(r'^[●○]?\s*(Individual|Group|Pair|Suggested|Final|Culminating|Learning)\b.{0,24}\b(Performance|Tasks?|Output|Project)\b', re.I)
AREA = re.compile(r'^(Information and Communications? Technology|Agriculture and Fishery Arts|Family and Consumer Sciences?|Industrial Arts)$')


def pages_of(text):
    out, cur, term = [], [], None
    for raw in text.replace('\u200b', '').split('\n'):
        for k, l in enumerate(raw.split('\f')):
            if k:
                out.append((term, cur))
                cur = []
            t = next((i + 1 for i, r in enumerate(TERMS) if r.match(l)), None)
            if t:
                out.append((term, cur))
                cur, term = [], t
            elif not SKIP.match(l):
                cur.append(l.rstrip())
    out.append((term, cur))
    return out


def right_start(lines, lo, hint):
    """Where the activities start: the first column right of the competencies where many lines begin after a gap."""
    cnt = collections.Counter()
    for l in lines:
        for m in re.finditer(r'(?:^|\s{2,})(\S)', l):
            if m.start(1) > lo + 22:
                cnt[m.start(1)] += 1
    full = [l for l in lines if l.strip()]
    def cut_ok(c):
        bad = sum(1 for l in full if len(l) > c and l[c - 1:c].strip())
        return bad <= 0.03 * len(full)
    bullets = [m.start() for l in full for m in re.finditer('[●]', l) if m.start() > lo + 22]
    if bullets and cut_ok(min(bullets)):
        return min(bullets)
    need = max(3, 0.12 * len(full))
    for c in sorted(cnt):
        if cnt[c] >= need and cut_ok(c):
            return c
    for c in sorted(cnt, key=lambda c: -cnt[c]):
        if cnt[c] >= need and sum(1 for l in full if len(l) > c and l[c - 1:c].strip()) <= 0.12 * len(full):
            return c
    if hint:
        for d in range(0, 12):
            for c in (hint - d, hint + d):
                if cut_ok(c):
                    return c
    return None


def parse(text):
    """Parts of the file: {'term', 'cs', 'ps' (raw lines), 'mid', 'weeks', 'right', 'tasks', 'two'}; a new part starts with each term and
    with each new pair of standards."""
    parts, n, hint, mode, wk_seen = [], 0, None, 'std', False
    cur = None
    def new(term):
        nonlocal cur
        cur = {'term': term, 'std': [], 'mid': [], 'weeks': [], 'right': [], 'tasks': [], 'two': False, 'starts': []}
        parts.append(cur)
    last = 'x'
    for term, p in pages_of(text):
        if term != last:
            new(term)
            last, mode = term, 'std'
        n += 3
        heads = [i for i, l in enumerate(p) if HEADER.match(l)]
        if any('Activit' in p[i] for i in heads):
            cur['two'] = True
        table = p[heads[0] + 1:] if heads else p
        cols = collections.Counter(m.start() for l in table for m in [re.search('●', l)] if m and m.start() < 40)
        lo = cols.most_common(1)[0][0] if cols else 14
        firsts = [c for c, k in cols.items() if k >= 2]
        lo = min(firsts) if firsts else lo
        cut = right_start([l for l in table if not LAB.match(l)], lo, hint) if cur['two'] else None
        hint = cut or hint
        first = True
        for i, l in enumerate(p):
            n += 1
            if i in heads:
                if mode != 'table':
                    mode = 'table'
                continue
            if not l.strip():
                first = True
                continue
            m = LAB.match(l)
            if m and len(m.group(1)) < lo + 2:
                lab = m.group(2)
                if 'Performance T' in lab or lab.startswith(('Suggested', 'Task', 'Activit')) or (mode == 'task' and not re.search('Standard|Content', lab)):
                    mode = 'task'
                    # Its bullets start above the label: take back the ones without a week.
                elif mode == 'task' or (mode == 'table' and cur['mid']):
                    new(cur['term'])
                    cur['two'] = parts[-2]['two']
                    mode = 'std'
                else:
                    mode = 'std'
                if mode == 'std':
                    cur['std'].append(l)
                else:
                    cur['tasks'].append(l[m.end():].strip())
                continue
            w = WEEK.match(l)
            if w and len(w.group(1)) < lo and (mode != 'std' or re.match(r'^\s*\*?\s*●\s*[A-Z]', l[w.end():])):
                mode = 'table'
                cur['weeks'].append((n, re.sub(r'\s*(to|–|—|-|and|&)\s*', '-', w.group(2))))
                l = ' ' * w.end() + l[w.end():]
                if not l.strip():
                    continue
            if mode == 'std':
                cur['std'].append(l)
                continue
            if mode == 'task':
                cur['tasks'].append(l.strip())
                continue
            k = cut
            if cur['two'] and mode == 'table':
                # A bullet or "Activity 1" after the competency starts the right part; else the gap nearest to its column.
                m = re.search(r'(?<=\s)(?:[●○■▪•]|o(?=\s)|Activity \d)', l[lo + 12:])
                if m:
                    k = lo + 12 + m.start()
                    g = re.search(r'\s{2,}\S.*$', l[lo + 12:k].rstrip())
                    if g and cut and lo + 12 + g.start() > cut - 8:
                        k = lo + 12 + g.start()
                elif cut and len(l) > cut - 10:
                    g = [x.end() for x in re.finditer(r'\s{2,}', l) if abs(x.end() - cut) < 16 and x.end() > lo + 4]
                    k = min(g, key=lambda x: abs(x - cut)) if g else len(l) if len(l.strip()) + len(l) - len(l.lstrip()) < cut + 8 and len(l) - len(l.lstrip()) < lo + 8 else cut
            a, b = (l[:k], l[k:]) if k and mode == 'table' else (l, '')
            star = re.match(r'^\s*\*\s*(?!Teachers)', a)
            if star and len(a) > star.end():
                a = ' ' * star.end() + a[star.end():]
            if a.strip():
                c = len(a) - len(a.lstrip())
                t = a.strip()
                if re.match(r'\*\s*Teachers|Note:', t):
                    break
                cur['mid'].append({'n': n, 'c': c, 't': t, 'lo': lo, 'gap': first, 'al': bool(b.strip()) and (b.strip()[0] == '●' or b.strip().startswith('Activity')), 'pg': n})
            if b.strip():
                cur['right'].append((n, b.strip()))
            first = False
    return [p for p in parts if p['mid'] or p['std']]


def rows_of(p, warn, where):
    """[(week or '', [items])] of one part."""
    items, area = [], ''
    for x in p['mid']:
        t = x['t']
        if AREA.match(t):
            area = t
            continue
        sub = re.match(r'^\(?([a-z])[.)]\s+(.*)$', t)
        if t[0] == '●' and x['c'] > x['lo'] + 3 and (TASK.match(t) or (p['weeks'] and x['n'] > p['weeks'][-1][0])):
            p['tasks'].insert(0, t) if not p['tasks'] else p['tasks'].append(t)
            items.append(None)
            continue
        if items and items[-1] is None:
            p['tasks'].append(t)
            continue
        if t[0] == '●' and (TASK.match(t)):
            items.append(None)
            p['tasks'].append(t)
            continue
        if t[0] == '●' and (x['c'] <= x['lo'] + 3 or not items):
            items.append({'t': t[1:].strip(), 's': [], 'n': x['n'], 'gap': x['gap'], 'al': x['al'], 'end': x['n'], 'area': area})
        elif not items:
            items.append({'t': t, 's': [], 'n': x['n'], 'gap': True, 'al': x['al'], 'end': x['n'], 'area': area, 'head': True})
        elif t[0] in BUL:
            items[-1]['s'].append(t[1:].strip())
        elif sub and (not items[-1]['s'] or ord(sub.group(1)) - 97 == len(items[-1]['s'])) and (sub.group(1) == 'a' or items[-1]['s']):
            items[-1]['s'].append(sub.group(2))
        elif items[-1]['s']:
            items[-1]['s'][-1] = add(items[-1]['s'][-1], t)
        else:
            items[-1]['t'] = add(items[-1]['t'], t)
        if items[-1]:
            items[-1]['end'] = x['n']
    items = [x for x in items if x]
    w, m = p['weeks'], len(items)
    p['sure'] = False
    if not m:
        return []
    nums = [k for _, x in w for k in weeks_of(x)]
    labs = [weeks_of(x) for _, x in w]
    inorder = bool(nums) and max(nums) <= 14 and all(a == b or a[-1] <= b[0] for a, b in zip(labs, labs[1:]))
    if not w or len(w) > m or not inorder:
        return [('', items)]
    # Which item starts the row of each week: the number near the middle of its row, rows starting where an activity starts.
    last = max([items[-1]['end']] + [n for n, _ in p['right']] )
    INF = 1e9
    def cost(i, j, k):
        """Row of week k = items i..j-1."""
        top = items[i]['n']
        bot = items[j]['n'] - 1 if j < m else last
        lab = w[k][0]
        if lab < top - 2 or (j < m and lab > bot + 1):
            return INF
        h = max(3, bot - top + 1)
        mid = (top + bot) / 2
        short = (top + items[j - 1]['end']) / 2
        e = min(abs(lab - mid), abs(lab - short) + 0.5) / h * 3
        if h > 40:
            e *= 0.5
        pr = 0 if items[i]['al'] else 0.8 if items[i]['gap'] else 2.0
        inner = sum(0.35 for q in range(i + 1, j) if items[q]['al'] and items[q]['gap'])
        return e + (pr if i else 0) + inner
    K = len(w)
    best = [[INF] * (m + 1) for _ in range(K + 1)]
    frm = [[0] * (m + 1) for _ in range(K + 1)]
    best[0][0] = 0
    for k in range(K):
        for i in range(m):
            if best[k][i] < INF:
                for j in range(i + 1, m + 1):
                    c = best[k][i] + cost(i, j, k)
                    if c < best[k + 1][j]:
                        best[k + 1][j], frm[k + 1][j] = c, i
    if best[K][m] >= INF:
        return [('', items)]
    cuts, j = [m], m
    for k in range(K, 0, -1):
        j = frm[k][j]
        cuts.append(j)
    cuts.reverse()
    # How clear it is: moving one border by an item must be clearly worse.
    close = []
    for k in range(1, K):
        now = cost(cuts[k - 1], cuts[k], k - 1) + cost(cuts[k], cuts[k + 1], k)
        for d in (-1, 1):
            x = cuts[k] + d
            if cuts[k - 1] < x < cuts[k + 1] and cost(cuts[k - 1], x, k - 1) + cost(x, cuts[k + 1], k) < now + 0.45:
                close.append((w[k][1], items[min(x, cuts[k])]['t'][:40]))
    p['sure'], p['close'] = not close, close
    return [(w[k][1], items[cuts[k]:cuts[k + 1]]) for k in range(K)]
