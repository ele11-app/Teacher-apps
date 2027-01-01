"""Grade 8: makes web/src/data/bow/g8-*.json from the DepEd texts.
  python3 grade8.py <folder bow-text> <folder web/src/data/bow>
The wording comes from the DepEd files. Ours are only: the days of each competency (DepEd gives weeks), which standard of a
term goes with which competency (Mathematics, TLE ICT), and how the check-marked parts of English are grouped."""
import json, os, re, sys
from read_bow import week_table, values_table, mapeh, filipino, two_columns, weeks_of, tidy

SRC, OUT = sys.argv[1], sys.argv[2]
warn = []
read = lambda f: open(os.path.join(SRC, 'grade-8', f + '.txt')).read()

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
        raise ValueError('more competencies than days')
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


def save(id_, areas, title, updated, rows, per_week=5, term_weeks=None, note='', fil=False):
    out, blocks = [], {}
    for i, r in enumerate(rows, 1):
        wk = r.get('weeks', '')
        o = {'id': '%s-%02d' % (id_, i), 'period': 'Term %d' % r['term'] + (', Week%s %s' % ('s' if '-' in wk else '', wk) if wk else ''), 'topic': r.get('topic', ''), 'competency': r['competency'],
             'contentStandard': r.get('cs', ''), 'performanceStandard': r.get('ps', '')}
        if r.get('days'):
            o['days'] = r['days']
        for k, f in (('act', 'activities'), ('task', 'performanceTask')):
            if r.get(k):
                o[f] = r[k]
        blocks.setdefault((r['term'], wk), []).append(o)
        out.append(o)
    for (t, wk), b in blocks.items():
        if b[0].get('days'):
            continue
        days(b, (len(weeks_of(wk)) if wk else term_weeks) * per_week)
    meta = {'id': id_, 'version': 1, 'grade': 'Grade 8', 'areas': areas, 'title': title, 'updated': updated}
    if note:
        meta['note'] = note
    if fil:
        meta['language'] = 'Filipino'
    data = dict(meta)
    if per_week != 5:
        data['daysPerWeek'] = per_week
    if term_weeks:
        data['termWeeks'] = term_weeks
    data['rows'] = out
    json.dump(data, open(os.path.join(OUT, id_ + '.json'), 'w'), ensure_ascii=False, indent=1)
    print('%-16s %3d rows  %s' % (id_, len(out), [sum(r['term'] == t for r in rows) for t in (1, 2, 3)]))
    return meta


def updated(f):
    return re.search(r'(?:Last updated|Huling na-update noong)\s+(\w+ \d+, \d{4})', read(f)).group(1)


def whole(std, k):
    s = std[k]
    return tidy(' '.join([s['intro']] + s['items']))


def pick(std, k, idx):
    s = std[k]
    # "able to finds" in the DepEd file
    return tidy(s['intro'].rstrip('… .') + ' ' + '; '.join(s['items'][i].rstrip('.') for i in idx).replace('finds the volume', 'find the volume') + '.')


index = [{'id': 'g8-science', 'version': 2, 'grade': 'Grade 8', 'areas': ['Science'], 'title': 'Science, Grade 8', 'updated': 'April 8, 2026'}]

# Mathematics: (content standards, performance standards) of each competency, by their place in the term's list
M = {1: '0/0 0/0 1/1 1/1 1/1 1/1 2/2 2/3 2/23 3/4 3/4 3/4 4/5 5/6 5/6 5/6', 2: '0/0 0/0 0/0 0/0 0/0 0/0 1/1 2/2 3/3 4/4 4/4 5/4 5/5 5/4 6/6 6/6 6/6 6/6', 3: '1/1 01/01 1/1 1/1 1/1 2/2 3/3 3/3 4/4 4/4 5/6 5/5 6/5 5/6 5/6 5/6 56/56'}
rows = week_table(read('Mathematics'), warn, 'Mathematics')
for t in (1, 2, 3):
    mine = [r for r in rows if r['term'] == t]
    for r, p in zip(mine, M[t].split(), strict=True):
        c, q = [[int(x) for x in y] for y in p.split('/')]
        r['cs'], r['ps'] = pick(r['std'], 'cs', c), pick(r['std'], 'ps', q)
index.append(save('g8-math', ['Mathematics', 'Math'], 'Mathematics, Grade 8', updated('Mathematics'), rows))

rows = week_table(read('Araling Panlipunan'), warn, 'AP')
for r in rows:
    r['topic'], r['cs'], r['ps'] = r['std']['theme'], whole(r['std'], 'cs') + '.', whole(r['std'], 'ps') + '.'
    r['competency'] = r['competency'].rstrip('.') + '.'
index.append(save('g8-ap', ['Araling Panlipunan', 'AP'], 'Araling Panlipunan, Grade 8', updated('Araling Panlipunan'), rows, fil=True))

rows = values_table(read('Values Education'), warn, 'Values')
index.append(save('g8-values', ['Values Education', 'Edukasyon sa Pagpapakatao', 'ESP'], 'Values Education, Grade 8', updated('Values Education'), rows, fil=True))

TLE = ['Technology and Livelihood Education (TLE)', 'TLE']
rows = week_table(read('TLE - AFA - FCS - IA'), warn, 'TLE')
for r in rows:
    r['competency'] = r['competency'].rstrip('.') + '.'
index.append(save('g8-tle', TLE, 'TLE Grade 8: AFA, FCS, IA', updated('TLE - AFA - FCS - IA'), rows))

rows = two_columns(read('TLE - ICT'), warn, 'ICT')
for r in rows:
    w = weeks_of(r['weeks'])[0]
    r['cs'] = pick(r['std'], 'cs', [{1: 0, 2: 1, 3: 2, 5: 3}.get(w, 4)]) if r['term'] == 1 else whole(r['std'], 'cs')
    r['ps'] = whole(r['std'], 'ps')
    r['act'] = '\n'.join(r['act'])
    if r['topic'].startswith('Information'):
        r['topic'] = 'ICT'
    # The term's two performance tasks (individual, group) go with the week of the final output.
    if w == {1: 10, 2: 9, 3: 9}[r['term']]:
        r['task'] = '\n'.join(re.sub(r'(Portfolio|Expo|Creation|Showcase|Movie|Challenge) (?=[A-Z])', r'\1. ', x, count=1) for x in r['tasks'])
index.append(save('g8-tle-ict', TLE, 'TLE Grade 8: ICT', updated('TLE - ICT'), rows))

rows = mapeh(read('MAPEH'), warn, 'MAPEH')
for part, id_ in (('Music and Arts', 'g8-music-arts'), ('Physical Education and Health', 'g8-pe-health')):
    mine = [dict(r) for r in rows if r['part'] == part]
    for r in mine:
        # The games and dances belong to the competencies on physical activity.
        if re.search(r'physical activit|skills of sports|movement', r['competency']):
            r['act'] = '\n'.join(r['extra'])
        r['topic'] = r['topic'] or ('Physical Education' if r.get('act') else 'Health')
    index.append(save(id_, [part, 'MAPEH'], part + ', Grade 8', updated('MAPEH'), mine, per_week=2, term_weeks=10, note='DepEd gives no weeks: two days a week are for ' + part + '.'))

rows = filipino(read('Filipino'), warn, 'Filipino')
for r in rows:
    s, t = r['stem'], r['term']
    r['cs'], r['ps'] = whole(r['std'], 'cs'), whole(r['std'], 'ps')
    if s.startswith('Naiisa-isa'):
        r['topic'] = 'Kaligirang pangkasaysayan'
    elif s.startswith('Nasusuri ang mga detalye') or s.startswith('Nasusuri ang mga kaugnay'):
        r['topic'] = r['note'] if s.startswith('Nasusuri ang mga detalye') else 'Florante at Laura'
    elif 'persweysib' in s or 'pampahayagan' in s:
        r['topic'] = {1: 'Tekstong persweysib (adbertisment, sanaysay, talumpati, editoryal at rebyu ng aklat)', 2: 'Tekstong pampahayagan (editoryal)'}[t]
    elif 'biswal' in s:
        r['topic'] = 'Mga tekstong biswal sa Florante at Laura' if t == 3 else 'Mga tekstong biswal (video o animasyon)'
    else:
        r['topic'] = 'Paglikha at presentasyon ng tekstong multimodal'
        if r['sub']:
            r['competency'] = r['competency'].rstrip('.') + ' (' + s + ')'
    r['competency'] = r['competency'].rstrip('.') + '.'
index.append(save('g8-filipino', ['Filipino'], 'Filipino, Grade 8', updated('Filipino'), rows, fil=True, term_weeks=10, note='DepEd gives no weeks: teachers group the competencies for each week.'))

# ---------- English: the parts with a check mark for Grade 8 ----------
V = 'Analyze literary texts as expressions of individual or communal values within '
EL, PL = 'Evaluating literary texts', 'Publishing an original literary text that reflects culture'
EI, PI = 'Evaluating informational texts', 'Publishing a multimodal informational text'
LE, LS = 'Evaluating letters', 'Sending letters'


def parts(stem, *p):
    return stem + ': ' + '; '.join('(%s) %s' % (chr(97 + i), x) for i, x in enumerate(p)) + '.'


publish = lambda what: [(PI, x) for x in ["Identify the text type appropriate for one's topic, purpose, and target audience.", 'Organize significant information using various technique.', "Determine one's thesis as the central idea of the paper.", 'Compose the informational text based on the chosen text type.', 'Apply multimodal elements appropriate to the chosen text delivery/ies.', 'Revise the text for coherence.', 'Revise the text for cohesion (diction, syntax, and style).', 'Edit the text for textual consistency.', what]]
linguistic = parts('Examine linguistic features as tools to achieve organizational efficiency in informational texts', 'diction and style', 'transition devices', 'sentence structure and function')
claims = parts('Evaluate claims explicitly or implicitly made in a text', 'claim of fact', 'claim of value', 'claim of policy')
infer = parts('Draw inferences and conclusions to formulate sound judgment', "author's purpose and meaning", 'target audience: hypothetical vs. real, experts vs. laypeople, managerial vs. rank and-file')
evidence = parts('Analyze textual evidence to support an argument/general statement', 'quoting', 'paraphrasing', 'summarizing')
real = 'Analyze the real-world issues/occurrences presented in informational texts.'
E8 = {
    1: [(EL, parts(V + 'structural context (conflict)', 'character vs. character', 'character vs. society', 'character vs. nature/environment', 'character vs. self')),
        (EL, parts(V + 'structural context', 'character', 'characterization')),
        (EL, parts(V + 'structural context (plot)', 'linear and flashback', 'parallel')),
        (EL, parts(V + 'structural context', 'rhyme and meter')[:-1].replace('(a) ', '') + '.'),
        (EL, parts(V + 'structural context', 'diction', 'tone and mood', 'style')),
        (EL, parts(V + 'structural context', 'patterns and motifs', 'figures of speech and sound devices')),
        (EL, parts(V + 'structural context', 'point of view and narrative techniques', 'organic unity')),
        (EL, parts(V[:-1], 'biographical context', 'historical context', 'sociocultural context')),
        (EL, parts(V + 'linguistic context (deictic)', 'speaker/narrator and time', 'speaker/narrator and place', 'speaker/narrator and situation')),
        (EL, 'Analyze the maxims, universal truths, and philosophies presented in the literary text as a means of valuing other people and their various circumstances in life.'),
        (PL, "Identify one's meaning and purpose in selecting the type of literary text for composition."), (PL, 'Compose literary texts using appropriate structure.'), (PL, 'Revise the literary texts for coherence and cohesion.'), (PL, 'Publish an original literary text that reflects culture: poem/prose.')],
    2: [(EI, parts('Examine text structures for clarity of meaning and purpose', 'persuasive text', 'opinion editorials')), (EI, linguistic), (EI, 'Extract significant information.'), (EI, real),
        (EI, parts('Analyze supporting evidence to validate assertions and counterclaims', 'factual knowledge', 'statistical inferences', 'informed opinion', 'personal testimony')),
        (EI, parts('Distinguish facts from claims/opinions', 'self-evidence', 'anecdotal evidence', 'argument from authority', 'empirical evidence')), (EI, claims),
        (EI, parts('Analyze propaganda techniques used in informational texts for political correctness', 'bandwagon vs. glittering generalities', 'transfer propaganda techniques vs. half truths')),
        (EI, parts('Analyze persuasive techniques to support an argument', 'ethos', 'pathos', 'logos')), (EI, infer), (EI, evidence), (EI, 'Synthesize significant information.')]
       + publish(parts("Publish a multimodal informational text for one's purpose and target audience", 'persuasive text', 'opinion editorials')),
    3: [(EI, parts('Examine text structures for clarity of meaning and purpose', 'sports articles as news, features, and editorials', 'science and technology articles as news, features, and editorials')), (EI, linguistic),
        (EI, parts('Examine how visual elements are used as tools to achieve the intended meaning of informational texts', 'vectors (for scientific, mathematical, or technical topics) and viewpoint', 'technical editing', 'animations')),
        (EI, 'Extract significant information.'), (EI, real), (EI, claims), (EI, infer), (EI, parts('Analyze how non-linear texts represent and/or summarize the contents of informational texts', 'photographs', 'cartoons/sketches')),
        (EI, parts('Determine the veracity of the information presented', 'credibility of the author', 'accuracy of information', 'relevance', 'timeliness', 'objectivity', 'coverage')), (EI, evidence),
        (EI, parts('Assess the quality of journalistic articles based on standard development principles', 'simplicity and brevity', 'precision', 'objectivity and factuality', 'fairness and balance', 'ethics')), (EI, 'Synthesize significant information.')]
       + publish("Publish a multimodal informational text for one's purpose and target audience: sports and science and technology stories.")
       + [(LE, "Analyze distinguishing features of informal and formal correspondences to infer sender's meaning and purpose across modalities: letter of inquiry."),
          (LE, parts('Analyze milieus influencing the structure and rhetoric of informal and formal correspondences across modalities', 'parts and formats', 'organizational patterns', 'politeness strategies (etiquette)')),
          (LE, parts("Examine the sender's voice for clarity of purpose and meaning", 'diction', 'style', 'tone and register', 'point of view', 'sentence structure')), (LE, 'Examine how ethics is established in transmitting informal and formal correspondences across modalities.'),
          (LS, "Identify one's purpose and meaning in writing letters."), (LS, 'Compose a letter of inquiry.'), (LS, 'Revise for coherence and cohesion.'), (LS, 'Edit for consistency of diction, style, tone and register, point of view, and grammar.'), (LS, 'Send correspondences to communicate with and respond to senders within the bounds of ethics.')],
}
text = read('English')
# Every phrase above must stand in the DepEd file (marks and line breaks aside).
flat = lambda t: re.sub(r'[^a-z]', '', re.sub(r'(?m)^\s*(Page \d+ of \d+|Last updated.*|Budget of Work.*)$', '', t.replace('\u200b', '').replace('’', "'")).lower())
body = flat(text)
for t in E8:
    for _, c in E8[t]:
        for x in re.split(r': |; |\([a-h]\) |(?<=context) \(|\)(?=:)', c):
            k = flat(x)
            if k and k not in body and not all(flat(w) in body for w in x.split(' within ')):
                warn.append('English term %d: not in the DepEd file: %s' % (t, x))
from read_bow import terms, lines_of, blocks, standards
std = {t: standards(blocks([l for l in ls][:next((i for i, l in enumerate(ls) if 'TEXT FOCI' in l or 'G7' in l), len(ls))])) for t, ls in terms(lines_of(text)).items()}
rows = [{'term': t, 'topic': a, 'competency': c, 'cs': whole(std[t], 'cs'), 'ps': whole(std[t], 'ps')} for t in E8 for a, c in E8[t]]
index.append(save('g8-english', ['English'], 'English, Grade 8', updated('English'), rows, term_weeks=10, note='DepEd gives no weeks: teachers group the competencies for each week.'))

json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'), ensure_ascii=False, indent=1)
print('\n'.join('!! ' + w for w in warn) or 'no warnings')
