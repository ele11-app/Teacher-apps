"""Kindergarten: themes, subthemes and their competencies (DepEd gives no weeks, except the first two for the transition).
  python3 kinder.py <folder bow-text> <folder web/src/data/bow>"""
import os, re, sys
import common
from common import save, updated_in

SRC, OUT = sys.argv[1], sys.argv[2]
common.OUT[0] = OUT
NARR, EXPR, RESP, LOCO = "Narrate one's personal experiences.", 'Express oneself through music, arts, and movement.', 'Demonstrate ability to respond appropriately in different situations and events.', 'Demonstrate locomotor and non-locomotor movements.'
ART, POLITE = 'Create artworks using local and available materials.', 'Use polite greetings and courteous expressions in appropriate situations.'
NAMES = "Identify one's given name, friends' names, their family members, and common things they use that are found at home."
POS, DIAL = 'Recognize the importance of having a positive attitude in dealing with different circumstances.', 'Participate in dialogues or conversations about familiar events.'
LETTER = ['Produce the sound of the letter it stands for.', 'Write the letters of the alphabet in uppercase and lowercase form.', 'Recognize that sounding off letters form words.']
COMM, MATCH = 'Use communication tools properly and technology appropriately.', ['Match numerals to a set of concrete objects around me.', 'Compare quantities using one-to-one correspondence to determine which has more, less, or equal.', 'Use non-standard measuring tools.']
PLACE = 'Identify the positions (in, on, over, under, top, and bottom) and directions (left and right, front and back) of objects in one\'s environment.'
CARE, BEHAVE, UNIQ = "Demonstrate proper ways of caring and protecting one's community.", 'Demonstrate proper behavior in various situations and places in the community.', 'Demonstrate awareness of uniqueness including but not limited to language, gender, color, culture, status in life, and ability.'
PERSONS, PATTERN, ENV = "Describe the different places and persons belonging in one's community.", 'Create own patterns using local concrete objects.', 'Show ways of caring for and protecting our environment.'
T = {
    1: ('Knowing Who We Are and Our Families', [
        ('I belong to a Kindergarten Class (Transition Week, first 2 weeks)', [RESP, NARR, POLITE]),
        ('We are unique', [EXPR, NAMES, NARR]),
        ('We have feelings', [EXPR, ART, NARR]),
        ('We have different body parts and senses', ['Identify the body parts and their functions.', 'Describe objects based on attributes (shapes, sizes, uses, etc.) using senses and body parts.', LOCO]),
        ('We can do many things with our body', ["Practice ways of caring for and protecting one's body.", LOCO]),
        ('We belong to a family', ["Recognize one's rights as a child.", NAMES, NARR, POLITE, POS, DIAL]),
        ('We have basic needs', ["Recognize one's rights as a child.", NAMES, RESP]),
        ('We celebrate special occasions', ['Demonstrate respectful attitude towards oneself, parents, and other members of the family.', NARR, POLITE, POS, DIAL]),
        ('We are healthy and safe', [NAMES, "Practice ways of caring for and protecting one's body."]),
        ('Literacy and Numeracy-Focused', LETTER + [POLITE, COMM] + MATCH)]),
    2: ('Exploring Our Community', [
        ('We belong to a class', ['Follow rules and regulations in going to different places.', EXPR, RESP]),
        ('We love our school', [CARE, PLACE, RESP, 'Identify familiar sounds in the environment.']),
        ('We belong to a community', [PERSONS, PLACE, 'Classify common objects in the environment according to colors and shapes.', PATTERN, BEHAVE, "Show appreciation of one's culture and traditions."]),
        ('We go to different places', [PERSONS, CARE, 'Recognize different modes of transportation on land, water, and air used in the community.', BEHAVE]),
        ('Literacy and Numeracy-Focused', LETTER + [COMM, 'Give the correct sequence of events in a local text listened to.', 'Tell the names of the days in a week and months in a year.', PATTERN] + MATCH)]),
    3: ('Caring for Our Country and Our World', [
        ('We are Filipino children', [UNIQ, 'Show respect and concern for our country.', DIAL, EXPR, LOCO, ART, NARR, RESP]),
        ('We can see plants everywhere', ['Appreciate the natural and physical environment in the country.', ENV, LOCO, NARR]),
        ('We know animals around us', ['Recognize Philippine coins and bills and their importance.', ENV, LOCO, NARR]),
        ('We live in a beautiful world', [ENV, 'Observe the changes in the weather daily (temperature, time, etc.).', 'Classify objects based on observable properties.', 'Create visual representations of simple concepts (pictographs, pictures, illustrations, etc.).', DIAL, 'Identify solutions to a problem based on a local text listened to.', LOCO, NARR]),
        ('We are citizens of the world', [ENV, UNIQ, RESP, ART]),
        ('We care for our world', ['Predict outcomes based on any given situation.', 'Demonstrate preparedness during emergencies and disasters.', RESP, NARR]),
        ('Literacy and Numeracy-Focused', LETTER + [COMM, 'Apply basic mathematical operations (formal and non-formal applications) using locally available materials.'] + MATCH)]),
}
STD = {
    1: ('The learners demonstrate understanding of attitude, emotions, similarities, and differences of oneself and others, including the concept of family, and the importance of physical health, safety, and appropriate movement concepts.',
        "The learners manage emotions, make decisions, recognize similarities and differences of people, and express oneself based on personal experiences; participate actively in various physical activities; use hands in creating models; perform coordinated body movements; and take care of one's physical health and safety."),
    2: ('The learners understand the value of discipline, honesty, respect, friendship, and care and concern.', ''),
    3: ('', ''),
}
text = open(os.path.join(SRC, 'kindergarten', 'Kindergarten BOW.txt')).read().replace('\u200b', '')
warn = []
# DepEd's own words for the standards of Terms 2 and 3
for t, a in ((2, 'Second Term'), (3, 'Third Term')):
    part = text[text.index(a):][:3500]
    ls = [re.sub(r'^\s*(Content Standard|Performance Standard)?\s+', '', l) for l in part.split('\n')]
    b = ' '.join(ls)
    b = re.sub(r'\b(Content|Performance) Standard\b', ' ', b)
    b = re.sub(r'\s+', ' ', b.split('Subtheme')[0]).replace('’', "'")
    s = re.findall(r'The learners [^.]*\.', b)
    k = [x for x in s if re.match(r'The learners (understand|demonstrate understanding|appreciate)', x)]
    STD[t] = (' '.join(k), ' '.join(x for x in s if x not in k))
flat = lambda x: re.sub(r'[^a-z]', '', x.replace('’', "'").lower())
left = flat(' '.join(re.split(r'\s{3,}', l.strip().replace('* ', ''))[0] if not re.match(r'^\s{0,12}\S', l) else ' '.join(re.split(r'\s{3,}', l.strip().replace('* ', ''))[1:2]) for l in text.split('\n')))
rows = []
for t, (theme, subs) in T.items():
    for n, (sub, comps) in enumerate(subs):
        for c in comps:
            k = flat(c)
            if k not in left and not all(flat(w) in flat(text) for w in c.split()):
                warn.append('not in the file: ' + c)
            rows.append({'term': t, 'topic': theme + ': ' + sub, 'competency': c, 'cs': STD[t][0], 'ps': STD[t][1]})
m = save('g0-kindergarten', ['Kindergarten Learning Domains', 'Kindergarten'], 'Kindergarten', updated_in(text), rows, grade='Kindergarten', term_weeks=10, note='DepEd gives subthemes, not weeks; competencies come back in several subthemes.')
common.save_index([m], [])
print(STD[2], STD[3])
print('\n'.join('!! ' + w for w in warn) or 'no warnings')
