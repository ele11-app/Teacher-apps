"""Which standard of a term goes with which competency. A competency gets the standard that shares its special words; two or
three when they fit equally well; none (so the builder gives the whole list of the term) when nothing fits clearly."""
import math, re

STOP = set('the a an of and or to in on for by with from as is are be that their its it at using use used learners learner should have knowledge understanding able end term including involving given such other they this these those can how which into between will up eg about through both where more than less not when each another identify describe explain discuss determine illustrate apply solve problems problem perform demonstrate recognize simple different various also their variety'.split())


def stem(w):
    for s in ('ization', 'ational', 'ations', 'ation', 'ities', 'ity', 'ingly', 'ings', 'ing', 'ies', 'ied', 'ers', 'er', 'ed', 'es', 's', 'e', 'y'):
        if w.endswith(s) and len(w) - len(s) >= 4:
            return w[:-len(s)]
    return w


def words(t):
    t = re.sub(r'(\d) (?=\d{3}\b)', r'\1', t.lower().replace(',', ''))
    return {stem(w) for w in re.findall(r'\d+(?:/\d+|th|st|nd|rd|-digit|-step|-dimensional)?|[a-zñ]+', t) if w not in STOP and (len(w) > 2 or w[0].isdigit())}


def match(rows, items, sure, close=0.86):
    """For each competency the places of its standards ([] = not clear)."""
    S = [words(x) for x in items]
    df = {}
    for s in S:
        for w in s:
            df[w] = df.get(w, 0) + 1
    n, m, out = len(items), len(rows), []
    for i, c in enumerate(map(words, rows)):
        sc = []
        for j in range(n):
            x = sum(math.log(1 + n / df[w]) for w in c & S[j]) / (1 + 0.1 * math.sqrt(len(S[j])))
            # DepEd lists them in the order of the lessons: far away counts a little less.
            sc.append(x * (1 - 0.35 * abs((j + 0.5) / n - (i + 0.5) / m)))
        top = max(sc)
        near = [j for j in range(n) if sc[j] >= close * top]
        out.append(near if top >= sure and len(near) <= 3 else [])
    return out
