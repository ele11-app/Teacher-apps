"""Reads the DepEd Three-Term Budget of Work texts (branch bow-files, made with pdftotext -layout) into rows.
Every DepEd layout has its own reader: week tables, Values Education blocks, MAPEH, Filipino, the English 7-10 matrix.
Nothing here is written by hand or by AI: the wording of every row is the wording of the DepEd file."""
import re

TERM = re.compile(r'^\s*(First|Second|Third|Unang|Ikalawang|Ikatlong)\s+(Term|Termino)\s*$')
NUM = {'First': 1, 'Second': 2, 'Third': 3, 'Unang': 1, 'Ikalawang': 2, 'Ikatlong': 3}
JUNK = re.compile(r'^\s*`?\s*(Page \d+ of \d+|Pahina \d+ ng \d+|Last updated.*|Huling na-update.*|`|Budget of Work\b.*\|.*|\d+sss)\s*$')
WEEK = re.compile(r'^(\s{0,20})(\d{1,2}(?:\s*(?:to|-|–|and)\s*\d{1,2})?)(?=\s{2,}\S|\s*$)')
HEAD = re.compile(r'^\s*(Week|Linggo|Subdomain)\b.*(ompetenc|asanayan)')
BUL = '●○■▪•'
LABEL = re.compile(r'^\s*(Suggested\s+Performance|Suggested\s+Activities|Suggested)(?=\s{2,}|\s*$)|^\s*(Tasks?|Performance Tasks?)(?=\s{2,}|\s*$)')


def lines_of(text):
    """Lines without page numbers and headers; a page break is the line '\\f'."""
    out = []
    for raw in text.replace('\u200b', '').split('\n'):
        for k, part in enumerate(raw.split('\f')):
            if k:
                out.append('\f')
            if not JUNK.match(part) or not part.strip():
                out.append(part.rstrip())
    return out


def terms(lines):
    cur, res = None, {}
    for l in lines:
        m = TERM.match(l)
        if m:
            cur = NUM[m.group(1)]
            res[cur] = []
        elif cur:
            res[cur].append(l)
    return res


def blocks(lines):
    """Groups of lines between blank lines: {'l': [(column, text)], 'start': first on its page, 'end': last on its page}."""
    out, cur, start = [], [], True
    def close(end):
        nonlocal cur, start
        if cur:
            out.append({'l': cur, 'start': start, 'end': end})
            start = False
            cur = []
        elif end and out:
            out[-1]['end'] = True
        if end:
            start = True
    for l in lines:
        if l == '\f':
            close(True)
        elif not l.strip():
            close(False)
        else:
            cur.append((len(l) - len(l.lstrip()), l.strip()))
    close(True)
    return out


def tidy(t):
    t = re.sub(r'\s+', ' ', t).strip()
    t = re.sub(r'\s+([,.;:])', r'\1', t)
    t = re.sub(r'(\w)- (?!(?:and|or|at|o|to)\b)(\w)', r'\1-\2', t)
    t = re.sub(r'\s+\)', ')', re.sub(r'\(\s+', '(', t))
    t = re.sub(r',(?=[A-Za-z])', ', ', t)
    return t.replace('‘', "'").replace('’', "'").replace('“', '"').replace('”', '"')


def add(a, b):
    """Joins a wrapped line ("sosyo-" + "kultural" stays hyphenated)."""
    return (a + b) if a.endswith('-') and b[:1].islower() else (a + ' ' + b).strip()


def items_of(rows, bcol=None):
    """[(heading, [item])] of one table cell. Items keep their sub-items as 'text: (a) ..; (b) ..'."""
    bc = [c for c, t in rows if t[0] == '●']
    bcol = min(bc) if bc else bcol
    groups, cur = [['', []]], None
    for c, t in rows:
        sub = re.match(r'^(?:\(?([a-z])[.)])\s+(.*)$', t)
        if t[0] == '●':
            cur = {'t': t[1:].strip(), 's': []}
            groups[-1][1].append(cur)
        elif cur and t[0] in BUL:
            cur['s'].append(t[1:].strip())
        elif cur and sub and c > (bcol or 0):
            cur['s'].append(sub.group(2))
        elif c > (bcol if bcol is not None else 999) or (bcol is None and cur):
            if cur:
                if cur['s']:
                    cur['s'][-1] = add(cur['s'][-1], t)
                else:
                    cur['t'] = add(cur['t'], t)
            else:
                groups.append([None, [{'t': t, 's': []}]]) if groups[-1][1] or not groups[-1][0] else groups[-1].__setitem__(0, groups[-1][0] + ' ' + t)
                if groups[-1][0] is None:
                    cur = groups[-1][1][0]
        else:
            if groups[-1][1]:
                groups.append(['', []])
            groups[-1][0] = (groups[-1][0] + ' ' + t).strip()
            cur = None
    return [g for g in groups if g[0] or g[1]]


def text_of(it):
    t = tidy(it['t'])
    if not it['s']:
        return t
    return t.rstrip(':. ') + ': ' + '; '.join('(%s) %s' % (chr(97 + i), tidy(x).rstrip('.;')) for i, x in enumerate(it['s'])) + '.'


STD = [('ps', re.compile(r'^(Performance Standard|Pamantayan sa Pagganap|Performance|Pamantayan(?!g)|sa Pagganap)(?=\s{2,}|\s*$)')), ('cs', re.compile(r'^(Content Standard|Pamantayang Pangnilalaman|Pamantayang|Pangnilalaman)(?=\s{2,}|\s*$)')), (None, re.compile(r'^(Standard)(?=\s{2,}|\s*$)'))]


def standards(bl):
    out, theme, kind = {'cs': [], 'ps': []}, [], None
    for b in bl:
        rows, found = [], None
        for c, t in b['l']:
            for k, rx in STD:
                m = rx.match(t)
                if m:
                    found = found or k
                    rest = t[m.end():]
                    c, t = c + m.end() + len(rest) - len(rest.lstrip()), rest.strip()
                    break
            if t:
                rows.append((c, t))
        if found:
            kind = found
        if kind:
            out[kind] += rows
        else:
            theme += [t for _, t in rows]
    res = {'theme': tidy(' '.join(theme))}
    for k in ('cs', 'ps'):
        intro, its = '', []
        for c, t in out[k]:
            if t[0] == '●':
                its.append(t[1:].strip())
            elif its:
                its[-1] = add(its[-1], t)
            else:
                intro = add(intro, t)
        # A sentence that DepEd's file breaks over two bullets ("... how living things" / "obtain energy ...").
        res[k] = {'intro': tidy(intro), 'items': [tidy(x) for x in its]}
    return res


def split_head(lines):
    for i, l in enumerate(lines):
        if HEAD.match(l):
            return lines[:i], lines[i + 1:], l
    return lines, [], ''


def week_rows(lines, warn, where):
    """Rows of a 'Week | Learning Competency' table, with the suggested activities and performance tasks under it."""
    rows, extra, tail = [], {'act': [], 'task': []}, None
    lines = [l for l in lines if not HEAD.match(l)]
    for b in blocks(lines):
        wk, l = [], []
        bc = min([c for c, t in b['l'] if t[0] == '●'] or [99])
        label = None
        for c, t in b['l']:
            line = ' ' * c + t
            m = LABEL.match(line)
            if m and not wk and (tail or 'Suggested' in t[:12]):
                label = label or 'x'
                if 'Perf' in m.group(0) or 'Task' in m.group(0):
                    label = 'task'
                elif 'Activ' in m.group(0):
                    label = 'act'
                rest = line[m.end():]
                c, t = m.end() + len(rest) - len(rest.lstrip()), rest.strip()
            m = None if label or tail else WEEK.match(line)
            if m and len(m.group(1)) < bc:
                wk.append(re.sub(r'\s*(to|–|-|and)\s*', '-', m.group(2)))
                rest = line[m.end():]
                c, t = m.end() + len(rest) - len(rest.lstrip()), rest.strip()
            if t:
                l.append((c, t))
        if label or tail:
            tail = label if label in ('act', 'task') else tail or 'act'
            extra[tail].append(l)
            continue
        if len(wk) > 1:
            warn.append('%s: two weeks in one row: %s' % (where, wk))
        rows.append({'wk': wk[0] if wk else None, 'parts': [l], 'start': b['start'], 'end': b['end']})
    # Rows cut by a page break: the part without a week number belongs to the row before (or after, when that has none).
    out = []
    for r in rows:
        prev = out[-1] if out else None
        if r['wk'] is None and prev and (prev['wk'] or r['start']):
            prev['parts'] += r['parts']
            prev['end'] = r['end']
        elif prev and prev['wk'] is None:
            prev['wk'] = r['wk']
            prev['parts'] += r['parts']
            prev['end'] = r['end']
        else:
            out.append(r)
    return out, extra


def merge(parts):
    """Items of a row whose parts come from different pages."""
    groups, bcol = [], None
    for p in parts:
        if not p:
            continue
        g = items_of(p, bcol)
        bc = [c for c, t in p if t[0] == '●']
        bcol = min(bc) if bc else bcol
        for h, its in g:
            if h is None and groups and groups[-1][1]:
                # The first line goes on from the page before; the bullets after it are new items.
                last = groups[-1][1][-1]
                if last['s']:
                    last['s'][-1] = add(last['s'][-1], its[0]['t'])
                else:
                    last['t'] = add(last['t'], its[0]['t'])
                last['s'] += its[0]['s']
                groups[-1][1] += its[1:]
            elif not h and groups:
                groups[-1][1] += its
            else:
                groups.append([h or '', its])
    return groups


def weeks_of(w):
    a = [int(x) for x in w.split('-')]
    return list(range(a[0], a[-1] + 1))


def week_table(text, warn, name=''):
    res = []
    for n, lines in terms(lines_of(text)).items():
        head, body, _ = split_head(lines)
        std = standards(blocks(head))
        rows, extra = week_rows(body, warn, '%s term %d' % (name, n))
        seen = []
        for r in rows:
            if not r['wk']:
                warn.append('%s term %d: a row without a week: %s' % (name, n, str(r['parts'])[:90]))
                continue
            seen += weeks_of(r['wk'])
            for h, its in merge(r['parts']):
                for it in its:
                    res.append({'term': n, 'weeks': r['wk'], 'topic': tidy(h), 'competency': text_of(it)})
        once = [w for i, w in enumerate(seen) if not i or w != seen[i - 1]]
        if once != list(range(1, len(once) + 1)):
            warn.append('%s term %d: weeks are %s' % (name, n, seen))
        ex = {k: [text_of(it) for _, its in merge(v) for it in its] for k, v in extra.items()}
        for r in res:
            if r['term'] == n:
                r['std'] = std
                r['extra'] = ex
    return res


# ---------- Values Education / GMRC: one block for each competency, with its own standards and days ----------

FIELD = [('cs', r'Pamantayang\s+Pangnilalaman'), ('ps', r'Pamantayan sa\s+Pagganap'), ('val', r'Lilinanging Pagpapahalaga'), ('lc', r'Kasanayang Pampagkatuto')]
LEFT = re.compile(r'^\s*(\(?(?:Content Standard|Performance Standard|Values to be Developed|Learning Competency)\)?|Pamantayang Pangnilalaman|Pamantayang|Pangnilalaman|Pamantayan sa Pagganap|Pamantayan sa|Pagganap|Lilinanging Pagpapahalaga|Kasanayang Pampagkatuto)(?=\s|$)')


def values_table(text, warn, name=''):
    res = []
    for n, lines in terms(lines_of(text)).items():
        cur, field, out = None, None, []
        pend = []
        for l in lines:
            if l == '\f' or not l.strip():
                continue
            # Weeks and days stand in the left column, beside any line of the block.
            m = re.match(r'^(\s{0,14})(Week|Linggo|\d{1,2}(?:\s*(?:to|-|–)\s*\d{1,2})?|\(\d+ (?:days?|araw)\))(?=\s{2,}|\s*$)(.*)$', l)
            if m:
                tok = m.group(2)
                l = ' ' * (len(l) - len(m.group(3))) + m.group(3)
                if tok[0].isdigit():
                    pend.append(('wk', re.sub(r'\s*(to|–|-)\s*', '-', tok)))
                elif tok[0] == '(':
                    pend.append(('days', int(re.search(r'\d+', tok).group())))
            t = l.strip()
            # A new block starts with its content standard.
            if re.match(r'(Pamantayang(\s+Pangnilalaman)?)(\s|$)', t) and (cur is None or cur.get('lc')):
                cur = {'cs': '', 'ps': '', 'val': '', 'lc': []}
                out.append(cur)
                field = 'cs'
            for k, v in pend:
                if cur is not None:
                    if k in cur and cur[k] != v:
                        warn.append('%s term %d: two values for %s: %s %s' % (name, n, k, cur[k], v))
                    cur[k] = v
                    pend = [x for x in pend if x != (k, v)]
            if cur is None:
                continue
            c = len(l) - len(l.lstrip())
            while True:
                m = LEFT.match(t)
                if not m:
                    break
                lab = m.group(1)
                if lab.startswith('Pamantayan sa') or 'Performance' in lab:
                    field = 'ps'
                elif lab.startswith('Lilinang') or 'Values' in lab:
                    field = 'val'
                elif lab.startswith('Kasanayan') or 'Learning' in lab:
                    field = 'lc'
                t = t[m.end():].strip()
            if not t:
                continue
            if field == 'lc':
                cur['lc'].append(t)
            else:
                cur[field] = add(cur[field], t)
        # The labels stand in the middle of their cells, so the first line of a cell can come before its label: every content
        # standard starts with "Natututuhan ng mag-aaral", every performance standard with "Naisasagawa ng mag-aaral".
        for i, b in enumerate(out):
            if i:
                last = out[i - 1]['lc']
                for k in range(len(last)):
                    at = last[k].find('Natututuhan ng mag-aaral')
                    if at >= 0:
                        b['cs'] = ' '.join([last[k][at:]] + last[k + 1:] + [b['cs']])
                        out[i - 1]['lc'] = last[:k] + ([last[k][:at].strip()] if at else [])
                        break
            both = (b['cs'] + ' ' + b['ps']).strip()
            at = next((x.start() for x in re.finditer(r'Naisasa(gawa|buhay) ng mag-aaral', both)), both.find('Naisasagawa ng'))
            if at > 0:
                b['cs'], b['ps'] = both[:at].strip(), both[at:].strip()
            if not b['cs'].startswith('Natututuhan') or not b['ps'].startswith(('Naisasagawa', 'Naisasabuhay')):
                warn.append('%s term %d: standards of %s: %s | %s' % (name, n, b.get('wk'), b['cs'][:50], b['ps'][:50]))
        for b in out:
            main, subs = '', []
            for t in b['lc']:
                m = re.match(r'^([a-z])\.\s+(.*)$', t)
                if m and ord(m.group(1)) - 97 == len(subs):
                    subs.append(m.group(2))
                elif subs:
                    subs[-1] = add(subs[-1], t)
                else:
                    main = add(main, t)
            main = re.sub(r'^\d+\.?\s+', '', main)
            if not b.get('wk') or len(subs) < 2 or not b['cs'] or not b['ps']:
                warn.append('%s term %d: incomplete block: %s' % (name, n, (b.get('wk'), len(subs), main[:60])))
            res.append({'term': n, 'weeks': b.get('wk', ''), 'days': b.get('days', 0), 'topic': tidy(b['val']), 'competency': text_of({'t': main, 's': subs}), 'cs': tidy(b['cs']), 'ps': tidy(b['ps'])})
        seen = [w for b in out if b.get('wk') for w in weeks_of(b['wk'])]
        if seen != list(range(1, len(seen) + 1)):
            warn.append('%s term %d: weeks are %s' % (name, n, seen))
    return res


# ---------- MAPEH: no weeks; Music and Arts two days a week, Physical Education and Health two days a week ----------

PE_VERB = '[Aa]nalyze|[Aa]pply|[Cc]reate|[Dd]emonstrate|[Dd]escribe|[Dd]etermine|[Dd]iscuss|[Ee]ngage|[Ee]valuate|[Ee]xamine|[Ee]xecute|[Ee]xplain|[Ff]ormulate|[Ii]ntegrate|[Ll]ead|[Mm]anage|[Mm]anipulate|[Oo]rganize|[Pp]articipate|[Pp]erform|[Pp]ractice|[Rr]efine|[Rr]elate'


def mapeh(text, warn, name=''):
    res = []
    for n, lines in terms(lines_of(text)).items():
        part, theme, its, extra, part_col = None, '', [], [], 99
        tail = False
        for l in lines:
            t = l.strip()
            if not t or t == '\f' or HEAD.match(l):
                continue
            if t.startswith('* Teachers') or t.startswith('Note:'):
                break
            t = re.sub(r'^\*\s*', '', t)
            if not t:
                continue
            m = re.match(r'^Suggested Activities(\s{2,}|$)', t)
            if m:
                tail = True
                t = t[m.end():].strip()
                if not t:
                    continue
            if re.fullmatch(r'Music and Arts|Physical Education and Health', t):
                part, theme, tail = t, '', False
                its.append([part, '', []])
                continue
            if part is None:
                if t[0] != '●':
                    warn.append('%s term %d: before the first part: %s' % (name, n, t[:60]))
                continue
            # "Suggested Activities" stands in the middle of its cell; its bullets start with the kind of activity and a colon.
            col = l.find('●')
            if t[0] == '●' and its[-1][2] and col > part_col + 9 and its[-1][0].startswith('Phys') and not re.match(r'^●\s*(%s)\b' % PE_VERB, t):
                extra.append(t[1:].strip())
                tail = True
                continue
            if t[0] == '●' and not its[-1][2]:
                part_col = col
            if t[0] == '●' and re.match(r'^●\s*(?:e-)?[A-Z][^:.]{2,60}:', t) and its[-1][0].startswith('Phys'):
                extra.append(t[1:].strip())
                tail = True
            elif tail and t[0] != '●':
                extra[-1:] = [add(extra[-1], t)] if extra else [t]
            elif t[0] == '●':
                its[-1][2].append(t[1:].strip())
            elif its[-1][2]:
                its[-1][2][-1] = add(its[-1][2][-1], t)
            else:
                its[-1][1] = add(its[-1][1], t)
        for part, theme, li in its:
            for c in li:
                res.append({'term': n, 'weeks': '', 'part': part, 'topic': tidy(theme), 'competency': tidy(c), 'extra': [tidy(x) for x in extra] if part.startswith('Phys') else []})
    return res


# ---------- Filipino: no weeks; competencies under a subdomain, with lettered parts ----------

def filipino(text, warn, name=''):
    res = []
    for n, lines in terms(lines_of(text)).items():
        head, body, h = split_head(lines)
        std = standards(blocks(head))
        col = h.index('Kasanayang')
        # The text column starts where most lines of the right column start.
        starts = {}
        for l in body:
            m = re.search(r'(?:^|\s{2,})(Na\w{4,}|●|\(a\))', l)
            if m:
                starts[m.start(1)] = starts.get(m.start(1), 0) + 1
        left = min([c for c in starts if c > 12] or [26])
        rows, cur, gap = [], None, False
        for l in body:
            if l == '\f' or not l.strip() or HEAD.match(l):
                gap = gap or not l.strip()
                continue
            if l.strip().startswith('* Pangkatin'):
                break
            # The subdomain stands on the left, beside any line.
            cut = l
            m = re.match(r'^\s{0,8}(\S.*?)(?=\s{2,}\S|\s*$)', l)
            if m and m.start(1) < left - 8 and m.end(1) <= left + 1:
                cut = ' ' * m.end(1) + l[m.end(1):]
            t = cut.strip()
            if not t:
                continue
            if re.match(r'^(Naipamamalas|Na[a-z]{3,}|Nakak?[a-z]{3,}|Nakapag[a-z]+)\b', t) and (cur is None or gap or cur['subs'] or re.search(r'[.:]$', cur['t'])):
                cur = {'t': t, 'notes': [], 'subs': []}
                rows.append(cur)
            elif cur is None:
                gap = False
                continue
            elif re.match(r'^\(([a-z])\)\s*', t):
                cur['subs'].append(re.sub(r'^\(([a-z])\)\s*', '', t))
            elif t[0] in '●○':
                cur['notes'].append([t[0], t[1:].strip()])
            elif cur['subs']:
                cur['subs'][-1] = add(cur['subs'][-1], t)
            elif cur['notes']:
                cur['notes'][-1][1] = add(cur['notes'][-1][1], t)
            else:
                cur['t'] = add(cur['t'], t)
            gap = False
        for r in rows:
            stem = tidy(r['t']).rstrip(',:.')
            notes, big = [], None
            for b, t in r['notes']:
                t = tidy(t)
                if b == '●':
                    notes.append([t.rstrip(':'), []])
                elif notes:
                    notes[-1][1].append(t)
                else:
                    notes.append([t, []])
            note = '; '.join(a + (': ' + ', '.join(b) if b else '') for a, b in notes)
            for s in r['subs'] or ['']:
                res.append({'term': n, 'weeks': '', 'stem': stem, 'note': note, 'topic': '', 'competency': tidy(s) if s else stem + ('. ' + note if note else '') + '.', 'sub': bool(s), 'std': std})
    return res


# ---------- TLE: competencies on the left, the activities of each week on the right ----------

VERB = re.compile(r'^(Assess|Discuss|Distinguish|Familiari[sz]e|Utili[sz]e|Identify|Explain|Describe|Perform|Apply|Demonstrate|Create|Analy[sz]e|Use|Evaluate|Develop|Determine|Differentiate|Explore|Produce|Prepare|Interpret|Observe|Practice|Select|Design|Install|Configure|Maintain|Carry|Plan|Measure|Operate)\b(?! for final)')


def two_columns(text, warn, name=''):
    res = []
    for n, lines in terms(lines_of(text)).items():
        head, body, _ = split_head(lines)
        std = standards(blocks(head))
        pages, page = [], []
        for l in body + ['\f']:
            if l == '\f':
                pages.append(page)
                page = []
            elif l.strip() and not HEAD.match(l):
                page.append(l)
        rows, cur, tail, task, split = [], None, False, [], 60
        for page in pages:
            cols = [m.start() for l in page for m in re.finditer('[●○■]', l) if m.start() > 40]
            # The tasks under the table are as wide as the page: they say nothing about the right column.
            if cols and not (page and re.search('Performance Task', ' '.join(page[:3]))):
                split = min(cols)
            for l in page:
                if re.search(r'●\s*(Individual|Group) Performance Task', l):
                    tail = True
                if tail:
                    t = re.sub(r'^\s*(Suggested|Performance Tasks?|Suggested Performance Tasks?)(?=\s{2,}|\s*$)', '', l).strip()
                    if t:
                        task.append(t)
                    continue
                if re.match(r'^\s*(Suggested|Performance Tasks?)\s*$', l):
                    continue
                left, right = l[:split].rstrip(), l[split:].strip()
                m = WEEK.match(left + '   x' if False else left)
                wk = None
                if m and m.end() <= 16:
                    wk = re.sub(r'\s*(to|–|-)\s*', '-', m.group(2))
                    left = ' ' * m.end() + left[m.end():]
                t = left.strip()
                if re.match(r'^(Information and Communications? Technology|Agriculture and Fishery Arts|Family and Consumer Science|Industrial Arts)$', t):
                    cur = {'wk': None, 'area': t, 'l': [], 'r': []}
                    rows.append(cur)
                    t = ''
                if cur is None:
                    warn.append('%s term %d: text before the first row: %s' % (name, n, l.strip()[:60]))
                    continue
                if wk:
                    if cur['wk']:
                        warn.append('%s term %d: two weeks in one row %s %s' % (name, n, cur['wk'], wk))
                    cur['wk'] = wk
                if t:
                    cur['l'].append(t)
                if right:
                    cur['r'].append(right)
        main = ''
        for r in rows:
            its = []
            for t in r['l']:
                if t[0] == '●':
                    its.append(t[1:].strip())
                elif its:
                    its[-1] = add(its[-1], t)
                else:
                    its.append(t)
            acts = []
            for t in r['r']:
                if t[0] in BUL:
                    lev = '●○■'.find(t[0]) if t[0] in '●○■' else 2
                    # In some rows the last step has the bullet of a new activity ("● In pairs, sort ...").
                    if lev == 0 and acts and re.match(r'●\s*(Individually|In pairs|In groups)', t):
                        lev = 2
                    acts.append([lev, t[1:].strip()])
                elif acts:
                    acts[-1][1] = add(acts[-1][1], t)
            act = []
            for lev, t in acts:
                t = tidy(t)
                if lev == 0:
                    act.append(t + ':')
                elif act:
                    act[-1] += ' ' + t
            seen = False
            for t in map(tidy, its):
                if VERB.match(t):
                    main = t
                    topic = ''
                    follow = [x for x in map(tidy, its) if not VERB.match(x)]
                    if follow:
                        continue
                else:
                    topic = t.rstrip('.')
                seen = True
                res.append({'term': n, 'weeks': r['wk'] or '', 'topic': topic or r['area'], 'competency': main if not topic else main.rstrip('.') + ': ' + topic + '.', 'act': act, 'std': std, 'tasks': task})
            if not seen or not r['wk']:
                warn.append('%s term %d: row %s is not complete: %s' % (name, n, r['wk'], its))
        seen = [w for r in rows if r['wk'] for w in weeks_of(r['wk'])]
        if seen != list(range(1, len(seen) + 1)):
            warn.append('%s term %d: weeks are %s' % (name, n, seen))
        its = []
        for t in task:
            if t[0] == '●':
                its.append(t[1:].strip())
            elif its:
                its[-1] = add(its[-1], t.lstrip('○■ '))
        for r in res:
            if r['term'] == n:
                r['tasks'] = [tidy(x) for x in its]
    return res
