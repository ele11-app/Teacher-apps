"""The check-mark tables of Language, Reading and Literacy and English: every line of the outline (statement, number, letter) has
its marks at the right, in the column of a grade and term. The marks are put to the lines by their place on the page."""
import itertools, re
from read_bow import tidy, add

MARK = re.compile(r'(?<!\S)(?:[LSRW]\*?|✓|✔)(?!\S)')
SKIP = re.compile(r'^\s*(Page \d+ of \d+|Last [Uu]pdated.*|`|Budget of Work\b.*|GRADE \d.*|Grade \d\s*|SUB ?DOMAINS\b.*|Subdomains\b.*|LEARNING COMPETENCIES|(?:T[123]\s*)+|TERM [123]|TEXT FOCI)\s*$')


def pages(text):
    out, cur = [], []
    for raw in text.replace('\u200b', '').split('\n'):
        for k, l in enumerate(raw.split('\f')):
            if k:
                out.append(cur)
                cur = []
            cur.append(l.rstrip())
    out.append(cur)
    return out


def fit(xs, tpl):
    """Columns of a page -> places in the template, by their distances; (map, how sure)."""
    n, m = len(xs), len(tpl)
    res = []
    for comb in itertools.combinations(range(m), n):
        t = [tpl[i] for i in comb]
        if n == 1:
            res.append((abs(xs[0] - t[0]), comb))
            continue
        # xs = a * t + b
        mt, mx = sum(t) / n, sum(xs) / n
        a = sum((p - mt) * (q - mx) for p, q in zip(t, xs)) / sum((p - mt) ** 2 for p in t)
        a = min(1.15, max(0.85, a))
        b = mx - a * mt
        err = sum((a * p + b - q) ** 2 for p, q in zip(t, xs)) / n
        res.append((err + 0.004 * abs(b) ** 1.5 + 6 * abs(a - 1), comb))
    res.sort()
    gap = res[1][0] - res[0][0] if len(res) > 1 else 9
    return dict(zip(xs, res[0][1])), gap


def rows(pgs, tpl, warn, where, lo_min=14, first_x=60):
    """[{'t', 'lev', 'dom', 'marks': set of columns}] in order."""
    out, y = [], 0
    last_lo = None
    for pn, p in enumerate(pgs):
        lines = []
        for l in p:
            y += 1
            if SKIP.match(l):
                lines.append((y, '', []))
                continue
            ms = [m for m in MARK.finditer(l) if m.start() > first_x]
            # A mark of text, such as the letter of an item, is never right of the marks' first column.
            t = l
            for m in ms:
                t = t[:m.start()] + ' ' * (m.end() - m.start()) + t[m.end():]
            lines.append((y, t.rstrip(), [m.start() for m in ms]))
        y += 3
        # columns of the marks
        xs = sorted(x for _, _, m in lines for x in m)
        cl = []
        for x in xs:
            if cl and x - cl[-1][-1] <= 2:
                cl[-1].append(x)
            else:
                cl.append([x])
        cen = [sum(c) / len(c) for c in cl]
        if not cen and not any(t.strip() for _, t, _ in lines):
            continue
        col = {}
        if cen:
            if len(cen) > len(tpl):
                warn.append('%s page %d: %d columns of marks' % (where, pn + 1, len(cen)))
                cen = cen[:len(tpl)]
            mp, gap = fit(cen, tpl)
            if gap < 0.8 and len(cen) < len(tpl):
                warn.append('%s page %d: columns not sure (%d of %d): %s gap %.2f' % (where, pn + 1, len(cen), len(tpl), [round(c) for c in cen], gap))
            for c, xs_ in zip(cen, cl):
                for x in xs_:
                    col[x] = mp[c]
        # where the outline starts
        st = {}
        for _, t, _ in lines:
            for m in re.finditer(r'(?:^|\s{2,})(\S)', t):
                if lo_min <= m.start(1) < 40:
                    st[m.start(1)] = st.get(m.start(1), 0) + 1
        good = [c for c in sorted(st) if st[c] >= 2]
        cap = [c for c in good if any(re.match(r'(?:.*\s{2,}|\s*)$', t[:c]) and re.match(r'[A-Z][a-z]+\b|\d{1,2}(\s|$)', t[c:]) for _, t, _ in lines if len(t) > c)]
        lo = cap[0] if cap else good[0] if good else last_lo or 20
        last_lo = lo
        yield pn, lo, [(y, t, sorted({col[x] for x in m if x in col}), m) for y, t, m in lines]


def outline(text, tpl, warn, where, lo_min=14, first_x=60, start=None):
    items, dom = [], ''
    stacks = []
    pgs = pages(text)
    doms = []
    for pn, lo, lines in rows(pgs, tpl, warn, where, lo_min, first_x):
        pend, blank, prev = [], True, None
        lead = True
        for y, t, cols, raw in lines:
            if cols:
                letters = re.findall(r'[LSRW]', ''.join(MARK.findall(' ' * 0 + '')))
                stacks.append({'y': y, 'cols': set(cols), 'pg': pn})
            left = t[:lo]
            # the subdomain at the left
            body = t
            m = re.match(r'^\s*(\S.*?)(?=\s{2,}|\s*$)', t)
            if m and m.start(1) < lo - 2 and not re.fullmatch(r'\d{1,2}|[a-z]', m.group(1)):
                cut = m.end(1)
                if cut > lo and len(m.group(1)) > lo:
                    cut = lo
                doms.append((y, t[:cut].strip()))
                body = ' ' * cut + t[cut:]
            if not body.strip():
                blank = True
                continue
            c = len(body) - len(body.lstrip())
            s = body.strip()
            items.append({'y': y, 'c': c - lo, 't': s, 'blank': blank, 'pg': pn, 'marked': bool(cols)})
            blank = False
    return items, stacks, doms
